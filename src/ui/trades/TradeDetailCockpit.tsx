import { useCallback, useEffect, useRef, useState } from 'react';
import { CLOSE_REVIEW_TYPE_ID, type Journal } from '../../journal/journal';
import { formatSessionDateShort } from '../../market-data/session-calendar';
import type {
  ExecutionRecord,
  TradeRecordRow,
} from '../../shared/domain-records';
import type { Clock } from '../../shared/clock';
import {
  ExactNumber,
  formatQuantityString,
  toDecimalString,
  toMoneyString,
} from '../../shared/exact-number';
import {
  formatOptionContractLabel,
  formatOptionContractShort,
  formatStrikeShort,
  type PlanConditionRecord,
  type PositionSide,
} from '../../shared/instrument';
import type { DerivedTradeState } from '../../trade-analysis/derive';
import type {
  AvailableTradeEvaluation,
  MaxRewardResult,
  TradeEvaluation,
} from '../../trade-analysis/evaluate';
import type {
  TradeDetailCockpitViewModel,
  TradeViewsAndReporting,
} from '../../trade-views/trade-views';
import type { TradeWorkflows } from '../../trade-workflows/trade-workflows';
import {
  formatDeviationKind,
  formatJournalEntrySource,
  formatPlannedLegFulfillment,
  formatPlannedLegIntent,
} from '../format-labels';
import styles from '../shell/AppShell.module.css';
import { useActivationGatedLoad } from '../useActivationGatedLoad';
import cockpitStyles from './Cockpit.module.css';
import { PriceTrack } from './PriceTrack';
import type { PriceTrackZoneInput } from './price-track-geometry';
import { RecordEntryPanel } from './RecordEntryPanel';
import { RecordExitPanel } from './RecordExitPanel';

function formatWorstCaseDisplay(evalData: AvailableTradeEvaluation): string {
  if (evalData.worstCaseRiskUnbounded) return 'Unbounded';
  return `${evalData.worstCaseRiskDisplay} · ${evalData.worstCaseRiskRDisplay}`;
}

function formatMaxRewardDisplay(maxReward: MaxRewardResult): string {
  if (maxReward.kind === 'Value') return maxReward.display;
  if (maxReward.kind === 'Unbounded') return 'no cap above';
  return maxReward.reason;
}

