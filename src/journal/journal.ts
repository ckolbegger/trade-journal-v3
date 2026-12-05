import {
  getExchangeDateForInstant,
  getLatestCompletedSessionDate,
  getNextTradingDate,
} from '../market-data/session-calendar';
import type {
  PersistenceSeam,
  ReadTxHandle,
  WriteTxHandle,
} from '../persistence/idb';
import type { Clock } from '../shared/clock';
import type {
  EntryDefinitionRecord,
  JournalDebtRecord,
  JournalDeclineRecord,
  JournalEntryRecord,
  JournalMetaRecord,
} from '../shared/domain-records';
import type { RuntimeNotWritableResult } from '../shared/result';

function toCompletedSessionDateSafe(iso: string | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return getLatestCompletedSessionDate(new Date(ms));
}

export const JOURNAL_SEED_MANIFEST_VERSION = 5 as const;
export const PLAN_REFLECTION_TYPE_ID = 'entry_type_plan_reflection' as const;
export const PLAN_REFLECTION_DEF_ID = 'def_plan_reflection_v1' as const;
export const POSITION_CHANGE_REFLECTION_TYPE_ID = 'entry_type_position_change_reflection' as const;
export const POSITION_CHANGE_REFLECTION_DEF_ID = 'def_position_change_reflection_v1' as const;
export const DAILY_TRADE_REVIEW_TYPE_ID = 'entry_type_daily_trade_review' as const;
export const DAILY_TRADE_REVIEW_DEF_ID = 'def_daily_trade_review_v1' as const;
export const CLOSE_REVIEW_TYPE_ID = 'entry_type_close_review' as const;
export const CLOSE_REVIEW_DEF_ID = 'def_close_review_v1' as const;

export const CLOSE_REVIEW_TAKE_AGAIN_OPTIONS = [
  'Yes, as planned',
  'Yes, with changes',
  'No',
  'Unsure',
] as const;

export type CloseReviewTakeAgain = (typeof CLOSE_REVIEW_TAKE_AGAIN_OPTIONS)[number];

export function closeReviewObligationKey(tradeId: string): string {
  return `close_review::${tradeId}`;
}

export const DAILY_REVIEW_ACTION_OPTIONS = ['Hold', 'Exit'] as const;
export type DailyReviewAction = (typeof DAILY_REVIEW_ACTION_OPTIONS)[number];

export const DECISION_MODE_OPTIONS = [
  'As Planned',
  'Deliberate Adjustment',
  'Reactive',
  'Externally Imposed',
] as const;

export type DecisionMode = (typeof DECISION_MODE_OPTIONS)[number];

export const PRIMARY_EMOTION_OPTIONS = [
  'Calm',
  'Eager',
  'Anxious',
  'FOMO',
  'Revenge',
  'Relieved',
  'Frustrated',
  'Other',
] as const;

export type PrimaryEmotion = (typeof PRIMARY_EMOTION_OPTIONS)[number];

export interface PlanReflectionInput {
  readonly definitionId: string;
  readonly definitionRevision: number;
  readonly thesis: string;
  readonly invalidation: string;
  readonly conviction?: number;
  readonly primaryEmotion?: PrimaryEmotion;
}

export interface PlanReflectionValidationError {
  readonly field: 'definition' | 'thesis' | 'invalidation' | 'conviction' | 'primaryEmotion';
  readonly message: string;
}

export type SeedJournalDefaultsResult =
  | {
      readonly status: 'Seeded';
      readonly seedManifestVersion: number;
      readonly additions: readonly string[];
    }
  | RuntimeNotWritableResult;

export type PositionChangeJournalOutcomeInput =
  | {
      readonly kind: 'Complete';
      readonly definition: EntryDefinitionRecord;
      readonly decisionMode: DecisionMode;
      readonly primaryEmotion: PrimaryEmotion;
      readonly decisionConfidence: number;
      readonly note?: string;
    }
  | {
      readonly kind: 'Defer';
      readonly definition: EntryDefinitionRecord;
    }
  | {
      readonly kind: 'Decline';
      readonly reason?: string;
    };

