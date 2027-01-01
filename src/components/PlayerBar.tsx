import { usePlayerStore, ytIdOf } from '../player/playerStore';
import { seekTo } from '../player/engine';
import { formatDuration } from '../lib/duration';
import {
  IconNext,
  IconPause,
  IconPlay,
  IconPrev,
  IconRepeat,
  IconShuffle,
  IconVolume,
} from './Icons';

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

/**
 * Persistent player (spec 4.2): play/pause, seek, prev/next, volume, speed,
 * shuffle, repeat (off/one/all), now-playing highlight, mini-bar on mobile.
 * Also hosts the official YouTube embed so playback continues across pages.
 */
export function PlayerBar() {
  const p = usePlayerStore();
  const track = p.queue[p.index];
  if (!track) return null;

  const yt = p.mode === 'youtube' ? ytIdOf(track) : undefined;
  const isYouTube = Boolean(yt);
  const duration = p.durationSec || track.durationSec || 0;

  return (
    <footer className="player-bar" aria-label="Audio player">
      <div className="np">
        {track.artworkUrl ? (
          <img src={track.artworkUrl} alt={`Artwork for ${track.title}`} loading="lazy" />
        ) : (
          <span className="art" aria-hidden="true" />
        )}
        <div className="meta">
          <div className="title">
            {track.title} {p.shuffle && <IconShuffle size={12} />}
          </div>
          <div className="artist">
            {track.artist}
            {isYouTube && ' · YouTube official embed'}
          </div>
        </div>
      </div>

      <div className="player-center">
        <div className="player-controls">
          <button className="icon-btn" onClick={p.toggleShuffle} aria-pressed={p.shuffle} aria-label="Shuffle" title="Shuffle">
            <IconShuffle size={15} />
          </button>
          <button className="icon-btn" onClick={p.prev} aria-label="Previous track">
            <IconPrev size={16} />
          </button>
          <button
            className="icon-btn btn-primary"
            onClick={p.togglePlay}
            aria-label={p.playing ? 'Pause' : 'Play'}
            style={{ width: 44, height: 44 }}
          >
            {p.playing ? <IconPause size={18} /> : <IconPlay size={18} />}
          </button>
          <button className="icon-btn" onClick={p.next} aria-label="Next track">
            <IconNext size={16} />
          </button>
          <button
            className="icon-btn"
            onClick={p.cycleRepeat}
            aria-label={`Repeat: ${p.repeat}`}
            title={`Repeat: ${p.repeat}`}
            style={p.repeat !== 'off' ? { color: 'var(--accent)' } : undefined}
          >
            <IconRepeat size={15} />
            {p.repeat === 'one' && <sup style={{ fontSize: 8 }}>1</sup>}
          </button>
        </div>
        <div className="seek">
          <span>{formatDuration(p.positionSec)}</span>
          <input
            type="range"
            min={0}
            max={Math.max(1, duration)}
            value={Math.min(p.positionSec, duration || p.positionSec)}
            onChange={(e) => seekTo(Number(e.target.value))}
            aria-label="Seek"
            disabled={isYouTube}
            style={isYouTube ? { opacity: 0.4 } : undefined}
          />
          <span>{formatDuration(duration)}</span>
        </div>
        {isYouTube && (
          <div className="small muted" style={{ textAlign: 'center' }}>
            Controls for this track live in the official embed above the list.
          </div>
        )}
      </div>

      <div className="player-side">
        <IconVolume size={15} />
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={p.volume}
          onChange={(e) => p.setVolume(Number(e.target.value))}
          aria-label="Volume"
          disabled={isYouTube}
        />
        <select value={p.speed} onChange={(e) => p.setSpeed(Number(e.target.value))} aria-label="Playback speed" disabled={isYouTube}>
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
        <span className="small muted" aria-live="polite">
          {p.index + 1}/{p.queue.length}
        </span>
      </div>
    </footer>
  );
}

/** The official YouTube embed — rendered inside the Results page panel. */
export function YouTubeEmbedPanel() {
  const p = usePlayerStore();
  const track = p.queue[p.index];
  const yt = track ? ytIdOf(track) : undefined;
  const show = p.mode === 'youtube' && Boolean(yt);
  if (!show || !yt) return null;
  return (
    <div className="card">
      <h2>Now playing — official YouTube embed</h2>
      <iframe
        data-snaptrack-yt
        className="yt-embed"
        title={`Official YouTube player for ${track?.title ?? 'track'}`}
        src={`https://www.youtube-nocookie.com/embed/${yt}?enablejsapi=1&rel=0&origin=${location.origin}`}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
      />
    </div>
  );
}
