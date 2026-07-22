# Intelligent Focus & Bi-directional Scroll Alignment

This document specifies the technical design and actual implementation of the scroll-focused sales HUD. It details the call milestones checklist, card slot dimensions, speech-driven focus navigation, query coverage check-backs, and debounced scroll-snap lock-in mechanics.

---

## 1. HUD Visual Focus & Sizing

To preserve conversational context and readability during calls, suggestion cards are styled with rigid, fixed heights and clean green highlights on completion.

### A. Focus Highlights (No strikeouts or dimming)
*   The React app maintains an active ID state `focusedCardId` (persisted to `localStorage`).
*   The card matching `focusedCardId` receives the `.focused` CSS class, rendering a highlighted purple glow border:
    `border: 2px solid rgba(168, 85, 247, 0.75)`
*   **Green Completed Style:** When completed, cards receive a glowing green border (`var(--accent-emerald)`) and completed text turns emerald green. 
*   **No Readability Dilution:** Suggestion bullets and response text are **never struck out (`line-through`) or dimmed** to low opacity. All playbook text remains 100% visible and bright so that the representative can read it easily at any time.

### B. Proportional Flex Sizing & 2-Card Viewport
*   **Dynamic Font Scaling:** Font sizes inside the cards scale up or down proportionally based on the number of bullets, ensuring text always fills the available card space without leaving large empty white spaces.
*   **Card Height:** `.timeline-cue-item` dynamically distributes its height. The timeline container holds exactly two cards at a time. The two cards divide the vertical window height proportionally based on how much content they contain, allowing longer cards to take up more vertical space and shorter cards to take up less.
*   **Container Viewport:** The suggestions container `.suggestions-timeline-container` is set to `flex: 1` to fill the available sidebar space cleanly, ensuring exactly two slots (Slot 1: Previous Card, Slot 2: Active Card) are visible at any time via strict CSS scroll-snapping.

---

## 2. Query Decomposition & "Answers the Question" Verification

To handle compound objections and prevent visual card duplication, the pipeline decomposes incoming customer queries and verifies if the combination of bullets on an existing card already answers the query.

### A. Parallel Query Splitting Pipeline
When the customer raises an objection, LLM 1 (Groq Classifier) processes the utterance:
1.  **Intent Classification:** LLM 1 detects all active category codes (e.g. `[FEES, PLACEMENT]`).
2.  **Query Decomposition:** LLM 1 outputs an array of distinct, pronoun-resolved sub-topic search queries (e.g. `["Newton School degree UGC recognition", "Newton School fees structure"]`).
3.  **Parallel RAG Search:** The proxy server runs concurrent vector lookups (using `Promise.all` in Node.js) to fetch precise, non-diluted facts for each query.
4.  **LLM Ingestion:** The proxy server injects all split-retrieved local RAG facts and Tavily web snippets into LLM 2's prompt context. LLM 2 compiles the facts into suggestions.

### B. Combinatorial Bullet Coverage Verification (RAG Bypass)
Before proceeding to generate a new card, the proxy server scans the last 5 cards in the history to check if their existing bullet points already answer the decomposed queries.

```mermaid
flowchart TD
    CustomerSpeech[Customer Speaks Objection] --> LLM1[Run EventDetector: Extract Sub-Queries Array]
    LLM1 --> LoopHistory[Iterate last 5 cards in queue]
    
    LoopHistory --> CategoryCheck{Does intent category match card category?}
    
    CategoryCheck -->|No| NextCard[Check next card in history]
    CategoryCheck -->|Yes| SubQueryLoop[For each Sub-Query in the Array...]
    
    SubQueryLoop --> BulletMatch{Check if at least one component has similarity >= 0.88}
    
    BulletMatch -->|Yes| NextSubQuery[Topic is Covered. Check next Sub-Query]
    BulletMatch -->|No| NextCard[Card is insufficient. Check next card in history]
    
    NextSubQuery --> AllCovered{Are ALL Sub-Queries Covered by this Card?}
    AllCovered -->|Yes| ScrollBack[All parts answered: Send focus_card command]
    AllCovered -->|No| SubQueryLoop
    
    NextCard --> AllChecked{Checked all 5 cards?}
    AllChecked -->|No| LoopHistory
    AllChecked -->|Yes: No card answers fully| RunGen[Run Parallel RAG & LLM 2 Generator]
    RunGen --> NewCard[Generate new combined card]
```

---

## 3. Dynamic Category Tagging & Search Query Headers

### A. Dynamic Tagging
LLM 2 is instructed to prefix each bullet point suggestion with a concise 1-2 word category tag in square brackets describing the specific sub-topic (e.g., `[UGC Degree]`, `[EMI Financing]`). The React parser extracts these as `bullet.tag` pills.

### B. Search Query Card Header
Instead of showing generic intent names (like "FEES, DEGREE"), the card header displays a small index label (`Card 1`) on the left, and the **actual search queries** (e.g. `Newton School degree UGC recognition | Newton School fees structure`) in small, subtle text (`fontSize: 10px`) on the right.

---

## 4. Playbook Call Milestones Checklist

The right HUD column hosts a **Call Checklist** window directly above the suggestions timeline.

*   **Milestone Templates:** Mapped for each playbook (`newtonschool`, `saas`, `insurance`, `realestate`) inside the `PLAYBOOK_CHECKLISTS` dictionary.
*   **Progress Metrics:** Includes a real-time progress bar and percentage text (e.g. `3/6 Completed (50%)`) at the top of the checklist.
*   **Semantic Matching:** The local embedding engine monitors the speech stream and compares utterances against incomplete checklist items using cosine similarity (threshold `0.62` with keyword overrides). Matches trigger check-offs automatically with a 1-second delay. Manual clicks also toggle steps.

---

## 5. Backtrack Resume Target Navigation

*   **Tracking Backtracks:** If the Rep speaks a cue from an older card in the queue, the HUD tracks the index shift. If the index decreases, the system records the ID of the card the Rep was looking at before backtracking as `resumeTargetCardId`.
*   **Resume Scroll-Down:** When the Rep checks off the last remaining bullet point on the past card, the HUD automatically scrolls back down to resume focus on the `resumeTargetCardId`, returning the Rep exactly to where they left off.

---

## 6. Debounced 1-Second Scroll-Snap Lock-in

To eliminate visual screen-jumps and floating pause buttons, automated scrolling is governed by a debounced slot alignment logic:

*   **Free Movement:** Representatives can scroll the Suggestions timeline freely at any time using their mouse wheel or trackpad. Manual scroll gestures bypass automated viewport locks.
*   **Auto Snap-Snug:** **1 second** after trackpad/mouse scroll inactivity, the debounce timer calculates the nearest slot position `nearestIndex * 312px` (card height + gap) and programmatically smooth-scrolls the container to snap it.
*   **Slot 2 Focus:** The card that slides into Slot 2 (the bottom slot) is automatically focused.
*   **Delayed Transition Lock:** When a speech match is detected on a card bullet or response phrase, the HUD triggers a `1000ms` setTimeout lock. The transition (turning card border green and scroll aligning) executes only after 1 second, allowing the rep to finish speaking without the screen shifting.
