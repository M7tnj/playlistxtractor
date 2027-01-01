# Future work, open questions & design discussions

This document is the conversation-starter the README deliberately is not: what we
**might** build next, what we **decided not to** build and why, and which questions are
genuinely **open**. Read it before proposing changes — several issue templates link
here.

Status legend: **✅ shipped** · **🧭 planned / discussed** · **⛔ deliberately out of
scope (with reasoning)**.

## 1. Roadmap at a glance

| Idea | Value | Effort | Risk / trade-off | Status |
| --- | --- | --- | --- | --- |
| WebGPU/ML OCR pass (e.g. ONNX text recognition) | reads stylized/handwritten lists Tesseract misses | high | +model download MBs, GPU variance | 🧭 discussed |
| Chromaprint→WASM + AcoustID lookup | "real" fingerprint vs public DB | medium | needs API key + audio upload (privacy) | 🧭 discussed |
| PWA offline shell (installable app) | app opens with zero network | low | cache strategy + CSP interplay | 🧭 planned |
| i18n (UI translations) | broader audience | low | string extraction churn | 🧭 planned |
| Playlist export (M3U / copy-to-clipboard) | hand results to other players | low | none | 🧭 planned |
| Batch upload (multi-image queue) | digitize a stack of CD booklets | medium | orchestrator pacing, rate limits | 🧭 discussed |
| Bandcamp connector via MusicBrainz relations | big indie catalog, embed-playable | low | URL coverage varies | 🧭 discussed |
| Community proxy contract (opt-in, self-hosted) | unlocks non-CORS APIs for power users | medium | must never ship a default proxy | 🧭 discussed |
| Shared result-cache export | teams/friends avoid duplicate searches | low | privacy (queries are personal) | 🧭 discussed |
| Screen-reader & keyboard audit (WCAG AAA pass) | better a11y | low | review effort | 🧭 planned |

## 2. Recognition quality — the discussion

**Where we are:** Tesseract.js with a three-pass strategy (raw → cleanup → deskew +
Otsu), script auto-detection, and parser thresholds tuned on a real screenshot
([tuning-notes.md](tuning-notes.md)). Unit-tested parser, honest `UNKNOWN` fields.

**Option A — more image math.** Adaptive thresholding per block, super-resolution
upscale, column segmentation for two-column booklets. Cheap to add, no new
dependencies, but diminishing returns on photographs (glare, perspective).

**Option B — an ML recognizer.** Run a small ONNX text-recognition model via
`onnxruntime-web` (optionally WebGPU). Detects stylized typography far better.
Costs: a multi-MB model download per session, GPU/device variance to test, and a
fallback path for WebGPU-less browsers. **Suggested approach:** keep Tesseract as the
always-works baseline, try the ML pass only when Tesseract's confidence is low, and
cache the model in IndexedDB. That preserves the <3 s preview budget for good images
while rescuing bad ones.

**Handwriting** is its own project: a general handwriting model is heavy and
error-prone; a better first step is better *editing* UX (fast row correction) — which
already exists — plus D5 human confirmation. Genuinely hard; parked.

## 3. Fingerprinting v2 — the discussion

D4 today fingerprints your 10-second clip/hum locally and compares it **only against
candidates SnapTrack already found** (64 log-spaced FFT bands, cosine similarity
≥ 0.82). It answers "which candidate sounds like what I heard?" — not "what is this
recording?" That limitation is a *design*, not an oversight: a Shazam-style lookup
requires a server-side reference database of millions of tracks, which contradicts the
no-backend constraint.

**The pragmatic upgrade** is compiling [chromaprint](https://acoustid.org/) (the
AcoustID fingerprinter) to WASM and calling the AcoustID HTTP API with a user-supplied
key. This keeps compute local but sends audio-derived fingerprints (not the audio
itself) to a third party, and needs a key + privacy disclosure in Settings. The
plumbing already fits: it would slot in as a new D4 backend behind the same stage
report UI, remaining disabled until a key is entered — same pattern as keyed
connectors. **Open question:** do we accept the third-party call, or keep D4 strictly
local forever? See §7.

