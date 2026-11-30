// I11.12 Series carry gaps, points and candles (AC-MARK-004 in full; AC-MARK-006's partial row, Daily Bars in the frames; R5), through the real facade
// with the emulator as the provider: one range holds an interior gap, a close-only Mark date and Daily Bar dates, and nothing is interpolated.
import { afterEach, describe, expect, it } from 'vitest';
import { countRequests } from '../../support/request-counter.ts';
import { planStock, record } from '../d7/support.ts';
import { candle, closeWorlds, enableProvider, REVIEW_DATE, seededWorld, seriesOf, TUESDAY_NOON, type World } from './support.ts';

afterEach(closeWorlds);

// The sessions of the range: Wednesday 10-07 and Friday 10-09 around the interior gap on Thursday 10-08, and the Review Date, Monday 10-12.
const FROM = '2026-10-07';
const GAP = '2026-10-08';
const CLOSE_ONLY = '2026-10-09';

// A Trade on MNO whose exposure starts on the first session, so every session of the range is relevant.
const book = () =>
  seededWorld(TUESDAY_NOON, async (app) => {
    const tradeId = await planStock(app, 'MNO', '10.00', '9.00', '14.00', '100', '2026-10-07T13:00:00Z');
    await record(app, tradeId, { quantity: '100', price: '10.00', economicTime: '2026-10-07T14:00:00Z' });
    return tradeId;
  });

// Candles with distinct highs and lows on the first and last session, and one on the close-only date whose close the Manual Mark must not take.
// None on the gap date, so a series that carried a price or a candle forward would show it.
function publish(w: World): void {
  w.emulator.state.setCandles('MNO', [
    candle(FROM, '11.00', '10.50', '11.75', '10.25'),
    candle(CLOSE_ONLY, '99.00'),
    candle(REVIEW_DATE, '13.00', '12.50', '13.60', '12.40'),
  ]);
}

// The Manual Mark of the close-only date, saved before any recovery so the key is never asked of the provider.
async function saveCloseOnly(w: World): Promise<void> {
  const saved = await w.app.MarketData.save({ intention: 'RecordInitialManualMark', instrumentKey: 'MNO', tradingDate: CLOSE_ONLY, price: '12.00', expectedResolutionRevision: 'None' });
  if (saved.kind !== 'Saved') throw new Error(`save: ${saved.kind}`);
}

async function opened(w: World) {
  const result = await w.app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_NOON });
  if (result.kind !== 'Ready') throw new Error(`open: ${result.kind}`);
  return result;
}

describe('I11.12 Series carry gaps, points and candles', () => {
  it('should give a gap, a point and a candle in one range, with no price or candle invented for the gap', async () => {
    const w = await book();
    await enableProvider(w.app);
    await saveCloseOnly(w);
    publish(w);
    await opened(w);

    const points = await seriesOf(w.app, 'MNO', FROM, REVIEW_DATE);

    // Every completed session of the range is a point, in date order: nothing is dropped, nothing added.
    expect(points.map((p) => [p.tradingDate, p.kind])).toEqual([[FROM, 'Available'], [GAP, 'Missing'], [CLOSE_ONLY, 'Available'], [REVIEW_DATE, 'Available']]);
    // A candle: the provider's close is the Mark, and the Bar carries its own open, high and low.
    expect(points[0]).toMatchObject({ price: '11', source: { provider: 'marketdata-app' }, bar: { open: '10.5', high: '11.75', low: '10.25', close: '11' } });
    expect(points[3]).toMatchObject({ price: '13', bar: { open: '12.5', high: '13.6', low: '12.4', close: '13' } });
    // The gap: no price, no Bar and no carried field, whatever the sessions around it hold.
    expect(points[1]).toEqual({ kind: 'Missing', tradingDate: GAP, closeInstant: expect.any(String) as unknown });
    // A close-only date: the Manual Mark stands alone, and the provider's candle for the key was never asked for.
    expect(points[2]).not.toHaveProperty('bar');
    expect(points[2]).toMatchObject({ price: '12' });
  });

  it('should carry the same-date Bar in the frames of a session', async () => {
    const w = await book();
    await enableProvider(w.app);
    await saveCloseOnly(w);
    publish(w);
    await opened(w);

    for (const [date, bar] of [[REVIEW_DATE, { open: '12.5', high: '13.6', low: '12.4', close: '13' }], [CLOSE_ONLY, undefined], [GAP, undefined]] as const) {
      const frames = await w.app.MarketData.query({ kind: 'ResolveFrames', context: { kind: 'Review', reviewDate: date }, instruments: ['MNO'] });
      if (frames.kind !== 'Frames') throw new Error(`ResolveFrames ${date}: ${frames.kind}`);
      expect(frames.frames).toHaveLength(1);
      expect(frames.frames[0]!.bar, date).toEqual(bar === undefined ? undefined : expect.objectContaining(bar) as unknown);
    }
  });

  it("should open today's Review with a historical gap in the range", async () => {
    const w = await book();
    await enableProvider(w.app);
    await saveCloseOnly(w);
    publish(w);

    const review = await opened(w);

    const family = review.families.find((f) => f.family === 'Marks');
    if (family?.family !== 'Marks') throw new Error('no Marks family');
    // Today's Mark is fetched and resolved; the gap two sessions earlier is a gap in the series and blocks nothing.
    expect(family.today).toMatchObject([{ instrumentKey: 'MNO', tradingDate: REVIEW_DATE, task: null, resolution: { kind: 'Available', mark: { price: '13' } } }]);
    expect((await seriesOf(w.app, 'MNO', FROM, REVIEW_DATE)).find((p) => p.tradingDate === GAP)?.kind).toBe('Missing');
    // The gap is listed as an earlier one, not blocking, and the Review is not left incomplete for any Mark.
    expect(family.earlier).toMatchObject([{ instrumentKey: 'MNO', missing: [GAP], blocking: false }]);
    const reasons = review.completion.kind === 'Incomplete' ? review.completion.reasons : [];
    expect(reasons.map((r) => r.code)).not.toContain('MarkMissing');
  });

  it('should read one range of the observations for the series, the same with Bars as without (R5)', async () => {
    const withBars = await book();
    await enableProvider(withBars.app);
    await saveCloseOnly(withBars);
    publish(withBars);
    await opened(withBars);
    // The same Marks as Manual Marks: no Bar anywhere.
    const without = await book();
    for (const [tradingDate, price] of [[FROM, '11.00'], [CLOSE_ONLY, '12.00'], [REVIEW_DATE, '13.00']] as const) {
      const saved = await without.app.MarketData.save({ intention: 'RecordInitialManualMark', instrumentKey: 'MNO', tradingDate, price, expectedResolutionRevision: 'None' });
      if (saved.kind !== 'Saved') throw new Error(`save ${tradingDate}: ${saved.kind}`);
    }

    const a = await countRequests(() => seriesOf(withBars.app, 'MNO', FROM, REVIEW_DATE));
    const b = await countRequests(() => seriesOf(without.app, 'MNO', FROM, REVIEW_DATE));

    expect(a.result.some((p) => p.kind !== 'Missing' && p.bar !== undefined)).toBe(true);
    expect(b.result.every((p) => p.bar === undefined)).toBe(true);
    // The Bar is on the same record: the same requests in the same order, and one index read of the observations for the Instrument.
    expect(a.requests).toEqual(b.requests);
    expect(a.requests.filter((r) => r.store === 'observations' && r.on === 'index')).toHaveLength(1);
  });
});
