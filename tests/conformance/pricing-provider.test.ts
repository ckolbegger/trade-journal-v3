// T11.5 The adapter conformance suite, run for every adapter the registry lists (decision 14). An adapter folder's
// conformance.fixture.ts supplies its provider double; both are found by glob, so a new adapter folder joins the run with no
// other change, and one without a fixture fails here.
import { describe, expect, it } from 'vitest';
import { adapters } from '../../src/adapters/pricing/registry.ts';
import { brokenModule } from './broken-adapter.ts';
import { conformanceChecks, type ConformanceHarness } from './pricing-provider.ts';

const fixtures = import.meta.glob<{ harness: ConformanceHarness }>('/src/adapters/pricing/*/conformance.fixture.ts', { eager: true });
const harnesses = new Map(Object.values(fixtures).map((f) => [f.harness.providerId, f.harness]));

describe('T11.5 pricing adapter conformance', () => {
  it('should list at least one adapter', () => {
    expect(adapters.length).toBeGreaterThan(0);
  });

  for (const module of adapters) {
    describe(module.descriptor.providerId, () => {
      const harness = harnesses.get(module.descriptor.providerId);
      it('should have a conformance fixture', () => {
        expect(harness).toBeDefined();
      });
      if (harness === undefined) return;
      for (const { name, run } of conformanceChecks(module, harness)) it('should ' + name, run);
    });
  }

  it('should fail the suite for an adapter whose quotes carry no stamp', async () => {
    const { module, harness } = brokenModule();
    const failed: string[] = [];
    for (const { name, run } of conformanceChecks(module, harness)) {
      try {
        await run();
      } catch {
        failed.push(name);
      }
    }
    expect(failed).toContain('names a trading date on every observation and an instant stamp on every quote');
    expect(failed).toContain('gives each price as the exact decimal string the provider holds');
    expect(failed).not.toContain('returns observations only for the Instruments asked');
  });
});
