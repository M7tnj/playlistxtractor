/**
 * CONNECTOR REGISTRY (spec 3.1, 8.3).
 *
 * The single place where connectors are listed. Adding a source = drop a new
 * file in tierN/ implementing MusicSourceConnector, add its meta here and
 * add it to the matching import below. Nothing else changes — the
 * orchestrator discovers everything through this registry. See
 * docs/adding-a-connector.md for the <=5-step guide.
 *
 * Tier chunks are lazy-loaded on the first real search so the initial
 * GitHub Pages bundle stays lean (spec 9.4).
 */
import type { MusicSourceConnector, SourceTier } from '../types';

export interface ConnectorMeta {
  id: string;
  label: string;
  tier: SourceTier;
  homepage: string;
  capabilities: string[];
  corsEnabled: boolean;
  requiresKey: boolean;
  keyLabel?: string;
  keyHelpUrl?: string;
  transportNote?: string;
  disabledByDefault?: boolean;
}

export const CONNECTOR_META: ConnectorMeta[] = [
  // TIER 1 — metadata & catalog databases
  { id: 'musicbrainz', label: 'MusicBrainz', tier: 1, homepage: 'https://musicbrainz.org', capabilities: ['search', 'metadata'], corsEnabled: true, requiresKey: false, transportNote: 'CORS — zero configuration' },
  { id: 'itunes', label: 'iTunes / Apple Music', tier: 1, homepage: 'https://music.apple.com', capabilities: ['search', 'metadata', 'stream_url'], corsEnabled: true, requiresKey: false, transportNote: 'CORS — zero configuration' },
  { id: 'deezer', label: 'Deezer', tier: 1, homepage: 'https://www.deezer.com', capabilities: ['search', 'metadata', 'stream_url'], corsEnabled: false, requiresKey: false, transportNote: 'JSONP (official) — no proxy needed' },
  { id: 'lastfm', label: 'Last.fm', tier: 1, homepage: 'https://www.last.fm', capabilities: ['search', 'metadata'], corsEnabled: true, requiresKey: true, keyLabel: 'Last.fm API key', keyHelpUrl: 'https://www.last.fm/api/account/create', transportNote: 'CORS + user key' },
  { id: 'discogs', label: 'Discogs', tier: 1, homepage: 'https://www.discogs.com', capabilities: ['search', 'metadata'], corsEnabled: true, requiresKey: true, keyLabel: 'Discogs personal token', keyHelpUrl: 'https://www.discogs.com/settings/developers', transportNote: 'CORS + user token' },
  { id: 'spotify', label: 'Spotify catalog', tier: 1, homepage: 'https://developer.spotify.com', capabilities: ['search', 'metadata'], corsEnabled: true, requiresKey: true, keyLabel: 'Spotify ClientID:Secret', keyHelpUrl: 'https://developer.spotify.com/dashboard', transportNote: 'CORS + user credentials', disabledByDefault: true },
  // TIER 2 — streaming platforms & legal free libraries
  { id: 'internetarchive', label: 'Internet Archive', tier: 2, homepage: 'https://archive.org', capabilities: ['search', 'stream_url', 'download'], corsEnabled: true, requiresKey: false, transportNote: 'CORS — zero configuration, legal downloads' },
  { id: 'jamendo', label: 'Jamendo (CC music)', tier: 2, homepage: 'https://www.jamendo.com', capabilities: ['search', 'stream_url', 'download'], corsEnabled: true, requiresKey: true, keyLabel: 'Jamendo Client ID', keyHelpUrl: 'https://devportal.jamendo.com', transportNote: 'CORS + user key, legal downloads' },
  { id: 'soundcloud', label: 'SoundCloud', tier: 2, homepage: 'https://developers.soundcloud.com', capabilities: ['search', 'stream_url'], corsEnabled: true, requiresKey: true, keyLabel: 'SoundCloud OAuth token', keyHelpUrl: 'https://developers.soundcloud.com/docs/api/guide', transportNote: 'CORS + approved token', disabledByDefault: true },
  { id: 'youtube', label: 'YouTube (official embed)', tier: 2, homepage: 'https://developers.google.com/youtube', capabilities: ['search', 'embed'], corsEnabled: true, requiresKey: true, keyLabel: 'YouTube Data API v3 key', keyHelpUrl: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com', transportNote: 'CORS + user key, embed playback' },
  // TIER 3 — social & community / identification
  { id: 'lyricsovh', label: 'lyrics.ovh (lyrics check)', tier: 3, homepage: 'https://lyricsovh.docs.apiary.io', capabilities: ['metadata'], corsEnabled: true, requiresKey: false, transportNote: 'Public API — availability fluctuates, degrades gracefully' },
  { id: 'genius', label: 'Genius (song info)', tier: 3, homepage: 'https://genius.com', capabilities: ['search', 'metadata'], corsEnabled: true, requiresKey: true, keyLabel: 'Genius access token', keyHelpUrl: 'https://genius.com/api-clients', transportNote: 'CORS + user token' },
  { id: 'wikipedia', label: 'Wikipedia (fan wiki)', tier: 3, homepage: 'https://en.wikipedia.org', capabilities: ['metadata'], corsEnabled: true, requiresKey: false, transportNote: 'CORS via origin=* — zero configuration' },
];

const TIER_IMPORTS: Record<SourceTier, (() => Promise<{ connector: MusicSourceConnector }>)[]> = {
  1: [
    () => import('./tier1/musicbrainz'),
    () => import('./tier1/itunes'),
    () => import('./tier1/deezer'),
    () => import('./tier1/lastfm'),
    () => import('./tier1/discogs'),
    () => import('./tier1/spotify'),
  ],
  2: [
    () => import('./tier2/internetArchive'),
    () => import('./tier2/jamendo'),
    () => import('./tier2/soundcloud'),
    () => import('./tier2/youtube'),
  ],
  3: [
    () => import('./tier3/lyricsOvh'),
    () => import('./tier3/genius'),
    () => import('./tier3/wikipedia'),
  ],
};

let loaded: MusicSourceConnector[] | null = null;

/** Lazy-load every connector (per-tier chunks) exactly once. */
export async function loadConnectors(): Promise<MusicSourceConnector[]> {
  if (loaded) return loaded;
  const all: MusicSourceConnector[] = [];
  for (const tier of [1, 2, 3] as SourceTier[]) {
    const mods = await Promise.all(TIER_IMPORTS[tier].map((imp) => imp()));
    for (const m of mods) all.push(m.connector);
  }
  loaded = all;
  return all;
}

export function metaFor(id: string): ConnectorMeta | undefined {
  return CONNECTOR_META.find((m) => m.id === id);
}
