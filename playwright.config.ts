import { defineConfig, devices } from '@playwright/test';

/**
 * Konfigurasi Playwright untuk pengujian end-to-end multi-klien.
 *
 * Prasyarat:
 *   1. firebase emulators:start  (auth 9099, firestore 8080, functions 5001)
 *   2. VITE_USE_EMULATORS=true npm run dev  (hosting dev di 5173)
 *
 * Jalankan: npm run e2e
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile-360',
      use: { ...devices['Pixel 5'], viewport: { width: 360, height: 780 } },
    },
  ],
});
