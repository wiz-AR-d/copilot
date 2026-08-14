import express from "express";
import http from "http";
import { WebSocketServer } from "ws";
import { DeepgramClient } from "@deepgram/sdk";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { TranscriptAggregator } from "../transcript-aggregator/Aggregator.js";
import { EventDetector, CORE_SALES_KEYWORDS } from "../event-detector/detector.js";
import { pipeline } from "@xenova/transformers";
import { queryRAG, calculateRelevance, cosineSimilarity, getEmbedding } from "./rag.js";
import { createClient } from "@supabase/supabase-js";
import multer from "multer";
import { extractTextFromFile } from "./utils/file_parser.js";
import { extractPlaybookRules } from "./utils/gemini_extractor.js";
import { createParentChildChunks } from "./utils/rag_chunker.js";
import { addChunk } from "./rag.js";

// Load environment variables
dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL || 'https://dyftqmckalsdfqhckual.supabase.co';
const supabaseKey = process.env.SUPABASE_ANON_KEY || 'sb_publishable_yTntMzKimTyBxhqIL2iHJg_ECzr-GNC';
const supabase = createClient(supabaseUrl, supabaseKey);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const PORT = process.env.PORT || 3000;

// Enable CORS for web dashboard requests
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

// Serve public directory
app.use(express.static(path.join(__dirname, "public")));

// Set up file upload middleware (in-memory)
const upload = multer({ storage: multer.memoryStorage() });

// --- FILE PARSING API ---
app.post("/api/ingest/extract", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    console.log(`[API] Received file for extraction: ${req.file.originalname} (${req.file.mimetype})`);
    
    const extractedText = await extractTextFromFile(req.file.buffer, req.file.mimetype, req.file.originalname);
    
    return res.json({
      success: true,
      filename: req.file.originalname,
      characterCount: extractedText.length,
      text: extractedText
    });
  } catch (error) {
    console.error(`[API] File extraction failed:`, error);
    return res.status(500).json({ error: error.message });
  }
});

// --- PLAYBOOK INGESTION API (Pipeline A) ---
app.post("/api/ingest/playbook", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });
    const playbookId = req.body.playbook_id;
    const playbookName = req.body.playbook_name;

    if (!playbookId && !playbookName) {
      return res.status(400).json({ error: "Must provide playbook_id to append, or playbook_name to create new." });
    }

    console.log(`[API] Processing Playbook: ${req.file.originalname}`);
    const text = await extractTextFromFile(req.file.buffer, req.file.mimetype, req.file.originalname);
    
    console.log(`[API] Extracting rules via Gemini...`);
    const aiData = await extractPlaybookRules(text);

    let activePlaybookId = playbookId;

    if (!activePlaybookId) {
      // Create new playbook
      const { data: newPb, error: pbErr } = await supabase.from('playbooks').insert({
        name: playbookName,
        guidelines: `Auto-generated playbook for ${playbookName}`
      }).select().single();
      
      if (pbErr) throw pbErr;
      activePlaybookId = newPb.id;
    }

    // Insert checklist steps
    let startStep = 1;
    if (playbookId) {
       const { data: existingSteps } = await supabase.from('playbook_checklists').select('step_order').eq('playbook_id', activePlaybookId).order('step_order', { ascending: false }).limit(1);
       if (existingSteps && existingSteps.length > 0) startStep = existingSteps[0].step_order + 1;
    }
    
    const checklistInserts = (aiData.checklist_steps || []).map((step, idx) => ({
      playbook_id: activePlaybookId,
      step_order: startStep + idx,
      title: step,
      description: `Sales stage: ${step}`
    }));
    
    if (checklistInserts.length > 0) {
      const { error: chkErr } = await supabase.from('playbook_checklists').insert(checklistInserts);
      if (chkErr) console.error('[API] Error inserting checklist steps:', chkErr);
    }

    // Deduplicate and upsert categories
    const categoryMap = new Map();
    (aiData.category_rules || []).forEach(rule => {
       const catCode = rule.category_code === 'CUSTOM' ? (rule.custom_category_name ? rule.custom_category_name.toUpperCase().replace(/\s+/g, '_') : 'CUSTOM_RULE') : rule.category_code;
       if (categoryMap.has(catCode)) {
         const existing = categoryMap.get(catCode);
         existing.guideline_text += `\n• ${rule.guideline_text}`;
       } else {
         categoryMap.set(catCode, {
           playbook_id: activePlaybookId,
           category_code: catCode,
           behavior: 'guideline',
           guideline_text: rule.guideline_text,
           label: rule.category_code === 'CUSTOM' ? rule.custom_category_name : catCode,
           description: rule.category_code === 'CUSTOM' ? rule.custom_category_description : null
         });
       }
    });
    
    const categoryInserts = Array.from(categoryMap.values());
    if (categoryInserts.length > 0) {
      const { error: catErr } = await supabase.from('category_behaviors').upsert(categoryInserts, { onConflict: 'playbook_id, category_code' });
      if (catErr) console.error('[API] Error upserting category behaviors:', catErr);
    }

    // Insert keywords
    const keywordInserts = (aiData.keyword_bypasses || []).map(rule => ({
      playbook_id: activePlaybookId,
      keyword: rule.keyword,
      behavior: 'exact_output',
      guideline_text: rule.guideline_text
    }));
    
    if (keywordInserts.length > 0) {
      const { error: kwErr } = await supabase.from('keyword_bypasses').insert(keywordInserts);
      if (kwErr) console.error('[API] Error inserting keyword bypasses:', kwErr);
    }

    return res.json({
      success: true,
      playbook_id: activePlaybookId,
      extracted_data: aiData
    });
  } catch (error) {
    console.error(`[API] Playbook ingestion failed:`, error);
    return res.status(500).json({ error: error.message });
  }
});

