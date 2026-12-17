import { describe, expect, it } from 'vitest';
import { normalizeText, levenshtein, tokenOverlap, textSimilarity, phoneticKey, looksLikeNoise, detectScript } from './text';

describe('normalizeText', () => {
  it('lowercases, strips diacritics and punctuation', () => {
    expect(normalizeText('  Café — Beyoncé! ')).toBe('cafe beyonce');
  });
});

describe('levenshtein', () => {
  it('computes edit distance', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('', 'abc')).toBe(3);
    expect(levenshtein('same', 'same')).toBe(0);
  });
});

describe('tokenOverlap', () => {
  it('gives 1 for same tokens (order-free) and 0 for disjoint', () => {
    expect(tokenOverlap('yellow by coldplay', 'coldplay yellow')).toBeCloseTo(1);
    expect(tokenOverlap('yellow', 'purple')).toBe(0);
  });
});

describe('textSimilarity', () => {
  it('ranks near matches above far matches', () => {
    const near = textSimilarity('Yellow', 'Yello');
    const far = textSimilarity('Yellow', 'Bohemian Rhapsody');
    expect(near).toBeGreaterThan(0.7);
    expect(far).toBeLessThan(0.2);
  });
});

describe('phoneticKey', () => {
  it('maps phonetically identical spellings to one key', () => {
    expect(phoneticKey('Fone')).toBe(phoneticKey('Phone'));
    expect(phoneticKey('Nokia')).toBe(phoneticKey('Nokkia'));
  });
});

describe('looksLikeNoise', () => {
  it('flags labels, handles, urls, barcodes, prices', () => {
    for (const s of ['© 2024 Records', '@handle', 'https://x.com', '123456789012', '$12.99', 'Stream now here']) {
      expect(looksLikeNoise(s), s).toBe(true);
    }
  });
  it('flags music-app UI chrome, status bars and symbol junk', () => {
    for (const s of [
      'Q Search music',
      'Search music',
      'For you Prowse',
      '1222 0Q 0 » cx =a 83% a',
      '| @) <',
      '= truly 12:02 am',
    ]) {
      expect(looksLikeNoise(s), s).toBe(true);
    }
  });
  it('keeps real track lines', () => {
    for (const s of ['Coldplay - Yellow', 'Song One', 'Кино - Группа крови', 'In Search Of Lost Time', 'Home']) {
      expect(looksLikeNoise(s), s).toBe(false);
    }
  });
});

describe('detectScript', () => {
  it('detects major scripts', () => {
    expect(detectScript('hello')).toBe('en');
    expect(detectScript('привет')).toBe('ru');
    expect(detectScript('مرحبا')).toBe('ar');
    expect(detectScript('नमस्ते')).toBe('hi');
    expect(detectScript('你好')).toBe('zh');
    expect(detectScript('こんにちは')).toBe('ja');
  });
});
