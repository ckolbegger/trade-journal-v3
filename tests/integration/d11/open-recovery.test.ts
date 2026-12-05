// I11.4 The Review opens with recovery run first (AC-REV-002 as far as D11 goes; AC-REV-005, changed Daily Bars): fetched Marks are in its
// frames and binding; Manual tasks and the diagnostic when the provider fails or has not published; evidence a recovery brings after a form
// opened makes the Action save return ReviewChanged.
// Observed against the code (reported, not changed): a recovery never asks for a key that already has an effective Mark, so a Bar cannot
// change alone through the facade; the evidence that changes here is a day's Mark and its Bar arriving together on a key that had only an
// acknowledgment. A Bar-only change is covered at the unit level (T11.12-B1).
import { afterEach, describe, expect, it } from 'vitest';
import type { Application } from '../../../src/app/compose.ts';
import type { DailyTradeReview } from '../../../src/app/types.ts';
import { instrumentKey } from '../../../src/domain/instrument/index.ts';
import { confirmOption, OC_PC1, planStock, record, recordOption, XYZ_CALL } from '../d7/support.ts';
import { candle, CANDLES, closeWorlds, enableProvider, REVIEW_DATE, seededWorld, TUESDAY_NOON } from './support.ts';

afterEach(closeWorlds);

const book = (now: string) =>
  seededWorld(now, async (app) => {
    const tradeId = await planStock(app, 'XYZ', '50.00', '47.50', '56.00', '100', '2026-10-12T13:00:00Z');
    await record(app, tradeId, { quantity: '100', price: '50.00', economicTime: '2026-10-12T14:00:00Z' });
    return tradeId;
  });

const open = async (app: Application, now: string) => {
  const opened = await app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: now });
  if (opened.kind !== 'Ready') throw new Error(`open: ${opened.kind}`);
  return opened;
};

// The card's replay Mark of XYZ on the Review Date: its resolution, and its Daily Bar beside a Mark.
const replayMarkOf = (trade: DailyTradeReview) => trade.replay?.sessions.find((s) => s.date === REVIEW_DATE)?.marks.find((m) => m.instrument.kind === 'Stock')?.resolution;

const marksRow = (opened: Awaited<ReturnType<typeof open>>) => {
  const family = opened.families.find((f) => f.family === 'Marks');
  if (family?.family !== 'Marks') throw new Error('no Marks family');
  return family.today[0]!;
};

