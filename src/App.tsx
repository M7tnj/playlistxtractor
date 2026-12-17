import { lazy, Suspense, useEffect, useState } from 'react';
import { useSearchStore } from './stores/searchStore';
import { usePlayerStore } from './player/playerStore';
import { useExtraction } from './stores/extractionStore';

const UploadPage = lazy(() => import('./components/UploadPage').then((m) => ({ default: m.UploadPage })));
const TracksPage = lazy(() => import('./components/TracksPage').then((m) => ({ default: m.TracksPage })));
const SearchBoardPage = lazy(() => import('./components/SearchBoardPage').then((m) => ({ default: m.SearchBoardPage })));
const ResultsPage = lazy(() => import('./components/ResultsPage').then((m) => ({ default: m.ResultsPage })));
const DownloadsPage = lazy(() => import('./components/DownloadsPage').then((m) => ({ default: m.DownloadsPage })));
const SettingsPage = lazy(() => import('./components/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const ThemeToggle = lazy(() => import('./components/ThemeToggle').then((m) => ({ default: m.ThemeToggle })));
const DebugButton = lazy(() => import('./components/DebugPanel').then((m) => ({ default: m.DebugButton })));
const DebugPanel = lazy(() => import('./components/DebugPanel').then((m) => ({ default: m.DebugPanel })));
const PlayerBar = lazy(() => import('./components/PlayerBar').then((m) => ({ default: m.PlayerBar })));
const Toasts = lazy(() => import('./components/Toasts').then((m) => ({ default: m.Toasts })));

const ROUTES = ['/', '/tracks', '/search', '/results', '/downloads', '/settings'];

/**
 * App shell: header + hash-routed pages + persistent player bar + toasts +
 * debug drawer + footer. Player keeps playing across sections (spec 4.2).
 */
export function App() {
  const route = useHashRoute();
  const progress = useSearchStore((s) => s.progress);
  const running = useSearchStore((s) => s.running);
  const announcement = usePlayerStore((s) => s.announcement);
  const enabledCount = useExtraction((s) => s.rows.filter((r) => r.enabled).length);
  const [offline, setOffline] = useState(!navigator.onLine);

  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const nav: [string, string][] = [
    ['/', 'Upload / Scan'],
    ['/tracks', enabledCount ? `Tracks (${enabledCount})` : 'Tracks'],
    ['/search', running ? `Search ${progress.done}/${progress.total}` : 'Search status'],
    ['/results', 'Results & Player'],
    ['/downloads', 'Downloads'],
    ['/settings', 'Settings'],
  ];

  return (
    <div className="app">
      <header className="header">
        <a className="logo" href="#/">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M4 20V4h4l8 10V4h4v16h-4L8 10v10z" />
          </svg>
          SnapTrack
        </a>
        <nav className="nav" aria-label="Main">
          {nav.map(([href, label]) => (
            <a key={href} href={`#${href}`} className={route === href ? 'active' : undefined} aria-current={route === href ? 'page' : undefined}>
              {label}
            </a>
          ))}
        </nav>
        <div className="header-actions">
          {offline && <span className="offline-pill">Offline</span>}
          <Suspense fallback={null}>
            <ThemeToggle />
            <DebugButton />
          </Suspense>
        </div>
      </header>

      <main className="page">
        <Suspense fallback={<p className="muted">Loading…</p>}>
          {route === '/' && <UploadPage onDone={(r) => (window.location.hash = `#${r}`)} />}
          {route === '/tracks' && <TracksPage />}
          {route === '/search' && <SearchBoardPage />}
          {route === '/results' && <ResultsPage />}
          {route === '/downloads' && <DownloadsPage />}
          {route === '/settings' && <SettingsPage />}
          {!ROUTES.includes(route) && (
            <div className="card">
              <h2>Page not found</h2>
              <p className="muted">
                Unknown route {route}. Use the navigation above. Deep links like <code>#/results</code> and{' '}
                <code>#/downloads</code> survive reloads thanks to hash routing.
              </p>
            </div>
          )}
        </Suspense>
      </main>

      <footer className="footer">
        <span>
          SnapTrack v{__APP_VERSION__}+{__COMMIT_SHA__} — MIT licensed · runs 100% in your browser
        </span>
        <span>
          Play & download only from sources that permit it — see <a href="#/settings">Settings</a>
        </span>
      </footer>

      <Suspense fallback={null}>
        <PlayerBar />
        <Toasts />
        <DebugPanel />
      </Suspense>

      {/* Screen-reader announcements for now-playing + search progress (spec 7.5) */}
      <div className="sr-only" role="status" aria-live="polite">
        {announcement || (running ? `Searching track ${progress.done + 1} of ${progress.total}` : '')}
      </div>
    </div>
  );
}

function useHashRoute(): string {
  const [hash, setHash] = useState(() => window.location.hash.slice(1).split('?')[0] || '/');
  useEffect(() => {
    const onHash = () => setHash(window.location.hash.slice(1).split('?')[0] || '/');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return hash;
}
