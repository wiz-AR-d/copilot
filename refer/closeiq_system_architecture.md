# CloseIQ: System & Deployment Architecture

**CloseIQ** is a real-time AI Sales Copilot built as an active **Conversation Intelligence Layer**—not a transcription tool or post-call note-taker. Distributed as a **Chrome Manifest V3 Side Panel Extension** backed by a cloud **WebSocket AI Gateway (`stt-proxy`)**, a **React Admin & Deal-Prep Portal**, **Supabase Cloud**, **Qdrant Cloud**, and low-latency AI inference APIs (**Deepgram, Groq, Gemini, Tavily**), CloseIQ acts as a second brain for sales reps during live calls—surfacing direction-first objection handling, competitor battlecards, and deal-personalized cues in **under 350ms**.

---

## 1. End-to-End Live Call Pipeline

This is the complete chronological execution path from physical browser audio capture through local edge gatekeepers, dual-LLM cognitive routing, parallel playbook + account-dossier RAG retrieval, and semantic HUD updates:

```mermaid
flowchart TD
    subgraph Capture["Browser: Stereo Audio Capture & Mixing"]
        A1["Rep Microphone Stream"] -->|"Channel 0 - Left"| A3["AudioContext Channel Merger"]
        A2["Tab / Meet Loopback Audio"] -->|"Channel 1 - Right"| A3
        A3 -->|"Interleave Float32"| A4["Convert to Int16 PCM"]
        A4 -->|"Binary WSS + JWT + playbook + deal_id"| B["stt-proxy Cloud Gateway"]
    end

    subgraph STT["Server: STT Proxy & Utterance Aggregation"]
        B -->|"Accumulate PCM floats"| B_Buf["repAudioSamples / customerAudioSamples"]
        B -->|"Forward raw PCM bytes"| C["Deepgram Nova-3 Live Streaming"]
        C -->|"Live Multichannel Chunks"| B
        B -->|"Process Chunk"| D["TranscriptAggregator"]
        D -->|"Channel Index Diarization"| D1{"Punctuation or 1.5s VAD?"}
        D1 -->|"Yes"| D2["Finalize Utterance"]
        D2 -->|"Extract wav2vec2 slice"| SER["Local wav2vec2 SER"]
        SER -->|"Attach Emotion & Score"| E["Unified Utterance Event"]
    end

    subgraph Funnel["Event Detector: 0ms-20ms Local Gatekeeper Funnel"]
        E -->|"Scan playbook keywords & overrides"| K_Scan{"Keyword Matched?"}
        K_Scan -->|"Yes"| SetBypass["Bypass NLI & Collect Guidelines"]
        SetBypass --> LLM1["Groq Llama 3.1 8B Classifier - LLM 1"]

        K_Scan -->|"No"| H{"Filler Utterance?"}
        H -->|"Yes"| H_QA{"Answering Rep Question?"}
        H_QA -->|"No"| ExitGate["Early Exit - Keep Active Cards"]
        H_QA -->|"Yes"| LLM1

        H -->|"No"| I{"Simple Greeting?"}
        I -->|"Yes"| ExitGate
        I -->|"No"| ZeroShot["Local Zero-Shot NLI DeBERTa"]

        ZeroShot -->|"Small Talk >= 80%"| ExitZero["Early Exit - Keep Active Cards"]
        ZeroShot -->|"Actionable < 80%"| LLM1
    end

    subgraph Routing["Intent Routing, Scroll-Back & Parallel Retrieval"]
        LLM1 -->|"Intents + Decomposed Queries"| L3{"Intents Empty / NONE?"}
        L3 -->|"Yes"| ExitNone["Exit - Keep Screen Clean"]
        L3 -->|"No"| M1["Check Last 5 Session Cards (MiniLM >= 0.70)"]
        M1 -->|"All Sub-Queries Covered"| ScrollBack["Skip Search: Emit focus_card WS Event"]
        M1 -->|"New Topic"| ParallelSearch["Concurrent Lookup via Promise.all"]

        ParallelSearch --> SellerRAG["Qdrant Seller RAG (company_id + playbook)"]
        ParallelSearch --> DealRAG["Qdrant Prospect Dossier (company_id + deal_id)"]
        ParallelSearch -->|"Public Intent & Local Score < 0.60"| Tavily["Tavily Live Competitor Web Search"]
    end

    subgraph Generation["Context Consolidation & LLM 2"]
        SellerRAG --> Assemble["Assemble Prompt: Seller Facts + Prospect Reality + Active Stage"]
        DealRAG --> Assemble
        Tavily --> Assemble
        Assemble --> LLM2["Groq Llama 3.1 8B Generator - LLM 2"]
        LLM2 -->|"Push Bullet Tags + Say Cue via WSS"| UI["Chrome Extension React HUD"]
    end

    subgraph HUD["Browser: Timeline Rendering & Semantic Check-Off"]
        UI --> Parse["Extract Dynamic Tags & Say Block"]
        Parse --> Dedup{"Jaccard Overlap Duplicate?"}
        Dedup -->|"Yes"| Discard["Discard Card"]
        Dedup -->|"No"| Append["Append to Chronological Timeline"]
        Append --> ScrollMode{"Scroll Mode: Aggressive vs Gated"}
        ScrollMode -->|"Safe to Scroll"| Center["Smooth-Center Focused Card"]
        ScrollMode -->|"Rep Mid-Read"| Hold["Hold Position & Queue Silently"]
        Center --> MiniLM["In-Browser MiniLM on Rep Transcript"]
        MiniLM -->|"Cosine Similarity >= 0.65"| CheckBullet["Mark Bullet Done (Emerald Highlight)"]
        CheckBullet --> AllDone{"All Card Bullets Done?"}
        AllDone -->|"Yes"| AutoAdvance["Auto-Scroll Next or Resume Backtrack Target"]
    end
```

