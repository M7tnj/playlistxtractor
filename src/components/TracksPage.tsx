import { useEffect, useRef, useState } from 'react';
import { useExtraction } from '../stores/extractionStore';
import { searchAll } from '../search/orchestrator';
import { useSearchStore } from '../stores/searchStore';
import { IconPlus, IconTrash } from './Icons';
import { buildShareLink } from '../deep/deepSearch';
import { toast } from '../lib/toast';
import { parseDuration, formatDuration } from '../lib/duration';
import type { ExtractedTrack } from '../types';

/**
 * Extracted Tracks page (spec 2.5): the editable confirmation table with
 * per-row confidence, toggles, manual rows, and the search kickoff.
 */
export function TracksPage() {
  const ex = useExtraction();
  const running = useSearchStore((s) => s.running);
  const [searching, setSearching] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  // Share-link ingestion (Deep Search stage D5)
  useEffect(() => {
    const m = location.hash.match(/share=([A-Za-z0-9+/=_-]+)/);
    if (!m) return;
    try {
      const data = JSON.parse(decodeURIComponent(atob(m[1]))) as { t: string; a?: string; al?: string; d?: number };
      if (data.t) {
        useExtraction.getState().addRow();
        const rows = useExtraction.getState().rows;
        const row = rows[rows.length - 1];
        if (row) {
          useExtraction.getState().patchRow(row.id, {
            title: data.t,
            artist: data.a ?? 'UNKNOWN',
            album: data.al ?? '',
            durationSec: data.d,
          });
          toast.info('Shared search loaded — confirm and run it.');
        }
      }
    } catch {
      /* ignore malformed share links */
    }
  }, []);

  const startSearch = () => {
    const list = ex.rows.filter((r) => r.enabled && r.title.trim());
    if (!list.length) {
      toast.warn('No enabled rows — toggle at least one track on.');
      return;
    }
    const ac = new AbortController();
    abortRef.current = ac;
    setSearching(true);
    void searchAll(list, ac.signal).finally(() => setSearching(false));
  };

  const empty = ex.rows.length === 0;

  return (
    <section className="page-enter" aria-label="Extracted tracks">
      <h1>Confirm extracted tracks</h1>
      <p className="muted small">
        Fix any field, toggle rows off, or delete false positives. Detection confidence per row shows what
        to double-check. Artists that were not detected stay marked UNKNOWN instead of a silent guess.
      </p>

      {ex.status !== 'ready' && (
        <div className="card">
          <h2>No extraction yet</h2>
          <p className="muted">Upload a tracklist image first, or add rows manually below.</p>
          <a href="#/">Go to Upload →</a>
        </div>
      )}

      {ex.status === 'ready' && (
        <>
          <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
            <table className="track-table">
              <thead>
                <tr>
                  <th style={{ width: 36 }}>#</th>
                  <th>Track title</th>
                  <th>Artist</th>
                  <th>Album</th>
                  <th style={{ width: 100 }}>Length</th>
                  <th style={{ width: 90 }}>Language</th>
                  <th style={{ width: 110 }}>Confidence</th>
                  <th style={{ width: 90 }}>On</th>
                  <th style={{ width: 44 }} aria-label="Remove" />
                </tr>
              </thead>
              <tbody>
                {ex.rows.map((r, i) => (
                  <Row key={r.id} row={r} index={i + 1} />
                ))}
              </tbody>
            </table>
          </div>

          <div className="row" style={{ marginBottom: 16 }}>
            <button onClick={() => ex.addRow()}>
              <IconPlus size={14} /> Add row
            </button>
            {ex.lyricHint && (
              <span className="badge warning" title="A lyric-looking line was detected and will be used by Deep Search D2">
                Lyric hint: “{ex.lyricHint.slice(0, 60)}…”
              </span>
            )}
          </div>

          <div className="card">
            <div className="spread">
              <div>
                <h2 style={{ marginBottom: 4 }}>
                  {ex.rows.filter((r) => r.enabled && r.title.trim()).length} of {ex.rows.length} rows enabled
                </h2>
                <span className="muted small">Search runs Tier 1 → 2 → 3 with per-connector timeouts and caching.</span>
              </div>
              <div className="row">
                <button onClick={startSearch} disabled={searching || empty} className="btn-primary">
                  {searching ? 'Searching…' : 'Search these tracks'}
                </button>
                {searching && (
                  <button onClick={() => abortRef.current?.abort()}>Cancel</button>
                )}
                {running && !searching && <span className="badge accent">Search in progress</span>}
              </div>
            </div>
            <p className="small muted" style={{ marginBottom: 0 }}>
              Need to ask a community instead?{' '}
              <a
                href={buildShareLink({
                  title: ex.rows.find((r) => r.enabled)?.title ?? '',
                  artist: ex.rows.find((r) => r.enabled)?.artist,
                })}
                target="_blank"
                rel="noreferrer"
              >
                Copy/share this search
              </a>{' '}
              (Deep Search D5 link).
            </p>
          </div>
        </>
      )}

      {ex.status !== 'ready' && (
        <div className="card">
          <ManualRows />
        </div>
      )}
    </section>
  );
}

/** Manual rows are available even without OCR (spec 2.5 "add rows manually"). */
function ManualRows() {
  const ex = useExtraction();
  if (ex.rows.length === 0) {
    return (
      <button onClick={() => ex.addRow()}>
        <IconPlus size={14} /> Add a track manually
      </button>
    );
  }
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="track-table">
        <tbody>
          {ex.rows.map((r, i) => (
            <Row key={r.id} row={r} index={i + 1} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Row({ row, index }: { row: ExtractedTrack; index: number }) {
  const ex = useExtraction();
  return (
    <tr className={row.enabled ? undefined : 'off'}>
      <td className="muted">{row.trackNo ?? index}</td>
      <td>
        <input
          type="text"
          value={row.title}
          aria-label={`Track ${index} title`}
          onChange={(e) => ex.patchRow(row.id, { title: e.target.value })}
        />
      </td>
      <td>
        <input
          type="text"
          value={row.artist}
          aria-label={`Track ${index} artist`}
          onChange={(e) => ex.patchRow(row.id, { artist: e.target.value || 'UNKNOWN' })}
        />
      </td>
      <td>
        <input
          type="text"
          value={row.album}
          aria-label={`Track ${index} album`}
          onChange={(e) => ex.patchRow(row.id, { album: e.target.value })}
        />
      </td>
      <td>
        <input
          type="text"
          defaultValue={row.durationSec !== undefined ? formatDuration(row.durationSec) : (row.durationRaw ?? '')}
          aria-label={`Track ${index} length (e.g. 3:45)`}
          placeholder="3:45"
          onBlur={(e) => {
            const sec = parseDuration(e.target.value);
            ex.patchRow(row.id, { durationSec: sec ?? undefined, durationRaw: e.target.value });
          }}
        />
      </td>
      <td className="muted small">{row.lang ?? '—'}</td>
      <td>
        <span className={`badge ${row.confidence}`}>{row.confidence}</span>
        {row.ocrConf !== undefined && <span className="small muted"> {row.ocrConf}%</span>}
      </td>
      <td>
        <input
          type="checkbox"
          checked={row.enabled}
          onChange={() => ex.toggleRow(row.id)}
          aria-label={`Include track ${index} in search`}
        />
      </td>
      <td>
        <button className="icon-btn" onClick={() => ex.removeRow(row.id)} aria-label={`Remove track ${index}`}>
          <IconTrash size={14} />
        </button>
      </td>
    </tr>
  );
}
