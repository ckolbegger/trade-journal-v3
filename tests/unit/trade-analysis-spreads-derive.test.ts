import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { nyseSessionCalendar } from '../../src/market-data/session-calendar';
import { assessTradePlan } from '../../src/trade-analysis/assess-plan';
import { deriveTradePosition } from '../../src/trade-analysis/derive';
import { ExactNumber, add, cmp, fromInteger, sub } from '../../src/shared/exact-number';
import { buildValidatedOptionContractSpec } from '../../src/shared/instrument';
import { makeExecution, ser } from '../helpers/builders';

function assessCallDebitPlan(qty = '2') {
  const res = assessTradePlan({
    strategyProductKey: 'vertical-call-debit-spread',
    symbol: 'AAPL',
    quantity: qty,
    intendedEntryPrice: '3.00',
    expirationDate: '2026-12-18',
    lowerStrike: '100',
    higherStrike: '110',
    spreadStopPrice: '1.50',
    spreadTargetPrice: '7.00',
  });
  if (res.status !== 'Accepted') {
    throw new Error(`Expected Accepted plan: ${JSON.stringify(res.errors)}`);
  }
  return {
    strategyProductKey: 'vertical-call-debit-spread',
    instrumentKind: res.instrumentKind,
    positionSide: res.positionSide,
    multiplier: res.multiplier,
    optionContract: null,
    plannedLegs: res.plannedLegs!,
    structureCashflow: res.structureCashflow!,
    plannedQuantity: ExactNumber.toJSON(res.quantity),
    intendedEntryPrice: ExactNumber.toJSON(res.intendedEntryPrice),
    stopPrice: ExactNumber.toJSON(res.stopPrice),
    targetPrice: ExactNumber.toJSON(res.targetPrice),
    planConditions: res.conditions,
    oneR: ExactNumber.toJSON(res.baseline.originalPlannedRisk),
  };
}

