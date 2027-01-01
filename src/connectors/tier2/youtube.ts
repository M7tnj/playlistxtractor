/**
 * TIER 2 — YouTube / YouTube Music. Playback uses the OFFICIAL embed player
 * only (iframe) — no stream ripping. Needs a free Data API v3 key.
 * The connector returns the videoId; the player renders a youtube-nocookie
 * embed for tracks whose best playable source is YouTube.
 */
import type { MusicSourceConnector, SourceResult, TrackQuery } from '../../connector';
import { cachedSearch } from '../../connector';
import { fetchJson } from '../../lib/http';

interface YtSearchItem {
  id: { videoId?: string };
  snippet?: {
    title: string;
    channelTitle: string;
    thumbnails?: { medium?: { url: string } };
  };
}

interface YtVideoItem {
  id: string;
  contentDetails?: { duration?: string };
}

interface YtSearchResponse {
  items?: YtSearchItem[];
}

function isoDurationToSec(iso?: string): number | undefined {
  const m = iso?.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return undefined;
  return (+(m[1] ?? 0)) * 3600 + (+(m[2] ?? 0)) * 60 + (+(m[3] ?? 0));
}

export const connector: MusicSourceConnector = {
  id: 'youtube',
  label: 'YouTube (official embed)',
  tier: 2,
  homepage: 'https://developers.google.com/youtube',
  capabilities: ['search', 'embed'],
  corsEnabled: true,
  requiresKey: true,
  keyLabel: 'YouTube Data API v3 key',
  keyHelpUrl: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com',
  transportNote: 'CORS — key sent only to www.googleapis.com; playback via official iframe embed',

  search(q: TrackQuery, ctx) {
    const key = ctx.apiKey;
    if (!key) throw new Error('YouTube needs a Data API v3 key — add it in Settings');
    const terms = [q.title, q.artist].filter(Boolean).join(' ');
    return cachedSearch(connector, q, 30 * 60_000, async () => {
      const data = await fetchJson<YtSearchResponse>(
        `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=5` +
          `&videoEmbeddable=true&q=${encodeURIComponent(terms)}&key=${encodeURIComponent(key)}`,
        { signal: ctx.signal },
      );
      const items = (data.items ?? []).filter((i) => i.id.videoId);
      // One batched follow-up call for durations (batch lookups per spec 3.3)
      const ids = items.map((i) => i.id.videoId).join(',');
      let durations = new Map<string, number>();
      if (ids) {
        const vd = await fetchJson<{ items?: YtVideoItem[] }>(
          `https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${ids}&key=${encodeURIComponent(key)}`,
          { signal: ctx.signal },
        );
        durations = new Map((vd.items ?? []).map((v) => [v.id, isoDurationToSec(v.contentDetails?.duration) ?? 0]));
      }
      return items.map<SourceResult>((i) => ({
        sourceId: 'youtube',
        sourceLabel: 'YouTube',
        tier: 2,
        externalId: i.id.videoId as string,
        title: i.snippet?.title ?? '',
        artist: i.snippet?.channelTitle,
        durationSec: durations.get(i.id.videoId as string) || undefined,
        artworkUrl: i.snippet?.thumbnails?.medium?.url,
        streamUrl: undefined, // playback is the official iframe embed, not a raw stream
        downloadUrl: null, // YouTube ToS forbid ripping
        pageUrl: `https://www.youtube.com/watch?v=${i.id.videoId}`,
      }));
    });
  },

  async isAvailable() {
    try {
      const res = await fetch('https://www.googleapis.com/youtube/v3/search?part=snippet&q=test&key=x&maxResults=1');
      return res.status < 500;
    } catch {
      return false;
    }
  },
};
