# SnapTrack

**Snap a picture of any tracklist — SnapTrack finds the music, plays it, and downloads it as MP3 where the law allows. 100% in your browser. No server. No database. No uploads.**

> Live demo: `https://<owner>.github.io/snaptrack/` *(replace with your GitHub Pages URL after enabling Pages — see [Setup](#setup))*

[![CI](https://github.com/<owner>/snaptrack/actions/workflows/ci.yml/badge.svg)](https://github.com/<owner>/snaptrack/actions/workflows/ci.yml)
[![Deploy](https://github.com/<owner>/snaptrack/actions/workflows/deploy.yml/badge.svg)](https://github.com/<owner>/snaptrack/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

| Light | Dark |
| --- | --- |
| ![Light theme](docs/screenshots/light.png) | ![Dark theme](docs/screenshots/dark.png) |

| Player & results | Per-source breakdown |
| --- | --- |
| ![Player](docs/screenshots/player.png) | ![Sources](docs/screenshots/sources.png) |

## New here? Start here

| If you want to… | Read | Time |
| --- | --- | --- |
| run this app and understand it, having **never built a web app before** | [docs/tutorial-for-beginners.md](docs/tutorial-for-beginners.md) — every tool installed, every command explained, a guided tour of the code, and how one image travels through it | ~2 h |
| see how the machine works inside | [docs/architecture.md](docs/architecture.md) | 15 min |
| add your own music source | [docs/adding-a-connector.md](docs/adding-a-connector.md) — 5 steps, one file | 30 min |
| improve OCR / parsing results | [docs/tuning-notes.md](docs/tuning-notes.md) | 10 min |
| know what's next, what's out of scope, and why | [docs/future-work.md](docs/future-work.md) — roadmap, trade-offs, open questions | 15 min |

## How it works

Upload (or snap / paste) an image containing track information — an album back cover, a
playlist screenshot, a poster, a social post, even a handwritten setlist. SnapTrack runs
OCR **in your browser** (Tesseract.js WASM, lazily loaded), shows an editable
confirmation table, then searches tiered public music APIs through a pluggable
connector architecture, plays what it finds via authorized streams or official embeds,
and — only where a source licenses it — converts/downloads MP3s entirely client-side.

```mermaid
flowchart LR
    U[Upload / paste / camera] --> P[Canvas preprocessing<br/>deskew · contrast · Otsu]
    P --> O[OCR — Tesseract.js WASM<br/>lazy language data]
    O --> T[Editable track table<br/>confidence per row]
    T --> OR[SearchOrchestrator]

    subgraph Tier1 [Tier 1 — catalog metadata]
        MB[MusicBrainz]
        IT[iTunes]
        DZ[Deezer JSONP]
        LF[Last.fm*]
        DC[Discogs*]
        SP[Spotify*]
    end
    subgraph Tier2 [Tier 2 — playable / legal downloads]
        IA[Internet Archive]
        JA[Jamendo*]
        SC[SoundCloud*]
        YT[YouTube embed*]
    end
    subgraph Tier3 [Tier 3 — identification & enrichment]
        LY[lyrics.ovh]
        GN[Genius*]
        WK[Wikipedia]
    end
    FP[Tier 4 — audio fingerprint<br/>mic / clip, local FFT]

    OR --> Tier1 -->|normalize query| Tier2 --> Tier3
    Tier3 -.->|still unresolved| FP
    OR --> S[Shared scorer<br/>title · artist · duration · source weight]
    S --> R[Results & player<br/>queue · shuffle · repeat · embed]
    R --> DL[Downloader<br/>Web Audio decode → lame MP3 worker<br/>MPEG frame validation]
    DL[(IndexedDB<br/>downloads shelf)]
    R --> C[Compliance links<br/>official / purchase pages]

    TH[Theme tokens CSS<br/>light + dark] -.-> U
    TH -.-> R
    TH -.-> DL
```

**Privacy by construction:** your images and your searches are processed **in YOUR
browser**. No upload server exists. API keys never leave your device (they live in your
`localStorage` and travel only to the API they belong to). The app ships with a strict
`Content-Security-Policy` and zero secrets in the repository or the bundle.

## Features

- **Image → tracklist** (spec-level details in `docs/architecture.md`)
  - JPG/PNG/WEBP/BMP/HEIC, max 15 MB, min 480×480; drag-and-drop, file picker,
    clipboard paste, mobile camera capture
  - Handles single-track and multi-track images: numbered lists, columns, tables
  - Multi-script support (Latin, Cyrillic, Arabic, CJK, Devanagari) with automatic
    re-OCR in the detected language; low-confidence passes get deskew + contrast + Otsu
  - Noise rejection (labels, barcodes, social handles, prices), missing fields become
    `UNKNOWN` rather than a silent guess
  - Editable confirmation table with per-row confidence (high/medium/low)
- **Separated, pluggable source architecture** — every connector is an isolated module
  behind one interface (`MusicSourceConnector`); the orchestrator knows nothing about
  concrete sources. Tier 1 metadata → Tier 2 playback → Tier 3 identification, tiers
  sequential / connectors parallel, 8 s timeouts, retries with backoff, graceful
  degradation, session + localStorage caching, and a **live connector status board**.
  Zero-config sources (MusicBrainz, iTunes, Deezer-via-JSONP, Internet Archive,
  lyrics.ovh, Wikipedia) work out of the box; keyed sources (Last.fm, Discogs, Spotify,
  Jamendo, YouTube, SoundCloud, Genius) read your key from Settings.
- **0–100 match confidence scoring** — normalized Levenshtein + token overlap + phonetic
  fallback, duration proximity, source reliability weight. ≥80 confirmed, 55–79 probable,
  below discarded. Scores shown per source.
- **Player** — dedicated area + persistent bar: play/pause, seek, prev/next, volume,
  speed, shuffle, repeat (off/one/all), queue from the tracklist, artwork, now-playing
  highlight, keeps playing across sections, official YouTube embed for embed-only tracks.
- **MP3 download, done right** — the button exists only when a connector returned a
  legitimately downloadable, DRM-free URL (free/legal libraries, artist-authorized
  pages). WAV/FLAC/OGG/M4A are decoded with Web Audio and encoded to MP3 (default
  320 kbps @ 44.1 kHz; 128/192/320 selectable) inside a **Web Worker** with chunked
  progress and cancellation; output is verified with an MPEG frame-header check. If a
  browser cannot decode the source, the original file is offered instead.
- **Compliance-first** — tracks that only exist on download-forbidden platforms show the
  official link / "Available on \<platform\>" deep links and purchase alternatives. No
  ripping, no DRM circumvention, ever.
- **Deep Search (the harder algorithm)** — D1 query rewriting (spelling, romanization,
  parenthetical/feature removal, dash-swap…) → D2 fuzzy re-search with lowered threshold
  and lyric-fragment matching → D3 community/multi-source consistency → D4 local audio
  fingerprinting (hum 12 s via mic or upload a clip; FFT band fingerprint compared
  against candidates' authorized previews) → D5 human-in-the-loop with top-3 candidates
  and a shareable search link. Stages report exactly what ran and what changed; only D4
  or your explicit pick can promote a match to "confirmed".
- **Light & dark themes** built on design tokens (WCAG AA on both), system-preference
  detection, persisted choice; **hash routing** so `#/results`, `#/downloads` survive
  reloads on GitHub Pages; keyboard accessible, ARIA-labelled player, live-region
  announcements; virtualized long tracklists; activity log with secret redaction.

## Setup

> Never used npm before? The [beginner's handbook](docs/tutorial-for-beginners.md)
> explains every command below (what `npm ci` does, what a dev server is, what should
> appear in your browser) and walks you through publishing to GitHub Pages step by
> step.

```bash
# clone or fork, then:
npm ci          # install exactly what CI uses
npm run dev     # http://localhost:3000 — hot reload
npm run build   # typecheck + production build into dist/
npm test        # unit tests (vitest)
npm run e2e     # end-to-end (Playwright, fully mocked)
npm run lint    # eslint
```

### Testing with a real screenshot (optional)

Beyond the mocked CI suite you can drive the real app — real Tesseract OCR,
real keyless APIs — with any tracklist image:

```bash
npm run dev &
node scripts/snaptrack_ocr_test.mjs my-screenshot.jpg /tmp/out     # extraction only
node scripts/snaptrack_search_test.mjs my-screenshot.jpg /tmp/out  # + live search & playback
```

Each writes the raw OCR lines, parsed rows, merged results and page screenshots
into the output folder. How the pipeline was tuned on a real music-app
screenshot (and what to watch out for when editing OCR/parser code) is recorded
in [docs/tuning-notes.md](docs/tuning-notes.md).

### One step to publish on GitHub Pages

1. In your fork's **Settings → Pages**, set *Source* to **"GitHub Actions"**. That's it —
   pushing to `main` runs `deploy.yml`, which lints, typechecks, tests, builds and
   publishes `dist/` via the official `upload-pages-artifact` / `deploy-pages` actions.
   The base path is relative (`./`), so the site works unchanged at
   `https://<owner>.github.io/<repo>/` **and** on custom domains. `.nojekyll` is
   committed, so underscored asset folders are served as-is.

### Optional: bring your own API keys

Keys are entered in **Settings → API keys** inside the app and stored only in your
browser's `localStorage`. Nothing is committed, bundled, or logged. No `.env` is used at
runtime.

| Connector | Needs | Where to get it (free) | Default |
| --- | --- | --- | --- |
| MusicBrainz | — | zero configuration | on |
| iTunes / Apple Music | — | zero configuration | on |
| Deezer | — | zero configuration (official JSONP) | on |
| Internet Archive | — | zero configuration | on |
| lyrics.ovh | — | zero configuration | on |
| Wikipedia | — | zero configuration | on |
| Last.fm | API key | last.fm/api/account/create | off until key added |
| Discogs | personal token | discogs.com/settings/developers | off until key added |
| Jamendo | Client ID | devportal.jamendo.com | off until key added |
| YouTube Data API v3 | API key | console.cloud.google.com | off until key added |
| Genius | access token | genius.com/api-clients | off until key added |
| Spotify | `ClientID:Secret` | developer.spotify.com/dashboard | off (opt-in) |
| SoundCloud | approved OAuth token | developers.soundcloud.com | off (opt-in) |

### Optional: self-hosted proxy

Every shipped connector is browser-callable (CORS or official JSONP) — **no proxy is
used, bundled, or required**. If you contribute a connector for an API that lacks CORS,
do not ship a proxy workaround: mark it `requires self-hosted proxy`, disable it by
default, and let users point it at their own proxy via Settings. Users must also add the
proxy origin to the CSP in `index.html`. See `docs/adding-a-connector.md`.

## Adding a connector (≤5 steps)

See [docs/adding-a-connector.md](docs/adding-a-connector.md). Short version:
create one file, implement one interface, register it in `src/connectors/index.ts`
(meta + import), optionally declare a key label — done. No orchestrator changes, no
changes to other connectors.

## Legal / usage notice

SnapTrack only plays audio from authorized methods (official embeds or public stream
URLs from sources that permit it) and only enables downloading for sources that
explicitly license downloads (e.g. Internet Archive public-domain/CC items, Jamendo's
`audiodownload` for Creative Commons tracks). The app does **not** rip or bypass
DRM-protected or paywalled content, does not scrape, and respects each platform's terms.
You are responsible for using SnapTrack in accordance with each source's terms and your
local copyright law.

## Repository

```
├─ index.html                  # app entry with strict CSP
├─ .nojekyll                   # bypass Jekyll on Pages
├─ .github/workflows/ci.yml    # lint + typecheck + unit + e2e + build
├─ .github/workflows/deploy.yml# Pages deployment (gated by the same checks)
├─ .github/workflows/release.yml # tag → zipped static site as release asset
├─ docs/                       # tutorial for beginners, architecture, connector guide,
│                              # future work & discussions, OCR tuning notes, screenshots
├─ src/                        # all app source (see docs/architecture.md)
└─ e2e/                        # Playwright end-to-end suite (fully mocked)
```

Releases: push a tag `v1.2.3` → CI attaches `snaptrack-site.zip` to the GitHub release.
The footer shows the app version + short commit SHA on every page.

## Credits & third-party licenses

- [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0) — OCR WASM engine,
  language data from `@tesseract.js-data` (Apache-2.0)
- [@breezystack/lamejs](https://github.com/breezystack/lamejs) (LGPL-2.1, patched ESM
  build of lamejs) — MP3 encoding in the worker
- React, Zustand, Vite, Vitest, Playwright — MIT
- Icons: hand-drawn inline SVG in this repo (no third-party icon/fonts assets shipped)
