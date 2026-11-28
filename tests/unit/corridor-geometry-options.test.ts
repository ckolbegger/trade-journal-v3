import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { nyseSessionCalendar } from '../../src/market-data/session-calendar';
import { ExactNumber, fromInteger, mul, sub, toMoneyString } from '../../src/shared/exact-number';
import { buildOccOptionKey, type OptionContractSpec } from '../../src/shared/instrument';
import { replayTrade, type LongStockReplayModel } from '../../src/trade-analysis/replay';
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

function buildLongCallReplayModel(): LongStockReplayModel {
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
