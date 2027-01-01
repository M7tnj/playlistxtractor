/**
 * SearchOrchestrator (spec 3.3) — owns and drives every connector.
 *
 * - Tier 1 first; best Tier 1 candidate NORMALIZES the query.
 * - Tier 2 then Tier 3 run sequentially; connectors WITHIN a tier run in
 *   parallel, each with an 8s timeout, 2 retries w/ backoff and graceful
 *   failure (a dead connector never blocks the others).
 * - Identical queries are served from the shared TTL cache (in connectors).
 * - Every connector call is logged with status + latency (secrets redacted).
 *
 * Connector isolation: this file only sees the MusicSourceConnector
 * interface from src/connectors/index.ts — never concrete implementations.
 */
import { loadConnectors, metaFor } from '../connectors';
import { getKey, useSettings } from '../settings/settingsStore';
import { useSearchStore } from '../stores/searchStore';
import { logInfo, logWarn, useLog } from '../lib/log';
import { toast } from '../lib/toast';
import { historyDb } from '../lib/idb';
import type { ExtractedTrack, MusicSourceConnector, SourceResult, Track, TrackQuery } from '../types';
import { scoreCandidate, verdictOf, aggregateConfidence, PROBABLE_THRESHOLD } from './scorer';
import { rewriteQuery } from './queryRewriter';
import { stripNoiseWords } from '../lib/text';

const availabilityCache = new Map<string, boolean>();

async function probeAvailable(c: MusicSourceConnector): Promise<boolean> {
  const hit = availabilityCache.get(c.id);
  if (hit !== undefined) return hit;
  try {
    if (await c.isAvailable()) {
      availabilityCache.set(c.id, true);
      return true;
    }
    // One retry: a single transient failure (rate-limit burst, hiccup) must
    // not disable a whole source for the session.
    await new Promise((r) => setTimeout(r, 800));
    const ok = await c.isAvailable();
    availabilityCache.set(c.id, ok);
    return ok;
  } catch {
    availabilityCache.set(c.id, false);
    return false;
  }
}

/** Connectors to use for a tier: user-enabled (or default-on) AND reachable. */
async function pickConnectors(tier: 1 | 2 | 3): Promise<MusicSourceConnector[]> {
  const all = await loadConnectors();
  const usable: MusicSourceConnector[] = [];
  for (const c of all) {
    if (c.tier !== tier) continue;
    const meta = metaFor(c.id);
    // Default state: on for zero-config sources, off for disabledByDefault ones.
    const userChoice = useSettings.getState().settings.enabledSources[c.id];
    const enabled = userChoice !== undefined ? userChoice : !(meta?.disabledByDefault ?? false);
    if (!enabled) {
      useSearchStore.getState().patchStatus(c.id, { state: 'disabled', message: 'Disabled in Settings' });
      continue;
    }
    const key = getKey(c.id);
    if (c.requiresKey && !key) {
      useSearchStore.getState().patchStatus(c.id, {
        state: 'disabled',
        message: c.disabledByDefault
          ? 'Off by default — add your key in Settings to enable'
          : 'Needs a key — add it in Settings',
      });
      continue;
    }
    const reachable = await probeAvailable(c);
    if (!reachable) {
      useSearchStore.getState().patchStatus(c.id, { state: 'degraded', message: 'API unreachable' });
      continue;
    }
    usable.push(c);
  }
  return usable;
}

/** Run one tier in parallel with per-connector graceful failure. */
export async function runTier(tier: 1 | 2 | 3, q: TrackQuery, signal: AbortSignal): Promise<SourceResult[]> {
  const store = useSearchStore.getState();
  const connectors = await pickConnectors(tier);
  if (!connectors.length) return [];

  const tasks = connectors.map(async (c): Promise<SourceResult[]> => {
    const t0 = performance.now();
    store.patchStatus(c.id, { state: 'searching', resultCount: 0, latencyMs: undefined, message: undefined });
    try {
      const results = await c.search(q, {
        signal,
        apiKey: getKey(c.id),
        proxyUrl: useSettings.getState().settings.proxyUrl || undefined,
        log: (e) => useLog.getState().push(e),
      });
      const latency = Math.round(performance.now() - t0);
      store.patchStatus(c.id, {
        state: results.length ? 'found' : 'not_found',
        latencyMs: latency,
        resultCount: results.length,
      });
      logInfo(c.id, `${c.label}: ${results.length} result(s) for "${q.title}"`, { latencyMs: latency });
      return results.map((r) => ({ ...r, tier }));
    } catch (err) {
      const latency = Math.round(performance.now() - t0);
      const msg = err instanceof Error ? err.message : 'unknown error';
      const rateLimited = /rate limit|429/i.test(msg) || (err as { rateLimited?: boolean })?.rateLimited === true;
      store.patchStatus(c.id, {
        state: rateLimited ? 'rate_limited' : 'error',
        latencyMs: latency,
        message: msg,
      });
      logWarn(c.id, `${c.label}: ${msg}`, { latencyMs: latency });
      return [];
    }
  });

  const settled = await Promise.allSettled(tasks);
  const out: SourceResult[] = [];
  for (const s of settled) if (s.status === 'fulfilled') out.push(...s.value);
  return out;
}

/**
 * Normalize the query using Tier 1 results (spec 3.3): adopt the catalog's
 * spelling for title/artist when a decent candidate exists.
 */
