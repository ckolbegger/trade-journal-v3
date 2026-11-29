import { describe, expect, it } from 'vitest';
import { MONDAY_1700, REVIEW_DATE, TEN_AM, reviewStack, type ReviewStack } from '../../../tests/support/review-fixture.ts';
import { countRequests } from '../../../tests/support/request-counter.ts';
import { sequentialIds } from '../../../tests/support/workspace.ts';
import { createCredentialStore } from '../../persistence/credentials.ts';
import { createMarketData } from '../../modules/market-data/index.ts';
import type { ProviderAdapterModule, ProviderDescriptor, ProviderFetchRequest, ProviderFetchResult, ProviderObservation } from '../../modules/market-data/provider/port.ts';
import { createDailyReview, type OpenDailyReviewResult } from './index.ts';

// T11.13: Daily Review open runs recovery first (D11 P182, R1; Daily Review "open"; AC-MARK-005).

// A canary, never a real key.
const CANARY = 'CANARY-api-key-value-0013';
const BOUNDS: ProviderDescriptor['bounds'] = { maxInstrumentsPerRequest: 10, maxSessionsPerRequest: 10, maxRequestsPerRecovery: 10 };

const dailyBar = (instrumentKey: string, tradingDate: string, close: string): ProviderObservation => ({ kind: 'DailyBar', instrumentKey, tradingDate, open: close, high: close, low: close, close });

// A Review stack whose Daily Review reads through a Market Data with a provider adapter; the stack's own Market Data stays the unconfigured one.
async function providerReview(options: { configure?: boolean; respond?: (request: ProviderFetchRequest) => ProviderFetchResult | Promise<ProviderFetchResult> } = {}) {
  const stack = await reviewStack(MONDAY_1700);
  const writeGate = { current: () => null, recheck: () => Promise.resolve(null) };
  const credentials = createCredentialStore({ indexedDB: stack.factory, writeGate });
  const descriptor: ProviderDescriptor = { providerId: 'testprov', label: 'Test Provider', credentialFields: ['apiKey'], supports: ['Stock', 'Option'], bounds: BOUNDS, baseUrl: 'https://provider.invalid' };
  const calls: ProviderFetchRequest[] = [];
  const adapter: ProviderAdapterModule = {
    descriptor,
    create: ({ readCredential }) => ({
      descriptor,
      fetchClosingObservations: async (request) => {
        calls.push(request);
        await readCredential();
        return (await options.respond?.(request)) ?? { observations: [], diagnostics: [] };
      },
    }),
  };
  const marketData = createMarketData({ persistence: stack.persistence, ids: sequentialIds('prov'), clock: stack.clock, sessionPolicy: stack.sessionPolicy, pricing: { providers: [descriptor], adapters: [adapter], credentials, writeGate } });
  if (options.configure !== false) await marketData.configureProvider({ expectedRevision: 'None', change: { kind: 'Enable', providerId: 'testprov', apiKey: CANARY } });
  const dailyReview = createDailyReview({ ...stack, marketData });
  return { stack, marketData, dailyReview, calls };
}

// One Long Stock Trade, XYZ, filled Monday 10:00, with no Mark saved.
async function xyzTrade(stack: ReviewStack) {
  const trade = await stack.confirm({ symbol: 'XYZ', shares: '100', entry: '50.00', stop: '47.50', target: '56.00' });
  await stack.fill(trade, TEN_AM, '100', '50.00');
  return trade;
}

function ready(result: OpenDailyReviewResult) {
  if (result.kind !== 'Ready') throw new Error(`expected Ready, got ${result.kind}`);
  return result;
}

const marksOf = (result: OpenDailyReviewResult) => {
  const family = ready(result).families.find((f) => f.family === 'Marks');
  if (!family) throw new Error('no Marks family');
  return family;
};

