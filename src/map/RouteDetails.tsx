import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { X } from 'lucide-react';
import { formatDistance, formatDuration } from '../lib/geo';
import { tr } from '../lib/i18n';
import type { RouteElevationPoint, RouteSpeedPoint } from '../lib/routeStats';

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const clockTime = (seconds: number) => {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')} Std`
    : `${minutes}:${String(rest).padStart(2, '0')} min`;
};

const formatHeight = (value: number | null) =>
  value === null ? '—' : `${Math.round(value).toLocaleString('de-DE')} m`;

/** Width of a chart container, so the SVG scales with the panel. */
function useChartWidth() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setWidth(Math.max(240, Math.round(element.clientWidth)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function heightAt(points: RouteElevationPoint[], distance: number): number | null {
  if (!points.length) return null;
  if (distance <= points[0].distance) return points[0].elevation;
  const last = points[points.length - 1];
  if (distance >= last.distance) return last.elevation;
  for (let index = 1; index < points.length; index += 1) {
    const b = points[index];
    if (b.distance < distance) continue;
    const a = points[index - 1];
    const span = b.distance - a.distance;
    const t = span > 0 ? (distance - a.distance) / span : 0;
    return a.elevation + (b.elevation - a.elevation) * t;
  }
  return last.elevation;
}

function rangeStats(points: RouteElevationPoint[], from: number, to: number) {
  const start = Math.min(from, to);
  const end = Math.max(from, to);
  const startHeight = heightAt(points, start);
  const endHeight = heightAt(points, end);
  if (startHeight === null || endHeight === null) return null;
  const slice = [
    { distance: start, elevation: startHeight },
    ...points.filter((point) => point.distance > start && point.distance < end),
    { distance: end, elevation: endHeight },
  ];
  let ascent = 0;
  let descent = 0;
  let highest = -Infinity;
  let lowest = Infinity;
  for (let index = 0; index < slice.length; index += 1) {
    highest = Math.max(highest, slice[index].elevation);
    lowest = Math.min(lowest, slice[index].elevation);
    if (index === 0) continue;
    const delta = slice[index].elevation - slice[index - 1].elevation;
    if (delta > 0.5) ascent += delta;
    else if (delta < -0.5) descent -= delta;
  }
  return { ascent, descent, highest, lowest };
}

function speedAtTime(points: RouteSpeedPoint[], time: number) {
  if (!points.length) return null;
  if (time <= points[0].time) return points[0];
  const last = points[points.length - 1];
  if (time >= last.time) return last;
  for (let index = 1; index < points.length; index += 1) {
    const b = points[index];
    if (b.time < time) continue;
    const a = points[index - 1];
    const span = b.time - a.time;
    const t = span > 0 ? (time - a.time) / span : 0;
    return {
      distance: a.distance + (b.distance - a.distance) * t,
      time,
      speed: a.speed + (b.speed - a.speed) * t,
    };
  }
  return last;
}

/** Colour of a stretch by its gradient, in percent. */
function gradeColour(grade: number) {
  if (grade > 6) return '#c0392b';
  if (grade > 2) return '#e07a5f';
  if (grade > -2) return '#a3bd82';
  return '#6f9e5b';
}

function ElevationChart({
  points,
  selection,
  onSelection,
}: {
  points: RouteElevationPoint[];
  selection: { from: number; to: number } | null;
  onSelection: (value: { from: number; to: number } | null) => void;
}) {
  const [ref, width] = useChartWidth();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const drag = useRef<{ anchor: number; moved: boolean } | null>(null);
  const height = 196;
  const left = 52;
  const right = 18;
  const top = 22;
  const bottom = 26;
  const innerW = Math.max(1, width - left - right);
  const innerH = height - top - bottom;
  const total = Math.max(1, points[points.length - 1]?.distance ?? 1);
  const heights = points.map((point) => point.elevation);
  const rawMin = Math.min(...heights);
  const rawMax = Math.max(...heights);
  const span = Math.max(20, rawMax - rawMin);
  const yMin = rawMin - span * 0.12;
  const yMax = rawMax + span * 0.12;
  const x = (distance: number) => left + (distance / total) * innerW;
  const y = (elevation: number) => top + (1 - (elevation - yMin) / (yMax - yMin)) * innerH;

  const distanceAt = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    const local = ((clientX - rect.left) / Math.max(1, rect.width)) * width;
    return clamp((local - left) / innerW, 0, 1) * total;
  };

  const down = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    const distance = distanceAt(event.clientX);
    drag.current = { anchor: distance, moved: false };
    onSelection({ from: distance, to: distance });
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const move = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!drag.current) return;
    const distance = distanceAt(event.clientX);
    if (Math.abs(distance - drag.current.anchor) > total * 0.004) drag.current.moved = true;
    onSelection({ from: drag.current.anchor, to: distance });
  };

  const up = (event: ReactPointerEvent<SVGSVGElement>) => {
    const state = drag.current;
    drag.current = null;
    if (!state) return;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* pointer already released */
    }
    if (!state.moved) onSelection(null);
  };

  const selected = selection
    ? { start: Math.min(selection.from, selection.to), end: Math.max(selection.from, selection.to) }
    : null;
  const ticks = [0, 0.33, 0.66, 1];
  const distanceTicks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="rd-chart" ref={ref}>
      <svg
        ref={svgRef}
        width="100%"
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={tr('Höhenprofil')}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {ticks.map((tick) => {
          const value = yMin + (yMax - yMin) * tick;
          const lineY = y(value);
          return (
            <g key={tick}>
              <line
                className="rd-grid"
                x1={left}
                x2={left + innerW}
                y1={lineY}
                y2={lineY}
              />
              <text className="rd-axis" x={left - 8} y={lineY + 3} textAnchor="end">
                {formatHeight(value)}
              </text>
            </g>
          );
        })}

        {points.slice(1).map((point, index) => {
          const previous = points[index];
          const length = Math.max(0.01, point.distance - previous.distance);
          const grade = ((point.elevation - previous.elevation) / length) * 100;
          const baseY = top + innerH;
          return (
            <polygon
              key={`${point.distance}-${index}`}
              points={[
                `${x(previous.distance)},${baseY}`,
                `${x(previous.distance)},${y(previous.elevation)}`,
                `${x(point.distance)},${y(point.elevation)}`,
                `${x(point.distance)},${baseY}`,
              ].join(' ')}
              fill={gradeColour(grade)}
              opacity={0.28}
            />
          );
        })}

        <polyline
          className="rd-elevation-line"
          points={points
            .map((point) => `${x(point.distance)},${y(point.elevation)}`)
            .join(' ')}
        />

        {selected && selected.end - selected.start > 0.1 && (
          <g>
            <rect
              className="rd-selection"
              x={x(selected.start)}
              y={top}
              width={Math.max(1, x(selected.end) - x(selected.start))}
              height={innerH}
            />
            <line
              className="rd-selection-edge"
              x1={x(selected.start)}
              x2={x(selected.start)}
              y1={top}
              y2={top + innerH}
            />
            <line
              className="rd-selection-edge"
              x1={x(selected.end)}
              x2={x(selected.end)}
              y1={top}
              y2={top + innerH}
            />
          </g>
        )}

        {distanceTicks.map((tick) => (
          <text
            key={tick}
            className="rd-axis"
            x={left + innerW * tick}
            y={height - 6}
            textAnchor={tick === 0 ? 'start' : tick === 1 ? 'end' : 'middle'}
          >
            {formatDistance(total * tick)}
          </text>
        ))}

        <g>
          <circle className="rd-endpoint from" cx={left} cy={top - 10} r={7} />
          <text className="rd-endpoint-label" x={left} y={top - 6.5} textAnchor="middle">
            A
          </text>
          <circle className="rd-endpoint to" cx={left + innerW} cy={top - 10} r={7} />
          <text
            className="rd-endpoint-label"
            x={left + innerW}
            y={top - 6.5}
            textAnchor="middle"
          >
            B
          </text>
        </g>
      </svg>
    </div>
  );
}

