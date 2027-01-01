import { useLog } from '../lib/log';
import { IconBug, IconX } from './Icons';

/** Full activity log drawer (spec 7.3) — secrets are redacted in log.ts. */
export function DebugPanel() {
  const open = useLog((s) => s.open);
  const setOpen = useLog((s) => s.setOpen);
  const events = useLog((s) => s.events);
  const clear = useLog((s) => s.clear);
  if (!open) return null;
  return (
    <aside className="drawer" aria-label="Activity log" role="dialog">
      <div className="spread" style={{ marginBottom: 10 }}>
        <h2 style={{ margin: 0 }}>Activity log ({events.length})</h2>
        <div className="row">
          <button className="btn-ghost" onClick={clear}>
            Clear
          </button>
          <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close activity log">
            <IconX size={16} />
          </button>
        </div>
      </div>
      <p className="small muted">
        Every external call with status and latency. API keys are redacted before anything is stored.
      </p>
      {events.length === 0 && <p className="muted small">No events yet.</p>}
      {events
        .slice()
        .reverse()
        .map((e, i) => (
          <div key={`${e.ts}_${i}`} className={`log-line ${e.level}`}>
            <span className="muted">{new Date(e.ts).toLocaleTimeString()} [{e.scope}]</span> {e.message}
            {e.latencyMs !== undefined && <span className="muted"> ({e.latencyMs}ms)</span>}
          </div>
        ))}
      <div className="row" style={{ marginTop: 12 }}>
        <IconBug size={14} /> <span className="small muted">SnapTrack debug panel</span>
      </div>
    </aside>
  );
}

export function DebugButton() {
  const setOpen = useLog((s) => s.setOpen);
  return (
    <button className="icon-btn" onClick={() => setOpen(true)} title="Activity log" aria-label="Open activity log">
      <IconBug size={16} />
    </button>
  );
}
