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
import type { EntryDefinitionRecord, PlannedLegIntent } from '../../shared/domain-records';
import type { Clock } from '../../shared/clock';
import {
  buildValidatedOptionContractSpec,
  type OptionContractSpec,
  type OptionRight,
  type TradeInstrumentKind,
} from '../../shared/instrument';
import type { TradeWorkflows } from '../../trade-workflows/trade-workflows';
import styles from '../shell/AppShell.module.css';
import cockpitStyles from './Cockpit.module.css';
import {
  buildPositionChangeReflection,
  PositionChangeReflectionFields,
  type PositionChangeDisposition,
} from './PositionChangeReflectionFields';

interface FillRowDraft {
  readonly quantity: string;
  readonly fillPrice: string;
  readonly fee: string;
  readonly plannedLegIntent: PlannedLegIntent;
}

interface RecordEntryPanelProps {
  readonly tradeId: string;
  readonly symbol: string;
  readonly instrumentKind?: TradeInstrumentKind;
  readonly openingSide?: 'Buy' | 'Sell';
  readonly right?: OptionRight | null;
  readonly requiresContractSpec?: boolean;
  readonly expectedFactRevision: number;
  readonly defaultQuantity: string;
  readonly defaultPrice: string;
  readonly latestExecutionIso?: string | null;
  readonly journal: Journal;
  readonly workflows: TradeWorkflows;
  readonly clock: Clock;
  readonly writable: boolean;
  readonly onRecorded: () => void;
  readonly onConflict: () => void;
  readonly onCancel: () => void;
  readonly onDirtyChange: (dirty: boolean) => void;
}

