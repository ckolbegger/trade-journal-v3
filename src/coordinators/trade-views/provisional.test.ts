import { describe, expect, it } from 'vitest';
import { instrumentKey } from '../../domain/instrument/index.ts';
import { nyseSessionPolicy } from '../../domain/session-policy/index.ts';
import type { Clock } from '../../domain/time/index.ts';
import type { TradeAnalysisRecord } from '../../domain/trade-analysis/index.ts';
import { Rational } from '../../domain/values/index.ts';
import { createMarketData } from '../../modules/market-data/index.ts';
import type { ProviderAdapterModule, ProviderDescriptor, ProviderObservation } from '../../modules/market-data/provider/port.ts';
import { D7_CATALOG_MANIFEST, type StrategyRecord } from '../../modules/reference-catalog/index.ts';
import { countRequests } from '../../../tests/support/request-counter.ts';
import { dumpAll } from '../../../tests/support/stack.ts';
import { seriesStack } from '../../../tests/support/replay-series-stack.ts';
import { reviewStack, MONDAY_1700, TEN_AM } from '../../../tests/support/review-fixture.ts';
import { R_BREN_U } from '../../domain/trade-analysis/option-trade.ts';
import { sequentialIds } from '../../../tests/support/workspace.ts';
import type { ConfirmPlanCommand, PositionChangeMember } from '../trade-workflows/index.ts';
import { valueTrade } from '../valuation/index.ts';
import { createTradeViews, type OpenTradeDetail, type OpenTradeItem } from './index.ts';

// T11.25: the provisional valuation of the Open list and Trade Detail (D11 A346, A347; AC-MARK-007).

// A canary, never a real key.
const CANARY = 'CANARY-api-key-value-1125';
// Tuesday 2026-10-13 at 12:00 New York: the session is open and Monday's close is still the Expected Mark Date.
const NOON = '2026-10-13T16:00:00Z';
const MONDAY = '2026-10-12';
const TUESDAY = '2026-10-13';
const MONDAY_PLAN = '2026-10-12T13:00:00Z';
const MONDAY_10 = '2026-10-12T14:00:00Z';
const MONDAY_11 = '2026-10-12T15:00:00Z';
const TUESDAY_10 = '2026-10-13T14:00:00Z';
const XYZ_CALL = { kind: 'Option', symbol: 'XYZ', root: 'XYZ', expiration: '2026-11-20', right: 'Call', strike: '55', multiplier: 100 } as const;
const CALL_KEY = instrumentKey(XYZ_CALL);

const containing = (fields: object): unknown => expect.objectContaining(fields);
const value = (v: Rational) => ({ kind: 'Value', value: v });

// Each Instrument's entry in a Detail's current evaluation, split by the price it used: the Provisional Prices with their times, and the keys valued from a Mark.
const provisionalPricesOf = (detail: OpenTradeDetail) =>
  detail.current.evaluation.instruments.flatMap(({ instrument, price }) => (price.kind === 'ProvisionalPrice' ? [{ instrumentKey: instrumentKey(instrument), price: price.price, observedAt: price.observedAt }] : []));
const markValuedOf = (detail: OpenTradeDetail) => detail.current.evaluation.instruments.filter(({ price }) => price.kind !== 'ProvisionalPrice').map(({ instrument }) => instrumentKey(instrument));

