// I10P.22 The meter holds the expiration session's reading (Q18, Q25), through the real facade with the emulator as the provider.
// O-S2X: D7's short put, 2 MNO 20 Nov 2026 45 Puts sold Monday 2026-10-12 for 1.25 with a 1.30 fee. Friday 2026-11-20 is the expiration date; its Marks are the put
// at 0.00 and MNO at 46.00 (P&L +248.70, at the Target). From the day after, the P&L reads Settlement Due and the meter holds Friday's reading. November is EST (UTC-5).
import { afterEach, describe, expect, it } from 'vitest';
import type { Application } from '../../../src/app/compose.ts';
import { instrumentKey } from '../../../src/domain/instrument/index.ts';
import type { OpenTradeItem } from '../../../src/coordinators/trade-views/index.ts';
import { confirmOption, dec, FRIDAY_1600, MNO_PUT, optionPlanCommand, OS_S1, recordExpiration, recordOption } from '../d7/support.ts';
import { closeWorlds, enableProvider, launchWith, seededWorld, track, type World } from '../d11/support.ts';

afterEach(closeWorlds);

const PUT = instrumentKey(MNO_PUT);
const FRIDAY = '2026-11-20';
const SAT_1000 = '2026-11-21T15:00:00Z';
const MON_1700 = '2026-11-23T22:00:00Z';
const TUE_1700 = '2026-11-24T22:00:00Z';
const MON_1100 = '2026-11-23T16:00:00Z';
const QUOTED_AT = Date.parse('2026-11-23T15:40:00Z') / 1000;

interface Meter {
  readonly stop: unknown;
  readonly target: unknown;
  readonly now: { readonly kind: string; readonly value?: { readonly pnl: unknown; readonly zone: string } };
  readonly previous?: unknown;
  readonly held?: { readonly tradingDate: string };
}

async function saveMark(app: Application, key: string, tradingDate: string, price: string) {
  const saved = await app.MarketData.save({ intention: 'RecordInitialManualMark', instrumentKey: key, tradingDate, price, expectedResolutionRevision: 'None' });
  if (saved.kind !== 'Saved') throw new Error(`save ${key} ${tradingDate}: ${saved.kind}`);
}

// The short put recorded Monday, with Friday's Marks when asked, the clock seeded at Saturday so that Friday's Marks can be saved.
async function book(fridayMarks: boolean, expired = false) {
  const w = await seededWorld(SAT_1000, async (app) => {
    const tradeId = (await confirmOption(app, 'O-S')).receipt.tradeId;
    await recordOption(app, tradeId, 'Sell', OS_S1);
    if (fridayMarks) {
      await saveMark(app, PUT, FRIDAY, '0.00');
      await saveMark(app, 'MNO', FRIDAY, '46.00');
    }
    if (expired) await recordExpiration(app, tradeId, '2', FRIDAY_1600);
    return tradeId;
  });
  return { ...w, tradeId: w.seeded };
}

async function reopen(w: World, now: string): Promise<Application> {
  w.app.persistence.close();
  return track(w.emulator, await launchWith(w.d, w.emulator, now));
}

// The meter of the three places, and the P&L beside Detail's.
async function readings(app: Application, tradeId: string, now: string) {
  const detail = await app.TradeViewsAndReporting.getTradeDetail({ tradeId });
  if (detail.kind !== 'Ready') throw new Error(`getTradeDetail: ${detail.kind}`);
  const replayed = await app.TradeViewsAndReporting.replayTrade({ tradeId, binding: detail.binding });
  if (replayed.kind !== 'Ready') throw new Error(`replayTrade: ${replayed.kind}`);
  const page = await app.TradeViewsAndReporting.browseTrades({ lifecycle: 'Open' });
  if (page.kind !== 'Ready') throw new Error(`browseTrades: ${page.kind}`);
  const row = (page.view.items as unknown as readonly OpenTradeItem[]).find((i) => i.tradeId === tradeId);
  const review = await app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: now });
  if (review.kind !== 'Ready') throw new Error(`open: ${review.kind}`);
  const card = review.families.flatMap((f) => (f.family === 'Trades' ? f.trades : [])).find((t) => t.tradeId === tradeId);
  const current = (detail.view as unknown as { current: { evaluation: { currentMarkedPnl: unknown } } }).current;
  return {
    pnl: current.evaluation.currentMarkedPnl,
    detail: (replayed.view as unknown as { meter?: Meter }).meter,
    row: (row as unknown as { meter: Meter } | undefined)?.meter,
    card: card?.meter as unknown as Meter | undefined,
    onList: row !== undefined,
    onCard: card !== undefined,
  };
}

// The meter on each screen holds the Friday reading, with its label and no tick, while the P&L beside Detail's reads Settlement Due.
function expectHeldFriday(shown: Awaited<ReturnType<typeof readings>>) {
  expect(shown.pnl).toMatchObject({ kind: 'Unavailable', reason: 'SettlementDue' });
  for (const [place, meter] of Object.entries({ detail: shown.detail, row: shown.row, card: shown.card })) {
    expect(meter, place).toBeDefined();
    expect(meter!.now, place).toMatchObject({ kind: 'Value', value: { pnl: dec('248.70'), zone: 'PastTarget' } });
    expect(meter!.held, place).toEqual({ tradingDate: FRIDAY });
    expect(meter!.previous, place).toBeUndefined();
  }
}

