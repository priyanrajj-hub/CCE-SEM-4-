/**
 * Output Verification Guard (Section 7):
 * Rejects any reply containing a number or date that is not present in
 * tool results or cited RAG chunks.
 */

export interface GroundingVerificationResult {
  valid: boolean;
  ungroundedTokens: string[];
}

function normalizeNumberToken(tok: string): string {
  // Strip trailing % or leading zeros while preserving decimals
  const cleaned = tok.replace(/%$/, "").trim();
  const num = Number(cleaned);
  return Number.isFinite(num) ? String(num) : cleaned;
}

function extractNumbersAndDates(text: string): string[] {
  const tokens = new Set<string>();
  // ISO dates YYYY-MM-DD
  for (const m of text.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)) {
    tokens.add(m[0]);
  }
  // Standalone numbers & percentages (excluding course codes like 23CCE211 or CD01 or P1..P8 period labels or Page X)
  const stripped = text
    // Remove course codes like 23CCE211, 25IPT01, 22ADM211, 23LAW300, 23LSE211
    .replace(/\b\d{2}[A-Z]{3}\d{2,3}\b/g, " ")
    // Remove CD codes like CD01..CD90
    .replace(/\bCD\d{2}\b/gi, " ")
    // Remove room codes like AB-005, Lab3
    .replace(/\b(?:AB-\d{3}|Lab\d+)\b/gi, " ")
    // Remove period codes like P1..P8
    .replace(/\bP[1-8]\b/g, " ")
    // Remove times like 08:25
    .replace(/\b\d{2}:\d{2}\b/g, " ")
    // Remove AY 2026-27 and Sem 4 / Semester IV
    .replace(/\bAY\s*2026-27\b/gi, " ")
    .replace(/\bSem(?:ester)?\s*4\b/gi, " ")
    // Remove citation page markers like "Page 39"
    .replace(/\bPage\s+\d+\b/gi, " ")
    // Remove bullet list numbers like "1. " at start of line
    .replace(/^\s*\d+\.\s+/gm, " ");

  for (const m of stripped.matchAll(/\b\d+(?:\.\d+)?%?/g)) {
    tokens.add(normalizeNumberToken(m[0]));
  }
  return Array.from(tokens);
}

export function verifyResponseGrounding(
  replyText: string,
  groundedSourcesText: string
): GroundingVerificationResult {
  const replyTokens = extractNumbersAndDates(replyText);
  if (replyTokens.length === 0) {
    return { valid: true, ungroundedTokens: [] };
  }

  // Build set of all numbers and dates appearing anywhere in tool outputs or cited chunks
  const allowedTokens = new Set<string>();
  for (const m of groundedSourcesText.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)) {
    allowedTokens.add(m[0]);
  }
  for (const m of groundedSourcesText.matchAll(/\b\d+(?:\.\d+)?%?/g)) {
    allowedTokens.add(normalizeNumberToken(m[0]));
  }
  // Also allow standard R.12 threshold constants (75, 80, 20, 3) when cited in rules context
  // ONLY if the grounded sources actually mention them; no magic bypass!

  const ungroundedTokens = replyTokens.filter((t) => !allowedTokens.has(t));
  return {
    valid: ungroundedTokens.length === 0,
    ungroundedTokens,
  };
}