## 4. Connectors — the discussion

The shipped set covers the spec (Tier 1 catalog, Tier 2 playback, Tier 3 hints) with
every connector browser-callable (CORS or official JSONP). Ideas on the table:

- **Bandcamp via MusicBrainz relations** — MusicBrainz often carries `bandcamp.com`
  URL relations; a Tier-2 connector could embed the Bandcamp player for those. Low
  effort, but coverage depends on editor-entered relations.
- **Community proxy contract.** Some APIs (e.g. Musixmatch, non-CORS) can never be
  called from a browser directly. The spec (and this repo's promise) forbids shipping
  a proxy. A middle path: document a *proxy contract* (exact URL shapes, auth
  passthrough, rate-limit headers) so anyone can run their own, and add a Settings
  field for its origin + a CSP note. The connector-guide already shows where
  `ctx.proxyUrl` plugs in. **Rule that stays:** disabled by default, never bundled.
- **More Tier-3 sources** (Reddit search JSON, Discogs forums) for the D3
  "two independent sources agree" rule. Cheap wins for stubborn-track identification.

## 5. UX & platform

- **PWA.** A web manifest + service worker would make SnapTrack installable and let
  the shell open offline. Tension points: service-worker caching must never cache
  API responses (stale results), and the strict CSP needs reviewing. Worth doing
  carefully, small steps: manifest first, offline shell second.
- **i18n.** UI strings are currently English literals. Extraction into a `locales/`
  module is mechanical; RTL layout needs a pass. OCR side already supports many
  scripts.
- **Playlist export** (M3U/CSV/clipboard) is pure function work on the existing
  `Track[]` model — an easy first contribution.
- **Batch mode** (queue of images) mostly touches the extraction store and orchestrator
  pacing (be nice to rate limits: serialize Tier-1 bursts or use the per-connector
  concurrency limits already in `lib/http.ts`).

## 6. Engineering hygiene

- **E2E on real network** (optional job): current Playwright suite is fully mocked so
  CI is hermetic; a scheduled "smoke" job hitting real keyless APIs would catch API
  drift early. Trade-off: flaky CI vs. real-world insurance — run it *scheduled*,
  not per-PR.
- **Performance budget in CI:** bundle-size + Lighthouse CI check on the built `dist/`.
  Current main bundle is ~59 kB gzip; lazy chunks per tier/OCR/worker are already
  split by design.
- **IndexedDB migrations:** the download shelf should version its schema before v1.2
  adds fields (pattern exists in `lib/idb.ts`; add a versioned `upgrade` hook).
- **Dependency freshness:** Dependabot/Renovate with the existing green-CI gate is the
  cheapest long-term win.

## 7. Legal & ethical notes (the standing discussion)

SnapTrack's stance, and why: play only via authorized streams/official embeds;
download only where a source explicitly licenses it (Internet Archive public-domain/CC
items, Jamendo CC `audiodownload`); no DRM circumvention, no scraping, no bundled
proxies; keys stay user-owned. Jurisdictions differ on private copying — the app keeps
the compliance decision *at the source level* and documents it, rather than trying to
encode the law of 200 countries. Anything that weakens this stance (auto-ripping
embeds, YouTube stream extraction, key-sharing) is **⛔ out of scope** and PRs will be
rejected on principle, not just on code quality.

## 8. Open questions — tell us what you think

1. **D4 privacy:** accept a third-party fingerprint lookup with explicit consent, or
   keep recognition 100 % local? (§3)
2. **OCR model size:** is a one-time 10–15 MB ML model download acceptable for
   materially better reading of stylized covers? (§2)
3. **Caching:** should extracted tracklists (never images) be exportable/importable as
   JSON so users can share *their own* search prep? (§1)
4. **Batch pacing:** when 20 images are queued, do we optimize for total time (all
   tiers in parallel bursts) or for politeness (strict serial)? (§5)

Comment on the issue tracker — the roadmap above is a proposal, not a promise.
