import { useRef, useState } from 'react';
import { useSearchStore } from '../stores/searchStore';
import { usePlayerStore } from '../player/playerStore';
import { useDownloads } from '../download/downloadStore';
import { formatDuration, parseDuration } from '../lib/duration';
import { runDeepSearch, buildShareLink } from '../deep/deepSearch';
import { recordMic, fingerprintFromBlob, FINGERPRINT_MATCH_THRESHOLD } from '../deep/d4Fingerprint';
import { toast } from '../lib/toast';
import { IconChevron, IconDownload, IconLink, IconMic, IconPlay, IconPause, IconShuffle } from './Icons';
import type { SourceResult, Track, TrackQuery } from '../types';

const ROW_APPROX_PX = 104;
const VIEWPORT_PX = 720;

export function ResultsPage() {
  const tracks = useSearchStore((s) => s.tracks);
  const running = useSearchStore((s) => s.running);
  const virtualized = tracks.length > 60;
  const [scrollTop, setScrollTop] = useState(0);
  const start = virtualized ? Math.max(0, Math.floor(scrollTop / ROW_APPROX_PX) - 2) : 0;
  const end = virtualized ? Math.min(tracks.length, start + Math.ceil(VIEWPORT_PX / ROW_APPROX_PX) + 6) : tracks.length;
  const visible = tracks.slice(start, end);

  if (tracks.length === 0 && !running) {
    return (
      <section className="page-enter">
        <h1>Results & player</h1>
        <div className="card">
          <h2>Nothing searched yet</h2>
          <p className="muted">Extract tracks from an image, confirm them, then run the search.</p>
          <a className="btn-primary" style={{ display: 'inline-block', padding: '7px 14px', borderRadius: 8 }} href="#/tracks">
            Go to extracted tracks →
          </a>
        </div>
      </section>
    );
  }

  const list = (
    <div
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      style={virtualized ? { maxHeight: VIEWPORT_PX, overflowY: 'auto' as const } : undefined}
    >
      {start > 0 && <div style={{ height: start * ROW_APPROX_PX }} />}
      {visible.map((t) => (
        <ResultRow key={t.id} track={t} />
      ))}
      {end < tracks.length && <div style={{ height: (tracks.length - end) * ROW_APPROX_PX }} />}
    </div>
  );

  return (
    <section className="page-enter" aria-label="Results and player">
      <div className="spread">
        <h1>Results & player</h1>
        <div className="row">
          <span className="badge success">{tracks.filter((t) => t.confidence >= 80).length} confirmed</span>
          <span className="badge warning">{tracks.filter((t) => t.confidence >= 55 && t.confidence < 80).length} probable</span>
          <span className="badge">{tracks.filter((t) => t.confidence < 55).length} not found yet</span>
        </div>
      </div>
      <p className="muted small">
        Play uses authorized streams or official embeds only. “Download .mp3” appears exclusively when a source
        licenses downloads (free/legal libraries, artist-authorized pages). For subscription catalogs we show the
        official link instead — we never rip.
      </p>
      {list}
    </section>
  );
}

