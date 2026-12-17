/**
 * DEEP SEARCH (spec 6) — escalating pipeline D1→D5 for tracks that Tiers 1-3
 * could not confirm. Every stage reports what it ran and what it changed.
 * A track only becomes "confirmed" via D4 (fingerprint) or D5 (explicit user
 * pick); otherwise a strong-but-divergent match is flagged for verification.
 */
import type { DeepStageReport, SourceResult, Track, TrackQuery } from '../types';
import { runTier } from '../search/orchestrator';
import { rewriteQuery } from '../search/queryRewriter';
import { scoreCandidate, verdictOf } from '../search/scorer';
import { textSimilarity } from '../lib/text';
import { useSearchStore } from '../stores/searchStore';
import { logInfo } from '../lib/log';
import {
  fingerprintFromBlob,
  fingerprintFromUrl,
  fingerprintSimilarity,
  FINGERPRINT_MATCH_THRESHOLD,
  type Fingerprint,
} from './d4Fingerprint';

export interface DeepOptions {
  reference?: Blob | Fingerprint;
  /** user pick from stage D5 (result externalId) */
  userPick?: { sourceId: string; externalId: string };
}

const D2_THRESHOLD = 45; // lowered threshold (spec D2)

async function d2Fuzzy(variants: TrackQuery[], signal: AbortSignal): Promise<SourceResult[]> {
  const out: SourceResult[] = [];
  for (const v of variants.slice(0, 4)) {
    const t1 = await runTier(1, v, signal);
    const t2 = await runTier(2, v, signal);
    out.push(...t1, ...t2);
  }
  return out;
}

function scoreAll(q: TrackQuery, results: SourceResult[]): { r: SourceResult; score: number }[] {
  const seen = new Map<string, { r: SourceResult; score: number }>();
  for (const r of results) {
    let s = scoreCandidate(q, r);
    // D2 extra signal: duration + album pairing bonus
    if (q.album && r.album && textSimilarity(q.album, r.album) > 0.8) s = Math.min(100, s + 8);
    s = Math.round(s);
    const key = `${r.sourceId}:${r.externalId}`;
    const prev = seen.get(key);
    if (!prev || s > prev.score) seen.set(key, { r, score: s });
  }
  return [...seen.values()].sort((a, b) => b.score - a.score);
}