// The book of a session in progress: the real stack, with one pricing-enabled Market Data shared by the views and by the press.
async function world(now = NOON) {
  const stack = await reviewStack(now);
  await stack.catalog.seedDefaults(D7_CATALOG_MANIFEST);
  const time = { now };
  const clock: Clock = { now: () => time.now };
  const quotes = new Map<string, ProviderObservation>();
  const descriptor: ProviderDescriptor = {
    providerId: 'testprov',
    credentialFields: ['apiKey'],
    supports: ['Stock', 'Option'],
    bounds: { maxInstrumentsPerRequest: 1, maxInstrumentsPerLatestRequest: 100, maxSessionsPerRequest: 10, maxRequestsPerRecovery: 10 },
    baseUrl: 'https://provider.invalid',
  };
  const adapter: ProviderAdapterModule = {
    descriptor,
    create: ({ readCredential }) => ({
      descriptor,
      fetchClosingObservations: async (request) => {
        await readCredential();
        return { observations: request.instruments.flatMap((i) => quotes.get(i.instrumentKey) ?? []), diagnostics: [] };
      },
    }),
  };
  const writeGate = { current: () => null, recheck: () => Promise.resolve(null) };
  const marketData = createMarketData({ persistence: stack.persistence, ids: sequentialIds('pmd'), clock, sessionPolicy: nyseSessionPolicy, pricing: { providers: [descriptor], adapters: [adapter], credentials: stack.credentials, writeGate } });
  await marketData.configureProvider({ expectedRevision: 'None', change: { kind: 'Enable', providerId: 'testprov', apiKey: CANARY } });
  const views = createTradeViews({ ...stack, marketData, clock });
  const strategies = await stack.catalog.query({ family: 'Strategy' });
  if (strategies.kind !== 'Page') throw new Error('no strategies');
  const strategyOf = (productKey: string): StrategyRecord => {
    const found = strategies.items.find((s): s is StrategyRecord => s.kind === 'Strategy' && s.productKey === productKey);
    if (!found) throw new Error(`no ${productKey}`);
    return found;
  };
  // A Long Call on XYZ bought Monday: 1 contract at 2.10 and 1 at 1.90, fees 0.65 each.
  const longCall = async () => {
    const strategy = strategyOf('strategy.long-call');
    const plan: ConfirmPlanCommand['plan'] = { underlying: 'XYZ', legs: [{ side: 'Long', instrument: XYZ_CALL, quantity: '2', intendedEntry: '2.00' }], stops: [{ kind: 'UnderlyingPrice', price: '48.00' }], targets: [{ kind: 'UnderlyingPrice', price: '60.00' }], exerciseIntent: 'NotAuthorized' };
    const confirmed = await stack.tradeWorkflows.confirmPlan({
      accountId: stack.account.id, accountRevision: stack.account.recordRevision, strategyId: strategy.id, strategyRevision: strategy.recordRevision, economicTime: MONDAY_PLAN, plan,
      reflection: { definitionId: stack.definition.id, answers: { 'prompt.plan-reflection.thesis': { kind: 'Text', text: 'The setup is worth the risk.' }, 'prompt.plan-reflection.invalidation': { kind: 'Text', text: 'A close beyond the stop.' } } },
    });
    if (confirmed.kind !== 'Confirmed') throw new Error(`expected Confirmed, got ${confirmed.kind}`);
    const tradeId = confirmed.postCommit.trade.tradeId;
    for (const [economicTime, price] of [[MONDAY_10, '2.10'], [MONDAY_11, '1.90']] as const) {
      const current = await stack.tradeRecord.getRecord({ tradeId, projection: 'AnalysisInput' });
      if (current.kind !== 'Found') throw new Error('no Trade');
      const legId = (current.projection as unknown as { plan: { legs: { factId: string }[] } }).plan.legs[0]!.factId;
      const members: PositionChangeMember[] = [{ kind: 'Execution', tradeId, action: 'Buy', instrument: XYZ_CALL, intent: { kind: 'ServesPlannedLeg', plannedLegId: legId }, quantity: '1', price, fee: '0.65', economicTime }];
      const result = await stack.tradeWorkflows.recordPositionChange({ originTradeId: tradeId, trades: [{ tradeId, expectedFactRevision: current.factRevision }], members, reflection: stack.reflection });
      if (result.kind !== 'Recorded') throw new Error(`expected Recorded, got ${JSON.stringify(result)}`);
    }
    return tradeId;
  };
  // The trader's press: the provider answers with these prices, stamped at the given instants, and Market Data holds them.
  const press = async (prices: readonly (readonly [instrumentKey: string, price: string, observedAt: string])[], tradingDate = TUESDAY) => {
    quotes.clear();
    for (const [key, price, observedAt] of prices) quotes.set(key, { kind: 'Quote', instrumentKey: key, tradingDate, price, observedAt });
    const result = await marketData.recover({ context: { kind: 'Current', asOf: time.now }, instruments: prices.map(([key]) => ({ instrumentKey: key, earliestExposure: MONDAY_10 })) });
    if (result.kind !== 'Recovered') throw new Error('expected a recovery');
    return result;
  };
  const openItems = async () => {
    const result = await views.browseTrades({ lifecycle: 'Open' });
    if (result.kind !== 'Ready') throw new Error(`expected Ready, got ${result.kind}`);
    return result.view.items as readonly OpenTradeItem[];
  };
  const detailOf = async (tradeId: string) => {
    const result = await views.getTradeDetail({ tradeId });
    if (result.kind !== 'Ready') throw new Error(`expected Ready, got ${result.kind}`);
    return result.view as OpenTradeDetail;
  };
  return { stack, time, marketData, views, longCall, press, openItems, detailOf };
}