describe('D11-04: Multi-leg deriveTradePosition (Per-Leg FIFO, AC-POS-005 Q3, Balanced Core Q4)', () => {
  it('isolates FIFO queues per (occKey, side) so Buy-to-Open and Sell-to-Open spread legs never match each other', () => {
    const plan = assessCallDebitPlan('2');
    const c100 = plan.plannedLegs[0]!.optionContract!;
    const c110 = plan.plannedLegs[1]!.optionContract!;

    const derived = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan,
      originalPlannedRisk: plan.oneR,
      calendar: nyseSessionCalendar,
      executions: [
        makeExecution({
          id: 'ex-1',
          positionChangeId: 'pc-open',
          side: 'Buy',
          quantity: '2',
          fillPrice: '5.00',
          fee: '1.30',
          plannedLegIntent: 'PlannedLeg',
          plannedLegId: 'leg-1',
          optionContract: c100,
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 2,
        }),
        makeExecution({
          id: 'ex-2',
          positionChangeId: 'pc-open',
          side: 'Sell',
          quantity: '2',
          fillPrice: '2.00',
          fee: '1.30',
          plannedLegIntent: 'PlannedLeg',
          plannedLegId: 'leg-2',
          optionContract: c110,
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 3,
        }),
      ],
    });

    expect(derived.isMultiLeg).toBe(true);
    expect(derived.structureCashflow).toBe('Debit');
    expect(derived.derivedLifecycleState).toBe('Open');
    expect(derived.lotMatches).toHaveLength(0);
    expect(derived.openLots).toHaveLength(2);
    expect(derived.matchedSpreadQuantity).toEqual({ num: 2n, den: 1n });
    expect(derived.matchedSpreadQuantityDisplay).toBe('2');
    expect(derived.excessLeg).toBeNull();
    expect(derived.openNetSpreadBasis).toEqual({ num: 3n, den: 1n });
    expect(derived.fulfillment).toBe('FilledAsPlanned');
    expect(derived.deviations).toEqual([]);
    expect(derived.entryQuality?.averageEntryPriceDisplay).toBe('$3.00');
  });

  it('closes both spread legs independently in FIFO and marks grouped 1-PC open + 1-PC close as SingleEntrySingleExit', () => {
    const plan = assessCallDebitPlan('2');
    const c100 = plan.plannedLegs[0]!.optionContract!;
    const c110 = plan.plannedLegs[1]!.optionContract!;

    const derived = deriveTradePosition({
      storedLifecycleState: 'Closed',
      plan,
      originalPlannedRisk: plan.oneR,
      calendar: nyseSessionCalendar,
      executions: [
        makeExecution({
          id: 'ex-1',
          positionChangeId: 'pc-open',
          side: 'Buy',
          quantity: '2',
          fillPrice: '5.00',
          fee: '1.00',
          plannedLegId: 'leg-1',
          optionContract: c100,
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 2,
        }),
        makeExecution({
          id: 'ex-2',
          positionChangeId: 'pc-open',
          side: 'Sell',
          quantity: '2',
          fillPrice: '2.00',
          fee: '1.00',
          plannedLegId: 'leg-2',
          optionContract: c110,
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 3,
        }),
        makeExecution({
          id: 'ex-3',
          positionChangeId: 'pc-close',
          side: 'Sell',
          quantity: '2',
          fillPrice: '9.50',
          fee: '1.00',
          plannedLegId: 'leg-1',
          optionContract: c100,
          economicTime: '2026-11-18T16:00:00.000Z',
          recordedSequence: 4,
        }),
        makeExecution({
          id: 'ex-4',
          positionChangeId: 'pc-close',
          side: 'Buy',
          quantity: '2',
          fillPrice: '2.50',
          fee: '1.00',
          plannedLegId: 'leg-2',
          optionContract: c110,
          economicTime: '2026-11-18T16:00:00.000Z',
          recordedSequence: 5,
        }),
      ],
    });

    expect(derived.derivedLifecycleState).toBe('Closed');
    expect(derived.lotMatches).toHaveLength(2);
    expect(derived.openLots).toHaveLength(0);
    expect(derived.entryExitScaling).toBe('SingleEntrySingleExit');
    // Long leg: (9.50 - 5.00)*200 - 2.00 = +898; Short leg: (2.00 - 2.50)*200 - 2.00 = -102; Net = +$796.00
    expect(derived.realizedPnl).toEqual({ num: 796n, den: 1n });
    expect(derived.realizedPnlDisplay).toBe('+$796.00');
    expect(derived.optionDispositionTiming.status).toBe('FullyDisposedPreExpiration');
  });

  it('upgrades PartiallyFilled (1 of 2) to FilledAsPlanned when a 2nd opening PositionChange completes size before exit', () => {
    const plan = assessCallDebitPlan('2');
    const c100 = plan.plannedLegs[0]!.optionContract!;
    const c110 = plan.plannedLegs[1]!.optionContract!;

    const firstExecs = [
      makeExecution({
        id: 'ex-1',
        positionChangeId: 'pc-1',
        side: 'Buy',
        quantity: '1',
        fillPrice: '5.00',
        fee: '0.00',
        plannedLegId: 'leg-1',
        optionContract: c100,
        economicTime: '2026-11-10T15:00:00.000Z',
        recordedSequence: 2,
      }),
      makeExecution({
        id: 'ex-2',
        positionChangeId: 'pc-1',
        side: 'Sell',
        quantity: '1',
        fillPrice: '2.00',
        fee: '0.00',
        plannedLegId: 'leg-2',
        optionContract: c110,
        economicTime: '2026-11-10T15:00:00.000Z',
        recordedSequence: 3,
      }),
    ];

    const afterOne = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan,
      calendar: nyseSessionCalendar,
      executions: firstExecs,
    });
    expect(afterOne.fulfillment).toBe('PartiallyFilled');
    expect(afterOne.deviations).toEqual([]);

    const afterTwo = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan,
      calendar: nyseSessionCalendar,
      executions: [
        ...firstExecs,
        makeExecution({
          id: 'ex-3',
          positionChangeId: 'pc-2',
          side: 'Buy',
          quantity: '1',
          fillPrice: '5.20',
          fee: '0.00',
          plannedLegId: 'leg-1',
          optionContract: c100,
          economicTime: '2026-11-11T15:00:00.000Z',
          recordedSequence: 4,
        }),
        makeExecution({
          id: 'ex-4',
          positionChangeId: 'pc-2',
          side: 'Sell',
          quantity: '1',
          fillPrice: '2.10',
          fee: '0.00',
          plannedLegId: 'leg-2',
          optionContract: c110,
          economicTime: '2026-11-11T15:00:00.000Z',
          recordedSequence: 5,
        }),
      ],
    });

    expect(afterTwo.fulfillment).toBe('FilledAsPlanned');
    expect(afterTwo.deviations).toEqual([]);
    expect(afterTwo.matchedSpreadQuantity).toEqual({ num: 2n, den: 1n });
    expect(afterTwo.plannedLegFulfillment.map((l) => l.status)).toEqual([
      'FilledAsPlanned',
      'FilledAsPlanned',
    ]);
  });

  it('distinguishes Unfilled (while Open) vs NotEntered + EntrySize shortfall (when Closed without filling leg 2)', () => {
    const plan = assessCallDebitPlan('2');
    const c100 = plan.plannedLegs[0]!.optionContract!;

    const openOnlyLeg1 = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan,
      calendar: nyseSessionCalendar,
      executions: [
        makeExecution({
          id: 'ex-1',
          positionChangeId: 'pc-1',
          side: 'Buy',
          quantity: '2',
          fillPrice: '5.00',
          fee: '0.00',
          plannedLegId: 'leg-1',
          optionContract: c100,
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 2,
        }),
      ],
    });
    expect(openOnlyLeg1.plannedLegFulfillment.map((l) => l.status)).toEqual([
      'FilledAsPlanned',
      'Unfilled',
    ]);
    expect(openOnlyLeg1.fulfillment).toBe('PartiallyFilled');
    expect(openOnlyLeg1.deviations).toEqual([]);

    const closedWithoutLeg2 = deriveTradePosition({
      storedLifecycleState: 'Closed',
      plan,
      calendar: nyseSessionCalendar,
      executions: [
        makeExecution({
          id: 'ex-1',
          positionChangeId: 'pc-1',
          side: 'Buy',
          quantity: '2',
          fillPrice: '5.00',
          fee: '0.00',
          plannedLegId: 'leg-1',
          optionContract: c100,
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 2,
        }),
        makeExecution({
          id: 'ex-2',
          positionChangeId: 'pc-2',
          side: 'Sell',
          quantity: '2',
          fillPrice: '6.00',
          fee: '0.00',
          plannedLegId: 'leg-1',
          optionContract: c100,
          economicTime: '2026-11-12T15:00:00.000Z',
          recordedSequence: 3,
        }),
      ],
    });
    expect(closedWithoutLeg2.plannedLegFulfillment.map((l) => l.status)).toEqual([
      'FilledAsPlanned',
      'NotEntered',
    ]);
    expect(closedWithoutLeg2.deviations.some((d) => d.kind === 'EntrySize' && d.plannedLegId === 'leg-2')).toBe(
      true,
    );
  });

  it('gives FilledWithDeviation precedence over PartiallyFilled and aggregates all mismatched fields per served leg into ONE PlannedLegTerms deviation', () => {
    const plan = assessCallDebitPlan('2');
    const c110 = plan.plannedLegs[1]!.optionContract!;
    const wrongContract = buildValidatedOptionContractSpec({
      underlyingSymbol: 'AAPL',
      expirationDate: '2026-12-24',
      strike: '105',
      right: 'Call',
    });
    expect(wrongContract.ok).toBe(true);
    if (!wrongContract.ok) return;

    const derived = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan,
      calendar: nyseSessionCalendar,
      executions: [
        makeExecution({
          id: 'ex-1',
          positionChangeId: 'pc-1',
          side: 'Buy',
          quantity: '1', // partial AND wrong expiration & strike!
          fillPrice: '4.50',
          fee: '0.00',
          plannedLegId: 'leg-1',
          optionContract: wrongContract.spec,
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 2,
        }),
        makeExecution({
          id: 'ex-2',
          positionChangeId: 'pc-1',
          side: 'Sell',
          quantity: '2',
          fillPrice: '2.00',
          fee: '0.00',
          plannedLegId: 'leg-2',
          optionContract: c110,
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 3,
        }),
      ],
    });

    expect(derived.plannedLegFulfillment[0]?.status).toBe('FilledWithDeviation');
    expect(derived.plannedLegFulfillment[1]?.status).toBe('FilledAsPlanned');
    expect(derived.fulfillment).toBe('FilledWithDeviation');
    const termDevs = derived.deviations.filter((d) => d.kind === 'PlannedLegTerms');
    expect(termDevs).toHaveLength(1);
    expect(termDevs[0]?.plannedLegId).toBe('leg-1');
    expect(termDevs[0]?.mismatchedFields).toEqual(['expirationDate', 'strike']);
  });

  it('keeps FilledAsPlanned alongside EntrySize excess deviation for matching overfill on both Single-Leg Option and Vertical Spread (Q3)', () => {
    const plan = assessCallDebitPlan('2');
    const c100 = plan.plannedLegs[0]!.optionContract!;
    const c110 = plan.plannedLegs[1]!.optionContract!;

    const spreadOverfill = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan,
      calendar: nyseSessionCalendar,
      executions: [
        makeExecution({
          id: 'ex-1',
          positionChangeId: 'pc-1',
          side: 'Buy',
          quantity: '3',
          fillPrice: '5.00',
          fee: '0.00',
          plannedLegId: 'leg-1',
          optionContract: c100,
        }),
        makeExecution({
          id: 'ex-2',
          positionChangeId: 'pc-1',
          side: 'Sell',
          quantity: '3',
          fillPrice: '2.00',
          fee: '0.00',
          plannedLegId: 'leg-2',
          optionContract: c110,
        }),
      ],
    });

    expect(spreadOverfill.fulfillment).toBe('FilledAsPlanned');
    expect(spreadOverfill.plannedLegFulfillment.map((l) => l.status)).toEqual([
      'FilledAsPlanned',
      'FilledAsPlanned',
    ]);
    expect(spreadOverfill.deviations.filter((d) => d.kind === 'EntrySize')).toHaveLength(2);

    const singleOptOverfill = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan: {
        strategyProductKey: 'long-call',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: c100,
        plannedQuantity: ser('2'),
        intendedEntryPrice: ser('5.00'),
        stopPrice: ser('2.50'),
        targetPrice: ser('10.00'),
      },
      executions: [
        makeExecution({
          id: 'ex-s1',
          positionChangeId: 'pc-s1',
          side: 'Buy',
          quantity: '3',
          fillPrice: '5.00',
          fee: '0.00',
          optionContract: c100,
        }),
      ],
    });
    expect(singleOptOverfill.fulfillment).toBe('FilledAsPlanned');
    expect(singleOptOverfill.deviations.map((d) => d.kind)).toEqual(['EntrySize']);
  });

  it('preserves NotVerifiable for legacy v9 ObjectiveCriteria option plans with zero PlannedLegTerms deviation', () => {
    const c100 = buildValidatedOptionContractSpec({
      underlyingSymbol: 'NVDA',
      expirationDate: '2026-12-18',
      strike: '150',
      right: 'Call',
    });
    expect(c100.ok).toBe(true);
    if (!c100.ok) return;

    const derived = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan: {
        strategyProductKey: 'long-call',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: null,
        selectionCriteria: { expirationRule: '30-45 DTE', strikeRule: 'First OTM' },
        plannedQuantity: ser('2'),
        intendedEntryPrice: ser('5.00'),
        stopPrice: ser('2.50'),
        targetPrice: ser('10.00'),
      },
      executions: [
        makeExecution({
          side: 'Buy',
          quantity: '2',
          fillPrice: '5.10',
          fee: '1.00',
          optionContract: c100.spec,
        }),
      ],
    });

    expect(derived.fulfillment).toBe('NotVerifiable');
    expect(derived.deviations).toEqual([]);
  });

  it('tracks balanced core and excess leg honestly across partial legging and full short-leg close (Q4)', () => {
    const plan = assessCallDebitPlan('2');
    const c100 = plan.plannedLegs[0]!.optionContract!;
    const c110 = plan.plannedLegs[1]!.optionContract!;

    const unbalanced = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan,
      calendar: nyseSessionCalendar,
      executions: [
        makeExecution({
          id: 'ex-1',
          positionChangeId: 'pc-1',
          side: 'Buy',
          quantity: '4',
          fillPrice: '5.00',
          fee: '0.00',
          plannedLegId: 'leg-1',
          optionContract: c100,
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 2,
        }),
        makeExecution({
          id: 'ex-2',
          positionChangeId: 'pc-1',
          side: 'Sell',
          quantity: '2',
          fillPrice: '2.00',
          fee: '0.00',
          plannedLegId: 'leg-2',
          optionContract: c110,
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 3,
        }),
      ],
    });
    expect(unbalanced.matchedSpreadQuantity).toEqual({ num: 2n, den: 1n });
    expect(unbalanced.excessLeg).toMatchObject({
      positionSide: 'Long',
      excessQuantityDisplay: '2',
      optionContract: c100,
    });

    const leggedOut = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan,
      calendar: nyseSessionCalendar,
      executions: [
        ...unbalanced.openLots.map((_, i) =>
          makeExecution({
            id: `ex-${i + 1}`,
            positionChangeId: 'pc-1',
            side: i === 0 ? 'Buy' : 'Sell',
            quantity: '2',
            fillPrice: i === 0 ? '5.00' : '2.00',
            fee: '0.00',
            plannedLegId: i === 0 ? 'leg-1' : 'leg-2',
            optionContract: i === 0 ? c100 : c110,
            economicTime: '2026-11-10T15:00:00.000Z',
            recordedSequence: i + 2,
          }),
        ),
        makeExecution({
          id: 'ex-close-short',
          positionChangeId: 'pc-2',
          side: 'Buy',
          quantity: '2',
          fillPrice: '1.00',
          fee: '0.00',
          plannedLegId: 'leg-2',
          optionContract: c110,
          economicTime: '2026-11-12T15:00:00.000Z',
          recordedSequence: 4,
        }),
      ],
    });
    expect(leggedOut.derivedLifecycleState).toBe('Open');
    expect(leggedOut.matchedSpreadQuantity).toEqual({ num: 0n, den: 1n });
    expect(leggedOut.realizedPnl).toEqual({ num: 200n, den: 1n });
    expect(leggedOut.excessLeg).toMatchObject({
      positionSide: 'Long',
      excessQuantityDisplay: '2',
      optionContract: c100,
    });
  });

  it('anchors initial Entry Quality at Entry Resolution Point before partial exit + subsequent re-entry', () => {
    const plan = assessCallDebitPlan('2');
    const c100 = plan.plannedLegs[0]!.optionContract!;
    const c110 = plan.plannedLegs[1]!.optionContract!;

    const derived = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan,
      originalPlannedRisk: plan.oneR,
      calendar: nyseSessionCalendar,
      executions: [
        makeExecution({
          id: 'ex-1',
          positionChangeId: 'pc-1',
          side: 'Buy',
          quantity: '1',
          fillPrice: '5.00',
          fee: '0.00',
          plannedLegId: 'leg-1',
          optionContract: c100,
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 2,
        }),
        makeExecution({
          id: 'ex-2',
          positionChangeId: 'pc-1',
          side: 'Sell',
          quantity: '1',
          fillPrice: '2.00',
          fee: '0.00',
          plannedLegId: 'leg-2',
          optionContract: c110,
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 3,
        }),
        makeExecution({
          id: 'ex-exit',
          positionChangeId: 'pc-2',
          side: 'Sell',
          quantity: '1',
          fillPrice: '6.00',
          fee: '0.00',
          plannedLegId: 'leg-1',
          optionContract: c100,
          economicTime: '2026-11-11T15:00:00.000Z',
          recordedSequence: 4,
        }),
        makeExecution({
          id: 'ex-readd',
          positionChangeId: 'pc-3',
          side: 'Buy',
          quantity: '1',
          fillPrice: '8.00',
          fee: '0.00',
          plannedLegId: 'leg-1',
          optionContract: c100,
          economicTime: '2026-11-12T15:00:00.000Z',
          recordedSequence: 5,
        }),
      ],
    });

    // Initial Entry Quality reflects pre-reduction window only ($5.00 / $2.00 = $3.00 net, 1 of 2 = 50%).
    expect(derived.entryQuality?.averageEntryPriceDisplay).toBe('$3.00');
    expect(derived.entryQuality?.sizeVsPlannedRatio).toEqual({ num: 1n, den: 2n });
  });

  it('conserves exact per-leg quantities and fees across arbitrary multi-leg open and partial-close sequences (fast-check)', () => {
    const plan = assessCallDebitPlan('4');
    const c100 = plan.plannedLegs[0]!.optionContract!;
    const c110 = plan.plannedLegs[1]!.optionContract!;

    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 0, max: 4 }),
        fc.integer({ min: 0, max: 4 }),
        (openL, openS, rawCloseL, rawCloseS) => {
          const closeL = Math.min(openL, rawCloseL);
          const closeS = Math.min(openS, rawCloseS);
          const execs = [
            makeExecution({
              id: 'oL',
              positionChangeId: 'pc-open',
              side: 'Buy',
              quantity: String(openL),
              fillPrice: '5.00',
              fee: '1.25',
              plannedLegId: 'leg-1',
              optionContract: c100,
              economicTime: '2026-11-10T15:00:00.000Z',
              recordedSequence: 2,
            }),
            makeExecution({
              id: 'oS',
              positionChangeId: 'pc-open',
              side: 'Sell',
              quantity: String(openS),
              fillPrice: '2.00',
              fee: '1.25',
              plannedLegId: 'leg-2',
              optionContract: c110,
              economicTime: '2026-11-10T15:00:00.000Z',
              recordedSequence: 3,
            }),
          ];
          if (closeL > 0) {
            execs.push(
              makeExecution({
                id: 'cL',
                positionChangeId: 'pc-close',
                side: 'Sell',
                quantity: String(closeL),
                fillPrice: '6.50',
                fee: '0.75',
                plannedLegId: 'leg-1',
                optionContract: c100,
                economicTime: '2026-11-12T15:00:00.000Z',
                recordedSequence: 4,
              }),
            );
          }
          if (closeS > 0) {
            execs.push(
              makeExecution({
                id: 'cS',
                positionChangeId: 'pc-close',
                side: 'Buy',
                quantity: String(closeS),
                fillPrice: '2.50',
                fee: '0.75',
                plannedLegId: 'leg-2',
                optionContract: c110,
                economicTime: '2026-11-12T15:00:00.000Z',
                recordedSequence: 5,
              }),
            );
          }

          const derived = deriveTradePosition({
            storedLifecycleState: closeL === openL && closeS === openS ? 'Closed' : 'Open',
            plan,
            calendar: nyseSessionCalendar,
            executions: execs,
          });
          expect(derived.integrityDisagreement).toBe(false);
          const leg1 = derived.legs.find((l) => l.plannedLegId === 'leg-1');
          const leg2 = derived.legs.find((l) => l.plannedLegId === 'leg-2');
          expect(leg1).toBeDefined();
          expect(leg2).toBeDefined();
          if (!leg1 || !leg2) return;
          expect(
            cmp(add(leg1.openQuantity, leg1.totalDisposedQuantity), fromInteger(openL)),
          ).toBe(0);
          expect(
            cmp(add(leg2.openQuantity, leg2.totalDisposedQuantity), fromInteger(openS)),
          ).toBe(0);
          const feeSum = add(
            add(
              derived.feeReconciliation.openingFeesAllocated,
              derived.feeReconciliation.openingFeesUnconsumed,
            ),
            derived.feeReconciliation.disposalFeesAllocated,
          );
          expect(cmp(sub(derived.feeReconciliation.incurredFees, feeSum), fromInteger(0))).toBe(0);
        },
      ),
      { numRuns: 20 },
    );
  });
});
