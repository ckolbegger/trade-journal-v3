// I11.6 The provider configuration (AC-DEL-006): Disabled, Enabled and Needs Setup; the key never returned; Disconnect removes it; a stale
// revision conflicts; a Workspace that is not Writable refuses every change and writes nothing.
import { afterEach, describe, expect, it } from 'vitest';
import { dumpDatabases, loadDump } from '../../../tools/fixtures/workspace-fixture.ts';
import { closeWorlds, device, dumpAll, CANARY, candle, launchWith, newWorld, PROVIDER_ID, REVIEW_DATE, track, TUESDAY_NOON } from './support.ts';

afterEach(closeWorlds);

const enable = (apiKey = CANARY, expectedRevision: 'None' | number = 'None', providerId = PROVIDER_ID) => ({ expectedRevision, change: { kind: 'Enable' as const, providerId, apiKey } });
const DISABLE = (expectedRevision: number) => ({ expectedRevision, change: { kind: 'Disable' as const } });
const MNO = [{ instrumentKey: 'MNO', earliestExposure: '2026-10-12T14:00:00Z' }];

describe('I11.6 The provider configuration (AC-DEL-006)', () => {
  it('should start Disabled, with no key, and recover as Not Configured without a request', async () => {
    const w = await newWorld(TUESDAY_NOON);

    expect(await w.app.MarketData.getProviderConfiguration()).toEqual({ state: 'Disabled', revision: 'None', providerId: null, label: null, keySaved: false });
    const result = await w.app.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments: MNO });

    expect(result).toMatchObject({ kind: 'Recovered', diagnostics: [{ kind: 'NotConfigured' }] });
    expect(w.emulator.calls).toEqual([]);
  });

  it('should enable with a key, never return the key, and ask the provider with it', async () => {
    const w = await newWorld(TUESDAY_NOON);

    const saved = await w.app.MarketData.configureProvider(enable());

    const view = { state: 'Enabled', revision: 1, providerId: PROVIDER_ID, label: 'Marketdata.app', keySaved: true };
    expect(saved).toEqual({ kind: 'Saved', view });
    expect(await w.app.MarketData.getProviderConfiguration()).toEqual(view);
    expect(JSON.stringify([saved, await w.app.MarketData.getProviderConfiguration()])).not.toContain(CANARY);
    // The key is in the credential store alone: not in the Workspace's database.
    const dump = await dumpAll(w.d.factory);
    const workspace = Object.entries(dump).filter(([name]) => name.startsWith('tj-ws-'));
    expect(JSON.stringify(workspace)).not.toContain(CANARY);
    expect(JSON.stringify(dump['tj-credentials'])).toContain(CANARY);
    w.emulator.state.setCandles('MNO', [candle(REVIEW_DATE, '13.00')]);
    await w.app.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments: MNO });
    expect(w.emulator.calls).toHaveLength(1);
    expect(w.emulator.calls[0]!.bearer).toBe(true);
  });

  it('should reject an unknown provider and a missing key, writing nothing', async () => {
    const w = await newWorld(TUESDAY_NOON);
    const before = await dumpAll(w.d.factory);

    expect(await w.app.MarketData.configureProvider(enable(CANARY, 'None', 'nobody'))).toEqual({ kind: 'Rejected', issues: [{ field: 'providerId', code: 'UnknownProvider' }] });
    expect(await w.app.MarketData.configureProvider(enable('   '))).toEqual({ kind: 'Rejected', issues: [{ field: 'apiKey', code: 'KeyRequired' }] });

    expect(await dumpAll(w.d.factory)).toEqual(before);
  });

  it('should remove the key on Disconnect and stop asking the provider', async () => {
    const w = await newWorld(TUESDAY_NOON);
    await w.app.MarketData.configureProvider(enable());

    const saved = await w.app.MarketData.configureProvider(DISABLE(1));

    expect(saved).toEqual({ kind: 'Saved', view: { state: 'Disabled', revision: 2, providerId: PROVIDER_ID, label: 'Marketdata.app', keySaved: false } });
    expect(JSON.stringify(await dumpAll(w.d.factory))).not.toContain(CANARY);
    w.emulator.state.setCandles('MNO', [candle(REVIEW_DATE, '13.00')]);
    const result = await w.app.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments: MNO });
    expect(result).toMatchObject({ kind: 'Recovered', diagnostics: [{ kind: 'NotConfigured' }] });
    expect(w.emulator.calls).toEqual([]);
  });

  it('should answer a stale revision with Conflict and the current view, writing nothing', async () => {
    const w = await newWorld(TUESDAY_NOON);
    await w.app.MarketData.configureProvider(enable());
    const before = await dumpAll(w.d.factory);

    const stale = await w.app.MarketData.configureProvider(enable('CANARY-another-key', 'None'));
    const staleDisable = await w.app.MarketData.configureProvider(DISABLE(0));

    const current = { state: 'Enabled', revision: 1, providerId: PROVIDER_ID, label: 'Marketdata.app', keySaved: true };
    expect(stale).toEqual({ kind: 'Conflict', view: current });
    expect(staleDisable).toEqual({ kind: 'Conflict', view: current });
    expect(await dumpAll(w.d.factory)).toEqual(before);
  });

  it('should read Needs Setup when the saved key is gone, and ask nothing until a key is entered again', async () => {
    const w = await newWorld(TUESDAY_NOON);
    await w.app.MarketData.configureProvider(enable());
    // The same Workspace on a profile that has no key: every database but the credential store (as a Restore on another browser leaves it).
    const databases = Object.fromEntries(Object.entries(await dumpDatabases(w.d.factory)).filter(([name]) => name !== 'tj-credentials'));
    w.app.persistence.close();
    const keyless = await device(await loadDump({ schemaVersion: 8, generatorVersion: 1, asOf: TUESDAY_NOON, databases }), TUESDAY_NOON, 'kb');
    const app = track(w.emulator, await launchWith(keyless, w.emulator));
    w.emulator.state.setCandles('MNO', [candle(REVIEW_DATE, '13.00')]);

    expect(await app.MarketData.getProviderConfiguration()).toEqual({ state: 'NeedsSetup', revision: 1, providerId: PROVIDER_ID, label: 'Marketdata.app', keySaved: false });
    const result = await app.MarketData.recover({ context: { kind: 'Review', reviewDate: REVIEW_DATE }, instruments: MNO });

    expect(result).toMatchObject({ kind: 'Recovered', diagnostics: [{ kind: 'NeedsSetup' }] });
    expect(w.emulator.calls).toEqual([]);
    const again = await app.MarketData.configureProvider(enable(CANARY, 1));
    expect(again).toMatchObject({ kind: 'Saved', view: { state: 'Enabled', revision: 2, keySaved: true } });
  });

  it('should refuse every change with RuntimeNotWritable and write nothing when the Workspace is not Writable (AC-DEL-006)', async () => {
    const w = await newWorld(TUESDAY_NOON);
    await w.app.MarketData.configureProvider(enable());
    w.d.testHost.fail(['inventory']);
    w.app.persistence.close();
    const recovery = track(w.emulator, await launchWith(w.d, w.emulator));
    const before = await dumpAll(w.d.factory);
    const refused = expect.objectContaining({ kind: 'RuntimeNotWritable', failedChecks: expect.arrayContaining([expect.objectContaining({ check: 'inventory' })]) as unknown }) as unknown;

    expect(await recovery.MarketData.configureProvider(DISABLE(1))).toEqual(refused);
    expect(await recovery.MarketData.configureProvider(enable('CANARY-replacement-key', 1))).toEqual(refused);

    expect(await dumpAll(w.d.factory)).toEqual(before);
    // The configuration reads as it was, and the replacement key never arrived.
    expect(await recovery.MarketData.getProviderConfiguration()).toEqual({ state: 'Enabled', revision: 1, providerId: PROVIDER_ID, label: 'Marketdata.app', keySaved: true });
    expect(JSON.stringify(await dumpAll(w.d.factory))).not.toContain('CANARY-replacement-key');
  });
});
