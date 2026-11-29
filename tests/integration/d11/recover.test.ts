// I11.1 Recovery from the provider (AC-MARK-005, in full): bounded requests for real gaps only, no request for a Manual key, an acknowledged key
// recovered with its acknowledgment kept, an unsupported contract and a partial response leaving Manual tasks, a 429 and a dropped connection
// as diagnostics only, and unchanged dumps after a failure. The emulator's call log is the request-bound evidence (A338).
import { afterEach, describe, expect, it } from 'vitest';
import type { Application } from '../../../src/app/compose.ts';
import { instrumentKey } from '../../../src/domain/instrument/index.ts';
import { XYZ_CALL } from '../d7/support.ts';
import { candle, CANDLES, CANARY, closeWorlds, dumpAll, enableProvider, newWorld, observationsOf, REVIEW_DATE, seriesOf, TUESDAY_NOON, type World } from './support.ts';

afterEach(closeWorlds);

const request = (instruments: readonly { instrumentKey: string; earliestExposure: string }[]) => ({ context: { kind: 'Review' as const, reviewDate: REVIEW_DATE }, instruments });
const MNO_FROM_WED = { instrumentKey: 'MNO', earliestExposure: '2026-10-07T14:00:00Z' };

async function recover(app: Application, instruments = [MNO_FROM_WED]) {
  const result = await app.MarketData.recover(request(instruments));
  if (result.kind !== 'Recovered') throw new Error(`recover: ${result.kind}`);
  return result;
}

const recordOf = async (w: World, date: string, key: string) => (await observationsOf(w.d.factory)).find((r) => r.tradingDate === date && r.instrumentKey === key);

