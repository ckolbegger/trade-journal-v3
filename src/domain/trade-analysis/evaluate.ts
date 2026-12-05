import { Temporal } from 'temporal-polyfill';
import { instrumentKey, multiplierOf, type Instrument, type OptionInstrument } from '../instrument/index.ts';
import type { Instant } from '../time/index.ts';
import { parseDecimal, Rational } from '../values/index.ts';
import type { CalculationResult } from '../calculation-result/index.ts';
import { type ContractStatus, type DerivedTradeState, type EntryQuality, type OpenLot, type WatchedInstrument } from './derive.ts';
import { currentExpirationView, expirationValueAt } from './payoff.ts';
import { headlineBasisOf, measurementAheadOf, measurementOf, type ConditionBasis, type PlanBaseline } from './plan.ts';

// The exact Mark revision a figure was valued with.
export interface MarkEvidence {
  readonly revisionId: string;
  readonly revisionNumber: number;
  readonly price: string;
  // Where the Mark came from, as Market Data describes it; absent when the caller does not say.
  readonly source?: 'Manual' | { readonly provider: string };
}

// A Provisional Price valuing a figure during a session that has not closed: a price and its time, never a Mark revision.
export interface ProvisionalEvidence {
  readonly price: string;
  readonly observedAt: Instant;
}

// What a figure was valued with.
export type PriceEvidence = MarkEvidence | ProvisionalEvidence;

// Structurally mirrors Market Data's MarkFrame: Trade Analysis never imports Market Data, and
// composition maps frames into this evidence.
export interface ObservationFrame {
  readonly instrument: Instrument;
  readonly tradingDate: string;
  readonly closeInstant: Instant;
  readonly resolution:
    | { readonly kind: 'Available'; readonly mark: MarkEvidence }
    | { readonly kind: 'Missing'; readonly stale?: StaleContext }
    | { readonly kind: 'AcknowledgedUnavailable'; readonly stale?: StaleContext };
}

// An Instrument's Provisional Price during a session that has not closed (ADR 0007): its own kind of observation, never a Mark.
// `asOf` is the instant the figures are valued at, as a Mark's close is: a Lot bought after it is not valued with this price.
export interface ProvisionalObservation {
  readonly kind: 'ProvisionalPrice';
  readonly instrument: Instrument;
  readonly tradingDate: string;
  readonly asOf: Instant;
  readonly price: string;
  readonly observedAt: Instant;
}

// The as-of date lies outside session-policy coverage, so there is no Expected Mark Date or frame:
// Trade Analysis learns only the date and that nothing can be valued.
export interface NotCoveredObservation {
  readonly kind: 'NotCovered';
  readonly instrument: Instrument;
  readonly date: string;
}

// One Instrument's observation: a Mark, a Mark that is missing or acknowledged unavailable (an `ObservationFrame`), a Provisional Price,
// or outside session-policy coverage.
export type InstrumentObservation = ObservationFrame | ProvisionalObservation | NotCoveredObservation;

// The latest earlier Mark, disclosed as context and never used in a current figure.
export interface StaleContext {
  readonly tradingDate: string;
  readonly price: string;
  readonly revisionId: string;
  readonly revisionNumber: number;
  readonly closeInstant: Instant;
}

// A dollar amount with its Plan-R conversion.
export interface Measure {
  readonly dollars: Rational;
  readonly planR: Rational;
}

// One underlying-price condition read against the exact Mark, evidence included.
export interface ConditionReading {
  readonly status: 'Active' | 'Breached' | 'Reached';
  // Remaining distance to the boundary across the open Position; zero once crossed.
  readonly distance: Measure;
  // The distance beyond a crossed boundary; null while it is not crossed.
  readonly overrun: Measure | null;
  readonly evidence: { readonly instrument: ObservationFrame['instrument']; readonly date: string; readonly mark: PriceEvidence };
  // An option condition's Underlying price distance to its trigger (zero once crossed) and the price distance
  // beyond it (null while not crossed); the Measures above are then the option's risk or reward (A109).
  readonly underlying?: { readonly distance: Rational; readonly beyond: Rational | null };
  // A230: the distance to the condition's own price trigger, in that price: zero once crossed, `beyond` the distance past it.
  readonly trigger?: { readonly distance: Rational; readonly beyond: Rational | null };
}

// Each Stop and Target is read independently (OR semantics); the id is its role and 1-based position.
export interface ConditionStatus {
  readonly id: string;
  readonly role: 'Stop' | 'Target';
  readonly kind: 'UnderlyingPrice' | 'StructureValue';
  readonly boundary: string;
  readonly result: CalculationResult<ConditionReading>;
  // A110: an option's Underlying condition reads the Underlying's Mark by itself. While only the contract's Mark is missing the dollar `result`
  // above is Unavailable, but the Underlying's status and price distance are still known, from today's Mark: present only then.
  readonly underlyingReading?: {
    readonly status: ConditionReading['status'];
    readonly trigger: NonNullable<ConditionReading['trigger']>;
    readonly evidence: ConditionReading['evidence'];
  };
}

