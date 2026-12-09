import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { nyseSessionCalendar } from '../../src/market-data/session-calendar';
import { ExactNumber, fromInteger, mul, sub, toMoneyString } from '../../src/shared/exact-number';
import { buildOccOptionKey, type OptionContractSpec } from '../../src/shared/instrument';
import { assessTradePlan } from '../../src/trade-analysis/assess-plan';
import { replayTrade, type TradeReplayModel } from '../../src/trade-analysis/replay';
import {
  buildCorridorGeometry,
  buildSparklineGeometry,
} from '../../src/ui/replay/corridor-geometry';
import { makeExecution, ser } from '../helpers/builders';

const BREN_STRIKE = ser('100.00');
const BREN_CONTRACT: OptionContractSpec = {
  underlyingSymbol: 'BREN',
  expirationDate: '2026-11-20',
  strike: BREN_STRIKE,
  right: 'Call',
  multiplier: 100,
  occKey: buildOccOptionKey({
    underlyingSymbol: 'BREN',
    expirationDate: '2026-11-20',
    strike: ExactNumber.fromJSON(BREN_STRIKE),
    right: 'Call',
  })!,
};

function buildLongCallReplayModel(): TradeReplayModel {
  return replayTrade({
    tradeId: 'trd-bren-opt',
    symbol: 'BREN',
    instrumentKind: 'Option',
    positionSide: 'Long',
    multiplier: 100,
    optionContract: BREN_CONTRACT,
    sessions: ['2026-11-02', '2026-11-03', '2026-11-04'],
    reviewDate: '2026-11-04',
    plan: {
      instrumentKind: 'Option',
      positionSide: 'Long',
      multiplier: 100,
      optionContract: BREN_CONTRACT,
      plannedQuantity: ser('4'),
      intendedEntryPrice: ser('3.40'),
      stopPrice: ser('2.00'),
      targetPrice: ser('6.50'),
      planConditions: [
        {
          id: 'cond-stop-o',
          role: 'Stop',
          target: 'Option',
          direction: 'AtOrBelow',
          triggerPrice: ser('2.00'),
          monetaryBasis: 'DirectPrice',
          frozenLossDollars: ser('560.00'),
        },
        {
          id: 'cond-stop-u',
          role: 'Stop',
          target: 'Underlying',
          direction: 'AtOrBelow',
          triggerPrice: ser('96.00'),
          monetaryBasis: 'ExpirationIntrinsic',
          frozenLossDollars: ser('1360.00'),
        },
        {
          id: 'cond-target-u',
          role: 'Target',
          target: 'Underlying',
          direction: 'AtOrAbove',
          triggerPrice: ser('112.00'),
          monetaryBasis: 'ExpirationIntrinsic',
          frozenRewardDollars: ser('3440.00'),
        },
      ],
    },
    originalPlannedRisk: ser('1360.00'),
    originalPlannedReward: ser('3440.00'),
    executions: [
      makeExecution({
        id: 'opt-b1',
        side: 'Buy',
        quantity: '4',
        fillPrice: '3.40',
        fee: '4.00',
        economicTime: '2026-11-02T15:00:00.000Z',
        recordedSequence: 2,
        optionContract: BREN_CONTRACT,
      }),
    ],
    effectiveMarks: [
      { sessionDate: '2026-11-02', price: ser('101.50') },
      { sessionDate: '2026-11-03', price: ser('102.80') },
      { sessionDate: '2026-11-04', price: ser('103.60') },
    ],
    effectiveOptionMarks: [
      { sessionDate: '2026-11-02', price: ser('3.65') },
      { sessionDate: '2026-11-03', price: ser('3.90') },
      { sessionDate: '2026-11-04', price: ser('4.13') },
    ],
    reviewActions: [
      { reviewDate: '2026-11-02', action: 'Hold' },
      { reviewDate: '2026-11-03', action: 'Hold' },
    ],
    calendar: nyseSessionCalendar,
  });
}

