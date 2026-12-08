// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VERTICAL_CALL_DEBIT_STRATEGY_ID } from '../../src/catalog/reference-catalog';
import { TradeDetailCockpit } from '../../src/ui/trades/TradeDetailCockpit';
import { TradesView } from '../../src/ui/trades/TradesView';
import { createTestJournalHarness } from '../helpers/workspace-harness';

afterEach(() => {
  cleanup();
});

async function seedSpreadTrade(options?: {
  readonly openLongQty?: string;
  readonly openShortQty?: string;
  readonly closeShortQty?: string;
}) {
  const h = await createTestJournalHarness('2026-11-12T15:00:00.000Z');
  const conf = await h.workflows.confirmPlan({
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
    underlyingStopPrice: '98.00',
    underlyingStopLossDollars: '300.00',
    underlyingTargetPrice: '115.00',
    economicTime: '2026-11-10T14:45:00.000Z',
    planReflection: {
      definitionId: h.planDefId,
      definitionRevision: h.planDefRev,
      thesis: 'AAPL vertical call breakout',
      invalidation: 'Spread falls below $1.50',
    },
  });
  if (conf.status !== 'Confirmed') throw new Error('confirm failed');
  const trade = conf.postCommit.trade;
  const c100 = trade.plannedLegs![0]!.optionContract!;
  const c110 = trade.plannedLegs![1]!.optionContract!;

  let rev = trade.factRevision;
  if (options?.openLongQty || options?.openShortQty) {
    const execs = [];
    if (options.openLongQty) {
      execs.push({
        plannedLegId: 'leg-1',
        side: 'Buy' as const,
        quantity: options.openLongQty,
        fillPrice: '5.00',
        fee: '1.00',
        plannedLegIntent: 'PlannedLeg' as const,
        optionContract: c100,
      });
    }
    if (options.openShortQty) {
      execs.push({
        plannedLegId: 'leg-2',
        side: 'Sell' as const,
        quantity: options.openShortQty,
        fillPrice: '2.00',
        fee: '1.00',
        plannedLegIntent: 'PlannedLeg' as const,
        optionContract: c110,
      });
    }
    const opened = await h.workflows.recordPositionChange({
      tradeId: trade.id,
      expectedFactRevision: rev,
      economicTime: '2026-11-10T15:15:00.000Z',
      executions: execs,
      reflection: { kind: 'Defer' },
    });
    if (opened.status !== 'Recorded') throw new Error('open failed');
    rev = opened.postCommit.trade.factRevision;
  }

  if (options?.closeShortQty) {
    const partialClose = await h.workflows.recordPositionChange({
      tradeId: trade.id,
      expectedFactRevision: rev,
      economicTime: '2026-11-11T15:15:00.000Z',
      executions: [
        {
          plannedLegId: 'leg-2',
          side: 'Buy',
          quantity: options.closeShortQty,
          fillPrice: '1.00',
          fee: '0.50',
          plannedLegIntent: 'PlannedLeg',
          optionContract: c110,
        },
      ],
      reflection: { kind: 'Defer' },
    });
    if (partialClose.status !== 'Recorded') throw new Error('partial close failed');
  }

  return { h, tradeId: trade.id };
}

