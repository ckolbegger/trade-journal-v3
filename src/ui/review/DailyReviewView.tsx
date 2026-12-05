import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { CHART_COLORS } from '../charts/chart-tokens';
import type { ReferenceCatalog } from '../../catalog/reference-catalog';
import type {
  DailyReview,
  DailyReviewClosedTradeItem,
  DailyReviewCloseReviewState,
  DailyReviewDebtItem,
  DailyReviewExpectedSnapshot,
  DailyReviewMarkRow,
  DailyReviewTradeItem,
  DailyReviewViewModel,
  TradeStanding,
} from '../../daily-review/daily-review';
import {
  CLOSE_REVIEW_TYPE_ID,
  DAILY_REVIEW_ACTION_OPTIONS,
  DECISION_MODE_OPTIONS,
  PRIMARY_EMOTION_OPTIONS,
  type DailyReviewAction,
  type DecisionMode,
  type Journal,
  type PrimaryEmotion,
} from '../../journal/journal';
import {
  checkMarkBatchSanity,
  computeOptionIntrinsicFromUnderlying,
  type MarkSanityCheck,
  type OptionIntrinsicSuggestion,
} from '../../market-data/mark-sanity';
import type { MarketData } from '../../market-data/market-data';
import { formatSessionDateShort } from '../../market-data/session-calendar';
import type { CloseReasonRecord } from '../../shared/domain-records';
import type { Clock } from '../../shared/clock';
import {
  ExactNumber,
  toMoneyString,
} from '../../shared/exact-number';
import { formatOptionContractLabel } from '../../shared/instrument';
import type { TradeWorkflows } from '../../trade-workflows/trade-workflows';
import styles from '../shell/AppShell.module.css';
import { ReplayStrip } from '../replay/ReplayStrip';
import { RecordExitPanel } from '../trades/RecordExitPanel';
import drStyles from './DailyReview.module.css';
import { GaugeMeter } from './GaugeMeter';
import mkStyles from './ReviewMarks.module.css';

export interface CloseReviewOpenRequest {
  readonly tradeId: string;
  readonly debtId: string;
  readonly isDue: boolean;
  readonly dueSessionDateShort: string;
  readonly reviewDate: string;
  readonly expectedSnapshot: DailyReviewExpectedSnapshot;
}

interface DailyReviewViewProps {
  readonly dailyReview: DailyReview;
  readonly marketData: MarketData;
  readonly catalog: ReferenceCatalog;
  readonly workflows: TradeWorkflows;
  readonly journal: Journal;
  readonly clock: Clock;
  readonly refreshKey: number;
  readonly writable: boolean;
  readonly onReviewMutated: () => void;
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
  readonly onOpenCloseReviewDebtIdsChange?: (debtIds: readonly string[]) => void;
  readonly onDirtyChange: (dirty: boolean) => void;
}

interface ActionDraft {
  action: DailyReviewAction | null;
  reason: string;
  conviction: number;
  consideredAgainst: string;
  note: string;
  error: string | null;
}

interface DebtFormState {
  mode: 'Answer' | 'Decline';
  decisionMode: DecisionMode;
  primaryEmotion: PrimaryEmotion;
  confidence: number;
  note: string;
  declineReason: string;
  error: string | null;
}

