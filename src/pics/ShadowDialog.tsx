import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronDown, RotateCcw, SquareStack, X } from 'lucide-react';
import { tr } from '../lib/i18n';
import { ColorControls, SliderRow } from './ColorControls';
import { PicsWindow } from './PicsWindow';
import type { ShadowOptions } from './shadow';

const clampAngle = (value: number) => Math.max(-180, Math.min(180, value));

function AngleDial({
  value,
  onChange,
}: {
  value: number;
  onChange: (angle: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  const angleAt = (clientX: number, clientY: number) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return value;
    const radians = Math.atan2(
      clientY - (rect.top + rect.height / 2),
      clientX - (rect.left + rect.width / 2),
    );
    return clampAngle(Math.round((radians * 180) / Math.PI));
  };

  const dragAngle = (event: ReactPointerEvent<HTMLDivElement>) => {
    onChange(angleAt(event.clientX, event.clientY));
  };

  const radians = (value * Math.PI) / 180;
  const x = 50 + Math.cos(radians) * 34;
  const y = 50 + Math.sin(radians) * 34;

  return (
    <div
      ref={ref}
      className="pics-shadow-dial"
      role="slider"
      tabIndex={0}
      aria-label={tr('Winkel')}
      aria-valuemin={-180}
      aria-valuemax={180}
      aria-valuenow={value}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        dragAngle(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) dragAngle(event);
      }}
      onPointerUp={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 15 : 1;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
          onChange(clampAngle(value - step));
        } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
          onChange(clampAngle(value + step));
        } else if (event.key === 'Home') {
          onChange(-180);
        } else if (event.key === 'End') {
          onChange(180);
        } else {
          return;
        }
        event.preventDefault();
      }}
    >
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle className="pics-shadow-dial-track" cx="50" cy="50" r="34" />
        <line className="pics-shadow-dial-needle" x1="50" y1="50" x2={x} y2={y} />
        <circle className="pics-shadow-dial-tip" cx={x} cy={y} r="5" />
        <circle className="pics-shadow-dial-hub" cx="50" cy="50" r="3.2" />
      </svg>
    </div>
  );
}

export function ShadowDialog({
  initial,
  onApply,
  onClose,
}: {
  initial?: ShadowOptions;
  onApply: (options: ShadowOptions) => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<ShadowOptions['kind']>(initial?.kind ?? 'outer');
  const [color, setColor] = useState(initial?.color ?? '#000000');
  const [colorOpen, setColorOpen] = useState(false);
  const [angle, setAngle] = useState(initial?.angle ?? 45);
  const [length, setLength] = useState(initial?.length ?? 12);
  const [strength, setStrength] = useState(initial?.strength ?? 1);

  return (
    <PicsWindow
      className="pics-shadow-modal"
      label={tr('Schatten')}
      onClose={onClose}
      dismissOnOutside={false}
    >
      <div className="pics-modal-head">
        <strong>
          <SquareStack size={14} /> {tr('Schatten')}
        </strong>
        <button className="pics-top" onClick={onClose} title={tr('Schließen')}>
          <X size={14} />
        </button>
      </div>
      <div className="pics-modal-body">
        <div className="pics-shadow-kind">
          <button
            className={`btn sm ${kind === 'outer' ? 'primary' : 'ghost'}`}
            onClick={() => setKind('outer')}
            aria-pressed={kind === 'outer'}
          >
            {tr('Außen')}
          </button>
          <button
            className={`btn sm ${kind === 'inner' ? 'primary' : 'ghost'}`}
            onClick={() => setKind('inner')}
            aria-pressed={kind === 'inner'}
          >
            {tr('Innen')}
          </button>
        </div>

        <div className="pics-shadow-color">
          <span>{tr('Farbe')}</span>
          <button
            type="button"
            className="pics-shadow-color-button"
            onClick={() => setColorOpen((open) => !open)}
            aria-expanded={colorOpen}
          >
            <span className="pics-shadow-swatch" style={{ background: color }} />
            <em className="mono">{color}</em>
            <ChevronDown size={12} className={colorOpen ? '' : 'closed'} />
          </button>
        </div>
        {colorOpen && (
          <div className="pics-shadow-picker">
            <ColorControls value={color} onChange={setColor} />
          </div>
        )}

        <div className="pics-shadow-angle">
          <div className="pics-shadow-angle-body">
            <AngleDial value={angle} onChange={setAngle} />
            <div className="pics-shadow-angle-value">
              <input
                className="pics-slider-input mono"
                type="number"
                min={-180}
                max={180}
                step={1}
                value={angle}
                aria-label={tr('Winkel')}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  if (Number.isFinite(next)) setAngle(clampAngle(next));
                }}
              />
              <button
                type="button"
                className="pics-shadow-reset"
                title={tr('Zurücksetzen')}
                onClick={() => setAngle(45)}
              >
                <RotateCcw size={12} />
              </button>
            </div>
          </div>
        </div>

        <SliderRow
          label={tr('Länge')}
          min={0}
          max={100}
          value={length}
          onChange={setLength}
        />
        <SliderRow
          label={tr('Schattenstärke')}
          min={0}
          max={2}
          step={0.01}
          value={strength}
          onChange={setStrength}
        />
      </div>
      <div className="pics-modal-actions">
        <button className="btn ghost sm" onClick={onClose}>
          {tr('Abbrechen')}
        </button>
        <button
          className="btn primary sm"
          onClick={() => onApply({ kind, color, angle, length, strength })}
        >
          {tr('Anwenden')}
        </button>
      </div>
    </PicsWindow>
  );
}
