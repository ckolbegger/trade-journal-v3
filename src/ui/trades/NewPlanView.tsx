import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { ReferenceCatalog } from '../../catalog/reference-catalog';
import {
  PLAN_REFLECTION_TYPE_ID,
  PRIMARY_EMOTION_OPTIONS,
  type Journal,
  type PrimaryEmotion,
} from '../../journal/journal';
import type {
  AccountRecord,
  EntryDefinitionRecord,
  InstitutionRecord,
  StrategyRecord,
} from '../../shared/domain-records';
import type { Clock } from '../../shared/clock';
import {
  ExactNumber,
  toMoneyString,
} from '../../shared/exact-number';
import {
  buildValidatedOptionContractSpec,
  getStrategyShapeMeta,
  type ExerciseIntent,
} from '../../shared/instrument';
import {
  assessTradePlan,
  previewVerticalSpreadWidthDisplay,
} from '../../trade-analysis/assess-plan';
import type { TradeWorkflows } from '../../trade-workflows/trade-workflows';
import styles from '../shell/AppShell.module.css';
import { useActivationGatedLoad, useMountedLatestSeq } from '../useActivationGatedLoad';
import cockpitStyles from './Cockpit.module.css';

interface NewPlanViewProps {
  readonly accountRefreshKey: number;
  readonly isActive?: boolean;
  readonly catalog: ReferenceCatalog;
  readonly journal: Journal;
  readonly workflows: TradeWorkflows;
  readonly clock: Clock;
  readonly writable: boolean;
  readonly onPlanConfirmed: (tradeId: string) => void;
  readonly onGoToAccounts: () => void;
  readonly onDirtyChange: (dirty: boolean) => void;
}

