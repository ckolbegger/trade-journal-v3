import type {
  DeviationRecord,
  JournalEntryRecord,
  PlannedLegIntent,
} from '../shared/domain-records';
import type { PlannedLegFulfillment } from '../trade-analysis/derive';

const PLANNED_LEG_INTENT_LABELS: Record<PlannedLegIntent, string> = {
  PlannedLeg: 'Planned Leg',
  ExplicitlyUnplanned: 'Explicitly Unplanned',
};

const FULFILLMENT_LABELS: Record<PlannedLegFulfillment, string> = {
  NotEntered: 'Not Entered',
  Unfilled: 'Unfilled',
  PartiallyFilled: 'Partially Filled',
  FilledAsPlanned: 'Filled as Planned',
  FilledWithDeviation: 'Filled with Deviation',
  UnplannedExposure: 'Unplanned Exposure',
  NotVerifiable: 'Not Verifiable',
};

const JOURNAL_ENTRY_SOURCE_LABELS: Record<JournalEntryRecord['source'], string> = {
  PlanConfirmation: 'Plan Confirmation',
  PositionChange: 'Position Change',
  DailyReview: 'Daily Review',
  TradeClose: 'Trade Close',
};

const DEVIATION_KIND_LABELS: Record<DeviationRecord['kind'], string> = {
  PlannedLegTerms: 'Planned Leg Terms',
  EntrySize: 'Entry Size',
  UnplannedExposure: 'Unplanned Exposure',
  StopDiscipline: 'Stop Discipline',
};

export function formatPlannedLegIntent(intent: PlannedLegIntent): string {
  return PLANNED_LEG_INTENT_LABELS[intent];
}

export function formatPlannedLegFulfillment(fulfillment: PlannedLegFulfillment): string {
  return FULFILLMENT_LABELS[fulfillment];
}

export function formatJournalEntrySource(source: JournalEntryRecord['source']): string {
  return JOURNAL_ENTRY_SOURCE_LABELS[source];
}

export function formatDeviationKind(kind: DeviationRecord['kind']): string {
  return DEVIATION_KIND_LABELS[kind];
}
