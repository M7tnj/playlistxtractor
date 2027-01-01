/**
 * Query rewriting (spec 6 stage D1 + spec 3.3 normalization).
 * Pure, deterministic and unit-tested. Produces an ordered, de-duplicated
 * list of query variants from the extracted track text.
 */
import type { TrackQuery } from '../types';
import { levenshtein, stripNoiseWords } from '../lib/text';

/** Tiny in-repo dictionary for frequent OCR misses (edit-distance ≤ 2). */
const SPELLING_FIXES: Record<string, string> = {
  teh: 'the',
  feat: 'featuring',
  ft: 'featuring',
  offcial: 'official',
  offical: 'official',
  recieve: 'receive',
  seperate: 'separate',
  guitr: 'guitar',
  pirano: 'piano',
  beutiful: 'beautiful',
  tonite: 'tonight',
  alright: 'all right',
  exuse: 'excuse',
};

/** Naive romanization maps for common Cyrillic/Greek transliteration. */
const TRANSLIT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh',
  щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th',
  ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p',
  ρ: 'r', σ: 's', τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o',
};

export function transliterate(s: string): string {
  return s
    .split('')
    .map((ch) => {
      const lower = ch.toLowerCase();
      return TRANSLIT[lower] !== undefined ? (ch === lower ? TRANSLIT[lower] : TRANSLIT[lower].toUpperCase()) : ch;
    })
    .join('');
}

/** ASCII-fold Latin diacritics — OCR and APIs often disagree about them. */
export function foldAccents(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function fixSpelling(s: string): string {
  return s
    .split(/\s+/)
    .map((w) => {
      const lw = w.toLowerCase();
      if (SPELLING_FIXES[lw]) return SPELLING_FIXES[lw];
      // dictionary-aware edit distance for longer words
      if (lw.length >= 5) {
        for (const fix of Object.values(SPELLING_FIXES)) {
          if (levenshtein(lw, fix) <= 1) return fix;
        }
      }
      return w;
    })
    .join(' ');
}

function wordNumberFix(s: string): string {
  return s
    .replace(/\b(3|three)\s*forty[- ]?five\b/gi, 'three forty five')
    .replace(/\b(\d)\s*(m|min)\s*(\d+)\s*(s|sec)\b/gi, '$1:$3');
}

export interface RewriteOptions {
  /** include aggressive variants (Deep Search mode) */
  deep?: boolean;
}

/**
 * Build query variants. Order matters: the first is the clean primary query.
 */
export function rewriteQuery(q: TrackQuery, opts: RewriteOptions = {}): TrackQuery[] {
  const variants: TrackQuery[] = [];
  const seen = new Set<string>();
  const push = (title: string, artist?: string, extra?: Partial<TrackQuery>) => {
    const t = title.trim();
    if (!t) return;
    // exact-lowercase key: diacritics must NOT be folded here, otherwise the
    // accent-folded variant below would be dropped as a duplicate
    const key = `${t.toLowerCase()}|${(artist ?? '').toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    variants.push({ ...q, title: t, artist: artist?.trim() || undefined, ...extra });
  };

  // UI-truncated titles end with an ellipsis — never query it.
  const cleanTitle = wordNumberFix(fixSpelling(stripNoiseWords(q.title)))
    .replace(/\s*(?:\.{3,}|…+)\s*$/, '')
    .trim();
  const cleanArtist = q.artist ? fixSpelling(stripNoiseWords(q.artist)) : undefined;

  // Primary: cleaned, artist attached.
  push(cleanTitle, cleanArtist);
  // Title only.
  push(cleanTitle, undefined);
  // Accent-folded variants (Ólafur→Olafur, Amélie→Amelie, alperönen→alperonen).
  const foldTitle = foldAccents(cleanTitle);
  const foldArtist = cleanArtist ? foldAccents(cleanArtist) : undefined;
  const titleFolded = foldTitle.toLowerCase() !== cleanTitle.toLowerCase();
  const artistFolded = !!foldArtist && !!cleanArtist && foldArtist.toLowerCase() !== cleanArtist.toLowerCase();
  if (titleFolded) {
    push(foldTitle, artistFolded ? foldArtist : cleanArtist);
    push(foldTitle, undefined);
  }
  if (artistFolded) {
    push(cleanTitle, foldArtist);
  }
  // Parenthetical removal: "Song (Live at X)" → "Song"
  const bare = cleanTitle.replace(/\s*[[(][^)\]]*[)\]]\s*/g, ' ').replace(/\s+/g, ' ').trim();
  if (bare !== cleanTitle) {
    push(bare, cleanArtist);
    push(bare, undefined);
  }
  // Romanization / transliteration (helps Cyrillic/Greek sources).
  const rom = transliterate(cleanTitle);
  if (rom !== cleanTitle) {
    push(rom, cleanArtist ? transliterate(cleanArtist) : undefined);
    push(rom, undefined);
  }

  if (opts.deep) {
    // Drop leading track numbers ("01 Song") which OCR often keeps.
    const noNum = cleanTitle.replace(/^\d{1,2}[\s.:-]+/, '');
    const bases = noNum !== cleanTitle ? [noNum, cleanTitle] : [cleanTitle];
    for (const base of bases) {
      push(base, cleanArtist);
      push(base, undefined);
      // Hyphen swap variant ("A - B" <-> "B - A") — OCR often flips artist/title.
      const dash = base.match(/^(.{1,60}?)\s+[-–—]\s+(.{1,80})$/);
      if (dash) {
        push(dash[2], dash[1]); // assume "artist - title" order
        if (!/\blive\b/i.test(base)) push(`${dash[2]} live`, dash[1]);
        if (!/\bremix\b/i.test(base)) push(`${dash[2]} remix`, dash[1]);
        push(dash[1], dash[2]); // flipped
      } else {
        // Featuring removed entirely.
        const noFeat = base
          .replace(/\s*\((feat|ft|featuring)[^)\]]*\)/gi, ' ')
          .replace(/\s*[-–—]\s*(feat|ft|featuring)[\s\S]*$/gi, '')
          .trim();
        if (noFeat !== base) push(noFeat, cleanArtist);
        if (!/\blive\b/i.test(base)) push(`${base} live`, cleanArtist);
        if (!/\bremix\b/i.test(base)) push(`${base} remix`, cleanArtist);
      }
    }
    // Lyric fragment as query (D2 will match on lyrics engines).
    if (q.lyricHint) push(q.lyricHint.slice(0, 60), undefined);
    // Artist-only reduced query (title-less).
    if (cleanArtist && cleanTitle.length < 4) push(cleanArtist, undefined);
  }

  return variants;
}
