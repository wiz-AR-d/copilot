# Live Sales Copilot: End-to-End Pipeline Walkthrough

This document traces the complete chronological journey of a conversation frame from the physical sound capture in the user's browser, through low-latency local filters and cognitive classification layers, and down to the cascading visual stack on the agent's screen.

---

## 1. End-to-End Pipeline Flowchart

The following flowchart outlines the chronological path of audio capture, transcription, local gatekeeper checks, cognitive intent classification, context consolidation, search retrieval, suggestion generation, and visual card rendering.

```mermaid
flowchart TD
    %% Browser Capture
    subgraph Browser: Audio Capture & Mixing
        A1[Rep Microphone Stream] -->|Channel 0 - Left| A3[AudioContext Channel Merger]
        A2[Tab/Display Loopback Audio] -->|Channel 1 - Right| A3
        A3 -->|Interleave Float32 samples| A4[Convert to Int16 PCM]
        A4 -->|Send binary packet via WebSocket| B[stt-proxy Server]
    end

    %% STT Proxy Receive
    subgraph Server: STT Proxy & Transcription
        B -->|Accumulate PCM floats| B_Buf[repAudioSamples / customerAudioSamples]
        B -->|Forward raw PCM bytes| C[Deepgram Live Streaming SDK]
        C -->|Live Transcript Chunks JSON| B
        B -->|Process Chunk| D[TranscriptAggregator]
    end

    %% Transcript Aggregation
    subgraph Transcript Aggregation & SER
        D -->|Diarize via Channel Index| D1{Punctuation or VAD?}
        D1 -->|Yes| D2[Finalize Utterance Event]
        D2 -->|Extract wav2vec2 audio slice| SER[Speech Emotion Recognition]
        SER -->|Add Emotion & emotionScore| E[Unified Utterance Event]
    end

    %% Low-Latency Funnel
    subgraph Event Detector: Local Gatekeeper Funnel
        E -->|Scan playbooks & overrides| K_Scan{Any Keyword matched?}
        
        K_Scan -->|Yes| SetBypass[Flag NLI Zero-Shot Bypass & Collect Keyword Guidelines]
        SetBypass --> LLM1[Groq Llama 3.1 8B Classifier - LLM 1]
        
        K_Scan -->|No| H{Is Filler Utterance?}
        H -->|Yes| H_QA{isRespondingToQuestion?}
        H_QA -->|No| ExitGate[Gatekeeper Exit - Keep Screen Cards]
        H_QA -->|Yes| LLM1
        
        H -->|No| I{Is Simple Greeting?}
        I -->|Yes| ExitGate
        I -->|No| ZeroShot[Run Local Zero-Shot NLI DeBERTa]
        
        ZeroShot -->|"Score >= 80% Small Talk"| ExitZero[Exit - Keep Screen Cards]
        ZeroShot -->|"Score < 80% Small Talk"| LLM1
    end

    %% Cognitive Processing
    subgraph Server: Intent Routing & Safety Gate
        LLM1 -->|Classify intents & query array| L3{Intents Empty / NONE?}
        L3 -->|Yes| ExitNone[Exit - Discard Guidelines & Clear/Keep-Going UI]
        L3 -->|No| M1[Check server-side last 5 cards similarity]
        M1 -->|All sub-queries covered| ScrollBack[Bypass Search: Send focus_card WebSocket]
        M1 -->|Not covered| QueryRAG[Query Parallel RAG & Selective Tavily Search]
    end

    %% Search & Prompt Build
    subgraph Server: Context Consolidation & LLM 2
        QueryRAG --> AssemblePrompt[Assemble Prompt Context]
        AssemblePrompt --> N1[Groq Llama 3.1 8B Suggestion Generator - LLM 2]
        N1 -->|Push suggest list with dynamic category tags via WS| UI[React HUD]
    end

    %% React UI Cascades
    subgraph Browser: UI Rendering & Chronological HUD
        UI --> UI_BulletParser{Bullet tag & Respond phrasing extraction}
        UI_BulletParser --> UI_Deduplicate{Deduplication overlap check}
        UI_Deduplicate -->|Duplicate| UI_Discard[Discard Card]
        UI_Deduplicate -->|Unique| UI_Timeline[Append to focusQueue Timeline]
        
        UI_Timeline --> FocusSelector{Evaluate scrollMode: aggressive vs gated}
        FocusSelector -->|Aggressive / Gated safe| UI_Scroll[Smoothly scroll to center focused card]
        FocusSelector -->|Gated mid-read locked| UI_Hold[Hold scroll position, append silently]
        
        UI_Scroll --> Q1[Local browser MiniLM embedding on Rep spoken words]
        Q1 --> Q2{Cosine Similarity >= 0.65?}
        Q2 -->|Yes| Q3[Mark individual bullet Completed, strikeout green, check-off]
        Q3 --> Q4{Are all bullets in card completed?}
        Q4 -->|Yes| Q5[Mark card completed, auto-scroll forward or resume backtrack target]
    end
```