export interface TradeEvaluationInput {
  // Derived with a valuation date: the date of every observation, and of the contract statuses that decide what is required.
  readonly state: DerivedTradeState;
  // One observation for each Instrument in `state.observationRequirements` (A110); one for an Instrument the Trade does not require is ignored.
  readonly observations: readonly InstrumentObservation[];
  // A243: the session after the read session's trading date, when covered; it sets `AwaitingClose.due`.
  readonly nextSessionDate?: string;
}

export interface AtEntryFigures {
  readonly label: 'AtEntry';
  readonly quantity: Rational;
  readonly averageEntry: Rational;
  readonly riskFromEntry: Rational;
  readonly rewardFromEntry: Rational;
  readonly riskFromEntryInPlanR: Rational;
  readonly rewardFromEntryInPlanR: Rational;
}

// A111: an option Instrument with open quantity at the frame's cutoff and where it stands against its expiration
// date. `Due` holds from the expiration date itself, though figures stay valued until the day after (P25).
export interface ExpirationValueAtClose {
  readonly underlyingPrice: Rational;
  readonly value: Rational;
}

export interface SettlementItem {
  readonly instrument: OptionInstrument;
  // Signed contracts still open: negative for the short role.
  readonly quantity: Rational;
  readonly expiration: string;
  readonly status: 'Due' | 'NotYetDue';
}

// A248: the Trade's result in dollars if it ended at each boundary: realized P&L to date plus the remaining Position priced
// there, less its unconsumed opening fees. None reads a Mark. Unbounded above at the Max reward for stock and a long Call;
// all four are Not Applicable once nothing is held.
export interface TradeOutcomes {
  readonly atStop: CalculationResult<Rational>;
  readonly atTarget: CalculationResult<Rational>;
  readonly atWorstCase: CalculationResult<Rational>;
  readonly atMaxReward: CalculationResult<Rational>;
}

// A249: where the Trade's result stands against its Stop and Target.
export interface TradeStandingReading {
  readonly zone: 'Between' | 'PastStop' | 'PastTarget';
  // Beyond that line: dollars and R. `crossed` says the condition itself is Breached or Reached; false when an
  // Underlying-price Stop's dollar amount is passed while the Underlying has not reached its trigger (B7).
  readonly pastBy?: { readonly dollars: Rational; readonly r: Rational; readonly crossed: boolean };
  // Only in the Between zone: the result as a fraction of the result at the Target (above break-even) or at the Stop
  // (below it); absent at break-even.
  readonly share?: Rational;
  // The part of the Risk to stop that is open profit.
  readonly openProfitAtRisk?: Rational;
}

// Not an Estimate (P121, answered 2026-11-19): these odds are exact arithmetic on the headline risk and reward, held as fractions,
// with no pricing formula or assumed rate behind them; the glossary names them "No-Edge Odds", apart from "Estimate", so the
// estimates rule (eslint.estimates.config.js) does not cover them.
// A267: the estimated odds, read from the Risk to stop and the Reward to target. Both are exact: what is estimated is reading them
// as a chance (no edge, no time limit), so screens say "about". `targetFirst` is Risk over (Risk + Reward) and `stopFirst` the rest;
// `percent` is the same pair as whole percents (exact whole numbers), the Target's half-up and the Stop's the remainder to 100.
export interface RewardRiskOdds {
  readonly targetFirst: Rational;
  readonly stopFirst: Rational;
  readonly percent: { readonly targetFirst: Rational; readonly stopFirst: Rational };
}

// A268: `Main` when the Plan holds a short option leg (the Worst case is the main risk), `Remote` for stock and long options.
export type ExtremesWeight = 'Main' | 'Remote';

// The price an Instrument was valued with and where it came from: a Mark (its session, source and revision).
export type InstrumentPrice =
  | {
      readonly kind: 'Mark';
      readonly session: string;
      readonly source?: NonNullable<MarkEvidence['source']>;
      readonly revisionId: string;
      readonly revisionNumber: number;
      readonly price: string;
    }
  // A Provisional Price, with its time: never a Mark (ADR 0007).
  | { readonly kind: 'ProvisionalPrice'; readonly price: string; readonly observedAt: Instant }
  // No price: its Mark is not saved yet, the trader acknowledged it unavailable, or the date is outside session-policy coverage; the latest older Mark is context only.
  | { readonly kind: 'None'; readonly reason: 'NotSavedYet' | 'AcknowledgedUnavailable' | 'OutsideCoverage'; readonly olderMark?: StaleContext };

// One required Instrument, held (with the Planned Legs it serves) or an Underlying only, and what it was valued with (design 4.2).
export interface InstrumentEntry extends WatchedInstrument {
  readonly price: InstrumentPrice;
}

