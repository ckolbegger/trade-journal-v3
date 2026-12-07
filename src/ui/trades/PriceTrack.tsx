import cockpitStyles from './Cockpit.module.css';
import {
  buildPriceTrackGeometry,
  type PriceTrackGeometryParams,
} from './price-track-geometry';

export function PriceTrack(props: PriceTrackGeometryParams) {
  const geom = buildPriceTrackGeometry(props);
  const staggerAbove = Boolean(geom.entryMarker?.staggerAbove);
  const staggerBelow = Boolean(geom.entryMarker?.staggerBelow);
  const entryLabelClasses = [
    cockpitStyles.mkLab,
    geom.entryMarker?.placeBelow ? cockpitStyles.mkEntryBelow : '',
    staggerBelow ? cockpitStyles.mkEntryStaggerBelow : '',
    staggerAbove ? cockpitStyles.mkEntryStaggerAbove : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={cockpitStyles.trackBlock} aria-label={geom.ariaLabel}>
      <h4
        className={`${cockpitStyles.trackTitle} ${
          staggerAbove ? cockpitStyles.trackTitleStaggerAbove : ''
        }`}
      >
        {geom.title}
      </h4>
      <div className={cockpitStyles.track}>
        {geom.zones.map((zone, idx) => (
          <span
            key={`zone-${zone.kind}-${idx}`}
            className={`${cockpitStyles.zone} ${
              zone.kind === 'stop' ? cockpitStyles.zoneStop : cockpitStyles.zoneTarget
            }`}
            style={{
              left: zone.leftPct !== null ? `${zone.leftPct}%` : 'auto',
              right: zone.rightPct !== null ? `${zone.rightPct}%` : 'auto',
              width: `${zone.widthPct}%`,
              borderRadius: zone.borderRadius,
            }}
          />
        ))}
        {geom.zones.map((zone, idx) => (
          <span
            key={`edge-${zone.kind}-${idx}`}
            className={`${cockpitStyles.edge} ${
              zone.kind === 'stop' ? cockpitStyles.edgeStop : cockpitStyles.edgeTarget
            }`}
            style={{ left: `${zone.boundaryLeftPct}%` }}
          />
        ))}
        {geom.referenceTicks.map((tick, idx) => (
          <span
            key={`ref-${tick.label}-${tick.priceDisplay}-${idx}`}
            className={`${cockpitStyles.edge} ${cockpitStyles.edgeStrike}`}
            style={{ left: `${tick.leftPct}%` }}
            title={tick.tooltip}
          />
        ))}

        {geom.entryMarker && (
          <span
            className={`${cockpitStyles.mk} ${cockpitStyles.mkEntry}`}
            style={{ left: `${geom.entryMarker.leftPct}%` }}
          >
            <span className={cockpitStyles.mkDot} />
            <span className={entryLabelClasses}>{geom.entryMarker.label}</span>
          </span>
        )}

        {geom.priorMarker && (
          <span
            className={`${cockpitStyles.mk} ${cockpitStyles.mkPrev}`}
            style={{ left: `${geom.priorMarker.leftPct}%` }}
          >
            <span className={cockpitStyles.mkDot} />
            <span className={cockpitStyles.mkLab}>{geom.priorMarker.label}</span>
          </span>
        )}

        <span
          className={`${cockpitStyles.mk} ${cockpitStyles.mkNow}`}
          style={{ left: `${geom.currentMarker.leftPct}%` }}
        >
          <span className={cockpitStyles.mkDot} />
          <span className={cockpitStyles.mkLab}>{geom.currentMarker.label}</span>
        </span>
      </div>
      <div
        className={`${cockpitStyles.trackEnds} ${
          staggerBelow ? cockpitStyles.trackEndsStaggerBelow : ''
        }`}
      >
        {geom.endLabels.map((lbl, idx) => (
          <span key={`end-${idx}`}>{lbl}</span>
        ))}
      </div>
    </div>
  );
}
