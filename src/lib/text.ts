/**
 * Shared text utilities: normalization, similarity, phonetics, noise stripping.
 * Used by the scorer, the query rewriter and the OCR parser — never by
 * connectors directly against each other.
 */

/** Lowercase, strip diacritics/punctuation, collapse whitespace. */
export function normalizeText(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’'`´]/g, '')
    // eslint-disable-next-line no-misleading-character-class -- ranges only, verified ASCII-safe escapes
    .replace(/[^a-z0-9\u00c0-\u024f\u0400-\u04ff\u0600-\u06ff\u0900-\u097f\u4e00-\u9fff\u3040-\u30ff ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array<number>(b.length + 1);
  let cur = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[b.length];
}

/** Normalized Levenshtein similarity 0..1. */
export function levSim(a: string, b: string): number {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na || !nb) return 0;
  const d = levenshtein(na, nb);
  return 1 - d / Math.max(na.length, nb.length);
}

export function tokenize(s: string): string[] {
  const n = normalizeText(s);
  return n ? n.split(' ').filter((t) => t.length > 0) : [];
}

/** Token-overlap (Jaccard) similarity 0..1 with stopword filtering. */
export function tokenOverlap(a: string, b: string): number {
  const STOP = new Set([
    'the', 'a', 'an', 'of', 'and', 'la', 'le', 'les', 'de', 'el', 'y',
    'by', 'from', 'feat', 'ft', 'featuring', 'vs', 'official', 'audio', 'video', 'lyrics',
  ]);
  const A = tokenize(a).filter((t) => !STOP.has(t));
  const B = tokenize(b).filter((t) => !STOP.has(t));
  if (!A.length || !B.length) return 0;
  const setA = new Set(A);
  let inter = 0;
  for (const t of new Set(B)) if (setA.has(t)) inter++;
  return inter / (new Set([...A, ...B]).size);
}

/**
 * Blend of Levenshtein + token overlap — the workhorse similarity.
 * max() keeps single-token near misses (OCR typos) scoring well while
 * disjoint multi-word strings stay low.
 */
export function textSimilarity(a: string, b: string): number {
  return Math.max(levSim(a, b), tokenOverlap(a, b) * 0.95);
}

/** Lightweight double-metaphone-ish phonetic key (en-oriented). */
export function phoneticKey(s: string): string {
  let n = normalizeText(s);
  if (!n) return '';
  n = n
    .replace(/^kn/, 'n')
    .replace(/^wr/, 'r')
    .replace(/([^aeiou])e$/, '$1')
    .replace(/ph/g, 'f')
    .replace(/ck/g, 'k')
    .replace(/sch/g, 'sk')
    .replace(/c([ei])/g, 's$1')
    .replace(/c/g, 'k')
    .replace(/q/g, 'k')
    .replace(/z/g, 's')
    .replace(/x/g, 'ks')
    .replace(/th/g, 't')
    .replace(/(.)\1+/g, '$1');
  return n;
}

export function phoneticSim(a: string, b: string): number {
  const ka = phoneticKey(a);
  const kb = phoneticKey(b);
  if (!ka || !kb) return 0;
  return ka === kb ? 1 : levSim(ka, kb);
}

/** Words that pollute image OCR but never belong in a real query. */
const NOISE_PATTERNS: RegExp[] = [
  /\b(official|lyrics?|audio|video|visualizer|mv|m\/v|hd|hq|4k|explicit|remastered)\b/gi,
  /^\(?\s*(official\s*)?(music\s*)?(video|audio|lyric[s]?\s*video)\s*\)?$/i,
  /\b(feat|ft|featuring)\b/gi,
];

/** Remove noise words like "official audio" unless they are the whole string. */
export function stripNoiseWords(s: string): string {
  let out = s;
  for (const p of NOISE_PATTERNS) out = out.replace(p, ' ');
  out = out
    .replace(/\(\s*\)/g, ' ')
    .replace(/\[\s*\]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return out.length ? out : s.trim();
}

/** Social handles, URLs, label/copyright lines, prices, barcodes. */
export function looksLikeNoise(s: string): boolean {
  const t = s.trim();
  if (!t) return true;
  if (/^[@#]/.test(t)) return true;
  if (/https?:\/\/|www\.|\.com\b|\.net\b|\.org\b|\.io\b/i.test(t)) return true;
  // copyright/label lines — the circled symbols must sit at the START of the
  // line (real legal lines); trailing ®© is usually an OCR'd play button
  if (/(^[©℗®ⓒ]\s*\S)|\b(copyright|all rights reserved|records?|label|presents)\b/i.test(t)) return true;
  if (/^\d{8,}$/.test(t.replace(/\s/g, ''))) return true; // barcodes / ISRC-ish digit blobs
  if (/[$€£¥₩]\s*\d|^\d+\s*(usd|eur|gbp)\b/i.test(t)) return true;
  if (/^(produced|written|mixed|mastered|engineered)\s+by\b/i.test(t)) return true;
  if (/^(side|track)\s*[a-b0-9]+\b/i.test(t) && t.length < 12) return true;
  if (/(tiktok|instagram|facebook|youtube|twitter|spotify|apple\s*music)\b/i.test(t)) return true;
  if (/(stream|download|pre[- ]?order|out\s+now|subscribe|follow)\b.*\b(now|here)\b/i.test(t)) return true;
  // music-app UI chrome, status bars, battery/carrier junk (tuned on real screenshots)
  if (/^[^\p{L}\p{N}]+$/u.test(t)) return true; // pure symbols ("| @) <", "J") — \p{L} keeps Cyrillic/CJK text safe
  if (/\b\d{2,3}\s*%/.test(t)) return true; // battery
  if (/\b\d{1,2}:\d{2}\s*(?:am|pm)\b/i.test(t)) return true; // clock
  if (/\b(lte|volte|5g\+?|4g\+?|wifi)\b/i.test(t)) return true;
  if (/^(?:[qQoO0]\s+|[\W_]{1,3}\s*)?(search|for you|browse|saved|now playing|recent(?:ly)?\s+played)\b/i.test(t)) return true;
  return false;
}

/** Very light script detection for language auto-detection (spec 2.4). */
export function detectScript(s: string): string {
  if (/[\u0400-\u04ff]/.test(s)) return 'ru';
  if (/[\u0600-\u06ff]/.test(s)) return 'ar';
  if (/[\u0900-\u097f]/.test(s)) return 'hi';
  if (/[\u3040-\u30ff]/.test(s)) return 'ja';
  if (/[\u4e00-\u9fff]/.test(s)) return 'zh';
  if (/[\uac00-\ud7af]/.test(s)) return 'ko';
  return 'en';
}
