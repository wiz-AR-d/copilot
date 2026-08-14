import dotenv from 'dotenv';
dotenv.config();

import { extractPlaybookRules } from './utils/gemini_extractor.js';

const sampleText = `
Welcome to the CloseIQ Sales Manual.
Phase 1: Discovery. Always ask about their current CRM.
Phase 2: Pitch. Show them the AI analytics dashboard.
Phase 3: Pricing.

Rules:
- If they ask for a discount, never offer more than 15%.
- If they bring up HubSpot, tell them our onboarding is 10x faster.
- If they say the system is too slow (system lag), assure them we have 99.9% uptime.
`;

async function run() {
  console.log("Testing Pipeline A Extraction...");
  try {
    const result = await extractPlaybookRules(sampleText);
    console.log(JSON.stringify(result, null, 2));
  } catch (err) {
    console.error("Error:", err);
  }
}

run();
