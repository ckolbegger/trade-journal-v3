import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type {
  DailyReview,
  DailyReviewClosedTradeItem,
  DailyReviewDebtItem,
  DailyReviewMarkRow,
  DailyReviewTradeItem,
  DailyReviewViewModel,
} from '../../daily-review/daily-review';
import { CLOSE_REVIEW_TYPE_ID, type Journal } from '../../journal/journal';
import {
  checkMarkBatchSanity,
  markCellKey,
  type MarkSanityCheck,
} from '../../market-data/mark-sanity';
import type { MarketData } from '../../market-data/market-data';
import { formatSessionDateShort } from '../../market-data/session-calendar';
import type { Clock } from '../../shared/clock';
import type { TradeWorkflows } from '../../trade-workflows/trade-workflows';
import styles from '../shell/AppShell.module.css';
import { ClosedTradeReviewPanel } from './ClosedTradeReviewPanel';
import drStyles from './DailyReview.module.css';
import { DueDebtPanel } from './DueDebtPanel';
import { MarksGridPanel, type SaveMarksOptions } from './MarksGridPanel';
import { OpenTradeReviewPanel, type RefuseSwitchState } from './OpenTradeReviewPanel';
import { useActivationGatedLoad } from '../useActivationGatedLoad';
import {
  buildDefaultDraft,
  formatDayCount,
  hasDirtyMarkCells,
  isActionDraftDirty,
  mergeMarkCellDrafts,
  renderStandingChip,
  type ActionDraft,
  type CloseReviewOpenRequest,
  type DebtFormState,
} from './review-helpers';

export type { CloseReviewOpenRequest };

