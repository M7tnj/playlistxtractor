/**
 * Download state (spec 7.2d) + client-side MP3 pipeline.
 * - fetches only from sources whose connector exposed downloadUrl (legal)
 * - converts via the mp3 Web Worker (progress + cancel)
 * - persists completed items in IndexedDB; saves via File System Access API
 *   when available, anchor fallback otherwise.
 * Compliance: when no legal download exists we do NOT rip — we surface
 * official links instead (handled in the Results UI).
 */
import { create } from 'zustand';
import type { Track } from '../types';
import { downloadsDb, type DownloadRecord } from '../lib/idb';
import { useSettings } from '../settings/settingsStore';
import { toast } from '../lib/toast';
import { logInfo, logWarn } from '../lib/log';
import { formatDuration } from '../lib/duration';

export interface DownloadTask {
  trackId: string;
  title: string;
  phase: string;
  pct: number;
  cancelable: boolean;
}

interface DownloadStore {
  tasks: Record<string, DownloadTask>;
  records: DownloadRecord[];
  patchTask: (trackId: string, phase: string, pct: number) => void;
  refresh: () => Promise<void>;
  downloadTrack: (t: Track) => Promise<void>;
  cancel: (trackId: string) => void;
  remove: (id: string) => Promise<void>;
  saveAs: (id: string) => Promise<void>;
  clearAll: () => Promise<void>;
}

let worker: Worker | null = null;
function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./mp3.worker.ts', import.meta.url), { type: 'module' });
  return worker;
}

const pending = new Map<
  string,
  {
    resolve: (v: {
      buffer: ArrayBuffer;
      bitrateKbps?: number;
      sampleRateHz?: number;
      durationSec?: number;
      original: boolean;
    }) => void;
    reject: (e: Error) => void;
  }
>();

type ConvertResult = {
  buffer: ArrayBuffer;
  bitrateKbps?: number;
  sampleRateHz?: number;
  durationSec?: number;
  original: boolean;
};

function callWorker(msg: Parameters<Worker['postMessage']>[0]): Promise<ConvertResult> {
  return new Promise((resolve, reject) => {
    const w = getWorker();
    const id = (msg as { id: string }).id;
    pending.set(id, { resolve, reject });
    w.onmessage = (e: MessageEvent) => {
      const d = e.data as {
        type: string;
        id: string;
        pct?: number;
        phase?: string;
        buffer?: ArrayBuffer;
        bitrateKbps?: number;
        sampleRateHz?: number;
        durationSec?: number;
        original?: boolean;
        message?: string;
      };
      if (d.type === 'progress') {
        useDownloads.getState().patchTask(d.id, d.phase ?? 'Working', d.pct ?? 0);
        return;
      }
      const p = pending.get(d.id);
      if (!p) return;
      pending.delete(d.id);
      if (d.type === 'done' && d.buffer) {
        p.resolve({
          buffer: d.buffer,
          bitrateKbps: d.bitrateKbps,
          sampleRateHz: d.sampleRateHz,
          durationSec: d.durationSec,
          original: Boolean(d.original),
        });
      } else if (d.type === 'cancelled') {
        p.reject(new Error('cancelled'));
      } else {
        p.reject(new Error(d.message ?? 'Conversion failed'));
      }
    };
    w.postMessage(msg);
  });
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^\w\s.\-()&]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'snaptrack-track';
}

