// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  VERTICAL_CALL_DEBIT_STRATEGY_ID,
  VERTICAL_PUT_CREDIT_STRATEGY_ID,
} from '../../src/catalog/reference-catalog';
import { NewPlanView } from '../../src/ui/trades/NewPlanView';
import { createTestJournalHarness } from '../helpers/workspace-harness';

afterEach(() => {
  cleanup();
});

describe('D11-06: Vertical Spread NewPlanView & OV-10 cleanup', () => {
  it('renders Vertical Call Debit spread fields, live OCC previews, spread width, baseline preview, and confirms plan', async () => {
    const h = await createTestJournalHarness('2026-11-10T14:45:00.000Z');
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
    fireEvent.change(strategySelect, { target: { value: VERTICAL_CALL_DEBIT_STRATEGY_ID } });

    expect(screen.queryByRole('button', { name: 'Objective Criteria' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Spreads')).toBeInTheDocument();
    expect(screen.getByLabelText('Intended Net Debit ($)')).toBeInTheDocument();
    expect(screen.getByLabelText(/Lower Strike \(\$\)/)).toHaveAccessibleName(
      /Lower Strike \(\$\) — Long Call/,
    );
    expect(screen.getByLabelText(/Higher Strike \(\$\)/)).toHaveAccessibleName(
      /Higher Strike \(\$\) — Short Call/,
    );

    fireEvent.change(screen.getByLabelText('Underlying Symbol'), { target: { value: 'AAPL' } });
    fireEvent.change(screen.getByLabelText('Spreads'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Intended Net Debit ($)'), { target: { value: '3.00' } });
    fireEvent.change(screen.getByLabelText('Expiration Date'), { target: { value: '2026-12-18' } });
    fireEvent.change(screen.getByLabelText(/Lower Strike \(\$\)/), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText(/Higher Strike \(\$\)/), { target: { value: '110' } });
    fireEvent.change(screen.getByLabelText('Spread Stop ($)'), { target: { value: '1.50' } });
    fireEvent.change(screen.getByLabelText('Spread Target ($)'), { target: { value: '7.00' } });

    expect(screen.getByText(/AAPL261218C00100000/)).toBeInTheDocument();
    expect(screen.getByText(/AAPL261218C00110000/)).toBeInTheDocument();
    expect(screen.getByText(/Spread Width: \$10\.00/)).toBeInTheDocument();
    expect(screen.getByTestId('preview-1r')).toHaveTextContent('$300.00');
    expect(screen.getByTestId('preview-reward')).toHaveTextContent('$800.00');
    expect(screen.getByTestId('preview-rr')).toHaveTextContent('2.67R');

    fireEvent.change(screen.getByLabelText('Why this trade, why now? (Required)'), {
      target: { value: 'AAPL call debit breakout' },
    });
    fireEvent.change(screen.getByLabelText('What would invalidate the thesis? (Required)'), {
      target: { value: 'Spread drops to $1.50' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Plan' }));

    await waitFor(() => expect(onPlanConfirmed).toHaveBeenCalledTimes(1));
    const confirmedTradeId = onPlanConfirmed.mock.calls[0]![0] as string;
    const detail = await h.views.getTradeDetail(confirmedTradeId);
    expect(detail?.isMultiLeg).toBe(true);
    expect(detail?.structureCashflow).toBe('Debit');
    expect(detail?.spreadSummaryLabel).toBe('Fri, Dec 18 $100/$110 Call Debit');
  });

  it('adapts labels and computes finite Credit spread risk for Vertical Put Credit Spread', async () => {
    const h = await createTestJournalHarness('2026-11-10T14:45:00.000Z');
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
        onDirtyChange={vi.fn()}
      />,
    );

    fireEvent.change(await screen.findByLabelText('Strategy'), {
      target: { value: VERTICAL_PUT_CREDIT_STRATEGY_ID },
    });
    expect(screen.getByLabelText('Intended Net Credit ($)')).toBeInTheDocument();
    expect(screen.getByLabelText(/Lower Strike \(\$\)/)).toHaveAccessibleName(
      /Lower Strike \(\$\) — Long Put/,
    );
    expect(screen.getByLabelText(/Higher Strike \(\$\)/)).toHaveAccessibleName(
      /Higher Strike \(\$\) — Short Put/,
    );

    fireEvent.change(screen.getByLabelText('Underlying Symbol'), { target: { value: 'AAPL' } });
    fireEvent.change(screen.getByLabelText('Spreads'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Intended Net Credit ($)'), {
      target: { value: '3.20' },
    });
    fireEvent.change(screen.getByLabelText('Expiration Date'), { target: { value: '2026-12-18' } });
    fireEvent.change(screen.getByLabelText(/Lower Strike \(\$\)/), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText(/Higher Strike \(\$\)/), { target: { value: '110' } });
    fireEvent.change(screen.getByLabelText('Spread Stop ($)'), { target: { value: '6.20' } });
    fireEvent.change(screen.getByLabelText('Spread Target ($)'), { target: { value: '1.00' } });

    expect(screen.getByTestId('preview-1r')).toHaveTextContent('$600.00');
    expect(screen.getByTestId('preview-reward')).toHaveTextContent('$440.00');
  });

  it('surfaces server validation error when Higher strike <= Lower strike on submit', async () => {
    const h = await createTestJournalHarness('2026-11-10T14:45:00.000Z');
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
        onDirtyChange={vi.fn()}
      />,
    );

    fireEvent.change(await screen.findByLabelText('Strategy'), {
      target: { value: VERTICAL_CALL_DEBIT_STRATEGY_ID },
    });
    fireEvent.change(screen.getByLabelText('Underlying Symbol'), { target: { value: 'AAPL' } });
    fireEvent.change(screen.getByLabelText('Spreads'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Intended Net Debit ($)'), { target: { value: '3.00' } });
    fireEvent.change(screen.getByLabelText('Expiration Date'), { target: { value: '2026-12-18' } });
    fireEvent.change(screen.getByLabelText(/Lower Strike \(\$\)/), { target: { value: '110' } });
    fireEvent.change(screen.getByLabelText(/Higher Strike \(\$\)/), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Spread Stop ($)'), { target: { value: '1.50' } });
    fireEvent.change(screen.getByLabelText('Spread Target ($)'), { target: { value: '7.00' } });
    fireEvent.change(screen.getByLabelText('Why this trade, why now? (Required)'), {
      target: { value: 'Test' },
    });
    fireEvent.change(screen.getByLabelText('What would invalidate the thesis? (Required)'), {
      target: { value: 'Test inv' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Plan' }));

    expect(
      await screen.findByText(/Higher strike must be strictly greater than Lower strike/i),
    ).toBeInTheDocument();
  });
});