interface DailyReviewViewProps {
  readonly dailyReview: DailyReview;
  readonly marketData: MarketData;
  readonly workflows: TradeWorkflows;
  readonly journal: Journal;
  readonly clock: Clock;
  readonly refreshKey: number;
  readonly isActive?: boolean;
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

export function DailyReviewView({
  dailyReview,
  marketData,
  workflows,
  journal,
  clock,
  refreshKey,
  isActive = true,
  writable,
  onReviewMutated,
  onInspectTrade,
  onOpenReplay,
  onOpenCloseReview,
  onOpenCloseReviewDebtIdsChange,
  onDirtyChange,
}: DailyReviewViewProps) {
  const [model, setModel] = useState<DailyReviewViewModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Unified Marks grid state (keyed by markCellKey(symbol, sessionDate))
  const [draftsByCell, setDraftsByCell] = useState<Record<string, string>>({});
  const [checksByCell, setChecksByCell] = useState<Record<string, MarkSanityCheck>>({});
  const [confirmedByCell, setConfirmedByCell] = useState<Record<string, boolean>>({});
  const [editingMarks, setEditingMarks] = useState(false);

  // Trade accordion & action form state
  const [openTradeId, setOpenTradeId] = useState<string | null>(null);
  const [openClosedTradeId, setOpenClosedTradeId] = useState<string | null>(null);
  const [changingTradeId, setChangingTradeId] = useState<string | null>(null);
  const [recordingExitTradeId, setRecordingExitTradeId] = useState<string | null>(null);
  const [exitPanelDirty, setExitPanelDirty] = useState(false);
  const [acknowledgedStaleIds, setAcknowledgedStaleIds] = useState<Record<string, boolean>>({});
  const [actionDrafts, setActionDrafts] = useState<Record<string, ActionDraft>>({});
  const [refuseSwitch, setRefuseSwitch] = useState<RefuseSwitchState | null>(null);

  // Due Debt & Close Review Decline state
  const [debtForms, setDebtForms] = useState<Record<string, DebtFormState>>({});
  const [closeDeclineOpenId, setCloseDeclineOpenId] = useState<string | null>(null);
  const [closeDeclineReasons, setCloseDeclineReasons] = useState<Record<string, string>>({});
  const [closeDeclineErrors, setCloseDeclineErrors] = useState<Record<string, string>>({});

  const [saving, setSaving] = useState(false);
  const [refreshingMarks, setRefreshingMarks] = useState(false);
  const savingRef = useRef(false);
  const refreshingMarksRef = useRef(false);
  const draftsByCellRef = useRef(draftsByCell);
  useEffect(() => {
    draftsByCellRef.current = draftsByCell;
  }, [draftsByCell]);
  const loadSeqRef = useRef(0);
  const prevModelRef = useRef<DailyReviewViewModel | null>(null);
  const cellInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const applyLoadedModel = useCallback(
    (res: DailyReviewViewModel) => {
      const prevModel = prevModelRef.current;
      prevModelRef.current = res;
      setModel(res);
      onOpenCloseReviewDebtIdsChange?.(
        res.closedTrades
          .map((c) => (c.closeReview.kind === 'Owed' ? c.closeReview.debtId : null))
          .filter((id): id is string => id !== null),
      );
      const nextDrafts = mergeMarkCellDrafts(draftsByCellRef.current, prevModel, res);
      draftsByCellRef.current = nextDrafts;
      setDraftsByCell(nextDrafts);
      setError(null);
    },
    [onOpenCloseReviewDebtIdsChange],
  );

  const loadView = useCallback(
    async (opts?: {
      readonly forceRefresh?: boolean;
      readonly autoRecover?: boolean;
    }): Promise<DailyReviewViewModel | null> => {
      const seq = ++loadSeqRef.current;
      try {
        const openOptions =
          opts?.forceRefresh !== undefined || opts?.autoRecover !== undefined
            ? {
                ...(opts.forceRefresh !== undefined ? { forceRefresh: opts.forceRefresh } : {}),
                ...(opts.autoRecover !== undefined ? { autoRecover: opts.autoRecover } : {}),
              }
            : undefined;
        const res = await dailyReview.open(undefined, openOptions);
        if (seq !== loadSeqRef.current) return null;
        applyLoadedModel(res);
        return res;
      } catch (err) {
        if (seq !== loadSeqRef.current) return null;
        setError(err instanceof Error ? err.message : 'Unable to load Daily Review.');
        return null;
      } finally {
        if (seq === loadSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [dailyReview, applyLoadedModel],
  );

  const applySavedResult = useCallback(
    async (savedView?: DailyReviewViewModel): Promise<void> => {
      if (savedView) {
        loadSeqRef.current += 1;
        setLoading(false);
        applyLoadedModel(savedView);
      } else {
        await loadView({ autoRecover: false });
      }
      onReviewMutated();
    },
    [applyLoadedModel, loadView, onReviewMutated],
  );

  const handleRefreshMarks = async () => {
    if (!writable || refreshingMarksRef.current || savingRef.current) return;
    refreshingMarksRef.current = true;
    setRefreshingMarks(true);
    try {
      const loaded = await loadView({ forceRefresh: true });
      if (loaded) {
        onReviewMutated();
      }
    } finally {
      refreshingMarksRef.current = false;
      setRefreshingMarks(false);
    }
  };

  useActivationGatedLoad(isActive, [loadView, refreshKey, writable], () => {
    void (async () => {
      const loaded = await loadView(!writable ? { autoRecover: false } : undefined);
      if (loaded && (loaded.autoRecoveredMarksCount ?? 0) > 0) {
        onReviewMutated();
      }
    })();
  });

  const loadedReviewDate = model?.reviewDate ?? null;
  const prevLoadedReviewDateRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevLoadedReviewDateRef.current;
    prevLoadedReviewDateRef.current = loadedReviewDate;
    if (prev !== null && loadedReviewDate !== null && prev !== loadedReviewDate) {
      setOpenClosedTradeId(null);
    }
  }, [loadedReviewDate]);

  useEffect(() => {
    if (!model) {
      onDirtyChange(false);
      return;
    }
    const marksDirty = hasDirtyMarkCells(model, draftsByCell);
    const actionsDirty = model.trades.some((t) => isActionDraftDirty(actionDrafts[t.tradeId], t));
    const debtDirty = Object.values(debtForms).some(
      (f) => f.note.trim().length > 0 || f.declineReason.trim().length > 0 || f.mode === 'Decline',
    );
    const closeDeclineDirty = Object.values(closeDeclineReasons).some(
      (v) => v.trim().length > 0,
    );
    onDirtyChange(marksDirty || actionsDirty || debtDirty || exitPanelDirty || closeDeclineDirty);
    return () => onDirtyChange(false);
  }, [
    model,
    draftsByCell,
    actionDrafts,
    debtForms,
    exitPanelDirty,
    closeDeclineReasons,
    onDirtyChange,
  ]);

  const syncRowBatchChecks = (
    row: DailyReviewMarkRow,
    nextDraftsByCell: Readonly<Record<string, string>>,
  ) => {
    if (!model) return;
    const res = checkMarkBatchSanity({
      reviewDate: model.reviewDate,
      rows: [row],
      skippedSessionDates: model.skippedSessions.map((s) => s.date),
      draftsByCell: nextDraftsByCell,
    });
    const dates = [...model.skippedSessions.map((s) => s.date), model.reviewDate];
    setChecksByCell((prev) => {
      const next = { ...prev };
      for (const sessionDate of dates) {
        const key = markCellKey(row.symbol, sessionDate);
        const check = res.checksByKey[key];
        if (check) {
          next[key] = check;
        } else {
          delete next[key];
        }
      }
      return next;
    });
  };

  const handleCellDraftChange = (
    row: DailyReviewMarkRow,
    sessionDate: string,
    value: string,
  ) => {
    const key = markCellKey(row.symbol, sessionDate);
    const nextDrafts = { ...draftsByCellRef.current, [key]: value };
    draftsByCellRef.current = nextDrafts;
    setDraftsByCell(nextDrafts);
    syncRowBatchChecks(row, nextDrafts);
    setConfirmedByCell((prev) => ({ ...prev, [key]: false }));
  };

  const handleConfirmCell = (key: string) => {
    setConfirmedByCell((prev) => ({ ...prev, [key]: true }));
  };

  const handleSaveAllMarks = async (opts?: SaveMarksOptions): Promise<boolean> => {
    if (!model || !writable || savingRef.current || refreshingMarksRef.current) return false;
    setError(null);

    const activeModel = model;
    const targetRows = opts?.rowsSubset ?? activeModel.marks;
    const mergedDrafts = opts?.cellOverrides
      ? { ...draftsByCell, ...opts.cellOverrides }
      : draftsByCell;

    const confirmedKeys = new Set<string>();
    for (const [k, ok] of Object.entries(confirmedByCell)) {
      if (ok) confirmedKeys.add(k);
    }
    if (opts?.bypassKeys) {
      for (const k of opts.bypassKeys) confirmedKeys.add(k);
    }

    const batchCheck = checkMarkBatchSanity({
      reviewDate: activeModel.reviewDate,
      rows: targetRows,
      skippedSessionDates: activeModel.skippedSessions.map((s) => s.date),
      draftsByCell: mergedDrafts,
      confirmedKeys,
    });

    const dates = [...activeModel.skippedSessions.map((s) => s.date), activeModel.reviewDate];
    setChecksByCell((prev) => {
      const next = { ...prev };
      for (const row of targetRows) {
        for (const sessionDate of dates) {
          const key = markCellKey(row.symbol, sessionDate);
          const check = batchCheck.checksByKey[key];
          if (check) {
            next[key] = check;
          } else {
            delete next[key];
          }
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
        setDraftsByCell((prev) => {
          const next = { ...prev };
          for (const e of batchCheck.entries) delete next[e.key];
          return next;
        });
        setChecksByCell((prev) => {
          const next = { ...prev };
          for (const e of batchCheck.entries) delete next[e.key];
          return next;
        });
        setConfirmedByCell((prev) => {
          const next = { ...prev };
          for (const e of batchCheck.entries) next[e.key] = false;
          return next;
        });
        await loadView({ autoRecover: false });
        if (!opts?.rowsSubset) {
          setEditingMarks(false);
        }
        onReviewMutated();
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
    const cellKey = markCellKey(row.symbol, targetDate);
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
        setDraftsByCell((prev) => {
          const next = { ...prev };
          if (targetDate === model.reviewDate) {
            next[cellKey] = '';
          } else {
            delete next[cellKey];
          }
          return next;
        });
        setChecksByCell((prev) => {
          const next = { ...prev };
          delete next[cellKey];
          return next;
        });
        setConfirmedByCell((prev) => ({ ...prev, [cellKey]: false }));
        await loadView({ autoRecover: false });
        onReviewMutated();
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
        onReviewMutated();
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
    const todayKey = markCellKey(row.symbol, model.reviewDate);
    if (e.key === 'Escape') {
      e.preventDefault();
      setDraftsByCell((prev) => ({ ...prev, [todayKey]: row.todayMarkRaw }));
      setConfirmedByCell((prev) => ({ ...prev, [todayKey]: false }));
      setChecksByCell((prev) => {
        const next = { ...prev };
        delete next[todayKey];
        return next;
      });
      return;
    }
    if (e.key === 'ArrowDown' && idx + 1 < model.marks.length) {
      e.preventDefault();
      const nextKey = markCellKey(model.marks[idx + 1]!.symbol, model.reviewDate);
      cellInputRefs.current[nextKey]?.focus();
      return;
    }
    if (e.key === 'ArrowUp' && idx > 0) {
      e.preventDefault();
      const prevKey = markCellKey(model.marks[idx - 1]!.symbol, model.reviewDate);
      cellInputRefs.current[prevKey]?.focus();
      return;
    }
    if (
      (e.key === 'n' || e.key === 'N') &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      row.todayMarkRaw === '' &&
      (draftsByCell[todayKey] ?? '').trim() === ''
    ) {
      e.preventDefault();
      await handleMarkUnavailable(row);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const raw = (draftsByCell[todayKey] ?? '').trim();
      if (raw && raw !== row.todayMarkRaw) {
        const ok = await handleSaveAllMarks({ rowsSubset: [row] });
        if (!ok) return;
      }
      if (idx + 1 < model.marks.length) {
        const nextKey = markCellKey(model.marks[idx + 1]!.symbol, model.reviewDate);
        cellInputRefs.current[nextKey]?.focus();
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
        await applySavedResult(res.view);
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
        await applySavedResult(res.view);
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
        await applySavedResult(res.view);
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

  const {
    missingMarksCount,
    remainingActionsCount,
    settlementDueCount,
    duePcrCount,
    dueCloseReviewCount,
    dueDebtCount,
  } = model.progress;
  const duePcrDebt = model.dueDebt.filter((d) => d.debt.entryTypeId !== CLOSE_REVIEW_TYPE_ID);
  const owedCloseReviewTrades = model.closedTrades.filter(
    (
      c,
    ): c is DailyReviewClosedTradeItem & {
      readonly closeReview: Extract<DailyReviewClosedTradeItem['closeReview'], { readonly kind: 'Owed' }>;
    } => c.closeReview.kind === 'Owed',
  );
  const dueCloseReviewTrades = owedCloseReviewTrades.filter((c) => c.closeReview.isDue);
  const allMarksResolved = model.marks.length > 0 && missingMarksCount === 0;
  const showMarksCollapsed = allMarksResolved && !editingMarks;
  const isComplete = model.completionState !== 'Incomplete';
  const hasUnsavedMarkDrafts = hasDirtyMarkCells(model, draftsByCell);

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

  const getMarksStepClass = (): string => {
    if (!model.progress.hasReviewWork) return '';
    return (missingMarksCount > 0 ? drStyles.stepNow : drStyles.stepOk) ?? '';
  };

  const getTradesStepClass = (): string => {
    if (!model.progress.hasReviewWork || missingMarksCount > 0) return '';
    return (
      (remainingActionsCount + settlementDueCount + dueDebtCount > 0
        ? drStyles.stepNow
        : drStyles.stepOk) ?? ''
    );
  };

  const renderProgressPills = () => (
    <div className={drStyles.steps} aria-label="Daily Review steps">
      <span className={`${drStyles.stepPill} ${getMarksStepClass()}`}>1 Marks</span>
      <span className={`${drStyles.stepPill} ${getTradesStepClass()}`}>2 Trades</span>
      <span
        className={`${drStyles.stepPill} ${
          model.progress.hasReviewWork && isComplete ? drStyles.stepOk : ''
        }`}
      >
        3 The day
      </span>
    </div>
  );

  const focusSymbolMark = (symbol: string) => {
    setEditingMarks(true);
    cellInputRefs.current[markCellKey(symbol, model.reviewDate)]?.focus();
  };

  const isEmptyReview =
    model.trades.length === 0 && model.dueDebt.length === 0 && model.closedTrades.length === 0;

  const renderOpenedAfterCutoffBody = () => (
    <div>
      <p className={`${styles.muted} ${drStyles.afterCutoffIntro}`}>
        Trades opened after the latest completed U.S. session ({model.reviewDateShort}) become
        eligible for Daily Review after their session&apos;s 4:00 PM ET close:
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
      {isEmptyReview ? (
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
            renderOpenedAfterCutoffBody()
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
                  const firstMissing = model.marks.find(
                    (m) => m.todayMarkDisplay === null && !m.todayUnavailableAcknowledged,
                  );
                  if (firstMissing) {
                    focusSymbolMark(firstMissing.symbol);
                  } else {
                    setEditingMarks(true);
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
                const due = c.closeReview.isDue;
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
                    <span
                      className={`${drStyles.chip} ${due ? drStyles.chipAmber : drStyles.chipQuiet}`}
                    >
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
      <MarksGridPanel
        model={model}
        writable={writable}
        saving={saving}
        refreshingMarks={refreshingMarks}
        allMarksResolved={allMarksResolved}
        showMarksCollapsed={showMarksCollapsed}
        setEditingMarks={setEditingMarks}
        hasUnsavedMarkDrafts={hasUnsavedMarkDrafts}
        draftsByCell={draftsByCell}
        checksByCell={checksByCell}
        cellInputRefs={cellInputRefs}
        onCellDraftChange={handleCellDraftChange}
        onConfirmCell={handleConfirmCell}
        onSaveAllMarks={handleSaveAllMarks}
        onMarkUnavailable={handleMarkUnavailable}
        onWithdrawUnavailable={handleWithdrawUnavailable}
        onRefreshMarks={handleRefreshMarks}
        onMarkKeyDown={handleMarkKeyDown}
      />

      {/* DUE JOURNAL DEBT SECTION (Position Change Reflections; Close Reviews live in Closed cards) */}
      <DueDebtPanel
        items={duePcrDebt}
        writable={writable}
        saving={saving}
        getDebtForm={getDebtForm}
        updateDebtForm={updateDebtForm}
        onResolveDebt={handleResolveDebt}
      />

      {/* STEP 2 · ATTENTION-RANKED TRADE CARDS */}
      <OpenTradeReviewPanel
        model={model}
        closeReasons={model.activeCloseReasons}
        workflows={workflows}
        journal={journal}
        clock={clock}
        writable={writable}
        saving={saving}
        openTradeId={openTradeId}
        setOpenTradeId={setOpenTradeId}
        changingTradeId={changingTradeId}
        setChangingTradeId={setChangingTradeId}
        recordingExitTradeId={recordingExitTradeId}
        setRecordingExitTradeId={setRecordingExitTradeId}
        setExitPanelDirty={setExitPanelDirty}
        setActionDrafts={setActionDrafts}
        refuseSwitch={refuseSwitch}
        setRefuseSwitch={setRefuseSwitch}
        getDraftFor={getDraftFor}
        updateDraft={updateDraft}
        onRequestOpenTrade={requestOpenTrade}
        onSaveAction={handleSaveAction}
        onFocusSymbolMark={focusSymbolMark}
        onExitSuccess={async () => {
          setRecordingExitTradeId(null);
          setExitPanelDirty(false);
          await loadView({ autoRecover: false });
          onReviewMutated();
        }}
        onExitConflict={() => {
          void loadView({ autoRecover: false });
        }}
        onInspectTrade={onInspectTrade}
        onOpenReplay={onOpenReplay}
      />

      {/* CLOSED TRADES (Replay + Guided Close Review) */}
      <ClosedTradeReviewPanel
        reviewDate={model.reviewDate}
        expectedSnapshot={model.expectedSnapshot}
        closedTrades={model.closedTrades}
        writable={writable}
        saving={saving}
        openClosedTradeId={openClosedTradeId}
        setOpenClosedTradeId={setOpenClosedTradeId}
        closeDeclineOpenId={closeDeclineOpenId}
        setCloseDeclineOpenId={setCloseDeclineOpenId}
        closeDeclineReasons={closeDeclineReasons}
        setCloseDeclineReasons={setCloseDeclineReasons}
        closeDeclineErrors={closeDeclineErrors}
        setCloseDeclineErrors={setCloseDeclineErrors}
        onDeclineCloseReview={handleDeclineCloseReview}
        onInspectTrade={onInspectTrade}
        onOpenReplay={onOpenReplay}
        onOpenCloseReview={onOpenCloseReview}
      />

      {!isEmptyReview && model.openedAfterCutoffTrades.length > 0 && (
        <>
          <h2 className={drStyles.grpTitle}>
            Opened after {model.reviewDateShort} close ({model.openedAfterCutoffTrades.length})
          </h2>
          <section className={styles.card} aria-label="Trades opened after cutoff">
            {renderOpenedAfterCutoffBody()}
          </section>
        </>
      )}
    </section>
  );
}
