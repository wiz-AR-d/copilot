import dotenv from 'dotenv';
dotenv.config();

import { createParentChildChunks } from './utils/rag_chunker.js';
import { addChunk, queryRAG } from './rag.js';

const sampleDocument = `
CloseIQ Enterprise Platform Overview:
CloseIQ is an autonomous sales copilot designed for real-time B2B sales acceleration. It connects directly to live call audio streams, transcribes conversations with sub-150ms latency using Deepgram Nova-2, and evaluates conversational events.

Pricing & Packaging:
CloseIQ offers three standard tiers:
1. Starter Tier: $49/seat/month, includes 50 hours of live call transcription and real-time behavioral guidance.
2. Growth Tier: $99/seat/month, includes unlimited transcription, automated CRM sync (Salesforce/HubSpot), and custom playbook creation.
3. Enterprise Tier: Custom pricing with dedicated SSO, on-premise vector embeddings, and 99.99% SLA guarantees.

Refund Policy:
We offer a 14-day no-questions-asked refund policy for all Starter and Growth tier subscriptions. Custom Enterprise contracts are subject to master service agreement terms.
`;

async function run() {
  console.log("=== Testing Pipeline B (RAG Ingestion) ===");

  // 1. Chunk the document
  console.log("\n1. Chunking Document into Parent-Child structure...");
  const chunks = createParentChildChunks(sampleDocument, 100, 30, 5);
  console.log(`Generated ${chunks.length} child chunks.`);
  console.log("Sample Child Chunk:\n", chunks[0].child_text);
  console.log("Associated Parent Chunk:\n", chunks[0].parent_text.substring(0, 80) + "...");

  // 2. Insert chunks into Vector DB
  console.log("\n2. Embedding and Upserting into Qdrant Cloud...");
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const pointId = await addChunk(chunk.child_text, {
      parent_text: chunk.parent_text,
      playbook: 'test_playbook',
      source: 'platform_overview.txt'
    });
    console.log(`✓ Inserted chunk ${i + 1}/${chunks.length} (Point ID: ${pointId})`);
  }

  // 3. Test Retrieval
  console.log("\n3. Testing Semantic Search Query on Qdrant Cloud...");
  const query = "What is the price of the Growth tier and is there a refund?";
  console.log(`Query: "${query}"`);
  
  // Wait a moment for Qdrant indexing
  await new Promise(r => setTimeout(r, 1000));

  const results = await queryRAG(query, 'test_playbook', 2);
  console.log(`\nRetrieved ${results.length} results:`);
  results.forEach((r, idx) => {
    console.log(`\n[Result ${idx + 1}] Score: ${r.score.toFixed(3)}`);
    console.log(`Child Matched: "${r.text}"`);
    if (r.metadata && r.metadata.parent_text) {
      console.log(`Parent Context Retrieved: "${r.metadata.parent_text.substring(0, 100)}..."`);
    }
  });
}

run().catch(console.error);