function ResultRow({ track }: { track: Track }) {
  const [expanded, setExpanded] = useState(false);
  const player = usePlayerStore();
  const playing = player.queue[player.index]?.id === track.id && player.playing;
  const task = useDownloads((s) => s.tasks[track.id]);
  const [deepOpen, setDeepOpen] = useState(false);
  const notFound = track.confidence < 55;

  return (
    <div className={`result-row ${player.queue[player.index]?.id === track.id ? 'playing' : ''}`}>
      <img
        className="art"
        src={track.artworkUrl}
        alt={track.artworkUrl ? `Artwork for ${track.title}` : 'No artwork available'}
        loading="lazy"
        onError={(e) => ((e.target as HTMLImageElement).style.visibility = 'hidden')}
      />
      <div style={{ minWidth: 0 }}>
        <div className="row" style={{ flexWrap: 'nowrap', gap: 8 }}>
          <strong style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{track.title}</strong>
          <ConfidenceBadge confidence={track.confidence} />
        </div>
        <div className="small muted">
          {track.artist}
          {track.album ? ` — ${track.album}` : ''} {track.durationSec ? `· ${formatDuration(track.durationSec)}` : ''}
          {track.bestSourceId ? ` · best: ${track.bestSourceId}` : ''}
          {track.deepStatus === 'probable' && <span className="badge warning" style={{ marginLeft: 6 }}>possible match — please verify</span>}
        </div>
        <div className="actions" style={{ justifyContent: 'flex-start', marginTop: 8 }}>
          <button
            className="icon-btn"
            aria-label={playing ? `Pause ${track.title}` : `Play ${track.title}`}
            onClick={() => {
              if (playing) player.setPlaying(false);
              else {
                const queue = useSearchStore.getState().tracks;
                const idx = queue.findIndex((q) => q.id === track.id);
                player.setQueue(queue, idx >= 0 ? idx : 0);
              }
            }}
          >
            {playing ? <IconPause size={16} /> : <IconPlay size={16} />}
          </button>
          {track.downloadUrl ? (
            <button onClick={() => void useDownloads.getState().downloadTrack(track)} disabled={Boolean(task)}>
              <IconDownload size={14} /> {task ? `${task.phase} ${task.pct}%` : 'Download .mp3'}
            </button>
          ) : task ? (
            <button disabled>{task.phase} {task.pct}%</button>
          ) : null}
          <button onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
            <IconChevron size={14} /> Sources ({track.sources.length})
          </button>
          {!notFound && !track.downloadUrl && track.pageUrl && (
            <a href={track.pageUrl} target="_blank" rel="noreferrer" className="badge accent">
              <IconLink size={12} /> Available on {track.bestSourceId}
            </a>
          )}
        </div>
        {expanded && <SourcesDetail track={track} />}
        {notFound && <NotFoundPanel track={track} open={deepOpen} setOpen={setDeepOpen} />}
      </div>
      <div />
    </div>
  );
}

function ConfidenceBadge({ confidence }: { confidence: number }) {
  const v = confidence >= 80 ? 'high' : confidence >= 55 ? 'medium' : 'low';
  const label = confidence >= 80 ? 'confirmed' : confidence >= 55 ? 'probable' : 'not found yet';
  return <span className={`badge ${v}`}>{label} {confidence}</span>;
}

function SourcesDetail({ track }: { track: Track }) {
  if (!track.sources.length) return <div className="sources-detail muted">No source returned a candidate for this track.</div>;
  return (
    <div className="sources-detail">
      {track.sources.map((s, i) => (
        <div key={`${s.sourceId}_${i}`} className="spread" style={{ padding: '3px 0' }}>
          <span>
            <span className="badge">{s.tier === 1 ? 'T1' : s.tier === 2 ? 'T2' : 'T3'}</span>{' '}
            <strong>{s.sourceLabel}</strong> — “{s.result.title}”{s.result.artist ? ` by ${s.result.artist}` : ''}
          </span>
          <span>
            <span className={`badge ${s.verdict === 'confirmed' ? 'success' : s.verdict === 'probable' ? 'warning' : 'error'}`}>
              {s.score} {s.verdict}
            </span>
          </span>
        </div>
      ))}
      {track.deepLog && (
        <details style={{ marginTop: 8 }}>
          <summary className="small muted">Deep Search stage report</summary>
          {track.deepLog.map((d, i) => (
            <div key={i} className="small" style={{ marginTop: 6 }}>
              <strong>{d.stage}</strong> {d.ran ? 'ran' : 'skipped'} — {d.summary}
              {d.detail && <pre className="small muted" style={{ whiteSpace: 'pre-wrap', margin: '4px 0' }}>{d.detail}</pre>}
            </div>
          ))}
        </details>
      )}
    </div>
  );
}

/** "Not found yet" state (spec 4.4): Deep Search trigger + manual query editor. */
function NotFoundPanel({ track, open, setOpen }: { track: Track; open: boolean; setOpen: (v: boolean) => void }) {
  return (
    <div style={{ marginTop: 10 }}>
      <div className="row">
        <button onClick={() => setOpen(!open)} className="btn-primary">
          <IconShuffle size={14} /> {open ? 'Hide Deep Search' : 'Run Deep Search'}
        </button>
        <span className="muted small">Escalating pipeline: query rewriting → fuzzy pass → community pass → audio fingerprint → human-in-the-loop.</span>
      </div>
      {open && <DeepSearchPanel track={track} />}
    </div>
  );
}

