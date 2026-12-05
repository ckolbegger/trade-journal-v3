// I11.11 A Provisional Price is never recorded (AC-MARK-007 in full), through the real facade with the emulator as the provider: prices fetched
// on request during the session value the Open list and Trade Detail, while store dumps, bindings, the Review and a backup stay unchanged;
// none after the session completes; after the close a close-stamped quote is saved and an earlier one is not.
import { afterEach, describe, expect, it } from 'vitest';
import type { Application } from '../../../src/app/compose.ts';
import { instrumentKey, type Instrument } from '../../../src/domain/instrument/index.ts';
import { Rational } from '../../../src/domain/values/index.ts';
import type { OpenTradeItem } from '../../../src/coordinators/trade-views/index.ts';
import { exportBackup, linesOf, manifestOf } from '../d8/support.ts';
import { confirmOption, OC_PC1, planStock, record, recordOption, XYZ_CALL } from '../d7/support.ts';
import { candle, closeWorlds, dumpAll, enableProvider, launchWith, observationsOf, seededWorld, track, TUESDAY_NOON, type World } from './support.ts';

afterEach(closeWorlds);

const CALL = instrumentKey(XYZ_CALL);
const MONDAY = '2026-10-12';
const TUESDAY = '2026-10-13';
const WEDNESDAY_NOON = '2026-10-14T16:00:00Z';
const CLOSE = '2026-10-13T20:00:00Z';
const COMPLETED = '2026-10-13T20:31:00Z';
const STOCK_PRICED_AT = '2026-10-13T15:40:00.000Z';
const CALL_PRICED_AT = '2026-10-13T15:41:00.000Z';
const epoch = (instant: string) => Date.parse(instant) / 1000;

// A Long Stock Trade on XYZ (Stop 47.50) and a Long Call on XYZ, both entered Monday and valued at Monday's Marks, 52.00 and 2.10.
const book = () =>
  seededWorld(TUESDAY_NOON, async (app) => {
    const stock = await planStock(app, 'XYZ', '50.00', '47.50', '56.00', '100', '2026-10-12T13:00:00Z');
    await record(app, stock, { quantity: '100', price: '50.00', economicTime: '2026-10-12T14:00:00Z' });
    const call = (await confirmOption(app, 'O-C')).receipt.tradeId;
    await recordOption(app, call, 'Buy', OC_PC1);
    for (const [key, price] of [['XYZ', '52.00'], [CALL, '2.10']] as const) {
      const saved = await app.MarketData.save({ intention: 'RecordInitialManualMark', instrumentKey: key, tradingDate: MONDAY, price, expectedResolutionRevision: 'None' });
      if (saved.kind !== 'Saved') throw new Error(`save ${key}: ${saved.kind}`);
    }
    return { stock, call };
  });

// The provider's latest quotes: XYZ at 47.00, below the Stop, stamped 11:40 New York; the contract's mid 2.50 stamped 11:41.
function quote(w: World, stamps: { stock: string; call: string } = { stock: STOCK_PRICED_AT, call: CALL_PRICED_AT }): void {
  w.emulator.state.setLatestQuote('XYZ', { last: '47.00', bid: '46.95', ask: '47.05', updated: epoch(stamps.stock) });
  w.emulator.state.setOptionQuote(CALL, TUESDAY, { bid: '2.40', ask: '2.60', mid: '2.50', last: '2.45', updated: epoch(stamps.call) });
}

// The trader's press, as the Open list and Trade Detail send it.
async function press(app: Application, asOf: string) {
  const result = await app.MarketData.recover({ context: { kind: 'Current', asOf }, instruments: ['XYZ', CALL].map((key) => ({ instrumentKey: key, earliestExposure: '2026-10-12T14:00:00Z' })) });
  if (result.kind !== 'Recovered') throw new Error(`recover: ${result.kind}`);
  return result;
}

async function openItems(app: Application) {
  const page = await app.TradeViewsAndReporting.browseTrades({ lifecycle: 'Open' });
  if (page.kind !== 'Ready') throw new Error(`browseTrades: ${page.kind}`);
  return page.view.items as unknown as readonly OpenTradeItem[];
}

async function detailOf(app: Application, tradeId: string) {
  const result = await app.TradeViewsAndReporting.getTradeDetail({ tradeId });
  if (result.kind !== 'Ready') throw new Error(`getTradeDetail: ${result.kind}`);
  return result;
}

// The Provisional Prices a Detail's evaluation used, from each Instrument's entry, with their times.
async function provisionalPricesOf(app: Application, tradeId: string) {
  const { view } = await detailOf(app, tradeId);
  const { instruments } = (view as unknown as { current: { evaluation: { instruments: { instrument: Instrument; price: { kind: string; price?: string; observedAt?: string } }[] } } }).current.evaluation;
  return instruments.flatMap(({ instrument, price }) => (price.kind === 'ProvisionalPrice' ? [{ instrumentKey: instrumentKey(instrument), price: price.price, observedAt: price.observedAt }] : []));
}

