/**
 * TIER 1 — MusicBrainz. Authoritative open music encyclopedia, zero config.
 * CORS: enabled. Rate limits: 1 req/s — handled by the shared TTL cache.
 */
import type { MusicSourceConnector, SearchContext, SourceResult, TrackQuery } from '../../connector';

interface MBRecording {
  id: string;
  title: string;
  length?: number;
  'artist-credit'?: { name: string }[];
  releases?: { title?: string }[];
}

interface MBResponse {
  recordings?: MBRecording[];
}

export const connector: MusicSourceConnector = {
  id: 'musicbrainz',
  label: 'MusicBrainz',
  tier: 1,
  homepage: 'https://musicbrainz.org',
  capabilities: ['search', 'metadata'],
  corsEnabled: true,
  requiresKey: false,
  transportNote: 'CORS — public API, zero configuration',

  async search(q: TrackQuery, ctx: SearchContext): Promise<SourceResult[]> {
    const terms = [q.title, q.artist].filter(Boolean).join(' ');
    const url =
      `https://musicbrainz.org/ws/2/recording?fmt=json&limit=8` +
      `&query=${encodeURIComponent(terms)}`;
    const res = await fetch(url, { signal: ctx.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`MusicBrainz HTTP ${res.status}`);
    const data = (await res.json()) as MBResponse;
    return (data.recordings ?? []).map((r) => ({
      sourceId: 'musicbrainz',
      sourceLabel: 'MusicBrainz',
      tier: 1 as const,
      externalId: r.id,
      title: r.title,
      artist: r['artist-credit']?.[0]?.name,
      album: r.releases?.[0]?.title,
      durationSec: r.length ? Math.round(r.length / 1000) : undefined,
      downloadUrl: null,
    }));
  },

  async isAvailable(): Promise<boolean> {
    try {
      const res = await fetch('https://musicbrainz.org/ws/2/recording?fmt=json&limit=1&query=test');
      return res.ok;
    } catch {
      return false;
    }
  },
};
