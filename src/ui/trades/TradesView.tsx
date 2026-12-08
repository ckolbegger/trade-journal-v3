import { useState } from 'react';
import { formatSessionDateShort } from '../../market-data/session-calendar';
import type { TradeLifecycleState } from '../../shared/domain-records';
import type { TradeBrowseItem, TradeViewsAndReporting } from '../../trade-views/trade-views';
import styles from '../shell/AppShell.module.css';
import { useActivationGatedLoad, useMountedLatestSeq } from '../useActivationGatedLoad';

type LifecycleFilter = 'All' | 'Planned' | 'Open' | 'Closed';

interface TradesViewProps {
  readonly views: TradeViewsAndReporting;
  readonly refreshKey: number;
  readonly isActive?: boolean;
  readonly onSelectTrade: (tradeId: string) => void;
  readonly onNewPlan: () => void;
}

function formatBrowseSubtitle(item: TradeBrowseItem): string {
  const specLabel = item.spreadSummaryLabel ?? item.optionContractShortLabel;
  return specLabel ? `${specLabel} · ${item.strategyLabel}` : item.strategyLabel;
}

function formatBrowsePosition(item: TradeBrowseItem): string {
  if (item.isMultiLeg && item.openSpreadSummaryDisplay) {
    return `${item.openSpreadSummaryDisplay} @ ${item.intendedEntryDisplay}`;
  }
  const unit = item.instrumentKind === 'Option' ? 'cts' : 'sh';
  return `${item.openSharesDisplay} / ${item.plannedQuantityDisplay} ${unit} @ ${item.intendedEntryDisplay}`;
}

function renderPnlCell(item: TradeBrowseItem) {
  if (item.lifecycleState === 'Closed') {
    return (
      <>
        <strong>{item.realizedPnlDisplay ?? '—'}</strong>
        <div className={styles.muted}>
          {item.realizedRDisplay ? `${item.realizedRDisplay} · ` : ''}Final
          {item.closeReasonLabel ? ` · ${item.closeReasonLabel}` : ''}
        </div>
      </>
    );
  }
  const hasPartialRealized = item.realizedPnlDisplay !== null;

  if (item.evaluation?.availability === 'Available') {
    return (
      <>
        <strong>
          {hasPartialRealized ? item.evaluation.combinedPnlDisplay : item.evaluation.openPnlDisplay}
        </strong>
        <div className={styles.muted}>
          {hasPartialRealized
            ? `${item.evaluation.combinedPnlRDisplay} · Realized ${item.realizedPnlDisplay}`
            : item.evaluation.openPnlRDisplay}
        </div>
      </>
    );
  }
  if (item.evaluation?.availability === 'SettlementDue') {
    return (
      <>
        <strong className={styles.warningText}>Settlement Due</strong>
        <div className={styles.muted}>
          Expired {formatSessionDateShort(item.evaluation.expirationDate)}
          {hasPartialRealized ? ` · Realized ${item.realizedPnlDisplay}` : ''}
        </div>
      </>
    );
  }
  if (
    item.evaluation?.availability === 'Unavailable' &&
    item.evaluation.priorContext
  ) {
    const prior = item.evaluation.priorContext;
    return (
      <span className={styles.muted}>
        {prior.evaluation.openPnlDisplay} (at {formatSessionDateShort(prior.asOfSessionDate)})
      </span>
    );
  }
  if (hasPartialRealized) {
    return (
      <span className={styles.muted}>Realized {item.realizedPnlDisplay}</span>
    );
  }
  return <span className={styles.muted}>—</span>;
}

export function TradesView({
  views,
  refreshKey,
  isActive = true,
  onSelectTrade,
  onNewPlan,
}: TradesViewProps) {
  const [filter, setFilter] = useState<LifecycleFilter>('All');
  const [items, setItems] = useState<readonly TradeBrowseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { nextSeq, isCurrent } = useMountedLatestSeq();

  useActivationGatedLoad(isActive, [views, refreshKey, filter], () => {
    const seq = nextSeq();
    void (async () => {
      try {
        const lifecycleState: TradeLifecycleState | undefined =
          filter === 'All' ? undefined : filter;
        const res = await views.browseTrades({ lifecycleState });
        if (isCurrent(seq)) {
          setItems(res.items);
          setError(null);
        }
      } catch (err) {
        if (isCurrent(seq)) {
          setError(err instanceof Error ? err.message : 'Unable to load trades.');
        }
      } finally {
        if (isCurrent(seq)) {
          setLoading(false);
        }
      }
    })();
  });

  return (
    <section aria-labelledby="trades-heading">
      <div className={styles.spaceBetween} style={{ marginBottom: 16 }}>
        <div>
          <h1 id="trades-heading" style={{ margin: 0, fontSize: '1.45rem' }}>
            Trades
          </h1>
          <p className={styles.muted} style={{ margin: '4px 0 0' }}>
            Browse Planned, Open, and Closed Trades from your local journal.
          </p>
        </div>
        <button type="button" className={styles.btnPrimary} onClick={onNewPlan}>
          New Plan
        </button>
      </div>

      <div className={styles.row} style={{ marginBottom: 14 }} role="group" aria-label="Filter by lifecycle state">
        {(['All', 'Open', 'Planned', 'Closed'] as const).map((option) => (
          <button
            key={option}
            type="button"
            className={filter === option ? styles.btnPrimary : styles.btnSecondary}
            aria-pressed={filter === option}
            onClick={() => setFilter(option)}
          >
            {option}
          </button>
        ))}
      </div>

      {error && (
        <div className={styles.alertError} role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className={styles.card} aria-busy="true">
          Loading trades…
        </div>
      ) : items.length === 0 ? (
        <div className={styles.card}>
          <p className={styles.muted} style={{ margin: 0 }}>
            {filter === 'All'
              ? 'No Trades yet. Create your first Long Stock Plan to freeze your 1R baseline and Thesis.'
              : `No ${filter} Trades yet.`}
          </p>
        </div>
      ) : (
        <div className={`${styles.card} ${styles.tableScrollCard}`} tabIndex={0} role="region" aria-label="Trades list table">
          <table className={styles.table} aria-label="Trades list">
            <thead>
              <tr>
                <th>Symbol</th>
                <th>State</th>
                <th>Account</th>
                <th>Position</th>
                <th>P&amp;L</th>
                <th>1R Risk</th>
                <th>Planned R:R</th>
                <th>Open</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const isDue = item.evaluation?.availability === 'SettlementDue';
                return (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.symbol}</strong>
                      <div className={styles.muted}>{formatBrowseSubtitle(item)}</div>
                    </td>
                    <td>
                      <span
                        className={`${styles.pill} ${
                          isDue
                            ? styles.pillWarning
                            : item.lifecycleState === 'Open'
                              ? styles.pillSuccess
                              : ''
                        }`}
                      >
                        {isDue ? 'Settlement Due' : item.lifecycleState}
                      </span>
                    </td>
                    <td>
                      {item.accountLabel}
                      <div className={styles.muted}>{item.institutionLabel}</div>
                    </td>
                    <td className={styles.mono}>{formatBrowsePosition(item)}</td>
                    <td className={styles.mono}>{renderPnlCell(item)}</td>
                    <td className={styles.mono}>{item.oneRDisplay}</td>
                    <td className={styles.mono}>{item.plannedRRDisplay}</td>
                    <td>
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        onClick={() => onSelectTrade(item.id)}
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