// --- RAG KNOWLEDGE INGESTION API (Pipeline B) ---
app.post("/api/ingest/rag", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });
    const playbook = req.body.playbook;

    if (!playbook) {
      return res.status(400).json({ error: "Must provide a playbook string to associate these chunks with." });
    }

    console.log(`[API] Processing RAG Ingestion: ${req.file.originalname}`);
    const text = await extractTextFromFile(req.file.buffer, req.file.mimetype, req.file.originalname);
    
    console.log(`[API] Splitting into Parent-Child chunks...`);
    const chunks = createParentChildChunks(text);
    console.log(`[API] Generated ${chunks.length} child chunks.`);

    console.log(`[API] Generating Embeddings and pushing to Vector DB...`);
    // Insert all chunks concurrently
    const insertPromises = chunks.map(chunk => 
      addChunk(chunk.child_text, {
        parent_text: chunk.parent_text,
        playbook: playbook,
        source: req.file.originalname
      })
    );
    
    await Promise.all(insertPromises);

    return res.json({
      success: true,
      playbook: playbook,
      chunksInserted: chunks.length
    });
  } catch (error) {
    console.error(`[API] RAG ingestion failed:`, error);
    return res.status(500).json({ error: error.message });
  }
});

// --- PREVIEW RULES API (For Staged Interactive Review) ---
app.post("/api/ingest/preview-rules", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });

    console.log(`[API] Previewing Rules Extraction: ${req.file.originalname}`);
    const text = await extractTextFromFile(req.file.buffer, req.file.mimetype, req.file.originalname);
    
    console.log(`[API] Extracting rules via Gemini for preview...`);
    const aiData = await extractPlaybookRules(text);

    return res.json({
      success: true,
      filename: req.file.originalname,
      extracted_data: aiData
    });
  } catch (error) {
    console.error(`[API] Preview rules extraction failed:`, error);
    return res.status(500).json({ error: error.message });
  }
});

// --- RAG SEARCH TESTING API ---
app.post("/api/rag/query", express.json(), async (req, res) => {
  try {
    const { query, playbook } = req.body;
    if (!query) return res.status(400).json({ error: "Query parameter required" });

    console.log(`[API] Testing RAG Query: "${query}" (Playbook: ${playbook})`);
    const results = await queryRAG(query, playbook || null, 3);
    
    return res.json({
      success: true,
      results: results || []
    });
  } catch (error) {
    console.error(`[API] RAG query failed:`, error);
    return res.status(500).json({ error: error.message });
  }
});

// Check API Keys
if (!process.env.DEEPGRAM_API_KEY) {
  console.warn("WARNING: DEEPGRAM_API_KEY is not defined.");
}
if (!process.env.GROQ_API_KEY) {
  console.warn("WARNING: GROQ_API_KEY is not defined. AI suggestions will fail.");
}

// Static configuration removed - now fetched dynamically from Supabase per connection


async function fetchTavilySearch(query) {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey || apiKey === "placeholder") {
    console.warn("[Tavily] TAVILY_API_KEY is not set or placeholder. Skipping web search.");
    return null;
  }

  try {
    console.log(`[Tavily] Executing search query: "${query}"...`);
    const response = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        api_key: apiKey,
        query: query,
        search_depth: 'basic',
        max_results: 2
      })
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      console.error(`[Tavily] API returned status ${response.status}: ${errText}`);
      return null;
    }

    const data = await response.json();
    if (data && Array.isArray(data.results)) {
      return data.results;
    }
  } catch (err) {
    console.error(`[Tavily] Request failed:`, err.message);
  }
  return null;
}



