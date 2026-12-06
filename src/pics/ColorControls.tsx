import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { tr } from '../lib/i18n';
import { ColorPresets } from '../components/ColorPresets';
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
  track,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  value: number;
  step?: number;
  /** The number field may exceed the slider's nominal maximum. */
  allowOverMax?: boolean;
  /** Colour ramp painted on the track, e.g. for hue, RGB or opacity sliders. */
  track?: CSSProperties;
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
        className={track ? 'pics-gradient' : undefined}
        style={{ '--p': `${((value - min) / (trackMax - min)) * 100}%`, ...track } as CSSProperties}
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

  /* Colour ramps turn each track into a preview of that channel. */
  const hue = Math.round(hsl.h);
  const sat = Math.round(hsl.s * 100);
  const light = Math.round(hsl.l * 100);
  const ramp = (image: string): CSSProperties => ({ backgroundImage: image });
  const alphaRamp: CSSProperties = {
    backgroundImage:
      `linear-gradient(to right, rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0), rgb(${rgb.r}, ${rgb.g}, ${rgb.b})), ` +
      'repeating-conic-gradient(#222 0 25%, #131313 0 50%)',
    backgroundSize: '100% 100%, 8px 8px',
    backgroundRepeat: 'no-repeat, repeat',
  };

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

      <SliderRow
        label={tr('Farbton')}
        min={0}
        max={360}
        value={hue}
        track={ramp(
          'linear-gradient(to right, #f00, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00)',
        )}
        onChange={(h) => emit(hslToRgb({ ...hsl, h }))}
      />
      <SliderRow
        label={tr('Sättigung')}
        min={0}
        max={100}
        value={sat}
        track={ramp(`linear-gradient(to right, hsl(${hue}, 0%, ${light}%), hsl(${hue}, 100%, ${light}%))`)}
        onChange={(s) => emit(hslToRgb({ ...hsl, s: s / 100 }))}
      />
      <SliderRow
        label={tr('Helligkeit')}
        min={0}
        max={100}
        value={light}
        track={ramp(`linear-gradient(to right, #000, hsl(${hue}, ${sat}%, 50%), #fff)`)}
        onChange={(l) => emit(hslToRgb({ ...hsl, l: l / 100 }))}
      />

      <SliderRow
        label={tr('Rot')}
        min={0}
        max={255}
        value={rgb.r}
        track={ramp(`linear-gradient(to right, rgb(0, ${rgb.g}, ${rgb.b}), rgb(255, ${rgb.g}, ${rgb.b}))`)}
        onChange={(r) => emit({ ...rgb, r })}
      />
      <SliderRow
        label={tr('Grün')}
        min={0}
        max={255}
        value={rgb.g}
        track={ramp(`linear-gradient(to right, rgb(${rgb.r}, 0, ${rgb.b}), rgb(${rgb.r}, 255, ${rgb.b}))`)}
        onChange={(g) => emit({ ...rgb, g })}
      />
      <SliderRow
        label={tr('Blau')}
        min={0}
        max={255}
        value={rgb.b}
        track={ramp(`linear-gradient(to right, rgb(${rgb.r}, ${rgb.g}, 0), rgb(${rgb.r}, ${rgb.g}, 255))`)}
        onChange={(b) => emit({ ...rgb, b })}
      />

      <SliderRow
        label={tr('Deckkraft')}
        min={0}
        max={255}
        value={alpha}
        track={alphaRamp}
        onChange={(next) => onChange(joinHex(rgbToHex(rgb), next))}
      />

      <ColorPresets value={splitHex(value).base} onPick={onChange} variant="pix" />
    </div>
  );
}
