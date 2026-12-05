// I10P.19 The since line and every Change are measured from the session just before (design record 2.1, 5.3; Q1, Q19), through the real
// facade with the emulator as the provider. A Long Stock Trade on XYZ, 100 shares bought at 40.00 on Monday 2026-10-12 with no fee, so
// its Trade P&L is 100 x (Mark - 40): Tuesday 10-13, Wednesday 10-14, Thursday 10-15 and Friday 10-16 are the sessions in view. The book is
// seeded at a late clock with the Marks it has, and each case reads it at the instant it names (October is EDT, UTC-4).
import { afterEach, describe, expect, it } from 'vitest';
import type { Application } from '../../../src/app/compose.ts';
import { Rational } from '../../../src/domain/values/index.ts';
import type { OpenTradeItem } from '../../../src/coordinators/trade-views/index.ts';
import { planStock, recordExit, closeReasonId, closeReviewDisposition, record } from '../d6/support.ts';
import { closeWorlds, enableProvider, launchWith, seededWorld, track, type World } from '../d11/support.ts';

afterEach(closeWorlds);

const SEEDED_AT = '2026-10-19T16:00:00Z';
const THU_1200 = '2026-10-15T16:00:00Z';
const THU_1740 = '2026-10-15T21:40:00Z';
const THU_1700 = '2026-10-15T21:00:00Z';
const FRI_1700 = '2026-10-16T21:00:00Z';
const WED_1640 = '2026-10-14T20:40:00Z';
const QUOTED_AT = Date.parse('2026-10-15T15:40:00Z') / 1000;
const BOUGHT = { quantity: '100', price: '40.00', economicTime: '2026-10-12T14:00:00Z', fee: '0.00' };
const dollars = (n: bigint) => Rational.of(n);
const value = (n: bigint) => ({ kind: 'Value', value: dollars(n) });

interface Shown {
  readonly change?: { readonly trade?: { readonly since: string; readonly dollars: Rational }; readonly instruments: readonly { readonly instrumentKey: string; readonly dollars: Rational }[] };
  readonly evaluation: { readonly currentMarkedPnl: unknown };
  readonly meter?: { readonly previous?: { readonly tradingDate: string; readonly pnl: Rational } };
}

// The Trade bought on Monday, with each given Mark saved by date, read at `now`.
async function book(marks: Readonly<Record<string, string>>, extra?: (app: Application, tradeId: string) => Promise<void>) {
  const w = await seededWorld(SEEDED_AT, async (app) => {
    const tradeId = await planStock(app, 'XYZ', '40.00', '38.00', '50.00', '100', '2026-10-12T13:00:00Z');
    await record(app, tradeId, BOUGHT);
    for (const [tradingDate, price] of Object.entries(marks)) await saveMark(app, tradingDate, price);
    await extra?.(app, tradeId);
    return tradeId;
  });
  return { ...w, tradeId: w.seeded };
}

async function saveMark(app: Application, tradingDate: string, price: string) {
  const saved = await app.MarketData.save({ intention: 'RecordInitialManualMark', instrumentKey: 'XYZ', tradingDate, price, expectedResolutionRevision: 'None' });
  if (saved.kind !== 'Saved') throw new Error(`save ${tradingDate}: ${saved.kind}`);
}

// The same Workspace read at another instant.
async function reopen(w: World, now: string): Promise<Application> {
  w.app.persistence.close();
  return track(w.emulator, await launchWith(w.d, w.emulator, now));
}

async function readings(app: Application, tradeId: string) {
  const detail = await app.TradeViewsAndReporting.getTradeDetail({ tradeId });
  if (detail.kind !== 'Ready') throw new Error(`getTradeDetail: ${detail.kind}`);
  const replayed = await app.TradeViewsAndReporting.replayTrade({ tradeId, binding: detail.binding });
  if (replayed.kind !== 'Ready') throw new Error(`replayTrade: ${replayed.kind} ${JSON.stringify(replayed)}`);
  const page = await app.TradeViewsAndReporting.browseTrades({ lifecycle: 'Open' });
  if (page.kind !== 'Ready') throw new Error(`browseTrades: ${page.kind}`);
  const row = (page.view.items as unknown as readonly OpenTradeItem[]).find((i) => i.tradeId === tradeId);
  return {
    current: (detail.view as unknown as { current: Shown }).current,
    replay: replayed.view as unknown as Pick<Shown, 'change' | 'meter'>,
    row,
  };
}

// The trader's press of "Get latest prices", with XYZ quoted at `last` at 11:40 Thursday.
async function pressAt(w: World, app: Application, last: string, now: string) {
  await enableProvider(app);
  w.emulator.state.setLatestQuote('XYZ', { last, bid: last, ask: last, updated: QUOTED_AT });
  const result = await app.MarketData.recover({ context: { kind: 'Current', asOf: now }, instruments: [{ instrumentKey: 'XYZ', earliestExposure: BOUGHT.economicTime }] });
  if (result.kind !== 'Recovered') throw new Error(`recover: ${result.kind}`);
}

