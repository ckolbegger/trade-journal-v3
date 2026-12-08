import { describe, expect, it } from 'vitest';
import {
  VERTICAL_CALL_DEBIT_STRATEGY_ID,
  VERTICAL_PUT_CREDIT_STRATEGY_ID,
} from '../../src/catalog/reference-catalog';
import { closeReviewObligationKey } from '../../src/journal/journal';
import { buildValidatedOptionContractSpec } from '../../src/shared/instrument';
import { snapshotAllStores } from '../helpers/store-snapshot';
import {
  createTestJournalHarness,
  type TestJournalHarness,
} from '../helpers/workspace-harness';

async function confirmSampleCallDebitSpread(h: TestJournalHarness, quantity = '2') {
  const res = await h.workflows.confirmPlan({
    accountId: h.accountId,
    strategyId: VERTICAL_CALL_DEBIT_STRATEGY_ID,
    symbol: 'AAPL',
    quantity,
    intendedEntryPrice: '3.00',
    expirationDate: '2026-12-18',
    lowerStrike: '100',
    higherStrike: '110',
    spreadStopPrice: '1.50',
    spreadTargetPrice: '7.00',
    underlyingStopPrice: '98.00',
    underlyingStopLossDollars: '300.00',
    underlyingTargetPrice: '115.00',
    economicTime: '2026-11-10T14:45:00.000Z',
    planReflection: {
      definitionId: h.planDefId,
      definitionRevision: h.planDefRev,
      thesis: 'Bullish breakout on AAPL',
      invalidation: 'Spread falls below $1.50 or AAPL below $98',
    },
  });
  if (res.status !== 'Confirmed') {
    throw new Error(`Expected Confirmed spread plan, got ${JSON.stringify(res)}`);
  }
  return res.postCommit;
}

