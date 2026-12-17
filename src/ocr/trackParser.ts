/**
 * Turn OCR lines into structured track rows (spec 2.2-2.4).
 * Handles single-track and multi-track images, numbered lists, columns,
 * durations in several formats, artist/title splits, and noise filtering.
 *
 * Tuned against real music-app screenshots (see docs/tuning-notes.md):
 *  - cover thumbnails / play buttons OCR as stray tokens — dropped by
 *    word-gap segmentation and edge-token cleanup;
 *  - the "Title" + "Artist · 3:46" two-line list pattern is merged by
 *    vertical adjacency;
 *  - durations often OCR as "4.03" (dot) and separators as "-", "*", "+",
 *    "«", "·";
 *  - UI chrome ("Search music", "For you", battery %) is filtered.
 */
import type { ExtractedTrack } from '../types';
import type { OcrLine, OcrWord } from './ocr';
import { detectScript, looksLikeNoise } from '../lib/text';
import { parseDuration } from '../lib/duration';

const DURATION_TAIL =
  /\(?(\d{1,2}:\d{2}(?::\d{2})?|\d{1,2}\.\d{2}|\d+\s*(?:m|min|mins|minutes)\s*(?:\d+\s*(?:s|sec|secs|seconds))?|\d+\s*(?:s|sec|secs|seconds))\)?\s*$/i;
const NUMBER_PREFIX_SEP = /^(?:track\s*)?(\d{1,2})\s*[.):-]\s+(.+)$/i;
const NUMBER_PREFIX_BARE = /^(?:track\s*)?(\d{1,2})\s+(.+)$/i;
const DASH_SPLIT = /^(.{1,60}?)\s+[-–—:|·•+]\s+(.{1,80})$/;
const BY_SPLIT = /^(.{2,80}?)\s+by\s+(.{2,60})$/i;
const QUOTED = /^[“"'](.+?)[”"']\s*[-–—:]?\s*(.*)$/;

/** Symbols we may strip from line edges. Quotes/?/!/… are kept. */
const EDGE_SYMBOLS = /[.,;:*+«»®©·•|_[({<\s-)\\\]}>–—]/g;
/** Trailing OCR tokens that are actually a play button or badge glyph. */
const BUTTON_TOKEN = /^[oO0@bB@]{1,2}[)\]}>.,;:*+«»\s]+$/;
const ABBREV_BEFORE_DIGIT = /\b(?:vol|no|pt|part|ch|ep|cd|side|disc|disk)\.?$/i;

let seq = 0;
const uid = () => `ex_${Date.now().toString(36)}_${(seq++).toString(36)}`;

function bucketConf(ocrConf: number, structure: boolean): 'high' | 'medium' | 'low' {
  const base = ocrConf >= 82 ? 3 : ocrConf >= 60 ? 2 : 1;
  const withStructure = base + (structure ? 1 : 0);
  if (withStructure >= 3) return 'high';
  if (withStructure === 2) return 'medium';
  return 'low';
}

/** Median of numbers (used for word-gap thresholds). */
function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/**
 * Split an OCR line at large horizontal word gaps (thumbnails, buttons,
 * columns OCR'd into one line) and keep the wordiest segment. Duration-only
 * side segments are re-attached so "01 Song A ......... 3:45" keeps its time.
 * With a leading-junk zone (screenshots with cover thumbnails), words that
 * end before the text column are dropped positionally.
 */
