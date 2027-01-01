# Adding a connector in ≤ 5 steps

The whole point of SnapTrack's search layer: the orchestrator owns the tiers, the
connectors own the APIs, and **nothing else changes** when you add a source.

> **Never written TypeScript?** An *interface* is just a checklist of fields and
> functions your object must provide — like "every connector must have an `id`, a
> `label`, a `search()` that returns results, and an `isAvailable()`". TypeScript
> refuses to compile your code until the checklist is complete, which is exactly what
> makes the orchestrator source-agnostic. If terms like `async`, `import`, or `fetch`
> are new, read the [beginner's handbook](tutorial-for-beginners.md) Parts 6–7 first
> (~30 min), then come back.

**How to think about it:** a connector is a tiny translator. The app always asks the
same question in the same shape (`TrackQuery`) and expects answers in the same shape
(`SourceResult[]`); your job is to convert one website's API dialect into that shared
shape. Everything else — caching, timeouts, retries, scoring, the status board, Deep
Search, the player — already exists and will handle your source automatically.

> Example: adding a fictional "ExampleFM" Tier-2 source.

## Step 1 — Create the module

*Why this step exists: one file per source keeps every connector independently
removable — delete it and the rest of the app cannot tell.*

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

*Why: the Settings screen and the live status board are rendered from this metadata
before your code is even downloaded (connectors are lazy-loaded) — that's how the
UI can list all sources without paying for any of them.*

In `src/connectors/index.ts`, add one line to `CONNECTOR_META` (this is what the
Settings screen and the live status board render — before any code loads):

```ts
{ id: 'examplefm', label: 'ExampleFM', tier: 2, homepage: 'https://example.fm',
  capabilities: ['search', 'stream_url'], corsEnabled: true, requiresKey: false,
  transportNote: 'CORS — zero configuration' },
```

## Step 3 — Register the lazy import

*Why: the tier groups decide the search order (metadata first, then playable, then
hints). Registering here — and nowhere else — is what makes tiers work without any
orchestrator edits.*

Still in `src/connectors/index.ts`, add it to the matching `TIER_IMPORTS` tier:

```ts
2: [
  () => import('./tier2/internetArchive'),
  () => import('./tier2/examplefm'),   // ← new
  ...
],
```

## Step 4 — Declare a key if the API needs one

*Why: SnapTrack never bundles or distributes credentials. Declaring `requiresKey`
means the UI will ask *each user* for their own key, store it in *their* localStorage
only, and pass it to your connector as `ctx.apiKey`.*

- Key needed? Set `requiresKey: true`, `keyLabel`, `keyHelpUrl`. The user enters the
  value in **Settings → API keys** (stored in their `localStorage` only). The
  orchestrator passes it to your `search()` as `ctx.apiKey`.
- API not CORS-enabled? Do **not** add a proxy workaround. Set `disabledByDefault:
  true`, explain "requires self-hosted proxy" in `transportNote`, and honor
  `ctx.proxyUrl` if the user set one. Ship no default proxy anywhere.

## Step 5 — Test, lint, document

*Why: the CI gate (lint + typecheck + tests + build) must stay green — deployment to
GitHub Pages is blocked unless it does.*

- Unit-test any parsing you added (`src/**/*.test.ts`, vitest).
- `npm run lint && npm run typecheck && npm test && npm run build`
- Add a row to the README's "bring your own API keys" table.
- Open the PR with the connector checklist ticked (`.github/PULL_REQUEST_TEMPLATE.md`).

Done — the status board, Settings screen, scorer, orchestrator, Deep Search and player
pick your connector up automatically. To verify in the UI: open `#/search`, start a
search, and watch your connector's state card go idle → searching → found.
