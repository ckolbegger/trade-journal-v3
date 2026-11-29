// I8.8 Safety choice (AC-REST-002): only an exact-target receipt or an acknowledged decline lets a Restore replace a journal
// that holds user data; every other attempt writes nothing; the replacement is total.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CompletedBackupReceipt } from '../../../src/coordinators/workspace/index.ts';
import { artifactOf, CONFIRM, DECLINE, dumpAll, exportBackup, FIXTURES, liveOf, planTrade, prepared, receiptOf, wtDevice } from './support.ts';

const STORES = ['catalog', 'observations', 'trades', 'journalTypes', 'journalDefinitions', 'journalEntries', 'journalDeclines', 'journalDebts'] as const;

// W-t, whose receipt is taken, and then one more Trade X that only W-t holds.
async function wtWithX() {
  const wt = await wtDevice();
  const early = await receiptOf(wt.app, wt.d);
  const x = await planTrade(wt.app, 'XOM');
  return { ...wt, early, x };
}

// A7's record count per store, from its committed Downloaded result.
// The restored Workspace also holds manifest 6's three revised forms, which A7 (seeded at manifest 5) lacks.
const a7Counts = (): Record<string, number> => {
  const { counts } = JSON.parse(readFileSync(`${FIXTURES}/backup-v7/downloaded.json`, 'utf8')) as { counts: Record<string, number> };
  return { ...counts, journalDefinitions: counts['journalDefinitions']! + 3 };
};

async function expectReplacedByA7(wt: Awaited<ReturnType<typeof wtWithX>>, applied: { kind: string }) {
  expect(applied.kind).toBe('Restored');
  const after = await dumpAll(wt.d.factory);
  const live = after[liveOf(after)]!;
  // Record counts equal A7's per kind, and neither Trade of W-t survives: replaced, never merged.
  expect(Object.fromEntries(STORES.map((store) => [store, live[store]!.length]))).toEqual(a7Counts());
  const tradeIds = (live['trades'] as { tradeId: string }[]).map((trade) => trade.tradeId);
  expect(tradeIds).not.toContain(wt.x);
  expect(tradeIds).not.toContain(wt.tradeId);
  expect(Object.keys(after).filter((name) => name !== 'tj-credentials').sort()).toEqual(['tj-root', liveOf(after)].sort());
}

describe('I8.8 Safety choice', () => {
  it('should write nothing for a missing confirmation, a missing safety choice and a receipt taken before Trade X, then replace W-t with A7 given W-t current receipt, X absent', async () => {
    const wt = await wtWithX();
    const { d, app, early } = wt;
    const { token } = await prepared(app, artifactOf('backup-v7'));
    const before = await dumpAll(d.factory);

    const unconfirmed = await app.Workspace.applyPreparedRestore({ token, safety: DECLINE });
    const unprotected = await app.Workspace.applyPreparedRestore({ token, confirmation: CONFIRM });
    const stale = await app.Workspace.applyPreparedRestore({ token, confirmation: CONFIRM, safety: { kind: 'Receipt', receipt: early } });

    expect([unconfirmed.kind, unprotected.kind, stale.kind]).toEqual(['ConfirmationRequired', 'SafetyBackupRequired', 'SafetyBackupStale']);
    expect(await dumpAll(d.factory)).toEqual(before);

    const current = await receiptOf(app, d);
    const applied = await app.Workspace.applyPreparedRestore({ token, confirmation: CONFIRM, safety: { kind: 'Receipt', receipt: current } });
    await expectReplacedByA7(wt, applied);
  }, 120_000);

  // The row's wording says SafetyBackupRequired here; A135 step 3 governs ("SafetyBackupNotRecognized for a receipt not issued
  // by this instance"), and a Downloaded result carries no receipt identity (user decision Q27 (a); the plan row is corrected in r103).
  it('should return SafetyBackupNotRecognized, writing nothing, for a Downloaded result passed as if it were a receipt', async () => {
    const { d, app } = await wtWithX();
    const { token } = await prepared(app, artifactOf('backup-v7'));
    const downloaded = (await exportBackup(app, d)).result as unknown as CompletedBackupReceipt;
    const before = await dumpAll(d.factory);

    const unverified = await app.Workspace.applyPreparedRestore({ token, confirmation: CONFIRM, safety: { kind: 'Receipt', receipt: downloaded } });

    expect(unverified.kind).toBe('SafetyBackupNotRecognized');
    expect(await dumpAll(d.factory)).toEqual(before);
  }, 120_000);

  it('should replace W-t with A7 the same way, X absent, given an acknowledged decline', async () => {
    const wt = await wtWithX();
    const { token } = await prepared(wt.app, artifactOf('backup-v7'));

    const applied = await wt.app.Workspace.applyPreparedRestore({ token, confirmation: CONFIRM, safety: DECLINE });

    await expectReplacedByA7(wt, applied);
  }, 120_000);
});