export type PositionChangeJournalStagedResult =
  | { readonly kind: 'Entry'; readonly entry: JournalEntryRecord }
  | { readonly kind: 'Debt'; readonly debt: JournalDebtRecord }
  | { readonly kind: 'Decline'; readonly decline: JournalDeclineRecord };

export type DebtResolutionOutcomeInput =
  | {
      readonly kind: 'Decline';
      readonly declineReason?: string;
    }
  | {
      readonly kind: 'CompleteCloseReview';
      readonly takeAgain: CloseReviewTakeAgain;
      readonly workedAndNot?: string;
      readonly keyLesson: string;
    }
  | {
      readonly kind: 'CompletePositionChange';
      readonly decisionMode: DecisionMode;
      readonly primaryEmotion: PrimaryEmotion;
      readonly confidence: number;
      readonly note?: string;
    };

export interface Journal {
  seedDefaults(): Promise<SeedJournalDefaultsResult>;
  stageSeedDefaultsInTx(tx: WriteTxHandle, nowIso: string): Promise<readonly string[]>;
  getDefinitions(): Promise<{ readonly definitions: readonly EntryDefinitionRecord[] }>;
  query(filter: {
    readonly tradeId?: string;
    readonly entryTypeId?: string;
  }): Promise<{ readonly items: readonly JournalEntryRecord[] }>;
  loadDefinitionsInTx(tx: ReadTxHandle): Promise<EntryDefinitionRecord[]>;
  loadDebtByIdInTx(tx: ReadTxHandle, debtId: string): Promise<JournalDebtRecord | undefined>;
  loadTradeJournalHistoryInTx(
    tx: ReadTxHandle,
    tradeId: string,
  ): Promise<{
    readonly entries: readonly JournalEntryRecord[];
    readonly debt: readonly JournalDebtRecord[];
    readonly declines: readonly JournalDeclineRecord[];
  }>;
  loadReviewDebtSnapshotInTx(
    tx: ReadTxHandle,
    reviewDate: string,
  ): Promise<{
    readonly allDebt: readonly JournalDebtRecord[];
    readonly includeTradeIds: ReadonlySet<string>;
  }>;
  loadTradeEntriesAndDeclinesInTx(
    tx: ReadTxHandle,
    tradeIds: readonly string[],
  ): Promise<{
    readonly entriesByTrade: ReadonlyMap<string, readonly JournalEntryRecord[]>;
    readonly declinesByTrade: ReadonlyMap<string, readonly JournalDeclineRecord[]>;
  }>;
  stagePlanReflectionInTx(
    tx: WriteTxHandle,
    params: {
      readonly entryId: string;
      readonly tradeId: string;
      readonly planFactId: string;
      readonly definition: EntryDefinitionRecord;
      readonly thesis: string;
      readonly invalidation: string;
      readonly conviction?: number;
      readonly primaryEmotion?: PrimaryEmotion;
      readonly nowIso: string;
    },
  ): JournalEntryRecord;
  stagePositionChangeReflectionOrDeclineInTx(
    tx: WriteTxHandle,
    params: {
      readonly tradeId: string;
      readonly positionChangeId: string;
      readonly disposition: PositionChangeJournalOutcomeInput;
      readonly nowIso: string;
      readonly generateId: (prefix: string) => string;
    },
  ): PositionChangeJournalStagedResult;
  stageCloseReviewDebtInTx(
    tx: WriteTxHandle,
    params: {
      readonly tradeId: string;
      readonly positionChangeId: string;
      readonly closeReviewDefinition: EntryDefinitionRecord;
      readonly closedAtIso: string;
      readonly nowIso: string;
      readonly generateId: (prefix: string) => string;
    },
  ): JournalDebtRecord;
  stageDailyReviewOutcomeInTx(
    tx: WriteTxHandle,
    params: {
      readonly entryId: string;
      readonly tradeId: string;
      readonly reviewDate: string;
      readonly obligationKey: string;
      readonly definition: EntryDefinitionRecord;
      readonly action: DailyReviewAction;
      readonly reason?: string;
      readonly conviction?: number;
      readonly consideredAgainst?: string;
      readonly note?: string;
      readonly nowIso: string;
    },
  ): JournalEntryRecord;
  stageDebtResolutionOrDeclineInTx(
    tx: WriteTxHandle,
    params: {
      readonly debt: JournalDebtRecord;
      readonly outcome: DebtResolutionOutcomeInput;
      readonly nowIso: string;
      readonly resolvedSessionDate?: string;
      readonly generateId: (prefix: string) => string;
    },
  ):
    | { readonly kind: 'Declined'; readonly decline: JournalDeclineRecord }
    | { readonly kind: 'Settled'; readonly entry: JournalEntryRecord };
}

