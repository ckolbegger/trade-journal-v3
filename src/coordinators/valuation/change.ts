import { instrumentKey, type Instrument } from '../../domain/instrument/index.ts';
import type { TradeEvaluation } from '../../domain/trade-analysis/index.ts';
import { parseDecimal, type Rational } from '../../domain/values/index.ts';

// One Instrument's Change: its price now less its price before, in dollars (the Marks table's Change cell). An Instrument with no Change has no entry.
export interface InstrumentChange {
  readonly instrumentKey: string;
  readonly dollars: Rational;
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

// While `current` is valued from Provisional Prices (T11.36-D11): each Instrument's Provisional Price minus the Mark `marks` holds for it. An
// Instrument valued from its Mark has no Change.
export const provisionalChangesOf = (current: TradeEvaluation, marks: TradeEvaluation): readonly InstrumentChange[] =>
  changesOf(
    current.instruments.map(({ instrument, price }) => ({ instrument, price: price.kind === 'ProvisionalPrice' ? price.price : undefined })),
    marks.instruments.map(({ instrument, price }) => ({ instrument, price: price.kind === 'Mark' ? price.price : undefined })),
  );