export function normalizeQuery(q: TrackQuery, tier1: SourceResult[]): TrackQuery {
  let best: SourceResult | null = null;
  let bestScore = PROBABLE_THRESHOLD;
  for (const r of tier1) {
    const s = scoreCandidate(q, r);
    if (s > bestScore) {
      best = r;
      bestScore = s;
    }
  }
  if (!best) return { ...q, title: stripNoiseWords(q.title) };
  return {
    ...q,
    title: best.title || stripNoiseWords(q.title),
    artist: best.artist || q.artist,
    album: q.album || best.album,
    durationSec: q.durationSec ?? best.durationSec,
  };
}

/** Merge all source results into the single internal Track model (7.2). */
export function mergeToTrack(ex: ExtractedTrack, results: SourceResult[]): Track {
  const q: TrackQuery = {
    title: ex.title,
    artist: ex.artist && ex.artist !== 'UNKNOWN' ? ex.artist : undefined,
    album: ex.album || undefined,
    durationSec: ex.durationSec,
    trackNo: ex.trackNo,
  };
  const scored = results
    .map((r) => ({ r, score: scoreCandidate(q, r) }))
    .filter((x) => x.score >= 40) // keep a bit for deep search review
    .sort((a, b) => b.score - a.score);

  const sources = scored.map(({ r, score }) => ({
    sourceId: r.sourceId,
    sourceLabel: r.sourceLabel,
    tier: r.tier,
    score,
    verdict: verdictOf(score),
    result: r,
  }));

  const best = sources[0];
  const bestPlayable = sources.find((s) => s.result.streamUrl && s.verdict !== 'discarded');
  const bestDownload = sources.find((s) => s.result.downloadUrl && s.verdict !== 'discarded');
  const bestWithPage = sources.find((s) => s.result.pageUrl && s.verdict !== 'discarded');
  const confidence = aggregateConfidence(sources.map((s) => s.score));

  return {
    id: ex.id,
    title: best?.result.title ?? ex.title,
    artist: best?.result.artist ?? ex.artist ?? 'UNKNOWN',
    album: best?.result.album ?? ex.album ?? '',
    durationSec: ex.durationSec ?? best?.result.durationSec,
    artworkUrl: best?.result.artworkUrl,
    sources,
    bestSourceId: best?.sourceId,
    confidence,
    streamUrl: bestPlayable?.result.streamUrl,
    downloadUrl: bestDownload?.result.downloadUrl ?? null,
    pageUrl: bestWithPage?.result.pageUrl,
    licenseNote: bestDownload?.result.licenseNote,
    deepStatus: confidence >= 80 ? 'confirmed' : confidence >= 55 ? 'probable' : 'not_run',
  };
}

/** Full tiered search for ONE extracted track. */
export async function searchTrack(ex: ExtractedTrack, signal: AbortSignal): Promise<Track> {
  const q0: TrackQuery = {
    title: ex.title,
    artist: ex.artist && ex.artist !== 'UNKNOWN' ? ex.artist : undefined,
    album: ex.album || undefined,
    durationSec: ex.durationSec,
    trackNo: ex.trackNo,
    lang: ex.lang,
  };

  const store = useSearchStore.getState();

  // Placeholder row so Results/Player reflect progress immediately.
  store.upsertTrack({
    id: ex.id,
    title: ex.title,
    artist: ex.artist ?? 'UNKNOWN',
    album: ex.album ?? '',
    durationSec: ex.durationSec,
    downloadUrl: null,
    confidence: 0,
    sources: [],
    deepStatus: 'not_run',
  });

  // TIER 1 (sequential tiers, parallel connectors)
  const variants = rewriteQuery(q0);
  const tier1 = await runTier(1, variants[0], signal);
  const q1 = normalizeQuery(q0, tier1);

  // TIER 2
  const results = [...tier1];
  const tier2 = await runTier(2, q1, signal);
  results.push(...tier2);

  let merged = mergeToTrack(ex, results);
  if (merged.confidence >= 80) {
    store.upsertTrack(merged);
    void historyDb.add({ id: ex.id, title: merged.title, artist: merged.artist, at: Date.now() });
    return merged;
  }

  // TIER 3 (only when Tiers 1-2 did not produce a confident match)
  const tier3 = await runTier(3, q1, signal);
  results.push(...tier3);

  merged = mergeToTrack(ex, results);
  store.upsertTrack(merged);
  return merged;
}

/** Search the whole confirmed tracklist sequentially (per-track progress). */
export async function searchAll(list: ExtractedTrack[], signal: AbortSignal): Promise<void> {
  const store = useSearchStore.getState();
  store.initStatuses();
  store.setRunning(true);
  store.markStarted();
  store.setProgress(0, list.length);
  logInfo('orchestrator', `Searching ${list.length} track(s) across tiered connectors`);

  try {
    if (!navigator.onLine) throw new Error('You are offline — check your connection and retry.');
    let done = 0;
    for (const ex of list) {
      if (signal.aborted) break;
      try {
        await searchTrack(ex, signal);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') break;
        logWarn('orchestrator', `Track "${ex.title}" failed: ${(err as Error).message}`);
        toast.error(`"${ex.title}" — ${(err as Error).message}`);
      }
      done++;
      store.setProgress(done, list.length);
    }
  } finally {
    store.setRunning(false);
    store.markFinished();
    logInfo('orchestrator', 'Search run finished');
  }
}