describe('D11-08: TradeDetailCockpit & TradesView US1 Surfaces', () => {
  it('TradesView displays spread summary label and balanced spread position alongside Stock trades', async () => {
    const { h } = await seedSpreadTrade({ openLongQty: '2', openShortQty: '2' });
    await h.createPlannedLongStock({
      symbol: 'MSFT',
      entry: '400.00',
      stop: '390.00',
      target: '430.00',
      economicTime: '2026-11-10T14:45:00.000Z',
    });

    render(
      <TradesView
        views={h.views}
        refreshKey={0}
        onSelectTrade={vi.fn()}
        onNewPlan={vi.fn()}
      />,
    );

    const table = await screen.findByRole('table', { name: 'Trades list' });
    expect(within(table).getByText(/Fri, Dec 18 \$100\/\$110 Call Debit/)).toBeInTheDocument();
    expect(within(table).getByText(/2 \/ 2 spreads @ \$3\.00/)).toBeInTheDocument();
  });

  it('TradeDetailCockpit renders spread Rail summary, leg-by-leg open counts, and excess-leg notice', async () => {
    const { h, tradeId } = await seedSpreadTrade({
      openLongQty: '4',
      openShortQty: '2',
    });

    render(
      <TradeDetailCockpit
        tradeId={tradeId}
        views={h.views}
        journal={h.journal}
        workflows={h.workflows}
        clock={h.clock}
        writable
        refreshKey={0}
        onBack={vi.fn()}
        onGoToReview={vi.fn()}
        onOpenReplay={vi.fn()}
        onTradeMutated={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const rail = await screen.findByLabelText('Trade state of play');
    expect(within(rail).getByText('Fri, Dec 18 $100/$110 Call Debit')).toBeInTheDocument();
    expect(within(rail).getByText(/2 \/ 2 spreads/)).toBeInTheDocument();
    expect(within(rail).getByText(/Excess:/i)).toBeInTheDocument();
  });

  it('Position drawer displays Planned-Leg Fulfillment table, Contract/Side columns, and per-leg Execution verbs', async () => {
    const { h, tradeId } = await seedSpreadTrade({
      openLongQty: '2',
      openShortQty: '2',
      closeShortQty: '1',
    });

    render(
      <TradeDetailCockpit
        tradeId={tradeId}
        views={h.views}
        journal={h.journal}
        workflows={h.workflows}
        clock={h.clock}
        writable
        refreshKey={0}
        onBack={vi.fn()}
        onGoToReview={vi.fn()}
        onOpenReplay={vi.fn()}
        onTradeMutated={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    fireEvent.click(await screen.findByRole('tab', { name: /Position/i }));

    const fulfillmentTable = screen.getByRole('table', { name: 'Planned-Leg Fulfillment' });
    expect(within(fulfillmentTable).getAllByText('Filled as Planned')).toHaveLength(2);

    const lotsTable = screen.getByRole('table', { name: 'Open lots' });
    expect(within(lotsTable).getByText('Contract')).toBeInTheDocument();
    expect(within(lotsTable).getByText('Side')).toBeInTheDocument();

    const matchesTable = screen.getByRole('table', { name: 'Lot Matches' });
    expect(within(matchesTable).getByText('Contract')).toBeInTheDocument();

    const panel = screen.getByRole('tabpanel', { name: /Position/i });
    expect(within(panel).getByText(/Buy to open/)).toBeInTheDocument();
    expect(within(panel).getByText(/Sell to open/)).toBeInTheDocument();
    expect(within(panel).getByText(/Buy to close/)).toBeInTheDocument();
  });

  it('Plan and Risk drawer displays Structure, Planned Legs, and spread conditions', async () => {
    const { h, tradeId } = await seedSpreadTrade({ openLongQty: '2', openShortQty: '2' });

    render(
      <TradeDetailCockpit
        tradeId={tradeId}
        views={h.views}
        journal={h.journal}
        workflows={h.workflows}
        clock={h.clock}
        writable
        refreshKey={0}
        onBack={vi.fn()}
        onGoToReview={vi.fn()}
        onOpenReplay={vi.fn()}
        onTradeMutated={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    fireEvent.click(await screen.findByRole('tab', { name: 'Plan and Risk' }));
    const planPanel = screen.getByRole('tabpanel', { name: 'Plan and Risk' });
    expect(within(planPanel).getByText('Structure')).toBeInTheDocument();
    expect(within(planPanel).getByText('Debit Spread')).toBeInTheDocument();
    expect(within(planPanel).getByText('Planned Legs')).toBeInTheDocument();
    expect(within(planPanel).getByText(/Leg 1: Long/)).toBeInTheDocument();
    expect(within(planPanel).getByText(/Leg 2: Short/)).toBeInTheDocument();
  });

  it('supports end-to-end US1 flow in TradeDetailCockpit: Record entry -> Position -> Record exit -> Closed', async () => {
    const { h, tradeId } = await seedSpreadTrade();

    render(
      <TradeDetailCockpit
        tradeId={tradeId}
        views={h.views}
        journal={h.journal}
        workflows={h.workflows}
        clock={h.clock}
        writable
        refreshKey={0}
        onBack={vi.fn()}
        onGoToReview={vi.fn()}
        onOpenReplay={vi.fn()}
        onTradeMutated={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Record entry' }));

    const leg1Entry = screen.getByRole('group', { name: /Buy to open.*\$100/i });
    const leg2Entry = screen.getByRole('group', { name: /Sell to open.*\$110/i });
    fireEvent.change(within(leg1Entry).getByLabelText('Fill Price ($)'), {
      target: { value: '5.00' },
    });
    fireEvent.change(within(leg2Entry).getByLabelText('Fill Price ($)'), {
      target: { value: '2.00' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Opening Entry' }));

    await waitFor(() => {
      const panel = screen.getByRole('tabpanel', { name: /Position/i });
      expect(within(panel).getAllByText('Filled as Planned').length).toBeGreaterThanOrEqual(1);
    });

    h.clock.setIso('2026-11-15T15:00:00.000Z');
    fireEvent.click(screen.getByRole('button', { name: 'Record exit' }));

    const leg1Exit = screen.getByRole('group', { name: /Sell to close.*\$100/i });
    const leg2Exit = screen.getByRole('group', { name: /Buy to close.*\$110/i });
    fireEvent.change(within(leg1Exit).getByLabelText('Fill Price ($)'), {
      target: { value: '9.50' },
    });
    fireEvent.change(within(leg2Exit).getByLabelText('Fill Price ($)'), {
      target: { value: '2.50' },
    });
    fireEvent.change(screen.getByLabelText('Close Reason (required)'), {
      target: { value: h.closeReasonIds.targetReached },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save & Close Trade' }));

    const rail = screen.getByLabelText('Trade state of play');
    await waitFor(() => {
      expect(within(rail).getAllByText('Closed').length).toBeGreaterThanOrEqual(1);
    });

    expect(within(rail).getByText('+$800.00')).toBeInTheDocument();
    const matchesTable = screen.getByRole('table', { name: 'Lot Matches' });
    expect(within(matchesTable).getByText('+$900.00')).toBeInTheDocument();
  });
});
