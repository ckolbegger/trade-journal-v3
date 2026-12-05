import type {
  DailyReviewCloseReviewState,
  DailyReviewTradeItem,
  DailyReviewViewModel,
  TradeStanding,
} from '../../daily-review/daily-review';
import type { DailyReviewAction, DecisionMode, PrimaryEmotion } from '../../journal/journal';
import { markCellKey } from '../../market-data/mark-sanity';
import { formatSessionDateShort } from '../../market-data/session-calendar';
import styles from '../shell/AppShell.module.css';
import drStyles from './DailyReview.module.css';

export interface ActionDraft {
  action: DailyReviewAction | null;
  reason: string;
  conviction: number;
  consideredAgainst: string;
  note: string;
  error: string | null;
}

export interface DebtFormState {
  mode: 'Answer' | 'Decline';
  decisionMode: DecisionMode;
  primaryEmotion: PrimaryEmotion;
  confidence: number;
  note: string;
  declineReason: string;
  error: string | null;
}

export interface CloseReviewOpenRequest {
  readonly tradeId: string;
  readonly debtId: string;
  readonly isDue: boolean;
  readonly dueSessionDateShort: string;
  readonly reviewDate: string;
  readonly expectedSnapshot: DailyReviewViewModel['expectedSnapshot'];
}

export function renderRowPnlText(
  trade: DailyReviewTradeItem,
  liveEval: DailyReviewTradeItem['evaluation'] | null,
  priorCtx: {
    readonly asOfSessionDate: string;
    readonly evaluation: { readonly openPnlDisplay: string };
  } | null,
): string {
  if (liveEval && liveEval.availability === 'Available') {
    if (trade.derived.lotMatches.length > 0) {
      return `${liveEval.combinedPnlDisplay} · ${liveEval.combinedPnlRDisplay}`;
    }
    return `${liveEval.openPnlDisplay} · ${liveEval.openPnlRDisplay}`;
  }
  if (priorCtx) {
    return `${formatSessionDateShort(priorCtx.asOfSessionDate)} ${priorCtx.evaluation.openPnlDisplay}`;
  }
  return '—';
}

export function renderStandingChip(standing: TradeStanding, muted = false, asOfShort?: string) {
  const suffix = muted && asOfShort ? ` (${asOfShort})` : '';
  switch (standing.kind) {
    case 'PastStop':
      return <span className={`${drStyles.chip} ${drStyles.chipStop}`}>Past Stop{suffix}</span>;
    case 'AtTarget':
      return <span className={`${drStyles.chip} ${drStyles.chipTarget}`}>At Target{suffix}</span>;
    case 'Inside': {
      const cls =
        standing.towards === 'Stop'
          ? standing.pct >= 50
            ? drStyles.chipAmber
            : drStyles.chipQuiet
          : drStyles.chipToward;
      return (
        <span className={`${drStyles.chip} ${cls}`}>
          {standing.pct}% to {standing.towards}
          {suffix}
        </span>
      );
    }
    case 'Unmarked':
      return <span className={`${drStyles.chip} ${drStyles.chipQuiet}`}>Marks needed</span>;
  }
}

export function buildDefaultDraft(trade: DailyReviewTradeItem): ActionDraft {
  if (trade.todayAction) {
    return {
      action: trade.todayAction.action,
      reason: trade.todayAction.reason ?? '',
      conviction: trade.todayAction.conviction ?? 0,
      consideredAgainst: trade.todayAction.consideredAgainst ?? '',
      note: trade.todayAction.note ?? '',
      error: null,
    };
  }
  return {
    action: trade.strict ? null : 'Hold',
    reason: '',
    conviction: 0,
    consideredAgainst: '',
    note: '',
    error: null,
  };
}

export function isActionDraftDirty(
  draft: ActionDraft | undefined,
  trade: DailyReviewTradeItem,
): boolean {
  if (!draft) return false;
  if (trade.todayAction) {
    return (
      draft.action !== trade.todayAction.action ||
      draft.reason.trim() !== (trade.todayAction.reason ?? '') ||
      draft.conviction !== (trade.todayAction.conviction ?? 0) ||
      draft.consideredAgainst.trim() !== (trade.todayAction.consideredAgainst ?? '') ||
      draft.note.trim() !== (trade.todayAction.note ?? '')
    );
  }
  return (
    (trade.strict ? draft.action !== null : draft.action !== null && draft.action !== 'Hold') ||
    draft.reason.trim().length > 0 ||
    draft.conviction > 0 ||
    draft.consideredAgainst.trim().length > 0 ||
    draft.note.trim().length > 0
  );
}

export function formatDayCount(tradesCount: number, todoParts: readonly string[]): string {
  if (tradesCount > 0) {
    const label = `${tradesCount} ${tradesCount === 1 ? 'Trade' : 'Trades'}`;
    return todoParts.length > 0 ? `${label} · ${todoParts.join(', ')} to go` : label;
  }
  return todoParts.length > 0 ? `${todoParts.join(', ')} to go` : 'Nothing due today';
}

export function renderCloseReviewHint(hasReplay: boolean, isDue: boolean) {
  if (!hasReplay) {
    return (
      <span className={styles.muted}>
        Facts can&apos;t be replayed — inspect or decline this Close Review.
      </span>
    );
  }
  if (!isDue) {
    return <span className={styles.muted}>Not due until the next Review.</span>;
  }
  return null;
}

