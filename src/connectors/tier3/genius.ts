/**
 * TIER 3 — Genius. Metadata enrichment / identification: alternate titles,
 * featuring artists, remix names. Requires a free access token.
 */
import type { MusicSourceConnector, SourceResult, TrackQuery } from '../../connector';
import { cachedSearch } from '../../connector';
import { fetchJson } from '../../lib/http';

interface GeniusHit {
  result?: {
    id: number;
    full_title?: string;
    title?: string;
    primary_artist?: { name?: string };
    url?: string;
    song_art_image_thumbnail_url?: string;
  };
}

interface GeniusResponse {
  response?: { hits?: GeniusHit[] };
}

export const connector: MusicSourceConnector = {
  id: 'genius',
  label: 'Genius (song info)',
  tier: 3,
  homepage: 'https://genius.com',
  capabilities: ['search', 'metadata'],
  corsEnabled: true,
  requiresKey: true,
  keyLabel: 'Genius access token',
  keyHelpUrl: 'https://genius.com/api-clients',
  transportNote: 'CORS — token sent only to api.genius.com',

  search(q: TrackQuery, ctx) {
    if (!ctx.apiKey) throw new Error('Genius needs an access token — add it in Settings');
    const terms = [q.title, q.artist].filter(Boolean).join(' ');
    return cachedSearch(connector, q, 60 * 60_000, () =>
      fetchJson<GeniusResponse>(
        `https://api.genius.com/search?q=${encodeURIComponent(terms)}`,
        { signal: ctx.signal, headers: { Authorization: `Bearer ${ctx.apiKey}` } },
      ).then((data) =>
        (data.response?.hits ?? []).slice(0, 6).map<SourceResult>((h) => ({
          sourceId: 'genius',
          sourceLabel: 'Genius',
          tier: 3,
          externalId: String(h.result?.id ?? ''),
          title: h.result?.title ?? h.result?.full_title ?? '',
          artist: h.result?.primary_artist?.name,
          downloadUrl: null,
          pageUrl: h.result?.url,
          artworkUrl: h.result?.song_art_image_thumbnail_url,
        })),
      ),
    );
  },

  async isAvailable() {
    try {
      const res = await fetch('https://api.genius.com/search?q=test', {
        headers: { Authorization: 'Bearer probe' },
      });
      return res.status < 500;
    } catch {
      return false;
    }
  },
};
