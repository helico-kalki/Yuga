import { useEffect, useState, type CSSProperties } from 'react';
import { ChevronDown } from 'lucide-react';
import { Pop } from '../components/Pop';
import { ColorPresets } from '../components/ColorPresets';
import { tr, useUiText } from '../lib/i18n';
import { paletteById, SWATCHES, usePalettes } from '../lib/palettes';
import { hexToRgb, hslToRgb, rgbToHex, rgbToHsl } from '../pics/color';
import { useDocStore } from './store';

const HEX = /^#?([0-9a-f]{6})$/i;

/** `#AABBCC` (any case, optional hash) as a lowercase canvas colour. */
const normalize = (value: string): string | null => {
  const match = value.trim().match(HEX);
  return match ? `#${match[1].toLowerCase()}` : null;
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const HUE_TRACK =
  'linear-gradient(to right, #f00, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00)';

/**
 * Canvas colour control: a compact swatch button that opens a picker with the
 * document palette's variables, a hex field, HSL sliders and the shared
 * swatches. Values are written as `#rrggbb`; `transparent` is a valid value
 * wherever the element allows it.
 */
export function ColorPicker({
  value,
  onChange,
  allowTransparent = false,
  showVariables = true,
  showRgb = false,
  alpha,
  onAlpha,
}: {
  value: string;
  onChange: (color: string) => void;
  allowTransparent?: boolean;
  /** Document palette shortcuts; not useful outside a canvas document. */
  showVariables?: boolean;
  /** Pen pickers also expose RGB channels and an opacity slider. */
  showRgb?: boolean;
  alpha?: number;
  onAlpha?: (value: number) => void;
}) {
  const chip = (color: string | null) => (
    <span
      className={`color-chip ${color ? '' : 'empty'}`}
      style={color ? { background: color } : undefined}
    />
  );
  const base = normalize(value);

  return (
    <Pop
      fixed
      align="right"
      className="color-pick"
      trigger={(open) => (
        <button className={`color-trigger ${open ? 'on' : ''}`} title={value}>
          {chip(base)}
          <span className="color-trigger-code mono">
            {base ? base.toUpperCase() : value === 'transparent' ? tr('Transparent') : value}
          </span>
          <ChevronDown size={11} />
        </button>
      )}
    >
      {() => (
        <ColorPanel
          value={value}
          onChange={onChange}
          allowTransparent={allowTransparent}
          showVariables={showVariables}
          showRgb={showRgb}
          alpha={alpha}
          onAlpha={onAlpha}
        />
      )}
    </Pop>
  );
}

/** The picker itself, for callers that bring their own trigger and popover. */
export function ColorPanel({
  value,
  onChange,
  allowTransparent = false,
  showVariables = true,
  showRgb = false,
  swatches,
  swatchAlpha,
  alpha,
  onAlpha,
}: {
  value: string;
  onChange: (color: string) => void;
  allowTransparent?: boolean;
  showVariables?: boolean;
  /** Pen pickers also expose RGB channels and an opacity slider. */
  showRgb?: boolean;
  /** Replace the shared standard swatches, e.g. for highlighter inks. */
  swatches?: string[];
  /** Opacity applied when a standard swatch is chosen. */
  swatchAlpha?: number;
  alpha?: number;
  onAlpha?: (value: number) => void;
}) {
  const tx = useUiText();
  const standardSwatches = swatches ?? SWATCHES;
  usePalettes();
  const paletteId = useDocStore((s) => s.doc?.palette ?? 'mono');
  const palette = paletteById(paletteId);
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);

  const base = normalize(value);
  const rgb = hexToRgb(base ?? '#000000');
  const hsl = rgbToHsl(rgb);

  const variables = [
    { label: tx('Hintergrund'), color: palette.background },
    { label: tx('Fläche'), color: palette.surface },
    { label: tx('Text'), color: palette.ink },
    { label: tx('Gedämpft'), color: palette.muted },
    { label: tx('Akzent'), color: palette.accent },
    { label: tx('Highlight'), color: palette.highlight },
  ];

  const apply = (color: string) => {
    setText(color);
    onChange(color);
  };

  const setHsl = (patch: Partial<{ h: number; s: number; l: number }>) => {
    apply(rgbToHex(hslToRgb({ ...hsl, ...patch })));
  };

  const setRgb = (patch: Partial<{ r: number; g: number; b: number }>) => {
    apply(rgbToHex({ ...rgb, ...patch }));
  };

  const type = (raw: string) => {
    setText(raw);
    const next = normalize(raw);
    if (next) onChange(next);
  };

  const chip = (color: string | null) => (
    <span
      className={`color-chip ${color ? '' : 'empty'}`}
      style={color ? { background: color } : undefined}
    />
  );

  const track = (backgroundImage: string): CSSProperties => ({ backgroundImage });

  return (
    <div className="color-pop">
          <div className="color-pop-head">
            <span
              className={`color-chip lg ${base ? '' : 'empty'}`}
              style={base ? { background: base } : undefined}
            />
            <label className="color-pop-hex">
              <span className="mono">HEX</span>
              <input
                className="field mono"
                value={text}
                spellCheck={false}
                aria-label="HEX"
                onChange={(event) => type(event.target.value)}
              />
            </label>
          </div>

          {showVariables && (
            <>
              <div className="color-pop-title mono">{tx('Variablen')}</div>
              <div className="color-pop-vars">
                {variables.map((variable) => (
                  <button
                    key={variable.label}
                    className={`color-var ${same(variable.color, value) ? 'on' : ''}`}
                    title={`${variable.label} · ${variable.color.toUpperCase()}`}
                    onClick={() => apply(variable.color.toLowerCase())}
                  >
                    <span style={{ background: variable.color }} />
                    <em>{variable.label}</em>
                  </button>
                ))}
              </div>
            </>
          )}

          <div className="color-pop-title mono">{tx('Farben')}</div>
          <div className="color-pop-swatches">
            {standardSwatches.map((color) => (
              <button
                key={color}
                className={`color-swatch ${same(color, value) ? 'on' : ''}`}
                style={{ background: color }}
                title={color.toUpperCase()}
                onClick={() => {
                  apply(color.toLowerCase());
                  if (swatchAlpha !== undefined) onAlpha?.(swatchAlpha);
                }}
              />
            ))}
          </div>

          <ColorPresets value={value} onPick={apply} variant="canvas" />

          <div className="color-pop-title mono">HSL</div>
          <div className="color-sliders">
            <label className="color-slider" title={tx('Farbton')}>
              <span className="mono">H</span>
              <input
                className="color-range"
                type="range"
                min={0}
                max={360}
                value={Math.round(hsl.h)}
                aria-label={tx('Farbton')}
                style={track(HUE_TRACK)}
                onChange={(event) => setHsl({ h: Number(event.target.value) })}
              />
            </label>
            <label className="color-slider" title={tx('Sättigung')}>
              <span className="mono">S</span>
              <input
                className="color-range"
                type="range"
                min={0}
                max={100}
                value={Math.round(hsl.s * 100)}
                aria-label={tx('Sättigung')}
                style={track(
                  `linear-gradient(to right, hsl(${Math.round(hsl.h)}, 0%, ${Math.round(
                    hsl.l * 100,
                  )}%), hsl(${Math.round(hsl.h)}, 100%, ${Math.round(hsl.l * 100)}%))`,
                )}
                onChange={(event) => setHsl({ s: Number(event.target.value) / 100 })}
              />
            </label>
            <label className="color-slider" title={tx('Helligkeit')}>
              <span className="mono">L</span>
              <input
                className="color-range"
                type="range"
                min={0}
                max={100}
                value={Math.round(hsl.l * 100)}
                aria-label={tx('Helligkeit')}
                style={track(
                  `linear-gradient(to right, #000, hsl(${Math.round(hsl.h)}, ${Math.round(
                    hsl.s * 100,
                  )}%, 50%), #fff)`,
                )}
                onChange={(event) => setHsl({ l: Number(event.target.value) / 100 })}
              />
            </label>
          </div>

          {showRgb && (
            <>
              <div className="color-pop-title mono">RGB</div>
              <div className="color-sliders">
                {(['r', 'g', 'b'] as const).map((channel) => (
                  <label key={channel} className="color-slider" title={channel.toUpperCase()}>
                    <span className="mono">{channel.toUpperCase()}</span>
                    <input
                      className="color-range"
                      type="range"
                      min={0}
                      max={255}
                      value={rgb[channel]}
                      aria-label={channel.toUpperCase()}
                      style={track(
                        `linear-gradient(to right, ${rgbToHex({ ...rgb, [channel]: 0 })}, ${rgbToHex({
                          ...rgb,
                          [channel]: 255,
                        })})`,
                      )}
                      onChange={(event) => setRgb({ [channel]: Number(event.target.value) })}
                    />
                  </label>
                ))}
              </div>
            </>
          )}

          {onAlpha && (
            <>
              <div className="color-pop-title mono">{tx('Deckkraft')}</div>
              <div className="color-sliders">
                <label className="color-slider" title={tx('Deckkraft')}>
                  <span className="mono">A</span>
                  <input
                    className="color-range alpha"
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round((alpha ?? 1) * 100)}
                    aria-label={tx('Deckkraft')}
                    style={track(
                      `linear-gradient(to right, transparent, ${base ?? '#000000'})`,
                    )}
                    onChange={(event) => onAlpha(Number(event.target.value) / 100)}
                  />
                </label>
              </div>
            </>
          )}

          {allowTransparent && (
            <button
              className={`color-none ${value === 'transparent' ? 'on' : ''}`}
              onClick={() => apply('transparent')}
            >
              {chip(null)}
              <span>{tx('Transparent')}</span>
            </button>
          )}
    </div>
  );
}