export function renderCloseReviewChip(cr: DailyReviewCloseReviewState, fallbackLabel: string) {
  switch (cr.kind) {
    case 'Owed':
      return (
        <span className={`${drStyles.chip} ${cr.isDue ? drStyles.chipAmber : drStyles.chipQuiet}`}>
          {cr.isDue ? 'Close Review due' : 'Close Review · next Review'}
        </span>
      );
    case 'Saved':
      return <span className={`${drStyles.chip} ${drStyles.chipToward}`}>Close Review saved</span>;
    case 'Declined':
      return <span className={`${drStyles.chip} ${drStyles.chipQuiet}`}>Close Review declined</span>;
    case 'HistoricalNotTracked':
      return <span className={`${drStyles.chip} ${drStyles.chipQuiet}`}>{fallbackLabel}</span>;
  }
}

export function getCloseReviewTodo(cr: DailyReviewCloseReviewState): { text: string; ok: boolean } {
  switch (cr.kind) {
    case 'Owed':
      return { text: cr.isDue ? 'To do: Close Review' : 'Due next Review', ok: false };
    case 'Saved':
      return { text: 'Done', ok: true };
    case 'Declined':
      return { text: 'Declined', ok: false };
    case 'HistoricalNotTracked':
      return { text: 'Closed', ok: true };
  }
}

export function getClosedPnlToneClass(num: bigint): string {
  if (num > 0n) return drStyles.up ?? '';
  if (num < 0n) return drStyles.down ?? '';
  return '';
}

export function renderDecisionTrail(trade: DailyReviewTradeItem) {
  return (
    <div className={drStyles.trail}>
      <h3 className={drStyles.subHead}>Your last decisions</h3>
      {trade.holdPastStopStreak > 0 && (
        <p className={drStyles.streak}>
          Held past the Stop{' '}
          {trade.holdPastStopStreak > 1
            ? `${trade.holdPastStopStreak} sessions running`
            : 'last session'}
          .
        </p>
      )}
      {trade.holdPastTargetStreak > 0 && (
        <p className={drStyles.streak} style={{ color: 'var(--amber)' }}>
          Held past the Target{' '}
          {trade.holdPastTargetStreak > 1
            ? `${trade.holdPastTargetStreak} sessions running`
            : 'last session'}
          .
        </p>
      )}
      {trade.stopDisciplineDeviations.length > 0 && (
        <p className={drStyles.streak} style={{ color: 'var(--stop)' }}>
          Stop-Discipline Deviation ({trade.stopDisciplineDeviations.length}):{' '}
          {trade.stopDisciplineDeviations[trade.stopDisciplineDeviations.length - 1]!.message}
        </p>
      )}
      {trade.pastDecisions.length === 0 ? (
        <p className={styles.muted} style={{ margin: 0 }}>
          None yet.
        </p>
      ) : (
        <ol>
          {trade.pastDecisions.map((d) => (
            <li key={d.reviewDate}>
              <strong>{d.reviewDateShort}</strong> · {d.action}
              {d.conviction ? ` · Conviction ${d.conviction}/5` : ''}
              <br />
              {d.reason ? (
                <span>&ldquo;{d.reason}&rdquo;</span>
              ) : (
                <span className={styles.muted}>no reason given</span>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Preserve unsaved mark cell drafts across reloads of the same Review session date. */
export function mergeMarkCellDrafts(
  prevDrafts: Readonly<Record<string, string>>,
  prevModel: DailyReviewViewModel | null,
  nextModel: DailyReviewViewModel,
): Record<string, string> {
  const next: Record<string, string> = {};
  const prevRows = new Map((prevModel?.marks ?? []).map((r) => [r.symbol, r]));
  const sameDate = prevModel?.reviewDate === nextModel.reviewDate;
  for (const row of nextModel.marks) {
    const prevRow = sameDate ? prevRows.get(row.symbol) : undefined;
    const todayKey = markCellKey(row.symbol, nextModel.reviewDate);
    const prevTodayDraft = prevDrafts[todayKey];
    const prevTodaySaved = prevRow?.todayMarkRaw ?? '';
    const todayDirty =
      sameDate &&
      prevTodayDraft !== undefined &&
      prevTodayDraft.trim() !== prevTodaySaved.trim();
    next[todayKey] = todayDirty ? prevTodayDraft! : row.todayMarkRaw;

    for (const [d, raw] of Object.entries(row.skippedMarksByDate)) {
      const skKey = markCellKey(row.symbol, d);
      const prevSkDraft = prevDrafts[skKey];
      const prevSkSaved = prevRow?.skippedMarksByDate[d] ?? '';
      const skDirty =
        sameDate && prevSkDraft !== undefined && prevSkDraft.trim() !== prevSkSaved.trim();
      next[skKey] = skDirty ? prevSkDraft! : raw;
    }
  }
  return next;
}

/** Return true if any mark cell differs from its persisted value on the loaded date. */
export function hasDirtyMarkCells(
  model: DailyReviewViewModel,
  draftsByCell: Readonly<Record<string, string>>,
): boolean {
  return model.marks.some((row) => {
    const todayKey = markCellKey(row.symbol, model.reviewDate);
    if ((draftsByCell[todayKey] ?? '').trim() !== row.todayMarkRaw) {
      return true;
    }
    return model.skippedSessions.some(
      (sk) =>
        sk.date >= row.earliestEntryDate &&
        (draftsByCell[markCellKey(row.symbol, sk.date)] ?? '').trim() !==
          (row.skippedMarksByDate[sk.date] ?? ''),
    );
  });
}
