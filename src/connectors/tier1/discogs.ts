/**
 * TIER 1 — Discogs marketplace/database metadata. Requires a user-generated
 * personal access token (free). CORS-enabled.
 */
import type { MusicSourceConnector, SourceResult, TrackQuery } from '../../connector';
import { cachedSearch } from '../../connector';
import { fetchJson } from '../../lib/http';

interface DiscogsResult {
  id: number;
  title: string; // usually "Artist - Album"
  artist?: string;
  cover_image?: string;
  type: string;
}

interface DiscogsResponse {
  results?: DiscogsResult[];
}

export const connector: MusicSourceConnector = {
  id: 'discogs',
  label: 'Discogs',
  tier: 1,
  homepage: 'https://www.discogs.com',
  capabilities: ['search', 'metadata'],
  corsEnabled: true,
  requiresKey: true,
  keyLabel: 'Discogs personal access token',
  keyHelpUrl: 'https://www.discogs.com/settings/developers',
  transportNote: 'CORS — token sent only to api.discogs.com',

  search(q: TrackQuery, ctx) {
    const key = ctx.apiKey;
    if (!key) throw new Error('Discogs needs a personal access token — add it in Settings');
    const terms = [q.title, q.artist].filter(Boolean).join(' ');
    return cachedSearch(connector, q, 30 * 60_000, () =>
      fetchJson<DiscogsResponse>(
        `https://api.discogs.com/database/search?type=release&per_page=6&q=${encodeURIComponent(terms)}`,
        { signal: ctx.signal, headers: { Authorization: `Discogs token=${key}` } },
      ).then((data) =>
        (data.results ?? []).map<SourceResult>((r) => {
          // Discogs "Artist - Title" split
          const dash = r.title.indexOf(' - ');
          const artist = r.artist ?? (dash > 0 ? r.title.slice(0, dash) : undefined);
          const title = dash > 0 ? r.title.slice(dash + 3) : r.title;
          return {
            sourceId: 'discogs',
            sourceLabel: 'Discogs',
            tier: 1,
            externalId: String(r.id),
            title,
            artist,
            downloadUrl: null,
            artworkUrl: r.cover_image,
          };
        }),
      ),
    );
  },

  async isAvailable() {
    try {
      const res = await fetch('https://api.discogs.com/database/search?q=test&type=release', {
        headers: { Authorization: 'Discogs token=probe' },
      });
      return res.status < 500;
    } catch {
      return false;
    }
  },
};
