import { useState, type KeyboardEvent, type MutableRefObject } from 'react';
import {
  checkSpreadMarksSanity,
  type SpreadMarkSanityWarning,
} from '../../daily-review/review-policy';
import type { DailyReviewMarkRow, DailyReviewViewModel } from '../../daily-review/daily-review';
import {
  computeOptionIntrinsicFromUnderlying,
  markCellKey,
  type MarkSanityCheck,
  type OptionIntrinsicSuggestion,
} from '../../market-data/mark-sanity';
import { formatSessionDateShort } from '../../market-data/session-calendar';
import { tryFromDecimalString, type Rational } from '../../shared/exact-number';
import styles from '../shell/AppShell.module.css';
import mkStyles from './ReviewMarks.module.css';

export interface SaveMarksOptions {
  readonly cellOverrides?: Readonly<Record<string, string>>;
  readonly bypassKeys?: ReadonlySet<string>;
  readonly rowsSubset?: readonly DailyReviewMarkRow[];
}

export interface MarksGridPanelProps {
  readonly model: DailyReviewViewModel;
  readonly writable: boolean;
  readonly saving: boolean;
  readonly refreshingMarks: boolean;
  readonly allMarksResolved: boolean;
  readonly showMarksCollapsed: boolean;
  readonly setEditingMarks: (editing: boolean) => void;
  readonly hasUnsavedMarkDrafts: boolean;
  readonly draftsByCell: Readonly<Record<string, string>>;
  readonly checksByCell: Readonly<Record<string, MarkSanityCheck>>;
  readonly cellInputRefs: MutableRefObject<Record<string, HTMLInputElement | null>>;
  readonly onCellDraftChange: (row: DailyReviewMarkRow, sessionDate: string, value: string) => void;
  readonly onConfirmCell: (key: string) => void;
  readonly onSaveAllMarks: (opts?: SaveMarksOptions) => Promise<boolean>;
  readonly onMarkUnavailable: (row: DailyReviewMarkRow, sessionDateOverride?: string) => Promise<void>;
  readonly onWithdrawUnavailable: (row: DailyReviewMarkRow, sessionDateOverride?: string) => Promise<void>;
  readonly onRefreshMarks: () => Promise<void>;
  readonly onMarkKeyDown: (
    e: KeyboardEvent<HTMLInputElement>,
    row: DailyReviewMarkRow,
    idx: number,
  ) => Promise<void>;
}

