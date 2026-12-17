/**
 * DEEP SEARCH STAGE D4 — audio fingerprint fallback (the "harder algorithm").
 *
 * How it works, honestly scoped: a lightweight spectral-band fingerprint
 * (64 log-spaced bands, mean energy per frame window) is computed from
 *   (a) a 10+ second mic recording the user hums/plays, or a short audio/video
 *       clip they upload, and
 *   (b) the authorized preview/stream audio of the top probable candidates.
 * Cosine similarity ranks candidates. No third-party fingerprint service is
 * called; everything is computed locally with Web Audio.
 */

export interface Fingerprint {
  bands: Float32Array;
  sampleRate: number;
  durationSec: number;
}

const BANDS = 64;
const FMIN = 60;
const FMAX = 8000;
const WINDOW = 4096;
const HOP = 2048;

/** Minimal radix-2 FFT (real input, power-of-two size). */
function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let k = 0; k < len / 2; k++) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const vRe = re[i + k + len / 2] * curRe - im[i + k + len / 2] * curIm;
        const vIm = re[i + k + len / 2] * curIm + im[i + k + len / 2] * curRe;
        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + len / 2] = uRe - vRe;
        im[i + k + len / 2] = uIm - vIm;
        const nRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nRe;
      }
    }
  }
}

function bandEdges(sampleRate: number): number[] {
  const edges: number[] = [];
  for (let b = 0; b <= BANDS; b++) {
    edges.push(Math.round(FMIN * Math.pow(FMAX / FMIN, b / BANDS)));
  }
  return edges.filter((f) => f < sampleRate / 2);
}

export function fingerprintAudioBuffer(buf: AudioBuffer): Fingerprint {
  const sr = buf.sampleRate;
  const edges = bandEdges(sr);
  const mono = buf.getChannelData(0);
  const accum = new Float64Array(edges.length - 1);
  let frames = 0;

  const re = new Float32Array(WINDOW);
  const im = new Float32Array(WINDOW);
  for (let start = 0; start + WINDOW < mono.length; start += HOP) {
    for (let i = 0; i < WINDOW; i++) {
      const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (WINDOW - 1))); // Hann
      re[i] = mono[start + i] * w;
      im[i] = 0;
    }
    fft(re, im);
    for (let b = 0; b < edges.length - 1; b++) {
      const lo = Math.floor((edges[b] * WINDOW) / sr);
      const hi = Math.max(lo + 1, Math.floor((edges[b + 1] * WINDOW) / sr));
      let energy = 0;
      for (let k = lo; k < hi && k < WINDOW / 2; k++) {
        energy += Math.sqrt(re[k] * re[k] + im[k] * im[k]);
      }
      accum[b] += energy / (hi - lo);
    }
    frames++;
  }

  const bands = new Float32Array(accum.length);
  for (let b = 0; b < accum.length; b++) bands[b] = frames ? accum[b] / frames : 0;
  // Log-compress + normalize
  let norm = 0;
  for (let b = 0; b < bands.length; b++) {
    bands[b] = Math.log10(1 + bands[b]);
    norm += bands[b] * bands[b];
  }
  norm = Math.sqrt(norm) || 1;
  for (let b = 0; b < bands.length; b++) bands[b] /= norm;

  return { bands, sampleRate: sr, durationSec: buf.duration };
}

export function fingerprintFromBlob(blob: Blob): Promise<Fingerprint> {
  return blob.arrayBuffer().then(async (arrayBuffer) => {
    const ctx = new OfflineAudioContext(1, 1, 44100);
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    return fingerprintAudioBuffer(decoded);
  });
}

export async function fingerprintFromUrl(url: string, signal?: AbortSignal): Promise<Fingerprint> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Fetch ${res.status}`);
  return fingerprintFromBlob(await res.blob());
}

/** Cosine similarity (both vectors are unit-normalized → dot product). */
export function fingerprintSimilarity(a: Fingerprint, b: Fingerprint): number {
  const n = Math.min(a.bands.length, b.bands.length);
  let dot = 0;
  for (let i = 0; i < n; i++) dot += a.bands[i] * b.bands[i];
  return dot;
}

export const FINGERPRINT_MATCH_THRESHOLD = 0.82;

/** Record N seconds from the microphone. */
export async function recordMic(seconds: number, onTick?: (left: number) => void): Promise<Blob> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const rec = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => chunks.push(e.data);
  const done = new Promise<Blob>((resolve) => {
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      resolve(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
    };
  });
  rec.start();
  for (let left = seconds; left > 0; left--) {
    onTick?.(left);
    await new Promise((r) => setTimeout(r, 1000));
  }
  rec.stop();
  return done;
}
