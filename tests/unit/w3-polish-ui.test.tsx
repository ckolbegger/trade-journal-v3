// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fromDecimalString } from '../../src/shared/exact-number';
import { DailyReviewView } from '../../src/ui/review/DailyReviewView';
import drStyles from '../../src/ui/review/DailyReview.module.css';
import { PriceTrack } from '../../src/ui/trades/PriceTrack';
import cockpitStyles from '../../src/ui/trades/Cockpit.module.css';
import { TradeDetailCockpit } from '../../src/ui/trades/TradeDetailCockpit';
import {
  createTestJournalHarness,
  type TestJournalHarness,
} from '../helpers/workspace-harness';

afterEach(() => {
  cleanup();
});

function renderCockpit(h: TestJournalHarness, tradeId: string) {
  return render(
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

describe('W3-06: Prototype-parity UI polish', () => {
  it('TradeDetailCockpit shows honest post-close eligibility copy in Today drawer when openedAfterCutoffDateShort is set', async () => {
    const h = await createTestJournalHarness('2026-11-13T16:00:00.000Z');
    const open = await h.openLongStock({
      symbol: 'SAME',
      entry: '100.00',
      stop: '95.00',
      target: '110.00',
      economicTime: '2026-11-13T15:00:00.000Z',
    });

    renderCockpit(h, open.tradeId);
    await screen.findByRole('heading', { name: 'SAME' });
    fireEvent.click(screen.getByRole('tab', { name: 'Today' }));

    const todayPanel = screen.getByRole('tabpanel', { name: 'Today' });
    expect(todayPanel).not.toHaveTextContent(/Marks needed for/i);
    expect(todayPanel).toHaveTextContent(/Fri, Nov 13/i);
    expect(todayPanel).toHaveTextContent(/after today.*close/i);
  });

  it('TradeDetailCockpit drops redundant Open and Needs you prefixes from the rail', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const open = await h.openLongStock({
      symbol: 'AAPL',
      entry: '180.00',
      stop: '170.00',
      target: '200.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      deferReflection: true,
    });

    renderCockpit(h, open.tradeId);
    await screen.findByRole('heading', { name: 'AAPL' });
    const rail = screen.getByLabelText('Trade state of play');
    expect(within(rail).queryByText(/Long Stock, Open/)).not.toBeInTheDocument();
    expect(within(rail).queryByText(/Needs you ·/)).not.toBeInTheDocument();
    expect(within(rail).getByText(/1 reflection deferred/)).toBeInTheDocument();
  });

  it('TradeDetailCockpit renders humanized Planned Leg and Filled as Planned labels in Position drawer', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const open = await h.openLongStock({
      symbol: 'AAPL',
      entry: '180.00',
      stop: '170.00',
      target: '200.00',
      economicTime: '2026-11-12T15:00:00.000Z',
    });

    renderCockpit(h, open.tradeId);
    await screen.findByRole('heading', { name: 'AAPL' });
    fireEvent.click(screen.getByRole('tab', { name: /Position/ }));
    const posPanel = screen.getByRole('tabpanel', { name: /Position/ });
    expect(within(posPanel).getByText('Planned Leg')).toBeInTheDocument();
    expect(within(posPanel).getByText('Filled as Planned')).toBeInTheDocument();
  });

  it('TradeDetailCockpit renders humanized Plan Confirmation label in Journal drawer', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const open = await h.openLongStock({
      symbol: 'AAPL',
      entry: '180.00',
      stop: '170.00',
      target: '200.00',
      economicTime: '2026-11-12T15:00:00.000Z',
    });

    renderCockpit(h, open.tradeId);
    await screen.findByRole('heading', { name: 'AAPL' });
    fireEvent.click(screen.getByRole('tab', { name: /Journal/ }));
    const journalPanel = screen.getByRole('tabpanel', { name: /Journal/ });
    expect(within(journalPanel).getByText('Plan Confirmation')).toBeInTheDocument();
  });

  it('DailyReviewView renders neutral step pills without green complete styling when !model.progress.hasReviewWork', async () => {
    const h = await createTestJournalHarness('2026-11-13T16:00:00.000Z');
    await h.openLongStock({
      symbol: 'SAME',
      entry: '100.00',
      stop: '95.00',
      target: '110.00',
      economicTime: '2026-11-13T15:00:00.000Z',
    });

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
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

    const stepsRegion = await screen.findByLabelText('Daily Review steps');
    const pills = within(stepsRegion).getAllByText(/1 Marks|2 Trades|3 The day/);
    expect(pills).toHaveLength(3);
    for (const pill of pills) {
      expect(pill.className).not.toContain(drStyles.stepOk);
      expect(pill.className).not.toContain(drStyles.stepNow);
    }
  });

  it('PriceTrack applies stagger-below and end-margin CSS classes when Avg clusters with Prior below', () => {
    render(
      <PriceTrack
        symbol="AXIO"
        zones={[
          { kind: 'stop', boundary: fromDecimalString('47.00'), direction: 'Below' },
          { kind: 'target', boundary: fromDecimalString('56.00'), direction: 'Above' },
        ]}
        entryPrice={fromDecimalString('50.00')}
        currentMark={fromDecimalString('50.50')}
        priorMark={fromDecimalString('48.00')}
        priorLabel="Nov 3"
      />,
    );

    const avgLabel = screen.getByText('Avg $50.00');
    const endsRow = screen.getByText('Stop $47.00').parentElement!;
    expect(avgLabel.className).toContain(cockpitStyles.mkEntryStaggerBelow);
    expect(avgLabel.getAttribute('style')).toBeNull();
    expect(endsRow.className).toContain(cockpitStyles.trackEndsStaggerBelow);
  });

  it('PriceTrack applies stagger-above and title-margin CSS classes when Prior sits closer to Avg than Now', () => {
    render(
      <PriceTrack
        symbol="AXIO"
        zones={[
          { kind: 'stop', boundary: fromDecimalString('47.00'), direction: 'Below' },
          { kind: 'target', boundary: fromDecimalString('56.00'), direction: 'Above' },
        ]}
        entryPrice={fromDecimalString('50.00')}
        currentMark={fromDecimalString('52.00')}
        priorMark={fromDecimalString('50.20')}
        priorLabel="Prior"
      />,
    );

    const avgLabel = screen.getByText('Avg $50.00');
    const titleEl = screen.getByRole('heading', { name: 'AXIO' });
    expect(avgLabel.className).toContain(cockpitStyles.mkEntryStaggerAbove);
    expect(avgLabel.getAttribute('style')).toBeNull();
    expect(titleEl.className).toContain(cockpitStyles.trackTitleStaggerAbove);
  });

  it('DailyReviewView renders Trades opened after cutoff and Tomorrow entry when reviewDate already has completed work', async () => {
    const h = await createTestJournalHarness('2026-12-06T22:00:00.000Z');
    const msft = await h.openLongStock({
      symbol: 'MSFT',
      qty: '10',
      entry: '400.00',
      stop: '380.00',
      target: '440.00',
      economicTime: '2026-12-03T15:00:00.000Z',
    });
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'MSFT',
      sessionDate: '2026-12-03',
      price: '405.00',
      intent: 'Initial',
    });
    await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'MSFT',
      sessionDate: '2026-12-04',
      price: '410.00',
      intent: 'Initial',
    });
    const revBeforeHold = await h.dailyReview.open('2026-12-04');
    const holdRes = await h.dailyReview.save({
      kind: 'SaveTradeAction',
      tradeId: msft.tradeId,
      reviewDate: '2026-12-04',
      action: 'Hold',
      expectedSnapshot: revBeforeHold.expectedSnapshot,
    });
    expect(holdRes.status).toBe('Saved');

    const aapl = await h.openLongStock({
      symbol: 'AAPL',
      qty: '100',
      entry: '180.00',
      stop: '170.00',
      target: '200.00',
      economicTime: '2026-12-06T16:00:00.000Z',
      deferReflection: true,
    });

    const onInspectTrade = vi.fn();
    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
        workflows={h.workflows}
        journal={h.journal}
        clock={h.clock}
        refreshKey={0}
        writable
        onReviewMutated={vi.fn()}
        onInspectTrade={onInspectTrade}
        onOpenReplay={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

    await screen.findByText('Opened after Fri, Dec 4 close (1)');
    const afterSection = screen.getByRole('region', { name: 'Trades opened after cutoff' });
    const aaplBtn = within(afterSection).getByRole('button', { name: 'AAPL' });
    expect(within(afterSection).getByText('Opened Sun, Dec 6')).toBeInTheDocument();
    expect(within(afterSection).getByText('Eligible after close')).toBeInTheDocument();

    fireEvent.click(aaplBtn);
    expect(onInspectTrade).toHaveBeenCalledWith(aapl.tradeId);

    const completeCard = screen.getByRole('region', { name: 'The day, complete' });
    expect(within(completeCard).queryByText('Nothing waiting.')).not.toBeInTheDocument();
    expect(
      within(completeCard).getByText(
        'AAPL (opened Sun, Dec 6) enters the next Review after close, with 1 deferred reflection due.',
      ),
    ).toBeInTheDocument();
  });

  it('DailyReviewView renders opened-after-cutoff trade once when reviewDate has no active work', async () => {
    const h = await createTestJournalHarness('2026-11-13T16:00:00.000Z');
    await h.openLongStock({
      symbol: 'SAME',
      entry: '100.00',
      stop: '95.00',
      target: '110.00',
      economicTime: '2026-11-13T15:00:00.000Z',
    });

    render(
      <DailyReviewView
        dailyReview={h.dailyReview}
        marketData={h.marketData}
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

    await screen.findByText(/1 Open Trade entered after Thu, Nov 12 close/i);
    expect(screen.getAllByRole('button', { name: 'SAME' })).toHaveLength(1);
    expect(
      screen.queryByRole('region', { name: 'Trades opened after cutoff' }),
    ).not.toBeInTheDocument();
  });
});
