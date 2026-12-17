/**
 * Duration parsing for every format the spec lists (2.2):
 * "3:45", "03:45", "3m45s", "225 sec", "three forty-five", "3 min 45".
 */

const WORD_NUM: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19,
};

const UNITS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
};

const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

/** "three forty-five" / "twenty one thirty" → seconds; null if not parseable. */
export function wordsToSeconds(text: string): number | null {
  const t = text.toLowerCase().replace(/-/g, ' ').replace(/\band\b/g, ' ');
  const words = t.split(/\s+/).filter(Boolean);
  const nums: number[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const tens = TENS[w];
    if (tens !== undefined && i + 1 < words.length && UNITS[words[i + 1]] !== undefined && UNITS[words[i + 1]] < 10) {
      nums.push(tens + UNITS[words[i + 1]]);
      i++; // composed "twenty one"
      continue;
    }
    const v = WORD_NUM[w] ?? UNITS[w] ?? TENS[w];
    if (v === undefined) return null;
    nums.push(v);
  }
  if (nums.length === 0 || nums.length > 4) return null;
  // Interpret as (minutes, seconds) pairs; e.g. [3,45] → 225.
  if (nums.length === 2) return nums[0] * 60 + nums[1];
  if (nums.length === 3) return nums[0] * 60 + nums[1] + nums[2];
  if (nums.length === 4) return nums[0] * 60 + nums[1] + nums[2] * 60 + nums[3];
  return nums[0];
}

/** Main entry: parse any human duration string to seconds, or null. */
export function parseDuration(raw: string): number | null {
  const t = raw.trim().toLowerCase();
  if (!t) return null;

  // 3:45 / 03:45 / 1:03:45
  const colon = t.match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})$/);
  if (colon) {
    const h = colon[1] ? parseInt(colon[1], 10) : 0;
    const m = parseInt(colon[2], 10);
    const s = parseInt(colon[3], 10);
    if (m < 60 && s < 60) return h * 3600 + m * 60 + s;
  }

  // 4.03 — the ":" often OCRs as "." on screenshots (m.ss); exactly 2 decimals
  const dot = t.match(/^(\d{1,2})\.(\d{2})$/);
  if (dot) {
    const m = parseInt(dot[1], 10);
    const s = parseInt(dot[2], 10);
    if (m <= 99 && s < 60) return m * 60 + s;
  }

  // 3m45s / 3 m 45 s / 3min45sec / 3 min 45 (seconds suffix optional)
  const mrs = t.match(/^(?:(\d+)\s*(?:m|min|mins|minutes))\s*(?:(\d+)\s*(?:s|sec|secs|seconds)?)?$/);
  if (mrs) {
    const m = parseInt(mrs[1], 10);
    const s = mrs[2] ? parseInt(mrs[2], 10) : 0;
    return m * 60 + s;
  }

  // 225 sec / 225 seconds / 225s
  const sec = t.match(/^(\d+)\s*(?:s|sec|secs|seconds)$/);
  if (sec) return parseInt(sec[1], 10);

  // "225" alone (column value) — plausible seconds 30..1800
  const bare = t.match(/^(\d{1,4})$/);
  if (bare) {
    const n = parseInt(bare[1], 10);
    if (n >= 30 && n <= 1800) return n;
    if (n >= 1 && n < 30) return n * 60; // "4" in a length column means minutes
  }

  const words = wordsToSeconds(t);
  if (words !== null) return words;

  return null;
}

export function formatDuration(sec?: number): string {
  if (sec === undefined || sec === null || Number.isNaN(sec)) return '—';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
