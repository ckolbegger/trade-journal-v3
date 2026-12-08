import type { SerializedRational } from './exact-number';
import type {
  ExerciseIntent,
  ObjectiveSelectionCriteria,
  OptionContractSpec,
  PlanConditionRecord,
  PlannedLegMismatchField,
  PlannedLegRecord,
  PositionSide,
  StructureCashflow,
  TradeInstrumentKind,
} from './instrument';

export type { PlannedLegMismatchField, PlannedLegRecord, StructureCashflow };

export type CatalogAvailability = 'Active' | 'Archived';
export type StrategyAvailability = 'Active' | 'Retired';
export type TradeLifecycleState = 'Planned' | 'Open' | 'Closed' | 'Abandoned';

export interface CatalogHistoryEntry {
  readonly revision: number;
  readonly action: 'Created' | 'Renamed' | 'Archived' | 'Reactivated' | 'Retired';
  readonly label: string;
  readonly status: CatalogAvailability | StrategyAvailability;
  readonly recordedAt: string;
}

export interface InstitutionRecord {
  readonly id: string;
  readonly currentLabel: string;
  readonly normalizedLabel: string;
  readonly status: CatalogAvailability;
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly history: readonly CatalogHistoryEntry[];
}

export interface AccountRecord {
  readonly id: string;
  readonly institutionId: string;
  readonly currentLabel: string;
  readonly normalizedLabel: string;
  readonly status: CatalogAvailability;
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly history: readonly CatalogHistoryEntry[];
}

export interface StrategyLegRole {
  readonly instrument: 'Stock' | 'Call' | 'Put';
  readonly side: 'Long' | 'Short';
  readonly relativeQuantity: number;
}

export interface StrategyRecord {
  readonly id: string;
  readonly productKey: string | null;
  readonly currentLabel: string;
  readonly normalizedLabel: string;
  readonly status: StrategyAvailability;
  readonly revision: number;
  readonly shape: {
    readonly roles: readonly StrategyLegRole[];
  };
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly history: readonly CatalogHistoryEntry[];
}

export interface SerializedPlanBaseline {
  readonly riskPerShare: SerializedRational;
  readonly rewardPerShare: SerializedRational;
  readonly originalPlannedRisk: SerializedRational;
  readonly originalPlannedReward: SerializedRational;
  readonly plannedRewardToRisk: SerializedRational;
  readonly originalPlannedRiskDisplay: string;
  readonly originalPlannedRewardDisplay: string;
  readonly plannedRewardToRiskDisplay: string;
}

export interface CloseReasonRecord {
  readonly id: string;
  readonly productKey: string | null;
  readonly currentLabel: string;
  readonly normalizedLabel: string;
  readonly status: CatalogAvailability;
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly history: readonly CatalogHistoryEntry[];
}

export interface LotMatchRecord {
  readonly id: string;
  readonly tradeId: string;
  readonly openingExecutionId: string;
  readonly disposalExecutionId: string;
  readonly matchedQuantity: SerializedRational;
  readonly recordedAt: string;
}

export interface TradeRecordRow {
  readonly id: string;
  readonly accountId: string;
  readonly institutionId: string;
  readonly strategyId: string;
  readonly symbol: string;
  readonly lifecycleState: TradeLifecycleState;
  readonly factRevision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly plannedQuantity: SerializedRational;
  readonly intendedEntryPrice: SerializedRational;
  readonly stopPrice: SerializedRational;
  readonly targetPrice: SerializedRational;
  readonly baseline: SerializedPlanBaseline;
  readonly instrumentKind?: TradeInstrumentKind;
  readonly positionSide?: PositionSide;
  readonly multiplier?: 1 | 100;
  readonly optionContract?: OptionContractSpec | null;
  readonly selectionCriteria?: ObjectiveSelectionCriteria | null;
  readonly exerciseIntent?: ExerciseIntent;
  readonly planConditions?: readonly PlanConditionRecord[];
  readonly plannedLegs?: readonly PlannedLegRecord[];
  readonly structureCashflow?: StructureCashflow;
  readonly closeReasonId?: string;
  readonly closedAt?: string;
  readonly terminalDisposition?: string;
}

