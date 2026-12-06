import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { tr } from '../lib/i18n';
import {
  HEX_RE,
  hexToRgb,
  hslToRgb,
  joinHex,
  rgbToHex,
  rgbToHsl,
  splitHex,
  type Rgb,
} from './color';

export function SliderRow({
  label,
  min,
  max,
  value,
  step = 1,
  allowOverMax = false,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  value: number;
  step?: number;
  /** The number field may exceed the slider's nominal maximum. */
  allowOverMax?: boolean;
  onChange: (value: number) => void;
}) {
  const shown = Number.isInteger(step)
    ? Math.round(value)
    : Number(value.toFixed(step < 0.1 ? 2 : 1));
  /* Typing a larger value grows the track so the thumb stays at the end. */
  const trackMax = allowOverMax ? Math.max(max, value) : max;
  return (
    <div className="pics-slider">
      <span className="pics-slider-label">{label}</span>
      <input
        type="range"
        min={min}
        max={trackMax}
        step={step}
        value={value}
        aria-label={label}
        style={{ '--p': `${((value - min) / (trackMax - min)) * 100}%` } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <input
        className="pics-slider-input mono"
        type="number"
        min={min}
        max={allowOverMax ? undefined : max}
        step={step}
        value={shown}
        aria-label={`${label}-Wert`}
        onChange={(e) => {
          const next = Number(e.target.value);
          if (!Number.isFinite(next)) return;
          const upper = allowOverMax ? Number.MAX_SAFE_INTEGER : max;
          onChange(Math.max(min, Math.min(upper, next)));
        }}
      />
    </div>
  );
}

/**
 * Sidebar colour editing: a hex field plus real HSL and RGB sliders. Every
 * change writes the selected colour and keeps an existing alpha channel.
 */
export function ColorControls({
  value,
  onChange,
}: {
  value: string;
  onChange: (hex: string) => void;
}) {
  const [hexText, setHexText] = useState(value);
  const hexRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (document.activeElement !== hexRef.current) setHexText(value);
  }, [value]);

  const rgb = hexToRgb(splitHex(value).base);
  const hsl = rgbToHsl(rgb);
  const alpha = splitHex(value).alpha;
  const emit = (next: Rgb) => onChange(joinHex(rgbToHex(next), alpha));

  return (
    <div className="pics-colorctl">
      <label className="pics-colorctl-hex">
        <span>HEX</span>
        <input
          ref={hexRef}
          className="field mono"
          value={hexText}
          spellCheck={false}
          aria-label="Hex-Wert"
          onChange={(e) => {
            const next = e.target.value;
            setHexText(next);
            if (HEX_RE.test(next.trim())) {
              onChange(`#${next.trim().replace('#', '').toLowerCase()}`);
            }
          }}
        />
      </label>

      <div className="pics-subhead mono">HSL</div>
      <SliderRow
        label={tr('Farbton')}
        min={0}
        max={360}
        value={Math.round(hsl.h)}
        onChange={(h) => emit(hslToRgb({ ...hsl, h }))}
      />
      <SliderRow
        label={tr('Sättigung')}
        min={0}
        max={100}
        value={Math.round(hsl.s * 100)}
        onChange={(s) => emit(hslToRgb({ ...hsl, s: s / 100 }))}
      />
      <SliderRow
        label={tr('Helligkeit')}
        min={0}
        max={100}
        value={Math.round(hsl.l * 100)}
        onChange={(l) => emit(hslToRgb({ ...hsl, l: l / 100 }))}
      />

      <div className="pics-subhead mono">RGB</div>
      <SliderRow
        label={tr('Rot')}
        min={0}
        max={255}
        value={rgb.r}
        onChange={(r) => emit({ ...rgb, r })}
      />
      <SliderRow
        label={tr('Grün')}
        min={0}
        max={255}
        value={rgb.g}
        onChange={(g) => emit({ ...rgb, g })}
      />
      <SliderRow
        label={tr('Blau')}
        min={0}
        max={255}
        value={rgb.b}
        onChange={(b) => emit({ ...rgb, b })}
      />

      <div className="pics-subhead mono">Alpha</div>
      <SliderRow
        label={tr('Deckkraft')}
        min={0}
        max={255}
        value={alpha}
        onChange={(next) => onChange(joinHex(rgbToHex(rgb), next))}
      />
    </div>
  );
}
