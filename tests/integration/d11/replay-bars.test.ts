// T11.28 The replay's sessions carry each Bar: the stock's, and an option's Underlying's (A330: an option has no Bar), through replayTrade on
// the real facade with the emulator as the provider. A Bar changes no figure, and a replay reads nothing more for it (R5).
import { afterEach, describe, expect, it } from 'vitest';
import type { Application } from '../../../src/app/compose.ts';
import { instrumentKey } from '../../../src/domain/instrument/index.ts';
import { countRequests } from '../../support/request-counter.ts';
import { confirmOption, OC_PC1, planStock, record, recordOption, XYZ_CALL } from '../d7/support.ts';
import { candle, closeWorlds, enableProvider, seededWorld, type World } from './support.ts';

afterEach(closeWorlds);

// Wednesday 2026-10-14 noon in New York: the sessions of Monday 10-12 and Tuesday 10-13 are completed.
const WEDNESDAY_NOON = '2026-10-14T16:00:00Z';
const SESSIONS = ['2026-10-12', '2026-10-13'];
const REVIEW = { kind: 'Review' as const, reviewDate: '2026-10-13' };

// A Long Stock Trade on ABC and a Long Call on XYZ, both entered Monday 10-12.
const book = () =>
  seededWorld(WEDNESDAY_NOON, async (app) => {
    const stock = await planStock(app, 'ABC', '50.00', '47.50', '56.00', '100', '2026-10-12T13:00:00Z');
    await record(app, stock, { quantity: '100', price: '50.00', economicTime: '2026-10-12T14:00:00Z' });
    const option = (await confirmOption(app, 'O-C')).receipt.tradeId;
    await recordOption(app, option, 'Buy', OC_PC1);
    return { stock, option };
  });

const CLOSES = { ABC: ['52.00', '53.00'], XYZ: ['40.00', '41.00'] } as const;

// The Marks of the book as Manual Marks: no Bar anywhere.
async function saveManualMarks(app: Application) {
  const call = instrumentKey(XYZ_CALL);
  const prices: [string, string, string][] = [['ABC', SESSIONS[0]!, '52.00'], ['ABC', SESSIONS[1]!, '53.00'], ['XYZ', SESSIONS[0]!, '40.00'], ['XYZ', SESSIONS[1]!, '41.00'], [call, SESSIONS[0]!, '2.00'], [call, SESSIONS[1]!, '2.50']];
  for (const [key, tradingDate, price] of prices) {
    const saved = await app.MarketData.save({ intention: 'RecordInitialManualMark', instrumentKey: key, tradingDate, price, expectedResolutionRevision: 'None' });
    if (saved.kind !== 'Saved') throw new Error(`save ${key} ${tradingDate}: ${saved.kind}`);
  }
}

// The provider's candles for the stocks, recovered into the Workspace; the option Mark stays Manual (the provider has no candle for it).
async function recoverCandles(w: World) {
  await enableProvider(w.app);
  for (const symbol of ['ABC', 'XYZ'] as const) w.emulator.state.setCandles(symbol, SESSIONS.map((date, i) => candle(date, CLOSES[symbol][i]!)));
  const recovered = await w.app.MarketData.recover({ context: REVIEW, instruments: ['ABC', 'XYZ'].map((instrumentKey) => ({ instrumentKey, earliestExposure: '2026-10-12T14:00:00Z' })) });
  if (recovered.kind !== 'Recovered') throw new Error(`recover: ${recovered.kind}`);
  const call = instrumentKey(XYZ_CALL);
  for (const [i, tradingDate] of SESSIONS.entries()) {
    const saved = await w.app.MarketData.save({ intention: 'RecordInitialManualMark', instrumentKey: call, tradingDate, price: ['2.00', '2.50'][i]!, expectedResolutionRevision: 'None' });
    if (saved.kind !== 'Saved') throw new Error(`save ${tradingDate}: ${saved.kind}`);
  }
}

// replayTrade on a fresh launch, beside the Detail's binding as the screen sends it.
async function replayOf(w: World, tradeId: string) {
  const detail = await w.app.TradeViewsAndReporting.getTradeDetail({ tradeId });
  if (detail.kind !== 'Ready') throw new Error(`getTradeDetail: ${detail.kind}`);
  const counted = await countRequests(() => w.app.TradeViewsAndReporting.replayTrade({ tradeId, binding: detail.binding }));
  if (counted.result.kind !== 'Ready') throw new Error(`replayTrade: ${counted.result.kind}`);
  return { view: counted.result.view, requests: counted.requests };
}

describe('T11.28 The replay carries each Bar', () => {
  it('should give each replay session the Underlying or stock Bar when one exists', async () => {
    const w = await book();
    await recoverCandles(w);

    const stock = (await replayOf(w, w.seeded.stock)).view;
    const option = (await replayOf(w, w.seeded.option)).view;

    // The stock's own Bar, each session.
    expect(stock.sessions.map((s) => s.marks.map((m) => m.resolution.bar))).toMatchObject([
      [{ open: '52', high: '53', low: '51', close: '52' }],
      [{ open: '53', high: '54', low: '52', close: '53' }],
    ]);
    // The option Trade's Underlying has its Bar; the contract has none (A330).
    expect(option.instruments.map(instrumentKey)).toEqual(['XYZ', instrumentKey(XYZ_CALL)]);
    expect(option.sessions.map((s) => s.marks.map((m) => m.resolution.bar?.close))).toEqual([['40', undefined], ['41', undefined]]);
    expect(option.sessions.map((s) => s.marks.map((m) => m.resolution.kind))).toEqual([['Available', 'Available'], ['Available', 'Available']]);
  });

  // The replay without any Bar: the same closes entered by hand.
  const manualBook = async () => {
    const w = await book();
    await saveManualMarks(w.app);
    return w;
  };
  // A view with each Mark's resolution (source, revision and Bar) taken out: what is left is every figure.
  const figuresOf = (view: Awaited<ReturnType<typeof replayOf>>['view']) => ({
    ...view,
    sessions: view.sessions.map((s) => ({ ...s, marks: s.marks.map(({ resolution, ...rest }) => ({ ...rest, price: resolution.kind === 'Available' ? resolution.mark.price : null })) })),
  });

  it('should leave every figure equal with and without Bars', async () => {
    const withBars = await book();
    await recoverCandles(withBars);
    const without = await manualBook();

    for (const trade of ['stock', 'option'] as const) {
      const a = (await replayOf(withBars, withBars.seeded[trade])).view;
      const b = (await replayOf(without, without.seeded[trade])).view;
      expect(a.sessions.length).toBe(2);
      expect(figuresOf(a)).toEqual(figuresOf(b));
    }
    // The Bars are there to be left out.
    expect((await replayOf(withBars, withBars.seeded.stock)).view.sessions[0]!.marks[0]!.resolution.bar).toBeDefined();
    expect((await replayOf(without, without.seeded.stock)).view.sessions[0]!.marks[0]!.resolution.bar).toBeUndefined();
  });

  it('should read nothing more for the Bars', async () => {
    const withBars = await book();
    await recoverCandles(withBars);
    const without = await manualBook();

    for (const trade of ['stock', 'option'] as const) {
      const a = await replayOf(withBars, withBars.seeded[trade]);
      const b = await replayOf(without, without.seeded[trade]);
      // The same requests, in the same order; one series read an Instrument on the observations store (R5).
      expect(a.requests).toEqual(b.requests);
      const perInstrument = a.requests.filter((r) => r.store === 'observations' && r.on === 'index');
      expect(perInstrument).toHaveLength(a.view.instruments.length);
    }
  });
});