describe('D11-05: TradeWorkflows Vertical Spreads (ConfirmPlan & Grouped RecordPositionChange)', () => {
  it('confirms a Vertical Call Debit spread persisting plannedLegs, structureCashflow, conditions, baseline, and 1 Plan Reflection', async () => {
    const h = await createTestJournalHarness('2026-11-10T15:00:00.000Z');
    const post = await confirmSampleCallDebitSpread(h, '2');

    expect(post.trade.instrumentKind).toBe('Option');
    expect(post.trade.structureCashflow).toBe('Debit');
    expect(post.trade.plannedLegs).toHaveLength(2);
    expect(post.trade.plannedLegs?.[0]).toMatchObject({
      id: 'leg-1',
      side: 'Long',
      instrument: 'Call',
    });
    expect(post.trade.plannedLegs?.[1]).toMatchObject({
      id: 'leg-2',
      side: 'Short',
      instrument: 'Call',
    });
    expect(post.trade.planConditions?.map((c) => c.target)).toContain('Spread');
    expect(post.trade.planConditions?.map((c) => c.target)).toContain('Underlying');
    expect(post.trade.baseline.originalPlannedRiskDisplay).toBe('$300.00');
    expect(post.planFact.plannedLegs).toHaveLength(2);
    expect(post.planFact.structureCashflow).toBe('Debit');
    expect(post.journalEntry.tradeId).toBe(post.trade.id);
  });

  it('confirms a Vertical Put Credit spread persisting Credit cashflow and finite width-capped risk', async () => {
    const h = await createTestJournalHarness('2026-11-10T15:00:00.000Z');
    const res = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: VERTICAL_PUT_CREDIT_STRATEGY_ID,
      symbol: 'AAPL',
      quantity: '2',
      intendedEntryPrice: '3.20',
      expirationDate: '2026-12-18',
      lowerStrike: '100',
      higherStrike: '110',
      spreadStopPrice: '6.20',
      spreadTargetPrice: '1.00',
      economicTime: '2026-11-10T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Support holds above 110',
        invalidation: 'Spread reaches $6.20',
      },
    });

    expect(res.status).toBe('Confirmed');
    if (res.status !== 'Confirmed') return;
    expect(res.postCommit.trade.structureCashflow).toBe('Credit');
    expect(res.postCommit.trade.plannedLegs?.[0]?.side).toBe('Long');
    expect(res.postCommit.trade.plannedLegs?.[1]?.side).toBe('Short');
    expect(res.postCommit.trade.baseline.originalPlannedRiskDisplay).toBe('$600.00');
    expect(res.postCommit.trade.baseline.originalPlannedRewardDisplay).toBe('$440.00');
  });

  it.each([
    {
      label: 'inverted strikes',
      overrides: { lowerStrike: '110', higherStrike: '100' },
      expectedField: 'higherStrike',
    },
    {
      label: 'entry >= width',
      overrides: { intendedEntryPrice: '10.00' },
      expectedField: 'intendedEntryPrice',
    },
    {
      label: 'ObjectiveCriteria mode disallowed (OV-10)',
      overrides: { contractMode: 'ObjectiveCriteria' as const },
      expectedField: 'expirationDate',
    },
  ])(
    'rejects invalid spread plan ($label) with exact field error and zero store mutation',
    async ({ overrides, expectedField }) => {
      const h = await createTestJournalHarness('2026-11-10T15:00:00.000Z');
      const before = await snapshotAllStores(h.persistence);

      const res = await h.workflows.confirmPlan({
        accountId: h.accountId,
        strategyId: VERTICAL_CALL_DEBIT_STRATEGY_ID,
        symbol: 'AAPL',
        quantity: '2',
        intendedEntryPrice: '3.00',
        expirationDate: '2026-12-18',
        lowerStrike: '100',
        higherStrike: '110',
        spreadStopPrice: '1.50',
        spreadTargetPrice: '7.00',
        economicTime: '2026-11-10T14:45:00.000Z',
        planReflection: {
          definitionId: h.planDefId,
          definitionRevision: h.planDefRev,
          thesis: 'Invalid test',
          invalidation: 'None',
        },
        ...overrides,
      });

      expect(res.status).toBe('Rejected');
      if (res.status !== 'Rejected') return;
      expect(res.errors.some((e) => e.field === expectedField)).toBe(true);
      expect(await snapshotAllStores(h.persistence)).toEqual(before);
    },
  );

  it('records a grouped 2-leg entry (Buy + Sell) under ONE PositionChange with ONE reflection (AC-POS-002)', async () => {
    const h = await createTestJournalHarness('2026-11-10T15:00:00.000Z');
    const confirmed = await confirmSampleCallDebitSpread(h, '2');
    const c100 = confirmed.trade.plannedLegs![0]!.optionContract!;
    const c110 = confirmed.trade.plannedLegs![1]!.optionContract!;

    const opened = await h.workflows.recordPositionChange({
      tradeId: confirmed.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-10T15:15:00.000Z',
      executions: [
        {
          plannedLegId: 'leg-1',
          side: 'Buy',
          quantity: '2',
          fillPrice: '5.00',
          fee: '1.30',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c100,
        },
        {
          plannedLegId: 'leg-2',
          side: 'Sell',
          quantity: '2',
          fillPrice: '2.00',
          fee: '1.30',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c110,
        },
      ],
      reflection: {
        kind: 'Complete',
        definitionId: h.pcDefId,
        definitionRevision: h.pcDefRev,
        decisionMode: 'As Planned',
        primaryEmotion: 'Calm',
        decisionConfidence: 4,
        note: 'Filled both legs at $3.00 net debit.',
      },
    });

    expect(opened.status).toBe('Recorded');
    if (opened.status !== 'Recorded') return;
    expect(opened.postCommit.trade.lifecycleState).toBe('Open');
    expect(opened.postCommit.positionChange.executionIds).toHaveLength(2);
    expect(opened.postCommit.executions.map((e) => e.plannedLegId)).toEqual(['leg-1', 'leg-2']);
    expect(opened.postCommit.journalOutcome.kind).toBe('Entry');
    expect(opened.postCommit.derived.matchedSpreadQuantity).toEqual({ num: 2n, den: 1n });
    expect(opened.postCommit.derived.fulfillment).toBe('FilledAsPlanned');

    const bundle = await h.persistence.runReadTransaction(
      ['position_changes', 'journal_entries'],
      async (tx) => ({
        pcs: await tx.getAllByIndex('position_changes', 'by_trade', confirmed.trade.id),
        entries: await tx.getAllByIndex('journal_entries', 'by_trade', confirmed.trade.id),
      }),
    );
    expect(bundle.pcs).toHaveLength(1);
    expect(bundle.entries.filter((e) => e.origin.kind === 'PositionChange')).toHaveLength(1);
  });

  it('supports incremental scale-in (PartiallyFilled -> FilledAsPlanned) and asymmetric legging out to Closed with Close Review Debt', async () => {
    const h = await createTestJournalHarness('2026-11-10T15:00:00.000Z');
    const confirmed = await confirmSampleCallDebitSpread(h, '2');
    const c100 = confirmed.trade.plannedLegs![0]!.optionContract!;
    const c110 = confirmed.trade.plannedLegs![1]!.optionContract!;

    const pc1 = await h.workflows.recordPositionChange({
      tradeId: confirmed.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-10T15:15:00.000Z',
      executions: [
        {
          plannedLegId: 'leg-1',
          side: 'Buy',
          quantity: '1',
          fillPrice: '5.00',
          fee: '0.65',
          plannedLegIntent: 'PlannedLeg',
        },
        {
          plannedLegId: 'leg-2',
          side: 'Sell',
          quantity: '1',
          fillPrice: '2.00',
          fee: '0.65',
          plannedLegIntent: 'PlannedLeg',
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(pc1.status).toBe('Recorded');
    if (pc1.status !== 'Recorded') return;
    expect(pc1.postCommit.derived.fulfillment).toBe('PartiallyFilled');

    const pc2 = await h.workflows.recordPositionChange({
      tradeId: confirmed.trade.id,
      expectedFactRevision: pc1.postCommit.trade.factRevision,
      economicTime: '2026-11-11T15:15:00.000Z',
      executions: [
        {
          plannedLegId: 'leg-1',
          side: 'Buy',
          quantity: '1',
          fillPrice: '5.10',
          fee: '0.65',
          plannedLegIntent: 'PlannedLeg',
        },
        {
          plannedLegId: 'leg-2',
          side: 'Sell',
          quantity: '1',
          fillPrice: '2.10',
          fee: '0.65',
          plannedLegIntent: 'PlannedLeg',
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(pc2.status).toBe('Recorded');
    if (pc2.status !== 'Recorded') return;
    expect(pc2.postCommit.derived.fulfillment).toBe('FilledAsPlanned');

    // Leg out by buying back all 2 short legs while keeping long legs open
    const legOutShort = await h.workflows.recordPositionChange({
      tradeId: confirmed.trade.id,
      expectedFactRevision: pc2.postCommit.trade.factRevision,
      economicTime: '2026-11-13T15:15:00.000Z',
      executions: [
        {
          plannedLegId: 'leg-2',
          side: 'Buy',
          quantity: '2',
          fillPrice: '1.00',
          fee: '1.30',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c110,
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(legOutShort.status).toBe('Recorded');
    if (legOutShort.status !== 'Recorded') return;
    expect(legOutShort.postCommit.trade.lifecycleState).toBe('Open');
    expect(legOutShort.postCommit.derived.matchedSpreadQuantity).toEqual({ num: 0n, den: 1n });
    expect(legOutShort.postCommit.derived.excessLeg?.optionContract.occKey).toBe(c100.occKey);
    expect(legOutShort.postCommit.closeReviewDebt).toBeUndefined();

    // Final close of remaining long leg -> Closed + Close Review Debt
    const finalClose = await h.workflows.recordPositionChange({
      tradeId: confirmed.trade.id,
      expectedFactRevision: legOutShort.postCommit.trade.factRevision,
      economicTime: '2026-11-16T15:15:00.000Z',
      executions: [
        {
          plannedLegId: 'leg-1',
          side: 'Sell',
          quantity: '2',
          fillPrice: '7.50',
          fee: '1.30',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c100,
        },
      ],
      closeReasonId: h.closeReasonIds.targetReached,
      reflection: { kind: 'Defer' },
    });
    expect(finalClose.status).toBe('Recorded');
    if (finalClose.status !== 'Recorded') return;
    expect(finalClose.postCommit.trade.lifecycleState).toBe('Closed');
    expect(finalClose.postCommit.closeReviewDebt?.obligationKey).toBe(
      closeReviewObligationKey(confirmed.trade.id),
    );
  });

  it('rejects $0.00 closing fill before expiration with zero store mutation, then accepts $0.00 settlement on expiration date', async () => {
    const h = await createTestJournalHarness('2026-12-18T15:00:00.000Z');
    const confirmed = await confirmSampleCallDebitSpread(h, '1');
    const c100 = confirmed.trade.plannedLegs![0]!.optionContract!;
    const c110 = confirmed.trade.plannedLegs![1]!.optionContract!;

    const opened = await h.workflows.recordPositionChange({
      tradeId: confirmed.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-10T15:15:00.000Z',
      executions: [
        {
          plannedLegId: 'leg-1',
          side: 'Buy',
          quantity: '1',
          fillPrice: '5.00',
          fee: '0.65',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c100,
        },
        {
          plannedLegId: 'leg-2',
          side: 'Sell',
          quantity: '1',
          fillPrice: '2.00',
          fee: '0.65',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c110,
        },
      ],
      reflection: { kind: 'Defer' },
    });
    if (opened.status !== 'Recorded') throw new Error('open failed');

    const beforeInvalid = await snapshotAllStores(h.persistence);
    const earlyZero = await h.workflows.recordPositionChange({
      tradeId: confirmed.trade.id,
      expectedFactRevision: 2,
      economicTime: '2026-12-10T15:15:00.000Z',
      executions: [
        {
          plannedLegId: 'leg-2',
          side: 'Buy',
          quantity: '1',
          fillPrice: '0.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c110,
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(earlyZero.status).toBe('Rejected');
    if (earlyZero.status !== 'Rejected') return;
    expect(earlyZero.errors.some((e) => e.field === 'executions[0].fillPrice')).toBe(true);
    expect(await snapshotAllStores(h.persistence)).toEqual(beforeInvalid);

    const expZero = await h.workflows.recordPositionChange({
      tradeId: confirmed.trade.id,
      expectedFactRevision: 2,
      economicTime: '2026-12-18T21:00:00.000Z',
      executions: [
        {
          plannedLegId: 'leg-1',
          side: 'Sell',
          quantity: '1',
          fillPrice: '4.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c100,
        },
        {
          plannedLegId: 'leg-2',
          side: 'Buy',
          quantity: '1',
          fillPrice: '0.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c110,
        },
      ],
      closeReasonId: h.closeReasonIds.targetReached,
      reflection: { kind: 'Defer' },
    });
    expect(expZero.status).toBe('Recorded');
    if (expZero.status !== 'Recorded') return;
    expect(expZero.postCommit.derived.optionDispositionTiming.status).toBe('SettledAtExpiration');
  });

  async function setupPartiallyOpenedSpread(h: TestJournalHarness) {
    const confirmed = await confirmSampleCallDebitSpread(h, '2');
    const c100 = confirmed.trade.plannedLegs![0]!.optionContract!;
    const c110 = confirmed.trade.plannedLegs![1]!.optionContract!;
    const opened = await h.workflows.recordPositionChange({
      tradeId: confirmed.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-10T15:15:00.000Z',
      executions: [
        {
          plannedLegId: 'leg-1',
          side: 'Buy',
          quantity: '2',
          fillPrice: '5.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c100,
        },
        {
          plannedLegId: 'leg-2',
          side: 'Sell',
          quantity: '1',
          fillPrice: '2.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c110,
        },
      ],
      reflection: { kind: 'Defer' },
    });
    if (opened.status !== 'Recorded') throw new Error('open failed');
    return { trade: confirmed.trade, c100, c110 };
  }

  it('rejects overselling a single spread leg with exact field error and zero store mutation', async () => {
    const h = await createTestJournalHarness('2026-11-10T15:00:00.000Z');
    const { trade, c110 } = await setupPartiallyOpenedSpread(h);
    const snapshot = await snapshotAllStores(h.persistence);

    const res = await h.workflows.recordPositionChange({
      tradeId: trade.id,
      expectedFactRevision: 2,
      economicTime: '2026-11-11T15:15:00.000Z',
      executions: [
        {
          plannedLegId: 'leg-2',
          side: 'Buy',
          quantity: '2',
          fillPrice: '1.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c110,
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(res.status).toBe('Rejected');
    if (res.status !== 'Rejected') return;
    expect(res.errors.some((e) => e.field === 'executions')).toBe(true);
    expect(await snapshotAllStores(h.persistence)).toEqual(snapshot);
  });

  it('rejects unknown plannedLegId with exact field error and zero store mutation', async () => {
    const h = await createTestJournalHarness('2026-11-10T15:00:00.000Z');
    const { trade, c110 } = await setupPartiallyOpenedSpread(h);
    const snapshot = await snapshotAllStores(h.persistence);

    const res = await h.workflows.recordPositionChange({
      tradeId: trade.id,
      expectedFactRevision: 2,
      economicTime: '2026-11-11T15:15:00.000Z',
      executions: [
        {
          plannedLegId: 'leg-99',
          side: 'Sell',
          quantity: '1',
          fillPrice: '2.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c110,
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(res.status).toBe('Rejected');
    if (res.status !== 'Rejected') return;
    expect(res.errors.some((e) => e.field === 'executions[0].plannedLegId')).toBe(true);
    expect(await snapshotAllStores(h.persistence)).toEqual(snapshot);
  });

  it('rejects wrong underlying symbol on spread fill with exact field error and zero store mutation', async () => {
    const h = await createTestJournalHarness('2026-11-10T15:00:00.000Z');
    const { trade } = await setupPartiallyOpenedSpread(h);
    const snapshot = await snapshotAllStores(h.persistence);
    const wrongSymRes = buildValidatedOptionContractSpec({
      underlyingSymbol: 'MSFT',
      expirationDate: '2026-12-18',
      strike: '110',
      right: 'Call',
    });
    if (!wrongSymRes.ok) throw new Error('contract build failed');

    const res = await h.workflows.recordPositionChange({
      tradeId: trade.id,
      expectedFactRevision: 2,
      economicTime: '2026-11-11T15:15:00.000Z',
      executions: [
        {
          plannedLegId: 'leg-2',
          side: 'Sell',
          quantity: '1',
          fillPrice: '2.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: wrongSymRes.spec,
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(res.status).toBe('Rejected');
    if (res.status !== 'Rejected') return;
    expect(res.errors.some((e) => e.field === 'executions[0].optionContract')).toBe(true);
    expect(await snapshotAllStores(h.persistence)).toEqual(snapshot);
  });

  it('returns Conflict on stale expectedFactRevision with zero store mutation', async () => {
    const h = await createTestJournalHarness('2026-11-10T15:00:00.000Z');
    const { trade, c110 } = await setupPartiallyOpenedSpread(h);
    const snapshot = await snapshotAllStores(h.persistence);

    const res = await h.workflows.recordPositionChange({
      tradeId: trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-11T15:15:00.000Z',
      executions: [
        {
          plannedLegId: 'leg-2',
          side: 'Sell',
          quantity: '1',
          fillPrice: '2.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c110,
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(res.status).toBe('Conflict');
    expect(await snapshotAllStores(h.persistence)).toEqual(snapshot);
  });

  it('returns RuntimeNotWritable when persistence is read-only with zero store mutation', async () => {
    const h = await createTestJournalHarness('2026-11-10T15:00:00.000Z');
    const { trade, c110 } = await setupPartiallyOpenedSpread(h);
    const snapshot = await snapshotAllStores(h.persistence);

    h.setWritable(false);
    const res = await h.workflows.recordPositionChange({
      tradeId: trade.id,
      expectedFactRevision: 2,
      economicTime: '2026-11-11T15:15:00.000Z',
      executions: [
        {
          plannedLegId: 'leg-2',
          side: 'Sell',
          quantity: '1',
          fillPrice: '2.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c110,
        },
      ],
      reflection: { kind: 'Defer' },
    });
    h.setWritable(true);
    expect(res.status).toBe('RuntimeNotWritable');
    expect(await snapshotAllStores(h.persistence)).toEqual(snapshot);
  });

  it('persists PlannedLegTerms deviation with plannedLegId and sorted mismatchedFields in deviations store', async () => {
    const h = await createTestJournalHarness('2026-11-10T15:00:00.000Z');
    const confirmed = await confirmSampleCallDebitSpread(h, '2');
    const c110 = confirmed.trade.plannedLegs![1]!.optionContract!;
    const devContractRes = buildValidatedOptionContractSpec({
      underlyingSymbol: 'AAPL',
      expirationDate: '2026-12-24',
      strike: '105',
      right: 'Call',
    });
    if (!devContractRes.ok) throw new Error('contract build failed');

    const opened = await h.workflows.recordPositionChange({
      tradeId: confirmed.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-10T15:15:00.000Z',
      executions: [
        {
          plannedLegId: 'leg-1',
          side: 'Buy',
          quantity: '2',
          fillPrice: '4.50',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: devContractRes.spec,
        },
        {
          plannedLegId: 'leg-2',
          side: 'Sell',
          quantity: '2',
          fillPrice: '2.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c110,
        },
      ],
      reflection: { kind: 'Defer' },
    });

    expect(opened.status).toBe('Recorded');
    if (opened.status !== 'Recorded') return;
    const devs = await h.persistence.runReadTransaction(['deviations'], (tx) =>
      tx.getAllByIndex('deviations', 'by_trade', confirmed.trade.id),
    );
    expect(devs).toHaveLength(1);
    expect(devs[0]).toMatchObject({
      kind: 'PlannedLegTerms',
      plannedLegId: 'leg-1',
      mismatchedFields: ['expirationDate', 'strike'],
    });
  });

  it('trims whitespace on plannedLegId before persisting ExecutionRecord and deriving fulfillment', async () => {
    const h = await createTestJournalHarness('2026-11-10T15:00:00.000Z');
    const confirmed = await confirmSampleCallDebitSpread(h, '2');
    const c100 = confirmed.trade.plannedLegs![0]!.optionContract!;

    const opened = await h.workflows.recordPositionChange({
      tradeId: confirmed.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-10T15:15:00.000Z',
      executions: [
        {
          plannedLegId: ' leg-1 ',
          side: 'Buy',
          quantity: '2',
          fillPrice: '5.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c100,
        },
      ],
      reflection: { kind: 'Defer' },
    });

    expect(opened.status).toBe('Recorded');
    if (opened.status !== 'Recorded') return;
    expect(opened.postCommit.executions[0]?.plannedLegId).toBe('leg-1');
    expect(opened.postCommit.derived.plannedLegFulfillment[0]?.status).toBe('FilledAsPlanned');
  });
});
