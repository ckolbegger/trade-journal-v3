// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CASH_SECURED_PUT_STRATEGY_ID,
  LONG_CALL_STRATEGY_ID,
} from '../../src/catalog/reference-catalog';
import { ExactNumber, fromDecimalString, fromInteger } from '../../src/shared/exact-number';
import { buildOccOptionKey, type OptionContractSpec } from '../../src/shared/instrument';
import { NewPlanView } from '../../src/ui/trades/NewPlanView';
import { PriceTrack } from '../../src/ui/trades/PriceTrack';
import { RecordExitPanel } from '../../src/ui/trades/RecordExitPanel';
import { TradeDetailCockpit } from '../../src/ui/trades/TradeDetailCockpit';
import { TradesView } from '../../src/ui/trades/TradesView';
import { DailyReviewView } from '../../src/ui/review/DailyReviewView';
import { ReplayOverlay } from '../../src/ui/replay/ReplayOverlay';
import { ser } from '../helpers/builders';
import { snapshotAllStores } from '../helpers/store-snapshot';
import { createTestJournalHarness } from '../helpers/workspace-harness';

afterEach(() => {
  cleanup();
});

async function seedLongCallOpenTrade() {
  const h = await createTestJournalHarness('2026-11-02T15:00:00.000Z');
  const confirm = await h.workflows.confirmPlan({
    accountId: h.accountId,
    strategyId: LONG_CALL_STRATEGY_ID,
    symbol: 'BREN',
    quantity: '4',
    intendedEntryPrice: '3.40',
    contractMode: 'Exact',
    expirationDate: '2026-11-20',
    strike: '100.00',
    exerciseIntent: 'NotAuthorizedInAdvance',
    optionStopPrice: '2.00',
    underlyingStopPrice: '96.00',
    optionTargetPrice: '6.50',
    underlyingTargetPrice: '112.00',
    economicTime: '2026-11-02T15:00:00.000Z',
    planReflection: {
      definitionId: h.planDefId,
      definitionRevision: h.planDefRev,
      thesis: 'Breakout above 100 resistance',
      invalidation: 'Fails back below 96',
    },
  });
  if (confirm.status !== 'Confirmed') {
    throw new Error(`Expected Confirmed plan, got ${confirm.status}`);
  }
  const trade = confirm.postCommit.trade;
  const entry = await h.workflows.recordPositionChange({
    tradeId: trade.id,
    expectedFactRevision: trade.factRevision,
    economicTime: '2026-11-02T15:30:00.000Z',
    executions: [
      {
        side: 'Buy',
        quantity: '4',
        fillPrice: '3.40',
        fee: '4.00',
        plannedLegIntent: 'PlannedLeg',
      },
    ],
    reflection: { kind: 'Defer' },
  });
  if (entry.status !== 'Recorded') {
    throw new Error(`Expected Recorded entry, got ${entry.status}`);
  }
  return { h, tradeId: trade.id, factRevision: entry.postCommit.trade.factRevision, contract: trade.optionContract! };
}

