import { useEffect } from 'react';
import { useSearchStore } from '../stores/searchStore';
import { enabledRows, useExtraction } from '../stores/extractionStore';
import { searchAll } from '../search/orchestrator';
import { CONNECTOR_META } from '../connectors';
import { useRef } from 'react';

const STATE_LABEL: Record<string, string> = {
  idle: 'idle',
  searching: 'searching',
  found: 'found',
  not_found: 'not found',
  error: 'error',
  rate_limited: 'rate-limited',
  degraded: 'degraded',
  disabled: 'disabled',
};

const TIER_DESC: Record<number, string> = {
  1: 'Metadata & catalog databases — validate + normalize the query',
  2: 'Streaming platforms & legal libraries — playable streams / embeds / downloads',
  3: 'Social & community sources — identification, alternate titles, enrichment',
};

/**
 * Live connector board (spec 3.3): per-connector state, latency and result
 * count — the separated architecture made visible.
 */
export function SearchBoardPage() {
  const statuses = useSearchStore((s) => s.statuses);
  const running = useSearchStore((s) => s.running);
  const progress = useSearchStore((s) => s.progress);
  const startedAt = useSearchStore((s) => s.startedAt);
  const finishedAt = useSearchStore((s) => s.finishedAt);
  const tracks = useSearchStore((s) => s.tracks);
  const exRows = useExtraction((s) => s.rows);
  const abortRef = useRef<AbortController | null>(null);

  // Auto-start when the Upload page dispatched the quick-search event.
  useEffect(() => {
    const onStart = () => {
      const list = enabledRows();
      if (list.length && !useSearchStore.getState().running) {
        const ac = new AbortController();
        abortRef.current = ac;
        void searchAll(list, ac.signal);
      }
    };
    window.addEventListener('snaptrack:start-search', onStart);
    return () => window.removeEventListener('snaptrack:start-search', onStart);
  }, []);

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : running ? 4 : 0;
  const elapsed = finishedAt && startedAt ? ((finishedAt - startedAt) / 1000).toFixed(1) : startedAt ? ((Date.now() - startedAt) / 1000).toFixed(0) : null;
  const confirmed = tracks.filter((t) => t.confidence >= 80).length;
  const probable = tracks.filter((t) => t.confidence >= 55 && t.confidence < 80).length;

  return (
    <section className="page-enter" aria-label="Search status">
      <h1>Search status</h1>
      <div className="spread" style={{ marginBottom: 16 }}>
        <div className="row">
          {running ? (
            <>
              <button
                onClick={() => {
                  abortRef.current?.abort();
                }}
              >
                Cancel search
              </button>
              <span className="badge accent">
                Track {Math.min(progress.done + 1, progress.total)}/{progress.total}
              </span>
            </>
          ) : (
            <button
              className="btn-primary"
              disabled={!exRows.some((r) => r.enabled && r.title.trim())}
              onClick={() => {
                const ac = new AbortController();
                abortRef.current = ac;
                void searchAll(enabledRows(), ac.signal);
              }}
            >
              {tracks.length ? 'Re-run search' : 'Start search'}
            </button>
          )}
          {elapsed && <span className="muted small">{elapsed}s elapsed</span>}
        </div>
        <div className="row">
          <span className="badge success">{confirmed} confirmed</span>
          <span className="badge warning">{probable} probable</span>
          <a href="#/results">Results & player →</a>
        </div>
      </div>

      <div className="progressbar" style={{ marginBottom: 8 }} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div style={{ width: `${pct}%` }} />
      </div>
      <p className="small muted" aria-live="polite">
        {running ? `Searching ${progress.total} track(s)…` : progress.total ? `Finished — ${progress.done}/${progress.total} tracks processed.` : 'Idle. Tiers run sequentially; connectors within a tier run in parallel with 8s timeouts.'}
      </p>

      {[1, 2, 3].map((tier) => (
        <div key={tier}>
          <div className="tier-heading">
            <h2 style={{ margin: 0 }}>Tier {tier}</h2>
            <span className="muted small">{TIER_DESC[tier]}</span>
          </div>
          <div className="board">
            {CONNECTOR_META.filter((m) => m.tier === tier).map((m) => {
              const st = statuses[m.id] ?? { id: m.id, state: 'idle' as const, resultCount: 0 };
              return (
                <div key={m.id} className={`connector-card state-${st.state}`}>
                  <div className="spread" style={{ marginBottom: 4 }}>
                    <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                      <span className="state-dot" aria-hidden="true" />
                      <strong>{m.label}</strong>
                    </div>
                    <span className="badge">{STATE_LABEL[st.state] ?? st.state}</span>
                  </div>
                  <div className="small muted">
                    {m.capabilities.join(' · ')} — {m.transportNote ?? (m.corsEnabled ? 'CORS' : 'proxy required')}
                  </div>
                  <div className="small" style={{ marginTop: 6 }}>
                    {st.latencyMs !== undefined && <span className="muted">{st.latencyMs} ms · </span>}
                    <span>{st.resultCount} result(s)</span>
                    {st.message && <span className="muted"> · {st.message}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}
