// I10P.20 The Open list ranks by the valuation it shows (design record 2.2; Q2), through the real facade with the emulator as the provider.
// Two Long Stock Trades, 100 shares bought at 50.00 on Monday 2026-10-12 with a 1.00 fee, Stop 47.50 and Target 56.00: Monday's Marks are
// XYZ 48.00 (P&L -201.00) and ABC 52.00 (+199.00). Tuesday 2026-10-13 is read at noon, during the session (October is EDT, UTC-4).
import { afterEach, describe, expect, it } from 'vitest';
import type { Application } from '../../../src/app/compose.ts';
import { Rational } from '../../../src/domain/values/index.ts';
import type { OpenTradeItem } from '../../../src/coordinators/trade-views/index.ts';
import { planStock, record } from '../d6/support.ts';
import { closeWorlds, enableProvider, launchWith, seededWorld, track, type World } from '../d11/support.ts';

afterEach(closeWorlds);

const TUESDAY_NOON = '2026-10-13T16:00:00Z';
const TUESDAY_1640 = '2026-10-13T20:40:00Z';
const MONDAY = '2026-10-12';
const TUESDAY = '2026-10-13';
const QUOTED_AT = Date.parse('2026-10-13T15:40:00Z') / 1000;
const BOUGHT = { quantity: '100', price: '50.00', economicTime: '2026-10-12T14:00:00Z', fee: '1.00' };

async function saveMark(app: Application, instrumentKey: string, tradingDate: string, price: string) {
  const saved = await app.MarketData.save({ intention: 'RecordInitialManualMark', instrumentKey, tradingDate, price, expectedResolutionRevision: 'None' });
  if (saved.kind !== 'Saved') throw new Error(`save ${instrumentKey} ${tradingDate}: ${saved.kind}`);
}

// The two Trades with Monday's Marks, the application's clock at Tuesday noon and movable.
async function book() {
  const w = await seededWorld(TUESDAY_NOON, async (app) => {
    for (const symbol of ['XYZ', 'ABC']) {
      const tradeId = await planStock(app, symbol, '50.00', '47.50', '56.00', '100', '2026-10-12T13:00:00Z');
      await record(app, tradeId, BOUGHT);
      await saveMark(app, symbol, MONDAY, symbol === 'XYZ' ? '48.00' : '52.00');
    }
  });
  const time = { now: TUESDAY_NOON };
  w.app.persistence.close();
  const app = track(w.emulator, await launchWith(w.d, w.emulator, TUESDAY_NOON, { clock: { now: () => time.now } }));
  return { w, app, time };
}

async function openItems(app: Application) {
  const page = await app.TradeViewsAndReporting.browseTrades({ lifecycle: 'Open' });
  if (page.kind !== 'Ready') throw new Error(`browseTrades: ${page.kind}`);
  return page.view.items as unknown as readonly OpenTradeItem[];
}

const order = (items: readonly OpenTradeItem[]) => items.map((i) => i.underlying);

// The trader's press, with ABC quoted at 47.00 (below its Stop) at 11:40 Tuesday.
async function pressAbc(w: World, app: Application) {
  await enableProvider(app);
  w.emulator.state.setLatestQuote('ABC', { last: '47.00', bid: '46.95', ask: '47.05', updated: QUOTED_AT });
  const result = await app.MarketData.recover({ context: { kind: 'Current', asOf: TUESDAY_NOON }, instruments: ['ABC', 'XYZ'].map((key) => ({ instrumentKey: key, earliestExposure: BOUGHT.economicTime })) });
  if (result.kind !== 'Recovered') throw new Error(`recover: ${result.kind}`);
}

describe("I10P.20 the Open list's order follows its valuation (Q2)", () => {
  it('should rank by the latest prices while provisional, ABC at minus 301 with its Stop breached above XYZ at minus 201', async () => {
    const { w, app } = await book();
    // On the Marks, the Trade nearer its Stop leads: XYZ at -201 above ABC at +199.
    expect(order(await openItems(app))).toEqual(['XYZ', 'ABC']);

    await pressAbc(w, app);
    const items = await openItems(app);

    expect(order(items)).toEqual(['ABC', 'XYZ']);
    const [abc, xyz] = items;
    expect(abc!.current.provisionalLabel).toBeDefined();
    expect(abc!.attention.band).toBe('StopReached');
    expect(abc!.current.currentMarkedPnl).toEqual({ kind: 'Value', value: Rational.of(-301n) });
    expect(xyz!.current.provisionalLabel).toBeUndefined();
    expect(xyz!.current.currentMarkedPnl).toEqual({ kind: 'Value', value: Rational.of(-201n) });
  });

  it('should rank by Marks again once the session completes, and by the session own Marks once they are saved', async () => {
    const { w, app, time } = await book();
    await pressAbc(w, app);
    expect(order(await openItems(app))).toEqual(['ABC', 'XYZ']);

    // 4:40 PM: the close has passed and the session has completed, with no Tuesday Mark yet. Neither row shows a price any more,
    // and ABC no longer ranks by the latest prices: its Stop is not breached on any Mark.
    time.now = TUESDAY_1640;
    const missing = await openItems(app);
    expect(missing.every((i) => i.current.provisionalLabel === undefined)).toBe(true);
    expect(missing.find((i) => i.underlying === 'ABC')!.attention.band).toBe('EvidenceLimited');

    // Tuesday's Marks are saved: ABC at 47.00 (Stop breached) and XYZ at 49.00 (-101.00), ranked on those, not on Monday's.
    await saveMark(app, 'ABC', TUESDAY, '47.00');
    await saveMark(app, 'XYZ', TUESDAY, '49.00');
    const saved = await openItems(app);
    expect(order(saved)).toEqual(['ABC', 'XYZ']);
    expect(saved[0]!.attention.band).toBe('StopReached');
    expect(saved[0]!.current.currentMarkedPnl).toEqual({ kind: 'Value', value: Rational.of(-301n) });
    expect(saved[1]!.current.currentMarkedPnl).toEqual({ kind: 'Value', value: Rational.of(-101n) });
  });

  it('should leave the Daily Review order Mark-based after a press', async () => {
    const { w, app } = await book();
    const ids = new Map((await openItems(app)).map((i) => [i.tradeId, i.underlying] as const));
    const reviewOrder = async () => {
      const opened = await app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_NOON });
      if (opened.kind !== 'Ready') throw new Error(`open: ${opened.kind}`);
      const family = opened.families.find((f) => f.family === 'Trades');
      if (family?.family !== 'Trades') throw new Error('no Trades family');
      return family.trades.map((t) => ids.get(t.tradeId));
    };
    expect(await reviewOrder()).toEqual(['XYZ', 'ABC']);

    await pressAbc(w, app);

    // The Open list moved on the price; the Review, which ranks on the session's Marks, did not.
    expect(order(await openItems(app))).toEqual(['ABC', 'XYZ']);
    expect(await reviewOrder()).toEqual(['XYZ', 'ABC']);
  });
});