describe('Single-Leg Options UI components', () => {
  it('NewPlanView adapts fields for Long Call (Exact + Objective Criteria) and Cash-Secured Put', async () => {
    const h = await createTestJournalHarness('2026-11-02T15:00:00.000Z');
    const onPlanConfirmed = vi.fn();

    render(
      <NewPlanView
        accountRefreshKey={0}
        catalog={h.catalog}
        journal={h.journal}
        workflows={h.workflows}
        clock={h.clock}
        writable
        onPlanConfirmed={onPlanConfirmed}
        onGoToAccounts={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const strategySelect = await screen.findByLabelText('Strategy');
    fireEvent.change(strategySelect, { target: { value: LONG_CALL_STRATEGY_ID } });

    expect(screen.getByLabelText('Contracts')).toBeInTheDocument();
    expect(screen.getByLabelText('Intended Entry ($)')).toBeInTheDocument();
    expect(screen.getByLabelText('Expiration Date')).toBeInTheDocument();
    expect(screen.getByLabelText('Strike ($)')).toBeInTheDocument();
    expect(screen.getByLabelText('Exercise Intent')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Underlying Symbol'), { target: { value: 'BREN' } });
    fireEvent.change(screen.getByLabelText('Contracts'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Intended Entry ($)'), { target: { value: '3.40' } });
    fireEvent.change(screen.getByLabelText('Expiration Date'), { target: { value: '2026-11-20' } });
    fireEvent.change(screen.getByLabelText('Strike ($)'), { target: { value: '100.00' } });
    fireEvent.change(screen.getByLabelText('Option Stop ($)'), { target: { value: '2.00' } });
    fireEvent.change(screen.getByLabelText('Underlying Target ($)'), { target: { value: '112.00' } });

    expect(screen.getByText(/BREN261120C00100000/)).toBeInTheDocument();
    expect(screen.getByTestId('preview-1r')).toHaveTextContent('$560.00');
    expect(screen.getByTestId('preview-reward')).toHaveTextContent('$3,440.00');

    // Toggle Objective Criteria
    fireEvent.click(screen.getByRole('button', { name: 'Objective Criteria' }));
    expect(screen.getByLabelText('Expiration Rule')).toBeInTheDocument();
    expect(screen.getByLabelText('Strike Rule')).toBeInTheDocument();

    // Switch to Cash-Secured Put
    fireEvent.change(strategySelect, { target: { value: CASH_SECURED_PUT_STRATEGY_ID } });
    expect(screen.getByLabelText('Intended Credit ($)')).toBeInTheDocument();
    expect(screen.queryByLabelText('Exercise Intent')).not.toBeInTheDocument();
  });

  it('PriceTrack renders directional zones, Strike referenceTick, and null entryPrice without inverted or hideEntry props', () => {
    const { container } = render(
      <div>
        <PriceTrack
          symbol="BREN"
          zones={[
            { kind: 'stop', boundary: fromDecimalString('96.00'), direction: 'Below' },
            { kind: 'target', boundary: fromDecimalString('112.00'), direction: 'Above' },
          ]}
          referenceTicks={[{ label: 'Strike', price: fromDecimalString('100.00') }]}
          entryPrice={null}
          currentMark={fromDecimalString('103.60')}
          priorMark={fromDecimalString('102.00')}
          priorLabel="Nov 3"
        />
        <PriceTrack
          symbol="DALE Put ($57.50)"
          zones={[
            { kind: 'stop', boundary: fromDecimalString('4.20'), direction: 'Above' },
            { kind: 'target', boundary: fromDecimalString('0.80'), direction: 'Below' },
          ]}
          entryPrice={fromDecimalString('2.10')}
          currentMark={fromDecimalString('1.50')}
          priorMark={null}
          priorLabel={null}
        />
      </div>,
    );

    const underlyingTrack = screen.getByLabelText('BREN Stop and Target price track');
    expect(within(underlyingTrack).getByText('Strike $100.00')).toBeInTheDocument();
    expect(within(underlyingTrack).queryByText(/Avg/)).not.toBeInTheDocument();

    const shortPutTrack = screen.getByLabelText('DALE Put ($57.50) Stop and Target price track');
    const children = within(shortPutTrack).getByText('Target $0.80').parentElement!.textContent;
    expect(children!.indexOf('Target $0.80')).toBeLessThan(children!.indexOf('Stop $4.20'));
    const shortStopZone = shortPutTrack.querySelector('[class*="zoneStop"]') as HTMLElement;
    expect(shortStopZone.style.right).toBe('0%');
    expect(container.querySelectorAll('[title*="Strike"]').length).toBe(1);
  });

  it('TradesView displays option contract subtitle, cts unit, and Settlement Due warning badge', async () => {
    const h = await createTestJournalHarness('2026-11-23T15:00:00.000Z');
    const confirm = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'BREN',
      quantity: '4',
      intendedEntryPrice: '3.40',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '100.00',
      optionStopPrice: '2.00',
      optionTargetPrice: '6.50',
      economicTime: '2026-11-02T15:00:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Setup',
        invalidation: 'Invalid',
      },
    });
    if (confirm.status !== 'Confirmed') throw new Error('confirm failed');
    const entry = await h.workflows.recordPositionChange({
      tradeId: confirm.postCommit.trade.id,
      expectedFactRevision: confirm.postCommit.trade.factRevision,
      economicTime: '2026-11-02T15:30:00.000Z',
      executions: [{ side: 'Buy', quantity: '4', fillPrice: '3.40', fee: '0.00', plannedLegIntent: 'PlannedLeg' }],
      reflection: { kind: 'Defer' },
    });
    if (entry.status !== 'Recorded') throw new Error('entry failed');

    render(
      <TradesView
        views={h.views}
        refreshKey={0}
        onSelectTrade={vi.fn()}
        onNewPlan={vi.fn()}
      />,
    );

    const table = await screen.findByRole('table', { name: 'Trades list' });
    expect(within(table).getByText(/Nov 20 \$100 Call · Long Call/)).toBeInTheDocument();
    expect(within(table).getByText(/4 \/ 4 cts @ \$3\.40/)).toBeInTheDocument();
    expect(within(table).getAllByText('Settlement Due').length).toBeGreaterThanOrEqual(1);
  });

  it('TradeDetailCockpit displays option contract details, Today dual marks & tracks, and Closed Option Disposition Timing', async () => {
    const { h, tradeId, contract } = await seedLongCallOpenTrade();
    h.clock.setIso('2026-11-04T21:30:00.000Z');
    await h.marketData.save({ kind: 'SaveManualMark', symbol: 'BREN', sessionDate: '2026-11-04', price: '103.60', intent: 'Initial' });
    await h.marketData.save({ kind: 'SaveManualMark', symbol: contract.occKey, sessionDate: '2026-11-04', price: '4.13', intent: 'Initial' });

    render(
      <TradeDetailCockpit
        tradeId={tradeId}
        views={h.views}
        catalog={h.catalog}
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

    const heading = await screen.findByRole('heading', { name: 'BREN' });
    expect(heading).toBeInTheDocument();
    const rail = screen.getByLabelText('Trade state of play');
    expect(within(rail).getByText(/BREN 20 Nov 2026 \$100 Call/)).toBeInTheDocument();
    expect(within(rail).getByText(/4 of 4 contracts open/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Today' }));
    const marksTable = screen.getByRole('table', { name: 'Today mark comparison' });
    expect(within(marksTable).getByText('BREN Mark')).toBeInTheDocument();
    expect(within(marksTable).getByText('Call Mark')).toBeInTheDocument();
    expect(screen.getByLabelText('BREN Stop and Target price track')).toBeInTheDocument();
    expect(screen.getByLabelText(/BREN 20 Nov 2026 \$100 Call Stop and Target price track/)).toBeInTheDocument();

    // Record exit panel opens cleanly with contract labels
    fireEvent.click(screen.getByRole('button', { name: 'Record exit' }));
    expect(screen.getByLabelText('Contracts to Sell')).toBeInTheDocument();
  });

  it('DailyReviewView renders grouped option Marks row and prompts "Worth nothing?" on $0.00 pre-expiration', async () => {
    const { h, contract } = await seedLongCallOpenTrade();
    h.clock.setIso('2026-11-04T21:30:00.000Z');
    await h.marketData.save({ kind: 'SaveManualMark', symbol: 'BREN', sessionDate: '2026-11-04', price: '101.50', intent: 'Initial' });

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        catalog={h.catalog}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={0}
        writable
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const marksTable = await screen.findByRole('table', { name: 'Closing marks grid' });
    expect(within(marksTable).getByText(/Nov 20.*\$100 Call|20 Nov.*\$100 Call/)).toBeInTheDocument();

    const optInput = screen.getByLabelText(`${contract.occKey} closing mark`);
    fireEvent.change(optInput, { target: { value: '0.00' } });

    expect(await within(marksTable).findByText('Worth nothing?')).toBeInTheDocument();
    expect(within(marksTable).getByRole('button', { name: 'Yes, $0.00' })).toBeInTheDocument();
    expect(within(marksTable).getByRole('button', { name: 'Retype' })).toBeInTheDocument();
  });

  it('DailyReviewView shows Settlement Due block on expired contract without Hold/Exit choice buttons', async () => {
    const { h } = await seedLongCallOpenTrade();
    // Advance past Nov 20, 2026 expiration
    h.clock.setIso('2026-11-23T21:30:00.000Z');

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        catalog={h.catalog}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={0}
        writable
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const openTradesRegion = await screen.findByRole('region', { name: 'Open trades to review' });
    fireEvent.click(within(openTradesRegion).getByRole('button', { name: /BREN/ }));

    await waitFor(() => {
      expect(within(openTradesRegion).getByText(/Contract expired Fri, Nov 20/)).toBeInTheDocument();
    });
    expect(within(openTradesRegion).queryByRole('group', { name: 'Action choice' })).not.toBeInTheDocument();
    expect(within(openTradesRegion).getAllByRole('button', { name: 'Record exit / settlement' }).length).toBeGreaterThanOrEqual(1);
  });

  it('ReplayOverlay renders Option Call Mark, Expiration countdown, and Strike ref line in CorridorChart', async () => {
    const { h, tradeId, contract } = await seedLongCallOpenTrade();
    h.clock.setIso('2026-11-04T21:30:00.000Z');
    await h.marketData.save({ kind: 'SaveManualMark', symbol: 'BREN', sessionDate: '2026-11-04', price: '103.60', intent: 'Initial' });
    await h.marketData.save({ kind: 'SaveManualMark', symbol: contract.occKey, sessionDate: '2026-11-04', price: '4.13', intent: 'Initial' });

    const replayRes = await h.views.replayTrade(tradeId);
    expect(replayRes.status).toBe('Ready');
    if (replayRes.status !== 'Ready') throw new Error('not ready');

    render(
      <ReplayOverlay
        view={replayRes.view}
        returnLabel="Back to Trade"
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText(/Long 4 Nov 20 \$100 Call/)).toBeInTheDocument();
    const readout = screen.getByLabelText('Session readout');
    expect(within(readout).getByText('Call Mark')).toBeInTheDocument();
    expect(within(readout).getByText('$4.13')).toBeInTheDocument();
    expect(within(readout).getByText('Expiration')).toBeInTheDocument();
    expect(within(readout).getByText(/sessions left/)).toBeInTheDocument();
    expect(screen.getByText('Strike $100.00')).toBeInTheDocument();

    const table = screen.getByRole('table', { name: 'Replay sessions' });
    expect(within(table).getByText('Call Mark')).toBeInTheDocument();
  });

  it('TradeDetailCockpit RecordEntryPanel prompts Expiration & Strike for Objective Criteria trade', async () => {
    const h = await createTestJournalHarness('2026-11-02T15:00:00.000Z');
    const confirm = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'CORV',
      quantity: '2',
      intendedEntryPrice: '3.00',
      contractMode: 'ObjectiveCriteria',
      expirationRule: '30-45 DTE monthly',
      strikeRule: 'ATM Call',
      optionStopPrice: '1.50',
      optionTargetPrice: '6.00',
      economicTime: '2026-11-02T15:00:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Trend continuation',
        invalidation: 'Stop hit',
      },
    });
    if (confirm.status !== 'Confirmed') throw new Error('confirm failed');

    render(
      <TradeDetailCockpit
        tradeId={confirm.postCommit.trade.id}
        views={h.views}
        catalog={h.catalog}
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

    expect(await screen.findByText(/Criteria: 30-45 DTE monthly · ATM Call/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Record entry' }));
    expect(screen.getByLabelText('Contract Expiration Date')).toBeInTheDocument();
    expect(screen.getByLabelText('Contract Strike ($)')).toBeInTheDocument();

    const occSpec: OptionContractSpec = {
      underlyingSymbol: 'CORV',
      expirationDate: '2026-12-18',
      strike: ser('50.00'),
      right: 'Call',
      multiplier: 100,
      occKey: buildOccOptionKey({
        underlyingSymbol: 'CORV',
        expirationDate: '2026-12-18',
        strike: ExactNumber.fromDecimalString('50.00'),
        right: 'Call',
      })!,
    };
    expect(occSpec.occKey).toBe('CORV261218C00050000');
  });

  it('DailyReviewView keeps "no Mark yet" unfaded and renders "Expired <date>" without negative sessions when past expiration', async () => {
    const { h } = await seedLongCallOpenTrade();
    h.clock.setIso('2026-11-02T22:00:00.000Z');

    // Pre-mark Check: "no Mark yet" meter wrapper must not carry faded opacity class
    const { unmount } = render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        catalog={h.catalog}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={0}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onOpenCloseReview={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );
    const noMarkEl = await screen.findByText('no Mark yet');
    expect(noMarkEl.parentElement?.className ?? '').not.toMatch(/faded/);
    unmount();

    // Advance past Fri Nov 20 expiration to Mon Nov 23 and add Mon Nov 16 mark for prior context
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'BREN',
      sessionDate: '2026-11-16',
      price: '105.00',
      intent: 'Initial',
    });
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'BREN261120C00100000',
      sessionDate: '2026-11-16',
      price: '7.00',
      intent: 'Initial',
    });
    h.clock.setIso('2026-11-23T22:00:00.000Z');

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        catalog={h.catalog}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={1}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onOpenCloseReview={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const tradesSection = await screen.findByRole('region', { name: 'Open trades to review' });
    fireEvent.click(within(tradesSection).getByRole('button', { name: /BREN/ }));
    expect(await screen.findByText('Expired Fri, Nov 20')).toBeInTheDocument();
    expect(screen.queryByText(/-1 trading sessions/)).not.toBeInTheDocument();
  });

  it('TradeDetailCockpit keeps Conditions list unfaded on prior Marks and makes Lot Matches table region focusable', async () => {
    const { h, tradeId } = await seedLongCallOpenTrade();
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'BREN',
      sessionDate: '2026-11-02',
      price: '101.00',
      intent: 'Initial',
    });
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'BREN261120C00100000',
      sessionDate: '2026-11-02',
      price: '4.10',
      intent: 'Initial',
    });
    // Advance past Nov 2 so Cockpit renders prior-session fallback Conditions
    h.clock.setIso('2026-11-04T22:00:00.000Z');
    const { unmount } = render(
      <TradeDetailCockpit
        tradeId={tradeId}
        views={h.views}
        catalog={h.catalog}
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

    const condHeading = await screen.findByRole('heading', { name: 'Conditions' });
    const condList = condHeading.closest('div')?.parentElement?.querySelector('ul');
    expect(condList).not.toBeNull();
    expect(condList?.className ?? '').not.toMatch(/faded/);
    unmount();

    // Close trade so Lot Matches table renders inside focusable region
    await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 2,
      economicTime: '2026-11-23T15:00:00.000Z',
      executions: [
        { side: 'Sell', quantity: '4', fillPrice: '0.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      closeReasonId: h.closeReasonIds.timeBasedExit,
      reflection: { kind: 'Defer' },
    });
    render(
      <TradeDetailCockpit
        tradeId={tradeId}
        views={h.views}
        catalog={h.catalog}
        journal={h.journal}
        workflows={h.workflows}
        clock={h.clock}
        writable
        refreshKey={1}
        onBack={vi.fn()}
        onGoToReview={vi.fn()}
        onOpenReplay={vi.fn()}
        onTradeMutated={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );
    const positionTab = await screen.findByRole('tab', { name: 'Position' });
    fireEvent.click(positionTab);
    const lotRegion = await screen.findByRole('region', { name: 'Lot Matches table' });
    expect(lotRegion).toHaveAttribute('tabindex', '0');
  });

  it('DailyReviewView automatically prompts for both prior unmarked session (Mon, Nov 23) and current session (Tue, Nov 24) and saves/acks both', async () => {
    const h = await createTestJournalHarness('2026-11-24T22:00:00.000Z');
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
      economicTime: '2026-11-23T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Backdated Nov 23 open',
        invalidation: 'Stop hit',
      },
    });
    if (conf.status !== 'Confirmed') throw new Error('confirm failed');
    await h.workflows.recordPositionChange({
      tradeId: conf.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-23T15:00:00.000Z',
      executions: [
        { side: 'Buy', quantity: '1', fillPrice: '5.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        catalog={h.catalog}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={0}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onOpenCloseReview={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const marksTable = await screen.findByRole('table', { name: 'Closing marks grid' });
    expect(
      within(marksTable).getByRole('columnheader', { name: 'Mon, Nov 23 close' }),
    ).toBeInTheDocument();
    expect(
      within(marksTable).getByRole('columnheader', { name: 'Tue, Nov 24 close' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add them' })).not.toBeInTheDocument();

    // Mark NVDA261218C00150000 as Can't get a price for Mon, Nov 23, then Undo it
    fireEvent.click(
      screen.getByRole('button', {
        name: "Can't get a price for NVDA261218C00150000 Mon, Nov 23",
      }),
    );
    const undoBtn = await screen.findByRole('button', {
      name: 'Undo no price for NVDA261218C00150000 Mon, Nov 23',
    });
    fireEvent.click(undoBtn);
    await waitFor(() =>
      expect(
        screen.getByLabelText('NVDA261218C00150000 closing mark Mon, Nov 23'),
      ).toBeInTheDocument(),
    );

    // Fill BOTH Mon, Nov 23 AND Tue, Nov 24 marks for stock and option, then click Save Marks once
    fireEvent.change(screen.getByLabelText('NVDA closing mark Mon, Nov 23'), {
      target: { value: '148.00' },
    });
    fireEvent.change(screen.getByLabelText('NVDA closing mark', { exact: true }), {
      target: { value: '150.00' },
    });
    fireEvent.change(screen.getByLabelText('NVDA261218C00150000 closing mark Mon, Nov 23'), {
      target: { value: '5.10' },
    });
    fireEvent.change(screen.getByLabelText('NVDA261218C00150000 closing mark', { exact: true }), {
      target: { value: '5.60' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Marks' }));

    expect(await screen.findByText(/1 · Marks saved for Tue, Nov 24/)).toBeInTheDocument();
  });

  it('runs sanity check on prior-session Mark drafts (skippedDrafts), blocks save, and saves after accepting suggestion', async () => {
    const h = await createTestJournalHarness('2026-11-24T22:00:00.000Z');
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
      economicTime: '2026-11-23T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Prior session sanity check',
        invalidation: 'Stop',
      },
    });
    if (conf.status !== 'Confirmed') throw new Error('confirm failed');
    await h.workflows.recordPositionChange({
      tradeId: conf.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-23T15:00:00.000Z',
      executions: [
        { side: 'Buy', quantity: '1', fillPrice: '5.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        catalog={h.catalog}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={0}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onOpenCloseReview={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const marksTable = await screen.findByRole('table', { name: 'Closing marks grid' });
    // Enter a 10x decimal slip (50.00 vs 5.00 entry fallback) on prior session Mon, Nov 23
    fireEvent.change(
      within(marksTable).getByLabelText('NVDA261218C00150000 closing mark Mon, Nov 23'),
      { target: { value: '50.00' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save Marks' }));

    // Save must be blocked and inline decimal-slip confirmation must appear
    const useBtn = await within(marksTable).findByRole('button', { name: 'Use $5.00' });
    expect(within(marksTable).getByText(/Mon, Nov 23: \$5\.00 or \$50\.00\?/)).toBeInTheDocument();

    // Fill remaining required marks cleanly, then accept suggested $5.00
    fireEvent.change(within(marksTable).getByLabelText('NVDA closing mark Mon, Nov 23'), {
      target: { value: '148.00' },
    });
    fireEvent.change(within(marksTable).getByLabelText('NVDA closing mark', { exact: true }), {
      target: { value: '150.00' },
    });
    fireEvent.change(
      within(marksTable).getByLabelText('NVDA261218C00150000 closing mark', { exact: true }),
      { target: { value: '5.40' } },
    );
    fireEvent.click(useBtn);

    expect(await screen.findByText(/1 · Marks saved for Tue, Nov 24/)).toBeInTheDocument();
  });

  it('surfaces evaluation.partial missing instrument, date, and Breached condition in Cockpit and DailyReviewView', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const conf = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: LONG_CALL_STRATEGY_ID,
      symbol: 'NVDA',
      quantity: '1',
      intendedEntryPrice: '5.00',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '150',
      optionStopPrice: '2.50',
      underlyingStopPrice: '140.00',
      optionTargetPrice: '10.00',
      economicTime: '2026-11-12T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Partial details check',
        invalidation: 'Stop below 140',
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

    // Underlying breaches $140 Stop at $138, Option Mark missing
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'NVDA',
      sessionDate: '2026-11-12',
      price: '138.00',
      intent: 'Initial',
    });

    const { unmount } = render(
      <TradeDetailCockpit
        tradeId={tradeId}
        views={h.views}
        catalog={h.catalog}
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

    fireEvent.click(await screen.findByRole('tab', { name: 'Today' }));
    const todayPanel = await screen.findByRole('tabpanel', { name: 'Today' });
    expect(within(todayPanel).getByText(/Missing for Thu, Nov 12: Option Mark/)).toBeInTheDocument();
    expect(within(todayPanel).getByText(/Stop Breached/)).toBeInTheDocument();
    unmount();

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        catalog={h.catalog}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={0}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onOpenCloseReview={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const openTrades = await screen.findByRole('region', { name: 'Open trades to review' });
    fireEvent.click(within(openTrades).getByRole('button', { name: /NVDA/ }));
    expect(within(openTrades).getByText(/Missing for Thu, Nov 12: Option Mark/)).toBeInTheDocument();
    expect(
      within(openTrades).getByText(/Stop Breached: NVDA at or below \$140\.00/),
    ).toBeInTheDocument();
  });

  it('renders "I bought back: record it" for Short options in stale-Exit banner', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const conf = await h.workflows.confirmPlan({
      accountId: h.accountId,
      strategyId: CASH_SECURED_PUT_STRATEGY_ID,
      symbol: 'CORV',
      quantity: '2',
      intendedEntryPrice: '2.50',
      contractMode: 'Exact',
      expirationDate: '2026-11-20',
      strike: '80',
      optionStopPrice: '4.50',
      optionTargetPrice: '1.00',
      economicTime: '2026-11-12T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'CSP stale exit label',
        invalidation: 'Stop at 4.50',
      },
    });
    if (conf.status !== 'Confirmed') throw new Error('confirm failed');
    const tradeId = conf.postCommit.trade.id;

    await h.workflows.recordPositionChange({
      tradeId,
      expectedFactRevision: 1,
      economicTime: '2026-11-12T15:00:00.000Z',
      executions: [
        { side: 'Sell', quantity: '2', fillPrice: '2.50', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });

    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'CORV',
      sessionDate: '2026-11-12',
      price: '79.00',
      intent: 'Initial',
    });
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'CORV261120P00080000',
      sessionDate: '2026-11-12',
      price: '3.00',
      intent: 'Initial',
    });

    const rev12 = await h.dailyReview.open('2026-11-12');
    const exitSaved = await h.dailyReview.save({
      kind: 'SaveTradeAction',
      reviewDate: '2026-11-12',
      tradeId,
      action: 'Exit',
      reason: 'Weakness at resistance.',
      conviction: 4,
      expectedSnapshot: rev12.expectedSnapshot,
    });
    expect(exitSaved.status).toBe('Saved');

    // Day 2: still open after prior Exit action -> stale-Exit prompt for Short option
    h.clock.setIso('2026-11-13T22:00:00.000Z');
    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        catalog={h.catalog}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={0}
        writable={true}
        onReviewMutated={vi.fn()}
        onInspectTrade={vi.fn()}
        onOpenReplay={vi.fn()}
        onOpenCloseReview={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    const openTrades = await screen.findByRole('region', { name: 'Open trades to review' });
    fireEvent.click(within(openTrades).getByRole('button', { name: /CORV/ }));
    expect(
      within(openTrades).getByRole('button', { name: 'I bought back: record it' }),
    ).toBeInTheDocument();
  });

  it('RecordExitPanel displays Follows the Plan (at the Target) for Cash-Secured Put exit at target', async () => {
    const h = await createTestJournalHarness('2026-11-12T16:00:00.000Z');
    render(
      <RecordExitPanel
        tradeId="trd-csp-exit-test"
        symbol="CORV"
        instrumentKind="Option"
        positionSide="Short"
        closingSide="Buy"
        contractLabel="CORV 20 Nov 2026 $80 Put"
        expectedFactRevision={1}
        openSharesDisplay="1"
        openShares={fromInteger(1)}
        closeReasons={[]}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        writable={true}
        stopPrice={fromDecimalString('6.00')}
        targetPrice={fromDecimalString('1.50')}
        onSuccess={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    const fillInput = await screen.findByLabelText('Fill Price ($)');
    fireEvent.change(fillInput, { target: { value: '1.50' } });

    expect(screen.getByText('Follows the Plan:')).toBeInTheDocument();
    expect(screen.getByText(/all 1 contracts, at the Target\./)).toBeInTheDocument();
  });

  async function seedBackdatedNvdaCallHarness() {
    const h = await createTestJournalHarness('2026-11-24T22:00:00.000Z');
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
      economicTime: '2026-11-23T14:45:00.000Z',
      planReflection: {
        definitionId: h.planDefId,
        definitionRevision: h.planDefRev,
        thesis: 'Atomic batch Marks harness',
        invalidation: 'Stop hit',
      },
    });
    if (conf.status !== 'Confirmed') throw new Error('confirm failed');
    await h.workflows.recordPositionChange({
      tradeId: conf.postCommit.trade.id,
      expectedFactRevision: 1,
      economicTime: '2026-11-23T15:00:00.000Z',
      executions: [
        { side: 'Buy', quantity: '1', fillPrice: '5.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
      ],
      reflection: { kind: 'Defer' },
    });
    return h;
  }

  describe('D9R-12 DailyReviewView atomic batch Marks save', () => {

    it('calls marketData.save exactly once with SaveManualMarkBatch and reloads dailyReview.open once when saving skipped + today Stock & Option Marks', async () => {
      const h = await seedBackdatedNvdaCallHarness();
      const saveSpy = vi.spyOn(h.marketData, 'save');
      const openSpy = vi.spyOn(h.dailyReview, 'open');

      render(
        <DailyReviewView
          dailyReview={h.dailyReview}
          marketData={h.marketData}
          catalog={h.catalog}
          workflows={h.workflows}
          journal={h.journal}
          clock={h.clock}
          refreshKey={0}
          writable={true}
          onReviewMutated={vi.fn()}
          onInspectTrade={vi.fn()}
          onOpenReplay={vi.fn()}
          onOpenCloseReview={vi.fn()}
          onDirtyChange={vi.fn()}
        />,
      );

      await screen.findByRole('table', { name: 'Closing marks grid' });
      expect(openSpy).toHaveBeenCalledTimes(1);

      fireEvent.change(screen.getByLabelText('NVDA closing mark Mon, Nov 23'), {
        target: { value: '148.00' },
      });
      fireEvent.change(screen.getByLabelText('NVDA closing mark', { exact: true }), {
        target: { value: '150.00' },
      });
      fireEvent.change(screen.getByLabelText('NVDA261218C00150000 closing mark Mon, Nov 23'), {
        target: { value: '5.10' },
      });
      fireEvent.change(screen.getByLabelText('NVDA261218C00150000 closing mark', { exact: true }), {
        target: { value: '5.60' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Save Marks' }));

      expect(await screen.findByText(/1 · Marks saved for Tue, Nov 24/)).toBeInTheDocument();
      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect(saveSpy).toHaveBeenCalledWith({
        kind: 'SaveManualMarkBatch',
        entries: expect.arrayContaining([
          { symbol: 'NVDA', sessionDate: '2026-11-23', price: '148.00', intent: 'Initial' },
          { symbol: 'NVDA', sessionDate: '2026-11-24', price: '150.00', intent: 'Initial' },
          {
            symbol: 'NVDA261218C00150000',
            sessionDate: '2026-11-23',
            price: '5.10',
            intent: 'Initial',
          },
          {
            symbol: 'NVDA261218C00150000',
            sessionDate: '2026-11-24',
            price: '5.60',
            intent: 'Initial',
          },
        ]),
      });
      expect(openSpy).toHaveBeenCalledTimes(2);
    });

    it('surfaces inline outlier confirmation without writing any Mark to MarketData when one cell is >+100%, then commits entire batch once confirmed', async () => {
      const h = await seedBackdatedNvdaCallHarness();
      const saveSpy = vi.spyOn(h.marketData, 'save');
      const before = await snapshotAllStores(h.persistence);

      render(
        <DailyReviewView
          dailyReview={h.dailyReview}
          marketData={h.marketData}
          catalog={h.catalog}
          workflows={h.workflows}
          journal={h.journal}
          clock={h.clock}
          refreshKey={0}
          writable={true}
          onReviewMutated={vi.fn()}
          onInspectTrade={vi.fn()}
          onOpenReplay={vi.fn()}
          onOpenCloseReview={vi.fn()}
          onDirtyChange={vi.fn()}
        />,
      );

      const marksTable = await screen.findByRole('table', { name: 'Closing marks grid' });
      fireEvent.change(within(marksTable).getByLabelText('NVDA closing mark Mon, Nov 23'), {
        target: { value: '148.00' },
      });
      fireEvent.change(within(marksTable).getByLabelText('NVDA closing mark', { exact: true }), {
        target: { value: '150.00' },
      });
      fireEvent.change(
        within(marksTable).getByLabelText('NVDA261218C00150000 closing mark Mon, Nov 23'),
        { target: { value: '5.10' } },
      );
      fireEvent.change(
        within(marksTable).getByLabelText('NVDA261218C00150000 closing mark', { exact: true }),
        { target: { value: '15.00' } }, // +194% vs 5.10 -> ConfirmOutlier
      );
      fireEvent.click(screen.getByRole('button', { name: 'Save Marks' }));

      const confirmBtn = await within(marksTable).findByRole('button', { name: 'Confirm 15.00' });
      expect(saveSpy).not.toHaveBeenCalled();
      expect(await snapshotAllStores(h.persistence)).toEqual(before);

      fireEvent.click(confirmBtn);
      expect(await screen.findByText(/1 · Marks saved for Tue, Nov 24/)).toBeInTheDocument();
      expect(saveSpy).toHaveBeenCalledTimes(1);
    });

    it('preserves all unsaved draft inputs if SaveManualMarkBatch returns Rejected or RuntimeNotWritable', async () => {
      const h = await seedBackdatedNvdaCallHarness();
      const saveSpy = vi.spyOn(h.marketData, 'save').mockResolvedValueOnce({
        status: 'RuntimeNotWritable',
        reason: 'RecoveryOnly',
        failedChecks: ['service_worker_control'],
      });

      render(
        <DailyReviewView
          dailyReview={h.dailyReview}
          marketData={h.marketData}
          catalog={h.catalog}
          workflows={h.workflows}
          journal={h.journal}
          clock={h.clock}
          refreshKey={0}
          writable={true}
          onReviewMutated={vi.fn()}
          onInspectTrade={vi.fn()}
          onOpenReplay={vi.fn()}
          onOpenCloseReview={vi.fn()}
          onDirtyChange={vi.fn()}
        />,
      );

      await screen.findByRole('table', { name: 'Closing marks grid' });
      const nvdaMon = screen.getByLabelText('NVDA closing mark Mon, Nov 23') as HTMLInputElement;
      const nvdaTue = screen.getByLabelText('NVDA closing mark', {
        exact: true,
      }) as HTMLInputElement;
      fireEvent.change(nvdaMon, { target: { value: '148.00' } });
      fireEvent.change(nvdaTue, { target: { value: '150.00' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save Marks' }));

      expect(await screen.findByText('Write blocked: runtime is RecoveryOnly.')).toBeInTheDocument();
      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect(saveSpy).toHaveBeenCalledWith({
        kind: 'SaveManualMarkBatch',
        entries: expect.arrayContaining([
          { symbol: 'NVDA', sessionDate: '2026-11-23', price: '148.00', intent: 'Initial' },
          { symbol: 'NVDA', sessionDate: '2026-11-24', price: '150.00', intent: 'Initial' },
        ]),
      });
      expect(nvdaMon.value).toBe('148.00');
      expect(nvdaTue.value).toBe('150.00');
    });
  });

  describe('D9R-20 Grounded Review UI Bug Fixes', () => {
    it('DailyReviewView keeps Closing Marks grid open after pressing Enter on a single row', async () => {
      const h = await seedBackdatedNvdaCallHarness();
      render(
        <DailyReviewView
          dailyReview={h.dailyReview}
          marketData={h.marketData}
          catalog={h.catalog}
          workflows={h.workflows}
          journal={h.journal}
          clock={h.clock}
          refreshKey={0}
          writable={true}
          onReviewMutated={vi.fn()}
          onInspectTrade={vi.fn()}
          onOpenReplay={vi.fn()}
          onOpenCloseReview={vi.fn()}
          onDirtyChange={vi.fn()}
        />,
      );

      const marksTable = await screen.findByRole('table', { name: 'Closing marks grid' });
      const nvdaTue = within(marksTable).getByLabelText('NVDA closing mark', { exact: true });
      fireEvent.change(nvdaTue, { target: { value: '150.00' } });
      fireEvent.keyDown(nvdaTue, { key: 'Enter' });

      await waitFor(() => {
        expect(screen.getByRole('table', { name: 'Closing marks grid' })).toBeInTheDocument();
      });
      // Other rows still need Marks, so edit grid stayed open
      expect(
        screen.getByLabelText('NVDA261218C00150000 closing mark', { exact: true }),
      ).toBeInTheDocument();
    });

    it('DailyReviewView shows inline feedback when clicking Save Marks after clearing a saved Mark cell, and hides "Can\'t get a price" when editing a saved today Mark', async () => {
      const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
      await h.openLongStock({
        symbol: 'NVDA',
        entry: '140.00',
        stop: '132.00',
        target: '160.00',
        economicTime: '2026-11-12T15:00:00.000Z',
        fillPrice: '140.00',
      });
      await h.marketData.save({
        kind: 'SaveManualMark',
        symbol: 'NVDA',
        sessionDate: '2026-11-12',
        price: '145.00',
        intent: 'Initial',
      });

      render(
        <DailyReviewView
          dailyReview={h.dailyReview}
          marketData={h.marketData}
          catalog={h.catalog}
          workflows={h.workflows}
          journal={h.journal}
          clock={h.clock}
          refreshKey={0}
          writable={true}
          onReviewMutated={vi.fn()}
          onInspectTrade={vi.fn()}
          onOpenReplay={vi.fn()}
          onOpenCloseReview={vi.fn()}
          onDirtyChange={vi.fn()}
        />,
      );

      fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
      const marksTable = await screen.findByRole('table', { name: 'Closing marks grid' });
      const nvdaInput = within(marksTable).getByLabelText('NVDA closing mark', { exact: true });
      // Saved row: "Can't get a price" should not render
      expect(within(marksTable).queryByRole('button', { name: "Can't get a price" })).not.toBeInTheDocument();

      fireEvent.change(nvdaInput, { target: { value: '' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save Marks' }));

      expect(
        await screen.findByText('Enter a Mark price to save (blank cells do not clear a saved Mark).'),
      ).toBeInTheDocument();
    });

    it('DailyReviewView treats Decline… toggle on Close Review as clean until reason text is entered', async () => {
      const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
      const openTrade = await h.openLongStock({
        symbol: 'NVDA',
        entry: '140.00',
        stop: '132.00',
        target: '160.00',
        economicTime: '2026-11-12T15:00:00.000Z',
        fillPrice: '140.00',
      });
      h.clock.setIso('2026-11-13T22:00:00.000Z');
      await h.closeLongStock({
        tradeId: openTrade.tradeId,
        expectedFactRevision: openTrade.factRevision,
        economicTime: '2026-11-13T15:00:00.000Z',
        fillPrice: '160.00',
        closeReasonId: h.closeReasonIds.targetReached,
      });

      const onDirtyChange = vi.fn();
      render(
        <DailyReviewView
          dailyReview={h.dailyReview}
          marketData={h.marketData}
          catalog={h.catalog}
          workflows={h.workflows}
          journal={h.journal}
          clock={h.clock}
          refreshKey={0}
          writable={true}
          onReviewMutated={vi.fn()}
          onInspectTrade={vi.fn()}
          onOpenReplay={vi.fn()}
          onOpenCloseReview={vi.fn()}
          onDirtyChange={onDirtyChange}
        />,
      );

      const closedRegion = await screen.findByRole('region', { name: 'Closed trades' });
      fireEvent.click(within(closedRegion).getByRole('button', { name: /NVDA/ }));
      onDirtyChange.mockClear();

      fireEvent.click(within(closedRegion).getByRole('button', { name: 'Decline…' }));
      expect(onDirtyChange).not.toHaveBeenCalledWith(true);

      const whyBox = within(closedRegion).getByLabelText(/Why\?/);
      fireEvent.change(whyBox, { target: { value: 'Covered in weekly notes' } });
      expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    });

    it('PriceTrack omits entry marker and excludes it from axis bounds when entryPrice is null', () => {
      const { container } = render(
        <PriceTrack
          symbol="NVDA"
          zones={[
            { kind: 'stop', boundary: fromDecimalString('140.00'), direction: 'Below' },
            { kind: 'target', boundary: fromDecimalString('160.00'), direction: 'Above' },
          ]}
          entryPrice={null}
          currentMark={fromDecimalString('150.00')}
          priorMark={null}
          priorLabel={null}
        />,
      );

      const targetEdge = container.querySelector('[class*="edgeTarget"]') as HTMLElement;
      expect(parseFloat(targetEdge.style.left)).toBeGreaterThan(80);
      expect(container.querySelector('[class*="mkEntry"]')).toBeNull();
      expect(screen.queryByText(/Avg/)).not.toBeInTheDocument();
    });

    it('TradeDetailCockpit derives Underlying PriceTrack zone direction directly from condition direction', async () => {
      const h = await createTestJournalHarness('2026-11-02T22:00:00.000Z');
      const conf = await h.workflows.confirmPlan({
        accountId: h.accountId,
        strategyId: CASH_SECURED_PUT_STRATEGY_ID,
        symbol: 'DALE',
        quantity: '2',
        intendedEntryPrice: '2.10',
        contractMode: 'Exact',
        expirationDate: '2026-11-20',
        strike: '57.50',
        optionStopPrice: '4.20',
        underlyingStopPrice: '55.00',
        optionTargetPrice: '0.80',
        underlyingTargetPrice: '62.00',
        economicTime: '2026-11-02T15:00:00.000Z',
        planReflection: {
          definitionId: h.planDefId,
          definitionRevision: h.planDefRev,
          thesis: 'CSP direction check',
          invalidation: 'Stop check',
        },
      });
      if (conf.status !== 'Confirmed') throw new Error('confirm failed');
      const tradeId = conf.postCommit.trade.id;
      await h.workflows.recordPositionChange({
        tradeId,
        expectedFactRevision: 1,
        economicTime: '2026-11-02T15:30:00.000Z',
        executions: [
          { side: 'Sell', quantity: '2', fillPrice: '2.10', fee: '0', plannedLegIntent: 'PlannedLeg' },
        ],
        reflection: { kind: 'Defer' },
      });
      await h.marketData.save({ kind: 'SaveManualMark', symbol: 'DALE', sessionDate: '2026-11-02', price: '58.00', intent: 'Initial' });
      await h.marketData.save({ kind: 'SaveManualMark', symbol: 'DALE261120P00057500', sessionDate: '2026-11-02', price: '1.90', intent: 'Initial' });

      const realDetail = (await h.views.getTradeDetail(tradeId))!;
      const flippedDetail = {
        ...realDetail,
        trade: {
          ...realDetail.trade,
          planConditions: (realDetail.trade.planConditions ?? []).map((c) =>
            c.target === 'Underlying' && c.role === 'Stop'
              ? { ...c, direction: 'AtOrAbove' as const }
              : c,
          ),
        },
      };
      vi.spyOn(h.views, 'getTradeDetail').mockResolvedValueOnce(flippedDetail);

      render(
        <TradeDetailCockpit
          tradeId={tradeId}
          views={h.views}
          catalog={h.catalog}
          journal={h.journal}
          workflows={h.workflows}
          clock={h.clock}
          writable
          refreshKey={0}
          onBack={vi.fn()}
          onGoToReview={vi.fn()}
          onTradeMutated={vi.fn()}
          onOpenReplay={vi.fn()}
          onDirtyChange={vi.fn()}
        />,
      );

      fireEvent.click(await screen.findByRole('tab', { name: 'Today' }));
      const underlyingTrack = await screen.findByLabelText('DALE Stop and Target price track');
      const stopZone = underlyingTrack.querySelector('[class*="zoneStop"]') as HTMLElement;
      const targetZone = underlyingTrack.querySelector('[class*="zoneTarget"]') as HTMLElement;
      expect(stopZone.style.right).toBe('0%');
      expect(stopZone.style.borderRadius).toBe('0 999px 999px 0');
      expect(targetZone.style.right).toBe('0%');
      expect(targetZone.style.borderRadius).toBe('0 999px 999px 0');
      const text = within(underlyingTrack).getByText('Target $62.00').parentElement!.textContent ?? '';
      expect(text.indexOf('Stop $55.00')).toBeLessThan(text.indexOf('Target $62.00'));
    });

    it('TradeDetailCockpit sets Stop Above and Target Below for Short stock PriceTrack', async () => {
      const h = await createTestJournalHarness('2026-11-02T22:00:00.000Z');
      const conf = await h.workflows.confirmPlan({
        accountId: h.accountId,
        strategyId: h.strategyId,
        symbol: 'AXIO',
        quantity: '10',
        intendedEntryPrice: '50.00',
        stopPrice: '45.00',
        targetPrice: '55.00',
        economicTime: '2026-11-02T15:00:00.000Z',
        planReflection: {
          definitionId: h.planDefId,
          definitionRevision: h.planDefRev,
          thesis: 'Short stock track test',
          invalidation: 'Stop check',
        },
      });
      if (conf.status !== 'Confirmed') throw new Error('confirm failed');
      const tradeId = conf.postCommit.trade.id;
      await h.workflows.recordPositionChange({
        tradeId,
        expectedFactRevision: 1,
        economicTime: '2026-11-02T15:30:00.000Z',
        executions: [
          { side: 'Buy', quantity: '10', fillPrice: '50.00', fee: '0', plannedLegIntent: 'PlannedLeg' },
        ],
        reflection: { kind: 'Defer' },
      });
      await h.marketData.save({ kind: 'SaveManualMark', symbol: 'AXIO', sessionDate: '2026-11-02', price: '49.00', intent: 'Initial' });

      const realDetail = (await h.views.getTradeDetail(tradeId))!;
      const shortStockDetail = {
        ...realDetail,
        instrumentKind: 'Stock' as const,
        positionSide: 'Short' as const,
        activeOptionContract: null,
        trade: {
          ...realDetail.trade,
          instrumentKind: 'Stock' as const,
          positionSide: 'Short' as const,
          stopPrice: ser('55.00'),
          targetPrice: ser('45.00'),
        },
      };
      vi.spyOn(h.views, 'getTradeDetail').mockResolvedValueOnce(shortStockDetail);

      render(
        <TradeDetailCockpit
          tradeId={tradeId}
          views={h.views}
          catalog={h.catalog}
          journal={h.journal}
          workflows={h.workflows}
          clock={h.clock}
          writable
          refreshKey={0}
          onBack={vi.fn()}
          onGoToReview={vi.fn()}
          onTradeMutated={vi.fn()}
          onOpenReplay={vi.fn()}
          onDirtyChange={vi.fn()}
        />,
      );

      fireEvent.click(await screen.findByRole('tab', { name: 'Today' }));
      const stockTrack = await screen.findByLabelText('AXIO Stop and Target price track');
      const stopZone = stockTrack.querySelector('[class*="zoneStop"]') as HTMLElement;
      const targetZone = stockTrack.querySelector('[class*="zoneTarget"]') as HTMLElement;
      expect(stopZone.style.right).toBe('0%');
      expect(targetZone.style.left).toBe('0%');
    });

    it('NewPlanView marks form dirty when contractMode or exerciseIntent changes', async () => {
      const h = await createTestJournalHarness('2026-11-02T15:00:00.000Z');
      const onDirtyChange = vi.fn();

      render(
        <NewPlanView
          accountRefreshKey={0}
          catalog={h.catalog}
          journal={h.journal}
          workflows={h.workflows}
          clock={h.clock}
          writable
          onPlanConfirmed={vi.fn()}
          onGoToAccounts={vi.fn()}
          onDirtyChange={onDirtyChange}
        />,
      );

      fireEvent.change(await screen.findByLabelText('Strategy'), {
        target: { value: LONG_CALL_STRATEGY_ID },
      });
      onDirtyChange.mockClear();

      fireEvent.click(screen.getByRole('button', { name: 'Objective Criteria' }));
      expect(onDirtyChange).toHaveBeenLastCalledWith(true);

      fireEvent.click(screen.getByRole('button', { name: 'Exact Contract' }));
      expect(onDirtyChange).toHaveBeenLastCalledWith(false);

      fireEvent.change(screen.getByLabelText('Exercise Intent'), {
        target: { value: 'AuthorizedInAdvance' },
      });
      expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    });
  });
});