describe('Option Replay & Corridor SVG Geometry (pure TypeScript)', () => {
  it('emits Strike and Underlying Stop/Target ref lines without Option entry on the top price strip', () => {
    const geom = buildCorridorGeometry(buildLongCallReplayModel(), {
      width: 720,
      narrow: false,
      selectedIndex: 2,
    });

    expect(geom.priceRefLines.map((l) => l.kind)).toEqual(['strike', 'stop', 'target']);
    expect(geom.priceRefLines.map((l) => l.label)).toEqual([
      'Strike $100.00',
      'Stop $96.00',
      'Target $112.00',
    ]);
  });

  it('keeps option fill diamonds off the underlying price strip while keeping P&L floor execution markers', () => {
    const model = buildLongCallReplayModel();
    const geom = buildCorridorGeometry(model, {
      width: 720,
      narrow: false,
      selectedIndex: 2,
    });

    // No $3.40 option diamond stretching the $96-$112 underlying price strip
    expect(geom.execDiamonds).toHaveLength(0);
    // Corridor floor marker remains intact
    expect(geom.execMarkers).toHaveLength(1);
    expect(geom.execMarkers[0]!.text).toContain('Bought 4 at $3.40');
    // Verify top underlying price scale ticks stay near underlying values (>= $90)
    expect(Math.min(...geom.priceTicks.map((t) => t.value))).toBeGreaterThanOrEqual(80);
  });

  it('keeps option P&L corridor coordinates purely observed from Option Marks and Plan rails', () => {
    const model = buildLongCallReplayModel();
    const last = model.sessions[2]!;
    // Expected exact observed P&L: (4.13 - 3.40) * 4 * 100 - 4.00 = $288.00
    const expectedPnl = sub(
      mul(mul(sub(ExactNumber.fromDecimalString('4.13'), ExactNumber.fromDecimalString('3.40')), fromInteger(4)), fromInteger(100)),
      ExactNumber.fromDecimalString('4.00'),
    );
    expect(last.totalPnlDisplay).toBe(toMoneyString(expectedPnl, true));

    const geom = buildCorridorGeometry(model, {
      width: 720,
      narrow: false,
      selectedIndex: 2,
    });
    expect(geom.pnlDots).toHaveLength(3);
    expect(geom.pnlRuns).toHaveLength(1);
    expect(geom.stopRailEndLabel).toContain('Stop');
    expect(geom.targetRailEndLabel).toContain('Target');
  });

  it('computes finite option sparkline coordinates', () => {
    const spark = buildSparklineGeometry(buildLongCallReplayModel(), 200, 48);
    expect(Number.isFinite(spark.yZero)).toBe(true);
    expect(spark.pnlLinePaths).toHaveLength(1);
    expect(spark.lastDot?.tone).toBe('up');
    expect(spark.stopRailPath.length).toBeGreaterThan(0);
    expect(spark.targetRailPath.length).toBeGreaterThan(0);
  });

  it('property: keeps underlying price dots within [priceTop, priceBottom] regardless of low option fill prices', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 80, max: 140 }),
        fc.integer({ min: 1, max: 50 }),
        (underlyingPx, optionCents) => {
          const optPriceStr = (optionCents / 10).toFixed(2);
          const model = replayTrade({
            tradeId: 'trd-prop-opt',
            symbol: 'BREN',
            instrumentKind: 'Option',
            positionSide: 'Long',
            multiplier: 100,
            optionContract: BREN_CONTRACT,
            sessions: ['2026-11-02'],
            reviewDate: '2026-11-02',
            plan: {
              instrumentKind: 'Option',
              positionSide: 'Long',
              multiplier: 100,
              optionContract: BREN_CONTRACT,
              plannedQuantity: ser('1'),
              intendedEntryPrice: ser(optPriceStr),
              stopPrice: ser('0.05'),
              targetPrice: ser('10.00'),
            },
            originalPlannedRisk: ser('50.00'),
            originalPlannedReward: ser('500.00'),
            executions: [
              makeExecution({
                id: 'e1',
                side: 'Buy',
                quantity: '1',
                fillPrice: optPriceStr,
                fee: '0.00',
                economicTime: '2026-11-02T15:00:00.000Z',
                optionContract: BREN_CONTRACT,
              }),
            ],
            effectiveMarks: [{ sessionDate: '2026-11-02', price: ser(`${underlyingPx}.00`) }],
            effectiveOptionMarks: [{ sessionDate: '2026-11-02', price: ser(optPriceStr) }],
            reviewActions: [],
            calendar: nyseSessionCalendar,
          });
          const geom = buildCorridorGeometry(model, { width: 720, narrow: false, selectedIndex: 0 });
          expect(geom.priceDots).toHaveLength(1);
          const dot = geom.priceDots[0]!;
          expect(dot.cy).toBeGreaterThanOrEqual(geom.priceTop - 0.01);
          expect(dot.cy).toBeLessThanOrEqual(geom.priceBottom + 0.01);
          expect(Number.isFinite(dot.cy)).toBe(true);
        },
      ),
      { numRuns: 25 },
    );
  });
});

