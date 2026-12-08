import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { createPersistenceSeam, SCHEMA_VERSION_V1 } from '../../src/persistence/idb';
import {
  buildAllStrategySeeds,
  CATALOG_SEED_MANIFEST_VERSION,
  CLOSE_REASON_SEEDS,
  createReferenceCatalog,
  VERTICAL_CALL_CREDIT_PRODUCT_KEY,
  VERTICAL_CALL_CREDIT_STRATEGY_ID,
  VERTICAL_CALL_DEBIT_PRODUCT_KEY,
  VERTICAL_CALL_DEBIT_STRATEGY_ID,
  VERTICAL_PUT_CREDIT_PRODUCT_KEY,
  VERTICAL_PUT_CREDIT_STRATEGY_ID,
  VERTICAL_PUT_DEBIT_PRODUCT_KEY,
  VERTICAL_PUT_DEBIT_STRATEGY_ID,
} from '../../src/catalog/reference-catalog';
import { createManualClock } from '../../src/shared/clock';

async function createHarness(writable = true) {
  let isWritable = true;
  const clock = createManualClock('2026-11-23T14:00:00.000Z');
  const persistence = createPersistenceSeam({
    indexedDB: new IDBFactory(),
    writeGate: {
      checkWritable: () =>
        isWritable
          ? { writable: true }
          : {
              writable: false,
              reason: 'RecoveryOnly',
              failedChecks: ['service_worker_control'],
            },
    },
  });
  await persistence.runWriteTransaction(['workspace_meta'], (tx) => {
    tx.put('workspace_meta', {
      key: 'singleton',
      schemaVersion: SCHEMA_VERSION_V1,
      timeZone: 'America/New_York',
      settingsRevision: 1,
      workspaceRevision: 1,
      initializedAt: clock.nowIso(),
      updatedAt: clock.nowIso(),
    });
  });
  isWritable = writable;
  const catalog = createReferenceCatalog({ persistence, clock });
  return {
    persistence,
    catalog,
    clock,
    setWritable: (next: boolean) => {
      isWritable = next;
    },
  };
}

