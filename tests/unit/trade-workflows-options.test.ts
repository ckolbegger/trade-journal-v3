import { describe, expect, it, vi } from 'vitest';
import {
  CASH_SECURED_PUT_STRATEGY_ID,
  LONG_CALL_STRATEGY_ID,
} from '../../src/catalog/reference-catalog';
import { buildCloseReviewDefinitionV1, closeReviewObligationKey } from '../../src/journal/journal';
import { fromDecimalString, fromInteger } from '../../src/shared/exact-number';
import { makeTradeRow, ser } from '../helpers/builders';
import { snapshotAllStores } from '../helpers/store-snapshot';
import { createTestJournalHarness } from '../helpers/workspace-harness';

describe('TradeWorkflows single-leg options (D9)', () => {
  it('confirms Long Call, executes partial/final Sell to close, and creates Close Review Debt on Terminal Close', async () => {
    const h = await createTestJournalHarness('2026-11-04T15:00:00.000Z');

    const confirmed = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'NVDA',
      quantity: '2',
      intendedEntryPrice: '7.35',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: '150',
      exerciseIntent: 'NotAuthorizedInAdvance',
      optionStopPrice: '3.70',
      underlyingStopPrice: '140.00',
      optionTargetPrice: '14.80',
      underlyingTargetPrice: '175.00',
      economicTime: '2026-11-04T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Breakout over 150',
        invalidation: 'Below 140 or option $3.70',
      },
    });
    expect(confirmed.status).toBe('Confirmed');
    if (confirmed.status !== 'Confirmed') return;
    const trade = confirmed.postCommit.trade;
    expect(trade.instrumentKind).toBe('Option');
    expect(trade.optionContract?.occKey).toBe('NVDA261218C00150000');
    expect(trade.baseline.originalPlannedRisk).toEqual({ num: '730', den: '1' });

    const opened = await h.workflows.recordPositionChange({
      tradeId: trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-04T15:20:00.000Z',
      executions: [
        {
          side: 'Buy',
          quantity: '2',
          fillPrice: '7.35',
          fee: '1.30',
          plannedLegIntent: 'PlannedLeg',
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(opened.status).toBe('Recorded');
    if (opened.status !== 'Recorded') return;
    expect(opened.postCommit.trade.lifecycleState).toBe('Open');

    const partial = await h.workflows.recordPositionChange({
      tradeId: trade.id,
      expectedFactRevision: 2,
      economicTime: '2026-11-11T15:05:00.000Z',
      executions: [
        {
          side: 'Sell',
          quantity: '1',
          fillPrice: '10.40',
          fee: '0.65',
          plannedLegIntent: 'PlannedLeg',
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(partial.status).toBe('Recorded');
    if (partial.status !== 'Recorded') return;
    expect(partial.postCommit.trade.lifecycleState).toBe('Open');
    expect(partial.postCommit.derived.openShares).toEqual(fromInteger(1));
    // (10.40 - 7.35) * 1 * 100 - 0.65 (pro-rata opening) - 0.65 = $303.70
    expect(partial.postCommit.derived.realizedPnl).toEqual(fromDecimalString('303.70'));
    expect(partial.postCommit.closeReviewDebt).toBeUndefined();

    const closed = await h.workflows.recordPositionChange({
      tradeId: trade.id,
      expectedFactRevision: 3,
      economicTime: '2026-11-13T15:05:00.000Z',
      executions: [
        {
          side: 'Sell',
          quantity: '1',
          fillPrice: '12.40',
          fee: '0.65',
          plannedLegIntent: 'PlannedLeg',
        },
      ],
      closeReasonId: h.closeReasonIds.targetReached,
      reflection: { kind: 'Defer' },
    });
    expect(closed.status).toBe('Recorded');
    if (closed.status !== 'Recorded') return;
    expect(closed.postCommit.trade.lifecycleState).toBe('Closed');
    expect(closed.postCommit.trade.terminalDisposition).toBe('Closed via sale of 2 contracts');
    // $303.70 + ((12.40 - 7.35) * 1 * 100 - 0.65 - 0.65) = $807.40
    expect(closed.postCommit.derived.realizedPnl).toEqual(fromDecimalString('807.40'));
    expect(closed.postCommit.closeReviewDebt?.dueSessionDate).toBe('2026-11-16');
  });

  it('supports Cash-Secured Put Sell-to-open and Buy-to-close while rejecting Buy-to-open with zero store mutation', async () => {
    const h = await createTestJournalHarness('2026-11-02T15:00:00.000Z');
    const confirmed = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: CASH_SECURED_PUT_STRATEGY_ID,
      symbol: 'DALE',
      quantity: '6',
      intendedEntryPrice: '0.94',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '57.50',
      underlyingStopPrice: '54.00',
      optionTargetPrice: '0.20',
      economicTime: '2026-11-02T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Support holds above 57.50',
        invalidation: 'Below 54',
      },
    });
    if (confirmed.status !== 'Confirmed') throw new Error('expected Confirmed');
    const tradeId = confirmed.postCommit.trade.id;

    // Opening a CSP with Buy (wrong side) must fail atomically with zero writes
    const beforeReject = await snapshotAllStores(h.persistence);
    const wrongOpenSide = await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 1,
      economicTime: '2026-11-02T15:00:00.000Z',
      executions: [
        { side: 'Buy', quantity: '6', fillPrice: '0.94', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(wrongOpenSide.status).toBe('Rejected');
    if (wrongOpenSide.status === 'Rejected') {
      expect(wrongOpenSide.errors[0]?.field).toBe('executions');
      expect(wrongOpenSide.errors[0]?.message).toContain('Cash-Secured Put');
    }
    expect(await snapshotAllStores(h.persistence)).toEqual(beforeReject);

    const openOk = await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 1,
      economicTime: '2026-11-02T15:00:00.000Z',
      executions: [
        { side: 'Sell', quantity: '6', fillPrice: '0.94', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(openOk.status).toBe('Recorded');

    // 2026-11-06T01:30:00Z is Thu 2026-11-05 20:30 EST in America/New_York (UTC date is Fri Nov 6),
    // so next NYSE trading session from Nov 5 is Fri 2026-11-06 rather than Mon 2026-11-09.
    const closeOk = await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 2,
      economicTime: '2026-11-06T01:30:00.000Z',
      executions: [
        { side: 'Buy', quantity: '6', fillPrice: '0.20', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      closeReasonId: h.closeReasonIds.targetReached,
      reflection: { kind: 'Defer' },
    });
    expect(closeOk.status).toBe('Recorded');
    if (closeOk.status === 'Recorded') {
      expect(closeOk.postCommit.trade.closedAt).toBe('2026-11-06T01:30:00.000Z');
      expect(closeOk.postCommit.trade.terminalDisposition).toBe(
        'Closed via buy-back of 6 contracts',
      );
      expect(closeOk.postCommit.derived.realizedPnl).toEqual(fromInteger(444));
      expect(closeOk.postCommit.closeReviewDebt?.dueSessionDate).toBe('2026-11-06');
    }
  });

  async function seedLegacyObjectiveCallPlan(
    h: Awaited<ReturnType<typeof createTestJournalHarness>>,
    qty = '2',
  ) {
    const tradeId = `trd-legacy-obj-${qty}`;
    const ts = '2026-11-04T14:45:00.000Z';
    const trade = makeTradeRow({
      id: tradeId,
      accountId: h.accountId,
      institutionId: h.institutionId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'NVDA',
      lifecycleState: 'Planned',
      factRevision: 1,
      createdAt: ts,
      updatedAt: ts,
      instrumentKind: 'Option',
      positionSide: 'Long',
      multiplier: 100,
      optionContract: null,
      selectionCriteria: { expirationRule: '30-45 DTE monthly', strikeRule: 'First OTM strike' },
      plannedQuantity: ser(qty),
      intendedEntryPrice: ser('5.00'),
      stopPrice: ser('2.50'),
      targetPrice: ser('10.00'),
    });
    const planFact = {
      id: `fact-legacy-${qty}`,
      kind: 'PlanVersion' as const,
      tradeId,
      recordedSequence: 1,
      economicTime: ts,
      symbol: 'NVDA',
      plannedQuantity: trade.plannedQuantity,
      intendedEntryPrice: trade.intendedEntryPrice,
      stopPrice: trade.stopPrice,
      targetPrice: trade.targetPrice,
      thesis: 'Momentum breakout',
      invalidation: 'Half premium lost',
      baseline: trade.baseline,
      instrumentKind: 'Option' as const,
      positionSide: 'Long' as const,
      multiplier: 100 as const,
      optionContract: null,
      selectionCriteria: trade.selectionCriteria ?? null,
      recordedAt: ts,
    };
    await h.persistence.runWriteTransaction(
      ['trades', 'trade_facts', 'proj_trade_analysis_input'],
      (tx) => {
        h.tradeRecord.stagePlanConfirmationInTx(tx, {
          trade,
          planFact,
          nowIso: ts,
        });
      },
    );
    return tradeId;
  }

  it('rejects ObjectiveCriteria on new single-leg option confirmPlan (OV-10) with zero DB mutation', async () => {
    const h = await createTestJournalHarness('2026-11-04T15:00:00.000Z');
    const before = await snapshotAllStores(h.persistence);
    const objPlan = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'NVDA',
      quantity: '2',
      intendedEntryPrice: '5.00',
      contractMode: 'ObjectiveCriteria',
      expirationRule: '30-45 DTE monthly',
      strikeRule: 'First OTM strike',
      optionStopPrice: '2.50',
      optionTargetPrice: '10.00',
      economicTime: '2026-11-04T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Momentum breakout',
        invalidation: 'Half premium lost',
      },
    });
    expect(objPlan.status).toBe('Rejected');
    if (objPlan.status !== 'Rejected') return;
    expect(objPlan.errors.some((e) => e.field === 'contractMode')).toBe(true);
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
  });

  async function openMismatched155Call(h: Awaited<ReturnType<typeof createTestJournalHarness>>) {
    const confirmed = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'NVDA',
      quantity: '1',
      intendedEntryPrice: '7.00',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: '150',
      optionStopPrice: '3.50',
      optionTargetPrice: '14.00',
      economicTime: '2026-11-04T14:50:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Test held contract',
        invalidation: '50% stop',
      },
    });
    if (confirmed.status !== 'Confirmed') throw new Error('expected Confirmed');

    const opened = await h.workflows.recordPositionChange({
      tradeId: confirmed.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-04T15:05:00.000Z',
      executions: [
        {
          side: 'Buy',
          quantity: '1',
          fillPrice: '6.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: {
            underlyingSymbol: 'NVDA',
            expirationDate: '2026-12-18',
            strike: { num: '155', den: '1' },
            right: 'Call',
            multiplier: 100,
            occKey: 'NVDA261218C00155000',
          },
        },
      ],
      reflection: { kind: 'Defer' },
    });
    if (opened.status !== 'Recorded') throw new Error('expected Recorded');
    return { tradeId: confirmed.postCommit.trade.id, opened };
  }

  it('rejects missing optionContract on opening ObjectiveCriteria execution with zero DB mutation', async () => {
    const h = await createTestJournalHarness('2026-11-04T15:00:00.000Z');
    const tradeId = await seedLegacyObjectiveCallPlan(h, '2');

    const beforeMiss = await snapshotAllStores(h.persistence);
    const missingContract = await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 1,
      economicTime: '2026-11-04T15:00:00.000Z',
      executions: [
        { side: 'Buy', quantity: '2', fillPrice: '5.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(missingContract.status).toBe('Rejected');
    if (missingContract.status === 'Rejected') {
      expect(missingContract.errors[0]?.field).toBe('executions[0].optionContract');
    }
    expect(await snapshotAllStores(h.persistence)).toEqual(beforeMiss);
  });

  it('resolves ObjectiveCriteria optionContract cleanly when valid opening contract is supplied', async () => {
    const h = await createTestJournalHarness('2026-11-04T15:00:00.000Z');
    const tradeId = await seedLegacyObjectiveCallPlan(h, '2');

    const resolvedOk = await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 1,
      economicTime: '2026-11-04T15:00:00.000Z',
      executions: [
        {
          side: 'Buy',
          quantity: '2',
          fillPrice: '5.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: {
            underlyingSymbol: 'NVDA',
            expirationDate: '2026-12-18',
            strike: { num: '155', den: '1' },
            right: 'Call',
            multiplier: 100,
            occKey: 'NVDA261218C00155000',
          },
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(resolvedOk.status).toBe('Recorded');
    if (resolvedOk.status === 'Recorded') {
      expect(resolvedOk.postCommit.derived.activeOptionContract?.occKey).toBe(
        'NVDA261218C00155000',
      );
      expect(resolvedOk.postCommit.derived.deviations).toEqual([]);
    }
  });

  it('records PlannedLegTerms deviation when Exact Option plan is filled on a different strike', async () => {
    const h = await createTestJournalHarness('2026-11-04T15:00:00.000Z');
    const { opened } = await openMismatched155Call(h);
    expect(opened.postCommit.derived.deviations.some((d) => d.kind === 'PlannedLegTerms')).toBe(
      true,
    );
  });

  it('allows $0.00 expired worthless disposal fill on Option while rejecting $0.00 opening fill with zero store mutation', async () => {
    const h = await createTestJournalHarness('2026-11-04T15:00:00.000Z');
    const confirmed = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'CORV',
      quantity: '2',
      intendedEntryPrice: '2.50',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '80',
      optionStopPrice: '1.20',
      optionTargetPrice: '5.50',
      economicTime: '2026-11-04T14:50:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Test expiry settlement',
        invalidation: 'Stop hit',
      },
    });
    if (confirmed.status !== 'Confirmed') throw new Error('expected Confirmed');
    const beforeZeroOpen = await snapshotAllStores(h.persistence);
    const badOpen = await h.workflows.recordPositionChange({
      tradeId: confirmed.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-04T15:00:00.000Z',
      executions: [{ side: 'Buy', quantity: '2', fillPrice: '0.00', fee: '0', plannedLegIntent: 'PlannedLeg' }],
      reflection: { kind: 'Defer' },
    });
    expect(badOpen.status).toBe('Rejected');
    if (badOpen.status === 'Rejected') {
      expect(badOpen.errors[0]?.field).toBe('executions[0].fillPrice');
    }
    expect(await snapshotAllStores(h.persistence)).toEqual(beforeZeroOpen);

    const opened = await h.workflows.recordPositionChange({
      tradeId: confirmed.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-04T15:05:00.000Z',
      executions: [{ side: 'Buy', quantity: '2', fillPrice: '2.50', fee: '0', plannedLegIntent: 'PlannedLeg' }],
      reflection: { kind: 'Defer' },
    });
    if (opened.status !== 'Recorded') throw new Error('expected open');

    const closedZero = await h.workflows.recordPositionChange({
      tradeId: confirmed.postCommit.trade.id,
      expectedFactRevision: 2,
      economicTime: '2026-11-23T15:00:00.000Z',
      executions: [{ side: 'Sell', quantity: '2', fillPrice: '0.00', fee: '0', plannedLegIntent: 'PlannedLeg' }],
      closeReasonId: h.closeReasonIds.timeBasedExit,
      reflection: { kind: 'Defer' },
    });
    expect(closedZero.status).toBe('Recorded');
    if (closedZero.status === 'Recorded') {
      expect(closedZero.postCommit.trade.lifecycleState).toBe('Closed');
      expect(closedZero.postCommit.derived.realizedPnl).toEqual(fromInteger(-500));
    }
  });

  it('adopts held fill contract (155C) over planned 150C on opening execution', async () => {
    const h = await createTestJournalHarness('2026-11-04T15:00:00.000Z');
    const { opened } = await openMismatched155Call(h);
    expect(opened.postCommit.derived.activeOptionContract?.occKey).toBe('NVDA261218C00155000');
  });

  it('rejects closing execution with mismatched OCC contract with zero store mutation', async () => {
    const h = await createTestJournalHarness('2026-11-04T15:00:00.000Z');
    const { tradeId } = await openMismatched155Call(h);

    const beforeBadClose = await snapshotAllStores(h.persistence);
    const wrongContractClose = await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 2,
      economicTime: '2026-11-05T15:00:00.000Z',
      executions: [
        {
          side: 'Sell',
          quantity: '1',
          fillPrice: '8.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: {
            underlyingSymbol: 'NVDA',
            expirationDate: '2026-12-18',
            strike: { num: '150', den: '1' },
            right: 'Call',
            multiplier: 100,
            occKey: 'NVDA261218C00150000',
          },
        },
      ],
      closeReasonId: h.closeReasonIds.targetReached,
      reflection: { kind: 'Defer' },
    });
    expect(wrongContractClose.status).toBe('Rejected');
    if (wrongContractClose.status === 'Rejected') {
      expect(wrongContractClose.errors[0]?.field).toBe('executions[0].optionContract');
    }
    expect(await snapshotAllStores(h.persistence)).toEqual(beforeBadClose);
  });

  it('rejects pre-expiration $0.00 Option closing fill with zero store mutation', async () => {
    const h = await createTestJournalHarness('2026-11-04T15:00:00.000Z');
    const { tradeId } = await openMismatched155Call(h);

    const beforeBadClose = await snapshotAllStores(h.persistence);
    const preExpiryZero = await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 2,
      economicTime: '2026-11-05T15:00:00.000Z',
      executions: [{ side: 'Sell', quantity: '1', fillPrice: '0.00', fee: '0', plannedLegIntent: 'PlannedLeg' }],
      closeReasonId: h.closeReasonIds.stopTriggered,
      reflection: { kind: 'Defer' },
    });
    expect(preExpiryZero.status).toBe('Rejected');
    if (preExpiryZero.status === 'Rejected') {
      expect(preExpiryZero.errors[0]?.field).toBe('executions[0].fillPrice');
    }
    expect(await snapshotAllStores(h.persistence)).toEqual(beforeBadClose);
  });

  it('rejects opening an already-expired option contract even on an Exact plan with zero store mutation', async () => {
    const h = await createTestJournalHarness('2026-11-23T15:00:00.000Z');
    const exact = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'NVDA',
      quantity: '1',
      intendedEntryPrice: '5.00',
      contractMode: 'Exact',
      expirationDate: '2026-12-18',
      strike: '150',
      optionStopPrice: '2.50',
      optionTargetPrice: '10.00',
      economicTime: '2026-11-23T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Exact plan',
        invalidation: 'Stop',
      },
    });
    if (exact.status !== 'Confirmed') throw new Error('expected Confirmed');

    const before = await snapshotAllStores(h.persistence);
    const expiredOpen = await h.workflows.recordPositionChange({
      tradeId: exact.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-23T15:00:00.000Z',
      executions: [
        {
          side: 'Buy',
          quantity: '1',
          fillPrice: '1.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: {
            underlyingSymbol: 'NVDA',
            expirationDate: '2026-11-20',
            strike: { num: '150', den: '1' },
            right: 'Call',
            multiplier: 100,
            occKey: 'NVDA261120C00150000',
          },
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(expiredOpen.status).toBe('Rejected');
    if (expiredOpen.status === 'Rejected') {
      expect(expiredOpen.errors[0]?.field).toBe('executions[0].optionContract');
    }
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
  });

  it('rejects post-expiration Exact-plan entry (omitted optionContract) and post-expiration add-on fill with zero store mutation', async () => {
    const h = await createTestJournalHarness('2026-11-18T15:00:00.000Z');
    const exact = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'NVDA',
      quantity: '2',
      intendedEntryPrice: '4.00',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '150',
      optionStopPrice: '2.00',
      optionTargetPrice: '8.00',
      economicTime: '2026-11-18T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Exact plan expiry check',
        invalidation: 'Stop',
      },
    });
    if (exact.status !== 'Confirmed') throw new Error('expected Confirmed');

    const beforeOmitted = await snapshotAllStores(h.persistence);
    const lateOmitted = await h.workflows.recordPositionChange({
      tradeId: exact.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-23T15:00:00.000Z',
      executions: [
        { side: 'Buy', quantity: '1', fillPrice: '0.50', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(lateOmitted.status).toBe('Rejected');
    if (lateOmitted.status === 'Rejected') {
      expect(lateOmitted.errors[0]?.field).toBe('executions[0].optionContract');
      expect(lateOmitted.errors[0]?.message).toContain('cannot be earlier than execution date');
    }
    expect(await snapshotAllStores(h.persistence)).toEqual(beforeOmitted);

    // Open 1 contract cleanly on Nov 18 before expiration
    const opened = await h.workflows.recordPositionChange({
      tradeId: exact.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-18T15:05:00.000Z',
      executions: [
        { side: 'Buy', quantity: '1', fillPrice: '4.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });
    if (opened.status !== 'Recorded') throw new Error('expected Recorded');

    // Add-on Buy after expiration must also be rejected (both omitted and explicit contract)
    const beforeAddOn = await snapshotAllStores(h.persistence);
    const lateAddOn = await h.workflows.recordPositionChange({
      tradeId: exact.postCommit.trade.id,
      expectedFactRevision: 2,
      economicTime: '2026-11-23T15:00:00.000Z',
      executions: [
        { side: 'Buy', quantity: '1', fillPrice: '0.50', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(lateAddOn.status).toBe('Rejected');
    if (lateAddOn.status === 'Rejected') {
      expect(lateAddOn.errors[0]?.field).toBe('executions[0].optionContract');
      expect(lateAddOn.errors[0]?.message).toContain('cannot be earlier than execution date');
    }
    expect(await snapshotAllStores(h.persistence)).toEqual(beforeAddOn);
  });

  it('trims and stores canonical expirationDate on explicit execution optionContract', async () => {
    const h = await createTestJournalHarness('2026-11-18T15:00:00.000Z');
    const tradeId = await seedLegacyObjectiveCallPlan(h, '1');

    const recorded = await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 1,
      economicTime: '2026-11-18T15:05:00.000Z',
      executions: [
        {
          side: 'Buy',
          quantity: '1',
          fillPrice: '4.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: {
            underlyingSymbol: 'nvda',
            expirationDate: ' 2026-12-18 ',
            strike: { num: '150', den: '1' },
            right: 'Call',
            multiplier: 100,
            occKey: 'NVDA261218C00150000',
          },
        },
      ],
      reflection: { kind: 'Defer' },
    });
    expect(recorded.status).toBe('Recorded');
    const detail = await h.views.getTradeDetail(tradeId);
    expect(detail?.executions[0]?.optionContract?.expirationDate).toBe('2026-12-18');
    expect(detail?.executions[0]?.optionContract?.underlyingSymbol).toBe('NVDA');
    expect(detail?.executions[0]?.optionContract?.occKey).toBe('NVDA261218C00150000');
  });

  describe('D9R-16 TradeWorkflows crossing TradeRecord and Journal seams', () => {
    it('confirms Long Call plan atomically through TradeRecord and Journal in-tx seams', async () => {
      const h = await createTestJournalHarness('2026-11-12T15:00:00.000Z');
      const stagePlanSpy = vi.spyOn(h.tradeRecord, 'stagePlanConfirmationInTx');
      const stageReflSpy = vi.spyOn(h.journal, 'stagePlanReflectionInTx');

      const res = await h.workflows.confirmPlan({
        accountId: h.accountId,
        strategyId: LONG_CALL_STRATEGY_ID,
        symbol: 'NVDA',
        quantity: '2',
        intendedEntryPrice: '5.00',
        contractMode: 'Exact',
        expirationDate: '2026-12-18',
        strike: '150',
        optionStopPrice: '2.50',
        optionTargetPrice: '10.00',
        economicTime: '2026-11-12T14:45:00.000Z',
        planReflection: {
          definitionId: h.planDefId,
          definitionRevision: h.planDefRev,
          thesis: 'Seam confirmation test',
          invalidation: 'Below stop',
        },
      });

      expect(res.status).toBe('Confirmed');
      expect(stagePlanSpy).toHaveBeenCalledTimes(1);
      expect(stageReflSpy).toHaveBeenCalledTimes(1);
      if (res.status !== 'Confirmed') return;
      const rec = await h.tradeRecord.getRecord(res.postCommit.trade.id);
      expect(rec?.trade.symbol).toBe('NVDA');
      expect(rec?.facts).toHaveLength(1);
    });

    it('rolls back TradeRecord and Journal writes atomically via snapshotAllStores when Close Review Debt triggers ConstraintError', async () => {
      const h = await createTestJournalHarness('2026-11-12T15:00:00.000Z');
      const conf = await h.workflows.confirmPlan({
        accountId: h.accountId,
        strategyId: LONG_CALL_STRATEGY_ID,
        symbol: 'NVDA',
        quantity: '1',
        intendedEntryPrice: '5.00',
        contractMode: 'Exact',
        expirationDate: '2026-12-18',
        strike: '150',
        optionStopPrice: '2.50',
        optionTargetPrice: '10.00',
        economicTime: '2026-11-12T14:45:00.000Z',
        planReflection: {
          definitionId: h.planDefId,
          definitionRevision: h.planDefRev,
          thesis: 'Rollback atomicity test',
          invalidation: 'Stop',
        },
      });
      if (conf.status !== 'Confirmed') throw new Error('confirm failed');
      const tradeId = conf.postCommit.trade.id;

      await h.workflows.recordPositionChange({
        tradeId,
        expectedFactRevision: 1,
        economicTime: '2026-11-12T15:00:00.000Z',
        executions: [
          { side: 'Buy', quantity: '1', fillPrice: '5.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
        ],
        reflection: { kind: 'Defer' },
      });

      const crDef = buildCloseReviewDefinitionV1('2026-11-12T15:00:00.000Z');
      await h.persistence.runWriteTransaction(['journal_debt'], (tx) => {
        tx.put('journal_debt', {
          id: 'debt-collision',
          tradeId,
          entryTypeId: crDef.entryTypeId,
          definitionSnapshot: crDef,
          source: 'TradeClose',
          origin: { kind: 'TradeClose', tradeId, positionChangeId: 'pc-synthetic' },
          obligationKey: closeReviewObligationKey(tradeId),
          dueSessionDate: '2026-11-13',
          status: 'Outstanding',
          createdAt: '2026-11-12T15:05:00.000Z',
        });
      });

      const before = await snapshotAllStores(h.persistence);
      await expect(
        h.workflows.recordPositionChange({
          tradeId,
          expectedFactRevision: 2,
          economicTime: '2026-11-12T15:30:00.000Z',
          executions: [
            { side: 'Sell', quantity: '1', fillPrice: '7.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
          ],
          closeReasonId: h.closeReasonIds.targetReached,
          reflection: { kind: 'Defer' },
        }),
      ).rejects.toThrow('Write transaction failed');
      expect(await snapshotAllStores(h.persistence)).toEqual(before);
    });

    it('delegates position-change staging through TradeRecord, Journal, and MarketData seams identically to D9 behavior', async () => {
      const h = await createTestJournalHarness('2026-11-12T15:00:00.000Z');
      const factsSpy = vi.spyOn(h.tradeRecord, 'stagePositionChangeFactsInTx');
      const stopDevSpy = vi.spyOn(h.tradeRecord, 'stageStopDisciplineDeviationsInTx');
      const reflSpy = vi.spyOn(h.journal, 'stagePositionChangeReflectionOrDeclineInTx');
      const crDebtSpy = vi.spyOn(h.journal, 'stageCloseReviewDebtInTx');
      const marketSpy = vi.spyOn(h.marketData, 'loadEffectiveSeriesForSymbolsInTx');

      const conf = await h.workflows.confirmPlan({
        accountId: h.accountId,
        strategyId: LONG_CALL_STRATEGY_ID,
        symbol: 'NVDA',
        quantity: '1',
        intendedEntryPrice: '5.00',
        contractMode: 'Exact',
        expirationDate: '2026-12-18',
        strike: '150',
        optionStopPrice: '2.50',
        optionTargetPrice: '10.00',
        economicTime: '2026-11-12T14:45:00.000Z',
        planReflection: {
          definitionId: h.planDefId,
          definitionRevision: h.planDefRev,
          thesis: 'Full seam delegation check',
          invalidation: 'Stop',
        },
      });
      if (conf.status !== 'Confirmed') throw new Error('confirm failed');
      const tradeId = conf.postCommit.trade.id;

      const opened = await h.workflows.recordPositionChange({
        tradeId,
        expectedFactRevision: 1,
        economicTime: '2026-11-12T15:00:00.000Z',
        executions: [
          { side: 'Buy', quantity: '1', fillPrice: '5.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
        ],
        reflection: { kind: 'Defer' },
      });
      expect(opened.status).toBe('Recorded');
      if (opened.status !== 'Recorded') return;

      const closed = await h.workflows.recordPositionChange({
        tradeId,
        expectedFactRevision: 2,
        economicTime: '2026-11-12T15:30:00.000Z',
        executions: [
          { side: 'Sell', quantity: '1', fillPrice: '10.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
        ],
        closeReasonId: h.closeReasonIds.targetReached,
        reflection: { kind: 'Decline', reason: 'Planned target' },
      });
      expect(closed.status).toBe('Recorded');
      expect(factsSpy).toHaveBeenCalledTimes(2);
      expect(stopDevSpy).toHaveBeenCalledTimes(2);
      expect(reflSpy).toHaveBeenCalledTimes(2);
      expect(crDebtSpy).toHaveBeenCalledTimes(1);
      expect(marketSpy).toHaveBeenCalled();
    });

    it('persists inherited optionContract on opening fills that omit it and strips client optionContract from Stock fills', async () => {
      const h = await createTestJournalHarness('2026-11-12T15:00:00.000Z');
      const conf = await h.workflows.confirmPlan({
        accountId: h.accountId,
        strategyId: LONG_CALL_STRATEGY_ID,
        symbol: 'NVDA',
        quantity: '1',
        intendedEntryPrice: '5.00',
        contractMode: 'Exact',
        expirationDate: '2026-12-18',
        strike: '150',
        optionStopPrice: '2.50',
        optionTargetPrice: '10.00',
        economicTime: '2026-11-12T14:45:00.000Z',
        planReflection: {
          definitionId: h.planDefId,
          definitionRevision: h.planDefRev,
          thesis: 'Inherit planned contract',
          invalidation: 'Stop',
        },
      });
      if (conf.status !== 'Confirmed') throw new Error('confirm failed');

      const opened = await h.workflows.recordPositionChange({
        tradeId: conf.postCommit.trade.id,
        expectedFactRevision: 1,
        economicTime: '2026-11-12T15:00:00.000Z',
        executions: [
          { side: 'Buy', quantity: '1', fillPrice: '5.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
        ],
        reflection: { kind: 'Defer' },
      });
      expect(opened.status).toBe('Recorded');
      if (opened.status === 'Recorded') {
        expect(opened.postCommit.executions[0]?.optionContract?.occKey).toBe('NVDA261218C00150000');
      }

      const stockPlan = await h.createPlannedLongStock({
        symbol: 'AAPL',
        entry: '220.00',
        stop: '210.00',
        target: '240.00',
        economicTime: '2026-11-12T14:45:00.000Z',
      });
      const stockExec = await h.workflows.recordPositionChange({
        tradeId: stockPlan,
        expectedFactRevision: 1,
        economicTime: '2026-11-12T15:00:00.000Z',
        executions: [
          {
            side: 'Buy',
            quantity: '10',
            fillPrice: '220.00',
            fee: '0',
            plannedLegIntent: 'PlannedLeg',
            optionContract: {
              underlyingSymbol: 'AAPL',
              expirationDate: '2026-12-18',
              strike: { num: '220', den: '1' },
              right: 'Call',
              multiplier: 100,
              occKey: 'AAPL261218C00220000',
            },
          },
        ],
        reflection: { kind: 'Defer' },
      });
      expect(stockExec.status).toBe('Recorded');
      if (stockExec.status === 'Recorded') {
        expect(stockExec.postCommit.executions[0]?.optionContract).toBeUndefined();
      }
    });
  });
});
