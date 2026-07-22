import React, { useState, useEffect, useRef } from 'react';
import { pipeline, env } from '@xenova/transformers';
import { supabase } from './supabase';
import './App.css';

// Production configuration: Change this URL to your hosted domain (e.g., https://app.closeiq.in) when deploying
const DASHBOARD_URL = 'http://localhost:5174';

// Disable loading local models since we are fetching from huggingface
env.allowLocalModels = false;
env.backends.onnx.wasm.proxy = false;
env.backends.onnx.wasm.numThreads = 1;

// Helper to load from localStorage
const loadState = (key, defaultValue) => {
  try {
    const stored = localStorage.getItem(key);
    if (stored !== null) {
      return JSON.parse(stored);
    }
  } catch (e) {
    console.warn("Failed to load state from localStorage:", e);
  }
  return defaultValue;
};

// Helper to save to localStorage
const saveState = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn("Failed to save state to localStorage:", e);
  }
};


const PLAYBOOK_CHECKLISTS = {
  newtonschool: [
    { id: 'ns-intro', title: 'Rapport & Introduction', description: 'Introduce Newton School and establish positive tone', keywords: ['hello', 'welcome', 'newton school', 'introduce', 'doing', 'today'] },
    { id: 'ns-needs', title: 'Probe Career Background', description: 'Ask about current tech education or placement status', keywords: ['education', 'placement', 'college', 'job', 'seeking', 'background'] },
    { id: 'ns-value', title: 'Explain Rishihood UGC Degree', description: 'Mention Rishihood University accreditation details', keywords: ['ugc', 'degree', 'accredited', 'rishihood', 'university', 'recognized'] },
    { id: 'ns-financing', title: 'Discuss Fees & EMI Options', description: 'Explain NSDC scholarship discount and up to 36m EMIs', keywords: ['fee', 'pricing', 'scholarship', 'nsdc', 'emi', 'months', 'installment'] },
    { id: 'ns-placement', title: 'Pitch Placement Grooming', description: 'Detail MNC partnerships (Amazon, IBM) and expert mentorship', keywords: ['grooming', 'mentorship', 'placement', 'partner', 'company', 'amazon', 'ibm'] },
    { id: 'ns-close', title: 'Next Steps / CTA Close', description: 'Guide prospect to fill out the enrollment application', keywords: ['apply', 'register', 'next step', 'enroll', 'process', 'form'] }
  ],
  saas: [
    { id: 'saas-intro', title: 'Welcome & Value Pitch', description: 'Explain high-level value proposition of our software', keywords: ['welcome', 'value', 'software', 'platform', 'tool', 'business'] },
    { id: 'saas-needs', title: 'Determine Core Paint Point', description: 'Ask about current team operations bottlenecks', keywords: ['operation', 'bottleneck', 'pain point', 'difficulty', 'process', 'workflow'] },
    { id: 'saas-demo', title: 'Schedule Interactive Demo', description: 'Propose a live walkthrough of main dashboard modules', keywords: ['demo', 'walkthrough', 'schedule', 'dashboard', 'preview', 'tour'] },
    { id: 'saas-pricing', title: 'Outline SaaS Subscription Tier', description: 'Describe monthly user licensing and support tiers', keywords: ['pricing', 'subscription', 'monthly', 'user', 'license', 'tier'] },
    { id: 'saas-close', title: 'Confirm Trial Activation', description: 'Guide user to activate 14-day free sandbox tier', keywords: ['sandbox', 'trial', 'free', 'activate', 'signup', 'confirm'] }
  ],
  insurance: [
    { id: 'ins-intro', title: 'Rapport & Identity Check', description: 'Verify name and verify current insurance status', keywords: ['verification', 'identity', 'insurance', 'current', 'policy', 'agent'] },
    { id: 'ins-probe', title: 'Assess Risk Profile', description: 'Gather details on health, vehicle, or business assets', keywords: ['health', 'vehicle', 'car', 'business', 'assets', 'risk', 'profile'] },
    { id: 'ins-plan', title: 'Explain Deductibles & Limits', description: 'Break down out-of-pocket premium thresholds', keywords: ['premium', 'deductible', 'out-of-pocket', 'coverage', 'limit', 'policy'] },
    { id: 'ins-close', title: 'Send Bound Quote Proposal', description: 'Secure email address and finalize customized quote package', keywords: ['quote', 'email', 'send', 'proposal', 'customized', 'sign'] }
  ],
  realestate: [
    { id: 're-intro', title: 'Greet & Location Filters', description: 'Establish budget ranges and preferred neighborhoods', keywords: ['budget', 'neighborhood', 'location', 'preferred', 'greet', 'welcome'] },
    { id: 're-needs', title: 'Filter Property Specs', description: 'Inquire on bedroom counts, parking, and square footage', keywords: ['bedroom', 'parking', 'square feet', 'specs', 'filter', 'requirement'] },
    { id: 're-financial', title: 'Mortgage Pre-Approval Query', description: 'Ask if buyer has secured lender credit validation', keywords: ['mortgage', 'pre-approval', 'credit', 'lender', 'financing', 'loan'] },
    { id: 're-visit', title: 'Schedule Site Inspection Visit', description: 'Establish appointment schedule for next weekend visits', keywords: ['schedule', 'visit', 'inspection', 'appointment', 'weekend', 'viewing'] }
  ]
};

