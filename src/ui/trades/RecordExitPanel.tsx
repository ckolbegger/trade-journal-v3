import { useEffect, useState, type FormEvent } from 'react';
import {
  POSITION_CHANGE_REFLECTION_TYPE_ID,
  type DecisionMode,
  type Journal,
  type PrimaryEmotion,
} from '../../journal/journal';
import {
  getExchangeDateForInstant,
  resolveExecutionEconomicIso,
} from '../../market-data/session-calendar';
import type {
  CloseReasonRecord,
  EntryDefinitionRecord,
  PlannedLegIntent,
} from '../../shared/domain-records';
import type { Clock } from '../../shared/clock';
import {
  ExactNumber,
  toDecimalString,
  toMoneyString,
  type Rational,
} from '../../shared/exact-number';
import {
  formatOptionContractLabel,
  type OptionContractSpec,
  type PlanConditionRecord,
  type PositionSide,
  type StructureCashflow,
  type TradeInstrumentKind,
} from '../../shared/instrument';
import {
  assessExitPlanConformance,
  assessMultiLegExitConformance,
  filterActiveMultiLegRows,
} from '../../trade-analysis/conditions';
import type { DerivedLegState } from '../../trade-analysis/derive';
import type {
  OpeningExecutionInput,
  TradeWorkflows,
} from '../../trade-workflows/trade-workflows';
import styles from '../shell/AppShell.module.css';
import cockpitStyles from './Cockpit.module.css';
import {
  buildPositionChangeReflection,
  PositionChangeReflectionFields,
  type PositionChangeDisposition,
} from './PositionChangeReflectionFields';

interface MultiLegExitRowDraft {
  readonly legKey: string;
  readonly plannedLegId?: string;
  readonly optionContract: OptionContractSpec;
  readonly openQuantity: Rational;
  readonly openQuantityDisplay: string;
  readonly closingSide: 'Buy' | 'Sell';
  readonly actionLabel: string;
  readonly contractLabel: string;
  readonly quantity: string;
  readonly fillPrice: string;
  readonly fee: string;
  readonly plannedLegIntent: PlannedLegIntent;
}

export interface RecordExitPanelProps {
  readonly tradeId: string;
  readonly symbol: string;
  readonly instrumentKind?: TradeInstrumentKind;
  readonly positionSide?: PositionSide;
  readonly closingSide?: 'Buy' | 'Sell';
  readonly contractLabel?: string | null;
  readonly isMultiLeg?: boolean;
  readonly structureCashflow?: StructureCashflow | null;
  readonly openLegs?: readonly DerivedLegState[];
  readonly matchedSpreadQuantityDisplay?: string;
  readonly conditions?: readonly PlanConditionRecord[];
  readonly expectedFactRevision: number;
  readonly openSharesDisplay: string;
  readonly openShares?: Rational;
  readonly closeReasons: readonly CloseReasonRecord[];
  readonly latestExecutionIso?: string | null;
  readonly workflows: TradeWorkflows;
  readonly journal: Journal;
  readonly clock: Clock;
  readonly writable: boolean;
  readonly stopPrice?: Rational;
  readonly targetPrice?: Rational;
  readonly stopPriceDisplay?: string;
  readonly targetPriceDisplay?: string;
  readonly priorExitAction?: {
    readonly reviewDateShort: string;
    readonly reason: string | null;
  } | null;
  readonly initialNote?: string;
  readonly onSuccess: () => void | Promise<void>;
  readonly onCancel: () => void;
  readonly onConflict?: () => void;
  readonly onDirtyChange?: (dirty: boolean) => void;
}

function buildInitialMultiExitRows(openLegs: readonly DerivedLegState[]): MultiLegExitRowDraft[] {
  return openLegs
    .filter((leg) => leg.openQuantity.num > 0n)
    .map((leg) => ({
      legKey: leg.legKey,
      ...(leg.plannedLegId ? { plannedLegId: leg.plannedLegId } : {}),
      optionContract: leg.optionContract,
      openQuantity: leg.openQuantity,
      openQuantityDisplay: leg.openQuantityDisplay,
      closingSide: leg.positionSide === 'Short' ? 'Buy' : 'Sell',
      actionLabel: leg.positionSide === 'Short' ? 'Buy to close' : 'Sell to close',
      contractLabel: formatOptionContractLabel(leg.optionContract),
      quantity: leg.openQuantityDisplay,
      fillPrice: '',
      fee: '0.00',
      plannedLegIntent: 'PlannedLeg',
    }));
}

