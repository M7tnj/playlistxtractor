import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { useSettings } from './settings/settingsStore';
import './theme/tokens.css';
import './theme/app.css';

declare global {
   
  var __APP_VERSION__: string;
   
  var __COMMIT_SHA__: string;
}

/** Friendly full-page error when opened from file:// (spec 9.4). */
if (location.protocol === 'file:') {
  document.getElementById('root')!.innerHTML = `
    <div style="font-family: system-ui; max-width: 560px; margin: 15vh auto; padding: 0 20px; line-height: 1.6">
      <h1 style="font-size: 22px">SnapTrack cannot run from file://</h1>
      <p>Static hosting is required (GitHub Pages, Netlify, any web server) because the app loads
      its OCR engine and connector modules over HTTPS with a strict Content-Security-Policy.</p>
      <p><b>Use the GitHub Pages URL:</b> open this app from
      <code>https://&lt;owner&gt;.github.io/&lt;repo&gt;/</code> — or run <code>npm run dev</code> locally.</p>
    </div>`;
} else {
  applyTheme();
  listenForSystemTheme();
  setupE2eBridge();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

/**
 * Deterministic e2e/demo hook (documented, test-only): when the app is opened
 * with `e2e=1` in the hash, tests and CI environments can seed the extraction
 * table or inject a fully-searched track state without any network.
 */
function setupE2eBridge(): void {
  if (!window.location.hash.includes('e2e=1')) return;
  (window as unknown as Record<string, unknown>).__snaptrackSeed = (rows: unknown) => {
    void import('./stores/extractionStore').then((m) => m.useExtraction.getState().seed(rows as never));
  };
  (window as unknown as Record<string, unknown>).__snaptrackInject = (track: unknown) => {
    void Promise.all([import('./stores/searchStore'), import('./types')]).then(([store]) => {
      store.useSearchStore.getState().upsertTrack(track as never);
    });
  };
  /** Read-only dump used by the OCR test harness (no behavior change). */
  (window as unknown as Record<string, unknown>).__snaptrackDump = () => {
    void import('./stores/extractionStore').then((m) => {
      const s = m.useExtraction.getState();
      (window as unknown as Record<string, unknown>).__snaptrackDumpData = {
        status: s.status,
        error: s.error,
        ocrPasses: s.ocrPasses,
        lyricHint: s.lyricHint,
        rows: s.rows,
        lastOcrLines: s.lastOcrLines,
      };
    });
  };
  /** Read-only dump of search orchestration state (test harness). */
  (window as unknown as Record<string, unknown>).__snaptrackSearchDump = () => {
    void import('./stores/searchStore').then((m) => {
      const s = m.useSearchStore.getState();
      (window as unknown as Record<string, unknown>).__snaptrackSearchData = {
        running: s.running,
        progress: s.progress,
        finishedAt: s.finishedAt,
        statuses: Object.values(s.statuses),
        tracks: s.tracks.map((t) => ({
          id: t.id,
          title: t.title,
          artist: t.artist,
          album: t.album,
          durationSec: t.durationSec,
          confidence: t.confidence,
          bestSourceId: t.bestSourceId,
          streamUrl: t.streamUrl,
          downloadUrl: t.downloadUrl,
          pageUrl: t.pageUrl,
          deepStatus: t.deepStatus,
          sources: t.sources.map((src) => ({
            sourceId: src.sourceId,
            score: src.score,
            verdict: src.verdict,
            title: src.result.title,
            artist: src.result.artist,
          })),
        })),
      };
    });
  };
}

/** Theme resolution: explicit choice wins, else system preference (spec 5.1). */
function applyTheme(): void {
  const choice = useSettings.getState().settings.theme;
  if (choice === 'system') {
    document.documentElement.removeAttribute('data-theme');
  } else {
    document.documentElement.dataset.theme = choice;
  }
}

function listenForSystemTheme(): void {
  useSettings.subscribe(() => applyTheme());
  try {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', () => {
      if (useSettings.getState().settings.theme === 'system') applyTheme();
    });
  } catch {
    /* old browsers */
  }
}
