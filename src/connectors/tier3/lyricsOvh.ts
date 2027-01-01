/**
 * TIER 3 — lyrics.ovh. Zero config. Used by Deep Search stage D2 to verify a
 * candidate against a lyric line detected in the image: given our best-guess
 * artist + title, fetch the lyrics and compare. NOTE (tested 2026-12): the
 * public API has been unstable (frequent 404s) — the connector degrades
 * gracefully and never blocks the others.
 */
import type { MusicSourceConnector, SourceResult, TrackQuery } from '../../connector';
import { fetchJson } from '../../lib/http';
import { tokenOverlap } from '../../lib/text';

interface LyricsResponse {
  lyrics?: string;
  error?: string;
}

export const connector: MusicSourceConnector = {
  id: 'lyricsovh',
  label: 'lyrics.ovh (lyrics check)',
  tier: 3,
  homepage: 'https://lyricsovh.docs.apiary.io',
  capabilities: ['metadata'],
  corsEnabled: true,
  requiresKey: false,
  transportNote: 'Public API — availability fluctuates, degrades gracefully',

  async search(q: TrackQuery, ctx): Promise<SourceResult[]> {
    if (!q.artist || !q.title) return [];
    const url = `https://lyrics.ovh/v1/${encodeURIComponent(q.artist)}/${encodeURIComponent(q.title)}`;
    const data = await fetchJson<LyricsResponse>(url, { signal: ctx.signal });
    if (!data.lyrics) return [];
    const match = q.lyricHint ? tokenOverlap(q.lyricHint, data.lyrics) : undefined;
    return [
      {
        sourceId: 'lyricsovh',
        sourceLabel: 'lyrics.ovh',
        tier: 3,
        externalId: `${q.artist}/${q.title}`,
        title: q.title,
        artist: q.artist,
        downloadUrl: null,
        licenseNote: match !== undefined ? `Lyric overlap with image hint: ${(match * 100).toFixed(0)}%` : 'Lyrics found for candidate',
      },
    ];
  },

  async isAvailable() {
    try {
      const res = await fetch('https://lyrics.ovh/v1/Coldplay/Yellow');
      return res.ok;
    } catch {
      return false;
    }
  },
};