export default function App() {
  // Config States
  const [model, setModel] = useState(() => loadState('cluely_model', 'nova-3'));
  const [language, setLanguage] = useState(() => loadState('cluely_language', 'en-US'));
  const [smartFormat, setSmartFormat] = useState(() => loadState('cluely_smartFormat', true));
  const [interimResults, setInterimResults] = useState(() => loadState('cluely_interimResults', true));

  // Connection & Recording States
  const [isRecording, setIsRecording] = useState(false);
  const [packetCount, setPacketCount] = useState(0);
  const [status, setStatus] = useState({
    mic: 'ready', // 'ready', 'requested', 'allowed', 'blocked'
    server: 'disconnected', // 'disconnected', 'connecting', 'connected'
    deepgram: 'ready', // 'ready', 'connecting', 'live', 'disconnected'
  });
  const [errorMessage, setErrorMessage] = useState('');

  // Chat & Transcript States
  const [utterances, setUtterances] = useState(() => loadState('cluely_utterances', []));
  const [interimText, setInterimText] = useState('');
  const [repSpeakerId, setRepSpeakerId] = useState(() => loadState('cluely_repSpeakerId', 0));

  // Copilot HUD States
  const [suggestions, setSuggestions] = useState(() => loadState('cluely_suggestions', []));
  const [focusQueue, setFocusQueue] = useState(() => loadState('cluely_focusQueue', []));
  const [completedCardIds, setCompletedCardIds] = useState(() => new Set(loadState('cluely_completedCardIds', [])));
  const [embedder, setEmbedder] = useState(null);
  const [matchScore, setMatchScore] = useState(0); // For UI visualization
  const [animatingCardId, setAnimatingCardId] = useState(null); // For slide-away animation
  const [playbook, setPlaybook] = useState(() => loadState('cluely_playbook', 'saas'));
  const [flashSuggestion, setFlashSuggestion] = useState(false);
  const [backgroundStatus, setBackgroundStatus] = useState(() => loadState('cluely_backgroundStatus', 'Monitoring conversation...'));
  const [scrollMode, setScrollMode] = useState(() => loadState('cluely_scrollMode', 'aggressive')); // 'aggressive' or 'gated'
  const [focusedCardId, setFocusedCardId] = useState(() => loadState('cluely_focusedCardId', null));
  const [resumeTargetCardId, setResumeTargetCardId] = useState(null);

  // Auto-detect extension sidepanel view mode
  const [viewMode, setViewMode] = useState(() => {
    if (typeof window !== 'undefined' && (window.location.protocol === 'chrome-extension:' || window.location.search.includes('view=sidebar'))) {
      return 'sidebar_only';
    }
    return 'sidebar_only'; // Default to sidebar HUD mode for extension setup
  });

  const [sidepanelTab, setSidepanelTab] = useState('hud'); // 'hud' or 'transcript'
  const [theme, setTheme] = useState(() => loadState('cluely_theme', 'light'));

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.body.className = `theme-${theme}`;
    }
  }, [theme]);

  const toggleTheme = () => {
    const nextTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(nextTheme);
    saveState('cluely_theme', nextTheme);
  };

  const [user, setUser] = useState(() => loadState('cluely_user', null));
  const [currentSession, setCurrentSession] = useState(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [signUpSubmitted, setSignUpSubmitted] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loginSuccess, setLoginSuccess] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [playbookSubmenuOpen, setPlaybookSubmenuOpen] = useState(false);

  const DISALLOWED_FREE_DOMAINS = [
    'gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com',
    'aol.com', 'protonmail.com', 'proton.me', 'mail.com', 'zoho.com',
    'gmx.com', 'yandex.com', 'live.com'
  ];

  useEffect(() => {
    // 1. Initial sync load from chrome.storage.local on mount
    chrome.storage.local.get(['closeiq_session'], (result) => {
      const extSession = result.closeiq_session;
      if (extSession) {
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (session?.access_token !== extSession?.access_token) {
            supabase.auth.setSession({
              access_token: extSession.access_token,
              refresh_token: extSession.refresh_token
            });
          }
        });
      }
    });

    // 2. Listen to Supabase Auth session changes and update state & chrome.storage.local
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      setCurrentSession(session);
      
      // Save session to chrome.storage.local to sync with web dashboard
      chrome.storage.local.get(['closeiq_session'], (result) => {
        if (result.closeiq_session?.access_token !== session?.access_token) {
          chrome.storage.local.set({ closeiq_session: session });
        }
      });

      if (session?.user) {
        const email = session.user.email;
        const domain = email ? email.split('@')[1] : '';
        const companyRaw = domain ? domain.split('.')[0] : 'Work';
        const formattedCompany = companyRaw.charAt(0).toUpperCase() + companyRaw.slice(1);
        const userData = {
          email,
          domain,
          company: formattedCompany,
          initials: email ? email.charAt(0).toUpperCase() : 'U'
        };
        setUser(userData);
        saveState('cluely_user', userData);
      } else {
        setUser(null);
        saveState('cluely_user', null);
      }
    });

    // 3. Listen to external changes from chrome.storage.local (sent by the content script)
    const handleStorageChange = (changes, areaName) => {
      if (areaName === 'local' && changes.closeiq_session) {
        const newSession = changes.closeiq_session.newValue;
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (session?.access_token !== newSession?.access_token) {
            console.log("[CloseIQ Extension] Syncing auth session from web tab");
            if (newSession) {
              supabase.auth.setSession({
                access_token: newSession.access_token,
                refresh_token: newSession.refresh_token
              });
            } else {
              supabase.auth.signOut();
              setUser(null);
              saveState('cluely_user', null);
            }
          }
        });
      }
    };
    chrome.storage.onChanged.addListener(handleStorageChange);

    return () => {
      authListener?.subscription?.unsubscribe();
      chrome.storage.onChanged.removeListener(handleStorageChange);
    };
  }, []);

  const handleWorkEmailLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoginSuccess('');

    const trimmed = loginEmail.trim().toLowerCase();
    const parts = trimmed.split('@');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      setLoginError('Please enter a valid email address.');
      return;
    }

    const domain = parts[1];
    if (DISALLOWED_FREE_DOMAINS.includes(domain)) {
      setLoginError('Personal webmail domains (Gmail, Yahoo, Outlook, etc.) are not supported. Please log in with your company work email (e.g. alex@acme.com).');
      return;
    }

    if (!loginPassword) {
      setLoginError('Please enter a password.');
      return;
    }

    setLoginLoading(true);
    try {
      const companyRaw = domain.split('.')[0];
      const formattedCompany = companyRaw.charAt(0).toUpperCase() + companyRaw.slice(1);
      
      if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email: trimmed,
          password: loginPassword,
          options: {
            data: { company: formattedCompany, domain: domain }
          }
        });
        if (error) {
          setLoginError(error.message);
        } else {
          setSignUpSubmitted(true);
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: trimmed,
          password: loginPassword
        });

        if (error) {
          if (error.message?.toLowerCase().includes('email not confirmed')) {
            setLoginError('Your email is not confirmed yet. Please check your inbox and click the verification link, then log in.');
          } else {
            setLoginError(error.message);
          }
        } else {
          const userData = {
            email: trimmed,
            domain,
            company: formattedCompany,
            initials: trimmed.charAt(0).toUpperCase()
          };
          setUser(userData);
          saveState('cluely_user', userData);
        }
      }
    } catch (err) {
      console.warn("Authentication error:", err);
      setLoginError(err.message || 'Authentication error.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
    } catch (e) {
      console.warn("Supabase signout notice:", e);
    }
    setUser(null);
    saveState('cluely_user', null);
    setUserMenuOpen(false);
    setPlaybookSubmenuOpen(false);
  };

  const [gestureStartX, setGestureStartX] = useState(null);
  const wheelCooldownRef = useRef(false);

  const handlePointerDown = (e) => {
    setGestureStartX(e.clientX);
  };

  const handlePointerUp = (e) => {
    if (gestureStartX === null) return;
    const deltaX = e.clientX - gestureStartX;
    if (deltaX > 15) {
      // Swiped right -> Live Feed / Transcript
      setSidepanelTab('transcript');
    } else if (deltaX < -15) {
      // Swiped left -> Default HUD Cues
      setSidepanelTab('hud');
    }
    setGestureStartX(null);
  };

  const handleWheelGesture = (e) => {
    if (wheelCooldownRef.current) return;
    if (Math.abs(e.deltaX) > 10) {
      if (e.deltaX > 10) {
        // Trackpad swiped right -> Live Feed / Transcript
        setSidepanelTab('transcript');
      } else if (e.deltaX < -10) {
        // Trackpad swiped left -> Default HUD Cues
        setSidepanelTab('hud');
      }
      wheelCooldownRef.current = true;
      setTimeout(() => {
        wheelCooldownRef.current = false;
      }, 250);
    }
  };

  // Force sidepanel layout recalculation on mount to guarantee perfect fitting on first open
  useEffect(() => {
    const timer = setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 50);
    return () => clearTimeout(timer);
  }, []);

  // Handle native microphone permissions check-in when opened as a full tab
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('request_permission=true')) {
      console.log("[PermissionRequest] Prompting for microphone access...");
      navigator.mediaDevices.getUserMedia({ audio: true })
        .then((stream) => {
          console.log("[PermissionRequest] Microphone permission granted.");
          stream.getTracks().forEach(track => track.stop());
          // Close the permission request tab automatically
          window.close();
        })
        .catch((err) => {
          console.error("[PermissionRequest] Microphone permission denied:", err);
        });
    }
  }, []);

  // Call Checklist States
  const [checklistItems, setChecklistItems] = useState([]);
  const [checklistEmbeddings, setChecklistEmbeddings] = useState({});

  // Initialize checklist items when playbook changes
  useEffect(() => {
    const defaultChecklist = PLAYBOOK_CHECKLISTS[playbook] || [];
    setChecklistItems(defaultChecklist.map(item => ({ ...item, completed: false })));
  }, [playbook]);

  // Pre-generate checklist item embeddings for semantic matching
  useEffect(() => {
    if (!embedder || checklistItems.length === 0) return;
    
    const embedChecklist = async () => {
      const newEmbeds = { ...checklistEmbeddings };
      let updated = false;
      for (const item of checklistItems) {
        if (!newEmbeds[item.id]) {
          try {
            const textToEmbed = `${item.title} ${item.description}`;
            const embedOut = await embedder(textToEmbed, { pooling: 'mean', normalize: true });
            newEmbeds[item.id] = Array.from(embedOut.data);
            updated = true;
          } catch (e) {
            console.error(`Failed to embed checklist item ${item.id}:`, e);
          }
        }
      }
      if (updated) {
        setChecklistEmbeddings(newEmbeds);
      }
    };
    embedChecklist();
  }, [checklistItems, embedder]);

  // Sync state refs to prevent stale closure bugs in asynchronous timeouts and callbacks
  const completedCardIdsRef = useRef(completedCardIds);
  useEffect(() => {
    completedCardIdsRef.current = completedCardIds;
  }, [completedCardIds]);

  const focusQueueRef = useRef(focusQueue);
  useEffect(() => {
    focusQueueRef.current = focusQueue;
  }, [focusQueue]);

  const scrollModeRef = useRef(scrollMode);
  useEffect(() => {
    scrollModeRef.current = scrollMode;
  }, [scrollMode]);

  const focusedCardIdRef = useRef(focusedCardId);
  useEffect(() => {
    focusedCardIdRef.current = focusedCardId;
  }, [focusedCardId]);

  const checklistItemsRef = useRef(checklistItems);
  useEffect(() => {
    checklistItemsRef.current = checklistItems;
  }, [checklistItems]);


  const resumeTargetCardIdRef = useRef(resumeTargetCardId);
  useEffect(() => {
    resumeTargetCardIdRef.current = resumeTargetCardId;
  }, [resumeTargetCardId]);

  // Refs for Web Audio API & WebSocket
  const socketRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const processorNodeRef = useRef(null);
  const isSendingRef = useRef(false);
  const flashTimeoutRef = useRef(null);
  const audioStreamRef = useRef(null);
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const canvasRef = useRef(null);
  const animationFrameRef = useRef(null);
  
  // Auto-scroll refs
  const transcriptEndRef = useRef(null);
  const suggestionsEndRef = useRef(null);
  const isScrollingRef = useRef(false);

  // Initialize lastProcessedUtteranceIdRef from the loaded utterances history to survive reloads
  const initialUtterances = loadState('cluely_utterances', []);
  const lastProcessedUtteranceIdRef = useRef(initialUtterances.length > 0 ? initialUtterances[initialUtterances.length - 1].id : null);

  // Auto-scroll transcript on new items
  useEffect(() => {
    if (transcriptEndRef.current) {
      transcriptEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [utterances, interimText]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopRecordingSession();
      if (flashTimeoutRef.current) clearTimeout(flashTimeoutRef.current);
    };
  }, []);

  // Load Transformers.js Embedder on mount
  useEffect(() => {
    const initEmbedder = async () => {
      try {
        console.log("Loading all-MiniLM-L6-v2 embedding model...");
        // Use quantized INT8 for extreme speed
        const extractor = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
          quantized: true,
        });
        setEmbedder(() => extractor);
        console.log("Embedding model loaded successfully!");
      } catch (err) {
        console.error("Failed to load embedding model:", err);
      }
    };
    initEmbedder();
  }, []);

  // Persist states to localStorage
  useEffect(() => { localStorage.setItem('cluely_model', JSON.stringify(model)); }, [model]);
  useEffect(() => { localStorage.setItem('cluely_backgroundStatus', JSON.stringify(backgroundStatus)); }, [backgroundStatus]);
  useEffect(() => { localStorage.setItem('cluely_language', JSON.stringify(language)); }, [language]);
  useEffect(() => { localStorage.setItem('cluely_smartFormat', JSON.stringify(smartFormat)); }, [smartFormat]);
  useEffect(() => { localStorage.setItem('cluely_interimResults', JSON.stringify(interimResults)); }, [interimResults]);
  useEffect(() => { localStorage.setItem('cluely_repSpeakerId', JSON.stringify(repSpeakerId)); }, [repSpeakerId]);
  useEffect(() => { localStorage.setItem('cluely_playbook', JSON.stringify(playbook)); }, [playbook]);
  useEffect(() => { localStorage.setItem('cluely_utterances', JSON.stringify(utterances)); }, [utterances]);
  useEffect(() => { localStorage.setItem('cluely_suggestions', JSON.stringify(suggestions)); }, [suggestions]);
  useEffect(() => { localStorage.setItem('cluely_focusQueue', JSON.stringify(focusQueue)); }, [focusQueue]);
  useEffect(() => { 
    localStorage.setItem('cluely_completedCardIds', JSON.stringify(Array.from(completedCardIds))); 
  }, [completedCardIds]);
  useEffect(() => { localStorage.setItem('cluely_scrollMode', JSON.stringify(scrollMode)); }, [scrollMode]);
  useEffect(() => { localStorage.setItem('cluely_focusedCardId', JSON.stringify(focusedCardId)); }, [focusedCardId]);

  // Cosine similarity helper for embedding vector comparisons
  const cosineSimilarity = (vecA, vecB) => {
    if (!vecA || !vecB || vecA.length !== vecB.length) return 0;
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < vecA.length; i++) {
      dotProduct += vecA[i] * vecB[i];
      normA += vecA[i] * vecA[i];
      normB += vecB[i] * vecB[i];
    }
    if (normA === 0 || normB === 0) return 0;
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  };

  // Jaccard similarity word overlap helper to prevent duplicate suggestions
  const getWordOverlap = (str1, str2) => {
    if (!str1 || !str2) return 0;
    
    const normalize = (s) => {
      return s.toLowerCase()
        .replace(/\b(lakhs|lakh|lac|l)\b/g, 'lakh')
        .replace(/\b(rupees|rs|inr)\b/g, 'rupees')
        .replace(/\b(percent|pc)\b/g, 'percent')
        .replace(/\b(actually|just|our|but|with|the|after|before|right|and|thats|is|are|a|for|to|it|its|have|has|we|you|your|on|an)\b/g, '')
        .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?]/g, '')
        .trim();
    };
    
    const clean1 = normalize(str1);
    const clean2 = normalize(str2);
    
    const words1 = new Set(clean1.split(/\s+/).filter(w => w.length > 0));
    const words2 = new Set(clean2.split(/\s+/).filter(w => w.length > 0));
    
    if (words1.size === 0 || words2.size === 0) return 0;
    
    let intersection = 0;
    for (const w of words1) {
      if (words2.has(w)) {
        intersection++;
      }
    }
    const union = words1.size + words2.size - intersection;
    return intersection / union;
  };

  const suggestionsContainerRef = useRef(null);
  const scrollTimeoutRef = useRef(null);
  const isProgrammaticScrollingRef = useRef(false);

  const triggerFocusOnCard = (cardId) => {
    setFocusedCardId(cardId);
    
    setTimeout(() => {
      const container = suggestionsContainerRef.current;
      if (!container) return;
      const cardIndex = focusQueueRef.current.findIndex(c => c.id === cardId);
      if (cardIndex === -1) return;
      
      const cardHeight = 300;
      const gap = 12;
      const targetScrollTop = Math.max(0, (cardIndex - 1) * (cardHeight + gap));
      
      isProgrammaticScrollingRef.current = true;
      container.scrollTo({ top: targetScrollTop, behavior: 'smooth' });
      
      setTimeout(() => {
        isProgrammaticScrollingRef.current = false;
      }, 500);
    }, 80);
  };

  const handleSuggestionsScroll = () => {
    if (isProgrammaticScrollingRef.current) return;

    if (scrollTimeoutRef.current) {
      clearTimeout(scrollTimeoutRef.current);
    }

    scrollTimeoutRef.current = setTimeout(() => {
      const container = suggestionsContainerRef.current;
      if (!container || focusQueueRef.current.length === 0) return;

      const cardHeight = 300;
      const gap = 12;
      const itemHeight = cardHeight + gap;
      const scrollTop = container.scrollTop;

      // Find nearest index to snap
      const nearestIndex = Math.round(scrollTop / itemHeight);
      const targetScrollTop = nearestIndex * itemHeight;

      // Snap scroll
      isProgrammaticScrollingRef.current = true;
      container.scrollTo({ top: targetScrollTop, behavior: 'smooth' });
      
      setTimeout(() => {
        isProgrammaticScrollingRef.current = false;
      }, 500);

      // Focus card in Slot 2 (nearestIndex + 1)
      const targetCardIndex = Math.min(focusQueueRef.current.length - 1, nearestIndex + 1);
      if (targetCardIndex >= 0) {
        const targetCard = focusQueueRef.current[targetCardIndex];
        setFocusedCardId(targetCard.id);
      }
    }, 1000);
  };

  // Default focus to last card if none set
  useEffect(() => {
    if (focusQueue.length > 0 && !focusedCardIdRef.current) {
      const lastCard = focusQueue[focusQueue.length - 1];
      setFocusedCardId(lastCard.id);
    }
  }, [focusQueue]);

  // Watch for Card Completion auto-scroll forward or resume backtrack card
  useEffect(() => {
    if (focusQueue.length === 0 || !focusedCardId) return;

    const currentCard = focusQueue.find(c => c.id === focusedCardId);
    if (!currentCard) return;

    const isCurrentCardFullyCompleted = currentCard.bullets && currentCard.bullets.length > 0 && currentCard.bullets.every(b => b.completed);
    
    if (isCurrentCardFullyCompleted) {
      // Check if there is a pending resume target card from a backtrack scroll
      const resumeId = resumeTargetCardIdRef.current;
      const resumeCardExists = focusQueue.some(c => c.id === resumeId);
      
      if (resumeId && resumeCardExists) {
        console.log(`[Focus] Active card ${focusedCardId} fully completed. Resuming focus to original card: ${resumeId}.`);
        setResumeTargetCardId(null); // Clear the target
        triggerFocusOnCard(resumeId);
      } else {
        // Fallback: search forward for the next incomplete card in chronology
        const currentIndex = focusQueue.indexOf(currentCard);
        const nextIncompleteCard = focusQueue.slice(currentIndex + 1).find(c => c.bullets && c.bullets.some(b => !b.completed));
        
        if (nextIncompleteCard) {
          console.log(`[Focus] Active card ${focusedCardId} fully completed. Auto-scrolling to next card ${nextIncompleteCard.id}.`);
          triggerFocusOnCard(nextIncompleteCard.id);
        }
      }
    }
  }, [focusQueue, focusedCardId]);


  // Sync speaker ID to websocket when updated in UI
  useEffect(() => {
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN && repSpeakerId !== null) {
      socketRef.current.send(JSON.stringify({ type: 'set_rep_speaker', speaker_id: repSpeakerId }));
    }
  }, [repSpeakerId]);

  const isMatchTransitioningRef = useRef(false);

  // Semantic Matching Engine (Smart Out-Of-Order)
  useEffect(() => {
    const checkSemanticMatch = async () => {
      if (!embedder || utterances.length === 0 || focusQueue.length === 0) return;
      if (isMatchTransitioningRef.current) return;

      const latestUtt = utterances[utterances.length - 1];
      
      // Prevent matching against the same utterance multiple times (especially when scrolling up)
      if (lastProcessedUtteranceIdRef.current === latestUtt.id) return;

      const isRep = repSpeakerId !== null ? String(latestUtt.speaker) === String(repSpeakerId) : false;
      
      // Only check if the Rep just spoke
      if (!isRep) return;

      // Mark this utterance as processed
      lastProcessedUtteranceIdRef.current = latestUtt.id;

      try {
        const repEmbedOut = await embedder(latestUtt.text, { pooling: 'mean', normalize: true });
        const repVec = Array.from(repEmbedOut.data);

        // --- CHECK PLAYBOOK CHECKLIST ITEMS ---
        const currentChecklist = checklistItemsRef.current;
        for (const item of currentChecklist) {
          if (item.completed) continue;
          
          const itemVec = checklistEmbeddings[item.id];
          if (!itemVec) continue;
          
          const sim = cosineSimilarity(repVec, itemVec);
          const hasKeywordMatch = item.keywords && item.keywords.some(kw => 
            latestUtt.text.toLowerCase().includes(kw.toLowerCase())
          );
          
          if (sim > 0.62 || (sim > 0.48 && hasKeywordMatch)) {
            console.log(`[Checklist Match] Item: "${item.title}" matched (Sim: ${sim.toFixed(2)}, Keyword: ${hasKeywordMatch})`);
            
            setTimeout(() => {
              setChecklistItems(prev => prev.map(cli => 
                cli.id === item.id ? { ...cli, completed: true } : cli
              ));
            }, 1000);
          }
        }

        // Check against the consolidated exactResponse phrase of all cards that are NOT fully completed
        let bestCardMatch = null;
        let maxCardSim = 0;

        // Check against individual bullets of all incomplete cards
        let bestBulletMatch = null;
        let maxBulletSim = 0;

        for (const card of focusQueueRef.current) {
          const isCardCompleted = completedCardIdsRef.current.has(card.id);
          if (isCardCompleted) continue;
          
          // A. Check card-level exactResponse
          const phrase = card.exactResponse;
          if (phrase) {
            const phraseEmbedOut = await embedder(phrase, { pooling: 'mean', normalize: true });
            const phraseVec = Array.from(phraseEmbedOut.data);
            const sim = cosineSimilarity(repVec, phraseVec);
            if (sim > maxCardSim) {
              maxCardSim = sim;
              bestCardMatch = card;
            }
          }

          // B. Check bullet-level directionText
          if (card.bullets) {
            for (const bullet of card.bullets) {
              if (bullet.completed) continue;
              const bulletText = bullet.directionText;
              if (bulletText) {
                const bulletEmbedOut = await embedder(bulletText, { pooling: 'mean', normalize: true });
                const bulletVec = Array.from(bulletEmbedOut.data);
                const sim = cosineSimilarity(repVec, bulletVec);
                if (sim > maxBulletSim) {
                  maxBulletSim = sim;
                  bestBulletMatch = { card, bullet };
                }
              }
            }
          }
        }

        const maxSim = Math.max(maxCardSim, maxBulletSim);
        setMatchScore(maxSim);
        console.log(`Max Card Sim: ${maxCardSim.toFixed(2)}, Max Bullet Sim: ${maxBulletSim.toFixed(2)}`);

        if (maxCardSim >= maxBulletSim && maxCardSim > 0.65 && bestCardMatch) {
          console.log(`Match threshold exceeded for Card exactResponse: ${bestCardMatch.id}. Delaying completion and focus by 1s...`);
          isMatchTransitioningRef.current = true;
          
          setTimeout(() => {
            setFocusQueue(prev => {
              return prev.map(c => {
                if (c.id === bestCardMatch.id) {
                  return {
                    ...c,
                    bullets: c.bullets.map(b => ({ ...b, completed: true }))
                  };
                }
                return c;
              });
            });

            setCompletedCardIds(prevSet => {
              const newSet = new Set(prevSet);
              newSet.add(bestCardMatch.id);
              return newSet;
            });

            // Detect backtracking
            const queue = focusQueueRef.current;
            const currentFocusedIndex = queue.findIndex(c => c.id === focusedCardIdRef.current);
            const matchedIndex = queue.findIndex(c => c.id === bestCardMatch.id);
            
            if (matchedIndex !== -1 && currentFocusedIndex !== -1 && matchedIndex < currentFocusedIndex) {
              console.log(`[Backtrack] Capturing resume target card ID: ${focusedCardIdRef.current}`);
              setResumeTargetCardId(focusedCardIdRef.current);
            }

            triggerFocusOnCard(bestCardMatch.id);
            setMatchScore(0);
            isMatchTransitioningRef.current = false;
          }, 1000);

        } else if (maxBulletSim > 0.65 && bestBulletMatch) {
          console.log(`Match threshold exceeded for Bullet: ${bestBulletMatch.bullet.id} on Card ${bestBulletMatch.card.id}. Delaying completion by 1s...`);
          isMatchTransitioningRef.current = true;
          
          setTimeout(() => {
            setFocusQueue(prev => {
              return prev.map(c => {
                if (c.id === bestBulletMatch.card.id) {
                  const updatedBullets = c.bullets.map(b => {
                    if (b.id === bestBulletMatch.bullet.id) {
                      return { ...b, completed: true };
                    }
                    return b;
                  });

                  // Check if all bullets are now completed
                  const allDone = updatedBullets.every(b => b.completed);
                  if (allDone) {
                    setCompletedCardIds(prevSet => {
                      const newSet = new Set(prevSet);
                      newSet.add(c.id);
                      return newSet;
                    });
                  }

                  return {
                    ...c,
                    bullets: updatedBullets
                  };
                }
                return c;
              });
            });

            // Detect backtracking
            const queue = focusQueueRef.current;
            const currentFocusedIndex = queue.findIndex(c => c.id === focusedCardIdRef.current);
            const matchedIndex = queue.findIndex(c => c.id === bestBulletMatch.card.id);
            
            if (matchedIndex !== -1 && currentFocusedIndex !== -1 && matchedIndex < currentFocusedIndex) {
              console.log(`[Backtrack] Capturing resume target card ID: ${focusedCardIdRef.current}`);
              setResumeTargetCardId(focusedCardIdRef.current);
            }

            triggerFocusOnCard(bestBulletMatch.card.id);
            setMatchScore(0);
            isMatchTransitioningRef.current = false;
          }, 1000);
        }
      } catch (err) {
        console.error('Error during semantic match:', err);
      }
    };

    checkSemanticMatch();
  }, [utterances, focusQueue, embedder, repSpeakerId, completedCardIds]);



  // Parser to convert Gemini's THEN-separated text to step checklist array
  const parseSuggestion = (text) => {
    if (!text) return [];
    return text
      .split('\n')
      .map(line => line.trim())
      .filter(line => {
        const upper = line.toUpperCase();
        return upper !== '' && upper !== 'THEN';
      })
      .map(line => {
        // Strip out leading bullet symbols like "•", "-", "*", or numbers
        return line.replace(/^([•\-*\d\.\s])+\s*/, '');
      });
  };

  // -----------------------------------------------------------------
  // RECORDING & WEBSOCKET ACTIONS
  // -----------------------------------------------------------------

  const startRecordingSession = async () => {
    const resetSession = () => {
      setUtterances([]);
      setInterimText('');
      setSuggestions([]);
      setFocusQueue([]);
      setCompletedCardIds(new Set());
      setMatchScore(0);
      setErrorMessage('');
      setRepSpeakerId(0); // Default to Speaker 0 (Rep)
      setBackgroundStatus('Monitoring conversation...');
      lastProcessedUtteranceIdRef.current = null;
    };
    resetSession();
    
    // 1. Get Mic Stream
    setStatus(prev => ({ ...prev, mic: 'requested' }));
    let micStream;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setStatus(prev => ({ ...prev, mic: 'allowed' }));
    } catch (err) {
      console.error('Mic access denied:', err);
      setStatus(prev => ({ ...prev, mic: 'blocked' }));
      if (err.name === 'NotAllowedError' && typeof chrome !== 'undefined' && chrome.tabs) {
        chrome.tabs.create({ url: chrome.runtime.getURL('index.html?request_permission=true') });
        setErrorMessage('Allow microphone access in the new tab to enable the Sales Copilot.');
      } else {
        setErrorMessage('Could not access microphone. Ensure permissions are granted.');
      }
      return;
    }

    // 2. Get Display/Tab Stream (for Customer's voice)
    let displayStream = null;
    try {
      displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true
      });
      
      // Ensure the display stream actually has audio tracks
      if (displayStream.getAudioTracks().length === 0) {
        displayStream.getTracks().forEach(t => t.stop());
        micStream.getTracks().forEach(t => t.stop());
        setStatus(prev => ({ ...prev, mic: 'ready' }));
        setErrorMessage('You must select a tab or window and check the "Share tab audio" or "Share system audio" box.');
        return;
      }
    } catch (err) {
      console.error('Tab capture denied/canceled:', err);
      micStream.getTracks().forEach(t => t.stop());
      setStatus(prev => ({ ...prev, mic: 'ready' }));
      setErrorMessage('Tab audio capture is required for stereo separation. Allow screen share to proceed.');
      return;
    }

    // 3. Web Audio Mixer & Processor setup (Interleaved stereo: Left = Rep Mic, Right = Customer loopback)
    try {
      const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
      const audioContext = new AudioCtxClass({ sampleRate: 16000 });
      audioContextRef.current = audioContext;

      const micSource = audioContext.createMediaStreamSource(micStream);
      const displaySource = audioContext.createMediaStreamSource(displayStream);
      const merger = audioContext.createChannelMerger(2);
      
      // Connect mic (Rep) to Channel 0 (Left)
      micSource.connect(merger, 0, 0);
      // Connect tab (Customer) to Channel 1 (Right)
      displaySource.connect(merger, 0, 1);

      // Create ScriptProcessorNode for raw Float32 samples extraction (2048 samples = 128ms latency)
      const processor = audioContext.createScriptProcessor(2048, 2, 2);
      processorNodeRef.current = processor;

      merger.connect(processor);
      processor.connect(audioContext.destination);

      processor.onaudioprocess = (e) => {
        if (!isSendingRef.current || !socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) return;

        const left = e.inputBuffer.getChannelData(0);
        const right = e.inputBuffer.getChannelData(1);
        const length = left.length;

        // Interleaved 16-bit Int16 PCM Conversion
        const buffer = new ArrayBuffer(length * 2 * 2);
        const view = new DataView(buffer);

        for (let i = 0; i < length; i++) {
          let sLeft = Math.max(-1, Math.min(1, left[i]));
          let valLeft = sLeft < 0 ? sLeft * 0x8000 : sLeft * 0x7FFF;
          view.setInt16(i * 4, valLeft, true);

          let sRight = Math.max(-1, Math.min(1, right[i]));
          let valRight = sRight < 0 ? sRight * 0x8000 : sRight * 0x7FFF;
          view.setInt16(i * 4 + 2, valRight, true);
        }

        socketRef.current.send(buffer);
        setPacketCount(prev => prev + 1);
      };

      // Start Visualizer
      initVisualizer(audioContext, micSource);
      
      // Auto-identify Sales Rep as Speaker 0
      setRepSpeakerId(0);
    } catch (err) {
      console.error('Failed to configure Audio mixer:', err);
      micStream.getTracks().forEach(t => t.stop());
      if (displayStream) displayStream.getTracks().forEach(t => t.stop());
      setStatus(prev => ({ ...prev, mic: 'ready' }));
      setErrorMessage('Audio mixer configuration failed: ' + err.message);
      return;
    }

    // Keep stream references
    audioStreamRef.current = micStream;
    audioStreamRef.current._micStream = micStream;
    audioStreamRef.current._displayStream = displayStream;

    // Handle end-of-sharing event gracefully
    if (displayStream) {
      displayStream.getVideoTracks().forEach(track => {
        track.onended = () => {
          stopRecordingSession();
        };
      });
    }

    setIsRecording(true);

    // 5. Connect to proxy WebSocket
    connectWebSocket();
  };

  const stopRecordingSession = () => {
    setIsRecording(false);
    isSendingRef.current = false;

    // Stop Media Recorder
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch (e) {
        console.error(e);
      }
    }
    mediaRecorderRef.current = null;

    // Disconnect and clean up Processor Node
    if (processorNodeRef.current) {
      try {
        processorNodeRef.current.disconnect();
      } catch (e) {
        console.error(e);
      }
      processorNodeRef.current = null;
    }

    // Close Audio Context
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      try {
        audioContextRef.current.close();
      } catch (e) {
        console.error(e);
      }
    }
    audioContextRef.current = null;

    // Stop all original tracks
    if (audioStreamRef.current) {
      if (audioStreamRef.current._micStream) {
        audioStreamRef.current._micStream.getTracks().forEach(track => track.stop());
      }
      if (audioStreamRef.current._displayStream) {
        audioStreamRef.current._displayStream.getTracks().forEach(track => track.stop());
      }
      audioStreamRef.current.getTracks().forEach(track => track.stop());
      audioStreamRef.current = null;
    }

    // Stop Visualizer Canvas Loop
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    clearCanvas();

    // Close WebSocket
    if (socketRef.current) {
      socketRef.current.close();
      socketRef.current = null;
    }

    // Reset Status Badges
    setStatus({
      mic: 'ready',
      server: 'disconnected',
      deepgram: 'ready'
    });
    setInterimText('');
  };

  const playSuggestionChime = () => {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime); // 880Hz chime
      
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.12, ctx.currentTime + 0.05); // Volume up in 50ms
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6); // Fade out in 550ms
      
      osc.connect(gain);
      gain.connect(ctx.destination);
      
      osc.start();
      osc.stop(ctx.currentTime + 0.6);
    } catch (e) {
      console.warn("Failed to play suggestion chime:", e);
    }
  };

  const connectWebSocket = () => {
    setStatus(prev => ({ ...prev, server: 'connecting' }));
    
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    let host = window.location.host;
    if (window.location.protocol === 'chrome-extension:') {
      host = 'localhost:3000';
    } else if (window.location.port === '5173') {
      host = 'localhost:3000';
    }
    
    // Determine connection query params (Always Hardware Stereo Multichannel)
    const wsUrl = `${protocol}//${host}?model=${model}&language=${language}&smart_format=${smartFormat}&interim_results=${interimResults}&diarize=false&multichannel=true&channels=2&playbook=${playbook}`;
    
    const ws = new WebSocket(wsUrl);
    socketRef.current = ws;

    ws.onopen = () => {
      setStatus(prev => ({ ...prev, server: 'connected', deepgram: 'connecting' }));
      if (repSpeakerId !== null) {
        ws.send(JSON.stringify({ type: 'set_rep_speaker', speaker_id: repSpeakerId }));
      }
    };

    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        
        switch (payload.type) {
          case 'status':
            if (payload.status === 'connected') {
              setStatus(prev => ({ ...prev, deepgram: 'live' }));
              isSendingRef.current = true;
            }
            break;
          case 'transcript':
            handleDeepgramChunk(payload.data);
            break;
          case 'finalized_utterance':
            setUtterances(prev => [...prev, payload.data]);
            break;
          case 'focus_card':
            if (payload.data && payload.data.cardId) {
              console.log(`[WebSocket] Received focus_card command: ${payload.data.cardId}`);
              triggerFocusOnCard(payload.data.cardId);
            }
            break;
          case 'ai_suggestion':
            const rawText = payload.data.text || "";
            const isSmallTalk = rawText.toLowerCase().includes("great job") || rawText.toLowerCase().includes("keep going");

            if (isSmallTalk) {
              // Update background status
              setBackgroundStatus("Great job, keep going!");
              break;
            }

            const rawSteps = parseSuggestion(rawText);
            
            // Filter out any small-talk steps dynamically to prevent them from becoming cards
            const isSmallTalkStep = (step) => {
              const lower = step.toLowerCase();
              return (
                lower.includes("great job") || 
                lower.includes("keep going") || 
                lower.includes("no response cue") ||
                lower.includes("general small talk") ||
                lower.includes("monitoring conversation")
              );
            };

            const newSteps = rawSteps.filter(step => !isSmallTalkStep(step));

            if (newSteps.length === 0) {
              // It is solely small talk - update the background status canvas
              setBackgroundStatus("Great job, keep going!");
              break;
            }

            // Reset background status since we have active cues
            setBackgroundStatus("Monitoring conversation...");

            // Build old suggestions log format
            const cardId = payload.data.id || `card-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
            const suggestionObj = {
              id: cardId,
              rawText: rawText,
              steps: newSteps,
              checkedSteps: new Set(),
              timestamp: payload.data.timestamp || Date.now()
            };
            setSuggestions(prev => [...prev, suggestionObj]);
            
            // Build new Focus Queue format (Grouped suggestions card with top facts + single consolidated exactResponse)
            let exactResponse = null;
            const factSteps = [];
            
            for (const step of newSteps) {
              const sayMatch = step.match(/^\(Say:\s*["']?(.*?)["']?\)$/i) || 
                               step.match(/^Say:\s*["']?(.*?)["']?$/i) || 
                               step.match(/\(Say:\s*["']?(.*?)["']?\)/i);
              if (sayMatch) {
                exactResponse = sayMatch[1].replace(/^["']|["']$/g, '').trim();
              } else if (step.toLowerCase().startsWith("say:")) {
                exactResponse = step.replace(/^say:\s*["']?|["']?$/ig, '').trim();
              } else {
                factSteps.push(step);
              }
            }

            // Fallback if no exact response found
            if (!exactResponse && factSteps.length > 0) {
              const lastStep = factSteps[factSteps.length - 1];
              const inlineSay = lastStep.match(/\(Say:\s*["']?(.*?)["']?\)/i);
              if (inlineSay) {
                exactResponse = inlineSay[1].replace(/^["']|["']$/g, '').trim();
                factSteps[factSteps.length - 1] = lastStep.replace(/\s*\(Say:\s*.*?\)/i, '').trim();
              }
            }

            const newCard = {
              id: cardId,
              timestamp: suggestionObj.timestamp,
              category: payload.data.category || "Objection Handling",
              searchQuery: (payload.data.searchQueries && payload.data.searchQueries.length > 0)
                ? payload.data.searchQueries.join(' | ')
                : (payload.data.category || "Objection Handling"),
              exactResponse: exactResponse || "Explain the guidelines directly to the customer.",
              bullets: factSteps.map((step, idx) => {
                let textToParse = step.trim();
                let customTag = null;
                
                const tagMatch = textToParse.match(/^\[(.*?)\]\s*(.*)$/);
                if (tagMatch) {
                  customTag = tagMatch[1].trim();
                  textToParse = tagMatch[2].trim();
                }

                return {
                  id: `${cardId}-bullet-${idx}`,
                  directionText: textToParse,
                  tag: customTag,
                  completed: false
                };
              })
            };
            
            let isDuplicate = false;
            let addedCount = 0;

            setFocusQueue(prev => {
              isDuplicate = prev.some(oldCard => {
                if (oldCard.category !== newCard.category) return false;
                return oldCard.bullets && oldCard.bullets.some(oldB => 
                  newCard.bullets.some(newB => 
                    getWordOverlap(oldB.directionText, newB.directionText) > 0.55
                  )
                );
              });

              if (!isDuplicate) {
                addedCount = 1;
                return [...prev, newCard];
              }
              return prev;
            });

            // Perform focus scroll transitions if a card was added
            if (addedCount > 0) {
              const mode = scrollModeRef.current;
              if (mode === 'aggressive') {
                console.log(`[Focus] Aggressive Mode: scrolling to new card ${cardId}`);
                triggerFocusOnCard(cardId);
              } else {
                // Option 1: Gated Scroll
                const currentFocused = focusQueueRef.current.find(c => c.id === focusedCardIdRef.current);
                if (currentFocused) {
                  const checkedCount = currentFocused.bullets ? currentFocused.bullets.filter(b => b.completed).length : 0;
                  const totalCount = currentFocused.bullets ? currentFocused.bullets.length : 0;
                  const isPartiallyChecked = checkedCount > 0 && checkedCount < totalCount;
                  
                  if (isPartiallyChecked) {
                    console.log(`[Focus] Gated Mode: Active card is partially checked. Holding scroll.`);
                    setBackgroundStatus("New objection generated below (finish current topic first)");
                  } else {
                    console.log(`[Focus] Gated Mode: Active card is untouched/complete. Scrolling to new card.`);
                    triggerFocusOnCard(cardId);
                  }
                } else {
                  triggerFocusOnCard(cardId);
                }
              }

              // Trigger visual flash and audio chime
              setFlashSuggestion(true);
              playSuggestionChime();
              if (flashTimeoutRef.current) clearTimeout(flashTimeoutRef.current);
              flashTimeoutRef.current = setTimeout(() => {
                setFlashSuggestion(false);
              }, 3000);
            }
            break;
          case 'error':
            setErrorMessage(payload.message);
            stopRecordingSession();
            break;
          default:
            break;
        }
      } catch (err) {
        console.error('Error handling WebSocket message:', err);
      }
    };

    ws.onerror = (err) => {
      console.error('WebSocket connection error:', err);
      setErrorMessage('WebSocket connection failed. Ensure backend server is running on port 3000.');
      stopRecordingSession();
    };

    ws.onclose = () => {
      setIsRecording(false);
    };
  };

  // startAudioCapture removed since ScriptProcessorNode streams raw PCM directly on onaudioprocess

  const handleDeepgramChunk = (data) => {
    if (!data || !data.channel || !data.channel.alternatives || !data.channel.alternatives[0]) {
      return;
    }

    const alternative = data.channel.alternatives[0];
    const transcript = alternative.transcript;
    const isFinal = data.is_final;

    if (isFinal) {
      setInterimText('');
    } else {
      if (transcript.trim().length > 0) {
        setInterimText(transcript.trim());
      }
    }
  };

  const markSpeakerAsRep = (speakerId) => {
    setRepSpeakerId(speakerId);
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ type: 'set_rep_speaker', speaker_id: speakerId }));
    }
  };

  // -----------------------------------------------------------------
  // LEVEL METER VISUALIZER
  // -----------------------------------------------------------------

  const initVisualizer = (audioContext, sourceNode) => {
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 64; // Low FFT size yields a tight, sleek wave bar count
    analyserRef.current = analyser;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    sourceNode.connect(analyser);

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const draw = () => {
      if (!analyserRef.current) return;
      animationFrameRef.current = requestAnimationFrame(draw);
      analyser.getByteFrequencyData(dataArray);

      // Dark background matching modern dashboard
      ctx.fillStyle = '#09090b'; 
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const barWidth = (canvas.width / bufferLength) * 1.6;
      let x = 0;

      for (let i = 0; i < bufferLength; i++) {
        const val = dataArray[i] / 255;
        const barHeight = val * canvas.height * 0.8;
        const y = (canvas.height - barHeight) / 2; // centered vertically

        // High legibility indigo and purple glow colors
        const gradient = ctx.createLinearGradient(0, y, 0, y + barHeight);
        gradient.addColorStop(0, '#c084fc'); // Light purple glow
        gradient.addColorStop(1, '#6366f1'); // Electric indigo base

        ctx.fillStyle = val > 0.1 ? gradient : '#27272a'; // dim grey for silent bars
        
        // Draw elegant rounded bars
        drawRoundedRect(ctx, x, y, barWidth - 3, barHeight, 2.5);
        x += barWidth;
      }
    };

    draw();
  };

  const drawRoundedRect = (ctx, x, y, w, h, radius) => {
    const height = h < 3 ? 3 : h; // ensure visibility
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + height - radius);
    ctx.quadraticCurveTo(x + w, y + height, x + w - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
    ctx.fill();
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  };

  const toggleStepChecked = (suggestionId, stepIndex) => {
    setSuggestions(prev => prev.map(sug => {
      if (sug.id === suggestionId) {
        const newChecked = new Set(sug.checkedSteps);
        if (newChecked.has(stepIndex)) {
          newChecked.delete(stepIndex);
        } else {
          newChecked.add(stepIndex);
        }
        return { ...sug, checkedSteps: newChecked };
      }
      return sug;
    }));
  };

  const downloadTextFile = (content, filename) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadTranscript = () => {
    const lines = utterances.map(u => `[${formatTime(u.start)}] Speaker ${u.speaker}: ${u.text}`);
    downloadTextFile(lines.join('\n'), 'transcript_log.txt');
  };

  const handleDownloadSuggestions = () => {
    const lines = suggestions.map((s, i) => `[AI Suggestion ${i+1}]\n${s.rawText}\n`);
    downloadTextFile(lines.join('\n'), 'ai_suggestions_log.txt');
  };

  // Helper formats
  const formatTime = (timeInSecs) => {
    if (typeof timeInSecs !== 'number') return '0:00';
    const m = Math.floor(timeInSecs / 60);
    const s = Math.floor(timeInSecs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };



  if (viewMode === 'sidebar_only') {
    const isDark = theme === 'dark';
    const bgContainer = isDark ? '#09090b' : '#f8fafc';
    const bgHeader = isDark ? '#141418' : '#ffffff';
    const borderCol = isDark ? '#27272a' : '#e2e8f0';
    const textBrand = isDark ? '#f8fafc' : '#0f172a';

    const playbookNames = {
      newtonschool: 'Newton School',
      saas: 'B2B SaaS',
      insurance: 'Insurance',
      realestate: 'Real Estate'
    };

    return (
      <div className={`extension-sidepanel-container theme-${theme}`} onPointerDown={handlePointerDown} onPointerUp={handlePointerUp} onWheel={handleWheelGesture} style={{ background: bgContainer, height: '100vh', width: '100vw', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Extension Sidepanel Header */}
        <header className="extension-header" style={{ padding: '10px 14px', background: bgHeader, borderBottom: `1px solid ${borderCol}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="logo-section" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <div className="logo-pulse" style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#059669' }}></div>
            <a 
              href={
                currentSession?.access_token && currentSession?.refresh_token
                  ? `${DASHBOARD_URL}/#access_token=${currentSession.access_token}&refresh_token=${currentSession.refresh_token}`
                  : DASHBOARD_URL
              } 
              target="_blank" 
              rel="noopener noreferrer" 
              style={{ textDecoration: 'none' }}
            >
              <span className="brand-logo" style={{ fontSize: '13px', fontWeight: 'bold', color: textBrand }}>CloseIQ</span>
            </a>
            {user && (
              <span className="brand-sub" style={{ fontSize: '9px', background: 'rgba(124,58,237,0.1)', color: '#7c3aed', padding: '1px 5px', borderRadius: '4px', border: '1px solid rgba(124,58,237,0.2)' }}>
                {sidepanelTab === 'hud' ? 'HUD' : 'LIVE FEED'}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {user && (
              /* Minimal View Indicator Dots */
              <div 
                style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '4px 6px', background: isDark ? '#27272a' : '#f1f5f9', borderRadius: '12px', cursor: 'pointer' }}
                title="Swipe left/right to switch view"
              >
                <span 
                  onClick={() => setSidepanelTab('hud')} 
                  style={{ width: sidepanelTab === 'hud' ? '12px' : '6px', height: '6px', borderRadius: '3px', background: sidepanelTab === 'hud' ? '#7c3aed' : '#94a3b8', transition: 'all 0.2s ease' }}
                />
                <span 
                  onClick={() => setSidepanelTab('transcript')} 
                  style={{ width: sidepanelTab === 'transcript' ? '12px' : '6px', height: '6px', borderRadius: '3px', background: sidepanelTab === 'transcript' ? '#7c3aed' : '#94a3b8', transition: 'all 0.2s ease' }}
                />
              </div>
            )}

            {/* Theme Toggle Button (Light / Dark) */}
            <button
              onClick={toggleTheme}
              style={{
                background: isDark ? '#27272a' : '#ffffff',
                color: isDark ? '#f8fafc' : '#0f172a',
                border: `1px solid ${isDark ? '#3f3f46' : '#cbd5e1'}`,
                borderRadius: '6px',
                padding: '2px 6px',
                fontSize: '11px',
                cursor: 'pointer',
                transition: 'all 0.2s ease'
              }}
              title={`Switch to ${theme === 'light' ? 'Dark' : 'Light'} Mode`}
            >
              {theme === 'light' ? '🌙' : '☀️'}
            </button>

            {user ? (
              /* User Account Dropdown Menu */
              <div style={{ position: 'relative' }}>
                <button
                  onClick={() => {
                    setUserMenuOpen(!userMenuOpen);
                    setPlaybookSubmenuOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    background: isDark ? '#27272a' : '#ffffff',
                    border: `1px solid ${isDark ? '#3f3f46' : '#cbd5e1'}`,
                    borderRadius: '6px',
                    padding: '3px 7px',
                    fontSize: '10px',
                    fontWeight: '600',
                    color: isDark ? '#f8fafc' : '#0f172a',
                    cursor: 'pointer'
                  }}
                >
                  <div style={{ width: '16px', height: '16px', borderRadius: '50%', background: 'linear-gradient(135deg, #7c3aed, #4f46e5)', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '9px', fontWeight: 'bold' }}>
                    {user.initials || 'U'}
                  </div>
                  <span style={{ maxWidth: '75px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.company}</span>
                  <span style={{ fontSize: '8px', opacity: 0.7 }}>▼</span>
                </button>

                {userMenuOpen && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 6px)',
                      right: 0,
                      width: '210px',
                      background: isDark ? '#18181f' : '#ffffff',
                      border: `1px solid ${isDark ? '#2d2d35' : '#cbd5e1'}`,
                      borderRadius: '10px',
                      boxShadow: isDark ? '0 10px 30px rgba(0,0,0,0.8)' : '0 10px 25px rgba(0,0,0,0.12)',
                      zIndex: 99999,
                      padding: '6px'
                    }}
                  >
                    {/* User Profile Summary */}
                    <div style={{ padding: '8px 10px', borderBottom: `1px solid ${isDark ? '#27272a' : '#f1f5f9'}`, marginBottom: '4px' }}>
                      <div style={{ fontSize: '11px', fontWeight: 'bold', color: isDark ? '#f8fafc' : '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {user.email}
                      </div>
                      <div style={{ fontSize: '9px', color: '#10b981', fontWeight: '600', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '3px' }}>
                        <span>✓</span> Verified Work Email ({user.company})
                      </div>
                    </div>

                    {/* Playbook Selection Item (toggles submenu) */}
                    <div style={{ position: 'relative' }}>
                      <button
                        onClick={() => setPlaybookSubmenuOpen(!playbookSubmenuOpen)}
                        style={{
                          width: '100%',
                          display: 'flex',
                          justify: 'space-between',
                          alignItems: 'center',
                          padding: '7px 10px',
                          background: playbookSubmenuOpen ? (isDark ? '#27272a' : '#f8fafc') : 'transparent',
                          border: 'none',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          fontSize: '11px',
                          color: isDark ? '#f8fafc' : '#0f172a',
                          fontWeight: '500',
                          textAlign: 'left'
                        }}
                      >
                        <span>📋 Playbook: <strong style={{ color: '#7c3aed' }}>{playbookNames[playbook]}</strong></span>
                        <span style={{ fontSize: '9px' }}>{playbookSubmenuOpen ? '▼' : '▶'}</span>
                      </button>

                      {playbookSubmenuOpen && (
                        <div
                          style={{
                            padding: '4px',
                            marginTop: '4px',
                            background: isDark ? '#22222b' : '#f8fafc',
                            borderRadius: '6px',
                            border: `1px solid ${isDark ? '#333340' : '#e2e8f0'}`,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '2px'
                          }}
                        >
                          {[
                            { id: 'newtonschool', name: 'Newton School' },
                            { id: 'saas', name: 'B2B SaaS' },
                            { id: 'insurance', name: 'Insurance' },
                            { id: 'realestate', name: 'Real Estate' }
                          ].map((pb) => (
                            <button
                              key={pb.id}
                              onClick={() => {
                                setPlaybook(pb.id);
                                setPlaybookSubmenuOpen(false);
                              }}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: '5px 8px',
                                background: playbook === pb.id ? (isDark ? 'rgba(124,58,237,0.25)' : 'rgba(124,58,237,0.1)') : 'transparent',
                                border: playbook === pb.id ? '1px solid rgba(124,58,237,0.4)' : 'none',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                fontSize: '10px',
                                color: playbook === pb.id ? '#7c3aed' : (isDark ? '#e2e8f0' : '#334155'),
                                fontWeight: playbook === pb.id ? 'bold' : 'normal'
                              }}
                            >
                              <span>{pb.name}</span>
                              {playbook === pb.id && <span>✓</span>}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div style={{ height: '1px', background: isDark ? '#27272a' : '#f1f5f9', margin: '4px 0' }} />

                    {/* Log Out Option */}
                    <button
                      onClick={handleLogout}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '7px 10px',
                        background: 'transparent',
                        border: 'none',
                        borderRadius: '6px',
                        cursor: 'pointer',
                        fontSize: '11px',
                        color: '#ef4444',
                        fontWeight: '600',
                        textAlign: 'left'
                      }}
                    >
                      <span>🚪</span>
                      <span>Log Out</span>
                    </button>
                  </div>
                )}
              </div>
            ) : null}

            {user && (
              <button 
                onClick={isRecording ? stopRecordingSession : startRecordingSession}
                style={{
                  padding: '4px 10px',
                  fontSize: '10px',
                  fontWeight: 'bold',
                  borderRadius: '6px',
                  border: 'none',
                  background: isRecording ? 'rgba(225, 29, 72, 0.1)' : 'linear-gradient(135deg, #7c3aed, #4f46e5)',
                  color: isRecording ? '#e11d48' : '#ffffff',
                  cursor: 'pointer'
                }}
              >
                {isRecording ? '⏹ Stop' : '▶ Start'}
              </button>
            )}
          </div>
        </header>

        {/* Unauthenticated Login Screen */}
        {!user ? (
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              justify: 'center',
              alignItems: 'center',
              padding: '24px 20px',
              boxSizing: 'border-box',
              background: bgContainer
            }}
          >
            <div
              style={{
                width: '100%',
                maxWidth: '340px',
                background: isDark ? '#18181f' : '#ffffff',
                border: `1px solid ${isDark ? '#2d2d35' : '#e2e8f0'}`,
                borderRadius: '16px',
                padding: '24px 20px',
                boxShadow: isDark ? '0 12px 32px rgba(0,0,0,0.6)' : '0 10px 30px rgba(0,0,0,0.06)',
                boxSizing: 'border-box'
              }}
            >
              {signUpSubmitted ? (
                <div style={{ textAlign: 'center', padding: '10px 0' }}>
                  <div style={{ fontSize: '36px', marginBottom: '12px' }}>✉️</div>
                  <h2 style={{ margin: '0 0 8px 0', fontSize: '16px', fontWeight: 'bold', color: isDark ? '#f8fafc' : '#0f172a' }}>
                    Verify Your Email
                  </h2>
                  <p style={{ margin: '0 0 16px 0', fontSize: '11px', color: isDark ? '#a1a1aa' : '#64748b', lineHeight: '1.5' }}>
                    We sent a confirmation link to <strong style={{ color: isDark ? '#f8fafc' : '#0f172a' }}>{loginEmail}</strong>. Please click the link in your email to activate your account.
                  </p>
                  <button
                    onClick={() => {
                      setSignUpSubmitted(false);
                      setIsSignUp(false);
                    }}
                    style={{
                      width: '100%',
                      padding: '10px',
                      fontSize: '12px',
                      fontWeight: 'bold',
                      borderRadius: '8px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #7c3aed, #4f46e5)',
                      color: '#ffffff',
                      cursor: 'pointer'
                    }}
                  >
                    Back to Sign In →
                  </button>
                </div>
              ) : (
                <>
                  {/* Branding Icon */}
                  <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '14px' }}>
                    <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: 'linear-gradient(135deg, #7c3aed, #4f46e5)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 14px rgba(124,58,237,0.35)' }}>
                      <span style={{ fontSize: '22px' }}>🔒</span>
                    </div>
                  </div>

                  <h2 style={{ margin: '0 0 6px 0', fontSize: '16px', fontWeight: 'bold', color: isDark ? '#f8fafc' : '#0f172a', textAlign: 'center' }}>
                    {isSignUp ? 'Create an Account' : 'Work Email Login'}
                  </h2>
                  <p style={{ margin: '0 0 18px 0', fontSize: '11px', color: isDark ? '#a1a1aa' : '#64748b', textAlign: 'center', lineHeight: '1.4' }}>
                    {isSignUp ? 'Sign up with your corporate work email to access CloseIQ.' : 'Sign in with your corporate work email to access real-time AI negotiation & objection cues.'}
                  </p>

                  <form onSubmit={handleWorkEmailLogin} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '10px', fontWeight: 'bold', color: isDark ? '#cbd5e1' : '#475569', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                        Corporate Work Email
                      </label>
                      <input
                        type="email"
                        placeholder="you@company.com"
                        value={loginEmail}
                        onChange={(e) => {
                          setLoginEmail(e.target.value);
                          if (loginError) setLoginError('');
                        }}
                        required
                        style={{
                          width: '100%',
                          padding: '10px 12px',
                          fontSize: '12px',
                          borderRadius: '8px',
                          border: `1.5px solid ${loginError ? '#ef4444' : (isDark ? '#3f3f46' : '#cbd5e1')}`,
                          background: isDark ? '#09090b' : '#f8fafc',
                          color: isDark ? '#f8fafc' : '#0f172a',
                          outline: 'none',
                          boxSizing: 'border-box',
                          transition: 'all 0.2s ease'
                        }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '10px', fontWeight: 'bold', color: isDark ? '#cbd5e1' : '#475569', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                        Password
                      </label>
                      <input
                        type="password"
                        placeholder="••••••••"
                        value={loginPassword}
                        onChange={(e) => {
                          setLoginPassword(e.target.value);
                          if (loginError) setLoginError('');
                        }}
                        required
                        style={{
                          width: '100%',
                          padding: '10px 12px',
                          fontSize: '12px',
                          borderRadius: '8px',
                          border: `1.5px solid ${loginError ? '#ef4444' : (isDark ? '#3f3f46' : '#cbd5e1')}`,
                          background: isDark ? '#09090b' : '#f8fafc',
                          color: isDark ? '#f8fafc' : '#0f172a',
                          outline: 'none',
                          boxSizing: 'border-box',
                          transition: 'all 0.2s ease'
                        }}
                      />
                    </div>

                    {loginError && (
                      <div
                        style={{
                          padding: '8px 10px',
                          borderRadius: '6px',
                          background: 'rgba(239, 68, 68, 0.1)',
                          border: '1px solid rgba(239, 68, 68, 0.3)',
                          color: '#ef4444',
                          fontSize: '10.5px',
                          lineHeight: '1.4'
                        }}
                      >
                        ⚠️ {loginError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loginLoading}
                      style={{
                        width: '100%',
                        padding: '11px',
                        fontSize: '12px',
                        fontWeight: 'bold',
                        borderRadius: '8px',
                        border: 'none',
                        background: 'linear-gradient(135deg, #7c3aed, #4f46e5)',
                        color: '#ffffff',
                        cursor: loginLoading ? 'wait' : 'pointer',
                        boxShadow: '0 4px 12px rgba(124,58,237,0.25)',
                        transition: 'all 0.2s ease',
                        marginTop: '4px'
                      }}
                    >
                      {loginLoading ? 'Processing...' : (isSignUp ? 'Sign Up →' : 'Sign In →')}
                    </button>

                    <div style={{ textAlign: 'center', marginTop: '4px' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setIsSignUp(!isSignUp);
                          setLoginError('');
                          setLoginSuccess('');
                        }}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: isDark ? '#a1a1aa' : '#64748b',
                          fontSize: '11px',
                          cursor: 'pointer',
                          textDecoration: 'underline'
                        }}
                      >
                        {isSignUp ? 'Already have an account? Sign In' : 'Need an account? Sign Up'}
                      </button>
                    </div>
                  </form>
                </>
              )}

              <div style={{ marginTop: '16px', textAlign: 'center', fontSize: '9.5px', color: isDark ? '#71717a' : '#94a3b8' }}>
                Note: Personal webmail domains (Gmail, Yahoo, etc.) are restricted.
              </div>
            </div>
          </div>
        ) : sidepanelTab === 'hud' ? (
          <section className={`copilot-hud-panel ${flashSuggestion ? 'suggestions-flash-active' : ''}`} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '3px', padding: '5px 12px 0px 12px', boxSizing: 'border-box', overflow: 'hidden' }}>
            
            {/* Top Window: Call Milestones Checklist */}
            <div className="hud-checklist-container">
              <div className="checklist-header">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <span className="checklist-title">Call Checklist</span>
                  <span className="playbook-badge">{playbook.toUpperCase()}</span>
                </div>
                
                {(() => {
                  const total = checklistItems.length;
                  const completed = checklistItems.filter(i => i.completed).length;
                  const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;
                  return (
                    <div className="checklist-progress-wrapper">
                      <div className="checklist-progress-bar">
                        <div className="checklist-progress-fill" style={{ width: `${percentage}%` }}></div>
                      </div>
                      <span className="checklist-progress-text">{completed}/{total} Completed ({percentage}%)</span>
                    </div>
                  );
                })()}
              </div>
              
              <div className="checklist-items-list">
                {checklistItems.map(item => (
                  <div 
                    key={item.id} 
                    className={`checklist-item ${item.completed ? 'completed' : ''}`}
                    onClick={() => {
                      setChecklistItems(prev => prev.map(cli => 
                        cli.id === item.id ? { ...cli, completed: !cli.completed } : cli
                      ));
                    }}
                  >
                    <div className="checklist-checkbox">
                      {item.completed && <span className="checkmark-icon">✓</span>}
                    </div>
                    <div className="checklist-item-details">
                      <span className="checklist-item-title">{item.title}</span>
                      <span className="checklist-item-desc">{item.description}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Bottom Window: Dynamic Cues Suggestions */}
            <div 
              className="hud-suggestions-scroll"
              style={{ position: 'relative', display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, padding: '2px 0 1px 0' }}
            >
              {/* Background Canvas */}
              {(() => {
                const hasActiveCard = focusQueue.length > 0;
                const isSmallTalk = backgroundStatus.toLowerCase().includes("great job") || backgroundStatus.toLowerCase().includes("keep going");
                return (
                  <div className={`hud-background-canvas ${hasActiveCard ? 'hidden-canvas' : ''}`}>
                    <div className="radar-icon-wrapper">
                      <div className="radar-pulse ring-1"></div>
                      <div className="radar-pulse ring-2"></div>
                      <div className="radar-pulse ring-3"></div>
                      <div className="radar-core">{isSmallTalk ? "🎉" : "💡"}</div>
                    </div>
                    <p style={{ color: isDark ? '#f8fafc' : '#0f172a', fontWeight: 'bold' }}>{backgroundStatus}</p>
                    <span className="hud-empty-sub" style={{ color: isDark ? '#a1a1aa' : '#64748b' }}>
                      {isSmallTalk 
                        ? "Cues completed. Relax or continue with general small talk."
                        : "Gemini will inject real-time negotiation tactics and objection cues here."}
                    </span>
                  </div>
                );
              })()}

              {/* Timeline-style vertical list of cues */}
              {(() => {
                if (focusQueue.length === 0) return null;

                // Calculate content lines for each card for proportional sizing
                const cardContentLines = focusQueue.map(card => {
                  const bulletLines = card.bullets ? card.bullets.length : 0;
                  const responseLines = card.exactResponse ? Math.ceil(card.exactResponse.length / 35) : 0;
                  const headerLine = 1;
                  return headerLine + bulletLines + responseLines;
                });

                const totalLines = cardContentLines.reduce((sum, l) => sum + l, 0) || 1;

                return (
                  <div 
                    ref={suggestionsContainerRef}
                    className="suggestions-timeline-container"
                    onScroll={handleSuggestionsScroll}
                  >
                    {focusQueue.slice().reverse().map((card) => {
                      const originalIdx = focusQueue.findIndex(c => c.id === card.id);
                      const isFocused = card.id === focusedCardId;
                      const isCompleted = completedCardIds.has(card.id);
                      
                      const myLines = cardContentLines[originalIdx !== -1 ? originalIdx : 0];
                      const ratio = myLines / totalLines;
                      const flexValue = focusQueue.length >= 2 ? ratio : 1;

                      // Scale font sizes & flex spacing proportionally to fill available card area without initial load overflow
                      const baseBulletFont = 12.0 + (ratio * 2.5);   // 12px min to 14.5px max
                      const baseResponseFont = 11.0 + (ratio * 2.0); // 11px min to 13px max
                      const bulletFontSize = `${Math.min(baseBulletFont, 14)}px`;
                      const responseFontSize = `${Math.min(baseResponseFont, 12.5)}px`;
                      const bulletGap = `${Math.max(4, Math.round(ratio * 8))}px`;
                      const cardPad = `${Math.max(6, Math.round(ratio * 12))}px 12px`;
                      const exactResponseMarginTop = `${Math.max(4, Math.round(ratio * 8))}px`;
                      const exactResponsePadding = `${Math.max(4, Math.round(ratio * 6))}px ${Math.max(6, Math.round(ratio * 8))}px`;

                      return (
                        <div 
                          key={card.id} 
                          id={`timeline-card-${card.id}`}
                          className={`timeline-cue-item ${isFocused ? 'focused' : ''} ${isCompleted ? 'completed' : ''}`}
                          style={{ flex: flexValue, padding: cardPad }}
                        >
                          <div className="timeline-cue-content">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '8px', borderBottom: `1px solid ${isDark ? '#27272a' : '#f1f5f9'}`, paddingBottom: '4px' }}>
                              <span className="timeline-cue-number" style={{ fontSize: '10px', color: isCompleted ? '#34d399' : (isDark ? '#c084fc' : '#7c3aed'), fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                Card {originalIdx + 1}
                              </span>
                              {card.searchQuery && (
                                <span className="timeline-cue-query-badge" style={{ fontSize: '10px', color: isCompleted ? '#34d399' : (isDark ? '#c084fc' : '#7c3aed'), opacity: 0.8, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap', maxWidth: '180px' }} title={card.searchQuery}>
                                  {card.searchQuery}
                                </span>
                              )}
                            </div>
                            
                            <div className="card-bullets-list" style={{ display: 'flex', flexDirection: 'column', gap: bulletGap, marginTop: '4px', flex: 1, justifyContent: 'space-evenly' }}>
                              {card.bullets && card.bullets.map((bullet) => (
                                <div 
                                  key={bullet.id} 
                                  className={`bullet-item ${bullet.completed ? 'completed' : ''}`}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '8px',
                                    transition: 'all 0.3s ease'
                                  }}
                                >
                                  {bullet.tag && (
                                    <span 
                                      className="bullet-tag-badge" 
                                      style={{
                                        fontSize: '9px',
                                        fontWeight: 'bold',
                                        background: bullet.completed ? (isDark ? 'rgba(16, 185, 129, 0.15)' : 'rgba(5, 150, 105, 0.1)') : (isDark ? 'rgba(139, 92, 246, 0.2)' : 'rgba(124, 58, 237, 0.1)'),
                                        color: bullet.completed ? '#34d399' : (isDark ? '#c084fc' : '#7c3aed'),
                                        border: bullet.completed ? (isDark ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(5, 150, 105, 0.25)') : (isDark ? '1px solid rgba(139, 92, 246, 0.4)' : '1px solid rgba(124, 58, 237, 0.25)'),
                                        padding: '1px 6px',
                                        borderRadius: '4px',
                                        textTransform: 'uppercase',
                                        letterSpacing: '0.5px',
                                        whiteSpace: 'nowrap'
                                      }}
                                    >
                                      {bullet.tag}
                                    </span>
                                  )}
                                  <span className="timeline-cue-instruction" style={{ fontSize: bulletFontSize, fontWeight: '500', color: bullet.completed ? '#34d399' : (isDark ? '#f1f5f9' : '#0f172a'), flex: 1 }}>
                                    {bullet.directionText}
                                  </span>
                                </div>
                              ))}
                            </div>

                            {card.exactResponse && (
                              <div 
                                className="card-exact-response-speech"
                                style={{
                                  marginTop: exactResponseMarginTop,
                                  padding: exactResponsePadding,
                                  background: card.completed ? (isDark ? 'rgba(16, 185, 129, 0.12)' : 'rgba(5, 150, 105, 0.06)') : (isDark ? 'rgba(139, 92, 246, 0.12)' : 'rgba(124, 58, 237, 0.05)'),
                                  borderLeft: card.completed ? '3px solid #10b981' : (isDark ? '3px solid #a855f7' : '3px solid #7c3aed'),
                                  borderRadius: '6px',
                                  transition: 'all 0.3s ease'
                                }}
                              >
                                <p 
                                  className="speech-quote-text"
                                  style={{
                                    fontSize: responseFontSize,
                                    lineHeight: '1.4',
                                    margin: 0,
                                    color: card.completed ? (isDark ? '#6ee7b7' : '#047857') : (isDark ? '#e9d5ff' : '#5b21b6'),
                                    fontStyle: 'italic'
                                  }}
                                >
                                  "{card.exactResponse}"
                                </p>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </section>
        ) : (
          /* Live Transcript Feed Tab View */
          <div className="transcript-scroll-area" style={{ flexGrow: 1, padding: '12px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px', height: 'calc(100vh - 85px)', boxSizing: 'border-box' }}>
            {utterances.length === 0 && (
              <div style={{ textAlign: 'center', color: '#64748b', marginTop: '40px', fontSize: '11px', padding: '0 20px', lineHeight: '1.5' }}>
                No speech transcribed yet.<br />Click <strong>"Start"</strong> and speak to see live transcription feed here.
              </div>
            )}
            
            {utterances.map((utt) => {
              const isRep = String(utt.speaker) === String(repSpeakerId);
              
              // Dynamic Colors based on theme
              const cardBg = isRep 
                ? (isDark ? 'rgba(124, 58, 237, 0.15)' : 'rgba(124, 58, 237, 0.08)')
                : (isDark ? '#18181b' : '#f8fafc');
              const cardBorder = isRep
                ? (isDark ? '1px solid rgba(124, 58, 237, 0.3)' : '1px solid rgba(124, 58, 237, 0.2)')
                : (isDark ? '1px solid #27272a' : '1px solid #e2e8f0');
              const textColor = isDark ? '#f8fafc' : '#0f172a';
              const speakerColor = isRep ? (isDark ? '#c084fc' : '#7c3aed') : (isDark ? '#34d399' : '#059669');
              const timeColor = isDark ? '#71717a' : '#94a3b8';

              return (
                <div key={utt.id} className={`utterance-card-row align-${isRep ? 'rep' : 'customer'}`} style={{ display: 'flex', justifyContent: isRep ? 'flex-end' : 'flex-start', margin: '4px 0' }}>
                  <div className={`utterance-card theme-${isRep ? 'rep' : 'customer'}`} style={{ 
                    padding: '8px 12px', 
                    borderRadius: '8px', 
                    maxWidth: '85%',
                    background: cardBg,
                    border: cardBorder
                  }}>
                    <div className="utt-meta" style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '9px', opacity: 0.8, marginBottom: '4px' }}>
                      <span className="utt-speaker-label" style={{ fontWeight: 'bold', color: speakerColor }}>
                        {isRep ? 'You (Rep)' : 'Customer'}
                      </span>
                      <span className="utt-timestamp" style={{ color: timeColor }}>{formatTime(utt.start)}</span>
                    </div>
                    <p className="utt-text-content" style={{ fontSize: '12px', margin: 0, lineHeight: '1.45', color: textColor, textAlign: 'left' }}>
                      {utt.text}
                    </p>
                  </div>
                </div>
              );
            })}

            {interimText && (
              <div className="utterance-card-row align-customer drafting" style={{ display: 'flex', justifyContent: 'flex-start', margin: '4px 0' }}>
                <div className="utterance-card theme-interim" style={{ padding: '8px 12px', borderRadius: '8px', maxWidth: '85%', background: isDark ? '#18181b' : '#ffffff', border: isDark ? '1px dashed #3f3f46' : '1px dashed #cbd5e1' }}>
                  <div className="utt-meta" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '9px', opacity: 0.6, marginBottom: '2px' }}>
                    <span className="utt-speaker-label" style={{ color: isDark ? '#a1a1aa' : '#64748b' }}>Drafting...</span>
                  </div>
                  <p className="utt-text-content" style={{ fontSize: '12px', margin: 0, lineHeight: '1.45', color: isDark ? '#a1a1aa' : '#64748b', fontStyle: 'italic', textAlign: 'left' }}>
                    {interimText}
                  </p>
                </div>
              </div>
            )}
            
            <div ref={transcriptEndRef} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="app-container">
      {/* Sleek top header */}
      <header className="app-header">
        <div className="logo-section">
          <div className="logo-pulse"></div>
          <span className="brand-logo">CLUELY</span>
          <span className="brand-sub">COPILOT</span>
        </div>

        <div className="hud-status">
          <div className={`status-badge mic-${status.mic}`}>
            <span className="badge-pulse"></span>
            Mic: {status.mic.toUpperCase()}
          </div>
          <div className={`status-badge server-${status.server}`}>
            <span className="badge-pulse"></span>
            Proxy: {status.server.toUpperCase()}
          </div>
          <div className={`status-badge dg-${status.deepgram}`}>
            <span className="badge-pulse"></span>
            Deepgram: {status.deepgram.toUpperCase()}
          </div>
          <div className="status-badge packet-badge">
            Chunks: {packetCount}
          </div>
        </div>
      </header>

      {/* Primary Workspace Layout */}
      <div className="workspace-layout">
        {/* Left Side: Call Controls Panel */}
        <aside className="control-sidebar">
          <div className="sidebar-card section-controls">
            <h2>Call Configuration</h2>
            
            <div className="input-group">
              <label>Acoustic Model</label>
              <select 
                value={model} 
                onChange={(e) => setModel(e.target.value)}
                disabled={isRecording}
              >
                <option value="nova-3">Nova-3 (Ultra Latency)</option>
                <option value="nova-2">Nova-2 (Stable)</option>
                <option value="enhanced">Enhanced (Universal)</option>
              </select>
            </div>

            <div className="input-group">
              <label>Language</label>
              <select 
                value={language} 
                onChange={(e) => setLanguage(e.target.value)}
                disabled={isRecording}
              >
                <option value="en-US">English (US)</option>
                <option value="en-GB">English (UK)</option>
                <option value="multi">Multilingual (Auto Detect)</option>
                <option value="es">Spanish</option>
                <option value="fr">French</option>
                <option value="de">German</option>
                <option value="hi">Hindi</option>
              </select>
            </div>

            <div className="checkbox-group">
              <label className="custom-checkbox">
                <input 
                  type="checkbox" 
                  checked={smartFormat} 
                  onChange={(e) => setSmartFormat(e.target.checked)}
                  disabled={isRecording}
                />
                <span className="checkbox-indicator"></span>
                Smart Punctuation
              </label>

              <label className="custom-checkbox">
                <input 
                  type="checkbox" 
                  checked={interimResults} 
                  onChange={(e) => setInterimResults(e.target.checked)}
                  disabled={isRecording}
                />
                <span className="checkbox-indicator"></span>
                Real-Time Drafts
              </label>
            </div>

            {/* Diarization Mode dropdown removed (Hardcoded to Hardware Stereo Separation) */}

            <div className="input-group" style={{ marginTop: '16px' }}>
              <label>Sales Playbook</label>
              <select 
                value={playbook} 
                onChange={(e) => setPlaybook(e.target.value)}
                disabled={isRecording}
              >
                 <option value="saas">B2B SaaS & Tech</option>
                 <option value="insurance">B2C Insurance Sales</option>
                 <option value="realestate">Real Estate & Property</option>
                 <option value="newtonschool">Newton School Bangalore</option>
                 <option value="hearthline">Hearthline DTC Brand</option>
                 <option value="general">General B2C/B2B Sales</option>
               </select>
            </div>

            <div className="input-group" style={{ marginTop: '16px' }}>
              <label>Scroll Focus Mode</label>
              <select 
                value={scrollMode} 
                onChange={(e) => setScrollMode(e.target.value)}
              >
                 <option value="gated">Option 1: Gated (Lock on Mid-Speech)</option>
                 <option value="aggressive">Option 2: Aggressive (Newest Event)</option>
               </select>
            </div>
          </div>

          {/* Canvas Wave Visualizer & Recording Controls */}
          <div className="sidebar-card section-activation">
            <div className="visualizer-wrapper">
              <canvas ref={canvasRef} width="260" height="40" className="canvas-level" />
              {!isRecording && <div className="visualizer-overlay">Audio Stream Off</div>}
            </div>

            {errorMessage && (
              <div className="error-banner">
                <span className="error-icon">⚠️</span>
                <span className="error-text">{errorMessage}</span>
              </div>
            )}

            {!isRecording ? (
              <button className="btn-trigger btn-start" onClick={startRecordingSession}>
                <span className="btn-icon">🎙️</span> Start Copilot Session
              </button>
            ) : (
              <button className="btn-trigger btn-stop" onClick={stopRecordingSession}>
                <span className="btn-icon-stop">■</span> Stop Recording
              </button>
            )}
          </div>

          <div className="sidebar-card helper-guide">
            <h3>Diarization Roles</h3>
            <p>Once speech is captured, click the <strong>"Mark as Rep"</strong> button on your speech bubbles to assign roles. This helps the AI isolate customer speech and deliver targeted coaching advice.</p>
          </div>
        </aside>

        {/* Center: Live Transcript Stream Feed */}
        <main className="transcript-panel">
          <div className="panel-header" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <div>
              <h2>Live Conversation Feed</h2>
              <div className="role-legend">
                <span className="legend-rep">Rep (Right)</span>
                <span className="legend-cust">Customer (Left)</span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', alignSelf: 'center' }}>
              <button className="btn-secondary" onClick={handleDownloadTranscript} style={{ padding: '6px 10px', fontSize: '11px' }}>⬇ Transcript</button>
              <button className="btn-secondary" onClick={handleDownloadSuggestions} style={{ padding: '6px 10px', fontSize: '11px' }}>⬇ Suggestions</button>
            </div>
          </div>

          <div className="transcript-feed-scroll">
            {utterances.length === 0 && !interimText && (
              <div className="transcript-empty-state">
                <div className="empty-state-bubble">🗣️</div>
                <p>Waiting for speech input...</p>
                <span className="empty-state-sub">Activate the copilot and begin speaking. Your diarized transcript blocks will populate here.</span>
              </div>
            )}

            {utterances.map((utt) => {
              const isRep = repSpeakerId !== null ? utt.speaker === repSpeakerId : false;
              const speakerName = isRep ? 'You (Rep)' : 'Customer';
              
              return (
                <div 
                  key={utt.id} 
                  className={`utterance-card-row ${isRep ? 'align-rep' : 'align-customer'}`}
                >
                  <div className={`utterance-card ${isRep ? 'theme-rep' : 'theme-customer'}`}>
                    <div className="utt-meta">
                      <span className="utt-speaker-label">{speakerName}</span>
                      
                      <button 
                        className="btn-mark-rep-badge"
                        style={{ marginLeft: '8px', cursor: 'pointer', padding: '2px 6px', fontSize: '10px', borderRadius: '4px', background: '#3f3f46', color: '#fff', border: 'none' }}
                        onClick={() => {
                          if (isRep) {
                            markSpeakerAsRep(utt.speaker === 0 ? 1 : 0);
                          } else {
                            markSpeakerAsRep(utt.speaker);
                          }
                        }}
                      >
                        {isRep ? 'Swap to Customer' : 'Swap to Rep'}
                      </button>

                      {utt.emotion && (() => {
                        const weights = {
                          "Happy": 1.0,
                          "Calm": 0.0,
                          "Sad": -0.4,
                          "Anxious": -0.5,
                          "Irritated": -0.8,
                          "Agitated": -1.0
                        };
                        const baseWeight = weights[utt.emotion] || 0.0;
                        const score = baseWeight * (utt.emotionScore || 0.0);
                        const displayScore = score >= 0 ? `+${score.toFixed(2)}` : score.toFixed(2);
                        return (
                          <span className={`utt-emotion-badge emotion-${utt.emotion.toLowerCase()}`} style={{ marginLeft: '8px' }}>
                            {utt.emotion} ({displayScore})
                          </span>
                        );
                      })()}
                      
                      <span className="utt-timestamp">{formatTime(utt.start)}</span>
                    </div>
                    <p className="utt-text-content">{utt.text}</p>
                  </div>
                </div>
              );
            })}

            {/* Interim live text draft bubble */}
            {interimText && (
              <div className="utterance-card-row align-customer drafting">
                <div className="utterance-card theme-interim">
                  <div className="utt-meta">
                    <span className="utt-speaker-label">Drafting...</span>
                    <span className="typing-indicator">
                      <span></span>
                      <span></span>
                      <span></span>
                    </span>
                  </div>
                  <p className="utt-text-content">{interimText}</p>
                </div>
              </div>
            )}
            
            <div ref={transcriptEndRef} />
          </div>
        </main>

        {/* Right Side: Cluely Sales Copilot HUD */}
        <section className={`copilot-hud-panel ${flashSuggestion ? 'suggestions-flash-active' : ''}`} style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '15px' }}>
          
          {/* Top Window: Call Milestones Checklist */}
          <div className="hud-checklist-container">
            <div className="checklist-header">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span className="checklist-title">Call Checklist</span>
                <span className="playbook-badge">{playbook.toUpperCase()}</span>
              </div>
              
              {(() => {
                const total = checklistItems.length;
                const completed = checklistItems.filter(i => i.completed).length;
                const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;
                return (
                  <div className="checklist-progress-wrapper">
                    <div className="checklist-progress-bar">
                      <div className="checklist-progress-fill" style={{ width: `${percentage}%` }}></div>
                    </div>
                    <span className="checklist-progress-text">{completed}/{total} Completed ({percentage}%)</span>
                  </div>
                );
              })()}
            </div>
            
            <div className="checklist-items-list">
              {checklistItems.map(item => (
                <div 
                  key={item.id} 
                  className={`checklist-item ${item.completed ? 'completed' : ''}`}
                  onClick={() => {
                    setChecklistItems(prev => prev.map(cli => 
                      cli.id === item.id ? { ...cli, completed: !cli.completed } : cli
                    ));
                  }}
                >
                  <div className="checklist-checkbox">
                    {item.completed && <span className="checkmark-icon">✓</span>}
                  </div>
                  <div className="checklist-item-details">
                    <span className="checklist-item-title">{item.title}</span>
                    <span className="checklist-item-desc">{item.description}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom Window: Dynamic Cues Suggestions */}
          <div 
            className="hud-suggestions-scroll"
            style={{ position: 'relative', display: 'flex', flexDirection: 'column', flexGrow: 1 }}
          >

            {/* Background Canvas: watermark state showing radar monitoring or small talk */}
            {(() => {
              const hasActiveCard = focusQueue.length > 0;
              const isSmallTalk = backgroundStatus.toLowerCase().includes("great job") || backgroundStatus.toLowerCase().includes("keep going");
              return (
                <div className={`hud-background-canvas ${hasActiveCard ? 'hidden-canvas' : ''}`}>
                  <div className="radar-icon-wrapper">
                    <div className="radar-pulse ring-1"></div>
                    <div className="radar-pulse ring-2"></div>
                    <div className="radar-pulse ring-3"></div>
                    <div className="radar-core">{isSmallTalk ? "🎉" : "💡"}</div>
                  </div>
                  <p>{backgroundStatus}</p>
                  <span className="hud-empty-sub">
                    {isSmallTalk 
                      ? "Cues completed. Relax or continue with general small talk."
                      : "Gemini will inject real-time negotiation tactics and objection cues here."}
                  </span>
                </div>
              );
            })()}

            {/* Timeline-style vertical list of cues */}
            {(() => {
              if (focusQueue.length === 0) return null;

              return (
                <div 
                  ref={suggestionsContainerRef}
                  className="suggestions-timeline-container"
                  onScroll={handleSuggestionsScroll}
                >
                  {focusQueue.map((card, idx) => {
                    const isFocused = card.id === focusedCardId;
                    const isCompleted = completedCardIds.has(card.id);
                    
                    // Dynamic scaling variables to prevent fixed height overflow
                    const N = card.bullets ? card.bullets.length : 0;
                    const responseLen = card.exactResponse ? card.exactResponse.length : 0;
                    
                    let bulletFontSize = '13px';
                    let responseFontSize = '12px';
                    let bulletGap = '8px';
                    let cardPaddingTopBottom = '14px';
                    let exactResponseMarginTop = '10px';
                    let exactResponsePadding = '8px 10px';
                    
                    if (N >= 5 || (N >= 4 && responseLen > 100)) {
                      bulletFontSize = '12px';
                      responseFontSize = '11.5px';
                      bulletGap = '5px';
                      cardPaddingTopBottom = '10px';
                      exactResponseMarginTop = '6px';
                      exactResponsePadding = '6px 8px';
                    } else if (N >= 3 || responseLen > 120) {
                      bulletFontSize = '12.5px';
                      responseFontSize = '12px';
                      bulletGap = '6px';
                      cardPaddingTopBottom = '12px';
                      exactResponseMarginTop = '8px';
                      exactResponsePadding = '6px 8px';
                    }

                    return (
                      <div 
                        key={card.id} 
                        id={`timeline-card-${card.id}`}
                        className={`timeline-cue-item ${isFocused ? 'focused' : ''} ${isCompleted ? 'completed' : ''}`}
                        style={{ padding: `${cardPaddingTopBottom} 18px` }}
                      >
                        <div className="timeline-cue-content">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', gap: '8px', borderBottom: '1px solid rgba(255, 255, 255, 0.05)', paddingBottom: '6px' }}>
                            <span className="timeline-cue-number" style={{ fontSize: '10px', color: isCompleted ? 'var(--accent-emerald)' : 'rgba(255, 255, 255, 0.4)', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                              Card {idx + 1}
                            </span>
                            {card.searchQuery && (
                              <span className="timeline-cue-query-badge" style={{ fontSize: '10px', color: isCompleted ? 'var(--accent-emerald)' : '#c084fc', opacity: 0.8, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap', maxWidth: '180px' }} title={card.searchQuery}>
                                {card.searchQuery}
                              </span>
                            )}
                          </div>
                          
                          <div className="card-bullets-list" style={{ display: 'flex', flexDirection: 'column', gap: bulletGap, marginTop: '6px' }}>
                            {card.bullets && card.bullets.map((bullet) => (
                              <div 
                                key={bullet.id} 
                                className={`bullet-item ${bullet.completed ? 'completed' : ''}`}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '8px',
                                  transition: 'all 0.3s ease'
                                }}
                              >
                                {bullet.tag && (
                                  <span 
                                    className="bullet-tag-badge" 
                                    style={{
                                      fontSize: '9px',
                                      fontWeight: 'bold',
                                      background: bullet.completed ? 'rgba(16, 185, 129, 0.15)' : 'rgba(168, 85, 247, 0.15)',
                                      color: bullet.completed ? '#34d399' : '#c084fc',
                                      border: bullet.completed ? '1px solid rgba(16, 185, 129, 0.25)' : '1px solid rgba(168, 85, 247, 0.25)',
                                      padding: '1px 6px',
                                      borderRadius: '4px',
                                      textTransform: 'uppercase',
                                      letterSpacing: '0.5px',
                                      whiteSpace: 'nowrap'
                                    }}
                                  >
                                    {bullet.tag}
                                  </span>
                                )}
                                <span className="timeline-cue-instruction" style={{ fontSize: bulletFontSize, fontWeight: '500', color: bullet.completed ? 'var(--accent-emerald)' : '#fff', flex: 1 }}>
                                  {bullet.directionText}
                                </span>
                              </div>
                            ))}
                          </div>

                          {card.exactResponse && (
                            <div 
                              className="card-exact-response-speech"
                              style={{
                                marginTop: exactResponseMarginTop,
                                padding: exactResponsePadding,
                                background: isCompleted ? 'rgba(16, 185, 129, 0.05)' : 'rgba(168, 85, 247, 0.05)',
                                borderLeft: isCompleted ? '3px solid var(--accent-emerald)' : '3px solid var(--accent-purple)',
                                borderRadius: '0 4px 4px 0',
                                transition: 'all 0.3s ease'
                              }}
                            >
                              <p className="timeline-cue-phrase" style={{ margin: 0, fontStyle: 'italic', fontSize: responseFontSize, color: isCompleted ? 'var(--accent-emerald)' : '#fff', lineHeight: '1.4' }}>
                                “{card.exactResponse}”
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <div ref={suggestionsEndRef} style={{ height: '0', overflow: 'hidden' }} />
                </div>
              );
            })()}
          </div>
        </section>
      </div>
    </div>
  );
}
