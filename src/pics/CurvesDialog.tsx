import { useRef } from 'react';
import { Spline, X } from 'lucide-react';
import { tr } from '../lib/i18n';
import {
  evaluateCurve,
  identityCurve,
  insertCurvePoint,
  moveCurvePoint,
  removeCurvePoint,
  type CurveChannel,
  type CurvePoint,
  type CurvesState,
} from './curves';

const RGB_CHANNELS: {
  key: 'red' | 'green' | 'blue';
  label: string;
  color: string;
}[] = [
  { key: 'red', label: 'Rot', color: '#ff6262' },
  { key: 'green', label: 'Grün', color: '#5bd68a' },
  { key: 'blue', label: 'Blau', color: '#6f9bff' },
];

const LUMINANCE_COLOR = '#f2f2f2';

const curvePath = (points: CurvePoint[]): string =>
  Array.from({ length: 65 }, (_, index) => {
    const x = index / 64;
    const y = evaluateCurve(points, x);
    return `${index === 0 ? 'M' : 'L'} ${(x * 100).toFixed(2)} ${((1 - y) * 100).toFixed(2)}`;
  }).join(' ');

export function CurvesDialog({
  state,
  onChange,
  onApply,
  onCancel,
}: {
  state: CurvesState;
  onChange: (state: CurvesState) => void;
  onApply: () => void;
  onCancel: () => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ channel: CurveChannel; index: number } | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const active: CurveChannel =
    state.mode === 'luminance'
      ? 'luminance'
      : state.active === 'luminance'
        ? 'red'
        : state.active;
  const visible: {
    key: CurveChannel;
    label: string;
    color: string;
  }[] =
    state.mode === 'luminance'
      ? [{ key: 'luminance', label: 'Leuchtkraft', color: LUMINANCE_COLOR }]
      : RGB_CHANNELS;
  /* Keep the active channel on top when all identity curves overlap. */
  const drawOrder = [...visible].sort(
    (a, b) => Number(a.key === active) - Number(b.key === active),
  );

  const pointer = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, 1 - (event.clientY - rect.top) / rect.height)),
    };
  };

  type Hit = { channel: CurveChannel; index: number; distance: number };
  const nearestPoint = (position: { x: number; y: number }): Hit | null => {
    let best: Hit | null = null;
    for (const channel of visible) {
      if (!state.enabled[channel.key]) continue;
      const points = state[channel.key];
      for (let index = 0; index < points.length; index += 1) {
        const point = points[index];
        const distance = Math.hypot(point.x - position.x, point.y - position.y);
        if (distance < 0.045 && (!best || distance < best.distance)) {
          best = { channel: channel.key, index, distance };
        }
      }
    }
    return best;
  };

  const toggleChannel = (channel: CurveChannel) => {
    const enabled = !state.enabled[channel];
    const nextEnabled = { ...state.enabled, [channel]: enabled };
    let nextActive = state.active;
    if (enabled) nextActive = channel;
    else if (state.active === channel) {
      const fallback = visible.find(
        (item) => item.key !== channel && nextEnabled[item.key],
      );
      if (fallback) nextActive = fallback.key;
    }
    onChange({ ...state, enabled: nextEnabled, active: nextActive });
  };

  const startDrag = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    const position = pointer(event);
    const hit = nearestPoint(position);
    if (hit) {
      dragRef.current = { channel: hit.channel, index: hit.index };
      if (state.active !== hit.channel) onChange({ ...state, active: hit.channel });
      svgRef.current?.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    const channel: CurveChannel =
      state.mode === 'luminance' ? 'luminance' : active;
    const inserted = insertCurvePoint(state[channel], position.x, position.y);
    dragRef.current = { channel, index: inserted.index };
    onChange({
      ...state,
      active: channel,
      enabled: { ...state.enabled, [channel]: true },
      [channel]: inserted.points,
    });
    svgRef.current?.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const moveDrag = (event: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const position = pointer(event);
    const currentState = stateRef.current;
    onChange({
      ...currentState,
      [drag.channel]: moveCurvePoint(
        currentState[drag.channel],
        drag.index,
        position.x,
        position.y,
      ),
    });
  };

  const endDrag = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    if (svgRef.current?.hasPointerCapture(event.pointerId)) {
      svgRef.current.releasePointerCapture(event.pointerId);
    }
  };

  const removeAt = (event: React.MouseEvent<SVGSVGElement>) => {
    event.preventDefault();
    const rect = svgRef.current!.getBoundingClientRect();
    const position = {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, 1 - (event.clientY - rect.top) / rect.height)),
    };
    const hit = nearestPoint(position);
    if (!hit) return;
    onChange({
      ...state,
      [hit.channel]: removeCurvePoint(state[hit.channel], hit.index),
    });
  };

  const reset = () => {
    if (state.mode === 'luminance') {
      onChange({
        ...state,
        luminance: identityCurve(),
        enabled: { ...state.enabled, luminance: true },
      });
    } else {
      onChange({
        ...state,
        red: identityCurve(),
        green: identityCurve(),
        blue: identityCurve(),
        enabled: { ...state.enabled, red: true, green: true, blue: true },
      });
    }
  };

  return (
    <div className="pics-modal-scrim" onMouseDown={onCancel}>
      <div
        className="pics-modal pics-curves-modal"
        role="dialog"
        aria-label={tr('Kurven')}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="pics-modal-head">
          <span className="pics-curves-title">
            <Spline size={16} /> {tr('Kurven')}
          </span>
          <button className="pics-top" onClick={onCancel} title={tr('Schließen')}>
            <X size={14} />
          </button>
        </div>
        <div className="pics-modal-body pics-curves-body">
          <div className="pics-curves-label">{tr('Transferzuordnung')}</div>
          <select
            className="field pics-curves-mode"
            value={state.mode}
            onChange={(event) => {
              const mode = event.target.value as CurvesState['mode'];
              onChange({
                ...state,
                mode,
                active: mode === 'luminance' ? 'luminance' : 'red',
              });
            }}
          >
            <option value="rgb">RGB</option>
            <option value="luminance">{tr('Leuchtkraft')}</option>
          </select>

          <div className="pics-curves-graph">
            <svg
              ref={svgRef}
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              onPointerDown={startDrag}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onContextMenu={removeAt}
            >
              <rect x="0" y="0" width="100" height="100" className="pics-curves-bg" />
              {[25, 50, 75].map((value) => (
                <g key={value}>
                  <line x1={value} y1="0" x2={value} y2="100" className="pics-curves-grid" />
                  <line x1="0" y1={value} x2="100" y2={value} className="pics-curves-grid" />
                </g>
              ))}
              <rect x="0.4" y="0.4" width="99.2" height="99.2" className="pics-curves-frame" />
              <line x1="0" y1="100" x2="100" y2="0" className="pics-curves-identity" />

              {drawOrder
                .filter((channel) => state.enabled[channel.key])
                .map((channel) => (
                  <g key={channel.key}>
                    <path
                      d={curvePath(state[channel.key])}
                      fill="none"
                      stroke={channel.color}
                      strokeWidth={channel.key === active ? 2.1 : 1.2}
                      strokeOpacity={channel.key === active ? 1 : 0.72}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {state[channel.key].map((point, index) => (
                      <circle
                        key={`${channel.key}-${index}`}
                        cx={point.x * 100}
                        cy={(1 - point.y) * 100}
                        r={channel.key === active ? 2.1 : 1.55}
                        fill={channel.color}
                        stroke={channel.key === active ? '#fff' : 'rgba(0,0,0,.55)'}
                        strokeWidth={channel.key === active ? 0.8 : 0.5}
                      />
                    ))}
                  </g>
                ))}
            </svg>
          </div>

          <div className="pics-curves-channels">
            {visible.map((channel) => (
              <label
                key={channel.key}
                className={`pics-curves-check ${
                  state.enabled[channel.key] ? 'on' : ''
                } ${channel.key === active ? 'active' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={state.enabled[channel.key]}
                  onChange={() => toggleChannel(channel.key)}
                />
                <i style={{ background: channel.color }} />
                {tr(channel.label)}
              </label>
            ))}
          </div>

          <p className="pics-curves-tip">
            {tr('Tipp: Mit der rechten Maustaste klicken, um Kontrollpunkte zu entfernen.')}
          </p>

          <div className="pics-curves-actions">
            <button className="btn ghost sm" onClick={reset}>
              {tr('Zurücksetzen')}
            </button>
            <span className="pics-curves-spacer" />
            <button className="btn primary sm" onClick={onApply}>
              OK
            </button>
            <button className="btn sm" onClick={onCancel}>
              {tr('Abbrechen')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