export function MarksGridPanel({
  model,
  writable,
  saving,
  refreshingMarks,
  allMarksResolved,
  showMarksCollapsed,
  setEditingMarks,
  hasUnsavedMarkDrafts,
  draftsByCell,
  checksByCell,
  cellInputRefs,
  onCellDraftChange,
  onConfirmCell,
  onSaveAllMarks,
  onMarkUnavailable,
  onWithdrawUnavailable,
  onRefreshMarks,
  onMarkKeyDown,
}: MarksGridPanelProps) {
  const [dismissedSpreadKeys, setDismissedSpreadKeys] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  if (model.marks.length === 0) return null;

  const markRowBySymbol = new Map(model.marks.map((r) => [r.symbol, r]));
  const activeSpreadWarnings: {
    readonly tradeId: string;
    readonly symbol: string;
    readonly dismissKey: string;
    readonly warning: SpreadMarkSanityWarning;
  }[] = [];

  for (const trade of model.trades) {
    if (!trade.isMultiLeg) continue;
    // Evaluate spread-level sanity only when all open legs have valid non-negative marks
    // (skipping Unavailable rows unless a new draft was typed); dismiss key includes the net mark
    // so editing to a different invalid quote re-triggers the warning.
    const priceMap = new Map<string, Rational>();
    let hasAllLegs = true;
    for (const leg of trade.derived.legs) {
      if (leg.openQuantity.num <= 0n) continue;
      const occKey = leg.optionContract.occKey;
      const cellKey = markCellKey(occKey, model.reviewDate);
      const savedRow = markRowBySymbol.get(occKey);
      const raw = draftsByCell[cellKey] ?? savedRow?.todayMarkRaw ?? '';
      if (raw.trim() === '' || (savedRow?.todayUnavailableAcknowledged && !(cellKey in draftsByCell))) {
        hasAllLegs = false;
        break;
      }
      const parsed = tryFromDecimalString(raw.trim());
      if (parsed === null || parsed.num < 0n) {
        hasAllLegs = false;
        break;
      }
      priceMap.set(occKey, parsed);
    }
    const warning = hasAllLegs
      ? checkSpreadMarksSanity({
          legs: trade.derived.legs,
          priceMap,
          structureCashflow: trade.structureCashflow,
        })
      : null;
    if (!warning) continue;
    const dismissKey = `${trade.tradeId}:${warning.code}:${warning.netSpreadMarkDisplay}`;
    if (!dismissedSpreadKeys.has(dismissKey)) {
      activeSpreadWarnings.push({ tradeId: trade.tradeId, symbol: trade.symbol, dismissKey, warning });
    }
  }

  const spreadWarningsBanner =
    activeSpreadWarnings.length > 0 ? (
      <div className={mkStyles.diagBanner} role="status">
        {activeSpreadWarnings.map((item) => (
          <div key={item.dismissKey} className={styles.spaceBetween} style={{ gap: 8 }}>
            <span>
              <strong>{item.symbol} spread check:</strong> {item.warning.message}
            </span>
            <button
              type="button"
              className={styles.btnSecondary}
              disabled={!writable || refreshingMarks || saving}
              onClick={() => {
                setDismissedSpreadKeys((prev) => {
                  const next = new Set(prev);
                  next.add(item.dismissKey);
                  return next;
                });
              }}
            >
              Keep marks
            </button>
          </div>
        ))}
      </div>
    ) : null;

  const underlyingRowBySymbol = new Map(
    model.marks.filter((r) => r.instrumentKind === 'Stock').map((r) => [r.symbol, r]),
  );

  const providerDiagnosticsBanner =
    model.providerDiagnostics.length > 0 ? (
      <div className={mkStyles.diagBanner} role="status">
        <strong>Pricing provider notice:</strong>{' '}
        {model.providerDiagnostics
          .map((d) => (d.symbol ? `${d.symbol}: ${d.message}` : d.message))
          .join(' · ')}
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
          void onRefreshMarks();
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
        {spreadWarningsBanner && <div style={{ marginTop: 10 }}>{spreadWarningsBanner}</div>}
      </div>
    );
  }

  const renderCellSanityFeedback = (
    row: DailyReviewMarkRow,
    cellDate: string,
    cellKey: string,
    raw: string,
    sanity: MarkSanityCheck | undefined,
    prefix: string,
  ) => {
    if (!sanity || sanity.status === 'Ok') return null;
    if (sanity.status === 'Error') {
      return (
        <span key={cellKey} className={mkStyles.down} role="alert">
          {prefix}
          {sanity.message}
        </span>
      );
    }
    if (sanity.status === 'ConfirmDecimalSlip') {
      return (
        <span key={cellKey} className={styles.row} role="alert">
          <span>
            {prefix}
            {sanity.message}
          </span>
          <button
            type="button"
            className={styles.btnSecondary}
            disabled={!writable || refreshingMarks || saving}
            onClick={() => {
              onCellDraftChange(row, cellDate, sanity.suggestedRaw);
              void onSaveAllMarks({
                cellOverrides: { [cellKey]: sanity.suggestedRaw },
                bypassKeys: new Set([cellKey]),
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
              onConfirmCell(cellKey);
              void onSaveAllMarks({
                cellOverrides: { [cellKey]: raw },
                bypassKeys: new Set([cellKey]),
              });
            }}
          >
            Keep {sanity.enteredDisplay}
          </button>
        </span>
      );
    }
    if (sanity.status === 'ConfirmZeroOption') {
      return (
        <span key={cellKey} className={styles.row} role="alert">
          <span>
            {prefix}
            {sanity.message}
          </span>
          <button
            type="button"
            className={styles.btnSecondary}
            disabled={!writable || refreshingMarks || saving}
            onClick={() => {
              onConfirmCell(cellKey);
              void onSaveAllMarks({
                cellOverrides: { [cellKey]: raw },
                bypassKeys: new Set([cellKey]),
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
              onCellDraftChange(row, cellDate, '');
              cellInputRefs.current[cellKey]?.focus();
            }}
          >
            Retype
          </button>
        </span>
      );
    }
    return (
      <span key={cellKey} className={styles.row} role="alert">
        <span>
          {prefix}
          {sanity.message}
        </span>
        <button
          type="button"
          className={styles.btnSecondary}
          disabled={!writable || refreshingMarks || saving}
          onClick={() => {
            onConfirmCell(cellKey);
            void onSaveAllMarks({
              cellOverrides: { [cellKey]: raw },
              bypassKeys: new Set([cellKey]),
            });
          }}
        >
          Confirm {raw}
        </button>
      </span>
    );
  };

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
      {spreadWarningsBanner}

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
              const todayKey = markCellKey(row.symbol, model.reviewDate);
              const raw = draftsByCell[todayKey] ?? '';
              const sanity = checksByCell[todayKey];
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
                readonly raw: string;
              }[] = [];
              if (isOptionRow) {
                for (const sk of model.skippedSessions) {
                  if (sk.date < row.earliestEntryDate) continue;
                  const skKey = markCellKey(row.symbol, sk.date);
                  const skVal = draftsByCell[skKey] ?? '';
                  const skUnavail = row.skippedUnavailableByDate[sk.date] ?? false;
                  if (!skUnavail && skVal.trim() === '') {
                    const sug = computeCellIntrinsic(sk.date);
                    if (sug?.isItm) {
                      itmIntrinsicCells.push({
                        sessionDate: sk.date,
                        key: skKey,
                        raw: sug.raw,
                      });
                    }
                  }
                }
                if (todayIntrinsic?.isItm) {
                  itmIntrinsicCells.push({
                    sessionDate: model.reviewDate,
                    key: todayKey,
                    raw: todayIntrinsic.raw,
                  });
                }
              }

              const hasChildOptions =
                !isOptionRow &&
                model.marks.some(
                  (other) =>
                    other.instrumentKind === 'Option' && other.underlyingSymbol === row.symbol,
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
                    const skKey = markCellKey(row.symbol, sk.date);
                    const skSaved = row.skippedMarksByDate[sk.date] ?? '';
                    const skSource = row.skippedMarkSourcesByDate[sk.date] ?? null;
                    const skVal = draftsByCell[skKey] ?? '';
                    const skIsSavedUnchanged = skSaved !== '' && skVal.trim() === skSaved;
                    const skUnavail = row.skippedUnavailableByDate[sk.date] ?? false;
                    const skIntrinsic =
                      !skUnavail && skVal.trim() === '' ? computeCellIntrinsic(sk.date) : null;
                    const skSanity = checksByCell[skKey];
                    let skClass = mkStyles.mkInput;
                    if (skSanity?.status === 'Error') {
                      skClass = `${mkStyles.mkInput} ${mkStyles.mkInputBad}`;
                    } else if (
                      skSanity?.status === 'ConfirmOutlier' ||
                      skSanity?.status === 'ConfirmDecimalSlip' ||
                      skSanity?.status === 'ConfirmZeroOption'
                    ) {
                      skClass = `${mkStyles.mkInput} ${mkStyles.mkInputWarn}`;
                    } else if (skIsSavedUnchanged) {
                      skClass = `${mkStyles.mkInput} ${mkStyles.mkInputSaved}`;
                    } else if (skVal.trim() !== '') {
                      skClass = `${mkStyles.mkInput} ${mkStyles.mkInputHas}`;
                    }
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
                                void onWithdrawUnavailable(row, sk.date);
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
                                cellInputRefs.current[skKey] = el;
                              }}
                              aria-label={`${row.symbol} closing mark ${sk.short}`}
                              className={skClass}
                              type="text"
                              inputMode="decimal"
                              placeholder="0.00"
                              value={skVal}
                              disabled={!writable || refreshingMarks}
                              onChange={(e) => onCellDraftChange(row, sk.date, e.target.value)}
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
                                  onCellDraftChange(row, sk.date, skIntrinsic.raw);
                                  void onSaveAllMarks({
                                    cellOverrides: { [skKey]: skIntrinsic.raw },
                                    bypassKeys: new Set([skKey]),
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
                                  onCellDraftChange(row, sk.date, '0.00');
                                  void onSaveAllMarks({
                                    cellOverrides: { [skKey]: '0.00' },
                                    bypassKeys: new Set([skKey]),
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
                                  void onMarkUnavailable(row, sk.date);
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
                            void onWithdrawUnavailable(row);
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
                            cellInputRefs.current[todayKey] = el;
                          }}
                          className={inputClass}
                          type="text"
                          inputMode="decimal"
                          placeholder="0.00"
                          value={raw}
                          disabled={!writable || refreshingMarks}
                          onChange={(e) => onCellDraftChange(row, model.reviewDate, e.target.value)}
                          onKeyDown={(e) => {
                            void onMarkKeyDown(e, row, idx);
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
                              onCellDraftChange(row, model.reviewDate, todayIntrinsic.raw);
                              void onSaveAllMarks({
                                cellOverrides: { [todayKey]: todayIntrinsic.raw },
                                bypassKeys: new Set([todayKey]),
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
                              onCellDraftChange(row, model.reviewDate, '0.00');
                              void onSaveAllMarks({
                                cellOverrides: { [todayKey]: '0.00' },
                                bypassKeys: new Set([todayKey]),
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
                              void onMarkUnavailable(row);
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
                            const cellOverrides: Record<string, string> = {};
                            const bypassKeys = new Set<string>();
                            for (const cell of itmIntrinsicCells) {
                              cellOverrides[cell.key] = cell.raw;
                              bypassKeys.add(cell.key);
                              onCellDraftChange(row, cell.sessionDate, cell.raw);
                            }
                            void onSaveAllMarks({
                              cellOverrides,
                              bypassKeys,
                            });
                          }}
                        >
                          Fill all {itmIntrinsicCells.length} with intrinsic
                        </button>
                      </div>
                    )}
                    {model.skippedSessions.map((sk) => {
                      const skKey = markCellKey(row.symbol, sk.date);
                      return renderCellSanityFeedback(
                        row,
                        sk.date,
                        skKey,
                        draftsByCell[skKey] ?? '',
                        checksByCell[skKey],
                        `${sk.short}: `,
                      );
                    })}
                    {sanity && sanity.status !== 'Ok' ? (
                      renderCellSanityFeedback(row, model.reviewDate, todayKey, raw, sanity, '')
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
            void onSaveAllMarks();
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
}
