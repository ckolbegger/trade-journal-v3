import { Fragment, useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  CLOSE_REVIEW_TAKE_AGAIN_OPTIONS,
  type CloseReviewTakeAgain,
} from '../../journal/journal';
import { formatOptionContractShort } from '../../shared/instrument';
import type {
  TradeReplayModel,
  ReplayKeyMoment,
  ReplaySessionPoint,
} from '../../trade-analysis/replay';
import type { TradeReplayView } from '../../trade-views/trade-views';
import { CHART_COLORS } from '../charts/chart-tokens';
import { formatDeviationKind } from '../format-labels';
import styles from '../shell/AppShell.module.css';
import { CorridorChart } from './CorridorChart';
import rpStyles from './Replay.module.css';
import { useModalDialog } from './useModalDialog';

export function getKeyMomentId(moment: ReplayKeyMoment): string {
  return `${moment.sessionDate}::${moment.kinds.join(',')}::${moment.label}`;
}

interface ReplayLegColumn {
  readonly occKey: string;
  readonly positionSide: 'Long' | 'Short';
  readonly contractLabel: string;
}

function collectReplayLegColumns(replay: TradeReplayModel): readonly ReplayLegColumn[] {
  if (!replay.isMultiLeg) return [];
  const seen = new Map<string, ReplayLegColumn>();
  for (const s of replay.sessions) {
    for (const lm of s.optionMarksByLeg ?? []) {
      if (!seen.has(lm.occKey)) {
        seen.set(lm.occKey, {
          occKey: lm.occKey,
          positionSide: lm.positionSide,
          contractLabel: lm.contractLabel,
        });
      }
    }
  }
  return Array.from(seen.values());
}

function formatReplayHeaderPosition(
  replay: TradeReplayModel,
  view: TradeReplayView,
  maxIdx: number,
): string {
  if (replay.isMultiLeg) {
    return replay.isClosed
      ? `Vertical Spread · ${view.terminalDisposition ?? 'Closed'}`
      : 'Vertical Spread';
  }
  if (replay.isClosed) {
    const contractPrefix = replay.optionContract
      ? `${formatOptionContractShort(replay.optionContract)} · `
      : '';
    return `${contractPrefix}${view.terminalDisposition ?? 'Closed'}`;
  }
  if (replay.instrumentKind === 'Option') {
    const qty = replay.sessions[maxIdx]?.openSharesDisplay ?? '0';
    const contractSuffix = replay.optionContract
      ? formatOptionContractShort(replay.optionContract)
      : 'contracts';
    return `${replay.positionSide} ${qty} ${contractSuffix}`;
  }
  return `Long ${replay.sessions[maxIdx]?.openSharesDisplay ?? '0'} shares`;
}

function formatExpirationCountdown(sessionsToExpiration: number): string {
  if (sessionsToExpiration === 0) return 'Expires today';
  if (sessionsToExpiration < 0) return 'Expired';
  const unit = sessionsToExpiration === 1 ? 'session' : 'sessions';
  return `${sessionsToExpiration} ${unit} left`;
}

function formatSessionMarkCell(display: string | null | undefined, inProgress: boolean): string {
  if (display) return display;
  return inProgress ? 'Market open' : 'No Mark';
}

export interface CloseReviewDraft {
  readonly takeAgain: CloseReviewTakeAgain | null;
  readonly workedAndNot: string;
  readonly keyLesson: string;
}

export interface ReplayOverlayCloseReviewProps {
  readonly debtId: string;
  readonly isDue: boolean;
  readonly dueSessionDateShort: string;
  readonly writable: boolean;
  readonly draft?: CloseReviewDraft;
  readonly initialSeenMoments?: readonly string[];
  readonly onSeenMomentsChange?: (momentIds: readonly string[]) => void;
  readonly onDraftChange?: (draft: CloseReviewDraft) => void;
  readonly onSave: (input: {
    readonly takeAgain: CloseReviewTakeAgain;
    readonly workedAndNot?: string;
    readonly keyLesson: string;
  }) => Promise<{ readonly ok: true } | { readonly ok: false; readonly message: string }>;
  readonly onDecline: (
    reason?: string,
  ) => Promise<{ readonly ok: true } | { readonly ok: false; readonly message: string }>;
}

interface ReplayOverlayProps {
  readonly view: TradeReplayView;
  readonly returnLabel: string;
  readonly onClose: () => void;
  readonly onOpenPriceHistory?: (tradeId: string) => void;
  readonly closeReview?: ReplayOverlayCloseReviewProps;
}