export function buildPlanReflectionDefinitionV1(createdAt: string): EntryDefinitionRecord {
  return {
    id: PLAN_REFLECTION_DEF_ID,
    entryTypeId: PLAN_REFLECTION_TYPE_ID,
    label: 'Plan Reflection',
    revision: 1,
    createdAt,
    prompts: [
      {
        promptId: 'thesis',
        label: 'Why this trade, why now?',
        kind: 'Text',
        required: true,
        role: 'Thesis',
      },
      {
        promptId: 'invalidation',
        label: 'What would invalidate the thesis?',
        kind: 'Text',
        required: true,
        role: 'Invalidation',
      },
      {
        promptId: 'conviction',
        label: 'Conviction',
        kind: 'Scale',
        required: false,
        min: 1,
        max: 5,
      },
      {
        promptId: 'primaryEmotion',
        label: 'Primary emotion',
        kind: 'SingleSelect',
        required: false,
        options: [...PRIMARY_EMOTION_OPTIONS],
      },
    ],
  };
}

export function validatePlanReflectionInput(
  definition: EntryDefinitionRecord | undefined,
  input: PlanReflectionInput,
): { ok: true; thesis: string; invalidation: string } | { ok: false; errors: PlanReflectionValidationError[] } {
  const errors: PlanReflectionValidationError[] = [];

  if (
    !definition ||
    definition.id !== input.definitionId ||
    definition.revision !== input.definitionRevision
  ) {
    errors.push({
      field: 'definition',
      message: 'Plan Reflection form definition is missing or stale.',
    });
  }

  const thesis = input.thesis.trim();
  if (!thesis) {
    errors.push({
      field: 'thesis',
      message: 'Thesis ("Why this trade, why now?") is required.',
    });
  }

  const invalidation = input.invalidation.trim();
  if (!invalidation) {
    errors.push({
      field: 'invalidation',
      message: 'Invalidation ("What would invalidate the thesis?") is required.',
    });
  }

  if (
    input.conviction !== undefined &&
    (!Number.isInteger(input.conviction) || input.conviction < 1 || input.conviction > 5)
  ) {
    errors.push({
      field: 'conviction',
      message: 'Conviction must be an integer between 1 and 5.',
    });
  }

  if (
    input.primaryEmotion !== undefined &&
    !(PRIMARY_EMOTION_OPTIONS as readonly string[]).includes(input.primaryEmotion)
  ) {
    errors.push({
      field: 'primaryEmotion',
      message: `Primary emotion "${input.primaryEmotion}" is not a valid option.`,
    });
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, thesis, invalidation };
}

export interface PositionChangeReflectionInput {
  readonly definitionId: string;
  readonly definitionRevision: number;
  readonly decisionMode: DecisionMode;
  readonly primaryEmotion: PrimaryEmotion;
  readonly decisionConfidence: number;
  readonly note?: string;
}

export function buildPositionChangeReflectionDefinitionV1(createdAt: string): EntryDefinitionRecord {
  return {
    id: POSITION_CHANGE_REFLECTION_DEF_ID,
    entryTypeId: POSITION_CHANGE_REFLECTION_TYPE_ID,
    label: 'Position Change Reflection',
    revision: 1,
    createdAt,
    prompts: [
      {
        promptId: 'decisionMode',
        label: 'Decision mode',
        kind: 'SingleSelect',
        required: true,
        options: [...DECISION_MODE_OPTIONS],
      },
      {
        promptId: 'primaryEmotion',
        label: 'Primary emotion',
        kind: 'SingleSelect',
        required: true,
        options: [...PRIMARY_EMOTION_OPTIONS],
      },
      {
        promptId: 'decisionConfidence',
        label: 'Decision confidence',
        kind: 'Scale',
        required: true,
        min: 1,
        max: 5,
      },
      {
        promptId: 'note',
        label: 'Note',
        kind: 'Text',
        required: false,
      },
    ],
  };
}

