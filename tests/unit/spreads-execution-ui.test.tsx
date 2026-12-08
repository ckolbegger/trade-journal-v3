// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VERTICAL_CALL_DEBIT_STRATEGY_ID } from '../../src/catalog/reference-catalog';
import { RecordEntryPanel } from '../../src/ui/trades/RecordEntryPanel';
import { RecordExitPanel } from '../../src/ui/trades/RecordExitPanel';
import { createTestJournalHarness } from '../helpers/workspace-harness';

afterEach(() => {
  cleanup();
});

async function seedPlannedCallDebitSpread(qty = '2') {
  const h = await createTestJournalHarness('2026-11-10T15:00:00.000Z');
  const conf = await h.workflows.confirmPlan({
    accountId: h.accountId,
    strategyId: VERTICAL_CALL_DEBIT_STRATEGY_ID,
    symbol: 'AAPL',
    quantity: qty,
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
      thesis: 'AAPL breakout',
      invalidation: 'Spread drops to $1.50',
    },
  });
  if (conf.status !== 'Confirmed') throw new Error('confirm failed');
  return { h, trade: conf.postCommit.trade };
}

describe('D11-07: Multi-Leg RecordEntryPanel & RecordExitPanel', () => {
  it('pre-populates both PlannedLegs, previews live Net Debit, and records 1 grouped PositionChange (AC-POS-002)', async () => {
    const { h, trade } = await seedPlannedCallDebitSpread('2');
    const onRecorded = vi.fn();

    render(
      <RecordEntryPanel
        tradeId={trade.id}
        symbol={trade.symbol}
        instrumentKind="Option"
        isMultiLeg
        structureCashflow="Debit"
        plannedLegs={trade.plannedLegs}
        expectedFactRevision={trade.factRevision}
        defaultQuantity="2"
        defaultPrice="3.00"
        journal={h.journal}
        workflows={h.workflows}
        clock={h.clock}
        writable
        onRecorded={onRecorded}
        onConflict={vi.fn()}
        onCancel={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const leg1Group = screen.getByRole('group', { name: /Buy to open.*\$100/i });
    const leg2Group = screen.getByRole('group', { name: /Sell to open.*\$110/i });

    expect(within(leg1Group).getByLabelText('Contracts')).toHaveValue('2');
    expect(within(leg2Group).getByLabelText('Contracts')).toHaveValue('2');

    fireEvent.change(within(leg1Group).getByLabelText('Fill Price ($)'), {
      target: { value: '5.00' },
    });
    fireEvent.change(within(leg1Group).getByLabelText('Fee ($)'), {
      target: { value: '1.30' },
    });
    fireEvent.change(within(leg2Group).getByLabelText('Fill Price ($)'), {
      target: { value: '2.00' },
    });
    fireEvent.change(within(leg2Group).getByLabelText('Fee ($)'), {
      target: { value: '1.30' },
    });

    expect(screen.getByTestId('entry-net-spread-preview')).toHaveTextContent('Net Debit: $3.00');

    fireEvent.click(screen.getByRole('button', { name: 'Save Opening Entry' }));
    await waitFor(() => expect(onRecorded).toHaveBeenCalledTimes(1));

    const detail = await h.views.getTradeDetail(trade.id);
    expect(detail?.trade.lifecycleState).toBe('Open');
    expect(detail?.executions).toHaveLength(2);
    expect(detail?.executions.map((e) => e.plannedLegId)).toEqual(['leg-1', 'leg-2']);
    expect(detail?.executions[0]?.positionChangeId).toBe(detail?.executions[1]?.positionChangeId);
    expect(detail?.derived.fulfillment).toBe('FilledAsPlanned');
  });

  it('allows partial 1-leg entry, contract override on deviating leg, and adding an Explicitly Unplanned fill', async () => {
    const { h, trade } = await seedPlannedCallDebitSpread('2');
    const onRecorded = vi.fn();

    render(
      <RecordEntryPanel
        tradeId={trade.id}
        symbol={trade.symbol}
        instrumentKind="Option"
        isMultiLeg
        structureCashflow="Debit"
        plannedLegs={trade.plannedLegs}
        expectedFactRevision={trade.factRevision}
        defaultQuantity="2"
        defaultPrice="3.00"
        journal={h.journal}
        workflows={h.workflows}
        clock={h.clock}
        writable
        onRecorded={onRecorded}
        onConflict={vi.fn()}
        onCancel={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const leg1Group = screen.getByRole('group', { name: /Buy to open.*\$100/i });
    const leg2Group = screen.getByRole('group', { name: /Sell to open.*\$110/i });

    // Override leg 1 strike from 100 to 105 and omit leg 2 by setting qty to 0
    fireEvent.click(within(leg1Group).getByLabelText('Override planned contract'));
    fireEvent.change(within(leg1Group).getByLabelText('Strike ($)'), {
      target: { value: '105' },
    });
    fireEvent.change(within(leg1Group).getByLabelText('Fill Price ($)'), {
      target: { value: '4.10' },
    });
    fireEvent.change(within(leg2Group).getByLabelText('Contracts'), {
      target: { value: '0' },
    });

    // Add Explicitly Unplanned fill
    fireEvent.click(screen.getByRole('button', { name: '+ Add unplanned fill' }));
    const unplannedGroup = screen.getByRole('group', { name: /Explicitly Unplanned Fill #1/i });
    fireEvent.change(within(unplannedGroup).getByLabelText('Expiration Date'), {
      target: { value: '2026-12-18' },
    });
    fireEvent.change(within(unplannedGroup).getByLabelText('Strike ($)'), {
      target: { value: '115' },
    });
    fireEvent.change(within(unplannedGroup).getByLabelText('Contracts'), {
      target: { value: '1' },
    });
    fireEvent.change(within(unplannedGroup).getByLabelText('Fill Price ($)'), {
      target: { value: '1.20' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Save Opening Entry' }));
    await waitFor(() => expect(onRecorded).toHaveBeenCalledTimes(1));

    const detail = await h.views.getTradeDetail(trade.id);
    expect(detail?.executions).toHaveLength(2);
    expect(detail?.derived.deviations.some((d) => d.kind === 'PlannedLegTerms')).toBe(true);
    expect(detail?.derived.deviations.some((d) => d.kind === 'UnplannedExposure')).toBe(true);
  });

  it('RecordExitPanel requires Close Reason on full multi-leg exit and omits it when legging out one leg', async () => {
    const { h, trade } = await seedPlannedCallDebitSpread('2');
    const c100 = trade.plannedLegs![0]!.optionContract!;
    const c110 = trade.plannedLegs![1]!.optionContract!;

    const opened = await h.workflows.recordPositionChange({
      tradeId: trade.id,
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
          quantity: '2',
          fillPrice: '2.00',
          fee: '0',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c110,
        },
      ],
      reflection: { kind: 'Defer' },
    });
    if (opened.status !== 'Recorded') throw new Error('open failed');
    h.clock.setIso('2026-11-12T15:00:00.000Z');

    const closeReasonRes = await h.catalog.query({
      family: 'CloseReason',
      includeInactive: false,
    });
    if (closeReasonRes.family !== 'CloseReason') throw new Error('expected CloseReason');
    const closeReasons = closeReasonRes.items;
    const onSuccess = vi.fn();

    render(
      <RecordExitPanel
        tradeId={trade.id}
        symbol={trade.symbol}
        instrumentKind="Option"
        isMultiLeg
        structureCashflow="Debit"
        openLegs={opened.postCommit.derived.legs}
        matchedSpreadQuantityDisplay={opened.postCommit.derived.matchedSpreadQuantityDisplay}
        conditions={trade.planConditions}
        expectedFactRevision={opened.postCommit.trade.factRevision}
        openSharesDisplay={opened.postCommit.derived.openSharesDisplay}
        openShares={opened.postCommit.derived.openShares}
        closeReasons={closeReasons}
        latestExecutionIso={opened.postCommit.executions[0]?.economicTime ?? null}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        writable
        onSuccess={onSuccess}
        onCancel={vi.fn()}
      />,
    );

    // Full exit default: Close Reason required and Save & Close Trade shown
    expect(screen.getByLabelText('Close Reason (required)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save & Close Trade' })).toBeInTheDocument();

    const leg1Exit = screen.getByRole('group', { name: /Sell to close.*\$100/i });
    const leg2Exit = screen.getByRole('group', { name: /Buy to close.*\$110/i });

    // Enter prices matching $7.00 Spread Target (9.50 - 2.50 = 7.00)
    fireEvent.change(within(leg1Exit).getByLabelText('Fill Price ($)'), {
      target: { value: '9.50' },
    });
    fireEvent.change(within(leg2Exit).getByLabelText('Fill Price ($)'), {
      target: { value: '2.50' },
    });
    expect(screen.getByText(/Follows the Plan/i)).toBeInTheDocument();

    // Leg out only short leg by clearing long leg qty -> Close Reason disappears and button becomes Save Exit
    fireEvent.change(within(leg1Exit).getByLabelText('Contracts'), {
      target: { value: '0' },
    });
    expect(screen.queryByLabelText('Close Reason (required)')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save Exit' })).toBeInTheDocument();

    fireEvent.change(within(leg2Exit).getByLabelText('Fill Price ($)'), {
      target: { value: '1.00' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Exit' }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));

    const detail = await h.views.getTradeDetail(trade.id);
    expect(detail?.trade.lifecycleState).toBe('Open');
    expect(detail?.derived.matchedSpreadQuantity).toEqual({ num: 0n, den: 1n });
  });

  it('omits decimal zero quantity rows (e.g. 0.00) on RecordEntryPanel submit consistently with preview', async () => {
    const { h, trade } = await seedPlannedCallDebitSpread('2');
    const onRecorded = vi.fn();

    render(
      <RecordEntryPanel
        tradeId={trade.id}
        symbol={trade.symbol}
        instrumentKind="Option"
        isMultiLeg
        structureCashflow="Debit"
        plannedLegs={trade.plannedLegs}
        expectedFactRevision={trade.factRevision}
        defaultQuantity="2"
        defaultPrice="3.00"
        journal={h.journal}
        workflows={h.workflows}
        clock={h.clock}
        writable
        onRecorded={onRecorded}
        onConflict={vi.fn()}
        onCancel={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const leg1Group = screen.getByRole('group', { name: /Buy to open.*\$100/i });
    const leg2Group = screen.getByRole('group', { name: /Sell to open.*\$110/i });

    fireEvent.change(within(leg1Group).getByLabelText('Fill Price ($)'), {
      target: { value: '5.00' },
    });
    fireEvent.change(within(leg2Group).getByLabelText('Contracts'), {
      target: { value: '0.00' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Save Opening Entry' }));
    await waitFor(() => expect(onRecorded).toHaveBeenCalledTimes(1));

    const detail = await h.views.getTradeDetail(trade.id);
    expect(detail?.executions).toHaveLength(1);
    expect(detail?.executions[0]?.plannedLegId).toBe('leg-1');
  });
});