export function RecordExitPanel({
  tradeId,
  symbol,
  instrumentKind = 'Stock',
  positionSide = 'Long',
  closingSide = 'Sell',
  contractLabel = null,
  isMultiLeg = false,
  structureCashflow = null,
  openLegs = [],
  matchedSpreadQuantityDisplay = '0',
  conditions = [],
  expectedFactRevision,
  openSharesDisplay,
  openShares,
  closeReasons,
  latestExecutionIso = null,
  workflows,
  journal,
  clock,
  writable,
  stopPrice,
  targetPrice,
  stopPriceDisplay,
  targetPriceDisplay,
  priorExitAction,
  initialNote = '',
  onSuccess,
  onCancel,
  onConflict,
  onDirtyChange,
}: RecordExitPanelProps) {
  const [pcDef, setPcDef] = useState<EntryDefinitionRecord | null>(null);
  const initialDate = getExchangeDateForInstant(clock.now());
  const [executionDate, setExecutionDate] = useState<string>(initialDate);
  const [quantity, setQuantity] = useState<string>(openSharesDisplay);
  const [quantityEdited, setQuantityEdited] = useState(false);
  const [fillPrice, setFillPrice] = useState<string>('');
  const [fee, setFee] = useState<string>('0.00');
  const [plannedLegIntent, setPlannedLegIntent] = useState<PlannedLegIntent>('PlannedLeg');
  const [multiExitRows, setMultiExitRows] = useState<readonly MultiLegExitRowDraft[]>(() =>
    isMultiLeg ? buildInitialMultiExitRows(openLegs) : [],
  );
  const [closeReasonId, setCloseReasonId] = useState<string>('');
  const [disposition, setDisposition] = useState<PositionChangeDisposition>(
    initialNote.trim() ? 'Complete' : 'Defer',
  );
  const [decisionMode, setDecisionMode] = useState<DecisionMode>('As Planned');
  const [primaryEmotion, setPrimaryEmotion] = useState<PrimaryEmotion>('Calm');
  const [decisionConfidence, setDecisionConfidence] = useState<string>('4');
  const [note, setNote] = useState<string>(initialNote);
  const [declineReason, setDeclineReason] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<readonly string[]>([]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const defs = await journal.getDefinitions();
        if (!active) return;
        const found =
          [...defs.definitions]
            .filter((d) => d.entryTypeId === POSITION_CHANGE_REFLECTION_TYPE_ID)
            .sort((a, b) => b.revision - a.revision)[0] ?? null;
        setPcDef(found);
      } catch (err) {
        if (active) {
          setErrors([
            err instanceof Error ? err.message : 'Unable to load Position Change Reflection form.',
          ]);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [journal]);

  useEffect(() => {
    if (!quantityEdited) {
      setQuantity(openSharesDisplay);
    }
  }, [openSharesDisplay, quantityEdited]);

  useEffect(() => {
    if (!onDirtyChange) return;
    const multiEdited =
      isMultiLeg &&
      (multiExitRows.some(
        (r) =>
          r.quantity !== r.openQuantityDisplay ||
          r.fillPrice.trim().length > 0 ||
          r.fee !== '0.00',
      ) ||
        closeReasonId !== '' ||
        note.trim() !== initialNote.trim() ||
        declineReason.trim().length > 0);
    const singleEdited =
      !isMultiLeg &&
      (quantity !== openSharesDisplay ||
        fillPrice.trim().length > 0 ||
        fee !== '0.00' ||
        closeReasonId !== '' ||
        note.trim() !== initialNote.trim() ||
        declineReason.trim().length > 0);
    onDirtyChange(multiEdited || singleEdited);
    return () => onDirtyChange(false);
  }, [
    isMultiLeg,
    multiExitRows,
    quantity,
    openSharesDisplay,
    fillPrice,
    fee,
    closeReasonId,
    note,
    initialNote,
    declineReason,
    onDirtyChange,
  ]);

  const updateMultiExitRow = (idx: number, patch: Partial<MultiLegExitRowDraft>) => {
    setMultiExitRows((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const isOption = instrumentKind === 'Option';
  const unitPlural = isOption ? 'contracts' : 'shares';
  const multiConformance = isMultiLeg
    ? assessMultiLegExitConformance({
        openLegs: multiExitRows,
        enteredQuantitiesRaw: multiExitRows.map((r) => r.quantity),
        rows: multiExitRows.map((r) => ({
          side: r.closingSide,
          quantityRaw: r.quantity,
          fillPriceRaw: r.fillPrice,
        })),
        structureCashflow: structureCashflow ?? 'Debit',
        matchedSpreadQuantityDisplay,
        conditions,
      })
    : null;
  const conformance =
    multiConformance ??
    assessExitPlanConformance({
      instrumentKind,
      positionSide,
      closingSide,
      isMultiLeg: false,
      quantityRaw: quantity,
      fillPriceRaw: fillPrice,
      openShares,
      openSharesDisplay,
      stopPrice,
      targetPrice,
      conditions,
    });
  const { isClosingAll, matchesLine, followsPlan, messages: planCheckMessages } = conformance;
  const multiNetPreview = multiConformance?.netPreview ?? null;

  function renderPlanCheckStatus() {
    if (followsPlan && matchesLine) {
      return (
        <p style={{ margin: 0 }}>
          <strong className={cockpitStyles.up}>Follows the Plan:</strong> all{' '}
          {isMultiLeg ? `${matchedSpreadQuantityDisplay} spreads` : `${openSharesDisplay} ${unitPlural}`},
          at the {matchesLine}.
        </p>
      );
    }
    if (planCheckMessages.length > 0) {
      return (
        <p style={{ margin: 0 }}>
          <strong style={{ color: 'var(--amber)' }}>Leaves the Plan:</strong>{' '}
          {planCheckMessages.join(' ')}
        </p>
      );
    }
    return (
      <p className={styles.muted} style={{ margin: 0 }}>
        {isClosingAll
          ? `Closing all remaining open ${unitPlural} transitions this Trade to Closed.`
          : 'Partial disposal realizes FIFO Lot Matches against your earliest open lots.'}
      </p>
    );
  }

  function getSubmitLabel(): string {
    if (submitting) return 'Recording Exit…';
    return isClosingAll ? 'Save & Close Trade' : 'Save Exit';
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrors([]);

    if (isClosingAll && !closeReasonId) {
      setErrors([`Close Reason is required when closing all remaining ${unitPlural}.`]);
      return;
    }

    const reflectionRes = buildPositionChangeReflection({
      disposition,
      pcDef,
      decisionMode,
      primaryEmotion,
      decisionConfidence,
      note,
      declineReason,
    });
    if (!reflectionRes.ok) {
      setErrors([reflectionRes.message]);
      return;
    }
    const reflection = reflectionRes.reflection;

    let executionPayload: OpeningExecutionInput[];

    if (isMultiLeg) {
      const activeRows = filterActiveMultiLegRows(multiExitRows);
      if (activeRows.length === 0) {
        setErrors(['Enter a positive contract quantity on at least one open leg.']);
        return;
      }
      executionPayload = activeRows.map((row) => ({
        ...(row.plannedLegId ? { plannedLegId: row.plannedLegId } : {}),
        side: row.closingSide,
        quantity: row.quantity.trim(),
        fillPrice: row.fillPrice.trim(),
        fee: row.fee.trim() || '0.00',
        plannedLegIntent: row.plannedLegIntent,
        optionContract: row.optionContract,
      }));
    } else {
      executionPayload = [
        {
          side: closingSide,
          quantity: quantity.trim(),
          fillPrice: fillPrice.trim(),
          fee: fee.trim() || '0.00',
          plannedLegIntent,
        },
      ];
    }

    setSubmitting(true);
    const economicTime = resolveExecutionEconomicIso(
      executionDate,
      clock.now(),
      latestExecutionIso,
    );

    try {
      const res = await workflows.recordPositionChange({
        tradeId,
        expectedFactRevision,
        economicTime,
        executions: executionPayload,
        closeReasonId: isClosingAll ? closeReasonId : undefined,
        reflection,
      });

      if (res.status === 'Recorded') {
        await onSuccess();
        return;
      }
      if (res.status === 'Rejected') {
        setErrors(res.errors.map((err) => err.message));
        return;
      }
      if (res.status === 'Conflict') {
        onConflict?.();
        setErrors([`${res.message} Reloaded latest revision — please review and submit again.`]);
        return;
      }
      setErrors([`Write blocked: runtime is ${res.reason}.`]);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Unable to record exit.']);
    } finally {
      setSubmitting(false);
    }
  };

  const singleClosingAction = isOption
    ? `, ${positionSide === 'Short' ? 'Buy to close' : 'Sell to close'}`
    : '';
  const exitHeadingText = isMultiLeg
    ? `Record Exit — ${contractLabel ?? symbol} (${matchedSpreadQuantityDisplay} balanced spreads open)`
    : `Record Exit — ${contractLabel ?? symbol} (${openSharesDisplay} ${unitPlural} open${singleClosingAction})`;

  return (
    <section
      className={styles.card}
      aria-labelledby={`record-exit-heading-${tradeId}`}
      style={{ marginBottom: 14 }}
    >
      <div className={styles.spaceBetween} style={{ marginBottom: 12 }}>
        <h2
          id={`record-exit-heading-${tradeId}`}
          className={styles.cardTitle}
          style={{ margin: 0 }}
        >
          {exitHeadingText}
        </h2>
        <button type="button" className={styles.btnSecondary} onClick={onCancel}>
          Cancel
        </button>
      </div>

      {errors.length > 0 && (
        <div className={styles.alertError} role="alert">
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {errors.map((msg, i) => (
              <li key={i}>{msg}</li>
            ))}
          </ul>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className={cockpitStyles.formGrid} style={{ marginBottom: 12 }}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor={`exit-exec-date-${tradeId}`}>
              Execution Date
            </label>
            <input
              id={`exit-exec-date-${tradeId}`}
              className={styles.input}
              type="date"
              max={initialDate}
              value={executionDate}
              disabled={!writable}
              onChange={(e) => setExecutionDate(e.target.value)}
            />
          </div>

          {!isMultiLeg && (
            <>
              <div className={styles.field}>
                <label className={styles.label} htmlFor={`exit-qty-${tradeId}`}>
                  {isOption
                    ? closingSide === 'Buy'
                      ? 'Contracts to Buy'
                      : 'Contracts to Sell'
                    : 'Shares to Sell'}
                </label>
                <input
                  id={`exit-qty-${tradeId}`}
                  className={styles.input}
                  type="text"
                  inputMode="decimal"
                  value={quantity}
                  disabled={!writable}
                  onChange={(e) => {
                    setQuantityEdited(true);
                    setQuantity(e.target.value);
                  }}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.label} htmlFor={`exit-price-${tradeId}`}>
                  Fill Price ($)
                </label>
                <input
                  id={`exit-price-${tradeId}`}
                  className={styles.input}
                  type="text"
                  inputMode="decimal"
                  placeholder={
                    targetPrice ? toDecimalString(targetPrice, 2) : 'e.g. 112.00'
                  }
                  value={fillPrice}
                  disabled={!writable}
                  onChange={(e) => setFillPrice(e.target.value)}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.label} htmlFor={`exit-fee-${tradeId}`}>
                  Fee ($)
                </label>
                <input
                  id={`exit-fee-${tradeId}`}
                  className={styles.input}
                  type="text"
                  inputMode="decimal"
                  value={fee}
                  disabled={!writable}
                  onChange={(e) => setFee(e.target.value)}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.label} htmlFor={`exit-intent-${tradeId}`}>
                  Planned-Leg Intent
                </label>
                <select
                  id={`exit-intent-${tradeId}`}
                  className={styles.select}
                  value={plannedLegIntent}
                  disabled={!writable}
                  onChange={(e) => setPlannedLegIntent(e.target.value as PlannedLegIntent)}
                >
                  <option value="PlannedLeg">Serves Planned Leg</option>
                  <option value="ExplicitlyUnplanned">Explicitly Unplanned</option>
                </select>
              </div>
            </>
          )}

          {isClosingAll && (
            <div className={styles.field}>
              <label className={styles.label} htmlFor={`exit-close-reason-${tradeId}`}>
                Close Reason (required)
              </label>
              <select
                id={`exit-close-reason-${tradeId}`}
                className={styles.select}
                value={closeReasonId}
                disabled={!writable}
                onChange={(e) => setCloseReasonId(e.target.value)}
              >
                <option value="">Select Close Reason…</option>
                {closeReasons.map((cr) => (
                  <option key={cr.id} value={cr.id}>
                    {cr.currentLabel}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {isMultiLeg && (
          <>
            {multiExitRows.map((row, idx) => {
              const rowId = `multi-exit-${tradeId}-${idx}`;
              return (
                <fieldset
                  key={row.legKey}
                  className={cockpitStyles.reflectionFieldset}
                  style={{ marginBottom: 12 }}
                >
                  <legend className={styles.label}>
                    {row.actionLabel} — {row.contractLabel} ({row.openQuantityDisplay} open)
                  </legend>
                  <div className={cockpitStyles.formGrid}>
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor={`${rowId}-qty`}>
                        Contracts
                      </label>
                      <input
                        id={`${rowId}-qty`}
                        className={styles.input}
                        type="text"
                        inputMode="decimal"
                        value={row.quantity}
                        disabled={!writable}
                        onChange={(e) => updateMultiExitRow(idx, { quantity: e.target.value })}
                      />
                    </div>
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor={`${rowId}-price`}>
                        Fill Price ($)
                      </label>
                      <input
                        id={`${rowId}-price`}
                        className={styles.input}
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={row.fillPrice}
                        disabled={!writable}
                        onChange={(e) => updateMultiExitRow(idx, { fillPrice: e.target.value })}
                      />
                    </div>
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor={`${rowId}-fee`}>
                        Fee ($)
                      </label>
                      <input
                        id={`${rowId}-fee`}
                        className={styles.input}
                        type="text"
                        inputMode="decimal"
                        value={row.fee}
                        disabled={!writable}
                        onChange={(e) => updateMultiExitRow(idx, { fee: e.target.value })}
                      />
                    </div>
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor={`${rowId}-intent`}>
                        Planned-Leg Intent
                      </label>
                      <select
                        id={`${rowId}-intent`}
                        className={styles.select}
                        value={row.plannedLegIntent}
                        disabled={!writable}
                        onChange={(e) =>
                          updateMultiExitRow(idx, {
                            plannedLegIntent: e.target.value as PlannedLegIntent,
                          })
                        }
                      >
                        <option value="PlannedLeg">Serves Planned Leg</option>
                        <option value="ExplicitlyUnplanned">Explicitly Unplanned</option>
                      </select>
                    </div>
                  </div>
                </fieldset>
              );
            })}
            <div className={styles.mono} style={{ marginBottom: 12 }} data-testid="exit-net-spread-preview">
              {multiNetPreview?.displayText ??
                `Balanced core open: ${matchedSpreadQuantityDisplay} spreads`}
            </div>
          </>
        )}

        {/* Against the Plan conformance box */}
        <div className={cockpitStyles.planCheckBox}>
          <div className={cockpitStyles.kvGroupTitle} style={{ marginBottom: 4 }}>
            Against the Plan
          </div>
          <p className={styles.muted} style={{ margin: '0 0 4px' }}>
            {isOption && conditions.length > 0
              ? `The Plan's exit: all ${openSharesDisplay} ${unitPlural} (${conditions
                  .map(
                    (c) =>
                      `${c.role} ${c.target} ${c.direction === 'AtOrBelow' ? '≤' : '≥'} ${toMoneyString(
                        ExactNumber.fromJSON(c.triggerPrice),
                      )}`,
                  )
                  .join(' OR ')}).`
              : `The Plan's exit: all ${openSharesDisplay} ${unitPlural} at Stop (${
                  stopPriceDisplay ?? '—'
                }) or Target (${targetPriceDisplay ?? '—'}).`}
          </p>
          {renderPlanCheckStatus()}
          {priorExitAction?.reason && (
            <p className={styles.muted} style={{ margin: '6px 0 0' }}>
              Your Review note ({priorExitAction.reviewDateShort}): &ldquo;{priorExitAction.reason}
              &rdquo;
            </p>
          )}
        </div>

        <PositionChangeReflectionFields
          radioName={`exit-reflection-${tradeId}`}
          idPrefix={`exit-pc-${tradeId}`}
          helperText="is preselected so fast exit capture works anytime — deferred reflections surface in your next Review."
          declinePlaceholder="e.g., Target fill executed as planned"
          disposition={disposition}
          decisionMode={decisionMode}
          primaryEmotion={primaryEmotion}
          decisionConfidence={decisionConfidence}
          note={note}
          declineReason={declineReason}
          onDispositionChange={setDisposition}
          onDecisionModeChange={setDecisionMode}
          onPrimaryEmotionChange={setPrimaryEmotion}
          onDecisionConfidenceChange={setDecisionConfidence}
          onNoteChange={setNote}
          onDeclineReasonChange={setDeclineReason}
        />

        <div className={styles.row}>
          <button type="submit" className={styles.btnPrimary} disabled={!writable || submitting}>
            {getSubmitLabel()}
          </button>
          <button type="button" className={styles.btnSecondary} onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
