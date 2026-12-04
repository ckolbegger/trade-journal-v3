import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { nyseSessionCalendar } from '../../src/market-data/session-calendar';
import { ExactNumber, fromDecimalString, fromInteger } from '../../src/shared/exact-number';
import { deriveTradePosition } from '../../src/trade-analysis/derive';
import { evaluateTrade, type AvailableTradeEvaluation } from '../../src/trade-analysis/evaluate';
import { CHART_COLORS } from '../../src/ui/charts/chart-tokens';
import { buildGaugeGeometry } from '../../src/ui/review/gauge-geometry';
import { makeExecution, makeLongStockPlan, ser } from '../helpers/builders';

function makeStockEvaluation(params: {
  readonly mark: string;
  readonly priorMark?: string | null;
  readonly stop?: string;
  readonly target?: string;
  readonly realizedSoldQty?: string;
  readonly realizedSellPrice?: string;
}): AvailableTradeEvaluation {
  const plan = {
    instrumentKind: 'Stock' as const,
    positionSide: 'Long' as const,
    multiplier: 1 as const,
    ...makeLongStockPlan({
      plannedQuantity: '100',
      intendedEntryPrice: '50.00',
      stopPrice: params.stop ?? '47.50',
      targetPrice: params.target ?? '55.00',
    }),
  };
  const executions = [
    makeExecution({
      side: 'Buy',
      quantity: '100',
      fillPrice: '50.00',
      fee: '0.00',
      economicTime: '2026-11-02T15:00:00.000Z',
    }),
    ...(params.realizedSoldQty && params.realizedSellPrice
      ? [
          makeExecution({
            id: 'exec-sell',
            positionChangeId: 'pc-sell',
            side: 'Sell',
            quantity: params.realizedSoldQty,
            fillPrice: params.realizedSellPrice,
            fee: '0.00',
            economicTime: '2026-11-03T15:00:00.000Z',
            recordedSequence: 3,
          }),
        ]
      : []),
  ];
  const derived = deriveTradePosition({
    storedLifecycleState: 'Open',
    plan,
    executions,
    calendar: nyseSessionCalendar,
  });
  const ev = evaluateTrade({
    derived,
    plan,
    originalPlannedRisk: ser('250.00'),
    expectedSessionDate: '2026-11-04',
    todayMark: { sessionDate: '2026-11-04', price: ser(params.mark) },
    priorMark: params.priorMark
      ? { sessionDate: '2026-11-03', price: ser(params.priorMark) }
      : null,
    todayUnavailableAcknowledged: false,
    calendar: nyseSessionCalendar,
  });
  if (ev.availability !== 'Available') {
    throw new Error(`Expected Available evaluation, got ${ev.availability}`);
  }
  return ev;
}