function keepMainSegment(line: OcrLine, zoneX = 0): OcrLine {
  const words = line.words;
  if (!words || words.length < 3) return line;
  const sorted = [...words].sort((a, b) => a.x0 - b.x0);
  const wordy = (w: OcrWord) => w.text.length >= 3 && (w.text.match(/[A-Za-zÀ-ž]/g)?.length ?? 0) >= 2;
  if (zoneX > 0) {
    while (sorted.length > 1 && sorted[0].x1 < zoneX + 20 && sorted.slice(1).some(wordy)) {
      sorted.shift();
    }
  }
  if (sorted.length < 3) {
    const text = sorted.map((w) => w.text).join(' ');
    return text === line.text ? line : { ...line, text };
  }
  const widths = sorted.map((w) => Math.max(1, w.x1 - w.x0));
  const gapThreshold = Math.max(20, 1.6 * median(widths));
  const segments: OcrWord[][] = [];
  let current: OcrWord[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    if (sorted[i].x0 - prev.x1 > gapThreshold) {
      segments.push(current);
      current = [sorted[i]];
    } else {
      current.push(sorted[i]);
    }
  }
  segments.push(current);
  if (segments.length === 1) return line;

  const alphaCount = (ws: OcrWord[]) =>
    ws.reduce((a, w) => a + (w.text.match(/[A-Za-zÀ-ž]/g)?.length ?? 0), 0);
  let best = segments[0];
  for (const seg of segments.slice(1)) {
    if (alphaCount(seg) > alphaCount(best) || (alphaCount(seg) === alphaCount(best) && seg.length > best.length)) {
      best = seg;
    }
  }
  // Re-attach duration-only segments that we would otherwise drop.
  const keptText = best.map((w) => w.text).join(' ');
  const durationOnly = segments
    .filter((s) => s !== best)
    .map((s) => s.map((w) => w.text).join(' ').trim())
    .find((t) => /^\d{1,2}:\d{2}(:\d{2})?$/.test(t));
  const merged = durationOnly ? `${keptText} ${durationOnly}` : keptText;
  return {
    ...line,
    text: merged,
    x0: best[0].x0,
    x1: best[best.length - 1].x1,
    words: best,
  };
}

/** Drop stray single-character tokens at both edges (badges, buttons, junk). */
function stripEdgeTokens(text: string): string {
  const tokens = text.split(/\s+/).filter(Boolean);
  // trailing side
  for (let guard = 0; guard < 3; guard++) {
    if (tokens.length <= 2) break;
    const last = tokens[tokens.length - 1];
    const bare = last.replace(EDGE_SYMBOLS, '');
    const prev = tokens[tokens.length - 2] ?? '';
    if (!bare) {
      tokens.pop();
      continue;
    }
    if (bare.length === 1) {
      if (/\d/.test(bare) && ABBREV_BEFORE_DIGIT.test(prev)) break; // "Vol. 2"
      tokens.pop();
      continue;
    }
    if (BUTTON_TOKEN.test(last)) {
      tokens.pop();
      continue;
    }
    break;
  }
  // leading side
  for (let guard = 0; guard < 3; guard++) {
    if (tokens.length <= 2) break;
    const first = tokens[0];
    const bare = first.replace(EDGE_SYMBOLS, '');
    if (!bare || /^[^\p{L}\p{N}]+$/u.test(first)) {
      // pure-symbol token ("=", "\\)", "-_")
      tokens.shift();
      continue;
    }
    if (bare.length === 1) {
      if (/\d/.test(bare)) break; // lone leading digit = track number
      if (/[qQoO0]/.test(bare) || (bare === bare.toLowerCase() && tokens.length - 1 >= 3)) {
        // icon glyph misread ("Q Search music") or thumbnail junk ("a I Don't…")
        tokens.shift();
        continue;
      }
      break;
    }
    break;
  }
  return tokens.join(' ');
}

