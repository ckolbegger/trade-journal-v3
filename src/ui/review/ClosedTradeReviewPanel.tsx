import type { Dispatch, SetStateAction } from 'react';
import type {
  DailyReviewClosedTradeItem,
  DailyReviewExpectedSnapshot,
} from '../../daily-review/daily-review';
import { ReplayStrip } from '../replay/ReplayStrip';
import styles from '../shell/AppShell.module.css';
import drStyles from './DailyReview.module.css';
import mkStyles from './ReviewMarks.module.css';
import {
  getClosedPnlToneClass,
  getCloseReviewTodo,
  renderCloseReviewChip,
  renderCloseReviewHint,
  type CloseReviewOpenRequest,
} from './review-helpers';

export interface ClosedTradeReviewPanelProps {
  readonly reviewDate: string;
  readonly expectedSnapshot: DailyReviewExpectedSnapshot;
  readonly closedTrades: readonly DailyReviewClosedTradeItem[];
  readonly writable: boolean;
  readonly saving: boolean;
  readonly openClosedTradeId: string | null;
  readonly setOpenClosedTradeId: Dispatch<SetStateAction<string | null>>;
  readonly closeDeclineOpenId: string | null;
  readonly setCloseDeclineOpenId: Dispatch<SetStateAction<string | null>>;
  readonly closeDeclineReasons: Readonly<Record<string, string>>;
  readonly setCloseDeclineReasons: Dispatch<SetStateAction<Record<string, string>>>;
  readonly closeDeclineErrors: Readonly<Record<string, string>>;
  readonly setCloseDeclineErrors: Dispatch<SetStateAction<Record<string, string>>>;
  readonly onDeclineCloseReview: (closed: DailyReviewClosedTradeItem, debtId: string) => Promise<void>;
  readonly onInspectTrade: (tradeId: string) => void;
  readonly onOpenReplay: (
    tradeId: string,
    triggerEl?: HTMLElement | null,
    asOfSessionDate?: string,
  ) => void;
  readonly onOpenCloseReview?: (
    request: CloseReviewOpenRequest,
    triggerEl?: HTMLElement | null,
  ) => void;
}