describe('the provisional valuation of the Open list and Trade Detail (T11.25)', () => {
  it('should value an Open row from the Provisional Prices of every Instrument it needs, dated the as-of exchange date, when Market Data holds them', async () => {
    const book = await world();
    const trade = await book.stack.confirm({ symbol: 'XYZ', shares: '100', entry: '50.00', stop: '47.50', target: '56.00' });
    // Bought this morning, after Monday's close: the Mark-based row waits on today's close.
    await book.stack.fill(trade, TUESDAY_10, '100', '50.00');
    const [before] = await book.openItems();
    expect(before!.current.currentMarkedPnl).toEqual(containing({ kind: 'Unavailable', reason: 'AwaitingClose' }));

    // A Long Call on XYZ bought Monday, 2 contracts: its contract and its Underlying are both priced.
    await book.longCall();

    await book.press([['XYZ', '49.00', '2026-10-13T15:40:00Z'], [CALL_KEY, '2.50', '2026-10-13T15:41:00Z']]);
    const items = await book.openItems();
    const item = items.find((i) => i.openQuantity.compare(Rational.of(100n)) === 0);
    const call = items.find((i) => i.openQuantity.compare(Rational.of(2n)) === 0);

    // 100 shares at 50.00 with a 1.00 fee, priced 49.00; 1R is 250.
    expect(item!.current).toEqual(containing({
      expectedMarkDate: MONDAY,
      remainingOpenPnl: value(Rational.of(-101n)),
      currentMarkedPnl: value(Rational.of(-101n)),
      ongoingRiskToStop: value(Rational.of(150n)),
    }));
    for (const condition of item!.current.conditions) {
      expect(condition.result).toEqual({ kind: 'Value', value: containing({ evidence: containing({ date: TUESDAY }) }) });
    }
    // 2 contracts bought for 400.00 with 1.30 in fees, priced 2.50 on the contract and 49.00 on XYZ: 2 x 100 x 2.50 - 400 - 1.30.
    expect(call!.current).toEqual(containing({ expectedMarkDate: MONDAY, remainingOpenPnl: value(Rational.of(9870n, 100n)), currentMarkedPnl: value(Rational.of(9870n, 100n)) }));
    for (const condition of call!.current.conditions) {
      expect(condition.result).toEqual({ kind: 'Value', value: containing({ evidence: containing({ date: TUESDAY }) }) });
    }
  });
  it('should value an Instrument with no Provisional Price from its latest eligible Mark, name it among the Trade Mark-valued Instruments, and leave an Instrument with neither Missing, its older Mark only Stale context', async () => {
    // The contract is priced; its Underlying is not, so XYZ keeps Monday's Mark, 52.00, as of today.
    const fallback = await world();
    await fallback.longCall();
    await fallback.stack.saveMark('XYZ', '52.00');
    await fallback.press([[CALL_KEY, '2.50', '2026-10-13T15:41:00Z']]);
    const [priced] = await fallback.openItems();
    expect(priced!.current.remainingOpenPnl).toEqual(value(Rational.of(9870n, 100n)));
    expect(priced!.current.provisionalLabel?.someAtMark).toBe(true);
    expect(markValuedOf(await fallback.detailOf(priced!.tradeId))).toEqual(['XYZ']);
    // The Underlying's condition reads its Monday Mark, dated today.
    for (const condition of priced!.current.conditions) {
      expect(condition.result).toEqual({ kind: 'Value', value: containing({ underlying: expect.anything() as unknown, evidence: containing({ date: TUESDAY }) }) });
    }

    // The Underlying is priced; the contract has no price and no Monday Mark, only a Friday one: it is Missing today, the Friday Mark context only.
    const missing = await world();
    await missing.longCall();
    await missing.stack.saveMark(CALL_KEY, '2.00', '2026-10-09');
    await missing.press([['XYZ', '49.00', '2026-10-13T15:40:00Z']]);
    const [unpriced] = await missing.openItems();
    const unavailable = { kind: 'Unavailable', reason: 'MarkMissing', instrument: XYZ_CALL, date: TUESDAY };
    expect(unpriced!.current.provisionalLabel?.someAtMark).toBe(true);
    expect(markValuedOf(await missing.detailOf(unpriced!.tradeId))).toEqual([CALL_KEY]);
    expect(unpriced!.current.markResolution).toEqual({ kind: 'Missing', stale: containing({ tradingDate: '2026-10-09', price: '2' }) });
    expect(unpriced!.current.remainingOpenPnl).toEqual(unavailable);
    expect(unpriced!.current.currentMarkedPnl).toEqual(unavailable);
  });

  it('should value a Trade provisionally when at least one of its Instruments has a Provisional Price, give its figures the oldest of those prices times, and keep a Trade with none Mark-based and unlabelled', async () => {
    const book = await world();
    const abc = await book.stack.confirm({ symbol: 'ABC', shares: '100', entry: '50.00', stop: '47.50', target: '56.00' });
    await book.stack.fill(abc, '2026-10-12T14:00:00Z', '100', '50.00');
    await book.stack.saveMark('ABC', '51.00');
    await book.longCall();
    await book.stack.saveMark('XYZ', '52.00');
    const markBased = (await book.openItems()).find((i) => i.underlying === 'ABC')!;

    // The press asked for the call's Instruments only: the contract is priced at 11:41, its Underlying at 11:20.
    await book.press([[CALL_KEY, '2.50', '2026-10-13T15:41:00Z'], ['XYZ', '53.00', '2026-10-13T15:20:00Z']]);
    const items = await book.openItems();

    const row = items.find((i) => i.underlying === 'XYZ')!;
    expect(row.current.provisionalLabel).toEqual({ oldestPriceAt: '2026-10-13T15:20:00Z', someAtMark: false });
    const rowDetail = await book.detailOf(row.tradeId);
    expect(markValuedOf(rowDetail)).toEqual([]);
    expect(provisionalPricesOf(rowDetail)).toEqual([
      { instrumentKey: CALL_KEY, price: '2.50', observedAt: '2026-10-13T15:41:00Z' },
      { instrumentKey: 'XYZ', price: '53.00', observedAt: '2026-10-13T15:20:00Z' },
    ]);
    // The other row is exactly as before the press, with no label.
    const other = items.find((i) => i.underlying === 'ABC')!;
    expect(other.current).toEqual(markBased.current);
    expect(other.current).not.toHaveProperty('provisionalLabel');
  });

  it('should give a Stop or Target crossed at a Provisional Price its crossed status, and record no Deviation', async () => {
    const book = await world();
    const trade = await book.stack.confirm({ symbol: 'XYZ', shares: '100', entry: '50.00', stop: '47.50', target: '56.00' });
    await book.stack.fill(trade, MONDAY_10, '100', '50.00');
    await book.stack.saveMark('XYZ', '52.00');
    const [markBased] = await book.openItems();
    expect(markBased!.current.conditions.map((c) => c.result.kind === 'Value' && c.result.value.status)).toEqual(['Active', 'Active']);
    const dumpBefore = await dumpAll(book.stack.factory);

    // 47.00 is 0.50 below the Stop.
    await book.press([['XYZ', '47.00', '2026-10-13T15:40:00Z']]);
    const [item] = await book.openItems();

    const [stop, target] = item!.current.conditions;
    expect(stop).toEqual(containing({ role: 'Stop', result: { kind: 'Value', value: containing({ status: 'Breached', overrun: { dollars: Rational.of(50n), planR: Rational.of(1n, 5n) } }) } }));
    expect(target).toEqual(containing({ role: 'Target', result: { kind: 'Value', value: containing({ status: 'Active' }) } }));
    // The meter reads the price too, against the last close as its earlier reading: 100 shares at 47.00, and 199.00 at Monday's Mark.
    expect(item!.meter.now).toEqual({ kind: 'Value', value: containing({ pnl: Rational.of(-301n) }) });
    expect(item!.meter.previous).toEqual(containing({ tradingDate: MONDAY, pnl: Rational.of(199n), direction: 'Down' }));
    // Nothing is written, and no Deviation is recorded.
    expect(item!.deviationCount).toBe(0);
    expect(await dumpAll(book.stack.factory)).toEqual(dumpBefore);
  });

  it('should rank the Open list by the Provisional Prices its rows show, the Trade a price crosses the Stop of first', async () => {
    const book = await world();
    for (const symbol of ['ABC', 'XYZ']) {
      const trade = await book.stack.confirm({ symbol, shares: '100', entry: '50.00', stop: '47.50', target: '56.00' });
      await book.stack.fill(trade, MONDAY_10, '100', '50.00');
      await book.stack.saveMark(symbol, '52.00');
    }
    const orderBefore = (await book.openItems()).map((i) => i.underlying);
    // The Trade the Marks rank last is the one a price crosses the Stop of: it moves up when the price arrives.
    const last = orderBefore.at(-1)!;

    await book.press([[last, '47.00', '2026-10-13T15:40:00Z']]);
    const items = await book.openItems();

    // The row valued from the price now ranks first, on the Stop it breaches; the other row keeps its Mark-based place after it.
    expect(items.map((i) => i.underlying)).toEqual([last, orderBefore[0]]);
    expect(items[0]!.current.conditions[0]).toEqual(containing({ role: 'Stop', result: { kind: 'Value', value: containing({ status: 'Breached' }) } }));
    expect(items[0]!.attention.band).toBe('StopReached');
    expect(items[1]!.attention.band).not.toBe('StopReached');
  });

  it('should give Trade Detail the same provisional valuation', async () => {
    const book = await world();
    const xyz = await book.stack.confirm({ symbol: 'XYZ', shares: '100', entry: '50.00', stop: '47.50', target: '56.00' });
    await book.stack.fill(xyz, MONDAY_10, '100', '50.00');
    await book.stack.saveMark('XYZ', '52.00');
    const abc = await book.stack.confirm({ symbol: 'ABC', shares: '100', entry: '50.00', stop: '47.50', target: '56.00' });
    await book.stack.fill(abc, MONDAY_10, '100', '50.00');
    await book.stack.saveMark('ABC', '51.00');

    await book.press([['XYZ', '47.00', '2026-10-13T15:40:00Z']]);
    const detail = await book.detailOf(xyz.tradeId);
    const row = (await book.openItems()).find((i) => i.underlying === 'XYZ')!;

    // The figures are the row's: 100 shares at 47.00 with a 1.00 fee, the Stop Breached, dated today.
    expect(detail.current.evaluation.valuationDate).toBe(TUESDAY);
    expect(detail.current.evaluation.instruments[0]!.price).toEqual(containing({ price: '47.00' }));
    expect(detail.current.evaluation.currentMarkedPnl).toEqual(value(Rational.of(-301n)));
    expect(detail.current.evaluation.currentMarkedPnl).toEqual(row.current.currentMarkedPnl);
    expect(detail.current.evaluation.conditions[0]).toEqual(containing({ role: 'Stop', result: { kind: 'Value', value: containing({ status: 'Breached' }) } }));
    expect(detail.current.provisionalLabel).toEqual({ oldestPriceAt: '2026-10-13T15:40:00Z', someAtMark: false });
    expect(markValuedOf(detail)).toEqual([]);
    expect(provisionalPricesOf(detail)).toEqual([{ instrumentKey: 'XYZ', price: '47.00', observedAt: '2026-10-13T15:40:00Z' }]);
    // The meter reads the price too (T11.36-B3): the P&L at 47.00, past the Stop, with Monday's Mark-based result as the earlier reading.
    expect(detail.current.meter).toEqual(containing({ now: { kind: 'Value', value: containing({ pnl: Rational.of(-301n), zone: 'PastStop' }) }, previous: containing({ tradingDate: MONDAY, pnl: Rational.of(199n) }) }));
    // Monday's Mark stays the Mark it is, and a Trade with no price keeps Mark-based figures and no label.
    expect(detail.current).toEqual(containing({ expectedMarkDate: MONDAY, markResolution: containing({ kind: 'Available', mark: containing({ price: '52' }) }) }));
    const other = await book.detailOf(abc.tradeId);
    expect(other.current.evaluation.currentMarkedPnl).toEqual(value(Rational.of(99n)));
    expect(other.current).not.toHaveProperty('provisionalLabel');
  });

  it("should keep the Underlying's Mark acknowledged unavailable on Trade Detail while a Provisional Price values the Underlying, T10P.13-B1", async () => {
    const book = await world();
    const tradeId = await book.longCall();
    const other = await book.stack.confirm({ symbol: 'ABC', shares: '100', entry: '50.00', stop: '47.50', target: '56.00' });
    await book.stack.fill(other, MONDAY_10, '100', '50.00');
    await book.stack.saveMark('ABC', '51.00');
    await book.stack.acknowledge('XYZ', MONDAY);
    await book.press([['XYZ', '49.00', '2026-10-13T15:40:00Z']]);

    const detail = await book.detailOf(tradeId);
    expect(detail.current.evaluation.instruments.find((i) => i.instrument.kind === 'Stock')?.price).toEqual(containing({ kind: 'ProvisionalPrice' }));
    expect(detail.current.underlyingAcknowledged).toBe(true);
    // A Trade whose Underlying is not acknowledged carries none.
    expect((await book.detailOf(other.tradeId)).current).not.toHaveProperty('underlyingAcknowledged');
  });

  it('should give Trade Detail of a Trade opened today the provisional figures, with no first Marks due while Provisional Prices value it', async () => {
    const book = await world();
    const trade = await book.stack.confirm({ symbol: 'XYZ', shares: '100', entry: '50.00', stop: '47.50', target: '56.00' });
    const other = await book.stack.confirm({ symbol: 'ABC', shares: '100', entry: '50.00', stop: '47.50', target: '56.00' });
    // Both bought this morning, after Monday's close: the Mark-based figures wait on today's close.
    await book.stack.fill(trade, TUESDAY_10, '100', '50.00');
    await book.stack.fill(other, TUESDAY_10, '100', '50.00');
    const before = await book.detailOf(trade.tradeId);
    expect(before.current.firstMarksDue).toBeDefined();

    await book.press([['XYZ', '49.00', '2026-10-13T15:40:00Z']]);
    const detail = await book.detailOf(trade.tradeId);
    expect(detail.current.evaluation.currentMarkedPnl).toEqual(value(Rational.of(-101n)));
    expect(detail.current.provisionalLabel).toBeDefined();
    expect(detail.current).not.toHaveProperty('firstMarksDue');
    // A Trade with no Provisional Price keeps its first Marks due, unlabelled.
    const unpriced = await book.detailOf(other.tradeId);
    expect(unpriced.current.firstMarksDue).toBe(before.current.firstMarksDue);
    expect(unpriced.current).not.toHaveProperty('provisionalLabel');
  });

  it('should leave the evidence binding unchanged and add no stored read', async () => {
    const book = await world();
    const trade = await book.stack.confirm({ symbol: 'XYZ', shares: '100', entry: '50.00', stop: '47.50', target: '56.00' });
    await book.stack.fill(trade, MONDAY_10, '100', '50.00');
    await book.stack.saveMark('XYZ', '52.00');
    await book.longCall();
    await book.stack.saveMark(CALL_KEY, '2.20');
    const listOf = () => countRequests(() => book.views.browseTrades({ lifecycle: 'Open' }));
    const detailOf = () => countRequests(() => book.views.getTradeDetail({ tradeId: trade.tradeId }));
    const listBefore = await listOf();
    const detailBefore = await detailOf();

    await book.press([['XYZ', '47.00', '2026-10-13T15:40:00Z'], [CALL_KEY, '2.50', '2026-10-13T15:41:00Z']]);
    const listAfter = await listOf();
    const detailAfter = await detailOf();

    // The figures did change, yet the Workspace binding, the Market Data snapshot and every request made are the same.
    if (listAfter.result.kind !== 'Ready' || listBefore.result.kind !== 'Ready' || detailAfter.result.kind !== 'Ready' || detailBefore.result.kind !== 'Ready') throw new Error('expected Ready');
    expect((listAfter.result.view.items as readonly OpenTradeItem[]).every((i) => i.current.provisionalLabel !== undefined)).toBe(true);
    expect((detailAfter.result.view as OpenTradeDetail).current.provisionalLabel).toBeDefined();
    expect(listAfter.result.binding).toEqual(listBefore.result.binding);
    expect(detailAfter.result.binding).toEqual(detailBefore.result.binding);
    expect(listBefore.requests.length).toBeGreaterThan(0);
    expect(listAfter.requests).toEqual(listBefore.requests);
    expect(detailAfter.requests).toEqual(detailBefore.requests);
  });

  it('should give the Mark-based figures again once the session completes', async () => {
    const book = await world();
    const trade = await book.stack.confirm({ symbol: 'XYZ', shares: '100', entry: '50.00', stop: '47.50', target: '56.00' });
    await book.stack.fill(trade, MONDAY_10, '100', '50.00');
    await book.stack.saveMark('XYZ', '52.00');
    await book.press([['XYZ', '47.00', '2026-10-13T15:40:00Z']]);
    const [during] = await book.openItems();
    expect(during!.current.currentMarkedPnl).toEqual(value(Rational.of(-301n)));

    // Tuesday's session completes at 16:30 New York, when its Mark is saved.
    book.time.now = '2026-10-13T20:31:00Z';
    const saved = await book.marketData.save({ intention: 'RecordInitialManualMark', instrumentKey: 'XYZ', tradingDate: TUESDAY, price: '51.00', expectedResolutionRevision: 'None' });
    if (saved.kind !== 'Saved') throw new Error(`expected Saved, got ${saved.kind}`);
    const [after] = await book.openItems();
    const detail = await book.detailOf(trade.tradeId);

    // 100 shares bought at 50.00 with a 1.00 fee, Marked 51.00.
    expect(after!.current).toEqual(containing({ expectedMarkDate: TUESDAY, currentMarkedPnl: value(Rational.of(99n)) }));
    expect(detail.current).toEqual(containing({ expectedMarkDate: TUESDAY }));
    expect(detail.current.evaluation.currentMarkedPnl).toEqual(value(Rational.of(99n)));
    expect(after!.current).not.toHaveProperty('provisionalLabel');
    expect(detail.current).not.toHaveProperty('provisionalLabel');
  });
});