/** Extract duration + track number from a raw line; returns cleaned text. */
function peelLine(raw: string, numbered = false): { text: string; durationSec?: number; durationRaw?: string; trackNo?: number } {
  let text = raw.replace(/\s+/g, ' ').trim();
  // symbol-run prefixes on short lines ("= Truly", ": NF ...") — a symbol run
  // followed by whitespace is never part of a title; "(Island Songs" is safe
  // because "(" is only stripped when whitespace follows the run
  text = text.replace(/^[.,;:*+«»®©·•|_[({<\\)\]}>=–—-]{1,4}\s+(?=\S)/u, '').trim();
  let durationSec: number | undefined;
  let durationRaw: string | undefined;

  const dTail = text.match(DURATION_TAIL);
  if (dTail) {
    const parsed = parseDuration(dTail[1]);
    if (parsed !== null) {
      durationSec = parsed;
      durationRaw = dTail[1];
      text = text.slice(0, text.length - dTail[0].length).trim();
    }
  }
  if (durationSec === undefined) {
    const dParen = text.match(/[[(]\s*(\d{1,2}:\d{2})\s*[)\]]/);
    if (dParen) {
      const parsed = parseDuration(dParen[1]);
      if (parsed !== null) {
        durationSec = parsed;
        durationRaw = dParen[1];
        text = text.replace(dParen[0], ' ').trim();
      }
    }
  }

  // separators the duration peel leaves behind ("alperbnen -", "NF +", "NF ·")
  // and trailing symbol junk on short lines ("Go?" keeps its "?")
  text = text.replace(/[\s.,;:*+«»®©·•|_[({<\\–—-]+$/, '').trim();
  // thumbnail junk glued to the first word ("p- Andrea Vanzo") — drop a short
  // token that carries symbol punctuation and is followed by a real word;
  // single-letter token only, so "Dr. Dog" / "St. Vincent" keep their initials;
  // never touch tokens containing digits so "1. Track" keeps its number
  text = text.replace(/^(?![^\s]*\d)\S[^\p{L}\p{N}]\s+(?=\S)/u, '').trim();

  let trackNo: number | undefined;
  const sep = text.match(NUMBER_PREFIX_SEP);
  const bare = sep ? null : text.match(NUMBER_PREFIX_BARE);
  const num = sep ?? bare;
  if (num && parseInt(num[1], 10) <= 60) {
    // bare numbers only count as track numbers when several lines are numbered
    if (sep || numbered) trackNo = parseInt(num[1], 10);
    text = num[2].trim();
  }

  return { text, durationSec, durationRaw, trackNo };
}

function splitArtistTitle(text: string): { title: string; artist?: string } {
  const quoted = text.match(QUOTED);
  if (quoted) {
    return { title: quoted[1].trim(), artist: quoted[2].trim() || undefined };
  }
  const by = text.match(BY_SPLIT);
  if (by) {
    return { title: by[1].trim(), artist: by[2].trim() };
  }
  const dash = text.match(DASH_SPLIT);
  if (dash) {
    // "Artist – Title" is the overwhelmingly common layout on covers/posters
    return { title: dash[2].trim(), artist: dash[1].trim() };
  }
  return { title: text.trim() };
}

/** Pair orphan duration-only lines (right column) with their row text. */
function attachColumnDurations(lines: OcrLine[]): void {
  const durationOnly = lines.filter((l) => /^[\s(]*(\d{1,2}:\d{2})(\s*[)\]]*)$/.test(l.text));
  if (!durationOnly.length) return;
  for (const d of durationOnly) {
    const yc = (d.y0 + d.y1) / 2;
    const target = lines
      .filter((l) => l !== d && (l.y0 + l.y1) / 2 >= yc - 18 && (l.y0 + l.y1) / 2 <= yc + 18 && l.x1 <= d.x0 + 20)
      .sort((a, b) => b.x1 - a.x1)[0];
    if (target) {
      const parsed = parseDuration(d.text.replace(/[()[\]\s]/g, ''));
      if (parsed !== null) {
        target.text = `${target.text} ${d.text.trim()}`;
        d.text = ''; // consumed
        target.conf = Math.max(target.conf, d.conf);
      }
    }
  }
}

interface Candidate {
  line: OcrLine;
  title?: string;
  artist?: string;
  durationSec?: number;
  durationRaw?: string;
  trackNo?: number;
  /** the line itself carried a duration (strong "artist · time" signal) */
  hadDuration: boolean;
  consumed: boolean;
}

/** An "artist-like" residue: 1-3 short tokens, at least one wordy token. */
function artistLike(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 40) return false;
  const tokens = t.split(/\s+/);
  if (tokens.length > 3) return false;
  return tokens.some((w) => (w.match(/[A-Za-zÀ-ž]/g)?.length ?? 0) >= 2);
}

/** Reject pure-junk rows: must have a token with ≥3 chars incl. ≥2 letters. */
function wordyEnough(text: string): boolean {
  return text
    .split(/\s+/)
    .some((w) => {
      const letters = w.match(/[A-Za-zÀ-ž]/g)?.length ?? 0;
      return w.length >= 3 && letters >= 2;
    });
}

/**
 * Vertical + horizontal proximity test for the two-line list pattern
 * ("Title" above, "Artist · 3:46" below). The pair lines OVERLAP vertically
 * on real screenshots (tesseract bboxes include descenders/junk), while the
 * next list row sits ~2 line-heights lower — so we compare line TOPS.
 */
function adjacent(a: OcrLine, b: OcrLine): boolean {
  const delta = b.y0 - a.y0;
  const lineHeight = Math.max(1, a.y1 - a.y0);
  // pair lines overlap vertically on screenshots (delta < lineHeight);
  // the next list row starts BELOW the current line's box (delta > lineHeight)
  if (delta < -30 || delta > lineHeight) return false;
  const overlap = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const minWidth = Math.min(a.x1 - a.x0, b.x1 - b.x0);
  return overlap >= 0.35 * Math.max(10, minWidth);
}

/** Main entry: OCR lines → editable extraction rows. */
export function parseTracks(lines: OcrLine[]): ExtractedTrack[] {
  const raw = lines
    .map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() }))
    .filter((l) => l.text.length >= 2);

  // Leading-junk zone (screenshots with a cover-thumbnail column): enabled
  // when most wordy lines start their real text beyond 15% of the width.
  const widthEst = Math.max(100, ...raw.map((l) => l.x1)) / 0.97;
  const zoneX = 0.15 * widthEst;
  const wordLines = raw.filter((l) => (l.words?.length ?? 0) >= 3);
  const startsBeyondZone = (l: OcrLine): boolean => {
    const first = l.words!.find((w) => w.text.length >= 3 && (w.text.match(/[A-Za-zÀ-ž]/g)?.length ?? 0) >= 2);
    return !!first && first.x0 > zoneX;
  };
  const zoneEnabled = wordLines.length >= 4 && wordLines.filter(startsBeyondZone).length >= 0.6 * wordLines.length;

  const work = raw
    .map((l) => keepMainSegment(l, zoneEnabled ? zoneX : 0))
    .filter((l) => l.text.length >= 2 && !looksLikeNoise(l.text))
    .map((l) => ({ ...l, text: stripEdgeTokens(l.text) }))
    .filter((l) => l.text.length >= 2 && !looksLikeNoise(l.text));

  attachColumnDurations(work);

  // bare-number track numbers only count when several lines are numbered
  // (and the remainder must be real text, so "1 O <" nav junk doesn't count)
  const digitLead = work.filter((l) => {
    const m = l.text.match(/^(\d{1,2})\s*[.):-]?\s+(.+)$/);
    return !!m && parseInt(m[1], 10) <= 60 && wordyEnough(m[2]);
  }).length;
  const numbered = digitLead >= 2;

  // Two-column layout detection (album back covers): only when a clean
  // vertical gutter separates EVERY line into a left and right cluster —
  // mean-center clustering misfires on single-column screenshots where line
  // lengths vary (tuned on real samples, see docs/tuning-notes.md).
  const W = Math.max(100, ...work.map((l) => l.x1));
  let splitG: number | null = null;
  for (let g = 0.3 * W; g <= 0.7 * W; g += 0.02 * W) {
    const left = work.filter((l) => l.x1 <= g);
    const right = work.filter((l) => l.x0 > g);
    if (left.length >= 2 && right.length >= 2 && left.length + right.length === work.length) {
      splitG = g;
      break;
    }
  }
  const ordered = splitG !== null
    ? [
        ...work.filter((l) => l.x1 <= splitG).sort((a, b) => a.y0 - b.y0),
        ...work.filter((l) => l.x0 > splitG).sort((a, b) => a.y0 - b.y0),
      ]
    : [...work].sort((a, b) => a.y0 - b.y0);

  // First pass: peel every line into a candidate.
  const candidates: Candidate[] = [];
  for (const line of ordered) {
    if (!line.text) continue;
    const peeled = peelLine(line.text, numbered);
    if (!peeled.text || peeled.text.length < 2) continue;
    if (looksLikeNoise(peeled.text)) continue;
    // cover-art garbage: tiny junk lines with low confidence ("SES Hee")
    if (line.conf < 40 && peeled.text.split(/\s+/).length <= 2) continue;
    const { title, artist } = splitArtistTitle(peeled.text);
    candidates.push({
      line,
      title: title && title.length >= 2 && !looksLikeNoise(title) ? title : undefined,
      artist: artist && !looksLikeNoise(artist) ? artist : undefined,
      durationSec: peeled.durationSec,
      durationRaw: peeled.durationRaw,
      trackNo: peeled.trackNo,
      hadDuration: peeled.durationSec !== undefined,
      consumed: false,
    });
  }

  // Second pass: merge "Artist · 3:46" sub-lines into the row above.
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (!c.title || c.artist || c.consumed) continue;
    const next = candidates[i + 1];
    if (!next || next.consumed || !next.title) continue;
    if (next.hadDuration && next.durationSec !== undefined) next.title = next.title.replace(/\s+/g, ' ').trim();
    const canMerge =
      // the artist line always carries the pair's duration on list screenshots
      next.hadDuration &&
      adjacent(c.line, next.line) &&
      artistLike(next.title) &&
      !next.artist;
    if (canMerge) {
      c.artist = next.title;
      // the artist line usually carries the pair's duration — inherit it
      if (c.durationSec === undefined && next.durationSec !== undefined) {
        c.durationSec = next.durationSec;
        c.durationRaw = next.durationRaw;
      }
      next.consumed = true;
    }
  }

  const rows: ExtractedTrack[] = [];
  const seenTitles = new Set<string>();

  for (const c of candidates) {
    if (c.consumed || !c.title) continue;
    let title = c.title;
    // trailing ellipsis from truncated UI titles ("…", "...", "….")
    title = title.replace(/\s*\.{2,}$|\s*…+\s*$/, '').trim();
    if (!title || !wordyEnough(title) || looksLikeNoise(title)) continue;
    const key = title.toLowerCase();
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);

    const structure = c.trackNo !== undefined || c.durationSec !== undefined || c.artist !== undefined;
    rows.push({
      id: uid(),
      enabled: true,
      trackNo: c.trackNo,
      title,
      artist: c.artist ?? 'UNKNOWN',
      album: '',
      durationSec: c.durationSec,
      durationRaw: c.durationRaw,
      lang: detectScript(title),
      confidence: bucketConf(c.line.conf, structure),
      ocrConf: Math.round(c.line.conf),
    });
  }

  // Single-track images: keep at least the strongest non-noise line.
  if (rows.length === 0) {
    const fallback = ordered.find((l) => l.text && !looksLikeNoise(l.text));
    if (fallback) {
      const peeled = peelLine(fallback.text);
      const { title } = splitArtistTitle(peeled.text);
      if (title) {
        rows.push({
          id: uid(),
          enabled: true,
          trackNo: peeled.trackNo,
          title,
          artist: 'UNKNOWN',
          album: '',
          durationSec: peeled.durationSec,
          durationRaw: peeled.durationRaw,
          lang: detectScript(title),
          confidence: 'low',
          ocrConf: Math.round(fallback.conf),
        });
      }
    }
  }

  // Non-track lines become lyric hints for Deep Search D2 (user-editable later).
  const lyricHints: string[] = [];
  for (const c of candidates) {
    if (c.consumed || !c.title) continue;
    const t = c.title;
    if (rows.some((r) => r.title === t)) continue;
    if (!looksLikeNoise(t) && t.length >= 12 && t.split(' ').length >= 4 && lyricHints.length < 3) {
      lyricHints.push(t);
    }
  }

  // Preserve extracted track numbers in ordering.
  rows.sort((a, b) => (a.trackNo ?? 999) - (b.trackNo ?? 999));
  return rows;
}

export function bestLyricHint(lines: OcrLine[], rows: ExtractedTrack[]): string | undefined {
  for (const l of lines) {
    const t = l.text.trim();
    if (t.length >= 12 && t.split(' ').length >= 4 && !rows.some((r) => r.title && t.includes(r.title))) {
      // skip "Artist · 3:46" sub-lines that were merged into rows above
      if (rows.some((r) => r.artist && r.artist !== 'UNKNOWN' && t.includes(r.artist))) continue;
      if (!looksLikeNoise(t)) return t;
    }
  }
  return undefined;
}
