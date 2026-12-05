import { describe, expect, it } from 'vitest';
import type { Instrument } from '../instrument/index.ts';
import { Rational } from '../values/index.ts';
import { derive, type DerivedTradeState, type TradeAnalysisRecord } from './index.ts';
import { evaluate, type ObservationFrame } from './evaluate.ts';
import { OC_CONTRACT, OC_LEG_ID, OC_PC1, OC_PC2, ocChange, ocRecord } from './option-trade.ts';

const XYZ = { kind: 'Stock', symbol: 'XYZ' } as const;
const ABC = { kind: 'Stock', symbol: 'ABC' } as const;
// Thursday 2026-11-19 closes at 21:00Z (16:00 New York).
const THURSDAY = '2026-11-19';
const THURSDAY_CLOSE = '2026-11-19T21:00:00Z';

function derivedAt(record: TradeAnalysisRecord, valuationDate: string): DerivedTradeState {
  const result = derive({ record, valuationDate });
  if (result.kind !== 'Derived') throw new Error(`expected Derived, got ${JSON.stringify(result)}`);
  return result;
}

const frac = (r: Rational) => `${r.numerator}/${r.denominator}`;
const q = (n: bigint, d = 1n) => frac(Rational.of(n, d));

// O-C with its Target changed to the option's own price: Stop XYZ at or below $48.00 (an Underlying-price condition), Target the call at $3.00.
const ocWithOptionTarget = (): TradeAnalysisRecord => {
  const record = ocRecord([OC_PC1, OC_PC2]);
  return { ...record, plan: { ...record.plan, targets: [{ factId: 'target-1', kind: 'StructureValue', price: '3.00' }] } };
};

const missingFrame = (instrument: Instrument): ObservationFrame => ({ instrument, tradingDate: THURSDAY, closeInstant: THURSDAY_CLOSE, resolution: { kind: 'Missing' } });
const markOf = (instrument: Instrument, price: string): ObservationFrame => ({
  instrument,
  tradingDate: THURSDAY,
  closeInstant: THURSDAY_CLOSE,
  resolution: { kind: 'Available', mark: { revisionId: 'mark-rev-1', revisionNumber: 1, price } },
});

