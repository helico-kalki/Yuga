import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useUiText } from '../lib/i18n';
import { addColorPreset, removeColorPreset, useColorPresets } from '../lib/colorPresets';

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Personal colour presets under the built-in swatches. The same set is shared
 * by the Pix and Canvas pickers; the trash toggle turns chips into remove
 * buttons.
 */
export function ColorPresets({
  value,
  onPick,
  variant = 'canvas',
}: {
  value: string;
  onPick: (color: string) => void;
  variant?: 'canvas' | 'pix';
}) {
  const tx = useUiText();
  const presets = useColorPresets();
  const [managing, setManaging] = useState(false);
  const current = HEX.test(value) ? value.toUpperCase() : null;

  useEffect(() => {
    if (!presets.length) setManaging(false);
  }, [presets.length]);

  return (
    <div className={`color-presets ${variant}`}>
      <div className="color-presets-head">
        <span>{tx('Presets')}</span>
        <span className="color-presets-actions">
          <button
            className="color-preset-add"
            disabled={!current}
            title={tx('Preset speichern')}
            onClick={() => current && addColorPreset(current)}
          >
            <Plus size={11} />
          </button>
          {presets.length > 0 && (
            <button
              className={`color-preset-manage ${managing ? 'on' : ''}`}
              title={tx('Presets verwalten')}
              onClick={() => setManaging((open) => !open)}
            >
              <Trash2 size={11} />
            </button>
          )}
        </span>
      </div>

      {presets.length ? (
        <div className="color-presets-grid">
          {presets.map((color) => (
            <button
              key={color}
              className={`color-preset ${managing ? 'managing' : ''} ${
                color === current ? 'on' : ''
              }`}
              style={{ background: color }}
              title={managing ? `${tx('Preset entfernen')} · ${color}` : color}
              onClick={() => (managing ? removeColorPreset(color) : onPick(color.toLowerCase()))}
            />
          ))}
        </div>
      ) : (
        <p className="color-presets-empty">
          {tx('Noch keine Presets – mit + speicherst du die aktuelle Farbe.')}
        </p>
      )}
    </div>
  );
}
