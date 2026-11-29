// T11.5-B1 What the conformance suite rejects and what it accepts, shown with small variant adapters.
import { describe, expect, it } from 'vitest';
import { conformanceChecks, type ConformanceHarness } from './pricing-provider.ts';
import { variantModule, type VariantOptions } from './variant-adapter.ts';
import type { ProviderAdapterModule } from '../../src/modules/market-data/provider/port.ts';

// The names of the checks the adapter fails.
async function failedChecks(module: ProviderAdapterModule, harness: ConformanceHarness): Promise<string[]> {
  const failed: string[] = [];
  for (const { name, run } of conformanceChecks(module, harness)) {
    try {
      await run();
    } catch {
      failed.push(name);
    }
  }
  return failed;
}
const failedBy = (options: VariantOptions) => {
  const { module, harness } = variantModule(options);
  return failedChecks(module, harness);
};

const EXACT = 'gives each price as the exact decimal string the provider holds';
const RATE_LIMIT = 'keeps what arrived when the provider stops answering, and every observation is still right';
const PARTIAL = 'keeps what arrived when one request fails';
const BOUNDS = 'stays within the descriptor bounds: a request count a fetch, and Instruments and span a request';

describe('T11.5-B1 the conformance suite, against variant adapters', () => {
  it('should fail an adapter that prints a small price in exponent form', async () => {
    expect(await failedBy({ exponentPrices: true })).toContain('gives each price as the exact decimal string the provider holds');
  });

  it('should fail an adapter that drops the observations fetched before a rate limit', async () => {
    expect(await failedBy({ dropOnRateLimit: true })).toContain('keeps what arrived when the provider stops answering, and every observation is still right');
  });

  it('should run only the scenarios for the Instrument kinds the descriptor supports', async () => {
    expect(await failedBy({ supports: ['Stock'] })).toEqual([]);
    expect(await failedBy({ supports: ['Option'] })).toEqual([]);
  });

  it('should accept an adapter that splits one Instrument span into several requests when one of them fails', async () => {
    // Each session is its own request, so the failing request leaves the option's other session answered.
    expect(await failedBy({ sessionsPerRequest: 1 })).toEqual([]);
  });

  it('should check every request Instruments against the descriptor bound for its kind of ask, Latest included', async () => {
    expect(await failedBy({ latestInOneRequest: true })).toContain(BOUNDS);
    expect(await failedBy({})).not.toContain(BOUNDS);
  });

  it('should count sessions, not calendar days, against maxSessionsPerRequest', async () => {
    // Five sessions across a weekend are seven calendar days: within the bound of five sessions.
    expect(await failedBy({ sessionsPerRequest: 5 })).not.toContain(BOUNDS);
    // Six sessions in a request are over it.
    expect(await failedBy({ sessionsPerRequest: 6 })).toContain(BOUNDS);
  });
});

describe('T11.5-B3 the conformance suite, against variant adapters', () => {
  it('should fail an option-only adapter that prints a small price in exponent form', async () => {
    expect(await failedBy({ supports: ['Option'], exponentPrices: true })).toContain(EXACT);
  });

  it('should refuse loudly a bound larger than the scripted window can exercise', async () => {
    // Three times 300 sessions is more than the window holds: the check throws, not a short span that passes.
    const { module, harness } = variantModule({ maxSessionsPerRequest: 300 });
    const bounds = conformanceChecks(module, harness).find((c) => c.name === BOUNDS)!;
    await expect(bounds.run()).rejects.toThrow(/window/);
  });

  it('should accept an adapter that fetches the rate-limited Instrument first, and fail one that drops what succeeded before the limit', async () => {
    expect(await failedBy({ rateLimitedFirst: true })).toEqual([]);
    expect(await failedBy({ dropOnRateLimit: true })).toContain(RATE_LIMIT);
  });

  it('should fail a split adapter that drops the chunks that succeeded', async () => {
    // Each session is its own request: the failing one is lost, the others were answered and must be kept.
    expect(await failedBy({ sessionsPerRequest: 1, dropSplitOnFailure: true })).toContain(PARTIAL);
    expect(await failedBy({ sessionsPerRequest: 1 })).toEqual([]);
  });
});