describe('one observation per required Instrument (design 4.1)', () => {
  it('should refuse O-C at Thu 11-19 given the XYZ Mark but none for the call', () => {
    const state = derivedAt(ocRecord([OC_PC1, OC_PC2]), THURSDAY);
    expect(() => evaluate({ state, observations: [markOf(XYZ, '52.10')] })).toThrow(/no observation .* the required Instrument/);
  });

  it('should value the call P&L and its option-price Target from the call Mark and its Underlying-price Stop from the XYZ Mark, with the call at 1.35 and XYZ at 52.10', () => {
    const state = derivedAt(ocWithOptionTarget(), THURSDAY);
    const e = evaluate({ state, observations: [markOf(OC_CONTRACT, '1.35'), markOf(XYZ, '52.10')] });
    // 2 contracts x 100 x $1.35, less the $400.00 paid and the $1.30 of opening fees.
    expect(e.marketValue).toEqual({ kind: 'Value', value: Rational.of(270n) });
    expect(e.remainingOpenPnl).toEqual({ kind: 'Value', value: Rational.of(-13130n, 100n) });
    const stop = e.conditions.find((c) => c.role === 'Stop')!;
    const target = e.conditions.find((c) => c.role === 'Target')!;
    if (stop.result.kind !== 'Value' || target.result.kind !== 'Value') throw new Error('expected Values');
    // The Target reads the call: $3.00 less $1.35, over 200 options.
    expect(frac(target.result.value.distance.dollars)).toBe(q(330n));
    expect(target.result.value.evidence).toEqual({ instrument: OC_CONTRACT, date: THURSDAY, mark: { revisionId: 'mark-rev-1', revisionNumber: 1, price: '1.35' } });
    // The Stop reads XYZ: it is $4.10 above its $48.00 trigger, and the call is worth $1.35 at the Stop's reading.
    expect(stop.result.value.status).toBe('Active');
    expect(frac(stop.result.value.distance.dollars)).toBe(q(270n));
    expect(frac(stop.result.value.underlying!.distance)).toBe(q(41n, 10n));
    expect(stop.result.value.evidence).toEqual({ instrument: XYZ, date: THURSDAY, mark: { revisionId: 'mark-rev-1', revisionNumber: 1, price: '52.10' } });
  });

  it('should ignore an observation for an Instrument the Trade does not require', () => {
    const state = derivedAt(ocWithOptionTarget(), THURSDAY);
    const required = [markOf(OC_CONTRACT, '1.35'), markOf(XYZ, '52.10')];
    // An unrelated Instrument with a Mark, and one on another date: neither is read, even to check its date.
    const unrelated = { ...markOf(ABC, '49.00'), tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z' };
    const withExtra = evaluate({ state, observations: [markOf(ABC, '49.00'), ...required, unrelated] });
    expect(withExtra).toEqual(evaluate({ state, observations: required }));
  });

  it('should make only the figures that need a missing Instrument Unavailable, naming that Instrument and its date, per AC-CALC-002', () => {
    const state = derivedAt(ocWithOptionTarget(), THURSDAY);
    const noXyz = { kind: 'Unavailable', reason: 'MarkMissing', instrument: XYZ, date: THURSDAY };
    const noCall = { kind: 'Unavailable', reason: 'MarkMissing', instrument: OC_CONTRACT, date: THURSDAY };

    // XYZ has no Mark: what reads the call alone stays, what reads XYZ is Unavailable naming XYZ.
    const withoutXyz = evaluate({ state, observations: [markOf(OC_CONTRACT, '1.35'), missingFrame(XYZ)] });
    expect(withoutXyz.marketValue).toEqual({ kind: 'Value', value: Rational.of(270n) });
    expect(withoutXyz.realizedToDate.kind).toBe('Value');
    expect(withoutXyz.incrementalRewardToTarget).toEqual({ kind: 'Value', value: Rational.of(330n) });
    expect(withoutXyz.ongoingRiskToStop).toEqual(noXyz);
    expect(withoutXyz.expirationValueAtUnderlyingClose).toEqual(noXyz);
    expect(withoutXyz.conditions.map((c) => [c.role, c.result.kind])).toEqual([['Stop', 'Unavailable'], ['Target', 'Value']]);

    // The call has no Mark: every figure that reads it is Unavailable naming the call, and XYZ's own reading of the Stop stays.
    const withoutCall = evaluate({ state, observations: [missingFrame(OC_CONTRACT), markOf(XYZ, '52.10')] });
    expect(withoutCall.marketValue).toEqual(noCall);
    expect(withoutCall.incrementalRewardToTarget).toEqual(noCall);
    expect(withoutCall.ongoingRiskToStop).toEqual(noCall);
    expect(withoutCall.realizedToDate.kind).toBe('Value');
    expect(withoutCall.expirationValueAtUnderlyingClose.kind).toBe('Value');
    expect(withoutCall.conditions.find((c) => c.role === 'Stop')!.underlyingReading?.status).toBe('Active');
  });

  it('should take its date from the state valuation date when nothing is required, closed or past expiration, report no Instrument, and still report Settlement Due from the Position status', () => {
    // O-C past its expiration on Mon 11-23: no Mark is required, and no observation is given.
    const pastExpiration = evaluate({ state: derivedAt(ocRecord([OC_PC1, OC_PC2]), '2026-11-23'), observations: [] });
    expect(pastExpiration.valuationDate).toBe('2026-11-23');
    expect(pastExpiration.instruments).toEqual([]);
    expect(pastExpiration.currentMarkedPnl).toEqual({ kind: 'Unavailable', reason: 'SettlementDue', instrument: OC_CONTRACT, expiration: '2026-11-20' });
    expect(pastExpiration.settlement).toEqual([{ instrument: OC_CONTRACT, quantity: Rational.of(2n), expiration: '2026-11-20', status: 'Due' }]);

    // O-C sold out on Tue 10-13: nothing is held, so nothing is required.
    const flat = ocRecord([OC_PC1, OC_PC2, ocChange('pc-x2', '2026-10-13T15:00:00Z', 7, 'Sell', '2', '3.00', '0.65')]);
    const closed = evaluate({ state: derivedAt(flat, '2026-10-14'), observations: [] });
    expect(closed.valuationDate).toBe('2026-10-14');
    expect(closed.instruments).toEqual([]);
    expect(closed.currentMarkedPnl).toEqual({ kind: 'NotApplicable', reason: 'NoRemainingPosition' });
    expect(closed.settlement).toEqual([]);
  });
});

describe('each Instrument price and source (design 4.2)', () => {
  it('should give one entry per required Instrument: held, with the Planned Legs it serves, or an Underlying only', () => {
    const state = derivedAt(ocWithOptionTarget(), THURSDAY);
    const e = evaluate({ state, observations: [markOf(XYZ, '52.10'), markOf(OC_CONTRACT, '1.35')] });
    // In the order derive requires them: the call, then its Underlying.
    expect(e.instruments.map(({ instrument, standing, servesPlannedLegs }) => ({ instrument, standing, servesPlannedLegs }))).toEqual([
      { instrument: OC_CONTRACT, standing: 'Held', servesPlannedLegs: [OC_LEG_ID] },
      { instrument: XYZ, standing: 'UnderlyingOnly', servesPlannedLegs: [] },
    ]);
  });

  it('should give a Mark session, source and revision', () => {
    const state = derivedAt(ocWithOptionTarget(), THURSDAY);
    const saved = (instrument: Instrument, mark: { readonly source: 'Manual' | { readonly provider: string }; readonly revisionId: string; readonly revisionNumber: number; readonly price: string }): ObservationFrame => ({
      instrument,
      tradingDate: THURSDAY,
      closeInstant: THURSDAY_CLOSE,
      resolution: { kind: 'Available', mark },
    });
    const e = evaluate({
      state,
      observations: [
        saved(OC_CONTRACT, { source: 'Manual', revisionId: 'call-rev-2', revisionNumber: 2, price: '1.35' }),
        saved(XYZ, { source: { provider: 'marketdata-app' }, revisionId: 'xyz-rev-1', revisionNumber: 1, price: '52.10' }),
      ],
    });
    expect(e.instruments.map((i) => i.price)).toEqual([
      { kind: 'Mark', session: THURSDAY, source: 'Manual', revisionId: 'call-rev-2', revisionNumber: 2, price: '1.35' },
      { kind: 'Mark', session: THURSDAY, source: { provider: 'marketdata-app' }, revisionId: 'xyz-rev-1', revisionNumber: 1, price: '52.10' },
    ]);
  });

  it('should give a Provisional Price as its own kind with its time, never as a Mark', () => {
    const state = derivedAt(ocWithOptionTarget(), THURSDAY);
    // Thu 11-19 at 10:12 New York, after "Get latest prices": the call has a Provisional Price, XYZ its Thursday Mark.
    const observedAt = '2026-11-19T15:12:00Z';
    const e = evaluate({
      state,
      observations: [{ kind: 'ProvisionalPrice', instrument: OC_CONTRACT, tradingDate: THURSDAY, asOf: '2026-11-19T15:15:00Z', price: '1.60', observedAt }, markOf(XYZ, '52.10')],
    });
    expect(e.instruments[0]!.price).toEqual({ kind: 'ProvisionalPrice', price: '1.60', observedAt });
    expect(e.instruments[1]!.price).toMatchObject({ kind: 'Mark', price: '52.10' });
    // The figures are valued from it: 2 contracts x 100 x $1.60, with the price and its time as the evidence, and no Mark revision.
    expect(e.marketValue).toEqual({ kind: 'Value', value: Rational.of(320n) });
    const target = e.conditions.find((c) => c.role === 'Target')!;
    if (target.result.kind !== 'Value') throw new Error('expected a Value');
    expect(target.result.value.evidence.mark).toEqual({ price: '1.60', observedAt });
  });

  it('should give why there is none, not saved yet, acknowledged unavailable or outside coverage, with the latest older Mark as context', () => {
    const state = derivedAt(ocWithOptionTarget(), THURSDAY);
    const older = { tradingDate: '2026-11-18', price: '1.20', revisionId: 'call-rev-1', revisionNumber: 1, closeInstant: '2026-11-18T21:00:00Z' };
    const olderXyz = { ...older, price: '51.40', revisionId: 'xyz-rev-1' };
    const e = evaluate({
      state,
      observations: [
        { instrument: OC_CONTRACT, tradingDate: THURSDAY, closeInstant: THURSDAY_CLOSE, resolution: { kind: 'Missing', stale: older } },
        { instrument: XYZ, tradingDate: THURSDAY, closeInstant: THURSDAY_CLOSE, resolution: { kind: 'AcknowledgedUnavailable', stale: olderXyz } },
      ],
    });
    expect(e.instruments.map((i) => i.price)).toEqual([
      { kind: 'None', reason: 'NotSavedYet', olderMark: older },
      { kind: 'None', reason: 'AcknowledgedUnavailable', olderMark: olderXyz },
    ]);
    // With no older Mark there is no context, and outside session-policy coverage there is no session to have one.
    const bare = evaluate({ state, observations: [missingFrame(OC_CONTRACT), missingFrame(XYZ)] });
    expect(bare.instruments.map((i) => i.price)).toEqual([{ kind: 'None', reason: 'NotSavedYet' }, { kind: 'None', reason: 'NotSavedYet' }]);
    const uncovered = evaluate({ state, observations: [{ kind: 'NotCovered', instrument: OC_CONTRACT, date: THURSDAY }, { kind: 'NotCovered', instrument: XYZ, date: THURSDAY }] });
    expect(uncovered.instruments.map((i) => i.price)).toEqual([{ kind: 'None', reason: 'OutsideCoverage' }, { kind: 'None', reason: 'OutsideCoverage' }]);
  });
});
