// I10P.21 Trade Detail shows the meter while settlement is due (design record 5.2; Q17), through the real facade with the emulator as the provider.
// O-S2X: D7's short put, 2 MNO 20 Nov 2026 45 Puts sold Monday 2026-10-12 for 1.25 with a 1.30 fee. Friday 2026-11-20 is the expiration date, so settlement is due
// from that day on; its Marks are the put at 0.00 and MNO at 46.00 (P&L +248.70, at the Target). November is EST (UTC-5): the session closes at 21:00Z and completes at 21:30Z.
import { afterEach, describe, expect, it } from 'vitest';
import type { Application } from '../../../src/app/compose.ts';
import { instrumentKey } from '../../../src/domain/instrument/index.ts';
import type { OpenTradeItem } from '../../../src/coordinators/trade-views/index.ts';
import { confirmOption, dec, MNO_PUT, OS_S1, recordOption } from '../d7/support.ts';
import { closeWorlds, enableProvider, launchWith, seededWorld, track, type World } from '../d11/support.ts';

afterEach(closeWorlds);

const PUT = instrumentKey(MNO_PUT);
const FRIDAY = '2026-11-20';
const FRI_1100 = '2026-11-20T16:00:00Z';
const FRI_1640 = '2026-11-20T21:40:00Z';
const SAT_1000 = '2026-11-21T15:00:00Z';
const QUOTED_AT = Date.parse('2026-11-20T15:40:00Z') / 1000;
const dollars = dec;

interface Meter {
  readonly stop: unknown;
  readonly target: unknown;
  readonly now: { readonly kind: string; readonly value?: { readonly pnl: unknown; readonly zone: string } };
}

async function saveMark(app: Application, instrumentKey: string, tradingDate: string, price: string) {
  const saved = await app.MarketData.save({ intention: 'RecordInitialManualMark', instrumentKey, tradingDate, price, expectedResolutionRevision: 'None' });
  if (saved.kind !== 'Saved') throw new Error(`save ${instrumentKey} ${tradingDate}: ${saved.kind}`);
}

// The short put recorded Monday, with Friday's Marks when asked, the clock seeded at Saturday so that Friday's Marks can be saved.
async function book(fridayMarks: boolean) {
  const w = await seededWorld(SAT_1000, async (app) => {
    const tradeId = (await confirmOption(app, 'O-S')).receipt.tradeId;
    await recordOption(app, tradeId, 'Sell', OS_S1);
    if (fridayMarks) {
      await saveMark(app, PUT, FRIDAY, '0.00');
      await saveMark(app, 'MNO', FRIDAY, '46.00');
    }
    return tradeId;
  });
  return { ...w, tradeId: w.seeded };
}

async function reopen(w: World, now: string): Promise<Application> {
  w.app.persistence.close();
  return track(w.emulator, await launchWith(w.d, w.emulator, now));
}

async function readings(app: Application, tradeId: string) {
  const detail = await app.TradeViewsAndReporting.getTradeDetail({ tradeId });
  if (detail.kind !== 'Ready') throw new Error(`getTradeDetail: ${detail.kind}`);
  const replayed = await app.TradeViewsAndReporting.replayTrade({ tradeId, binding: detail.binding });
  if (replayed.kind !== 'Ready') throw new Error(`replayTrade: ${replayed.kind}`);
  const page = await app.TradeViewsAndReporting.browseTrades({ lifecycle: 'Open' });
  if (page.kind !== 'Ready') throw new Error(`browseTrades: ${page.kind}`);
  const row = (page.view.items as unknown as readonly OpenTradeItem[]).find((i) => i.tradeId === tradeId)!;
  const current = (detail.view as unknown as { current: { meter?: Meter; provisionalLabel?: unknown; evaluation: { currentMarkedPnl: unknown } } }).current;
  const replay = replayed.view as unknown as { meter?: Meter };
  return { current, replay, row: row as unknown as { meter: Meter; settlement: readonly unknown[] } };
}

describe('I10P.21 the meter on Detail while settlement is due (Q17)', () => {
  it('should give the MNO puts Detail the meter while its settlement is due, valued at Fridays Marks, the reading the Open row gives', async () => {
    const w = await book(true);
    const app = await reopen(w, SAT_1000);
    const { current, replay, row } = await readings(app, w.tradeId);

    expect(row.settlement).toHaveLength(1);
    expect(current.provisionalLabel).toBeUndefined();
    expect(replay.meter).toBeDefined();
    expect(replay.meter!.now).toMatchObject({ kind: 'Value', value: { pnl: dollars('248.70'), zone: 'PastTarget' } });
    expect(replay.meter!.stop).toEqual({ kind: 'Value', value: dollars('-351.30') });
    expect(replay.meter!.target).toEqual({ kind: 'Value', value: dollars('248.70') });
    expect({ stop: replay.meter!.stop, target: replay.meter!.target, now: replay.meter!.now }).toEqual({ stop: row.meter.stop, target: row.meter.target, now: row.meter.now });
  });

  it('should give it the empty track from Fridays completion until Fridays Marks are saved', async () => {
    const w = await book(false);
    const app = await reopen(w, FRI_1640);
    const { replay, row } = await readings(app, w.tradeId);

    expect(row.settlement).toHaveLength(1);
    expect(replay.meter).toBeDefined();
    expect(replay.meter!.now.kind).not.toBe('Value');
    expect(replay.meter!.now).toEqual(row.meter.now);
  });

  it('should give it from Provisional Prices during Fridays session, labelled provisional', async () => {
    const w = await book(false);
    await enableProvider(w.app);
    const app = await reopen(w, FRI_1100);
    w.emulator.state.setLatestQuote('MNO', { last: '46.00', bid: '45.95', ask: '46.05', updated: QUOTED_AT });
    w.emulator.state.setOptionQuote(PUT, FRIDAY, { bid: '0.04', ask: '0.06', mid: '0.05', last: '0.05', updated: QUOTED_AT });
    const pressed = await app.MarketData.recover({ context: { kind: 'Current', asOf: FRI_1100 }, instruments: ['MNO', PUT].map((key) => ({ instrumentKey: key, earliestExposure: OS_S1.economicTime })) });
    if (pressed.kind !== 'Recovered') throw new Error(`recover: ${pressed.kind}`);
    const { current, row } = await readings(app, w.tradeId);

    // Not due before Friday's completion (D10P review, T10P.21's ocr finding).
    expect(row.settlement).toHaveLength(0);
    expect(current.provisionalLabel).toBeDefined();
    expect(current.meter).toBeDefined();
    expect(current.meter!.now).toMatchObject({ kind: 'Value', value: { pnl: dollars('238.70') } });
    expect(row.meter.now).toEqual(current.meter!.now);
  });
});