---

## 2. Chronological Segment Breakdown

### Segment 1: Stereo Audio Capture & Mixer (Browser)
*   **Why it is there:** Capturing call audio with perfect client/agent separation. Standard browser diarization is slow and inaccurate. By forcing the Sales Rep's microphone into the Left channel and the customer's tab audio into the Right channel, we get a clean stereo stream with zero bleed or channel mixing.
*   **How it works:** Creates an `AudioContext` at 16kHz. Merges the microphone stream (`micSource`) and the screen/tab capture audio stream (`displaySource`) into a stereo `ChannelMergerNode`. A `ScriptProcessorNode` processes the interleaved stereo floats, scales them, converts them to 16-bit Int16 PCM, and streams the binary payload over a WebSocket.
*   **Code Mappings:**
    *   *Microphone access:* [`App.jsx: L305-L316`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/packages/ui/src/App.jsx#L305-L316)
    *   *Tab audio loopback capture:* [`App.jsx: L318-L340`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/packages/ui/src/App.jsx#L318-L340)
    *   *Stereo channel merger:* [`App.jsx: L342-L356`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/packages/ui/src/App.jsx#L342-L356)
    *   *Float32 to Int16 PCM conversion & sending:* [`App.jsx: L364-L387`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/packages/ui/src/App.jsx#L364-L387)

---

### Segment 2: STT Proxy (Server Gateway)
*   **Why it is there:** Manages connections, coordinates real-time audio streams, feeds speech chunks to the transcription engine, and manages the session logs.
*   **How it works:** Spins up an Express WebSocket server. When a client connects, it starts a Deepgram live transcription session with stereo separation. It receives the raw PCM frames from the client and forwards them directly to Deepgram.
*   **Code Mappings:**
    *   *WebSocket server setup:* [`server.js: L50-L75`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/services/stt-proxy/server.js#L50-L75)
    *   *Deepgram connection initiation:* [`server.js: L610-L635`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/services/stt-proxy/server.js#L610-L635)

---

### Segment 3: Deepgram Live Streaming SDK (Speech-to-Text)
*   **Why it is there:** Translates raw audio streams into real-time transcript chunks, providing fast word timings and separate channel transcripts.
*   **How it works:** Uses Deepgram's streaming WebSocket API with `multichannel=true` and `diarize=false`. It processes left-channel audio as Speaker 0 (Rep) and right-channel audio as Speaker 1 (Customer).
*   **Code Mappings:**
    *   *Deepgram API Query Options:* [`server.js: L611`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/services/stt-proxy/server.js#L611)

---

### Segment 4: Transcript Aggregator (Diarization & Utterance Finalization)
*   **Why it is there:** Resolves interim transcript chunks into finalized sentences. Groups raw text segments into clean blocks and detects when a speaker has finished speaking.
*   **How it works:** Tracks speech channel-index to assign roles. Uses two finalization mechanisms:
    1.  **Punctuation Trigger:** If a chunk contains terminal punctuation (`.`, `?`, `!`), finalizes the speaker's utterance immediately.
    2.  **VAD Silence Watchdog:** If 1.5 seconds pass without any new words from a channel, finalizes the segment to prevent delayed responses.
*   **Code Mappings:**
    *   *Diarized Channel routing:* [`server.js: L220-L245`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/services/stt-proxy/server.js#L220-L245)
    *   *Punctuation-based finalization check:* [`server.js: L260-L280`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/services/stt-proxy/server.js#L260-L280)
    *   *VAD silence watchdog timers:* [`server.js: L285-L315`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/services/stt-proxy/server.js#L285-L315)

---

### Segment 5: Speech Emotion Recognition (SER)
*   **Why it is there:** Captures customer sentiment/agitation in real-time, allowing managers and reps to adjust pitch immediately.
*   **How it works:** When an utterance is finalized, extracts the corresponding audio samples slice. Feeds the raw floats into a local ONNX `wav2vec2-base-Speech_Emotion_Recognition` pipeline. Attaches the primary emotion (e.g. happy, anxious, irritated) and its confidence score to the finalized utterance metadata.
*   **Code Mappings:**
    *   *Emotion pipeline extraction & inference:* [`server.js: L320-L355`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/services/stt-proxy/server.js#L320-L355)

---

### Segment 6: Local Playbook Keyword Scanner (Low-Latency Bypass)
*   **Why it is there:** Bypasses LLM classification layers for high-value playbooks keywords (like specific competitors or certifications), reducing latency to 0ms.
*   **How it works:** Scans the text against a list of static keyword definitions inside the playbook configuration file. If a match is found, gathers the target guidelines, flags a classifier bypass, and immediately proceeds to LLM 2.
*   **Code Mappings:**
    *   *Keyword lookup loop:* [`detector.js: L210-L230`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/services/event-detector/detector.js#L210-L230)

---

### Segment 7: Simple Greeting & Filler Gatekeepers
*   **Why it is there:** Prevents simple greetings ("hello", "good morning") or fillers ("uh", "ah") from triggering cognitive LLM API lookups.
*   **How it works:** Applies regex gatekeeper tests. If the text matches, exits early without generating cards, updating the visual feed.
*   **Code Mappings:**
    *   *Filler utterance check:* [`detector.js: L234-L240`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/services/event-detector/detector.js#L234-L240)
    *   *Simple greeting check:* [`detector.js: L241-L247`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/services/event-detector/detector.js#L241-L247)

---

### Segment 8: Local Zero-Shot NLI Small Talk Filter (Transformers.js)
*   **Why it is there:** Identifies casual conversational drift (small talk) locally at 0 token cost, avoiding unnecessary upstream LLM API latency.
*   **How it works:** If sales keywords are absent in the context, runs a local `Xenova/nli-deberta-v3-small` zero-shot classification pipeline. If similarity to the label "small talk / casual greeting" is $\ge 0.80$, exits the pipeline.
*   **Code Mappings:**
    *   *Zero-shot pipeline execution:* [`detector.js: L249-L270`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/services/event-detector/detector.js#L249-L270)

---

### Segment 9: Cognitive Intent Router (LLM 1)
*   **Why it is there:** Decomposes compound, pronoun-diluted customer objections into clean sub-queries.
*   **How it works:** Routes the utterance to Groq's Llama 3.1 8B. Evaluates the text against playbook intent categories, returning a structured JSON containing active categories and a decomposed `suggested_search_queries` string array.
*   **Code Mappings:**
    *   *Groq LLM 1 API execution & prompt context formatting:* [`detector.js: L271-L300`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/services/event-detector/detector.js#L271-L300)

---

### Segment 10: Server-Side Scroll-Back Match Checker
*   **Why it is there:** Prevents duplicate card generation by verifying if a past card in the timeline already answers the new compound queries.
*   **How it works:** Compares the decomposed queries against the last 5 cards in the session's queue. If every sub-query matches a bullet of a previous card (similarity $\ge 0.70$ computed using `MiniLM-L6-v2`), the server skips RAG search and suggestion generation, instead sending a `focus_card` WebSocket command to scroll the UI back to that card.
*   **Code Mappings:**
    *   *Combinatorial history matching loop:* [`server.js: L404-L450`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/services/stt-proxy/server.js#L404-L450)

---

### Segment 11: Parallel RAG & Selective Tavily Search
*   **Why it is there:** Performs parallel vector database lookups for each split query, selectively querying the Tavily Search API only for public competitor queries with low internal RAG confidence.
*   **How it works:** Resolves all sub-queries concurrently via `Promise.all`. For each query, retrieves internal documents from Qdrant. If the query belongs to a public category and the top local score is $< 0.60$, executes a Tavily web search, filtering results using local similarity scoring to discard noise.
*   **Code Mappings:**
    *   *Parallel lookup execution loop:* [`server.js: L455-L530`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/services/stt-proxy/server.js#L455-L530)

---

### Segment 12: Grounded Suggestion Generation (LLM 2)
*   **Why it is there:** Synthesizes the consolidated internal RAG playbooks and web search facts into a single unified suggestion card with dynamic bullet tags.
*   **How it works:** Formulates a prompt combining search facts and system formatting rules. Instructs LLM 2 to generate bullet point suggestions, prefixing each with a dynamic 1-2 word tag in square brackets describing its sub-topic (e.g. `[UGC Degree]`, `[EMI Financing]`). Sends the card over WebSocket to the client.
*   **Code Mappings:**
    *   *Grounding prompt & dynamic tagging instructions:* [`server.js: L555-L600`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/services/stt-proxy/server.js#L555-L600)

---

### Segment 13: HUD Timeline Rendering (Browser UI)
*   **Why it is there:** Renders the sales copilot queue in chronological order, displaying dynamic tag pills next to individual bullet cues, and managing scroll alignment profiles.
*   **How it works:**
    *   *Deduplication:* Prevents visual duplication by performing Jaccard overlap tests on bullet points.
    *   *Dynamic Tag Extraction:* Uses `^\[(.*?)\]\s*(.*)$` to pull tag names from the text, strip them from the displayed advice, and render them as color-coded badges.
    *   *Visual Highlighting:* Renders cards chronologically at 100% opacity and scale 1.0 (no blur), placing a purple glowing outline on the focused card.
*   **Code Mappings:**
    *   *Tag parsing & extraction logic:* [`App.jsx: L772-L788`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/packages/ui/src/App.jsx#L772-L788)
    *   *Visual cards layout render loop:* [`App.jsx: L1368-L1415`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/packages/ui/src/App.jsx#L1368-L1415)
    *   *CSS glow styles:* [`App.css: L1415-L1445`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/packages/ui/src/App.css#L1415-L1445)

---

### Segment 14: Local Semantic Completion & Backtrack Resuming
*   **Why it is there:** Ticks off individual bullet points dynamically as the agent speaks, auto-scrolling to track conversation flow.
*   **How it works:** Runs a local browser `all-MiniLM-L6-v2` model. When the Rep speaks, calculates similarity against incomplete bullets. If similarity $\ge 0.65$, marks the bullet completed. If the Rep backtracked to a past card, the HUD scrolls back up to center it and saves the origin card ID. Upon card completion, it automatically scrolls back down to resume focus on the original card.
*   **Code Mappings:**
    *   *Local checklist matching & backtracking:* [`App.jsx: L282-L320`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/packages/ui/src/App.jsx#L282-L320)
    *   *Watchdog completion scroll & resume target hook:* [`App.jsx: L273-L291`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/packages/ui/src/App.jsx#L273-L291)
    *   *Manual scroll interceptors & floating banner:* [`App.jsx: L211-L260`](file:///Users/arkapravorajkonwar/Documents/bruh/arkham/packages/ui/src/App.jsx#L211-L260)