async function saveBlob(blob: Blob, filename: string): Promise<void> {
  const w = window as unknown as { showSaveFilePicker?: (opts: unknown) => Promise<FileSystemFileHandle> };
  if (w.showSaveFilePicker) {
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: 'MP3 audio', accept: { 'audio/mpeg': ['.mp3'] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      /* fall through to anchor */
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const useDownloads = create<DownloadStore>((set, get) => ({
  tasks: {},
  records: [],

  patchTask: (trackId, phase, pct) =>
    set((s) => ({
      tasks: {
        ...s.tasks,
        [trackId]: { ...(s.tasks[trackId] ?? { trackId, title: '', cancelable: true }), phase, pct },
      },
    })),

  refresh: async () => {
    const all = await downloadsDb.all();
    set({ records: (all ?? []).sort((a, b) => b.createdAt - a.createdAt) });
  },

  downloadTrack: async (t) => {
    const src = t.downloadUrl;
    if (!src) {
      toast.warn('This track has no legally downloadable source — use the official links instead.');
      return;
    }
    const bitrate = useSettings.getState().settings.bitrate;
    const id = t.id;
    set((s) => ({
      tasks: { ...s.tasks, [id]: { trackId: id, title: t.title, phase: 'Fetching audio', pct: 2, cancelable: true } },
    }));
    try {
      logInfo('download', `Fetching ${src}`);
      let blob: Blob;
      try {
        const res = await fetch(src);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        blob = await res.blob();
      } catch (fetchErr) {
        // CORS or network — offer the ORIGINAL file via direct navigation.
        logWarn('download', `Direct fetch failed (${(fetchErr as Error).message}) — offering original file`);
        get().patchTask(id, 'Original file (no conversion)', 100);
        toast.warn(`"${t.title}": the source blocked direct fetching, so the ORIGINAL file is offered (no MP3 conversion).`);
        const a = document.createElement('a');
        a.href = src;
        a.download = sanitizeFilename(`${t.artist} - ${t.title}.mp3`);
        a.rel = 'noopener';
        a.target = '_blank';
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      }

      get().patchTask(id, 'Converting to MP3', 5);
      const buf = await blob.arrayBuffer();
      const result = await callWorker({ type: 'convert', id, buffer: buf, mime: blob.type || 'application/octet-stream', bitrateKbps: bitrate });
      const outBlob = new Blob([result.buffer], { type: 'audio/mpeg' });
      const filename = sanitizeFilename(`${t.artist === 'UNKNOWN' ? '' : t.artist + ' - '}${t.title}.mp3`);
      const rec: DownloadRecord = {
        id: `${id}_${Date.now().toString(36)}`,
        trackId: id,
        title: t.title,
        artist: t.artist,
        filename,
        mime: 'audio/mpeg',
        sizeBytes: outBlob.size,
        bitrateKbps: result.bitrateKbps ?? bitrate,
        durationSec: result.durationSec ?? t.durationSec ?? 0,
        blob: outBlob,
        createdAt: Date.now(),
      };
      await downloadsDb.put(rec);
      await get().refresh();
      await saveBlob(outBlob, filename);
      toast.success(`Saved ${filename} — ${formatDuration(rec.durationSec)} @ ${rec.bitrateKbps} kbps`);
      logInfo('download', `Saved ${filename} (${(outBlob.size / 1024 / 1024).toFixed(1)} MB, ${rec.bitrateKbps} kbps)`);
    } catch (err) {
      if ((err as Error).message === 'cancelled') {
        toast.info(`Conversion of "${t.title}" cancelled.`);
      } else {
        const msg = (err as Error).message;
        if (/cannot decode/i.test(msg)) {
          toast.warn(`"${t.title}": ${msg}`);
          const a = document.createElement('a');
          a.href = t.downloadUrl ?? '';
          a.download = sanitizeFilename(`${t.artist} - ${t.title}`);
          document.body.appendChild(a);
          a.click();
          a.remove();
        } else {
          toast.error(`Download failed: ${msg}`);
          logWarn('download', msg);
        }
      }
    } finally {
      set((s) => {
        const tasks = { ...s.tasks };
        delete tasks[id];
        return { tasks };
      });
    }
  },

  cancel: (trackId) => {
    const w = getWorker();
    w.postMessage({ type: 'cancel', id: trackId });
    get().patchTask(trackId, 'Cancelling…', get().tasks[trackId]?.pct ?? 0);
  },

  remove: async (id) => {
    await downloadsDb.delete(id);
    await get().refresh();
  },

  saveAs: async (id) => {
    const rec = (await downloadsDb.get(id)) ?? get().records.find((r) => r.id === id);
    if (!rec) return;
    await saveBlob(rec.blob, rec.filename);
  },

  clearAll: async () => {
    const all = get().records;
    for (const r of all) await downloadsDb.delete(r.id);
    await get().refresh();
  },
}));
