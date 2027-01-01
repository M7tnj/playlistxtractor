# SnapTrack — the beginner's handbook

**Who this is for:** you have never (or barely) built a web app, and you want to run,
understand, and change SnapTrack. No prior knowledge of build tools, OCR, or music
APIs is assumed — every term is explained the first time it appears.

**What you will learn, in order:**

| Part | You will be able to… | Time |
| --- | --- | --- |
| 0 | Explain what SnapTrack does, in one breath | 2 min |
| 1 | Install the tools (Node.js, npm, an editor) | 15 min |
| 2 | Get the code onto your computer | 5 min |
| 3 | Run it on your own machine | 5 min |
| 4 | Use the app end-to-end with a real image | 10 min |
| 5 | Publish your own copy on GitHub Pages | 10 min |
| 6 | Find your way around the codebase | 20 min |
| 7 | Follow one image through the app, file by file | 15 min |
| 8 | Understand the hard parts (OCR, scoring, MP3) | 20 min |
| 9 | Make your first change — three graded exercises | 30 min |
| 10–12 | Troubleshoot, look up jargon, know what to read next | as needed |

Everything here is also true for the deployed site on GitHub Pages — Parts 1–3 are only
needed if you want to run or change the code yourself.

---

## Part 0 — The big picture in plain words

Imagine a very fast librarian who cannot see. You hand them a *photo* of a CD back
cover. Three things happen:

1. **Reading (OCR).** A "text-from-pictures" engine reads the photo and types out what
   it sees: `1. Song Title 3:45` and so on. You correct any typos in a table.
2. **Searching.** SnapTrack takes each row and politely asks a series of public music
   databases — "do you know a song called *Song Title*, about 3 minutes 45 seconds
   long?" — and scores every answer from 0 to 100.
3. **Playing & downloading.** Good answers become playable tracks. If a database says
   "this song is free/legal to download", SnapTrack converts it to MP3 *inside your
   browser* and saves it.

The twist: **there is no server**. All three steps happen in *your* browser tab. Your
photo never leaves your device; your API keys live only in your browser's storage. That
single constraint explains almost every design decision in this repo (see
[architecture.md](architecture.md) for the grown-up version).

---

## Part 1 — Install the tools

You need two programs and one editor.

### 1.1 Node.js and npm (the engine and the package manager)

**Node.js** is a program that runs JavaScript *outside* the browser. We never ship it
to users — we need it because our build tools are JavaScript programs.

**npm** ("Node Package Manager") comes *with* Node.js automatically. It downloads
libraries (React, the MP3 encoder, the test runner…) from the public npm registry and
manages the `node_modules/` folder for you.

- Windows / macOS: download the **LTS** installer from <https://nodejs.org> and click
  through it. Version **20 or newer** is recommended.