describe('valueTrade gives one observation per required Instrument (design 4.1)', () => {
  it('should give a Provisional Price as its own kind, so its entry says Provisional Price at its time and the Mark-valued Underlying keeps its Mark', async () => {
    const book = await world();
    const tradeId = await book.longCall();
    await book.stack.saveMark('XYZ', '52.00');
    await book.press([[CALL_KEY, '2.50', '2026-10-13T15:41:00Z']]);
    const found = await book.stack.tradeRecord.getRecord({ tradeId, projection: 'AnalysisInput' });
    if (found.kind !== 'Found') throw new Error('no Trade');

    const valuation = await valueTrade(await book.marketData.openReadSession({ kind: 'Current', asOf: NOON }), found.projection as TradeAnalysisRecord, { provisional: { asOf: NOON } });

    if (valuation.kind !== 'Valued') throw new Error(`expected Valued, got ${valuation.kind}`);
    const priceOf = (instrument: { kind: 'Stock'; symbol: string } | typeof XYZ_CALL) => valuation.current.instruments.find((i) => instrumentKey(i.instrument) === instrumentKey(instrument))?.price;
    expect(priceOf(XYZ_CALL)).toEqual({ kind: 'ProvisionalPrice', price: '2.50', observedAt: '2026-10-13T15:41:00Z' });
    expect(priceOf({ kind: 'Stock', symbol: 'XYZ' })).toEqual(containing({ kind: 'Mark', price: '52' }));
    // The Mark-based valuation beside it is unchanged: the contract has no Mark yet.
    expect(valuation.marks.instruments.map((i) => i.price.kind)).not.toContain('ProvisionalPrice');
  });
});

