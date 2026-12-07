import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cmp, fromDecimalString } from '../../src/shared/exact-number';
import { buildPriceTrackGeometry } from '../../src/ui/trades/price-track-geometry';

describe('PriceTrack pure geometry', () => {
  it('computes long-stock zones, entry/prior/current markers, and left-to-right end labels', () => {
    const geom = buildPriceTrackGeometry({
      symbol: 'AXIO',
      zones: [
        { kind: 'stop', boundary: fromDecimalString('47.00'), direction: 'Below' },
        { kind: 'target', boundary: fromDecimalString('56.00'), direction: 'Above' },
      ],
      entryPrice: fromDecimalString('50.00'),
      currentMark: fromDecimalString('52.00'),
      priorMark: fromDecimalString('51.00'),
      priorLabel: 'Nov 3',
    });

    expect(geom.ariaLabel).toBe('AXIO Stop and Target price track');
    expect(geom.title).toBe('AXIO');
    expect(geom.zones).toHaveLength(2);
    expect(geom.zones[0]).toMatchObject({
      kind: 'stop',
      direction: 'Below',
      leftPct: 0,
      rightPct: null,
      borderRadius: '999px 0 0 999px',
    });
    expect(geom.zones[1]).toMatchObject({
      kind: 'target',
      direction: 'Above',
      leftPct: null,
      rightPct: 0,
      borderRadius: '0 999px 999px 0',
    });
    expect(geom.zones[0]!.boundaryLeftPct).toBeLessThan(geom.entryMarker!.leftPct);
    expect(geom.entryMarker!.leftPct).toBeLessThan(geom.priorMarker!.leftPct);
    expect(geom.priorMarker!.leftPct).toBeLessThan(geom.currentMarker.leftPct);
    expect(geom.currentMarker.leftPct).toBeLessThan(geom.zones[1]!.boundaryLeftPct);
    expect(geom.entryMarker?.label).toBe('Avg $50.00');
    expect(geom.priorMarker?.label).toBe('Nov 3 $51.00');
    expect(geom.currentMarker.label).toBe('Now $52.00');
    expect(geom.endLabels).toEqual(['Stop $47.00', 'Target $56.00']);
  });

  it('supports Above stop and Below target directions without an inverted flag', () => {
    const geom = buildPriceTrackGeometry({
      symbol: 'DALE Put ($57.50)',
      zones: [
        { kind: 'stop', boundary: fromDecimalString('4.20'), direction: 'Above' },
        { kind: 'target', boundary: fromDecimalString('0.80'), direction: 'Below' },
      ],
      entryPrice: fromDecimalString('2.10'),
      currentMark: fromDecimalString('1.50'),
      priorMark: null,
      priorLabel: null,
    });

    expect(geom.zones[0]).toMatchObject({
      kind: 'stop',
      direction: 'Above',
      leftPct: null,
      rightPct: 0,
      borderRadius: '0 999px 999px 0',
    });
    expect(geom.zones[1]).toMatchObject({
      kind: 'target',
      direction: 'Below',
      leftPct: 0,
      rightPct: null,
      borderRadius: '999px 0 0 999px',
    });
    expect(geom.priorMarker).toBeNull();
    expect(geom.endLabels).toEqual(['Target $0.80', 'Stop $4.20']);
  });

  it('supports null entryPrice, multi-tick referenceTicks, and placeholder on single-zone tracks', () => {
    const withStrikeOnlyStop = buildPriceTrackGeometry({
      symbol: 'BREN',
      zones: [{ kind: 'stop', boundary: fromDecimalString('96.00'), direction: 'Below' }],
      referenceTicks: [
        { label: 'Strike', price: fromDecimalString('100.00') },
        { label: 'Breakeven', price: fromDecimalString('104.00') },
      ],
      entryPrice: null,
      currentMark: fromDecimalString('103.60'),
      priorMark: null,
      priorLabel: null,
    });

    expect(withStrikeOnlyStop.entryMarker).toBeNull();
    expect(withStrikeOnlyStop.referenceTicks).toHaveLength(2);
    expect(withStrikeOnlyStop.referenceTicks[0]).toMatchObject({
      label: 'Strike',
      priceDisplay: '$100.00',
      tooltip: 'Strike $100.00',
    });
    expect(withStrikeOnlyStop.endLabels).toEqual([
      'Stop $96.00',
      'Strike $100.00',
      'Breakeven $104.00',
      '—',
    ]);

    const strikeOnly = buildPriceTrackGeometry({
      symbol: 'BREN',
      zones: [],
      referenceTicks: [{ label: 'Strike', price: fromDecimalString('100.00') }],
      entryPrice: null,
      currentMark: fromDecimalString('103.60'),
      priorMark: null,
      priorLabel: null,
    });
    expect(strikeOnly.endLabels).toEqual(['—', 'Strike $100.00', '—']);
  });

  it('adds opposite-end placeholder when multiple zones share the same direction', () => {
    const bothAbove = buildPriceTrackGeometry({
      symbol: 'CALL-SPREAD',
      zones: [
        { kind: 'target', boundary: fromDecimalString('110.00'), direction: 'Above' },
        { kind: 'target', boundary: fromDecimalString('120.00'), direction: 'Above' },
      ],
      entryPrice: fromDecimalString('105.00'),
      currentMark: fromDecimalString('108.00'),
      priorMark: null,
      priorLabel: null,
    });
    expect(bothAbove.endLabels).toEqual(['—', 'Target $110.00', 'Target $120.00']);

    const bothBelow = buildPriceTrackGeometry({
      symbol: 'PUT-SPREAD',
      zones: [
        { kind: 'stop', boundary: fromDecimalString('90.00'), direction: 'Below' },
        { kind: 'stop', boundary: fromDecimalString('95.00'), direction: 'Below' },
      ],
      entryPrice: fromDecimalString('100.00'),
      currentMark: fromDecimalString('98.00'),
      priorMark: null,
      priorLabel: null,
    });
    expect(bothBelow.endLabels).toEqual(['Stop $90.00', 'Stop $95.00', '—']);
  });

  it('handles negative and zero signed spread prices and collapsed spans cleanly', () => {
    const creditSpread = buildPriceTrackGeometry({
      symbol: 'IRON-CONDOR',
      zones: [
        { kind: 'stop', boundary: fromDecimalString('-4.00'), direction: 'Below' },
        { kind: 'target', boundary: fromDecimalString('0.00'), direction: 'Above' },
      ],
      referenceTicks: [{ label: 'Credit', price: fromDecimalString('-2.50') }],
      entryPrice: fromDecimalString('-2.50'),
      currentMark: fromDecimalString('-2.45'),
      priorMark: null,
      priorLabel: null,
    });

    expect(creditSpread.endLabels).toEqual(['Stop -$4.00', 'Credit -$2.50', 'Target $0.00']);
    expect(creditSpread.entryMarker?.label).toBe('Avg -$2.50');
    expect(creditSpread.entryMarker?.placeBelow).toBe(true);
    expect(creditSpread.currentMarker.label).toBe('Now -$2.45');

    const collapsed = buildPriceTrackGeometry({
      symbol: 'FLAT',
      zones: [],
      entryPrice: fromDecimalString('0.00'),
      currentMark: fromDecimalString('0.00'),
      priorMark: null,
      priorLabel: null,
    });
    expect(Number.isFinite(collapsed.currentMarker.leftPct)).toBe(true);
    expect(collapsed.currentMarker.leftPct).toBeCloseTo(50, 5);
    expect(collapsed.endLabels).toEqual(['—', '—']);
  });

  it('defaults priorMarker label to Prior when priorLabel is null', () => {
    const defaultPriorLabel = buildPriceTrackGeometry({
      symbol: 'AXIO',
      zones: [],
      entryPrice: null,
      currentMark: fromDecimalString('52.00'),
      priorMark: fromDecimalString('51.00'),
      priorLabel: null,
    });
    expect(defaultPriorLabel.priorMarker?.label).toBe('Prior $51.00');
  });

  it('maintains bounded percents, non-negative zone widths, and monotonic axis mapping across random signed prices', () => {
    const centsArb = fc.integer({ min: -50000, max: 50000 });
    const dirArb = fc.constantFrom<'Below' | 'Above'>('Below', 'Above');
    const toRat = (c: number) => fromDecimalString((c / 100).toFixed(2));
    fc.assert(
      fc.property(
        centsArb,
        centsArb,
        dirArb,
        dirArb,
        fc.option(centsArb, { nil: null }),
        fc.option(centsArb, { nil: null }),
        centsArb,
        fc.option(centsArb, { nil: null }),
        (stopC, targetC, stopDir, targetDir, refC, entryC, nowC, priorC) => {
          const stopRat = toRat(stopC);
          const targetRat = toRat(targetC);
          const geom = buildPriceTrackGeometry({
            symbol: 'SPRD',
            zones: [
              { kind: 'stop', boundary: stopRat, direction: stopDir },
              { kind: 'target', boundary: targetRat, direction: targetDir },
            ],
            referenceTicks:
              refC !== null ? [{ label: 'Strike', price: toRat(refC) }] : [],
            entryPrice: entryC !== null ? toRat(entryC) : null,
            currentMark: toRat(nowC),
            priorMark: priorC !== null ? toRat(priorC) : null,
            priorLabel: 'Prev',
          });

          for (const z of geom.zones) {
            expect(Number.isFinite(z.boundaryLeftPct)).toBe(true);
            expect(Number.isFinite(z.widthPct)).toBe(true);
            expect(z.boundaryLeftPct).toBeGreaterThanOrEqual(0);
            expect(z.boundaryLeftPct).toBeLessThanOrEqual(100);
            expect(z.widthPct).toBeGreaterThanOrEqual(0);
            expect(z.widthPct).toBeLessThanOrEqual(100);
          }
          for (const tick of geom.referenceTicks) {
            expect(Number.isFinite(tick.leftPct)).toBe(true);
            expect(tick.leftPct).toBeGreaterThanOrEqual(0);
            expect(tick.leftPct).toBeLessThanOrEqual(100);
          }
          if (geom.entryMarker) {
            expect(Number.isFinite(geom.entryMarker.leftPct)).toBe(true);
            expect(geom.entryMarker.leftPct).toBeGreaterThanOrEqual(0);
            expect(geom.entryMarker.leftPct).toBeLessThanOrEqual(100);
          }
          if (geom.priorMarker) {
            expect(Number.isFinite(geom.priorMarker.leftPct)).toBe(true);
            expect(geom.priorMarker.leftPct).toBeGreaterThanOrEqual(0);
            expect(geom.priorMarker.leftPct).toBeLessThanOrEqual(100);
          }
          expect(geom.currentMarker.leftPct).toBeGreaterThanOrEqual(0);
          expect(geom.currentMarker.leftPct).toBeLessThanOrEqual(100);
          if (cmp(stopRat, targetRat) < 0) {
            expect(geom.zones[0]!.boundaryLeftPct).toBeLessThanOrEqual(geom.zones[1]!.boundaryLeftPct);
          }
        },
      ),
      { numRuns: 150 },
    );
  });

  it('drops Avg label below track when entry and now are within 28% axis separation (AXIO and BREN Call cases)', () => {
    const axioGeom = buildPriceTrackGeometry({
      symbol: 'AXIO',
      zones: [
        { kind: 'stop', boundary: fromDecimalString('47.00'), direction: 'Below' },
        { kind: 'target', boundary: fromDecimalString('56.00'), direction: 'Above' },
      ],
      entryPrice: fromDecimalString('50.00'),
      currentMark: fromDecimalString('52.00'),
      priorMark: null,
      priorLabel: null,
    });
    expect(axioGeom.entryMarker?.placeBelow).toBe(true);

    const brenCallGeom = buildPriceTrackGeometry({
      symbol: 'BREN 18 Dec 2026 $100 Call',
      zones: [
        { kind: 'stop', boundary: fromDecimalString('2.00'), direction: 'Below' },
        { kind: 'target', boundary: fromDecimalString('6.50'), direction: 'Above' },
      ],
      entryPrice: fromDecimalString('3.40'),
      currentMark: fromDecimalString('4.20'),
      priorMark: null,
      priorLabel: null,
    });
    expect(brenCallGeom.entryMarker?.placeBelow).toBe(true);
  });

  it('keeps Avg label above track when entry and now are separated by at least 28% or when prior sits closer to entry than now', () => {
    const wideGeom = buildPriceTrackGeometry({
      symbol: 'AXIO',
      zones: [
        { kind: 'stop', boundary: fromDecimalString('47.00'), direction: 'Below' },
        { kind: 'target', boundary: fromDecimalString('56.00'), direction: 'Above' },
      ],
      entryPrice: fromDecimalString('48.00'),
      currentMark: fromDecimalString('55.00'),
      priorMark: null,
      priorLabel: null,
    });
    expect(wideGeom.entryMarker?.placeBelow).toBe(false);
    expect(wideGeom.entryMarker?.staggerAbove).toBe(false);

    const priorCloserGeom = buildPriceTrackGeometry({
      symbol: 'AXIO',
      zones: [
        { kind: 'stop', boundary: fromDecimalString('47.00'), direction: 'Below' },
        { kind: 'target', boundary: fromDecimalString('56.00'), direction: 'Above' },
      ],
      entryPrice: fromDecimalString('50.00'),
      currentMark: fromDecimalString('52.00'),
      priorMark: fromDecimalString('50.20'),
      priorLabel: 'Prior',
    });
    expect(priorCloserGeom.entryMarker?.placeBelow).toBe(false);
    expect(priorCloserGeom.entryMarker?.staggerAbove).toBe(true);
    expect(priorCloserGeom.entryMarker?.staggerBelow).toBe(false);
  });

  it('staggers Avg to lower below lane when placed below and prior sits within 28% axis cluster', () => {
    // Axis spans 47..56 -> span=9, min=45.74, max=57.26, scaled=11.52 -> 28% ≈ 3.226
    // prev=48.00 (~19.6%), entry=50.00 (~37.0%), now=50.50 (~41.3%):
    // |now - entry| ≈ 4.3% < 28%, |entry - prev| ≈ 17.4% >= 4.3% (so placeBelow=true) AND < 28% (so staggerBelow=true)
    const clusteredBelow = buildPriceTrackGeometry({
      symbol: 'AXIO',
      zones: [
        { kind: 'stop', boundary: fromDecimalString('47.00'), direction: 'Below' },
        { kind: 'target', boundary: fromDecimalString('56.00'), direction: 'Above' },
      ],
      entryPrice: fromDecimalString('50.00'),
      currentMark: fromDecimalString('50.50'),
      priorMark: fromDecimalString('48.00'),
      priorLabel: 'Nov 3',
    });
    expect(clusteredBelow.entryMarker?.placeBelow).toBe(true);
    expect(clusteredBelow.entryMarker?.staggerBelow).toBe(true);
    expect(clusteredBelow.entryMarker?.staggerAbove).toBe(false);
  });

  it('keeps Avg on primary below lane when priorMark is null or separated by at least 28%', () => {
    const noPrior = buildPriceTrackGeometry({
      symbol: 'AXIO',
      zones: [
        { kind: 'stop', boundary: fromDecimalString('47.00'), direction: 'Below' },
        { kind: 'target', boundary: fromDecimalString('56.00'), direction: 'Above' },
      ],
      entryPrice: fromDecimalString('50.00'),
      currentMark: fromDecimalString('50.50'),
      priorMark: null,
      priorLabel: null,
    });
    expect(noPrior.entryMarker?.placeBelow).toBe(true);
    expect(noPrior.entryMarker?.staggerBelow).toBe(false);

    // span=14, min=42.04, max=59.96, scaled=17.92 -> |51 - 45|/17.92 = 33.5% >= 28%
    const unclusteredBelow = buildPriceTrackGeometry({
      symbol: 'AXIO',
      zones: [
        { kind: 'stop', boundary: fromDecimalString('44.00'), direction: 'Below' },
        { kind: 'target', boundary: fromDecimalString('58.00'), direction: 'Above' },
      ],
      entryPrice: fromDecimalString('51.00'),
      currentMark: fromDecimalString('52.00'),
      priorMark: fromDecimalString('45.00'),
      priorLabel: 'Nov 3',
    });
    expect(unclusteredBelow.entryMarker?.placeBelow).toBe(true);
    expect(unclusteredBelow.entryMarker?.staggerBelow).toBe(false);
  });
});
