/**
 * Player state (spec 7.2c) — queue, shuffle, repeat, speed, volume, modes.
 * Keeps playing while the user browses sections (single audio element owned
 * by the engine, mounted once at app root).
 */
import { create } from 'zustand';
import type { Track } from '../types';

export type RepeatMode = 'off' | 'one' | 'all';
export type PlayMode = 'audio' | 'youtube';

interface PlayerStore {
  queue: Track[];
  index: number;
  playing: boolean;
  positionSec: number;
  durationSec: number;
  volume: number;
  speed: number;
  shuffle: boolean;
  repeat: RepeatMode;
  mode: PlayMode;
  ytVideoId?: string;
  /** now-playing announcements for screen readers (spec 7.5) */
  announcement: string;

  setQueue: (tracks: Track[], startIndex?: number) => void;
  playTrackAt: (index: number) => void;
  playTrack: (t: Track) => void;
  togglePlay: () => void;
  setPlaying: (p: boolean) => void;
  setMode: (m: PlayMode) => void;
  next: () => void;
  prev: () => void;
  seek: (sec: number) => void;
  setPosition: (sec: number) => void;
  setDuration: (sec: number) => void;
  setVolume: (v: number) => void;
  setSpeed: (s: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  announce: (msg: string) => void;
}

function shuffleIndex(len: number, current: number): number {
  if (len <= 1) return 0;
  let i = current;
  while (i === current) i = Math.floor(Math.random() * len);
  return i;
}

export const usePlayerStore = create<PlayerStore>((set, get) => ({
  queue: [],
  index: -1,
  playing: false,
  positionSec: 0,
  durationSec: 0,
  volume: 1,
  speed: 1,
  shuffle: false,
  repeat: 'off',
  mode: 'audio',
  announcement: '',

  setQueue: (tracks, startIndex = 0) => {
    set({ queue: tracks, index: tracks.length ? Math.min(startIndex, tracks.length - 1) : -1 });
    if (tracks.length) get().playTrackAt(get().index);
  },

  playTrackAt: (index) => {
    const { queue } = get();
    if (index < 0 || index >= queue.length) return;
    set({ index });
    // engine.ts subscribes to (queue, index, mode) changes and starts playback.
  },

  playTrack: (t) => {
    const { queue } = get();
    const idx = queue.findIndex((q) => q.id === t.id);
    if (idx >= 0) get().playTrackAt(idx);
    else set({ queue: [...queue, t], index: queue.length });
  },

  togglePlay: () => set((s) => ({ playing: !s.playing })),
  setPlaying: (playing) => set({ playing }),
  setMode: (mode) => set({ mode }),

  next: () => {
    const { queue, index, shuffle, repeat } = get();
    if (!queue.length) return;
    if (shuffle) {
      get().playTrackAt(shuffleIndex(queue.length, index));
      return;
    }
    if (index + 1 < queue.length) get().playTrackAt(index + 1);
    else if (repeat === 'all') get().playTrackAt(0);
    else set({ playing: false });
  },

  prev: () => {
    const { index } = get();
    if (get().positionSec > 3) {
      get().seek(0);
      return;
    }
    if (index - 1 >= 0) get().playTrackAt(index - 1);
    else get().seek(0);
  },

  seek: (sec) => set({ positionSec: Math.max(0, sec) }),
  setPosition: (positionSec) => set({ positionSec }),
  setDuration: (durationSec) => set({ durationSec }),
  setVolume: (volume) => set({ volume: Math.min(1, Math.max(0, volume)) }),
  setSpeed: (speed) => set({ speed }),
  toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),
  cycleRepeat: () =>
    set((s) => ({ repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off' })),
  announce: (announcement) => set({ announcement }),
}));

/** YouTube videoId for a track, if any source found one. */
export function ytIdOf(t: Track | undefined): string | undefined {
  const yt = t?.sources.find((s) => s.sourceId === 'youtube');
  return yt?.result.externalId;
}
