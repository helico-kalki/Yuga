import { useState } from 'react';
import { SquareDashed, X } from 'lucide-react';
import { tr } from '../lib/i18n';
import { SliderRow } from './ColorControls';
import { PicsWindow } from './PicsWindow';

export interface OutlineOptions {
  width: number;
  color: string;
  style: 'solid' | 'dashed' | 'dotted';
  corner: 'miter' | 'round' | 'bevel';
  location: 'inside' | 'outside' | 'center';
}

export function OutlineDialog({
  width: initialWidth,
  color: initialColor,
  initial,
  onApply,
  onClose,
}: {
  width: number;
  color: string;
  initial?: OutlineOptions;
  onApply: (options: OutlineOptions) => void;
  onClose: () => void;
}) {
  const [width, setWidth] = useState(initial?.width ?? initialWidth);
  const [color, setColor] = useState(initial?.color ?? initialColor);
  const [style, setStyle] = useState<OutlineOptions['style']>(initial?.style ?? 'solid');
  const [corner, setCorner] = useState<OutlineOptions['corner']>(initial?.corner ?? 'miter');
  const [location, setLocation] = useState<OutlineOptions['location']>(
    initial?.location ?? 'center',
  );

  return (
    <PicsWindow
      className="pics-outline-modal"
      label={tr('Kontur')}
      onClose={onClose}
      dismissOnOutside={false}
    >
      <div className="pics-modal-head">
        <strong>
          <SquareDashed size={14} /> {tr('Kontur')}
        </strong>
        <button className="pics-top" onClick={onClose} title={tr('Schließen')}>
          <X size={14} />
        </button>
      </div>
      <div className="pics-modal-body">
        <SliderRow
          label={tr('Stärke')}
          min={1}
          max={150}
          value={width}
          allowOverMax
          onChange={setWidth}
        />
        <label className="pics-shadow-color">
          <span>{tr('Farbe')}</span>
          <input type="color" value={color} onChange={(event) => setColor(event.target.value)} />
          <em className="mono">{color}</em>
        </label>
        <div className="pics-field">
          <span className="pics-field-label">{tr('Ecken')}</span>
          <div className="mini-seg">
            <button className={corner === 'miter' ? 'on' : ''} onClick={() => setCorner('miter')}>
              {tr('Gehrung')}
            </button>
            <button className={corner === 'round' ? 'on' : ''} onClick={() => setCorner('round')}>
              {tr('Rund')}
            </button>
            <button className={corner === 'bevel' ? 'on' : ''} onClick={() => setCorner('bevel')}>
              {tr('Fase')}
            </button>
          </div>
        </div>
        <div className="pics-field">
          <span className="pics-field-label">{tr('Lage')}</span>
          <div className="mini-seg">
            <button
              className={location === 'inside' ? 'on' : ''}
              onClick={() => setLocation('inside')}
            >
              {tr('Innen')}
            </button>
            <button
              className={location === 'outside' ? 'on' : ''}
              onClick={() => setLocation('outside')}
            >
              {tr('Außen')}
            </button>
            <button
              className={location === 'center' ? 'on' : ''}
              onClick={() => setLocation('center')}
            >
              {tr('Beide')}
            </button>
          </div>
        </div>
        <div className="pics-field">
          <span className="pics-field-label">{tr('Linienstil')}</span>
          <div className="mini-seg">
            <button className={style === 'solid' ? 'on' : ''} onClick={() => setStyle('solid')}>
              —
            </button>
            <button className={style === 'dashed' ? 'on' : ''} onClick={() => setStyle('dashed')}>
              – –
            </button>
            <button className={style === 'dotted' ? 'on' : ''} onClick={() => setStyle('dotted')}>
              · ·
            </button>
          </div>
        </div>
      </div>
      <div className="pics-modal-actions">
        <button className="btn ghost sm" onClick={onClose}>
          {tr('Abbrechen')}
        </button>
        <button
          className="btn primary sm"
          onClick={() => onApply({ width, color, style, corner, location })}
        >
          {tr('Anwenden')}
        </button>
      </div>
    </PicsWindow>
  );
}