---

## 2. Core Design Philosophy & Capabilities

| Principle | Architectural Implementation | Why It Matters |
| :--- | :--- | :--- |
| **Event-Driven, Not Chunk-Driven** | `TranscriptAggregator` resolves punctuation/1.5s VAD boundaries and passes finalized events through an `EventDetector` before any suggestion lane runs. | Prevents noisy flickering cards on partial speech fragments; only genuine buyer intents surface to the rep. |
| **Zero-Bleed Stereo Diarization** | Browser `AudioContext` forces Rep Mic onto `Channel 0` and Customer Tab onto `Channel 1` into Deepgram `multichannel=true` (`diarize=false`). | 100% deterministic speaker attribution with zero AI diarization latency or cross-talk confusion. |
| **Edge Cost & Latency Funnel** | 0ms filler/greeting/keyword checks + 20ms in-process `nli-deberta-v3-small` zero-shot filter drop ~70%+ of casual banter before calling Groq. | Keeps end-to-end response times under 350ms while reducing cloud LLM token spend by >10x. |
| **Dual-Grounded Intelligence** | `stt-proxy` concurrently queries the org's **Playbook & Fact Vault** (`company_id`), the active **Target Account Dossier** (`deal_id`), and **Tavily live web search** for unindexed competitors. | Combines how *your* team sells with *that specific buyer's* stack, pain points, and live market intel. |
| **Direction-First, Anti-Script HUD** | LLM 2 outputs concise tagged data bullets plus one natural `(Say: "...")` anchor; an in-browser `MiniLM` WASM model auto-checks bullets ($\ge 0.65$ cosine) as the rep speaks. | Preserves rep authenticity instead of turning them into a teleprompter, while auto-tracking call progress. |

---

## 3. Cloud Deployment Architecture

CloseIQ separates lightweight browser/static UIs from stateful WebSocket/ML compute and managed cloud data stores:

```mermaid
flowchart TB
    subgraph ClientEdge["Client Edge (Rep & Admin Browsers)"]
        EXT["Chrome Extension MV3 (packages/ui)\nDistributed via Chrome Web Store\n• Stereo Audio Mixer + Tab Loopback\n• In-Browser WASM MiniLM Check-Off"]
        WEB["Admin & Deal Portal (packages/web)\nHosted on Cloud Static Edge (Vercel / Cloudflare Pages)\n• Playbook Studio & Document Vault\n• Prospect Dossier / Persona Prep"]
    end

    subgraph AppTier["Real-Time Application Tier (Managed Cloud Node Host - Render / Railway / Cloud VM)"]
        GW["stt-proxy Gateway (Node.js Express + WSS)\n• Supabase JWT Auth & Tenant Resolution\n• Deepgram Stream Orchestrator & VAD\n• In-Process ONNX: DeBERTa NLI, wav2vec2 SER, MiniLM"]
    end

    subgraph DataCloud["Managed Cloud Data & Vector Tier"]
        SB["Supabase Cloud\n• Auth (Work-Email JWT + Session Sync)\n• Postgres: companies, profiles, playbooks,\n  company_documents, deals / prospect_dossiers"]
        QD["Qdrant Cloud (Collection: playbooks)\n• Indexed by company_id + playbook + deal_id"]
    end

    subgraph AICloud["External Cloud AI & Search APIs"]
        DG["Deepgram Nova-3\nStreaming Multichannel STT"]
        GQ["Groq Cloud\nLlama 3.1 8B (LLM 1 + LLM 2)"]
        GM["Google Gemini API\nPlaybook & Prospect Synthesis"]
        TV["Tavily Search API\nLive Competitor Web Lookup"]
    end

    EXT <-->|"WSS (TLS): Int16 Stereo PCM + JWT + playbook + deal_id"| GW
    WEB <-->|"HTTPS: Playbook / RAG / Prospect Ingestion"| GW
    WEB <-->|"HTTPS: Auth & Playbook CRUD"| SB
    EXT <-->|"HTTPS: Auth Sync & Checklist Fetch"| SB
    GW <-->|"HTTPS: JWT Verify, Profile, Playbook & Deal Load"| SB
    GW <-->|"REST API: Parallel Seller + Prospect Vector Search"| QD
    GW <-->|"WSS: Live Multichannel Audio & Transcripts"| DG
    GW <-->|"HTTPS: Intent Classification & Suggestion Gen"| GQ
    GW <-->|"HTTPS: Document & Dossier Decomposition"| GM
    GW <-->|"HTTPS: Real-Time Competitor Snippets"| TV
```

### Deployment Component Breakdown

| Layer | Deployment Target | Responsibility & Key Config |
| :--- | :--- | :--- |
| **Chrome Extension (`packages/ui`)** | Chrome Web Store (Manifest V3 Side Panel) | Captures `tabCapture` + mic audio, connects via `wss://` with JWT, `playbook`, and `deal_id`; syncs auth token via `chrome.storage.local`. |
| **Web Portal (`packages/web`)** | Vercel / Cloudflare Pages (`app.closeiq.in`) | Manager portal for playbook authoring, Dual-Pipeline ingestion (Checklists + RAG docs), and Prospect/Deal dossier creation. |
| **Real-Time Gateway (`stt-proxy`)** | Persistent Cloud Node Host (Render / Railway / Cloud VM, 2–4 GB RAM) | Holds long-lived WebSocket connections and keeps local ONNX models (`DeBERTa`, `wav2vec2`, `MiniLM`) warm in memory for <20ms filtering. |
| **Database & Auth** | Supabase Cloud (Managed Postgres + GoTrue) | Stores `companies`, `profiles`, `playbooks`, `company_documents`, `deals`, and RLS tenant policies. |
| **Vector Store** | Qdrant Cloud | Single `playbooks` collection with keyword payload indexes on `company_id`, `playbook`, and `deal_id` for strict isolation. |
| **AI & Search APIs** | Deepgram, Groq, Gemini, Tavily | Managed HTTPS/WSS APIs; zero training retention on customer call data. |

