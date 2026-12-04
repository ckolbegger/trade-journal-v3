import {
  abs,
  cmp,
  ExactNumber,
  isPositive,
  isZero,
  toDecimalString,
  toMoneyString,
  type Rational,
} from '../../shared/exact-number';
import type { AvailableTradeEvaluation } from '../../trade-analysis/evaluate';
import { CHART_COLORS } from '../charts/chart-tokens';

export type GaugeBar =
  | {
      readonly kind: 'fill';
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly fill: string;
    }
  | {
      readonly kind: 'hatch';
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    };

export interface GaugeTick {
  readonly kind: 'zero' | 'stop' | 'target';
  readonly centerX: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly color: string;
}

export interface GaugeLabel {
  readonly x: number;
  readonly y: number;
  readonly anchor: 'start' | 'middle' | 'end';
  readonly text: string;
  readonly color: string;
}

export interface GaugeArrow {
  readonly linePath: string;
  readonly headPath: string;
  readonly cx: number;
  readonly cy: number;
  readonly color: string;
}

export interface GaugeGeometry {
  readonly width: number;
  readonly height: number;
  readonly trackY: number;
  readonly hatchBg: string;
  readonly hatchFg: string;
  readonly sentence: string;
  readonly bars: readonly GaugeBar[];
  readonly ticks: readonly GaugeTick[];
  readonly priorDot: {
    readonly cx: number;
    readonly cy: number;
    readonly r: number;
    readonly fill: string;
    readonly stroke: string;
  } | null;
  readonly currentBox: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly stroke: string;
  };
  readonly labels: readonly GaugeLabel[];
  readonly arrows: readonly GaugeArrow[];
}

const COMPACT_WIDTH = 130;
const BIG_WIDTH = 480;
const COMPACT_HEIGHT = 20;
const BIG_HEIGHT = 60;
const COMPACT_TOP = 4;
const BIG_TOP = 20;
const COMPACT_BAR_HEIGHT = 11;
const BIG_BAR_HEIGHT = 14;
const LABEL_Y = 12;
const LABEL_ANCHOR_EDGE = 110;
const ARROW_Y_INNER = 44;
const ARROW_Y_CENTER = 48;
const ARROW_Y_OUTER = 53;
const MIN_ARROW_PX = 5;
const HALF_CENT = ExactNumber.fromDecimalString('0.005');

function toFloat(r: Rational): number {
  return Number(toDecimalString(r, 4));
}

function formatGaugeMoney(r: Rational): string {
  if (cmp(abs(r), HALF_CENT) < 0) {
    return '$0.00';
  }
  return toMoneyString(r, true);
}

function buildSentence(params: {
  readonly symbol: string;
  readonly evaluation: AvailableTradeEvaluation;
  readonly hasRealized: boolean;
  readonly atStopText: string | null;
  readonly atTargetText: string | null;
}): string {
  const { symbol, evaluation, hasRealized, atStopText, atTargetText } = params;
  const pnlHead = hasRealized ? evaluation.combinedPnlDisplay : evaluation.openPnlDisplay;
  const realizedNote = hasRealized
    ? ` (${evaluation.realizedPnlDisplay} realized, ${evaluation.openPnlDisplay} open)`
    : '';
  let standingClause = '';
  if (evaluation.stopCondition.status === 'Breached' && atStopText) {
    standingClause = `, past Stop (${atStopText})`;
  } else if (evaluation.targetCondition.status === 'Reached' && atTargetText) {
    standingClause = `, at Target (${atTargetText})`;
  } else if (atStopText && atTargetText) {
    standingClause = `, between Stop (${atStopText}) and Target (${atTargetText})`;
  }
  return `${symbol} P&L ${pnlHead}${realizedNote}${standingClause}.`;
}

function computeLabelAnchor(xx: number, width: number): 'start' | 'middle' | 'end' {
  if (xx < LABEL_ANCHOR_EDGE) return 'start';
  if (xx > width - LABEL_ANCHOR_EDGE) return 'end';
  return 'middle';
}

