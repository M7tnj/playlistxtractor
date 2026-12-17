/**
 * TIER 1+2 — iTunes / Apple Music Search API. Zero config, CORS-enabled.
 * Gives official metadata AND the authorized 30-second preview stream
 * (stream_url capability). Previews are streams only — never exposed as
 * a download source.
 */
import type { MusicSourceConnector, SourceResult, TrackQuery } from '../../connector';
import { cachedSearch } from '../../connector';
import { fetchJson } from '../../lib/http';

interface ITunesResult {
  trackId: number;
  trackName: string;
  artistName: string;
  collectionName?: string;
  trackTimeMillis?: number;
  artworkUrl100?: string;
  previewUrl?: string;
  trackViewUrl?: string;
}

interface ITunesResponse {
  results?: ITunesResult[];
}

export const connector: MusicSourceConnector = {
  id: 'itunes',
  label: 'iTunes / Apple Music',
  tier: 1,
  homepage: 'https://music.apple.com',
  capabilities: ['search', 'metadata', 'stream_url'],
  corsEnabled: true,
  requiresKey: false,
  transportNote: 'CORS — public Search API, zero configuration',

  search(q: TrackQuery, _ctx) {
    const terms = [q.title, q.artist].filter(Boolean).join(' ');
    return cachedSearch(connector, q, 30 * 60_000, () =>
      fetchJson<ITunesResponse>(
        `https://itunes.apple.com/search?media=music&entity=song&limit=8&term=${encodeURIComponent(terms)}`,
      ).then((data) =>
        (data.results ?? []).map<SourceResult>((r) => ({
          sourceId: 'itunes',
          sourceLabel: 'iTunes',
          tier: 1,
          externalId: String(r.trackId),
          title: r.trackName,
          artist: r.artistName,
          album: r.collectionName,
          durationSec: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : undefined,
          artworkUrl: r.artworkUrl100?.replace('100x100', '300x300'),
          streamUrl: r.previewUrl,
          downloadUrl: null, // previews are authorized streams, never downloads
          pageUrl: r.trackViewUrl,
        })),
      ),
    );
  },

  async isAvailable() {
    try {
      const res = await fetchJson<ITunesResponse>('https://itunes.apple.com/search?term=test&limit=1');
      return Array.isArray(res.results);
    } catch {
      return false;
    }
  },
};