describe('I10P.19 the before is the session just before (Q19)', () => {
  it('should measure the since line, while provisional, from the newest completed session Mark-based P&L, Marks giving 200 dollars on Wed Oct 14 and a Provisional Price giving 300 on Thu', async () => {
    const w = await book({ '2026-10-13': '41.00', '2026-10-14': '42.00' });
    const app = await reopen(w, THU_1200);
    await pressAt(w, app, '43.00', THU_1200);

    const { current } = await readings(app, w.tradeId);
    expect(current.evaluation.currentMarkedPnl).toEqual(value(300n));
    expect(current.change?.trade).toEqual({ since: '2026-10-14', dollars: dollars(100n) });
    // The meter's tick and the since line share the one before.
    expect(current.meter?.previous).toMatchObject({ tradingDate: '2026-10-14', pnl: dollars(200n) });
  });

  it('should give no since line, no meter tick and a dash for each Change when the session just before has no figure', async () => {
    const w = await book({ '2026-10-13': '42.00', '2026-10-15': '45.00' });
    const app = await reopen(w, THU_1700);

    const { current, replay, row } = await readings(app, w.tradeId);
    expect(current.evaluation.currentMarkedPnl).toEqual(value(500n));
    // Today the line would read +300.00 since Tue Oct 13, from the older session.
    expect(replay.change?.trade).toBeUndefined();
    expect(replay.change?.instruments).toEqual([]);
    expect(replay.meter?.previous).toBeUndefined();
    expect(row?.meter.previous).toBeUndefined();
  });

  it('should give them all again the next session', async () => {
    const w = await book({ '2026-10-13': '42.00', '2026-10-15': '45.00', '2026-10-16': '46.00' });
    const app = await reopen(w, FRI_1700);

    const { current, replay, row } = await readings(app, w.tradeId);
    expect(current.evaluation.currentMarkedPnl).toEqual(value(600n));
    expect(replay.change?.trade).toEqual({ since: '2026-10-15', dollars: dollars(100n) });
    expect(replay.change?.instruments).toEqual([{ instrumentKey: 'XYZ', dollars: dollars(1n) }]);
    expect(replay.meter?.previous).toMatchObject({ tradingDate: '2026-10-15', pnl: dollars(500n) });
    expect(row?.meter.previous).toMatchObject({ tradingDate: '2026-10-15', pnl: dollars(500n) });
  });

  it('should give no since line while provisional when the newest completed session has no figure', async () => {
    const w = await book({ '2026-10-13': '42.00' });
    const app = await reopen(w, THU_1200);
    await pressAt(w, app, '44.00', THU_1200);

    const { current } = await readings(app, w.tradeId);
    expect(current.evaluation.currentMarkedPnl).toEqual(value(400n));
    // The line is not the Replay's older figure and not a Mark-based one: there is none.
    expect(current.change?.trade).toBeUndefined();
    expect(current.meter?.previous).toBeUndefined();
  });

  it('should give the line from that session Marks once they are saved after the completion, Mark missing until then', async () => {
    const w = await book({ '2026-10-13': '41.00' });
    const app = await reopen(w, WED_1640);
    const missing = await readings(app, w.tradeId);
    expect(missing.current.evaluation.currentMarkedPnl).toMatchObject({ kind: 'Unavailable' });
    expect(missing.replay.change?.trade).toBeUndefined();

    await saveMark(app, '2026-10-14', '42.00');
    const saved = await readings(app, w.tradeId);
    expect(saved.current.evaluation.currentMarkedPnl).toEqual(value(200n));
    expect(saved.replay.change?.trade).toEqual({ since: '2026-10-13', dollars: dollars(100n) });
  });

  it('should give the Open row the tick Detail shows, from the same session just before', async () => {
    // The Trade is held at every close here: a Trade that held nothing at the earlier close yet is Open again cannot be recorded (its facts are
    // FlatBeforeLaterFacts), so the realized-P&L rule for that case is pinned at Valuation (change.test.ts).
    const w = await book({ '2026-10-13': '42.00', '2026-10-14': '44.00' });
    const app = await reopen(w, WED_1640);

    const { replay, row } = await readings(app, w.tradeId);
    expect(replay.meter?.previous).toMatchObject({ tradingDate: '2026-10-13', pnl: dollars(200n) });
    expect(row?.meter.previous).toEqual(replay.meter?.previous);
  });

  it('should give a sold-out Closed Trade no since line and no Change', async () => {
    const w = await book({ '2026-10-13': '42.00' }, async (app, tradeId) => {
      await recordExit(app, tradeId, [{ quantity: '100', price: '43.00', economicTime: '2026-10-14T15:00:00Z', fee: '0.00' }], { closeReasonId: await closeReasonId(app, 'Target Reached'), closeReview: await closeReviewDisposition(app, 'Defer') });
    });
    const app = await reopen(w, THU_1740);

    const detail = await app.TradeViewsAndReporting.getTradeDetail({ tradeId: w.tradeId });
    if (detail.kind !== 'Ready') throw new Error(detail.kind);
    expect((detail.view as unknown as { current: Pick<Shown, 'change' | 'meter'> }).current.change).toBeUndefined();
    const replayed = await app.TradeViewsAndReporting.replayTrade({ tradeId: w.tradeId, binding: detail.binding });
    if (replayed.kind !== 'Ready') throw new Error(replayed.kind);
    expect((replayed.view as unknown as Pick<Shown, 'change' | 'meter'>).change).toBeUndefined();
    expect((replayed.view as unknown as Pick<Shown, 'change' | 'meter'>).meter).toBeUndefined();
  });
});
