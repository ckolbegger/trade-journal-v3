import { axisMoney, type DrawnChart, LabelPlacer, priceRange, tickFits, ticks, timeAxis, valueAxis, type Spot } from './geometry.ts';
import type { PlotKeyEntry, PlotSession, ReplayPlotProps } from './replay.types.ts';

// A phone's chart is shorter (13 px: 12 to fit, 1 more for the half pixel the page's own spacing rounds to), so the replay
// fits one screen at 320 by 667 with the P&L chart 200 high.
const HEIGHT_FULL = 136;
const HEIGHT_PHONE = 123;
const TOP = 18;

const f1 = (n: number): string => String(Math.round(n * 10) / 10);

// The Corridor's price strip (W39): one Mark per revealed session, joined in order, the line broken at a gap.
export function PriceStrip({ props, width }: { props: ReplayPlotProps; width: number }) {
  return drawStrip(props, width).svg;
}

// The strip and what it drew, so the key names only what is on the page.
// `candles` is the trader's switch (U11): off, every session with a Mark is a point on it.
export function drawStrip(props: ReplayPlotProps, width: number, candles = true): DrawnChart {
  const { sessions, anchors, axis } = props;
  const HEIGHT = props.compact ? HEIGHT_PHONE : HEIGHT_FULL;
  const FLOOR = HEIGHT - 20;
  const time = timeAxis(width, axis.slots);
  const anchorPrices = [...(anchors.entryPrice === undefined ? [] : [anchors.entryPrice]), ...anchors.priceLines.map((l) => l.price)];
  // A candle's wick reaches the day's high and low, so the range holds them whether or not candles are on (the switch rescales nothing).
  const marks = sessions.flatMap((s) => (s.underlyingMark === null ? [] : [s.underlyingMark, ...(s.bar ? [s.bar.high, s.bar.low] : [])]));
  const [min, max] = priceRange(anchorPrices, marks);
  const value = valueAxis([min, max], TOP, FLOOR);

  const current = sessions[props.sliderIndex];
  // A session drawn as a candle has no point of its own, except the slider's, which keeps its ring on the Mark.
  const asCandle = (s: PlotSession) => candles && s.bar !== undefined && s.underlyingMark !== null;
  const drawn = sessions.flatMap((s) =>
    s.underlyingMark === null || (asCandle(s) && s !== current) ? [] : [{ x: time.x(s.slot), y: value.y(s.underlyingMark), current: s === current }],
  );
  const bodyWidth = Math.max(3, Math.min(10, time.column * 0.5));
  let d = '';
  let open = false;
  for (const s of sessions) {
    if (s.underlyingMark === null) {
      open = false;
      continue;
    }
    d += `${open ? 'L' : 'M'}${f1(time.x(s.slot))} ${f1(value.y(s.underlyingMark))}`;
    open = true;
  }

  // Labels take a free spot or are left out; the slider's Mark is the result and is placed first, never left out.
  const placer = new LabelPlacer(width, HEIGHT);
  const title = props.compact ? (props.priceShortTitle ?? props.priceTitle) : props.priceTitle;
  placer.reserve(title, { x: time.left, y: 12, anchor: 'start' });
  const markSpot =
    current && current.underlyingMark !== null && current.underlyingLabel
      ? placer.place(
          current.underlyingLabel,
          [
            { x: time.x(current.slot), y: value.y(current.underlyingMark) - 9, anchor: 'middle' },
            { x: time.x(current.slot), y: value.y(current.underlyingMark) + 17, anchor: 'middle' },
            { x: time.x(current.slot) + 9, y: value.y(current.underlyingMark) + 3.5, anchor: 'start' },
            { x: time.x(current.slot) - 9, y: value.y(current.underlyingMark) + 3.5, anchor: 'end' },
          ],
          true,
          // Drawn bold and larger, about 7 px a character, so it is placed by that width and never runs past an edge.
          7,
        )
      : null;
  // The cursor's column is held free (A280): a line's label takes the left end, or the right end when the cursor is there.
  if (current) placer.reserveColumn(time.x(current.slot) - time.column / 2, time.x(current.slot) + time.column / 2);
  const lineLabels = anchors.priceLines.flatMap((l, i) => {
    const y = value.y(l.price);
    const left: Spot[] = [-4, 12].map((dy) => ({ x: time.left + 4, y: y + dy, anchor: 'start' }));
    const right: Spot[] = [-4, 12].map((dy) => ({ x: time.right - 4, y: y + dy, anchor: 'end' }));
    // The right end is for a label whose left end the cursor's column covers.
    const covered = current !== undefined && time.left + 4 + l.label.length * 6 + 2 > time.x(current.slot) - time.column / 2;
    const spots = covered ? right : left;
    const spot = placer.place(l.label, l.kind === 'Stop' ? spots.reverse() : spots);
    return spot ? [{ key: `${l.kind}-${i}`, kind: l.kind.toLowerCase(), text: l.label, spot }] : [];
  });

  const shown = new Set<PlotKeyEntry['kind']>(lineLabels.some((l) => l.kind === 'strike') ? ['Strike'] : []);
  const svg = (
    <svg className="price-strip" viewBox={`0 0 ${width} ${HEIGHT}`} width={width} height={HEIGHT}>
      {ticks(min, max, 3).filter((v) => tickFits(axisMoney(v), time.left)).map((v) => (
        <g key={v}>
          <path className="grid" d={`M${time.left} ${f1(value.y(v))}H${time.right}`} />
          <text x={time.left - 5} y={f1(value.y(v) + 3.5)} textAnchor="end">
            {axisMoney(v)}
          </text>
        </g>
      ))}
      {sessions[props.hoverIndex ?? -1] && (
        <rect className="hover-column" x={f1(time.x(sessions[props.hoverIndex!]!.slot) - time.column / 2)} y={TOP} width={f1(time.column)} height={FLOOR - TOP} />
      )}
      {sessions
        .filter((s) => s.underlyingMark === null)
        .map((s) => (
          <g key={s.slot}>
            <rect className="no-mark" x={f1(time.x(s.slot) - time.column / 2)} y={TOP} width={f1(time.column)} height={FLOOR - TOP} />
            <text className="no-mark-label" transform={`translate(${f1(time.x(s.slot) + 3.5)} ${FLOOR - 4}) rotate(-90)`}>
              No Mark
            </text>
          </g>
        ))}
      {anchors.priceLines.map((l, i) =>
        // A line is drawn only with its label (A280): one whose label found no room is not drawn.
        lineLabels.some((t) => t.key === `${l.kind}-${i}`) ? (
          <path key={`${l.kind}-${i}`} className={`price-line ${l.kind.toLowerCase()}`} data-kind={l.kind} d={`M${time.left} ${f1(value.y(l.price))}H${time.right}`} />
        ) : null,
      )}
      {lineLabels.map((l) => (
        <text key={l.key} className={`price-line-label ${l.kind}`} x={f1(l.spot.x)} y={f1(l.spot.y)} textAnchor={l.spot.anchor}>
          {l.text}
        </text>
      ))}
      <text className="plot-title" x={time.left} y={12}>
        {title}
      </text>
      {sessions
        .filter((s) => s.markers.some((m) => !m.isEntry))
        .map((s) => (
          <path key={s.slot} className="marker-line" d={`M${f1(time.x(s.slot))} ${TOP}V${FLOOR}`} />
        ))}
      <path className="mark-line" d={d} />
      {sessions.filter(asCandle).map((s) => {
        const { open, high, low, close } = s.bar!;
        const top = value.y(Math.max(open, close));
        return (
          <g key={s.slot} className={`candle ${close >= open ? 'up' : 'down'}`} data-slot={s.slot}>
            <path className="wick" d={`M${f1(time.x(s.slot))} ${f1(value.y(high))}V${f1(value.y(low))}`} />
            <rect className="body" x={f1(time.x(s.slot) - bodyWidth / 2)} y={f1(top)} width={f1(bodyWidth)} height={f1(Math.max(1, value.y(Math.min(open, close)) - top))} />
          </g>
        );
      })}
      {drawn.map((p) => (
        <circle key={p.x} className={p.current ? 'mark current' : 'mark'} cx={f1(p.x)} cy={f1(p.y)} r={p.current ? 5 : 3} />
      ))}
      {current && (
        <g>
          <path className="cursor" d={`M${f1(time.x(current.slot))} ${TOP}V${FLOOR}`} />
          {markSpot && current.underlyingLabel && (
            <text className="mark-label" x={f1(markSpot.x)} y={f1(markSpot.y)} textAnchor={markSpot.anchor}>
              {current.underlyingLabel}
            </text>
          )}
        </g>
      )}
    </svg>
  );
  return { svg, drawn: shown };
}
