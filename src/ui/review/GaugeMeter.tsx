import { useId } from 'react';
import type { AvailableTradeEvaluation } from '../../trade-analysis/evaluate';
import { CHART_COLORS } from '../charts/chart-tokens';
import { buildGaugeGeometry } from './gauge-geometry';

interface GaugeMeterProps {
  readonly symbol: string;
  readonly evaluation: AvailableTradeEvaluation | null;
  readonly big: boolean;
  readonly hasLotMatches?: boolean;
}

export function GaugeMeter({ symbol, evaluation, big, hasLotMatches = false }: GaugeMeterProps) {
  const patternId = useId().replace(/:/g, '');

  if (!evaluation) {
    return (
      <span style={{ color: 'var(--muted)', fontSize: '0.84rem', whiteSpace: 'nowrap' }}>
        no Mark yet
      </span>
    );
  }

  const geom = buildGaugeGeometry({ symbol, evaluation, big, hasLotMatches });

  return (
    <svg
      width={geom.width}
      height={geom.height}
      viewBox={`0 0 ${geom.width} ${geom.height}`}
      role="img"
      aria-label={geom.sentence}
      style={{ display: 'block', maxWidth: '100%', height: 'auto' }}
    >
      <title>{geom.sentence}</title>
      <defs>
        <pattern
          id={patternId}
          width="5"
          height="5"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="5" height="5" fill={geom.hatchBg} />
          <rect width="2" height="5" fill={geom.hatchFg} />
        </pattern>
      </defs>

      {/* Neutral baseline track */}
      <rect x="0" y={geom.trackY} width={geom.width} height="3" fill={CHART_COLORS.track} />

      {/* Solid realized layer + open P&L / overrun hatch layers */}
      {geom.bars.map((bar, idx) => (
        <rect
          key={idx}
          x={bar.x.toFixed(1)}
          y={bar.y}
          width={bar.width.toFixed(1)}
          height={bar.height}
          fill={bar.kind === 'hatch' ? `url(#${patternId})` : bar.fill}
        />
      ))}

      {/* Zero, Stop, Target ticks */}
      {geom.ticks.map((tick) => (
        <rect
          key={tick.kind}
          x={tick.x.toFixed(1)}
          y={tick.y}
          width={tick.width}
          height={tick.height}
          fill={tick.color}
        />
      ))}

      {/* Prior session dot */}
      {geom.priorDot && (
        <circle
          cx={geom.priorDot.cx.toFixed(1)}
          cy={geom.priorDot.cy}
          r={geom.priorDot.r}
          fill={geom.priorDot.fill}
          stroke={geom.priorDot.stroke}
          strokeWidth="1.5"
        />
      )}

      {/* Current mark hollow box */}
      <rect
        x={geom.currentBox.x.toFixed(1)}
        y={geom.currentBox.y}
        width={geom.currentBox.width}
        height={geom.currentBox.height}
        rx="2"
        fill="none"
        stroke={geom.currentBox.stroke}
        strokeWidth="2.5"
      />

      {/* Big gauge labels & directional arrows */}
      {geom.labels.map((lbl) => (
        <text
          key={lbl.text}
          x={lbl.x.toFixed(1)}
          y={lbl.y}
          fontSize="11"
          fontWeight="650"
          fill={lbl.color}
          textAnchor={lbl.anchor}
        >
          {lbl.text}
        </text>
      ))}
      {geom.arrows.map((arrow, idx) => (
        <g key={idx}>
          <path d={arrow.linePath} stroke={arrow.color} strokeWidth="2" fill="none" />
          <path d={arrow.headPath} fill={arrow.color} />
          <circle cx={arrow.cx.toFixed(1)} cy={arrow.cy} r="2.5" fill={arrow.color} />
        </g>
      ))}
    </svg>
  );
}