export interface TradeEvaluation {
  readonly kind: 'Evaluated';
  readonly valuationDate: string;
  readonly openQuantity: CalculationResult<Rational>;
  readonly openCost: CalculationResult<Rational>;
  readonly unconsumedOpeningFees: CalculationResult<Rational>;
  readonly marketValue: CalculationResult<Rational>;
  readonly remainingOpenPnl: CalculationResult<Rational>;
  readonly realizedToDate: CalculationResult<Rational>;
  readonly currentMarkedPnl: CalculationResult<Rational>;
  readonly currentMarkedPnlInPlanR: CalculationResult<Rational>;
  readonly incurredFees: CalculationResult<Rational>;
  readonly ongoingRiskToStop: CalculationResult<Rational>;
  readonly worstCaseOngoingRisk: CalculationResult<Rational>;
  readonly incrementalRewardToTarget: CalculationResult<Rational>;
  // Incremental Reward to Target over Ongoing Risk to Stop (P40); NotApplicable once risk is zero.
  readonly rewardRiskNow: CalculationResult<Rational>;
  readonly conditions: readonly ConditionStatus[];
  // An option Position's value at expiration if the Underlying stays at its latest close (A122): its own
  // Calculation Result, apart from every Mark-to-Market figure.
  readonly expirationValueAtUnderlyingClose: CalculationResult<ExpirationValueAtClose>;
  readonly settlement: readonly SettlementItem[];
  // One entry per required Instrument: held (with the Planned Legs it serves) or an Underlying only, and the price it was valued with and where it came from.
  readonly instruments: readonly InstrumentEntry[];
  // Mark-dependent Deviation occurrences: none until Stop Discipline lands in D12 (A44), and a
  // reached Target is never one.
  readonly deviations: readonly never[];
  readonly ongoingRiskToStopInPlanR: CalculationResult<Rational>;
  readonly worstCaseOngoingRiskInPlanR: CalculationResult<Rational>;
  readonly incrementalRewardToTargetInPlanR: CalculationResult<Rational>;
  // A long Stock Position's reward has no ceiling, so this never depends on the Mark.
  readonly maximumIncrementalReward: CalculationResult<Rational>;
  // The bounded Max reward over 1R, as Worst case's is (revision 89); Unbounded stays Unbounded, with no R.
  readonly maximumIncrementalRewardInPlanR: CalculationResult<Rational>;
  // Frozen at confirmation and resolved at the Entry Resolution Point, so never Mark-dependent.
  readonly planBaseline: CalculationResult<PlanBaseline>;
  readonly oneR: CalculationResult<Rational>;
  readonly entryQuality: EntryQuality;
  // Returned only when some Instrument component is covered and another is not (A43); a
  // single-Instrument Trade has none.
  readonly coveredSubtotal: null;
  // Lots opened after the frame's close, measured from their execution prices; null when none.
  readonly atEntry: AtEntryFigures | null;
  // A248: the Trade's result at the Stop, Target, Worst case and Max reward.
  readonly outcomes?: TradeOutcomes;
  // A249: where the result stands; Unavailable with the evaluation's own reason when there is no Mark.
  readonly standing?: CalculationResult<TradeStandingReading>;
  // A267: the estimated odds from here: a Value exactly when `rewardRiskNow` is one, else that result's own reason. Not filled until T9AR.3.
  readonly rewardRiskOdds?: CalculationResult<RewardRiskOdds>;
  // A267: the Plan's own odds, from 1R and the Original Planned Reward; never changes.
  readonly planOdds?: CalculationResult<RewardRiskOdds>;
  // A268: fixed for the Trade's life; a screen shown an evaluation without it treats it as `Main`.
  readonly extremes?: ExtremesWeight;
}

const ZERO = Rational.of(0n);
const sum = (values: readonly Rational[]) => values.reduce((total, v) => total.add(v), ZERO);

// Facts reaching analysis were validated when recorded, so their decimals parse.
function decimal(text: string): Rational {
  const parsed = parseDecimal(text);
  if (!parsed.ok) throw new Error(`Invalid stored decimal: ${text}`);
  return parsed.value;
}

// A267: Risk over (Risk + Reward), the Stop's chance the rest, and the pair as whole percents (the Target's half going up).
export function oddsOf(risk: Rational, reward: Rational): RewardRiskOdds {
  const targetFirst = risk.div(risk.add(reward));
  const hundred = Rational.of(100n);
  const scaled = targetFirst.mul(hundred).add(Rational.of(1n, 2n));
  const targetPercent = Rational.of(scaled.numerator / scaled.denominator);
  return { targetFirst, stopFirst: Rational.of(1n).sub(targetFirst), percent: { targetFirst: targetPercent, stopFirst: hundred.sub(targetPercent) } };
}

const value = <T>(v: T): CalculationResult<T> => ({ kind: 'Value', value: v });