export interface PlanVersionFactRecord {
  readonly id: string;
  readonly kind: 'PlanVersion';
  readonly tradeId: string;
  readonly recordedSequence: number;
  readonly economicTime: string;
  readonly symbol: string;
  readonly plannedQuantity: SerializedRational;
  readonly intendedEntryPrice: SerializedRational;
  readonly stopPrice: SerializedRational;
  readonly targetPrice: SerializedRational;
  readonly thesis: string;
  readonly invalidation: string;
  readonly baseline: SerializedPlanBaseline;
  readonly instrumentKind?: TradeInstrumentKind;
  readonly positionSide?: PositionSide;
  readonly multiplier?: 1 | 100;
  readonly optionContract?: OptionContractSpec | null;
  readonly selectionCriteria?: ObjectiveSelectionCriteria | null;
  readonly exerciseIntent?: ExerciseIntent;
  readonly planConditions?: readonly PlanConditionRecord[];
  readonly plannedLegs?: readonly PlannedLegRecord[];
  readonly structureCashflow?: StructureCashflow;
  readonly recordedAt: string;
}

export type TradeFactRecord = PlanVersionFactRecord;

export interface JournalPromptDefinition {
  readonly promptId: string;
  readonly label: string;
  readonly kind: 'Text' | 'SingleSelect' | 'Scale';
  readonly required: boolean;
  readonly role?: 'Thesis' | 'Invalidation';
  readonly options?: readonly string[];
  readonly min?: number;
  readonly max?: number;
}

export interface EntryDefinitionRecord {
  readonly id: string;
  readonly entryTypeId: string;
  readonly label: string;
  readonly revision: number;
  readonly prompts: readonly JournalPromptDefinition[];
  readonly createdAt: string;
}

export type JournalObligationOrigin =
  | { readonly kind: 'PositionChange'; readonly factId: string }
  | { readonly kind: 'TradeClose'; readonly tradeId: string; readonly positionChangeId: string };

export type JournalEntryOrigin =
  | { readonly kind: 'Plan'; readonly factId: string }
  | { readonly kind: 'DailyReview'; readonly reviewDate: string }
  | JournalObligationOrigin;

export interface JournalEntryRecord {
  readonly id: string;
  readonly entryTypeId: string;
  readonly definitionId: string;
  readonly definitionRevision: number;
  readonly definitionSnapshot: EntryDefinitionRecord;
  readonly source: 'PlanConfirmation' | 'PositionChange' | 'DailyReview' | 'TradeClose';
  readonly anchor: { readonly kind: 'Trade'; readonly tradeId: string };
  readonly tradeId: string;
  readonly origin: JournalEntryOrigin;
  readonly obligationKey?: string;
  readonly settledDebtId?: string;
  readonly responses: Record<string, string | number | undefined>;
  readonly recordedAt: string;
}

export interface JournalMetaRecord {
  readonly key: 'singleton';
  readonly seedManifestVersion: number;
  readonly seededAt: string;
}

export interface WorkspaceMetaRecord {
  readonly key: 'singleton';
  readonly schemaVersion: number;
  readonly timeZone: string;
  readonly settingsRevision: number;
  readonly workspaceRevision: number;
  readonly initializedAt: string;
  readonly updatedAt: string;
}

export interface CatalogMetaRecord {
  readonly key: 'singleton';
  readonly catalogRevision: number;
  readonly seedManifestVersion: number;
  readonly seededAt: string;
}

export type PlannedLegIntent = 'PlannedLeg' | 'ExplicitlyUnplanned';

export interface PositionChangeRecord {
  readonly id: string;
  readonly tradeId: string;
  readonly recordedSequence: number;
  readonly economicTime: string;
  readonly executionIds: readonly string[];
  readonly recordedAt: string;
}

export interface ExecutionRecord {
  readonly id: string;
  readonly tradeId: string;
  readonly positionChangeId: string;
  readonly side: 'Buy' | 'Sell';
  readonly quantity: SerializedRational;
  readonly fillPrice: SerializedRational;
  readonly fee: SerializedRational;
  readonly plannedLegIntent: PlannedLegIntent;
  readonly plannedLegId?: string;
  readonly optionContract?: OptionContractSpec;
  readonly economicTime: string;
  readonly recordedSequence: number;
  readonly recordedAt: string;
}

