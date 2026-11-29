// I11.2 A Manual override stays effective (AC-MARK-002, within D11's scope): a fetched Mark is overridden, a later recovery is offered a different
// close and a changed Bar, the override stays effective and the history names the override and the fetched Mark it replaced.
// Observed against the code (reported, not changed): a recovery never asks for a key that has an effective Mark, so a later recovery
// does not refresh that key's Bar; the row's "the Bar refreshes" is not reachable through the facade, and no case here claims it.
import { afterEach, describe, expect, it } from 'vitest';
import { candle, CANDLES, closeWorlds, enableProvider, newWorld, observationsOf, REVIEW_DATE, seriesOf, type StoredMark, TUESDAY_NOON, type World } from './support.ts';

afterEach(closeWorlds);

const MNO = { instrumentKey: 'MNO', earliestExposure: '2026-10-08T14:00:00Z' };

async function recover(w: World) {
  const result = await w.app.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments: [MNO] });
  if (result.kind !== 'Recovered') throw new Error(`recover: ${result.kind}`);
  return result;
}

const recordOf = async (w: World, date: string) => (await observationsOf(w.d.factory)).find((r) => r.tradingDate === date && r.instrumentKey === 'MNO')!;

describe('I11.2 A Manual override stays effective (AC-MARK-002)', () => {
  it('should keep the override effective through a later recovery and name both Marks in the history', async () => {
    const w = await newWorld(TUESDAY_NOON);
    await enableProvider(w.app);
    w.emulator.state.setCandles('MNO', [candle('2026-10-08', '11.00', '10.50', '11.50', '10.00'), candle('2026-10-09', '12.00'), candle(REVIEW_DATE, '13.00')]);
    await recover(w);
    const fetched = await recordOf(w, '2026-10-08');
    expect(fetched.marks).toMatchObject([{ price: '11', source: { provider: 'marketdata-app' } }]);
    expect(fetched.bars).toMatchObject([{ open: '10.5', high: '11.5', low: '10', close: '11' }]);

    const overridden = await w.app.MarketData.save({ intention: 'OverrideManualValuation', instrumentKey: 'MNO', tradingDate: '2026-10-08', price: '15.00', expectedResolutionRevision: fetched.resolutionRevision });
    expect(overridden).toMatchObject({ kind: 'Saved', classification: 'ManualOverride', resolution: { kind: 'Available', mark: { price: '15', source: 'Manual', overridden: true } } });

    // The provider now holds a different close and a changed Bar for the date, and a recovery runs again.
    w.emulator.state.setCandles('MNO', [candle('2026-10-08', '18.00', '17.00', '19.00', '16.00'), candle('2026-10-09', '12.00'), candle(REVIEW_DATE, '13.00')]);
    w.emulator.calls.length = 0;
    const later = await recover(w);

    // The overridden date is not asked for, and nothing of the provider's new answer reaches it.
    expect(w.emulator.calls.map((c) => c.query)).toEqual([]);
    expect(later.diagnostics).toEqual([]);
    const stored = await recordOf(w, '2026-10-08');
    const [first, second] = stored.marks as [StoredMark, StoredMark];
    expect(stored.marks).toHaveLength(2);
    expect(first).toMatchObject({ price: '11', source: { provider: 'marketdata-app' } });
    // The history names the override: its intention, the Mark it supersedes, and a Manual source.
    expect(second).toMatchObject({ price: '15', source: 'Manual', intention: 'ManualOverride', supersedes: first.revisionId, revisionNumber: 2 });
    expect(stored.effectiveMarkId).toBe(second.revisionId);
    const points = await seriesOf(w.app, 'MNO', '2026-10-08', '2026-10-08');
    expect(points).toMatchObject([{ kind: 'Available', tradingDate: '2026-10-08', price: '15', source: 'Manual', overridden: true }]);
    const frames = await w.app.MarketData.query({ kind: 'ResolveFrames', context: { kind: 'Historical', tradingDate: '2026-10-08' }, instruments: ['MNO'] });
    if (frames.kind !== 'Frames') throw new Error('frames');
    expect(frames.frames[0]!.resolution).toMatchObject({ kind: 'Available', mark: { price: '15', source: 'Manual', overridden: true } });
  });

  it('should not ask the provider for a Manual key even when the answer would differ', async () => {
    const w = await newWorld(TUESDAY_NOON);
    await enableProvider(w.app);
    await w.app.MarketData.save({ intention: 'RecordInitialManualMark', instrumentKey: 'MNO', tradingDate: REVIEW_DATE, price: '15.00', expectedResolutionRevision: 'None' });
    w.emulator.state.setCandles('MNO', [candle('2026-10-08', '11.00'), candle('2026-10-09', '12.00'), candle(REVIEW_DATE, '99.00')]);

    await recover(w);

    expect(w.emulator.calls.map((c) => c.path + JSON.stringify(c.query))).toEqual([CANDLES('MNO') + JSON.stringify({ from: '2026-10-08', to: '2026-10-09' })]);
    expect((await recordOf(w, REVIEW_DATE)).marks).toMatchObject([{ price: '15', source: 'Manual' }]);
  });
});
