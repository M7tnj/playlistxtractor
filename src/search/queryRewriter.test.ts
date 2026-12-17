import { describe, expect, it } from 'vitest';
import { rewriteQuery, transliterate } from './queryRewriter';

describe('rewriteQuery', () => {
  it('strips noise words like "official audio"', () => {
    const v = rewriteQuery({ title: 'Song Title (Official Audio)' });
    expect(v[0].title).toBe('Song Title');
  });

  it('produces a bare variant when parentheticals exist', () => {
    const v = rewriteQuery({ title: 'Song (Live at Wembley)', artist: 'A' });
    expect(v.some((x) => x.title === 'Song' && x.artist === 'A')).toBe(true);
  });

  it('de-duplicates variants', () => {
    const v = rewriteQuery({ title: 'Song', artist: 'A' });
    const keys = v.map((x) => `${x.title}|${x.artist}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('deep mode adds numbered-prefix removal, live/remix variants and dash swap', () => {
    const v = rewriteQuery({ title: '01 Artist - Song', artist: undefined }, { deep: true });
    const titles = v.map((x) => x.title);
    expect(titles).toContain('Artist - Song');
    expect(titles).toContain('Song live');
    expect(titles).toContain('Song remix');
  });

  it('deep mode drops featuring artists', () => {
    const v = rewriteQuery({ title: 'Song (feat. Someone)' }, { deep: true });
    expect(v.some((x) => x.title === 'Song')).toBe(true);
  });

  it('uses lyric hints in deep mode', () => {
    const v = rewriteQuery({ title: 'Mystery', lyricHint: 'we all live in a yellow submarine today' }, { deep: true });
    expect(v.some((x) => x.title?.includes('yellow submarine'))).toBe(true);
  });

  it('strips a UI truncation ellipsis from the title', () => {
    const v = rewriteQuery({ title: 'Soulmate x Amélie x Interstellar x Pass...', artist: 'Andrea Vanzo' });
    expect(v[0].title).toBe('Soulmate x Amélie x Interstellar x Pass');
    expect(v.every((x) => !x.title.includes('...'))).toBe(true);
  });

  it('adds an accent-folded variant for diacritics', () => {
    const v = rewriteQuery({ title: 'Doria (Island Songs VII)', artist: 'Ólafur Arnalds' });
    expect(v.some((x) => x.artist === 'Olafur Arnalds')).toBe(true);
    const v2 = rewriteQuery({ title: 'Amélie' });
    expect(v2.some((x) => x.title === 'Amelie')).toBe(true);
  });
});

describe('transliterate', () => {
  it('maps Cyrillic to Latin', () => {
    expect(transliterate('ПрИвет')).toBe('PrIvet');
    expect(transliterate('москва')).toBe('moskva');
  });

  it('maps Greek to Latin', () => {
    expect(transliterate('ω')).toBe('o');
  });
});
