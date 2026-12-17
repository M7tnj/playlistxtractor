import { describe, expect, it } from 'vitest';
import { parseTracks, bestLyricHint } from './trackParser';
import type { OcrLine } from './ocr';

function line(text: string, conf = 88, y = 0, x0 = 0, x1 = 400, h = 20): OcrLine {
  return { text, conf, x0, y0: y, x1, y1: y + h };
}

describe('parseTracks', () => {
  it('parses a numbered tracklist with durations and artists', () => {
    const rows = parseTracks([
      line('1. Artist One - Song One 3:45', 90, 10),
      line('2. Artist Two - Song Two (4:12)', 90, 40),
      line('℗ 2024 Some Records. All rights reserved.'),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ trackNo: 1, title: 'Song One', artist: 'Artist One', durationSec: 225 });
    expect(rows[1]).toMatchObject({ trackNo: 2, title: 'Song Two', artist: 'Artist Two', durationSec: 252 });
    expect(rows[0].confidence).toBe('high');
  });

  it('marks missing artists as UNKNOWN', () => {
    const rows = parseTracks([line('Just A Song Name')]);
    expect(rows[0].artist).toBe('UNKNOWN');
  });

  it('filters social handles, URLs and prices as noise', () => {
    const rows = parseTracks([line('@snaptrack_official'), line('https://example.com/shop'), line('$9.99 Buy now')]);
    expect(rows).toHaveLength(0);
  });

  it('handles "Title" by Artist and quoted titles', () => {
    const rows = parseTracks([line('Someone by Cool Singer')]);
    expect(rows[0]).toMatchObject({ title: 'Someone', artist: 'Cool Singer' });
  });

  it('pairs duration-only right-column lines with their row', () => {
    const rows = parseTracks([
      line('Artist One - Song One', 90, 10, 0, 300),
      line('3:45', 90, 12, 320, 390),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].durationSec).toBe(225);
  });

  it('supports two-column layouts preserving order', () => {
    const rows = parseTracks([
      line('A - Song A1', 90, 10, 0, 180),
      line('A - Song A2', 90, 40, 0, 180),
      line('B - Song B1', 90, 10, 200, 400),
      line('B - Song B2', 90, 40, 200, 400),
    ]);
    expect(rows.map((r) => r.title)).toEqual(['Song A1', 'Song A2', 'Song B1', 'Song B2']);
  });

  it('detects the script of each line', () => {
    const rows = parseTracks([line('Кино - Группа крови')]);
    expect(rows[0].lang).toBe('ru');
  });

  it('lower OCR confidence lowers the row bucket', () => {
    const rows = parseTracks([line('Some Song', 45, 0)]);
    expect(rows[0].confidence).toBe('low');
  });

  it('de-duplicates repeated lines', () => {
    const rows = parseTracks([line('A - Song', 90, 0), line('A - Song', 90, 30)]);
    expect(rows).toHaveLength(1);
  });

  it('merges the "Title" + "Artist · 3:46" two-line list pattern', () => {
    // realistic overlapping pair geometry: the artist line starts INSIDE the
    // title line's bbox, like tesseract reports on music-app screenshots
    const rows = parseTracks([
      line('I Hope to Be Around', 63, 100, 250, 560, 60),
      line('alperbnen - 3:46', 76, 128, 250, 430),
      line('Truly', 93, 300, 250, 330, 60),
      line('Cigarettes After Sex - 4:03', 78, 328, 250, 500),
      line("Where'd All the Time Go?", 82, 500, 250, 560, 60),
      line('Dr. Dog * 3:54', 85, 528, 250, 500),
    ]);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ title: 'I Hope to Be Around', artist: 'alperbnen', durationSec: 226 });
    expect(rows[1]).toMatchObject({ title: 'Truly', artist: 'Cigarettes After Sex', durationSec: 243 });
    expect(rows[2]).toMatchObject({ title: "Where'd All the Time Go?", artist: 'Dr. Dog', durationSec: 234 });
  });

  it('does not merge consecutive dense tracklist rows (album backs)', () => {
    const rows = parseTracks([
      line('Artist One - Song One 3:45', 90, 10, 0, 300),
      line('Artist Two - Song Two 4:12', 90, 40, 0, 300),
      line('Artist Three - Song Three 3:05', 90, 70, 0, 300),
    ]);
    expect(rows.map((r) => r.title)).toEqual(['Song One', 'Song Two', 'Song Three']);
    expect(rows.map((r) => r.artist)).toEqual(['Artist One', 'Artist Two', 'Artist Three']);
  });

  it('parses dot durations (":" OCRs as ".")', () => {
    const rows = parseTracks([line('Andrea Vanzo + Soulmate 1.19')]);
    expect(rows[0]).toMatchObject({ title: 'Soulmate', artist: 'Andrea Vanzo', durationSec: 79 });
  });

  it('strips play-button and thumbnail junk from line edges', () => {
    const rows = parseTracks([
      line(') I Hope to Be Around 3 O'),
      line('= Truly ®'),
      line('-_ Soulmate x Amélie x Interstellar x Pass... oO)'),
    ]);
    expect(rows.map((r) => r.title)).toEqual([
      'I Hope to Be Around',
      'Truly',
      'Soulmate x Amélie x Interstellar x Pass',
    ]);
  });

  it('filters music-app UI chrome and status bar junk', () => {
    const rows = parseTracks([
      line('Q Search music'),
      line('For you Prowse'),
      line('1222 0Q 0 » cx =a 83% a'),
      line('| @) <'),
      line('J'),
    ]);
    expect(rows).toHaveLength(0);
  });

  it('drops a trailing explicit badge but keeps abbreviated numbers', () => {
    const rows = parseTracks([line('I Hope to Be Around E'), line('Symphony Vol. 2')]);
    expect(rows.map((r) => r.title)).toEqual(['I Hope to Be Around', 'Symphony Vol. 2']);
  });

  it('keeps the main text segment of a line with cover-art junk (word boxes)', () => {
    const junk = (t: string, x0: number, x1: number) => ({ text: t, x0, x1 });
    const rows = parseTracks([
      {
        text: '3 Lan Moonlight on the River O',
        conf: 76,
        x0: 30,
        y0: 700,
        x1: 660,
        y1: 744,
        words: [
          junk('3', 30, 44),
          junk('Lan', 50, 84),
          junk('Moonlight', 250, 372),
          junk('on', 380, 404),
          junk('the', 412, 444),
          junk('River', 452, 520),
          junk('O', 620, 660),
        ],
      },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toBe('Moonlight on the River');
  });

  it('keeps duration-only side segments when splitting segments', () => {
    const junk = (t: string, x0: number, x1: number) => ({ text: t, x0, x1 });
    const rows = parseTracks([
      {
        text: '01 Song A 3:45',
        conf: 90,
        x0: 0,
        y0: 0,
        x1: 400,
        y1: 24,
        words: [junk('01', 0, 24), junk('Song', 34, 84), junk('A', 92, 104), junk('3:45', 300, 400)],
      },
      {
        text: '02 Song B 4:10',
        conf: 90,
        x0: 0,
        y0: 40,
        x1: 400,
        y1: 64,
        words: [junk('02', 0, 24), junk('Song', 34, 84), junk('B', 92, 104), junk('4:10', 300, 400)],
      },
    ]);
    expect(rows.map((r) => r.trackNo)).toEqual([1, 2]);
    expect(rows[0]).toMatchObject({ title: 'Song A', durationSec: 225 });
  });

  it('ignores a stray bare number as track number when other lines are not numbered', () => {
    const rows = parseTracks([
      line('Truly', 96, 0),
      line('24 Mac DeMarco - 7:02', 56, 30),
    ]);
    expect(rows.map((r) => r.trackNo)).toEqual([undefined, undefined]);
    expect(rows.map((r) => r.title)).toContain('Mac DeMarco');
  });

  it('drops low-confidence two-token cover-art garbage', () => {
    const rows = parseTracks([line('SES Hee', 21, 0), line('Fire Burns Inside Me', 84, 30)]);
    expect(rows.map((r) => r.title)).toEqual(['Fire Burns Inside Me']);
  });
});

describe('bestLyricHint', () => {
  it('returns a long non-track line as lyric hint', () => {
    const rows = parseTracks([line('A - Song')]);
    const hint = bestLyricHint([line('A - Song', 90, 0), line('we all live in a yellow submarine today', 90, 30)], rows);
    expect(hint).toContain('yellow submarine');
  });
});
