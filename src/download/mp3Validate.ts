/**
 * MPEG-1 Layer III frame-header validation (spec 4.3).
 * Pure and unit-tested. Used to verify encoder output AND to validate
 * pass-through MP3 files before saving.
 */

export interface Mp3Probe {
  ok: boolean;
  frameOffset: number;
  version?: 'MPEG1' | 'MPEG2' | 'MPEG2.5';
  layer?: 1 | 2 | 3;
  bitrateKbps?: number;
  sampleRateHz?: number;
  reason?: string;
}

const MPEG1_BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const MPEG2_BITRATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const MPEG1_RATES = [44100, 48000, 32000, 0];
const MPEG2_RATES = [22050, 24000, 16000, 0];
const MPEG25_RATES = [11025, 12000, 8000, 0];

/** Skip an ID3v2 tag if present; returns 0 when absent. */
export function id3Size(bytes: Uint8Array): number {
  if (bytes.length < 10) return 0;
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return 0;
  const size =
    ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
  return 10 + size;
}

/** Find the first valid MPEG audio sync frame. */
export function probeMp3(input: Uint8Array): Mp3Probe {
  const start = id3Size(input);
  for (let i = start; i < Math.min(input.length - 4, start + 64 * 1024); i++) {
    if (input[i] !== 0xff || (input[i + 1] & 0xe0) !== 0xe0) continue;
    const versionBits = (input[i + 1] >> 3) & 0x03; // 00=2.5, 01=res, 10=MPEG2, 11=MPEG1
    const layerBits = (input[i + 1] >> 1) & 0x03; // 01 = Layer III
    const bitrateIdx = (input[i + 2] >> 4) & 0x0f;
    const rateIdx = (input[i + 2] >> 2) & 0x03;
    if (versionBits === 1 || layerBits === 0) continue; // reserved
    if (bitrateIdx === 0 || bitrateIdx === 15 || rateIdx === 3) continue; // free/bad

    const version = versionBits === 3 ? 'MPEG1' : versionBits === 2 ? 'MPEG2' : 'MPEG2.5';
    const layer = layerBits === 1 ? 3 : layerBits === 2 ? 2 : 1;
    const bitrateKbps = (version === 'MPEG1' ? MPEG1_BITRATES : MPEG2_BITRATES)[bitrateIdx];
    const sampleRateHz =
      (version === 'MPEG1' ? MPEG1_RATES : version === 'MPEG2' ? MPEG2_RATES : MPEG25_RATES)[rateIdx];

    if (!bitrateKbps || !sampleRateHz) continue;
    return {
      ok: true,
      frameOffset: i,
      version,
      layer,
      bitrateKbps,
      sampleRateHz,
    };
  }
  return { ok: false, frameOffset: -1, reason: 'No valid MPEG audio frame header found' };
}

/** Convenience for validating blobs/ArrayBuffers from encoder or network. */
export function validateMp3(data: ArrayBuffer): Mp3Probe {
  return probeMp3(new Uint8Array(data));
}

/** Slice off any leading garbage before the first frame (used for output files). */
export function trimToFirstFrame(data: ArrayBuffer): ArrayBuffer {
  const bytes = new Uint8Array(data);
  const probe = probeMp3(bytes);
  if (probe.ok && probe.frameOffset > 0) return data.slice(probe.frameOffset);
  return data;
}
