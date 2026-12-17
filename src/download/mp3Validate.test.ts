import { describe, expect, it } from 'vitest';
import { probeMp3, id3Size, validateMp3, trimToFirstFrame } from './mp3Validate';

/** Synthetic MPEG-1 Layer III header: 128 kbps @ 44.1 kHz. */
function frameHeader(): number[] {
  // 0xFF 0xFB 0x90 0x00 — sync, MPEG1, Layer III, no CRC, 128k, 44.1k
  return [0xff, 0xfb, 0x90, 0x00, 0x00, 0x00, 0x00, 0x00];
}

describe('probeMp3 / validateMp3', () => {
  it('validates a plain MPEG-1 Layer III frame', () => {
    const probe = probeMp3(new Uint8Array(frameHeader()));
    expect(probe.ok).toBe(true);
    expect(probe.layer).toBe(3);
    expect(probe.version).toBe('MPEG1');
    expect(probe.bitrateKbps).toBe(128);
    expect(probe.sampleRateHz).toBe(44100);
  });

  it('rejects garbage bytes', () => {
    const probe = probeMp3(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]));
    expect(probe.ok).toBe(false);
    expect(validateMp3(new Uint8Array([1, 2, 3]).buffer).ok).toBe(false);
  });

  it('skips an ID3v2 tag and finds the first frame', () => {
    const tag = [0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x20]; // ID3, 32-byte tag body
    const bytes = [...tag, ...new Array(32).fill(0), ...frameHeader()];
    expect(id3Size(new Uint8Array(tag))).toBe(42);
    const probe = probeMp3(new Uint8Array(bytes));
    expect(probe.ok).toBe(true);
    expect(probe.frameOffset).toBe(42);
  });

  it('rejects reserved combinations (version reserved, bad rate index)', () => {
    // 0xFF 0xF1 → versionBits=01 (reserved)
    expect(probeMp3(new Uint8Array([0xff, 0xf1, 0x90, 0x00])).ok).toBe(false);
    // rateIdx=3 is reserved
    expect(probeMp3(new Uint8Array([0xff, 0xfb, 0x9c, 0x00])).ok).toBe(false);
  });
});

describe('trimToFirstFrame', () => {
  it('slices leading junk before the first frame', () => {
    const bytes = new Uint8Array([9, 9, 9, 9, ...frameHeader()]);
    const out = trimToFirstFrame(bytes.buffer);
    expect(new Uint8Array(out)[0]).toBe(0xff);
  });

  it('leaves clean input untouched', () => {
    const bytes = new Uint8Array(frameHeader());
    expect(trimToFirstFrame(bytes.buffer)).toBe(bytes.buffer);
  });
});
