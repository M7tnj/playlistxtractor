/**
 * SnapTrack real-OCR test harness.
 * Uploads a sample image through the actual UI, waits for the real
 * Tesseract pipeline to finish, then dumps raw OCR lines + parsed rows
 * + screenshots. Read-only w.r.t. app state (uses the e2e dump bridge).
 *
 * Usage: node scripts/snaptrack_ocr_test.mjs <image> <outDir> [baseUrl]
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const [imagePath, outDir, baseUrl = 'http://localhost:3000'] = process.argv.slice(2);
if (!imagePath || !outDir) {
  console.error('Usage: node scripts/snaptrack_ocr_test.mjs <image> <outDir> [baseUrl]');
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1320, height: 1000 } });
const consoleLines = [];
page.on('console', (m) => consoleLines.push(`[console:${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => consoleLines.push(`[pageerror] ${e.message}`));
page.on('requestfailed', (r) => consoleLines.push(`[requestfailed] ${r.url()} :: ${r.failure()?.errorText}`));

const t0 = Date.now();
await page.goto(`${baseUrl}/#/?e2e=1`, { waitUntil: 'domcontentloaded' });
await page.locator('.dropzone').waitFor({ timeout: 30000 });
console.log('app loaded, uploading', imagePath);

await page.locator('input[type="file"]').first().setInputFiles(imagePath);
console.log('file set — waiting for OCR to finish (this can take a while)…');

// Poll the dump bridge until extraction is ready or failed.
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
const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
console.log(`extraction finished in ${elapsed}s — status: ${dump.status}`);
if (dump.error) console.log('ERROR:', dump.error);

fs.writeFileSync(path.join(outDir, 'dump.json'), JSON.stringify(dump, null, 2));

// Screenshots of upload card + extraction table
await page.screenshot({ path: path.join(outDir, 'upload.png'), fullPage: true });
await page.goto(`${baseUrl}/#/tracks?e2e=1`);
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(outDir, 'tracks.png'), fullPage: true });

fs.writeFileSync(path.join(outDir, 'console.log'), consoleLines.join('\n'));
console.log('pass summaries:', JSON.stringify(dump.ocrPasses, null, 2));
console.log(`parsed rows: ${dump.rows.length}`);
for (const r of dump.rows) {
  console.log(
    `  - [${r.confidence}${r.ocrConf !== undefined ? `/${r.ocrConf}%` : ''}] title="${r.title}" artist="${r.artist}" dur=${r.durationSec ?? '—'} no=${r.trackNo ?? '—'}`,
  );
}
if (dump.lyricHint) console.log('lyricHint:', dump.lyricHint);
await browser.close();
console.log('done. artifacts in', outDir);