export function validatePositionChangeReflectionInput(
  definition: EntryDefinitionRecord | undefined,
  input: PositionChangeReflectionInput,
): { ok: true; note?: string } | { ok: false; errors: { field: string; message: string }[] } {
  const errors: { field: string; message: string }[] = [];
  if (
    !definition ||
    definition.id !== input.definitionId ||
    definition.revision !== input.definitionRevision
  ) {
    errors.push({
      field: 'definition',
      message: 'Position Change Reflection form definition is missing or stale.',
    });
  }
  if (!(DECISION_MODE_OPTIONS as readonly string[]).includes(input.decisionMode)) {
    errors.push({ field: 'decisionMode', message: 'Select a valid Decision mode.' });
  }
  if (!(PRIMARY_EMOTION_OPTIONS as readonly string[]).includes(input.primaryEmotion)) {
    errors.push({ field: 'primaryEmotion', message: 'Select a valid Primary emotion.' });
  }
  if (
    !Number.isInteger(input.decisionConfidence) ||
    input.decisionConfidence < 1 ||
    input.decisionConfidence > 5
  ) {
    errors.push({
      field: 'decisionConfidence',
      message: 'Decision confidence must be an integer between 1 and 5.',
    });
  }
  if (errors.length > 0) {
    return { ok: false, errors };
  }
  const trimmedNote = input.note?.trim();
  return { ok: true, note: trimmedNote || undefined };
}

export function buildDailyTradeReviewDefinition(createdAt: string): EntryDefinitionRecord {
  return {
    id: DAILY_TRADE_REVIEW_DEF_ID,
    entryTypeId: DAILY_TRADE_REVIEW_TYPE_ID,
    label: 'Daily Trade Review',
    revision: 2,
    createdAt,
    prompts: [
      {
        promptId: 'action',
        label: 'Action',
        kind: 'SingleSelect',
        required: true,
        options: [...DAILY_REVIEW_ACTION_OPTIONS],
      },
      {
        promptId: 'reason',
        label: 'Why?',
        kind: 'Text',
        required: false,
      },
      {
        promptId: 'conviction',
        label: 'Conviction now',
        kind: 'Scale',
        required: false,
        min: 1,
        max: 5,
      },
      {
        promptId: 'consideredAgainst',
        label: 'Anything you considered and decided against?',
        kind: 'Text',
        required: false,
      },
      {
        promptId: 'note',
        label: 'Note',
        kind: 'Text',
        required: false,
      },
    ],
  };
}

export interface CloseReviewInput {
  readonly definitionId: string;
  readonly definitionRevision: number;
  readonly takeAgain: CloseReviewTakeAgain;
  readonly workedAndNot?: string;
  readonly keyLesson: string;
}

export function buildCloseReviewDefinitionV1(createdAt: string): EntryDefinitionRecord {
  return {
    id: CLOSE_REVIEW_DEF_ID,
    entryTypeId: CLOSE_REVIEW_TYPE_ID,
    label: 'Close Review',
    revision: 1,
    createdAt,
    prompts: [
      {
        promptId: 'takeAgain',
        label: 'Would you take this Trade again under similar conditions?',
        kind: 'SingleSelect',
        required: true,
        options: [...CLOSE_REVIEW_TAKE_AGAIN_OPTIONS],
      },
      {
        promptId: 'workedAndNot',
        label: 'What worked, and what did not?',
        kind: 'Text',
        required: false,
      },
      {
        promptId: 'keyLesson',
        label: 'What is the key lesson?',
        kind: 'Text',
        required: true,
      },
    ],
  };
}

export function isCloseReviewTakeAgain(value: unknown): value is CloseReviewTakeAgain {
  return (
    typeof value === 'string' &&
    (CLOSE_REVIEW_TAKE_AGAIN_OPTIONS as readonly string[]).includes(value)
  );
}

