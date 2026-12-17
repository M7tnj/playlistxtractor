/**
 * TIER 1 — Last.fm catalog metadata. Requires a user-supplied API key
 * (free at https://www.last.fm/api/account/create). Key stays in
 * localStorage and travels only to ws.audioscrobbler.com over HTTPS.
 */
import type { MusicSourceConnector, SourceResult, TrackQuery } from '../../connector';
import { cachedSearch } from '../../connector';
import { fetchJson } from '../../lib/http';

interface LfmTrack {
  name: string;
  artist?: string;
  listeners?: string;
  mbid?: string;
}

interface LfmResponse {
  results?: { trackmatches?: { track?: LfmTrack[] } };
}

export const connector: MusicSourceConnector = {
  id: 'lastfm',
  label: 'Last.fm',
  tier: 1,
  homepage: 'https://www.last.fm',
  capabilities: ['search', 'metadata'],
  corsEnabled: true,
  requiresKey: true,
  keyLabel: 'Last.fm API key',
  keyHelpUrl: 'https://www.last.fm/api/account/create',
  transportNote: 'CORS — key sent only to ws.audioscrobbler.com',

  search(q: TrackQuery, ctx) {
    const key = ctx.apiKey;
    if (!key) throw new Error('Last.fm needs an API key — add it in Settings');
    const terms = [q.title, q.artist].filter(Boolean).join(' ');
    return cachedSearch(connector, q, 30 * 60_000, () =>
      fetchJson<LfmResponse>(
        `https://ws.audioscrobbler.com/2.0/?method=track.search&format=json&limit=8` +
          `&track=${encodeURIComponent(terms)}&api_key=${encodeURIComponent(key)}`,
        { signal: ctx.signal },
      ).then((data) =>
        (data.results?.trackmatches?.track ?? []).map<SourceResult>((t) => ({
          sourceId: 'lastfm',
          sourceLabel: 'Last.fm',
          tier: 1,
          externalId: t.mbid || `lfm:${t.name}:${t.artist ?? ''}`,
          title: t.name,
          artist: t.artist,
          downloadUrl: null,
        })),
      ),
    );
  },

  async isAvailable() {
    // Reachable without burning quota on an invalid-key call? Just probe TLS.
    try {
      const res = await fetch('https://ws.audioscrobbler.com/2.0/?method=chart.gettoptracks&api_key=x&format=json');
      return res.status < 500; // 403/400 with placeholder key still proves reachability
    } catch {
      return false;
    }
  },
};
