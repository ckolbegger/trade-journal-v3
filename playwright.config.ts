import { defineConfig } from '@playwright/test';

// Routine browser runs use Chromium only (decision 19); RC adds Firefox and WebKit.
// Workers run side by side on the one assigned port, each in its own lane (e2e/global-setup.ts). TJ_E2E_WORKERS overrides the count; above 8 the
// machine is oversubscribed and app launches outrun LAUNCH (measured 2026-12-05: 12 workers failed a kill test 3 of 24 times, 8 none).
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  workers: Number(process.env['TJ_E2E_WORKERS'] ?? 8),
  reporter: 'list',
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
