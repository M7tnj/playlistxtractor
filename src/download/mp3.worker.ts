/**
 * MP3 conversion worker (spec 4.3) — runs ENTIRELY off the main thread.
 * - Already-MP3 input: validated and passed through untouched.
 * - WAV/FLAC/OGG/M4A input: decoded with Web Audio (OfflineAudioContext),
 *   rendered to 44.1 kHz, encoded with lamejs in chunked slices so we can
 *   post progress and honor cancellation without freezing the UI.
 * Output is verified with the MPEG frame-header check before it is handed
 * back. The heavy lamejs module is lazy-imported on first use.
 */
import { validateMp3, trimToFirstFrame } from './mp3Validate';

type WorkerIn =
  | { type: 'convert'; id: string; buffer: ArrayBuffer; mime: string; bitrateKbps: number }
  | { type: 'cancel'; id: string };

interface WorkerOut {
  type: 'progress' | 'done' | 'error' | 'cancelled';
  id: string;
  pct?: number;
  phase?: string;
  bitrateKbps?: number;
  sampleRateHz?: number;
  durationSec?: number;
  buffer?: ArrayBuffer;
  original?: boolean;
  message?: string;
}

const post = (msg: WorkerOut, transfer?: ArrayBuffer[]) => {
  (self as unknown as Worker).postMessage(msg, transfer ?? []);
};

const cancelled = new Set<string>();

const TARGET_SR = 44100;

async function decodeToRendered(buffer: ArrayBuffer): Promise<AudioBuffer> {
  // Decode at the native rate, then render through an OfflineAudioContext at
  // 44.1 kHz so every output file is consistent (spec 4.3: 44.1 kHz default).
  const probeCtx = new OfflineAudioContext(1, 1, TARGET_SR);
  const decoded = await probeCtx.decodeAudioData(buffer.slice(0));
  const channels = Math.min(2, decoded.numberOfChannels);
  const length = Math.max(1, Math.ceil(decoded.duration * TARGET_SR));
  const ctx = new OfflineAudioContext(channels, length, TARGET_SR);
  const src = ctx.createBufferSource();
  src.buffer = decoded;
  src.connect(ctx.destination);
  src.start();
  return ctx.startRendering();
}

function floatToInt16(f: Float32Array): Int16Array {
  const out = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) {
    const s = Math.max(-1, Math.min(1, f[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

async function encodeMp3(id: string, rendered: AudioBuffer, bitrateKbps: number): Promise<Uint8Array> {
  const lame = await import('@breezystack/lamejs');
  const channels = Math.min(2, rendered.numberOfChannels);
  const encoder = new lame.Mp3Encoder(channels, rendered.sampleRate, bitrateKbps);
  const left = floatToInt16(rendered.getChannelData(0));
  const right = channels === 2 ? floatToInt16(rendered.getChannelData(1)) : undefined;

  const CHUNK = 1152 * 50;
  const parts: Uint8Array[] = [];
  const totalChunks = Math.ceil(left.length / CHUNK);

  for (let i = 0, c = 0; i < left.length; i += CHUNK, c++) {
    if (cancelled.has(id)) return new Uint8Array(0); // checked per chunk
    const lChunk = left.subarray(i, i + CHUNK);
    const rChunk = right ? right.subarray(i, i + CHUNK) : undefined;
    const buf = channels === 2 ? encoder.encodeBuffer(lChunk, rChunk as Int16Array) : encoder.encodeBuffer(lChunk);
    if (buf.length > 0) parts.push(new Uint8Array(buf));
    if (c % 4 === 0 || c === totalChunks - 1) {
      post({
        type: 'progress',
        id,
        phase: 'Encoding MP3',
        pct: Math.round(((c + 1) / totalChunks) * 90),
      });
    }
  }
  const tail = encoder.flush();
  if (tail.length > 0) parts.push(new Uint8Array(tail));
  const size = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(size);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

async function convert(msg: Extract<WorkerIn, { type: 'convert' }>): Promise<void> {
  const { id, buffer, mime, bitrateKbps } = msg;
  try {
    const isMp3 = /mpeg|mp3/i.test(mime);
    if (isMp3) {
      const probe = validateMp3(buffer);
      if (!probe.ok) throw new Error(probe.reason ?? 'MP3 validation failed');
      const trimmed = trimToFirstFrame(buffer);
      post({
        type: 'done',
        id,
        buffer: trimmed,
        bitrateKbps: probe.bitrateKbps,
        sampleRateHz: probe.sampleRateHz,
        original: true,
        phase: 'Validated MP3 (pass-through)',
        pct: 100,
      }, [trimmed]);
      return;
    }

    post({ type: 'progress', id, phase: 'Decoding audio', pct: 8 });
    const rendered = await decodeToRendered(buffer);
    post({ type: 'progress', id, phase: 'Encoding MP3', pct: 12 });
    const mp3 = await encodeMp3(id, rendered, bitrateKbps);
    if (cancelled.has(id)) {
      cancelled.delete(id);
      post({ type: 'cancelled', id });
      return;
    }
    if (mp3.length === 0) {
      post({ type: 'cancelled', id });
      return;
    }
    const probe = validateMp3(mp3.buffer as ArrayBuffer);
    if (!probe.ok) throw new Error(probe.reason ?? 'Encoder output failed MPEG validation');
    post(
      {
        type: 'done',
        id,
        buffer: mp3.buffer as ArrayBuffer,
        bitrateKbps,
        sampleRateHz: probe.sampleRateHz ?? TARGET_SR,
        durationSec: Math.round(rendered.duration),
        phase: 'Verified (MPEG frame header OK)',
        pct: 100,
      },
      [mp3.buffer as ArrayBuffer],
    );
  } catch (err) {
    const message =
      err instanceof Error && /decode/i.test(err.message)
        ? 'This browser cannot decode the source format — offering the original file instead.'
        : err instanceof Error
          ? err.message
          : 'Conversion failed';
    post({ type: 'error', id, message });
  }
}

self.onmessage = (e: MessageEvent<WorkerIn>) => {
  const msg = e.data;
  if (msg.type === 'cancel') {
    cancelled.add(msg.id);
    return;
  }
  if (msg.type === 'convert') {
    // decodeAudioData detaches its argument — give it a private copy
    void convert({ ...msg, buffer: msg.buffer });
  }
};
