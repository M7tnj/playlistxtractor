# Contributing to SnapTrack

Thanks for improving SnapTrack! The single most valuable contribution is a new
**connector** — and the architecture is built so that adding one touches almost nothing.

> **First time contributing to an open-source project?** Welcome. Recommended path:
> ① read the [beginner's handbook](docs/tutorial-for-beginners.md) (Part 9 has three
> graded starter exercises), ② pick something from the
> [future-work roadmap](docs/future-work.md) — its low-effort rows are ideal first
> PRs — ③ follow the steps below. Small, tested changes beat big, risky ones.

## Ground rules

- Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`).
- CI must be green: `npm run lint && npm run typecheck && npm test && npm run build`.
- **Connector isolation is enforced by review:** a connector may import only
  `../../connector`, `../../types` and `../../lib/*` — never another connector, never
  the orchestrator.
- No secrets, ever: no keys in code, config, logs, or fixtures. Keys come from the
  visitor's Settings screen at runtime.
- No scraping of DRM-protected/paywalled content; respect robots.txt and each API's
  terms. Legal-download capability (`downloadUrl`) only for sources that explicitly
  permit it.
- All third-party assets must be license-audited and credited in the README.
- Sanitize external strings before rendering; React escapes by default — keep it that
  way (no `dangerouslySetInnerHTML`).

## Adding a connector in 5 steps

1. **Create the module** — `src/connectors/tier<N>/<id>.ts` (N = 1, 2, or 3) exporting
   `export const connector: MusicSourceConnector = { ... }` with a unique `id`, `label`,
   `tier`, `homepage`, `capabilities`, `corsEnabled`, `requiresKey` and
   `keyLabel`/`keyHelpUrl` when a key is needed.
2. **Implement `search(q, ctx)`** — return `SourceResult[]` normalized fields
   (`title`, `artist`, `durationSec`, `streamUrl`/`downloadUrl`/`pageUrl`, …).
   Wrap the call in `cachedSearch(connector, q, ttl, …)` so identical queries hit the
   shared TTL cache. Respect `ctx.signal` for cancellation.
3. **Implement `isAvailable()`** — a cheap probe that never throws.
4. **Register** — add one meta entry to `CONNECTOR_META` and one lazy import to
   `TIER_IMPORTS` in `src/connectors/index.ts`.
5. **Test & document** — unit-test any parsing logic you added, run
   `npm run lint && npm run typecheck && npm test && npm run build`, and note the
   connector in the README table (key needed? default on/off? CORS or JSONP?).

That's the whole contract — no orchestrator changes, no changes to other connectors.

### CORS policy for connectors

- CORS-enabled API → ship it, `corsEnabled: true`.
- No CORS but official JSONP → allowed (see `tier1/deezer.ts`), `corsEnabled: false`,
  `transportNote: 'JSONP (official) — no proxy needed'`.
- Neither → **do not** ship a proxy workaround. Set `disabledByDefault: true`, document
  "requires self-hosted proxy", and let users point at their own proxy via
  `ctx.proxyUrl`.

## Dev environment

```bash
npm ci
npm run dev        # http://localhost:3000
npm test           # vitest
npm run e2e        # Playwright (mocked, no network needed)
```

The e2e suite uses Playwright route mocks and a documented test-only seed hook
(`#/tracks?e2e=1` → `window.__snaptrackSeed/__snaptrackInject`), so it runs offline.

## PR checklist

- [ ] Conventional Commit title
- [ ] `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` all green
- [ ] New connector? imports only `connector`/`types`/`lib`; registered in
      `src/connectors/index.ts`; meta entry matches implementation; README table row added
- [ ] No secrets, no scraped/proprietary content, no new runtime env vars
- [ ] Works in **both** themes (tokens only — no hard-coded colors)
- [ ] Keyboard accessible + ARIA labels on anything user-facing
- [ ] Screenshots attached for UI changes (light **and** dark)

## Reporting bugs

Open an issue with: the image (or a synthetic replica), the connector board screenshot
(`#/search`), and the activity log (`bug icon` in the header — keys are redacted).
