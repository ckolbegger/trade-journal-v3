import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

// compose.ts is imported by plain-Node tools, so it must not load the Vite-only adapter registry (D11 T11.8-B1).
describe('compose under plain Node', () => {
  it('should build the application under plain Node with the installed providers passed in', () => {
    const out = spawnSync('node', ['tools/verify-capabilities.ts'], { encoding: 'utf8' });
    expect(out.stderr).not.toMatch(/TypeError|is not a function/);
    // The manifest declares every operation the facade exposes (T11.16-F1), so the verifier reports nothing.
    expect(out.stderr.trim()).toBe('');
    expect(out.status).toBe(0);
  }, 60000);
});
