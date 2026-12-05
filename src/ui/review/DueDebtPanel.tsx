import type { DailyReviewDebtItem } from '../../daily-review/daily-review';
import {
  DECISION_MODE_OPTIONS,
  PRIMARY_EMOTION_OPTIONS,
  type DecisionMode,
  type PrimaryEmotion,
} from '../../journal/journal';
import styles from '../shell/AppShell.module.css';
import drStyles from './DailyReview.module.css';
import mkStyles from './ReviewMarks.module.css';
import type { DebtFormState } from './review-helpers';

export interface DueDebtPanelProps {
  readonly items: readonly DailyReviewDebtItem[];
  readonly writable: boolean;
  readonly saving: boolean;
  readonly getDebtForm: (debtId: string) => DebtFormState;
  readonly updateDebtForm: (debtId: string, patch: Partial<DebtFormState>) => void;
  readonly onResolveDebt: (item: DailyReviewDebtItem, mode: 'Complete' | 'Decline') => Promise<void>;
}

export function DueDebtPanel({
  items,
  writable,
  saving,
  getDebtForm,
  updateDebtForm,
  onResolveDebt,
}: DueDebtPanelProps) {
  if (items.length === 0) return null;

  return (
    <section aria-label="Due reflections">
      <h2 className={drStyles.grpTitle}>
        Due Reflections ({items.length}) — Required Before Review Completes
      </h2>
      {items.map((item) => {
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
                      void onResolveDebt(item, 'Complete');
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
                      void onResolveDebt(item, 'Decline');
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
  );
}
