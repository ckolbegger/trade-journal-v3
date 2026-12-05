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
import type {
  PlanConditionRecord,
  PositionSide,
  TradeInstrumentKind,
} from '../../shared/instrument';
import { assessExitPlanConformance } from '../../trade-analysis/conditions';
import type { TradeWorkflows } from '../../trade-workflows/trade-workflows';
import styles from '../shell/AppShell.module.css';
import cockpitStyles from './Cockpit.module.css';
import {
  buildPositionChangeReflection,
  PositionChangeReflectionFields,
  type PositionChangeDisposition,
} from './PositionChangeReflectionFields';

export interface RecordExitPanelProps {
  readonly tradeId: string;
  readonly symbol: string;
  readonly instrumentKind?: TradeInstrumentKind;
  readonly positionSide?: PositionSide;
  readonly closingSide?: 'Buy' | 'Sell';
  readonly contractLabel?: string | null;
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

export function RecordExitPanel({
  tradeId,
  symbol,
  instrumentKind = 'Stock',
  positionSide = 'Long',
  closingSide = 'Sell',
  contractLabel = null,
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
    const edited =
      quantity !== openSharesDisplay ||
      fillPrice.trim().length > 0 ||
      fee !== '0.00' ||
      closeReasonId !== '' ||
      note.trim() !== initialNote.trim() ||
      declineReason.trim().length > 0;
    onDirtyChange(edited);
    return () => onDirtyChange(false);
  }, [quantity, openSharesDisplay, fillPrice, fee, closeReasonId, note, initialNote, declineReason, onDirtyChange]);

  const isOption = instrumentKind === 'Option';
  const unitPlural = isOption ? 'contracts' : 'shares';
  const {
    isClosingAll,
    matchesLine,
    followsPlan,
    messages: planCheckMessages,
  } = assessExitPlanConformance({
    instrumentKind,
    positionSide,
    closingSide,
    quantityRaw: quantity,
    fillPriceRaw: fillPrice,
    openShares,
    openSharesDisplay,
    stopPrice,
    targetPrice,
    conditions,
  });

  function renderPlanCheckStatus() {
    if (followsPlan && matchesLine) {
      return (
        <p style={{ margin: 0 }}>
          <strong className={cockpitStyles.up}>Follows the Plan:</strong> all{' '}
          {openSharesDisplay} {unitPlural}, at the {matchesLine}.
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
        executions: [
          {
            side: closingSide,
            quantity: quantity.trim(),
            fillPrice: fillPrice.trim(),
            fee: fee.trim() || '0.00',
            plannedLegIntent,
          },
        ],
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
          Record Exit — {contractLabel ?? symbol} ({openSharesDisplay} {unitPlural} open
          {isOption ? `, ${positionSide === 'Short' ? 'Buy to close' : 'Sell to close'}` : ''})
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