describe('Vertical Spread Corridor SVG Geometry (D11-13)', () => {
  function buildVerticalSpreadReplayModel(): TradeReplayModel {
    const assessed = assessTradePlan({
      strategyProductKey: 'vertical-call-debit-spread',
      symbol: 'AAPL',
      quantity: '2',
      intendedEntryPrice: '5.00',
      expirationDate: '2026-12-18',
      lowerStrike: '100',
      higherStrike: '110',
      spreadStopPrice: '2.50',
      spreadTargetPrice: '8.50',
      underlyingStopPrice: '95.00',
      underlyingStopLossDollars: '1000.00',
      underlyingTargetPrice: '115.00',
    });
    if (assessed.status !== 'Accepted') {
      throw new Error(`Assessed failed: ${JSON.stringify(assessed.errors)}`);
    }
    const leg1 = assessed.plannedLegs![0]!;
    const leg2 = assessed.plannedLegs![1]!;
    return replayTrade({
      tradeId: 'trd-spread-geom',
      symbol: 'AAPL',
      isMultiLeg: true,
      structureCashflow: 'Debit',
      instrumentKind: 'Option',
      positionSide: 'Long',
      multiplier: 100,
      optionContracts: [leg1.optionContract!, leg2.optionContract!],
      sessions: ['2026-11-10', '2026-11-11'],
      reviewDate: '2026-11-11',
      plan: {
        strategyProductKey: 'vertical-call-debit-spread',
        isMultiLeg: true,
        structureCashflow: 'Debit',
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        plannedLegs: assessed.plannedLegs,
        plannedQuantity: ExactNumber.toJSON(assessed.quantity),
        intendedEntryPrice: ExactNumber.toJSON(assessed.intendedEntryPrice),
        stopPrice: assessed.conditions.find((c) => c.role === 'Stop')!.triggerPrice,
        targetPrice: assessed.conditions.find((c) => c.role === 'Target')!.triggerPrice,
        planConditions: assessed.conditions,
      },
      originalPlannedRisk: ExactNumber.toJSON(assessed.baseline.originalPlannedRisk),
      originalPlannedReward: ExactNumber.toJSON(assessed.baseline.originalPlannedReward),
      executions: [
        makeExecution({
          id: 'sp-e1',
          side: 'Buy',
          quantity: '2',
          fillPrice: '7.00',
          fee: '1.00',
          plannedLegId: leg1.id,
          plannedLegIntent: 'PlannedLeg',
          optionContract: leg1.optionContract!,
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 2,
        }),
        makeExecution({
          id: 'sp-e2',
          side: 'Sell',
          quantity: '2',
          fillPrice: '2.00',
          fee: '1.00',
          plannedLegId: leg2.id,
          plannedLegIntent: 'PlannedLeg',
          optionContract: leg2.optionContract!,
          economicTime: '2026-11-10T15:00:00.000Z',
          recordedSequence: 3,
        }),
      ],
      effectiveMarks: [
        { sessionDate: '2026-11-10', price: ser('103.00') },
        { sessionDate: '2026-11-11', price: ser('107.00') },
      ],
      effectiveOptionMarksByOccKey: new Map([
        [
          leg1.optionContract!.occKey,
          [
            { sessionDate: '2026-11-10', price: ser('7.20') },
            { sessionDate: '2026-11-11', price: ser('9.00') },
          ],
        ],
        [
          leg2.optionContract!.occKey,
          [
            { sessionDate: '2026-11-10', price: ser('2.10') },
            { sessionDate: '2026-11-11', price: ser('2.50') },
          ],
        ],
      ]),
      reviewActions: [{ reviewDate: '2026-11-10', action: 'Hold' }],
      calendar: nyseSessionCalendar,
    });
  }

  it('emits both vertical strike ref lines and underlying Stop/Target on the price strip without option diamonds', () => {
    const model = buildVerticalSpreadReplayModel();
    const geom = buildCorridorGeometry(model, { width: 720, narrow: false, selectedIndex: 1 });

    const strikes = geom.priceRefLines.filter((l) => l.kind === 'strike');
    expect(strikes).toHaveLength(2);
    expect(strikes.map((l) => l.label).join(' ')).toContain('$100');
    expect(strikes.map((l) => l.label).join(' ')).toContain('$110');
    expect(geom.priceRefLines.some((l) => l.kind === 'stop' && l.label === 'Stop $95.00')).toBe(true);
    expect(geom.priceRefLines.some((l) => l.kind === 'target' && l.label === 'Target $115.00')).toBe(
      true,
    );
    for (const line of geom.priceRefLines) {
      expect(Number.isFinite(line.y)).toBe(true);
      expect(line.y).toBeGreaterThanOrEqual(geom.priceTop);
      expect(line.y).toBeLessThanOrEqual(geom.priceBottom);
    }
    expect(geom.execDiamonds).toHaveLength(0);
  });

  it('emits finite Max loss and Max gain spreadBoundLines inside P&L corridor coordinates', () => {
    const model = buildVerticalSpreadReplayModel();
    const geom = buildCorridorGeometry(model, { width: 720, narrow: false, selectedIndex: 1 });

    expect(geom.spreadBoundLines).toHaveLength(2);
    const maxLossLine = geom.spreadBoundLines.find((b) => b.kind === 'maxLoss');
    const maxGainLine = geom.spreadBoundLines.find((b) => b.kind === 'maxGain');
    expect(maxLossLine?.label).toBe('Max loss -$1,000.00');
    expect(maxGainLine?.label).toBe('Max gain +$1,000.00');
    for (const bound of geom.spreadBoundLines) {
      expect(Number.isFinite(bound.y)).toBe(true);
      expect(bound.y).toBeGreaterThanOrEqual(geom.pnlTop);
      expect(bound.y).toBeLessThanOrEqual(geom.pnlBottom);
    }
  });
});
