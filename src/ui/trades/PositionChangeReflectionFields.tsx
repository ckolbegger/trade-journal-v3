import {
  DECISION_MODE_OPTIONS,
  PRIMARY_EMOTION_OPTIONS,
  type DecisionMode,
  type PrimaryEmotion,
} from '../../journal/journal';
import type { EntryDefinitionRecord } from '../../shared/domain-records';
import type { PositionChangeReflectionDisposition } from '../../trade-workflows/trade-workflows';
import styles from '../shell/AppShell.module.css';
import cockpitStyles from './Cockpit.module.css';

export type PositionChangeDisposition = 'Defer' | 'Complete' | 'Decline';

export function buildPositionChangeReflection(input: {
  readonly disposition: PositionChangeDisposition;
  readonly pcDef: EntryDefinitionRecord | null;
  readonly decisionMode: DecisionMode;
  readonly primaryEmotion: PrimaryEmotion;
  readonly decisionConfidence: string;
  readonly note: string;
  readonly declineReason: string;
}):
  | { readonly ok: true; readonly reflection: PositionChangeReflectionDisposition }
  | { readonly ok: false; readonly message: string } {
  if (input.disposition === 'Defer') {
    return { ok: true, reflection: { kind: 'Defer' } };
  }
  if (input.disposition === 'Decline') {
    return {
      ok: true,
      reflection: { kind: 'Decline', reason: input.declineReason },
    };
  }
  if (!input.pcDef) {
    return {
      ok: false,
      message: 'Position Change Reflection definition is unavailable.',
    };
  }
  return {
    ok: true,
    reflection: {
      kind: 'Complete',
      definitionId: input.pcDef.id,
      definitionRevision: input.pcDef.revision,
      decisionMode: input.decisionMode,
      primaryEmotion: input.primaryEmotion,
      decisionConfidence: Number(input.decisionConfidence),
      note: input.note,
    },
  };
}

interface PositionChangeReflectionFieldsProps {
  readonly radioName: string;
  readonly idPrefix: string;
  readonly helperText: string;
  readonly declinePlaceholder: string;
  readonly disposition: PositionChangeDisposition;
  readonly decisionMode: DecisionMode;
  readonly primaryEmotion: PrimaryEmotion;
  readonly decisionConfidence: string;
  readonly note: string;
  readonly declineReason: string;
  readonly onDispositionChange: (value: PositionChangeDisposition) => void;
  readonly onDecisionModeChange: (value: DecisionMode) => void;
  readonly onPrimaryEmotionChange: (value: PrimaryEmotion) => void;
  readonly onDecisionConfidenceChange: (value: string) => void;
  readonly onNoteChange: (value: string) => void;
  readonly onDeclineReasonChange: (value: string) => void;
}

export function PositionChangeReflectionFields({
  radioName,
  idPrefix,
  helperText,
  declinePlaceholder,
  disposition,
  decisionMode,
  primaryEmotion,
  decisionConfidence,
  note,
  declineReason,
  onDispositionChange,
  onDecisionModeChange,
  onPrimaryEmotionChange,
  onDecisionConfidenceChange,
  onNoteChange,
  onDeclineReasonChange,
}: PositionChangeReflectionFieldsProps) {
  return (
    <fieldset className={cockpitStyles.reflectionFieldset}>
      <legend className={styles.label}>Position Change Reflection</legend>
      <p className={`${styles.muted} ${cockpitStyles.reflectionHint}`}>
        <strong>Defer</strong> {helperText}
      </p>

      <div className={`${styles.row} ${cockpitStyles.reflectionRadios}`}>
        <label className={`${styles.row} ${cockpitStyles.reflectionRadioLabel}`}>
          <input
            type="radio"
            name={radioName}
            value="Defer"
            checked={disposition === 'Defer'}
            onChange={() => onDispositionChange('Defer')}
          />
          Defer (due in next Review)
        </label>
        <label className={`${styles.row} ${cockpitStyles.reflectionRadioLabel}`}>
          <input
            type="radio"
            name={radioName}
            value="Complete"
            checked={disposition === 'Complete'}
            onChange={() => onDispositionChange('Complete')}
          />
          Complete now
        </label>
        <label className={`${styles.row} ${cockpitStyles.reflectionRadioLabel}`}>
          <input
            type="radio"
            name={radioName}
            value="Decline"
            checked={disposition === 'Decline'}
            onChange={() => onDispositionChange('Decline')}
          />
          Decline
        </label>
      </div>

      {disposition === 'Complete' && (
        <div className={cockpitStyles.formGrid}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor={`${idPrefix}-mode`}>
              Decision mode
            </label>
            <select
              id={`${idPrefix}-mode`}
              className={styles.select}
              value={decisionMode}
              onChange={(e) => onDecisionModeChange(e.target.value as DecisionMode)}
            >
              {DECISION_MODE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor={`${idPrefix}-emotion`}>
              Primary emotion
            </label>
            <select
              id={`${idPrefix}-emotion`}
              className={styles.select}
              value={primaryEmotion}
              onChange={(e) => onPrimaryEmotionChange(e.target.value as PrimaryEmotion)}
            >
              {PRIMARY_EMOTION_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor={`${idPrefix}-confidence`}>
              Decision confidence (1–5)
            </label>
            <select
              id={`${idPrefix}-confidence`}
              className={styles.select}
              value={decisionConfidence}
              onChange={(e) => onDecisionConfidenceChange(e.target.value)}
            >
              <option value="1">1 — Low</option>
              <option value="2">2</option>
              <option value="3">3 — Moderate</option>
              <option value="4">4</option>
              <option value="5">5 — High</option>
            </select>
          </div>

          <div className={`${styles.field} ${cockpitStyles.fullSpanField}`}>
            <label className={styles.label} htmlFor={`${idPrefix}-note`}>
              Note (Optional)
            </label>
            <textarea
              id={`${idPrefix}-note`}
              className={cockpitStyles.textarea}
              value={note}
              onChange={(e) => onNoteChange(e.target.value)}
            />
          </div>
        </div>
      )}

      {disposition === 'Decline' && (
        <div className={styles.field}>
          <label className={styles.label} htmlFor={`${idPrefix}-decline`}>
            Reason for declining (Optional)
          </label>
          <input
            id={`${idPrefix}-decline`}
            className={styles.input}
            type="text"
            value={declineReason}
            onChange={(e) => onDeclineReasonChange(e.target.value)}
            placeholder={declinePlaceholder}
          />
        </div>
      )}
    </fieldset>
  );
}
