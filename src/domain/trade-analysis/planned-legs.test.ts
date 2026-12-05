// T10P.2: derive answers the Plan's intent as Planned Legs and what is held as Instrument Positions linked to them (design record 3.2).
import { describe, expect, expectTypeOf, it } from 'vitest';
import { Rational } from '../values/index.ts';
import { derive, holdingsOf, type DerivedHoldings, type DerivedTradeState, type DerivationResult, type IncoherentFacts, type IncoherentHoldings, type TradeAnalysisRecord } from './index.ts';
import type { Holdings } from './derive.ts';
import { OS_CONTRACT, OS_ES, OS_LEG_ID, OS_S1, osRecord } from './option-trade.ts';
import { LEG_ID, PC1, PC2, PC3, X1, referenceRecord } from './reference-trade.ts';

function derivedAt(record: TradeAnalysisRecord, valuationDate?: string): DerivedTradeState {
  const result = derive({ record, ...(valuationDate !== undefined && { valuationDate }) });
  if (result.kind !== 'Derived') throw new Error(`expected Derived, got ${JSON.stringify(result)}`);
  return result;
}

const fulfillmentOf = (record: TradeAnalysisRecord) => derivedAt(record).plannedLegs.map((leg) => leg.fulfillment);

describe('Planned Legs (design 3.2)', () => {
  it('should give O-S Planned Leg its id, its role Short Put, its exact contract, side Short, planned quantity unsigned and intended entry', () => {
    // The stored fact keeps its signed quantity (-2); the answer gives the magnitude with the side.
    expect(derivedAt(osRecord()).plannedLegs).toEqual([
      {
        plannedLegId: OS_LEG_ID,
        role: { side: 'Short', instrument: 'Put' },
        instrument: OS_CONTRACT,
        side: 'Short',
        plannedQuantity: Rational.of(2n),
        intendedEntry: Rational.of(6n, 5n),
        fulfillment: expect.any(String) as unknown,
      },
    ]);
  });

  it('should give each Planned Leg its fulfillment: Unfilled before any Execution, PartiallyFilled and FilledAsPlanned through D2 scale-in, FilledWithDeviation for D6 shortfall', () => {
    expect(fulfillmentOf(referenceRecord([]))).toEqual(['Unfilled']);
    expect(fulfillmentOf(referenceRecord([PC1]))).toEqual(['PartiallyFilled']);
    expect(fulfillmentOf(referenceRecord([PC1, PC2]))).toEqual(['FilledAsPlanned']);
    expect(fulfillmentOf(referenceRecord([PC1, PC2, PC3]))).toEqual(['FilledWithDeviation']);
    expect(fulfillmentOf(referenceRecord([PC1, X1]))).toEqual(['FilledWithDeviation']);
  });

  it('should carry the Planned Legs on IncoherentFacts, without a fulfillment, for a Trade whose facts cannot be replayed', () => {
    const result: DerivationResult = derive({ record: referenceRecord([PC1, PC1]) });
    if (result.kind !== 'IncoherentFacts') throw new Error(`expected IncoherentFacts, got ${result.kind}`);
    expect(result.plannedLegs).toEqual([
      {
        plannedLegId: LEG_ID,
        role: { side: 'Long', instrument: 'Stock' },
        instrument: { kind: 'Stock', symbol: 'XYZ' },
        side: 'Long',
        plannedQuantity: Rational.of(100n),
        intendedEntry: Rational.of(50n),
      },
    ]);
  });
});

describe('Instrument Positions linked to the Planned Legs (design 3.2)', () => {
  it('should give O-S short put Position the id of the Planned Leg its sale to open served', () => {
    expect(derivedAt(osRecord([OS_S1])).positions.map((p) => p.servesPlannedLegs)).toEqual([[OS_LEG_ID]]);
  });

  it('should give O-S put Position, back at 0 after its Expiration is recorded, the id of the Planned Leg it served', () => {
    const positions = derivedAt(osRecord([OS_S1, OS_ES])).positions;
    expect(positions.map((p) => p.quantity)).toEqual([Rational.of(0n)]);
    expect(positions.map((p) => p.servesPlannedLegs)).toEqual([[OS_LEG_ID]]);
  });
});

// T10P.2-B1: the type is the behaviour under test, so this case is checked by `npm run typecheck`; the runtime assertions only prove the three answers' kinds.
describe('holdingsOf types (T10P.2-B1)', () => {
  it('should type holdingsOf result as Holdings for an un-narrowed DerivationResult, DerivedHoldings for a Derived one and IncoherentHoldings for IncoherentFacts', () => {
    const derived: DerivedTradeState = derivedAt(osRecord());
    const incoherent: IncoherentFacts = { kind: 'IncoherentFacts', findings: [], plannedLegs: derived.plannedLegs };
    const unnarrowed: DerivationResult = derive({ record: osRecord() });
    expectTypeOf(holdingsOf(unnarrowed)).toEqualTypeOf<Holdings>();
    expectTypeOf(holdingsOf(derived)).toEqualTypeOf<DerivedHoldings>();
    expectTypeOf(holdingsOf(incoherent)).toEqualTypeOf<IncoherentHoldings>();
    expect(holdingsOf(unnarrowed).kind).toBe('Derived');
    expect(holdingsOf(incoherent).kind).toBe('IncoherentFacts');
  });
});