describe('GaugeMeter pure geometry', () => {
  it('computes inside-corridor compact and big geometry from exact evaluation boundaries', () => {
    // Buy 100 @ 50, Stop 47.50 (-$250), Target 55.00 (+$500), Mark 52.00 (+$200)
    const evaluation = makeStockEvaluation({ mark: '52.00' });
    expect(evaluation.atStopTotalPnl).toEqual(fromDecimalString('-250.00'));
    expect(evaluation.atTargetTotalPnl).toEqual(fromDecimalString('500.00'));
    expect(evaluation.combinedPnl).toEqual(fromInteger(200));

    const compact = buildGaugeGeometry({
      symbol: 'AXIO',
      evaluation,
      big: false,
    });

    expect(compact.width).toBe(130);
    expect(compact.height).toBe(20);
    expect(compact.sentence).toBe(
      'AXIO P&L +$200.00, between Stop (-$250.00) and Target (+$500.00).',
    );
    expect(compact.bars).toHaveLength(1);
    expect(compact.bars[0]).toMatchObject({ kind: 'fill', fill: CHART_COLORS.upTint });
    expect(compact.bars[0]!.x).toBeCloseTo(compact.ticks[0]!.centerX, 6);
    expect(compact.bars[0]!.width).toBeGreaterThan(0);
    expect(compact.ticks.map((t) => t.kind)).toEqual(['zero', 'stop', 'target']);
    expect(compact.ticks[0]?.color).toBe(CHART_COLORS.ink);
    expect(compact.ticks[1]?.color).toBe(CHART_COLORS.down);
    expect(compact.ticks[2]?.color).toBe(CHART_COLORS.up);
    expect(compact.labels).toEqual([]);
    expect(compact.arrows).toEqual([]);

    const big = buildGaugeGeometry({
      symbol: 'AXIO',
      evaluation,
      big: true,
    });
    expect(big.width).toBe(480);
    expect(big.height).toBe(60);
    expect(big.labels).toHaveLength(2);
    expect(big.labels[0]).toMatchObject({ text: 'Stop -$250.00', color: CHART_COLORS.down });
    expect(big.labels[1]).toMatchObject({ text: 'Target +$500.00', color: CHART_COLORS.up });
    expect(big.arrows).toHaveLength(2);
  });

  it('layers solid realized bar, down-tint segment, and red overrun hatch when Stop is breached after partial profit', () => {
    // Buy 100 @ 50; Sell 50 @ 54 (+$200 realized); Mark 40.00 -> open = -$500, combined = -$300; Stop 43.00 -> atStop = -$150
    const evaluation = makeStockEvaluation({
      mark: '40.00',
      stop: '43.00',
      target: '55.00',
      realizedSoldQty: '50',
      realizedSellPrice: '54.00',
    });
    expect(evaluation.realizedPnl).toEqual(fromInteger(200));
    expect(evaluation.atStopTotalPnl).toEqual(fromInteger(-150));
    expect(evaluation.combinedPnl).toEqual(fromInteger(-300));
    expect(evaluation.stopCondition.status).toBe('Breached');

    const geom = buildGaugeGeometry({
      symbol: 'AXIO',
      evaluation,
      big: true,
      hasLotMatches: true,
    });

    expect(geom.hatchBg).toBe(CHART_COLORS.downTint);
    expect(geom.hatchFg).toBe(CHART_COLORS.down);
    expect(geom.bars.map((b) => (b.kind === 'hatch' ? 'hatch' : b.fill))).toEqual([
      CHART_COLORS.up,
      CHART_COLORS.downTint,
      'hatch',
    ]);
    expect(geom.sentence).toBe(
      'AXIO P&L -$300.00 (+$200.00 realized, -$500.00 open), past Stop (-$150.00).',
    );
  });

  it('layers solid negative realized bar, up-tint segment, and green overrun hatch when Target is exceeded', () => {
    // Buy 100 @ 50; Sell 50 @ 48 (-$100 realized); Mark 58.00 -> open = +$400, combined = +$300
    // Target 55.00 -> atTarget = -100 + (5 * 50) = +$150
    const evaluation = makeStockEvaluation({
      mark: '58.00',
      stop: '47.50',
      target: '55.00',
      realizedSoldQty: '50',
      realizedSellPrice: '48.00',
    });
    expect(evaluation.realizedPnl).toEqual(fromInteger(-100));
    expect(evaluation.atTargetTotalPnl).toEqual(fromInteger(150));
    expect(evaluation.combinedPnl).toEqual(fromInteger(300));
    expect(evaluation.targetCondition.status).toBe('Reached');

    const geom = buildGaugeGeometry({
      symbol: 'AXIO',
      evaluation,
      big: true,
      hasLotMatches: true,
    });

    expect(geom.hatchBg).toBe(CHART_COLORS.upTint);
    expect(geom.hatchFg).toBe(CHART_COLORS.up);
    expect(geom.bars.map((b) => (b.kind === 'hatch' ? 'hatch' : b.fill))).toEqual([
      CHART_COLORS.down,
      CHART_COLORS.upTint,
      'hatch',
    ]);
    expect(geom.sentence).toBe(
      'AXIO P&L +$300.00 (-$100.00 realized, +$400.00 open), at Target (+$150.00).',
    );
  });

  it('positions prior session dot only when priorTotalPnl exists and offsets same-side arrows onto y=44 and y=53', () => {
    // Buy 100 @ 50, Stop 47.50 (-$250), Target 55.00 (+$500), Mark 45.00 (-$500 -> both Stop & Target are to the right!), priorMark 48.00 (-$200)
    const breachedWithPrior = makeStockEvaluation({ mark: '45.00', priorMark: '48.00' });
    const bigBreached = buildGaugeGeometry({
      symbol: 'AXIO',
      evaluation: breachedWithPrior,
      big: true,
    });
    expect(bigBreached.priorDot).not.toBeNull();
    expect(bigBreached.priorDot?.stroke).toBe(CHART_COLORS.muted);
    expect(bigBreached.priorDot?.fill).toBe(CHART_COLORS.paper);
    expect(bigBreached.priorDot!.cx).toBeGreaterThan(bigBreached.currentBox.x + bigBreached.currentBox.width / 2);
    expect(bigBreached.arrows.map((a) => [a.color, a.cy])).toEqual([
      [CHART_COLORS.down, 44],
      [CHART_COLORS.up, 53],
    ]);

    // No priorMark -> priorDot is null; tiny stop delta (<5px) omits stop arrow
    const nearStopNoPrior = makeStockEvaluation({ mark: '47.50', priorMark: null });
    const bigNearStop = buildGaugeGeometry({
      symbol: 'AXIO',
      evaluation: nearStopNoPrior,
      big: true,
    });
    expect(bigNearStop.priorDot).toBeNull();
    expect(bigNearStop.arrows).toHaveLength(1);
    expect(bigNearStop.arrows[0]?.color).toBe(CHART_COLORS.up);
    expect(bigNearStop.arrows[0]?.cy).toBe(48);
  });

  it('places priorDot at exact priorTotalPnl rather than combinedPnl minus dailyChange after same-day sell', () => {
    const basePlan = {
      instrumentKind: 'Stock' as const,
      positionSide: 'Long' as const,
      multiplier: 1 as const,
      ...makeLongStockPlan({
        plannedQuantity: '100',
        intendedEntryPrice: '50.00',
        stopPrice: '47.50',
        targetPrice: '55.00',
      }),
    };
    const buyExec = makeExecution({
      id: 'b1',
      side: 'Buy',
      quantity: '100',
      fillPrice: '50.00',
      fee: '0.00',
      economicTime: '2026-11-10T15:00:00.000Z',
    });
    const sellExec = makeExecution({
      id: 's1',
      side: 'Sell',
      quantity: '50',
      fillPrice: '52.00',
      fee: '0.00',
      economicTime: '2026-11-12T15:00:00.000Z',
      recordedSequence: 3,
    });
    const priorDerived = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan: basePlan,
      executions: [buyExec],
    });
    const todayDerived = deriveTradePosition({
      storedLifecycleState: 'Open',
      plan: basePlan,
      executions: [buyExec, sellExec],
    });
    const evaluation = evaluateTrade({
      derived: todayDerived,
      priorDerived,
      plan: basePlan,
      originalPlannedRisk: ser('250.00'),
      expectedSessionDate: '2026-11-12',
      entrySessionDate: '2026-11-10',
      todayMark: { sessionDate: '2026-11-12', price: ser('53.00') },
      priorMark: { sessionDate: '2026-11-11', price: ser('51.00') },
      todayUnavailableAcknowledged: false,
    });
    expect(evaluation.availability).toBe('Available');
    if (evaluation.availability !== 'Available') return;
    expect(evaluation.priorTotalPnl).toEqual(fromInteger(100));
    const evWithSamePrior = buildGaugeGeometry({ symbol: 'AXIO', evaluation, big: true });
    // Compare against an evaluation whose priorTotalPnl equals +150 (combined - dailyChange):
    const evNaivePrior = buildGaugeGeometry({
      symbol: 'AXIO',
      evaluation: { ...evaluation, priorTotalPnl: fromInteger(150) },
      big: true,
    });
    expect(evWithSamePrior.priorDot!.cx).toBeLessThan(evNaivePrior.priorDot!.cx);
  });

  it('does not render overrun hatch when Stop/Target status is Active even if P&L exceeds boundary', () => {
    // Dual-leg option case: IV expansion pushes combinedPnl > atTarget while price trigger stays Active
    const base = makeStockEvaluation({ mark: '52.00' });
    const divergent: AvailableTradeEvaluation = {
      ...base,
      combinedPnl: fromInteger(600),
      atStopTotalPnl: fromInteger(-250),
      atTargetTotalPnl: fromInteger(500),
      stopCondition: { ...base.stopCondition, status: 'Active' },
      targetCondition: { ...base.targetCondition, status: 'Active' },
    };
    const geom = buildGaugeGeometry({ symbol: 'NVDA', evaluation: divergent, big: true });
    expect(geom.bars.some((b) => b.kind === 'hatch')).toBe(false);
    expect(geom.sentence).toContain(', between Stop (-$250.00) and Target (+$500.00).');
  });

  it('omits overrun hatch while reporting past Stop when price trigger breaches with zero dollar overrun', () => {
    const base = makeStockEvaluation({ mark: '52.00' });
    const zeroOverrunBreach: AvailableTradeEvaluation = {
      ...base,
      combinedPnl: fromInteger(100),
      atStopTotalPnl: fromInteger(-250),
      atTargetTotalPnl: fromInteger(500),
      stopCondition: { ...base.stopCondition, status: 'Breached', overrunDollars: fromInteger(0) },
      targetCondition: { ...base.targetCondition, status: 'Active' },
    };
    const geom = buildGaugeGeometry({ symbol: 'NVDA', evaluation: zeroOverrunBreach, big: true });
    expect(geom.bars.some((b) => b.kind === 'hatch')).toBe(false);
    expect(geom.hatchBg).toBe(CHART_COLORS.downTint);
    expect(geom.hatchFg).toBe(CHART_COLORS.down);
    expect(geom.sentence).toContain(', past Stop (-$250.00).');
  });

  it('preserves exact Rational realized-layer comparisons at sub-mill precision and formats sub-half-cent boundaries as $0.00', () => {
    const base = makeStockEvaluation({ mark: '50.00' });
    const subCentEval: AvailableTradeEvaluation = {
      ...base,
      realizedPnl: ExactNumber.fromDecimalString('0.00001'),
      realizedPnlDisplay: '$0.00',
      openPnl: ExactNumber.fromDecimalString('-0.00002'),
      openPnlDisplay: '$0.00',
      combinedPnl: ExactNumber.fromDecimalString('-0.00001'),
      combinedPnlDisplay: '$0.00',
      atStopTotalPnl: ExactNumber.fromDecimalString('-0.004'),
      atTargetTotalPnl: ExactNumber.fromDecimalString('0.004'),
      priorTotalPnl: null,
    };
    const geom = buildGaugeGeometry({
      symbol: 'AXIO',
      evaluation: subCentEval,
      big: true,
    });
    expect(geom.labels.map((l) => l.text)).toEqual(['Stop $0.00', 'Target $0.00']);
    expect(geom.sentence).toBe('AXIO P&L $0.00, between Stop ($0.00) and Target ($0.00).');
    // Sub-half-cent realized is below display threshold so no solid realized bar is drawn, while combined < realized selects downTint
    expect(geom.bars.map((b) => (b.kind === 'hatch' ? 'hatch' : b.fill))).toEqual([
      CHART_COLORS.downTint,
    ]);
  });

  it('keeps coordinates finite and non-negative on degenerate all-zero spans', () => {
    // Entry 50, Stop 50, Target 50, Mark 50 -> all P&L values are 0 -> pad falls back to 1
    const base = makeStockEvaluation({ mark: '50.00' });
    const degenerate: AvailableTradeEvaluation = {
      ...base,
      realizedPnl: fromInteger(0),
      combinedPnl: fromInteger(0),
      atStopTotalPnl: fromInteger(0),
      atTargetTotalPnl: fromInteger(0),
      priorTotalPnl: fromInteger(0),
      dailyChange: fromInteger(0),
    };
    const geom = buildGaugeGeometry({ symbol: 'AXIO', evaluation: degenerate, big: true });
    for (const bar of geom.bars) {
      expect(Number.isFinite(bar.x)).toBe(true);
      expect(Number.isFinite(bar.width)).toBe(true);
      expect(bar.width).toBeGreaterThanOrEqual(0);
    }
    for (const tick of geom.ticks) {
      expect(Number.isFinite(tick.centerX)).toBe(true);
    }
    expect(geom.arrows).toEqual([]);
    expect(geom.sentence).toContain('AXIO P&L');
  });

  it('maintains bounded finite coordinates and monotonic tick order across arbitrary P&L configurations', () => {
    const centsArb = fc.integer({ min: -500000, max: 500000 });
    const base = makeStockEvaluation({ mark: '52.00' });
    fc.assert(
      fc.property(
        centsArb,
        centsArb,
        centsArb,
        centsArb,
        fc.option(centsArb, { nil: null }),
        fc.boolean(),
        (realizedCents, openCents, stopDeltaCents, targetDeltaCents, priorCents, big) => {
          const toRat = (c: number) => fromDecimalString((c / 100).toFixed(2));
          const combinedCents = realizedCents + openCents;
          const stopBoundaryCents = -Math.abs(stopDeltaCents) - 100;
          const targetBoundaryCents = Math.abs(targetDeltaCents) + 100;
          const stopBreached = combinedCents < stopBoundaryCents;
          const targetReached = combinedCents > targetBoundaryCents;
          const evalCase: AvailableTradeEvaluation = {
            ...base,
            realizedPnl: toRat(realizedCents),
            openPnl: toRat(openCents),
            combinedPnl: toRat(combinedCents),
            atStopTotalPnl: toRat(stopBoundaryCents),
            atTargetTotalPnl: toRat(targetBoundaryCents),
            priorTotalPnl: priorCents !== null ? toRat(priorCents) : null,
            stopCondition: {
              ...base.stopCondition,
              status: stopBreached ? 'Breached' : 'Active',
            },
            targetCondition: {
              ...base.targetCondition,
              status: targetReached ? 'Reached' : 'Active',
            },
          };
          const geom = buildGaugeGeometry({ symbol: 'AXIO', evaluation: evalCase, big });

          for (const bar of geom.bars) {
            expect(Number.isFinite(bar.x)).toBe(true);
            expect(Number.isFinite(bar.width)).toBe(true);
            expect(bar.x).toBeGreaterThanOrEqual(-1e-6);
            expect(bar.width).toBeGreaterThanOrEqual(0);
            expect(bar.x + bar.width).toBeLessThanOrEqual(geom.width + 1e-6);
          }
          expect(geom.bars.some((b) => b.kind === 'hatch')).toBe(stopBreached || targetReached);
          if (stopBreached) {
            expect(geom.hatchBg).toBe(CHART_COLORS.downTint);
            expect(geom.hatchFg).toBe(CHART_COLORS.down);
          } else {
            expect(geom.hatchBg).toBe(CHART_COLORS.upTint);
            expect(geom.hatchFg).toBe(CHART_COLORS.up);
          }
          const stopTick = geom.ticks.find((t) => t.kind === 'stop')!;
          const zeroTick = geom.ticks.find((t) => t.kind === 'zero')!;
          const targetTick = geom.ticks.find((t) => t.kind === 'target')!;
          expect(stopTick.centerX).toBeLessThan(zeroTick.centerX);
          expect(zeroTick.centerX).toBeLessThan(targetTick.centerX);
        },
      ),
      { numRuns: 150 },
    );
  });

  it('omits unavailable boundary ticks, labels, and arrows when both boundary totals are null', () => {
    const base = makeStockEvaluation({ mark: '52.00' });
    const unavailableBounds: AvailableTradeEvaluation = {
      ...base,
      atStopTotalPnl: null,
      atTargetTotalPnl: null,
    };
    const noBoundsGeom = buildGaugeGeometry({
      symbol: 'BREN',
      evaluation: unavailableBounds,
      big: true,
    });
    expect(noBoundsGeom.ticks.map((t) => t.kind)).toEqual(['zero']);
    expect(noBoundsGeom.labels).toEqual([]);
    expect(noBoundsGeom.arrows).toEqual([]);
    expect(noBoundsGeom.sentence).toBe('BREN P&L +$200.00.');
  });

  it('renders single available boundary with centered y=48 arrow when only one boundary is null', () => {
    const base = makeStockEvaluation({ mark: '52.00' });
    const stopOnlyGeom = buildGaugeGeometry({
      symbol: 'BREN',
      evaluation: { ...base, atTargetTotalPnl: null },
      big: true,
    });
    expect(stopOnlyGeom.ticks.map((t) => t.kind)).toEqual(['zero', 'stop']);
    expect(stopOnlyGeom.labels.map((l) => l.text)).toEqual(['Stop -$250.00']);
    expect(stopOnlyGeom.arrows).toHaveLength(1);
    expect(stopOnlyGeom.arrows[0]).toMatchObject({ color: CHART_COLORS.down, cy: 48 });

    const targetOnlyGeom = buildGaugeGeometry({
      symbol: 'BREN',
      evaluation: { ...base, atStopTotalPnl: null },
      big: true,
    });
    expect(targetOnlyGeom.ticks.map((t) => t.kind)).toEqual(['zero', 'target']);
    expect(targetOnlyGeom.labels.map((l) => l.text)).toEqual(['Target +$500.00']);
    expect(targetOnlyGeom.arrows).toHaveLength(1);
    expect(targetOnlyGeom.arrows[0]).toMatchObject({ color: CHART_COLORS.up, cy: 48 });
  });

  it('points both same-side arrows left with Target closer on y=44 when Target is reached', () => {
    // Target Reached (+$600 vs atTarget +$500, atStop -$250) -> both arrows point left, Target is closer (y=44)
    const targetExceeded = makeStockEvaluation({ mark: '56.00' });
    const exceededGeom = buildGaugeGeometry({
      symbol: 'AXIO',
      evaluation: targetExceeded,
      big: true,
    });
    expect(exceededGeom.arrows.map((a) => [a.color, a.cy])).toEqual([
      [CHART_COLORS.down, 53],
      [CHART_COLORS.up, 44],
    ]);
    expect(exceededGeom.arrows[0]?.headPath).toMatch(/l7 -4v8z$/);
    expect(exceededGeom.arrows[1]?.headPath).toMatch(/l7 -4v8z$/);
  });
});
