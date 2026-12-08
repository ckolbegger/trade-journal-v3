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

  return { h, tradeId: trade.id, c100, c110 };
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

describe('D11-12: TradeDetailCockpit US2 Surfaces', () => {
  function renderCockpit(h: Awaited<ReturnType<typeof seedSpreadTrade>>['h'], tradeId: string) {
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
  }

  it('displays finite Worst case / Max reward and balanced-core disclosure on unbalanced Spread conditions in the Rail', async () => {
    const { h, tradeId, c100, c110 } = await seedSpreadTrade({
      openLongQty: '2',
      openShortQty: '1',
    });
    h.clock.setIso('2026-11-10T22:00:00.000Z');
    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'AAPL', sessionDate: '2026-11-10', price: '104.00', intent: 'Initial' },
        { symbol: c100.occKey, sessionDate: '2026-11-10', price: '6.50', intent: 'Initial' },
        { symbol: c110.occKey, sessionDate: '2026-11-10', price: '1.50', intent: 'Initial' },
      ],
    });

    renderCockpit(h, tradeId);
    const rail = await screen.findByLabelText('Trade state of play');
    await waitFor(() => {
      expect(within(rail).getAllByText(/balanced spread/i).length).toBeGreaterThanOrEqual(2);
    });
    expect(within(rail).getByText(/no cap above/i)).toBeInTheDocument();
    const worstCaseRow = within(rail).getByText(/Worst case:/i).closest('div')!;
    expect(worstCaseRow).toHaveTextContent(/Worst case:\s*\$1,150\.00\s*·\s*3\.83R/);
    expect(worstCaseRow).not.toHaveTextContent(/Unbounded/i);
    expect(within(rail).getByText('on 1 balanced spread · 1 excess Long Dec 18 $100 Call not covered by spread line')).toBeInTheDocument();
  });

  it('displays Covered subtotal, missing leg contract + date, and OV-04 dated prior fallback in Rail when 1 leg Mark is missing', async () => {
    const { h, tradeId, c100, c110 } = await seedSpreadTrade({
      openLongQty: '2',
      openShortQty: '2',
    });
    h.clock.setIso('2026-11-11T22:00:00.000Z');
    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'AAPL', sessionDate: '2026-11-10', price: '104.00', intent: 'Initial' },
        { symbol: c100.occKey, sessionDate: '2026-11-10', price: '6.50', intent: 'Initial' },
        { symbol: c110.occKey, sessionDate: '2026-11-10', price: '1.50', intent: 'Initial' },
        { symbol: 'AAPL', sessionDate: '2026-11-11', price: '106.00', intent: 'Initial' },
        { symbol: c100.occKey, sessionDate: '2026-11-11', price: '7.00', intent: 'Initial' },
      ],
    });

    renderCockpit(h, tradeId);
    const rail = await screen.findByLabelText('Trade state of play');
    await waitFor(() => {
      expect(within(rail).getByText(/Covered open P&L \(1 of 2 legs\): \+\$399\.00/i)).toBeInTheDocument();
    });
    expect(within(rail).getByText(/At the Tue, Nov 10 Marks \(today Unavailable\)/i)).toBeInTheDocument();
    expect(
      within(rail).getByText('Missing: AAPL 18 Dec 2026 $110 Call on Wed, Nov 11'),
    ).toBeInTheDocument();
  });

  it('displays Covered subtotal and missing leg details in Today drawer when 1 leg Mark is missing', async () => {
    const { h, tradeId, c100, c110 } = await seedSpreadTrade({
      openLongQty: '2',
      openShortQty: '2',
    });
    h.clock.setIso('2026-11-11T22:00:00.000Z');
    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'AAPL', sessionDate: '2026-11-10', price: '104.00', intent: 'Initial' },
        { symbol: c100.occKey, sessionDate: '2026-11-10', price: '6.50', intent: 'Initial' },
        { symbol: c110.occKey, sessionDate: '2026-11-10', price: '1.50', intent: 'Initial' },
        { symbol: 'AAPL', sessionDate: '2026-11-11', price: '106.00', intent: 'Initial' },
        { symbol: c100.occKey, sessionDate: '2026-11-11', price: '7.00', intent: 'Initial' },
      ],
    });

    renderCockpit(h, tradeId);
    fireEvent.click(await screen.findByRole('tab', { name: 'Today' }));
    const todayPanel = await screen.findByRole('tabpanel', { name: 'Today' });
    await waitFor(() => {
      expect(
        within(todayPanel).getByText(/Covered open P&L \(1 of 2 legs\): \+\$399\.00/i),
      ).toBeInTheDocument();
    });
    expect(
      within(todayPanel).getByText('Missing: AAPL 18 Dec 2026 $110 Call on Wed, Nov 11'),
    ).toBeInTheDocument();
    expect(
      within(todayPanel).getByText('Showing prior synchronized valuation from Tue, Nov 10: +$398.00.'),
    ).toBeInTheDocument();
    expect(todayPanel).not.toHaveTextContent(/OV-04/);
  });

  it('renders per-leg comparison rows, Net Spread Mark row, and Net Spread PriceTrack stacked above Underlying PriceTrack with both strike ticks', async () => {
    const { h, tradeId, c100, c110 } = await seedSpreadTrade({
      openLongQty: '2',
      openShortQty: '2',
    });
    h.clock.setIso('2026-11-11T22:00:00.000Z');
    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'AAPL', sessionDate: '2026-11-10', price: '104.00', intent: 'Initial' },
        { symbol: c100.occKey, sessionDate: '2026-11-10', price: '6.50', intent: 'Initial' },
        { symbol: c110.occKey, sessionDate: '2026-11-10', price: '1.50', intent: 'Initial' },
        { symbol: 'AAPL', sessionDate: '2026-11-11', price: '106.00', intent: 'Initial' },
        { symbol: c100.occKey, sessionDate: '2026-11-11', price: '7.50', intent: 'Initial' },
        { symbol: c110.occKey, sessionDate: '2026-11-11', price: '2.00', intent: 'Initial' },
      ],
    });

    renderCockpit(h, tradeId);
    const rail = await screen.findByLabelText('Trade state of play');
    await waitFor(() => {
      expect(within(rail).getByText(/· Spread \$5\.50/)).toBeInTheDocument();
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Today' }));
    const cmpTable = await screen.findByRole('table', { name: 'Today mark comparison' });
    expect(within(cmpTable).getByText(/Long Dec 18 \$100 Call/)).toBeInTheDocument();
    expect(within(cmpTable).getByText(/Short Dec 18 \$110 Call/)).toBeInTheDocument();
    expect(within(cmpTable).getByText('Net Spread Mark')).toBeInTheDocument();
    const netSpreadRow = within(cmpTable).getByText('Net Spread Mark').closest('tr')!;
    expect(within(netSpreadRow).getByText('$5.50')).toBeInTheDocument();
    expect(within(netSpreadRow).getByText('+$0.50')).toBeInTheDocument();

    const todayPanel = screen.getByRole('tabpanel', { name: 'Today' });
    const tracks = within(todayPanel).getAllByLabelText(/Stop and Target price track$/i);
    expect(tracks).toHaveLength(2);
    expect(tracks[0]?.getAttribute('aria-label')).toContain('Net Spread');
    expect(tracks[1]?.getAttribute('aria-label')).toBe('AAPL Stop and Target price track');
    expect(within(tracks[1]!).getByTitle(/Long \$100 Call/)).toBeInTheDocument();
    expect(within(tracks[1]!).getByTitle(/Short \$110 Call/)).toBeInTheDocument();
  });

  it('renders per-leg option mark columns, Net Spread column, and No price acks in Price History drawer', async () => {
    const { h, tradeId, c100, c110 } = await seedSpreadTrade({
      openLongQty: '2',
      openShortQty: '2',
    });
    h.clock.setIso('2026-11-11T22:00:00.000Z');
    await h.marketData.save({
      kind: 'SaveManualMarkBatch',
      entries: [
        { symbol: 'AAPL', sessionDate: '2026-11-10', price: '104.00', intent: 'Initial' },
        { symbol: c100.occKey, sessionDate: '2026-11-10', price: '6.50', intent: 'Initial' },
        { symbol: c110.occKey, sessionDate: '2026-11-10', price: '1.50', intent: 'Initial' },
        { symbol: 'AAPL', sessionDate: '2026-11-11', price: '106.00', intent: 'Initial' },
        { symbol: c100.occKey, sessionDate: '2026-11-11', price: '7.50', intent: 'Initial' },
      ],
    });
    await h.marketData.save({
      kind: 'AssertUnavailable',
      symbol: c110.occKey,
      sessionDate: '2026-11-11',
    });

    renderCockpit(h, tradeId);
    fireEvent.click(await screen.findByRole('tab', { name: 'Price History' }));
    const histTable = await screen.findByRole('table', { name: 'Price history' });
    expect(within(histTable).getByRole('columnheader', { name: /Long Dec 18 \$100 Call/ })).toBeInTheDocument();
    expect(within(histTable).getByRole('columnheader', { name: /Short Dec 18 \$110 Call/ })).toBeInTheDocument();
    expect(within(histTable).getByRole('columnheader', { name: 'Net Spread' })).toBeInTheDocument();
    expect(within(histTable).getByText('$5.00')).toBeInTheDocument();
    expect(within(histTable).getByText('+$398.00')).toBeInTheDocument();
    expect(within(histTable).getByText('No price')).toBeInTheDocument();
  });
});