function UnavailablePartialSummary({
  evaluation,
  showRealized = false,
}: {
  readonly evaluation: TradeEvaluation | null;
  readonly showRealized?: boolean;
}) {
  if (evaluation?.availability !== 'Unavailable') return null;
  const { partial } = evaluation;
  const hasCovered =
    partial.coveredSubtotalLabel !== null &&
    partial.coveredSubtotalLabel !== undefined &&
    partial.coveredOpenPnlDisplay !== null &&
    partial.coveredOpenPnlDisplay !== undefined;
  const missingDetails = partial.missingLegDetails ?? [];
  if (!hasCovered && missingDetails.length === 0) return null;

  return (
    <>
      {hasCovered && (
        <div className={cockpitStyles.coveredSummary}>
          {`${partial.coveredSubtotalLabel}: ${partial.coveredOpenPnlDisplay}${showRealized ? ` (Realized: ${partial.realizedPnlDisplay})` : ''}`}
        </div>
      )}
      {missingDetails.length > 0 && (
        <ul className={cockpitStyles.missingLegList}>
          {missingDetails.map((m) => (
            <li key={`${m.occKey}-${m.sessionDate}`}>
              Missing: {m.contractLabel} on {formatSessionDateShort(m.sessionDate)}
              {m.acknowledgedUnavailable ? ' (No price)' : ''}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function renderRailValueSubtitle({
  tradeSymbol,
  expectedSessionDateShort,
  liveEval,
}: {
  readonly tradeSymbol: string;
  readonly expectedSessionDateShort: string;
  readonly liveEval: AvailableTradeEvaluation;
}) {
  if (liveEval.dailyChangeDisplay && liveEval.priorSessionDate) {
    const toneClass =
      liveEval.dailyChange && liveEval.dailyChange.num >= 0n
        ? cockpitStyles.up
        : cockpitStyles.down;
    return (
      <>
        <span className={toneClass} style={{ marginLeft: 8 }}>
          {liveEval.dailyChangeDisplay} since {formatSessionDateShort(liveEval.priorSessionDate)}
        </span>
        {liveEval.netSpreadMarkDisplay && (
          <span style={{ marginLeft: 6 }}>· Spread {liveEval.netSpreadMarkDisplay}</span>
        )}
      </>
    );
  }
  if (liveEval.netSpreadMarkDisplay) {
    return (
      <span style={{ marginLeft: 8 }}>
        {tradeSymbol} {liveEval.currentMarkDisplay} · Spread {liveEval.netSpreadMarkDisplay}
      </span>
    );
  }
  if (liveEval.currentOptionMarkDisplay) {
    return (
      <span style={{ marginLeft: 8 }}>
        {tradeSymbol} {liveEval.currentMarkDisplay} · Opt {liveEval.currentOptionMarkDisplay}
      </span>
    );
  }
  return (
    <span style={{ marginLeft: 8 }}>
      Mark {liveEval.currentMarkDisplay} ({expectedSessionDateShort})
    </span>
  );
}

function renderWherePriceSits({
  detail,
  liveEval,
  isMultiLeg,
  isOption,
  contractLabel,
  underlyingStopCond,
  underlyingTargetCond,
  optionStopCond,
  optionTargetCond,
  spreadStopCond,
  spreadTargetCond,
}: {
  readonly detail: TradeDetailCockpitViewModel;
  readonly liveEval: AvailableTradeEvaluation;
  readonly isMultiLeg: boolean;
  readonly isOption: boolean;
  readonly contractLabel: string | null;
  readonly underlyingStopCond: PlanConditionRecord | undefined;
  readonly underlyingTargetCond: PlanConditionRecord | undefined;
  readonly optionStopCond: PlanConditionRecord | undefined;
  readonly optionTargetCond: PlanConditionRecord | undefined;
  readonly spreadStopCond: PlanConditionRecord | undefined;
  readonly spreadTargetCond: PlanConditionRecord | undefined;
}) {
  const { trade, derived } = detail;
  const hasEntryOrSpreadMark = Boolean(
    derived.averageEntryPrice || (isMultiLeg && (derived.openNetSpreadBasis || liveEval.netSpreadMark)),
  );
  if (!hasEntryOrSpreadMark) return null;

  const priorLabel = liveEval.priorSessionDate
    ? formatSessionDateShort(liveEval.priorSessionDate)
    : null;

  let body: React.ReactNode;
  if (isMultiLeg) {
    const sourceContracts =
      (liveEval.legMarks?.length ?? 0) > 0
        ? liveEval.legMarks!.map((l) => ({
            positionSide: l.positionSide,
            contract: l.optionContract,
          }))
        : derived.legs
            .filter((l) => l.openQuantity.num > 0n)
            .map((l) => ({
              positionSide: l.positionSide,
              contract: l.optionContract,
            }));
    const referenceTicks = sourceContracts
      .map((item) => {
        const strike = ExactNumber.fromJSON(item.contract.strike);
        return {
          sortOrder: Number(toDecimalString(strike, 4)),
          label: `${item.positionSide} ${formatStrikeShort(strike)} ${item.contract.right}`,
          price: strike,
        };
      })
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(({ label, price }) => ({ label, price }));

    body = (
      <>
        {liveEval.netSpreadMark && (
          <PriceTrack
            symbol={
              detail.spreadSummaryLabel
                ? `${detail.spreadSummaryLabel} · Net Spread`
                : `${trade.symbol} Net Spread`
            }
            zones={[
              ...(spreadStopCond ? [conditionToZone(spreadStopCond)] : []),
              ...(spreadTargetCond ? [conditionToZone(spreadTargetCond)] : []),
            ]}
            entryPrice={derived.openNetSpreadBasis}
            currentMark={liveEval.netSpreadMark}
            priorMark={liveEval.priorNetSpreadMark ?? null}
            priorLabel={priorLabel}
          />
        )}
        <PriceTrack
          symbol={trade.symbol}
          zones={[
            ...(underlyingStopCond ? [conditionToZone(underlyingStopCond)] : []),
            ...(underlyingTargetCond ? [conditionToZone(underlyingTargetCond)] : []),
          ]}
          referenceTicks={referenceTicks}
          entryPrice={null}
          currentMark={liveEval.currentMark}
          priorMark={liveEval.priorMark}
          priorLabel={priorLabel}
        />
      </>
    );
  } else if (isOption) {
    body = (
      <>
        {(underlyingStopCond || underlyingTargetCond || detail.activeOptionContract) && (
          <PriceTrack
            symbol={trade.symbol}
            zones={[
              ...(underlyingStopCond ? [conditionToZone(underlyingStopCond)] : []),
              ...(underlyingTargetCond ? [conditionToZone(underlyingTargetCond)] : []),
            ]}
            referenceTicks={
              detail.activeOptionContract
                ? [
                    {
                      label: 'Strike',
                      price: ExactNumber.fromJSON(detail.activeOptionContract.strike),
                    },
                  ]
                : []
            }
            entryPrice={null}
            currentMark={liveEval.currentMark}
            priorMark={liveEval.priorMark}
            priorLabel={priorLabel}
          />
        )}
        {liveEval.currentOptionMark && (
          <PriceTrack
            symbol={contractLabel ?? `${trade.symbol} Option`}
            zones={[
              ...(optionStopCond ? [conditionToZone(optionStopCond)] : []),
              ...(optionTargetCond ? [conditionToZone(optionTargetCond)] : []),
            ]}
            entryPrice={derived.averageEntryPrice}
            currentMark={liveEval.currentOptionMark}
            priorMark={liveEval.priorOptionMark}
            priorLabel={priorLabel}
          />
        )}
      </>
    );
  } else {
    body = (
      <PriceTrack
        symbol={trade.symbol}
        zones={[
          {
            kind: 'stop',
            boundary: ExactNumber.fromJSON(trade.stopPrice),
            direction: detail.positionSide === 'Short' ? 'Above' : 'Below',
          },
          {
            kind: 'target',
            boundary: ExactNumber.fromJSON(trade.targetPrice),
            direction: detail.positionSide === 'Short' ? 'Below' : 'Above',
          },
        ]}
        entryPrice={derived.averageEntryPrice}
        currentMark={liveEval.currentMark}
        priorMark={liveEval.priorMark}
        priorLabel={priorLabel}
      />
    );
  }

  return (
    <div style={{ marginTop: 20 }}>
      <h3 className={styles.cardTitle}>Where the price sits</h3>
      {body}
    </div>
  );
}

function renderConditionExplanation(cond: {
  readonly explanation?: string;
  readonly coreDisclosure?: string | null;
}) {
  return (
    <>
      {cond.explanation && (
        <span className={`${styles.muted} ${cockpitStyles.fullSpanField}`}>
          {cond.explanation}
        </span>
      )}
      {cond.coreDisclosure && !cond.explanation?.includes(cond.coreDisclosure) && (
        <span className={`${styles.muted} ${cockpitStyles.fullSpanField}`}>
          {cond.coreDisclosure}
        </span>
      )}
    </>
  );
}

function renderPriceHistoryTable({
  tradeSymbol,
  isMultiLeg,
  isOption,
  optionRightLabel,
  priceHistory,
}: {
  readonly tradeSymbol: string;
  readonly isMultiLeg: boolean;
  readonly isOption: boolean;
  readonly optionRightLabel: string;
  readonly priceHistory: TradeDetailCockpitViewModel['priceHistory'];
}) {
  const legColumns: {
    readonly occKey: string;
    readonly positionSide: PositionSide;
    readonly contractLabel: string;
  }[] = [];
  if (isMultiLeg) {
    const seenOcc = new Set<string>();
    for (const r of priceHistory) {
      for (const lm of r.legMarks ?? []) {
        if (!seenOcc.has(lm.occKey)) {
          seenOcc.add(lm.occKey);
          legColumns.push({
            occKey: lm.occKey,
            positionSide: lm.positionSide,
            contractLabel: lm.contractLabel,
          });
        }
      }
    }
  }

  const renderMarkText = (display: string | null, acked: boolean): React.ReactNode => {
    if (display) return display;
    return <span className={styles.muted}>{acked ? 'No price' : '—'}</span>;
  };

  let middleHeaders: React.ReactNode = null;
  if (isMultiLeg) {
    middleHeaders = (
      <>
        {legColumns.map((col) => (
          <th key={col.occKey}>
            {col.positionSide} {col.contractLabel}
          </th>
        ))}
        <th>Net Spread</th>
      </>
    );
  } else if (isOption) {
    middleHeaders = <th>{optionRightLabel} Mark</th>;
  }

  return (
    <div style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label="Price history table">
      <table className={styles.table} aria-label="Price history">
        <thead>
          <tr>
            <th>Session</th>
            <th>{tradeSymbol} Mark</th>
            {middleHeaders}
            <th>Trade P&amp;L</th>
          </tr>
        </thead>
        <tbody>
          {priceHistory.map((row) => {
            const rowLegMap = new Map((row.legMarks ?? []).map((lm) => [lm.occKey, lm]));
            let middleCells: React.ReactNode = null;
            if (isMultiLeg) {
              middleCells = (
                <>
                  {legColumns.map((col) => {
                    const lm = rowLegMap.get(col.occKey);
                    return (
                      <td key={col.occKey} className={styles.mono}>
                        {renderMarkText(lm?.markDisplay ?? null, Boolean(lm?.unavailableAcknowledged))}
                      </td>
                    );
                  })}
                  <td className={styles.mono}>
                    {row.netSpreadMarkDisplay ?? <span className={styles.muted}>—</span>}
                  </td>
                </>
              );
            } else if (isOption) {
              middleCells = (
                <td className={styles.mono}>
                  {renderMarkText(row.optionMarkDisplay, row.optionUnavailableAcknowledged)}
                </td>
              );
            }

            return (
              <tr key={row.sessionDate}>
                <td>{row.sessionDateShort}</td>
                <td className={styles.mono}>
                  {renderMarkText(row.markDisplay, row.unavailableAcknowledged)}
                </td>
                {middleCells}
                <td className={styles.mono}>
                  {row.tradePnlDisplay ? (
                    <span className={row.tradePnlPositive ? cockpitStyles.up : cockpitStyles.down}>
                      {row.tradePnlDisplay}
                    </span>
                  ) : (
                    <span className={styles.muted}>—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function conditionToZone(cond: PlanConditionRecord): PriceTrackZoneInput {
  return {
    kind: cond.role === 'Stop' ? 'stop' : 'target',
    boundary: ExactNumber.fromJSON(cond.triggerPrice),
    direction: cond.direction === 'AtOrAbove' ? 'Above' : 'Below',
  };
}

function formatExecutionActionVerb(
  ex: ExecutionRecord,
  trade: TradeRecordRow,
  derived: DerivedTradeState,
  isShortOption: boolean,
): string {
  if (!derived.isMultiLeg) {
    if (ex.side === 'Buy') {
      return isShortOption ? 'Buy to close' : 'Buy to open';
    }
    return isShortOption ? 'Sell to open' : 'Sell to close';
  }
  const plannedSide = trade.plannedLegs?.find((l) => l.id === ex.plannedLegId)?.side;
  const derivedSide = derived.legs.find(
    (l) => l.optionContract.occKey === ex.optionContract?.occKey,
  )?.positionSide;
  const legSide: PositionSide = plannedSide ?? derivedSide ?? (ex.side === 'Sell' ? 'Short' : 'Long');
  if (legSide === 'Short') {
    return ex.side === 'Sell' ? 'Sell to open' : 'Buy to close';
  }
  return ex.side === 'Buy' ? 'Buy to open' : 'Sell to close';
}

function formatConditionSubject(
  target: 'Underlying' | 'Option' | 'Spread' | undefined,
  symbol: string,
): string {
  if (target === 'Spread') return 'Spread';
  if (target === 'Option') return 'Option';
  return symbol;
}

export type CockpitDrawer = 'today' | 'position' | 'plan' | 'history' | 'journal';

interface TradeDetailCockpitProps {
  readonly tradeId: string;
  readonly views: TradeViewsAndReporting;
  readonly journal: Journal;
  readonly workflows: TradeWorkflows;
  readonly clock: Clock;
  readonly writable: boolean;
  readonly refreshKey: number;
  readonly isActive?: boolean;
  readonly requestedDrawer?: {
    readonly tradeId: string;
    readonly drawer: CockpitDrawer;
    readonly requestKey: number;
  } | null;
  readonly onBack: () => void;
  readonly onGoToReview: () => void;
  readonly onOpenReplay: (tradeId: string, triggerEl?: HTMLElement | null) => void;
  readonly onDrawerRequestConsumed?: (requestKey: number) => void;
  readonly onTradeMutated: () => void;
  readonly onDirtyChange: (dirty: boolean) => void;
}

function formatShortTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatScalingLabel(scaling: string | null): string {
  if (!scaling) return '—';
  if (scaling === 'SingleEntrySingleExit') return 'Single entry, single exit';
  if (scaling === 'Scaled') return 'Scaled';
  return scaling;
}

function formatCloseReviewDueText(
  dueSessionDate: string | undefined,
  expectedSessionDate: string,
): { badge: string; message: string } {
  if (!dueSessionDate) {
    return {
      badge: 'Owed · Due next Review',
      message: 'Close Review owed, due in the next Review',
    };
  }
  const dueShort = formatSessionDateShort(dueSessionDate);
  if (dueSessionDate < expectedSessionDate) {
    return {
      badge: `Overdue · Due ${dueShort}`,
      message: `Close Review overdue, due since ${dueShort}'s Review`,
    };
  }
  return {
    badge: `Owed · Due ${dueShort}`,
    message: `Close Review owed, due in ${dueShort}'s Review`,
  };
}

function renderNeedsYouCard(
  outstandingDebt: TradeDetailCockpitViewModel['journalDebt'],
  expectedSessionDate: string,
  settlementDue?: {
    readonly contractLabel: string;
    readonly openQuantityDisplay: string;
    readonly expirationDate: string;
  } | null,
) {
  if (outstandingDebt.length === 0 && !settlementDue) return null;
  const closeReviewDebt = outstandingDebt.filter((d) => d.entryTypeId === CLOSE_REVIEW_TYPE_ID);
  const pcrDebt = outstandingDebt.filter((d) => d.entryTypeId !== CLOSE_REVIEW_TYPE_ID);
  return (
    <div className={cockpitStyles.railCard}>
      <h2 className={styles.cardTitle}>Needs you</h2>
      <ul className={cockpitStyles.todoList}>
        {settlementDue && (
          <li className={cockpitStyles.todoDue}>
            Settlement Due — {settlementDue.contractLabel} ({settlementDue.openQuantityDisplay})
            expired {formatSessionDateShort(settlementDue.expirationDate)}. Record exit or $0.00
            close to settle.
          </li>
        )}
        {closeReviewDebt.map((debt) => (
          <li key={debt.id} className={cockpitStyles.todoDue}>
            {formatCloseReviewDueText(debt.dueSessionDate, expectedSessionDate).message}
          </li>
        ))}
        {pcrDebt.length > 0 && (
          <li className={cockpitStyles.todoDue}>
            {pcrDebt.length} {pcrDebt.length === 1 ? 'reflection' : 'reflections'} deferred (due in
            next Review)
          </li>
        )}
      </ul>
    </div>
  );
}

export function TradeDetailCockpit({
  tradeId,
  views,
  journal,
  workflows,
  clock,
  writable,
  refreshKey,
  isActive = true,
  requestedDrawer,
  onBack,
  onGoToReview,
  onOpenReplay,
  onDrawerRequestConsumed,
  onTradeMutated,
  onDirtyChange,
}: TradeDetailCockpitProps) {
  const loadSeqRef = useRef(0);
  const lastAppliedDrawerKeyRef = useRef<number | null>(null);
  const pendingHistoryFocusRef = useRef(false);
  const historyHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const positionHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const [detail, setDetail] = useState<TradeDetailCockpitViewModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeDrawer, setActiveDrawer] = useState<CockpitDrawer>('plan');
  const [showRecordEntry, setShowRecordEntry] = useState(false);
  const [showRecordExit, setShowRecordExit] = useState(false);

  const loadDetail = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    try {
      const res = await views.getTradeDetail(tradeId);
      if (seq !== loadSeqRef.current) return;
      setDetail(res);
      if (res?.trade.lifecycleState === 'Closed') {
        setActiveDrawer((prev) => (prev === 'today' ? 'position' : prev));
      }
      setError(res ? null : 'Trade not found.');
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      setError(err instanceof Error ? err.message : 'Unable to load trade detail.');
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [tradeId, views]);

  useEffect(() => {
    pendingHistoryFocusRef.current = false;
    setLoading(true);
    setShowRecordEntry(false);
    setShowRecordExit(false);
    setActiveDrawer('plan');
  }, [tradeId]);

  useActivationGatedLoad(isActive, [loadDetail, refreshKey], () => {
    void loadDetail();
  });

  useEffect(() => {
    if (
      requestedDrawer &&
      requestedDrawer.tradeId === tradeId &&
      requestedDrawer.requestKey !== lastAppliedDrawerKeyRef.current
    ) {
      lastAppliedDrawerKeyRef.current = requestedDrawer.requestKey;
      setActiveDrawer(requestedDrawer.drawer);
      if (requestedDrawer.drawer === 'history') {
        pendingHistoryFocusRef.current = true;
      }
      onDrawerRequestConsumed?.(requestedDrawer.requestKey);
    }
  }, [tradeId, requestedDrawer, onDrawerRequestConsumed]);

  useEffect(() => {
    if (loading || !detail || !pendingHistoryFocusRef.current) {
      return;
    }
    if (activeDrawer === 'history') {
      if (detail.priceHistory.length === 0) {
        const hasPos =
          detail.derived.openLots.length > 0 ||
          detail.derived.lotMatches.length > 0 ||
          detail.executions.length > 0 ||
          detail.trade.lifecycleState === 'Open' ||
          detail.trade.lifecycleState === 'Closed';
        if (hasPos) {
          setActiveDrawer('position');
        } else {
          pendingHistoryFocusRef.current = false;
        }
        return;
      }
      pendingHistoryFocusRef.current = false;
      const rafId = requestAnimationFrame(() => {
        historyHeadingRef.current?.focus();
      });
      return () => cancelAnimationFrame(rafId);
    }
    if (activeDrawer === 'position') {
      pendingHistoryFocusRef.current = false;
      const rafId = requestAnimationFrame(() => {
        positionHeadingRef.current?.focus();
      });
      return () => cancelAnimationFrame(rafId);
    }
    pendingHistoryFocusRef.current = false;
    return undefined;
  }, [loading, activeDrawer, detail]);

  if (loading) {
    return (
      <section className={styles.card} aria-busy="true">
        Loading Trade Cockpit…
      </section>
    );
  }

  if (error || !detail) {
    return (
      <section className={styles.card}>
        <div className={styles.alertError} role="alert">
          {error ?? 'Trade not found.'}
        </div>
        <button type="button" className={styles.btnSecondary} onClick={onBack}>
          Back to Trades
        </button>
      </section>
    );
  }

  const {
    trade,
    planFact,
    derived,
    evaluation,
    priceHistory,
    journalEntries,
    journalDebt,
    journalDeclines,
    executions,
    stopDisciplineDeviations,
    planVsActual,
  } = detail;
  const isOption = detail.instrumentKind === 'Option';
  const isMultiLeg = detail.isMultiLeg;
  const isShortOption = isOption && !isMultiLeg && detail.positionSide === 'Short';
  const unitPlural = isMultiLeg ? 'spreads' : detail.unitPlural;
  const contractLabel = detail.activeOptionContract
    ? formatOptionContractLabel(detail.activeOptionContract)
    : null;
  const displayContractHeader = detail.spreadSummaryLabel ?? contractLabel;
  const servedQtyByLegId = new Map(
    derived.plannedLegFulfillment.map((l) => [l.plannedLegId, l.servedQuantity]),
  );
  const requiresContractSpec = isOption && !isMultiLeg && !detail.activeOptionContract;
  const planConditions = trade.planConditions ?? [];
  const underlyingStopCond = planConditions.find(
    (c) => c.role === 'Stop' && c.target === 'Underlying',
  );
  const underlyingTargetCond = planConditions.find(
    (c) => c.role === 'Target' && c.target === 'Underlying',
  );
  const optionStopCond = planConditions.find((c) => c.role === 'Stop' && c.target === 'Option');
  const optionTargetCond = planConditions.find((c) => c.role === 'Target' && c.target === 'Option');
  const spreadStopCond = planConditions.find((c) => c.role === 'Stop' && c.target === 'Spread');
  const spreadTargetCond = planConditions.find((c) => c.role === 'Target' && c.target === 'Spread');

  const outstandingDebt = journalDebt.filter((d) => d.status === 'Outstanding');
  const isClosed = trade.lifecycleState === 'Closed';
  const hasPositionDrawer =
    derived.openLots.length > 0 ||
    derived.lotMatches.length > 0 ||
    executions.length > 0 ||
    trade.lifecycleState === 'Open' ||
    isClosed;
  const hasTodayDrawer = trade.lifecycleState === 'Open';
  const hasHistoryDrawer =
    (trade.lifecycleState === 'Open' || isClosed) && priceHistory.length > 0;
  const canRecordEntry =
    writable &&
    !derived.integrityDisagreement &&
    (trade.lifecycleState === 'Planned' || trade.lifecycleState === 'Open');
  const canRecordExit =
    writable && !derived.integrityDisagreement && trade.lifecycleState === 'Open';
  const canReplay =
    !derived.integrityDisagreement &&
    (trade.lifecycleState === 'Open' || isClosed);
  let lotMatchesClosedHeader = isShortOption ? 'Bought back' : 'Sold';
  if (isMultiLeg) {
    lotMatchesClosedHeader = 'Closed';
  }

  const settlementDueEval = evaluation?.availability === 'SettlementDue' ? evaluation : null;
  const liveEval = evaluation?.availability === 'Available' ? evaluation : null;
  const priorFallback =
    evaluation?.availability === 'Unavailable' || evaluation?.availability === 'SettlementDue'
      ? evaluation.priorContext
      : null;
  const displayEval = liveEval ?? priorFallback?.evaluation ?? null;

  const renderTodayDrawerContent = () => {
    if (settlementDueEval) {
      return (
        <div>
          <h2 className={styles.cardTitle}>
            Settlement Due — {settlementDueEval.contractLabel}
          </h2>
          <p className={styles.muted} style={{ marginBottom: 12 }}>
            This contract reached expiration on{' '}
            {formatSessionDateShort(settlementDueEval.expirationDate)}. Live Marks are no longer
            evaluated — record your closing fill, expiration ($0.00), or assignment to close this
            Trade.
          </p>
          {canRecordExit && (
            <button
              type="button"
              className={styles.btnPrimary}
              onClick={() => {
                setShowRecordEntry(false);
                setShowRecordExit(true);
              }}
            >
              Record exit / settlement
            </button>
          )}
        </div>
      );
    }

    if (liveEval) {
      return (
        <>
          <h2 className={styles.cardTitle}>
            Marks: {detail.expectedSessionDateShort}
            {liveEval.priorSessionDate
              ? ` against ${formatSessionDateShort(liveEval.priorSessionDate)}`
              : ''}
          </h2>
          <div className={styles.tableScrollCard} tabIndex={0} role="region" aria-label="Today mark comparison table">
            <table className={styles.table} aria-label="Today mark comparison">
              <thead>
                <tr>
                  <th>Instrument</th>
                  <th>
                    {liveEval.priorSessionDate
                      ? formatSessionDateShort(liveEval.priorSessionDate)
                      : 'Prior'}
                  </th>
                  <th>{detail.expectedSessionDateShort}</th>
                  <th>Change</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <strong>{trade.symbol} Mark</strong>
                  </td>
                  <td className={styles.mono}>{liveEval.priorMarkDisplay ?? '—'}</td>
                  <td className={styles.mono}>
                    <strong>{liveEval.currentMarkDisplay}</strong>
                  </td>
                  <td className={styles.mono}>{liveEval.markChangeDisplay ?? '—'}</td>
                </tr>
                {isOption && liveEval.currentOptionMarkDisplay !== null && (
                  <tr>
                    <td>
                      <strong>
                        {detail.activeOptionContract?.right ?? 'Option'} Mark
                      </strong>
                    </td>
                    <td className={styles.mono}>{liveEval.priorOptionMarkDisplay ?? '—'}</td>
                    <td className={styles.mono}>
                      <strong>{liveEval.currentOptionMarkDisplay}</strong>
                    </td>
                    <td className={styles.mono}>{liveEval.optionMarkChangeDisplay ?? '—'}</td>
                  </tr>
                )}
                {isMultiLeg &&
                  (liveEval.legMarks ?? []).map((leg) => (
                    <tr key={leg.occKey}>
                      <td>
                        <strong>
                          {leg.positionSide} {formatOptionContractShort(leg.optionContract)}
                        </strong>
                      </td>
                      <td className={styles.mono}>{leg.priorMarkDisplay ?? '—'}</td>
                      <td className={styles.mono}>
                        <strong>{leg.currentMarkDisplay}</strong>
                      </td>
                      <td className={styles.mono}>{leg.markChangeDisplay ?? '—'}</td>
                    </tr>
                  ))}
                {isMultiLeg && liveEval.netSpreadMarkDisplay && (
                  <tr>
                    <td>
                      <strong>Net Spread Mark</strong>
                    </td>
                    <td className={styles.mono}>{liveEval.priorNetSpreadMarkDisplay ?? '—'}</td>
                    <td className={styles.mono}>
                      <strong>{liveEval.netSpreadMarkDisplay}</strong>
                    </td>
                    <td className={styles.mono}>{liveEval.netSpreadMarkChangeDisplay ?? '—'}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {renderWherePriceSits({
            detail,
            liveEval,
            isMultiLeg,
            isOption,
            contractLabel,
            underlyingStopCond,
            underlyingTargetCond,
            optionStopCond,
            optionTargetCond,
            spreadStopCond,
            spreadTargetCond,
          })}
        </>
      );
    }

    if (detail.openedAfterCutoffDateShort) {
      return (
        <div>
          <h2 className={styles.cardTitle}>
            Opened on {detail.openedAfterCutoffDateShort} — enters Daily Review after close
          </h2>
          <p className={styles.muted}>
            This Trade was entered after the latest completed session (
            {detail.expectedSessionDateShort}). Authoritative Marks and Daily Review valuation
            become available after today&apos;s market close.
          </p>
        </div>
      );
    }

    return (
      <div>
        <h2 className={styles.cardTitle}>Marks needed for {detail.expectedSessionDateShort}</h2>
        <p className={styles.muted} style={{ marginBottom: 12 }}>
          Today&apos;s authoritative valuation is Unavailable until all required closing Marks are
          entered in Review.
        </p>
        {evaluation?.availability === 'Unavailable' && (
          <div style={{ marginBottom: 12 }}>
            {evaluation.partial.missingInstruments.length > 0 && (
              <p className={styles.muted} style={{ margin: '0 0 6px' }}>
                Missing for {detail.expectedSessionDateShort}:{' '}
                {evaluation.partial.missingInstruments.map((m) => `${m} Mark`).join(', ')}
              </p>
            )}
            <UnavailablePartialSummary evaluation={evaluation} showRealized />
            {priorFallback && (
              <p className={cockpitStyles.priorNote}>
                Showing prior synchronized valuation from{' '}
                {formatSessionDateShort(priorFallback.asOfSessionDate)}:{' '}
                {priorFallback.evaluation.openPnlDisplay}.
              </p>
            )}
            {evaluation.partial.openPnlDisplay !== null && (
              <p className={styles.muted} style={{ margin: '0 0 6px' }}>
                Partial Option Open P&amp;L: {evaluation.partial.openPnlDisplay} (Realized:{' '}
                {evaluation.partial.realizedPnlDisplay})
              </p>
            )}
            {evaluation.partial.conditions.length > 0 && (
              <ul className={cockpitStyles.conditionList}>
                {evaluation.partial.conditions.map((cond, idx) => (
                  <li key={cond.id ?? `partial-cond-${idx}`} className={cockpitStyles.conditionItem}>
                    <span>
                      <span
                        className={`${styles.pill} ${
                          cond.status === 'Breached'
                            ? styles.pillDanger
                            : cond.status === 'Reached'
                              ? styles.pillSuccess
                              : styles.pillWarning
                        }`}
                      >
                        {cond.status === 'Breached'
                          ? 'Stop Breached'
                          : cond.status === 'Reached'
                            ? 'Target Reached'
                            : cond.role}
                      </span>
                    </span>
                    <span className={cockpitStyles.condWhat}>{cond.conditionText ?? ''}</span>
                    {'unavailableReason' in cond && cond.unavailableReason && (
                      <span className={styles.muted} style={{ gridColumn: '1 / -1' }}>
                        {cond.unavailableReason}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <button type="button" className={styles.btnPrimary} onClick={onGoToReview}>
          Enter Marks in the Review
        </button>
      </div>
    );
  };

  return (
    <section aria-labelledby="cockpit-symbol-heading">
      <div style={{ marginBottom: 12 }}>
        <button type="button" className={styles.btnSecondary} onClick={onBack}>
          ← Back to Trades
        </button>
      </div>

      {derived.integrityDisagreement && (
        <div className={styles.alertError} role="alert">
          <strong>Facts can&apos;t be replayed:</strong> Stored lifecycle state (
          {trade.lifecycleState}) disagrees with derived position facts (
          {derived.derivedLifecycleState}). This Trade is read-only until inspected; no automatic
          repair has been applied.
        </div>
      )}

      {showRecordEntry && (
        <RecordEntryPanel
          tradeId={trade.id}
          symbol={trade.symbol}
          instrumentKind={detail.instrumentKind}
          openingSide={detail.openingSide}
          right={detail.optionRight}
          requiresContractSpec={requiresContractSpec}
          isMultiLeg={isMultiLeg}
          structureCashflow={detail.structureCashflow}
          plannedLegs={trade.plannedLegs}
          servedQtyByLegId={servedQtyByLegId}
          expectedFactRevision={trade.factRevision}
          defaultQuantity={detail.defaultEntryQuantityDisplay}
          defaultPrice={detail.defaultEntryPriceNumeric}
          latestExecutionIso={executions[executions.length - 1]?.economicTime ?? null}
          journal={journal}
          workflows={workflows}
          clock={clock}
          writable={writable}
          onRecorded={() => {
            setShowRecordEntry(false);
            setActiveDrawer('position');
            void loadDetail();
            onTradeMutated();
          }}
          onConflict={() => {
            void loadDetail();
          }}
          onCancel={() => setShowRecordEntry(false)}
          onDirtyChange={onDirtyChange}
        />
      )}

      {showRecordExit && (
        <RecordExitPanel
          tradeId={trade.id}
          symbol={trade.symbol}
          instrumentKind={detail.instrumentKind}
          positionSide={detail.positionSide}
          closingSide={detail.closingSide}
          contractLabel={displayContractHeader}
          isMultiLeg={isMultiLeg}
          structureCashflow={detail.structureCashflow}
          openLegs={derived.legs}
          matchedSpreadQuantityDisplay={derived.matchedSpreadQuantityDisplay}
          conditions={planConditions}
          expectedFactRevision={trade.factRevision}
          openSharesDisplay={derived.openSharesDisplay}
          openShares={derived.openShares}
          closeReasons={detail.activeCloseReasons}
          latestExecutionIso={executions[executions.length - 1]?.economicTime ?? null}
          workflows={workflows}
          journal={journal}
          clock={clock}
          writable={writable}
          stopPrice={ExactNumber.fromJSON(trade.stopPrice)}
          targetPrice={ExactNumber.fromJSON(trade.targetPrice)}
          stopPriceDisplay={detail.stopPriceDisplay}
          targetPriceDisplay={detail.targetPriceDisplay}
          onSuccess={() => {
            setShowRecordExit(false);
            setActiveDrawer('position');
            void loadDetail();
            onTradeMutated();
          }}
          onConflict={() => {
            void loadDetail();
          }}
          onCancel={() => setShowRecordExit(false)}
          onDirtyChange={onDirtyChange}
        />
      )}

      <div className={cockpitStyles.cockpitGrid}>
        {/* Sticky left State-of-Play rail — stacked white cards matching prototypes/trade-detail/index.html C. Cockpit */}
        <aside className={cockpitStyles.rail} aria-label="Trade state of play">
          {/* Card 1: Identity & Primary Actions */}
          <div className={cockpitStyles.railCard}>
            <div className={styles.spaceBetween}>
              <h1 id="cockpit-symbol-heading" className={cockpitStyles.railSymbol}>
                {trade.symbol}
              </h1>
              <span
                className={`${styles.pill} ${
                  settlementDueEval
                    ? styles.pillWarning
                    : trade.lifecycleState === 'Open'
                      ? styles.pillInfo
                      : ''
                }`}
              >
                {settlementDueEval ? 'Settlement Due' : trade.lifecycleState}
              </span>
            </div>
            <div className={styles.muted} style={{ marginTop: 4 }}>
              <div>{detail.strategyLabel}</div>
              <div>
                {detail.institutionLabel}, {detail.accountLabel}
              </div>
              {isOption && displayContractHeader && (
                <div style={{ marginTop: 4, color: 'var(--ink)', fontWeight: 600 }}>
                  {displayContractHeader}
                </div>
              )}
              {isOption && detail.expirationCountdown && (
                <div>
                  {detail.expirationCountdown.sessionsLeft < 0 ? (
                    <>Expired {detail.expirationCountdown.expirationDateShort} (Due for settlement)</>
                  ) : (
                    <>
                      Expires {detail.expirationCountdown.expirationDateShort} (
                      {detail.expirationCountdown.isExpiredOrDue
                        ? 'Due for settlement'
                        : `${detail.expirationCountdown.sessionsLeft} trading ${
                            detail.expirationCountdown.sessionsLeft === 1
                              ? 'session'
                              : 'sessions'
                          } / ${detail.expirationCountdown.calendarDaysLeft}d`}
                      )
                    </>
                  )}
                </div>
              )}
              {isOption && !contractLabel && trade.selectionCriteria && (
                <div style={{ marginTop: 4 }}>
                  Criteria: {trade.selectionCriteria.expirationRule} ·{' '}
                  {trade.selectionCriteria.strikeRule}
                </div>
              )}
            </div>
            {(canRecordEntry || canRecordExit || canReplay) &&
              !showRecordEntry &&
              !showRecordExit && (
                <div className={cockpitStyles.railActions}>
                  {canRecordEntry && (
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      onClick={() => {
                        setShowRecordExit(false);
                        setShowRecordEntry(true);
                      }}
                    >
                      Record entry
                    </button>
                  )}
                  {canRecordExit && (
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      onClick={() => {
                        setShowRecordEntry(false);
                        setShowRecordExit(true);
                      }}
                    >
                      Record exit
                    </button>
                  )}
                  {canReplay && (
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      onClick={(e) => onOpenReplay(trade.id, e.currentTarget)}
                    >
                      Replay
                    </button>
                  )}
                </div>
              )}
          </div>

          {/* Card 2: P&L & Open Shares/Contracts */}
          <div className={cockpitStyles.railCard}>
            {isClosed ? (
              <>
                <div
                  className={`${cockpitStyles.railPnl} ${
                    derived.realizedPnl.num >= 0n ? cockpitStyles.up : cockpitStyles.down
                  }`}
                >
                  {derived.realizedPnlDisplay}
                </div>
                <div className={styles.muted} style={{ marginTop: 4 }}>
                  <strong
                    className={
                      derived.realizedPnl.num >= 0n ? cockpitStyles.up : cockpitStyles.down
                    }
                  >
                    {derived.realizedRDisplay ?? '—'}
                  </strong>{' '}
                  realized, final
                </div>
              </>
            ) : settlementDueEval ? (
              <>
                <div
                  className={cockpitStyles.railPnl}
                  style={{ color: 'var(--warning-ink)', fontSize: '1.35rem' }}
                >
                  Settlement Due
                </div>
                <div className={styles.muted} style={{ marginTop: 6 }}>
                  Expired {formatSessionDateShort(settlementDueEval.expirationDate)}. Record your
                  closing fill, expiration ($0.00), or assignment to settle.
                </div>
                {settlementDueEval.priorContext && (
                  <div className={styles.muted} style={{ marginTop: 4, fontSize: '0.84rem' }}>
                    Prior ({formatSessionDateShort(settlementDueEval.priorContext.asOfSessionDate)}
                    ): {settlementDueEval.priorContext.evaluation.openPnlDisplay}
                  </div>
                )}
              </>
            ) : liveEval ? (
              <>
                <div
                  className={`${cockpitStyles.railPnl} ${
                    (derived.lotMatches.length > 0 ? liveEval.combinedPnl : liveEval.openPnl).num >=
                    0n
                      ? cockpitStyles.up
                      : cockpitStyles.down
                  }`}
                >
                  {derived.lotMatches.length > 0
                    ? liveEval.combinedPnlDisplay
                    : liveEval.openPnlDisplay}
                </div>
                <div className={styles.muted} style={{ marginTop: 4 }}>
                  <strong>
                    {derived.lotMatches.length > 0
                      ? liveEval.combinedPnlRDisplay
                      : liveEval.openPnlRDisplay}
                  </strong>
                  {renderRailValueSubtitle({
                    tradeSymbol: trade.symbol,
                    expectedSessionDateShort: detail.expectedSessionDateShort,
                    liveEval,
                  })}
                </div>
                {isOption && liveEval.expirationPnlAtUnderlyingDisplay && (
                  <div className={styles.muted} style={{ marginTop: 4, fontSize: '0.84rem' }}>
                    With {trade.symbol} at {liveEval.currentMarkDisplay} at exp:{' '}
                    {liveEval.expirationPnlAtUnderlyingDisplay}
                  </div>
                )}
                {derived.lotMatches.length > 0 && (
                  <div className={styles.muted} style={{ marginTop: 4, fontSize: '0.84rem' }}>
                    Open {liveEval.openPnlDisplay} · Realized {derived.realizedPnlDisplay}
                  </div>
                )}
              </>
            ) : priorFallback ? (
              <>
                <div className={`${cockpitStyles.railPnl} ${styles.muted}`}>
                  {priorFallback.evaluation.openPnlDisplay}
                </div>
                <div style={{ marginTop: 6 }}>
                  <span className={`${styles.pill} ${styles.pillWarning}`}>
                    {evaluation?.availability === 'Unavailable' &&
                    evaluation.acknowledgedUnavailable
                      ? 'No price today'
                      : 'Marks needed'}
                  </span>
                </div>
                <div className={styles.muted} style={{ marginTop: 4 }}>
                  At the {formatSessionDateShort(priorFallback.asOfSessionDate)} Marks (today
                  Unavailable)
                </div>
                <UnavailablePartialSummary evaluation={evaluation} />
                {derived.lotMatches.length > 0 && (
                  <div className={styles.muted} style={{ marginTop: 4, fontSize: '0.84rem' }}>
                    Realized: {derived.realizedPnlDisplay}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className={cockpitStyles.railPnl}>—</div>
                <div className={styles.muted} style={{ marginTop: 4 }}>
                  {trade.lifecycleState === 'Planned'
                    ? 'Trade P&L once the entry is recorded and marked'
                    : 'No Marks yet — enter Marks in Review to compute P&L'}
                </div>
                <UnavailablePartialSummary evaluation={evaluation} />
                {derived.lotMatches.length > 0 && (
                  <div className={styles.muted} style={{ marginTop: 4, fontSize: '0.84rem' }}>
                    Realized so far: {derived.realizedPnlDisplay}
                  </div>
                )}
              </>
            )}
            <div className={styles.mono} style={{ marginTop: 8, fontWeight: 600 }}>
              {isMultiLeg && detail.openSpreadSummaryDisplay
                ? detail.openSpreadSummaryDisplay
                : `${derived.openSharesDisplay} of ${detail.plannedQuantityDisplay} ${unitPlural} open`}
            </div>
            {isMultiLeg && derived.legs.some((l) => l.openQuantity.num > 0n) && (
              <div className={styles.muted} style={{ marginTop: 6, fontSize: '0.84rem' }}>
                {derived.legs
                  .filter((l) => l.openQuantity.num > 0n)
                  .map((l) => (
                    <div key={l.legKey}>
                      {l.positionSide} {formatOptionContractShort(l.optionContract)}:{' '}
                      <span className={styles.mono}>{l.openQuantityDisplay}</span>
                    </div>
                  ))}
                {derived.excessLeg && (
                  <div style={{ marginTop: 4, color: 'var(--amber)', fontWeight: 600 }}>
                    Excess: +{derived.excessLeg.excessQuantityDisplay}{' '}
                    {derived.excessLeg.positionSide}{' '}
                    {formatOptionContractShort(derived.excessLeg.optionContract)}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Card 2b: Result rail card when Closed */}
          {isClosed && (
            <section className={cockpitStyles.railCard} aria-labelledby="cockpit-result-heading">
              <h2 id="cockpit-result-heading" className={styles.cardTitle}>
                Result
              </h2>
              <dl className={cockpitStyles.kv}>
                <dt>Terminal Disposition</dt>
                <dd>{derived.terminalDisposition ?? 'Closed'}</dd>
                <dt>Close Reason</dt>
                <dd>{detail.closeReasonLabel ?? '—'}</dd>
                <dt>Closed</dt>
                <dd>{detail.closedAtShort ?? '—'}</dd>
                <dt>Entry / Exit Scaling</dt>
                <dd>{formatScalingLabel(derived.entryExitScaling)}</dd>
                {planVsActual?.optionDispositionTimingDisplay && (
                  <>
                    <dt>Option Disposition Timing</dt>
                    <dd>{planVsActual.optionDispositionTimingDisplay}</dd>
                  </>
                )}
              </dl>
            </section>
          )}

          {/* Card 3: Needs you (when Outstanding Debt or Settlement Due exists) */}
          {renderNeedsYouCard(
            outstandingDebt,
            detail.expectedSessionDate,
            settlementDueEval
              ? {
                  contractLabel: settlementDueEval.contractLabel,
                  openQuantityDisplay: settlementDueEval.openQuantityDisplay,
                  expirationDate: settlementDueEval.expirationDate,
                }
              : null,
          )}

          {/* Card 4: Conditions (Closed lists frozen conditions without live figures or extremes) */}
          <div className={cockpitStyles.railCard}>
            <div className={styles.spaceBetween} style={{ marginBottom: 8 }}>
              <h2 className={styles.cardTitle} style={{ margin: 0 }}>
                Conditions
              </h2>
              {!isClosed && !liveEval && priorFallback && (
                <span className={styles.muted} style={{ fontSize: '0.76rem' }}>
                  At {formatSessionDateShort(priorFallback.asOfSessionDate)}
                </span>
              )}
            </div>
            <ul className={cockpitStyles.conditionList}>
              {(displayEval
                ? displayEval.stopConditions.length > 0
                  ? displayEval.stopConditions
                  : [displayEval.stopCondition]
                : planConditions.filter((c) => c.role === 'Stop')
              ).map((cond, idx) => {
                if ('role' in cond && 'impactDollars' in cond) {
                  return (
                    <li
                      key={cond.id ?? `stop-${idx}`}
                      className={cockpitStyles.conditionItem}
                    >
                      <span>
                        <span className={`${styles.pill} ${styles.pillDanger}`}>
                          {!isClosed && cond.status === 'Breached' ? 'Stop Breached' : 'Stop'}
                        </span>
                        {!isClosed && cond.nearest && (
                          <span className={cockpitStyles.near}>nearest</span>
                        )}
                      </span>
                      {!isClosed && (
                        <span
                          className={`${cockpitStyles.condFig} ${
                            cond.impactDollars.num < 0n ? cockpitStyles.down : cockpitStyles.up
                          }`}
                        >
                          {cond.impactDisplay} ({cond.impactRDisplay})
                        </span>
                      )}
                      <span className={cockpitStyles.condWhat}>
                        {cond.conditionText ??
                          `${formatConditionSubject(cond.target, trade.symbol)} ${
                            cond.direction === 'AtOrAbove' ? 'at or above' : 'at or below'
                          } ${cond.triggerPriceDisplay}`}
                      </span>
                      {renderConditionExplanation(cond)}
                      {!isClosed && cond.overrunDisplay && (
                        <span
                          className={`${styles.muted} ${cockpitStyles.down}`}
                          style={{ gridColumn: '1 / -1' }}
                        >
                          Overrun past Stop: {cond.overrunDisplay}
                        </span>
                      )}
                    </li>
                  );
                }
                const trigStr = toMoneyString(ExactNumber.fromJSON(cond.triggerPrice));
                return (
                  <li key={cond.id} className={cockpitStyles.conditionItem}>
                    <span>
                      <span className={`${styles.pill} ${styles.pillDanger}`}>Stop</span>
                    </span>
                    {!isClosed && cond.frozenLossDollars && (
                      <span className={`${cockpitStyles.condFig} ${cockpitStyles.down}`}>
                        -{toMoneyString(ExactNumber.fromJSON(cond.frozenLossDollars))}
                      </span>
                    )}
                    <span className={cockpitStyles.condWhat}>
                      {formatConditionSubject(cond.target, trade.symbol)}{' '}
                      {cond.direction === 'AtOrAbove' ? 'at or above' : 'at or below'} {trigStr}
                    </span>
                  </li>
                );
              })}

              {(displayEval
                ? displayEval.targetConditions.length > 0
                  ? displayEval.targetConditions
                  : [displayEval.targetCondition]
                : planConditions.filter((c) => c.role === 'Target')
              ).map((cond, idx) => {
                if ('role' in cond && 'impactDollars' in cond) {
                  return (
                    <li
                      key={cond.id ?? `target-${idx}`}
                      className={cockpitStyles.conditionItem}
                    >
                      <span>
                        <span className={`${styles.pill} ${styles.pillSuccess}`}>
                          {!isClosed && cond.status === 'Reached' ? 'Target Reached' : 'Target'}
                        </span>
                        {!isClosed && cond.nearest && (
                          <span className={cockpitStyles.near}>nearest</span>
                        )}
                      </span>
                      {!isClosed && (
                        <span
                          className={`${cockpitStyles.condFig} ${
                            cond.impactDollars.num >= 0n ? cockpitStyles.up : cockpitStyles.down
                          }`}
                        >
                          {cond.impactDisplay} ({cond.impactRDisplay})
                        </span>
                      )}
                      <span className={cockpitStyles.condWhat}>
                        {cond.conditionText ??
                          `${formatConditionSubject(cond.target, trade.symbol)} ${
                            cond.direction === 'AtOrBelow' ? 'at or below' : 'at or above'
                          } ${cond.triggerPriceDisplay}`}
                      </span>
                      {renderConditionExplanation(cond)}
                    </li>
                  );
                }
                const trigStr = toMoneyString(ExactNumber.fromJSON(cond.triggerPrice));
                return (
                  <li key={cond.id} className={cockpitStyles.conditionItem}>
                    <span>
                      <span className={`${styles.pill} ${styles.pillSuccess}`}>Target</span>
                    </span>
                    {!isClosed && cond.frozenRewardDollars && (
                      <span className={`${cockpitStyles.condFig} ${cockpitStyles.up}`}>
                        +{toMoneyString(ExactNumber.fromJSON(cond.frozenRewardDollars))}
                      </span>
                    )}
                    <span className={cockpitStyles.condWhat}>
                      {formatConditionSubject(cond.target, trade.symbol)}{' '}
                      {cond.direction === 'AtOrBelow' ? 'at or below' : 'at or above'} {trigStr}
                    </span>
                  </li>
                );
              })}

              {!displayEval && planConditions.length === 0 && (
                <>
                  <li className={cockpitStyles.conditionItem}>
                    <span>
                      <span className={`${styles.pill} ${styles.pillDanger}`}>Stop</span>
                    </span>
                    {!isClosed && (
                      <span className={`${cockpitStyles.condFig} ${cockpitStyles.down}`}>
                        -{planFact.baseline.originalPlannedRiskDisplay} (-1.00R)
                      </span>
                    )}
                    <span className={cockpitStyles.condWhat}>
                      {trade.symbol} at or below {detail.stopPriceDisplay}
                    </span>
                  </li>
                  <li className={cockpitStyles.conditionItem}>
                    <span>
                      <span className={`${styles.pill} ${styles.pillSuccess}`}>Target</span>
                    </span>
                    {!isClosed && (
                      <span className={`${cockpitStyles.condFig} ${cockpitStyles.up}`}>
                        +{planFact.baseline.originalPlannedRewardDisplay} (+
                        {planFact.baseline.plannedRewardToRiskDisplay})
                      </span>
                    )}
                    <span className={cockpitStyles.condWhat}>
                      {trade.symbol} at or above {detail.targetPriceDisplay}
                    </span>
                  </li>
                </>
              )}
            </ul>

            {!isClosed && (
              <>
                {displayEval?.balancedCoreNote && (
                  <p className={cockpitStyles.subNote}>{displayEval.balancedCoreNote}</p>
                )}
                <div className={cockpitStyles.extremes}>
                  {displayEval ? (
                    <>
                      <div>
                        <strong>Worst case:</strong> {formatWorstCaseDisplay(displayEval)}
                        {!isOption && ` if ${trade.symbol} goes to zero`}
                      </div>
                      <div>
                        <strong>Max reward:</strong> {formatMaxRewardDisplay(displayEval.maxReward)}
                      </div>
                    </>
                  ) : (
                    'Distances to each condition arrive with the first Marks after entry.'
                  )}
                </div>
              </>
            )}
          </div>
        </aside>

        {/* Right conditional tabbed drawers */}
        <div className={cockpitStyles.drawerColumn}>
          <div className={cockpitStyles.tabBar} role="tablist" aria-label="Trade detail drawers">
            {hasTodayDrawer && (
              <button
                type="button"
                role="tab"
                aria-selected={activeDrawer === 'today'}
                className={`${cockpitStyles.tabButton} ${
                  activeDrawer === 'today' ? cockpitStyles.tabButtonActive : ''
                }`}
                onClick={() => setActiveDrawer('today')}
              >
                Today
              </button>
            )}
            {hasPositionDrawer && (
              <button
                type="button"
                role="tab"
                aria-selected={activeDrawer === 'position'}
                className={`${cockpitStyles.tabButton} ${
                  activeDrawer === 'position' ? cockpitStyles.tabButtonActive : ''
                }`}
                onClick={() => setActiveDrawer('position')}
              >
                {isClosed ? 'Position' : `Position (${derived.openLots.length})`}
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={activeDrawer === 'plan'}
              className={`${cockpitStyles.tabButton} ${
                activeDrawer === 'plan' ? cockpitStyles.tabButtonActive : ''
              }`}
              onClick={() => setActiveDrawer('plan')}
            >
              Plan and Risk
            </button>
            {hasHistoryDrawer && (
              <button
                type="button"
                role="tab"
                aria-selected={activeDrawer === 'history'}
                className={`${cockpitStyles.tabButton} ${
                  activeDrawer === 'history' ? cockpitStyles.tabButtonActive : ''
                }`}
                onClick={() => setActiveDrawer('history')}
              >
                Price History
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={activeDrawer === 'journal'}
              className={`${cockpitStyles.tabButton} ${
                activeDrawer === 'journal' ? cockpitStyles.tabButtonActive : ''
              }`}
              onClick={() => setActiveDrawer('journal')}
            >
              Journal ({journalEntries.length + outstandingDebt.length + journalDeclines.length})
            </button>
          </div>

          {activeDrawer === 'today' && hasTodayDrawer && (
            <div className={styles.card} role="tabpanel" aria-label="Today">
              {renderTodayDrawerContent()}
            </div>
          )}

          {activeDrawer === 'position' && hasPositionDrawer && (
            <div className={styles.card} role="tabpanel" aria-label="Position">
              <div className={styles.spaceBetween} style={{ marginBottom: 12 }}>
                <h2
                  ref={positionHeadingRef}
                  tabIndex={-1}
                  className={styles.cardTitle}
                  style={{ margin: 0 }}
                >
                  {isClosed ? 'Lot Matches & Executions' : 'Open Lots & Executions'}
                </h2>
                {!isClosed && !liveEval && <span className={styles.pill}>No Marks yet</span>}
              </div>

              {derived.plannedLegFulfillment.length > 0 && (
                <div
                  style={{ overflowX: 'auto', marginBottom: 14 }}
                  tabIndex={0}
                  role="region"
                  aria-label="Planned-Leg Fulfillment table"
                >
                  <table className={styles.table} aria-label="Planned-Leg Fulfillment">
                    <thead>
                      <tr>
                        <th>Planned leg</th>
                        <th>Planned</th>
                        <th>Filled</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {derived.plannedLegFulfillment.map((leg) => (
                        <tr key={leg.plannedLegId}>
                          <td>{leg.roleLabel}</td>
                          <td className={styles.mono}>{formatQuantityString(leg.plannedQuantity)}</td>
                          <td className={styles.mono}>{formatQuantityString(leg.servedQuantity)}</td>
                          <td>
                            <span className={styles.pill}>
                              {formatPlannedLegFulfillment(leg.status)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {derived.openLots.length > 0 && (
                <div style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label="Open lots table">
                  <table className={styles.table} aria-label="Open lots">
                    <thead>
                      <tr>
                        <th>Open lot</th>
                        {isMultiLeg && <th>Contract</th>}
                        {isMultiLeg && <th>Side</th>}
                        <th>{isOption ? 'Contracts' : 'Shares'}</th>
                        <th>Price</th>
                        <th>Fee left</th>
                        <th>Intent</th>
                      </tr>
                    </thead>
                    <tbody>
                      {derived.openLots.map((lot) => (
                        <tr key={lot.executionId}>
                          <td className={`${styles.muted} ${styles.nowrap}`}>
                            {formatShortTimestamp(lot.economicTime)}
                          </td>
                          {isMultiLeg && (
                            <td className={styles.nowrap}>
                              {lot.optionContract ? formatOptionContractShort(lot.optionContract) : trade.symbol}
                            </td>
                          )}
                          {isMultiLeg && <td>{lot.positionSide ?? '—'}</td>}
                          <td className={styles.mono}>{lot.quantityDisplay}</td>
                          <td className={styles.mono}>{lot.fillPriceDisplay}</td>
                          <td className={styles.mono}>{lot.unconsumedOpeningFeeDisplay}</td>
                          <td>
                            <span className={styles.pill}>
                              {formatPlannedLegIntent(lot.plannedLegIntent)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <dl className={cockpitStyles.kv} style={{ marginTop: 14 }}>
                {!isClosed && liveEval && (
                  <>
                    <dt>Open P&amp;L</dt>
                    <dd className={liveEval.openPnl.num >= 0n ? cockpitStyles.up : cockpitStyles.down}>
                      {liveEval.openPnlDisplay}
                    </dd>
                  </>
                )}
                {derived.lotMatches.length > 0 && (
                  <>
                    <dt>Realized</dt>
                    <dd
                      className={
                        derived.realizedPnl.num >= 0n ? cockpitStyles.up : cockpitStyles.down
                      }
                    >
                      {derived.realizedPnlDisplay}
                      {derived.realizedRDisplay ? ` · ${derived.realizedRDisplay}` : ''}
                    </dd>
                  </>
                )}
                <dt>Fees paid</dt>
                <dd>{derived.feeReconciliation.incurredFeesDisplay}</dd>
                {derived.averageEntryPrice && (
                  <>
                    <dt>Average entry fill</dt>
                    <dd>{derived.averageEntryPriceDisplay}</dd>
                  </>
                )}
                <dt>Planned leg fulfillment</dt>
                <dd>{formatPlannedLegFulfillment(derived.fulfillment)}</dd>
                {derived.entryExitScaling && (
                  <>
                    <dt>Entry / Exit Scaling</dt>
                    <dd>{formatScalingLabel(derived.entryExitScaling)}</dd>
                  </>
                )}
              </dl>

              {derived.lotMatches.length > 0 && (
                <>
                  <h3 className={cockpitStyles.cSub}>Lot Matches</h3>
                  <div style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label="Lot Matches table">
                    <table className={styles.table} aria-label="Lot Matches">
                      <thead>
                        <tr>
                          <th>{lotMatchesClosedHeader}</th>
                          {isMultiLeg && <th>Contract</th>}
                          {isMultiLeg && <th>Side</th>}
                          <th>{isOption ? 'Contracts' : 'Shares'}</th>
                          <th>Opened at</th>
                          <th>Closed at</th>
                          <th>Realized</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...derived.lotMatches].reverse().map((m, idx) => (
                          <tr key={`${m.openingExecutionId}-${m.disposalExecutionId}-${idx}`}>
                            <td className={`${styles.muted} ${styles.nowrap}`}>
                              {formatShortTimestamp(m.disposedAtEconomicTime)}
                            </td>
                            {isMultiLeg && (
                              <td className={styles.nowrap}>
                                {m.optionContract ? formatOptionContractShort(m.optionContract) : trade.symbol}
                              </td>
                            )}
                            {isMultiLeg && <td>{m.positionSide ?? '—'}</td>}
                            <td className={styles.mono}>{m.matchedQuantityDisplay}</td>
                            <td className={styles.mono}>
                              {m.openingPriceDisplay} (
                              {formatShortTimestamp(m.openedAtEconomicTime)})
                            </td>
                            <td className={styles.mono}>{m.disposalPriceDisplay}</td>
                            <td
                              className={`${styles.mono} ${
                                m.realizedPnl.num >= 0n ? cockpitStyles.up : cockpitStyles.down
                              }`}
                            >
                              {m.realizedPnlDisplay}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className={styles.muted} style={{ fontSize: '0.82rem', margin: '6px 0 0' }}>
                    Each match&apos;s amount is rounded to the cent for display.
                  </p>

                  <details className={cockpitStyles.cMore}>
                    <summary>Fee reconciliation</summary>
                    <dl className={cockpitStyles.kv}>
                      <dt>Incurred fees</dt>
                      <dd>{derived.feeReconciliation.incurredFeesDisplay}</dd>
                      <dt>Opening fees incurred</dt>
                      <dd>{derived.feeReconciliation.openingFeesIncurredDisplay}</dd>
                      <dt>Opening fees allocated to Lot Matches</dt>
                      <dd>{derived.feeReconciliation.openingFeesAllocatedDisplay}</dd>
                      <dt>Opening fees unconsumed</dt>
                      <dd>{derived.feeReconciliation.openingFeesUnconsumedDisplay}</dd>
                      <dt>Disposal fees incurred</dt>
                      <dd>{derived.feeReconciliation.disposalFeesIncurredDisplay}</dd>
                      <dt>Disposal fees allocated to Lot Matches</dt>
                      <dd>{derived.feeReconciliation.disposalFeesAllocatedDisplay}</dd>
                    </dl>
                  </details>
                </>
              )}

              {executions.length > 0 && (
                <>
                  <h3 className={cockpitStyles.cSub}>Executions</h3>
                  <ol className={cockpitStyles.journalList}>
                    {[...executions].reverse().map((ex) => (
                      <li key={ex.id}>
                        <span className={cockpitStyles.jWhen}>
                          {formatShortTimestamp(ex.economicTime)}
                        </span>
                        <div className={cockpitStyles.jBody}>
                          {formatExecutionActionVerb(ex, trade, derived, isShortOption)}{' '}
                          <span className={styles.mono}>
                            {formatQuantityString(ExactNumber.fromJSON(ex.quantity))}
                          </span>{' '}
                          {ex.optionContract ? formatOptionContractLabel(ex.optionContract) : trade.symbol}{' '}
                          @{' '}
                          <span className={styles.mono}>
                            {toMoneyString(ExactNumber.fromJSON(ex.fillPrice))}
                          </span>
                          , fee{' '}
                          <span className={styles.mono}>
                            {toMoneyString(ExactNumber.fromJSON(ex.fee))}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          )}

          {activeDrawer === 'plan' && (
            <div className={styles.card} role="tabpanel" aria-label="Plan and Risk">
              {planVsActual && (
                <div className={cockpitStyles.kvGroup}>
                  <h2 className={cockpitStyles.kvGroupTitle}>Plan vs. What happened</h2>
                  <div style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label="Plan vs. What happened table">
                    <table className={styles.table} aria-label="Plan vs. What happened">
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th>Plan</th>
                          <th>What happened</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>Entry</td>
                          <td className={styles.mono}>{planVsActual.plannedEntrySummary}</td>
                          <td className={styles.mono}>{planVsActual.actualEntrySummary}</td>
                        </tr>
                        <tr>
                          <td>Stop</td>
                          <td className={styles.mono}>
                            {isOption ? planVsActual.plannedStopDisplay : `${trade.symbol} ≤ ${detail.stopPriceDisplay}`}
                          </td>
                          <td className={planVsActual.stopFirstReachedShort ? cockpitStyles.down : ''}>
                            {planVsActual.stopFirstReachedShort
                              ? `Reached ${planVsActual.stopFirstReachedShort}`
                              : 'Never reached'}
                          </td>
                        </tr>
                        <tr>
                          <td>Target</td>
                          <td className={styles.mono}>
                            {isOption ? planVsActual.plannedTargetDisplay : `${trade.symbol} ≥ ${detail.targetPriceDisplay}`}
                          </td>
                          <td className={planVsActual.targetFirstReachedShort ? cockpitStyles.up : ''}>
                            {planVsActual.targetFirstReachedShort
                              ? `Reached ${planVsActual.targetFirstReachedShort}`
                              : 'Never reached'}
                          </td>
                        </tr>
                        <tr>
                          <td>Exit</td>
                          <td>All at Stop or Target</td>
                          <td className={styles.mono}>{planVsActual.exitSummary}</td>
                        </tr>
                        <tr>
                          <td>Result</td>
                          <td className={styles.mono}>{planVsActual.plannedResultSummary}</td>
                          <td
                            className={`${styles.mono} ${
                              planVsActual.actualResultPositive
                                ? cockpitStyles.up
                                : cockpitStyles.down
                            }`}
                          >
                            <strong>{planVsActual.actualResultSummary}</strong>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className={cockpitStyles.kvGroup}>
                <h2 className={cockpitStyles.kvGroupTitle}>Frozen Plan Baseline</h2>
                <dl className={cockpitStyles.kv}>
                  <dt>Intended entry</dt>
                  <dd>
                    {detail.plannedQuantityDisplay} {unitPlural} @ {detail.intendedEntryDisplay}
                  </dd>
                  {isMultiLeg && detail.structureCashflow && (
                    <>
                      <dt>Structure</dt>
                      <dd>{detail.structureCashflow} Spread</dd>
                    </>
                  )}
                  {isMultiLeg && trade.plannedLegs && trade.plannedLegs.length > 0 && (
                    <>
                      <dt>Planned Legs</dt>
                      <dd>
                        {trade.plannedLegs
                          .map(
                            (l) =>
                              `Leg ${l.roleIndex + 1}: ${l.side} ${
                                l.optionContract
                                  ? formatOptionContractShort(l.optionContract)
                                  : l.instrument
                              }`,
                          )
                          .join(' · ')}
                      </dd>
                    </>
                  )}
                  {isOption && !isMultiLeg && contractLabel && (
                    <>
                      <dt>Contract</dt>
                      <dd>{contractLabel}</dd>
                    </>
                  )}
                  {isOption && !contractLabel && trade.selectionCriteria && (
                    <>
                      <dt>Selection criteria</dt>
                      <dd>
                        {trade.selectionCriteria.expirationRule} ·{' '}
                        {trade.selectionCriteria.strikeRule}
                      </dd>
                    </>
                  )}
                  {isOption && !isShortOption && trade.exerciseIntent && (
                    <>
                      <dt>Exercise intent</dt>
                      <dd>
                        {trade.exerciseIntent === 'Authorized'
                          ? 'Authorized (exercise if ITM)'
                          : 'Not authorized in advance'}
                      </dd>
                    </>
                  )}
                  <dt>1R (original risk)</dt>
                  <dd>{planFact.baseline.originalPlannedRiskDisplay}</dd>
                  <dt>Original reward</dt>
                  <dd>{planFact.baseline.originalPlannedRewardDisplay}</dd>
                  <dt>Planned reward : risk</dt>
                  <dd>{planFact.baseline.plannedRewardToRiskDisplay}</dd>
                </dl>
              </div>

              {derived.entryQuality ? (
                <div className={cockpitStyles.kvGroup}>
                  <h3 className={cockpitStyles.kvGroupTitle}>Entry Quality vs. Plan</h3>
                  <dl className={cockpitStyles.kv}>
                    <dt>Average fill</dt>
                    <dd>{derived.entryQuality.averageEntryPriceDisplay}</dd>
                    <dt>Slippage / {isOption ? 'contract' : 'share'}</dt>
                    <dd>{derived.entryQuality.slippagePerShareDisplay}</dd>
                    <dt>Actual initial risk</dt>
                    <dd>{derived.entryQuality.actualInitialRiskDisplay}</dd>
                    <dt>Actual initial reward</dt>
                    <dd>{derived.entryQuality.actualInitialRewardDisplay}</dd>
                    <dt>Actual reward : risk</dt>
                    <dd>{derived.entryQuality.actualInitialRRDisplay}</dd>
                    <dt>Size vs. planned</dt>
                    <dd>{derived.entryQuality.sizeVsPlannedDisplay}</dd>
                  </dl>
                </div>
              ) : (
                <div className={cockpitStyles.kvGroup}>
                  <h3 className={cockpitStyles.kvGroupTitle}>Entry</h3>
                  <dl className={cockpitStyles.kv}>
                    <dt>Status</dt>
                    <dd>Not entered</dd>
                  </dl>
                </div>
              )}

              {(derived.deviations.length > 0 || stopDisciplineDeviations.length > 0) && (
                <div className={styles.alertError} style={{ marginTop: 14 }}>
                  <strong>Fact-Only Deviations:</strong>
                  <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                    {derived.deviations.map((dev, idx) => (
                      <li key={`d-${idx}`}>
                        <strong>{formatDeviationKind(dev.kind)}:</strong> {dev.message}
                      </li>
                    ))}
                    {stopDisciplineDeviations.map((dev) => (
                      <li key={dev.id}>
                        <strong>{formatDeviationKind(dev.kind)}:</strong> {dev.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className={cockpitStyles.kvGroup}>
                <h3 className={cockpitStyles.kvGroupTitle}>Thesis &amp; Invalidation</h3>
                <div className={styles.muted} style={{ fontWeight: 600 }}>
                  Why this trade, why now?
                </div>
                <p style={{ margin: '3px 0 12px' }}>{planFact.thesis}</p>

                <div className={styles.muted} style={{ fontWeight: 600 }}>
                  What would invalidate the thesis?
                </div>
                <p style={{ margin: '3px 0 0' }}>{planFact.invalidation}</p>
              </div>
            </div>
          )}

          {activeDrawer === 'history' && hasHistoryDrawer && (
            <div className={styles.card} role="tabpanel" aria-label="Price History">
              <div className={styles.spaceBetween} style={{ marginBottom: 12 }}>
                <h2 ref={historyHeadingRef} tabIndex={-1} className={styles.cardTitle} style={{ margin: 0 }}>
                  Price History (Completed Sessions)
                </h2>
                <div className={styles.row}>
                  {canReplay && (
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      onClick={(e) => onOpenReplay(trade.id, e.currentTarget)}
                    >
                      Replay
                    </button>
                  )}
                  <button type="button" className={styles.btnSecondary} onClick={onGoToReview}>
                    Enter Marks in the Review
                  </button>
                </div>
              </div>
              {renderPriceHistoryTable({
                tradeSymbol: trade.symbol,
                isMultiLeg,
                isOption,
                optionRightLabel: detail.activeOptionContract?.right ?? 'Option',
                priceHistory,
              })}
            </div>
          )}

          {activeDrawer === 'journal' && (
            <div className={styles.card} role="tabpanel" aria-label="Journal">
              <ol className={cockpitStyles.journalList}>
                {outstandingDebt.map((debt) => {
                  const isCloseReview = debt.entryTypeId === CLOSE_REVIEW_TYPE_ID;
                  const crDue = isCloseReview
                    ? formatCloseReviewDueText(debt.dueSessionDate, detail.expectedSessionDate)
                    : null;
                  return (
                    <li key={debt.id}>
                      <span className={cockpitStyles.jWhen}>
                        {formatShortTimestamp(debt.createdAt)}
                      </span>
                      <div className={cockpitStyles.jBody}>
                        <div className={styles.spaceBetween}>
                          <span className={cockpitStyles.jType}>
                            {isCloseReview ? 'Close Review' : debt.definitionSnapshot.label}
                          </span>
                          <span className={`${styles.pill} ${styles.pillWarning}`}>
                            {crDue ? crDue.badge : 'Deferred · Due in next Review'}
                          </span>
                        </div>
                        <p className={`${styles.muted} ${cockpitStyles.jNote}`}>
                          {crDue
                            ? `${crDue.message}. Complete or decline in Daily Review.`
                            : 'Reflection deferred during market hours; original trigger-time prompts are preserved for after-close Review.'}
                        </p>
                      </div>
                    </li>
                  );
                })}

                {journalDeclines.map((dec) => (
                  <li key={dec.id}>
                    <span className={cockpitStyles.jWhen}>
                      {formatShortTimestamp(dec.recordedAt)}
                    </span>
                    <div className={cockpitStyles.jBody}>
                      <div className={styles.spaceBetween}>
                        <span className={cockpitStyles.jType}>
                          {dec.entryTypeId === CLOSE_REVIEW_TYPE_ID
                            ? 'Close Review'
                            : 'Position Change Reflection'}
                        </span>
                        <span className={styles.pill}>Declined</span>
                      </div>
                      <p className={`${styles.muted} ${cockpitStyles.jNote}`}>
                        {dec.reason
                          ? `Reason: ${dec.reason}`
                          : 'Explicitly declined with no reason.'}
                      </p>
                    </div>
                  </li>
                ))}

                {journalEntries.map((entry) => (
                  <li key={entry.id}>
                    <span className={cockpitStyles.jWhen}>
                      {formatShortTimestamp(entry.recordedAt)}
                    </span>
                    <div className={cockpitStyles.jBody}>
                      <div className={styles.spaceBetween} style={{ marginBottom: 6 }}>
                        <span className={cockpitStyles.jType}>{entry.definitionSnapshot.label}</span>
                        <span className={styles.pill}>
                          {entry.origin.kind === 'DailyReview'
                            ? `${formatJournalEntrySource(entry.source)} · ${formatSessionDateShort(entry.origin.reviewDate)}`
                            : formatJournalEntrySource(entry.source)}
                        </span>
                      </div>
                      <dl style={{ margin: 0 }}>
                        {entry.definitionSnapshot.prompts.map((prompt) => {
                          const val = entry.responses[prompt.promptId];
                          return (
                            <div key={prompt.promptId} style={{ marginBottom: 6 }}>
                              <dt className={styles.muted} style={{ fontWeight: 600 }}>
                                {prompt.label}
                              </dt>
                              <dd style={{ margin: '2px 0 0' }}>
                                {val === undefined || val === '' ? (
                                  <span className={styles.muted}>Unanswered</span>
                                ) : (
                                  String(val)
                                )}
                              </dd>
                            </div>
                          );
                        })}
                      </dl>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
