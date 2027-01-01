/**
 * TIER 3 — Wikipedia (fan wiki enrichment). Zero config via origin=* CORS.
 * Helps resolve artist/album context for hard matches in stage D3.
 */
import type { MusicSourceConnector, SourceResult, TrackQuery } from '../../connector';
import { cachedSearch } from '../../connector';
import { fetchJson } from '../../lib/http';

interface WikiResponse {
  query?: { search?: { title: string; snippet?: string; pageid?: number }[] };
}

export const connector: MusicSourceConnector = {
  id: 'wikipedia',
  label: 'Wikipedia (fan wiki)',
  tier: 3,
  homepage: 'https://en.wikipedia.org',
  capabilities: ['metadata'],
  corsEnabled: true,
  requiresKey: false,
  transportNote: 'CORS via origin=* — public API, zero configuration',

  search(q: TrackQuery, ctx) {
    const artist = q.artist || q.title;
    if (!artist) return Promise.resolve([]);
    const url =
      `https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=3&origin=*` +
      `&srsearch=${encodeURIComponent(artist)}`;
    return cachedSearch(connector, { ...q, title: artist }, 24 * 60 * 60_000, () =>
      fetchJson<WikiResponse>(url, { signal: ctx.signal }).then((data) =>
        (data.query?.search ?? []).map<SourceResult>((s) => ({
          sourceId: 'wikipedia',
          sourceLabel: 'Wikipedia',
          tier: 3,
          externalId: String(s.pageid ?? s.title),
          title: s.title,
          artist: q.artist,
          downloadUrl: null,
          pageUrl: `https://en.wikipedia.org/?curid=${s.pageid}`,
          licenseNote: s.snippet?.replace(/<[^>]+>/g, ''),
        })),
      ),
    );
  },

  async isAvailable() {
    try {
      const res = await fetch(
        'https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=1&format=json&origin=*&srsearch=music',
      );
      return res.ok;
    } catch {
      return false;
    }
  },
};