const REFLEX_SUGGESTIONS = {
  COMPETITOR: {
    hubspot: '• Pitch HubSpot battlecard pointers (Soft: "HubSpot is very user-friendly, but custom object limits can block sales scaling." | Bold: "HubSpot limits API calls and custom objects in their standard plans. Let\'s verify your technical requirements.")',
    salesforce: '• Handle Salesforce comparison (Soft: "Salesforce is extremely powerful, but it often requires a dedicated admin to manage." | Bold: "Salesforce implementation will take 6 months and cost double. We can go live in under 2 weeks.")',
    zoho: '• Address Zoho fit (Soft: "Zoho is highly custom, but has complex setup friction." | Bold: "Let\'s compare Zoho\'s custom capability against our out-of-the-box speed.")'
  },
  BUDGET: {
    general: '• Handle price objections via ROI (Soft: "I hear you on budget. Let\'s outline the ROI to see if it covers the platform cost." | Bold: "If cost wasn\'t a blocker, would you sign today? Let\'s qualify the priority first.")',
    realestate: '• Address interest rate anxiety (Soft: "I understand rates are higher right now, but you can always refinance when they drop." | Bold: "Marry the house and refinance the rate later. Let\'s secure the property price today.")'
  },
  TIMELINE: '• Guarantee rapid onboarding (Soft: "We handle all migration and onboarding in less than 2 weeks." | Bold: "Let\'s commit to a 2-week launch timeline so your reps start seeing value this quarter.")',
  BUY_SIGNAL: '• Lock in next steps and trial (Soft: "Would you like me to share our security SOC2 compliance package?" | Bold: "Let\'s book a 15-minute setup call next Tuesday to configure your workspace sandbox.")'
};

function getReflexSuggestion(intents, playbook) {
  const suggestions = [];

  for (const intent of intents) {
    if (intent.cat === "COMPETITOR" && intent.entity) {
      const comp = intent.entity.toLowerCase();
      if (comp.includes("hubspot")) {
        suggestions.push(REFLEX_SUGGESTIONS.COMPETITOR.hubspot);
      } else if (comp.includes("salesforce")) {
        suggestions.push(REFLEX_SUGGESTIONS.COMPETITOR.salesforce);
      } else if (comp.includes("zoho")) {
        suggestions.push(REFLEX_SUGGESTIONS.COMPETITOR.zoho);
      }
    } else if (intent.cat === "BUDGET") {
      const option = REFLEX_SUGGESTIONS.BUDGET[playbook] || REFLEX_SUGGESTIONS.BUDGET.general;
      suggestions.push(option);
    } else if (intent.cat === "TIMELINE") {
      suggestions.push(REFLEX_SUGGESTIONS.TIMELINE);
    } else if (intent.cat === "BUY_SIGNAL") {
      suggestions.push(REFLEX_SUGGESTIONS.BUY_SIGNAL);
    }
  }

  if (suggestions.length === 0) return null;
  return suggestions.join("\nTHEN\n");
}

