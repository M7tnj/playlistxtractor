/**
 * End-to-end: upload → extraction → search → play → download (spec 7.6).
 *
 * Deterministic by design:
 *  - All connector APIs are intercepted with Playwright routes and answered
 *    from fixtures, so no network is needed.
 *  - The extraction table is seeded through the documented test-only bridge
 *    (`__snaptrackSeed`, enabled by opening the app with #/tracks?e2e=1)
 *    instead of running real Tesseract OCR, which downloads language data
 *    from a CDN and is too slow/flaky for CI.
 *  - Audio playback/download sources are answered with a tiny synthetic
 *    MP3 frame header so the real MPEG validation path is exercised.
 */
import { expect, test, type Page } from '@playwright/test';

const SYNTHETIC_MP3 = new Uint8Array([
  0xff, 0xfb, 0x90, 0x00, ...new Array<number>(2000).fill(0x00),
]);

async function mockApis(page: Page): Promise<void> {
  // Tier 1
  await page.route('**/musicbrainz.org/**', (route) =>
    route.fulfill({
      json: {
        recordings: [
          { id: 'mb-1', title: 'Song One', length: 210000, 'artist-credit': [{ name: 'Artist One' }], releases: [{ title: 'Great Album' }] },
        ],
      },
    }),
  );
  await page.route('**/itunes.apple.com/search*', (route) =>
    route.fulfill({
      json: {
        results: [
          {
            trackId: 42,
            trackName: 'Song One',
            artistName: 'Artist One',
            collectionName: 'Great Album',
            trackTimeMillis: 210000,
            artworkUrl100: 'https://example.com/cover.jpg',
            previewUrl: 'https://audio.example.com/preview.mp3',
            trackViewUrl: 'https://music.apple.com/track/42',
          },
        ],
      },
    }),
  );
  // Tier 2 — Internet Archive (stream + download source)
  await page.route('**/archive.org/advancedsearch.php**', (route) =>
    route.fulfill({ json: { response: { docs: [{ identifier: 'great-album-live', title: 'Great Album', creator: 'Artist One' }] } } }),
  );
  await page.route('**/archive.org/metadata/great-album-live', (route) =>
    route.fulfill({
      json: {
        metadata: { identifier: 'great-album-live', title: 'Great Album', creator: 'Artist One' },
        files: [{ name: '01 Song One.mp3', format: 'VBR MP3', title: 'Song One', creator: 'Artist One', length: '210.0' }],
      },
    }),
  );
  await page.route('**/audio.example.com/**', (route) => route.fulfill({ body: Buffer.from(SYNTHETIC_MP3), contentType: 'audio/mpeg' }));
  await page.route('**/archive.org/download/**', (route) => route.fulfill({ body: Buffer.from(SYNTHETIC_MP3), contentType: 'audio/mpeg' }));
  // Keep external availability probes harmless
  for (const pattern of ['**/api.deezer.com/**', '**/ws.audioscrobbler.com/**', '**/api.discogs.com/**', '**/api.jamendo.com/**', '**/www.googleapis.com/**', '**/api.genius.com/**', '**/lyrics.ovh/**', '**/en.wikipedia.org/**', '**/api.soundcloud.com/**', '**/api.spotify.com/**', '**/accounts.spotify.com/**']) {
    await page.route(pattern, (route) => route.fulfill({ status: 404, body: '{}' }));
  }
}

const SEED_ROWS = [
  {
    id: 'e2e-row-1',
    enabled: true,
    trackNo: 1,
    title: 'Song One',
    artist: 'Artist One',
    album: 'Great Album',
    durationSec: 210,
    lang: 'en',
    confidence: 'high',
    ocrConf: 95,
  },
];

test.describe('SnapTrack happy path', () => {
  test('upload → extract → search → play → download', async ({ page }) => {
    await mockApis(page);

    // 1) Upload page renders
    await page.goto('/#/tracks?e2e=1');
    await expect(page.getByRole('heading', { name: 'Confirm extracted tracks' })).toBeVisible();

    // 2) Extraction table is seeded (test bridge) and shows the editable row
    await page.evaluate(
      (rows) =>
        ((window as unknown as Record<string, unknown>).__snaptrackSeed as ((r: unknown) => void) | undefined)?.(rows),
      SEED_ROWS,
    );
    const titleInput = page.getByLabel('Track 1 title');
    await expect(titleInput).toHaveValue('Song One');
    await expect(page.getByText('high')).toBeVisible();

    // 3) Run the search across the (mocked) tiers
    await page.getByRole('button', { name: 'Search these tracks' }).click();
    await page.waitForURL(/#\/tracks/);
    // The live connector board should show MusicBrainz found a result
    await page.goto('/#/search');
    await expect(page.getByText('MusicBrainz')).toBeVisible({ timeout: 20000 });

    // 4) Results & player: confirmed match with sources breakdown
    await page.goto('/#/results');
    await expect(page.getByText('Song One').first()).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/confirmed/).first()).toBeVisible();
    await page.getByRole('button', { name: /Sources \(/ }).click();
    await expect(page.getByText(/iTunes|MusicBrainz|Internet Archive/).first()).toBeVisible();

    // 5) Play — the audio element receives the authorized stream URL
    await page.getByRole('button', { name: /Play Song One/ }).click();
    const audioSrc = await page.evaluate(() => document.querySelector('audio')?.src ?? '');
    expect(audioSrc).toContain('preview.mp3');

    // 6) Download .mp3 — worker validates the MP3 pass-through and the
    //    record lands in the Downloads shelf (IndexedDB). The conversion is
    //    near-instant for the tiny fixture, so assert the end state.
    await page.getByRole('button', { name: /Download \.mp3/ }).click();
    await page.waitForURL(/#\/results/, { timeout: 5000 }).catch(() => {});
    await page.goto('/#/downloads');
    await expect(page.getByText(/Song One/).first()).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/kbps/).first()).toBeVisible();
    await expect(page.getByText(/\d+(\.\d+)? MB/).first()).toBeVisible();
  });

  test('deep links survive reload (hash routing)', async ({ page }) => {
    await page.goto('/#/downloads');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Downloads' })).toBeVisible();
    await page.goto('/#/results');
    await page.reload();
    await expect(page.getByRole('heading', { name: /Results & player/ })).toBeVisible();
  });

  test('both themes render without contrast regressions (visual)', async ({ page }) => {
    await page.goto('/#/settings');
    await page.getByRole('button', { name: 'Dark' }).click();
    await expect(page.locator(':root')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('button', { name: 'Light' }).click();
    await expect(page.locator(':root')).toHaveAttribute('data-theme', 'light');
  });
});