async function reviewOf(app: Application, asOf: string) {
  const opened = await app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf });
  if (opened.kind !== 'Ready') throw new Error(`open: ${opened.kind}`);
  return opened;
}

const marksOf = (opened: Awaited<ReturnType<typeof reviewOf>>) => {
  const family = opened.families.find((f) => f.family === 'Marks');
  if (family?.family !== 'Marks') throw new Error('no Marks family');
  return family.today;
};

// The records of a backup, without the manifest line that holds its time and its digest of the whole.
const recordsOf = (bytes: Uint8Array) => linesOf(bytes).slice(0, -1);

const stockOf = (items: readonly OpenTradeItem[], tradeId: string) => items.find((i) => i.tradeId === tradeId)!;

describe('I11.11 A Provisional Price is never recorded', () => {
  it('should fetch nothing until the trader asks, then value the Open list and Trade Detail from the prices, the crossed Stop included', async () => {
    const w = await book();
    await enableProvider(w.app);
    quote(w);

    // Opening the screens asks the provider for nothing.
    const asked = w.emulator.calls.length;
    const before = await openItems(w.app);
    const detailBefore = await detailOf(w.app, w.seeded.stock);
    expect(w.emulator.calls.length).toBe(asked);
    // Without a price the Detail has no provisional valuation, so no meter reading of its own.
    expect((detailBefore.view as unknown as { current: { provisionalLabel?: unknown } }).current.provisionalLabel).toBeUndefined();
    expect(before.every((i) => i.current.provisionalLabel === undefined)).toBe(true);
    expect(stockOf(before, w.seeded.stock).current.conditions[0]).toMatchObject({ role: 'Stop', result: { kind: 'Value', value: { status: 'Active' } } });

    const pressed = await press(w.app, TUESDAY_NOON);

    // One bulk request for the stock and one for the contract, and the prices as fetched with their times.
    expect(w.emulator.calls.length).toBe(asked + 2);
    expect(pressed.provisional).toEqual(expect.arrayContaining([
      expect.objectContaining({ instrumentKey: 'XYZ', price: '47', observedAt: STOCK_PRICED_AT }),
      expect.objectContaining({ instrumentKey: CALL, price: '2.5', observedAt: CALL_PRICED_AT }),
    ]) as unknown);
    const items = await openItems(w.app);
    const stock = stockOf(items, w.seeded.stock);
    // Labelled provisional with the time of its price, dated today, with the Stop crossed and Monday's Mark still the Mark.
    expect(stock.current.provisionalLabel).toEqual({ oldestPriceAt: STOCK_PRICED_AT, someAtMark: false });
    expect(await provisionalPricesOf(w.app, w.seeded.stock)).toEqual([{ instrumentKey: 'XYZ', price: '47', observedAt: STOCK_PRICED_AT }]);
    expect(stock.current.conditions[0]).toMatchObject({ role: 'Stop', result: { kind: 'Value', value: { status: 'Breached' } } });
    const call = stockOf(items, w.seeded.call);
    expect(call.current.provisionalLabel?.oldestPriceAt).toBe(STOCK_PRICED_AT);
    expect((await provisionalPricesOf(w.app, w.seeded.call)).map((p) => [p.instrumentKey, p.price])).toEqual(expect.arrayContaining([[CALL, '2.5'], ['XYZ', '47']]) as unknown);
    // The figures are the prices' own. The stock: 100 shares bought at 50.00 with a 1.00 fee, priced 47.00, 1R 250: 100 x (47 - 50) - 1 = -301; the Stop 47.50 is crossed so nothing
    // more is at risk to it; the whole 4700 is worst case; the Target 56.00 is 100 x (56 - 47) = 900 away.
    const value = (n: bigint, d = 1n) => ({ kind: 'Value', value: Rational.of(n, d) });
    expect(stock.current).toMatchObject({
      remainingOpenPnl: value(-301n),
      currentMarkedPnl: value(-301n),
      currentMarkedPnlInPlanR: value(-301n, 250n),
      ongoingRiskToStop: value(0n),
      worstCaseOngoingRisk: value(4700n),
      incrementalRewardToTarget: value(900n),
      incrementalRewardToTargetInPlanR: value(18n, 5n),
    });
    // The contract, 1 bought at 2.10 with 0.65 in fees (cost 210.65), priced 2.50: 100 x 2.50 - 210.65 = 39.35; the Underlying at 47.00 is under its Stop 48.00.
    expect(call.current).toMatchObject({ remainingOpenPnl: value(787n, 20n), currentMarkedPnl: value(787n, 20n), ongoingRiskToStop: value(0n), worstCaseOngoingRisk: value(250n) });
    // Monday's Marks still stand as the rows' Mark resolutions, and the rest of their Mark-based fields are as they were before the press; the figures above are the only change.
    for (const [now, was] of [[stock, stockOf(before, w.seeded.stock)], [call, stockOf(before, w.seeded.call)]] as const) {
      expect(now.current.markResolution).toEqual(was.current.markResolution);
      expect(now.current.expectedMarkDate).toBe(was.current.expectedMarkDate);
      expect(now.current.atEntry).toEqual(was.current.atEntry);
      expect(now.current.datedLine).toEqual(was.current.datedLine);
      expect(now.deviationCount).toBe(was.deviationCount);
    }
    expect(stockOf(before, w.seeded.stock).current.markResolution).toMatchObject({ kind: 'Available', mark: { price: '52' } });
    expect(stockOf(before, w.seeded.call).current.markResolution).toMatchObject({ kind: 'Available', mark: { price: '2.1' } });
    // Trade Detail shows the same prices and the same crossed Stop.
    const detail = (await detailOf(w.app, w.seeded.stock)).view as unknown as { current: { provisionalLabel: unknown; meter?: unknown; evaluation: { conditions: unknown[] } } };
    const { meter } = detail.current;
    expect(detail.current.provisionalLabel).toEqual(stock.current.provisionalLabel);
    // The Detail's meter reads the prices too: the P&L at 47.00, past the Stop, with Monday's Mark-based 199 as the earlier reading.
    expect(meter).toMatchObject({ now: { kind: 'Value', value: { pnl: Rational.of(-301n), zone: 'PastStop' } }, previous: { pnl: Rational.of(199n) } });
    expect(detail.current.evaluation.conditions[0]).toMatchObject({ role: 'Stop', result: { kind: 'Value', value: { status: 'Breached' } } });
  });

  it('should leave every store, binding, Review and backup unchanged by the prices, and record no Deviation', async () => {
    const w = await book();
    await enableProvider(w.app);
    quote(w);
    // The Review opens (its Marks are in) and a backup is made, so the baselines are what the screens and a backup read.
    const reviewBefore = await reviewOf(w.app, TUESDAY_NOON);
    const exportedBefore = await exportBackup(w.app, w.d);
    const detailBefore = await detailOf(w.app, w.seeded.stock);
    const dumpBefore = await dumpAll(w.d.factory);
    const itemsBefore = await openItems(w.app);

    await press(w.app, TUESDAY_NOON);
    // The press moved the figures, so the unchanged stores below are not a press that did nothing.
    expect(stockOf(await openItems(w.app), w.seeded.stock).current.provisionalLabel).toBeDefined();

    expect(await dumpAll(w.d.factory)).toEqual(dumpBefore);
    expect((await detailOf(w.app, w.seeded.stock)).binding).toEqual(detailBefore.binding);
    const reviewAfter = await reviewOf(w.app, TUESDAY_NOON);
    expect(reviewAfter.binding).toEqual(reviewBefore.binding);
    expect(reviewAfter.completion).toEqual(reviewBefore.completion);
    expect(marksOf(reviewAfter)).toEqual(marksOf(reviewBefore));
    const exportedAfter = await exportBackup(w.app, w.d);
    expect(manifestOf(exportedAfter.bytes).sectionDigests).toEqual(manifestOf(exportedBefore.bytes).sectionDigests);
    expect(recordsOf(exportedAfter.bytes)).toEqual(recordsOf(exportedBefore.bytes));
    // No Deviation was recorded for the crossed Stop, and the Mark-based fields of the rows are as they were.
    expect(stockOf(await openItems(w.app), w.seeded.stock).deviationCount).toBe(0);
    expect((await observationsOf(w.d.factory)).flatMap((r) => r.marks.map((m) => m.price))).not.toContain('47');
    expect(stockOf(itemsBefore, w.seeded.stock).deviationCount).toBe(0);
  });

  it('should show Mark-based figures again after the application reloads', async () => {
    const w = await book();
    await enableProvider(w.app);
    quote(w);
    const before = await openItems(w.app);
    await press(w.app, TUESDAY_NOON);
    expect(stockOf(await openItems(w.app), w.seeded.stock).current.provisionalLabel).toBeDefined();

    w.app.persistence.close();
    const reloaded = track(w.emulator, await launchWith(w.d, w.emulator));

    const after = await openItems(reloaded);
    expect(after.every((i) => i.current.provisionalLabel === undefined)).toBe(true);
    expect(after).toEqual(before);
  });

  it('should drop the prices when the session completes and fetch nothing after it', async () => {
    const w = await seededWorld(TUESDAY_NOON, () => Promise.resolve(undefined));
    // A movable clock on the same device: the same application sees the session pass its completion.
    w.app.persistence.close();
    const time = { now: TUESDAY_NOON };
    const app = track(w.emulator, await launchWith(w.d, w.emulator, TUESDAY_NOON, { clock: { now: () => time.now } }));
    await enableProvider(app);
    quote(w);
    const stock = await planStock(app, 'XYZ', '50.00', '47.50', '56.00', '100', '2026-10-12T13:00:00Z');
    await record(app, stock, { quantity: '100', price: '50.00', economicTime: '2026-10-12T14:00:00Z' });
    const saved = await app.MarketData.save({ intention: 'RecordInitialManualMark', instrumentKey: 'XYZ', tradingDate: MONDAY, price: '52.00', expectedResolutionRevision: 'None' });
    if (saved.kind !== 'Saved') throw new Error(`save: ${saved.kind}`);

    await press(app, TUESDAY_NOON);
    expect(stockOf(await openItems(app), stock).current.provisionalLabel).toBeDefined();

    // 4:31 PM New York: the close has passed and the session has completed.
    time.now = COMPLETED;
    const asked = w.emulator.calls.length;
    expect(stockOf(await openItems(app), stock).current.provisionalLabel).toBeUndefined();
    const late = await app.MarketData.recover({ context: { kind: 'Current', asOf: COMPLETED }, instruments: [{ instrumentKey: 'XYZ', earliestExposure: '2026-10-12T14:00:00Z' }] });

    expect(late).toMatchObject({ kind: 'Recovered' });
    expect(w.emulator.calls.length).toBe(asked);
    expect(late.kind === 'Recovered' && late.provisional?.length).toBeFalsy();
    expect(stockOf(await openItems(app), stock).current.provisionalLabel).toBeUndefined();
  });

  it('should not save a price fetched during the session: the next Review holds a Manual task for a quote stamped before the close', async () => {
    const w = await book();
    await enableProvider(w.app);
    quote(w);
    await press(w.app, TUESDAY_NOON);
    // The provider publishes the stock's closing candle, away from the price fetched; the contract's quote stays as it was stamped, before the close.
    w.emulator.state.setCandles('XYZ', [candle(MONDAY, '52.00'), candle(TUESDAY, '48.20')]);

    w.app.persistence.close();
    const next = track(w.emulator, await launchWith(w.d, w.emulator, WEDNESDAY_NOON));
    const opened = await reviewOf(next, WEDNESDAY_NOON);

    expect(opened.reviewDate).toBe(TUESDAY);
    expect(opened.diagnostics).toEqual([{ kind: 'NotPublished', instrumentKey: CALL, tradingDate: TUESDAY }]);
    const rows = marksOf(opened);
    expect(rows.find((r) => r.instrumentKey === 'XYZ')).toMatchObject({ task: null, resolution: { kind: 'Available', mark: { price: '48.2', source: { provider: 'marketdata-app' } } } });
    expect(rows.find((r) => r.instrumentKey === CALL)).toMatchObject({ task: 'Manual', resolution: { kind: 'Missing' } });
    // Neither fetched price was recorded as a Mark.
    const prices = (await observationsOf(w.d.factory)).filter((r) => r.tradingDate === TUESDAY).flatMap((r) => r.marks.map((m) => [r.instrumentKey, m.price]));
    expect(prices).toEqual([['XYZ', '48.2']]);
  });

  it('should save the contract quote the provider stamps at the close as the session Mark in the next Review', async () => {
    const w = await book();
    await enableProvider(w.app);
    quote(w);
    await press(w.app, TUESDAY_NOON);
    // The provider now stamps the same quote at the close itself, and publishes the stock's candle.
    w.emulator.state.setOptionQuote(CALL, TUESDAY, { bid: '2.40', ask: '2.60', mid: '2.50', last: '2.45', updated: epoch(CLOSE) });
    w.emulator.state.setCandles('XYZ', [candle(MONDAY, '52.00'), candle(TUESDAY, '48.20')]);

    w.app.persistence.close();
    const next = track(w.emulator, await launchWith(w.d, w.emulator, WEDNESDAY_NOON));
    const opened = await reviewOf(next, WEDNESDAY_NOON);

    expect(opened.diagnostics).toEqual([]);
    expect(marksOf(opened).find((r) => r.instrumentKey === CALL)).toMatchObject({ task: null, resolution: { kind: 'Available', mark: { price: '2.5', observedAt: '2026-10-13T20:00:00.000Z', source: { provider: 'marketdata-app' } } } });
    expect((await observationsOf(w.d.factory)).filter((r) => r.tradingDate === TUESDAY).flatMap((r) => r.marks.map((m) => [r.instrumentKey, m.price]))).toEqual(expect.arrayContaining([['XYZ', '48.2'], [CALL, '2.5']]) as unknown);
  });
});
