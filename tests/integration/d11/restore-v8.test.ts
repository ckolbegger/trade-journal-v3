// I11.14 The frozen backups restore at version 8 (AC-BACK-001, AC-REST-001, D11's part), through the real facade with the emulator installed as the
// provider: backup-v7 restores at version 8 with its Marks and no Bar; backup-v8 and backup-v8-provider restore to views equal to the ones frozen
// with them and, for the provider fixture, to the Workspace it was made from, with its fetched Marks, Bars and override, the configuration
// Needs Setup, no credential and no request of the provider.
import { readFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import type { Application } from '../../../src/app/compose.ts';
import { withWalkedReflections } from '../../../tools/fixture-views.ts';
import { compareSnapshot } from '../../../tools/fixtures/snapshot-compare.ts';
import { launchOn, loadDump, viewsOf } from '../../../tools/fixtures/workspace-fixture.ts';
import { startEmulator } from '../../support/marketdata-emulator/server.ts';
import { artifactOf, CONFIRM, dumpOf, FIXTURES, liveOf, prepared } from '../d8/support.ts';
import { closeWorlds, device, dumpAll, launchWith, track, type World } from './support.ts';

afterEach(closeWorlds);

const asOfOf = (name: string) => (JSON.parse(readFileSync(`${FIXTURES}/${name}/downloaded.json`, 'utf8')) as { asOf: string }).asOf;
const expectedOf = (name: string) => JSON.parse(readFileSync(`${FIXTURES}/${name}/expected-views.json`, 'utf8')) as unknown;
const withoutRevision = (record: unknown): unknown => Object.fromEntries(Object.entries(record as Record<string, unknown>).filter(([key]) => key !== 'revision'));

// The fixture restored into an empty profile whose clock reads its as-of instant, then reopened with the emulator installed as the provider.
async function restored(name: string, schema: number): Promise<Pick<World, 'emulator' | 'd' | 'app'> & { asOf: string }> {
  const emulator = await startEmulator();
  const asOf = asOfOf(name);
  const d = await device(new IDBFactory(), asOf, 'bk');
  const first = track(emulator, await launchWith(d, emulator, asOf));
  const { token, preview } = await prepared(first, artifactOf(name));
  expect(preview.source.schemaVersion).toBe(schema);
  expect(preview.repairs).toEqual([]);
  const applied = await first.Workspace.applyPreparedRestore({ token, confirmation: CONFIRM });
  expect(applied.kind).toBe('Restored');
  first.persistence.close();
  const app = track(emulator, await launchWith(d, emulator, asOf));
  const status = await app.Workspace.getStatus();
  expect(status.kind === 'Ready' && status.schemaVersion).toBe(8);
  return { emulator, d, app, asOf };
}

// The views with the Review's diagnostics set aside: the Workspace and its frozen views were read with no provider installed, the restored one with the provider
// installed and its configuration needing its key, which the Review says (a difference the Restore is meant to make).
const withoutDiagnostics = (views: unknown) => ({ ...(views as object), review: { ...(views as { review: object }).review, diagnostics: [] } });

const viewsAt = async (app: Application, asOf: string) => withWalkedReflections(await viewsOf(app, 8, asOf));

// One stored record store of the restored Workspace.
async function storeOf(world: Pick<World, 'd'>, store: string) {
  const dump = await dumpAll(world.d.factory);
  return dump[liveOf(dump)]![store]!;
}

describe('I11.14 The frozen backups restore at version 8', () => {
  it('should restore backup-v7 at version 8 with its Marks, no Bar and no provider configuration', async () => {
    const world = await restored('backup-v7', 7);

    expect(compareSnapshot(await viewsAt(world.app, world.asOf), expectedOf('backup-v7'))).toEqual([]);
    const observations = (await storeOf(world, 'observations')) as { marks: unknown[]; bars?: unknown[] }[];
    // The Marks of the version-7 Workspace are all there; none gained a Bar, and the store of the configuration is empty.
    expect(observations.length).toBeGreaterThan(0);
    expect(observations.some((o) => o.marks.length > 0)).toBe(true);
    expect(observations.every((o) => (o.bars ?? []).length === 0)).toBe(true);
    expect(await storeOf(world, 'providerConfig')).toEqual([]);
    expect(await world.app.MarketData.getProviderConfiguration()).toMatchObject({ state: 'Disabled' });
    expect(world.emulator.calls).toEqual([]);
  }, 120_000);

  it('should restore backup-v8 to views equal to the ones frozen with it and to its Workspace, with its Marks unchanged', async () => {
    const world = await restored('backup-v8', 8);

    const views = await viewsAt(world.app, world.asOf);
    expect(compareSnapshot(views, expectedOf('backup-v8'))).toEqual([]);
    const source = await launchOn(await loadDump(dumpOf('workspace-v8')), world.asOf);
    expect(compareSnapshot(views, await viewsAt(source, world.asOf))).toEqual([]);
    source.persistence.close();
    const sourceObservations = Object.entries(dumpOf('workspace-v8').databases).find(([name]) => name.startsWith('tj-ws-'))![1].stores['observations']!.records;
    expect(sourceObservations.length).toBeGreaterThan(0);
    expect((await storeOf(world, 'observations')).map(withoutRevision)).toEqual(sourceObservations.map(withoutRevision));
    expect(world.emulator.calls).toEqual([]);
  }, 120_000);

  it('should restore backup-v8-provider to views equal to the ones frozen with it and to its Workspace, with its fetched Marks, Bars and override, the configuration Needs Setup, no credential and no request', async () => {
    const world = await restored('backup-v8-provider', 8);

    const views = await viewsAt(world.app, world.asOf);
    expect((views as { review: { diagnostics: unknown } }).review.diagnostics).toEqual([{ kind: 'NeedsSetup' }]);
    expect((expectedOf('backup-v8-provider') as { review: { diagnostics: unknown } }).review.diagnostics).toEqual([{ kind: 'NotConfigured' }]);
    expect(compareSnapshot(withoutDiagnostics(views), withoutDiagnostics(expectedOf('backup-v8-provider')))).toEqual([]);
    const source = await launchOn(await loadDump(dumpOf('workspace-v8-provider')), world.asOf);
    expect(compareSnapshot(withoutDiagnostics(views), withoutDiagnostics(await viewsAt(source, world.asOf)))).toEqual([]);
    source.persistence.close();

    // The stores of the evidence and the configuration equal the Workspace the backup was made from, record for record.
    const sourceStores = Object.entries(dumpOf('workspace-v8-provider').databases).find(([name]) => name.startsWith('tj-ws-'))![1].stores;
    for (const store of ['observations', 'providerConfig']) {
      const records = sourceStores[store]!.records;
      expect(records.length, store).toBeGreaterThan(0);
      expect((await storeOf(world, store)).map(withoutRevision), store).toEqual(records.map(withoutRevision));
    }
    const observations = (await storeOf(world, 'observations')) as { marks: { source: unknown; intention?: string }[]; bars: unknown[]; acknowledgments: unknown[] }[];
    expect(observations.flatMap((o) => o.marks).filter((m) => typeof m.source === 'object').length).toBeGreaterThan(0);
    expect(observations.flatMap((o) => o.marks).some((m) => m.intention === 'ManualOverride')).toBe(true);
    expect(observations.flatMap((o) => o.bars).length).toBeGreaterThan(0);
    expect(observations.flatMap((o) => o.acknowledgments).length).toBeGreaterThan(0);
    // The overridden Mark keeps the Bar the provider published beside it.
    const series = await world.app.MarketData.query({ kind: 'ReadSeries', context: { kind: 'Review', reviewDate: '2026-11-20' }, instrumentKey: 'KO', from: '2026-11-18', to: '2026-11-18' });
    if (series.kind !== 'Series') throw new Error(`ReadSeries: ${series.kind}`);
    expect(series.points).toMatchObject([{ kind: 'Available', price: '48.75', overridden: true, bar: expect.anything() as unknown }]);

    // The key never travelled: the configuration needs its key again, no store holds the canary, and the provider was asked nothing.
    expect(await world.app.MarketData.getProviderConfiguration()).toMatchObject({ state: 'NeedsSetup', keySaved: false });
    expect(JSON.stringify(await dumpAll(world.d.factory))).not.toContain('CANARY');
    expect(world.emulator.calls).toEqual([]);
  }, 120_000);
});