describe('current and marks (design 5.1)', () => {
  // The Long Call's valuation as the Open list asks for it: with Provisional Prices if the session is open and Market Data holds them.
  const valuedAt = async (book: Awaited<ReturnType<typeof world>>, tradeId: string, asOf: string) => {
    const found = await book.stack.tradeRecord.getRecord({ tradeId, projection: 'AnalysisInput' });
    if (found.kind !== 'Found') throw new Error('no Trade');
    const valuation = await valueTrade(await book.marketData.openReadSession({ kind: 'Current', asOf }), found.projection as TradeAnalysisRecord, { provisional: { asOf } });
    if (valuation.kind !== 'Valued') throw new Error(`expected Valued, got ${valuation.kind}`);
    return valuation;
  };

  it('should give one evaluation as both current and marks with no Provisional Prices (O-C3 on Mon Marks)', async () => {
    const book = await world();
    const tradeId = await book.longCall();
    await book.stack.saveMark('XYZ', '52.00');
    await book.stack.saveMark(CALL_KEY, '2.20');

    const valuation = await valuedAt(book, tradeId, NOON);

    // 2 contracts bought for 400.00 with 1.30 in fees, Marked 2.20: 2 x 100 x 2.20 - 400 - 1.30.
    expect(valuation.marks.currentMarkedPnl).toEqual(value(Rational.of(3870n, 100n)));
    expect(valuation.current).toBe(valuation.marks);
  });

  it('should give current from Provisional Prices while the session is open and the trader asked, and marks from the Expected Mark Date Marks', async () => {
    const book = await world();
    const tradeId = await book.longCall();
    await book.stack.saveMark('XYZ', '52.00');
    await book.stack.saveMark(CALL_KEY, '2.20');
    await book.press([[CALL_KEY, '2.50', '2026-10-13T15:41:00Z']]);

    const valuation = await valuedAt(book, tradeId, NOON);

    expect(valuation.current.currentMarkedPnl).toEqual(value(Rational.of(9870n, 100n)));
    expect(valuation.current.instruments.find((i) => instrumentKey(i.instrument) === CALL_KEY)?.price.kind).toBe('ProvisionalPrice');
    expect(valuation.marks.currentMarkedPnl).toEqual(value(Rational.of(3870n, 100n)));
    expect(valuation.marks.instruments.map((i) => i.price.kind)).not.toContain('ProvisionalPrice');
  });

  it('should give current from Marks once the session completes, even after a press (Tue 16:40)', async () => {
    const book = await world();
    const tradeId = await book.longCall();
    await book.stack.saveMark('XYZ', '52.00');
    await book.stack.saveMark(CALL_KEY, '2.20');
    await book.press([[CALL_KEY, '2.50', '2026-10-13T15:41:00Z']]);
    book.time.now = '2026-10-13T20:40:00Z';
    for (const [key, price] of [['XYZ', '51.00'], [CALL_KEY, '2.30']] as const) {
      const saved = await book.marketData.save({ intention: 'RecordInitialManualMark', instrumentKey: key, tradingDate: TUESDAY, price, expectedResolutionRevision: 'None' });
      if (saved.kind !== 'Saved') throw new Error(`expected Saved, got ${saved.kind}`);
    }

    const valuation = await valuedAt(book, tradeId, book.time.now);

    // 2 x 100 x 2.30 - 400 - 1.30.
    expect(valuation.marks.currentMarkedPnl).toEqual(value(Rational.of(5870n, 100n)));
    expect(valuation.current).toBe(valuation.marks);
  });

  it('should give settlement and the Plan Exit conditions from marks while current is provisional', async () => {
    // Friday 2026-11-20 at 12:00 New York: the contract expires today, so its valuation today finds it Due, and Thursday's Marks do not.
    const FRIDAY_NOON = '2026-11-20T17:00:00Z';
    const book = await world(FRIDAY_NOON);
    const tradeId = await book.longCall();
    await book.stack.saveMark('XYZ', '52.00', '2026-11-19');
    await book.stack.saveMark(CALL_KEY, '2.20', '2026-11-19');
    await book.press([[CALL_KEY, '2.50', '2026-11-20T16:41:00Z']], '2026-11-20');

    const valuation = await valuedAt(book, tradeId, FRIDAY_NOON);

    expect(valuation.current.settlement.map((s) => s.status)).toEqual(['Due']);
    expect(valuation.settlement).toEqual([]);
    expect(valuation.marks.settlement.map((s) => s.status)).toEqual(['NotYetDue']);
    for (const condition of valuation.marks.conditions) {
      expect(condition.result).toEqual({ kind: 'Value', value: containing({ evidence: containing({ date: '2026-11-19' }) }) });
    }
  });
});

