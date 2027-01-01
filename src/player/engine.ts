/**
 * Audio engine — owns the single HTMLAudioElement + YouTube embed bridge.
 * Subscribes to playerStore and keeps the element in sync. Playback uses
 * ONLY authorized streams (public stream URLs from legal/free sources) or
 * the official YouTube iframe embed (enablejsapi, youtube-nocookie).
 */
import { usePlayerStore, ytIdOf } from './playerStore';
import type { Track } from '../types';
import { formatDuration } from '../lib/duration';

let audio: HTMLAudioElement | null = null;

function ensureAudio(): HTMLAudioElement {
  if (audio) return audio;
  audio = new Audio();
  // Keep the element in the DOM: improves testability and some browsers'
  // autoplay/MediaSession handling; visually hidden.
  audio.style.display = 'none';
  document.body.appendChild(audio);
  audio.crossOrigin = 'anonymous'; // needed when we later fingerprint previews
  audio.preload = 'metadata';
  const st = usePlayerStore.getState();
  audio.volume = st.volume;
  audio.playbackRate = st.speed;

  audio.addEventListener('timeupdate', () => {
    usePlayerStore.getState().setPosition(audio?.currentTime ?? 0);
  });
  audio.addEventListener('durationchange', () => {
    if (Number.isFinite(audio?.duration)) usePlayerStore.getState().setDuration(audio?.duration ?? 0);
  });
  audio.addEventListener('ended', () => {
    const { repeat } = usePlayerStore.getState();
    if (repeat === 'one') {
      audio!.currentTime = 0;
      void audio!.play();
    } else {
      usePlayerStore.getState().next();
    }
  });
  audio.addEventListener('error', () => {
    const t = currentTrack();
    if (t) {
      usePlayerStore.getState().announce(`Playback error for ${t.title}`);
    }
    usePlayerStore.getState().setPlaying(false);
  });
  return audio;
}

function currentTrack(): Track | undefined {
  const { queue, index } = usePlayerStore.getState();
  return queue[index];
}

/** Minimal official-embed bridge: play/pause via postMessage (enablejsapi). */
function ytCommand(func: 'playVideo' | 'pauseVideo'): void {
  const iframe = document.querySelector<HTMLIFrameElement>('iframe[data-snaptrack-yt]');
  iframe?.contentWindow?.postMessage(
    JSON.stringify({ event: 'command', func, args: [] }),
    '*',
  );
}

let lastKey = '';

function loadCurrent(): void {
  const st = usePlayerStore.getState();
  const t = currentTrack();
  if (!t) return;

  const yt = ytIdOf(t);
  const canStream = Boolean(t.streamUrl);
  const wantMode = !canStream && yt ? 'youtube' : 'audio';

  const key = `${t.id}|${t.streamUrl ?? ''}|${yt ?? ''}|${wantMode}`;
  if (key !== lastKey) {
    lastKey = key;
    st.setMode(wantMode);
    st.setPosition(0);
    st.setDuration(t.durationSec ?? 0);
    if (wantMode === 'audio' && t.streamUrl) {
      const el = ensureAudio();
      el.src = t.streamUrl;
      el.playbackRate = st.speed;
      el.volume = st.volume;
      el.load();
    }
    st.announce(`Now playing: ${t.title}${t.artist ? ` by ${t.artist}` : ''}`);
    setMediaSession(t);
  }

  if (st.playing) {
    if (wantMode === 'audio' && audio) void audio.play().catch(() => st.setPlaying(false));
    if (wantMode === 'youtube') ytCommand('playVideo');
  }
}

// React to store changes
usePlayerStore.subscribe((state, prev) => {
  const trackKey = `${state.queue[state.index]?.id ?? ''}|${state.index}`;
  const prevTrackKey = `${prev.queue[prev.index]?.id ?? ''}|${prev.index}`;
  if (trackKey !== prevTrackKey || state.playing !== prev.playing) loadCurrent();
  if (state.playing !== prev.playing) {
    const t = currentTrack();
    const yt = ytIdOf(t);
    if (state.mode === 'youtube' && yt) {
      ytCommand(state.playing ? 'playVideo' : 'pauseVideo');
    } else if (audio) {
      if (state.playing) void audio.play().catch(() => usePlayerStore.getState().setPlaying(false));
      else audio.pause();
    }
  }
  if (audio) {
    if (state.volume !== prev.volume) audio.volume = state.volume;
    if (state.speed !== prev.speed) audio.playbackRate = state.speed;
    if (state.positionSec !== prev.positionSec && Math.abs(audio.currentTime - state.positionSec) > 0.6) {
      audio.currentTime = state.positionSec;
    }
  }
});

/** Seek needs imperative access (the slider calls this). */
export function seekTo(sec: number): void {
  const st = usePlayerStore.getState();
  st.setPosition(sec);
  if (st.mode === 'audio' && audio) audio.currentTime = sec;
}

export function setMediaSession(t: Track): void {
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: t.title,
      artist: t.artist,
      album: t.album || 'SnapTrack',
      artwork: t.artworkUrl ? [{ src: t.artworkUrl, sizes: '300x300' }] : [],
    });
  } catch {
    /* unsupported artwork */
  }
}

export function nowPlayingLabel(): string {
  const t = currentTrack();
  if (!t) return 'Nothing playing';
  return `${t.title} — ${t.artist} (${formatDuration(usePlayerStore.getState().positionSec)} / ${formatDuration(
    usePlayerStore.getState().durationSec,
  )})`;
}
