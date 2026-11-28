import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { nyseSessionCalendar } from '../../src/market-data/session-calendar';
import {
  abs,
  add,
  cmp,
  div,
  ExactNumber,
  fromDecimalString,
  fromInteger,
  isPositive,
  mul,
  sub,
} from '../../src/shared/exact-number';
import { assessTradePlan } from '../../src/trade-analysis/assess-plan';
import { deriveTradePosition } from '../../src/trade-analysis/derive';
import { evaluateTrade } from '../../src/trade-analysis/evaluate';
import { replayTrade } from '../../src/trade-analysis/replay';
import { makeExecution, makeMark, ser } from '../helpers/builders';

describe('TradeAnalysis single-leg options property invariants', () => {
  it('conserves FIFO opening & disposal fees exactly across arbitrary Long Call and Short Put closes', () => {
    const tradeArb = fc.record({
      side: fc.constantFrom<'Long' | 'Short'>('Long', 'Short'),
      right: fc.constantFrom<'Call' | 'Put'>('Call', 'Put'),
      openQty1: fc.integer({ min: 1, max: 10 }),
      openQty2: fc.integer({ min: 1, max: 10 }),
      openPriceCents1: fc.integer({ min: 50, max: 2000 }),
      openPriceCents2: fc.integer({ min: 50, max: 2000 }),
      openFeeCents1: fc.integer({ min: 0, max: 500 }),
      openFeeCents2: fc.integer({ min: 0, max: 500 }),
      closeRatioPct: fc.integer({ min: 10, max: 100 }),
      closePriceCents: fc.integer({ min: 10, max: 2500 }),
      closeFeeCents: fc.integer({ min: 0, max: 500 }),
    });

    fc.assert(
      fc.property(tradeArb, (cfg) => {
        const totalOpen = cfg.openQty1 + cfg.openQty2;
        const closeQty = Math.max(1, Math.floor((totalOpen * cfg.closeRatioPct) / 100));
        const openSide = cfg.side === 'Long' ? 'Buy' : 'Sell';
        const closeSide = cfg.side === 'Long' ? 'Sell' : 'Buy';
        const derived = deriveTradePosition({
          storedLifecycleState: closeQty === totalOpen ? 'Closed' : 'Open',
          plan: {
            instrumentKind: 'Option',
            positionSide: cfg.side,
            multiplier: 100,
            optionContract: {
              underlyingSymbol: 'TEST',
              expirationDate: '2026-12-18',
              strike: ser('100'),
              right: cfg.right,
              multiplier: 100,
              occKey: `TEST261218${cfg.right[0]}00100000`,
            },
            plannedQuantity: ser(String(totalOpen)),
            intendedEntryPrice: ser((cfg.openPriceCents1 / 100).toFixed(2)),
            stopPrice: ser(cfg.side === 'Long' ? '0.10' : '30.00'),
            targetPrice: ser(cfg.side === 'Long' ? '30.00' : '0.05'),
          },
          executions: [
            makeExecution({
              id: 'o1',
              side: openSide,
              quantity: String(cfg.openQty1),
              fillPrice: (cfg.openPriceCents1 / 100).toFixed(2),
              fee: (cfg.openFeeCents1 / 100).toFixed(2),
              economicTime: '2026-11-02T14:00:00.000Z',
              recordedSequence: 2,
            }),
            makeExecution({
              id: 'o2',
              side: openSide,
              quantity: String(cfg.openQty2),
              fillPrice: (cfg.openPriceCents2 / 100).toFixed(2),
              fee: (cfg.openFeeCents2 / 100).toFixed(2),
              economicTime: '2026-11-03T14:00:00.000Z',
              recordedSequence: 3,
            }),
            makeExecution({
              id: 'c1',
              side: closeSide,
              quantity: String(closeQty),
              fillPrice: (cfg.closePriceCents / 100).toFixed(2),
              fee: (cfg.closeFeeCents / 100).toFixed(2),
              economicTime: '2026-11-04T14:00:00.000Z',
              recordedSequence: 4,
            }),
          ],
          calendar: nyseSessionCalendar,
        });

        const fees = derived.feeReconciliation;
        expect(add(fees.openingFeesAllocated, fees.openingFeesUnconsumed)).toEqual(
          fees.openingFeesIncurred,
        );
        expect(fees.disposalFeesAllocated).toEqual(fees.disposalFeesIncurred);
        expect(derived.openShares).toEqual(fromInteger(totalOpen - closeQty));
        expect(derived.lotMatches.reduce((acc, m) => add(acc, m.matchedQuantity), fromInteger(0))).toEqual(
          fromInteger(closeQty),
        );

        const fromFirst = Math.min(closeQty, cfg.openQty1);
        const fromSecond = closeQty - fromFirst;
        const cents = (c: number) => div(fromInteger(c), fromInteger(100));
        const mult = fromInteger(cfg.side === 'Long' ? 100 : -100);
        const closeP = cents(cfg.closePriceCents);
        const gross1 = mul(mul(sub(closeP, cents(cfg.openPriceCents1)), fromInteger(fromFirst)), mult);
        const gross2 = mul(mul(sub(closeP, cents(cfg.openPriceCents2)), fromInteger(fromSecond)), mult);
        const fee1 = div(mul(cents(cfg.openFeeCents1), fromInteger(fromFirst)), fromInteger(cfg.openQty1));
        const fee2 = div(mul(cents(cfg.openFeeCents2), fromInteger(fromSecond)), fromInteger(cfg.openQty2));
        const expectedRealizedPnl = sub(sub(sub(add(gross1, gross2), fee1), fee2), cents(cfg.closeFeeCents));
        expect(derived.realizedPnl).toEqual(expectedRealizedPnl);
      }),
      { numRuns: 60 },
    );
  });

  it('maintains OR boundary non-negativity and positive 1R for Long Call dual-condition plans', () => {
    const planArb = fc.record({
      qty: fc.integer({ min: 1, max: 10 }),
      entryCents: fc.integer({ min: 200, max: 1500 }),
      optStopPct: fc.integer({ min: 20, max: 80 }),
      optTargetPct: fc.integer({ min: 120, max: 300 }),
      markOptCents: fc.integer({ min: 50, max: 3500 }),
      markUndCents: fc.integer({ min: 5000, max: 22000 }),
    });

    fc.assert(
      fc.property(planArb, (p) => {
        const entry = (p.entryCents / 100).toFixed(2);
        const optStop = Math.max(0.05, (p.entryCents * p.optStopPct) / 10000).toFixed(2);
        const optTarget = ((p.entryCents * p.optTargetPct) / 10000).toFixed(2);
        const assessed = assessTradePlan({
          strategyProductKey: 'long-call',
          symbol: 'NVDA',
          quantity: String(p.qty),
          intendedEntryPrice: entry,
          contractMode: 'Exact',
          expirationDate: '2026-12-18',
          strike: '150',
          optionStopPrice: optStop,
          underlyingStopPrice: '130.00',
          optionTargetPrice: optTarget,
          underlyingTargetPrice: '185.00',
        });
        expect(assessed.status).toBe('Accepted');
        if (assessed.status !== 'Accepted') return;

        expect(isPositive(assessed.baseline.originalPlannedRisk)).toBe(true);
        const derived = deriveTradePosition({
          storedLifecycleState: 'Open',
          plan: {
            strategyProductKey: 'long-call',
            instrumentKind: 'Option',
            positionSide: 'Long',
            multiplier: 100,
            optionContract: assessed.optionContract,
            plannedQuantity: ExactNumber.toJSON(assessed.quantity),
            intendedEntryPrice: ExactNumber.toJSON(assessed.intendedEntryPrice),
            stopPrice: ExactNumber.toJSON(assessed.stopPrice),
            targetPrice: ExactNumber.toJSON(assessed.targetPrice),
            planConditions: assessed.conditions,
          },
          originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
          executions: [
            makeExecution({
              side: 'Buy',
              quantity: String(p.qty),
              fillPrice: entry,
              fee: '0',
              economicTime: '2026-11-04T15:00:00.000Z',
            }),
          ],
        });

        const ev = evaluateTrade({
          derived,
          plan: {
            instrumentKind: 'Option',
            positionSide: 'Long',
            multiplier: 100,
            optionContract: assessed.optionContract,
            stopPrice: ExactNumber.toJSON(assessed.stopPrice),
            targetPrice: ExactNumber.toJSON(assessed.targetPrice),
            planConditions: assessed.conditions,
          },
          originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
          expectedSessionDate: '2026-11-12',
          todayMark: {
            sessionDate: '2026-11-12',
            price: ExactNumber.toJSON(fromDecimalString((p.markUndCents / 100).toFixed(2))),
          },
          priorMark: null,
          todayOptionMark: {
            sessionDate: '2026-11-12',
            price: ExactNumber.toJSON(fromDecimalString((p.markOptCents / 100).toFixed(2))),
          },
          priorOptionMark: null,
          todayUnavailableAcknowledged: false,
          todayOptionUnavailableAcknowledged: false,
          calendar: nyseSessionCalendar,
        });

        expect(ev.availability).toBe('Available');
        if (ev.availability !== 'Available') return;

        const anyStopBreached = ev.stopConditions.some((s) => s.status === 'Breached');
        expect(ev.stopCondition.status === 'Breached').toBe(anyStopBreached);
        if (anyStopBreached) {
          expect(cmp(ev.stopCondition.overrunDollars!, fromInteger(0)) >= 0).toBe(true);
        }
        expect(cmp(ev.worstCaseRisk, fromInteger(0)) >= 0).toBe(true);

        const cents = (c: number) => div(fromInteger(c), fromInteger(100));
        const entryRat = cents(p.entryCents);
        const optStopRat = fromDecimalString(optStop);
        const markOptRat = cents(p.markOptCents);
        const markUndRat = cents(p.markUndCents);
        const qtyMult = fromInteger(p.qty * 100);
        const expectedCombinedPnl = mul(sub(markOptRat, entryRat), qtyMult);
        expect(ev.combinedPnl).toEqual(expectedCombinedPnl);

        const optStopImpact = sub(mul(sub(optStopRat, entryRat), qtyMult), expectedCombinedPnl);
        const undStopIntrinsic = fromInteger(0); // Call strike 150 at underlying stop 130 -> $0 intrinsic
        const undStopImpact = sub(mul(sub(undStopIntrinsic, entryRat), qtyMult), expectedCombinedPnl);

        expect(ev.stopConditions.find((c) => c.id === 'cond-stop-o')?.impactDollars).toEqual(optStopImpact);
        expect(ev.stopConditions.find((c) => c.id === 'cond-stop-u')?.impactDollars).toEqual(undStopImpact);

        const optBreached = cmp(markOptRat, optStopRat) <= 0;
        const undBreached = cmp(markUndRat, fromInteger(130)) <= 0;
        let expectedNearestImpact: ReturnType<typeof fromInteger>;
        if (optBreached && !undBreached) {
          expectedNearestImpact = optStopImpact;
        } else if (undBreached && !optBreached) {
          expectedNearestImpact = undStopImpact;
        } else if (optBreached && undBreached) {
          const optOverrun = cmp(optStopImpact, fromInteger(0)) > 0 ? optStopImpact : fromInteger(0);
          const undOverrun = cmp(undStopImpact, fromInteger(0)) > 0 ? undStopImpact : fromInteger(0);
          expectedNearestImpact = cmp(undOverrun, optOverrun) > 0 ? undStopImpact : optStopImpact;
        } else {
          expectedNearestImpact = cmp(abs(undStopImpact), abs(optStopImpact)) < 0 ? undStopImpact : optStopImpact;
        }
        expect(ev.stopCondition.impactDollars).toEqual(expectedNearestImpact);
      }),
      { numRuns: 50 },
    );
  });

  it('preserves exact Rational parity between evaluateTrade and replayTrade openPnl and stopOverrun across Long Call and Short Put inputs', () => {
    const arb = fc.record({
      qty: fc.integer({ min: 1, max: 5 }),
      side: fc.constantFrom<'Long' | 'Short'>('Long', 'Short'),
      entryCents: fc.integer({ min: 300, max: 1200 }),
      markCents: fc.integer({ min: 50, max: 2000 }),
    });
    fc.assert(
      fc.property(arb, (cfg) => {
        const isLong = cfg.side === 'Long';
        const entry = (cfg.entryCents / 100).toFixed(2);
        const optStop = isLong
          ? Math.max(0.05, (cfg.entryCents * 0.5) / 100).toFixed(2)
          : ((cfg.entryCents * 1.5) / 100).toFixed(2);
        const optTarget = isLong
          ? ((cfg.entryCents * 2) / 100).toFixed(2)
          : Math.max(0.05, (cfg.entryCents * 0.2) / 100).toFixed(2);
        const markOpt = (cfg.markCents / 100).toFixed(2);
        const assessed = assessTradePlan({
          strategyProductKey: isLong ? 'long-call' : 'cash-secured-put',
          symbol: 'TEST',
          quantity: String(cfg.qty),
          intendedEntryPrice: entry,
          contractMode: 'Exact',
          expirationDate: '2026-12-18',
          strike: '100',
          optionStopPrice: optStop,
          optionTargetPrice: optTarget,
        });
        if (assessed.status !== 'Accepted') return;

        const execs = [
          makeExecution({
            side: isLong ? 'Buy' : 'Sell',
            quantity: String(cfg.qty),
            fillPrice: entry,
            fee: '0',
            economicTime: '2026-11-04T15:00:00.000Z',
          }),
        ];
        const plan = {
          strategyProductKey: isLong ? 'long-call' : 'cash-secured-put',
          instrumentKind: 'Option' as const,
          positionSide: cfg.side,
          multiplier: 100 as const,
          optionContract: assessed.optionContract,
          plannedQuantity: ExactNumber.toJSON(assessed.quantity),
          intendedEntryPrice: ExactNumber.toJSON(assessed.intendedEntryPrice),
          stopPrice: ExactNumber.toJSON(assessed.stopPrice),
          targetPrice: ExactNumber.toJSON(assessed.targetPrice),
          planConditions: assessed.conditions,
        };
        const derived = deriveTradePosition({
          storedLifecycleState: 'Open',
          plan,
          originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
          executions: execs,
        });
        const ev = evaluateTrade({
          derived,
          plan,
          originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
          expectedSessionDate: '2026-11-05',
          entrySessionDate: '2026-11-04',
          todayMark: { sessionDate: '2026-11-05', price: ser('100.00') },
          priorMark: null,
          todayOptionMark: { sessionDate: '2026-11-05', price: ser(markOpt) },
          priorOptionMark: null,
          todayUnavailableAcknowledged: false,
          todayOptionUnavailableAcknowledged: false,
          calendar: nyseSessionCalendar,
        });
        const replay = replayTrade({
          tradeId: 'trd-prop-parity',
          symbol: 'TEST',
          instrumentKind: 'Option',
          positionSide: cfg.side,
          multiplier: 100,
          optionContract: assessed.optionContract,
          plan,
          originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
          originalPlannedReward: ExactNumber.toJSON(assessed.baseline.originalPlannedReward!),
          sessions: ['2026-11-04', '2026-11-05'],
          reviewDate: '2026-11-05',
          executions: execs,
          effectiveMarks: [makeMark({ symbol: 'TEST', sessionDate: '2026-11-05', price: '100.00' })],
          effectiveOptionMarks: [
            makeMark({ symbol: assessed.optionContract!.occKey, sessionDate: '2026-11-05', price: markOpt }),
          ],
          acknowledgedUnavailableDates: [],
          reviewActions: [],
          calendar: nyseSessionCalendar,
        });

        expect(ev.availability).toBe('Available');
        if (ev.availability !== 'Available') return;
        const point = replay.sessions[1]!;
        expect(point.totalPnl).toEqual(ev.combinedPnl);
        expect(point.stopOverrun).toEqual(ev.stopCondition.overrunDollars);
      }),
      { numRuns: 40 },
    );
  });
});
