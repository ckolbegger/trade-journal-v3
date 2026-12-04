import type { TradeReplayModel } from '../../trade-analysis/replay';
import { CHART_COLORS, TONE_COLORS } from '../charts/chart-tokens';
import { buildSparklineGeometry } from './corridor-geometry';

interface ReplaySparklineProps {
  readonly model: TradeReplayModel;
  readonly width?: number;
  readonly height?: number;
}

export function ReplaySparkline({ model, width = 200, height = 48 }: ReplaySparklineProps) {
  const geom = buildSparklineGeometry(model, width, height);

  return (
    <svg
      width={geom.width}
      height={geom.height}
      viewBox={`0 0 ${geom.width} ${geom.height}`}
      aria-hidden="true"
    >
      <line
        x1={0}
        x2={geom.width}
        y1={geom.yZero.toFixed(1)}
        y2={geom.yZero.toFixed(1)}
        stroke={CHART_COLORS.hairline}
      />
      <path
        d={geom.stopRailPath}
        fill="none"
        stroke={CHART_COLORS.down}
        strokeWidth="1.3"
        strokeDasharray="4 3"
      />
      <path
        d={geom.targetRailPath}
        fill="none"
        stroke={CHART_COLORS.up}
        strokeWidth="1.3"
        strokeDasharray="4 3"
      />
      {geom.pnlLinePaths.map((d, idx) => (
        <path
          key={idx}
          d={d}
          fill="none"
          stroke={CHART_COLORS.ink}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      ))}
      {geom.lastDot && (
        <circle
          cx={geom.lastDot.cx.toFixed(1)}
          cy={geom.lastDot.cy.toFixed(1)}
          r="3.5"
          fill={TONE_COLORS[geom.lastDot.tone]}
        />
      )}
    </svg>
  );
}