function resolveArrowYs(params: {
  readonly hasAtStop: boolean;
  readonly hasAtTarget: boolean;
  readonly atStop: number;
  readonly atTarget: number;
  readonly now: number;
}): { readonly stopY: number; readonly targetY: number } {
  const { hasAtStop, hasAtTarget, atStop, atTarget, now } = params;
  const sameSide = hasAtStop && hasAtTarget && Math.sign(atStop - now) === Math.sign(atTarget - now);
  if (!sameSide) {
    return { stopY: ARROW_Y_CENTER, targetY: ARROW_Y_CENTER };
  }
  const stopCloser = Math.abs(atStop - now) <= Math.abs(atTarget - now);
  return stopCloser
    ? { stopY: ARROW_Y_INNER, targetY: ARROW_Y_OUTER }
    : { stopY: ARROW_Y_OUTER, targetY: ARROW_Y_INNER };
}

export function buildGaugeGeometry(params: {
  readonly symbol: string;
  readonly evaluation: AvailableTradeEvaluation;
  readonly big: boolean;
  readonly hasLotMatches?: boolean;
}): GaugeGeometry {
  const { symbol, evaluation, big, hasLotMatches = false } = params;

  const realizedRat = evaluation.realizedPnl;
  const combinedRat = evaluation.combinedPnl;
  const hasAtStop = evaluation.atStopTotalPnl !== null;
  const hasAtTarget = evaluation.atTargetTotalPnl !== null;
  const atStopRat = evaluation.atStopTotalPnl ?? combinedRat;
  const atTargetRat = evaluation.atTargetTotalPnl ?? combinedRat;

  const re = toFloat(realizedRat);
  const now = toFloat(combinedRat);
  const atStop = toFloat(atStopRat);
  const atTarget = toFloat(atTargetRat);
  const prior = evaluation.priorTotalPnl !== null ? toFloat(evaluation.priorTotalPnl) : null;

  const vals = [now, atStop, atTarget, 0, re, ...(prior !== null ? [prior] : [])];
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  const pad = (hi - lo) * 0.08 || 1;
  lo -= pad;
  hi += pad;

  const width = big ? BIG_WIDTH : COMPACT_WIDTH;
  const height = big ? BIG_HEIGHT : COMPACT_HEIGHT;
  const top = big ? BIG_TOP : COMPACT_TOP;
  const barHeight = big ? BIG_BAR_HEIGHT : COMPACT_BAR_HEIGHT;
  const xAt = (v: number) => ((v - lo) / (hi - lo)) * width;

  const stopBreached = evaluation.stopCondition.status === 'Breached';
  const targetReached = evaluation.targetCondition.status === 'Reached';
  const atStopText = evaluation.atStopTotalPnl ? formatGaugeMoney(evaluation.atStopTotalPnl) : null;
  const atTargetText = evaluation.atTargetTotalPnl
    ? formatGaugeMoney(evaluation.atTargetTotalPnl)
    : null;
  const hasRealized = hasLotMatches || cmp(abs(realizedRat), HALF_CENT) >= 0;

  const sentence = buildSentence({
    symbol,
    evaluation,
    hasRealized,
    atStopText,
    atTargetText,
  });

  const makeFillBar = (a: number, b: number, fill: string): GaugeBar => {
    const xa = xAt(a);
    const xb = xAt(b);
    return {
      kind: 'fill',
      x: Math.min(xa, xb),
      y: top,
      width: Math.max(Math.abs(xb - xa), 0),
      height: barHeight,
      fill,
    };
  };

  const makeHatchBar = (a: number, b: number): GaugeBar => {
    const xa = xAt(a);
    const xb = xAt(b);
    return {
      kind: 'hatch',
      x: Math.min(xa, xb),
      y: top,
      width: Math.max(Math.abs(xb - xa), 0),
      height: barHeight,
    };
  };

  const bars: GaugeBar[] = [];
  if (hasRealized && !isZero(realizedRat)) {
    bars.push(makeFillBar(0, re, isPositive(realizedRat) ? CHART_COLORS.up : CHART_COLORS.down));
  }
  if (stopBreached && hasAtStop && cmp(combinedRat, atStopRat) < 0) {
    if (cmp(realizedRat, atStopRat) > 0) {
      bars.push(makeFillBar(re, atStop, CHART_COLORS.downTint));
    }
    const startVal = cmp(realizedRat, atStopRat) <= 0 ? re : atStop;
    bars.push(makeHatchBar(startVal, now));
  } else if (!stopBreached && targetReached && hasAtTarget && cmp(combinedRat, atTargetRat) > 0) {
    if (cmp(realizedRat, atTargetRat) < 0) {
      bars.push(makeFillBar(re, atTarget, CHART_COLORS.upTint));
    }
    const startVal = cmp(realizedRat, atTargetRat) >= 0 ? re : atTarget;
    bars.push(makeHatchBar(startVal, now));
  } else {
    const segmentFill =
      cmp(combinedRat, realizedRat) < 0 ? CHART_COLORS.downTint : CHART_COLORS.upTint;
    bars.push(makeFillBar(re, now, segmentFill));
  }

  const makeTick = (
    kind: GaugeTick['kind'],
    v: number,
    color: string,
    w: number,
    extend: number,
  ): GaugeTick => {
    const centerX = xAt(v);
    return {
      kind,
      centerX,
      x: centerX - w / 2,
      y: top - extend,
      width: w,
      height: barHeight + 2 * extend,
      color,
    };
  };

  const ticks: GaugeTick[] = [makeTick('zero', 0, CHART_COLORS.ink, 1.5, 2)];
  if (hasAtStop) ticks.push(makeTick('stop', atStop, CHART_COLORS.down, 3, 3));
  if (hasAtTarget) ticks.push(makeTick('target', atTarget, CHART_COLORS.up, 3, 3));

  const labels: GaugeLabel[] = [];
  const arrows: GaugeArrow[] = [];
  if (big) {
    const makeArrow = (to: number, color: string, y: number): GaugeArrow | null => {
      const a = xAt(now);
      const b = xAt(to);
      if (Math.abs(b - a) < MIN_ARROW_PX) return null;
      const dir = b > a ? 1 : -1;
      return {
        linePath: `M${a.toFixed(1)} ${y}H${(b - dir * MIN_ARROW_PX).toFixed(1)}`,
        headPath: `M${b.toFixed(1)} ${y}l${-dir * 7} -4v8z`,
        cx: a,
        cy: y,
        color,
      };
    };

    const { stopY, targetY } = resolveArrowYs({
      hasAtStop,
      hasAtTarget,
      atStop,
      atTarget,
      now,
    });

    if (atStopText) {
      const xx = xAt(atStop);
      labels.push({
        x: xx,
        y: LABEL_Y,
        anchor: computeLabelAnchor(xx, width),
        text: `Stop ${atStopText}`,
        color: CHART_COLORS.down,
      });
      const arrow = makeArrow(atStop, CHART_COLORS.down, stopY);
      if (arrow) arrows.push(arrow);
    }
    if (atTargetText) {
      const xx = xAt(atTarget);
      labels.push({
        x: xx,
        y: LABEL_Y,
        anchor: computeLabelAnchor(xx, width),
        text: `Target ${atTargetText}`,
        color: CHART_COLORS.up,
      });
      const arrow = makeArrow(atTarget, CHART_COLORS.up, targetY);
      if (arrow) arrows.push(arrow);
    }
  }

  return {
    width,
    height,
    trackY: top + barHeight / 2 - 1.5,
    hatchBg: stopBreached ? CHART_COLORS.downTint : CHART_COLORS.upTint,
    hatchFg: stopBreached ? CHART_COLORS.down : CHART_COLORS.up,
    sentence,
    bars,
    ticks,
    priorDot:
      prior !== null
        ? {
            cx: xAt(prior),
            cy: top + barHeight / 2,
            r: big ? 4 : 3,
            fill: CHART_COLORS.paper,
            stroke: CHART_COLORS.muted,
          }
        : null,
    currentBox: {
      x: xAt(now) - (big ? 5 : 4),
      y: top - 2,
      width: big ? 10 : 8,
      height: barHeight + 4,
      stroke: CHART_COLORS.ink,
    },
    labels,
    arrows,
  };
}