describe('ReferenceCatalog seam', () => {
  it('seeds zero fictional institutions or accounts and seeds Long Stock strategy idempotently', async () => {
    const { catalog } = await createHarness();

    const first = await catalog.seedDefaults();
    expect(first.status).toBe('Seeded');
    if (first.status !== 'Seeded') return;
    expect(first.additions).toEqual([
      'strat_long_stock',
      'strat_long_call',
      'strat_long_put',
      'strat_cash_secured_put',
      'strat_vertical_call_debit',
      'strat_vertical_call_credit',
      'strat_vertical_put_debit',
      'strat_vertical_put_credit',
      'cr_target_reached',
      'cr_stop_triggered',
      'cr_thesis_invalidated',
      'cr_time_based_exit',
    ]);
    expect(first.hasSelectableAccounts).toBe(false);

    const second = await catalog.seedDefaults();
    expect(second.status).toBe('Seeded');
    if (second.status !== 'Seeded') return;
    expect(second.catalogRevision).toBe(first.catalogRevision);
    expect(second.additions).toEqual([]);

    const insts = await catalog.query({ family: 'Institution', includeInactive: true });
    const accts = await catalog.query({ family: 'Account', includeInactive: true });
    const strategies = await catalog.query({ family: 'Strategy', includeInactive: true });
    const closeReasons = await catalog.query({ family: 'CloseReason', includeInactive: true });
    expect(insts.items).toEqual([]);
    expect(accts.items).toEqual([]);
    expect(strategies.items.map((s) => s.currentLabel)).toEqual([
      'Cash-Secured Put',
      'Long Call',
      'Long Put',
      'Long Stock',
      'Vertical Call Credit Spread',
      'Vertical Call Debit Spread',
      'Vertical Put Credit Spread',
      'Vertical Put Debit Spread',
    ]);
    expect(closeReasons.items.map((c) => c.currentLabel)).toEqual([
      'Stop Triggered',
      'Target Reached',
      'Thesis Invalidated',
      'Time-Based Exit',
    ]);
  });

  it('prevents concurrent duplicate-label creation inside atomic write transactions', async () => {
    const { catalog } = await createHarness();

    const [r1, r2] = await Promise.all([
      catalog.save({ kind: 'CreateInstitution', label: 'Vanguard' }),
      catalog.save({ kind: 'CreateInstitution', label: 'vanguard' }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual(['Rejected', 'Saved']);
  });

  it('creates, renames, archives, and reactivates Institutions and Accounts while preserving revision history and immutable institutionId', async () => {
    const { catalog, clock } = await createHarness();

    const createdInst = await catalog.save({
      kind: 'CreateInstitution',
      label: 'Fidelity',
    });
    expect(createdInst.status).toBe('Saved');
    if (createdInst.status !== 'Saved' || createdInst.family !== 'Institution') return;
    const instId = createdInst.record.id;
    expect(createdInst.record.revision).toBe(1);
    expect(createdInst.record.history).toHaveLength(1);
    expect(createdInst.hasSelectableAccounts).toBe(false);

    clock.advanceMs(60_000);
    const createdAcct = await catalog.save({
      kind: 'CreateAccount',
      institutionId: instId,
      label: 'Taxable Margin',
    });
    expect(createdAcct.status).toBe('Saved');
    if (createdAcct.status !== 'Saved' || createdAcct.family !== 'Account') return;
    const acctId = createdAcct.record.id;
    expect(createdAcct.record.institutionId).toBe(instId);
    expect(createdAcct.hasSelectableAccounts).toBe(true);

    // Archiving an Institution with a selectable Account must be blocked.
    const blockedArchive = await catalog.save({
      kind: 'ArchiveInstitution',
      id: instId,
      expectedRevision: 1,
    });
    expect(blockedArchive).toEqual({
      status: 'Rejected',
      code: 'InstitutionHasSelectableAccounts',
      message: expect.any(String),
    });

    // Rename Account appends history without overwriting revision 1.
    clock.advanceMs(60_000);
    const renamedAcct = await catalog.save({
      kind: 'RenameAccount',
      id: acctId,
      label: 'Individual Brokerage',
      expectedRevision: 1,
    });
    expect(renamedAcct.status).toBe('Saved');
    if (renamedAcct.status !== 'Saved' || renamedAcct.family !== 'Account') return;
    expect(renamedAcct.record.revision).toBe(2);
    expect(renamedAcct.record.institutionId).toBe(instId);
    expect(renamedAcct.record.history.map((h) => h.label)).toEqual([
      'Taxable Margin',
      'Individual Brokerage',
    ]);

    // Stale revision produces Conflict without mutation.
    const conflict = await catalog.save({
      kind: 'RenameAccount',
      id: acctId,
      label: 'Stale Attempt',
      expectedRevision: 1,
    });
    expect(conflict.status).toBe('Conflict');

    // Archive Account, then archive Institution succeeds.
    clock.advanceMs(60_000);
    const archivedAcct = await catalog.save({
      kind: 'ArchiveAccount',
      id: acctId,
      expectedRevision: 2,
    });
    expect(archivedAcct.status).toBe('Saved');
    if (archivedAcct.status !== 'Saved') return;
    expect(archivedAcct.hasSelectableAccounts).toBe(false);

    clock.advanceMs(60_000);
    const archivedInst = await catalog.save({
      kind: 'ArchiveInstitution',
      id: instId,
      expectedRevision: 1,
    });
    expect(archivedInst.status).toBe('Saved');

    // Reactivating Account under an Archived Institution must be rejected.
    const blockedReactivate = await catalog.save({
      kind: 'ReactivateAccount',
      id: acctId,
      expectedRevision: 3,
    });
    expect(blockedReactivate).toEqual({
      status: 'Rejected',
      code: 'InstitutionNotSelectable',
      message: expect.any(String),
    });

    // Reactivating Institution then Account succeeds.
    clock.advanceMs(60_000);
    const reactivatedInst = await catalog.save({
      kind: 'ReactivateInstitution',
      id: instId,
      expectedRevision: 2,
    });
    expect(reactivatedInst.status).toBe('Saved');

    clock.advanceMs(60_000);
    const reactivatedAcct = await catalog.save({
      kind: 'ReactivateAccount',
      id: acctId,
      expectedRevision: 3,
    });
    expect(reactivatedAcct.status).toBe('Saved');
    if (reactivatedAcct.status !== 'Saved') return;
    expect(reactivatedAcct.hasSelectableAccounts).toBe(true);
  });

  it('enforces label distinguishability globally for Institutions and per-Institution for Accounts', async () => {
    const { catalog } = await createHarness();

    const inst1 = await catalog.save({ kind: 'CreateInstitution', label: 'Schwab' });
    expect(inst1.status).toBe('Saved');
    if (inst1.status !== 'Saved' || inst1.family !== 'Institution') return;

    const dupInst = await catalog.save({ kind: 'CreateInstitution', label: '  schwab ' });
    expect(dupInst.status).toBe('Rejected');
    if (dupInst.status === 'Rejected') {
      expect(dupInst.code).toBe('DuplicateLabel');
    }

    const inst2 = await catalog.save({ kind: 'CreateInstitution', label: 'IBKR' });
    expect(inst2.status).toBe('Saved');
    if (inst2.status !== 'Saved' || inst2.family !== 'Institution') return;

    const a1 = await catalog.save({
      kind: 'CreateAccount',
      institutionId: inst1.record.id,
      label: 'Roth IRA',
    });
    expect(a1.status).toBe('Saved');

    // Same account label under a DIFFERENT institution is allowed.
    const a2 = await catalog.save({
      kind: 'CreateAccount',
      institutionId: inst2.record.id,
      label: 'Roth IRA',
    });
    expect(a2.status).toBe('Saved');

    // Duplicate account label under the SAME institution is rejected.
    const dupAcct = await catalog.save({
      kind: 'CreateAccount',
      institutionId: inst1.record.id,
      label: 'roth ira',
    });
    expect(dupAcct.status).toBe('Rejected');
    if (dupAcct.status === 'Rejected') {
      expect(dupAcct.code).toBe('DuplicateLabel');
    }
  });

  it('rejects writes with RuntimeNotWritable when RuntimeWriteGate blocks writes', async () => {
    const { catalog, setWritable } = await createHarness();

    setWritable(false);
    const blocked = await catalog.save({ kind: 'CreateInstitution', label: 'Blocked Broker' });
    expect(blocked.status).toBe('RuntimeNotWritable');
    if (blocked.status === 'RuntimeNotWritable') {
      expect(blocked.reason).toBe('RecoveryOnly');
      expect(blocked.failedChecks).toEqual(['service_worker_control']);
    }
  });

  it('loads scoped in-tx snapshots via loadSnapshotInTx without touching unrequested stores', async () => {
    const { persistence, catalog } = await createHarness();
    await catalog.seedDefaults();

    const inst = await catalog.save({ kind: 'CreateInstitution', label: 'Fidelity' });
    if (inst.status !== 'Saved' || inst.family !== 'Institution') throw new Error('expected saved');
    const acct = await catalog.save({
      kind: 'CreateAccount',
      institutionId: inst.record.id,
      label: 'Margin',
    });
    if (acct.status !== 'Saved' || acct.family !== 'Account') throw new Error('expected saved');
    const archivedAcct = await catalog.save({
      kind: 'CreateAccount',
      institutionId: inst.record.id,
      label: 'Old IRA',
    });
    if (archivedAcct.status !== 'Saved' || archivedAcct.family !== 'Account') {
      throw new Error('expected saved');
    }
    const archRes = await catalog.save({
      kind: 'ArchiveAccount',
      id: archivedAcct.record.id,
      expectedRevision: 1,
    });
    expect(archRes.status).toBe('Saved');

    // Narrow tx opening ONLY catalog_strategies must succeed without NotFoundError on meta or sibling stores,
    // and accessing unloaded meta/families must throw loudly.
    const stratOnly = await persistence.runReadTransaction(['catalog_strategies'], (tx) =>
      catalog.loadSnapshotInTx(tx, { families: ['Strategy'] }),
    );
    expect(stratOnly.strategies.length).toBeGreaterThan(0);
    expect(() => stratOnly.catalogRevision).toThrow('requires includeMeta: true');
    expect(() => stratOnly.institutions).toThrow('requires the Institution family');
    expect(() => stratOnly.accounts).toThrow('requires the Account family');
    expect(() => stratOnly.closeReasons).toThrow('requires the CloseReason family');
    expect(() => stratOnly.selectableAccountCount).toThrow(
      'requires both Institution and Account families',
    );
    expect(stratOnly.findActiveStrategy('strat_long_stock')?.currentLabel).toBe('Long Stock');
    expect(stratOnly.findActiveStrategy('missing_strat')).toBeNull();
    expect(() => stratOnly.findActiveCloseReason('cr_target_reached')).toThrow(
      'requires the CloseReason family',
    );
    expect(() => stratOnly.findActiveAccountWithInstitution(acct.record.id)).toThrow(
      'requires both Institution and Account families',
    );

    // Full snapshot with includeMeta exposes label maps, selectableAccountCount, and active finders
    const full = await persistence.runReadTransaction(
      [
        'catalog_meta',
        'catalog_institutions',
        'catalog_accounts',
        'catalog_strategies',
        'catalog_close_reasons',
      ],
      (tx) => catalog.loadSnapshotInTx(tx, { includeMeta: true }),
    );
    expect(full.catalogRevision).toBe(5);
    expect(full.seedManifestVersion).toBe(CATALOG_SEED_MANIFEST_VERSION);
    expect(full.institutionLabelsById.get(inst.record.id)).toBe('Fidelity');
    expect(full.accountLabelsById.get(acct.record.id)).toBe('Margin');
    expect(full.strategyLabelsById.get('strat_long_stock')).toBe('Long Stock');
    expect(full.closeReasonLabelsById.get('cr_target_reached')).toBe('Target Reached');
    expect(full.activeCloseReasons.map((c) => c.currentLabel)).toEqual([
      'Stop Triggered',
      'Target Reached',
      'Thesis Invalidated',
      'Time-Based Exit',
    ]);
    expect(full.selectableAccountCount).toBe(1);
    expect(full.findActiveAccountWithInstitution(acct.record.id)?.account.currentLabel).toBe('Margin');
    expect(full.findActiveAccountWithInstitution(archivedAcct.record.id)).toBeNull();
    expect(full.findActiveCloseReason('cr_target_reached')?.id).toBe('cr_target_reached');
    expect(full.findActiveCloseReason(undefined)).toBeNull();

    // Active child account under an Archived parent institution is non-selectable
    await persistence.runWriteTransaction(['catalog_institutions'], (tx) => {
      tx.put('catalog_institutions', { ...inst.record, status: 'Archived' });
    });
    const afterParentArch = await persistence.runReadTransaction(
      ['catalog_institutions', 'catalog_accounts'],
      (tx) => catalog.loadSnapshotInTx(tx, { families: ['Institution', 'Account'] }),
    );
    expect(afterParentArch.selectableAccountCount).toBe(0);
    expect(afterParentArch.findActiveAccountWithInstitution(acct.record.id)).toBeNull();

    // Restoring parent institution makes the Active child account selectable again before archiving
    await persistence.runWriteTransaction(['catalog_institutions'], (tx) => {
      tx.put('catalog_institutions', inst.record);
    });
    const afterParentRestore = await persistence.runReadTransaction(
      ['catalog_institutions', 'catalog_accounts'],
      (tx) => catalog.loadSnapshotInTx(tx, { families: ['Institution', 'Account'] }),
    );
    expect(afterParentRestore.selectableAccountCount).toBe(1);
    expect(afterParentRestore.findActiveAccountWithInstitution(acct.record.id)?.account.id).toBe(
      acct.record.id,
    );
    const archAcct2 = await catalog.save({
      kind: 'ArchiveAccount',
      id: acct.record.id,
      expectedRevision: 1,
    });
    expect(archAcct2.status).toBe('Saved');
    const archInst = await catalog.save({
      kind: 'ArchiveInstitution',
      id: inst.record.id,
      expectedRevision: 1,
    });
    expect(archInst.status).toBe('Saved');
    const afterFullArch = await persistence.runReadTransaction(
      ['catalog_institutions', 'catalog_accounts'],
      (tx) => catalog.loadSnapshotInTx(tx, { families: ['Institution', 'Account'] }),
    );
    expect(afterFullArch.selectableAccountCount).toBe(0);
    expect(afterFullArch.findActiveAccountWithInstitution(acct.record.id)).toBeNull();
  });

  it('stages default seeds cleanly in restricted migration tx scope via stageSeedDefaultsInTx', async () => {
    const { persistence, catalog } = await createHarness();
    const expectedSeedCount =
      buildAllStrategySeeds('2026-11-23T14:00:00.000Z').length + CLOSE_REASON_SEEDS.length;

    const first = await persistence.runWriteTransaction(
      ['catalog_meta', 'catalog_strategies', 'catalog_close_reasons'],
      (tx) => catalog.stageSeedDefaultsInTx(tx, '2026-11-23T14:00:00.000Z'),
    );
    expect(first.status).toBe('Committed');
    if (first.status !== 'Committed') return;
    expect(first.value.catalogRevision).toBe(1);
    expect(first.value.seedManifestVersion).toBe(CATALOG_SEED_MANIFEST_VERSION);
    expect(first.value.additions).toHaveLength(expectedSeedCount);
    expect(first.value.hasSelectableAccounts).toBeUndefined();

    const second = await persistence.runWriteTransaction(
      ['catalog_meta', 'catalog_strategies', 'catalog_close_reasons'],
      (tx) => catalog.stageSeedDefaultsInTx(tx, '2026-11-24T14:00:00.000Z'),
    );
    expect(second.status).toBe('Committed');
    if (second.status !== 'Committed') return;
    expect(second.value.catalogRevision).toBe(1);
    expect(second.value.additions).toEqual([]);
    expect(second.value.hasSelectableAccounts).toBeUndefined();

    const withCount = await persistence.runWriteTransaction(
      [
        'catalog_meta',
        'catalog_institutions',
        'catalog_accounts',
        'catalog_strategies',
        'catalog_close_reasons',
      ],
      (tx) =>
        catalog.stageSeedDefaultsInTx(tx, '2026-11-24T14:00:00.000Z', {
          includeSelectableAccountsCount: true,
        }),
    );
    expect(withCount.status).toBe('Committed');
    if (withCount.status === 'Committed') {
      expect(withCount.value.hasSelectableAccounts).toBe(false);
    }
  });

  it('seeds all 4 Vertical Spread strategies (v5 manifest, 8 total strategies) with ascending roles and Active status', async () => {
    expect(CATALOG_SEED_MANIFEST_VERSION).toBe(5);
    const seeds = buildAllStrategySeeds('2026-12-07T15:00:00.000Z');
    expect(seeds).toHaveLength(8);
    expect(
      seeds.map((s) => ({
        id: s.id,
        productKey: s.productKey,
        roles: s.shape.roles,
      })),
    ).toEqual(
      expect.arrayContaining([
        {
          id: VERTICAL_CALL_DEBIT_STRATEGY_ID,
          productKey: VERTICAL_CALL_DEBIT_PRODUCT_KEY,
          roles: [
            { instrument: 'Call', side: 'Long', relativeQuantity: 1 },
            { instrument: 'Call', side: 'Short', relativeQuantity: 1 },
          ],
        },
        {
          id: VERTICAL_CALL_CREDIT_STRATEGY_ID,
          productKey: VERTICAL_CALL_CREDIT_PRODUCT_KEY,
          roles: [
            { instrument: 'Call', side: 'Short', relativeQuantity: 1 },
            { instrument: 'Call', side: 'Long', relativeQuantity: 1 },
          ],
        },
        {
          id: VERTICAL_PUT_DEBIT_STRATEGY_ID,
          productKey: VERTICAL_PUT_DEBIT_PRODUCT_KEY,
          roles: [
            { instrument: 'Put', side: 'Short', relativeQuantity: 1 },
            { instrument: 'Put', side: 'Long', relativeQuantity: 1 },
          ],
        },
        {
          id: VERTICAL_PUT_CREDIT_STRATEGY_ID,
          productKey: VERTICAL_PUT_CREDIT_PRODUCT_KEY,
          roles: [
            { instrument: 'Put', side: 'Long', relativeQuantity: 1 },
            { instrument: 'Put', side: 'Short', relativeQuantity: 1 },
          ],
        },
      ]),
    );

    const { persistence, catalog } = await createHarness();
    const seeded = await persistence.runWriteTransaction(
      ['catalog_meta', 'catalog_strategies', 'catalog_close_reasons'],
      (tx) => catalog.stageSeedDefaultsInTx(tx, '2026-12-07T15:00:00.000Z'),
    );
    expect(seeded.status).toBe('Committed');
    const allStrategies = await catalog.query({ family: 'Strategy', includeInactive: false });
    expect(allStrategies.items).toHaveLength(8);
    expect(
      allStrategies.items.every((s) => s.status === 'Active'),
    ).toBe(true);
  });
});
