/**
 * TIER 2 — Internet Archive audio. Zero config, CORS-enabled, and one of the
 * two sources where downloading is legitimately permitted (public domain /
 * Creative Commons collections). Stream + download both come from
 * archive.org/download/<identifier>/<file>.
 */
import type { MusicSourceConnector, SourceResult, TrackQuery } from '../../connector';
import { cachedSearch } from '../../connector';
import { fetchJson } from '../../lib/http';

interface ItemFile {
  name: string;
  format?: string;
  length?: string;
  track?: string;
  title?: string;
  creator?: string;
  album?: string;
  size?: string;
}

interface MetaResponse {
  metadata?: { identifier?: string; title?: string; creator?: string | string[]; licenseurl?: string };
  files?: ItemFile[];
}

interface SearchDoc {
  identifier: string;
  title?: string | string[];
  creator?: string | string[];
}

interface SearchResponse {
  response?: { docs?: SearchDoc[] };
}

const first = (v?: string | string[]): string | undefined =>
  Array.isArray(v) ? v[0] : v;

function parseLength(l?: string): number | undefined {
  if (!l) return undefined;
  if (l.includes(':')) {
    const parts = l.split(':').map(Number);
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  const n = parseFloat(l);
  return Number.isFinite(n) ? Math.round(n) : undefined;
}

async function itemToResults(identifier: string): Promise<SourceResult[]> {
  const meta = await fetchJson<MetaResponse>(`https://archive.org/metadata/${encodeURIComponent(identifier)}`);
  const files = (meta.files ?? []).filter((f) => /MP3|Ogg Vorbis|FLAC|WAV/i.test(f.format ?? ''));
  if (!files.length) return [];
  const out: SourceResult[] = [];
  for (const f of files) {
    const url = `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(f.name)}`;
    const isLossless = /FLAC|WAV/i.test(f.format ?? '');
    out.push({
      sourceId: 'internetarchive',
      sourceLabel: 'Internet Archive',
      tier: 2,
      externalId: `${identifier}/${f.name}`,
      title: f.title || f.name.replace(/\.(mp3|ogg|flac|wav)$/i, ''),
      artist: f.creator || first(meta.metadata?.creator),
      album: f.album || first(meta.metadata?.title),
      durationSec: parseLength(f.length),
      streamUrl: url,
      // Permitted: archive items are public-domain/CC; conversion to MP3 is allowed
      downloadUrl: isLossless ? url : url,
      pageUrl: `https://archive.org/details/${encodeURIComponent(identifier)}`,
      licenseNote: meta.metadata?.licenseurl
        ? `License: ${meta.metadata.licenseurl}`
        : 'Internet Archive item — check the item page for its license',
    });
    if (out.length >= 6) break;
  }
  return out;
}

export const connector: MusicSourceConnector = {
  id: 'internetarchive',
  label: 'Internet Archive',
  tier: 2,
  homepage: 'https://archive.org',
  capabilities: ['search', 'stream_url', 'download'],
  corsEnabled: true,
  requiresKey: false,
  transportNote: 'CORS — public API, zero configuration',

  search(q: TrackQuery, ctx) {
    const terms = [q.title, q.artist].filter(Boolean).join(' ');
    const url =
      `https://archive.org/advancedsearch.php?q=${encodeURIComponent(`(${terms}) AND mediatype:(audio)`)}` +
      `&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&rows=5&page=1&output=json`;
    return cachedSearch(connector, q, 30 * 60_000, async () => {
      const data = await fetchJson<SearchResponse>(url, { signal: ctx.signal });
      const docs = data.response?.docs ?? [];
      const results: SourceResult[] = [];
      for (const doc of docs) {
        try {
          results.push(...(await itemToResults(doc.identifier)));
        } catch {
          /* dead item — keep going, graceful failure */
        }
        if (results.length >= 6) break;
      }
      return results;
    });
  },

  async isAvailable() {
    try {
      const res = await fetch('https://archive.org/advancedsearch.php?q=mediatype%3A(audio)&rows=1&output=json');
      return res.ok;
    } catch {
      return false;
    }
  },
};