// Risk and reward of lots measured from their execution prices, never called valuation or P&L (A54).
// Each lot is measured to the nearest Stop and Target of the Plan Baseline still ahead of its own fill (BUG-3,
// decision 109); a lot's quantity sign is its side.
function atEntryOf(lots: readonly OpenLot[], baseline: PlanBaseline, multiplier: Rational, oneR: Rational): AtEntryFigures | null {
  if (lots.length === 0) return null;
  const quantity = sum(lots.map((l) => l.quantity));
  const directionOf = (l: OpenLot) => (l.quantity.compare(ZERO) > 0 ? 1 : -1);
  // A lot with every condition of the role crossed at its fill contributes zero, never a negative term.
  const riskFromEntry = sum(
    lots.map((l) => atLeastZero(l.quantity.mul(multiplier).mul(l.price.sub(measurementAheadOf(baseline.stopBasis, l.price, 'Stop', directionOf(l)))))),
  );
  const rewardFromEntry = sum(
    lots.map((l) => atLeastZero(l.quantity.mul(multiplier).mul(measurementAheadOf(baseline.targetBasis, l.price, 'Target', directionOf(l)).sub(l.price)))),
  );
  return {
    label: 'AtEntry',
    quantity,
    averageEntry: sum(lots.map((l) => l.quantity.mul(l.price))).div(quantity),
    riskFromEntry,
    rewardFromEntry,
    riskFromEntryInPlanR: riskFromEntry.div(oneR),
    rewardFromEntryInPlanR: rewardFromEntry.div(oneR),
  };
}

const atLeastZero = (r: Rational) => (r.compare(ZERO) > 0 ? r : ZERO);

const noRemainingPosition: CalculationResult<never> = { kind: 'NotApplicable', reason: 'NoRemainingPosition' };

// What an observation gives, whichever kind it is.
interface Seen {
  readonly instrument: Instrument;
  readonly date: string;
  // The instant the figures are valued at for this Instrument; none outside coverage.
  readonly close?: Instant;
  // The price it values figures with; none when there is no Mark or Provisional Price.
  readonly priced?: PriceEvidence;
  readonly why?: 'Missing' | 'AcknowledgedUnavailable' | 'NotCovered';
  readonly stale?: StaleContext;
  // What the entry for this Instrument reports.
  readonly price: InstrumentPrice;
}

function seenOf(observation: InstrumentObservation): Seen {
  if ('resolution' in observation) {
    const { resolution } = observation;
    const { instrument, tradingDate: date, closeInstant: close } = observation;
    if (resolution.kind === 'Available') {
      const { source, revisionId, revisionNumber, price } = resolution.mark;
      return { instrument, date, close, priced: resolution.mark, price: { kind: 'Mark', session: date, ...(source !== undefined && { source }), revisionId, revisionNumber, price } };
    }
    const reason = resolution.kind === 'Missing' ? 'NotSavedYet' : 'AcknowledgedUnavailable';
    return { instrument, date, close, why: resolution.kind, ...(resolution.stale && { stale: resolution.stale }), price: { kind: 'None', reason, ...(resolution.stale && { olderMark: resolution.stale }) } };
  }
  if (observation.kind === 'ProvisionalPrice') {
    const { price, observedAt } = observation;
    return { instrument: observation.instrument, date: observation.tradingDate, close: observation.asOf, priced: { price, observedAt }, price: { kind: 'ProvisionalPrice', price, observedAt } };
  }
  return { instrument: observation.instrument, date: observation.date, why: 'NotCovered', price: { kind: 'None', reason: 'OutsideCoverage' } };
}

