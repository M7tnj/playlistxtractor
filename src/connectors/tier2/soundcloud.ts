/**
 * TIER 2 — SoundCloud. Requires an app token (SoundCloud gates API access
 * behind review, so this connector ships DISABLED BY DEFAULT and is marked
 * "requires approved key"). If the user has a token, search runs against
 * api.soundcloud.com (CORS-enabled) and playback uses track.stream_url
 * when the token allows it.
 */
import type { MusicSourceConnector, SourceResult, TrackQuery } from '../../connector';
import { cachedSearch } from '../../connector';
import { fetchJson } from '../../lib/http';

interface ScTrack {
  id: number;
  title: string;
  duration: number;
  streamable?: boolean;
  downloadable?: boolean;
  stream_url?: string;
  permalink_url?: string;
  artwork_url?: string;
  user?: { username: string };
}

interface ScResponse {
  collection?: ScTrack[];
}

export const connector: MusicSourceConnector = {
  id: 'soundcloud',
  label: 'SoundCloud',
  tier: 2,
  homepage: 'https://developers.soundcloud.com',
  capabilities: ['search', 'stream_url'],
  corsEnabled: true,
  requiresKey: true,
  keyLabel: 'SoundCloud OAuth token (approved app)',
  keyHelpUrl: 'https://developers.soundcloud.com/docs/api/guide',
  transportNote: 'CORS — token sent only to api.soundcloud.com',
  disabledByDefault: true,

  search(q: TrackQuery, ctx) {
    const key = ctx.apiKey;
    if (!key) throw new Error('SoundCloud needs an OAuth token — add it in Settings');
    const terms = [q.title, q.artist].filter(Boolean).join(' ');
    return cachedSearch(connector, q, 30 * 60_000, () =>
      fetchJson<ScResponse>(
        `https://api.soundcloud.com/tracks?q=${encodeURIComponent(terms)}&limit=6`,
        { signal: ctx.signal, headers: { Authorization: `OAuth ${key}` } },
      ).then((data) =>
        (data.collection ?? []).map<SourceResult>((t) => ({
          sourceId: 'soundcloud',
          sourceLabel: 'SoundCloud',
          tier: 2,
          externalId: String(t.id),
          title: t.title,
          artist: t.user?.username,
          durationSec: Math.round(t.duration / 1000),
          artworkUrl: t.artwork_url?.replace('large', 't300x300'),
          streamUrl: t.streamable && t.stream_url ? `${t.stream_url}?oauth_token=${encodeURIComponent(key)}` : undefined,
          downloadUrl: null, // SoundCloud terms do not permit general ripping
          pageUrl: t.permalink_url,
        })),
      ),
    );
  },

  async isAvailable() {
    try {
      const res = await fetch('https://api.soundcloud.com/tracks?q=test&limit=1');
      return res.status < 500;
    } catch {
      return false;
    }
  },
};