- Linux (Debian/Ubuntu): `sudo apt install nodejs npm`, or use
  [nvm](https://github.com/nvm-sh/nvm) for easy version switching.

Open a terminal (Windows: *PowerShell*; macOS: *Terminal*; Linux: any) and check:

```bash
node -v    # should print v20.x or higher
npm -v     # should print 10.x or higher
```

> **Why not Python / a LAMP stack?** SnapTrack is a *static* app: the final product is
> just HTML/CSS/JS files. Node is only the *workshop* that stitches those files
> together.

### 1.2 Git (version control)

Git keeps history of every change and lets you copy the project from GitHub.

- Windows: <https://git-scm.com/download/windows> (adds `git` to PowerShell).
- macOS: `xcode-select --install`, or `brew install git`.
- Linux: `sudo apt install git`.

Check: `git --version`.

### 1.3 An editor

Any text editor works, but **VS Code** (<https://code.visualstudio.com>) is free, and
its TypeScript integration will underline mistakes while you type. Optional but
worthwhile extensions: *ESLint*, *Prettier*.

---

## Part 2 — Get the code onto your computer

Two options:

**Option A — you have a GitHub account (recommended, needed for Part 5):**

1. Fork the repo: click **Fork** on the SnapTrack GitHub page. A *fork* is your own
   copy of the project under your account.
2. In a terminal, choose (or create) a folder where projects live, then:

```bash
git clone https://github.com/YOUR-USERNAME/snaptrack.git
cd snaptrack
```

**Option B — no GitHub account:** download and unzip the release zip, then `cd` into
the unzipped folder. You can still do Parts 1, 3, 4, 6–12; only Part 5 (publishing)
needs GitHub.

---

## Part 3 — Run it on your machine

Three commands, run from inside the `snaptrack` folder:

```bash
npm ci        # ① download every library listed in package-lock.json
npm run dev   # ② start the dev server
```

① **`npm ci`** installs the *exact* versions the project was tested with (the plain
`npm install` would allow newer compatible ones). First run downloads a few hundred MB
into `node_modules/` — that's normal, one-time, and never uploaded anywhere.

② **`npm run dev`** starts a tiny local web server (it *is* allowed to have a dev
server — the "no server" rule applies to the published app). When it prints
`Local: http://localhost:3000`, open that address in your browser. Editing any file
under `src/` makes the page reload instantly ("hot reload").

Other commands you will meet:

| Command | What it does |
| --- | --- |
| `npm run typecheck` | TypeScript checks your code for mistakes *before* the browser runs it |
| `npm run lint` | ESLint flags suspicious patterns (unused variables, etc.) |
| `npm test` | runs the fast unit tests (Vitest) |
| `npm run e2e` | runs browser end-to-end tests (Playwright, fully mocked — no network) |
| `npm run build` | produces the final static site in `dist/` |

---

## Part 4 — Use the app end-to-end

1. Find or make a **tracklist image**. Good candidates: an album back cover, a
   playlist screenshot, a festival poster, a handwritten setlist. Needs ≥ 480×480 px,
   under 15 MB.
2. On the **Upload** page: drag the image in, click to pick a file, paste with
   Ctrl/Cmd-V, or use the camera button on a phone.
3. Watch the OCR progress. If the first pass looks bad, SnapTrack automatically retries
   with image cleanup (contrast, black-and-white, straightening).
4. On the **Tracks** page: fix typos, delete noise rows, add missing ones. Rows show a
   confidence badge (high/medium/low) — trust the low ones less. Missing info becomes
   `UNKNOWN` rather than a wrong guess.
5. Press **Search**. The **Search board** (`#/search`) shows each source lighting up
   live: idle → searching → found / not found / error.
6. On **Results** (`#/results`): click ▶ to play (streams or official YouTube embeds),
   inspect per-source scores, press the **Deep Search** button on any stubborn track.
7. On tracks with a legal download, press **Download** — you'll see conversion progress
   (it runs in a background *worker thread*), then find the file on the **Downloads**
   page (`#/downloads`). It survives page reloads (stored in IndexedDB).
8. Optional: **Settings** → paste free API keys (Last.fm, Discogs, Jamendo, YouTube…) to
   switch on extra sources. Keys are stored only in *your* browser.

---

## Part 5 — Publish your own copy on GitHub Pages

GitHub Pages hosts static files for free at `https://YOUR-USERNAME.github.io/snaptrack/`.

1. Complete Part 2 Option A (you have a fork).
2. On your fork's GitHub page: **Settings → Pages → Build and deployment → Source**,
   choose **GitHub Actions**. This is the *only* manual step.
3. Push anything to `main` (or click **Run workflow** on the *Deploy* action) —
   `.github/workflows/deploy.yml` now lints, typechecks, tests, builds, and uploads
   `dist/`. Wait ~2 minutes, hard-refresh (Ctrl/Cmd-Shift-R).
4. Every later `git push` redeploys automatically. The build uses a *relative* base
   path, so it works unchanged at `/snaptrack/`, a user-pages repo root, or a custom
   domain. Need a sub-path override? `BASE_PATH=/mydir/ npm run build`.

> **Deployment is gated:** the deploy workflow declares `needs: ci`, so a red CI run
> (failing tests/lint) can never reach the live site.

---

## Part 6 — A guided tour of the codebase

Read the folders in **this order** — it goes from "small and self-contained" to
"interesting".

| # | Path | In one sentence |
| --- | --- | --- |
| 1 | `src/theme/tokens.css` | all colors/sizes as CSS variables, defined twice (light & dark) |
| 2 | `src/lib/` | tiny helpers: `http.ts` (fetch with timeout/retry/JSONP), `text.ts` (fuzzy string matching), `duration.ts`, `cache.ts`, `idb.ts` (IndexedDB wrapper), `log.ts` |
| 3 | `src/types.ts` | the contracts: `TrackQuery`, `SourceResult`, `MusicSourceConnector`, `Track`, `ExtractedTrack` |
| 4 | `src/ocr/` | image → text: `preprocess.ts` (canvas cleanup), `ocr.ts` (Tesseract.js), `trackParser.ts` (text → track rows) |
| 5 | `src/connectors/` | one file per music database, grouped by tier |
| 6 | `src/search/` | `orchestrator.ts` (runs the tiers), `scorer.ts` (0–100 math), `queryRewriter.ts` (query variants) |
| 7 | `src/deep/` | the Deep Search D1–D5 pipeline for stubborn tracks |
| 8 | `src/player/` | `playerStore.ts` (queue/shuffle/repeat state) + `engine.ts` (audio element & YouTube embed) |
| 9 | `src/download/` | `mp3.worker.ts` (Web Audio → MP3 in a worker), `mp3Validate.ts`, `downloadStore.ts` |
| 10 | `src/components/` | every screen: `UploadPage`, `TracksPage`, `SearchBoardPage`, `ResultsPage`, `DownloadsPage`, `SettingsPage`, `PlayerBar` |
| 11 | `src/stores/`, `src/settings/` | Zustand stores: extraction / search / settings (localStorage) |
| 12 | `src/main.tsx`, `src/App.tsx` | bootstrap, `file://` guard, hash router, header/footer |
| 13 | `e2e/`, `src/**/*.test.ts` | the test suites |
| 14 | `.github/workflows/` | CI (checks) and deploy (Pages) automation |

**What is a "store"?** A plain-JS object that holds shared state (e.g. the current
queue) plus functions to change it. The Zustand library lets any component subscribe to
it — when the store changes, the component re-renders. There are four isolated stores
(extraction, search, player, download) so states never bleed into each other.

---

## Part 7 — Follow one image through the app

Trace with the repo open; every step names the exact file and function.

1. **Drop.** `UploadPage.tsx` accepts the file (drag/pick/paste/camera), validates size
   and real image type (magic bytes, not just the filename), and stores it via
   `stores/extractionStore.ts`.
2. **Clean.** `ocr/preprocess.ts`: `loadImage` → `toCanvas` (downscale to ≤1600 px) →
   `grayscale` → `contrastStretch` → `otsuBinarize`; a second, more aggressive pass
   (`enhance`, with `estimateSkew` + `rotateCanvas`) kicks in if the first OCR pass is
   poor.
3. **Read.** `ocr/ocr.ts` `ocrImage()` lazily downloads the Tesseract WASM engine and
   language data, runs passes (auto-detect → retry in the detected script), reporting
   progress to the UI. Output: lines of words with confidence values.
4. **Parse.** `ocr/trackParser.ts` `parseTracks(lines)` turns raw lines into
   `ExtractedTrack[]` rows: finds numbering (`1.`, `01 -`), splits "Artist – Title",
   parses durations to seconds, drops noise (prices, URLs, social handles), fills
   gaps with `UNKNOWN`. `bestLyricHint` keeps a lyric fragment for Deep Search later.
5. **You confirm.** `TracksPage.tsx` shows the editable table (virtualized when long).
   Your edits update the extraction store.
6. **Search.** Pressing Search calls `search/orchestrator.ts` `searchAll(list)`. For
   each row: `searchTrack()` → `runTier(1 …)` (Tier 1 metadata, connectors in
   parallel, 8 s timeouts, 2 retries), then `normalizeQuery()` repairs the query using
   the best Tier-1 hit, then Tier 2 (playable), then Tier 3 (identification hints) if
   needed. Every candidate from every source is scored by `search/scorer.ts`
   (title 45 %, artist 25 %, duration 20 %, source weight 10 %) and `mergeToTrack()`
   keeps the best ones on one `Track`.
7. **Status board.** Each connector's state (idle/searching/found/error/rate-limited +
   latency + count) flows into `stores/searchStore.ts`, rendered by
   `SearchBoardPage.tsx`.
8. **Results & player.** `ResultsPage.tsx` lists merged tracks with confidence badges.
   ▶ calls `player/playerStore.ts`; `player/engine.ts` plays a direct stream via an
   `<audio>` element, or loads the official YouTube iframe embed when that's the only
   authorized method. Queue, shuffle, repeat, speed and Media Session metadata are all
   handled here.
9. **Download (only when legal).** `download/downloadStore.ts` starts a task, fetches
   the DRM-free file, `mp3.worker.ts` decodes it with Web Audio, resamples to 44.1 kHz,
   encodes with LAME at your chosen bitrate (128/192/320, default 320), and
   `mp3Validate.ts` probes the first MPEG frames before anything is saved. The result
   lands in IndexedDB via `lib/idb.ts` and appears on `DownloadsPage.tsx`.
10. **Stubborn tracks → Deep Search.** `deep/deepSearch.ts` `runDeepSearch()` walks
    D1 (query variants) → D2 (fuzzy re-search, lower threshold) → D3 (community
    sources, ≥2 must agree) → D4 (local FFT fingerprint of your 10 s hum/clip vs
    authorized previews, similarity ≥ 0.82) → D5 (you pick from 3 candidates; a
    shareable `#/tracks?share=…` link encodes the query). Only D4 or your explicit
    pick may promote a match to "confirmed" — every stage reports what it did in the
    panel.

---

## Part 8 — How the hard parts work (the gentle version)

**OCR in the browser.** OCR = Optical Character Recognition. Tesseract.js is the
classic Tesseract engine compiled to **WebAssembly** (a binary format browsers run at
near-native speed). It's loaded *lazily*: the ~5 MB language file downloads only when
you actually upload an image, so the app starts instantly. The `preprocess.ts` canvas
tricks exist because OCR accuracy is *very* sensitive to contrast and skew: we
grayscale, stretch contrast, binarize with Otsu's threshold, and straighten text lines
before the engine sees them.

**The 0–100 score.** Think of it as four witnesses voting: *title similarity* (45 %),
*artist match* (25 %), *duration closeness* (20 %), and *how reliable this source is*
(10 %). String similarity uses Levenshtein edit distance plus word overlap, with a
sound-alike (phonetic) fallback for spelling variants. ≥ 80 → **confirmed**,
55–79 → **probable**, below → discarded. All of it lives in one shared `scorer.ts` —
connectors never score anything themselves, so no source can inflate its own marks.

**Tiers, not a free-for-all.** Sources are grouped: Tier 1 *catalogs* (metadata),
Tier 2 *playable/downloadable*, Tier 3 *community hints*. Tiers run in order because
Tier 1's clean metadata improves the query for later tiers; within a tier, connectors
run in parallel. One flaky API failing never blocks the others (graceful degradation),
and repeat queries are answered from a cache.

**The MP3 worker.** Encoding a 4-minute song is heavy math — doing it on the main
thread would freeze the UI. A **Web Worker** is a background thread. The worker
receives raw audio (from `decodeAudioData`), resamples to 44.1 kHz, encodes with LAME
(the MP3 encoder) in chunks, posts progress, and can be cancelled. Before saving,
`mp3Validate.ts` parses the first MPEG *frame headers* (sync word `0xFFE`, Layer III
bits, valid bitrate/samplerate) to prove the bytes really are MP3 — because "we
encoded it" is not the same as "it is a valid MP3".

**D4 fingerprinting without a server.** Commercial Shazam-style apps match against a
giant server-side database. SnapTrack can't have one (no server!), so D4 does a
*narrower* trick: it fingerprints *your* hum/clip (64 log-spaced FFT bands) and
compares it to the *already-found candidates'* own authorized previews. It answers
"which of these candidates sounds like what I heard?", not "what exists in the
world?" — that's why only D4/D5 can promote to *confirmed*.

---

## Part 9 — Make your first change (three graded exercises)

Always on a branch: `git switch -c my-first-change`, verify with
`npm run typecheck && npm test`, commit with a clear message.

**Exercise 1 — change a constant (easy).**
Open `src/search/scorer.ts`, find the confirm/probable thresholds (80 / 55), lower the
probable threshold to 60, run the app, and observe which "probable" matches change.
Revert. You just traced one of the app's most important knobs.

**Exercise 2 — teach the parser a new noise pattern (medium).**
Open `src/ocr/trackParser.ts`, find the noise filters (prices, URLs, social handles).
Add a pattern for lines starting with `℗` (the phonogram copyright sign). Add a test
case near the existing `trackParser.test.ts` cases, run `npm test`. Real parser
behavior is exercised by `scripts/snaptrack_ocr_test.mjs` against a real image.

**Exercise 3 — add a connector (the flagship task).**
Follow [adding-a-connector.md](adding-a-connector.md) — five steps, one new file, one
metadata line, one lazy import. Nothing else in the app needs to change; that's the
point of the architecture. Verify on `#/search` that your source's card appears and
moves idle → searching → found.

---

## Part 10 — Troubleshooting

| Symptom | Likely cause & fix |
| --- | --- |
| `npm: command not found` | Node.js not installed / terminal opened before install. Reinstall, reopen terminal. |
| `npm ci` fails with ECONNRESET | network hiccup; retry. Corporate proxy? Configure npm's `proxy` setting. |
| Port 3000 busy | `npm run dev -- --port 3001` |
| Page blank, console full of CSP errors | you're on a modified build; CSP in `index.html` only allows the shipped origins. Re-check your edits. |
| OCR result is gibberish | low-quality/low-res image, or non-default script — enable the right language in Settings → OCR languages; SnapTrack auto-retries with cleanup. |
| Search says every source errored | you may be offline, behind a firewall, or rate-limited; the status board shows which and why. |
| 404 after deploy | Pages source not set to *GitHub Actions*, or you opened `/results` directly — use `#/results` (hash routing). |
| Download button never appears | it only appears for sources that explicitly permit downloads (e.g. Internet Archive, Jamendo CC). See the legal notice in the README. |

## Part 11 — Glossary

- **OCR** — converting pictures of text into actual text.
- **WASM (WebAssembly)** — a compact binary instruction format browsers execute at
  near-native speed; how heavy engines like Tesseract run here.
- **Web Worker** — a background thread; keeps encoding off the UI thread.
- **CORS** — a browser rule: a page may only call another site's API if that site
  allows it. This is why some music APIs need a (self-hosted) proxy, and why the
  shipped connectors are all CORS-friendly.
- **JSONP** — an old trick (script tags instead of XHR) used for the Deezer API.
- **CSP (Content-Security-Policy)** — a meta tag telling the browser exactly which
  origins the app may contact; a defense-in-depth measure.
- **localStorage / IndexedDB** — small / large browser databases; settings and keys go
  to localStorage, downloads and history to IndexedDB.
- **Hash routing** — navigation after `#` (`#/results`). The server always serves the
  same `index.html`, so deep links never 404 on static hosting.
- **API key / token** — a personal string identifying you to an API; entered by *you*
  in Settings, stored only in your browser.
- **kbps** — kilobits per second; MP3 quality/size dial (320 = highest, 128 = smallest).
- **Embed** — playing content with the platform's own official player (e.g. the
  YouTube iframe), the ToS-safe way to stream.

## Part 12 — Where to go next

- [architecture.md](architecture.md) — the full technical map (module diagram, state
  separation, orchestration rules).
- [adding-a-connector.md](adding-a-connector.md) — extend the app with a new music
  source in ≤ 5 steps.
- [future-work.md](future-work.md) — the roadmap, open questions, and the reasoning
  behind deliberate limitations (a good read before proposing changes).
- [tuning-notes.md](tuning-notes.md) — how OCR/parser thresholds were tuned on a real
  screenshot, with before/after evidence.