export function validateCloseReviewInput(
  definition: EntryDefinitionRecord | undefined,
  input: CloseReviewInput,
):
  | { ok: true; workedAndNot?: string; keyLesson: string }
  | { ok: false; errors: { field: 'definition' | 'takeAgain' | 'keyLesson'; message: string }[] } {
  const errors: { field: 'definition' | 'takeAgain' | 'keyLesson'; message: string }[] = [];
  if (
    !definition ||
    definition.entryTypeId !== CLOSE_REVIEW_TYPE_ID ||
    definition.id !== input.definitionId ||
    definition.revision !== input.definitionRevision
  ) {
    errors.push({
      field: 'definition',
      message: 'Close Review form definition is missing or stale.',
    });
  }
  if (!isCloseReviewTakeAgain(input.takeAgain)) {
    errors.push({ field: 'takeAgain', message: 'Choose one.' });
  }
  const keyLesson = typeof input.keyLesson === 'string' ? input.keyLesson.trim() : '';
  if (!keyLesson) {
    errors.push({ field: 'keyLesson', message: 'Write the lesson.' });
  }
  if (errors.length > 0) {
    return { ok: false, errors };
  }
  const workedAndNot =
    typeof input.workedAndNot === 'string' ? input.workedAndNot.trim() || undefined : undefined;
  return { ok: true, workedAndNot, keyLesson };
}

/**
 * Seeds or safely upgrades default Entry Definitions in an active write transaction.
 * Shared between `journal.seedDefaults()` and `workspace.initialize()` so fresh
 * workspaces receive the exact same definition revisions and receipt additions.
 */
export function seedJournalDefinitions(
  putDefinition: (def: EntryDefinitionRecord) => void,
  existingDefs: readonly EntryDefinitionRecord[],
  now: string,
): string[] {
  const additions: string[] = [];

  if (!existingDefs.some((d) => d.entryTypeId === PLAN_REFLECTION_TYPE_ID)) {
    putDefinition(buildPlanReflectionDefinitionV1(now));
    additions.push(PLAN_REFLECTION_DEF_ID);
  }

  if (!existingDefs.some((d) => d.entryTypeId === POSITION_CHANGE_REFLECTION_TYPE_ID)) {
    putDefinition(buildPositionChangeReflectionDefinitionV1(now));
    additions.push(POSITION_CHANGE_REFLECTION_DEF_ID);
  }

  // Safe in-place revision 1 -> 2 upgrade: existing JournalEntryRecords keep their immutable definitionSnapshot.
  const existingDtrDef = existingDefs.find((d) => d.entryTypeId === DAILY_TRADE_REVIEW_TYPE_ID);
  if (!existingDtrDef || existingDtrDef.revision < 2) {
    putDefinition(buildDailyTradeReviewDefinition(existingDtrDef?.createdAt ?? now));
    additions.push(DAILY_TRADE_REVIEW_DEF_ID);
  }

  if (!existingDefs.some((d) => d.entryTypeId === CLOSE_REVIEW_TYPE_ID)) {
    putDefinition(buildCloseReviewDefinitionV1(now));
    additions.push(CLOSE_REVIEW_DEF_ID);
  }

  return additions;
}

