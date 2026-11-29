import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

// compose.ts is imported by plain-Node tools, so it must not load the Vite-only adapter registry (D11 T11.8-B1).
describe('compose under plain Node', () => {
  it('should build the application under plain Node with the installed providers passed in', () => {
    const out = spawnSync('node', ['tools/verify-capabilities.ts'], { encoding: 'utf8' });
    expect(out.stderr).not.toMatch(/TypeError|is not a function/);
    // Until T11.20 declares the two new operations, those two lines are the only report; T11.20 replaces this with exit 0.
    expect(out.stderr.trim().split('\n').sort()).toEqual([
      'FAIL facade exposes MarketData.configureProvider, which the manifest does not declare',
      'FAIL facade exposes MarketData.getProviderConfiguration, which the manifest does not declare',
    ]);
  }, 60000);
});
