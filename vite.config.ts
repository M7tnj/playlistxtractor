import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/**
 * BASE PATH — the single config constant required by the spec (7.1).
 * Default `./` makes every asset URL relative, so the built site works
 * unchanged at BOTH https://<user>.github.io/<repo>/ and a custom domain.
 * Override for a fixed mount point with:  BASE_PATH=/snaptrack/ npm run build
 */
const BASE_PATH = process.env.BASE_PATH ?? './';

let commitSha = 'dev';
try {
  commitSha = execSync('git rev-parse --short HEAD').toString().trim();
} catch {
  /* not a git checkout (CI provides GITHUB_SHA below) */
}
if (process.env.GITHUB_SHA) commitSha = process.env.GITHUB_SHA.slice(0, 7);

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'));

export default defineConfig({
  base: BASE_PATH,
  plugins: [react()],
  // ES-format workers so the MP3 encoder can lazy-import lamejs chunks.
  worker: { format: 'es' },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __COMMIT_SHA__: JSON.stringify(commitSha),
  },
  server: { host: '0.0.0.0', port: 3000 },
  preview: { host: '0.0.0.0', port: 3000 },
  build: {
    target: 'es2020',
    sourcemap: false,
    rollupOptions: {
      output: {
        // Lazy per-tier connector code + heavy libs get their own chunks.
        manualChunks(id) {
          if (id.includes('node_modules/tesseract.js') || id.includes('tesseract.js-core')) return 'ocr';
          if (id.includes('lamejs')) return 'mp3-encoder';
          if (id.includes('/connectors/tier3/')) return 'connectors-tier3';
          if (id.includes('/connectors/tier2/')) return 'connectors-tier2';
          if (id.includes('/connectors/tier1/')) return 'connectors-tier1';
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