function DeepSearchPanel({ track }: { track: Track }) {
  const [query, setQuery] = useState<TrackQuery>({
    title: track.title,
    artist: track.artist === 'UNKNOWN' ? undefined : track.artist,
    durationSec: track.durationSec,
  });
  const [log, setLog] = useState<Track['deepLog']>([]);
  const [busy, setBusy] = useState(false);
  const [candidates, setCandidates] = useState<SourceResult[]>([]);
  const [recState, setRecState] = useState<string>('');
  const abortRef = useRef<AbortController | null>(null);

  const run = async (options?: Parameters<typeof runDeepSearch>[3]) => {
    setBusy(true);
    try {
      const ac = new AbortController();
      abortRef.current = ac;
      const updated = await runDeepSearch(track, query, ac.signal, options);
      setLog(updated.deepLog ?? []);
      setCandidates(updated.sources.filter((s) => s.verdict !== 'discarded').slice(0, 3).map((s) => s.result));
      toast.info(`Deep Search finished — best ${updated.confidence}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card" style={{ marginTop: 10, background: 'var(--surface-2)' }}>
      <h2>Deep Search — “harder algorithm”</h2>
      <div className="row" style={{ marginBottom: 10 }}>
        <input
          type="text"
          value={query.title}
          aria-label="Manual query: title"
          onChange={(e) => setQuery({ ...query, title: e.target.value })}
          placeholder="Title"
        />
        <input
          type="text"
          value={query.artist ?? ''}
          aria-label="Manual query: artist"
          onChange={(e) => setQuery({ ...query, artist: e.target.value || undefined })}
          placeholder="Artist"
        />
        <input
          type="text"
          defaultValue={query.durationSec ? formatDuration(query.durationSec) : ''}
          aria-label="Manual query: duration"
          placeholder="3:45"
          style={{ width: 90 }}
          onBlur={(e) => setQuery({ ...query, durationSec: parseDuration(e.target.value) ?? undefined })}
        />
        <button className="btn-primary" disabled={busy} onClick={() => void run()}>
          {busy ? 'Running…' : 'Run D1–D3 + D5'}
        </button>
      </div>

      <div className="row" style={{ marginBottom: 10 }}>
        <button
          disabled={busy || recState.startsWith('Recording')}
          onClick={async () => {
            try {
              setRecState('Recording 12s…');
              const blob = await recordMic(12, (left) => setRecState(`Recording ${left}s… keep the melody playing`));
              setRecState('Fingerprinting…');
              await run({ reference: blob });
              setRecState('Done');
            } catch (err) {
              setRecState('Mic unavailable');
              toast.error(`Microphone: ${(err as Error).message}`);
            }
          }}
        >
          <IconMic size={14} /> Hum / record 12s
        </button>
        <label className="btn-ghost" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          Upload audio/video clip
          <input
            type="file"
            accept="audio/*,video/*"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setRecState('Fingerprinting clip…');
              const fp = await fingerprintFromBlob(f).catch(() => null);
              if (fp) await run({ reference: fp });
              else toast.error('Could not decode that clip in this browser.');
              setRecState('Done');
            }}
          />
        </label>
        <a href={buildShareLink(query)} target="_blank" rel="noreferrer" className="badge accent">
          <IconLink size={12} /> Share this search
        </a>
        {recState && <span className="small muted">{recState}</span>}
      </div>
      <p className="small muted">
        Fingerprint stage D4 compares your reference against top candidates’ authorized preview audio (threshold{' '}
        {Math.round(FINGERPRINT_MATCH_THRESHOLD * 100)}% similarity). Only D4 or your explicit pick (D5) can confirm a match.
      </p>

      {candidates.length > 0 && (
        <div>
          <h3>Top candidates — pick the right one (D5)</h3>
          {candidates.map((c) => (
            <div key={`${c.sourceId}:${c.externalId}`} className="spread small" style={{ padding: '4px 0' }}>
              <span>
                <strong>{c.title}</strong> {c.artist ? `— ${c.artist}` : ''} <span className="badge">{c.sourceLabel}</span>
              </span>
              <button
                onClick={() =>
                  void run({ userPick: { sourceId: c.sourceId, externalId: c.externalId } }).then(() => toast.success('Marked as confirmed (user pick)'))
                }
              >
                This is it
              </button>
            </div>
          ))}
        </div>
      )}

      {log && log.length > 0 && (
        <details style={{ marginTop: 8 }} open>
          <summary className="small muted">Stage report</summary>
          {log.map((d, i) => (
            <div key={i} className="small" style={{ marginTop: 6 }}>
              <strong>{d.stage}</strong> {d.ran ? 'ran' : 'skipped'} — {d.summary}
              {d.detail && <pre className="small muted" style={{ whiteSpace: 'pre-wrap', margin: '4px 0' }}>{d.detail}</pre>}
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
