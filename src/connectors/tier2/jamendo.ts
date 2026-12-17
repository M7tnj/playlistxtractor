/**
 * TIER 2 — Jamendo (independent artists under Creative Commons).
 * Requires a free Client ID from https://devportal.jamendo.com.
 * Jamendo explicitly exposes `audiodownload` — a legitimately downloadable
 * full-length audio URL, so the "Download .mp3" button is enabled here.
 */
import type { MusicSourceConnector, SourceResult, TrackQuery } from '../../connector';
import { cachedSearch } from '../../connector';
import { fetchJson } from '../../lib/http';

interface JamendoTrack {
  id: string;
  name: string;
  duration: number;
  audio: string;
  audiodownload: string;
  artist_name: string;
  album_name?: string;
  album_image?: string;
  license_ccurl?: string;
}

interface JamendoResponse {
  headers?: { status?: string };
  results?: JamendoTrack[];
}

export const connector: MusicSourceConnector = {
  id: 'jamendo',
  label: 'Jamendo (CC music)',
  tier: 2,
  homepage: 'https://www.jamendo.com',
  capabilities: ['search', 'stream_url', 'download'],
  corsEnabled: true,
  requiresKey: true,
  keyLabel: 'Jamendo Client ID',
  keyHelpUrl: 'https://devportal.jamendo.com',
  transportNote: 'CORS — key sent only to api.jamendo.com',

  search(q: TrackQuery, ctx) {
    const key = ctx.apiKey;
    if (!key) throw new Error('Jamendo needs a Client ID — add it in Settings');
    const terms = [q.title, q.artist].filter(Boolean).join(' ');
    return cachedSearch(connector, q, 30 * 60_000, () =>
      fetchJson<JamendoResponse>(
        `https://api.jamendo.com/v3.0/tracks/?limit=6&search=${encodeURIComponent(terms)}` +
          `&client_id=${encodeURIComponent(key)}`,
        { signal: ctx.signal },
      ).then((data) =>
        (data.results ?? []).map<SourceResult>((t) => ({
          sourceId: 'jamendo',
          sourceLabel: 'Jamendo',
          tier: 2,
          externalId: t.id,
          title: t.name,
          artist: t.artist_name,
          album: t.album_name,
          durationSec: t.duration,
          artworkUrl: t.album_image,
          streamUrl: t.audio,
          downloadUrl: t.audiodownload, // licensed for download (CC)
          pageUrl: `https://www.jamendo.com/track/${t.id}`,
          licenseNote: t.license_ccurl ? `License: ${t.license_ccurl}` : 'Creative Commons',
        })),
      ),
    );
  },

  async isAvailable() {
    try {
      const res = await fetch('https://api.jamendo.com/v3.0/tracks/?limit=1&client_id=probe');
      return res.status < 500;
    } catch {
      return false;
    }
  },
};
