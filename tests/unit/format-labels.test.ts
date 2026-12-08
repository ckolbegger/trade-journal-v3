import { describe, expect, it } from 'vitest';
import {
  formatDeviationKind,
  formatJournalEntrySource,
  formatPlannedLegFulfillment,
  formatPlannedLegIntent,
} from '../../src/ui/format-labels';

describe('W3-06 format-labels', () => {
  it('humanizes every PlannedLegIntent value', () => {
    expect(formatPlannedLegIntent('PlannedLeg')).toBe('Planned Leg');
    expect(formatPlannedLegIntent('ExplicitlyUnplanned')).toBe('Explicitly Unplanned');
  });

  it('humanizes every PlannedLegFulfillment value', () => {
    expect(formatPlannedLegFulfillment('NotEntered')).toBe('Not Entered');
    expect(formatPlannedLegFulfillment('Unfilled')).toBe('Unfilled');
    expect(formatPlannedLegFulfillment('PartiallyFilled')).toBe('Partially Filled');
    expect(formatPlannedLegFulfillment('FilledAsPlanned')).toBe('Filled as Planned');
    expect(formatPlannedLegFulfillment('FilledWithDeviation')).toBe('Filled with Deviation');
    expect(formatPlannedLegFulfillment('UnplannedExposure')).toBe('Unplanned Exposure');
    expect(formatPlannedLegFulfillment('NotVerifiable')).toBe('Not Verifiable');
  });

  it('humanizes every JournalEntrySource value', () => {
    expect(formatJournalEntrySource('PlanConfirmation')).toBe('Plan Confirmation');
    expect(formatJournalEntrySource('PositionChange')).toBe('Position Change');
    expect(formatJournalEntrySource('DailyReview')).toBe('Daily Review');
    expect(formatJournalEntrySource('TradeClose')).toBe('Trade Close');
  });

  it('humanizes every DeviationKind value', () => {
    expect(formatDeviationKind('PlannedLegTerms')).toBe('Planned Leg Terms');
    expect(formatDeviationKind('EntrySize')).toBe('Entry Size');
    expect(formatDeviationKind('UnplannedExposure')).toBe('Unplanned Exposure');
    expect(formatDeviationKind('StopDiscipline')).toBe('Stop Discipline');
  });
});
