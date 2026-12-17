/**
 * Search orchestration state (spec 7.2b) — lives completely apart from
 * extraction, player and download state. The orchestrator writes here;
 * components read here.
 */
import { create } from 'zustand';
import type { ConnectorStatus, DeepStageReport, Track } from '../types';
import { CONNECTOR_META } from '../connectors';

interface SearchStore {
  statuses: Record<string, ConnectorStatus>;
  tracks: Track[];
  running: boolean;
  progress: { done: number; total: number };
  startedAt?: number;
  finishedAt?: number;

  initStatuses: () => void;
  patchStatus: (id: string, patch: Partial<ConnectorStatus>) => void;
  upsertTrack: (t: Track) => void;
  patchTrack: (id: string, patch: Partial<Track>) => void;
  setRunning: (running: boolean) => void;
  setProgress: (done: number, total: number) => void;
  markStarted: () => void;
  markFinished: () => void;
  reset: () => void;
}

function initialStatus(id: string): ConnectorStatus {
  return { id, state: 'idle', resultCount: 0 };
}

export const useSearchStore = create<SearchStore>((set) => ({
  statuses: Object.fromEntries(CONNECTOR_META.map((m) => [m.id, initialStatus(m.id)])),
  tracks: [],
  running: false,
  progress: { done: 0, total: 0 },
  startedAt: undefined,
  finishedAt: undefined,

  initStatuses: () =>
    set({ statuses: Object.fromEntries(CONNECTOR_META.map((m) => [m.id, initialStatus(m.id)])) }),
  patchStatus: (id, patch) =>
    set((s) => ({ statuses: { ...s.statuses, [id]: { ...s.statuses[id], ...patch } } })),
  upsertTrack: (t) =>
    set((s) => {
      const idx = s.tracks.findIndex((x) => x.id === t.id);
      if (idx === -1) return { tracks: [...s.tracks, t] };
      const tracks = [...s.tracks];
      tracks[idx] = t;
      return { tracks };
    }),
  patchTrack: (id, patch) =>
    set((s) => ({
      tracks: s.tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    })),
  setRunning: (running) => set({ running }),
  setProgress: (done, total) => set({ progress: { done, total } }),
  markStarted: () => set({ startedAt: Date.now(), finishedAt: undefined }),
  markFinished: () => set({ finishedAt: Date.now() }),
  reset: () =>
    set({
      statuses: Object.fromEntries(CONNECTOR_META.map((m) => [m.id, initialStatus(m.id)])),
      tracks: [],
      running: false,
      progress: { done: 0, total: 0 },
      startedAt: undefined,
      finishedAt: undefined,
    }),
}));

export type { DeepStageReport };
