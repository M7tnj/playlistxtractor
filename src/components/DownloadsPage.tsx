import { useEffect } from 'react';
import { useDownloads } from '../download/downloadStore';
import { formatDuration } from '../lib/duration';

/** Downloads page (spec 4.3): completed items with re-download/save-as/delete. */
export function DownloadsPage() {
  const records = useDownloads((s) => s.records);
  const tasks = useDownloads((s) => s.tasks);
  const refresh = useDownloads((s) => s.refresh);
  const remove = useDownloads((s) => s.remove);
  const saveAs = useDownloads((s) => s.saveAs);
  const cancel = useDownloads((s) => s.cancel);
  const clearAll = useDownloads((s) => s.clearAll);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const taskList = Object.values(tasks);

  return (
    <section className="page-enter" aria-label="Downloads">
      <h1>Downloads</h1>
      <p className="muted small">
        MP3 conversion runs entirely in your browser (Web Audio decode → lame encoder in a Web Worker, verified with
        an MPEG frame-header check). Files are kept in IndexedDB for this session.
      </p>

      {taskList.map((t) => (
        <div key={t.trackId} className="card">
          <div className="spread">
            <div>
              <strong>{t.title}</strong>
              <div className="small muted">
                {t.phase} — {t.pct}%
              </div>
              <div className="progressbar" style={{ marginTop: 8, width: 260 }}>
                <div style={{ width: `${t.pct}%` }} />
              </div>
            </div>
            {t.cancelable && (
              <button onClick={() => cancel(t.trackId)}>Cancel conversion</button>
            )}
          </div>
        </div>
      ))}

      {records.length === 0 && taskList.length === 0 && (
        <div className="card">
          <p className="muted">No downloads yet. Only tracks with a legitimately downloadable source show a “Download .mp3” button.</p>
        </div>
      )}

      {records.map((r) => (
        <div key={r.id} className="card">
          <div className="spread">
            <div>
              <strong>
                {r.artist !== 'UNKNOWN' ? `${r.artist} — ` : ''}
                {r.title}
              </strong>
              <div className="small muted">
                {r.filename} · {(r.sizeBytes / 1024 / 1024).toFixed(2)} MB · {r.bitrateKbps} kbps ·{' '}
                {formatDuration(r.durationSec)} · {new Date(r.createdAt).toLocaleTimeString()}
              </div>
            </div>
            <div className="row">
              <button onClick={() => void saveAs(r.id)}>Save as…</button>
              <button onClick={() => void saveAs(r.id)}>Re-download</button>
              <button className="btn-danger" onClick={() => void remove(r.id)}>
                Delete
              </button>
            </div>
          </div>
        </div>
      ))}

      {records.length > 1 && (
        <button className="btn-danger" onClick={() => void clearAll()}>
          Clear all ({records.length})
        </button>
      )}
    </section>
  );
}
