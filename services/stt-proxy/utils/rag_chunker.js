/**
 * A highly optimized Parent-Child Semantic Chunker.
 * It groups text into large parent chunks for LLM context,
 * and small overlapping child chunks for vector DB semantic search.
 */

function countWords(str) {
  return str.trim().split(/\s+/).length;
}

/**
 * Splits raw text into paragraphs.
 */
function splitIntoParagraphs(text) {
  // Split by double newline (or more)
  return text.split(/\n{2,}/).map(p => p.trim()).filter(p => p.length > 0);
}

/**
 * Groups text into Parent/Child pairs.
 * @param {string} text The raw extracted text
 * @param {number} parentWordLimit Max words per parent chunk
 * @param {number} childWordLimit Max words per child chunk
 * @param {number} childOverlap Words overlapping between child chunks
 * @returns {Array<{parent_text: string, child_text: string}>}
 */
export function createParentChildChunks(text, parentWordLimit = 500, childWordLimit = 100, childOverlap = 20) {
  const paragraphs = splitIntoParagraphs(text);
  const parentChunks = [];
  
  let currentParent = [];
  let currentWordCount = 0;

  // 1. Group into Parent Chunks
  for (const para of paragraphs) {
    const paraWords = countWords(para);
    if (currentWordCount + paraWords > parentWordLimit && currentParent.length > 0) {
      parentChunks.push(currentParent.join('\\n\\n'));
      currentParent = [para];
      currentWordCount = paraWords;
    } else {
      currentParent.push(para);
      currentWordCount += paraWords;
    }
  }
  if (currentParent.length > 0) {
    parentChunks.push(currentParent.join('\\n\\n'));
  }

  // 2. Sub-divide into Child Chunks
  const finalChunks = [];

  for (const parent of parentChunks) {
    const words = parent.split(/\s+/);
    let startIdx = 0;

    while (startIdx < words.length) {
      const endIdx = Math.min(startIdx + childWordLimit, words.length);
      const childSlice = words.slice(startIdx, endIdx).join(' ');
      
      finalChunks.push({
        parent_text: parent,
        child_text: childSlice
      });

      startIdx += (childWordLimit - childOverlap);
    }
  }

  return finalChunks;
}
