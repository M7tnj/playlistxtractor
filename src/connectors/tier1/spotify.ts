/**
 * TIER 1 — Spotify catalog metadata. Requires the user's own Client ID +
 * Client Secret (free app registration). The token exchange happens in the
 * browser and only the resulting catalog token (NOT the secret) is attached
 * to requests. The secret itself never leaves the device except to
 * accounts.spotify.com over HTTPS. Disabled by default so nobody enables it
 * accidentally.
 */
import type { MusicSourceConnector, SourceResult, TrackQuery } from '../../connector';
import { cachedSearch } from '../../connector';
import { fetchJson } from '../../lib/http';

interface SpotifySearchResponse {
  tracks?: {
    items?: {
      id: string;
      name: string;
      duration_ms: number;
      artists?: { name: string }[];
      album?: { name: string; images?: { url: string }[] };
      external_urls?: { spotify?: string };
    }[];
  };
}

let cachedToken: { token: string; expires: number } | null = null;

async function tokenFor(clientId: string, clientSecret: string): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expires) return cachedToken.token;
  const creds = btoa(`${clientId}:${clientSecret}`);
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { Authorization: `Basic ${creds}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new Error(`Spotify token HTTP ${res.status} — check Client ID/Secret in Settings`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { token: data.access_token, expires: Date.now() + (data.expires_in - 60) * 1000 };
  return data.access_token;
}

export const connector: MusicSourceConnector = {
  id: 'spotify',
  label: 'Spotify catalog',
  tier: 1,
  homepage: 'https://developer.spotify.com',
  capabilities: ['search', 'metadata'],
  corsEnabled: true,
  requiresKey: true,
  keyLabel: 'Spotify Client ID + Client Secret ("id:secret")',
  keyHelpUrl: 'https://developer.spotify.com/dashboard',
  transportNote: 'CORS — secret only ever sent to accounts.spotify.com',
  disabledByDefault: true,

  search(q: TrackQuery, ctx) {
    if (!ctx.apiKey) throw new Error('Spotify needs "ClientID:ClientSecret" — see Settings');
    const [clientId, clientSecret] = ctx.apiKey.split(':');
    if (!clientId || !clientSecret)
      throw new Error('Spotify key must be "ClientID:ClientSecret" — see Settings');
    const terms = [q.title, q.artist].filter(Boolean).join(' ');
    return cachedSearch(connector, q, 30 * 60_000, async () => {
      const token = await tokenFor(clientId, clientSecret);
      const data = await fetchJson<SpotifySearchResponse>(
        `https://api.spotify.com/v1/search?type=track&limit=8&q=${encodeURIComponent(terms)}`,
        { signal: ctx.signal, headers: { Authorization: `Bearer ${token}` } },
      );
      return (data.tracks?.items ?? []).map<SourceResult>((t) => ({
        sourceId: 'spotify',
        sourceLabel: 'Spotify',
        tier: 1,
        externalId: t.id,
        title: t.name,
        artist: t.artists?.[0]?.name,
        album: t.album?.name,
        durationSec: Math.round(t.duration_ms / 1000),
        artworkUrl: t.album?.images?.[1]?.url ?? t.album?.images?.[0]?.url,
        downloadUrl: null,
        pageUrl: t.external_urls?.spotify,
      }));
    });
  },

  async isAvailable() {
    try {
      const res = await fetch('https://api.spotify.com/v1/search?type=track&q=test&limit=1');
      return res.status < 500;
    } catch {
      return false;
    }
  },
};
