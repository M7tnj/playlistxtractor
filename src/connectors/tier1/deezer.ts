/**
 * TIER 1 — Deezer public catalog. NOT CORS-enabled, but the API officially
 * supports JSONP (`output=jsonp&callback=`), so it stays 100% client-side
 * with no proxy. Zero configuration.
 */
import type { MusicSourceConnector, SourceResult, TrackQuery } from '../../connector';
import { cachedSearch } from '../../connector';
import { jsonp } from '../../lib/http';

interface DeezerTrack {
  id: number;
  title: string;
  duration: number;
  preview: string;
  link: string;
  artist?: { name: string };
  album?: { title: string; cover_medium?: string };
}

interface DeezerResponse {
  data?: DeezerTrack[];
}

export const connector: MusicSourceConnector = {
  id: 'deezer',
  label: 'Deezer',
  tier: 1,
  homepage: 'https://www.deezer.com',
  capabilities: ['search', 'metadata', 'stream_url'],
  corsEnabled: false, // JSONP instead — no proxy required
  requiresKey: false,
  transportNote: 'JSONP (official output=jsonp support) — no proxy needed',

  search(q: TrackQuery, _ctx) {
    const terms = [q.title, q.artist].filter(Boolean).join(' ');
    return cachedSearch(connector, q, 30 * 60_000, () =>
      jsonp<DeezerResponse>(
        `https://api.deezer.com/search?q=${encodeURIComponent(terms)}&limit=8&output=jsonp`,
      ).then((data) =>
        (data.data ?? []).map<SourceResult>((t) => ({
          sourceId: 'deezer',
          sourceLabel: 'Deezer',
          tier: 1,
          externalId: String(t.id),
          title: t.title,
          artist: t.artist?.name,
          album: t.album?.title,
          durationSec: t.duration,
          artworkUrl: t.album?.cover_medium,
          streamUrl: t.preview, // official 30s preview stream
          downloadUrl: null,
          pageUrl: t.link,
        })),
      ),
    );
  },

  async isAvailable() {
    try {
      const r = await jsonp<DeezerResponse>('https://api.deezer.com/search?q=test&limit=1&output=jsonp', 5000);
      return Array.isArray(r.data);
    } catch {
      return false;
    }
  },
};