describe('open runs recovery first (T11.13)', () => {
  it('should derive the requirements before any Market Data read, recover, then value through a read session opened after it', async () => {
    const { stack, dailyReview, calls } = await providerReview({ respond: () => ({ observations: [dailyBar('XYZ', REVIEW_DATE, '52')], diagnostics: [] }) });
    await xyzTrade(stack);

    const { result, requests } = await countRequests(() => dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MONDAY_1700 }));

    // The fetched Mark is in the Marks row and the Review's binding holds its revision.
    const [row] = marksOf(result).today;
    expect(row).toMatchObject({ instrumentKey: 'XYZ', task: null, resolution: { kind: 'Available', mark: { price: '52', source: { provider: 'testprov' } } } });
    expect(row!.resolutionRevision).not.toBe('None');
    // Recovery asked the provider once, for XYZ's Review Date.
    expect(calls.flatMap((c) => c.instruments).map((i) => i.instrumentKey)).toEqual(['XYZ']);
    // No Market Data store is read before the Trade stores are, and a read of the observations follows recovery's write.
    const market = new Set(['observations', 'providerConfig']);
    const firstMarket = requests.findIndex((r) => market.has(r.store));
    expect(firstMarket).toBeGreaterThan(0);
    expect(requests.slice(0, firstMarket).some((r) => r.store === 'observations')).toBe(false);
    const written = requests.findIndex((r) => r.store === 'observations' && (r.method === 'put' || r.method === 'add'));
    expect(written).toBeGreaterThan(firstMarket);
    expect(requests.slice(written).some((r) => r.store === 'observations' && r.method !== 'put' && r.method !== 'add')).toBe(true);
  }, 30_000);

  it('should give the open result the diagnostics recovery reported', async () => {
    const { stack, dailyReview } = await providerReview({ respond: () => ({ observations: [], diagnostics: [{ kind: 'Partial', instrumentKeys: ['XYZ'] }] }) });
    await xyzTrade(stack);

    const result = await dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MONDAY_1700 });

    expect(ready(result).diagnostics).toEqual([{ kind: 'Partial', instrumentKeys: ['XYZ'] }]);
  }, 30_000);

  it('should open Ready with Manual Mark tasks when the provider fails, has not published, or is not configured', async () => {
    const early: ProviderObservation = { kind: 'Quote', instrumentKey: 'XYZ', tradingDate: REVIEW_DATE, price: '52', observedAt: '2026-10-12T19:00:00Z' };
    const worlds = [
      { name: 'unreachable', options: { respond: () => ({ observations: [], diagnostics: [{ kind: 'Unreachable' as const }] }) }, kind: 'Unreachable' },
      { name: 'throwing', options: { respond: () => { throw new Error(`request failed with ${CANARY}`); } }, kind: 'Unreachable' },
      { name: 'not published', options: { respond: () => ({ observations: [early], diagnostics: [] }) }, kind: 'NotPublished' },
      { name: 'not configured', options: { configure: false }, kind: 'NotConfigured' },
    ];
    for (const { name, options, kind } of worlds) {
      const { stack, dailyReview } = await providerReview(options);
      await xyzTrade(stack);

      const result = await dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MONDAY_1700 });

      expect(ready(result).diagnostics, name).toEqual(expect.arrayContaining([expect.objectContaining({ kind })]));
      expect(marksOf(result).today, name).toMatchObject([{ instrumentKey: 'XYZ', task: 'Manual', resolution: { kind: 'Missing' } }]);
      expect(ready(result).completion, name).toMatchObject({ kind: 'Incomplete', reasons: expect.arrayContaining([expect.objectContaining({ code: 'MarkMissing' })]) as unknown });
      expect(JSON.stringify(ready(result).diagnostics), name).not.toContain(CANARY);
    }
  }, 60_000);

  it('should not run recovery on a Marks save refreshed view or an Action save', async () => {
    const { stack, dailyReview, calls } = await providerReview();
    const trade = await xyzTrade(stack);
    const opened = ready(await dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MONDAY_1700 }));
    expect(calls).toHaveLength(1);

    const marks = await countRequests(() =>
      dailyReview.save({ kind: 'SaveReviewMarks', reviewDate: REVIEW_DATE, binding: opened.binding, entries: [{ key: { instrumentKey: 'XYZ', tradingDate: REVIEW_DATE }, expectedRevision: 'None', intention: { kind: 'RecordInitialManualMark', price: '52.00' } }] }),
    );
    expect(marks.result.kind).toBe('MarksSaved');

    const reopened = ready(await dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MONDAY_1700 }));
    const card = await dailyReview.getTrade({ reviewDate: REVIEW_DATE, tradeId: trade.tradeId, binding: reopened.binding });
    if (card.kind !== 'Ready') throw new Error(`expected a Ready card, got ${card.kind}`);
    const action = await countRequests(() => dailyReview.save({ kind: 'SaveTradeAction', binding: card.trade.saveBinding, action: 'Hold' }));
    expect(action.result.kind).toBe('Saved');

    // Neither save reads the provider configuration, and the provider was asked only by the first open.
    expect(marks.requests.filter((r) => r.store === 'providerConfig')).toEqual([]);
    expect(action.requests.filter((r) => r.store === 'providerConfig')).toEqual([]);
    expect(calls).toHaveLength(1);
  }, 30_000);

  it('should keep every request-count pin within R1 change: one configuration read with no provider, and with one recovery snapshot and one commit', async () => {
    const none = await providerReview({ configure: false });
    await xyzTrade(none.stack);
    const unconfigured = await countRequests(() => none.dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MONDAY_1700 }), { transactions: true });
    // The configuration read is a snapshot of its own; nothing is written and no credential is read.
    expect(unconfigured.requests.filter((r) => r.store === 'providerConfig').map((r) => r.method)).toEqual(['getAll']);
    expect(unconfigured.requests.filter((r) => r.store === 'credentials')).toEqual([]);
    expect(unconfigured.requests.filter((r) => r.on === 'transaction' && r.method !== 'readonly')).toEqual([]);

    const fetched = await providerReview({ respond: () => ({ observations: [dailyBar('XYZ', REVIEW_DATE, '52')], diagnostics: [] }) });
    await xyzTrade(fetched.stack);
    const recovered = await countRequests(() => fetched.dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MONDAY_1700 }), { transactions: true });
    // The configuration read, recovery's own snapshot and the read it makes again after saving (each reads the configuration), and recovery's one commit.
    expect(recovered.requests.filter((r) => r.store === 'providerConfig').map((r) => r.method)).toEqual(['getAll', 'getAll', 'getAll']);
    expect(recovered.requests.filter((r) => r.on === 'transaction' && r.method !== 'readonly')).toHaveLength(1);
    expect(fetched.calls).toHaveLength(1);
  }, 30_000);

  it('should recover an Instrument first required on a coherence retry, and only that one', async () => {
    let added: Promise<unknown> | undefined;
    const holder: { stack?: ReviewStack } = {};
    const { stack, dailyReview, calls } = await providerReview({
      respond: (request) => {
        const keys = request.instruments.map((i) => i.instrumentKey);
        // The first fetch is for XYZ alone; a second Trade is added while it runs, so the open reads again and finds ABC.
        if (keys.includes('XYZ') && !added) {
          added = holder.stack!.confirm({ symbol: 'ABC', shares: '100', entry: '20.00', stop: '18.00', target: '25.00' }).then((t) => holder.stack!.fill(t, TEN_AM, '100', '20.00'));
          return added.then(() => ({ observations: [dailyBar('XYZ', REVIEW_DATE, '52')], diagnostics: [{ kind: 'Partial' as const, instrumentKeys: ['XYZ'] }] }));
        }
        return { observations: [dailyBar('ABC', REVIEW_DATE, '21')], diagnostics: [{ kind: 'Partial' as const, instrumentKeys: ['ABC'] }] };
      },
    });
    holder.stack = stack;
    await xyzTrade(stack);

    const result = await dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MONDAY_1700 });

    // The provider is asked for XYZ once, then once more for ABC alone.
    expect(calls.map((c) => c.instruments.map((i) => i.instrumentKey))).toEqual([['XYZ'], ['ABC']]);
    expect(marksOf(result).today.map((r) => [r.instrumentKey, r.task]).sort()).toEqual([['ABC', null], ['XYZ', null]]);
    expect(ready(result).diagnostics).toEqual([{ kind: 'Partial', instrumentKeys: ['XYZ'] }, { kind: 'Partial', instrumentKeys: ['ABC'] }]);
  }, 30_000);
});
