// T10P.4: derive builds the Trade Summary by lifecycle (design record 3.7; decision 48): what the Trade plans, holds or traded, as one value
// every view carries.
import { describe, expect, it } from 'vitest';
import { derive, type DerivedTradeState, type TradeAnalysisRecord } from './index.ts';
import { OC_CONTRACT, OC_PC1, OC_X1, OS_CONTRACT, OS_S1, ocRecord, osRecord } from './option-trade.ts';
import { PC1, PC2, X1, X2, referenceRecord } from './reference-trade.ts';
import { Rational } from '../values/index.ts';

function derivedOf(record: TradeAnalysisRecord): DerivedTradeState {
  const result = derive({ record });
  if (result.kind !== 'Derived') throw new Error(`expected Derived, got ${JSON.stringify(result)}`);
  return result;
}

const stock = (quantity: Rational, price: Rational) => ({ kind: 'Stock', direction: 'Long', quantity, price });

describe('the Trade Summary by lifecycle (design 3.7)', () => {
  it('should give a Planned Trade its planned quantity at the intended entry', () => {
    expect(derivedOf(referenceRecord([])).summary).toEqual(stock(Rational.of(100n), Rational.of(50n)));
  });

  it("should give O-C its Option summary, direction contracts expiration strike and right, Planned, Open and Closed", () => {
    const option = (direction: 'Long' | 'Short', contracts: bigint, contract: typeof OC_CONTRACT) => ({
      kind: 'Option', direction, contracts: Rational.of(contracts), expiration: contract.expiration, strike: contract.strike, right: contract.right,
    });
    // O-C plans 2 contracts; 1 is bought, and 1 sold, so it is Closed having entered 1.
    expect(derivedOf(ocRecord()).summary).toEqual(option('Long', 2n, OC_CONTRACT));
    expect(derivedOf(ocRecord([OC_PC1])).summary).toEqual(option('Long', 1n, OC_CONTRACT));
    const closed = derivedOf(ocRecord([OC_PC1, OC_X1]));
    expect(closed.expectedLifecycle).toBe('Closed');
    expect(closed.summary).toEqual(option('Long', 1n, OC_CONTRACT));
    // O-S sells 2 contracts, so it is Short at every lifecycle that has a summary.
    expect(derivedOf(osRecord()).summary).toEqual(option('Short', 2n, OS_CONTRACT));
    expect(derivedOf(osRecord([OS_S1])).summary).toEqual(option('Short', 2n, OS_CONTRACT));
  });

  it("should give a Closed Trade what it traded at its average entry price", () => {
    // T-A: 60 @ 50.10 and 40 @ 50.30 bought, 100 sold: every Buy at its quantity-weighted price, Sells excluded.
    const closed = derivedOf(referenceRecord([PC1, PC2, X1, X2], 'Closed'));
    expect(closed.expectedLifecycle).toBe('Closed');
    expect(closed.summary).toEqual(stock(Rational.of(100n), Rational.of(2509n, 50n)));
  });

  it("should give an Open Trade what it holds at the open Lots' average price", () => {
    // 60 @ 50.10, then 40 @ 50.30: 100 @ 50.18; then 30 sold from the oldest Lot leaves 70 at the open Lots' average.
    expect(derivedOf(referenceRecord([PC1])).summary).toEqual(stock(Rational.of(60n), Rational.of(501n, 10n)));
    expect(derivedOf(referenceRecord([PC1, PC2])).summary).toEqual(stock(Rational.of(100n), Rational.of(2509n, 50n)));
    expect(derivedOf(referenceRecord([PC1, PC2, X1])).summary).toEqual(stock(Rational.of(70n), Rational.of(703n, 14n)));
  });
});