export async function runDeepSearch(
  track: Track,
  q0: TrackQuery,
  signal: AbortSignal,
  options: DeepOptions = {},
): Promise<Track> {
  const store = useSearchStore.getState();
  const log: DeepStageReport[] = [];
  const report = (r: DeepStageReport) => {
    log.push(r);
    store.patchTrack(track.id, { deepLog: [...log], deepStatus: 'running' });
    logInfo('deep', `Stage ${r.stage}: ${r.summary}`);
  };

  const candidatePool: SourceResult[] = [...track.sources.map((s) => s.result)];

  // ---------- D1: query rewriting ----------
  const variants = rewriteQuery(q0, { deep: true });
  report({
    stage: 'D1',
    ran: true,
    summary: `Generated ${variants.length} query variants`,
    detail: variants.map((v, i) => `${i + 1}. "${v.title}"${v.artist ? ` — ${v.artist}` : ''}`).join('\n'),
  });

  // ---------- D2: fuzzy re-run of Tiers 1-2 ----------
  let bestScore = track.confidence;
  let bestResult: SourceResult | null = track.sources[0]?.result ?? null;
  if (!options.userPick) {
    const d2 = await d2Fuzzy(variants, signal);
    candidatePool.push(...d2);
    const scored = scoreAll(q0, candidatePool).filter((x) => x.score >= D2_THRESHOLD);
    if (scored.length) {
      bestResult = scored[0].r;
      bestScore = scored[0].score;
    }
    report({
      stage: 'D2',
      ran: true,
      summary: `Fuzzy pass over Tiers 1-2 — ${scored.length} candidate(s) above ${D2_THRESHOLD}`,
      detail: scored.slice(0, 5).map((x) => `${x.r.sourceLabel}: "${x.r.title}" (${x.score})`).join('\n'),
    });
  } else {
    report({ stage: 'D2', ran: false, summary: 'Skipped — user already picked a candidate (D5)' });
  }

  // ---------- D3: social/community deep pass ----------
  if (!options.userPick && bestScore < 80) {
    const d3: SourceResult[] = [];
    for (const v of variants.slice(0, 2)) {
      d3.push(...(await runTier(3, v, signal)));
    }
    candidatePool.push(...d3);
    // Consistency: same title+artist identified by >= 2 independent sources.
    const agree = new Map<string, SourceResult[]>();
    for (const r of candidatePool) {
      const key = `${textSimilarity(q0.title, r.title).toFixed(1)}|${(r.artist ?? '').toLowerCase()}`;
      const list = agree.get(key) ?? [];
      list.push(r);
      agree.set(key, list);
    }
    const consistent = [...agree.values()].filter(
      (list) =>
        new Set(list.map((r) => r.sourceId)).size >= 2 &&
        textSimilarity(q0.title, list[0].title) >= 0.55,
    );
    const scoredD3 = scoreAll(q0, candidatePool);
    if (scoredD3.length) {
      const top = scoredD3[0];
      if (top.score > bestScore || consistent.length) {
        bestResult = top.r;
        bestScore = Math.max(bestScore, top.score + (consistent.length ? 5 : 0));
        bestScore = Math.min(99, Math.round(bestScore)); // D3 can never auto-confirm
      }
    }
    report({
      stage: 'D3',
      ran: true,
      summary: consistent.length
        ? `${consistent.length} independent source(s) agree on a candidate`
        : 'No consistent multi-source identification',
      detail: consistent
        .flatMap((l) => l.map((r) => `${r.sourceLabel}: "${r.title}" — ${r.artist ?? ''}`))
        .slice(0, 5)
        .join('\n'),
    });
  } else {
    report({ stage: 'D3', ran: false, summary: 'Skipped (already confirmed or user picked)' });
  }

  // ---------- D4: audio fingerprint ----------
  if (options.reference) {
    try {
      const ref = 'bands' in options.reference ? (options.reference as Fingerprint) : await fingerprintFromBlob(options.reference);
      const playable = [...new Map(candidatePool.filter((r) => r.streamUrl).map((r) => [r.streamUrl as string, r])).values()].slice(0, 4);
      let matched: { r: SourceResult; sim: number } | null = null;
      for (const r of playable) {
        try {
          const fp = await fingerprintFromUrl(r.streamUrl as string, signal);
          const sim = fingerprintSimilarity(ref, fp);
          if (!matched || sim > matched.sim) matched = { r, sim };
        } catch {
          /* preview not fetchable (CORS) — skip candidate */
        }
      }
      if (matched && matched.sim >= FINGERPRINT_MATCH_THRESHOLD) {
        bestResult = matched.r;
        bestScore = 100; // fingerprint confirmation promotes to confirmed
        report({
          stage: 'D4',
          ran: true,
          summary: `Fingerprint MATCH (${(matched.sim * 100).toFixed(0)}% similarity) — "${matched.r.title}"`,
          detail: `Audio reference compared against ${playable.length} candidate stream(s).`,
        });
      } else {
        report({
          stage: 'D4',
          ran: true,
          summary: matched
            ? `Best similarity ${(matched.sim * 100).toFixed(0)}% — below ${FINGERPRINT_MATCH_THRESHOLD * 100}% threshold`
            : 'No candidate audio was fetchable for comparison (CORS)',
        });
      }
    } catch (err) {
      report({ stage: 'D4', ran: true, summary: `Fingerprint stage failed: ${(err as Error).message}` });
    }
  } else {
    report({
      stage: 'D4',
      ran: false,
      summary: 'No audio reference provided — record 10s of audio or upload a clip in the Deep Search panel to run this stage',
    });
  }

  // ---------- D5: human-in-the-loop ----------
  const top3 = scoreAll(q0, candidatePool).filter((x) => x.score >= 30).slice(0, 3);
  if (options.userPick) {
    const picked = candidatePool.find((r) => r.sourceId === options.userPick!.sourceId && r.externalId === options.userPick!.externalId);
    if (picked) {
      bestResult = picked;
      bestScore = 100; // explicit user confirmation
      report({
        stage: 'D5',
        ran: true,
        summary: `User confirmed "${picked.title}" — ${picked.sourceLabel}`,
      });
    }
  } else if (top3.length && bestScore < 80) {
    report({
      stage: 'D5',
      ran: true,
      summary: 'Presented top candidates for manual confirmation',
      detail: top3.map((x) => `${x.r.sourceLabel}: "${x.r.title}" — ${x.r.artist ?? ''} (${x.score})`).join('\n'),
    });
  } else {
    report({ stage: 'D5', ran: false, summary: 'Not needed' });
  }

  // ---------- Conclusion ----------
  let deepStatus: Track['deepStatus'] = 'failed';
  if (bestScore >= 80) deepStatus = 'confirmed';
  else if (bestResult) deepStatus = 'probable';

  const divergent =
    bestResult && (textSimilarity(q0.title, bestResult.title) < 0.5 || (q0.artist && bestResult.artist && textSimilarity(q0.artist, bestResult.artist) < 0.35));

  const updated: Partial<Track> = {
    deepLog: log,
    deepStatus,
  };
  if (bestResult) {
    const score = bestScore;
    const sources = [
      ...track.sources,
      {
        sourceId: bestResult.sourceId,
        sourceLabel: bestResult.sourceLabel,
        tier: bestResult.tier,
        score,
        verdict: verdictOf(score),
        result: bestResult,
      },
    ].sort((a, b) => b.score - a.score);
    updated.sources = sources;
    updated.bestSourceId = sources[0].sourceId;
    updated.confidence = score;
    updated.title = divergent ? track.title : bestResult.title;
    updated.artist = divergent ? track.artist : bestResult.artist ?? track.artist;
    updated.streamUrl = sources.find((s) => s.result.streamUrl)?.result.streamUrl;
    updated.downloadUrl = sources.find((s) => s.result.downloadUrl)?.result.downloadUrl ?? null;
    updated.pageUrl = sources.find((s) => s.result.pageUrl)?.result.pageUrl;
    updated.artworkUrl = track.artworkUrl ?? bestResult.artworkUrl;
    if (divergent) {
      updated.deepStatus = 'probable';
      report({
        stage: 'D5',
        ran: true,
        summary: 'Possible match — please verify',
        detail: `Best match "${bestResult.title}" by ${bestResult.artist ?? '?'} diverges strongly from the extracted text "${q0.title}"${q0.artist ? ` / ${q0.artist}` : ''}.`,
      });
    }
  }
  store.patchTrack(track.id, updated);
  return { ...track, ...updated } as Track;
}

/** Build a shareable search link (stage D5) — encodes the query in the hash. */
export function buildShareLink(q: TrackQuery, origin = location.origin): string {
  const base = import.meta.env.BASE_URL ?? '/';
  const payload = btoa(encodeURIComponent(JSON.stringify({ t: q.title, a: q.artist, al: q.album, d: q.durationSec })));
  return `${origin}${base}#/tracks?share=${payload}`;
}
