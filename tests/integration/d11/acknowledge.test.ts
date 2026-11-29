// I11.3 An acknowledgment never becomes a price (AC-MARK-003, in full): a provider error creates no acknowledgment, a fetched Mark on an
// acknowledged key resolves it Available with the acknowledgment kept in the history, and the calculations stay Unavailable until then.
import { afterEach, describe, expect, it } from 'vitest';
import { planStock, record } from '../d7/support.ts';
import { candle, CANDLES, closeWorlds, dumpAll, enableProvider, newWorld, observationsOf, REVIEW_DATE, seededWorld, TUESDAY_NOON } from './support.ts';

afterEach(closeWorlds);


describe('I11.3 An acknowledgment never becomes a price (AC-MARK-003)', () => {
  it.each([
    ['a 429', 429 as const],
    ['a 500', 500 as const],
    ['a dropped connection', 'drop' as const],
    ['a 401', 401 as const],
  ])('should create no acknowledgment when the provider answers with %s', async (_name, failure) => {
    const w = await newWorld(TUESDAY_NOON);
    await enableProvider(w.app);
    w.emulator.state.failPath(CANDLES('MNO'), failure);
    const before = await dumpAll(w.d.factory);

    const result = await w.app.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments: [{ instrumentKey: 'MNO', earliestExposure: '2026-10-12T14:00:00Z' }] });

    if (result.kind !== 'Recovered') throw new Error('recover');
    // The key is still Missing and still a Manual task; nothing was stored, so no record names an acknowledgment.
    expect(result.resolutions).toMatchObject([{ instrumentKey: 'MNO', resolution: { kind: 'Missing' } }]);
    expect(result.manualTasks).toEqual([{ instrumentKey: 'MNO', tradingDate: REVIEW_DATE }]);
    expect((await observationsOf(w.d.factory))).toEqual([]);
    expect(await dumpAll(w.d.factory)).toEqual(before);
  });

  it('should create no acknowledgment when the provider has no data for the key', async () => {
    const w = await newWorld(TUESDAY_NOON);
    await enableProvider(w.app);
    const result = await w.app.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments: [{ instrumentKey: 'MNO', earliestExposure: '2026-10-12T14:00:00Z' }] });

    if (result.kind !== 'Recovered') throw new Error('recover');
    expect(result.diagnostics).toEqual([{ kind: 'Unsupported', instrumentKey: 'MNO' }]);
    expect(result.resolutions).toMatchObject([{ resolution: { kind: 'Missing' } }]);
    expect((await observationsOf(w.d.factory))).toEqual([]);
  });

  it('should keep calculations Unavailable on an acknowledged key until a fetched Mark resolves it, then keep the acknowledgment in the history', async () => {
    const w = await seededWorld(TUESDAY_NOON, async (app) => {
      const tradeId = await planStock(app, 'XYZ', '50.00', '47.50', '56.00', '100', '2026-10-12T13:00:00Z');
      await record(app, tradeId, { quantity: '100', price: '50.00', economicTime: '2026-10-12T14:00:00Z' });
      return tradeId;
    });
    await enableProvider(w.app);
    const acknowledged = await w.app.MarketData.save({ intention: 'AssertUnavailable', instrumentKey: 'XYZ', tradingDate: REVIEW_DATE, reason: 'No quote seen', expectedResolutionRevision: 'None' });
    if (acknowledged.kind !== 'Saved') throw new Error('acknowledgment not saved');
    const pnlOf = (opened: Awaited<ReturnType<typeof w.app.DailyReview.open>>) => {
      if (opened.kind !== 'Ready') throw new Error(`open: ${opened.kind}`);
      const trades = opened.families.find((f) => f.family === 'Trades');
      if (trades?.family !== 'Trades') throw new Error('no Trades family');
      return trades.trades[0]!.pnl?.dollars;
    };

    // The provider is asked on the way in and has nothing: the acknowledgment holds and the figure stays Unavailable.
    const before = await w.app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_NOON });

    expect(w.emulator.calls.map((c) => c.query)).toEqual([{ from: REVIEW_DATE, to: REVIEW_DATE }]);
    expect(pnlOf(before)).toMatchObject({ kind: 'Unavailable', reason: 'AcknowledgedUnavailable' });
    const ackRecord = (await observationsOf(w.d.factory)).find((r) => r.instrumentKey === 'XYZ')!;
    expect(ackRecord.marks).toEqual([]);
    expect(ackRecord.effectiveAcknowledgmentId).not.toBeNull();

    w.emulator.state.setCandles('XYZ', [candle(REVIEW_DATE, '52.00')]);
    const after = await w.app.DailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_NOON });

    expect(pnlOf(after)).toMatchObject({ kind: 'Value' });
    const marks = (after.kind === 'Ready' ? after.families.find((f) => f.family === 'Marks') : undefined);
    if (marks?.family !== 'Marks') throw new Error('no Marks family');
    expect(marks.today).toMatchObject([{ instrumentKey: 'XYZ', resolution: { kind: 'Available', mark: { price: '52', source: { provider: 'marketdata-app' } } } }]);
    const stored = (await observationsOf(w.d.factory)).find((r) => r.instrumentKey === 'XYZ')!;
    // The Mark is the effective price; the acknowledgment is still in the record, unchanged and never turned into a price.
    expect(stored.marks).toMatchObject([{ price: '52' }]);
    expect(stored.effectiveMarkId).toBe(stored.marks[0]!.revisionId);
    expect(stored.acknowledgments).toEqual(ackRecord.acknowledgments);
    expect(stored.acknowledgments).toMatchObject([{ reason: 'No quote seen' }]);
  });
});
