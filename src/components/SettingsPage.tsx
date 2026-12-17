import { useSettings } from '../settings/settingsStore';
import { CONNECTOR_META } from '../connectors';
import { clearCache, cacheSize } from '../lib/cache';
import { historyDb } from '../lib/idb';
import { toast } from '../lib/toast';
import { useState } from 'react';
import type { Bitrate, ThemeChoice } from '../settings/settingsStore';

/**
 * Settings / API Keys (spec 3.3, 5.1, 9.3): theme, bitrate, per-connector
 * keys stored ONLY in this visitor's localStorage, source toggles, and the
 * optional self-hosted proxy field for non-CORS APIs.
 */
export function SettingsPage() {
  const settings = useSettings((s) => s.settings);
  const keys = useSettings((s) => s.keys);
  const st = useSettings();
  const [cacheCount, setCacheCount] = useState(cacheSize());

  return (
    <section className="page-enter" aria-label="Settings">
      <h1>Settings</h1>

      <div className="card">
        <h2>Appearance</h2>
        <div className="row">
          {(['system', 'light', 'dark'] as ThemeChoice[]).map((t) => (
            <button key={t} onClick={() => st.setTheme(t)} className={settings.theme === t ? 'btn-primary' : ''} aria-pressed={settings.theme === t}>
              {t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
        <p className="small muted">System follows your OS preference; the choice persists in localStorage.</p>
      </div>

      <div className="card">
        <h2>MP3 download bitrate</h2>
        <div className="row">
          {([128, 192, 320] as Bitrate[]).map((b) => (
            <button key={b} onClick={() => st.setBitrate(b)} className={settings.bitrate === b ? 'btn-primary' : ''} aria-pressed={settings.bitrate === b}>
              {b} kbps
            </button>
          ))}
        </div>
        <p className="small muted">Default 320 kbps @ 44.1 kHz. Applied when converting non-MP3 sources to MP3 in the worker.</p>
      </div>

      <div className="card settings-keys">
        <h2>API keys — bring your own</h2>
        <p className="small muted">
          Keys are stored ONLY in your browser’s localStorage, never committed, never bundled, never logged, and sent
          only to the API’s own HTTPS endpoint. Connectors without a key work out of the box.
        </p>
        <table className="kv-table">
          <thead>
            <tr>
              <th>Source</th>
              <th>Key / status</th>
              <th>Get a key</th>
              <th>Enabled</th>
            </tr>
          </thead>
          <tbody>
            {CONNECTOR_META.map((m) => (
              <tr key={m.id}>
                <td>
                  <strong>{m.label}</strong>
                  <div className="small muted">Tier {m.tier} · {m.transportNote ?? (m.corsEnabled ? 'CORS' : 'needs proxy')}</div>
                </td>
                <td>
                  {m.requiresKey ? (
                    <div className="row" style={{ flexWrap: 'nowrap' }}>
                      <input
                        type="password"
                        placeholder={m.keyLabel ?? 'API key'}
                        value={keys[m.id] ?? ''}
                        onChange={(e) => st.setKey(m.id, e.target.value)}
                        autoComplete="off"
                        aria-label={`${m.label} API key`}
                      />
                      {keys[m.id] && (
                        <button onClick={() => st.clearKey(m.id)} aria-label={`Clear ${m.label} key`}>
                          Clear
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="badge success">zero configuration</span>
                  )}
                </td>
                <td>
                  {m.keyHelpUrl ? (
                    <a href={m.keyHelpUrl} target="_blank" rel="noreferrer">
                      get free key ↗
                    </a>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                <td>
                  <input
                    type="checkbox"
                    checked={settings.enabledSources[m.id] ?? !m.disabledByDefault}
                    onChange={(e) => st.setSourceEnabled(m.id, e.target.checked)}
                    aria-label={`Enable ${m.label}`}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Self-hosted proxy (optional)</h2>
        <p className="small muted">
          Every shipped connector is browser-callable (CORS or official JSONP) — no proxy is used or bundled. If you
          add a custom connector to a non-CORS API, point it at your own proxy here and add the proxy origin to the
          CSP in <code>index.html</code>. See README “Optional: self-hosted proxy”.
        </p>
        <input
          type="text"
          placeholder="https://my-proxy.example.com"
          value={settings.proxyUrl}
          onChange={(e) => st.setProxyUrl(e.target.value)}
          aria-label="Self-hosted proxy base URL"
          style={{ width: '100%' }}
        />
      </div>

      <div className="card">
        <h2>Data & privacy</h2>
        <div className="row">
          <button
            onClick={() => {
              clearCache();
              setCacheCount(0);
              toast.success('Query cache cleared.');
            }}
          >
            Clear query cache ({cacheCount})
          </button>
          <button
            onClick={() => {
              void historyDb.clear();
              toast.success('Search history cleared.');
            }}
          >
            Clear search history
          </button>
        </div>
        <p className="small muted">
          Images and searches are processed in YOUR browser — no upload server exists. API keys never leave your
          device except to the API they belong to.
        </p>
      </div>
    </section>
  );
}