describe('I10P.22 the held expiration reading (Q18, Q25)', () => {
  it('should hold Fridays reading for a contract expiring in the first week of the calendars coverage', async () => {
    // The short put recorded Tue 2024-01-02, expiring Fri 2024-01-05, the first week the calendar covers (from 2024-01-01); read Mon 2024-01-08 at 17:00 New York.
    const JAN_PUT = { ...MNO_PUT, expiration: '2024-01-05' };
    const w = await seededWorld('2024-01-06T15:00:00Z', async (app) => {
      const base = await optionPlanCommand(app, 'O-S', '2024-01-02T14:00:00Z');
      const result = await app.TradeWorkflows.confirmPlan({ ...base, plan: { ...base.plan, legs: [{ ...base.plan.legs[0]!, instrument: JAN_PUT }] } });
      if (result.kind !== 'Confirmed') throw new Error(`confirmPlan: ${JSON.stringify(result)}`);
      await recordOption(app, result.receipt.tradeId, 'Sell', { ...OS_S1, economicTime: '2024-01-02T15:00:00Z' });
      return result.receipt.tradeId;
    });
    const app = await reopen({ ...w, tradeId: w.seeded } as never, '2024-01-08T22:00:00Z');
    const { pnl, detail, row, card } = await readings(app, w.seeded, '2024-01-08T22:00:00Z');

    expect(pnl).toMatchObject({ kind: 'Unavailable', reason: 'SettlementDue' });
    for (const [place, meter] of Object.entries({ detail, row, card })) {
      expect(meter, place).toBeDefined();
      expect(meter!.held, place).toEqual({ tradingDate: '2024-01-05' });
    }
  });

  it('should give the MNO puts on Mon Nov 23 after the close, unsettled, the Friday reading on Detail, the Open row and the Review card, with no tick, while the P&L reads Settlement Due', async () => {
    const w = await book(true);
    const app = await reopen(w, MON_1700);
    expectHeldFriday(await readings(app, w.tradeId, MON_1700));
  });

  it('should give the same on Tue Nov 24, when the session before is no longer the expiration session', async () => {
    const w = await book(true);
    const app = await reopen(w, TUE_1700);
    expectHeldFriday(await readings(app, w.tradeId, TUE_1700));
  });

  it('should read Fridays Marks, with nothing provisional, on Mon Nov 23 during the session after Get latest prices', async () => {
    const w = await book(true);
    await enableProvider(w.app);
    const app = await reopen(w, MON_1100);
    w.emulator.state.setLatestQuote('MNO', { last: '46.00', bid: '45.95', ask: '46.05', updated: QUOTED_AT });
    w.emulator.state.setOptionQuote(PUT, FRIDAY, { bid: '0.00', ask: '0.00', mid: '0.00', last: '0.00', updated: QUOTED_AT });
    const pressed = await app.MarketData.recover({ context: { kind: 'Current', asOf: MON_1100 }, instruments: ['MNO', PUT].map((key) => ({ instrumentKey: key, earliestExposure: OS_S1.economicTime })) });
    if (pressed.kind !== 'Recovered') throw new Error(`recover: ${pressed.kind}`);
    const detail = await app.TradeViewsAndReporting.getTradeDetail({ tradeId: w.tradeId });
    if (detail.kind !== 'Ready') throw new Error(`getTradeDetail: ${detail.kind}`);
    const page = await app.TradeViewsAndReporting.browseTrades({ lifecycle: 'Open' });
    if (page.kind !== 'Ready') throw new Error(`browseTrades: ${page.kind}`);
    const row = (page.view.items as unknown as readonly OpenTradeItem[]).find((i) => i.tradeId === w.tradeId) as unknown as { meter: Meter; current: unknown };
    const current = (detail.view as unknown as { current: { meter?: Meter; provisionalLabel?: unknown; evaluation: { currentMarkedPnl: unknown } } }).current;
    // The session the app reads is still Friday's, whose Marks are saved: nothing is left to price at Monday, so nothing is provisional, as on Saturday (T10P.21).
    expect(current.provisionalLabel).toBeUndefined();
    expect(current.evaluation.currentMarkedPnl).toMatchObject({ kind: 'Value', value: dec('248.70') });
    expect(row.meter.now).toMatchObject({ kind: 'Value', value: { pnl: dec('248.70'), zone: 'PastTarget' } });
  });

  it('should hold the empty track, labelled the same, when the expiration session had no Marks', async () => {
    const w = await book(false);
    const app = await reopen(w, TUE_1700);
    const { pnl, detail, row, card } = await readings(app, w.tradeId, TUE_1700);

    expect(pnl).toMatchObject({ kind: 'Unavailable', reason: 'SettlementDue' });
    for (const [place, meter] of Object.entries({ detail, row, card })) {
      expect(meter, place).toBeDefined();
      expect(meter!.now.kind, place).not.toBe('Value');
      expect(meter!.stop, place).toEqual({ kind: 'Value', value: dec('-351.30') });
      expect(meter!.held, place).toEqual({ tradingDate: FRIDAY });
      expect(meter!.previous, place).toBeUndefined();
    }
  });

  it('should give no meter once the Expiration is recorded', async () => {
    const w = await book(true, true);
    const app = await reopen(w, TUE_1700);
    const { detail, onList, onCard } = await readings(app, w.tradeId, TUE_1700);

    expect(detail).toBeUndefined();
    expect(onList).toBe(false);
    expect(onCard).toBe(false);
  });
});