function SpeedChart({
  points,
  elevation,
}: {
  points: RouteSpeedPoint[];
  elevation: RouteElevationPoint[];
}) {
  const [ref, width] = useChartWidth();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hover, setHover] = useState<RouteSpeedPoint | null>(null);
  const height = 168;
  const left = 52;
  const right = 18;
  const top = 18;
  const bottom = 26;
  const innerW = Math.max(1, width - left - right);
  const innerH = height - top - bottom;
  const total = Math.max(1, points[points.length - 1]?.time ?? 1);
  const maxSpeed = Math.max(4, ...points.map((point) => point.speed));
  const x = (time: number) => left + (time / total) * innerW;
  const y = (speed: number) => top + (1 - speed / maxSpeed) * innerH;

  const timeAt = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    const local = ((clientX - rect.left) / Math.max(1, rect.width)) * width;
    return clamp((local - left) / innerW, 0, 1) * total;
  };

  const update = (clientX: number) => {
    const sample = speedAtTime(points, timeAt(clientX));
    setHover(sample);
  };

  const area = `${left},${top + innerH} ${points
    .map((point) => `${x(point.time)},${y(point.speed)}`)
    .join(' ')} ${left + innerW},${top + innerH}`;

  const hoverHeight = hover ? heightAt(elevation, hover.distance) : null;
  const hoverX = hover ? x(hover.time) : 0;
  const tooltipLeft = clamp(hoverX, 120, width - 120);

  return (
    <div className="rd-chart rd-speed" ref={ref}>
      <svg
        ref={svgRef}
        width="100%"
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={tr('Geschwindigkeitsprofil')}
        onPointerMove={(event) => update(event.clientX)}
        onPointerDown={(event) => update(event.clientX)}
        onPointerLeave={() => setHover(null)}
      >
        {[0, 0.5, 1].map((tick) => {
          const value = maxSpeed * tick;
          return (
            <g key={tick}>
              <line
                className="rd-grid"
                x1={left}
                x2={left + innerW}
                y1={y(value)}
                y2={y(value)}
              />
              <text className="rd-axis" x={left - 8} y={y(value) + 3} textAnchor="end">
                {Math.round(value * 3.6)} km/h
              </text>
            </g>
          );
        })}

        <polygon className="rd-speed-area" points={area} />
        <polyline
          className="rd-speed-line"
          points={points.map((point) => `${x(point.time)},${y(point.speed)}`).join(' ')}
        />

        {hover && (
          <g>
            <line
              className="rd-hover-line"
              x1={hoverX}
              x2={hoverX}
              y1={top}
              y2={top + innerH}
            />
            <circle className="rd-hover-dot" cx={hoverX} cy={y(hover.speed)} r={3.5} />
          </g>
        )}

        {[0, 0.5, 1].map((tick) => (
          <text
            key={tick}
            className="rd-axis"
            x={left + innerW * tick}
            y={height - 6}
            textAnchor={tick === 0 ? 'start' : tick === 1 ? 'end' : 'middle'}
          >
            {clockTime(total * tick)}
          </text>
        ))}

        <g>
          <circle className="rd-endpoint from" cx={left} cy={top - 8} r={6} />
          <text className="rd-endpoint-label" x={left} y={top - 4.8} textAnchor="middle">
            A
          </text>
          <circle className="rd-endpoint to" cx={left + innerW} cy={top - 8} r={6} />
          <text
            className="rd-endpoint-label"
            x={left + innerW}
            y={top - 4.8}
            textAnchor="middle"
          >
            B
          </text>
        </g>
      </svg>

      {hover && (
        <div className="rd-tooltip" style={{ left: tooltipLeft }}>
          <div>
            <span>{tr('Nach')}:</span>
            <strong>{formatDistance(hover.distance)}</strong>
            <span className="mono">
              ({clockTime(hover.time)}
              {hoverHeight !== null ? `, ↗ ${formatHeight(hoverHeight)}` : ''})
            </span>
          </div>
          <div>
            <span>{tr('Geschwindigkeit')}:</span>
            <strong>{Math.round(hover.speed * 3.6)} km/h</strong>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rd-stat">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

export function RouteDetails({
  name,
  distance,
  duration,
  elevation,
  speeds = [],
  movingDuration,
  loading = false,
  onClose,
}: {
  name: string;
  distance: number;
  duration: number;
  elevation: RouteElevationPoint[];
  speeds?: RouteSpeedPoint[];
  movingDuration?: number;
  loading?: boolean;
  onClose: () => void;
}) {
  const [selection, setSelection] = useState<{ from: number; to: number } | null>(null);
  const total = Math.max(1, elevation[elevation.length - 1]?.distance ?? distance);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const stats = useMemo(
    () =>
      rangeStats(
        elevation,
        selection ? Math.min(selection.from, selection.to) : 0,
        selection ? Math.max(selection.from, selection.to) : total,
      ),
    [elevation, selection, total],
  );

  const moving = useMemo(() => {
    if (movingDuration && movingDuration > 0) return movingDuration;
    let seconds = 0;
    for (let index = 1; index < speeds.length; index += 1) {
      const delta = speeds[index].time - speeds[index - 1].time;
      if (delta > 0 && speeds[index].speed > 0.4) seconds += delta;
    }
    return seconds || duration;
  }, [duration, movingDuration, speeds]);

  const averageSpeed = moving > 0 ? distance / moving : 0;
  const rangeLabel = selection
    ? `${formatDistance(
        Math.min(selection.from, selection.to),
      )} – ${formatDistance(Math.max(selection.from, selection.to))}`
    : tr('Gesamte Route');

  return (
    <section className="route-details" aria-label={tr('Tourdetails')}>
      <header className="rd-head">
        <div className="rd-head-text">
          <h2>{tr('Tourdetails')}</h2>
          <span className="rd-name mono">{name}</span>
        </div>
        <span className="rd-range mono">{rangeLabel}</span>
        <button className="iconbtn" onClick={onClose} title={tr('Schließen')}>
          <X size={14} />
        </button>
      </header>

      <div className="rd-section">
        <div className="rd-section-head">
          <h3>{tr('Höhenmeter')}</h3>
          {selection && (
            <button className="rd-reset" onClick={() => setSelection(null)}>
              {tr('Auswahl zurücksetzen')}
            </button>
          )}
        </div>
        <p className="rd-hint">
          {tr('Klick und zieh mit der Maus über das Profil, um die Statistiken für einen Bereich zu sehen.')}
        </p>
        {loading && elevation.length < 2 ? (
          <p className="rd-empty">{tr('Höhenprofil wird geladen …')}</p>
        ) : elevation.length > 1 ? (
          <ElevationChart points={elevation} selection={selection} onSelection={setSelection} />
        ) : (
          <p className="rd-empty">{tr('Keine Höhendaten für diese Route.')}</p>
        )}
        <div className="rd-stats">
          <Stat label={tr('Anstieg')} value={formatHeight(stats?.ascent ?? null)} />
          <Stat label={tr('Abstieg')} value={formatHeight(stats?.descent ?? null)} />
          <Stat label={tr('Höchster Punkt')} value={formatHeight(stats?.highest ?? null)} />
          <Stat label={tr('Tiefster Punkt')} value={formatHeight(stats?.lowest ?? null)} />
        </div>
      </div>

      {speeds.length > 1 && (
        <div className="rd-section">
          <div className="rd-section-head">
            <h3>{tr('Geschwindigkeitsprofil')}</h3>
          </div>
          <p className="rd-hint rd-summary mono">
            {formatDistance(distance)} · {formatDuration(duration)} · ⌀{' '}
            {Math.round(averageSpeed * 3.6)} km/h
            {stats ? ` · ↗ ${formatHeight(stats.ascent)} · ↘ ${formatHeight(stats.descent)}` : ''}
          </p>
          <SpeedChart points={speeds} elevation={elevation} />
          <div className="rd-stats three">
            <Stat label={tr('Geschwindigkeit')} value={`${Math.round(averageSpeed * 3.6)} km/h`} />
            <Stat label={tr('Bewegungszeit')} value={clockTime(moving)} />
            <Stat label={tr('Gesamtzeit')} value={clockTime(duration)} />
          </div>
        </div>
      )}
    </section>
  );
}
