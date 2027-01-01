# Architecture

> **New to this repo?** This page is the technical reference. If you'd like the same
> picture explained in plain words — what a build tool is, why there's no server, and a
> step-by-step trace of one image through these exact files — read the
> [beginner's handbook](tutorial-for-beginners.md) first (Parts 0, 7 and 8), then come
> back here.

SnapTrack is a **static, client-only SPA** (Vite + React + TypeScript) deployed to
GitHub Pages. There is no server, no serverless function, and no database owned by the
app. Everything heavy happens in the browser:

- OCR → Tesseract.js WASM (lazy-loaded language packs, CDN-cached)
- MP3 conversion → Web Worker with a pure-client LAME encoder
- Audio fingerprinting → local FFT band fingerprints (no third-party fingerprint API)
- Persistence → `localStorage` (settings, keys with TTL cache) + IndexedDB (downloads,
  history)

## Module map

```
src/
├─ main.tsx                 # file:// guard, theme bootstrap, e2e bridge
├─ App.tsx                  # hash-routed shell, header, footer (version), a11y live region
├─ types.ts                 # Track / SourceResult / Connector contracts (single model, spec 7.2)
├─ connector.ts             # MusicSourceConnector interface + cachedSearch helper
├─ connectors/
│  ├─ index.ts              # REGISTRY: meta + lazy per-tier import map
│  ├─ tier1/                # musicbrainz, itunes, deezer(JSONP), lastfm, discogs, spotify
│  ├─ tier2/                # internetArchive, jamendo, soundcloud, youtube
│  └─ tier3/                # lyricsOvh, genius, wikipedia
├─ search/
│  ├─ orchestrator.ts       # tier sequencing, parallel-within-tier, statuses, history
│  ├─ scorer.ts             # shared 0-100 scoring (title/artist/duration/weight)
│  └─ queryRewriter.ts      # D1 variants + Tier-1 query normalization
├─ deep/
│  ├─ deepSearch.ts         # D1–D5 pipeline with stage reports
│  └─ d4Fingerprint.ts      # FFT band fingerprint, mic recorder, similarity
├─ ocr/
│  ├─ preprocess.ts         # canvas: upscale, grayscale, contrast stretch, Otsu, deskew
│  ├─ ocr.ts                # tesseract worker lifecycle, multi-language passes
│  └─ trackParser.ts        # lines → ExtractedTrack rows (numbering, durations, noise)
├─ player/
│  ├─ playerStore.ts        # queue/shuffle/repeat/speed/volume state
│  └─ engine.ts             # HTMLAudioElement sync + official YouTube embed bridge
├─ download/
│  ├─ mp3.worker.ts         # decode → render @44.1kHz → lame encode → frame validation
│  ├─ mp3Validate.ts        # MPEG frame-header probe (pure, unit-tested)
│  └─ downloadStore.ts      # tasks, cancel, IndexedDB shelf, save-as (FS Access API)
├─ stores/                  # extraction (a) / search (b) — player (c) and download (d)
│                           # live in their own folders; states never bleed into each other
├─ settings/                # theme, bitrate, per-connector keys (localStorage only)
├─ components/              # pages + shared UI (all colors via tokens)
├─ lib/                     # http (timeout/retry/JSONP), cache, log (redaction), idb, text, duration, toast
└─ theme/                   # tokens.css (light/dark) + app.css
```

## State separation (spec 7.2)

| Store | Owns | Location |
| --- | --- | --- |
| extraction | image, OCR passes, editable rows | `stores/extractionStore.ts` |
| search | connector statuses, merged `Track[]`, progress | `stores/searchStore.ts` |
| player | queue, now playing, volume/speed/repeat | `player/playerStore.ts` |
| download | conversion tasks, downloads shelf | `download/downloadStore.ts` |

All external results are normalized into one `Track` model:
`{ id, title, artist, album, durationSec, artworkUrl, sources[], bestSourceId,
confidence, streamUrl, downloadUrl|null }`.

## Search orchestration (spec 3.3)

1. **Tier 1** first (metadata/catalog). The best Tier-1 candidate **normalizes** the
   query (fix spelling, adopt catalog artist, drop noise words).
2. **Tier 2** next; if still below 80 → **Tier 3**. Tiers run *sequentially*; connectors
   *within* a tier run in parallel with per-connector 8 s timeouts, 2 retries with
   exponential backoff, and graceful failure (`degraded`/`error`/`rate_limited` never
   blocks the others). Identical queries hit the shared TTL cache (memory +
   `localStorage`).
3. The shared **scorer** (outside every connector) produces 0–100 per candidate:
   45 % title, 25 % artist, 20 % duration proximity, 10 % source reliability.
   ≥80 confirmed · 55–79 probable · <55 discarded.

## Deep Search (spec 6)

- **D1** query rewriting (edit-distance fixes, romanization, parenthetical/feature
  removal, dash-swap, reduced queries)
- **D2** fuzzy re-run of Tiers 1–2 with lowered threshold + lyric-hint matching +
  album/duration pairing bonus
- **D3** Tier-3 community pass; ≥2 independent consistent sources ⇒ probable
- **D4** local audio fingerprinting: mic (12 s) or uploaded clip → 64-band log-spaced
  FFT fingerprint → cosine similarity against candidates' authorized previews
  (threshold 0.82). Only D4 or **D5 user pick** can mark a match "confirmed".
- **D5** human-in-the-loop: top-3 candidates with preview buttons + shareable
  `#/tracks?share=…` link. Divergent matches are flagged
  "possible match — please verify", never silently substituted.

## Theme layer (spec 5)

`src/theme/tokens.css` defines the full token set twice (light + dark) with
`prefers-color-scheme` support; `main.tsx` applies `data-theme` from the persisted
choice. Components reference tokens only — no hard-coded colors anywhere. Both themes
are checked against WCAG AA for text and UI affordances.

## GitHub Pages constraints (spec 7.1/9.4)

- Hash routing (`#/results`, `#/downloads`) — deep links never 404.
- Relative `base` (`./`) so the same build serves a project site and a custom domain;
  override with `BASE_PATH=/snaptrack/ npm run build` if needed.
- `.nojekyll` committed; hashed asset filenames; `index.html` never cache-busted.
- Strict CSP `<meta>` allows only the HTTPS origins the shipped connectors use.
- Lean initial bundle: connector tiers, OCR, and the MP3 encoder load on demand
  (per-tier chunks + dynamic imports).
- `file://` opens get a friendly full-page error explaining static hosting is required.
