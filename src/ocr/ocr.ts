/**
 * OCR pipeline (spec 2.1-2.4): Tesseract.js WASM, lazily imported with
 * lazy-loaded language data. First pass runs 'eng' (fast); if the text
 * reveals other scripts, a second pass re-runs with the right languages.
 * If confidence is low, the enhanced (deskewed/binarized) canvas is used.
 */
import { createWorker } from 'tesseract.js';
import { detectScript } from '../lib/text';
import { logInfo } from '../lib/log';
import { enhance, estimateSkew, loadImage, toCanvas } from './preprocess';

export interface OcrWord {
  text: string;
  x0: number;
  x1: number;
}

export interface OcrLine {
  text: string;
  conf: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** word-level boxes — let the parser drop cover-art / button junk by position */
  words?: OcrWord[];
}

export interface OcrPassResult {
  lines: OcrLine[];
  text: string;
  meanConf: number;
  pass: string;
  langs: string;
}

export type OcrProgress = (phase: string, pct: number) => void;

let workerPromise: Promise<import('tesseract.js').Worker> | null = null;
let workerLangs = '';

interface RecogData {
  text: string;
  confidence?: number;
  blocks?: unknown;
  lines?: unknown;
}

function flattenLines(data: RecogData): OcrLine[] {
  const out: OcrLine[] = [];
  const blocks = data.blocks as
    | {
        paragraphs?: {
          lines?: {
            text?: string;
            confidence?: number;
            bbox?: { x0: number; y0: number; x1: number; y1: number };
            words?: { text?: string; bbox?: { x0: number; x1: number } }[];
          }[];
        }[];
      }[]
    | null
    | undefined;
  if (Array.isArray(blocks)) {
    for (const b of blocks) {
      for (const p of b.paragraphs ?? []) {
        for (const l of p.lines ?? []) {
          if (!l.text?.trim()) continue;
          const words = (l.words ?? [])
            .filter((w) => w.text?.trim())
            .map((w) => ({ text: w.text!.trim(), x0: w.bbox?.x0 ?? 0, x1: w.bbox?.x1 ?? 0 }));
          out.push({
            text: l.text.trim(),
            conf: l.confidence ?? 0,
            x0: l.bbox?.x0 ?? 0,
            y0: l.bbox?.y0 ?? 0,
            x1: l.bbox?.x1 ?? 0,
            y1: l.bbox?.y1 ?? 0,
            words: words.length ? words : undefined,
          });
        }
      }
    }
  }
  // Legacy shape fallback
  if (!out.length && Array.isArray(data.lines)) {
    for (const l of data.lines as { text: string; confidence: number; bbox: Record<string, number> }[]) {
      if (!l.text?.trim()) continue;
      out.push({
        text: l.text.trim(),
        conf: l.confidence ?? 0,
        x0: l.bbox?.x0 ?? 0,
        y0: l.bbox?.y0 ?? 0,
        x1: l.bbox?.x1 ?? 0,
        y1: l.bbox?.y1 ?? 0,
      });
    }
  }
  return out;
}

async function getWorker(langs: string, onProgress: OcrProgress) {
  if (workerPromise && workerLangs === langs) return workerPromise;
  if (workerPromise) {
    const old = await workerPromise;
    await old.terminate();
  }
  workerLangs = langs;
  workerPromise = createWorker(langs, 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'loading language traineddata' || m.status === 'initializing api') {
        onProgress('Loading OCR language data', Math.round(m.progress * 100));
      } else if (m.status === 'recognizing text') {
        onProgress('Reading image', Math.round(m.progress * 100));
      }
    },
  });
  return workerPromise;
}

async function runPass(canvas: HTMLCanvasElement, langs: string, onProgress: OcrProgress, passName: string): Promise<OcrPassResult> {
  const worker = await getWorker(langs, onProgress);
  const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true });
  const lines = flattenLines(data as RecogData);
  const meanConf = lines.length ? lines.reduce((a, l) => a + l.conf, 0) / lines.length : 0;
  return { lines, text: data.text ?? '', meanConf, pass: passName, langs };
}

/**
 * Full extraction pipeline for one image:
 *  1) fast pass with 'eng' on the upscaled canvas
 *  2) if non-Latin scripts detected → re-run with the matching languages
 *  3) if mean confidence < 70 → re-run on an enhanced (deskewed + binarized) canvas
 */
export async function ocrImage(file: File | Blob, onProgress: OcrProgress): Promise<OcrPassResult[]> {
  onProgress('Preparing image', 5);
  const img = await loadImageSafe(file);
  const base = toCanvas(img);
  const passes: OcrPassResult[] = [];

  const first = await runPass(base, 'eng', onProgress, 'initial (eng)');
  passes.push(first);
  logInfo('ocr', `Initial pass: ${first.lines.length} lines, mean confidence ${first.meanConf.toFixed(0)}`);

  // Multi-language handling (spec 2.4)
  const scripts = new Set<string>([detectScript(first.text)]);
  for (const l of first.lines) scripts.add(detectScript(l.text));
  scripts.delete('en');
  const extraLangs = [...scripts].filter((s) => ['ru', 'ar', 'hi', 'zh', 'ja', 'ko'].includes(s));
  if (extraLangs.length) {
    const langs = ['eng', ...extraLangs].join('+');
    onProgress('Detected non-Latin scripts — re-reading', 10);
    const second = await runPass(base, langs, onProgress, `multi-language (${langs})`);
    if (second.meanConf > first.meanConf - 5) passes.push(second);
  }

  const bestSoFar = passes[passes.length - 1];
  if (bestSoFar.meanConf < 70 && bestSoFar.lines.length > 0) {
    onProgress('Low confidence — enhancing image', 10);
    const skew = estimateSkew(base);
    const { canvas: enhanced } = enhance(base, skew);
    const third = await runPass(enhanced, bestSoFar.langs, onProgress, `enhanced (${bestSoFar.langs})`);
    if (third.meanConf > bestSoFar.meanConf) passes.push(third);
  }

  return passes;
}

/** HEIC etc. may fail decode; surface a clear error. */
async function loadImageSafe(file: File | Blob): Promise<HTMLImageElement> {
  try {
    return await loadImage(file);
  } catch {
    throw new Error(
      'This browser cannot decode the image format (HEIC may be unsupported). Try a JPG/PNG/WebP screenshot instead.',
    );
  }
}
