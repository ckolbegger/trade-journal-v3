import type { Dispatch, SetStateAction } from 'react';
import { CHART_COLORS } from '../charts/chart-tokens';
import type { DailyReviewTradeItem, DailyReviewViewModel } from '../../daily-review/daily-review';
import { DAILY_REVIEW_ACTION_OPTIONS, type Journal } from '../../journal/journal';
import { formatSessionDateShort } from '../../market-data/session-calendar';
import type { Clock } from '../../shared/clock';
import type { CloseReasonRecord } from '../../shared/domain-records';
import {
  ExactNumber,
  formatQuantityString,
  toMoneyString,
} from '../../shared/exact-number';
import {
  formatOptionContractLabel,
  type PlanConditionRecord,
} from '../../shared/instrument';
import type { MaxRewardResult, TradeEvaluation } from '../../trade-analysis/evaluate';
import type { TradeWorkflows } from '../../trade-workflows/trade-workflows';
import { ReplayStrip } from '../replay/ReplayStrip';
import styles from '../shell/AppShell.module.css';
import { RecordExitPanel } from '../trades/RecordExitPanel';
import drStyles from './DailyReview.module.css';
import { GaugeMeter } from './GaugeMeter';
import mkStyles from './ReviewMarks.module.css';
import {
  buildDefaultDraft,
  renderDecisionTrail,
  renderRowPnlText,
  renderStandingChip,
  type ActionDraft,
} from './review-helpers';

export interface RefuseSwitchState {
  readonly fromId: string;
  readonly fromSymbol: string;
  readonly targetId: string | null;
  readonly dirtySource: 'action' | 'exit';
  readonly openExitPanel?: boolean;
}

function formatConditionTargetLabel(
  target: PlanConditionRecord['target'],
  symbol: string,
): string {
  if (target === 'Spread') return 'Spread';
  if (target === 'Option') return 'Opt';
  return symbol;
}

function formatWorstCaseDisplay(
  evaluation: Extract<TradeEvaluation, { availability: 'Available' }>,
): string {
  if (evaluation.worstCaseRiskUnbounded) {
    return 'Unbounded';
  }
  return `${evaluation.worstCaseRiskDisplay} · ${evaluation.worstCaseRiskRDisplay}`;
}

function formatMaxRewardDisplay(maxReward: MaxRewardResult): string {
  if (maxReward.kind === 'Value') return maxReward.display;
  if (maxReward.kind === 'Unbounded') return 'No cap';
  return maxReward.reason;
}

function formatStaleExitButtonLabel(trade: DailyReviewTradeItem): string {
  if (trade.isMultiLeg) return 'I closed it: record it';
  if (trade.positionSide === 'Short') return 'I bought back: record it';
  return 'I sold: record it';
}

function resolveFocusMarkTarget(
  trade: DailyReviewTradeItem,
  partialEval: Extract<TradeEvaluation, { availability: 'Unavailable' }>['partial'] | null,
): string {
  const missingFirst = partialEval?.missingLegDetails?.[0]?.occKey;
  if (missingFirst) return missingFirst;
  if (trade.isMultiLeg) {
    const openLeg = trade.derived.legs.find((l) => l.openQuantity.num > 0n);
    if (openLeg) return openLeg.optionContract.occKey;
  }
  return trade.symbol;
}

export interface OpenTradeReviewPanelProps {
  readonly model: DailyReviewViewModel;
  readonly closeReasons: readonly CloseReasonRecord[];
  readonly workflows: TradeWorkflows;
  readonly journal: Journal;
  readonly clock: Clock;
  readonly writable: boolean;
  readonly saving: boolean;
  readonly openTradeId: string | null;
  readonly setOpenTradeId: Dispatch<SetStateAction<string | null>>;
  readonly changingTradeId: string | null;
  readonly setChangingTradeId: Dispatch<SetStateAction<string | null>>;
  readonly recordingExitTradeId: string | null;
  readonly setRecordingExitTradeId: Dispatch<SetStateAction<string | null>>;
  readonly setExitPanelDirty: Dispatch<SetStateAction<boolean>>;
  readonly setActionDrafts: Dispatch<SetStateAction<Record<string, ActionDraft>>>;
  readonly refuseSwitch: RefuseSwitchState | null;
  readonly setRefuseSwitch: Dispatch<SetStateAction<RefuseSwitchState | null>>;
  readonly getDraftFor: (trade: DailyReviewTradeItem) => ActionDraft;
  readonly updateDraft: (trade: DailyReviewTradeItem, patch: Partial<ActionDraft>) => void;
  readonly onRequestOpenTrade: (targetId: string | null, openExitPanel?: boolean) => void;
  readonly onSaveAction: (trade: DailyReviewTradeItem) => Promise<boolean>;
  readonly onFocusSymbolMark: (symbol: string) => void;
  readonly onExitSuccess: () => Promise<void>;
  readonly onExitConflict: () => void;
  readonly onInspectTrade: (tradeId: string) => void;
  readonly onOpenReplay: (
    tradeId: string,
    triggerEl?: HTMLElement | null,
    asOfSessionDate?: string,
  ) => void;
}