describe('I11.1 Recovery from the provider (AC-MARK-005)', () => {
  it('should ask only for real gaps, split around a Manual key, and ask nothing once the gaps are filled', async () => {
    const w = await newWorld(TUESDAY_NOON);
    await enableProvider(w.app);
    await w.app.MarketData.save({ intention: 'RecordInitialManualMark', instrumentKey: 'MNO', tradingDate: '2026-10-08', price: '15.00', expectedResolutionRevision: 'None' });
    w.emulator.state.setCandles('MNO', ['2026-10-07', '2026-10-08', '2026-10-09', REVIEW_DATE].map((date, i) => candle(date, String(11 + i))));

    const first = await recover(w.app);

    // The Manual key 2026-10-08 is never asked: the later gaps are one request (latest sessions first), the earlier gap another.
    expect(w.emulator.calls).toEqual([
      { method: 'GET', path: CANDLES('MNO'), query: { from: '2026-10-09', to: REVIEW_DATE }, bearer: true },
      { method: 'GET', path: CANDLES('MNO'), query: { from: '2026-10-07', to: '2026-10-07' }, bearer: true },
    ]);
    expect(first.diagnostics).toEqual([]);
    expect(first.manualTasks).toEqual([]);
    expect(first.gaps).toMatchObject([{ instrumentKey: 'MNO', missing: [], acknowledged: [] }]);
    const manual = await recordOf(w, '2026-10-08', 'MNO');
    expect(manual!.marks.map((m) => [m.price, m.source])).toEqual([['15', 'Manual']]);
    expect(manual!.bars).toEqual([]);
    expect((await recordOf(w, '2026-10-09', 'MNO'))!.marks[0]).toMatchObject({ price: '13', source: { provider: 'marketdata-app' } });

    w.emulator.calls.length = 0;
    await recover(w.app);

    // Nothing is left to ask for: no request at all.
    expect(w.emulator.calls).toEqual([]);
  });

  it('should carry the key only in the Authorization header and never in a result', async () => {
    const w = await newWorld(TUESDAY_NOON);
    await enableProvider(w.app);
    w.emulator.state.setCandles('MNO', [candle(REVIEW_DATE, '13.00')]);

    const result = await recover(w.app);

    expect(w.emulator.calls.every((c) => c.bearer)).toBe(true);
    expect(w.emulator.rawUrls.some((url) => url.includes(CANARY))).toBe(false);
    expect(JSON.stringify(result)).not.toContain(CANARY);
  });

  it('should recover an acknowledged key and keep its acknowledgment in the history', async () => {
    const w = await newWorld(TUESDAY_NOON);
    await enableProvider(w.app);
    const acknowledged = await w.app.MarketData.save({ intention: 'AssertUnavailable', instrumentKey: 'MNO', tradingDate: '2026-10-09', reason: 'No quote seen', expectedResolutionRevision: 'None' });
    if (acknowledged.kind !== 'Saved') throw new Error('acknowledgment not saved');
    w.emulator.state.setCandles('MNO', [candle('2026-10-07', '11.00'), candle('2026-10-08', '12.00'), candle('2026-10-09', '13.00'), candle(REVIEW_DATE, '14.00')]);

    const result = await recover(w.app);

    // The acknowledged session is asked for with the others, in one request.
    expect(w.emulator.calls.map((c) => c.query)).toEqual([{ from: '2026-10-07', to: REVIEW_DATE }]);
    expect(result.gaps).toMatchObject([{ instrumentKey: 'MNO', missing: [], acknowledged: [] }]);
    const stored = await recordOf(w, '2026-10-09', 'MNO');
    expect(stored!.marks).toMatchObject([{ price: '13', source: { provider: 'marketdata-app' } }]);
    expect(stored!.effectiveMarkId).toBe(stored!.marks[0]!.revisionId);
    // The acknowledgment stays in the record, its text unchanged.
    expect(stored!.acknowledgments).toMatchObject([{ reason: 'No quote seen' }]);
    expect(stored!.acknowledgments).toHaveLength(1);
    expect(await seriesOf(w.app, 'MNO', '2026-10-09', '2026-10-09')).toMatchObject([{ kind: 'Available', tradingDate: '2026-10-09', price: '13' }]);
  });

  it('should leave a Manual task, and say Unsupported, for a contract the provider does not carry', async () => {
    const w = await newWorld(TUESDAY_NOON);
    await enableProvider(w.app);
    const call = instrumentKey(XYZ_CALL);
    w.emulator.state.setCandles('MNO', [candle(REVIEW_DATE, '13.00')]);

    const result = await recover(w.app, [{ instrumentKey: 'MNO', earliestExposure: '2026-10-12T14:00:00Z' }, { instrumentKey: call, earliestExposure: '2026-10-12T14:00:00Z' }]);

    expect(result.diagnostics).toEqual([{ kind: 'Unsupported', instrumentKey: call }]);
    expect(result.manualTasks).toEqual([{ instrumentKey: call, tradingDate: REVIEW_DATE }]);
    expect(await recordOf(w, REVIEW_DATE, call)).toBeUndefined();
    expect((await recordOf(w, REVIEW_DATE, 'MNO'))!.marks).toHaveLength(1);
  });

  it('should leave a Manual task for a session a partial response did not return', async () => {
    const w = await newWorld(TUESDAY_NOON);
    await enableProvider(w.app);
    // The provider answers for two of the three asked sessions.
    w.emulator.state.setCandles('MNO', [candle('2026-10-08', '12.00'), candle(REVIEW_DATE, '14.00')]);

    const result = await recover(w.app, [{ instrumentKey: 'MNO', earliestExposure: '2026-10-08T14:00:00Z' }]);

    expect(w.emulator.calls.map((c) => c.query)).toEqual([{ from: '2026-10-08', to: REVIEW_DATE }]);
    expect(result.gaps).toMatchObject([{ instrumentKey: 'MNO', missing: ['2026-10-09'] }]);
    expect(result.manualTasks).toEqual([]);
    const review = await recover(w.app, [{ instrumentKey: 'MNO', earliestExposure: '2026-10-08T14:00:00Z' }]);
    // The session still missing is asked again, alone.
    expect(w.emulator.calls.slice(1).map((c) => c.query)).toEqual([{ from: '2026-10-09', to: '2026-10-09' }]);
    expect(review.gaps).toMatchObject([{ missing: ['2026-10-09'] }]);
  });

  it('should leave a Manual task for the Review Date when the answer lacks it', async () => {
    const w = await newWorld(TUESDAY_NOON);
    await enableProvider(w.app);
    w.emulator.state.setCandles('MNO', [candle('2026-10-08', '12.00')]);

    const result = await recover(w.app, [{ instrumentKey: 'MNO', earliestExposure: '2026-10-08T14:00:00Z' }]);

    expect(result.manualTasks).toEqual([{ instrumentKey: 'MNO', tradingDate: REVIEW_DATE }]);
  });

  it.each([
    ['429', 429 as const, { kind: 'RateLimited' }],
    ['a dropped connection', 'drop' as const, { kind: 'Unreachable', instrumentKey: 'MNO' }],
  ])('should report %s as a diagnostic only and change no stored record', async (_name, failure, diagnostic) => {
    const w = await newWorld(TUESDAY_NOON);
    await enableProvider(w.app);
    w.emulator.state.setCandles('MNO', [candle(REVIEW_DATE, '13.00')]);
    w.emulator.state.failPath(CANDLES('MNO'), failure);
    const before = await dumpAll(w.d.factory);

    const result = await recover(w.app);

    expect(result.diagnostics).toEqual([diagnostic]);
    expect(result.manualTasks).toEqual([{ instrumentKey: 'MNO', tradingDate: REVIEW_DATE }]);
    // The journal, the observations and every other store are as they were.
    expect(await dumpAll(w.d.factory)).toEqual(before);
    expect(JSON.stringify(result)).not.toContain(CANARY);
  });

  it('should cut a long gap into requests of at most 60 sessions, none beyond the bound of 200', async () => {
    const w = await newWorld(TUESDAY_NOON);
    await enableProvider(w.app);

    await recover(w.app, [{ instrumentKey: 'MNO', earliestExposure: '2026-01-05T15:00:00Z' }]);

    const spans = w.emulator.calls.map((c) => c.query);
    expect(spans.length).toBeGreaterThan(1);
    // Adjacent spans, newest first, covering the whole gap from the first session on.
    expect(spans.at(-1)!.from).toBe('2026-01-05');
    expect(spans[0]!.to).toBe(REVIEW_DATE);
    // Side by side: no session lies between one span's last and the next's first.
    for (let i = 1; i < spans.length; i += 1) expect(await seriesOf(w.app, 'MNO', spans[i]!.to!, spans[i - 1]!.from!)).toHaveLength(2);
    for (const span of spans) expect((await seriesOf(w.app, 'MNO', span.from!, span.to!)).length).toBeLessThanOrEqual(60);
  });

  it('should stop at 200 requests and name the Instruments it left unfetched as Partial', async () => {
    const w = await newWorld(TUESDAY_NOON);
    await enableProvider(w.app);
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const tickers = Array.from({ length: 201 }, (_, i) => letters[Math.floor(i / 26) % 26]! + letters[i % 26]! + 'Q');
    const instruments = tickers.map((t) => ({ instrumentKey: t, earliestExposure: '2026-10-12T14:00:00Z' }));

    const result = await recover(w.app, instruments);

    expect(w.emulator.calls).toHaveLength(200);
    expect(result.diagnostics.filter((d) => d.kind === 'Partial')).toEqual([{ kind: 'Partial', instrumentKeys: [tickers[200]] }]);
  });
});