describe('I11.4 The Review opens with recovery run first', () => {
  it('should open with the fetched Mark in its frames and its binding, with no Manual task and no diagnostic', async () => {
    const w = await book(TUESDAY_NOON);
    await enableProvider(w.app);
    w.emulator.state.setCandles('XYZ', [candle(REVIEW_DATE, '52.00')]);

    const opened = await open(w.app, TUESDAY_NOON);

    expect(marksRow(opened)).toMatchObject({ instrumentKey: 'XYZ', tradingDate: REVIEW_DATE, task: null, resolution: { kind: 'Available', mark: { price: '52', source: { provider: 'marketdata-app' } } } });
    expect(opened.diagnostics).toEqual([]);
    // One request, asked on the way in, before the Marks were valued.
    expect(w.emulator.calls.map((c) => c.query)).toEqual([{ from: REVIEW_DATE, to: REVIEW_DATE }]);
    // The binding is the one of the frames that hold the fetched Mark.
    const frames = await w.app.MarketData.query({ kind: 'ResolveFrames', context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments: ['XYZ'] });
    if (frames.kind !== 'Frames') throw new Error('frames');
    expect(opened.binding.marketDataSnapshotId).toBe(frames.snapshotId);
    expect(frames.frames[0]!.resolution).toMatchObject({ kind: 'Available', mark: { price: '52' } });
    // A card opened against that binding saves an Action.
    const card = await w.app.DailyReview.getTrade({ reviewDate: opened.reviewDate, tradeId: w.seeded, binding: opened.binding });
    if (card.kind !== 'Ready') throw new Error(`getTrade: ${card.kind}`);
    expect(card.trade.evaluation?.instruments[0]?.price).toMatchObject({ kind: 'Mark', price: '52' });
    expect(replayMarkOf(card.trade)?.bar).toMatchObject({ open: '52', high: '53', low: '51', close: '52' });
    expect(await w.app.DailyReview.save({ kind: 'SaveTradeAction', binding: card.trade.saveBinding, action: 'Hold' })).toMatchObject({ kind: 'Saved' });
  });

  it('should open with a Manual task and the diagnostic when the provider fails', async () => {
    const w = await book(TUESDAY_NOON);
    await enableProvider(w.app);
    w.emulator.state.setCandles('XYZ', [candle(REVIEW_DATE, '52.00')]);
    w.emulator.state.failPath(CANDLES('XYZ'), 429);

    const opened = await open(w.app, TUESDAY_NOON);

    expect(opened.diagnostics).toEqual([{ kind: 'RateLimited' }]);
    expect(marksRow(opened)).toMatchObject({ instrumentKey: 'XYZ', task: 'Manual', resolution: { kind: 'Missing' } });
    expect(opened.completion).toMatchObject({ kind: 'Incomplete', reasons: [{ code: 'MarkMissing', instrument: { kind: 'Stock', symbol: 'XYZ' }, tradingDate: REVIEW_DATE, trades: [w.seeded] }, { code: 'ActionMissing', tradeId: w.seeded }] });
  });

  it('should open with a Manual task and the diagnostic when the provider has not published', async () => {
    // A Long Call bought Monday. The provider's latest quote of the contract is stamped at 15:30, before the close: not the day's price.
    const w = await seededWorld(TUESDAY_NOON, async (app) => {
      const tradeId = (await confirmOption(app, 'O-C')).receipt.tradeId;
      await recordOption(app, tradeId, 'Buy', OC_PC1);
      return tradeId;
    });
    await enableProvider(w.app);
    const call = instrumentKey(XYZ_CALL);
    w.emulator.state.setCandles('XYZ', [candle(REVIEW_DATE, '52.00')]);
    w.emulator.state.setOptionQuote(call, REVIEW_DATE, { bid: '2.00', ask: '2.20', last: '2.10', updated: Date.parse('2026-10-12T19:30:00Z') / 1000 });

    const opened = await open(w.app, TUESDAY_NOON);

    expect(opened.diagnostics).toEqual([{ kind: 'NotPublished', instrumentKey: call, tradingDate: REVIEW_DATE }]);
    const family = opened.families.find((f) => f.family === 'Marks');
    if (family?.family !== 'Marks') throw new Error('no Marks family');
    expect(family.today.map((row) => [row.instrumentKey, row.task])).toEqual(expect.arrayContaining([[call, 'Manual']]));
    expect(family.today.find((row) => row.instrumentKey === 'XYZ')).toMatchObject({ task: null, resolution: { kind: 'Available' } });
  });

  it('should return ReviewChanged for an Action save when a recovery brings the evidence after the form opened', async () => {
    const w = await book(TUESDAY_NOON);
    await enableProvider(w.app);
    // The key holds an acknowledgment only, so it stays recoverable; the provider has nothing yet and the Review opens on it.
    const acknowledged = await w.app.MarketData.save({ intention: 'AssertUnavailable', instrumentKey: 'XYZ', tradingDate: REVIEW_DATE, reason: 'No quote seen', expectedResolutionRevision: 'None' });
    if (acknowledged.kind !== 'Saved') throw new Error('acknowledgment not saved');
    const opened = await open(w.app, TUESDAY_NOON);
    const card = await w.app.DailyReview.getTrade({ reviewDate: opened.reviewDate, tradeId: w.seeded, binding: opened.binding });
    if (card.kind !== 'Ready') throw new Error(`getTrade: ${card.kind}`);
    expect(replayMarkOf(card.trade)).toBeDefined();
    expect(replayMarkOf(card.trade)?.bar).toBeUndefined();

    // The provider publishes the day's Mark and Bar, and a recovery stores them while the form is open.
    w.emulator.state.setCandles('XYZ', [candle(REVIEW_DATE, '52.00')]);
    const recovered = await w.app.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments: [{ instrumentKey: 'XYZ', earliestExposure: '2026-10-12T14:00:00Z' }] });
    if (recovered.kind !== 'Recovered') throw new Error('recover');
    expect(recovered.frames[0]!.bar).toMatchObject({ close: '52' });

    const saved = await w.app.DailyReview.save({ kind: 'SaveTradeAction', binding: card.trade.saveBinding, action: 'Hold' });

    expect(saved).toMatchObject({ kind: 'ReviewChanged', evidence: { frames: [{ instrumentKey: 'XYZ', bar: { close: '52' }, resolution: { kind: 'Available', mark: { price: '52' } } }] } });
    // The Review reopened carries the new evidence and saves.
    const again = await open(w.app, TUESDAY_NOON);
    const fresh = await w.app.DailyReview.getTrade({ reviewDate: again.reviewDate, tradeId: w.seeded, binding: again.binding });
    if (fresh.kind !== 'Ready') throw new Error(`getTrade: ${fresh.kind}`);
    expect(await w.app.DailyReview.save({ kind: 'SaveTradeAction', binding: fresh.trade.saveBinding, action: 'Hold' })).toMatchObject({ kind: 'Saved' });
  });
});
