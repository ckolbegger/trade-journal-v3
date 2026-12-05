import type { OptionInstrument, StockInstrument } from '../instrument/index.ts';
import { parseDecimal, Rational } from '../values/index.ts';

// What a Trade plans, holds or traded, structured so the UI formats it as one short text (plan section 2a). Later
// deliverables add variants without changing these. Never stored.
export type TradeSummary =
  | {
      readonly kind: 'Stock';
      readonly direction: 'Long';
      readonly quantity: Rational;
      readonly price: Rational;
    }
  // One option contract held long or short; the premium is the Trade's net cost, not part of the summary (A119).
  | {
      readonly kind: 'Option';
      readonly direction: 'Long' | 'Short';
      readonly contracts: Rational;
      readonly expiration: string;
      readonly strike: string;
      readonly right: 'Call' | 'Put';
    };

const decimal = (text: string): Rational => {
  const parsed = parseDecimal(text);
  if (!parsed.ok) throw new Error(`not a decimal: ${text}`);
  return parsed.value;
};

const sum = (values: readonly Rational[]) => values.reduce((a, b) => a.add(b), Rational.of(0n));

const magnitude = (value: Rational) => (value.compare(Rational.of(0n)) < 0 ? Rational.of(0n).sub(value) : value);

const optionSummary = (instrument: OptionInstrument, direction: 'Long' | 'Short', contracts: Rational): TradeSummary => ({
  kind: 'Option',
  direction,
  contracts,
  expiration: instrument.expiration,
  strike: instrument.strike,
  right: instrument.right,
});

// The Trade Summary by lifecycle (design record 3.7), named by the contract its first Planned Leg names (an option's direction and contracts,
// otherwise Long Stock), fees excluded. Planned: the Planned Legs' total quantity at the first Leg's intended entry. Open: what is held at the
// quantity-weighted open Lot price, an option's contracts long or short by their sign. Closed: what was entered, every Buy of a stock at its
// quantity-weighted price (Sells are not entered quantity), an option's entering Executions by the Leg's side. None without that quantity.
// What it reads of derive's answer, stated here so that derive can call it (a Trade Analysis file that imports derive.ts cannot be imported by it).
export function tradeSummaryOf(
  lifecycle: 'Planned' | 'Open' | 'Closed' | 'Abandoned',
  plannedLegs: readonly {
    readonly side: 'Long' | 'Short';
    readonly instrument: StockInstrument | OptionInstrument;
    readonly plannedQuantity: Rational;
    readonly intendedEntry: Rational;
  }[],
  facts: readonly { readonly action: 'Buy' | 'Sell'; readonly quantity: string; readonly price: string }[],
  positions: readonly { readonly openLots: readonly { readonly quantity: Rational; readonly price: Rational }[] }[],
): TradeSummary | undefined {
  const first = plannedLegs[0]!;
  const zero = Rational.of(0n);
  if (first.instrument.kind === 'Option') {
    if (lifecycle === 'Planned') return optionSummary(first.instrument, first.side, sum(plannedLegs.map((l) => l.plannedQuantity)));
    if (lifecycle === 'Closed') {
      const entered = sum(facts.filter((fact) => fact.action === (first.side === 'Long' ? 'Buy' : 'Sell')).map((fact) => decimal(fact.quantity)));
      return entered.compare(zero) === 0 ? undefined : optionSummary(first.instrument, first.side, entered);
    }
    const held = sum(positions.flatMap((p) => p.openLots).map((lot) => lot.quantity));
    return held.compare(zero) === 0 ? undefined : optionSummary(first.instrument, held.compare(zero) < 0 ? 'Short' : 'Long', magnitude(held));
  }
  if (lifecycle === 'Planned') return { kind: 'Stock', direction: 'Long', quantity: sum(plannedLegs.map((l) => l.plannedQuantity)), price: first.intendedEntry };
  const traded =
    lifecycle === 'Closed'
      ? facts.filter((fact) => fact.action === 'Buy').map((fact) => ({ quantity: decimal(fact.quantity), price: decimal(fact.price) }))
      : positions.flatMap((p) => p.openLots);
  const quantity = sum(traded.map((t) => t.quantity));
  if (quantity.compare(zero) === 0) return undefined;
  return { kind: 'Stock', direction: 'Long', quantity, price: sum(traded.map((t) => t.quantity.mul(t.price))).div(quantity) };
}