export function evaluate(input: TradeEvaluationInput): TradeEvaluation {
  const { state } = input;
  const date = state.valuationDate;
  if (date === undefined) throw new Error('evaluate: the state was derived without a valuation date, so no observation can be dated');
  const lots = state.positions.flatMap((p) => p.openLots);
  // Each required Instrument is read from its own observation, and an observation for any other Instrument is ignored (design 4.1).
  const seen = new Map(
    state.observationRequirements.map((r): [string, Seen] => {
      const key = instrumentKey(r.instrument);
      const given = input.observations.find((o) => instrumentKey(o.instrument) === key);
      if (!given) throw new Error(`evaluate: no observation was given for the required Instrument ${key}`);
      const reading = seenOf(given);
      // The observation is for the date the state was derived at (P81).
      if (reading.date !== date) throw new Error(`evaluate: the observation's trading date ${reading.date} for ${key} differs from the state's valuation date ${date}`);
      return [key, reading];
    }),
  );
  const seenFor = (instrument: Instrument): Seen | undefined => seen.get(instrumentKey(instrument));
  const contractStatusOf = (instrument: Instrument): ContractStatus | undefined =>
    state.positions.find((p) => instrumentKey(p.instrument) === instrumentKey(instrument))?.contractStatus;
  const quantity = sum(lots.map((l) => l.quantity));
  // Money formulas use quantity x multiplier x price; the Trade's one Instrument sets the multiplier (A99).
  const multiplier = Rational.of(BigInt(state.positions[0] ? multiplierOf(state.positions[0].instrument) : 1));
  const cost = sum(lots.map((l) => l.quantity.mul(multiplier).mul(l.price)));
  const openingFees = sum(lots.map((l) => l.unconsumedOpeningFee));
  // Realized at the cutoff by derive: a Value that does not depend on the Mark (A92).
  const realized = state.realizedToDate;
  const option = state.positions.map((p) => p.instrument).find((i): i is OptionInstrument => i.kind === 'Option');
  // Lots opened after the frame's close cannot be valued with its Mark (P12).
  const openedAfter = (close: Instant) =>
    lots.filter((l) => {
      const opening = state.facts.find((f) => f.factId === l.openingExecutionId)!;
      return Temporal.Instant.compare(opening.economicTime, close) > 0;
    });
  // Every Mark-dependent figure is computed from the held Instrument's own observation, or is Unavailable naming why not.
  const held = state.positions.find((p) => p.openLots.length > 0)?.instrument;
  const heldSeen = held && seenFor(held);
  const openedAfterClose = heldSeen?.close !== undefined && openedAfter(heldSeen.close).length > 0;
  // At-entry Lots are relative to the latest exact Mark: this Instrument's observation's, else its Stale context's, else none.
  const latestExactClose = heldSeen && (heldSeen.priced ? heldSeen.close : heldSeen.stale?.closeInstant);
  const atEntryLots = latestExactClose === undefined ? lots : openedAfter(latestExactClose);
  // After the expiration date the contract has no honest Mark, so no Mark is required and every current
  // figure is Unavailable(SettlementDue) (P25, A110).
  const pastExpiration = option !== undefined && lots.length > 0 && contractStatusOf(option) === 'PastExpiration';
  const settlementDue = (): CalculationResult<never> => ({ kind: 'Unavailable', reason: 'SettlementDue', instrument: option!, expiration: option!.expiration });
  // A figure that reads these Instruments' prices, in order, while a Position remains. Settlement Due answers first, then, for the held
  // Instrument, AwaitingClose when a Lot was opened after its observation's close; otherwise the first Instrument without a price is named, with its date.
  const readingOf = <T>(needs: readonly Instrument[], of: (...prices: PriceEvidence[]) => T): CalculationResult<T> => {
    if (lots.length === 0) return noRemainingPosition;
    if (pastExpiration) return settlementDue();
    const prices: PriceEvidence[] = [];
    for (const instrument of needs) {
      const reading = seenFor(instrument);
      if (reading?.why === 'NotCovered') return { kind: 'Unavailable', reason: 'SessionPolicyNotCovered', instrument, date };
      if (openedAfterClose && held && instrumentKey(instrument) === instrumentKey(held)) {
        return { kind: 'Unavailable', reason: 'AwaitingClose', after: date, ...(input.nextSessionDate !== undefined && { due: input.nextSessionDate }) };
      }
      if (!reading?.priced) return { kind: 'Unavailable', reason: reading?.why === 'AcknowledgedUnavailable' ? 'AcknowledgedUnavailable' : 'MarkMissing', instrument, date };
      prices.push(reading.priced);
    }
    return value(of(...prices));
  };
  // A figure of the held Instrument's own price.
  const marked = <T>(of: (mark: Rational, source: PriceEvidence) => T): CalculationResult<T> => readingOf([held!], (price) => of(decimal(price.price), price));
  // Facts about the remaining Position, shown only while one remains.
  const current = (v: Rational) => (lots.length === 0 ? noRemainingPosition : value(v));
  const remainingOpen = (mark: Rational) => quantity.mul(multiplier).mul(mark).sub(cost).sub(openingFees);
  const currentMarked = (mark: Rational) => realized.add(remainingOpen(mark));
  const measure = (dollars: Rational): Measure => ({ dollars, planR: dollars.div(state.baseline.oneR) });
  // A Stop is crossed at or below it, a Target at or above it; the distance beyond is the Overrun (A42).
  const statusOf = (role: 'Stop' | 'Target', crossed: boolean): ConditionReading['status'] => {
    if (!crossed) return 'Active';
    if (role === 'Stop') return 'Breached';
    return 'Reached';
  };
  // An option Trade is read against two Marks: the contract's and the Underlying's (A110).
  const underlyingInstrument: Instrument = { kind: 'Stock', symbol: option?.symbol ?? '' };
  const underlyingSeen = option && seenFor(underlyingInstrument);
  const underlyingMark = underlyingSeen?.priced ?? null;
  // A Stop lies below the Underlying for a Long Call and the Cash-Secured Put, above it for a Long Put.
  const stopBelow = option !== undefined && (option.right === 'Call') === (quantity.compare(ZERO) > 0);
  // One option condition read at the contract's Mark and the Underlying's price: the risk or reward the
  // Position keeps while the trigger holds, the Overrun once it is crossed, and the Underlying's distance.
  // The Underlying's side of that reading needs only its Mark: whether the trigger is crossed and how far.
  const optionTriggerOf = (role: 'Stop' | 'Target', trigger: Rational, price: Rational) => {
    const toward = (role === 'Stop') === stopBelow ? price.sub(trigger) : trigger.sub(price);
    const crossed = toward.compare(ZERO) <= 0;
    return { crossed, underlying: { distance: atLeastZero(toward), beyond: crossed ? ZERO.sub(toward) : null } };
  };
  const optionReadingOf = (role: 'Stop' | 'Target', trigger: Rational, measureValue: Rational, mark: Rational, price: Rational) => {
    const { crossed, underlying } = optionTriggerOf(role, trigger, price);
    const raw = quantity.mul(multiplier).mul(role === 'Stop' ? mark.sub(measureValue) : measureValue.sub(mark));
    return {
      crossed,
      amount: crossed ? ZERO : atLeastZero(raw),
      overrun: crossed ? atLeastZero(ZERO.sub(raw)) : null,
      underlying,
    };
  };
  // A condition read at the contract's own Mark (stock, or an option-price condition): the distance is the
  // quantity x multiplier x price difference toward the boundary, and the quantity's sign carries the side (A198).
  const conditionOf = (role: 'Stop' | 'Target', index: number, boundary: string, kind: ConditionStatus['kind']): ConditionStatus => ({
    id: `${role.toLowerCase()}-${index + 1}`,
    role,
    kind,
    boundary,
    result: marked((mark, source): ConditionReading => {
      const toward = quantity.mul(multiplier).mul(role === 'Stop' ? mark.sub(decimal(boundary)) : decimal(boundary).sub(mark));
      const crossed = toward.compare(ZERO) <= 0;
      // A230: the same distance in the condition's own price, the quantity's sign carrying the side.
      const priceToward = toward.div((quantity.compare(ZERO) > 0 ? quantity : ZERO.sub(quantity)).mul(multiplier));
      return {
        status: statusOf(role, crossed),
        distance: measure(atLeastZero(toward)),
        overrun: crossed ? measure(ZERO.sub(toward)) : null,
        evidence: { instrument: held!, date, mark: source },
        trigger: { distance: atLeastZero(priceToward), beyond: crossed ? ZERO.sub(priceToward) : null },
      };
    }),
  });
  const optionConditionOf = (role: 'Stop' | 'Target', index: number, basis: ConditionBasis): ConditionStatus => {
    if (basis.condition.kind === 'StructureValue') return conditionOf(role, index, basis.condition.price, 'StructureValue');
    // Only the contract's own Mark is absent (missing or acknowledged), not the Position or its session: the Underlying's Mark still reads.
    const contractMarkAbsent = lots.length > 0 && heldSeen !== undefined && heldSeen.why !== 'NotCovered' && !openedAfterClose && !pastExpiration && !heldSeen.priced;
    const underlyingOnly = contractMarkAbsent && underlyingMark ? optionTriggerOf(role, decimal(basis.condition.price), decimal(underlyingMark.price)) : undefined;
    return {
      id: `${role.toLowerCase()}-${index + 1}`,
      role,
      kind: 'UnderlyingPrice',
      boundary: basis.condition.price,
      ...(underlyingOnly && underlyingMark && {
        underlyingReading: {
          status: statusOf(role, underlyingOnly.crossed),
          trigger: underlyingOnly.underlying,
          evidence: { instrument: underlyingInstrument, date, mark: underlyingMark },
        },
      }),
      result: readingOf([held!, underlyingInstrument], (contract, underlyingPrice): ConditionReading => {
        const r = optionReadingOf(role, decimal(basis.condition.price), basis.valueAtExpiration!, decimal(contract.price), decimal(underlyingPrice.price));
        return {
          status: statusOf(role, r.crossed),
          distance: measure(r.amount),
          overrun: r.overrun && measure(r.overrun),
          evidence: { instrument: underlyingInstrument, date, mark: underlyingPrice },
          underlying: r.underlying,
          trigger: r.underlying,
        };
      }),
    };
  };
  const conditions: readonly ConditionStatus[] = option
    ? [
        ...state.baseline.stopBasis.map((basis, i) => optionConditionOf('Stop', i, basis)),
        ...state.baseline.targetBasis.map((basis, i) => optionConditionOf('Target', i, basis)),
      ]
    : [
        ...state.baseline.stopBasis.map((basis, i) => conditionOf('Stop', i, basis.condition.price, 'UnderlyingPrice')),
        ...state.baseline.targetBasis.map((basis, i) => conditionOf('Target', i, basis.condition.price, 'UnderlyingPrice')),
      ];
  // The headline is the minimum distance over a role's conditions, returned only when the readings that are
  // available already fix it: every condition is a Value, or some available distance is zero. Otherwise it is
  // the first Unavailable condition's result in Plan order (P91).
  const headlineOf = (role: 'Stop' | 'Target'): CalculationResult<Rational> => {
    const results = conditions.filter((c) => c.role === role).map((c) => c.result);
    const distances = results.flatMap((r) => (r.kind === 'Value' ? [r.value.distance.dollars] : []));
    const unresolved = results.find((r) => r.kind !== 'Value');
    if (unresolved && !distances.some((d) => d.compare(ZERO) === 0)) return unresolved;
    return value(distances.reduce((min, d) => (d.compare(min) < 0 ? d : min)));
  };
  const ongoingRiskToStop = headlineOf('Stop');
  const incrementalRewardToTarget = headlineOf('Target');
  const inPlanR = (result: CalculationResult<Rational>): CalculationResult<Rational> =>
    result.kind === 'Value' ? value(result.value.div(state.baseline.oneR)) : result;
  // At expiration a long option loses its value; the short Put is put the shares, worth the strike less the Mark (A109).
  const strike = option && decimal(option.strike);
  const short = quantity.compare(ZERO) < 0;
  const worstCaseOngoingRisk = marked((mark) =>
    strike && short ? ZERO.sub(quantity).mul(multiplier).mul(strike.sub(mark)) : quantity.mul(multiplier).mul(mark),
  );
  const unboundedReward = (): CalculationResult<Rational> => ({
    kind: 'Unbounded',
    direction: 'Above',
    explanation: option ? 'A long Call has no price ceiling' : 'A long Stock Position has no price ceiling',
  });
  const maximumIncrementalReward = ():CalculationResult<Rational> => {
    if (lots.length === 0) return noRemainingPosition;
    if (pastExpiration) return settlementDue();
    if (!option || !strike || option.right === 'Call') return unboundedReward();
    return marked((mark) => (short ? ZERO.sub(quantity).mul(multiplier).mul(mark) : quantity.mul(multiplier).mul(strike.sub(mark))));
  };
  // The Current Expiration Payoff read at the Underlying's exact Mark; never a Stale price, and never a
  // valuation (A122).
  const expirationValueAtUnderlyingClose = (): CalculationResult<ExpirationValueAtClose> => {
    if (option === undefined) return { kind: 'NotApplicable', reason: 'NoOptionExpirationAnchor' };
    const exposureLots = state.positions.flatMap((p) =>
      p.instrument.kind === 'Option'
        ? p.openLots.map((l) => ({ instrument: p.instrument as OptionInstrument, quantity: l.quantity, basis: l.price, unconsumedOpeningFee: l.unconsumedOpeningFee }))
        : [],
    );
    return readingOf([underlyingInstrument], (underlying) => {
      const underlyingPrice = decimal(underlying.price);
      return { underlyingPrice, value: expirationValueAt(currentExpirationView({ lots: exposureLots, realizedToDate: realized }), underlyingPrice) };
    });
  };
  const rewardRiskNowOf = (): CalculationResult<Rational> => {
    if (ongoingRiskToStop.kind !== 'Value') return ongoingRiskToStop;
    if (incrementalRewardToTarget.kind !== 'Value') return incrementalRewardToTarget;
    if (ongoingRiskToStop.value.compare(ZERO) <= 0) return { kind: 'NotApplicable', reason: 'NoOngoingRisk' };
    return value(incrementalRewardToTarget.value.div(ongoingRiskToStop.value));
  };
  const rewardRiskOddsOf = (): CalculationResult<RewardRiskOdds> => {
    const ratio = rewardRiskNowOf();
    // A Value ratio means both of its parts are Values.
    if (ratio.kind !== 'Value' || ongoingRiskToStop.kind !== 'Value' || incrementalRewardToTarget.kind !== 'Value') return ratio as Exclude<typeof ratio, { kind: 'Value' }>;
    return value(oddsOf(ongoingRiskToStop.value, incrementalRewardToTarget.value));
  };
  const maxReward = maximumIncrementalReward();
  // A248: the Trade's result were the held Instrument at `heldValue`. Reads no Mark.
  const resultAt = (heldValue: Rational): CalculationResult<Rational> => (lots.length === 0 ? noRemainingPosition : value(currentMarked(heldValue)));
  const stopMeasurement = measurementOf(headlineBasisOf(state.baseline.stopBasis));
  const targetMeasurement = measurementOf(headlineBasisOf(state.baseline.targetBasis));
  const outcomes: TradeOutcomes = {
    atStop: resultAt(stopMeasurement),
    atTarget: resultAt(targetMeasurement),
    // Worst case: a long Position's Instrument is worth nothing, the short Put is worth its strike (A109).
    atWorstCase: resultAt(strike && short ? strike : ZERO),
    // Max reward: no ceiling for stock and a long Call; otherwise a short Put's Instrument is worth nothing and a long Put's its strike.
    // A248: read from the Position's structure, so a long Call past its expiration is still Unbounded.
    atMaxReward: lots.length > 0 && (!option || option.right === 'Call') ? unboundedReward() : resultAt(short ? ZERO : strike!),
  };
  const crossedIn = (role: 'Stop' | 'Target') => conditions.some((c) => c.role === role && c.result.kind === 'Value' && c.result.value.status !== 'Active');
  // A249: where the Trade P&L stands against the result at the Stop and at the Target.
  const zoneOf = (result: Rational): Omit<TradeStandingReading, 'openProfitAtRisk'> => {
    const atStop = currentMarked(stopMeasurement);
    const atTarget = currentMarked(targetMeasurement);
    if (result.compare(atStop) <= 0) {
      const beyond = atStop.sub(result);
      return { zone: 'PastStop', pastBy: { dollars: beyond, r: beyond.div(state.baseline.oneR), crossed: crossedIn('Stop') } };
    }
    if (result.compare(atTarget) >= 0) {
      const beyond = result.sub(atTarget);
      return { zone: 'PastTarget', pastBy: { dollars: beyond, r: beyond.div(state.baseline.oneR), crossed: crossedIn('Target') } };
    }
    if (result.compare(ZERO) === 0) return { zone: 'Between' };
    return { zone: 'Between', share: result.compare(ZERO) > 0 ? result.div(atTarget) : result.div(atStop) };
  };
  const standingOf = (): CalculationResult<TradeStandingReading> => {
    const pnl = marked(currentMarked);
    // The Risk to stop is the evaluation's own, so an option's missing Underlying Mark gives its reason too.
    if (pnl.kind !== 'Value') return pnl;
    if (ongoingRiskToStop.kind !== 'Value') return ongoingRiskToStop;
    // Of the Risk to stop, the part that is open profit: all the profit, or the Risk when that is less.
    const openProfit = pnl.value.sub(realized);
    let atRisk = openProfit;
    if (openProfit.compare(ZERO) <= 0) atRisk = ZERO;
    else if (openProfit.compare(ongoingRiskToStop.value) >= 0) atRisk = ongoingRiskToStop.value;
    return value({ ...zoneOf(pnl.value), openProfitAtRisk: atRisk });
  };
  const standing = standingOf();
  return {
    kind: 'Evaluated',
    valuationDate: date,
    openQuantity: current(quantity),
    openCost: current(cost),
    unconsumedOpeningFees: current(openingFees),
    marketValue: marked((mark) => quantity.mul(multiplier).mul(mark)),
    remainingOpenPnl: marked(remainingOpen),
    realizedToDate: current(realized),
    currentMarkedPnl: marked(currentMarked),
    currentMarkedPnlInPlanR: marked((mark) => currentMarked(mark).div(state.baseline.oneR)),
    incurredFees: current(state.fees.incurred),
    ongoingRiskToStop,
    worstCaseOngoingRisk,
    incrementalRewardToTarget,
    rewardRiskNow: rewardRiskNowOf(),
    rewardRiskOdds: rewardRiskOddsOf(),
    extremes: state.extremes,
    planOdds: value(oddsOf(state.baseline.oneR, state.baseline.originalPlannedReward)),
    ongoingRiskToStopInPlanR: inPlanR(ongoingRiskToStop),
    worstCaseOngoingRiskInPlanR: inPlanR(worstCaseOngoingRisk),
    incrementalRewardToTargetInPlanR: inPlanR(incrementalRewardToTarget),
    maximumIncrementalReward: maxReward,
    maximumIncrementalRewardInPlanR: inPlanR(maxReward),
    conditions,
    outcomes,
    standing,
    expirationValueAtUnderlyingClose: expirationValueAtUnderlyingClose(),
    settlement: state.positions.flatMap((p): SettlementItem[] =>
      p.instrument.kind === 'Option' && p.openLots.length > 0
        ? [{ instrument: p.instrument, quantity: p.quantity, expiration: p.instrument.expiration, status: contractStatusOf(p.instrument) === 'Live' ? 'NotYetDue' : 'Due' }]
        : [],
    ),
    instruments: [...seen.values()].map((s): InstrumentEntry => {
      const { instrument, standing, servesPlannedLegs } = state.watched.find((w) => instrumentKey(w.instrument) === instrumentKey(s.instrument))!;
      return { instrument, standing, servesPlannedLegs, price: s.price };
    }),
    deviations: [],
    coveredSubtotal: null,
    atEntry: atEntryOf(atEntryLots, state.baseline, multiplier,state.baseline.oneR),
    planBaseline: { kind: 'Value', value: state.baseline },
    oneR: value(state.baseline.oneR),
    entryQuality: state.entryQuality,
  };
}
