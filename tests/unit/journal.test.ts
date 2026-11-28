import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { IDBFactory } from 'fake-indexeddb';
import {
  buildCloseReviewDefinitionV1,
  buildPlanReflectionDefinitionV1,
  buildPositionChangeReflectionDefinitionV1,
  CLOSE_REVIEW_DEF_ID,
  CLOSE_REVIEW_TAKE_AGAIN_OPTIONS,
  CLOSE_REVIEW_TYPE_ID,
  closeReviewObligationKey,
  createJournal,
  JOURNAL_SEED_MANIFEST_VERSION,
  PLAN_REFLECTION_TYPE_ID,
  POSITION_CHANGE_REFLECTION_TYPE_ID,
  validateCloseReviewInput,
  validatePlanReflectionInput,
  validatePositionChangeReflectionInput,
} from '../../src/journal/journal';
import { createPersistenceSeam, CURRENT_SCHEMA_VERSION } from '../../src/persistence/idb';
import { createManualClock } from '../../src/shared/clock';
import { createTestJournalHarness } from '../helpers/workspace-harness';

describe('Journal validation, seeding, and query seam', () => {
  it('validates PlanReflectionInput boundaries and trims valid inputs', () => {
    const def = buildPlanReflectionDefinitionV1('2026-11-23T14:00:00.000Z');

    // Empty / whitespace thesis or invalidation rejected
    const emptyText = validatePlanReflectionInput(def, {
      definitionId: def.id,
      definitionRevision: def.revision,
      thesis: '   ',
      invalidation: '\t',
    });
    expect(emptyText.ok).toBe(false);
    if (!emptyText.ok) {
      expect(emptyText.errors.map((e) => e.field)).toContain('thesis');
      expect(emptyText.errors.map((e) => e.field)).toContain('invalidation');
    }

    // Stale / missing definition rejected
    const staleDef = validatePlanReflectionInput(
      { ...def, revision: def.revision + 1 },
      {
        definitionId: def.id,
        definitionRevision: def.revision,
        thesis: 'Breakout',
        invalidation: 'Below 100',
      },
    );
    expect(staleDef.ok).toBe(false);
    if (!staleDef.ok) {
      expect(staleDef.errors.map((e) => e.field)).toContain('definition');
    }

    // Out-of-range or non-integer conviction, invalid emotion rejected
    for (const conviction of [0, 6, 2.5]) {
      const badConv = validatePlanReflectionInput(def, {
        definitionId: def.id,
        definitionRevision: def.revision,
        thesis: 'Breakout',
        invalidation: 'Below 100',
        conviction,
        primaryEmotion: 'NotAnEmotion' as never,
      });
      expect(badConv.ok).toBe(false);
      if (!badConv.ok) {
        expect(badConv.errors.map((e) => e.field)).toContain('conviction');
        expect(badConv.errors.map((e) => e.field)).toContain('primaryEmotion');
      }
    }

    const valid = validatePlanReflectionInput(def, {
      definitionId: def.id,
      definitionRevision: def.revision,
      thesis: '  Weekly breakout  ',
      invalidation: '  Lose 50-day MA  ',
      conviction: 4,
      primaryEmotion: 'Calm',
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.thesis).toBe('Weekly breakout');
      expect(valid.invalidation).toBe('Lose 50-day MA');
    }
  });

  it('validates PositionChangeReflectionInput boundaries and trims optional note', () => {
    const def = buildPositionChangeReflectionDefinitionV1('2026-11-23T14:00:00.000Z');

    const missingDef = validatePositionChangeReflectionInput(undefined, {
      definitionId: def.id,
      definitionRevision: def.revision,
      decisionMode: 'As Planned',
      primaryEmotion: 'Calm',
      decisionConfidence: 3,
    });
    expect(missingDef.ok).toBe(false);
    if (!missingDef.ok) {
      expect(missingDef.errors.map((e) => e.field)).toContain('definition');
    }

    for (const confidence of [0, 6, 1.5]) {
      const invalid = validatePositionChangeReflectionInput(def, {
        definitionId: def.id,
        definitionRevision: def.revision,
        decisionMode: 'BadMode' as never,
        primaryEmotion: 'BadEmotion' as never,
        decisionConfidence: confidence,
      });
      expect(invalid.ok).toBe(false);
      if (!invalid.ok) {
        expect(invalid.errors.map((e) => e.field)).toEqual(
          expect.arrayContaining(['decisionMode', 'primaryEmotion', 'decisionConfidence']),
        );
      }
    }

    const blankNote = validatePositionChangeReflectionInput(def, {
      definitionId: def.id,
      definitionRevision: def.revision,
      decisionMode: 'As Planned',
      primaryEmotion: 'Calm',
      decisionConfidence: 5,
      note: '   ',
    });
    expect(blankNote).toEqual({ ok: true, note: undefined });

    const trimmedNote = validatePositionChangeReflectionInput(def, {
      definitionId: def.id,
      definitionRevision: def.revision,
      decisionMode: 'Deliberate Adjustment',
      primaryEmotion: 'Eager',
      decisionConfidence: 4,
      note: '  Scaled at VWAP  ',
    });
    expect(trimmedNote).toEqual({ ok: true, note: 'Scaled at VWAP' });
  });

  it('seeds defaults idempotently, respects write gate, and queries by tradeId/entryTypeId sorted newest-first', async () => {
    let writable = true;
    const persistence = createPersistenceSeam({
      indexedDB: new IDBFactory(),
      writeGate: {
        checkWritable: () =>
          writable
            ? { writable: true }
            : { writable: false, reason: 'RecoveryOnly', failedChecks: ['storage_diagnostic'] },
      },
    });
    const journal = createJournal({
      persistence,
      clock: {
        now: () => new Date('2026-11-23T14:00:00.000Z'),
        nowIso: () => '2026-11-23T14:00:00.000Z',
      },
    });

    // Initialize workspace_meta so bootstrap pointer exists before reads
    await persistence.runWriteTransaction(['workspace_meta'], async (tx) => {
      tx.put('workspace_meta', {
        key: 'singleton',
        schemaVersion: CURRENT_SCHEMA_VERSION,
        timeZone: 'America/New_York',
        settingsRevision: 1,
        workspaceRevision: 1,
        initializedAt: '2026-11-23T14:00:00.000Z',
        updatedAt: '2026-11-23T14:00:00.000Z',
      });
    });

    // Gate denies seedDefaults and writes nothing
    writable = false;
    const blocked = await journal.seedDefaults();
    expect(blocked.status).toBe('RuntimeNotWritable');
    expect((await journal.getDefinitions()).definitions).toEqual([]);

    // First seed populates definitions, second seed is idempotent
    writable = true;
    const seed1 = await journal.seedDefaults();
    expect(seed1.status).toBe('Seeded');
    if (seed1.status === 'Seeded') {
      expect(seed1.additions.length).toBeGreaterThan(0);
    }
    const seed2 = await journal.seedDefaults();
    expect(seed2.status).toBe('Seeded');
    if (seed2.status === 'Seeded') {
      expect(seed2.additions).toEqual([]);
    }
    const defs = await journal.getDefinitions();
    expect(defs.definitions.map((d) => d.entryTypeId)).toEqual(
      expect.arrayContaining([PLAN_REFLECTION_TYPE_ID, POSITION_CHANGE_REFLECTION_TYPE_ID]),
    );

    const planSnap = defs.definitions.find((d) => d.entryTypeId === PLAN_REFLECTION_TYPE_ID)!;
    const pcSnap = defs.definitions.find(
      (d) => d.entryTypeId === POSITION_CHANGE_REFLECTION_TYPE_ID,
    )!;

    // Seed synthetic entries across multiple trades/types/timestamps to verify query filters and newest-first sort
    await persistence.runWriteTransaction(['journal_entries'], (tx) => {
      tx.put('journal_entries', {
        id: 'j1',
        tradeId: 't1',
        entryTypeId: PLAN_REFLECTION_TYPE_ID,
        definitionId: planSnap.id,
        definitionRevision: planSnap.revision,
        definitionSnapshot: planSnap,
        source: 'PlanConfirmation',
        anchor: { kind: 'Trade', tradeId: 't1' },
        origin: { kind: 'Plan', factId: 'f1' },
        responses: { thesis: 'T1', invalidation: 'I1' },
        recordedAt: '2026-11-23T14:00:00.000Z',
      });
      tx.put('journal_entries', {
        id: 'j2',
        tradeId: 't1',
        entryTypeId: POSITION_CHANGE_REFLECTION_TYPE_ID,
        definitionId: pcSnap.id,
        definitionRevision: pcSnap.revision,
        definitionSnapshot: pcSnap,
        source: 'PositionChange',
        anchor: { kind: 'Trade', tradeId: 't1' },
        origin: { kind: 'PositionChange', factId: 'pc1' },
        responses: { decisionMode: 'As Planned', primaryEmotion: 'Calm', decisionConfidence: 4 },
        recordedAt: '2026-11-23T16:00:00.000Z',
      });
      tx.put('journal_entries', {
        id: 'j3',
        tradeId: 't2',
        entryTypeId: PLAN_REFLECTION_TYPE_ID,
        definitionId: planSnap.id,
        definitionRevision: planSnap.revision,
        definitionSnapshot: planSnap,
        source: 'PlanConfirmation',
        anchor: { kind: 'Trade', tradeId: 't2' },
        origin: { kind: 'Plan', factId: 'f2' },
        responses: { thesis: 'T2', invalidation: 'I2' },
        recordedAt: '2026-11-23T15:00:00.000Z',
      });
    });

    const all = await journal.query({});
    expect(all.items.map((e) => e.id)).toEqual(['j2', 'j3', 'j1']);

    const byTrade = await journal.query({ tradeId: 't1' });
    expect(byTrade.items.map((e) => e.id)).toEqual(['j2', 'j1']);

    const byType = await journal.query({ entryTypeId: PLAN_REFLECTION_TYPE_ID });
    expect(byType.items.map((e) => e.id)).toEqual(['j3', 'j1']);

    const byBoth = await journal.query({
      tradeId: 't1',
      entryTypeId: POSITION_CHANGE_REFLECTION_TYPE_ID,
    });
    expect(byBoth.items.map((e) => e.id)).toEqual(['j2']);
  });

  it('defines Close Review v1 per OV-06 with required key lesson and exact 4 Take-Again options', () => {
    const def = buildCloseReviewDefinitionV1('2026-11-24T15:00:00.000Z');
    expect(def.id).toBe(CLOSE_REVIEW_DEF_ID);
    expect(def.entryTypeId).toBe(CLOSE_REVIEW_TYPE_ID);
    expect(def.revision).toBe(1);
    expect(def.prompts.map((p) => [p.promptId, p.required])).toEqual([
      ['takeAgain', true],
      ['workedAndNot', false],
      ['keyLesson', true],
    ]);
    expect(def.prompts[0]?.options).toEqual([
      'Yes, as planned',
      'Yes, with changes',
      'No',
      'Unsure',
    ]);
    expect(closeReviewObligationKey('trd_42')).toBe('close_review::trd_42');
  });

  it('validates CloseReviewInput strictly (rejecting missing def, invalid takeAgain, blank keyLesson) and trims valid inputs', () => {
    const def = buildCloseReviewDefinitionV1('2026-11-24T15:00:00.000Z');

    const badDef = validateCloseReviewInput(undefined, {
      definitionId: def.id,
      definitionRevision: def.revision,
      takeAgain: 'Yes, as planned',
      keyLesson: 'Keep size small.',
    });
    expect(badDef).toEqual({
      ok: false,
      errors: [{ field: 'definition', message: 'Close Review form definition is missing or stale.' }],
    });

    const badFields = validateCloseReviewInput(def, {
      definitionId: def.id,
      definitionRevision: def.revision,
      takeAgain: 'BadOption' as never,
      workedAndNot: '  ',
      keyLesson: '   \n\t ',
    });
    expect(badFields.ok).toBe(false);
    if (!badFields.ok) {
      expect(badFields.errors.map((e) => e.field)).toEqual(['takeAgain', 'keyLesson']);
    }

    const valid = validateCloseReviewInput(def, {
      definitionId: def.id,
      definitionRevision: def.revision,
      takeAgain: 'Yes, with changes',
      workedAndNot: '   ',
      keyLesson: '  Honor the 47 stop on the first close.  ',
    });
    expect(valid).toEqual({
      ok: true,
      workedAndNot: undefined,
      keyLesson: 'Honor the 47 stop on the first close.',
    });
  });

  it('enforces Close Review keyLesson trimming and non-blank invariant across arbitrary strings', () => {
    const def = buildCloseReviewDefinitionV1('2026-11-24T15:00:00.000Z');
    fc.assert(
      fc.property(
        fc.constantFrom(...CLOSE_REVIEW_TAKE_AGAIN_OPTIONS),
        fc.string(),
        fc.string(),
        (takeAgain, rawWorked, rawLesson) => {
          const res = validateCloseReviewInput(def, {
            definitionId: def.id,
            definitionRevision: def.revision,
            takeAgain,
            workedAndNot: rawWorked,
            keyLesson: rawLesson,
          });
          if (rawLesson.trim().length === 0) {
            expect(res.ok).toBe(false);
            if (!res.ok) {
              expect(res.errors.map((e) => e.field)).toContain('keyLesson');
            }
          } else {
            expect(res).toEqual({
              ok: true,
              workedAndNot: rawWorked.trim() || undefined,
              keyLesson: rawLesson.trim(),
            });
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('seeds Close Review idempotently via seedDefaults without overwriting higher trader revisions', async () => {
    const persistence = createPersistenceSeam({
      indexedDB: new IDBFactory(),
      writeGate: { checkWritable: () => ({ writable: true }) },
    });
    const journal = createJournal({
      persistence,
      clock: {
        now: () => new Date('2026-11-24T14:00:00.000Z'),
        nowIso: () => '2026-11-24T14:00:00.000Z',
      },
    });
    await persistence.runWriteTransaction(['workspace_meta'], (tx) => {
      tx.put('workspace_meta', {
        key: 'singleton',
        schemaVersion: CURRENT_SCHEMA_VERSION,
        timeZone: 'America/New_York',
        settingsRevision: 1,
        workspaceRevision: 1,
        initializedAt: '2026-11-24T14:00:00.000Z',
        updatedAt: '2026-11-24T14:00:00.000Z',
      });
    });

    const first = await journal.seedDefaults();
    expect(first).toEqual({
      status: 'Seeded',
      seedManifestVersion: JOURNAL_SEED_MANIFEST_VERSION,
      additions: expect.arrayContaining([CLOSE_REVIEW_DEF_ID]),
    });

    // Simulate trader-customized Close Review revision 2 -> repeat seedDefaults must NOT overwrite
    const customDef = {
      ...buildCloseReviewDefinitionV1('2026-11-24T14:00:00.000Z'),
      revision: 2,
      label: 'My Close Review',
    };
    await persistence.runWriteTransaction(['journal_definitions'], (tx) => {
      tx.put('journal_definitions', customDef);
    });

    const second = await journal.seedDefaults();
    expect(second).toEqual({
      status: 'Seeded',
      seedManifestVersion: JOURNAL_SEED_MANIFEST_VERSION,
      additions: [],
    });
    const defs = await journal.getDefinitions();
    const cr = defs.definitions.find((d) => d.entryTypeId === CLOSE_REVIEW_TYPE_ID);
    expect(cr?.revision).toBe(2);
    expect(cr?.label).toBe('My Close Review');
  });

  it('rejects non-Close-Review definition even when definitionId and revision match', () => {
    const wrongTypeDef = {
      ...buildCloseReviewDefinitionV1('2026-11-24T14:00:00.000Z'),
      entryTypeId: PLAN_REFLECTION_TYPE_ID,
    };
    const res = validateCloseReviewInput(wrongTypeDef, {
      definitionId: wrongTypeDef.id,
      definitionRevision: wrongTypeDef.revision,
      takeAgain: 'Yes, as planned',
      keyLesson: 'Valid lesson text',
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors[0]?.field).toBe('definition');
    }
  });

  it('rejects non-string takeAgain values including boxed/coercible objects in isCloseReviewTakeAgain', async () => {
    const { isCloseReviewTakeAgain } = await import('../../src/journal/journal');
    expect(isCloseReviewTakeAgain('Yes, as planned')).toBe(true);
    expect(isCloseReviewTakeAgain({ toString: () => 'Yes, as planned' })).toBe(false);
    expect(isCloseReviewTakeAgain(['Yes, as planned'])).toBe(false);
    expect(isCloseReviewTakeAgain(null)).toBe(false);
    expect(isCloseReviewTakeAgain(undefined)).toBe(false);
    expect(isCloseReviewTakeAgain(123)).toBe(false);
  });

  it('rejects non-string keyLesson and safely handles non-string workedAndNot without throwing in validateCloseReviewInput', () => {
    const def = buildCloseReviewDefinitionV1('2026-11-24T14:00:00.000Z');
    const badLesson = validateCloseReviewInput(def, {
      definitionId: def.id,
      definitionRevision: def.revision,
      takeAgain: 'Yes, as planned',
      workedAndNot: { bad: true } as unknown as string,
      keyLesson: undefined as unknown as string,
    });
    expect(badLesson).toEqual({
      ok: false,
      errors: [{ field: 'keyLesson', message: 'Write the lesson.' }],
    });

    const numLesson = validateCloseReviewInput(def, {
      definitionId: def.id,
      definitionRevision: def.revision,
      takeAgain: 'No',
      workedAndNot: 123 as unknown as string,
      keyLesson: 456 as unknown as string,
    });
    expect(numLesson).toEqual({
      ok: false,
      errors: [{ field: 'keyLesson', message: 'Write the lesson.' }],
    });

    const okWithMalformedWorked = validateCloseReviewInput(def, {
      definitionId: def.id,
      definitionRevision: def.revision,
      takeAgain: 'No',
      workedAndNot: 999 as unknown as string,
      keyLesson: 'Keep sizing fixed.',
    });
    expect(okWithMalformedWorked).toEqual({
      ok: true,
      workedAndNot: undefined,
      keyLesson: 'Keep sizing fixed.',
    });
  });

  describe('Deep Journal in-tx seam', () => {
    it('enforces Close Review obligationKey uniqueness on stageCloseReviewDebtInTx and rejects duplicate via ConstraintError', async () => {
      const h = await createTestJournalHarness('2026-11-12T20:00:00.000Z');
      const def = buildCloseReviewDefinitionV1('2026-11-12T20:00:00.000Z');

      await h.persistence.runWriteTransaction(['journal_debt'], (tx) =>
        h.journal.stageCloseReviewDebtInTx(tx, {
          tradeId: 'trd-dup',
          positionChangeId: 'pc-1',
          closeReviewDefinition: def,
          closedAtIso: '2026-11-12T20:00:00.000Z',
          nowIso: '2026-11-12T20:00:00.000Z',
          generateId: () => 'debt-first',
        }),
      );

      await expect(
        h.persistence.runWriteTransaction(['journal_debt'], (tx) =>
          h.journal.stageCloseReviewDebtInTx(tx, {
            tradeId: 'trd-dup',
            positionChangeId: 'pc-2',
            closeReviewDefinition: def,
            closedAtIso: '2026-11-12T20:00:00.000Z',
            nowIso: '2026-11-12T20:00:00.000Z',
            generateId: () => 'debt-second',
          }),
        ),
      ).rejects.toThrow('Write transaction failed');
    });

    it('computes Close Review debt dueSessionDate from close exchange session date across ET/UTC midnight', async () => {
      const clock = createManualClock('2026-11-13T00:30:00.000Z');
      const persistence = createPersistenceSeam({
        indexedDB: new IDBFactory(),
        writeGate: { checkWritable: () => ({ writable: true }) },
      });
      const journal = createJournal({ persistence, clock });
      const def = buildCloseReviewDefinitionV1('2026-11-12T20:00:00.000Z');

      const out = await persistence.runWriteTransaction(['journal_debt'], (tx) => ({
        thuEveningEt: hDue(tx, journal, def, 'trd-thu-et', '2026-11-13T00:30:00.000Z'), // Thu Nov 12 19:30 ET -> Fri Nov 13
        friAfternoon: hDue(tx, journal, def, 'trd-fri', '2026-11-13T20:00:00.000Z'), // Fri Nov 13 15:00 ET -> Mon Nov 16
      }));
      expect(out.status).toBe('Committed');
      if (out.status !== 'Committed') return;
      expect(out.value.thuEveningEt.dueSessionDate).toBe('2026-11-13');
      expect(out.value.friAfternoon.dueSessionDate).toBe('2026-11-16');

      function hDue(
        tx: Parameters<typeof journal.stageCloseReviewDebtInTx>[0],
        j: typeof journal,
        crDef: typeof def,
        tradeId: string,
        closedAtIso: string,
      ) {
        return j.stageCloseReviewDebtInTx(tx, {
          tradeId,
          positionChangeId: `pc-${tradeId}`,
          closeReviewDefinition: crDef,
          closedAtIso,
          nowIso: closedAtIso,
          generateId: (p) => `${p}-${tradeId}`,
        });
      }
    });

    it('settles DailyReview Debt atomically with JournalEntry creation and keeps Decline separate per ADR 0005', async () => {
      const h = await createTestJournalHarness('2026-11-13T22:00:00.000Z');
      const def = buildCloseReviewDefinitionV1('2026-11-12T20:00:00.000Z');

      const debts = await h.persistence.runWriteTransaction(['journal_debt'], (tx) => ({
        dSettle: h.journal.stageCloseReviewDebtInTx(tx, {
          tradeId: 'trd-settle',
          positionChangeId: 'pc-s',
          closeReviewDefinition: def,
          closedAtIso: '2026-11-12T20:00:00.000Z',
          nowIso: '2026-11-12T20:00:00.000Z',
          generateId: () => 'debt-settle',
        }),
        dDecline: h.journal.stageCloseReviewDebtInTx(tx, {
          tradeId: 'trd-decline',
          positionChangeId: 'pc-d',
          closeReviewDefinition: def,
          closedAtIso: '2026-11-12T20:00:00.000Z',
          nowIso: '2026-11-12T20:00:00.000Z',
          generateId: () => 'debt-decline',
        }),
      }));
      if (debts.status !== 'Committed') throw new Error('expected Committed');

      await h.persistence.runWriteTransaction(
        ['journal_debt', 'journal_entries', 'journal_declines'],
        (tx) => {
          const settled = h.journal.stageDebtResolutionOrDeclineInTx(tx, {
            debt: debts.value.dSettle,
            outcome: {
              kind: 'CompleteCloseReview',
              takeAgain: 'Yes, as planned',
              workedAndNot: 'Clean execution',
              keyLesson: 'Wait for confirmation',
            },
            nowIso: '2026-11-13T22:00:00.000Z',
            generateId: (p) => `${p}-s1`,
          });
          const declined = h.journal.stageDebtResolutionOrDeclineInTx(tx, {
            debt: debts.value.dDecline,
            outcome: { kind: 'Decline', declineReason: 'No new insight' },
            nowIso: '2026-11-13T22:00:00.000Z',
            generateId: (p) => `${p}-d1`,
          });
          expect(settled.kind).toBe('Settled');
          expect(declined.kind).toBe('Declined');
        },
      );

      const histSettle = await h.persistence.runReadTransaction(
        ['journal_entries', 'journal_debt', 'journal_declines'],
        (tx) => h.journal.loadTradeJournalHistoryInTx(tx, 'trd-settle'),
      );
      const histDecline = await h.persistence.runReadTransaction(
        ['journal_entries', 'journal_debt', 'journal_declines'],
        (tx) => h.journal.loadTradeJournalHistoryInTx(tx, 'trd-decline'),
      );

      expect(histSettle.entries).toHaveLength(1);
      expect(histSettle.entries[0]?.settledDebtId).toBe('debt-settle');
      expect(histSettle.debt[0]?.status).toBe('Settled');
      expect(histDecline.entries).toHaveLength(0);
      expect(histDecline.declines).toHaveLength(1);
      expect(histDecline.debt[0]?.status).toBe('Declined');
    });

    it('rejects non-Outstanding debt or mismatched outcome kind in stageDebtResolutionOrDeclineInTx without writing', async () => {
      const h = await createTestJournalHarness('2026-11-12T20:00:00.000Z');
      const def = buildCloseReviewDefinitionV1('2026-11-12T20:00:00.000Z');
      const seeded = await h.persistence.runWriteTransaction(['journal_debt'], (tx) =>
        h.journal.stageCloseReviewDebtInTx(tx, {
          tradeId: 'trd-guard',
          positionChangeId: 'pc-guard',
          closeReviewDefinition: def,
          closedAtIso: '2026-11-12T20:00:00.000Z',
          nowIso: '2026-11-12T20:00:00.000Z',
          generateId: () => 'debt-guard',
        }),
      );
      if (seeded.status !== 'Committed') throw new Error('expected Committed');

      await expect(
        h.persistence.runWriteTransaction(['journal_debt', 'journal_entries', 'journal_declines'], (tx) =>
          h.journal.stageDebtResolutionOrDeclineInTx(tx, {
            debt: { ...seeded.value, status: 'Settled', settledEntryId: 'jrn-prior' },
            outcome: { kind: 'Decline', declineReason: 'Late' },
            nowIso: '2026-11-13T20:00:00.000Z',
            generateId: (p) => `${p}-err1`,
          }),
        ),
      ).rejects.toThrow(/Outstanding/);

      await expect(
        h.persistence.runWriteTransaction(['journal_debt', 'journal_entries', 'journal_declines'], (tx) =>
          h.journal.stageDebtResolutionOrDeclineInTx(tx, {
            debt: seeded.value,
            outcome: {
              kind: 'CompletePositionChange',
              decisionMode: 'As Planned',
              primaryEmotion: 'Calm',
              confidence: 4,
            },
            nowIso: '2026-11-13T20:00:00.000Z',
            generateId: (p) => `${p}-err2`,
          }),
        ),
      ).rejects.toThrow(/Close Review/);
    });
  });
});
