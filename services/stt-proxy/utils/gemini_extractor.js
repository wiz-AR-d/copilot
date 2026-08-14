import { GoogleGenAI, Type } from '@google/genai';

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    checklist_steps: {
      type: Type.ARRAY,
      description: "Chronological sales stages or steps extracted from the document (e.g. Discovery, Pitch, Pricing).",
      items: { type: Type.STRING }
    },
    category_rules: {
      type: Type.ARRAY,
      description: "General conversational behavioral rules mapped to broad intents.",
      items: {
        type: Type.OBJECT,
        properties: {
          category_code: {
            type: Type.STRING,
            description: "Must be one of the 11 defaults: BUDGET, TIMELINE, SWITCHING, COMPETITOR, BUY_SIGNAL, INQUIRY, FEES, PLACEMENT, DEGREE, CLIENT_PROFILE, NONE. Or use CUSTOM if it absolutely does not fit."
          },
          custom_category_name: {
            type: Type.STRING,
            description: "Required ONLY if category_code is CUSTOM. A short, capitalized name (e.g. SHIPPING_DELAYS)."
          },
          custom_category_description: {
            type: Type.STRING,
            description: "Required ONLY if category_code is CUSTOM. A 1-sentence description of the intent."
          },
          guideline_text: {
            type: Type.STRING,
            description: "The behavioral rule the sales rep must follow."
          }
        },
        required: ["category_code", "guideline_text"]
      }
    },
    keyword_bypasses: {
      type: Type.ARRAY,
      description: "Rules tied to highly specific nouns, entities, or competitor names. Do NOT put these in category_rules.",
      items: {
        type: Type.OBJECT,
        properties: {
          keyword: {
            type: Type.STRING,
            description: "The specific noun, product, or competitor name."
          },
          guideline_text: {
            type: Type.STRING,
            description: "The behavioral rule when this keyword is mentioned."
          }
        },
        required: ["keyword", "guideline_text"]
      }
    }
  },
  required: ["checklist_steps", "category_rules", "keyword_bypasses"]
};

const SYSTEM_PROMPT = `You are an elite AI system designed to digitize B2B sales playbooks. Read the provided sales manual text and extract all behavioral rules and instructions.

You must output a strict JSON object containing three arrays: checklist_steps, category_rules, and keyword_bypasses.

1. checklist_steps: Extract the high-level sequential phases of the sales call if present.
2. category_rules: Extract general conversational rules that apply broadly to intents/objections. Try to map every rule to one of the 11 Default Categories (BUDGET, TIMELINE, SWITCHING, COMPETITOR, BUY_SIGNAL, INQUIRY, FEES, PLACEMENT, DEGREE, CLIENT_PROFILE, NONE). Crucial Exception: If you find an important behavioral rule that absolutely DOES NOT fit into any of the 11 defaults, use category_code "CUSTOM" and provide custom_category_name and custom_category_description.
3. keyword_bypasses: Specific nouns, brand names, or competitor names. DO NOT put specific nouns into category_rules.

Rules in keyword_bypasses and category_rules MUST be mutually exclusive.`;

export async function extractPlaybookRules(text) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is missing. Cannot extract playbook rules.");
  }
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

  try {
    console.log(`[GeminiExtractor] Sending text to Gemini 2.5 Pro for extraction (Length: ${text.length} chars)`);
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: text,
      config: {
        systemInstruction: SYSTEM_PROMPT,
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
        temperature: 0.1,
      }
    });

    const parsed = JSON.parse(response.text);
    return parsed;
  } catch (error) {
    console.error("[GeminiExtractor] Extraction failed:", error);
    throw new Error("Failed to extract playbook rules via AI.");
  }
}
