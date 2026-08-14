import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');

/**
 * Cleans extracted raw text to ensure consistent formatting for AI ingestion.
 * @param {string} rawText 
 * @returns {string} Cleaned text
 */
function sanitizeText(rawText) {
  if (!rawText) return "";

  // Replace multiple newlines with a single double-newline to preserve paragraph breaks
  let cleanText = rawText.replace(/\n{3,}/g, '\n\n');
  
  // Remove zero-width spaces, non-breaking spaces, and other weird unicode artifacts
  cleanText = cleanText.replace(/[\u200B-\u200D\uFEFF]/g, '');
  
  // Standardize spaces (replace multiple spaces with a single space)
  cleanText = cleanText.replace(/[ \t]+/g, ' ');

  return cleanText.trim();
}

/**
 * Extracts raw text from a file buffer based on its MIME type or extension.
 * @param {Buffer} buffer - The raw file buffer
 * @param {string} mimeType - The MIME type of the file
 * @param {string} filename - The original filename (used as fallback for guessing type)
 * @returns {Promise<string>} The sanitized extracted text
 */
export async function extractTextFromFile(buffer, mimeType, filename) {
  try {
    let rawText = "";

    const lowerMime = mimeType.toLowerCase();
    const lowerName = filename.toLowerCase();

    // 1. PDF Parser
    if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) {
      console.log(`[FileParser] Extracting text from PDF: ${filename}`);
      const pdfData = await pdfParse(buffer);
      rawText = pdfData.text;
    } 
    
    // 2. Word Document Parser (DOCX)
    else if (lowerMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || lowerName.endsWith('.docx')) {
      console.log(`[FileParser] Extracting text from DOCX: ${filename}`);
      const docxData = await mammoth.extractRawText({ buffer: buffer });
      rawText = docxData.value;
    } 
    
    // 3. Plain Text / Markdown Parser
    else if (lowerMime.startsWith('text/') || lowerName.endsWith('.txt') || lowerName.endsWith('.md')) {
      console.log(`[FileParser] Extracting text from Plain Text: ${filename}`);
      rawText = buffer.toString('utf-8');
    } 
    
    // Unsupported Format
    else {
      throw new Error(`Unsupported file type: ${mimeType || filename}`);
    }

    // Clean and return
    return sanitizeText(rawText);

  } catch (error) {
    console.error(`[FileParser] Failed to extract text from ${filename}:`, error.message);
    throw new Error(`Text extraction failed: ${error.message}`);
  }
}
