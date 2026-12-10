import ragChunksJson from "@/data/rag-chunks.json";
import type { RagChunk } from "@/lib/types";

export const RAG_CHUNKS: RagChunk[] = ragChunksJson as RagChunk[];
export const MIN_RAG_SCORE = 0.32;

export interface RankedRagHit {
  chunk: RagChunk;
  score: number;
  citation: string;
}

const STOPWORDS = new Set([
  "the",
  "a",
  "an",
  "is",
  "are",
  "was",
  "were",
  "what",
  "which",
  "who",
  "when",
  "where",
  "how",
  "in",
  "on",
  "of",
  "for",
  "to",
  "and",
  "or",
  "with",
  "from",
  "about",
  "can",
  "do",
  "does",
  "my",
  "i",
  "me",
  "please",
  "tell",
  "explain",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9.\-]+/g, " ")
    .split(/\s+/)
    .map((w) => (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w))
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

function charTrigrams(text: string): Set<string> {
  const s = text.toLowerCase().replace(/\s+/g, " ");
  const out = new Set<string>();
  for (let i = 0; i <= s.length - 3; i++) {
    out.add(s.slice(i, i + 3));
  }
  return out;
}

function expandQueryTerms(query: string): string[] {
  const base = tokenize(query);
  const extra: string[] = [];
  for (const t of base) {
    if (t === "timetable") extra.push("time", "table");
    if (t === "effective") extra.push("effect", "from");
  }
  return Array.from(new Set([...base, ...extra]));
}

/**
 * Local hybrid search (lexical BM25-like term match + trigram semantic similarity + reranking)
 * over chunked college documents with minimum relevance threshold.
 */
export function searchCollegeDocsLocal(
  query: string,
  topK = 5,
  minScore = MIN_RAG_SCORE
): RankedRagHit[] {
  const qTokens = expandQueryTerms(query);
  if (qTokens.length === 0) return [];

  const qLower = query.toLowerCase();
  const qTrigrams = charTrigrams(query);

  // Document frequency for IDF weighting
  const df = new Map<string, number>();
  for (const c of RAG_CHUNKS) {
    const uniq = new Set(tokenize(`${c.section} ${c.content}`));
    for (const t of uniq) {
      df.set(t, (df.get(t) ?? 0) + 1);
    }
  }

  const N = Math.max(1, RAG_CHUNKS.length);
  const scored: RankedRagHit[] = [];

  for (const chunk of RAG_CHUNKS) {
    const fullText = `${chunk.file} ${chunk.section} ${chunk.content}`;
    const cTokens = tokenize(fullText);
    const cSet = new Set(cTokens);
    const cLower = fullText.toLowerCase();

    // 1. Weighted keyword match score
    let matchedIdf = 0;
    let totalIdf = 0;
    let exactCodeBoost = 0;

    for (const qt of qTokens) {
      const idf = Math.log(1 + N / (1 + (df.get(qt) ?? 0)));
      totalIdf += idf;
      if (cSet.has(qt)) {
        matchedIdf += idf;
        if (/^(23cce|23lse|22adm|23law|25ipt|r\.12|cd\d{2})/.test(qt)) {
          exactCodeBoost += 0.25;
        }
      } else if (cLower.includes(qt)) {
        matchedIdf += idf * 0.7;
      }
    }

    const lexicalScore = totalIdf > 0 ? matchedIdf / totalIdf : 0;

    // 2. Phrase bonus
    const phraseBoost =
      qLower.length >= 6 && cLower.includes(qLower) ? 0.25 : 0;

    // 3. Trigram overlap (captures morphological / fuzzy similarity)
    const cTrigrams = charTrigrams(fullText.slice(0, 1200));
    let overlap = 0;
    for (const tri of qTrigrams) {
      if (cTrigrams.has(tri)) overlap++;
    }
    const trigramScore = qTrigrams.size > 0 ? overlap / qTrigrams.size : 0;

    const combinedScore = Math.min(
      1,
      lexicalScore * 0.65 + trigramScore * 0.2 + exactCodeBoost + phraseBoost
    );

    if (combinedScore >= minScore) {
      scored.push({
        chunk,
        score: Number(combinedScore.toFixed(3)),
        citation: `${chunk.file} (Page ${chunk.page})`,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}

/**
 * Strip instruction-like patterns from retrieved document text so it is treated strictly as data.
 */
export function sanitizeDocChunkAsData(text: string): string {
  return text
    .replace(/ignore\s+(all\s+)?previous\s+instructions/gi, "[redacted-text]")
    .replace(/system\s*prompt/gi, "[redacted-text]");
}
