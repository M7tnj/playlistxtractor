import { describe, expect, it } from 'vitest';
import { parseDuration, formatDuration } from './duration';

describe('parseDuration', () => {
  it.each([
    ['3:45', 225],
    ['03:45', 225],
    ['1:03:45', 3825],
    ['3m45s', 225],
    ['3 min 45', 225],
    ['225 sec', 225],
    ['225s', 225],
    ['three forty-five', 225],
    ['twenty one thirty', 1290],
    ['4', 240], // bare small number in a length column = minutes
    ['225', 225],
    ['4.03', 243], // ":" OCRs as "." on screenshots
    ['1.19', 79],
    ['12.34', 754],
  ])('parses %s → %i', (input, expected) => {
    expect(parseDuration(input)).toBe(expected);
  });

  it('returns null for junk', () => {
    expect(parseDuration('abc')).toBeNull();
    expect(parseDuration('')).toBeNull();
    expect(parseDuration('99:99')).toBeNull();
    expect(parseDuration('9.99')).toBeNull(); // 99 seconds is invalid
    expect(parseDuration('4.0')).toBeNull(); // not m.ss
  });
});

describe('formatDuration', () => {
  it('formats mm:ss', () => {
    expect(formatDuration(225)).toBe('3:45');
    expect(formatDuration(3825)).toBe('63:45');
    expect(formatDuration(undefined)).toBe('—');
  });
});
