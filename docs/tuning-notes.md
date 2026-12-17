# OCR & parser tuning notes (from a real sample)

This document records the empirical tuning of the extraction pipeline against a
real 1080x2408 phone screenshot of a dark-mode music app
(`j0015.jpg` — handwritten-style font, cover thumbnails, play buttons,
Turkish/Icelandic diacritics, a truncated title). Use it as the reference when
changing anything in `src/ocr/` or `src/search/queryRewriter.ts`.

## 1. Baseline failure and the scaling fix

The original `toCanvas` computed `scale = min(1, maxSide/maxDim, 2.5/maxDim)`,
which for any image larger than ~640 px evaluates to ~0.001 — a ~1x2 px canvas.
Tesseract returned **0 lines** and the UI showed "No tracks were recognized".

The fixed `toCanvas` scales towards a **short-side target of 1350 px**
(upscale 1.25x for a 1080-wide screenshot), capped by a 3100 px long side:

| Variant (1080x2408 source) | Lines | GT token recall | Recognition time |
| --- | --- | --- | --- |
| 1.0x | few | ~40% | 1.5 s |
| **1.3–1.5x** | 23–25 | **25/27** | 2.0–2.4 s |
| 1.8x | 24 | 25/27 | 2.1 s |
| grayscale / inverted | 23 | 22/27 | 1.0–1.6 s |

Conclusions: colour pixels help (do **not** pre-grayscale), Tesseract handles
dark mode polarity itself (no inversion needed), PSM 3 (default) beats 4/6/11
for list screenshots, and 1.3x–1.5x is the sweet spot.

## 2. What Tesseract actually emits for a music-app list

```
\ I Hope to Ze Around 3 ®          ← thumbnail junk "\", E-badge "3", play button "®"
alperbnen + 3:46                    ← artist line: "+" for "·", ö→b
i2thoN + 1:03 O)
Truly
Cigarettes After Sex + 4:03 ®
EE Moonlight on the River ®         ← bright cover art OCRs as extra letters
24 Mac DeMarco - 7:02               ← cover junk "24" looks like a track number
= Soulmate x Amélie x Interstellar x Pass... ®
Dr. Dog * 3:54                      ← ":" often becomes "." or "*"
```

Parser counter-measures (all unit-tested in `src/ocr/trackParser.test.ts`):

- **Word-gap segmentation** — split lines at gaps > 1.6× the median word width
  and keep the wordiest segment; duration-only side segments are re-attached.
- **Leading-junk zone** — when most wordy lines start beyond 15% of the width
  (screenshot list layout), words ending before the text column are dropped.
- **Edge-token cleanup** — stray single-char tokens (`3`, `®`, `O,`), pure-symbol
  tokens (`=`, `-_`) and button glyphs (`oO)`, `B@`) are stripped from both
  edges; digits are kept after abbreviations (`Symphony Vol. 2`).
- **Artist · duration sub-line merge** — the "Title" / "Artist · 3:46" pattern is
  merged when the next line *overlaps* the title line vertically
  (`delta(y0) ≤ lineHeight` — real tesseract bboxes overlap) and carries a
  duration; the row inherits the duration. Dense album-back lists (non-overlapping
  rows) are never merged.
- **`m:ss` often OCRs as `m.ss`** — `parseDuration` accepts exactly-two-decimal
  dot forms (`4.03` → 243 s).
- **Track numbers** — with separator (`1.`) always accepted; bare (`01`) only
  when several lines are numbered, so cover junk ("24") is not a track number.
- **Low-confidence junk** — <40% confidence 1–2-token lines ("SES Hee") dropped.
- **Noise filter** (`lib/text.ts`) — battery `%`, clock `am/pm`, carrier tokens,
  app chrome ("Search music", "For you"), pure-symbol lines. The copyright rule
  only fires for **leading** ©/℗/® (trailing ones are play buttons), and the
  pure-symbol rule is Unicode-aware so Cyrillic/CJK titles survive.

## 3. Query rewriting (D1) additions found necessary

- **Accent-folded variants** — OCR loses diacritics (`Ólafur` → `Olafur`,
  `alperönen` → `alperbnen`); a NFKD-folded query variant recovers matches.
  The dedupe key is exact-lowercase (not normalized) so the folded variant
  survives.
- **Trailing ellipsis** — UI-truncated titles (`… Pass...`) never query the dots.
  (The sample's `Soulmate x Amélie x Interstellar x Pass...` resolved to the
  real catalog title *Passacaglia (Edit)* via iTunes.)

## 4. End-to-end result on the sample

- Extraction: **9/9 tracks, 9/9 artists, 9/9 durations in ~3.1 s** (single eng
  pass, no enhancement pass needed).
- Search (live keyless APIs): **8/9 confirmed at 93–99%** via iTunes + MusicBrainz
  with authorized preview streams; the OCR-mangled track 1 (`Ze Around` /
  `alperbnen`) is honestly reported as "not found yet" with the Deep Search
  escalation offered — correct behaviour, not a false positive.
- Connector board degrades gracefully: unreachable APIs (rate-limit / blocked
  networks) show `degraded — API unreachable`, key-required sources show
  `Needs a key — add it in Settings`.

## 5. Test tooling

`scripts/snaptrack_ocr_test.mjs` and `scripts/snaptrack_search_test.mjs` drive
the real UI with Playwright against any image:

```bash
npm run dev &
node scripts/snaptrack_ocr_test.mjs /path/to/screenshot.jpg /tmp/out
node scripts/snaptrack_search_test.mjs /path/to/screenshot.jpg /tmp/out
```

They dump raw OCR lines + parsed rows (`dump.json`), the merged search state
(`search.json`) and page screenshots — use them to validate OCR/parser changes
before touching the algorithm again.