export function OpenTradeReviewPanel({
  model,
  closeReasons,
  workflows,
  journal,
  clock,
  writable,
  saving,
  openTradeId,
  setOpenTradeId,
  changingTradeId,
  setChangingTradeId,
  recordingExitTradeId,
  setRecordingExitTradeId,
  setExitPanelDirty,
  setActionDrafts,
  refuseSwitch,
  setRefuseSwitch,
  getDraftFor,
  updateDraft,
  onRequestOpenTrade,
  onSaveAction,
  onFocusSymbolMark,
  onExitSuccess,
  onExitConflict,
  onInspectTrade,
  onOpenReplay,
}: OpenTradeReviewPanelProps) {
  if (model.trades.length === 0) return null;

  return (
    <section aria-label="Open trades to review">
      <h2 className={drStyles.grpTitle}>2 · Trades (Attention Order)</h2>
      {model.trades.map((trade) => {
        const isOpen = openTradeId === trade.tradeId;
        const isOption = trade.instrumentKind === 'Option';
        const unitPlural = isOption ? 'contracts' : 'shares';
        const unitShort = isOption ? 'cts' : 'sh';
        const contractLabel = trade.activeOptionContract
          ? formatOptionContractLabel(trade.activeOptionContract)
          : null;
        const liveEval =
          trade.evaluation.availability === 'Available' ? trade.evaluation : null;
        const priorCtx =
          trade.evaluation.availability === 'Unavailable' ||
          trade.evaluation.availability === 'SettlementDue'
            ? trade.evaluation.priorContext
            : null;
        const displayEval = liveEval ?? priorCtx?.evaluation ?? null;
        const partialEval =
          trade.evaluation.availability === 'Unavailable' ? trade.evaluation.partial : null;
        const draft = getDraftFor(trade);
        const showActionForm = !trade.todayAction || changingTradeId === trade.tradeId;

        return (
          <div
            key={trade.tradeId}
            className={`${drStyles.tcard} ${isOpen ? drStyles.tcardOpen : ''}`}
          >
            <button
              type="button"
              className={drStyles.thead}
              aria-expanded={isOpen}
              onClick={() => onRequestOpenTrade(isOpen ? null : trade.tradeId)}
            >
              <span className={drStyles.sym}>{trade.symbol}</span>
              <span className={drStyles.pos}>
                {trade.isMultiLeg && trade.spreadSummaryLabel
                  ? trade.spreadSummaryLabel
                  : `${trade.positionSide} ${trade.openSharesDisplay} ${contractLabel ?? unitPlural}`}
              </span>
              <span>
                {trade.settlementDue ? (
                  <span className={`${drStyles.chip} ${drStyles.chipAmber}`}>Settlement Due</span>
                ) : (
                  renderStandingChip(
                    trade.standing,
                    !liveEval,
                    priorCtx ? formatSessionDateShort(priorCtx.asOfSessionDate) : undefined,
                  )
                )}
              </span>
              <span />
              <span
                className={`${drStyles.hp} ${
                  liveEval
                    ? (trade.derived.lotMatches.length > 0
                        ? liveEval.combinedPnl
                        : liveEval.openPnl
                      ).num >= 0n
                      ? drStyles.up
                      : drStyles.down
                    : styles.muted
                }`}
              >
                {renderRowPnlText(trade, liveEval, priorCtx)}
              </span>
              <span
                className={`${drStyles.hd} ${
                  liveEval?.dailyChange
                    ? liveEval.dailyChange.num >= 0n
                      ? drStyles.up
                      : drStyles.down
                    : styles.muted
                }`}
              >
                {liveEval?.dailyChangeDisplay ? `${liveEval.dailyChangeDisplay} today` : ''}
              </span>
              <span
                className={`${drStyles.theadMeter} ${!liveEval && displayEval ? drStyles.faded : ''}`}
              >
                <GaugeMeter
                  symbol={trade.symbol}
                  evaluation={displayEval}
                  big={false}
                  hasLotMatches={trade.derived.lotMatches.length > 0}
                />
              </span>
              <span className={`${drStyles.todo} ${trade.todayAction ? drStyles.todoOk : ''}`}>
                {trade.settlementDue
                  ? 'To do: Settle expired contract'
                  : trade.todayAction
                    ? `Done · ${trade.todayAction.action}`
                    : trade.isResolvedForToday
                      ? 'To do: Action'
                      : 'To do: Mark, Action'}
              </span>
            </button>

            {refuseSwitch &&
              (refuseSwitch.targetId === trade.tradeId ||
                (refuseSwitch.targetId === null && refuseSwitch.fromId === trade.tradeId)) && (
                <div className={drStyles.refuse} role="alert">
                  <strong>
                    {refuseSwitch.dirtySource === 'exit'
                      ? `${refuseSwitch.fromSymbol}'s exit form has unsaved edits.`
                      : `${refuseSwitch.fromSymbol}'s note isn't saved.`}
                  </strong>
                  {refuseSwitch.dirtySource === 'action' && (
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      disabled={!writable || saving}
                      onClick={async () => {
                        const fromTrade = model.trades.find(
                          (t) => t.tradeId === refuseSwitch.fromId,
                        );
                        if (!fromTrade) return;
                        const ok = await onSaveAction(fromTrade);
                        if (ok) {
                          const target = refuseSwitch.targetId;
                          const wantExit = refuseSwitch.openExitPanel;
                          setRefuseSwitch(null);
                          setRecordingExitTradeId(wantExit && target ? target : null);
                          setExitPanelDirty(false);
                          setOpenTradeId(target);
                        }
                      }}
                    >
                      Save it
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    onClick={() => {
                      setActionDrafts((prev) => {
                        const next = { ...prev };
                        delete next[refuseSwitch.fromId];
                        return next;
                      });
                      const target = refuseSwitch.targetId;
                      const wantExit = refuseSwitch.openExitPanel;
                      setRefuseSwitch(null);
                      setExitPanelDirty(false);
                      setRecordingExitTradeId(wantExit && target ? target : null);
                      setOpenTradeId(target);
                    }}
                  >
                    {refuseSwitch.dirtySource === 'exit' ? 'Discard exit draft' : 'Discard it'}
                  </button>
                  <button
                    type="button"
                    className={mkStyles.linkBtn}
                    onClick={() => setRefuseSwitch(null)}
                  >
                    Back to {refuseSwitch.fromSymbol}
                  </button>
                </div>
              )}

            {isOpen && (
              <div className={drStyles.tbody}>
                <div className={styles.spaceBetween} style={{ marginBottom: 8 }}>
                  <span className={styles.muted}>
                    {trade.accountLabel} · {trade.institutionLabel}
                  </span>
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    onClick={() => onInspectTrade(trade.tradeId)}
                  >
                    Inspect
                  </button>
                </div>

                {/* PLAN vs NOW */}
                <div className={drStyles.pn}>
                  <div className={drStyles.planBox}>
                    <h3 className={drStyles.subHead}>Plan</h3>
                    <div className={drStyles.plan2}>
                      <dl className={drStyles.kv}>
                        <dt>Entry</dt>
                        <dd>
                          {`${trade.plannedQuantityDisplay}\u00A0${unitShort}\u00A0@\u00A0${trade.intendedEntryDisplay}`}
                        </dd>
                        {trade.isMultiLeg && trade.spreadSummaryLabel ? (
                          <>
                            <dt>Structure</dt>
                            <dd>{trade.spreadSummaryLabel}</dd>
                          </>
                        ) : (
                          contractLabel && (
                            <>
                              <dt>Contract</dt>
                              <dd>{contractLabel}</dd>
                            </>
                          )
                        )}
                        {isOption && trade.planConditions && trade.planConditions.length > 0 ? (
                          <>
                            <dt>Stop</dt>
                            <dd>
                              {trade.planConditions
                                .filter((c) => c.role === 'Stop')
                                .map(
                                  (c) =>
                                    `${formatConditionTargetLabel(c.target, trade.symbol)} ${
                                      c.direction === 'AtOrAbove' ? '≥' : '≤'
                                    } ${toMoneyString(ExactNumber.fromJSON(c.triggerPrice))}`,
                                )
                                .join(' OR ')}
                            </dd>
                            <dt>Target</dt>
                            <dd>
                              {trade.planConditions
                                .filter((c) => c.role === 'Target')
                                .map(
                                  (c) =>
                                    `${formatConditionTargetLabel(c.target, trade.symbol)} ${
                                      c.direction === 'AtOrBelow' ? '≤' : '≥'
                                    } ${toMoneyString(ExactNumber.fromJSON(c.triggerPrice))}`,
                                )
                                .join(' OR ')}
                            </dd>
                          </>
                        ) : (
                          <>
                            <dt>Stop</dt>
                            <dd>
                              {trade.symbol} ≤ {trade.stopPriceDisplay}
                            </dd>
                            <dt>Target</dt>
                            <dd>
                              {trade.symbol} ≥ {trade.targetPriceDisplay}
                            </dd>
                          </>
                        )}
                        <dt>Risk</dt>
                        <dd>{trade.oneRDisplay} (1R)</dd>
                        <dt>Reward</dt>
                        <dd>{trade.plannedRewardDisplay}</dd>
                      </dl>
                      <div>
                        <p className={drStyles.whyLbl}>Thesis</p>
                        <p className={drStyles.whyVal}>{trade.thesis || '—'}</p>
                        <p className={drStyles.whyLbl}>No longer valid if</p>
                        <p className={drStyles.whyVal}>{trade.invalidation || '—'}</p>
                      </div>
                    </div>
                  </div>

                  <div className={drStyles.meterBlk}>
                    <h3 className={drStyles.subHead}>
                      {trade.settlementDue
                        ? `Settlement Due · ${trade.settlementDue.expirationDateShort}`
                        : liveEval
                          ? `Now · ${model.reviewDateShort}`
                          : priorCtx
                            ? `At the ${formatSessionDateShort(priorCtx.asOfSessionDate)} Marks (today Unavailable)`
                            : 'Now'}
                    </h3>
                    {trade.settlementDue && (
                      <p className={drStyles.staleNote} style={{ margin: '0 0 8px' }}>
                        Contract expired {trade.settlementDue.expirationDateShort}. Record closing
                        fill, expiration ($0.00), or exercise/assignment to settle.
                      </p>
                    )}
                    {trade.spreadMarkWarning && (
                      <div className={mkStyles.diagBanner} role="status">
                        {trade.spreadMarkWarning.message}
                      </div>
                    )}
                    {partialEval && (
                      <div className={styles.muted} style={{ margin: '0 0 8px', fontSize: '0.84rem' }}>
                        {partialEval.missingLegDetails && partialEval.missingLegDetails.length > 0 ? (
                          partialEval.missingLegDetails.map((m) => (
                            <div key={`${m.occKey}:${m.sessionDate}`}>
                              Missing: {m.contractLabel} on {formatSessionDateShort(m.sessionDate)}
                            </div>
                          ))
                        ) : (
                          partialEval.missingInstruments.length > 0 && (
                            <div>
                              Missing for {model.reviewDateShort}:{' '}
                              {partialEval.missingInstruments
                                .map((m) => `${m} Mark`)
                                .join(', ')}
                              .
                            </div>
                          )
                        )}
                        {partialEval.coveredSubtotalLabel && partialEval.coveredOpenPnlDisplay ? (
                          <div>
                            {partialEval.coveredSubtotalLabel}: {partialEval.coveredOpenPnlDisplay}.
                          </div>
                        ) : (
                          partialEval.openPnlDisplay !== null && (
                            <div>
                              Partial Option Open P&amp;L: {partialEval.openPnlDisplay}.
                            </div>
                          )
                        )}
                        {partialEval.conditions
                          .filter((c) => c.status === 'Breached' || c.status === 'Reached')
                          .map((c, cIdx) => (
                            <div
                              key={c.id ?? `partial-trig-${cIdx}`}
                              className={c.status === 'Breached' ? drStyles.down : drStyles.up}
                            >
                              {c.status === 'Breached' ? 'Stop Breached' : 'Target Reached'}:{' '}
                              {c.conditionText ?? ''}
                              {'unavailableReason' in c && c.unavailableReason
                                ? ` — ${c.unavailableReason}`
                                : ''}
                            </div>
                          ))}
                      </div>
                    )}
                    {displayEval ? (
                      <>
                        <p style={{ margin: '0 0 6px', fontSize: '0.92rem' }}>
                          {trade.symbol} <strong>{displayEval.currentMarkDisplay}</strong>
                          {displayEval.markChangeDisplay ? (
                            <span className={styles.muted} style={{ marginLeft: 6 }}>
                              ({displayEval.markChangeDisplay})
                            </span>
                          ) : null}
                          {!trade.isMultiLeg && isOption && displayEval.currentOptionMarkDisplay ? (
                            <>
                              {' · '}
                              {trade.activeOptionContract?.right.toLowerCase() ?? 'option'}{' '}
                              <strong>{displayEval.currentOptionMarkDisplay}</strong>
                              {displayEval.optionMarkChangeDisplay ? (
                                <span className={styles.muted} style={{ marginLeft: 4 }}>
                                  ({displayEval.optionMarkChangeDisplay})
                                </span>
                              ) : null}
                            </>
                          ) : null}
                        </p>
                        {trade.isMultiLeg &&
                          displayEval.legMarks &&
                          displayEval.legMarks.length > 0 && (
                            <div
                              className={styles.muted}
                              style={{ margin: '0 0 6px', fontSize: '0.84rem' }}
                            >
                              {displayEval.legMarks.map((lm) => (
                                <div key={lm.occKey}>
                                  {lm.positionSide} {lm.contractLabel}:{' '}
                                  <strong>{lm.currentMarkDisplay}</strong>
                                  {lm.markChangeDisplay ? ` (${lm.markChangeDisplay})` : ''}
                                </div>
                              ))}
                              {displayEval.netSpreadMarkDisplay && (
                                <div>
                                  Net Spread: <strong>{displayEval.netSpreadMarkDisplay}</strong>
                                  {displayEval.netSpreadMarkChangeDisplay
                                    ? ` (${displayEval.netSpreadMarkChangeDisplay})`
                                    : ''}
                                </div>
                              )}
                            </div>
                          )}
                        {isOption && trade.expirationCountdown && (
                          <p className={styles.muted} style={{ margin: '0 0 6px', fontSize: '0.84rem' }}>
                            {trade.settlementDue?.expiredPast ||
                            trade.expirationCountdown.sessionsLeft < 0 ? (
                              <>Expired {trade.expirationCountdown.expirationDateShort}</>
                            ) : (
                              <>
                                Expires {trade.expirationCountdown.expirationDateShort} (
                                {trade.expirationCountdown.isToday
                                  ? 'today'
                                  : `${trade.expirationCountdown.sessionsLeft} trading ${
                                      trade.expirationCountdown.sessionsLeft === 1
                                        ? 'session'
                                        : 'sessions'
                                    }`}
                                )
                                {displayEval.expirationPnlAtUnderlyingDisplay
                                  ? ` · with ${trade.symbol} at ${displayEval.currentMarkDisplay} then: ${displayEval.expirationPnlAtUnderlyingDisplay}`
                                  : ''}
                              </>
                            )}
                          </p>
                        )}
                        <GaugeMeter
                          symbol={trade.symbol}
                          evaluation={displayEval}
                          big
                          hasLotMatches={trade.derived.lotMatches.length > 0}
                        />
                        <div className={drStyles.legs}>
                          {displayEval.stopConditions.map((sc, sIdx) => (
                            <span key={sc.id ?? sIdx} className={drStyles.down}>
                              Stop{sc.target ? ` (${sc.target})` : ''}: {sc.impactDisplay} (
                              {sc.impactRDisplay}){sc.coreDisclosure ? ` · ${sc.coreDisclosure}` : ''}
                            </span>
                          ))}
                          {displayEval.targetConditions.map((tc, tIdx) => (
                            <span key={tc.id ?? tIdx} className={drStyles.up}>
                              Target{tc.target ? ` (${tc.target})` : ''}: {tc.impactDisplay} (
                              {tc.impactRDisplay}){tc.coreDisclosure ? ` · ${tc.coreDisclosure}` : ''}
                            </span>
                          ))}
                        </div>
                        {trade.isMultiLeg && displayEval.balancedCoreNote && (
                          <p
                            className={styles.muted}
                            style={{ margin: '0 0 6px', fontSize: '0.82rem' }}
                          >
                            {displayEval.balancedCoreNote}
                          </p>
                        )}
                        <dl className={drStyles.kv}>
                          <dt>Worst case</dt>
                          <dd>{formatWorstCaseDisplay(displayEval)}</dd>
                          <dt>Max reward</dt>
                          <dd>{formatMaxRewardDisplay(displayEval.maxReward)}</dd>
                        </dl>
                        <div className={drStyles.key}>
                          {displayEval.realizedPnl.num !== 0n && (
                            <span>
                              <i
                                className={drStyles.keySwatch}
                                style={{
                                  background:
                                    displayEval.realizedPnl.num > 0n
                                      ? CHART_COLORS.up
                                      : CHART_COLORS.down,
                                }}
                              />
                              Realized ({displayEval.realizedPnlDisplay})
                            </span>
                          )}
                          <span>
                            <i
                              className={drStyles.keySwatch}
                              style={{ background: CHART_COLORS.upTint }}
                            />
                            Open gain
                          </span>
                          <span>
                            <i
                              className={drStyles.keySwatch}
                              style={{ background: CHART_COLORS.downTint }}
                            />
                            Open loss
                          </span>
                          <span>
                            <i className={`${drStyles.keySwatch} ${drStyles.keyHat}`} />
                            Past line
                          </span>
                          <span>
                            <i className={`${drStyles.keySwatch} ${drStyles.keyDot}`} />
                            Prior
                          </span>
                          <span>
                            <i className={`${drStyles.keySwatch} ${drStyles.keyNow}`} />
                            Now
                          </span>
                        </div>
                      </>
                    ) : (
                      <p className={styles.muted} style={{ margin: 0 }}>
                        No Marks yet. Enter today&apos;s Mark above to compute P&amp;L and risk.
                      </p>
                    )}
                  </div>
                </div>

                <ReplayStrip
                  model={trade.replay}
                  onOpen={(triggerEl) => onOpenReplay(trade.tradeId, triggerEl, model.reviewDate)}
                />

                {/* OV-05 STALE EXIT ACCOUNTABILITY & INLINE RECORD EXIT */}
                {trade.staleExit &&
                  !trade.todayAction &&
                  recordingExitTradeId !== trade.tradeId && (
                    <div className={drStyles.staleNote}>
                      <strong>
                        You chose {trade.staleExit.priorAction} on{' '}
                        {trade.staleExit.priorReviewDateShort}.{' '}
                        {trade.staleExit.soldSinceDisplay
                          ? `${trade.staleExit.soldSinceDisplay} `
                          : ''}
                        Still holding {trade.openSharesDisplay}.
                      </strong>{' '}
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        style={{ marginLeft: 8 }}
                        disabled={!writable}
                        onClick={() => setRecordingExitTradeId(trade.tradeId)}
                      >
                        {formatStaleExitButtonLabel(trade)}
                      </button>
                    </div>
                  )}

                {recordingExitTradeId === trade.tradeId &&
                  (trade.tradeId in model.expectedSnapshot.tradeFactRevisions ? (
                    <div style={{ marginTop: 10 }}>
                      <RecordExitPanel
                        tradeId={trade.tradeId}
                        symbol={trade.symbol}
                        instrumentKind={trade.instrumentKind}
                        positionSide={trade.positionSide}
                        closingSide={trade.positionSide === 'Short' ? 'Buy' : 'Sell'}
                        contractLabel={contractLabel}
                        isMultiLeg={trade.isMultiLeg}
                        structureCashflow={trade.structureCashflow}
                        openLegs={trade.derived.legs}
                        matchedSpreadQuantityDisplay={
                          trade.isMultiLeg
                            ? formatQuantityString(trade.derived.matchedSpreadQuantity)
                            : undefined
                        }
                        conditions={trade.planConditions ?? []}
                        expectedFactRevision={
                          model.expectedSnapshot.tradeFactRevisions[trade.tradeId]!
                        }
                        openSharesDisplay={trade.openSharesDisplay}
                        openShares={trade.derived.openShares}
                        closeReasons={closeReasons}
                        workflows={workflows}
                        journal={journal}
                        clock={clock}
                        writable={writable}
                        stopPrice={trade.stopPrice}
                        targetPrice={trade.targetPrice}
                        stopPriceDisplay={trade.stopPriceDisplay}
                        targetPriceDisplay={trade.targetPriceDisplay}
                        priorExitAction={
                          trade.staleExit
                            ? {
                                reviewDateShort: trade.staleExit.priorReviewDateShort,
                                reason: trade.staleExit.priorReason,
                              }
                            : trade.todayAction?.action === 'Exit'
                              ? {
                                  reviewDateShort: model.reviewDateShort,
                                  reason: trade.todayAction.reason,
                                }
                              : null
                        }
                        onSuccess={onExitSuccess}
                        onConflict={onExitConflict}
                        onCancel={() => {
                          setRecordingExitTradeId(null);
                          setExitPanelDirty(false);
                        }}
                        onDirtyChange={setExitPanelDirty}
                      />
                    </div>
                  ) : (
                    <div className={styles.alertError} role="alert" style={{ marginTop: 10 }}>
                      Trade state changed since Review opened; reload Review before recording an
                      exit.
                    </div>
                  ))}

                {/* SETTLEMENT DUE / MARKS-BEFORE-ACTION GATE / ACTION AREA */}
                {trade.settlementDue ? (
                  <div className={drStyles.locked}>
                    <strong>Settlement Due:</strong> {trade.settlementDue.contractLabel} expired{' '}
                    {trade.settlementDue.expirationDateShort}. Record an exit, expiration ($0.00),
                    or assignment below instead of Hold/Exit Action.{' '}
                    {recordingExitTradeId !== trade.tradeId && (
                      <button
                        type="button"
                        className={styles.btnPrimary}
                        style={{ marginLeft: 8 }}
                        disabled={!writable}
                        onClick={() => setRecordingExitTradeId(trade.tradeId)}
                      >
                        Record exit / settlement
                      </button>
                    )}
                  </div>
                ) : !trade.isResolvedForToday ? (
                  <div className={drStyles.locked}>
                    No Action until today&apos;s Mark is in.{' '}
                    <button
                      type="button"
                      className={mkStyles.linkBtn}
                      onClick={() => onFocusSymbolMark(resolveFocusMarkTarget(trade, partialEval))}
                    >
                      Enter it
                    </button>
                  </div>
                ) : !showActionForm && trade.todayAction ? (
                  <div className={drStyles.act}>
                    <div>
                      <div className={drStyles.savedAct}>
                        <span>
                          <strong>
                            {model.reviewDateShort}: {trade.todayAction.action}
                          </strong>
                          {trade.todayAction.reason
                            ? ` · "${trade.todayAction.reason}"`
                            : trade.todayAction.action === 'Exit'
                              ? " · the Plan's exit"
                              : ''}
                          {trade.todayAction.conviction
                            ? ` · Conviction ${trade.todayAction.conviction}/5`
                            : ''}
                        </span>
                        {trade.todayAction.action === 'Exit' &&
                          recordingExitTradeId !== trade.tradeId && (
                            <button
                              type="button"
                              className={styles.btnPrimary}
                              disabled={!writable}
                              onClick={() => setRecordingExitTradeId(trade.tradeId)}
                            >
                              Record the exit
                            </button>
                          )}
                        <button
                          type="button"
                          className={styles.btnSecondary}
                          disabled={!writable}
                          onClick={() => {
                            setActionDrafts((prev) => ({
                              ...prev,
                              [trade.tradeId]: buildDefaultDraft(trade),
                            }));
                            setChangingTradeId(trade.tradeId);
                          }}
                        >
                          Change
                        </button>
                      </div>
                      {trade.todayAction.action === 'Exit' && (
                        <p className={styles.muted} style={{ margin: '4px 0 0', fontSize: '0.84rem' }}>
                          Not done until it is recorded. Tomorrow&apos;s Review will ask.
                        </p>
                      )}
                    </div>
                    {renderDecisionTrail(trade)}
                  </div>
                ) : (
                  <div className={drStyles.act}>
                    <div role="form" aria-label={`Action, ${trade.symbol}`}>
                      <h3 className={drStyles.subHead}>Action</h3>
                      <p className={drStyles.ask}>
                        {trade.staleExit
                          ? `You chose ${trade.staleExit.priorAction} and still hold ${trade.openSharesDisplay} ${unitPlural}. What happened, and what now?`
                          : trade.standing.kind === 'PastStop'
                            ? `${
                                displayEval?.stopConditions.find((c) => c.status === 'Breached')
                                  ?.conditionText ??
                                `Past your Stop (${trade.symbol} ≤ ${trade.stopPriceDisplay})`
                              }. The Plan says out.`
                            : trade.standing.kind === 'AtTarget'
                              ? `${
                                  displayEval?.targetConditions.find((c) => c.status === 'Reached')
                                    ?.conditionText ??
                                  `At your Target (${trade.symbol} ≥ ${trade.targetPriceDisplay})`
                                }. The Plan says out.`
                              : 'Inside its lines. The Plan says hold.'}
                      </p>
                      <div className={drStyles.seg} role="group" aria-label="Action choice">
                        {DAILY_REVIEW_ACTION_OPTIONS.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            className={drStyles.segBtn}
                            aria-pressed={draft.action === opt}
                            onClick={() => updateDraft(trade, { action: opt, error: null })}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                      {draft.action === 'Hold' ? (
                        <p className={styles.muted} style={{ margin: '6px 0 0', fontSize: '0.88rem' }}>
                          {trade.standing.kind === 'PastStop' ||
                          trade.standing.kind === 'AtTarget'
                            ? 'Holding leaves the Plan.'
                            : 'Keep it as it is.'}
                        </p>
                      ) : draft.action === 'Exit' ? (
                        <p className={styles.muted} style={{ margin: '6px 0 0', fontSize: '0.88rem' }}>
                          {trade.planCheck.exitFollowsPlan
                            ? `The Plan's exit: ${trade.positionSide === 'Short' ? 'buy' : 'sell'} all ${trade.openSharesDisplay} ${unitPlural}. No reason needed.`
                            : `${trade.planCheck.reasonIfLeaving ?? 'Exiting now leaves the Plan.'}`}{' '}
                          Record the exit once it is done.
                        </p>
                      ) : trade.strict ? (
                        <p className={styles.muted} style={{ margin: '6px 0 0' }}>
                          Nothing is chosen for you here.
                        </p>
                      ) : null}

                      <label className={styles.field} style={{ marginTop: 10 }}>
                        <span>
                          {trade.staleExit
                            ? 'What happened, and why this?'
                            : (draft.action
                                  ? trade.reasonRequirementByAction[draft.action] !== null
                                  : trade.strict)
                              ? 'Why leave the Plan?'
                              : 'Why? (optional)'}
                        </span>
                        <textarea
                          aria-label={`${trade.symbol} action reason`}
                          rows={2}
                          value={draft.reason}
                          onChange={(e) =>
                            updateDraft(trade, { reason: e.target.value, error: null })
                          }
                        />
                      </label>

                      {draft.error && (
                        <div className={styles.alertError} role="alert" style={{ marginTop: 6 }}>
                          {draft.error}
                        </div>
                      )}

                      <div
                        className={styles.row}
                        style={{ marginTop: 10, alignItems: 'center' }}
                      >
                        <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                          Conviction now <span className={styles.muted}>(optional)</span>
                        </span>
                        <div
                          className={drStyles.seg}
                          role="group"
                          aria-label={`${trade.symbol} conviction`}
                        >
                          {[1, 2, 3, 4, 5].map((n) => (
                            <button
                              key={n}
                              type="button"
                              className={`${drStyles.segBtn} ${drStyles.segBtnSm}`}
                              aria-pressed={draft.conviction === n}
                              onClick={() =>
                                updateDraft(trade, {
                                  conviction: draft.conviction === n ? 0 : n,
                                })
                              }
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>

                      <details style={{ marginTop: 10 }}>
                        <summary
                          className={styles.muted}
                          style={{ cursor: 'pointer', fontWeight: 600 }}
                        >
                          Add more: what you decided against, a note
                        </summary>
                        <label className={styles.field} style={{ marginTop: 8 }}>
                          <span>Anything you considered and decided against?</span>
                          <textarea
                            rows={2}
                            value={draft.consideredAgainst}
                            onChange={(e) =>
                              updateDraft(trade, { consideredAgainst: e.target.value })
                            }
                          />
                        </label>
                        <label className={styles.field} style={{ marginTop: 8 }}>
                          <span>Note</span>
                          <textarea
                            rows={2}
                            value={draft.note}
                            onChange={(e) => updateDraft(trade, { note: e.target.value })}
                          />
                        </label>
                      </details>

                      <div className={styles.row} style={{ marginTop: 12 }}>
                        <button
                          type="button"
                          className={styles.btnPrimary}
                          disabled={!writable || saving}
                          onClick={() => {
                            void onSaveAction(trade);
                          }}
                        >
                          {draft.action ? `Save ${draft.action}` : 'Save'}
                        </button>
                        <button
                          type="button"
                          className={styles.btnSecondary}
                          onClick={() => {
                            setActionDrafts((prev) => {
                              const next = { ...prev };
                              delete next[trade.tradeId];
                              return next;
                            });
                            setChangingTradeId(null);
                          }}
                        >
                          Discard
                        </button>
                      </div>
                    </div>
                    {renderDecisionTrail(trade)}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