export function NewPlanView({
  accountRefreshKey,
  isActive = true,
  catalog,
  journal,
  workflows,
  clock,
  writable,
  onPlanConfirmed,
  onGoToAccounts,
  onDirtyChange,
}: NewPlanViewProps) {
  const [accounts, setAccounts] = useState<readonly AccountRecord[]>([]);
  const [institutions, setInstitutions] = useState<readonly InstitutionRecord[]>([]);
  const [strategies, setStrategies] = useState<readonly StrategyRecord[]>([]);
  const [planDef, setPlanDef] = useState<EntryDefinitionRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [accountId, setAccountId] = useState('');
  const [strategyId, setStrategyId] = useState('');
  const [symbol, setSymbol] = useState('');
  const [quantity, setQuantity] = useState('');
  const [intendedEntryPrice, setIntendedEntryPrice] = useState('');
  const [stopPrice, setStopPrice] = useState('');
  const [targetPrice, setTargetPrice] = useState('');
  const [expirationDate, setExpirationDate] = useState('');
  const [strike, setStrike] = useState('');
  const [lowerStrike, setLowerStrike] = useState('');
  const [higherStrike, setHigherStrike] = useState('');
  const [exerciseIntent, setExerciseIntent] = useState<ExerciseIntent>('NotAuthorizedInAdvance');
  const [optionStopPrice, setOptionStopPrice] = useState('');
  const [spreadStopPrice, setSpreadStopPrice] = useState('');
  const [underlyingStopPrice, setUnderlyingStopPrice] = useState('');
  const [underlyingStopLossDollars, setUnderlyingStopLossDollars] = useState('');
  const [optionTargetPrice, setOptionTargetPrice] = useState('');
  const [spreadTargetPrice, setSpreadTargetPrice] = useState('');
  const [underlyingTargetPrice, setUnderlyingTargetPrice] = useState('');
  const [underlyingTargetRewardDollars, setUnderlyingTargetRewardDollars] = useState('');
  const [thesis, setThesis] = useState('');
  const [invalidation, setInvalidation] = useState('');
  const [conviction, setConviction] = useState<string>('');
  const [primaryEmotion, setPrimaryEmotion] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<readonly string[]>([]);

  const { nextSeq, isCurrent } = useMountedLatestSeq();

  useActivationGatedLoad(isActive, [catalog, journal, accountRefreshKey], () => {
    const seq = nextSeq();
    void (async () => {
      try {
        const [instRes, acctRes, stratRes, defRes] = await Promise.all([
          catalog.query({ family: 'Institution', includeInactive: false }),
          catalog.query({ family: 'Account', includeInactive: false }),
          catalog.query({ family: 'Strategy', includeInactive: false }),
          journal.getDefinitions(),
        ]);
        if (!isCurrent(seq)) return;
        if (instRes.family === 'Institution') setInstitutions(instRes.items);
        if (acctRes.family === 'Account') {
          setAccounts(acctRes.items);
          setAccountId((prevId) =>
            acctRes.items.some((a) => a.id === prevId) ? prevId : (acctRes.items[0]?.id ?? ''),
          );
        }
        if (stratRes.family === 'Strategy') {
          setStrategies(stratRes.items);
          const defaultStrat =
            stratRes.items.find((s) => s.productKey === 'long-stock') ?? stratRes.items[0];
          setStrategyId((prevId) => prevId || defaultStrat?.id || '');
        }
        const def = defRes.definitions.find((d) => d.entryTypeId === PLAN_REFLECTION_TYPE_ID) ?? null;
        setPlanDef(def);
        setLoadError(null);
      } catch (err) {
        if (isCurrent(seq)) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load trade planning form.');
        }
      } finally {
        if (isCurrent(seq)) setLoading(false);
      }
    })();
  });

  const selectedStrategy = useMemo(
    () => strategies.find((s) => s.id === strategyId) ?? null,
    [strategies, strategyId],
  );
  const strategyMeta = useMemo(
    () => getStrategyShapeMeta(selectedStrategy),
    [selectedStrategy],
  );
  const isOption = strategyMeta.instrumentKind === 'Option';
  const isMultiLeg = strategyMeta.isMultiLeg;
  const isCredit = strategyMeta.structureCashflow === 'Credit';
  const isShortOption = isOption && !isMultiLeg && strategyMeta.positionSide === 'Short';
  const lowerRole = selectedStrategy?.shape.roles[0];
  const higherRole = selectedStrategy?.shape.roles[1];

  const quantityFieldLabel = isMultiLeg ? 'Spreads' : isOption ? 'Contracts' : 'Shares';
  let entryFieldLabel = 'Intended Entry ($)';
  if (isMultiLeg) {
    entryFieldLabel = isCredit ? 'Intended Net Credit ($)' : 'Intended Net Debit ($)';
  } else if (isShortOption) {
    entryFieldLabel = 'Intended Credit ($)';
  }

  const handleStrategyChange = (nextStrategyId: string) => {
    if (nextStrategyId === strategyId) return;
    setStrategyId(nextStrategyId);
    const nextStrat = strategies.find((s) => s.id === nextStrategyId) ?? null;
    const nextMeta = getStrategyShapeMeta(nextStrat);
    if (nextStrat?.productKey !== selectedStrategy?.productKey) {
      setExpirationDate('');
      setStrike('');
      setLowerStrike('');
      setHigherStrike('');
      setExerciseIntent('NotAuthorizedInAdvance');
      setOptionStopPrice('');
      setSpreadStopPrice('');
      setUnderlyingStopPrice('');
      setUnderlyingStopLossDollars('');
      setOptionTargetPrice('');
      setSpreadTargetPrice('');
      setUnderlyingTargetPrice('');
      setUnderlyingTargetRewardDollars('');
    }
    if (nextMeta.instrumentKind === 'Option') {
      setStopPrice('');
      setTargetPrice('');
    }
  };

  useEffect(() => {
    const dirty =
      symbol.trim().length > 0 ||
      quantity.trim().length > 0 ||
      intendedEntryPrice.trim().length > 0 ||
      (!isOption && (stopPrice.trim().length > 0 || targetPrice.trim().length > 0)) ||
      (isOption &&
        (exerciseIntent !== 'NotAuthorizedInAdvance' ||
          expirationDate.trim().length > 0 ||
          strike.trim().length > 0 ||
          lowerStrike.trim().length > 0 ||
          higherStrike.trim().length > 0 ||
          optionStopPrice.trim().length > 0 ||
          spreadStopPrice.trim().length > 0 ||
          underlyingStopPrice.trim().length > 0 ||
          underlyingStopLossDollars.trim().length > 0 ||
          optionTargetPrice.trim().length > 0 ||
          spreadTargetPrice.trim().length > 0 ||
          underlyingTargetPrice.trim().length > 0 ||
          underlyingTargetRewardDollars.trim().length > 0)) ||
      thesis.trim().length > 0 ||
      invalidation.trim().length > 0;
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [
    isOption,
    exerciseIntent,
    symbol,
    quantity,
    intendedEntryPrice,
    stopPrice,
    targetPrice,
    expirationDate,
    strike,
    lowerStrike,
    higherStrike,
    optionStopPrice,
    spreadStopPrice,
    underlyingStopPrice,
    underlyingStopLossDollars,
    optionTargetPrice,
    spreadTargetPrice,
    underlyingTargetPrice,
    underlyingTargetRewardDollars,
    thesis,
    invalidation,
    onDirtyChange,
  ]);

  const instMap = useMemo(
    () => new Map(institutions.map((i) => [i.id, i.currentLabel])),
    [institutions],
  );

  const occPreview = useMemo(() => {
    if (!isOption || isMultiLeg || !strategyMeta.right) return null;
    const res = buildValidatedOptionContractSpec({
      underlyingSymbol: symbol,
      expirationDate,
      strike,
      right: strategyMeta.right,
    });
    return res.ok ? res.spec.occKey : null;
  }, [isOption, isMultiLeg, strategyMeta.right, symbol, expirationDate, strike]);

  const spreadPreview = useMemo(() => {
    if (!isOption || !isMultiLeg || !strategyMeta.right) return null;
    const lowRes = buildValidatedOptionContractSpec({
      underlyingSymbol: symbol,
      expirationDate,
      strike: lowerStrike,
      right: strategyMeta.right,
    });
    const highRes = buildValidatedOptionContractSpec({
      underlyingSymbol: symbol,
      expirationDate,
      strike: higherStrike,
      right: strategyMeta.right,
    });
    const widthDisplay = previewVerticalSpreadWidthDisplay(lowerStrike, higherStrike);
    return {
      lowerOcc: lowRes.ok ? lowRes.spec.occKey : null,
      higherOcc: highRes.ok ? highRes.spec.occKey : null,
      widthDisplay,
    };
  }, [isOption, isMultiLeg, strategyMeta.right, symbol, expirationDate, lowerStrike, higherStrike]);

  const planTermsInput = useMemo(
    () => ({
      symbol,
      quantity,
      intendedEntryPrice,
      ...(isOption
        ? {
            expirationDate,
            ...(isMultiLeg
              ? {
                  lowerStrike,
                  higherStrike,
                  spreadStopPrice,
                  spreadTargetPrice,
                }
              : {
                  strike,
                  exerciseIntent: isShortOption ? undefined : exerciseIntent,
                  optionStopPrice,
                  optionTargetPrice,
                }),
            underlyingStopPrice,
            underlyingStopLossDollars,
            underlyingTargetPrice,
            underlyingTargetRewardDollars,
          }
        : {
            stopPrice,
            targetPrice,
          }),
    }),
    [
      isOption,
      isMultiLeg,
      isShortOption,
      symbol,
      quantity,
      intendedEntryPrice,
      stopPrice,
      targetPrice,
      expirationDate,
      strike,
      lowerStrike,
      higherStrike,
      exerciseIntent,
      optionStopPrice,
      spreadStopPrice,
      underlyingStopPrice,
      underlyingStopLossDollars,
      optionTargetPrice,
      spreadTargetPrice,
      underlyingTargetPrice,
      underlyingTargetRewardDollars,
    ],
  );

  // Live exact Plan Baseline preview powered directly by TradeAnalysis.assessTradePlan
  const liveAssessment = useMemo(() => {
    const hasAnyInput =
      symbol ||
      quantity ||
      intendedEntryPrice ||
      stopPrice ||
      targetPrice ||
      (isOption &&
        (expirationDate.trim() ||
          strike.trim() ||
          lowerStrike.trim() ||
          higherStrike.trim() ||
          underlyingStopLossDollars.trim() ||
          underlyingTargetRewardDollars.trim())) ||
      optionStopPrice ||
      spreadStopPrice ||
      underlyingStopPrice ||
      optionTargetPrice ||
      spreadTargetPrice ||
      underlyingTargetPrice;
    if (!hasAnyInput) {
      return null;
    }
    return assessTradePlan({
      strategyProductKey: selectedStrategy?.productKey,
      strategyRoles: selectedStrategy?.shape.roles,
      ...planTermsInput,
    });
  }, [
    selectedStrategy,
    planTermsInput,
    isOption,
    symbol,
    quantity,
    intendedEntryPrice,
    stopPrice,
    targetPrice,
    expirationDate,
    strike,
    lowerStrike,
    higherStrike,
    optionStopPrice,
    spreadStopPrice,
    underlyingStopPrice,
    underlyingStopLossDollars,
    optionTargetPrice,
    spreadTargetPrice,
    underlyingTargetPrice,
    underlyingTargetRewardDollars,
  ]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!planDef) {
      setErrors(['Plan Reflection definition is unavailable. Reload the app and try again.']);
      return;
    }
    setErrors([]);
    setSubmitting(true);
    try {
      const res = await workflows.confirmPlan({
        accountId,
        strategyId,
        ...planTermsInput,
        economicTime: clock.nowIso(),
        planReflection: {
          definitionId: planDef.id,
          definitionRevision: planDef.revision,
          thesis,
          invalidation,
          conviction: conviction ? Number(conviction) : undefined,
          primaryEmotion: primaryEmotion ? (primaryEmotion as PrimaryEmotion) : undefined,
        },
      });
      if (res.status === 'Confirmed') {
        setSymbol('');
        setQuantity('');
        setIntendedEntryPrice('');
        setStopPrice('');
        setTargetPrice('');
        setExpirationDate('');
        setStrike('');
        setLowerStrike('');
        setHigherStrike('');
        setExerciseIntent('NotAuthorizedInAdvance');
        setOptionStopPrice('');
        setSpreadStopPrice('');
        setUnderlyingStopPrice('');
        setUnderlyingStopLossDollars('');
        setOptionTargetPrice('');
        setSpreadTargetPrice('');
        setUnderlyingTargetPrice('');
        setUnderlyingTargetRewardDollars('');
        setThesis('');
        setInvalidation('');
        setConviction('');
        setPrimaryEmotion('');
        onPlanConfirmed(res.postCommit.trade.id);
        return;
      }
      if (res.status === 'Rejected') {
        setErrors(res.errors.map((err) => err.message));
        return;
      }
      setErrors([`Write blocked: runtime is ${res.reason}.`]);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Unable to confirm plan.']);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <section className={styles.card} aria-busy="true">
        Loading trade planning form…
      </section>
    );
  }

  if (loadError) {
    return (
      <section className={styles.card}>
        <div className={styles.alertError} role="alert">
          {loadError}
        </div>
      </section>
    );
  }

  if (accounts.length === 0) {
    return (
      <section className={styles.card} aria-labelledby="new-plan-needs-account">
        <h1 id="new-plan-needs-account" className={styles.cardTitle}>
          Add an Account Before Planning a Trade
        </h1>
        <p className={styles.muted}>
          Your Workspace does not have an active brokerage Account yet. Create an Institution and
          Account first so your Plan is anchored to a real account.
        </p>
        <button type="button" className={styles.btnPrimary} onClick={onGoToAccounts}>
          Go to Accounts
        </button>
      </section>
    );
  }

  return (
    <section aria-labelledby="new-plan-heading">
      <div className={styles.spaceBetween} style={{ marginBottom: 16 }}>
        <div>
          <h1 id="new-plan-heading" style={{ margin: 0, fontSize: '1.45rem' }}>
            New Trade Plan
          </h1>
          <p className={styles.muted} style={{ margin: '4px 0 0' }}>
            Freeze your planned terms, 1R baseline, Thesis, and Invalidation before putting capital
            at risk.
          </p>
        </div>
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
        <div className={styles.card}>
          <h2 className={styles.cardTitle}>Plan Terms</h2>
          <div className={cockpitStyles.formGrid}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="plan-account">
                Account
              </label>
              <select
                id="plan-account"
                className={styles.select}
                value={accountId}
                disabled={!writable}
                onChange={(e) => setAccountId(e.target.value)}
              >
                {accounts.map((acct) => (
                  <option key={acct.id} value={acct.id}>
                    {instMap.get(acct.institutionId) ?? 'Institution'} — {acct.currentLabel}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor="plan-strategy">
                Strategy
              </label>
              <select
                id="plan-strategy"
                className={styles.select}
                value={strategyId}
                disabled={!writable}
                onChange={(e) => handleStrategyChange(e.target.value)}
              >
                {strategies.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.currentLabel}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor="plan-symbol">
                {isOption ? 'Underlying Symbol' : 'Symbol'}
              </label>
              <input
                id="plan-symbol"
                className={styles.input}
                type="text"
                placeholder={isOption ? 'e.g., BREN' : 'e.g., AAPL'}
                value={symbol}
                disabled={!writable}
                onChange={(e) => setSymbol(e.target.value)}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor="plan-quantity">
                {quantityFieldLabel}
              </label>
              <input
                id="plan-quantity"
                className={styles.input}
                type="text"
                inputMode="decimal"
                placeholder={isOption ? '4' : '100'}
                value={quantity}
                disabled={!writable}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor="plan-entry">
                {entryFieldLabel}
              </label>
              <input
                id="plan-entry"
                className={styles.input}
                type="text"
                inputMode="decimal"
                placeholder={isOption ? '3.40' : '185.50'}
                value={intendedEntryPrice}
                disabled={!writable}
                onChange={(e) => setIntendedEntryPrice(e.target.value)}
              />
            </div>

            {!isOption && (
              <>
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="plan-stop">
                    Stop Price ($)
                  </label>
                  <input
                    id="plan-stop"
                    className={styles.input}
                    type="text"
                    inputMode="decimal"
                    placeholder="178.00"
                    value={stopPrice}
                    disabled={!writable}
                    onChange={(e) => setStopPrice(e.target.value)}
                  />
                </div>

                <div className={styles.field}>
                  <label className={styles.label} htmlFor="plan-target">
                    Target Price ($)
                  </label>
                  <input
                    id="plan-target"
                    className={styles.input}
                    type="text"
                    inputMode="decimal"
                    placeholder="208.00"
                    value={targetPrice}
                    disabled={!writable}
                    onChange={(e) => setTargetPrice(e.target.value)}
                  />
                </div>
              </>
            )}
          </div>

          {isOption && (
            <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
              <div className={styles.label} style={{ marginBottom: 10 }}>
                {isMultiLeg ? 'Spread Contract Specification' : 'Contract Specification'}
              </div>

              <div className={cockpitStyles.formGrid}>
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="plan-expiration-date">
                    Expiration Date
                  </label>
                  <input
                    id="plan-expiration-date"
                    className={styles.input}
                    type="date"
                    value={expirationDate}
                    disabled={!writable}
                    onChange={(e) => setExpirationDate(e.target.value)}
                  />
                </div>

                {isMultiLeg ? (
                  <>
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor="plan-lower-strike">
                        Lower Strike ($)
                        {lowerRole ? ` — ${lowerRole.side} ${lowerRole.instrument}` : ''}
                      </label>
                      <input
                        id="plan-lower-strike"
                        className={styles.input}
                        type="text"
                        inputMode="decimal"
                        placeholder="100.00"
                        value={lowerStrike}
                        disabled={!writable}
                        onChange={(e) => setLowerStrike(e.target.value)}
                      />
                    </div>
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor="plan-higher-strike">
                        Higher Strike ($)
                        {higherRole ? ` — ${higherRole.side} ${higherRole.instrument}` : ''}
                      </label>
                      <input
                        id="plan-higher-strike"
                        className={styles.input}
                        type="text"
                        inputMode="decimal"
                        placeholder="110.00"
                        value={higherStrike}
                        disabled={!writable}
                        onChange={(e) => setHigherStrike(e.target.value)}
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor="plan-strike">
                        Strike ($)
                      </label>
                      <input
                        id="plan-strike"
                        className={styles.input}
                        type="text"
                        inputMode="decimal"
                        placeholder="100.00"
                        value={strike}
                        disabled={!writable}
                        onChange={(e) => setStrike(e.target.value)}
                      />
                    </div>

                    {!isShortOption && (
                      <div className={styles.field}>
                        <label className={styles.label} htmlFor="plan-exercise-intent">
                          Exercise Intent
                        </label>
                        <select
                          id="plan-exercise-intent"
                          className={styles.select}
                          value={exerciseIntent}
                          disabled={!writable}
                          onChange={(e) => setExerciseIntent(e.target.value as ExerciseIntent)}
                        >
                          <option value="NotAuthorizedInAdvance">
                            Not authorized in advance (close/expire only)
                          </option>
                          <option value="Authorized">
                            Authorized (may exercise if ITM)
                          </option>
                        </select>
                      </div>
                    )}
                  </>
                )}
              </div>

              {occPreview && (
                <div className={styles.muted} style={{ marginTop: 8 }}>
                  OCC Contract: <span className={styles.mono}>{occPreview}</span> (100x multiplier)
                </div>
              )}

              {isMultiLeg && spreadPreview && (spreadPreview.lowerOcc || spreadPreview.higherOcc) && (
                <div className={styles.muted} style={{ marginTop: 8 }}>
                  {spreadPreview.lowerOcc && (
                    <div>
                      Lower leg: <span className={styles.mono}>{spreadPreview.lowerOcc}</span>
                    </div>
                  )}
                  {spreadPreview.higherOcc && (
                    <div>
                      Higher leg: <span className={styles.mono}>{spreadPreview.higherOcc}</span>
                    </div>
                  )}
                  {spreadPreview.widthDisplay && (
                    <div>{`Spread Width: ${spreadPreview.widthDisplay} (100x multiplier)`}</div>
                  )}
                </div>
              )}

              <div
                style={{
                  marginTop: 14,
                  paddingTop: 14,
                  borderTop: '1px solid var(--line)',
                }}
              >
                <div className={styles.label} style={{ marginBottom: 8 }}>
                  Exit Conditions (Any triggered condition signals exit — dual OR)
                </div>
                <div className={cockpitStyles.formGrid}>
                  <div className={styles.field}>
                    <label
                      className={styles.label}
                      htmlFor={isMultiLeg ? 'plan-spread-stop' : 'plan-option-stop'}
                    >
                      {isMultiLeg ? 'Spread Stop ($)' : 'Option Stop ($)'}
                    </label>
                    <input
                      id={isMultiLeg ? 'plan-spread-stop' : 'plan-option-stop'}
                      className={styles.input}
                      type="text"
                      inputMode="decimal"
                      placeholder={isMultiLeg || isShortOption ? '6.20' : '2.00'}
                      value={isMultiLeg ? spreadStopPrice : optionStopPrice}
                      disabled={!writable}
                      onChange={(e) =>
                        isMultiLeg
                          ? setSpreadStopPrice(e.target.value)
                          : setOptionStopPrice(e.target.value)
                      }
                    />
                  </div>
                  <div className={styles.field}>
                    <label className={styles.label} htmlFor="plan-underlying-stop">
                      Underlying Stop ($)
                    </label>
                    <input
                      id="plan-underlying-stop"
                      className={styles.input}
                      type="text"
                      inputMode="decimal"
                      placeholder="95.00"
                      value={underlyingStopPrice}
                      disabled={!writable}
                      onChange={(e) => setUnderlyingStopPrice(e.target.value)}
                    />
                  </div>
                  <div className={styles.field}>
                    <label className={styles.label} htmlFor="plan-underlying-stop-loss">
                      Underlying Stop Frozen Loss ($) (Optional)
                    </label>
                    <input
                      id="plan-underlying-stop-loss"
                      className={styles.input}
                      type="text"
                      inputMode="decimal"
                      placeholder="Auto (intrinsic)"
                      value={underlyingStopLossDollars}
                      disabled={!writable}
                      onChange={(e) => setUnderlyingStopLossDollars(e.target.value)}
                    />
                  </div>

                  <div className={styles.field}>
                    <label
                      className={styles.label}
                      htmlFor={isMultiLeg ? 'plan-spread-target' : 'plan-option-target'}
                    >
                      {isMultiLeg ? 'Spread Target ($)' : 'Option Target ($)'}
                    </label>
                    <input
                      id={isMultiLeg ? 'plan-spread-target' : 'plan-option-target'}
                      className={styles.input}
                      type="text"
                      inputMode="decimal"
                      placeholder={isMultiLeg || isShortOption ? '1.20' : '7.50'}
                      value={isMultiLeg ? spreadTargetPrice : optionTargetPrice}
                      disabled={!writable}
                      onChange={(e) =>
                        isMultiLeg
                          ? setSpreadTargetPrice(e.target.value)
                          : setOptionTargetPrice(e.target.value)
                      }
                    />
                  </div>
                  <div className={styles.field}>
                    <label className={styles.label} htmlFor="plan-underlying-target">
                      Underlying Target ($)
                    </label>
                    <input
                      id="plan-underlying-target"
                      className={styles.input}
                      type="text"
                      inputMode="decimal"
                      placeholder="112.00"
                      value={underlyingTargetPrice}
                      disabled={!writable}
                      onChange={(e) => setUnderlyingTargetPrice(e.target.value)}
                    />
                  </div>
                  <div className={styles.field}>
                    <label className={styles.label} htmlFor="plan-underlying-target-reward">
                      Underlying Target Reward ($) (Optional)
                    </label>
                    <input
                      id="plan-underlying-target-reward"
                      className={styles.input}
                      type="text"
                      inputMode="decimal"
                      placeholder="Auto (intrinsic)"
                      value={underlyingTargetRewardDollars}
                      disabled={!writable}
                      onChange={(e) => setUnderlyingTargetRewardDollars(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className={cockpitStyles.metricGrid} style={{ marginTop: 14, marginBottom: 0 }}>
            <div className={cockpitStyles.metricBox}>
              <div className={cockpitStyles.metricLabel}>1R (Original Planned Risk)</div>
              <div className={cockpitStyles.metricValue} data-testid="preview-1r">
                {liveAssessment?.status === 'Accepted'
                  ? liveAssessment.baseline.originalPlannedRiskDisplay
                  : '—'}
              </div>
            </div>
            <div className={cockpitStyles.metricBox}>
              <div className={cockpitStyles.metricLabel}>Original Planned Reward</div>
              <div className={cockpitStyles.metricValue} data-testid="preview-reward">
                {liveAssessment?.status === 'Accepted'
                  ? liveAssessment.baseline.originalPlannedRewardDisplay
                  : '—'}
              </div>
            </div>
            <div className={cockpitStyles.metricBox}>
              <div className={cockpitStyles.metricLabel}>Planned Reward : Risk</div>
              <div className={cockpitStyles.metricValue} data-testid="preview-rr">
                {liveAssessment?.status === 'Accepted'
                  ? liveAssessment.baseline.plannedRewardToRiskDisplay
                  : '—'}
              </div>
            </div>
          </div>
          {isOption && liveAssessment?.status === 'Accepted' && (
            <div className={styles.row} style={{ marginTop: 10 }}>
              {liveAssessment.conditions.map((cond) => (
                <span key={cond.id} className={styles.pill}>
                  {cond.role} ({cond.target}):{' '}
                  {cond.direction === 'AtOrBelow' ? '≤' : '≥'}{' '}
                  {toMoneyString(ExactNumber.fromJSON(cond.triggerPrice))}
                  {cond.frozenLossDollars
                    ? ` (-${toMoneyString(ExactNumber.fromJSON(cond.frozenLossDollars))})`
                    : ''}
                  {cond.frozenRewardDollars
                    ? ` (+${toMoneyString(ExactNumber.fromJSON(cond.frozenRewardDollars))})`
                    : ''}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className={styles.card}>
          <h2 className={styles.cardTitle}>Plan Reflection</h2>
          <p className={styles.muted}>
            Entered once during Plan confirmation — Thesis and Invalidation freeze onto the Plan and
            are saved as an immutable Plan Reflection Entry.
          </p>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="plan-thesis">
              Why this trade, why now? (Required)
            </label>
            <textarea
              id="plan-thesis"
              className={cockpitStyles.textarea}
              value={thesis}
              disabled={!writable}
              onChange={(e) => setThesis(e.target.value)}
              placeholder="Describe the setup, catalyst, and why now."
            />
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="plan-invalidation">
              What would invalidate the thesis? (Required)
            </label>
            <textarea
              id="plan-invalidation"
              className={cockpitStyles.textarea}
              value={invalidation}
              disabled={!writable}
              onChange={(e) => setInvalidation(e.target.value)}
              placeholder="What price action or event proves this thesis wrong?"
            />
          </div>

          <div className={cockpitStyles.formGrid}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="plan-conviction">
                Conviction (Optional, 1–5)
              </label>
              <select
                id="plan-conviction"
                className={styles.select}
                value={conviction}
                disabled={!writable}
                onChange={(e) => setConviction(e.target.value)}
              >
                <option value="">Unanswered</option>
                <option value="1">1 — Low</option>
                <option value="2">2</option>
                <option value="3">3 — Moderate</option>
                <option value="4">4</option>
                <option value="5">5 — High</option>
              </select>
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor="plan-emotion">
                Primary emotion (Optional)
              </label>
              <select
                id="plan-emotion"
                className={styles.select}
                value={primaryEmotion}
                disabled={!writable}
                onChange={(e) => setPrimaryEmotion(e.target.value)}
              >
                <option value="">Unanswered</option>
                {PRIMARY_EMOTION_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={styles.row} style={{ marginTop: 12 }}>
            <button type="submit" className={styles.btnPrimary} disabled={!writable || submitting}>
              {submitting ? 'Confirming Plan…' : 'Confirm Plan'}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
