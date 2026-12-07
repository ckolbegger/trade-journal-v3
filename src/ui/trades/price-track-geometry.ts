import { toDecimalString, toMoneyString, type Rational } from '../../shared/exact-number';

export type ZoneDirection = 'Below' | 'Above';

export interface PriceTrackZoneInput {
  readonly kind: 'stop' | 'target';
  readonly boundary: Rational;
  readonly direction: ZoneDirection;
}

export interface PriceTrackReferenceTickInput {
  readonly label: string;
  readonly price: Rational;
}

export interface PriceTrackZoneGeometry {
  readonly kind: 'stop' | 'target';
  readonly boundaryLeftPct: number;
  readonly direction: ZoneDirection;
  readonly leftPct: number | null;
  readonly rightPct: number | null;
  readonly widthPct: number;
  readonly borderRadius: string;
}

export interface PriceTrackReferenceTickGeometry {
  readonly label: string;
  readonly leftPct: number;
  readonly priceDisplay: string;
  readonly tooltip: string;
}

export interface PriceTrackMarkerGeometry {
  readonly leftPct: number;
  readonly label: string;
  readonly placeBelow?: boolean;
  readonly staggerBelow?: boolean;
  readonly staggerAbove?: boolean;
}

export interface PriceTrackGeometry {
  readonly ariaLabel: string;
  readonly title: string;
  readonly zones: readonly PriceTrackZoneGeometry[];
  readonly referenceTicks: readonly PriceTrackReferenceTickGeometry[];
  readonly entryMarker: PriceTrackMarkerGeometry | null;
  readonly priorMarker: PriceTrackMarkerGeometry | null;
  readonly currentMarker: PriceTrackMarkerGeometry;
  readonly endLabels: readonly string[];
}

function toNum(r: Rational): number {
  return Number(toDecimalString(r, 4));
}

function clampPct(val: number): number {
  return Math.max(0, Math.min(100, val));
}

const ENTRY_BELOW_THRESHOLD_PCT = 28;

export interface PriceTrackGeometryParams {
  readonly symbol: string;
  readonly zones: readonly PriceTrackZoneInput[];
  readonly referenceTicks?: readonly PriceTrackReferenceTickInput[];
  readonly entryPrice?: Rational | null;
  readonly currentMark: Rational;
  readonly priorMark: Rational | null;
  readonly priorLabel: string | null;
}

export function buildPriceTrackGeometry(
  params: PriceTrackGeometryParams,
): PriceTrackGeometry {
  const {
    symbol,
    zones,
    referenceTicks = [],
    entryPrice = null,
    currentMark,
    priorMark,
    priorLabel,
  } = params;

  const entry = entryPrice !== null ? toNum(entryPrice) : null;
  const now = toNum(currentMark);
  const prev = priorMark !== null ? toNum(priorMark) : null;

  const all: number[] = [
    ...zones.map((z) => toNum(z.boundary)),
    ...referenceTicks.map((t) => toNum(t.price)),
    ...(entry !== null ? [entry] : []),
    now,
    ...(prev !== null ? [prev] : []),
  ];
  const rawMin = Math.min(...all);
  const rawMax = Math.max(...all);
  const maxMag = Math.max(Math.abs(rawMin), Math.abs(rawMax));
  const span = Math.max(rawMax - rawMin, maxMag * 0.01, 0.01);
  const min = rawMin - span * 0.14;
  const max = rawMax + span * 0.14;
  const pct = (v: number) => clampPct(((v - min) / (max - min)) * 100);

  const builtZones: PriceTrackZoneGeometry[] = zones.map((z) => {
    const boundaryLeftPct = pct(toNum(z.boundary));
    if (z.direction === 'Below') {
      return {
        kind: z.kind,
        boundaryLeftPct,
        direction: z.direction,
        leftPct: 0,
        rightPct: null,
        widthPct: boundaryLeftPct,
        borderRadius: '999px 0 0 999px',
      };
    }
    return {
      kind: z.kind,
      boundaryLeftPct,
      direction: z.direction,
      leftPct: null,
      rightPct: 0,
      widthPct: 100 - boundaryLeftPct,
      borderRadius: '0 999px 999px 0',
    };
  });

  const builtRefTicks: PriceTrackReferenceTickGeometry[] = referenceTicks.map((t) => {
    const priceDisplay = toMoneyString(t.price);
    return {
      label: t.label,
      leftPct: pct(toNum(t.price)),
      priceDisplay,
      tooltip: `${t.label} ${priceDisplay}`,
    };
  });

  const nowPct = pct(now);
  const entryPct = entry !== null ? pct(entry) : null;
  const prevPct = prev !== null ? pct(prev) : null;
  const entryNearNow =
    entryPct !== null && Math.abs(nowPct - entryPct) < ENTRY_BELOW_THRESHOLD_PCT;
  const placeEntryBelow =
    entryNearNow &&
    (prevPct === null || Math.abs(entryPct - prevPct) >= Math.abs(nowPct - entryPct));
  const staggerEntryBelow =
    placeEntryBelow &&
    prevPct !== null &&
    Math.abs(entryPct - prevPct) < ENTRY_BELOW_THRESHOLD_PCT;
  const staggerEntryAbove = !placeEntryBelow && entryNearNow;

  const labeledItems: { readonly price: number; readonly text: string }[] = [
    ...zones.map((z) => ({
      price: toNum(z.boundary),
      text: `${z.kind === 'stop' ? 'Stop' : 'Target'} ${toMoneyString(z.boundary)}`,
    })),
    ...referenceTicks.map((t) => ({
      price: toNum(t.price),
      text: `${t.label} ${toMoneyString(t.price)}`,
    })),
  ];
  labeledItems.sort((a, b) => a.price - b.price);
  const endLabels = labeledItems.map((i) => i.text);
  if (endLabels.length === 0) {
    endLabels.push('—', '—');
  } else {
    const hasBelow = zones.some((z) => z.direction === 'Below');
    const hasAbove = zones.some((z) => z.direction === 'Above');
    if (!hasBelow) endLabels.unshift('—');
    if (!hasAbove) endLabels.push('—');
  }

  return {
    ariaLabel: `${symbol} Stop and Target price track`,
    title: symbol,
    zones: builtZones,
    referenceTicks: builtRefTicks,
    entryMarker:
      entryPct !== null && entryPrice !== null
        ? {
            leftPct: entryPct,
            label: `Avg ${toMoneyString(entryPrice)}`,
            placeBelow: placeEntryBelow,
            staggerBelow: staggerEntryBelow,
            staggerAbove: staggerEntryAbove,
          }
        : null,
    priorMarker:
      prevPct !== null && priorMark !== null
        ? {
            leftPct: prevPct,
            label: `${priorLabel ?? 'Prior'} ${toMoneyString(priorMark)}`,
          }
        : null,
    currentMarker: {
      leftPct: nowPct,
      label: `Now ${toMoneyString(currentMark)}`,
    },
    endLabels,
  };
}
