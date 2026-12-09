import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { TradeReplayModel } from '../../trade-analysis/replay';
import { CHART_COLORS, TONE_COLORS } from '../charts/chart-tokens';
import { buildCorridorGeometry } from './corridor-geometry';
import rpStyles from './Replay.module.css';

const NARROW_CHART_PX = 500;

const REF_LINE_STYLE = {
  stop: { stroke: CHART_COLORS.down, width: '1.4', dash: '6 3', weight: '650', fill: CHART_COLORS.down },
  target: { stroke: CHART_COLORS.up, width: '1.4', dash: '2 3', weight: '650', fill: CHART_COLORS.up },
  plan: { stroke: CHART_COLORS.ink, width: '1', dash: '4 4', weight: '400', fill: CHART_COLORS.muted },
  strike: { stroke: CHART_COLORS.muted, width: '1.3', dash: '2 3', weight: '600', fill: CHART_COLORS.muted },
} as const;

interface CorridorChartProps {
  readonly model: TradeReplayModel;
  readonly selectedIndex: number;
  readonly onSelectIndex: (index: number) => void;
}

interface HoverTipState {
  readonly sessionIndex: number;
  readonly clientX: number;
  readonly clientY: number;
}

export function CorridorChart({ model, selectedIndex, onSelectIndex }: CorridorChartProps) {
  const uid = useId().replace(/:/g, '');
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [narrow, setNarrow] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < NARROW_CHART_PX : false,
  );
  const [hoverTip, setHoverTip] = useState<HoverTipState | null>(null);

  useLayoutEffect(() => {
    const updateWidth = () => {
      const clientW = wrapRef.current?.clientWidth ?? 0;
      const w =
        clientW > 0
          ? clientW
          : typeof window !== 'undefined'
            ? window.innerWidth
            : 720;
      setNarrow(w < NARROW_CHART_PX);
    };
    updateWidth();

    if (typeof ResizeObserver !== 'undefined' && wrapRef.current) {
      const observer = new ResizeObserver(() => updateWidth());
      observer.observe(wrapRef.current);
      return () => observer.disconnect();
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', updateWidth);
      return () => window.removeEventListener('resize', updateWidth);
    }
    return undefined;
  }, []);

  const width = narrow ? 340 : 720;
  const geom = useMemo(
    () => buildCorridorGeometry(model, { width, narrow, selectedIndex }),
    [model, width, narrow, selectedIndex],
  );
  const selectedSession = model.sessions[selectedIndex] ?? model.sessions[model.sessions.length - 1]!;
  const hoveredSession =
    hoverTip !== null ? (model.sessions[hoverTip.sessionIndex] ?? null) : null;

  const upClipId = `up-${uid}`;
  const dnClipId = `dn-${uid}`;
  const bsClipId = `bs-${uid}`;
  const atClipId = `at-${uid}`;
  const patOverStopId = `p-over-s-${uid}`;
  const patOverTargetId = `p-over-t-${uid}`;

  return (
    <div ref={wrapRef} className={rpStyles.chartWrap}>
      <svg
        className={rpStyles.plot}
        viewBox={`0 0 ${geom.width} ${geom.height}`}
        role="img"
        aria-label={`${model.symbol} Corridor Replay chart up to ${selectedSession.sessionDateShort}`}
      >
        <defs>
          <pattern id={patOverStopId} width="6" height="6" patternUnits="userSpaceOnUse">
            <rect width="6" height="6" fill={CHART_COLORS.downTint} />
            <path d="M0 0L6 6M6 0L0 6" stroke={CHART_COLORS.down} strokeWidth="1.3" />
          </pattern>
          <pattern
            id={patOverTargetId}
            width="7"
            height="7"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="7" height="7" fill={CHART_COLORS.upTint} />
            <rect width="1.6" height="7" fill={CHART_COLORS.up} />
          </pattern>
          <clipPath id={upClipId}>
            <rect
              x="0"
              y={geom.pnlTop}
              width={geom.width}
              height={Math.max(0, geom.yZero - geom.pnlTop)}
            />
          </clipPath>
          <clipPath id={dnClipId}>
            <rect
              x="0"
              y={geom.yZero}
              width={geom.width}
              height={Math.max(0, geom.pnlBottom - geom.yZero)}
            />
          </clipPath>
          <clipPath id={bsClipId}>
            {geom.stopClipPolygons.map((pts, i) => (
              <polygon key={`sp-${i}`} points={pts} />
            ))}
          </clipPath>
          <clipPath id={atClipId}>
            {geom.targetClipPolygons.map((pts, i) => (
              <polygon key={`tp-${i}`} points={pts} />
            ))}
          </clipPath>
        </defs>

        {/* Explicit No Mark missing-session bands clipped strictly within Price and P&L panels */}
        {geom.missingBands.map((b) => (
          <g key={`gap-${b.sessionIndex}`}>
            <rect x={b.x} y={b.priceTop} width={b.width} height={b.priceHeight} fill={CHART_COLORS.band} />
            <rect x={b.x} y={b.top} width={b.width} height={b.height} fill={CHART_COLORS.band} />
          </g>
        ))}

        {/* Panel headings (rendered after bands so missing-session fills never occlude subtitles) */}
        <text x={geom.left} y={13} fontSize="11.5" fontWeight="650" fill={CHART_COLORS.ink}>
          {model.symbol} price
          {!geom.narrow && (
            <tspan dx="8" fontSize="10.5" fontWeight="400" fill={CHART_COLORS.muted}>
              {geom.priceCandles.length > 0 ? 'daily OHLC bars & closing Marks' : 'one Mark per session'}
            </tspan>
          )}
        </text>
        <text x={geom.left} y={geom.pnlTop - 8} fontSize="11.5" fontWeight="650" fill={CHART_COLORS.ink}>
          Trade P&amp;L
          {!geom.narrow && (
            <tspan dx="8" fontSize="10.5" fontWeight="400" fill={CHART_COLORS.muted}>
              dollars for the Position between Stop and Target rails
            </tspan>
          )}
        </text>

        {/* Price strip grid, axes, ref lines, Marks, and execution diamonds */}
        {geom.priceTicks.map((t, idx) => (
          <g key={`pt-${idx}`}>
            <path d={`M${geom.left} ${t.y.toFixed(1)}H${geom.plotRight}`} stroke={CHART_COLORS.grid} />
            <text
              x={geom.left - 5}
              y={(t.y + 3.5).toFixed(1)}
              textAnchor="end"
              fontSize="10.5"
              fill={CHART_COLORS.muted}
            >
              {t.label}
            </text>
          </g>
        ))}
        <path
          d={`M${geom.left} ${geom.priceTop}V${geom.priceBottom}`}
          stroke={CHART_COLORS.axis}
          fill="none"
        />
        {geom.priceRefLines.map((line, idx) => {
          const st = REF_LINE_STYLE[line.kind];
          return (
            <g key={`${line.kind}-${line.label}-${idx}`}>
              <path
                d={`M${geom.left} ${line.y.toFixed(1)}H${geom.plotRight}`}
                stroke={st.stroke}
                strokeWidth={st.width}
                strokeDasharray={st.dash}
                fill="none"
              />
              <text
                x={geom.plotRight + 6}
                y={(line.y + 3.5).toFixed(1)}
                fontSize="10.5"
                fontWeight={st.weight}
                fill={st.fill}
              >
                {line.label}
              </text>
            </g>
          );
        })}
        {geom.priceRuns.map((run, idx) => (
          <path
            key={`pr-${idx}`}
            d={run.path}
            fill="none"
            stroke={CHART_COLORS.axis}
            strokeWidth="1.4"
          />
        ))}
        {geom.priceCandles.map((candle) => {
          const fill = TONE_COLORS[candle.tone];
          return (
            <g
              key={`pc-${candle.sessionIndex}`}
              data-testid={`price-candle-${candle.sessionIndex}`}
              data-tone={candle.tone}
            >
              <line
                x1={candle.wickX.toFixed(1)}
                y1={candle.wickY1.toFixed(1)}
                x2={candle.wickX.toFixed(1)}
                y2={candle.wickY2.toFixed(1)}
                stroke={fill}
                strokeWidth={candle.selected ? '1.8' : '1.3'}
              />
              <rect
                x={candle.bodyX.toFixed(1)}
                y={candle.bodyY.toFixed(1)}
                width={candle.bodyWidth.toFixed(1)}
                height={candle.bodyHeight.toFixed(1)}
                fill={fill}
                stroke={candle.selected ? CHART_COLORS.ink : CHART_COLORS.paper}
                strokeWidth={candle.selected ? '1.3' : '0.8'}
                rx="1"
              />
            </g>
          );
        })}
        {geom.priceDots.map((dot) => (
          <circle
            key={`pd-${dot.sessionIndex}`}
            data-testid={`price-dot-${dot.sessionIndex}`}
            cx={dot.cx.toFixed(1)}
            cy={dot.cy.toFixed(1)}
            r={dot.r}
            fill={CHART_COLORS.ink}
            stroke={CHART_COLORS.paper}
            strokeWidth="1.5"
          />
        ))}
        {geom.execDiamonds.map((dia, idx) => (
          <path
            key={`dia-${idx}`}
            d={dia.d}
            fill={CHART_COLORS.paper}
            stroke={CHART_COLORS.ink}
            strokeWidth="2"
          />
        ))}
        {geom.selectedPriceLabel && (
          <text
            x={geom.selectedPriceLabel.x.toFixed(1)}
            y={geom.selectedPriceLabel.y.toFixed(1)}
            textAnchor={geom.selectedPriceLabel.anchor}
            fontSize="11.5"
            fontWeight="700"
            fill={CHART_COLORS.ink}
            paintOrder="stroke"
            stroke={CHART_COLORS.paper}
            strokeWidth="3"
          >
            {geom.selectedPriceLabel.text}
          </text>
        )}

        {/* X-axis session numbers between panels */}
        {geom.xAxisLabels.map((lbl, idx) => (
          <text
            key={`xl-${idx}`}
            x={lbl.x.toFixed(1)}
            y={(geom.priceBottom + 14).toFixed(1)}
            textAnchor="middle"
            fontSize="10.5"
            fontWeight={lbl.selected ? '700' : '400'}
            fill={lbl.selected ? CHART_COLORS.ink : CHART_COLORS.muted}
          >
            {lbl.label}
          </text>
        ))}

        {/* Trade P&L Corridor grid, zero axis, area runs, banked layer, overrun hatch, step rails */}
        {geom.pnlTicks.map((t, idx) => (
          <g key={`pnt-${idx}`}>
            <path d={`M${geom.left} ${t.y.toFixed(1)}H${geom.plotRight}`} stroke={CHART_COLORS.grid} />
            <text
              x={geom.left - 5}
              y={(t.y + 3.5).toFixed(1)}
              textAnchor="end"
              fontSize="10.5"
              fill={CHART_COLORS.muted}
            >
              {t.label}
            </text>
          </g>
        ))}
        <path
          d={`M${geom.left} ${geom.pnlTop}V${geom.pnlBottom}`}
          stroke={CHART_COLORS.axis}
          fill="none"
        />
        <path
          d={`M${geom.left} ${geom.yZero.toFixed(1)}H${geom.plotRight}`}
          stroke={CHART_COLORS.axis}
          strokeWidth="1.2"
        />

        {/* P&L open + banked + overrun clipped regions */}
        {geom.pnlRuns.map((run, idx) => (
          <g key={`pnlrun-${idx}`}>
            <g clipPath={`url(#${upClipId})`}>
              <path d={run.areaPath} fill={CHART_COLORS.upTint} />
              <path
                d={run.areaPath}
                fill={`url(#${patOverTargetId})`}
                clipPath={`url(#${atClipId})`}
              />
              <path
                d={run.linePath}
                fill="none"
                stroke={CHART_COLORS.up}
                strokeWidth="2"
                strokeLinejoin="round"
              />
            </g>
            <g clipPath={`url(#${dnClipId})`}>
              <path d={run.areaPath} fill={CHART_COLORS.downTint} />
              <path
                d={run.areaPath}
                fill={`url(#${patOverStopId})`}
                clipPath={`url(#${bsClipId})`}
              />
              <path
                d={run.linePath}
                fill="none"
                stroke={CHART_COLORS.down}
                strokeWidth="2"
                strokeLinejoin="round"
              />
            </g>
            {run.bankedRuns.map((bk, bIdx) => (
              <path
                key={`bk-${bIdx}`}
                d={bk.areaPath}
                fill={bk.sign === 'up' ? CHART_COLORS.up : CHART_COLORS.down}
              />
            ))}
          </g>
        ))}

        {/* Realized P&L dotted step level */}
        {geom.realizedStepPath && (
          <path
            d={geom.realizedStepPath}
            fill="none"
            stroke={CHART_COLORS.ink}
            strokeWidth="1.3"
            strokeDasharray="2 2"
          />
        )}

        {/* Vertical spread bounded max loss / max gain lines */}
        {geom.spreadBoundLines.map((bound) => (
          <g key={bound.kind}>
            <path
              d={`M${geom.left} ${bound.y.toFixed(1)}H${geom.plotRight}`}
              fill="none"
              stroke={CHART_COLORS.hairline}
              strokeWidth="1"
              strokeDasharray="2 3"
            />
            <text
              x={geom.plotRight - 4}
              y={(bound.y - 3).toFixed(1)}
              textAnchor="end"
              fontSize="10"
              fill={CHART_COLORS.muted}
            >
              {bound.label}
            </text>
          </g>
        ))}

        {/* Stop & Target step rails */}
        <path
          d={geom.stopRailPath}
          fill="none"
          stroke={CHART_COLORS.down}
          strokeWidth="1.5"
          strokeDasharray="6 3"
        />
        <path
          d={geom.targetRailPath}
          fill="none"
          stroke={CHART_COLORS.up}
          strokeWidth="1.5"
          strokeDasharray="2 3"
        />
        {geom.stopRailEndLabel && (
          <text
            x={geom.plotRight + 6}
            y={geom.stopRailEndY.toFixed(1)}
            fontSize="10.5"
            fontWeight="650"
            fill={CHART_COLORS.down}
          >
            {geom.stopRailEndLabel}
          </text>
        )}
        {geom.targetRailEndLabel && (
          <text
            x={geom.plotRight + 6}
            y={geom.targetRailEndY.toFixed(1)}
            fontSize="10.5"
            fontWeight="650"
            fill={CHART_COLORS.up}
          >
            {geom.targetRailEndLabel}
          </text>
        )}

        {/* P&L dots */}
        {geom.pnlDots.map((dot) => (
          <circle
            key={`pnd-${dot.sessionIndex}`}
            cx={dot.cx.toFixed(1)}
            cy={dot.cy.toFixed(1)}
            r={dot.r}
            fill={TONE_COLORS[dot.tone]}
            stroke={CHART_COLORS.paper}
            strokeWidth="1.2"
          />
        ))}

        {/* Execution triangles & labels */}
        {geom.execMarkers.map((em) => (
          <g key={`em-${em.sessionIndex}`}>
            <path d={em.triangleD} fill={CHART_COLORS.ink} />
            <text
              x={em.x.toFixed(1)}
              y={em.labelY.toFixed(1)}
              textAnchor={em.anchor}
              fontSize="10"
              fontWeight="650"
              fill={CHART_COLORS.ink}
            >
              {em.text}
            </text>
          </g>
        ))}

        {/* Missing-session No Mark labels rendered at top of P&L band with paper halo */}
        {geom.missingBands.map((b) =>
          b.width >= 52 ? (
            <text
              key={`gap-lbl-${b.sessionIndex}`}
              x={(b.x + b.width / 2).toFixed(1)}
              y={(b.top + 14).toFixed(1)}
              textAnchor="middle"
              fontSize="10"
              fill={CHART_COLORS.muted}
              paintOrder="stroke"
              stroke={CHART_COLORS.band}
              strokeWidth="3"
            >
              No Mark
            </text>
          ) : (
            <text
              key={`gap-lbl-${b.sessionIndex}`}
              fontSize="10"
              fill={CHART_COLORS.muted}
              textAnchor="end"
              paintOrder="stroke"
              stroke={CHART_COLORS.band}
              strokeWidth="3"
              transform={`translate(${b.textX.toFixed(1)} ${b.textY.toFixed(1)}) rotate(-90)`}
            >
              No Mark
            </text>
          ),
        )}

        {/* Daily Review Action row */}
        <text
          x={geom.left - 5}
          y={geom.actionLabels[0]?.y.toFixed(1) ?? (geom.pnlBottom + 46).toFixed(1)}
          textAnchor="end"
          fontSize="10"
          fill={CHART_COLORS.muted}
        >
          Action
        </text>
        {geom.actionLabels.map((al) =>
          al.code ? (
            <text
              key={`al-${al.sessionIndex}`}
              x={al.x.toFixed(1)}
              y={al.y.toFixed(1)}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight={al.selected ? '800' : '600'}
              fill={al.highlighted ? CHART_COLORS.noteBlue : CHART_COLORS.muted}
            >
              {al.code}
            </text>
          ) : null,
        )}

        {/* Selected session vertical cursor across both strips */}
        <path
          d={`M${geom.cursorX.toFixed(1)} ${geom.priceTop}V${geom.priceBottom}M${geom.cursorX.toFixed(1)} ${geom.pnlTop}V${geom.pnlBottom}`}
          stroke={CHART_COLORS.noteBlue}
          strokeWidth="1.5"
          fill="none"
        />

        {/* Interactive session hit targets */}
        {geom.hitTargets.map((ht) => (
          <rect
            key={`ht-${ht.sessionIndex}`}
            data-testid={`corridor-hit-${ht.sessionIndex}`}
            x={ht.x.toFixed(1)}
            y={ht.y}
            width={ht.width.toFixed(1)}
            height={ht.height}
            fill="transparent"
            style={{ cursor: 'pointer' }}
            onClick={() => onSelectIndex(ht.sessionIndex)}
            onMouseMove={(e) =>
              setHoverTip({ sessionIndex: ht.sessionIndex, clientX: e.clientX, clientY: e.clientY })
            }
            onMouseLeave={() => setHoverTip(null)}
          />
        ))}
      </svg>

      {hoverTip && hoveredSession && (
        <div
          className={rpStyles.tooltip}
          aria-hidden="true"
          data-testid="corridor-tooltip"
          style={{
            left: Math.max(
              8,
              Math.min(
                hoverTip.clientX + 14,
                (typeof window !== 'undefined' ? window.innerWidth : 900) - 300,
              ),
            ),
            top: Math.max(8, hoverTip.clientY - 40),
          }}
        >
          <div>
            <strong>{hoveredSession.sessionDateShort}</strong>
          </div>
          <div>
            {model.symbol}: {hoveredSession.markDisplay ?? (hoveredSession.inProgress ? 'Market open' : 'No Mark')}
          </div>
          {hoveredSession.bar && (
            <div className={rpStyles.tooltipMuted}>
              O {hoveredSession.bar.openDisplay} · H {hoveredSession.bar.highDisplay} · L{' '}
              {hoveredSession.bar.lowDisplay} · C {hoveredSession.bar.closeDisplay}
            </div>
          )}
          {model.instrumentKind === 'Option' && (
            <div>
              {model.optionContract?.right ?? 'Option'}:{' '}
              {hoveredSession.optionMarkDisplay ??
                (hoveredSession.inProgress ? 'Market open' : 'No Mark')}
            </div>
          )}
          <div>
            Trade P&amp;L:{' '}
            {hoveredSession.totalPnlDisplay
              ? `${hoveredSession.totalPnlDisplay}${hoveredSession.totalPnlRDisplay ? ` (${hoveredSession.totalPnlRDisplay})` : ''}`
              : 'Unavailable'}
          </div>
          <div>
            Realized {hoveredSession.realizedPnlDisplay} · Open{' '}
            {hoveredSession.openPnlDisplay ?? 'n/a'}
          </div>
          {hoveredSession.executionsToday.length > 0 && (
            <div className={rpStyles.tooltipMuted}>
              {hoveredSession.executionsToday
                .map((ex) => `${ex.side} ${ex.quantityDisplay} @ ${ex.fillPriceDisplay}`)
                .join(', ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