export function createJournal(options: {
  readonly persistence: PersistenceSeam;
  readonly clock: Clock;
}): Journal {
  const { persistence, clock } = options;

  async function stageSeedDefaultsInTx(
    tx: WriteTxHandle,
    nowIso: string,
  ): Promise<readonly string[]> {
    const [meta, defs] = await Promise.all([
      tx.get('journal_meta', 'singleton'),
      tx.getAll('journal_definitions'),
    ]);

    const additions = seedJournalDefinitions(
      (def) => tx.put('journal_definitions', def),
      defs,
      nowIso,
    );

    if (!meta || meta.seedManifestVersion < JOURNAL_SEED_MANIFEST_VERSION || additions.length > 0) {
      const nextMeta: JournalMetaRecord = {
        key: 'singleton',
        seedManifestVersion: JOURNAL_SEED_MANIFEST_VERSION,
        seededAt: meta?.seededAt || nowIso,
      };
      tx.put('journal_meta', nextMeta);
    }

    return additions;
  }

  return {
    stageSeedDefaultsInTx,

    async seedDefaults(): Promise<SeedJournalDefaultsResult> {
      const txResult = await persistence.runWriteTransaction(
        ['journal_meta', 'journal_definitions'],
        async (tx): Promise<Exclude<SeedJournalDefaultsResult, RuntimeNotWritableResult>> => {
          const additions = await stageSeedDefaultsInTx(tx, clock.nowIso());
          return {
            status: 'Seeded',
            seedManifestVersion: JOURNAL_SEED_MANIFEST_VERSION,
            additions,
          };
        },
      );

      if (txResult.status === 'RuntimeNotWritable') {
        return txResult;
      }
      return txResult.value;
    },

    async getDefinitions() {
      const definitions = await persistence.runReadTransaction(['journal_definitions'], (tx) =>
        tx.getAll('journal_definitions'),
      );
      return {
        definitions: [...definitions].sort((a, b) => a.id.localeCompare(b.id)),
      };
    },

    async query(filter) {
      const all = await persistence.runReadTransaction(['journal_entries'], (tx) =>
        filter.tradeId
          ? tx.getAllByIndex('journal_entries', 'by_trade', filter.tradeId)
          : tx.getAll('journal_entries'),
      );
      const filtered = all
        .filter((entry) => {
          if (filter.tradeId && entry.tradeId !== filter.tradeId) return false;
          if (filter.entryTypeId && entry.entryTypeId !== filter.entryTypeId) return false;
          return true;
        })
        .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
      return { items: filtered };
    },

    async loadDefinitionsInTx(tx) {
      return tx.getAll('journal_definitions');
    },

    async loadDebtByIdInTx(tx, debtId) {
      return tx.get('journal_debt', debtId);
    },

    async loadTradeJournalHistoryInTx(tx, tradeId) {
      const [entries, debt, declines] = await Promise.all([
        tx.getAllByIndex('journal_entries', 'by_trade', tradeId),
        tx.getAllByIndex('journal_debt', 'by_trade', tradeId),
        tx.getAllByIndex('journal_declines', 'by_trade', tradeId),
      ]);
      return {
        entries: [...entries].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)),
        debt: [...debt].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
        declines: [...declines].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)),
      };
    },

    async loadReviewDebtSnapshotInTx(tx, reviewDate) {
      const allDebt = await tx.getAll('journal_debt');
      const includeTradeIds = new Set<string>();
      const fallbackChecks: Array<Promise<void>> = [];

      for (const debt of allDebt) {
        if (debt.status === 'Outstanding') {
          includeTradeIds.add(debt.tradeId);
          continue;
        }
        if (debt.entryTypeId !== CLOSE_REVIEW_TYPE_ID) continue;
        if (debt.resolvedSessionDate) {
          if (debt.resolvedSessionDate === reviewDate) {
            includeTradeIds.add(debt.tradeId);
          }
          continue;
        }
        if (debt.resolvedAt) {
          if (toCompletedSessionDateSafe(debt.resolvedAt) === reviewDate) {
            includeTradeIds.add(debt.tradeId);
          }
          continue;
        }
        const resolvedEntryId = debt.status === 'Settled' ? debt.settledEntryId : undefined;
        const resolvedDeclineId = debt.status === 'Declined' ? debt.declineId : undefined;
        if (!resolvedEntryId && !resolvedDeclineId) continue;
        fallbackChecks.push(
          (async () => {
            const resolved = resolvedEntryId
              ? await tx.get('journal_entries', resolvedEntryId)
              : await tx.get('journal_declines', resolvedDeclineId!);
            if (resolved && toCompletedSessionDateSafe(resolved.recordedAt) === reviewDate) {
              includeTradeIds.add(debt.tradeId);
            }
          })(),
        );
      }

      if (fallbackChecks.length > 0) {
        await Promise.all(fallbackChecks);
      }

      return { allDebt, includeTradeIds };
    },

    async loadTradeEntriesAndDeclinesInTx(tx, tradeIds) {
      const uniqueIds = [...new Set(tradeIds)];
      const entriesByTrade = new Map<string, readonly JournalEntryRecord[]>();
      const declinesByTrade = new Map<string, readonly JournalDeclineRecord[]>();

      await Promise.all(
        uniqueIds.map(async (tid) => {
          const [entries, declines] = await Promise.all([
            tx.getAllByIndex('journal_entries', 'by_trade', tid),
            tx.getAllByIndex('journal_declines', 'by_trade', tid),
          ]);
          if (entries.length > 0) entriesByTrade.set(tid, entries);
          if (declines.length > 0) declinesByTrade.set(tid, declines);
        }),
      );

      return { entriesByTrade, declinesByTrade };
    },

    stagePlanReflectionInTx(tx, params) {
      const entry: JournalEntryRecord = {
        id: params.entryId,
        entryTypeId: PLAN_REFLECTION_TYPE_ID,
        definitionId: params.definition.id,
        definitionRevision: params.definition.revision,
        definitionSnapshot: params.definition,
        source: 'PlanConfirmation',
        anchor: { kind: 'Trade', tradeId: params.tradeId },
        tradeId: params.tradeId,
        origin: { kind: 'Plan', factId: params.planFactId },
        responses: {
          thesis: params.thesis,
          invalidation: params.invalidation,
          conviction: params.conviction,
          primaryEmotion: params.primaryEmotion,
        },
        recordedAt: params.nowIso,
      };
      tx.put('journal_entries', entry);
      return entry;
    },

    stagePositionChangeReflectionOrDeclineInTx(tx, params) {
      if (params.disposition.kind === 'Complete') {
        const entry: JournalEntryRecord = {
          id: params.generateId('jrn'),
          entryTypeId: POSITION_CHANGE_REFLECTION_TYPE_ID,
          definitionId: params.disposition.definition.id,
          definitionRevision: params.disposition.definition.revision,
          definitionSnapshot: params.disposition.definition,
          source: 'PositionChange',
          anchor: { kind: 'Trade', tradeId: params.tradeId },
          tradeId: params.tradeId,
          origin: { kind: 'PositionChange', factId: params.positionChangeId },
          responses: {
            decisionMode: params.disposition.decisionMode,
            primaryEmotion: params.disposition.primaryEmotion,
            decisionConfidence: params.disposition.decisionConfidence,
            note: params.disposition.note,
          },
          recordedAt: params.nowIso,
        };
        tx.put('journal_entries', entry);
        return { kind: 'Entry', entry };
      }

      if (params.disposition.kind === 'Defer') {
        const debt: JournalDebtRecord = {
          id: params.generateId('debt'),
          tradeId: params.tradeId,
          entryTypeId: POSITION_CHANGE_REFLECTION_TYPE_ID,
          definitionSnapshot: params.disposition.definition,
          source: 'PositionChange',
          origin: { kind: 'PositionChange', factId: params.positionChangeId },
          status: 'Outstanding',
          createdAt: params.nowIso,
        };
        tx.put('journal_debt', debt);
        return { kind: 'Debt', debt };
      }

      const decline: JournalDeclineRecord = {
        id: params.generateId('decl'),
        tradeId: params.tradeId,
        entryTypeId: POSITION_CHANGE_REFLECTION_TYPE_ID,
        source: 'PositionChange',
        origin: { kind: 'PositionChange', factId: params.positionChangeId },
        reason: params.disposition.reason?.trim() || undefined,
        recordedAt: params.nowIso,
      };
      tx.put('journal_declines', decline);
      return { kind: 'Decline', decline };
    },

    stageCloseReviewDebtInTx(tx, params) {
      const closedSessionDate = getExchangeDateForInstant(new Date(params.closedAtIso));
      const dueSessionDate = getNextTradingDate(closedSessionDate);
      const debt: JournalDebtRecord = {
        id: params.generateId('debt'),
        tradeId: params.tradeId,
        entryTypeId: CLOSE_REVIEW_TYPE_ID,
        definitionSnapshot: params.closeReviewDefinition,
        source: 'TradeClose',
        origin: {
          kind: 'TradeClose',
          tradeId: params.tradeId,
          positionChangeId: params.positionChangeId,
        },
        obligationKey: closeReviewObligationKey(params.tradeId),
        dueSessionDate,
        status: 'Outstanding',
        createdAt: params.nowIso,
      };
      tx.put('journal_debt', debt);
      return debt;
    },

    stageDailyReviewOutcomeInTx(tx, params) {
      const entry: JournalEntryRecord = {
        id: params.entryId,
        entryTypeId: DAILY_TRADE_REVIEW_TYPE_ID,
        definitionId: params.definition.id,
        definitionRevision: params.definition.revision,
        definitionSnapshot: params.definition,
        source: 'DailyReview',
        anchor: { kind: 'Trade', tradeId: params.tradeId },
        tradeId: params.tradeId,
        origin: { kind: 'DailyReview', reviewDate: params.reviewDate },
        obligationKey: params.obligationKey,
        responses: {
          action: params.action,
          reason: params.reason,
          conviction: params.conviction,
          consideredAgainst: params.consideredAgainst,
          note: params.note,
        },
        recordedAt: params.nowIso,
      };
      tx.put('journal_entries', entry);
      return entry;
    },

    stageDebtResolutionOrDeclineInTx(tx, params) {
      if (params.debt.status !== 'Outstanding') {
        throw new Error(`Cannot resolve non-Outstanding Journal Debt ${params.debt.id}.`);
      }
      const isCloseDebt = params.debt.entryTypeId === CLOSE_REVIEW_TYPE_ID;
      if (params.outcome.kind === 'CompleteCloseReview' && !isCloseDebt) {
        throw new Error('CompleteCloseReview outcome is only valid for Close Review debt.');
      }
      if (params.outcome.kind === 'CompletePositionChange' && isCloseDebt) {
        throw new Error('CompletePositionChange outcome cannot settle a Close Review debt.');
      }
      const resolvedSessionDate =
        params.resolvedSessionDate ?? toCompletedSessionDateSafe(params.nowIso) ?? undefined;
      if (params.outcome.kind === 'Decline') {
        const declineId = params.generateId('dec');
        const decline: JournalDeclineRecord = {
          id: declineId,
          tradeId: params.debt.tradeId,
          entryTypeId: params.debt.entryTypeId,
          source: params.debt.source,
          origin: params.debt.origin,
          obligationKey: params.debt.obligationKey,
          settledDebtId: params.debt.id,
          reason: params.outcome.declineReason?.trim() || undefined,
          recordedAt: params.nowIso,
        };
        tx.put('journal_declines', decline);
        tx.put('journal_debt', {
          ...params.debt,
          status: 'Declined',
          declineId,
          resolvedAt: params.nowIso,
          resolvedSessionDate,
        });
        return { kind: 'Declined', decline };
      }

      const entryId = params.generateId('jrn');
      const isClose = params.outcome.kind === 'CompleteCloseReview';
      const entry: JournalEntryRecord = isClose
        ? {
            id: entryId,
            entryTypeId: params.debt.entryTypeId,
            definitionId: params.debt.definitionSnapshot.id,
            definitionRevision: params.debt.definitionSnapshot.revision,
            definitionSnapshot: params.debt.definitionSnapshot,
            source: 'TradeClose',
            anchor: { kind: 'Trade', tradeId: params.debt.tradeId },
            tradeId: params.debt.tradeId,
            origin: params.debt.origin,
            obligationKey:
              params.debt.obligationKey ?? closeReviewObligationKey(params.debt.tradeId),
            settledDebtId: params.debt.id,
            responses: {
              takeAgain: params.outcome.takeAgain,
              workedAndNot: params.outcome.workedAndNot,
              keyLesson: params.outcome.keyLesson,
            },
            recordedAt: params.nowIso,
          }
        : {
            id: entryId,
            entryTypeId: params.debt.entryTypeId,
            definitionId: params.debt.definitionSnapshot.id,
            definitionRevision: params.debt.definitionSnapshot.revision,
            definitionSnapshot: params.debt.definitionSnapshot,
            source: params.debt.source,
            anchor: { kind: 'Trade', tradeId: params.debt.tradeId },
            tradeId: params.debt.tradeId,
            origin: params.debt.origin,
            settledDebtId: params.debt.id,
            responses: {
              decisionMode: params.outcome.decisionMode,
              primaryEmotion: params.outcome.primaryEmotion,
              decisionConfidence: params.outcome.confidence,
              note: params.outcome.note,
            },
            recordedAt: params.nowIso,
          };

      tx.put('journal_entries', entry);
      tx.put('journal_debt', {
        ...params.debt,
        status: 'Settled',
        settledEntryId: entryId,
        resolvedAt: params.nowIso,
        resolvedSessionDate,
      });
      return { kind: 'Settled', entry };
    },
  };
}
