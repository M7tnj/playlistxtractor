# Adding a connector in ≤ 5 steps

The whole point of SnapTrack's search layer: the orchestrator owns the tiers, the
connectors own the APIs, and **nothing else changes** when you add a source.

> Example: adding a fictional "ExampleFM" Tier-2 source.

## Step 1 — Create the module

`src/connectors/tier2/examplefm.ts`:

```ts
import type { MusicSourceConnector, SourceResult, TrackQuery } from '../../connector';
import { cachedSearch } from '../../connector';
import { fetchJson } from '../../lib/http';

interface ApiTrack { id: string; name: string; artist: string; seconds?: number; url?: string; audio?: string }

export const connector: MusicSourceConnector = {
  id: 'examplefm',
  label: 'ExampleFM',
  tier: 2,
  homepage: 'https://example.fm',
  capabilities: ['search', 'stream_url'],
  corsEnabled: true,                 // honest declaration — drives the UI badge
  requiresKey: false,                // or true + keyLabel/keyHelpUrl
  transportNote: 'CORS — zero configuration',

  async search(q: TrackQuery, ctx) {
    const terms = [q.title, q.artist].filter(Boolean).join(' ');
    return cachedSearch(connector, q, 30 * 60_000, async () => {
      const data = await fetchJson<{ tracks?: ApiTrack[] }>(
        `https://api.example.fm/search?q=${encodeURIComponent(terms)}&limit=8`,
        { signal: ctx.signal },
      );
      return (data.tracks ?? []).map<SourceResult>((t) => ({
        sourceId: 'examplefm',
        sourceLabel: 'ExampleFM',
        tier: 2,
        externalId: t.id,
        title: t.name,
        artist: t.artist,
        durationSec: t.seconds,
        streamUrl: t.audio,          // authorized stream only
        downloadUrl: null,           // null unless the API explicitly permits downloads
        pageUrl: t.url,
      }));
    });
  },

  async isAvailable() {
    try {
      const res = await fetch('https://api.example.fm/ping');
      return res.ok;
    } catch {
      return false;
    }
  },
};
```

## Step 2 — Register the metadata

In `src/connectors/index.ts`, add one line to `CONNECTOR_META` (this is what the
Settings screen and the live status board render — before any code loads):

```ts
{ id: 'examplefm', label: 'ExampleFM', tier: 2, homepage: 'https://example.fm',
  capabilities: ['search', 'stream_url'], corsEnabled: true, requiresKey: false,
  transportNote: 'CORS — zero configuration' },
```

## Step 3 — Register the lazy import

Still in `src/connectors/index.ts`, add it to the matching `TIER_IMPORTS` tier:

```ts
2: [
  () => import('./tier2/internetArchive'),
  () => import('./tier2/examplefm'),   // ← new
  ...
],
```

## Step 4 — Declare a key if the API needs one

- Key needed? Set `requiresKey: true`, `keyLabel`, `keyHelpUrl`. The user enters the
  value in **Settings → API keys** (stored in their `localStorage` only). The
  orchestrator passes it to your `search()` as `ctx.apiKey`.
- API not CORS-enabled? Do **not** add a proxy workaround. Set `disabledByDefault:
  true`, explain "requires self-hosted proxy" in `transportNote`, and honor
  `ctx.proxyUrl` if the user set one. Ship no default proxy anywhere.

## Step 5 — Test, lint, document

- Unit-test any parsing you added (`src/**/*.test.ts`, vitest).
- `npm run lint && npm run typecheck && npm test && npm run build`
- Add a row to the README's "bring your own API keys" table.
- Open the PR with the connector checklist ticked (`.github/PULL_REQUEST_TEMPLATE.md`).

Done — the status board, Settings screen, scorer, orchestrator, Deep Search and player
pick your connector up automatically. To verify in the UI: open `#/search`, start a
search, and watch your connector's state card go idle → searching → found.
