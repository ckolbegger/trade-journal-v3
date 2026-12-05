import { instrumentKey, type Instrument } from '../../domain/instrument/index.ts';
import type { DerivedTradeState, TradeEvaluation } from '../../domain/trade-analysis/index.ts';
import { parseDecimal, type Rational } from '../../domain/values/index.ts';
import type { Before } from './meter.ts';

// One Instrument's Change: its price now less its price before, in dollars (the Marks table's Change cell). An Instrument with no Change has no entry.
export interface InstrumentChange {
  readonly instrumentKey: string;
  readonly dollars: Rational;
}

// The Trade's Change: its result now less its result at the session just before, which that date names (the P&L card's since line).
export interface TradeChange {
  readonly since: string;
  readonly dollars: Rational;
}

// Every Change a view carries, measured from the one before: the Trade's, none when the before has no figure or there is no figure now, and each
// Instrument's.
export interface Change {
  readonly trade?: TradeChange;
  readonly instruments: readonly InstrumentChange[];
}

// An Instrument's price as a decimal text, or none when it has none to compare.
export interface InstrumentPriceText {
  readonly instrument: Instrument;
  readonly price: string | undefined;
}

// The Change between two prices given as decimal texts; none when either is missing. Prices reaching here were validated when recorded.
export function change(now: string | undefined, before: string | undefined): Rational | undefined {
  const [later, earlier] = [now, before].map((text) => (text === undefined ? undefined : parseDecimal(text)));
  return later?.ok && earlier?.ok ? later.value.sub(earlier.value) : undefined;
}

// Each Instrument's Change from its price now against its price before: the session just before on Marks alone (the caller holds both
// sessions), or the newest completed session while provisional. An Instrument with no price now or none before has no entry.
export function changesOf(now: readonly InstrumentPriceText[], before: readonly InstrumentPriceText[]): readonly InstrumentChange[] {
  return now.flatMap(({ instrument, price }) => {
    const key = instrumentKey(instrument);
    const dollars = change(price, before.find((b) => instrumentKey(b.instrument) === key)?.price);
    return dollars ? [{ instrumentKey: key, dollars }] : [];
  });
}

// The session just before as the calendar's earlier close gives it, the Trade valued at it with the facts to its close (the Open list's `before`): the Marks-based result.
// A Trade not yet exposed then has none. The before at a close with nothing held after exposure began (the realized P&L, as the Replay counts it) waits for D10 or D20, which can build such a Trade.
export function beforeOfClose(tradingDate: string, { state, marks }: { readonly state: Pick<DerivedTradeState, 'exposureStart'>; readonly marks: TradeEvaluation }): Before | undefined {
  return state.exposureStart === null ? undefined : { tradingDate, evaluation: marks };
}

// The Trade's Change: its result now less the result `before` holds. None when either is not a figure: a session with no figure leaves no since line.
export function tradeChangeOf(now: Pick<TradeEvaluation, 'currentMarkedPnl'>, before: Before | undefined): TradeChange | undefined {
  const [later, earlier] = [now.currentMarkedPnl, before?.evaluation.currentMarkedPnl];
  return before && later.kind === 'Value' && earlier?.kind === 'Value' ? { since: before.tradingDate, dollars: later.value.sub(earlier.value) } : undefined;
}

// While `current` is valued from Provisional Prices (T11.36-D11, Q19): the Trade's Change from the newest completed session's result (`marks`, dated
// `before`), and each Instrument's Provisional Price minus the Mark `marks` holds for it. An Instrument valued from its Mark has no Change.
export function provisionalChangeOf(current: TradeEvaluation, marks: TradeEvaluation, before: Before): Change {
  const trade = tradeChangeOf(current, before);
  return {
    ...(trade && { trade }),
    instruments: changesOf(
      current.instruments.map(({ instrument, price }) => ({ instrument, price: price.kind === 'ProvisionalPrice' ? price.price : undefined })),
      marks.instruments.map(({ instrument, price }) => ({ instrument, price: price.kind === 'Mark' ? price.price : undefined })),
    ),
  };
}