export interface DeviationRecord {
  readonly id: string;
  readonly tradeId: string;
  readonly kind: 'PlannedLegTerms' | 'EntrySize' | 'UnplannedExposure' | 'StopDiscipline';
  readonly message: string;
  readonly plannedLegId?: string;
  readonly mismatchedFields?: readonly PlannedLegMismatchField[];
  readonly episodeFingerprint?: string;
  readonly startSessionDate?: string;
  readonly endSessionDate?: string;
  readonly sessionCount?: number;
  readonly maxOverrunDisplay?: string;
  readonly voided?: boolean;
  readonly recordedAt: string;
}

interface JournalDebtBase {
  readonly id: string;
  readonly tradeId: string;
  readonly entryTypeId: string;
  readonly definitionSnapshot: EntryDefinitionRecord;
  readonly status: 'Outstanding' | 'Settled' | 'Declined';
  readonly settledEntryId?: string;
  readonly declineId?: string;
  readonly createdAt: string;
  readonly resolvedAt?: string;
  readonly resolvedSessionDate?: string;
}

export type JournalDebtRecord =
  | (JournalDebtBase & {
      readonly source: 'PositionChange';
      readonly origin: { readonly kind: 'PositionChange'; readonly factId: string };
      readonly obligationKey?: string;
      readonly dueSessionDate?: string;
    })
  | (JournalDebtBase & {
      readonly source: 'TradeClose';
      readonly origin: {
        readonly kind: 'TradeClose';
        readonly tradeId: string;
        readonly positionChangeId: string;
      };
      readonly obligationKey: string;
      readonly dueSessionDate: string;
    });

export interface JournalDeclineRecord {
  readonly id: string;
  readonly tradeId: string;
  readonly entryTypeId: string;
  readonly source: 'PositionChange' | 'TradeClose';
  readonly origin: JournalObligationOrigin;
  readonly obligationKey?: string;
  readonly settledDebtId?: string;
  readonly reason?: string;
  readonly recordedAt: string;
}

export interface TradeAnalysisInputProjection {
  readonly tradeId: string;
  readonly factRevision: number;
  readonly lifecycleState: TradeLifecycleState;
  readonly openSharesDisplay: string;
  readonly executionCount: number;
  readonly updatedAt: string;
}

export interface MarketMetaRecord {
  readonly key: 'singleton';
  readonly snapshotId: number;
  readonly sessionPolicyRevision: string;
  readonly updatedAt: string;
}

export interface MarketMarkRecord {
  readonly id: string;
  readonly symbol: string;
  readonly sessionDate: string;
  readonly price: SerializedRational;
  readonly source: 'Manual' | 'Provider';
  readonly providerId?: 'marketdata_app';
  readonly intent: 'Initial' | 'Override' | 'Correction' | 'ProviderRefresh';
  readonly reason?: string;
  readonly observedAt?: string;
  readonly revision: number;
  readonly effective: boolean;
  readonly recordedAt: string;
}

export interface MarketBarRecord {
  readonly id: string;
  readonly symbol: string;
  readonly sessionDate: string;
  readonly open: SerializedRational;
  readonly high: SerializedRational;
  readonly low: SerializedRational;
  readonly close: SerializedRational;
  readonly volume?: number;
  readonly source: 'Provider';
  readonly providerId: 'marketdata_app';
  readonly observedAt?: string;
  readonly revision: number;
  readonly effective: boolean;
  readonly recordedAt: string;
}

export interface MarketProviderConfigRecord {
  readonly key: 'singleton';
  readonly providerId: 'marketdata_app' | null;
  readonly enabled: boolean;
  readonly revision: number;
  readonly updatedAt: string;
}

export interface MarketAcknowledgmentRecord {
  readonly id: string;
  readonly symbol: string;
  readonly sessionDate: string;
  readonly status: 'Active' | 'Withdrawn' | 'Superseded';
  readonly reason?: string;
  readonly recordedAt: string;
}
