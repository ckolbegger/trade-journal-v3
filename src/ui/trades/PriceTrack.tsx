import { toDecimalString, type Rational } from '../../shared/exact-number';
import cockpitStyles from './Cockpit.module.css';

interface PriceTrackProps {
  readonly symbol: string;
  readonly stopPrice?: Rational | null;
  readonly targetPrice?: Rational | null;
  readonly strikePrice?: Rational | null;
  readonly entryPrice: Rational;
  readonly hideEntry?: boolean;
  readonly inverted?: boolean;
  readonly currentMark: Rational;
  readonly priorMark: Rational | null;
  readonly priorLabel: string | null;
}

function toNum(r: Rational): number {
  return Number(toDecimalString(r, 4));
}

function clampPct(val: number): number {
  return Math.max(0, Math.min(100, val));
}

export function PriceTrack({
  symbol,
  stopPrice = null,
  targetPrice = null,
  strikePrice = null,
  entryPrice,
  hideEntry = false,
  inverted: invertedProp,
  currentMark,
  priorMark,
  priorLabel,
}: PriceTrackProps) {
  const stop = stopPrice ? toNum(stopPrice) : null;
  const target = targetPrice ? toNum(targetPrice) : null;
  const strike = strikePrice ? toNum(strikePrice) : null;
  const entry = toNum(entryPrice);
  const now = toNum(currentMark);
  const prev = priorMark ? toNum(priorMark) : null;

  const all = [
    ...(stop !== null ? [stop] : []),
    ...(target !== null ? [target] : []),
    ...(strike !== null ? [strike] : []),
    ...(!hideEntry ? [entry] : []),
    now,
    ...(prev !== null ? [prev] : []),
  ];
  const rawMin = Math.min(...all);
  const rawMax = Math.max(...all);
  const span = Math.max(rawMax - rawMin, rawMax * 0.01, 0.0001);
  const min = rawMin - span * 0.14;
  const max = rawMax + span * 0.14;
  const pct = (v: number) => clampPct(((v - min) / (max - min)) * 100);

  const stopPct = stop !== null ? pct(stop) : null;
  const targetPct = target !== null ? pct(target) : null;
  const strikePct = strike !== null ? pct(strike) : null;
  const entryPct = pct(entry);
  const nowPct = pct(now);
  const prevPct = prev !== null ? pct(prev) : null;
  const entryBelow = Math.abs(nowPct - entryPct) < 12;
  const inverted = invertedProp ?? (stop !== null && target !== null && stop > target);

  const stopZoneStyle =
    stopPct === null
      ? undefined
      : inverted
        ? { left: 'auto', right: 0, width: `${100 - stopPct}%`, borderRadius: '0 999px 999px 0' }
        : { left: 0, width: `${stopPct}%` };

  const targetZoneStyle =
    targetPct === null
      ? undefined
      : inverted
        ? { left: 0, right: 'auto', width: `${targetPct}%`, borderRadius: '999px 0 0 999px' }
        : { right: 0, width: `${100 - targetPct}%` };

  return (
    <div className={cockpitStyles.trackBlock} aria-label={`${symbol} Stop and Target price track`}>
      <h4 className={cockpitStyles.trackTitle}>{symbol}</h4>
      <div className={cockpitStyles.track}>
        {stopPct !== null && (
          <span className={`${cockpitStyles.zone} ${cockpitStyles.zoneStop}`} style={stopZoneStyle} />
        )}
        {targetPct !== null && (
          <span
            className={`${cockpitStyles.zone} ${cockpitStyles.zoneTarget}`}
            style={targetZoneStyle}
          />
        )}
        {stopPct !== null && (
          <span className={`${cockpitStyles.edge} ${cockpitStyles.edgeStop}`} style={{ left: `${stopPct}%` }} />
        )}
        {targetPct !== null && (
          <span
            className={`${cockpitStyles.edge} ${cockpitStyles.edgeTarget}`}
            style={{ left: `${targetPct}%` }}
          />
        )}
        {strikePct !== null && (
          <span
            className={`${cockpitStyles.edge} ${cockpitStyles.edgeStrike}`}
            style={{ left: `${strikePct}%` }}
            title={`Strike $${strike!.toFixed(2)}`}
          />
        )}

        {!hideEntry && (
          <span className={`${cockpitStyles.mk} ${cockpitStyles.mkEntry}`} style={{ left: `${entryPct}%` }}>
            <span className={cockpitStyles.mkDot} />
            <span
              className={cockpitStyles.mkLab}
              style={entryBelow ? { bottom: 'auto', top: '14px' } : undefined}
            >
              Avg ${entry.toFixed(2)}
            </span>
          </span>
        )}

        {prevPct !== null && prev !== null && (
          <span className={`${cockpitStyles.mk} ${cockpitStyles.mkPrev}`} style={{ left: `${prevPct}%` }}>
            <span className={cockpitStyles.mkDot} />
            <span className={cockpitStyles.mkLab}>
              {priorLabel ?? 'Prior'} ${prev.toFixed(2)}
            </span>
          </span>
        )}

        <span className={`${cockpitStyles.mk} ${cockpitStyles.mkNow}`} style={{ left: `${nowPct}%` }}>
          <span className={cockpitStyles.mkDot} />
          <span className={cockpitStyles.mkLab}>Now ${now.toFixed(2)}</span>
        </span>
      </div>
      <div className={cockpitStyles.trackEnds}>
        {inverted ? (
          <>
            <span>{target !== null ? `Target $${target.toFixed(2)}` : '—'}</span>
            {strike !== null && <span>Strike ${strike.toFixed(2)}</span>}
            <span>{stop !== null ? `Stop $${stop.toFixed(2)}` : '—'}</span>
          </>
        ) : (
          <>
            <span>{stop !== null ? `Stop $${stop.toFixed(2)}` : '—'}</span>
            {strike !== null && <span>Strike ${strike.toFixed(2)}</span>}
            <span>{target !== null ? `Target $${target.toFixed(2)}` : '—'}</span>
          </>
        )}
      </div>
    </div>
  );
}
