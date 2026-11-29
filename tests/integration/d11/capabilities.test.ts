// I11.8 The manifest (AC-CAP-001, cumulative): the exact variant lists after Part A, the installed adapters, and every route's operations and variants installed.
import { describe, expect, it } from 'vitest';
import { adapters } from '../../../src/adapters/pricing/registry.ts';
import { createApplication } from '../../../src/app/compose.ts';
import { isRouteInstalled, ROUTES, type RouteDefinition } from '../../../src/app/routes.ts';
import { fixedClock } from '../../../src/domain/time/index.ts';
import { TEST_CAPACITY } from '../../support/stack.ts';
import { device } from '../d7s/support.ts';

describe('I11.8 The manifest (AC-CAP-001)', () => {
  it('I11.8 should list the Part A variants exactly and install every route requirement', { timeout: 120_000 }, async () => {
    const d = await device();
    const app = await createApplication({
      indexedDB: d.factory,
      host: d.testHost.host,
      clock: fixedClock('2026-10-12T14:05:00Z'),
      ids: d.ids,
      releaseId: d.testHost.releaseId,
      capacityRequirement: TEST_CAPACITY,
      locks: d.locks,
      pricingAdapters: adapters,
    });
    const opened = await app.Workspace.initialize({ timeZone: 'America/New_York' });
    if (opened.kind !== 'Opened') throw new Error(`initialize: ${opened.kind}`);

    const status = await app.Workspace.getStatus();

    if (status.kind !== 'Ready') throw new Error(`getStatus: ${status.kind}`);
    const { operations, providerAdapters } = status.installedCapabilities;
    expect(operations['MarketData.save']).toEqual(['RecordInitialManualMark', 'CorrectMark', 'AssertUnavailable', 'WithdrawAcknowledgment', 'Stock', 'Option', 'OverrideManualValuation']);
    expect(operations['MarketData.query']).toEqual(['ResolveFrames', 'ResolveSession', 'Current', 'Review', 'Historical', 'PreviousClose', 'Option', 'ReadSeries']);
    expect(operations['MarketData.recover']).toEqual(['Provider']);
    expect(operations['MarketData.configureProvider']).toEqual([]);
    expect(operations['MarketData.getProviderConfiguration']).toEqual([]);
    expect(providerAdapters).toEqual(['marketdata-app']);
    const routes: readonly RouteDefinition[] = ROUTES;
    const review = routes.find((r) => r.id === 'review')?.variants;
    expect(review?.['MarketData.save']).toEqual(operations['MarketData.save']);
    expect(review?.['MarketData.recover']).toEqual(['Provider']);
    expect(ROUTES.filter((route) => !isRouteInstalled(route, operations)).map((route) => route.id)).toEqual([]);
  });
});