export function RecordEntryPanel({
  tradeId,
  symbol,
  instrumentKind = 'Stock',
  openingSide = 'Buy',
  right = null,
  requiresContractSpec = false,
  expectedFactRevision,
  defaultQuantity,
  defaultPrice,
  latestExecutionIso = null,
  journal,
  workflows,
  clock,
  writable,
  onRecorded,
  onConflict,
  onCancel,
  onDirtyChange,
}: RecordEntryPanelProps) {
  const isOption = instrumentKind === 'Option';
  const [pcDef, setPcDef] = useState<EntryDefinitionRecord | null>(null);
  const initialDate = getExchangeDateForInstant(clock.now());
  const [executionDate, setExecutionDate] = useState<string>(initialDate);
  const [contractExpirationDate, setContractExpirationDate] = useState<string>('');
  const [contractStrike, setContractStrike] = useState<string>('');
  const [fills, setFills] = useState<readonly FillRowDraft[]>([
    {
      quantity: defaultQuantity,
      fillPrice: defaultPrice,
      fee: '0.00',
      plannedLegIntent: 'PlannedLeg',
    },
  ]);
  const [disposition, setDisposition] = useState<PositionChangeDisposition>('Defer');
  const [decisionMode, setDecisionMode] = useState<DecisionMode>('As Planned');
  const [primaryEmotion, setPrimaryEmotion] = useState<PrimaryEmotion>('Calm');
  const [decisionConfidence, setDecisionConfidence] = useState<string>('4');
  const [note, setNote] = useState('');
  const [declineReason, setDeclineReason] = useState('');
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
    const edited =
      fills.length > 1 ||
      fills[0]?.quantity !== defaultQuantity ||
      fills[0]?.fillPrice !== defaultPrice ||
      fills[0]?.fee !== '0.00' ||
      fills[0]?.plannedLegIntent !== 'PlannedLeg' ||
      contractExpirationDate.trim().length > 0 ||
      contractStrike.trim().length > 0 ||
      disposition !== 'Defer' ||
      note.trim().length > 0 ||
      declineReason.trim().length > 0;
    onDirtyChange(edited);
    return () => onDirtyChange(false);
  }, [
    fills,
    defaultQuantity,
    defaultPrice,
    contractExpirationDate,
    contractStrike,
    disposition,
    note,
    declineReason,
    onDirtyChange,
  ]);

  const updateFill = (idx: number, patch: Partial<FillRowDraft>) => {
    setFills((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const addFillRow = () => {
    setFills((prev) => [
      ...prev,
      { quantity: '', fillPrice: defaultPrice, fee: '0.00', plannedLegIntent: 'PlannedLeg' },
    ]);
  };

  const removeFillRow = (idx: number) => {
    setFills((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrors([]);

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

    let optionContractSpec: OptionContractSpec | undefined;
    if (isOption && requiresContractSpec) {
      if (!right) {
        setErrors(['Missing option right (Call/Put) on Strategy.']);
        return;
      }
      const contractRes = buildValidatedOptionContractSpec({
        underlyingSymbol: symbol,
        expirationDate: contractExpirationDate,
        strike: contractStrike,
        right,
        minExpirationDate: executionDate,
      });
      if (!contractRes.ok) {
        setErrors(contractRes.errors.map((err) => err.message));
        return;
      }
      optionContractSpec = contractRes.spec;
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
        executions: fills.map((row) => ({
          ...row,
          side: openingSide,
          ...(optionContractSpec ? { optionContract: optionContractSpec } : {}),
        })),
        reflection,
      });

      if (res.status === 'Recorded') {
        onRecorded();
        return;
      }
      if (res.status === 'Rejected') {
        setErrors(res.errors.map((err) => err.message));
        return;
      }
      if (res.status === 'Conflict') {
        onConflict();
        setErrors([`${res.message} Reloaded latest revision — please review and submit again.`]);
        return;
      }
      setErrors([`Write blocked: runtime is ${res.reason}.`]);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Unable to record entry.']);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className={styles.card} aria-labelledby="record-entry-heading">
      <div className={styles.spaceBetween} style={{ marginBottom: 12 }}>
        <h2 id="record-entry-heading" className={styles.cardTitle} style={{ margin: 0 }}>
          Record Opening Entry — {symbol}
          {isOption ? ` (${openingSide === 'Sell' ? 'Sell to open' : 'Buy to open'})` : ''}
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
            <label className={styles.label} htmlFor="entry-exec-date">
              Execution Date
            </label>
            <input
              id="entry-exec-date"
              className={styles.input}
              type="date"
              max={initialDate}
              value={executionDate}
              disabled={!writable}
              onChange={(e) => setExecutionDate(e.target.value)}
            />
          </div>
          {isOption && requiresContractSpec && (
            <>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="entry-option-expiration">
                  Contract Expiration Date
                </label>
                <input
                  id="entry-option-expiration"
                  className={styles.input}
                  type="date"
                  value={contractExpirationDate}
                  disabled={!writable}
                  onChange={(e) => setContractExpirationDate(e.target.value)}
                />
              </div>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="entry-option-strike">
                  Contract Strike ($)
                </label>
                <input
                  id="entry-option-strike"
                  className={styles.input}
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g., 100.00"
                  value={contractStrike}
                  disabled={!writable}
                  onChange={(e) => setContractStrike(e.target.value)}
                />
              </div>
            </>
          )}
        </div>
        {fills.map((row, idx) => (
          <div key={idx} className={cockpitStyles.formGrid} style={{ marginBottom: 10 }}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor={`fill-qty-${idx}`}>
                {isOption ? 'Contracts' : 'Shares'} {fills.length > 1 ? `#${idx + 1}` : ''}
              </label>
              <input
                id={`fill-qty-${idx}`}
                className={styles.input}
                type="text"
                inputMode="decimal"
                value={row.quantity}
                disabled={!writable}
                onChange={(e) => updateFill(idx, { quantity: e.target.value })}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor={`fill-price-${idx}`}>
                Fill Price ($)
              </label>
              <input
                id={`fill-price-${idx}`}
                className={styles.input}
                type="text"
                inputMode="decimal"
                value={row.fillPrice}
                disabled={!writable}
                onChange={(e) => updateFill(idx, { fillPrice: e.target.value })}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor={`fill-fee-${idx}`}>
                Fee ($)
              </label>
              <input
                id={`fill-fee-${idx}`}
                className={styles.input}
                type="text"
                inputMode="decimal"
                value={row.fee}
                disabled={!writable}
                onChange={(e) => updateFill(idx, { fee: e.target.value })}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor={`fill-intent-${idx}`}>
                Planned-Leg Intent
              </label>
              <select
                id={`fill-intent-${idx}`}
                className={styles.select}
                value={row.plannedLegIntent}
                disabled={!writable}
                onChange={(e) =>
                  updateFill(idx, { plannedLegIntent: e.target.value as PlannedLegIntent })
                }
              >
                <option value="PlannedLeg">Serves Planned Leg</option>
                <option value="ExplicitlyUnplanned">Explicitly Unplanned</option>
              </select>
            </div>

            {fills.length > 1 && (
              <div className={styles.field} style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => removeFillRow(idx)}
                >
                  Remove Fill
                </button>
              </div>
            )}
          </div>
        ))}

        <div style={{ marginBottom: 16 }}>
          <button
            type="button"
            className={styles.btnSecondary}
            disabled={!writable}
            onClick={addFillRow}
          >
            + Add Another Fill
          </button>
        </div>

        <PositionChangeReflectionFields
          radioName="reflection-disposition"
          idPrefix="pc"
          helperText="is preselected so market-hours capture stays fast — deferred reflections surface in your next after-close Daily Review."
          declinePlaceholder="e.g., Routine limit fill"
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

        <button type="submit" className={styles.btnPrimary} disabled={!writable || submitting}>
          {submitting ? 'Recording Entry…' : 'Save Opening Entry'}
        </button>
      </form>
    </section>
  );
}
