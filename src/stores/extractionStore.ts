/**
 * Extraction state (spec 7.2a) — owns the uploaded image, the OCR pipeline
 * and the editable confirmation table. Fully separate from search state.
 */
import { create } from 'zustand';
import type { ExtractedTrack } from '../types';
import { ocrImage } from '../ocr/ocr';
import { bestLyricHint, parseTracks } from '../ocr/trackParser';
import type { OcrLine } from '../ocr/ocr';
import { toast } from '../lib/toast';
import { logError, logInfo } from '../lib/log';

export type ExtractionStatus = 'idle' | 'validating' | 'ocr' | 'parsing' | 'ready' | 'error';

const MAX_BYTES = 15 * 1024 * 1024;
const MIN_SIDE = 480;

/** Magic-byte sniffing — never trust the file extension (spec 7.7). */
function sniffType(bytes: Uint8Array): string | null {
  const b = bytes;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return 'webp';
  if (b[0] === 0x42 && b[1] === 0x4d) return 'bmp';
  const brand = String.fromCharCode(b[8] ?? 0, b[9] ?? 0, b[10] ?? 0, b[11] ?? 0);
  if (brand === 'ftyp') return 'heic';
  return null;
}

interface ExtractionStore {
  status: ExtractionStatus;
  phase: string;
  pct: number;
  imagePreview?: string;
  imageName?: string;
  imageSizeBytes?: number;
  imageWidth?: number;
  imageHeight?: number;
  ocrPasses: string[];
  rows: ExtractedTrack[];
  lyricHint?: string;
  /** raw lines of the best OCR pass — kept for debugging/test harness only */
  lastOcrLines: OcrLine[];
  error?: string;
  lastFile?: File | Blob;

  setFile: (file: File | Blob) => Promise<void>;
  rerunOcr: () => Promise<void>;
  patchRow: (id: string, patch: Partial<ExtractedTrack>) => void;
  removeRow: (id: string) => void;
  addRow: () => void;
  toggleRow: (id: string) => void;
  setLyricHint: (hint: string) => void;
  reset: () => void;
  /** deterministic seeding for e2e tests (bypasses OCR) */
  seed: (rows: ExtractedTrack[]) => void;
}

function validate(file: File | Blob, bytes: Uint8Array, w: number, h: number): string | null {
  if (file.size > MAX_BYTES) return 'Image is larger than 15 MB — please compress it first.';
  const kind = sniffType(bytes);
  if (!kind) return 'Unsupported image type. Use JPG, PNG, WEBP, BMP or HEIC.';
  if (kind === 'heic')
    return 'HEIC detected — most browsers cannot decode it. Export a JPG/PNG from your Photos app first.';
  if (w < MIN_SIDE || h < MIN_SIDE) return `Resolution too low (${w}x${h}). Minimum is 480x480 px.`;
  return null;
}

async function runOcrAndParse(file: File | Blob, set: (patch: Partial<ExtractionStore>) => void): Promise<void> {
  try {
    set({ status: 'ocr', phase: 'Starting OCR engine', pct: 2, error: undefined });
    const passes = await ocrImage(file, (phase, pct) => set({ phase, pct }));
    set({ ocrPasses: passes.map((p) => `${p.pass}: ${p.lines.length} lines @ ${Math.round(p.meanConf)}% conf`) });
    const best = passes[passes.length - 1];
    set({ status: 'parsing', phase: 'Parsing tracklist', pct: 95 });
    await new Promise((r) => setTimeout(r, 0));
    const lines: OcrLine[] = best?.lines ?? [];
    set({ lastOcrLines: lines });
    const rows = parseTracks(lines);
    if (!rows.length) {
      set({
        status: 'error',
        error: 'No tracks were recognized. Try a clearer photo, or add rows manually below the image.',
      });
      return;
    }
    set({ rows, lyricHint: bestLyricHint(lines, rows), status: 'ready', phase: 'Done', pct: 100 });
    logInfo('ocr', `Extracted ${rows.length} candidate track(s) in ${passes.length} pass(es)`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'OCR failed';
    set({ status: 'error', error: msg, phase: 'Failed', pct: 0 });
    logError('ocr', msg);
    toast.error(msg);
  }
}

export const useExtraction = create<ExtractionStore>((set, get) => ({
  status: 'idle',
  phase: '',
  pct: 0,
  ocrPasses: [],
  rows: [],
  lastOcrLines: [],

  setFile: async (file) => {
    try {
      set({
        status: 'validating',
        phase: 'Validating image',
        pct: 1,
        rows: [],
        lyricHint: undefined,
        error: undefined,
        ocrPasses: [],
        lastOcrLines: [],
        lastFile: file,
      });
      const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      const url = URL.createObjectURL(file);
      const img = new Image();
      const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
        img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
        img.onerror = () => reject(new Error('Cannot read image dimensions'));
        img.src = url;
      });
      URL.revokeObjectURL(url);
      const problem = validate(file, bytes, dims.w, dims.h);
      if (problem) {
        set({ status: 'error', error: problem, phase: 'Rejected', pct: 0 });
        return;
      }
      set({
        imagePreview: url,
        imageName: file instanceof File ? file.name : 'pasted-image',
        imageSizeBytes: file.size,
        imageWidth: dims.w,
        imageHeight: dims.h,
      });
      await runOcrAndParse(file, (patch) => set(patch));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Image failed';
      set({ status: 'error', error: msg, phase: 'Failed', pct: 0 });
    }
  },

  rerunOcr: async () => {
    const f = get().lastFile;
    if (!f) return;
    await runOcrAndParse(f, (patch) => set(patch));
  },

  patchRow: (id, patch) =>
    set((s) => ({ rows: s.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) })),
  removeRow: (id) => set((s) => ({ rows: s.rows.filter((r) => r.id !== id) })),
  addRow: () =>
    set((s) => ({
      rows: [
        ...s.rows,
        {
          id: `ex_manual_${Date.now().toString(36)}`,
          enabled: true,
          title: '',
          artist: '',
          album: '',
          confidence: 'low' as const,
        },
      ],
    })),
  toggleRow: (id) =>
    set((s) => ({ rows: s.rows.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)) })),
  setLyricHint: (lyricHint) => set({ lyricHint }),
  reset: () =>
    set({
      status: 'idle',
      phase: '',
      pct: 0,
      imagePreview: undefined,
      imageName: undefined,
      imageSizeBytes: undefined,
      imageWidth: undefined,
      imageHeight: undefined,
      ocrPasses: [],
      rows: [],
      lastOcrLines: [],
      lyricHint: undefined,
      error: undefined,
      lastFile: undefined,
    }),
  seed: (rows) => set({ rows, status: 'ready', phase: 'Seeded (e2e)', pct: 100 }),
}));

export function enabledRows(): ExtractedTrack[] {
  return useExtraction.getState().rows.filter((r) => r.enabled && r.title.trim().length > 0);
}