function buildHeroLine(session: ReplaySessionPoint): string {
  switch (session.standing.kind) {
    case 'NotEntered':
      return 'Not entered yet.';
    case 'Closed':
      return 'Closed. Nothing held.';
    case 'Oversold':
      return 'Position oversold (derived integrity block).';
    case 'InProgress':
      return "Session still open — waiting for today's close.";
    default:
      break;
  }
  if (session.totalPnl === null) {
    return session.unavailableAcknowledged
      ? 'No price for this session (acknowledged Unavailable).'
      : 'A Mark is missing for this session.';
  }
  switch (session.standing.kind) {
    case 'PastStop':
      return session.stopOverrun && session.stopOverrun.num > 0n
        ? `Past the Stop by ${session.stopOverrunDisplay}.`
        : 'At the Stop.';
    case 'AtTarget':
      return session.targetOverrun && session.targetOverrun.num > 0n
        ? `Target reached, ${session.targetOverrunDisplay} past it.`
        : 'At the Target.';
    case 'Inside':
      return `${session.standing.pct}% of the way to the ${session.standing.towards}.`;
    case 'Unmarked':
      return '';
  }
}

function formatHeroFallbackFigure(session: ReplaySessionPoint): string {
  if (session.inProgress) return 'Market open';
  if (session.mark !== null) return 'Unavailable';
  return 'No Mark';
}

function buildStakeSentence(
  session: ReplaySessionPoint,
  model: TradeReplayModel,
): string | null {
  if (session.standing.kind === 'Closed' || session.totalPnl === null) {
    return null;
  }
  if (session.standing.kind === 'PastStop') {
    const pastClause =
      session.stopOverrun && session.stopOverrun.num > 0n && session.stopOverrunDisplay
        ? `already ${session.stopOverrunDisplay} past the Stop`
        : 'at the Stop';
    if (model.instrumentKind === 'Option') {
      return `From here: ${pastClause}. Each $1.00 adverse option move adds ${session.adversePointExposureDisplay} loss.`;
    }
    return `From here: ${pastClause}. Each $1.00 lower costs ${session.adversePointExposureDisplay} more.`;
  }
  const parts: string[] = [];
  if (session.riskToStopDisplay) {
    parts.push(`${session.riskToStopDisplay} at risk to the Stop`);
  }
  if (session.rewardToTargetDisplay) {
    parts.push(`${session.rewardToTargetDisplay} to gain to the Target`);
  }
  return parts.length > 0 ? `From here: ${parts.join(', ')}.` : null;
}

function getHeroToneClass(session: ReplaySessionPoint): string {
  if (session.totalPnl === null) return '';
  if (session.totalPnl.num > 0n) return rpStyles.heroUp ?? '';
  if (session.totalPnl.num < 0n) return rpStyles.heroDown ?? '';
  return '';
}

function getHeroFigureClass(session: ReplaySessionPoint): string {
  if (session.totalPnl === null) return styles.muted ?? '';
  if (session.totalPnl.num > 0n) return rpStyles.up ?? '';
  if (session.totalPnl.num < 0n) return rpStyles.down ?? '';
  return '';
}

function formatStopReadoutCell(session: ReplaySessionPoint): string {
  if (session.stopStatus === 'Breached') {
    return session.stopOverrun && session.stopOverrun.num > 0n && session.stopOverrunDisplay
      ? `${session.stopOverrunDisplay} past Stop`
      : 'At Stop';
  }
  if (session.riskToStopDisplay) {
    return `${session.riskToStopDisplay} to Stop`;
  }
  return session.atStopPnlDisplay ?? '—';
}

function formatTargetReadoutCell(session: ReplaySessionPoint): string {
  if (session.targetStatus === 'Reached') {
    return session.targetOverrun && session.targetOverrun.num > 0n && session.targetOverrunDisplay
      ? `${session.targetOverrunDisplay} past Target`
      : 'At Target';
  }
  if (session.rewardToTargetDisplay) {
    return `${session.rewardToTargetDisplay} to Target`;
  }
  return session.atTargetPnlDisplay ?? '—';
}

function renderActionReadout(session: ReplaySessionPoint) {
  const act = session.reviewAction;
  switch (act.kind) {
    case 'Hold':
    case 'Exit':
      return (
        <p className={rpStyles.readoutLine}>
          Action: <strong>{act.kind}</strong>
          {act.reason ? (
            <> · &ldquo;{act.reason}&rdquo;</>
          ) : (
            <span className={styles.muted}> · no reason given</span>
          )}
          {act.conviction ? ` · Conviction ${act.conviction}/5` : ''}
        </p>
      );
    case 'NoReview':
      return <p className={`${rpStyles.amber} ${rpStyles.readoutLine}`}>No Review this session.</p>;
    case 'Pending':
      return <p className={`${styles.muted} ${rpStyles.readoutLine}`}>Action: not chosen yet.</p>;
    case 'Closed':
      if (session.executionsToday.length > 0) return null;
      return <p className={`${styles.muted} ${rpStyles.readoutLine}`}>Nothing recorded.</p>;
  }
}

function formatActionCell(session: ReplaySessionPoint): string {
  switch (session.reviewAction.kind) {
    case 'Hold':
      return 'Hold';
    case 'Exit':
      return 'Exit';
    case 'NoReview':
      return 'No Review';
    case 'Closed':
      return 'Closed';
    case 'Pending':
      return '—';
  }
}

