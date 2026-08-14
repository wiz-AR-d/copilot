import fs from 'fs';
import { extractTextFromFile } from './utils/file_parser.js';

async function run() {
  const text = "Hello world! \n\n This is a test file   with weird    spacing. \u200B";
  const buffer = Buffer.from(text, 'utf-8');
  
  const extracted = await extractTextFromFile(buffer, "text/plain", "test.txt");
  
  console.log("Extracted Length:", extracted.length);
  console.log("Extracted Content:\n", extracted);
}

run().catch(console.error);
