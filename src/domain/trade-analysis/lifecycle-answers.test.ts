// T10P.3: derive answers what a Trade holds by lifecycle (design record 3.4, 3.5): the nearest expiration, whether it holds a stock and an
// option position, its watched Instruments, and each Execution's effect from Lot matching (design record 3.6).
import { describe, expect, it } from 'vitest';
import { derive, type DerivedTradeState, type TradeAnalysisRecord } from './index.ts';
import { OC_CONTRACT, OC_LEG_ID, OC_PC1, OS_B1, OS_CONTRACT, OS_ES, OS_LEG_ID, OS_S1, ocRecord, osChange, osRecord } from './option-trade.ts';
import { PC1, X1, referenceRecord } from './reference-trade.ts';

function derivedAt(record: TradeAnalysisRecord, valuationDate?: string): DerivedTradeState {
  const result = derive({ record, ...(valuationDate !== undefined && { valuationDate }) });
  if (result.kind !== 'Derived') throw new Error(`expected Derived, got ${JSON.stringify(result)}`);
  return result;
}

// O-S's two contracts bought back by Executions alone.
const OS_B2 = osChange('pc-b2', '2026-10-13T14:00:00Z', 3, 'Buy', '2', '0.60', '0.65');

describe('the nearest expiration, by lifecycle (design 3.4, Q7)', () => {
  it('should give a Planned O-C the nearest date among its Planned Legs contracts, Fri 11-20, status Live on Thu 11-19, with its contract', () => {
    expect(derivedAt(ocRecord(), '2026-11-19').nextExpiration).toEqual({ date: '2026-11-20', status: 'Live', contracts: [OC_CONTRACT] });
  });

  it('should give an Open O-C the nearest date among the contracts held now, DueToday on Fri 11-20 and PastExpiration on Mon 11-23', () => {
    expect(derivedAt(ocRecord([OC_PC1]), '2026-11-20').nextExpiration).toEqual({ date: '2026-11-20', status: 'DueToday', contracts: [OC_CONTRACT] });
    expect(derivedAt(ocRecord([OC_PC1]), '2026-11-23').nextExpiration).toEqual({ date: '2026-11-20', status: 'PastExpiration', contracts: [OC_CONTRACT] });
  });

  it('should give a Closed Trade the last date an Expiration disposed of contracts, and none to a Trade closed only by Executions', () => {
    expect(derivedAt(osRecord([OS_S1, OS_ES]), '2026-11-23').nextExpiration).toEqual({ date: '2026-11-20', status: 'PastExpiration', contracts: [OS_CONTRACT] });
    const byExecutions = derivedAt(osRecord([OS_S1, OS_B2]), '2026-11-19');
    expect(byExecutions.expectedLifecycle).toBe('Closed');
    expect(byExecutions).not.toHaveProperty('nextExpiration');
  });

  it('should give a stock Trade no expiration', () => {
    expect(derivedAt(referenceRecord([]), '2026-10-13')).not.toHaveProperty('nextExpiration');
    expect(derivedAt(referenceRecord([PC1]), '2026-10-13')).not.toHaveProperty('nextExpiration');
  });
});

describe('holds a stock position, holds an option position (design 3.5, Q9)', () => {
  it('should answer option yes and stock no for O-S Planned and Open', () => {
    expect(derivedAt(osRecord())).toMatchObject({ expectedLifecycle: 'Planned', holdsOption: true, holdsStock: false });
    expect(derivedAt(osRecord([OS_S1]))).toMatchObject({ expectedLifecycle: 'Open', holdsOption: true, holdsStock: false });
  });

  it('should answer option yes and stock no for O-S Closed by its Expiration, from what it held over its life', () => {
    expect(derivedAt(osRecord([OS_S1, OS_ES]))).toMatchObject({ expectedLifecycle: 'Closed', holdsOption: true, holdsStock: false });
  });
});

describe('the watched Instruments (design 3.5, Q8)', () => {
  it('should give O-C its call, held and serving its Planned Leg, and XYZ as an Underlying only', () => {
    expect(derivedAt(ocRecord([OC_PC1])).watched).toEqual([
      { instrument: OC_CONTRACT, standing: 'Held', servesPlannedLegs: [OC_LEG_ID] },
      { instrument: { kind: 'Stock', symbol: 'XYZ' }, standing: 'UnderlyingOnly', servesPlannedLegs: [] },
    ]);
  });

  it('should give O-S, Closed by its Expiration, its put held earlier and serving its Planned Leg, and MNO as an Underlying only', () => {
    expect(derivedAt(osRecord([OS_S1, OS_ES])).watched).toEqual([
      { instrument: OS_CONTRACT, standing: 'Held', servesPlannedLegs: [OS_LEG_ID] },
      { instrument: { kind: 'Stock', symbol: 'MNO' }, standing: 'UnderlyingOnly', servesPlannedLegs: [] },
    ]);
  });
});

describe('each Execution effect, from Lot matching (design 3.6)', () => {
  it('should say a buy opens and a sale closes on the D2 Long Stock Trade, and a sale opens and a buy closes on O-S', () => {
    expect(derivedAt(referenceRecord([PC1, X1])).executionEffects).toEqual({ 'ex-1': 'Opens', 'ex-x1': 'Closes' });
    expect(derivedAt(osRecord([OS_S1, OS_B1])).executionEffects).toEqual({ 'ex-pc-s1': 'Opens', 'ex-pc-b1': 'Closes' });
  });
});
