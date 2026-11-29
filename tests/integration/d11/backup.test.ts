// I11.7 Backup and Restore with the provider (AC-BACK-001 and AC-REST-001, D11's part): Bars and the configuration round-trip to equal views, a
// credential canary is absent from every line, preparation with a provider configured makes no request of the provider, and after apply the
// configuration is Needs Setup.
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import { gunzipSync } from 'fflate';
import { CONFIRM, exportBackup, linesOf, liveOf, prepared, verify } from '../d8/support.ts';
import { candle, CANARY, closeWorlds, device, dumpAll, enableProvider, launchWith, PROVIDER_ID, REVIEW_DATE, seriesOf, track, TUESDAY_NOON } from './support.ts';
import { startEmulator } from '../../support/marketdata-emulator/server.ts';

afterEach(closeWorlds);

const OTHER_CANARY = 'CANARY-key-d11-other-profile-52c0de';
const MNO = [{ instrumentKey: 'MNO', earliestExposure: '2026-10-07T14:00:00Z' }];

const withoutRevision = (record: unknown): unknown => Object.fromEntries(Object.entries(record as Record<string, unknown>).filter(([key]) => key !== 'revision'));

describe('I11.7 Backup and Restore with the provider (AC-BACK-001, AC-REST-001)', () => {
  it('should round-trip Bars and the configuration to equal views, hold no key in any line, and ask the provider nothing', { timeout: 120_000 }, async () => {
    const emulator = await startEmulator({ token: CANARY });
    // The source: a configured provider (Enable, Disconnect, Enable: revision 3), fetched Marks and Bars, and a Manual Mark.
    const source = await device(undefined, TUESDAY_NOON, 'src');
    const app = track(emulator, await launchWith(source, emulator));
    await app.Workspace.initialize({ timeZone: 'America/New_York' });
    await enableProvider(app);
    await app.MarketData.configureProvider({ expectedRevision: 1, change: { kind: 'Disable' } });
    await app.MarketData.configureProvider({ expectedRevision: 2, change: { kind: 'Enable', providerId: PROVIDER_ID, apiKey: CANARY } });
    emulator.state.setCandles('MNO', ['2026-10-07', '2026-10-08', '2026-10-09', REVIEW_DATE].map((date, i) => candle(date, String(11 + i))));
    await app.MarketData.save({ intention: 'RecordInitialManualMark', instrumentKey: 'XYZ', tradingDate: REVIEW_DATE, price: '52.00', expectedResolutionRevision: 'None' });
    const recovered = await app.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments: MNO });
    expect(recovered).toMatchObject({ kind: 'Recovered', diagnostics: [] });
    const requestsBefore = emulator.calls.length;
    expect(requestsBefore).toBeGreaterThan(0);
    const sourceView = await app.MarketData.getProviderConfiguration();
    expect(sourceView).toEqual({ state: 'Enabled', revision: 3, providerId: PROVIDER_ID, label: 'Marketdata.app', keySaved: true });

    const exported = await exportBackup(app, source);
    const confirmed = await verify(app, exported);

    expect(confirmed.kind).toBe('Completed');
    // No line of the artifact, as captured or decompressed, holds the key, and no credential store is in it.
    expect(new TextDecoder().decode(gunzipSync(exported.bytes))).not.toContain(CANARY);
    // The key is held, in the credential store, while the backup is made: the absence above is not an empty store.
    expect(JSON.stringify((await dumpAll(source.factory))['tj-credentials'])).toContain(CANARY);
    for (const line of linesOf(exported.bytes)) {
      expect(line).not.toContain(CANARY);
      expect(line).not.toContain('tj-credentials');
    }
    // The Bars and the configuration are in it.
    const lines = linesOf(exported.bytes).join('\n');
    expect(lines).toContain('"bars"');
    expect(lines).toContain('providerConfig');

    // The target is a profile with a provider configured of its own, under another key.
    const target = await device(new IDBFactory(), TUESDAY_NOON, 'tgt');
    const targetApp = track(emulator, await launchWith(target, emulator));
    await targetApp.Workspace.initialize({ timeZone: 'America/New_York' });
    await targetApp.MarketData.configureProvider({ expectedRevision: 'None', change: { kind: 'Enable', providerId: PROVIDER_ID, apiKey: OTHER_CANARY } });
    expect(JSON.stringify(await dumpAll(target.factory))).toContain(OTHER_CANARY);
    const requestsAtPrepare = emulator.calls.length;

    const { token, preview } = await prepared(targetApp, exported.bytes);

    // Verification, export and preparation never ask the provider; the preview says the key is needed again.
    expect(emulator.calls.length).toBe(requestsAtPrepare);
    expect(requestsAtPrepare).toBe(requestsBefore);
    expect(preview.providerNeedsSetup).toEqual([PROVIDER_ID]);
    const applied = await targetApp.Workspace.applyPreparedRestore({ token, confirmation: CONFIRM });
    expect(applied.kind).toBe('Restored');
    targetApp.persistence.close();
    const restored = track(emulator, await launchWith(target, emulator));

    // After apply the configuration is Needs Setup, at the exported revision, and the target's own key is gone too.
    expect(await restored.MarketData.getProviderConfiguration()).toEqual({ state: 'NeedsSetup', revision: 3, providerId: PROVIDER_ID, label: 'Marketdata.app', keySaved: false });
    expect(JSON.stringify(await dumpAll(target.factory))).not.toContain(OTHER_CANARY);
    expect(JSON.stringify(await dumpAll(target.factory))).not.toContain(CANARY);
    expect(emulator.calls.length).toBe(requestsBefore);

    // Equal views: the series with their Bars, and the stored observations and configuration chain.
    for (const [key, from] of [['MNO', '2026-10-07'], ['XYZ', REVIEW_DATE]] as const) {
      expect(await seriesOf(restored, key, from, REVIEW_DATE)).toEqual(await seriesOf(app, key, from, REVIEW_DATE));
    }
    const sourceDump = await dumpAll(source.factory);
    const targetDump = await dumpAll(target.factory);
    for (const store of ['observations', 'providerConfig']) {
      const sourceRecords = sourceDump[liveOf(sourceDump)]![store]!.map(withoutRevision);
      expect(sourceRecords.length).toBeGreaterThan(0);
      expect(targetDump[liveOf(targetDump)]![store]!.map(withoutRevision), store).toEqual(sourceRecords);
    }
    expect((await seriesOf(restored, 'MNO', '2026-10-07', REVIEW_DATE)).every((p) => p.kind === 'Available' && p.bar !== undefined)).toBe(true);
    // A key entered again turns it Enabled at the next revision.
    expect(await restored.MarketData.configureProvider({ expectedRevision: 3, change: { kind: 'Enable', providerId: PROVIDER_ID, apiKey: CANARY } })).toMatchObject({ kind: 'Saved', view: { state: 'Enabled', revision: 4, keySaved: true } });  });
});
