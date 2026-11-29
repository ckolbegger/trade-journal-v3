// I11.10 The schema 8 migration (D11 T11.6): a version-7 Workspace opens at version 8 with every identity and history, and a candidate that
// fails to activate leaves version 7 as it was, usable on Retry. The committed workspace-v7 fixture is the version-7 Workspace.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { withWalkedReflections } from '../../../tools/fixture-views.ts';
import { compareSnapshot } from '../../../tools/fixtures/snapshot-compare.ts';
import { loadDump, viewsOf, type WorkspaceDump } from '../../../tools/fixtures/workspace-fixture.ts';
import { createApplication } from '../../../src/app/compose.ts';
import { fixedClock } from '../../../src/domain/time/index.ts';
import { TEST_CAPACITY } from '../../support/stack.ts';
import { currentDatabase, device, dumpAll, type Device } from '../d7s/support.ts';

const FIXTURE = 'tests/fixtures/workspace-v7';
const dump = JSON.parse(readFileSync(`${FIXTURE}/dump.json`, 'utf8')) as WorkspaceDump;
const expectedViews = JSON.parse(readFileSync(`${FIXTURE}/expected-views.json`, 'utf8')) as unknown;
const SOURCE = Object.keys(dump.databases).find((name) => name.startsWith('tj-ws-'))!;

const v7Device = async (): Promise<Device> => device(await loadDump(dump), dump.asOf, 'mig');
const launchOn = (d: Device, hooks?: Parameters<typeof createApplication>[0]['migrationHooks']) =>
  createApplication({ indexedDB: d.factory, host: d.testHost.host, clock: fixedClock(d.now), ids: d.ids, releaseId: d.testHost.releaseId, capacityRequirement: TEST_CAPACITY, locks: d.locks, ...(hooks && { migrationHooks: hooks }) });

type Records = Record<string, unknown>[];
const withoutRevision = (records: Records): Records => records.map((r) => Object.fromEntries(Object.entries(r).filter(([key]) => key !== 'revision')));

describe('I11.10 The schema 8 migration', () => {
  it('should open a version-7 Workspace at version 8 with every identity and history, the views equal and Bars and the configuration empty', { timeout: 120_000 }, async () => {
    const d = await v7Device();
    const app = await launchOn(d);
    const sourceStores = (await dumpAll(d.factory))[SOURCE]!;

    const opened = await app.Workspace.initialize({});

    if (opened.kind !== 'Opened') throw new Error(`initialize: ${opened.kind}`);
    expect(opened.receipt.migration).toMatchObject({ fromVersion: 7, toVersion: 8, sourceDatabase: SOURCE });
    app.persistence.close();
    const again = await launchOn(d);
    const ready = await again.Workspace.getStatus();
    expect(ready.kind === 'Ready' && ready.schemaVersion).toBe(8);
    const live = await currentDatabase(d.factory);
    expect(live).toBe(opened.receipt.migration!.databaseName);
    const migrated = (await dumpAll(d.factory))[live]!;

    // Every Mark, Trade, Journal entry, Catalog record and identity is the one the version-7 Workspace held: the stores equal apart from the
    // revision stamp the migration sets, and an observation gains only an empty Bar chain.
    for (const store of ['trades', 'journalEntries', 'journalDeclines', 'journalDebts']) {
      expect(withoutRevision(migrated[store] as Records), store).toEqual(withoutRevision(sourceStores[store] as Records));
    }
    // The Catalog and the Journal's definitions keep every record, and the release's own seeding may add more (as any start does).
    for (const store of ['catalog', 'journalTypes', 'journalDefinitions']) {
      expect(withoutRevision(migrated[store] as Records), store).toEqual(expect.arrayContaining(withoutRevision(sourceStores[store] as Records)));
    }
    const observations = sourceStores['observations'] as Records;
    expect(observations.length).toBeGreaterThan(0);
    expect(withoutRevision(migrated['observations'] as Records)).toEqual(withoutRevision(observations).map((record) => ({ ...record, bars: [], effectiveBarId: null })));
    expect(migrated['providerConfig']).toEqual([]);
    // The views of the fixture are unchanged.
    expect(compareSnapshot(withWalkedReflections(await viewsOf(again, 7, dump.asOf)), expectedViews)).toEqual([]);
    expect(await again.MarketData.getProviderConfiguration()).toEqual({ state: 'Disabled', revision: 'None', providerId: null, label: null, keySaved: false });
    again.persistence.close();
  });

  it('should leave the version-7 Workspace as it was when the candidate fails to activate, and migrate it on Retry', { timeout: 120_000 }, async () => {
    const d = await v7Device();
    const before = await dumpAll(d.factory);
    const failing = await launchOn(d, {
      activating: () => {
        throw new Error('flip aborted');
      },
    });

    const blocked = await failing.Workspace.initialize({});

    expect(blocked).toMatchObject({ kind: 'MigrationBlocked', stage: 'Activate', fromVersion: 7, toVersion: 8 });
    expect((await failing.Workspace.getStatus()).kind).toBe('MigrationBlocked');
    // The version-7 database is untouched, still the one in use, and no candidate remains.
    const after = await dumpAll(d.factory);
    expect(after[SOURCE]).toEqual(before[SOURCE]);
    expect(Object.keys(after).sort()).toEqual(['tj-root', SOURCE]);
    expect(await currentDatabase(d.factory)).toBe(SOURCE);
    failing.persistence.close();

    // Retry on the same device, with nothing in the way: the same Workspace migrates.
    const retry = await launchOn(d);
    const retried = await retry.Workspace.initialize({});
    expect(retried.kind === 'Opened' && retried.receipt.migration).toMatchObject({ fromVersion: 7, toVersion: 8 });
    expect(compareSnapshot(withWalkedReflections(await viewsOf(retry, 7, dump.asOf)), expectedViews)).toEqual([]);
    retry.persistence.close();
  });
});