// Parser function on server to extract bullets
function parseBullets(text) {
  if (!text) return [];
  const lines = text
    .split('\n')
    .map(line => line.trim())
    .filter(line => {
      const upper = line.toUpperCase();
      return upper !== '' && upper !== 'THEN';
    })
    .map(line => {
      // Remove leading bullets
      let cleaned = line.replace(/^[\s*•\-]+/, '').trim();
      cleaned = cleaned.replace(/^\d+\.\s*/, '').trim();
      return cleaned;
    })
    .filter(line => line !== '');
    
  return lines.map(step => {
    let directionText = step;
    let singlePhrase = null;
    const singlePhraseMatch = step.match(/^(.*?)\s*\(Say:\s*["']?(.*?)["']?\)$/i) || step.match(/^(.*?)\s*Say:\s*["']?(.*?)["']?$/i);
    if (singlePhraseMatch) {
      directionText = singlePhraseMatch[1].trim();
      singlePhrase = singlePhraseMatch[2].replace(/^["']|["']$/g, '').trim();
    } else {
      singlePhrase = step.trim();
    }
    return {
      directionText,
      singlePhrase
    };
  });
}

// Pre-load local Speech Emotion Recognition model
console.log("Loading local Speech Emotion Recognition model (onnx-community/wav2vec2-base-Speech_Emotion_Recognition-ONNX)...");
const audioClassifier = await pipeline("audio-classification", "onnx-community/wav2vec2-base-Speech_Emotion_Recognition-ONNX", {
  quantized: true,
  cache_dir: "./.cache"
});
console.log("✓ Speech Emotion Recognition model pre-loaded successfully!");

function getAudioSlice(samples, startTime, endTime) {
  const startIdx = Math.floor(startTime * 16000);
  const endIdx = Math.floor(endTime * 16000);
  const clampedStart = Math.max(0, Math.min(startIdx, samples.length - 1));
  const clampedEnd = Math.max(clampedStart, Math.min(endIdx, samples.length));
  return samples.slice(clampedStart, clampedEnd);
}

function mapEmotionLabel(rawLabel) {
  const upper = rawLabel.toUpperCase();
  switch (upper) {
    case "NEUTRAL":
      return "Calm";
    case "HAPPY":
      return "Happy";
    case "ANGRY":
      return "Agitated";
    case "SAD":
      return "Sad";
    case "FEAR":
      return "Anxious";
    case "DISGUST":
      return "Irritated";
    default:
      return upper.charAt(0) + upper.slice(1).toLowerCase();
  }
}

wss.on("connection", async (ws, req) => {
  console.log("New client connected to proxy server. Authenticating...");

  // Parse query parameters
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const token = url.searchParams.get("token");

  if (!token) {
    console.error("Connection rejected: No token provided");
    ws.close(1008, "Authentication token required");
    return;
  }

  // Verify token with Supabase
  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) {
    console.error("Connection rejected: Invalid token -", error?.message);
    ws.close(1008, "Invalid authentication token");
    return;
  }
  
  console.log(`User authenticated successfully: ${user.id}`);

  // Session State
  let conversationHistory = []; // Array of { role: "Rep" | "Customer", text: string }
  let recentSessionCards = []; // History of suggestions cards generated in this session
  let repSpeakerId = null; // We don't know who the rep is until frontend tells us

  // Raw Audio samples buffers for speech emotion recognition
  let repAudioSamples = [];
  let customerAudioSamples = [];

  // No cooldown active (using paid key)

  const model = url.searchParams.get("model") || "nova-3";
  const language = url.searchParams.get("language") || "en-US";
  const smartFormat = url.searchParams.get("smart_format") !== "false";
  const interimResults = url.searchParams.get("interim_results") !== "false";
  const playbookName = url.searchParams.get("playbook") || "saas";

  console.log(`[Database] Fetching live config for playbook: ${playbookName}`);
  const { data: playbookRow, error: pbError } = await supabase.from('playbooks').select('*').eq('name', playbookName).single();
  if (pbError || !playbookRow) {
    console.error(`[Database] Playbook '${playbookName}' not found. Disconnecting. Error:`, pbError?.message);
    ws.close(1008, "Invalid playbook configuration");
    return;
  }
  
  const { data: categoryRows } = await supabase.from('category_behaviors').select('*').eq('playbook_id', playbookRow.id);
  const { data: keywordRows } = await supabase.from('keyword_bypasses').select('*').eq('playbook_id', playbookRow.id);
  
  const dbCategories = categoryRows || [];
  const dbKeywords = keywordRows || [];

  // Create Deepgram client
  const deepgram = new DeepgramClient({ apiKey: process.env.DEEPGRAM_API_KEY });
  let dgConnection;

  // Initialize Transcript Aggregator
  const aggregator = new TranscriptAggregator({ watchdogTimeout: 2000 });

  aggregator.on('utterance', async (utt) => {
    // Determine speaker role and corresponding audio array
    const isRep = String(utt.speaker) === "0" || (repSpeakerId !== null && String(utt.speaker) === String(repSpeakerId));
    const audioSamples = isRep ? repAudioSamples : customerAudioSamples;

    if (audioSamples && audioSamples.length > 0) {
      const slice = getAudioSlice(audioSamples, utt.start, utt.end);
      if (slice.length > 8000) { // at least 0.5s of audio
        try {
          const result = await audioClassifier(slice, { sampling_rate: 16000 });
          if (result && result.length > 0) {
            const topEmotion = result[0];
            utt.emotion = mapEmotionLabel(topEmotion.label);
            utt.emotionScore = topEmotion.score;
            console.log(`[SER] Speaker ${utt.speaker} (${isRep ? 'Rep' : 'Customer'}): ${utt.emotion} (${(topEmotion.score * 100).toFixed(0)}%)`);
          }
        } catch (serErr) {
          console.error(`[SER] Error during classification:`, serErr.message);
        }
      }
    }

    // Append to conversation history (just store speaker ID, we will map roles dynamically)
    conversationHistory.push({ speaker: utt.speaker, text: utt.text });

    // Keep sliding window of last 10 utterances
    if (conversationHistory.length > 10) {
      conversationHistory.shift();
    }

    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ type: "finalized_utterance", data: utt }));
    }

    // Determine current role to see if we should trigger AI
    let currentRole = "Unknown";
    if (repSpeakerId !== null) {
      currentRole = String(utt.speaker) === String(repSpeakerId) ? "Rep" : "Customer";
    } else {
      currentRole = String(utt.speaker) === "0" ? "Rep" : "Customer";
    }

    console.log(`[Role Mapping] Speaker ${utt.speaker} classified as ${currentRole} (Rep ID: ${repSpeakerId ?? 0})`);

    let matchedKeywordGuidelines = [];

    // 0. UNIFIED KEYWORD SCANNER (Case-Insensitive Bypass Zero-Shot NLI & Guideline Accumulator)
    const playbookBypasses = dbKeywords || [];
    const lowerText = utt.text.toLowerCase();

    const matchedBypassKeywords = new Set();
    let reflexOutput = null;

    for (const b of playbookBypasses) {
      const kws = b.keywords || [b.keyword];
      const matchingKeywords = kws.filter(kw => lowerText.includes(kw.toLowerCase()));
      if (matchingKeywords.length > 0) {
        for (const kw of matchingKeywords) {
          matchedBypassKeywords.add(kw.toLowerCase());
        }
        
        // Handle 4 routing behaviors
        if (b.behavior === "exact_output" && b.guidelineText) {
          reflexOutput = b.guidelineText;
          break; // Stop scanning if we hit an exact output, it overrides everything
        } else if (b.behavior === "exact_output_plus_ai" && b.guidelineText) {
          console.log(`[EventDetector] Reflex Plus AI triggered for keyword bypass.`);
          if (ws.readyState === ws.OPEN) {
             ws.send(JSON.stringify({
                type: "ai_suggestion",
                data: { text: b.guidelineText, timestamp: Date.now(), isReflex: true }
             }));
          }
        } else if (b.behavior === "guideline" && b.guidelineText) {
          matchedKeywordGuidelines.push(b.guidelineText);
        }
        // If behavior === "ai", it's added to matchedBypassKeywords above (bypassing small-talk), but no guideline is pushed.
      }
    }

    if (reflexOutput) {
       console.log(`[EventDetector] Reflex/Exact Output triggered for keyword bypass.`);
       if (ws.readyState === ws.OPEN) {
          ws.send(JSON.stringify({
             type: "ai_suggestion",
             data: { text: reflexOutput, timestamp: Date.now(), isReflex: true }
          }));
       }
       return; // Completely bypass LLM 1 and LLM 2
    }

    // Active core safeguards (excluding dynamically overridden keywords)
    const activeCoreKeywords = CORE_SALES_KEYWORDS.filter(kw => !matchedBypassKeywords.has(kw.toLowerCase()));
    const matchedCore = activeCoreKeywords.filter(kw => lowerText.includes(kw.toLowerCase()));

    // Run EventDetector for both Customer and Rep utterances
    const groqApiKey = process.env.GROQ_API_KEY;

    if (groqApiKey && groqApiKey !== "placeholder") {
      try {
        // Run EventDetector
        const detector = new EventDetector({
          playbook: playbookRow,
          categories: dbCategories,
          keywords: dbKeywords,
          groqApiKey
        });

        console.log(`[EventDetector] Running on ${currentRole} utterance: "${utt.text}"`);
        const detectResult = await detector.detect(utt, conversationHistory, currentRole === "Customer", repSpeakerId);
        console.log(`[EventDetector] Detected Intents:`, JSON.stringify(detectResult.intents));

        // 1. GATEKEEPER / NONE CHECK: Early exit on NONE / no active intents
        if (detectResult.intents.length === 0) {
          // If it was the Rep speaking, we do absolutely nothing (no screen clear)
          if (currentRole === "Rep") {
            return;
          }

          // If Customer said a filler/agreement word, do NOT clear active screen cards
          if (detectResult.source === 'gatekeeper') {
            console.log(`[EventDetector] Customer filler word detected. Keeping current cards on screen.`);
            return;
          }

          // If Customer said a full neutral statement, clear the screen
          console.log(`[EventDetector] Customer neutral statement detected. Sending keep-going signal.`);
          if (ws.readyState === ws.OPEN) {
            ws.send(JSON.stringify({
              type: "ai_suggestion",
              data: { text: "Great job, keep going!", timestamp: Date.now() }
            }));
          }
          return;
        }

        // 2. COGNITIVE ROUTER: Intent-focused suggestion generation
        // Format the history dynamically so retrospective role changes apply to the whole context
        const formattedHistory = conversationHistory.map(h => {
          const isRepSpeaker = repSpeakerId !== null
            ? String(h.speaker) === String(repSpeakerId)
            : String(h.speaker) === "0";
          return `[${isRepSpeaker ? 'Rep' : 'Customer'}]: ${h.text}`;
        }).join("\n");

        const activeIntentCategories = detectResult.intents.map(i => {
          const catRow = dbCategories.find(c => c.category_code === i.cat);
          const friendlyName = catRow && (catRow.label || catRow.description) ? (catRow.label || catRow.description) : i.cat;
          return `${friendlyName}${i.entity ? ` (${i.entity})` : ''}`;
        }).join(", ");

        // Step A: Check for category guideline overrides or custom guideline injections
        let customGuidelinesText = "";
        const categoryGuidelines = [];

        for (const intent of detectResult.intents) {
          const categoryRow = dbCategories.find(c => c.category_code === intent.cat);
          const behavior = categoryRow ? categoryRow.behavior : "ai";
          
          if (behavior === "exact_output") {
            const exactText = categoryRow ? categoryRow.guideline_text : null;
            if (exactText) {
              console.log(`[EventDetector] Category Exact Output triggered for ${intent.cat}.`);
              if (ws.readyState === ws.OPEN) {
                ws.send(JSON.stringify({
                  type: "ai_suggestion",
                  data: { text: exactText, timestamp: Date.now(), isReflex: true }
                }));
              }
              return; // Bypass LLM 2 and RAG
            }
          } else if (behavior === "exact_output_plus_ai") {
            const exactText = categoryRow ? categoryRow.guideline_text : null;
            if (exactText) {
              console.log(`[EventDetector] Category Exact Output Plus AI triggered for ${intent.cat}.`);
              if (ws.readyState === ws.OPEN) {
                ws.send(JSON.stringify({
                  type: "ai_suggestion",
                  data: { text: exactText, timestamp: Date.now(), isReflex: true }
                }));
              }
            }
          } else if (behavior === "guideline") {
            const guide = categoryRow ? categoryRow.guideline_text : null;
            if (guide) {
              categoryGuidelines.push(guide);
            }
          }
        }

        // Combine category guidelines and matched keyword guidelines
        const combinedGuidelines = [
          ...categoryGuidelines,
          ...matchedKeywordGuidelines
        ];

        if (combinedGuidelines.length > 0) {
          customGuidelinesText = "\n" + combinedGuidelines.map(g => `• ${g}`).join("\n");
        }

        let combinedFacts = "";
        
        // Decompose search queries from LLM 1 or fall back to raw utterance
        const searchQueries = (detectResult.suggested_search_queries && detectResult.suggested_search_queries.length > 0)
          ? detectResult.suggested_search_queries
          : [utt.text];

        // Perform Combinatorial Bullet Coverage check against last 5 cards in history
        let matchingHistoryCard = null;
        const candidateCards = recentSessionCards.slice(-5);
        
        for (const card of candidateCards) {
          let allSubQueriesCovered = true;
          
          for (const query of searchQueries) {
            let maxSimilarityForQuery = 0;
            
            // Build candidate embeddings list
            const candidateEmbeddings = [
              card.categoryEmbed,
              ...card.bullets.map(b => b.dirEmbed),
              ...card.bullets.map(b => b.phraseEmbed).filter(Boolean)
            ];
            
            const queryEmbedding = await getEmbedding(query);
            for (const textEmbed of candidateEmbeddings) {
              const sim = cosineSimilarity(queryEmbedding, textEmbed);
              if (sim > maxSimilarityForQuery) {
                maxSimilarityForQuery = sim;
              }
            }
            
            if (maxSimilarityForQuery < 0.88) {
              allSubQueriesCovered = false;
              break;
            }
          }
          
          if (allSubQueriesCovered && searchQueries.length > 0) {
            matchingHistoryCard = card;
            break;
          }
        }

        if (matchingHistoryCard) {
          console.log(`[RAG] Scroll-Back Match Found: All sub-queries covered by Card ${matchingHistoryCard.id}. Bypassing generation.`);
          if (ws.readyState === ws.OPEN) {
            ws.send(JSON.stringify({
              type: "focus_card",
              data: { cardId: matchingHistoryCard.id }
            }));
          }
          return;
        }

        console.log(`[RAG] Executing concurrent lookups for sub-topics:`, searchQueries);

        const lookupPromises = searchQueries.map(async (query) => {
          // 1. Run local RAG query
          const localResults = await queryRAG(query, playbook, 2);
          
          // Determine if this specific sub-query has a confident local hit
          const hasConfidentLocal = localResults && localResults.length > 0 && localResults.some(r => r.score >= 0.60);
          
          // Determine if this query matches a public category requiring web search
          const isPublicQuery = detectResult.intents.some(intent => {
            const isCatMatch = query.toLowerCase().includes(intent.cat.toLowerCase()) ||
                               (intent.entity && query.toLowerCase().includes(intent.entity.toLowerCase()));
            return isCatMatch && categoriesConfig[intent.cat]?.type === "public";
          });

          // Check if it's an unknown competitor entity to force web search
          let forceTavily = false;
          for (const intent of detectResult.intents) {
            if (intent.entity) {
              const entityName = intent.entity.toLowerCase();
              if (query.toLowerCase().includes(entityName)) {
                const isKnown = entityName.includes("salesforce") ||
                                entityName.includes("hubspot") ||
                                entityName.includes("zoho") ||
                                entityName.includes("masai") ||
                                entityName.includes("scaler") ||
                                entityName.includes("simplilearn") ||
                                entityName.includes("intellipaat") ||
                                entityName.includes("rishihood") ||
                                entityName.includes("newton school");
                if (!isKnown) {
                  forceTavily = true;
                  break;
                }
              }
            }
          }

          let webResultsText = "";
          const needsTavily = (isPublicQuery && !hasConfidentLocal) || forceTavily;

          if (needsTavily) {
            console.log(`[RAG] Sub-query "${query}" triggered Tavily web search...`);
            try {
              const rawWebResults = await fetchTavilySearch(query);
              if (rawWebResults && rawWebResults.length > 0) {
                const aligned = [];
                for (const res of rawWebResults) {
                  const relevanceScore = await calculateRelevance(res.content, query);
                  console.log(`[RAG] Tavily relevance score = ${relevanceScore.toFixed(2)} for "${res.content.substring(0, 60)}..."`);
                  if (relevanceScore >= 0.35) {
                    aligned.push(res);
                  }
                }
                if (aligned.length > 0) {
                  webResultsText = aligned.map(r => `Source: ${r.title} (${r.url})\nContent: ${r.content}`).join("\n\n");
                }
              }
            } catch (webErr) {
              console.error(`[RAG] Tavily search failed for "${query}":`, webErr.message);
            }
          }

          return {
            local: localResults || [],
            web: webResultsText
          };
        });

        // Run all search operations concurrently
        const allLookupResults = await Promise.all(lookupPromises);

        // Flatten and deduplicate local RAG facts
        const seenTexts = new Set();
        const uniqueLocalFacts = [];
        let combinedWebSnippet = "";

        for (const res of allLookupResults) {
          for (const fact of res.local) {
            const contextToUse = (fact.metadata && fact.metadata.parent_text) ? fact.metadata.parent_text : fact.text;
            if (!seenTexts.has(contextToUse)) {
              seenTexts.add(contextToUse);
              uniqueLocalFacts.push(contextToUse);
            }
          }
          if (res.web) {
            combinedWebSnippet += (combinedWebSnippet ? "\n\n" : "") + res.web;
          }
        }

        let mappedFacts = uniqueLocalFacts.map(text => `• ${text}`).join("\n");
        
        if (customGuidelinesText) {
          mappedFacts += (mappedFacts ? "\n" : "") + customGuidelinesText;
        }

        combinedFacts = mappedFacts;
        if (combinedWebSnippet) {
          combinedFacts += (combinedFacts ? "\n\n" : "") + `[Real-time Web Search Results]:\n${combinedWebSnippet}`;
        }

        if (!combinedFacts.trim()) {
          combinedFacts = "No specific guidelines or policies found. Provide helpful, polite sales assistance based on general customer objection handling.";
        }

        // Tailor fullPrompt instructions depending on speaker role
        const roleInstruction = currentRole === "Rep"
          ? `The Rep has proactively brought up the topic: ${activeIntentCategories}. Based on the playbook guidelines, generate the relevant details/cues for the Rep to display on their screen.`
          : `Based on the Customer's latest response and active intents, what is your tactical advice for the Rep?`;

        const tailoredPlaybookPrompt = `You are an elite AI Sales Copilot listening to a live sales call, configured for the playbook: "${chosenPlaybook.name}".
        
FACTUAL SALES MANUAL CUES:
${combinedFacts}

YOUR STRICT OUTPUT RULES:
1. Format your response as exactly 1 to 6 short bulleted data facts (maximum of 6 bullets) at the top, and EXACTLY ONE parenthesized quote block at the bottom:
   Format:
   * [Topic Tag] Bullet fact 1 (5-8 words max)
   * [Topic Tag] Bullet fact 2 (5-8 words max)
   (Say: "One natural conversational sentence answering the objection.")
   
   Example:
   * [UGC Degree] Rishihood University Accreditation
   * [Fees Structure] Program cost is 2.25L
   (Say: "Our program is fully UGC-accredited via Rishihood University and costs 2.25L, with scholarships available.")
2. Keep the bulleted facts and the spoken phrase extremely concise (spoken phrase must be 15-20 words max).
3. Do NOT repeat or copy the bullet/fact text word-for-word inside the (Say: "...") parentheses.
4. Do not output any markdown headers, intros, or general text outside this structure.

3. CATEGORY-SPECIFIC RETRIEVAL & GROUNDING RULES:
   - For INTERNAL policy categories (FEES, PLACEMENT, DEGREE, BUY_SIGNAL): 
     You must rely strictly on the provided RAG guidelines under FACTUAL SALES MANUAL CUES. If no relevant local guidelines are provided, do NOT fabricate pricing, eligibility, or policies; instead, output the Defer to follow-up card.
   - For PUBLIC knowledge categories (COMPETITOR, INQUIRY, SWITCHING):
     * If BOTH local RAG guidelines and real-time web search results are provided: You must compare them directly. Contrast the competitor's retrieved details (e.g. competitor fees, reviews, features) or technologies with our specific playbook USPs (e.g. Newton School's fees, mentor quality, placement history) to highlight our advantages.
     * If ONLY web search results are provided (and local RAG cues are empty): Highlight the search facts (e.g. competitor stats, tech specs, salary averages), but do NOT speculate or make up any details about our pricing/features. Present only the searched data and output the Defer to follow-up card for our specific details, or guide the Rep to offer a free Career Counseling Session.
`;

        const fullPrompt = `${tailoredPlaybookPrompt}
        
=== RECENT CONVERSATION ===
${formattedHistory}

[ACTIVE CONVERSATION TOPIC/INTENT]: ${activeIntentCategories}
${roleInstruction}`;

        let advice = "";

        try {
          console.log(`[AI Triggered] Sending context to Groq Llama 3.1 8B (llama-3.1-8b-instant)...`);
          const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${groqApiKey}`
            },
            body: JSON.stringify({
              model: "llama-3.1-8b-instant",
              messages: [
                { role: "user", content: fullPrompt }
              ],
              temperature: 0.1
            })
          });

          if (!response.ok) {
            const errText = await response.text();
            throw new Error(`Groq API Error (${response.status}): ${errText}`);
          }

          const data = await response.json();
          advice = data.choices[0].message.content.trim();
          console.log(`[AI Response] Successfully generated suggestions using Groq Llama 3.1 8B.`);
        } catch (groqErr) {
          console.error(`[AI Triggered] Groq call failed:`, groqErr.message);
        }

        console.log(`[AI Response]:\n${advice}`);

        if (advice && ws.readyState === ws.OPEN) {
          const cardId = `card-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
          
          // Parse steps and compute embeddings for caching
          const parsedBullets = parseBullets(advice);
          const bulletsWithEmbeddings = [];
          
          for (const b of parsedBullets) {
            const dirEmbed = await getEmbedding(b.directionText);
            const phraseEmbed = b.singlePhrase ? await getEmbedding(b.singlePhrase) : null;
            bulletsWithEmbeddings.push({
              ...b,
              dirEmbed,
              phraseEmbed
            });
          }
          
          const categoryEmbed = await getEmbedding(activeIntentCategories);
          
          const cardObj = {
            id: cardId,
            category: activeIntentCategories,
            categoryEmbed,
            directionText: advice,
            bullets: bulletsWithEmbeddings,
            searchQueries: searchQueries,
            timestamp: Date.now()
          };
          
          recentSessionCards.push(cardObj);
          if (recentSessionCards.length > 10) {
            recentSessionCards.shift();
          }

          ws.send(JSON.stringify({
            type: "ai_suggestion",
            data: {
              id: cardId,
              text: advice,
              timestamp: cardObj.timestamp,
              category: activeIntentCategories,
              searchQueries: searchQueries
            }
          }));
        }
      } catch (err) {
        console.error("Pipeline Error:", err);
      }
    }
  });

  try {
    const connectOptions = {
      model,
      language,
      smart_format: smartFormat,
      interim_results: interimResults,
      encoding: 'linear16',
      sample_rate: 16000,
      endpointing: 500, // Enable Deepgram VAD (500ms silence threshold)
      diarize: false, // AI diarization completely disabled
      multichannel: true, // Always use multichannel (Channel 0 = Microphone/Rep, Channel 1 = Speaker/Customer)
      channels: 2, // Always transcribe 2 channels (mic and speaker loopback)
    };

    // Connect to live transcription endpoint
    dgConnection = await deepgram.listen.v1.connect(connectOptions);
    dgConnection.connect();
    await dgConnection.waitForOpen();
    console.log("Connected to Deepgram API.");

    ws.send(JSON.stringify({
      type: "status",
      status: "connected",
      message: `Connected to Deepgram (${model})`
    }));

  } catch (err) {
    console.error("Failed to establish Deepgram connection:", err);
    ws.send(JSON.stringify({ type: "error", message: "Deepgram Connection Failed: " + err.message }));
    ws.close();
    return;
  }

  // Forward transcripts from Deepgram to the browser client
  dgConnection.on("message", (message) => {
    try {
      aggregator.processChunk(message);
    } catch (e) {
      console.error("Aggregator error:", e);
    }

    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ type: "transcript", data: message }));
    }
  });

  dgConnection.on("close", (event) => {
    console.log("Deepgram connection closed:", event);
    aggregator.flush();
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ type: "status", status: "disconnected", message: "Deepgram API disconnected" }));
      ws.close();
    }
  });

  dgConnection.on("error", (err) => {
    console.error("Deepgram connection error:", err);
  });

  // Handle incoming data from the client browser
  ws.on("message", (message, isBinary) => {
    if (isBinary) {
      // Append interleaved Int16 PCM samples to respective channel Float32 buffers
      try {
        const numSamples = message.length / 4; // stereo 16-bit is 4 bytes per frame
        for (let i = 0; i < numSamples; i++) {
          const leftVal = message.readInt16LE(i * 4);
          const rightVal = message.readInt16LE(i * 4 + 2);

          repAudioSamples.push(leftVal / 32768.0);
          customerAudioSamples.push(rightVal / 32768.0);
        }
      } catch (err) {
        console.error("Error unpacking binary PCM packet:", err.message);
      }

      if (dgConnection && dgConnection.readyState === 1) {
        try {
          dgConnection.sendMedia(message);
        } catch (e) {
          console.error("Error sending media to Deepgram:", e.message);
        }
      }
    } else {
      try {
        const payload = JSON.parse(message.toString());
        if (payload.type === "ping") {
          ws.send(JSON.stringify({ type: "pong" }));
        } else if (payload.type === "keepalive") {
          if (dgConnection && dgConnection.readyState === 1) {
            dgConnection.sendKeepAlive({ type: "KeepAlive" });
          }
        } else if (payload.type === "set_rep_speaker") {
          // Identify which speaker is the rep from the UI
          repSpeakerId = payload.speaker_id;
          console.log(`[Session] Speaker ${repSpeakerId} marked as Sales Rep.`);
        }
      } catch (e) {
        console.error("Error parsing string message from client:", e.message);
      }
    }
  });

  // Cleanup on client disconnect
  ws.on("close", () => {
    console.log("Client browser disconnected.");
    aggregator.flush();
    if (dgConnection) {
      try { dgConnection.close(); } catch (e) { }
    }
  });
});

server.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
