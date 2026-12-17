/**
 * Connector contract + small shared helpers.
 *
 * ARCHITECTURE RULE (spec 3.1): a connector imports ONLY this file,
 * src/types.ts and src/lib/*. It must never import another connector or the
 * orchestrator. The orchestrator discovers every connector through the
 * registry in src/connectors/index.ts — adding/removing a source touches
 * nothing else.
 */
import type {
  MusicSourceConnector,
  SearchContext,
  SourceResult,
  TrackQuery,
} from './types';
import { cached } from './lib/cache';
import { fetchJson } from './lib/http';

export type { MusicSourceConnector, SearchContext, SourceResult, TrackQuery };

/** Cache key for one connector + query combination. */
export function connectorCacheKey(id: string, q: TrackQuery): string {
  return `${id}|${q.title.toLowerCase()}|${(q.artist ?? '').toLowerCase()}|${q.album ?? ''}|${q.durationSec ?? ''}`;
}

/**
 * Run `producer` through the shared TTL cache (session + localStorage).
 * Connectors call this in their search() to stay rate-limit friendly.
 */
export function cachedSearch<T>(
  connector: MusicSourceConnector,
  q: TrackQuery,
  ttlMs: number,
  producer: () => Promise<T>,
): Promise<T> {
  return cached(connectorCacheKey(connector.id, q), ttlMs, producer);
}

export { fetchJson, cached };

/** Default availability probe: a connector is available unless disabled upstream. */
export async function alwaysAvailable(): Promise<boolean> {
  return true;
}