// T10P.16: Valuation's one meter function, called by each coordinator with the evaluations it holds (design 5.2).
describe('the meter, built once (design 5.2)', () => {
  it('should read current against marks while provisional (Detail and the Open row give one reading for O-C3 at Thu 10:15)', async () => {
    const book = await world();
    const tradeId = await book.longCall();
    await book.stack.saveMark(CALL_KEY, '2.50', MONDAY);
    await book.stack.saveMark('XYZ', '52.00', MONDAY);
    await book.press([[CALL_KEY, '3.00', '2026-10-13T15:40:00Z']]);

    const detail = await book.detailOf(tradeId);
    const row = (await book.openItems()).find((i) => i.tradeId === tradeId)!;

    expect(detail.current.meter).toBeDefined();
    expect(detail.current.meter?.previous?.tradingDate).toBe(MONDAY);
    expect(row.meter).toEqual(detail.current.meter);
  });

  it("should read current against the caller's session-before evaluation on Marks alone (Detail's Replay and the Open list agree)", async () => {
    const { views, tradeId } = await seriesStack(R_BREN_U, 'strategy.long-call', '2026-11-16T22:00:00Z', { marksThrough: 10 });
    const detail = await views.getTradeDetail({ tradeId });
    if (detail.kind !== 'Ready') throw new Error('expected Ready');
    const replayed = await views.replayTrade({ tradeId, binding: detail.binding });
    if (replayed.kind !== 'Ready' || !('sessions' in replayed.view)) throw new Error('expected a replay');
    const list = await views.browseTrades({ lifecycle: 'Open' });
    if (list.kind !== 'Ready') throw new Error('expected Ready');
    const row = list.view.items.find((i) => i.tradeId === tradeId)!;

    expect(replayed.view.meter).toBeDefined();
    expect(replayed.view.meter?.previous?.tradingDate).toBe('2026-11-13');
    expect(replayed.view.meter).toEqual((row as OpenTradeItem).meter);
  }, 60_000);

  it("should give the Review card's meter from marks against the session before, and its dated-line meter with no before", async () => {
    const { stack, views, tradeId } = await seriesStack(R_BREN_U, 'strategy.long-call', '2026-11-16T22:00:00Z', { marksThrough: 10 });
    const opened = await stack.dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: '2026-11-16T22:00:00Z' });
    if (opened.kind !== 'Ready') throw new Error('expected Ready');
    const list = await views.browseTrades({ lifecycle: 'Open' });
    if (list.kind !== 'Ready') throw new Error('expected Ready');
    const row = list.view.items.find((i) => i.tradeId === tradeId) as OpenTradeItem;
    // 60 shares bought Wed Oct 7 and 40 Mon Oct 12, with Wed's Mark the latest: the dated close at Wed Oct 8 has its own meter.
    const dated = await reviewStack(MONDAY_1700);
    const xyz = await dated.confirm({ symbol: 'XYZ', shares: '100', entry: '50.00', stop: '47.50', target: '56.00', planTime: '2026-10-07T13:00:00Z' });
    await dated.fill(xyz, '2026-10-07T14:00:00Z', '60', '50.10');
    await dated.fill(xyz, TEN_AM, '40', '50.30');
    await dated.saveMark('XYZ', '52.00', '2026-10-08');
    const overview = await dated.dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: MONDAY_1700 });
    if (overview.kind !== 'Ready') throw new Error('expected Ready');
    const card = await dated.dailyReview.getTrade({ reviewDate: overview.reviewDate, tradeId: xyz.tradeId, binding: overview.binding });
    if (card.kind !== 'Ready') throw new Error('expected Ready');

    const cardMeter = opened.families.find((f) => f.family === 'Trades')!.trades.find((t) => t.tradeId === tradeId)!.meter;
    expect(cardMeter).toBeDefined();
    expect(cardMeter?.previous?.tradingDate).toBe('2026-11-13');
    expect(cardMeter).toEqual(row.meter);
    expect(card.trade.datedLastClose?.meter).toBeDefined();
    expect(card.trade.datedLastClose?.meter?.now.kind).toBe('Value');
    expect(card.trade.datedLastClose?.meter).not.toHaveProperty('previous');
  }, 60_000);
});