---

## 4. Runtime Sequence Diagram (Live Call Turn)

```mermaid
sequenceDiagram
    autonumber
    actor Rep as Sales Rep (Extension HUD)
    participant Proxy as stt-proxy (Cloud Node)
    participant AuthDB as Supabase + Qdrant Cloud
    participant DG as Deepgram Nova-3
    participant Groq as Groq (Llama 3.1 8B)
    participant Web as Tavily Search

    Rep->>Proxy: WSS Connect (JWT, playbook, deal_id)
    Proxy->>AuthDB: Verify JWT → resolve company_id, playbook rules, deal context
    AuthDB-->>Proxy: Tenant rules + Checklist + Prospect Dossier ready

    Rep->>Proxy: Stream 16kHz Stereo PCM (Ch0=Rep, Ch1=Prospect)
    Proxy->>DG: Forward multichannel audio stream
    DG-->>Proxy: Transcript chunk (Channel 1: Prospect speaks)
    Proxy->>Proxy: VAD / Punctuation finalize + wav2vec2 SER + 0ms/20ms DeBERTa Gatekeeper

    alt Actionable Objection / Inquiry
        Proxy->>Groq: LLM 1 — Classify intents & split compound queries
        Groq-->>Proxy: intents + searchQueries[]
        par Parallel Context Retrieval
            Proxy->>AuthDB: Qdrant Search (company_id + playbook)
            Proxy->>AuthDB: Qdrant Search (company_id + deal_id)
            opt Unknown Competitor / Low RAG Score
                Proxy->>Web: Tavily Search for live competitor facts
                Web-->>Proxy: Filtered web snippets
            end
        end
        Proxy->>Groq: LLM 2 — Synthesize bullets + 1 (Say: "...") cue + stage context
        Groq-->>Proxy: Grounded Suggestion Card
        Proxy-->>Rep: WSS suggest payload
        Rep->>Rep: Jaccard dedup → Render card & center focus
        Rep->>Rep: In-browser MiniLM checks off bullets as Rep responds (>= 0.65)
    else Small Talk / Greeting / Covered by Past Card
        Proxy-->>Rep: Early Exit (no card) OR focus_card scroll-back
    end
```

---

## 5. Use Case Diagram

```mermaid
flowchart LR
    Rep(["Sales Rep"])
    Mgr(["Sales Manager / Admin"])
    Buyer(["Target Prospect / Customer"])

    subgraph Platform["CloseIQ Cloud & Extension Platform"]
        UC1["Sign In via Work Email & Sync Session"]
        UC2["Manage Company Playbooks & Checklists"]
        UC3["Upload Seller Docs to Qdrant RAG"]
        UC4["Configure Category & Keyword Overrides"]
        UC5["Create / Ingest Prospect Company Dossier"]
        UC6["Select Playbook & Target Account"]
        UC7["Conduct Live Call with Stereo HUD Cues"]
        UC8["Auto-Track Checklist & Objection Resolution"]
    end

    Mgr --> UC1
    Mgr --> UC2
    Mgr --> UC3
    Mgr --> UC4

    Rep --> UC1
    Rep --> UC5
    Rep --> UC6
    Rep --> UC7
    Rep --> UC8
    Buyer -.->|"Live Tab Audio"| UC7
```

---

## 6. Security & Zero-Retention Design

* **Zero Audio Persistence:** Live PCM buffers exist strictly in volatile memory for real-time Deepgram streaming and transient `wav2vec2` emotion scoring, then are immediately discarded.
* **Strict Tenant Partitioning:** Every database row and Qdrant vector carries `company_id` (derived server-side from the verified Supabase JWT—never trusted blindly from client payloads).
* **No Model Training:** External inference providers (Deepgram, Groq, Gemini) are invoked via API-only endpoints with zero customer-data training retention.
