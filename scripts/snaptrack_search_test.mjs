/**
 * SnapTrack search test harness: uploads the sample through the real UI,
 * runs the real tiered orchestrator against live keyless APIs
 * (MusicBrainz, iTunes, Internet Archive, lyrics.ovh, wikipedia),
 * then dumps merged tracks + connector board state + screenshots.
 *
 * Usage: node scripts/snaptrack_search_test.mjs <image> <outDir> [baseUrl]
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const [imagePath, outDir, baseUrl = 'http://localhost:3000'] = process.argv.slice(2);
if (!imagePath || !outDir) {
  console.error('Usage: node scripts/snaptrack_search_test.mjs <image> <outDir> [baseUrl]');
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1320, height: 1000 } });
const consoleLines = [];
page.on('console', (m) => consoleLines.push(`[console:${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => consoleLines.push(`[pageerror] ${e.message}`));

const t0 = Date.now();
await page.goto(`${baseUrl}/#/?e2e=1`, { waitUntil: 'domcontentloaded' });
await page.locator('.dropzone').waitFor({ timeout: 30000 });
await page.locator('input[type="file"]').first().setInputFiles(imagePath);
console.log('uploaded — waiting for extraction…');

await page.evaluate(() => window.__snaptrackDump?.());
await page.waitForFunction(
  () => {
    const d = window.__snaptrackDumpData;
    if (!d) return false;
    if (['ready', 'error'].includes(d.status)) return true;
    window.__snaptrackDump?.();
    return false;
  },
  null,
  { timeout: 300000, polling: 1500 },
);
const dump = await page.evaluate(() => window.__snaptrackDumpData);
console.log(`extraction: ${dump.status}, ${dump.rows.length} rows — starting search…`);

await page.screenshot({ path: path.join(outDir, 'tracks.png'), fullPage: true });

// Kick the search off like the UI does
await page.getByRole('button', { name: /Search \d+ tracks now|Search these tracks/ }).first().click();
console.log('search clicked — waiting for orchestrator to finish (live APIs)…');

await page.waitForFunction(
  () => {
    window.__snaptrackSearchDump?.();
    const d = window.__snaptrackSearchData;
    if (!d) return false;
    return !d.running && d.progress.done >= d.progress.total && d.progress.total > 0;
  },
  null,
  { timeout: 420000, polling: 2000 },
);
const search = await page.evaluate(() => window.__snaptrackSearchData);
const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
console.log(`search finished in ${elapsed}s — ${search.tracks.length} merged tracks`);

fs.writeFileSync(path.join(outDir, 'search.json'), JSON.stringify(search, null, 2));
fs.writeFileSync(path.join(outDir, 'dump.json'), JSON.stringify(dump, null, 2));

await page.goto(`${baseUrl}/#/search`);
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(outDir, 'search-board.png'), fullPage: true });
await page.goto(`${baseUrl}/#/results`);
await page.waitForTimeout(900);
await page.screenshot({ path: path.join(outDir, 'results.png'), fullPage: true });

// Playback check: play a CONFIRMED track (has an authorized preview stream)
const playBtn = page.getByRole('button', { name: /Play (Truly|My Stress|Moonlight)/ }).first();
if (await playBtn.count()) {
  await playBtn.click();
  await page.waitForTimeout(2500);
  const audio = await page.evaluate(() => {
    const a = document.querySelector('audio');
    return { src: a?.src ?? '', paused: a?.paused ?? null, currentTime: a?.currentTime ?? null, readyState: a?.readyState ?? null, error: a?.error?.code ?? null };
  });
  fs.writeFileSync(path.join(outDir, 'playback.json'), JSON.stringify(audio, null, 2));
  console.log('\nplayback:', JSON.stringify(audio));
  await page.screenshot({ path: path.join(outDir, 'player.png'), fullPage: false });
}

fs.writeFileSync(path.join(outDir, 'console.log'), consoleLines.join('\n'));

console.log('\n--- connector board ---');
for (const s of search.statuses) {
  console.log(`  ${s.id.padEnd(14)} ${s.state.padEnd(12)} n=${String(s.resultCount).padEnd(3)} ${s.latencyMs ?? ''}ms ${s.message ?? ''}`);
}
console.log('\n--- merged tracks ---');
for (const t of search.tracks) {
  console.log(
    `  [${t.confidence}% ${t.deepStatus}] "${t.title}" — ${t.artist} (album: ${t.album || '—'}) src=${t.bestSourceId ?? '—'} stream=${t.streamUrl ? 'yes' : 'no'} dl=${t.downloadUrl ? 'yes' : 'no'}\n      top: ${t.sources.slice(0, 3).map((s) => `${s.sourceId}:${s.score}:${s.verdict}`).join(' | ')}`,
  );
}
await browser.close();
console.log('done. artifacts in', outDir);