export function ReplayOverlay({
  view,
  returnLabel,
  onClose,
  onOpenPriceHistory,
  closeReview,
}: ReplayOverlayProps) {
  const { replay, trade } = view;
  const uid = useId().replace(/:/g, '');
  const momentsId = `replay-moments-${uid}`;
  const sliderId = `replay-slider-${uid}`;
  const takeAgainLabelId = `cr-take-again-${uid}`;
  const workedId = `cr-worked-${uid}`;
  const lessonId = `cr-lesson-${uid}`;
  const declineWhyId = `cr-decline-why-${uid}`;
  const maxIdx = replay.sessions.length - 1;
  const hasAnyBar = replay.sessions.some((s) => s.bar !== null);
  const [selectedIndex, setSelectedIndex] = useState<number>(() => replay.initialSelectedIndex);
  const [seenMoments, setSeenMoments] = useState<ReadonlySet<string>>(() => {
    const validIds = new Set(replay.keyMoments.map(getKeyMomentId));
    return new Set<string>(
      (closeReview?.initialSeenMoments ?? []).filter((id) => validIds.has(id)),
    );
  });
  const [localDraft, setLocalDraft] = useState<CloseReviewDraft>(
    () => closeReview?.draft ?? { takeAgain: null, workedAndNot: '', keyLesson: '' },
  );
  const [fieldErrors, setFieldErrors] = useState<{
    takeAgain?: string;
    keyLesson?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showDecline, setShowDecline] = useState(false);
  const [declineReason, setDeclineReason] = useState('');

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const sliderRef = useRef<HTMLInputElement | null>(null);
  const prevBtnRef = useRef<HTMLButtonElement | null>(null);
  const nextBtnRef = useRef<HTMLButtonElement | null>(null);
  const firstTakeAgainRef = useRef<HTMLButtonElement | null>(null);
  const pendingStepFocusRef = useRef<'prev' | 'next' | null>(null);
  const closeReviewDraftRef = useRef(closeReview?.draft);
  closeReviewDraftRef.current = closeReview?.draft;
  const initialSeenMomentsRef = useRef(closeReview?.initialSeenMoments);
  initialSeenMomentsRef.current = closeReview?.initialSeenMoments;
  const onSeenMomentsChangeRef = useRef(closeReview?.onSeenMomentsChange);
  onSeenMomentsChangeRef.current = closeReview?.onSeenMomentsChange;
  const keyMomentsRef = useRef(replay.keyMoments);
  keyMomentsRef.current = replay.keyMoments;

  const draft = closeReview?.draft ?? localDraft;
  const updateDraft = (patch: Partial<CloseReviewDraft>) => {
    const next: CloseReviewDraft = { ...draft, ...patch };
    setLocalDraft(next);
    closeReview?.onDraftChange?.(next);
  };

  useEffect(() => {
    setSelectedIndex(replay.initialSelectedIndex);
    const validIds = new Set(keyMomentsRef.current.map(getKeyMomentId));
    const initialSeen = new Set<string>(
      (initialSeenMomentsRef.current ?? []).filter((id) => validIds.has(id)),
    );
    setSeenMoments(initialSeen);
    setFieldErrors({});
    setSubmitError(null);
    setShowDecline(false);
    setDeclineReason('');
    setLocalDraft(closeReviewDraftRef.current ?? { takeAgain: null, workedAndNot: '', keyLesson: '' });
  }, [replay.tradeId, replay.initialSelectedIndex, closeReview?.debtId]);

  useModalDialog({
    dialogRef,
    initialFocusRef: sliderRef,
    onClose,
    focusKey: `${replay.tradeId}:${closeReview?.debtId ?? ''}`,
  });

  const clampIndex = useCallback(
    (idx: number) => Math.max(0, Math.min(maxIdx, idx)),
    [maxIdx],
  );

  const session = replay.sessions[clampIndex(selectedIndex)] ?? replay.sessions[0]!;
  const activeMomentIdx = replay.keyMoments.findIndex((m) => m.sessionIndex === session.index);
  const activeMoment = activeMomentIdx >= 0 ? replay.keyMoments[activeMomentIdx]! : null;
  const activeMomentId = activeMoment ? getKeyMomentId(activeMoment) : null;
  const totalMoments = replay.keyMoments.length;
  const seenCount = closeReview
    ? seenMoments.size + (activeMomentId !== null && !seenMoments.has(activeMomentId) ? 1 : 0)
    : 0;
  const allSeen = !closeReview || totalMoments === 0 || seenCount >= totalMoments;
  const prevAllSeenRef = useRef<boolean>(allSeen);

  useEffect(() => {
    if (closeReview && activeMomentId !== null && !seenMoments.has(activeMomentId)) {
      const next = new Set(seenMoments);
      next.add(activeMomentId);
      setSeenMoments(next);
      onSeenMomentsChangeRef.current?.([...next]);
    }
  }, [closeReview, activeMomentId, seenMoments]);

  useEffect(() => {
    const wasAllSeen = prevAllSeenRef.current;
    prevAllSeenRef.current = allSeen;
    if (closeReview && !wasAllSeen && allSeen && totalMoments > 1) {
      firstTakeAgainRef.current?.focus();
    }
  }, [closeReview, allSeen, totalMoments]);

  useEffect(() => {
    const pending = pendingStepFocusRef.current;
    if (!pending) return;
    pendingStepFocusRef.current = null;
    const currentIdx = clampIndex(selectedIndex);
    if (pending === 'next' && currentIdx <= 0) {
      if (maxIdx > 0 && nextBtnRef.current) {
        nextBtnRef.current.focus();
      } else {
        sliderRef.current?.focus();
      }
    } else if (pending === 'prev' && currentIdx >= maxIdx) {
      if (maxIdx > 0 && prevBtnRef.current) {
        prevBtnRef.current.focus();
      } else {
        sliderRef.current?.focus();
      }
    }
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSelectedIndex((cur) => clampIndex(cur - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSelectedIndex((cur) => clampIndex(cur + 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setSelectedIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setSelectedIndex(maxIdx);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [clampIndex, maxIdx]);

  const multiLegColumns = collectReplayLegColumns(replay);
  const headerPositionText = formatReplayHeaderPosition(replay, view, maxIdx);

  const heroToneClass = getHeroToneClass(session);
  const heroFigureClass = getHeroFigureClass(session);

  const stakeSentence = buildStakeSentence(session, replay);
  const matchingEpisode = replay.stopDisciplineEpisodes.find(
    (ep) =>
      session.sessionDate >= ep.startSessionDate && session.sessionDate <= ep.endSessionDate,
  );

  const handleNextMoment = () => {
    if (totalMoments === 0) return;
    for (let offset = 1; offset <= totalMoments; offset += 1) {
      const candidate = (Math.max(activeMomentIdx, -1) + offset) % totalMoments;
      const km = replay.keyMoments[candidate];
      if (km && !seenMoments.has(getKeyMomentId(km)) && candidate !== activeMomentIdx) {
        setSelectedIndex(km.sessionIndex);
        return;
      }
    }
  };

  const handleSaveCloseReview = async () => {
    if (!closeReview || submitting) return;
    const errs: { takeAgain?: string; keyLesson?: string } = {};
    if (!draft.takeAgain) {
      errs.takeAgain = 'Choose one.';
    }
    const lesson = draft.keyLesson.trim();
    if (!lesson) {
      errs.keyLesson = 'Write the lesson.';
    }
    if (errs.takeAgain || errs.keyLesson) {
      setFieldErrors(errs);
      setSubmitError(null);
      return;
    }
    setFieldErrors({});
    setSubmitError(null);
    setSubmitting(true);
    try {
      const result = await closeReview.onSave({
        takeAgain: draft.takeAgain!,
        workedAndNot: draft.workedAndNot.trim() || undefined,
        keyLesson: lesson,
      });
      if (!result.ok) {
        setSubmitError(result.message);
      }
    } catch {
      setSubmitError('Could not save the Close Review. Your draft is kept; try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDecline = async () => {
    if (!closeReview || submitting) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      const result = await closeReview.onDecline(declineReason.trim() || undefined);
      if (!result.ok) {
        setSubmitError(result.message);
      }
    } catch {
      setSubmitError('Could not decline the Close Review. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className={rpStyles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label={closeReview ? `Close Review, ${replay.symbol}` : `Replay, ${replay.symbol}`}
    >
      <header className={rpStyles.overlayHeader}>
        <span className={rpStyles.overlayTitle}>
          {closeReview ? 'Close Review' : 'Replay'} · {replay.symbol} · {headerPositionText}
        </span>
        <button type="button" className={styles.btnSecondary} onClick={onClose}>
          {returnLabel}
        </button>
      </header>

      <div className={rpStyles.overlayBody}>
        <div className={rpStyles.mainCol}>
          {/* Hero summary card */}
          <section className={`${styles.card} ${rpStyles.hero} ${heroToneClass} ${rpStyles.cardTight}`}>
            <div className={rpStyles.heroHeader}>
              <span className={rpStyles.heroDate}>{session.sessionDateShort}</span>
              <span className={`${rpStyles.heroFig} ${heroFigureClass}`}>
                {session.totalPnlDisplay
                  ? `${session.totalPnlDisplay}${session.totalPnlRDisplay ? ` · ${session.totalPnlRDisplay}` : ''}`
                  : formatHeroFallbackFigure(session)}
              </span>
            </div>
            <p className={rpStyles.heroLine}>{buildHeroLine(session)}</p>
            {stakeSentence && <p className={rpStyles.heroLine}>{stakeSentence}</p>}
          </section>

          {/* Corridor chart + controls */}
          <section className={`${styles.card} ${rpStyles.cardTight}`}>
            <div className={rpStyles.momentsRow}>
              <label htmlFor={momentsId} className={rpStyles.momentsLabel}>
                Key moments
              </label>
              <select
                id={momentsId}
                className={rpStyles.momentsSelect}
                value={activeMomentIdx >= 0 ? String(activeMomentIdx) : ''}
                onChange={(e) => {
                  const idx = Number(e.target.value);
                  const km = replay.keyMoments[idx];
                  if (km) {
                    setSelectedIndex(km.sessionIndex);
                  }
                }}
              >
                {activeMomentIdx < 0 && <option value="">Choose a moment</option>}
                {replay.keyMoments.map((m, idx) => {
                  const momentId = getKeyMomentId(m);
                  const seen = closeReview && (seenMoments.has(momentId) || idx === activeMomentIdx);
                  return (
                    <option key={momentId} value={String(idx)}>
                      {seen ? '✓ ' : ''}
                      {idx + 1}. {m.label} · {m.sessionDateShort}
                    </option>
                  );
                })}
              </select>
              {closeReview &&
                totalMoments > 0 &&
                (allSeen ? (
                  <span className={`${rpStyles.up} ${rpStyles.momentProgress}`}>
                    All {totalMoments} seen. Now write.
                  </span>
                ) : (
                  <>
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      onClick={handleNextMoment}
                    >
                      Next moment
                    </button>
                    <span className={`${styles.muted} ${rpStyles.momentProgress}`}>
                      {seenCount} of {totalMoments} seen
                    </span>
                  </>
                ))}
            </div>

            <p
              className={`${rpStyles.momentCallout} ${
                activeMoment ? '' : rpStyles.momentCalloutNone
              }`}
            >
              {activeMoment ? (
                <>
                  <strong>{activeMoment.sessionDateShort}.</strong> {activeMoment.text}
                </>
              ) : (
                'No key moment this session.'
              )}
            </p>

            <div className={rpStyles.scrubRow}>
              <button
                ref={prevBtnRef}
                type="button"
                className={rpStyles.stepBtn}
                aria-label="Earlier session"
                disabled={session.index <= 0}
                onClick={() => {
                  const nextIdx = clampIndex(session.index - 1);
                  if (nextIdx <= 0) pendingStepFocusRef.current = 'next';
                  setSelectedIndex(nextIdx);
                }}
              >
                ‹
              </button>
              <input
                ref={sliderRef}
                id={sliderId}
                type="range"
                className={rpStyles.slider}
                min={0}
                max={maxIdx}
                step={1}
                value={session.index}
                aria-label="Session shown"
                aria-valuetext={`${session.sessionDateShort}, ${session.index + 1} of ${replay.sessions.length}`}
                onChange={(e) => setSelectedIndex(clampIndex(Number(e.target.value)))}
              />
              <button
                ref={nextBtnRef}
                type="button"
                className={rpStyles.stepBtn}
                aria-label="Later session"
                disabled={session.index >= maxIdx}
                onClick={() => {
                  const nextIdx = clampIndex(session.index + 1);
                  if (nextIdx >= maxIdx) pendingStepFocusRef.current = 'prev';
                  setSelectedIndex(nextIdx);
                }}
              >
                ›
              </button>
              <span className={rpStyles.when}>
                {session.sessionDateShort} · {session.index + 1} of {replay.sessions.length}
              </span>
            </div>

            <CorridorChart
              model={replay}
              selectedIndex={session.index}
              onSelectIndex={(idx) => setSelectedIndex(clampIndex(idx))}
            />

            <div className={rpStyles.legend}>
              <span className={rpStyles.legendItem}>
                <svg width="16" height="11" viewBox="0 0 16 11" aria-hidden="true">
                  <rect x="1" y="1" width="14" height="9" fill={CHART_COLORS.upTint} />
                  <path d="M1 1H15" stroke={CHART_COLORS.up} strokeWidth="2" />
                </svg>
                Open profit
              </span>
              <span className={rpStyles.legendItem}>
                <svg width="16" height="11" viewBox="0 0 16 11" aria-hidden="true">
                  <rect x="1" y="1" width="14" height="9" fill={CHART_COLORS.downTint} />
                  <path d="M1 10H15" stroke={CHART_COLORS.down} strokeWidth="2" />
                </svg>
                Open loss
              </span>
              <span className={rpStyles.legendItem}>
                <svg width="16" height="11" viewBox="0 0 16 11" aria-hidden="true">
                  <rect x="1" y="1" width="14" height="9" fill={CHART_COLORS.up} />
                </svg>
                Banked
              </span>
              <span className={rpStyles.legendItem}>
                <svg width="16" height="11" viewBox="0 0 16 11" aria-hidden="true">
                  <defs>
                    <pattern id={`leg-hat-${uid}`} width="5" height="5" patternUnits="userSpaceOnUse">
                      <rect width="5" height="5" fill={CHART_COLORS.downTint} />
                      <path d="M0 0L5 5M5 0L0 5" stroke={CHART_COLORS.down} strokeWidth="1.1" />
                    </pattern>
                  </defs>
                  <rect
                    x="1"
                    y="1"
                    width="14"
                    height="9"
                    fill={`url(#leg-hat-${uid})`}
                    stroke={CHART_COLORS.down}
                  />
                </svg>
                Overrun past line
              </span>
              <span className={rpStyles.legendItem}>
                <svg width="18" height="11" viewBox="0 0 18 11" aria-hidden="true">
                  <path d="M0 5.5H18" stroke={CHART_COLORS.down} strokeWidth="1.5" strokeDasharray="5 3" />
                </svg>
                Stop rail
              </span>
              <span className={rpStyles.legendItem}>
                <svg width="18" height="11" viewBox="0 0 18 11" aria-hidden="true">
                  <path d="M0 5.5H18" stroke={CHART_COLORS.up} strokeWidth="1.5" strokeDasharray="2 3" />
                </svg>
                Target rail
              </span>
              <span className={rpStyles.legendItem}>▲ execution</span>
              {hasAnyBar && (
                <span className={rpStyles.legendItem}>
                  <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true">
                    <line x1="7" y1="0.5" x2="7" y2="11.5" stroke={CHART_COLORS.up} strokeWidth="1.3" />
                    <rect x="4" y="3" width="6" height="6" fill={CHART_COLORS.up} rx="1" />
                  </svg>
                  Daily OHLC bar
                </span>
              )}
              <span className={rpStyles.legendItem}>
                Action row: H Hold · E Exit · – No Review
              </span>
            </div>
          </section>

          {/* Expandable accessible session table */}
          <section className={`${styles.card} ${rpStyles.cardTight}`}>
            <details className={rpStyles.fold}>
              <summary>
                Accessible session table{' '}
                <span className={styles.muted}>
                  ({replay.sessions.length} {replay.sessions.length === 1 ? 'session' : 'sessions'})
                </span>
              </summary>
              <div className={rpStyles.scrollX}>
                <table className={rpStyles.sessionTable} aria-label="Replay sessions">
                  <thead>
                    <tr>
                      <th>Session</th>
                      <th>{replay.symbol} Mark</th>
                      {hasAnyBar && (
                        <>
                          <th>Day Open</th>
                          <th>Day High</th>
                          <th>Day Low</th>
                          <th>Day Close</th>
                        </>
                      )}
                      {replay.isMultiLeg ? (
                        <>
                          {multiLegColumns.map((col) => (
                            <th key={col.occKey}>
                              {col.positionSide} {col.contractLabel}
                            </th>
                          ))}
                          <th>Net Spread</th>
                        </>
                      ) : (
                        replay.instrumentKind === 'Option' && (
                          <th>{replay.optionContract?.right ?? 'Option'} Mark</th>
                        )
                      )}
                      <th>Executions</th>
                      <th>Action</th>
                      <th>Held</th>
                      <th>Realized</th>
                      <th>Open</th>
                      <th>Trade P&amp;L</th>
                      <th>At Stop</th>
                      <th>At Target</th>
                    </tr>
                  </thead>
                  <tbody>
                    {replay.sessions.map((row) => {
                      const isSel = row.index === session.index;
                      const execSummary =
                        row.executionsToday.length > 0
                          ? row.executionsToday
                              .map((ex) => `${ex.side} ${ex.quantityDisplay} @ ${ex.fillPriceDisplay}`)
                              .join('; ')
                          : '—';
                      return (
                        <tr key={row.sessionDate} className={isSel ? rpStyles.rowActive : undefined}>
                          <td>
                            <button
                              type="button"
                              className={rpStyles.rowJumpBtn}
                              onClick={() => setSelectedIndex(row.index)}
                            >
                              {row.sessionDateShort}
                            </button>
                          </td>
                          <td>{formatSessionMarkCell(row.markDisplay, row.inProgress)}</td>
                          {hasAnyBar && (
                            <>
                              <td>{row.bar?.openDisplay ?? '—'}</td>
                              <td>{row.bar?.highDisplay ?? '—'}</td>
                              <td>{row.bar?.lowDisplay ?? '—'}</td>
                              <td>{row.bar?.closeDisplay ?? '—'}</td>
                            </>
                          )}
                          {replay.isMultiLeg ? (
                            <>
                              {multiLegColumns.map((col) => {
                                const lm = row.optionMarksByLeg?.find(
                                  (m) => m.occKey === col.occKey,
                                );
                                return (
                                  <td key={col.occKey}>
                                    {formatSessionMarkCell(lm?.markDisplay, row.inProgress)}
                                  </td>
                                );
                              })}
                              <td>{formatSessionMarkCell(row.netSpreadMarkDisplay, row.inProgress)}</td>
                            </>
                          ) : (
                            replay.instrumentKind === 'Option' && (
                              <td>{formatSessionMarkCell(row.optionMarkDisplay, row.inProgress)}</td>
                            )
                          )}
                          <td>{execSummary}</td>
                          <td>{formatActionCell(row)}</td>
                          <td>{row.openSharesDisplay}</td>
                          <td>{row.realizedPnlDisplay}</td>
                          <td>{row.openPnlDisplay ?? 'Unavailable'}</td>
                          <td>{row.totalPnlDisplay ?? 'Unavailable'}</td>
                          <td>{row.atStopPnlDisplay ?? '—'}</td>
                          <td>{row.atTargetPnlDisplay ?? '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {onOpenPriceHistory && (
                <div className={rpStyles.tableActions}>
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    onClick={() => onOpenPriceHistory(trade.id)}
                  >
                    Open Price History in Trade Detail
                  </button>
                </div>
              )}
            </details>
          </section>
        </div>

        {/* Sticky right readout column (+ guided Close Review card when opened for Close Review) */}
        <div className={rpStyles.rightCol}>
          <aside className={`${styles.card} ${rpStyles.readout} ${rpStyles.cardTight}`} aria-label="Session readout">
            <h2 className={`${rpStyles.readoutHeading} ${rpStyles.readoutHeadingFirst}`}>
              What you did that day
            </h2>
            {session.executionsToday.length > 0 && (
              <p className={rpStyles.readoutLineBold}>
                {session.executionsToday
                  .map((ex) => `${ex.side === 'Buy' ? 'Bought' : 'Sold'} ${ex.quantityDisplay} at ${ex.fillPriceDisplay}`)
                  .join('. ')}
                .
              </p>
            )}
            {renderActionReadout(session)}

            {matchingEpisode && (
              <div className={`${styles.alertError} ${rpStyles.episodeAlert}`}>
                <strong>{formatDeviationKind('StopDiscipline')}:</strong> {matchingEpisode.message}
              </div>
            )}

            <h2 className={rpStyles.readoutHeading}>How it stood</h2>
            <dl className={rpStyles.kv}>
              <dt>Trade P&amp;L</dt>
              <dd className={heroFigureClass}>
                {session.totalPnlDisplay
                  ? `${session.totalPnlDisplay}${session.totalPnlRDisplay ? ` · ${session.totalPnlRDisplay}` : ''}`
                  : 'Unavailable'}
              </dd>
              {session.changeSincePriorPnlDisplay && session.priorMarkedSessionDateShort && (
                <dd className={rpStyles.kvSub}>
                  {session.changeSincePriorPnlDisplay} since {session.priorMarkedSessionDateShort}
                </dd>
              )}
              <dt>Realized</dt>
              <dd>{session.realizedPnlDisplay}</dd>
              <dt>Open</dt>
              <dd>{session.openPnlDisplay ?? 'Unavailable'}</dd>
              <dt>{replay.symbol} Mark</dt>
              <dd>{formatSessionMarkCell(session.markDisplay, session.inProgress)}</dd>
              {session.bar && (
                <>
                  <dt>{replay.symbol} OHLC</dt>
                  <dd>
                    O {session.bar.openDisplay} · H {session.bar.highDisplay} · L{' '}
                    {session.bar.lowDisplay} · C {session.bar.closeDisplay}
                  </dd>
                </>
              )}
              {replay.isMultiLeg && (
                <>
                  {session.optionMarksByLeg?.map((lm) => (
                    <Fragment key={lm.occKey}>
                      <dt>
                        {lm.positionSide} {lm.contractLabel}
                      </dt>
                      <dd>{formatSessionMarkCell(lm.markDisplay, session.inProgress)}</dd>
                    </Fragment>
                  ))}
                  <dt>Net Spread Mark</dt>
                  <dd>{formatSessionMarkCell(session.netSpreadMarkDisplay, session.inProgress)}</dd>
                </>
              )}
              {!replay.isMultiLeg && replay.instrumentKind === 'Option' && (
                <>
                  <dt>{replay.optionContract?.right ?? 'Option'} Mark</dt>
                  <dd>{formatSessionMarkCell(session.optionMarkDisplay, session.inProgress)}</dd>
                </>
              )}
              {replay.instrumentKind === 'Option' && session.sessionsToExpiration !== null && (
                <>
                  <dt>Expiration</dt>
                  <dd>{formatExpirationCountdown(session.sessionsToExpiration)}</dd>
                </>
              )}
              <dt>Held</dt>
              <dd>
                {session.openSharesDisplay} of {replay.plannedQuantityDisplay}{' '}
                {replay.instrumentKind === 'Option' ? 'contracts' : 'shares'}
              </dd>
              {!session.isClosed && (
                <>
                  <dt>
                    Stop
                    {replay.instrumentKind === 'Stock' ? ` (${replay.stopPriceDisplay})` : ''}
                  </dt>
                  <dd className={session.stopStatus === 'Breached' ? rpStyles.down : ''}>
                    {formatStopReadoutCell(session)}
                  </dd>
                  <dt>
                    Target
                    {replay.instrumentKind === 'Stock' ? ` (${replay.targetPriceDisplay})` : ''}
                  </dt>
                  <dd className={session.targetStatus === 'Reached' ? rpStyles.up : ''}>
                    {formatTargetReadoutCell(session)}
                  </dd>
                </>
              )}
              {replay.isClosed && view.closeReasonLabel && (
                <>
                  <dt>Close Reason</dt>
                  <dd>{view.closeReasonLabel}</dd>
                </>
              )}
            </dl>
          </aside>

          {closeReview && (
            <section className={`${styles.card} ${rpStyles.cardTight}`} aria-label="Close Review form">
              <h2 className={`${rpStyles.readoutHeading} ${rpStyles.readoutHeadingFirst}`}>
                Close Review
              </h2>
              {!closeReview.isDue && (
                <p className={rpStyles.crHint}>
                  Not due until {closeReview.dueSessionDateShort}&apos;s Review.
                </p>
              )}
              {!allSeen && (
                <p className={rpStyles.crHint}>
                  See the {totalMoments} key moments first, then answer.
                </p>
              )}
              {submitError && (
                <div className={`${styles.alertError} ${rpStyles.crAlertSpace}`} role="alert">
                  {submitError}
                </div>
              )}

              <fieldset
                className={rpStyles.crFieldset}
                disabled={!allSeen || !closeReview.writable || submitting}
              >
                <div className={rpStyles.crField}>
                  <span id={takeAgainLabelId} className={rpStyles.crLabel}>
                    Would you take this Trade again under similar conditions?
                  </span>
                  <div className={rpStyles.crSeg} role="group" aria-labelledby={takeAgainLabelId}>
                    {CLOSE_REVIEW_TAKE_AGAIN_OPTIONS.map((opt, idx) => (
                      <button
                        key={opt}
                        ref={idx === 0 ? firstTakeAgainRef : undefined}
                        type="button"
                        className={rpStyles.crSegBtn}
                        aria-pressed={draft.takeAgain === opt}
                        onClick={() => {
                          updateDraft({ takeAgain: opt });
                          setFieldErrors((prev) => ({ ...prev, takeAgain: undefined }));
                        }}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                  {fieldErrors.takeAgain && (
                    <p className={rpStyles.crError} role="alert">
                      {fieldErrors.takeAgain}
                    </p>
                  )}
                </div>

                <div className={rpStyles.crField}>
                  <label htmlFor={workedId} className={rpStyles.crLabel}>
                    What worked, and what did not?{' '}
                    <span className={rpStyles.crOptionalTag}>(optional)</span>
                  </label>
                  <textarea
                    id={workedId}
                    rows={2}
                    className={rpStyles.crTextarea}
                    value={draft.workedAndNot}
                    onChange={(e) => updateDraft({ workedAndNot: e.target.value })}
                  />
                </div>

                <div className={rpStyles.crField}>
                  <label htmlFor={lessonId} className={rpStyles.crLabel}>
                    What is the key lesson?
                  </label>
                  <textarea
                    id={lessonId}
                    rows={2}
                    className={`${rpStyles.crTextarea} ${
                      fieldErrors.keyLesson ? rpStyles.crTextareaBad : ''
                    }`}
                    value={draft.keyLesson}
                    onChange={(e) => {
                      updateDraft({ keyLesson: e.target.value });
                      if (e.target.value.trim()) {
                        setFieldErrors((prev) => ({ ...prev, keyLesson: undefined }));
                      }
                    }}
                  />
                  {fieldErrors.keyLesson && (
                    <p className={rpStyles.crError} role="alert">
                      {fieldErrors.keyLesson}
                    </p>
                  )}
                </div>

                <div className={rpStyles.crActions}>
                  <button
                    type="button"
                    className={styles.btnPrimary}
                    onClick={() => {
                      void handleSaveCloseReview();
                    }}
                  >
                    Save Close Review
                  </button>
                </div>
              </fieldset>

              {!showDecline ? (
                <div className={rpStyles.crDeclineToggleRow}>
                  <button
                    type="button"
                    className={rpStyles.quietLink}
                    disabled={!closeReview.writable || submitting}
                    onClick={() => {
                      setShowDecline(true);
                      setSubmitError(null);
                    }}
                  >
                    Decline…
                  </button>
                </div>
              ) : (
                <div className={rpStyles.crDeclineBox}>
                  <p className={rpStyles.crDeclineLead}>
                    <strong>Decline this Close Review?</strong> The Journal will show it as
                    declined.
                  </p>
                  <div className={`${rpStyles.crField} ${rpStyles.crDeclineField}`}>
                    <label htmlFor={declineWhyId} className={rpStyles.crLabel}>
                      Why? <span className={rpStyles.crOptionalTag}>(optional)</span>
                    </label>
                    <textarea
                      id={declineWhyId}
                      rows={2}
                      className={rpStyles.crTextarea}
                      value={declineReason}
                      onChange={(e) => setDeclineReason(e.target.value)}
                    />
                  </div>
                  <div className={`${styles.row} ${rpStyles.crDeclineActions}`}>
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      disabled={!closeReview.writable || submitting}
                      onClick={() => {
                        void handleConfirmDecline();
                      }}
                    >
                      Decline the Close Review
                    </button>
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      disabled={submitting}
                      onClick={() => setShowDecline(false)}
                    >
                      Keep it
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
