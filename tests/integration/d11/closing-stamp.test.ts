// I11.5 The closing stamp (spec item 3): a quote stamped before the close is not saved; the same key stamped at the close is, after the
// session completes. An option's price is the provider's mid, stamped with the quote's own instant (A329, A331).
import { afterEach, describe, expect, it } from 'vitest';
import { instrumentKey } from '../../../src/domain/instrument/index.ts';
import { XYZ_CALL } from '../d7/support.ts';
import { closeWorlds, dumpAll, enableProvider, launchWith, newWorld, observationsOf, REVIEW_DATE, track, TUESDAY_NOON } from './support.ts';

afterEach(closeWorlds);

const CALL = instrumentKey(XYZ_CALL);
const CLOSE = '2026-10-12T20:00:00Z';
const epoch = (instant: string) => Date.parse(instant) / 1000;
const quote = (updated: string) => ({ bid: '2.00', ask: '2.20', mid: '2.13', last: '2.05', updated: epoch(updated) });
const exposure = [{ instrumentKey: CALL, earliestExposure: '2026-10-12T14:00:00Z' }];


describe('I11.5 The closing stamp (spec item 3)', () => {
  it('should not save a quote stamped before the close, and save the same key stamped at the close', async () => {
    const w = await newWorld(TUESDAY_NOON);
    await enableProvider(w.app);
    w.emulator.state.setOptionQuote(CALL, REVIEW_DATE, quote('2026-10-12T19:59:59Z'));
    const before = await dumpAll(w.d.factory);

    const early = await w.app.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments: exposure });

    if (early.kind !== 'Recovered') throw new Error('recover');
    expect(early.diagnostics).toEqual([{ kind: 'NotPublished', instrumentKey: CALL, tradingDate: REVIEW_DATE }]);
    expect(early.manualTasks).toEqual([{ instrumentKey: CALL, tradingDate: REVIEW_DATE }]);
    expect(await dumpAll(w.d.factory)).toEqual(before);

    // The provider now stamps the same key at the close itself.
    w.emulator.state.setOptionQuote(CALL, REVIEW_DATE, quote(CLOSE));
    const stamped = await w.app.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments: exposure });

    if (stamped.kind !== 'Recovered') throw new Error('recover');
    expect(stamped.diagnostics).toEqual([]);
    expect(stamped.manualTasks).toEqual([]);
    expect(stamped.resolutions).toMatchObject([{ instrumentKey: CALL, resolution: { kind: 'Available', mark: { price: '2.13', source: { provider: 'marketdata-app' }, observedAt: '2026-10-12T20:00:00.000Z' } } }]);
    expect((await observationsOf(w.d.factory)).filter((r) => r.instrumentKey === CALL)).toHaveLength(1);
  });

  it('should save a quote stamped after the close', async () => {
    const w = await newWorld(TUESDAY_NOON);
    await enableProvider(w.app);
    w.emulator.state.setOptionQuote(CALL, REVIEW_DATE, quote('2026-10-12T20:00:01Z'));

    const result = await w.app.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments: exposure });

    if (result.kind !== 'Recovered') throw new Error('recover');
    expect(result.resolutions).toMatchObject([{ resolution: { kind: 'Available', mark: { price: '2.13', observedAt: '2026-10-12T20:00:01.000Z' } } }]);
  });

  it('should refuse a recovery before the session completes, then save the close-stamped quote once it has', async () => {
    // 16:20 New York on the session: the close has passed, completion (16:30) has not.
    const w = await newWorld('2026-10-12T20:20:00Z');
    await enableProvider(w.app);
    w.emulator.state.setOptionQuote(CALL, REVIEW_DATE, quote(CLOSE));
    const before = await dumpAll(w.d.factory);

    const early = await w.app.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments: exposure });

    // The Review Date is not completed: the recovery is refused, asks the provider nothing, and saves nothing.
    expect(early).toMatchObject({ kind: 'Rejected', issues: [{ code: 'SessionNotCompleted' }] });
    expect(w.emulator.calls).toEqual([]);
    expect(await dumpAll(w.d.factory)).toEqual(before);

    // The same device at noon the next day: the session has completed, and the close-stamped quote is saved.
    w.app.persistence.close();
    const later = track(w.emulator, await launchWith(w.d, w.emulator, TUESDAY_NOON));
    const result = await later.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments: exposure });

    if (result.kind !== 'Recovered') throw new Error('recover');
    expect(result.resolutions).toMatchObject([{ resolution: { kind: 'Available', mark: { price: '2.13' } } }]);
  });
});