function renderRowPnlText(
  trade: DailyReviewTradeItem,
  liveEval: DailyReviewTradeItem['evaluation'] | null,
  priorCtx: { readonly asOfSessionDate: string; readonly evaluation: { readonly openPnlDisplay: string } } | null,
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

function renderStandingChip(standing: TradeStanding, muted = false, asOfShort?: string) {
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

function buildDefaultDraft(trade: DailyReviewTradeItem): ActionDraft {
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

function isActionDraftDirty(draft: ActionDraft | undefined, trade: DailyReviewTradeItem): boolean {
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

function formatDayCount(tradesCount: number, todoParts: readonly string[]): string {
  if (tradesCount > 0) {
    const label = `${tradesCount} ${tradesCount === 1 ? 'Trade' : 'Trades'}`;
    return todoParts.length > 0 ? `${label} · ${todoParts.join(', ')} to go` : label;
  }
  return todoParts.length > 0 ? `${todoParts.join(', ')} to go` : 'Nothing due today';
}

function renderCloseReviewHint(hasReplay: boolean, isDue: boolean) {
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

function renderCloseReviewChip(cr: DailyReviewCloseReviewState, fallbackLabel: string) {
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

function getCloseReviewTodo(cr: DailyReviewCloseReviewState): { text: string; ok: boolean } {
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

export function DailyReviewView({
  dailyReview,
  marketData,
  catalog,
  workflows,
  journal,
  clock,
  refreshKey,
  writable,
  onReviewMutated,
  onInspectTrade,
  onOpenReplay,
  onOpenCloseReview,
  onOpenCloseReviewDebtIdsChange,
  onDirtyChange,
}: DailyReviewViewProps) {
  const [model, setModel] = useState<DailyReviewViewModel | null>(null);
  const [closeReasons, setCloseReasons] = useState<readonly CloseReasonRecord[]>([]);
  const [closeReasonsUnavailable, setCloseReasonsUnavailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Marks grid state
  const [markDrafts, setMarkDrafts] = useState<Record<string, string>>({});
  const [skippedDrafts, setSkippedDrafts] = useState<Record<string, string>>({});
  const [sanityBySymbol, setSanityBySymbol] = useState<Record<string, MarkSanityCheck>>({});
  const [skippedSanityByKey, setSkippedSanityByKey] = useState<Record<string, MarkSanityCheck>>({});
  const [confirmedOutlier, setConfirmedOutlier] = useState<Record<string, boolean>>({});
  const [confirmedSkippedOutlier, setConfirmedSkippedOutlier] = useState<Record<string, boolean>>({});
  const [editingMarks, setEditingMarks] = useState(false);
  const skippedInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Trade accordion & action form state
  const [openTradeId, setOpenTradeId] = useState<string | null>(null);
  const [openClosedTradeId, setOpenClosedTradeId] = useState<string | null>(null);
  const [changingTradeId, setChangingTradeId] = useState<string | null>(null);
  const [recordingExitTradeId, setRecordingExitTradeId] = useState<string | null>(null);
  const [exitPanelDirty, setExitPanelDirty] = useState(false);
  const [acknowledgedStaleIds, setAcknowledgedStaleIds] = useState<Record<string, boolean>>({});
  const [actionDrafts, setActionDrafts] = useState<Record<string, ActionDraft>>({});
  const [refuseSwitch, setRefuseSwitch] = useState<{
    fromId: string;
    fromSymbol: string;
    targetId: string | null;
    dirtySource: 'action' | 'exit';
    openExitPanel?: boolean;
  } | null>(null);

  // Due Debt state
  const [debtForms, setDebtForms] = useState<Record<string, DebtFormState>>({});

  // Close Review Decline state
  const [closeDeclineOpenId, setCloseDeclineOpenId] = useState<string | null>(null);
  const [closeDeclineReasons, setCloseDeclineReasons] = useState<Record<string, string>>({});
  const [closeDeclineErrors, setCloseDeclineErrors] = useState<Record<string, string>>({});

  const [saving, setSaving] = useState(false);
  const [refreshingMarks, setRefreshingMarks] = useState(false);
  const savingRef = useRef(false);
  const refreshingMarksRef = useRef(false);
  const skipNextAutoRecoverRef = useRef(false);
  const markDraftsRef = useRef(markDrafts);
  markDraftsRef.current = markDrafts;
  const skippedDraftsRef = useRef(skippedDrafts);
  skippedDraftsRef.current = skippedDrafts;
  const loadSeqRef = useRef(0);
  const prevModelRef = useRef<DailyReviewViewModel | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const loadView = useCallback(
    async (opts?: {
      readonly forceRefresh?: boolean;
      readonly autoRecover?: boolean;
    }): Promise<boolean> => {
      const seq = ++loadSeqRef.current;
      try {
        const openOptions =
          opts?.forceRefresh !== undefined || opts?.autoRecover !== undefined
            ? {
                ...(opts.forceRefresh !== undefined ? { forceRefresh: opts.forceRefresh } : {}),
                ...(opts.autoRecover !== undefined ? { autoRecover: opts.autoRecover } : {}),
              }
            : undefined;
        const [res, crRes] = await Promise.all([
          dailyReview.open(undefined, openOptions),
          catalog
            .query({ family: 'CloseReason', includeInactive: false })
            .then((r) => ({ ok: true as const, r }))
            .catch(() => ({ ok: false as const })),
        ]);
        if (seq !== loadSeqRef.current) return false;
        const prevModel = prevModelRef.current;
        prevModelRef.current = res;
        setModel(res);
        onOpenCloseReviewDebtIdsChange?.(
          res.closedTrades
            .map((c) => (c.closeReview.kind === 'Owed' ? c.closeReview.debtId : null))
            .filter((id): id is string => id !== null),
        );
        if (crRes.ok) {
          if (crRes.r.family === 'CloseReason') {
            setCloseReasons(crRes.r.items);
            setCloseReasonsUnavailable(false);
          }
        } else {
          setCloseReasonsUnavailable(true);
        }
        setMarkDrafts((prev) => {
          const next: Record<string, string> = {};
          const prevRows = new Map((prevModel?.marks ?? []).map((r) => [r.symbol, r]));
          const sameDate = prevModel?.reviewDate === res.reviewDate;
          for (const row of res.marks) {
            const prevDraft = prev[row.symbol];
            const prevSaved = sameDate ? (prevRows.get(row.symbol)?.todayMarkRaw ?? '') : '';
            const wasDirty =
              sameDate && prevDraft !== undefined && prevDraft.trim() !== prevSaved.trim();
            next[row.symbol] = wasDirty ? prevDraft! : row.todayMarkRaw;
          }
          markDraftsRef.current = next;
          return next;
        });
        setSkippedDrafts((prev) => {
          const next: Record<string, string> = {};
          const prevRows = new Map((prevModel?.marks ?? []).map((r) => [r.symbol, r]));
          const sameDate = prevModel?.reviewDate === res.reviewDate;
          for (const row of res.marks) {
            const prevRow = sameDate ? prevRows.get(row.symbol) : undefined;
            for (const [d, raw] of Object.entries(row.skippedMarksByDate)) {
              const key = `${row.symbol}::${d}`;
              const prevDraft = prev[key];
              const prevSaved = prevRow?.skippedMarksByDate[d] ?? '';
              const wasDirty =
                sameDate && prevDraft !== undefined && prevDraft.trim() !== prevSaved.trim();
              next[key] = wasDirty ? prevDraft! : raw;
            }
          }
          skippedDraftsRef.current = next;
          return next;
        });
        setError(null);
        return true;
      } catch (err) {
        if (seq !== loadSeqRef.current) return false;
        setError(err instanceof Error ? err.message : 'Unable to load Daily Review.');
        return false;
      } finally {
        if (seq === loadSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [dailyReview, catalog, onOpenCloseReviewDebtIdsChange],
  );

  const notifyReviewMutated = useCallback(() => {
    skipNextAutoRecoverRef.current = true;
    onReviewMutated();
  }, [onReviewMutated]);

  const handleRefreshMarks = async () => {
    if (!writable || refreshingMarksRef.current || savingRef.current) return;
    refreshingMarksRef.current = true;
    setRefreshingMarks(true);
    try {
      const ok = await loadView({ forceRefresh: true });
      if (ok) {
        notifyReviewMutated();
      }
    } finally {
      refreshingMarksRef.current = false;
      setRefreshingMarks(false);
    }
  };

  useEffect(() => {
    const skipAutoRecover = skipNextAutoRecoverRef.current;
    skipNextAutoRecoverRef.current = false;
    void loadView(skipAutoRecover || !writable ? { autoRecover: false } : undefined);
  }, [loadView, refreshKey, writable]);

  const loadedReviewDate = model?.reviewDate ?? null;
  const prevLoadedReviewDateRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevLoadedReviewDateRef.current;
    prevLoadedReviewDateRef.current = loadedReviewDate;
    if (prev !== null && loadedReviewDate !== null && prev !== loadedReviewDate) {
      setOpenClosedTradeId(null);
    }
  }, [loadedReviewDate]);

  // Track unsaved edits for App navigation / SW update deferral guardrails
  useEffect(() => {
    if (!model) {
      onDirtyChange(false);
      return;
    }
    const marksDirty = model.marks.some(
      (row) => (markDrafts[row.symbol] ?? '').trim() !== row.todayMarkRaw,
    );
    const skippedDirty = model.marks.some((row) =>
      model.skippedSessions.some(
        (sk) =>
          sk.date >= row.earliestEntryDate &&
          (skippedDrafts[`${row.symbol}::${sk.date}`] ?? '').trim() !==
            (row.skippedMarksByDate[sk.date] ?? ''),
      ),
    );
    const actionsDirty = model.trades.some((t) => isActionDraftDirty(actionDrafts[t.tradeId], t));
    const debtDirty = Object.values(debtForms).some(
      (f) => f.note.trim().length > 0 || f.declineReason.trim().length > 0 || f.mode === 'Decline',
    );
    const closeDeclineDirty = Object.values(closeDeclineReasons).some(
      (v) => v.trim().length > 0,
    );
    onDirtyChange(
      marksDirty || skippedDirty || actionsDirty || debtDirty || exitPanelDirty || closeDeclineDirty,
    );
    return () => onDirtyChange(false);
  }, [
    model,
    markDrafts,
    skippedDrafts,
    actionDrafts,
    debtForms,
    exitPanelDirty,
    closeDeclineReasons,
    onDirtyChange,
  ]);

  const syncRowBatchChecks = (
    row: DailyReviewMarkRow,
    nextSkippedDrafts: Readonly<Record<string, string>>,
    nextTodayDrafts: Readonly<Record<string, string>>,
  ) => {
    if (!model) return;
    const res = checkMarkBatchSanity({
      reviewDate: model.reviewDate,
      rows: [row],
      skippedSessionDates: model.skippedSessions.map((s) => s.date),
      skippedDrafts: nextSkippedDrafts,
      todayDrafts: nextTodayDrafts,
    });
    setSkippedSanityByKey((prev) => {
      const next = { ...prev };
      for (const sk of model.skippedSessions) {
        const skKey = `${row.symbol}::${sk.date}`;
        const check = res.checksByKey[skKey];
        if (check) {
          next[skKey] = check;
        } else {
          delete next[skKey];
        }
      }
      return next;
    });
    const todayCheck = res.checksByKey[`${row.symbol}::${model.reviewDate}`];
    setSanityBySymbol((prev) => {
      const next = { ...prev };
      if (todayCheck) {
        next[row.symbol] = todayCheck;
      } else {
        delete next[row.symbol];
      }
      return next;
    });
  };

  const handleSkippedDraftChange = (row: DailyReviewMarkRow, skDate: string, value: string) => {
    const skKey = `${row.symbol}::${skDate}`;
    const nextDrafts = { ...skippedDraftsRef.current, [skKey]: value };
    skippedDraftsRef.current = nextDrafts;
    setSkippedDrafts(nextDrafts);
    syncRowBatchChecks(row, nextDrafts, markDraftsRef.current);
    setConfirmedSkippedOutlier((prev) => ({ ...prev, [skKey]: false }));
  };

  const handleMarkDraftChange = (row: DailyReviewMarkRow, value: string) => {
    const nextTodayDrafts = { ...markDraftsRef.current, [row.symbol]: value };
    markDraftsRef.current = nextTodayDrafts;
    setMarkDrafts(nextTodayDrafts);
    syncRowBatchChecks(row, skippedDraftsRef.current, nextTodayDrafts);
    setConfirmedOutlier((prev) => ({ ...prev, [row.symbol]: false }));
  };

  const handleSaveAllMarks = async (opts?: {
    readonly skippedOverrides?: Readonly<Record<string, string>>;
    readonly todayOverrides?: Readonly<Record<string, string>>;
    readonly bypassSkippedKeys?: ReadonlySet<string>;
    readonly bypassKeys?: ReadonlySet<string>;
    readonly rowsSubset?: readonly DailyReviewMarkRow[];
  }): Promise<boolean> => {
    if (!model || !writable || savingRef.current || refreshingMarksRef.current) return false;
    setError(null);

    const activeModel = model;
    const targetRows = opts?.rowsSubset ?? activeModel.marks;
    const mergedSkippedDrafts = opts?.skippedOverrides
      ? { ...skippedDrafts, ...opts.skippedOverrides }
      : skippedDrafts;
    const mergedTodayDrafts = opts?.todayOverrides
      ? { ...markDrafts, ...opts.todayOverrides }
      : markDrafts;

    const confirmedKeys = new Set<string>();
    for (const [k, ok] of Object.entries(confirmedSkippedOutlier)) {
      if (ok) confirmedKeys.add(k);
    }
    for (const [sym, ok] of Object.entries(confirmedOutlier)) {
      if (ok) confirmedKeys.add(`${sym}::${activeModel.reviewDate}`);
    }
    if (opts?.bypassSkippedKeys) {
      for (const k of opts.bypassSkippedKeys) confirmedKeys.add(k);
    }
    if (opts?.bypassKeys) {
      for (const k of opts.bypassKeys) confirmedKeys.add(k);
    }

    const batchCheck = checkMarkBatchSanity({
      reviewDate: activeModel.reviewDate,
      rows: targetRows,
      skippedSessionDates: activeModel.skippedSessions.map((s) => s.date),
      skippedDrafts: mergedSkippedDrafts,
      todayDrafts: mergedTodayDrafts,
      confirmedKeys,
    });

    setSkippedSanityByKey((prev) => {
      const next = { ...prev };
      for (const row of targetRows) {
        for (const sk of activeModel.skippedSessions) {
          const skKey = `${row.symbol}::${sk.date}`;
          const check = batchCheck.checksByKey[skKey];
          if (check) {
            next[skKey] = check;
          } else {
            delete next[skKey];
          }
        }
      }
      return next;
    });
    setSanityBySymbol((prev) => {
      const next = { ...prev };
      for (const row of targetRows) {
        const todayKey = `${row.symbol}::${activeModel.reviewDate}`;
        const check = batchCheck.checksByKey[todayKey];
        if (check) {
          next[row.symbol] = check;
        } else {
          delete next[row.symbol];
        }
      }
      return next;
    });

    if (!batchCheck.readyToSave) {
      if (
        batchCheck.errors.length === 0 &&
        Object.keys(batchCheck.pendingConfirmations).length === 0
      ) {
        setError('Enter a Mark price to save (blank cells do not clear a saved Mark).');
      }
      return false;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const res = await marketData.save({
        kind: 'SaveManualMarkBatch',
        entries: batchCheck.entries.map(({ symbol, sessionDate, price, intent }) => ({
          symbol,
          sessionDate,
          price,
          intent,
        })),
      });

      if (res.status === 'Saved') {
        setSkippedDrafts((prev) => {
          const next = { ...prev };
          for (const e of batchCheck.entries) {
            if (e.sessionDate !== activeModel.reviewDate) delete next[e.key];
          }
          return next;
        });
        setMarkDrafts((prev) => {
          const next = { ...prev };
          for (const e of batchCheck.entries) {
            if (e.sessionDate === activeModel.reviewDate) delete next[e.symbol];
          }
          return next;
        });
        setSkippedSanityByKey((prev) => {
          const next = { ...prev };
          for (const e of batchCheck.entries) {
            if (e.sessionDate !== activeModel.reviewDate) delete next[e.key];
          }
          return next;
        });
        setSanityBySymbol((prev) => {
          const next = { ...prev };
          for (const e of batchCheck.entries) {
            if (e.sessionDate === activeModel.reviewDate) delete next[e.symbol];
          }
          return next;
        });
        setConfirmedSkippedOutlier((prev) => {
          const next = { ...prev };
          for (const e of batchCheck.entries) {
            if (e.sessionDate !== activeModel.reviewDate) next[e.key] = false;
          }
          return next;
        });
        setConfirmedOutlier((prev) => {
          const next = { ...prev };
          for (const e of batchCheck.entries) {
            if (e.sessionDate === activeModel.reviewDate) next[e.symbol] = false;
          }
          return next;
        });
        await loadView({ autoRecover: false });
        if (!opts?.rowsSubset) {
          setEditingMarks(false);
        }
        notifyReviewMutated();
        return true;
      }

      if (res.status === 'Rejected') {
        setError(res.message);
        return false;
      }
      setError(`Write blocked: runtime is ${res.reason}.`);
      return false;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save Marks.');
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleMarkUnavailable = async (row: DailyReviewMarkRow, sessionDateOverride?: string) => {
    if (!model || !writable || savingRef.current || refreshingMarksRef.current) return;
    const targetDate = sessionDateOverride ?? model.reviewDate;
    const isToday = targetDate === model.reviewDate;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const res = await marketData.save({
        kind: 'AssertUnavailable',
        symbol: row.symbol,
        sessionDate: targetDate,
      });
      if (res.status === 'Saved') {
        if (isToday) {
          setMarkDrafts((prev) => ({ ...prev, [row.symbol]: '' }));
          setSanityBySymbol((prev) => {
            const next = { ...prev };
            delete next[row.symbol];
            return next;
          });
        } else {
          const skKey = `${row.symbol}::${targetDate}`;
          setSkippedDrafts((prev) => {
            const next = { ...prev };
            delete next[skKey];
            return next;
          });
          setSkippedSanityByKey((prev) => {
            const next = { ...prev };
            delete next[skKey];
            return next;
          });
          setConfirmedSkippedOutlier((prev) => ({ ...prev, [skKey]: false }));
        }
        await loadView({ autoRecover: false });
        notifyReviewMutated();
      } else if (res.status === 'Rejected') {
        setError(res.message);
      } else {
        setError(`Write blocked: runtime is ${res.reason}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark symbol unavailable.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleWithdrawUnavailable = async (
    row: DailyReviewMarkRow,
    sessionDateOverride?: string,
  ) => {
    if (!model || !writable || savingRef.current || refreshingMarksRef.current) return;
    const targetDate = sessionDateOverride ?? model.reviewDate;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const res = await marketData.save({
        kind: 'WithdrawAcknowledgment',
        symbol: row.symbol,
        sessionDate: targetDate,
      });
      if (res.status === 'Saved') {
        await loadView({ autoRecover: false });
        notifyReviewMutated();
      } else if (res.status === 'Rejected') {
        setError(res.message);
      } else {
        setError(`Write blocked: runtime is ${res.reason}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to withdraw acknowledgment.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleMarkKeyDown = async (
    e: KeyboardEvent<HTMLInputElement>,
    row: DailyReviewMarkRow,
    idx: number,
  ) => {
    if (!model) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      setMarkDrafts((prev) => ({ ...prev, [row.symbol]: row.todayMarkRaw }));
      setConfirmedOutlier((prev) => ({ ...prev, [row.symbol]: false }));
      setSanityBySymbol((prev) => {
        const next = { ...prev };
        delete next[row.symbol];
        return next;
      });
      return;
    }
    if (e.key === 'ArrowDown' && idx + 1 < model.marks.length) {
      e.preventDefault();
      inputRefs.current[model.marks[idx + 1]!.symbol]?.focus();
      return;
    }
    if (e.key === 'ArrowUp' && idx > 0) {
      e.preventDefault();
      inputRefs.current[model.marks[idx - 1]!.symbol]?.focus();
      return;
    }
    if (
      (e.key === 'n' || e.key === 'N') &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      row.todayMarkRaw === '' &&
      (markDrafts[row.symbol] ?? '').trim() === ''
    ) {
      e.preventDefault();
      await handleMarkUnavailable(row);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const raw = (markDrafts[row.symbol] ?? '').trim();
      if (raw && raw !== row.todayMarkRaw) {
        const ok = await handleSaveAllMarks({ rowsSubset: [row] });
        if (!ok) return;
      }
      if (idx + 1 < model.marks.length) {
        inputRefs.current[model.marks[idx + 1]!.symbol]?.focus();
      }
    }
  };

  const getDraftFor = (trade: DailyReviewTradeItem): ActionDraft =>
    actionDrafts[trade.tradeId] ?? buildDefaultDraft(trade);

  const updateDraft = (trade: DailyReviewTradeItem, patch: Partial<ActionDraft>) => {
    setActionDrafts((prev) => ({
      ...prev,
      [trade.tradeId]: { ...(prev[trade.tradeId] ?? buildDefaultDraft(trade)), ...patch },
    }));
  };

  const requestOpenTrade = (targetId: string | null, openExitPanel = false) => {
    if (!model) return;
    const targetChanging = openTradeId !== targetId;
    if (openTradeId && targetChanging) {
      const current = model.trades.find((t) => t.tradeId === openTradeId);
      const dirtyExitHere = recordingExitTradeId === openTradeId && exitPanelDirty;
      const dirtyActionHere = Boolean(
        current && isActionDraftDirty(actionDrafts[openTradeId], current),
      );
      if (dirtyExitHere || dirtyActionHere) {
        setRefuseSwitch({
          fromId: current?.tradeId ?? openTradeId,
          fromSymbol: current?.symbol ?? 'Trade',
          targetId,
          dirtySource: dirtyExitHere ? 'exit' : 'action',
          openExitPanel,
        });
        return;
      }
      setRecordingExitTradeId(null);
      setExitPanelDirty(false);
    }
    setRefuseSwitch(null);
    setOpenTradeId(targetId);
    if (openExitPanel && targetId) {
      setRecordingExitTradeId(targetId);
    }
  };

  const handleSaveAction = async (trade: DailyReviewTradeItem): Promise<boolean> => {
    if (!model || !writable || savingRef.current) return false;
    const draft = getDraftFor(trade);
    if (!draft.action) {
      updateDraft(trade, { error: 'Choose an Action.' });
      return false;
    }
    const requiredReason = trade.reasonRequirementByAction[draft.action];
    if (requiredReason !== null && draft.reason.trim().length === 0) {
      updateDraft(trade, { error: requiredReason });
      return false;
    }

    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const res = await dailyReview.save({
        kind: 'SaveTradeAction',
        tradeId: trade.tradeId,
        reviewDate: model.reviewDate,
        action: draft.action,
        reason: draft.reason.trim() || undefined,
        conviction: draft.conviction > 0 ? draft.conviction : undefined,
        consideredAgainst: draft.consideredAgainst.trim() || undefined,
        note: draft.note.trim() || undefined,
        expectedSnapshot: model.expectedSnapshot,
      });

      if (res.status === 'Saved') {
        setActionDrafts((prev) => {
          const next = { ...prev };
          delete next[trade.tradeId];
          return next;
        });
        setChangingTradeId(null);
        setRefuseSwitch(null);
        await loadView({ autoRecover: false });
        notifyReviewMutated();
        return true;
      }
      if (res.status === 'ReviewChanged' || res.status === 'Conflict') {
        setError(res.reason);
        await loadView({ autoRecover: false });
        return false;
      }
      if (res.status === 'Rejected') {
        updateDraft(trade, { error: res.message });
        return false;
      }
      setError(`Write blocked: runtime is ${res.reason}.`);
      return false;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save Review Action.');
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const getDebtForm = (debtId: string): DebtFormState =>
    debtForms[debtId] ?? {
      mode: 'Answer',
      decisionMode: 'As Planned',
      primaryEmotion: 'Calm',
      confidence: 3,
      note: '',
      declineReason: '',
      error: null,
    };

  const updateDebtForm = (debtId: string, patch: Partial<DebtFormState>) => {
    setDebtForms((prev) => ({
      ...prev,
      [debtId]: { ...getDebtForm(debtId), ...patch },
    }));
  };

  const handleResolveDebt = async (item: DailyReviewDebtItem, mode: 'Complete' | 'Decline') => {
    if (!model || !writable || savingRef.current) return;
    const form = getDebtForm(item.debt.id);
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const res =
        mode === 'Complete'
          ? await dailyReview.save({
              kind: 'ResolveReviewDebt',
              debtId: item.debt.id,
              reviewDate: model.reviewDate,
              mode: 'Complete',
              decisionMode: form.decisionMode,
              primaryEmotion: form.primaryEmotion,
              confidence: form.confidence,
              note: form.note.trim() || undefined,
              expectedSnapshot: model.expectedSnapshot,
            })
          : await dailyReview.save({
              kind: 'ResolveReviewDebt',
              debtId: item.debt.id,
              reviewDate: model.reviewDate,
              mode: 'Decline',
              declineReason: form.declineReason.trim() || undefined,
              expectedSnapshot: model.expectedSnapshot,
            });

      if (res.status === 'Saved') {
        setDebtForms((prev) => {
          const next = { ...prev };
          delete next[item.debt.id];
          return next;
        });
        await loadView({ autoRecover: false });
        notifyReviewMutated();
        return;
      }
      if (res.status === 'Conflict' || res.status === 'ReviewChanged') {
        setError(res.reason);
        await loadView({ autoRecover: false });
        return;
      }
      if (res.status === 'Rejected') {
        updateDebtForm(item.debt.id, { error: res.message });
        return;
      }
      setError(`Write blocked: runtime is ${res.reason}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resolve deferred reflection.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDeclineCloseReview = async (closed: DailyReviewClosedTradeItem, debtId: string) => {
    if (!model || !writable || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    setCloseDeclineErrors((prev) => {
      const next = { ...prev };
      delete next[closed.tradeId];
      return next;
    });
    try {
      const reason = (closeDeclineReasons[closed.tradeId] ?? '').trim() || undefined;
      const res = await dailyReview.save({
        kind: 'ResolveReviewDebt',
        debtId,
        reviewDate: model.reviewDate,
        mode: 'Decline',
        declineReason: reason,
        expectedSnapshot: model.expectedSnapshot,
      });
      if (res.status === 'Saved') {
        setCloseDeclineOpenId(null);
        setCloseDeclineReasons((prev) => {
          const next = { ...prev };
          delete next[closed.tradeId];
          return next;
        });
        await loadView({ autoRecover: false });
        notifyReviewMutated();
        return;
      }
      if (res.status === 'Conflict' || res.status === 'ReviewChanged') {
        setError(res.reason);
        await loadView({ autoRecover: false });
        return;
      }
      if (res.status === 'Rejected') {
        setCloseDeclineErrors((prev) => ({ ...prev, [closed.tradeId]: res.message }));
        return;
      }
      setError(`Write blocked: runtime is ${res.reason}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to decline Close Review.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className={styles.card} aria-busy="true">
        Loading Daily Review…
      </section>
    );
  }
  if (!model) {
    return (
      <div className={styles.alertError} role="alert">
        {error ?? 'Unable to load Daily Review.'}
      </div>
    );
  }

  const missingTodayCount = model.marks.filter(
    (m) => m.todayMarkDisplay === null && !m.todayUnavailableAcknowledged,
  ).length;
  const missingPriorCount = model.marks.reduce(
    (sum, m) =>
      sum +
      model.skippedSessions.filter(
        (sk) =>
          sk.date >= m.earliestEntryDate &&
          (m.skippedMarksByDate[sk.date] ?? '') === '' &&
          !(m.skippedUnavailableByDate[sk.date] ?? false),
      ).length,
    0,
  );
  const missingMarksCount = missingTodayCount + missingPriorCount;
  const remainingActionsCount = model.trades.filter(
    (t) => t.settlementDue === null && t.todayAction === null,
  ).length;
  const settlementDueCount = model.trades.filter((t) => t.settlementDue !== null).length;
  const duePcrDebt = model.dueDebt.filter((d) => d.debt.entryTypeId !== CLOSE_REVIEW_TYPE_ID);
  const dueCloseReviewTrades = model.closedTrades.filter(
    (c) => c.closeReview.kind === 'Owed' && c.closeReview.isDue,
  );
  const owedCloseReviewTrades = model.closedTrades.filter((c) => c.closeReview.kind === 'Owed');
  const duePcrCount = duePcrDebt.length;
  const dueCloseReviewCount = dueCloseReviewTrades.length;
  const dueDebtCount = model.dueDebt.length;
  const allMarksResolved = model.marks.length > 0 && missingMarksCount === 0;
  const showMarksCollapsed = allMarksResolved && !editingMarks;
  const isComplete = model.completionState !== 'Incomplete';
  const hasUnsavedMarkDrafts =
    model.marks.some((row) => (markDrafts[row.symbol] ?? '').trim() !== row.todayMarkRaw) ||
    model.marks.some((row) =>
      model.skippedSessions.some(
        (sk) =>
          sk.date >= row.earliestEntryDate &&
          (skippedDrafts[`${row.symbol}::${sk.date}`] ?? '').trim() !==
            (row.skippedMarksByDate[sk.date] ?? ''),
      ),
    );

  const nextActionableTrade = model.trades.find(
    (t) => t.isResolvedForToday && t.todayAction === null,
  );
  const nextDueCloseReview = dueCloseReviewTrades[0] ?? null;

  const todoParts: string[] = [];
  if (missingMarksCount > 0) {
    todoParts.push(`${missingMarksCount} ${missingMarksCount === 1 ? 'Mark' : 'Marks'}`);
  }
  if (duePcrCount > 0) {
    todoParts.push(`${duePcrCount} deferred ${duePcrCount === 1 ? 'reflection' : 'reflections'}`);
  }
  if (settlementDueCount > 0) {
    todoParts.push(
      `${settlementDueCount} ${settlementDueCount === 1 ? 'settlement' : 'settlements'}`,
    );
  }
  if (remainingActionsCount > 0) {
    todoParts.push(
      `${remainingActionsCount} ${remainingActionsCount === 1 ? 'Action' : 'Actions'}`,
    );
  }
  if (dueCloseReviewCount > 0) {
    todoParts.push(
      `${dueCloseReviewCount} Close ${dueCloseReviewCount === 1 ? 'Review' : 'Reviews'}`,
    );
  }

  const renderProgressPills = () => (
    <div className={drStyles.steps} aria-label="Daily Review steps">
      <span
        className={`${drStyles.stepPill} ${
          missingMarksCount > 0 ? drStyles.stepNow : drStyles.stepOk
        }`}
      >
        1 Marks
      </span>
      <span
        className={`${drStyles.stepPill} ${
          missingMarksCount > 0
            ? ''
            : remainingActionsCount + settlementDueCount + dueDebtCount > 0
              ? drStyles.stepNow
              : drStyles.stepOk
        }`}
      >
        2 Trades
      </span>
      <span className={`${drStyles.stepPill} ${isComplete ? drStyles.stepOk : ''}`}>
        3 The day
      </span>
    </div>
  );

  return (
    <section aria-labelledby="review-heading">
      <div className={styles.spaceBetween} style={{ marginBottom: 12 }}>
        <h1 id="review-heading" style={{ margin: 0, fontSize: '1.45rem' }}>
          Review · {model.reviewDateShort}
        </h1>
        <span className={styles.pill}>Session {model.reviewDate}</span>
      </div>

      {error && (
        <div className={styles.alertError} role="alert">
          {error}
        </div>
      )}

      {/* THE DAY CARD */}
      {model.trades.length === 0 && model.dueDebt.length === 0 && model.closedTrades.length === 0 ? (
        <section className={styles.card} aria-label="The day">
          <div className={drStyles.dayTop}>
            <div>
              <p className={drStyles.dayDate}>{model.reviewDateShort}</p>
              <p className={drStyles.dayCount}>
                {model.openedAfterCutoffTrades.length > 0
                  ? `${model.openedAfterCutoffTrades.length} Open ${model.openedAfterCutoffTrades.length === 1 ? 'Trade' : 'Trades'} entered after ${model.reviewDateShort} close`
                  : 'No Open Trades to review yet'}
              </p>
            </div>
            {renderProgressPills()}
          </div>
          {model.openedAfterCutoffTrades.length > 0 ? (
            <div>
              <p className={styles.muted} style={{ margin: '0 0 8px' }}>
                Trades opened after the latest completed U.S. session ({model.reviewDateShort})
                become eligible for Daily Review after their session&apos;s 4:00 PM ET close:
              </p>
              <ul className={drStyles.tlist}>
                {model.openedAfterCutoffTrades.map((t) => (
                  <li key={t.tradeId}>
                    <button
                      type="button"
                      className={drStyles.tlistBtn}
                      onClick={() => onInspectTrade(t.tradeId)}
                    >
                      {t.symbol}
                    </button>
                    <span className={`${drStyles.chip} ${drStyles.chipQuiet}`}>
                      Opened {t.entrySessionDateShort}
                    </span>
                    <span className={styles.muted}>Eligible after close</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className={styles.muted} style={{ margin: 0 }}>
              Record an opening entry on a Planned Trade first, then return here after the close.
            </p>
          )}
        </section>
      ) : isComplete ? (
        <section className={styles.card} aria-label="The day, complete">
          <div className={drStyles.dayTop}>
            <div className={drStyles.doneHead}>
              <span
                className={`${drStyles.chip} ${
                  model.completionState === 'CompleteWithUnavailableMarks'
                    ? drStyles.chipAmber
                    : drStyles.chipTarget
                }`}
              >
                {model.completionState === 'CompleteWithUnavailableMarks'
                  ? 'Complete with Unavailable Marks'
                  : 'Complete'}
              </span>
              <h2 style={{ margin: 0, fontSize: '1.2rem' }}>{model.reviewDateShort}</h2>
            </div>
            {renderProgressPills()}
          </div>
          <dl className={drStyles.sum}>
            {model.daySummary.totalOpenPnlDisplay && (
              <>
                <dt>The day</dt>
                <dd className={styles.mono}>
                  {model.daySummary.dayPnlChangeDisplay ? (
                    <>
                      Trade P&amp;L{' '}
                      <strong
                        className={
                          model.daySummary.dayPnlChangePositive ? drStyles.up : drStyles.down
                        }
                      >
                        {model.daySummary.dayPnlChangeDisplay}
                      </strong>{' '}
                      on the day ·{' '}
                    </>
                  ) : null}
                  open Trades{' '}
                  <strong
                    className={
                      model.daySummary.totalOpenPnlPositive ? drStyles.up : drStyles.down
                    }
                  >
                    {model.daySummary.totalOpenPnlDisplay}
                  </strong>{' '}
                  in all
                </dd>
              </>
            )}
            {(model.daySummary.pastStopSymbols.length > 0 ||
              model.daySummary.atTargetSymbols.length > 0) && (
              <>
                <dt>Past a line</dt>
                <dd>
                  {model.daySummary.pastStopSymbols.length > 0 && (
                    <span>
                      <strong className={drStyles.down}>Past Stop:</strong>{' '}
                      {model.daySummary.pastStopSymbols.join(', ')}
                    </span>
                  )}
                  {model.daySummary.pastStopSymbols.length > 0 &&
                    model.daySummary.atTargetSymbols.length > 0 &&
                    ' · '}
                  {model.daySummary.atTargetSymbols.length > 0 && (
                    <span>
                      <strong className={drStyles.up}>At Target:</strong>{' '}
                      {model.daySummary.atTargetSymbols.join(', ')}
                    </span>
                  )}
                </dd>
              </>
            )}
            {(model.daySummary.chosenHoldSymbols.length > 0 ||
              model.daySummary.chosenExitSymbols.length > 0) && (
              <>
                <dt>You chose</dt>
                <dd>
                  {model.daySummary.chosenHoldSymbols.length > 0 && (
                    <span>
                      <strong>Hold</strong> {model.daySummary.chosenHoldSymbols.join(', ')}
                    </span>
                  )}
                  {model.daySummary.chosenHoldSymbols.length > 0 &&
                    model.daySummary.chosenExitSymbols.length > 0 &&
                    ' · '}
                  {model.daySummary.chosenExitSymbols.length > 0 && (
                    <span>
                      <strong>Exit</strong> {model.daySummary.chosenExitSymbols.join(', ')}
                    </span>
                  )}
                </dd>
              </>
            )}
            <dt>Tomorrow</dt>
            <dd>
              <ul>
                {model.daySummary.tomorrowItems.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </dd>
            <dt>Next Review</dt>
            <dd>{model.daySummary.nextSessionDateShort}, after the close.</dd>
          </dl>
        </section>
      ) : (
        <section className={styles.card} aria-label="The day">
          <div className={drStyles.dayTop}>
            <div>
              <p className={drStyles.dayDate}>{model.reviewDateShort}</p>
              <p className={drStyles.dayCount}>{formatDayCount(model.trades.length, todoParts)}</p>
            </div>
            {renderProgressPills()}
          </div>

          <div className={styles.row}>
            {missingMarksCount > 0 ? (
              <button
                type="button"
                className={styles.btnPrimary}
                onClick={() => {
                  setEditingMarks(true);
                  const firstMissing = model.marks.find(
                    (m) => m.todayMarkDisplay === null && !m.todayUnavailableAcknowledged,
                  );
                  if (firstMissing) {
                    inputRefs.current[firstMissing.symbol]?.focus();
                  }
                }}
              >
                Enter the Marks
              </button>
            ) : nextActionableTrade ? (
              <button
                type="button"
                className={styles.btnPrimary}
                onClick={() => requestOpenTrade(nextActionableTrade.tradeId)}
              >
                Next: {nextActionableTrade.symbol}
              </button>
            ) : nextDueCloseReview ? (
              <button
                type="button"
                className={styles.btnPrimary}
                onClick={() => {
                  setOpenClosedTradeId(nextDueCloseReview.tradeId);
                  setCloseDeclineOpenId(null);
                }}
              >
                Next: {nextDueCloseReview.symbol}&apos;s Close Review
              </button>
            ) : null}

            {model.daySummary.dayPnlChangeDisplay && (
              <span className={styles.mono}>
                Day so far:{' '}
                <strong
                  className={model.daySummary.dayPnlChangePositive ? drStyles.up : drStyles.down}
                >
                  {model.daySummary.dayPnlChangeDisplay}
                </strong>
              </span>
            )}
          </div>

          {model.trades
            .filter(
              (t) =>
                t.staleExit !== null &&
                !acknowledgedStaleIds[t.tradeId] &&
                !t.todayAction,
            )
            .map((t) => (
              <div key={`stale-top-${t.tradeId}`} className={drStyles.staleNote}>
                <div>
                  <strong>
                    {t.staleExit!.priorReviewDateShort} you chose {t.staleExit!.priorAction} on{' '}
                    {t.symbol}:
                  </strong>{' '}
                  {t.staleExit!.priorReason ? `"${t.staleExit!.priorReason}" ` : ''}
                  {t.staleExit!.soldSinceDisplay ? `${t.staleExit!.soldSinceDisplay} ` : ''}
                  Still holding {t.openSharesDisplay}.
                </div>
                <div className={styles.row} style={{ marginTop: 6 }}>
                  <button
                    type="button"
                    className={styles.btnPrimary}
                    disabled={!writable}
                    onClick={() => requestOpenTrade(t.tradeId, true)}
                  >
                    I sold: record it
                  </button>
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    onClick={() =>
                      setAcknowledgedStaleIds((prev) => ({ ...prev, [t.tradeId]: true }))
                    }
                  >
                    Still holding
                  </button>
                </div>
              </div>
            ))}

          {model.skippedSessions.length > 0 && (
            <p className={drStyles.notePlain}>
              <strong>
                Missing Marks for {model.skippedSessions.map((s) => s.short).join(', ')}.
              </strong>{' '}
              Enter them below (or mark &quot;Can&apos;t get a price&quot;) to complete the Review.
            </p>
          )}

          {(model.trades.length > 0 || owedCloseReviewTrades.length > 0) && (
            <ul className={drStyles.tlist}>
              {model.trades.map((t) => (
                <li key={t.tradeId}>
                  <button
                    type="button"
                    className={drStyles.tlistBtn}
                    onClick={() => requestOpenTrade(t.tradeId)}
                  >
                    {t.symbol}
                  </button>
                  {renderStandingChip(
                    t.standing,
                    t.evaluation.availability === 'Unavailable',
                    t.evaluation.availability === 'Unavailable' && t.evaluation.priorContext
                      ? formatSessionDateShort(t.evaluation.priorContext.asOfSessionDate)
                      : undefined,
                  )}
                  {t.settlementDue && (
                    <span className={`${drStyles.chip} ${drStyles.chipAmber}`}>Settlement Due</span>
                  )}
                  <span className={styles.muted}>
                    {t.settlementDue
                      ? 'To do: Settle expired contract'
                      : t.todayAction
                        ? `Done · ${t.todayAction.action}`
                        : t.isResolvedForToday
                          ? 'To do: Action'
                          : 'To do: Mark, Action'}
                  </span>
                </li>
              ))}
              {owedCloseReviewTrades.map((c) => {
                const due = c.closeReview.kind === 'Owed' && c.closeReview.isDue;
                return (
                  <li key={`cr-${c.tradeId}`}>
                    <button
                      type="button"
                      className={drStyles.tlistBtn}
                      onClick={() => {
                        setOpenClosedTradeId(c.tradeId);
                        setCloseDeclineOpenId(null);
                      }}
                    >
                      {c.symbol}
                    </button>
                    <span className={`${drStyles.chip} ${due ? drStyles.chipAmber : drStyles.chipQuiet}`}>
                      Closed
                    </span>
                    <span className={styles.muted}>
                      {due ? 'To do: Close Review' : 'Close Review due next Review'}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* STEP 1 · MARKS GRID */}
      {model.marks.length > 0 &&
        (() => {
          const underlyingRowBySymbol = new Map(
            model.marks.filter((r) => r.instrumentKind === 'Stock').map((r) => [r.symbol, r]),
          );
          const providerDiagnosticsBanner =
            model.providerDiagnostics.length > 0 ? (
              <div className={mkStyles.diagBanner} role="status">
                <strong>Pricing provider notice:</strong>{' '}
                {model.providerDiagnostics.map((d) => (d.symbol ? `${d.symbol}: ${d.message}` : d.message)).join(' · ')}
              </div>
            ) : null;
          const providerStatusPill =
            model.providerStatus === 'Enabled' ? (
              <span className={`${mkStyles.sourcePill} ${mkStyles.sourcePillProvider}`}>
                MarketData.app
              </span>
            ) : model.providerStatus === 'NeedsSetup' ? (
              <span className={`${styles.pill} ${styles.pillWarning}`}>Provider needs setup</span>
            ) : null;
          const refreshMarksButton =
            model.providerStatus === 'Enabled' ? (
              <button
                type="button"
                className={styles.btnSecondary}
                disabled={!writable || refreshingMarks || saving}
                onClick={() => {
                  void handleRefreshMarks();
                }}
              >
                {refreshingMarks ? 'Refreshing…' : 'Refresh Marks'}
              </button>
            ) : null;

          if (showMarksCollapsed) {
            return (
              <div className={styles.card}>
                <div className={styles.spaceBetween}>
                  <div className={styles.row}>
                    <strong>1 · Marks saved for {model.reviewDateShort}</strong>
                    {providerStatusPill}
                    <span className={styles.muted}>
                      {model.marks
                        .map((r) => {
                          const label = r.instrumentKind === 'Option' ? r.displayLabel : r.symbol;
                          return r.todayMarkDisplay
                            ? `${label} ${r.todayMarkDisplay}`
                            : `${label} No price today`;
                        })
                        .join(' · ')}
                    </span>
                  </div>
                  <div className={styles.row}>
                    {refreshMarksButton}
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      disabled={!writable || refreshingMarks}
                      onClick={() => setEditingMarks(true)}
                    >
                      Edit
                    </button>
                  </div>
                </div>
                {providerDiagnosticsBanner && (
                  <div style={{ marginTop: 10 }}>{providerDiagnosticsBanner}</div>
                )}
              </div>
            );
          }

          return (
            <div className={styles.card}>
              <div className={mkStyles.mkTitle}>
                <div className={styles.row}>
                  <h2 className={styles.cardTitle} style={{ margin: 0 }}>
                    1 · Closing Marks (
                    {model.skippedSessions.length > 0
                      ? [...model.skippedSessions.map((s) => s.short), model.reviewDateShort].join(' · ')
                      : model.reviewDateShort}
                    )
                  </h2>
                  {providerStatusPill}
                </div>
                <div className={styles.row}>
                  <span className={styles.muted} style={{ fontSize: '0.8rem' }}>
                    Sanity check: 5% (stock), +100% / −50% or $0.00 (option)
                  </span>
                  {refreshMarksButton}
                  {allMarksResolved && (
                    <button
                      type="button"
                      className={mkStyles.linkBtn}
                      onClick={() => setEditingMarks(false)}
                    >
                      Done editing
                    </button>
                  )}
                </div>
              </div>

              {providerDiagnosticsBanner}

              <div style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label="Closing marks table">
                <table className={mkStyles.mkTable} aria-label="Closing marks grid">
                  <thead>
                    <tr>
                      <th>Instrument</th>
                      <th>Prior close</th>
                      {model.skippedSessions.map((sk) => (
                        <th key={sk.date}>{sk.short} close</th>
                      ))}
                      <th>{model.reviewDateShort} close</th>
                      <th style={{ textAlign: 'left' }}>Status &amp; checks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {model.marks.map((row, idx) => {
                      const raw = markDrafts[row.symbol] ?? '';
                      const sanity = sanityBySymbol[row.symbol];
                      const isSaved = row.todayMarkRaw !== '' && raw.trim() === row.todayMarkRaw;
                      const isOptionRow = row.instrumentKind === 'Option';
                      const underlyingRow = isOptionRow
                        ? underlyingRowBySymbol.get(row.underlyingSymbol)
                        : undefined;
                      const computeCellIntrinsic = (
                        sessionDate: string,
                      ): OptionIntrinsicSuggestion | null => {
                        if (!isOptionRow || !row.optionRight || !row.optionStrike || !underlyingRow) {
                          return null;
                        }
                        const uRaw =
                          sessionDate === model.reviewDate
                            ? underlyingRow.todayMarkRaw
                            : (underlyingRow.skippedMarksByDate[sessionDate] ?? '');
                        return computeOptionIntrinsicFromUnderlying({
                          right: row.optionRight,
                          strike: row.optionStrike,
                          underlyingPriceRaw: uRaw,
                        });
                      };

                      const todayIntrinsic =
                        !row.todayUnavailableAcknowledged && raw.trim() === ''
                          ? computeCellIntrinsic(model.reviewDate)
                          : null;
                      const itmIntrinsicCells: {
                        readonly sessionDate: string;
                        readonly key: string;
                        readonly isToday: boolean;
                        readonly raw: string;
                      }[] = [];
                      if (isOptionRow) {
                        for (const sk of model.skippedSessions) {
                          if (sk.date < row.earliestEntryDate) continue;
                          const skKey = `${row.symbol}::${sk.date}`;
                          const skVal = skippedDrafts[skKey] ?? '';
                          const skUnavail = row.skippedUnavailableByDate[sk.date] ?? false;
                          if (!skUnavail && skVal.trim() === '') {
                            const sug = computeCellIntrinsic(sk.date);
                            if (sug?.isItm) {
                              itmIntrinsicCells.push({
                                sessionDate: sk.date,
                                key: skKey,
                                isToday: false,
                                raw: sug.raw,
                              });
                            }
                          }
                        }
                        if (todayIntrinsic?.isItm) {
                          itmIntrinsicCells.push({
                            sessionDate: model.reviewDate,
                            key: `${row.symbol}::${model.reviewDate}`,
                            isToday: true,
                            raw: todayIntrinsic.raw,
                          });
                        }
                      }

                      const hasChildOptions =
                        !isOptionRow &&
                        model.marks.some(
                          (other) =>
                            other.instrumentKind === 'Option' &&
                            other.underlyingSymbol === row.symbol,
                        );
                      let inputClass = mkStyles.mkInput;
                      if (sanity?.status === 'Error') {
                        inputClass = `${mkStyles.mkInput} ${mkStyles.mkInputBad}`;
                      } else if (
                        sanity?.status === 'ConfirmOutlier' ||
                        sanity?.status === 'ConfirmDecimalSlip' ||
                        sanity?.status === 'ConfirmZeroOption'
                      ) {
                        inputClass = `${mkStyles.mkInput} ${mkStyles.mkInputWarn}`;
                      } else if (isSaved) {
                        inputClass = `${mkStyles.mkInput} ${mkStyles.mkInputSaved}`;
                      } else if (raw.trim() !== '') {
                        inputClass = `${mkStyles.mkInput} ${mkStyles.mkInputHas}`;
                      }

                      return (
                        <tr
                          key={row.symbol}
                          className={
                            isOptionRow
                              ? mkStyles.mkOptRow
                              : hasChildOptions
                                ? mkStyles.mkGrpRow
                                : undefined
                          }
                        >
                          <td className={mkStyles.mkInst}>
                            {row.displayLabel}
                            <small>
                              {isOptionRow ? `${row.underlyingSymbol} · ` : ''}
                              {row.openTradeCount} open {row.openTradeCount === 1 ? 'trade' : 'trades'}
                            </small>
                          </td>
                          <td className={`${styles.muted} ${mkStyles.mkPrior}`}>
                            {row.priorMarkDisplay ? (
                              <>
                                {row.priorMarkDisplay}
                                {row.priorSessionDate ? (
                                  <span style={{ marginLeft: 6, fontSize: '0.78rem' }}>
                                    ({formatSessionDateShort(row.priorSessionDate)})
                                  </span>
                                ) : null}
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          {model.skippedSessions.map((sk) => {
                            if (sk.date < row.earliestEntryDate) {
                              return (
                                <td key={sk.date} className={`${styles.muted} ${mkStyles.mkPrior}`}>
                                  —
                                </td>
                              );
                            }
                            const skKey = `${row.symbol}::${sk.date}`;
                            const skSaved = row.skippedMarksByDate[sk.date] ?? '';
                            const skSource = row.skippedMarkSourcesByDate[sk.date] ?? null;
                            const skVal = skippedDrafts[skKey] ?? '';
                            const skIsSavedUnchanged = skSaved !== '' && skVal.trim() === skSaved;
                            const skUnavail = row.skippedUnavailableByDate[sk.date] ?? false;
                            const skIntrinsic =
                              !skUnavail && skVal.trim() === ''
                                ? computeCellIntrinsic(sk.date)
                                : null;
                            const skClass =
                              skIsSavedUnchanged
                                ? `${mkStyles.mkInput} ${mkStyles.mkInputSaved}`
                                : skVal.trim() !== ''
                                  ? `${mkStyles.mkInput} ${mkStyles.mkInputHas}`
                                  : mkStyles.mkInput;
                            return (
                              <td key={sk.date}>
                                {skUnavail ? (
                                    <div className={mkStyles.mkCellStack}>
                                      <span className={mkStyles.mkMobileDate}>{sk.short} close</span>
                                      <span className={`${styles.pill} ${styles.pillWarning}`}>
                                        No price
                                      </span>
                                      <button
                                        type="button"
                                        className={`${mkStyles.linkBtn} ${mkStyles.mkSubAction}`}
                                        aria-label={`Undo no price for ${row.symbol} ${sk.short}`}
                                        disabled={!writable || refreshingMarks || saving}
                                        onClick={() => {
                                          void handleWithdrawUnavailable(row, sk.date);
                                        }}
                                      >
                                        Undo
                                      </button>
                                    </div>
                                  ) : (
                                    <div className={mkStyles.mkCellStack}>
                                      <span className={mkStyles.mkMobileDate}>{sk.short} close</span>
                                      <input
                                        ref={(el) => {
                                          skippedInputRefs.current[skKey] = el;
                                        }}
                                        aria-label={`${row.symbol} closing mark ${sk.short}`}
                                        className={skClass}
                                        type="text"
                                        inputMode="decimal"
                                        placeholder="0.00"
                                        value={skVal}
                                        disabled={!writable || refreshingMarks}
                                        onChange={(e) => handleSkippedDraftChange(row, sk.date, e.target.value)}
                                      />
                                      {skIsSavedUnchanged && skSource && (
                                        <span
                                          data-testid={`mark-source-${row.symbol}-${sk.date}`}
                                          className={`${mkStyles.sourcePill} ${
                                            skSource === 'Provider'
                                              ? mkStyles.sourcePillProvider
                                              : mkStyles.sourcePillManual
                                          }`}
                                        >
                                          {skSource}
                                        </span>
                                      )}
                                      {skIntrinsic?.isItm && (
                                        <button
                                          type="button"
                                          className={mkStyles.intrinsicBtn}
                                          aria-label={`Use intrinsic ${skIntrinsic.display} for ${row.symbol} ${sk.short}`}
                                          disabled={!writable || refreshingMarks || saving}
                                          onClick={() => {
                                            handleSkippedDraftChange(row, sk.date, skIntrinsic.raw);
                                            void handleSaveAllMarks({
                                              skippedOverrides: { [skKey]: skIntrinsic.raw },
                                              bypassSkippedKeys: new Set([skKey]),
                                            });
                                          }}
                                        >
                                          Use {skIntrinsic.display}
                                        </button>
                                      )}
                                      {skIntrinsic && !skIntrinsic.isItm && (
                                        <button
                                          type="button"
                                          className={`${mkStyles.linkBtn} ${mkStyles.linkBtnMuted} ${mkStyles.mkSubAction}`}
                                          aria-label={`Use $0.00 for ${row.symbol} ${sk.short}`}
                                          disabled={!writable || refreshingMarks || saving}
                                          onClick={() => {
                                            handleSkippedDraftChange(row, sk.date, '0.00');
                                            void handleSaveAllMarks({
                                              skippedOverrides: { [skKey]: '0.00' },
                                              bypassSkippedKeys: new Set([skKey]),
                                            });
                                          }}
                                        >
                                          Use $0.00
                                        </button>
                                      )}
                                      {skSaved === '' && (
                                        <button
                                          type="button"
                                          className={`${mkStyles.linkBtn} ${mkStyles.linkBtnMuted} ${mkStyles.mkSubAction}`}
                                          aria-label={`Can't get a price for ${row.symbol} ${sk.short}`}
                                          disabled={!writable || refreshingMarks || saving}
                                          onClick={() => {
                                            void handleMarkUnavailable(row, sk.date);
                                          }}
                                        >
                                          Can&apos;t get a price
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                            <td>
                              {row.todayUnavailableAcknowledged ? (
                                <div className={mkStyles.mkCellStack}>
                                  {model.skippedSessions.length > 0 && (
                                    <span className={mkStyles.mkMobileDate}>
                                      {model.reviewDateShort} close
                                    </span>
                                  )}
                                  <span className={`${styles.pill} ${styles.pillWarning}`}>
                                    No price today
                                  </span>
                                  <button
                                    type="button"
                                    className={`${mkStyles.linkBtn} ${mkStyles.mkSubAction}`}
                                    disabled={!writable || refreshingMarks || saving}
                                    onClick={() => {
                                      void handleWithdrawUnavailable(row);
                                    }}
                                  >
                                    Undo
                                  </button>
                                </div>
                              ) : (
                                <div className={mkStyles.mkCellStack}>
                                  {model.skippedSessions.length > 0 && (
                                    <span className={mkStyles.mkMobileDate}>
                                      {model.reviewDateShort} close
                                    </span>
                                  )}
                                  <label className="sr-only" htmlFor={`mark-${row.symbol}`}>
                                    {row.symbol} closing mark
                                  </label>
                                  <input
                                    id={`mark-${row.symbol}`}
                                    ref={(el) => {
                                      inputRefs.current[row.symbol] = el;
                                    }}
                                    className={inputClass}
                                    type="text"
                                    inputMode="decimal"
                                    placeholder="0.00"
                                    value={raw}
                                    disabled={!writable || refreshingMarks}
                                    onChange={(e) => handleMarkDraftChange(row, e.target.value)}
                                    onKeyDown={(e) => {
                                      void handleMarkKeyDown(e, row, idx);
                                    }}
                                  />
                                  {isSaved && row.todayMarkSource && (
                                    <span
                                      data-testid={`mark-source-${row.symbol}-${model.reviewDate}`}
                                      className={`${mkStyles.sourcePill} ${
                                        row.todayMarkSource === 'Provider'
                                          ? mkStyles.sourcePillProvider
                                          : mkStyles.sourcePillManual
                                      }`}
                                    >
                                      {row.todayMarkSource}
                                    </span>
                                  )}
                                  {todayIntrinsic?.isItm && (
                                    <button
                                      type="button"
                                      className={mkStyles.intrinsicBtn}
                                      aria-label={`Use intrinsic ${todayIntrinsic.display} for ${row.symbol} ${model.reviewDateShort}`}
                                      disabled={!writable || refreshingMarks || saving}
                                      onClick={() => {
                                        handleMarkDraftChange(row, todayIntrinsic.raw);
                                        void handleSaveAllMarks({
                                          todayOverrides: { [row.symbol]: todayIntrinsic.raw },
                                          bypassKeys: new Set([`${row.symbol}::${model.reviewDate}`]),
                                        });
                                      }}
                                    >
                                      Use {todayIntrinsic.display}
                                    </button>
                                  )}
                                  {todayIntrinsic && !todayIntrinsic.isItm && (
                                    <button
                                      type="button"
                                      className={`${mkStyles.linkBtn} ${mkStyles.linkBtnMuted} ${mkStyles.mkSubAction}`}
                                      aria-label={`Use $0.00 for ${row.symbol} ${model.reviewDateShort}`}
                                      disabled={!writable || refreshingMarks || saving}
                                      onClick={() => {
                                        handleMarkDraftChange(row, '0.00');
                                        void handleSaveAllMarks({
                                          todayOverrides: { [row.symbol]: '0.00' },
                                          bypassKeys: new Set([`${row.symbol}::${model.reviewDate}`]),
                                        });
                                      }}
                                    >
                                      Use $0.00
                                    </button>
                                  )}
                                  {row.todayMarkRaw === '' && (
                                    <button
                                      type="button"
                                      className={`${mkStyles.linkBtn} ${mkStyles.linkBtnMuted} ${mkStyles.mkSubAction}`}
                                      disabled={!writable || refreshingMarks || saving}
                                      onClick={() => {
                                        void handleMarkUnavailable(row);
                                      }}
                                    >
                                      Can&apos;t get a price
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className={mkStyles.mkFeedback}>
                              {itmIntrinsicCells.length >= 2 && (
                                <div style={{ marginBottom: 6 }}>
                                  <button
                                    type="button"
                                    className={mkStyles.intrinsicBtn}
                                    disabled={!writable || refreshingMarks || saving}
                                  onClick={() => {
                                    const skippedOverrides: Record<string, string> = {};
                                    const todayOverrides: Record<string, string> = {};
                                    const bypassSkippedKeys = new Set<string>();
                                    const bypassKeys = new Set<string>();
                                    for (const cell of itmIntrinsicCells) {
                                      if (cell.isToday) {
                                        todayOverrides[row.symbol] = cell.raw;
                                        bypassKeys.add(cell.key);
                                        handleMarkDraftChange(row, cell.raw);
                                      } else {
                                        skippedOverrides[cell.key] = cell.raw;
                                        bypassSkippedKeys.add(cell.key);
                                        handleSkippedDraftChange(row, cell.sessionDate, cell.raw);
                                      }
                                    }
                                    void handleSaveAllMarks({
                                      skippedOverrides,
                                      todayOverrides,
                                      bypassSkippedKeys,
                                      bypassKeys,
                                    });
                                  }}
                                >
                                  Fill all {itmIntrinsicCells.length} with intrinsic
                                </button>
                              </div>
                            )}
                            {model.skippedSessions.map((sk) => {
                              const skKey = `${row.symbol}::${sk.date}`;
                              const skSanity = skippedSanityByKey[skKey];
                              const skRaw = skippedDrafts[skKey] ?? '';
                              if (!skSanity || skSanity.status === 'Ok') return null;
                              if (skSanity.status === 'Error') {
                                return (
                                  <span key={skKey} className={mkStyles.down} role="alert">
                                    {sk.short}: {skSanity.message}
                                  </span>
                                );
                              }
                              if (skSanity.status === 'ConfirmDecimalSlip') {
                                return (
                                  <span key={skKey} className={styles.row} role="alert">
                                    <span>
                                      {sk.short}: {skSanity.message}
                                    </span>
                                    <button
                                      type="button"
                                      className={styles.btnSecondary}
                                      disabled={!writable || refreshingMarks || saving}
                                      onClick={() => {
                                        handleSkippedDraftChange(row, sk.date, skSanity.suggestedRaw);
                                        void handleSaveAllMarks({
                                          skippedOverrides: { [skKey]: skSanity.suggestedRaw },
                                          bypassSkippedKeys: new Set([skKey]),
                                        });
                                      }}
                                    >
                                      Use {skSanity.suggestedDisplay}
                                    </button>
                                    <button
                                      type="button"
                                      className={styles.btnSecondary}
                                      disabled={!writable || refreshingMarks || saving}
                                      onClick={() => {
                                        setConfirmedSkippedOutlier((prev) => ({
                                          ...prev,
                                          [skKey]: true,
                                        }));
                                        void handleSaveAllMarks({
                                          bypassSkippedKeys: new Set([skKey]),
                                        });
                                      }}
                                    >
                                      Keep {skSanity.enteredDisplay}
                                    </button>
                                  </span>
                                );
                              }
                              if (skSanity.status === 'ConfirmZeroOption') {
                                return (
                                  <span key={skKey} className={styles.row} role="alert">
                                    <span>
                                      {sk.short}: {skSanity.message}
                                    </span>
                                    <button
                                      type="button"
                                      className={styles.btnSecondary}
                                      disabled={!writable || refreshingMarks || saving}
                                      onClick={() => {
                                        setConfirmedSkippedOutlier((prev) => ({
                                          ...prev,
                                          [skKey]: true,
                                        }));
                                        void handleSaveAllMarks({
                                          bypassSkippedKeys: new Set([skKey]),
                                        });
                                      }}
                                    >
                                      Yes, $0.00
                                    </button>
                                    <button
                                      type="button"
                                      className={styles.btnSecondary}
                                      disabled={!writable || refreshingMarks || saving}
                                      onClick={() => {
                                        handleSkippedDraftChange(row, sk.date, '');
                                        skippedInputRefs.current[skKey]?.focus();
                                      }}
                                    >
                                      Retype
                                    </button>
                                  </span>
                                );
                              }
                              return (
                                <span key={skKey} className={styles.row} role="alert">
                                  <span>
                                    {sk.short}: {skSanity.message}
                                  </span>
                                  <button
                                    type="button"
                                    className={styles.btnSecondary}
                                    disabled={!writable || refreshingMarks || saving}
                                    onClick={() => {
                                      setConfirmedSkippedOutlier((prev) => ({
                                        ...prev,
                                        [skKey]: true,
                                      }));
                                      void handleSaveAllMarks({
                                        bypassSkippedKeys: new Set([skKey]),
                                      });
                                    }}
                                  >
                                    Confirm {skRaw}
                                  </button>
                                </span>
                              );
                            })}
                            {sanity?.status === 'Error' ? (
                              <span className={mkStyles.down} role="alert">
                                {sanity.message}
                              </span>
                            ) : sanity?.status === 'ConfirmDecimalSlip' ? (
                              <span className={styles.row} role="alert">
                                <span>{sanity.message}</span>
                                <button
                                  type="button"
                                  className={styles.btnSecondary}
                                  disabled={!writable || refreshingMarks || saving}
                                  onClick={() => {
                                    handleMarkDraftChange(row, sanity.suggestedRaw);
                                    void handleSaveAllMarks({
                                      todayOverrides: { [row.symbol]: sanity.suggestedRaw },
                                      bypassKeys: new Set([`${row.symbol}::${model.reviewDate}`]),
                                    });
                                  }}
                                >
                                  Use {sanity.suggestedDisplay}
                                </button>
                                <button
                                  type="button"
                                  className={styles.btnSecondary}
                                  disabled={!writable || refreshingMarks || saving}
                                  onClick={() => {
                                    setConfirmedOutlier((prev) => ({ ...prev, [row.symbol]: true }));
                                    void handleSaveAllMarks({
                                      todayOverrides: { [row.symbol]: raw },
                                      bypassKeys: new Set([`${row.symbol}::${model.reviewDate}`]),
                                    });
                                  }}
                                >
                                  Keep {sanity.enteredDisplay}
                                </button>
                              </span>
                            ) : sanity?.status === 'ConfirmZeroOption' ? (
                              <span className={styles.row} role="alert">
                                <span>{sanity.message}</span>
                                <button
                                  type="button"
                                  className={styles.btnSecondary}
                                  disabled={!writable || refreshingMarks || saving}
                                  onClick={() => {
                                    setConfirmedOutlier((prev) => ({ ...prev, [row.symbol]: true }));
                                    void handleSaveAllMarks({
                                      todayOverrides: { [row.symbol]: raw },
                                      bypassKeys: new Set([`${row.symbol}::${model.reviewDate}`]),
                                    });
                                  }}
                                >
                                  Yes, $0.00
                                </button>
                                <button
                                  type="button"
                                  className={styles.btnSecondary}
                                  disabled={!writable || refreshingMarks || saving}
                                  onClick={() => {
                                    handleMarkDraftChange(row, '');
                                    inputRefs.current[row.symbol]?.focus();
                                  }}
                                >
                                  Retype
                                </button>
                              </span>
                            ) : sanity?.status === 'ConfirmOutlier' ? (
                              <span className={styles.row} role="alert">
                                <span>{sanity.message}</span>
                                <button
                                  type="button"
                                  className={styles.btnSecondary}
                                  disabled={!writable || refreshingMarks || saving}
                                  onClick={() => {
                                    setConfirmedOutlier((prev) => ({ ...prev, [row.symbol]: true }));
                                    void handleSaveAllMarks({
                                      todayOverrides: { [row.symbol]: raw },
                                      bypassKeys: new Set([`${row.symbol}::${model.reviewDate}`]),
                                    });
                                  }}
                                >
                                  Confirm {raw}
                                </button>
                              </span>
                            ) : isSaved ? (
                              <span className={mkStyles.up}>Saved</span>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className={mkStyles.mkFoot}>
                <button
                  type="button"
                  className={styles.btnPrimary}
                  disabled={!writable || refreshingMarks || saving || !hasUnsavedMarkDrafts}
                  onClick={() => {
                    void handleSaveAllMarks();
                  }}
                >
                  {saving ? 'Saving…' : 'Save Marks'}
                </button>
                <span className={mkStyles.keys}>
                  <kbd>Enter</kbd> save &amp; next · <kbd>↑</kbd>/<kbd>↓</kbd> rows · <kbd>N</kbd>{' '}
                  can&apos;t get a price · <kbd>Esc</kbd> revert
                </span>
              </div>
            </div>
          );
        })()}

      {/* DUE JOURNAL DEBT SECTION (Position Change Reflections; Close Reviews live in Closed cards) */}
      {duePcrDebt.length > 0 && (
        <section aria-label="Due reflections">
          <h2 className={drStyles.grpTitle}>
            Due Reflections ({duePcrDebt.length}) — Required Before Review Completes
          </h2>
          {duePcrDebt.map((item) => {
            const form = getDebtForm(item.debt.id);
            return (
              <div key={item.debt.id} className={drStyles.debtCard}>
                <div className={styles.spaceBetween} style={{ marginBottom: 8 }}>
                  <div>
                    <strong>{item.symbol}</strong>{' '}
                    <span className={styles.muted}>· {item.summary}</span>
                  </div>
                  <span className={`${drStyles.chip} ${drStyles.chipAmber}`}>Reflection due</span>
                </div>

                {form.error && (
                  <div className={styles.alertError} role="alert">
                    {form.error}
                  </div>
                )}

                {form.mode === 'Answer' ? (
                  <div>
                    <div className={styles.row} style={{ marginBottom: 10 }}>
                      <label className={styles.field}>
                        <span>Decision mode</span>
                        <select
                          aria-label={`${item.symbol} debt decision mode`}
                          value={form.decisionMode}
                          onChange={(e) =>
                            updateDebtForm(item.debt.id, {
                              decisionMode: e.target.value as DecisionMode,
                              error: null,
                            })
                          }
                        >
                          {DECISION_MODE_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className={styles.field}>
                        <span>Primary emotion</span>
                        <select
                          aria-label={`${item.symbol} debt primary emotion`}
                          value={form.primaryEmotion}
                          onChange={(e) =>
                            updateDebtForm(item.debt.id, {
                              primaryEmotion: e.target.value as PrimaryEmotion,
                              error: null,
                            })
                          }
                        >
                          {PRIMARY_EMOTION_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className={styles.field}>
                        <span>Decision confidence (1–5)</span>
                        <select
                          aria-label={`${item.symbol} debt confidence`}
                          value={String(form.confidence)}
                          onChange={(e) =>
                            updateDebtForm(item.debt.id, {
                              confidence: Number(e.target.value),
                              error: null,
                            })
                          }
                        >
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n} value={String(n)}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label className={styles.field} style={{ marginBottom: 10 }}>
                      <span>Note (optional)</span>
                      <textarea
                        aria-label={`${item.symbol} debt note`}
                        rows={2}
                        value={form.note}
                        onChange={(e) => updateDebtForm(item.debt.id, { note: e.target.value })}
                      />
                    </label>
                    <div className={styles.spaceBetween}>
                      <button
                        type="button"
                        className={styles.btnPrimary}
                        disabled={!writable || saving}
                        onClick={() => {
                          void handleResolveDebt(item, 'Complete');
                        }}
                      >
                        Save Reflection
                      </button>
                      <button
                        type="button"
                        className={`${mkStyles.linkBtn} ${mkStyles.linkBtnMuted}`}
                        disabled={!writable || saving}
                        onClick={() => updateDebtForm(item.debt.id, { mode: 'Decline' })}
                      >
                        Decline…
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className={drStyles.declBox}>
                    <p style={{ margin: '0 0 8px' }}>
                      <strong>Decline this reflection?</strong> The Journal will record it as
                      explicitly declined (no blank Entry created).
                    </p>
                    <label className={styles.field} style={{ marginBottom: 10 }}>
                      <span>Reason (optional)</span>
                      <textarea
                        aria-label={`${item.symbol} decline reason`}
                        rows={2}
                        value={form.declineReason}
                        onChange={(e) =>
                          updateDebtForm(item.debt.id, { declineReason: e.target.value })
                        }
                      />
                    </label>
                    <div className={styles.row}>
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        disabled={!writable || saving}
                        onClick={() => {
                          void handleResolveDebt(item, 'Decline');
                        }}
                      >
                        Decline Reflection
                      </button>
                      <button
                        type="button"
                        className={mkStyles.linkBtn}
                        onClick={() => updateDebtForm(item.debt.id, { mode: 'Answer' })}
                      >
                        Back to answer
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* STEP 2 · ATTENTION-RANKED TRADE CARDS */}
      {model.trades.length > 0 && (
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
                  onClick={() => requestOpenTrade(isOpen ? null : trade.tradeId)}
                >
                  <span className={drStyles.sym}>{trade.symbol}</span>
                  <span className={drStyles.pos}>
                    {trade.positionSide} {trade.openSharesDisplay}{' '}
                    {contractLabel ?? unitPlural}
                  </span>
                  <span>
                    {trade.settlementDue ? (
                      <span className={`${drStyles.chip} ${drStyles.chipAmber}`}>
                        Settlement Due
                      </span>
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
                          const ok = await handleSaveAction(fromTrade);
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
                              {trade.plannedQuantityDisplay} {unitShort} @ {trade.intendedEntryDisplay}
                            </dd>
                            {contractLabel && (
                              <>
                                <dt>Contract</dt>
                                <dd>{contractLabel}</dd>
                              </>
                            )}
                            {isOption && trade.planConditions && trade.planConditions.length > 0 ? (
                              <>
                                <dt>Stop</dt>
                                <dd>
                                  {trade.planConditions
                                    .filter((c) => c.role === 'Stop')
                                    .map(
                                      (c) =>
                                        `${c.target === 'Option' ? 'Opt' : trade.symbol} ${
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
                                        `${c.target === 'Option' ? 'Opt' : trade.symbol} ${
                                          c.direction === 'AtOrBelow' ? '≤' : '≥'
                                        } ${toMoneyString(ExactNumber.fromJSON(c.triggerPrice))}`,
                                    )
                                    .join(' OR ')}
                                </dd>
                              </>
                            ) : (
                              <>
                                <dt>Stop</dt>
                                <dd>{trade.symbol} ≤ {trade.stopPriceDisplay}</dd>
                                <dt>Target</dt>
                                <dd>{trade.symbol} ≥ {trade.targetPriceDisplay}</dd>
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
                        {partialEval && (
                          <div className={styles.muted} style={{ margin: '0 0 8px', fontSize: '0.84rem' }}>
                            {partialEval.missingInstruments.length > 0 && (
                              <div>
                                Missing for {model.reviewDateShort}:{' '}
                                {partialEval.missingInstruments
                                  .map((m) => `${m} Mark`)
                                  .join(', ')}
                                .
                              </div>
                            )}
                            {partialEval.openPnlDisplay !== null && (
                              <div>
                                Partial Option Open P&amp;L: {partialEval.openPnlDisplay}.
                              </div>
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
                              {isOption && displayEval.currentOptionMarkDisplay ? (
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
                                  {sc.impactRDisplay})
                                </span>
                              ))}
                              {displayEval.targetConditions.map((tc, tIdx) => (
                                <span key={tc.id ?? tIdx} className={drStyles.up}>
                                  Target{tc.target ? ` (${tc.target})` : ''}: {tc.impactDisplay} (
                                  {tc.impactRDisplay})
                                </span>
                              ))}
                            </div>
                            <dl className={drStyles.kv}>
                              <dt>Worst case</dt>
                              <dd>
                                {displayEval.worstCaseRiskDisplay} ·{' '}
                                {displayEval.worstCaseRiskRDisplay}
                              </dd>
                              <dt>Max reward</dt>
                              <dd>
                                {displayEval.maxReward.kind === 'Value'
                                  ? displayEval.maxReward.display
                                  : displayEval.maxReward.kind === 'Unbounded'
                                    ? 'No cap'
                                    : displayEval.maxReward.reason}
                              </dd>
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
                          {trade.positionSide === 'Short'
                            ? 'I bought back: record it'
                            : 'I sold: record it'}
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
                            conditions={trade.planConditions ?? []}
                            expectedFactRevision={
                              model.expectedSnapshot.tradeFactRevisions[trade.tradeId]!
                            }
                            openSharesDisplay={trade.openSharesDisplay}
                            openShares={trade.derived.openShares}
                            closeReasons={closeReasons}
                            closeReasonsUnavailable={closeReasonsUnavailable}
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
                            onSuccess={async () => {
                              setRecordingExitTradeId(null);
                              setExitPanelDirty(false);
                              await loadView({ autoRecover: false });
                              notifyReviewMutated();
                            }}
                            onConflict={() => {
                              void loadView({ autoRecover: false });
                            }}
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
                        <strong>Settlement Due:</strong>{' '}
                        {trade.settlementDue.contractLabel} expired{' '}
                        {trade.settlementDue.expirationDateShort}. Record an exit, expiration
                        ($0.00), or assignment below instead of Hold/Exit Action.{' '}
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
                          onClick={() => {
                            setEditingMarks(true);
                            inputRefs.current[trade.symbol]?.focus();
                          }}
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
                                      ?.conditionText ?? `Past your Stop (${trade.symbol} ≤ ${trade.stopPriceDisplay})`
                                  }. The Plan says out.`
                                : trade.standing.kind === 'AtTarget'
                                  ? `${
                                      displayEval?.targetConditions.find((c) => c.status === 'Reached')
                                        ?.conditionText ?? `At your Target (${trade.symbol} ≥ ${trade.targetPriceDisplay})`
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
                                onClick={() =>
                                  updateDraft(trade, { action: opt, error: null })
                                }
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
                                void handleSaveAction(trade);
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
      )}

      {/* CLOSED TRADES (Replay + Guided Close Review) */}
      {model.closedTrades.length > 0 && (
        <section aria-label="Closed trades">
          <h2 className={drStyles.grpTitle}>
            {model.closedTrades.some((c) => c.closeReview.kind === 'Owed')
              ? 'Closed · Close Review'
              : 'Closed'}
          </h2>
          {model.closedTrades.map((closed) => {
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
                        onOpen={(triggerEl) => onOpenReplay(closed.tradeId, triggerEl, model.reviewDate)}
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
                                    reviewDate: model.reviewDate,
                                    expectedSnapshot: model.expectedSnapshot,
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
                              <strong>Decline this Close Review?</strong> The Journal will show it
                              as declined.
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
                                  void handleDeclineCloseReview(closed, cr.debtId);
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
      )}
    </section>
  );
}

function getClosedPnlToneClass(num: bigint): string {
  if (num > 0n) return drStyles.up ?? '';
  if (num < 0n) return drStyles.down ?? '';
  return '';
}

function renderDecisionTrail(trade: DailyReviewTradeItem) {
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
