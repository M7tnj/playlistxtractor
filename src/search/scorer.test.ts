import { describe, expect, it } from 'vitest';
import { scoreCandidate, verdictOf, aggregateConfidence } from './scorer';
import type { SourceResult, TrackQuery } from '../types';

const q: TrackQuery = { title: 'Yellow', artist: 'Coldplay', durationSec: 269 };

function r(over: Partial<SourceResult> = {}): SourceResult {
  return {
    sourceId: 'itunes',
    sourceLabel: 'iTunes',
    tier: 1,
    externalId: '1',
    title: 'Yellow',
    artist: 'Coldplay',
    durationSec: 269,
    downloadUrl: null,
    ...over,
  };
}

describe('scoreCandidate', () => {
  it('scores an exact match as confirmed', () => {
    const s = scoreCandidate(q, r());
    expect(s).toBeGreaterThanOrEqual(80);
    expect(verdictOf(s)).toBe('confirmed');
  });

  it('scores an exact match minus duration as probable, not discarded', () => {
    const s = scoreCandidate(q, r({ durationSec: undefined }));
    expect(s).toBeGreaterThanOrEqual(55);
  });

  it('punishes wrong-duration matches', () => {
    const exact = scoreCandidate(q, r());
    const wrong = scoreCandidate(q, r({ durationSec: 180 }));
    expect(wrong).toBeLessThan(exact);
  });

  it('penalizes unrelated titles below the discard threshold', () => {
    const s = scoreCandidate(q, r({ title: 'Completely Different Song', artist: 'Someone Else', durationSec: 123 }));
    expect(s).toBeLessThan(55);
    expect(verdictOf(s)).toBe('discarded');
  });

  it('rewards duration proximity: 2s off beats 30s off', () => {
    expect(scoreCandidate(q, r({ durationSec: 271 }))).toBeGreaterThan(scoreCandidate(q, r({ durationSec: 299 })));
  });

  it('applies source reliability weight (musicbrainz > youtube)', () => {
    const mb = scoreCandidate(q, r({ sourceId: 'musicbrainz', tier: 1 }));
    const yt = scoreCandidate(q, r({ sourceId: 'youtube', tier: 2 }));
    expect(mb).toBeGreaterThan(yt);
  });

  it('matches stripped-parenthetical titles ("(Remix)" removal)', () => {
    const s = scoreCandidate(q, r({ title: 'Yellow (Live Remix 2011)' }));
    expect(s).toBeGreaterThanOrEqual(55);
  });
});

describe('aggregateConfidence', () => {
  it('returns best score and 0 for empty', () => {
    expect(aggregateConfidence([42, 87, 60])).toBe(87);
    expect(aggregateConfidence([])).toBe(0);
  });
});
