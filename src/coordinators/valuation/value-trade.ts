import { Temporal } from 'temporal-polyfill';
import { instrumentKey, instrumentOf, type Instrument } from '../../domain/instrument/index.ts';
import type { Instant } from '../../domain/time/index.ts';
import { derive, evaluate, type DerivedTradeState, type IncoherentFact, type InstrumentObservation, type PlannedLeg, type TradeAnalysisRecord, type TradeEvaluation } from '../../domain/trade-analysis/index.ts';
import type { HistoricalGaps, MarkFrame, MarketDataReadSession } from '../../modules/market-data/index.ts';
import { datedCloseOf, datedLineOf, observationFrame, type DatedLine } from './dated-line.ts';
import type { SettlementItem } from './settlement.ts';

export interface ValuationOptions {
  // Count only the facts at or before the session's close (a Review), rather than every effective fact.
  readonly factsAtClose?: boolean;
  // Also list the required Instruments' gaps, as a session that recovers does.
  readonly withGaps?: boolean;
  // Leave the dated line out, and make no read for it: the Review's open shows none.
  readonly skipDatedLine?: boolean;
  // Also value the Trade from the Provisional Prices its frames carry, as of this instant, beside the Mark-based valuation (A346).
  readonly provisional?: { readonly asOf: Instant };
}

// The valuation from Provisional Prices, dated the as-of exchange date. It is never recorded, bound or used by a Review (A346).
export interface ProvisionalValuation {
  readonly evaluation: TradeEvaluation;
  // The Instruments with no Provisional Price, valued from their latest Mark (W178).
  readonly markValued: readonly string[];
  // The prices the figures are valued from, and the oldest of their times: what the figures are labelled with.
  readonly prices: readonly { readonly instrumentKey: string; readonly price: string; readonly observedAt: string }[];
  readonly pricesAt: string;
}

export type TradeValuation =
  | {
      readonly kind: 'Valued';
      readonly state: DerivedTradeState;
      readonly evaluation: TradeEvaluation;
      // The contracts still held at or past their expiration date, each with its settlement time.
      readonly settlement: readonly SettlementItem[];
      // Each required Instrument's Missing and Acknowledged-Unavailable sessions since its exposure began, when asked for.
      readonly gaps: readonly HistoricalGaps[];
      // The frame of the Instrument the Trade holds: the contract for an option, the Underlying for stock.
      // Absent when nothing was read: outside coverage, after expiration, or with no Position.
      readonly frame?: MarkFrame;
      // The Position held at an earlier close, valued with that session's own exact Mark (P13, A54); absent when the
      // current figures need no such line.
      readonly datedLine?: DatedLine;
      // Present when options.provisional was asked and the frames carry Provisional Prices; the figures above stay Mark-based.
      readonly provisional?: ProvisionalValuation;
    }
  // The facts cannot be replayed: no figure exists, and nothing was read (P80).
  | { readonly kind: 'Unavailable'; readonly reason: 'FactsIncoherent'; readonly findings: readonly IncoherentFact[]; readonly plannedLegs: readonly PlannedLeg[] };

type Observation = InstrumentObservation;

// What the evaluation takes, and the Market Data frames behind it when any was read.
interface Observations {
  readonly observations: readonly Observation[];
  // The frames read, one per required Instrument, and the one of the Instrument the Trade holds.
  readonly read?: { readonly frames: readonly MarkFrame[]; readonly frame?: MarkFrame };
}

// One observation for each Instrument `derive` requires at the session's date (P81, design 4.1). A Trade that requires none (a Planned or
// Closed Trade, a flat one, or one holding only a contract past its expiration) reads nothing and passes none (A110, A354).
async function observationsOf(session: MarketDataReadSession, state: DerivedTradeState): Promise<Observations> {
  const required = state.observationRequirements.map((r) => r.instrument);
  if (required.length === 0) return { observations: [] };
  // Outside session-policy coverage no Mark could apply (P80).
  if (!session.covered) return { observations: required.map((instrument): Observation => ({ kind: 'NotCovered', instrument, date: state.valuationDate! })) };
  const frames = await session.frames([...new Set(required.map(instrumentKey))]);
  const frameOf = (instrument: Instrument) => frames.find((f) => f.instrumentKey === instrumentKey(instrument))!;
  const held = state.positions.find((p) => p.openLots.length > 0)?.instrument;
  const frame = held && frames.find((f) => f.instrumentKey === instrumentKey(held));
  return { observations: required.map((instrument) => observationFrame(frameOf(instrument))), read: { frames, ...(frame && { frame }) } };
}

