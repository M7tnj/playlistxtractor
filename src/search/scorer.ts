/**
 * Shared scoring service (spec 3.4) — deliberately OUTSIDE any connector.
 * Combines title similarity, artist match, duration proximity and a source
 * reliability weight into 0-100. >=80 confirmed, 55-79 probable, <55 discard.
 */
import type { SourceResult, SourceTier, TrackQuery } from '../types';
import { detectScript, phoneticSim, textSimilarity } from '../lib/text';

export const CONFIRM_THRESHOLD = 80;
export const PROBABLE_THRESHOLD = 55;

/** Relative trust in each source family (can be tuned without touching connectors). */
const SOURCE_WEIGHTS: Record<string, number> = {
  musicbrainz: 1.0,
  itunes: 0.95,
  deezer: 0.95,
  lastfm: 0.85,
  discogs: 0.85,
  spotify: 0.95,
  internetarchive: 0.9,
  jamendo: 0.9,
  soundcloud: 0.75,
  youtube: 0.75,
  lyricsovh: 0.5,
  genius: 0.6,
  wikipedia: 0.4,
};

const TIER_FALLBACK: Record<SourceTier, number> = { 1: 0.95, 2: 0.8, 3: 0.55 };

export function sourceWeight(sourceId: string, tier: SourceTier): number {
  return SOURCE_WEIGHTS[sourceId] ?? TIER_FALLBACK[tier];
}

function durationScore(q?: number, r?: number): number {
  if (q === undefined || r === undefined || q <= 0 || r <= 0) return 0.5; // neutral when unknown
  const d = Math.abs(q - r);
  if (d <= 2) return 1;
  if (d <= 5) return 0.85;
  if (d <= 10) return 0.6;
  if (d <= 20) return 0.3;
  return 0;
}

/** Cross-script aware title similarity: falls back to phonetics for Latin. */
function titleScore(q: TrackQuery, r: SourceResult): number {
  const sameScript = detectScript(q.title) === detectScript(r.title);
  const a = textSimilarity(q.title, r.title);
  // Strip common parentheticals for a second opinion ("(Live)", "(Remix)")
  const bare = r.title.replace(/\s*[[(][^)\]]*[)\]]\s*/g, ' ');
  const b = textSimilarity(q.title, bare);
  const best = Math.max(a, b);
  if (sameScript) return Math.max(best, phoneticSim(q.title, r.title) * 0.9);
  return best;
}

function artistScore(q: TrackQuery, r: SourceResult): number {
  if (!q.artist || !r.artist) return 0.6; // unknown vs unknown — do not punish hard
  return Math.max(textSimilarity(q.artist, r.artist), phoneticSim(q.artist, r.artist) * 0.95);
}

/**
 * Score one candidate 0-100.
 * Weights: title 45, artist 25, duration 20, source reliability 10.
 */
export function scoreCandidate(q: TrackQuery, r: SourceResult): number {
  const raw =
    0.45 * titleScore(q, r) +
    0.25 * artistScore(q, r) +
    0.2 * durationScore(q.durationSec, r.durationSec) +
    0.1 * sourceWeight(r.sourceId, r.tier);
  return Math.round(Math.min(100, Math.max(0, raw * 100)));
}

export function verdictOf(score: number): 'confirmed' | 'probable' | 'discarded' {
  if (score >= CONFIRM_THRESHOLD) return 'confirmed';
  if (score >= PROBABLE_THRESHOLD) return 'probable';
  return 'discarded';
}

/** Aggregate confidence for a merged track = best source score. */
export function aggregateConfidence(scores: number[]): number {
  return scores.length ? Math.max(...scores) : 0;
}
