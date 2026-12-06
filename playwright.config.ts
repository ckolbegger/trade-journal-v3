import { defineConfig } from '@playwright/test';

// Routine browser runs use Chromium only (decision 19); RC adds Firefox and WebKit.
// Workers run side by side on the one assigned port, each in its own lane (e2e/global-setup.ts). TJ_E2E_WORKERS overrides the count.
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  workers: Number(process.env['TJ_E2E_WORKERS'] ?? 12),
  reporter: 'list',
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