// A Trade's valuation from the Provisional Prices on its frames, dated the as-of exchange date (A346). An Instrument with no price keeps its
// latest eligible Mark (the Expected Mark Date's, or Missing with its older Mark as Stale context), re-dated as of today. The close is the
// as-of instant for every observation, so a Lot bought today is valued. None when no Instrument has a price.
function provisionalOf(session: MarketDataReadSession, analysis: TradeAnalysisRecord, frames: readonly MarkFrame[], asOf: Instant): ProvisionalValuation | undefined {
  if (!frames.some((f) => f.provisional) || session.exchangeDate === undefined) return undefined;
  const tradingDate = session.exchangeDate;
  const state = derive({ record: analysis, valuationDate: tradingDate });
  if (state.kind !== 'Derived') return undefined;
  const observationOf = ({ instrument }: { readonly instrument: Instrument }): Observation => {
    const frame = frames.find((f) => f.instrumentKey === instrumentKey(instrument))!;
    return frame.provisional
      ? { kind: 'ProvisionalPrice', instrument, tradingDate, asOf, price: frame.provisional.price, observedAt: frame.provisional.observedAt }
      : { ...observationFrame(frame), tradingDate, closeInstant: asOf };
  };
  const evaluation = evaluate({ state, observations: state.observationRequirements.map(observationOf) });
  const prices = frames.flatMap((f) => (f.provisional ? [{ instrumentKey: f.instrumentKey, price: f.provisional.price, observedAt: f.provisional.observedAt }] : []));
  const pricesAt = prices.map((p) => p.observedAt).reduce((oldest, at) => (Temporal.Instant.compare(at, oldest) < 0 ? at : oldest));
  return { evaluation, markValued: frames.filter((f) => !f.provisional).map((f) => f.instrumentKey), prices, pricesAt };
}

export async function valueTrade(session: MarketDataReadSession, analysis: TradeAnalysisRecord, options: ValuationOptions = {}): Promise<TradeValuation> {
  // A Review's facts end at the session's close; without one, deriving over every fact would count facts after the Review date.
  if (options.factsAtClose && !session.closeInstant) throw new Error('valueTrade: factsAtClose needs a session with a close');
  const open = derive({ record: analysis, ...(options.factsAtClose && { cutoff: session.closeInstant }), valuationDate: session.tradingDate });
  if (open.kind !== 'Derived') return { kind: 'Unavailable', reason: 'FactsIncoherent', findings: open.findings, plannedLegs: open.plannedLegs };
  if (analysis.storedLifecycle === 'Closed' && open.expectedLifecycle === 'Closed') {
    const state = derive({ record: analysis, valuationDate: open.terminalTime!.slice(0, 10) });
    if (state.kind !== 'Derived') return { kind: 'Unavailable', reason: 'FactsIncoherent', findings: state.findings, plannedLegs: state.plannedLegs };
    // A Closed Trade is valued at its terminal date, with no session read and no observation (A92, P80, A354).
    return { kind: 'Valued', state, evaluation: evaluate({ state, observations: [] }), settlement: [], gaps: [] };
  }
  const state = open;
  // Asked together, the frames and the gaps share the date's read snapshot, as `recover`'s do (A193).
  const [{ observations, read }, gaps] = await Promise.all([
    observationsOf(session, state),
    options.withGaps ? session.gaps(state.observationRequirements.map((r) => ({ instrumentKey: instrumentKey(r.instrument), earliestExposure: r.earliestRelevance }))) : [],
  ]);
  const evaluation = evaluate({ state, observations, ...(session.nextSessionDate !== undefined && { nextSessionDate: session.nextSessionDate }) });
  const datedLine = read?.frame && !options.skipDatedLine && (await datedLineFor(session, analysis, read.frame, evaluation));
  const provisional = read && options.provisional && provisionalOf(session, analysis, read.frames, options.provisional.asOf);
  return { kind: 'Valued', state, evaluation, settlement: await settlementOf(session, analysis.tradeId, evaluation), gaps, ...(read?.frame && { frame: read.frame }), ...(datedLine && { datedLine }), ...(provisional && { provisional }) };
}

// A stock's dated line comes from its own frame. An option's comes from the contract's frame and the Underlying's frame at that
// same dated close (decision 97), whatever the Underlying's state on the session's date (A110); an option whose Underlying has no
// frame there, as outside session-policy coverage, has no dated line.
async function datedLineFor(session: MarketDataReadSession, analysis: TradeAnalysisRecord, frame: MarkFrame, evaluation: TradeEvaluation): Promise<DatedLine | undefined> {
  const contract = instrumentOf(frame.instrumentKey);
  if (contract.kind === 'Stock') return datedLineOf(analysis, frame, evaluation);
  const date = datedCloseOf(frame, evaluation);
  if (date === undefined) return undefined;
  const [underlying] = await session.historicalFrames(date, [contract.symbol]);
  return underlying && datedLineOf(analysis, frame, evaluation, underlying);
}

// The contracts the evaluation finds Due, each with its settlement time from the session's calendar (A111).
function settlementOf(session: MarketDataReadSession, tradeId: string, evaluation: TradeEvaluation): Promise<SettlementItem[]> {
  const due = evaluation.settlement.filter((item) => item.status === 'Due');
  return Promise.all(due.map(async ({ instrument, quantity, expiration }) => ({ tradeId, instrument, quantity, expiration, settlementTime: await session.settlementTime(instrument) })));
}