// T10P.17: each Instrument's Change, built once in Valuation (design 5.3); the Marks table shows these cells and subtracts nothing.
describe("each Instrument's Change, built once (design 5.3)", () => {
  it('should give each Instrument Change on Marks alone against the session before Mark, and none when it had no Mark then', async () => {
    // Wed 17:00: the Long Call was bought Monday; XYZ has a Mark each session, the call none on Tuesday.
    const book = await world('2026-10-14T21:00:00Z');
    const tradeId = await book.longCall();
    await book.stack.saveMark('XYZ', '52.00', MONDAY);
    await book.stack.saveMark('XYZ', '52.50', TUESDAY);
    await book.stack.saveMark('XYZ', '53.25', '2026-10-14');
    await book.stack.saveMark(CALL_KEY, '2.20', MONDAY);
    await book.stack.saveMark(CALL_KEY, '2.60', '2026-10-14');
    const detail = await book.views.getTradeDetail({ tradeId });
    if (detail.kind !== 'Ready') throw new Error('expected Ready');
    const replayed = await book.views.replayTrade({ tradeId, binding: detail.binding });
    if (replayed.kind !== 'Ready' || !('sessions' in replayed.view)) throw new Error('expected a replay');

    // XYZ: 53.25 against Tuesday's 52.50. The call: Tuesday had no Mark, so nothing, not 2.60 against Monday's 2.20.
    expect(replayed.view.change?.instruments).toEqual([{ instrumentKey: 'XYZ', dollars: Rational.of(3n, 4n) }]);
  }, 60_000);

  it('should give each Instrument Change while provisional as its Provisional Price minus the newest completed session Mark, T11.36-D11', async () => {
    const book = await world();
    const tradeId = await book.longCall();
    await book.stack.saveMark('XYZ', '52.00', MONDAY);
    await book.stack.saveMark(CALL_KEY, '2.20', MONDAY);
    await book.press([[CALL_KEY, '2.50', '2026-10-13T15:41:00Z']]);

    const detail = await book.detailOf(tradeId);

    // The call: 2.50 against Monday's 2.20. XYZ is valued from its Mark, so it has no Change.
    expect(detail.current.change?.instruments).toEqual([{ instrumentKey: CALL_KEY, dollars: Rational.of(3n, 10n) }]);
  });

  it('should give the Settlement Due Underlying row Change the same way', async () => {
    // Mon Nov 23 18:00: the call expired Fri Nov 20 and is Due; XYZ's Marks at the two columns are Fri 52.00 and Mon 51.00.
    const book = await world('2026-11-23T23:00:00Z');
    const tradeId = await book.longCall();
    await book.stack.saveMark('XYZ', '52.00', '2026-11-20');
    await book.stack.saveMark('XYZ', '51.00', '2026-11-23');

    const detail = await book.detailOf(tradeId);

    expect(detail.settlement).toHaveLength(1);
    expect(detail.settlementUnderlying?.change).toEqual(Rational.of(-1n));
  }, 60_000);
});