export function ClosedTradeReviewPanel({
  reviewDate,
  expectedSnapshot,
  closedTrades,
  writable,
  saving,
  openClosedTradeId,
  setOpenClosedTradeId,
  closeDeclineOpenId,
  setCloseDeclineOpenId,
  closeDeclineReasons,
  setCloseDeclineReasons,
  closeDeclineErrors,
  setCloseDeclineErrors,
  onDeclineCloseReview,
  onInspectTrade,
  onOpenReplay,
  onOpenCloseReview,
}: ClosedTradeReviewPanelProps) {
  if (closedTrades.length === 0) return null;

  return (
    <section aria-label="Closed trades">
      <h2 className={drStyles.grpTitle}>
        {closedTrades.some((c) => c.closeReview.kind === 'Owed')
          ? 'Closed · Close Review'
          : 'Closed'}
      </h2>
      {closedTrades.map((closed) => {
        const isClosedOpen = openClosedTradeId === closed.tradeId;
        const cr = closed.closeReview;
        const crTodo = getCloseReviewTodo(cr);
        const declineOpen = closeDeclineOpenId === closed.tradeId;
        const declineError = closeDeclineErrors[closed.tradeId];
        return (
          <div
            key={closed.tradeId}
            className={`${drStyles.tcard} ${isClosedOpen ? drStyles.tcardOpen : ''}`}
          >
            <button
              type="button"
              className={drStyles.thead}
              aria-expanded={isClosedOpen}
              onClick={() => {
                setOpenClosedTradeId(isClosedOpen ? null : closed.tradeId);
                setCloseDeclineOpenId(null);
              }}
            >
              <span className={drStyles.sym}>{closed.symbol}</span>
              <span className={drStyles.pos}>
                {closed.terminalDisposition} · {closed.closedAtShort}
              </span>
              <span>{renderCloseReviewChip(cr, closed.closeReasonLabel ?? 'Closed')}</span>
              <span />
              <span className={`${drStyles.hp} ${getClosedPnlToneClass(closed.realizedPnl.num)}`}>
                {closed.realizedPnlDisplay}
                {closed.realizedRDisplay ? ` · ${closed.realizedRDisplay}` : ''}
              </span>
              <span className={drStyles.hd} />
              <span className={drStyles.theadMeter} />
              <span className={`${drStyles.todo} ${crTodo.ok ? drStyles.todoOk : ''}`}>
                {crTodo.text}
              </span>
            </button>

            {isClosedOpen && (
              <div className={drStyles.tbody}>
                <div className={drStyles.closedActionsRow}>
                  <p className={drStyles.closedEndText}>
                    <strong>How it ended:</strong> {closed.terminalDisposition},{' '}
                    {closed.closedAtShort}.
                    {closed.closeReasonLabel ? ` ${closed.closeReasonLabel}.` : ''}
                  </p>
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    onClick={() => onInspectTrade(closed.tradeId)}
                  >
                    Inspect
                  </button>
                </div>

                {closed.planVsActual && (
                  <div className={drStyles.prTableWrap}>
                    <table className={drStyles.prTable} aria-label="Plan vs. What happened">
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
                          <td className={styles.mono}>{closed.planVsActual.plannedEntrySummary}</td>
                          <td className={styles.mono}>{closed.planVsActual.actualEntrySummary}</td>
                        </tr>
                        <tr>
                          <td>Stop</td>
                          <td className={styles.mono}>
                            {closed.instrumentKind === 'Option'
                              ? closed.planVsActual.plannedStopDisplay
                              : `${closed.symbol} ≤ ${closed.planVsActual.plannedStopDisplay}`}
                          </td>
                          <td
                            className={
                              closed.planVsActual.stopFirstReachedShort ? drStyles.down : ''
                            }
                          >
                            {closed.planVsActual.stopFirstReachedShort
                              ? `Reached ${closed.planVsActual.stopFirstReachedShort}`
                              : 'Never reached'}
                          </td>
                        </tr>
                        <tr>
                          <td>Target</td>
                          <td className={styles.mono}>
                            {closed.instrumentKind === 'Option'
                              ? closed.planVsActual.plannedTargetDisplay
                              : `${closed.symbol} ≥ ${closed.planVsActual.plannedTargetDisplay}`}
                          </td>
                          <td
                            className={
                              closed.planVsActual.targetFirstReachedShort ? drStyles.up : ''
                            }
                          >
                            {closed.planVsActual.targetFirstReachedShort
                              ? `Reached ${closed.planVsActual.targetFirstReachedShort}`
                              : 'Never reached'}
                          </td>
                        </tr>
                        <tr>
                          <td>Exit</td>
                          <td>All at Stop or Target</td>
                          <td className={styles.mono}>{closed.planVsActual.exitSummary}</td>
                        </tr>
                        <tr>
                          <td>Result</td>
                          <td className={styles.mono}>{closed.planVsActual.plannedResultSummary}</td>
                          <td
                            className={`${styles.mono} ${getClosedPnlToneClass(closed.realizedPnl.num)}`}
                          >
                            <strong>{closed.planVsActual.actualResultSummary}</strong>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}

                {closed.replay ? (
                  <ReplayStrip
                    model={closed.replay}
                    onOpen={(triggerEl) => onOpenReplay(closed.tradeId, triggerEl, reviewDate)}
                  />
                ) : (
                  <div className={`${styles.alertError} ${drStyles.closedBlocked}`} role="status">
                    <strong>Facts can&apos;t be replayed:</strong>{' '}
                    {closed.integrityBlockedReason ?? 'Position integrity disagreement.'}
                  </div>
                )}

                {cr.kind === 'Owed' && (
                  <>
                    {declineError && (
                      <div className={`${styles.alertError} ${drStyles.crInlineAlert}`} role="alert">
                        {declineError}
                      </div>
                    )}
                    <div className={drStyles.crFoot}>
                      <div className={styles.row}>
                        <button
                          type="button"
                          className={styles.btnPrimary}
                          disabled={!writable || saving || !closed.replay || !onOpenCloseReview}
                          onClick={(e) => {
                            onOpenCloseReview?.(
                              {
                                tradeId: closed.tradeId,
                                debtId: cr.debtId,
                                isDue: cr.isDue,
                                dueSessionDateShort: cr.dueSessionDateShort,
                                reviewDate,
                                expectedSnapshot,
                              },
                              e.currentTarget,
                            );
                          }}
                        >
                          Write the Close Review
                        </button>
                        {renderCloseReviewHint(Boolean(closed.replay), cr.isDue)}
                      </div>
                      {!declineOpen && (
                        <button
                          type="button"
                          className={`${mkStyles.linkBtn} ${mkStyles.linkBtnMuted}`}
                          disabled={!writable || saving}
                          onClick={() => setCloseDeclineOpenId(closed.tradeId)}
                        >
                          Decline…
                        </button>
                      )}
                    </div>
                    {declineOpen && (
                      <div className={drStyles.declBox}>
                        <p className={drStyles.crDeclineHeading}>
                          <strong>Decline this Close Review?</strong> The Journal will show it as
                          declined.
                        </p>
                        <label className={`${styles.field} ${drStyles.crDeclineField}`}>
                          <span>Why? (optional)</span>
                          <textarea
                            rows={2}
                            value={closeDeclineReasons[closed.tradeId] ?? ''}
                            onChange={(e) =>
                              setCloseDeclineReasons((prev) => ({
                                ...prev,
                                [closed.tradeId]: e.target.value,
                              }))
                            }
                          />
                        </label>
                        <div className={styles.row}>
                          <button
                            type="button"
                            className={styles.btnSecondary}
                            disabled={!writable || saving}
                            onClick={() => {
                              void onDeclineCloseReview(closed, cr.debtId);
                            }}
                          >
                            Decline the Close Review
                          </button>
                          <button
                            type="button"
                            className={styles.btnSecondary}
                            onClick={() => {
                              setCloseDeclineOpenId(null);
                              setCloseDeclineReasons((prev) => {
                                const next = { ...prev };
                                delete next[closed.tradeId];
                                return next;
                              });
                              setCloseDeclineErrors((prev) => {
                                const next = { ...prev };
                                delete next[closed.tradeId];
                                return next;
                              });
                            }}
                          >
                            Keep it
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {cr.kind === 'Saved' && (
                  <div className={drStyles.savedAct}>
                    <span>
                      <strong>Close Review saved.</strong> Take it again:{' '}
                      {cr.takeAgain ?? 'Recorded'}.
                      {cr.workedAndNot
                        ? ` Worked / did not: ${cr.workedAndNot}${cr.workedAndNot.endsWith('.') ? '' : '.'}`
                        : ''}{' '}
                      Key lesson: &ldquo;{cr.keyLesson}&rdquo;
                    </span>
                  </div>
                )}

                {cr.kind === 'Declined' && (
                  <div className={`${drStyles.savedAct} ${drStyles.savedActMuted}`}>
                    <span>
                      <strong>Close Review declined.</strong>
                      {cr.reason ? ` "${cr.reason}"` : ''}
                    </span>
                  </div>
                )}

                {cr.kind === 'HistoricalNotTracked' && (
                  <p className={drStyles.crHistoricalNote}>
                    Closed before Close Review tracking began — no Close Review owed.
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
