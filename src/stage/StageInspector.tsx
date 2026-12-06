import { useRef, useState } from 'react';
import {
  AlignCenter,
  AlignHorizontalJustifyCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  ArrowDown,
  ArrowUp,
  Bold,
  Copy,
  Image as ImageIcon,
  Italic,
  Trash2,
} from 'lucide-react';
import { FONTS } from '../lib/fonts';
import { paletteById, SWATCHES, usePalettes } from '../lib/palettes';
import type {
  DocElement,
  LineElement,
  NoteElement,
  ShapeElement,
  ShapeKind,
} from '../docs/types';
import { SLIDE_H, SLIDE_W } from './types';
import { tr } from '../lib/i18n';
import { useStage } from './store';
import { PaletteManager } from '../docs/PaletteManager';

const SHAPES: { id: ShapeKind; label: string }[] = [
  { id: 'rect', label: 'Rechteck' },
  { id: 'ellipse', label: 'Ellipse' },
  { id: 'triangle', label: 'Dreieck' },
  { id: 'diamond', label: 'Raute' },
  { id: 'star', label: 'Stern' },
  { id: 'ngon', label: 'n-Eck' },
];

export function StageInspector() {
  const deck = useStage((s) => s.deck);
  const current = useStage((s) => s.current);
  const selected = useStage((s) => s.selected);
  const updateElement = useStage((s) => s.updateElement);
  const updateSlide = useStage((s) => s.updateSlide);
  const setTheme = useStage((s) => s.setTheme);
  const deleteSelected = useStage((s) => s.deleteSelected);
  const duplicateSelected = useStage((s) => s.duplicateSelected);
  const reorderSelected = useStage((s) => s.reorderSelected);
  const pushHistory = useStage((s) => s.pushHistory);
  const imageInput = useRef<HTMLInputElement>(null);
  const palettes = usePalettes();
  const [paletteManagerOpen, setPaletteManagerOpen] = useState(false);

  if (!deck) return null;
  const slide = deck.slides[current];
  if (!slide) return null;
  const p = paletteById(deck.theme);
  const chosen = slide.elements.filter((el) => selected.includes(el.id));
  const single = chosen.length === 1 ? chosen[0] : null;

  const align = (axis: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom') => {
    if (!chosen.length) return;
    pushHistory();
    for (const el of chosen) {
      if (axis === 'left') updateElement(el.id, { x: 0 });
      if (axis === 'center') updateElement(el.id, { x: Math.round((SLIDE_W - el.w) / 2) });
      if (axis === 'right') updateElement(el.id, { x: SLIDE_W - el.w });
      if (axis === 'top') updateElement(el.id, { y: 0 });
      if (axis === 'middle') updateElement(el.id, { y: Math.round((SLIDE_H - el.h) / 2) });
      if (axis === 'bottom') updateElement(el.id, { y: SLIDE_H - el.h });
    }
  };

  return (
    <aside className="stage-inspector">
      <div className="insp-scroll">
        {single && (
          <>
            <div className="insp-title">
              <span>{labelOf(single)}</span>
              <span className="mono">{single.id.slice(0, 4)}</span>
            </div>

            <div className="insp-grid2">
              <Num label="X" value={single.x} onChange={(x) => updateElement(single.id, { x })} />
              <Num label="Y" value={single.y} onChange={(y) => updateElement(single.id, { y })} />
              <Num
                label="B"
                value={single.w}
                onChange={(w) => updateElement(single.id, { w })}
              />
              <Num
                label="H"
                value={single.h}
                onChange={(h) => updateElement(single.id, { h })}
              />
            </div>

            <div className="insp-align">
              <button onClick={() => align('left')} title="Links">
                <AlignLeft />
              </button>
              <button onClick={() => align('center')} title="Horizontal zentrieren">
                <AlignHorizontalJustifyCenter />
              </button>
              <button onClick={() => align('right')} title="Rechts">
                <AlignRight />
              </button>
              <button onClick={() => align('top')} title="Oben">
                <ArrowUp />
              </button>
              <button onClick={() => align('middle')} title="Vertikal zentrieren">
                <AlignVerticalJustifyCenter />
              </button>
              <button onClick={() => align('bottom')} title="Unten">
                <ArrowDown />
              </button>
            </div>

            {single.type === 'note' && (
              <NoteFields el={single} onChange={(patch) => updateElement(single.id, patch)} />
            )}
            {single.type === 'shape' && (
              <ShapeFields el={single} onChange={(patch) => updateElement(single.id, patch)} />
            )}
            {single.type === 'line' && (
              <LineFields el={single} onChange={(patch) => updateElement(single.id, patch)} />
            )}
            {single.type === 'image' && (
              <>
                <div className="insp-field">
                  <span className="insp-label">{tr('Bild')}</span>
                  <button className="insp-wide" onClick={() => imageInput.current?.click()}>
                    <ImageIcon /> Ersetzen
                  </button>
                  <input
                    ref={imageInput}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        pushHistory();
                        updateElement(single.id, { src: String(reader.result) });
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </div>
                <Num
                  label={tr('Radius')}
                  value={(single as { radius: number }).radius}
                  onChange={(radius) => updateElement(single.id, { radius } as Partial<DocElement>)}
                />
              </>
            )}
            {(single.type === 'table' || single.type === 'code') && (
              <>
                <ColorField
                  label={tr('Schrift')}
                  value={single.color}
                  onChange={(color) => updateElement(single.id, { color } as Partial<DocElement>)}
                />
                <Num
                  label={tr('Größe')}
                  value={(single as { fontSize: number }).fontSize}
                  onChange={(fontSize) =>
                    updateElement(single.id, { fontSize } as Partial<DocElement>)
                  }
                />
              </>
            )}

            <div className="insp-actions">
              <button onClick={() => duplicateSelected()} title={tr('Duplizieren')}>
                <Copy /> Kopie
              </button>
              <button onClick={() => reorderSelected('front')} title={tr('Nach vorn')}>
                <ArrowUp /> Vorn
              </button>
              <button onClick={() => reorderSelected('back')} title={tr('Nach hinten')}>
                <ArrowDown /> Hinten
              </button>
              <button className="danger" onClick={() => deleteSelected()} title={tr('Löschen')}>
                <Trash2 />
              </button>
            </div>
          </>
        )}

        {chosen.length > 1 && (
          <>
            <div className="insp-title">
              <span>{chosen.length} Objekte</span>
            </div>
            <div className="insp-align">
              <button onClick={() => align('left')} title="Links">
                <AlignLeft />
              </button>
              <button onClick={() => align('center')} title="Horizontal zentrieren">
                <AlignHorizontalJustifyCenter />
              </button>
              <button onClick={() => align('right')} title="Rechts">
                <AlignRight />
              </button>
              <button onClick={() => align('top')} title="Oben">
                <ArrowUp />
              </button>
              <button onClick={() => align('middle')} title="Vertikal zentrieren">
                <AlignVerticalJustifyCenter />
              </button>
              <button onClick={() => align('bottom')} title="Unten">
                <ArrowDown />
              </button>
            </div>
            <div className="insp-actions">
              <button onClick={() => duplicateSelected()}>
                <Copy /> Kopie
              </button>
              <button onClick={() => reorderSelected('front')}>
                <ArrowUp /> Vorn
              </button>
              <button onClick={() => reorderSelected('back')}>
                <ArrowDown /> Hinten
              </button>
              <button className="danger" onClick={() => deleteSelected()}>
                <Trash2 />
              </button>
            </div>
          </>
        )}

        <div className="insp-sep" />

        <div className="insp-title">
          <span>Deck</span>
          <span className="mono">{deck.slides.length} Folien</span>
        </div>
        <label className="insp-field">
          <span className="insp-label">Theme</span>
          <select
            className="field"
            value={deck.theme}
            onChange={(e) => setTheme(e.target.value)}
          >
            {palettes.map((pal) => (
              <option key={pal.id} value={pal.id}>
                {pal.name}
              </option>
            ))}
          </select>
        </label>
        <button
          className="insp-link"
          onClick={() => setPaletteManagerOpen(true)}
        >
          {tr('Paletten verwalten')}
        </button>

        <div className="insp-field">
          <span className="insp-label">Folienhintergrund</span>
          <div className="insp-colors">
            {[p.background, p.surface, p.accent, '#FFFFFF', '#0B0B0B', '#F6F1E8'].map((c) => (
              <button
                key={c}
                className={`swatch ${(slide.background ?? p.background) === c ? 'on' : ''}`}
                style={{ background: c }}
                onClick={() => updateSlide({ background: c })}
                title={c}
              />
            ))}
            <input
              type="color"
              value={slide.background ?? p.background}
              onChange={(e) => updateSlide({ background: e.target.value })}
              title={tr('Eigene Farbe')}
            />
          </div>
          <button className="insp-link" onClick={() => updateSlide({ background: undefined })}>
            Theme-Hintergrund verwenden
          </button>
        </div>

        <label className="insp-field">
          <span className="insp-label">Sprechernotizen</span>
          <textarea
            className="field"
            rows={5}
            placeholder={tr('Was du dazu sagen willst …')}
            value={slide.notes ?? ''}
            onChange={(e) => updateSlide({ notes: e.target.value })}
            style={{ resize: 'vertical', lineHeight: 1.55, height: 'auto', padding: '8px 9px' }}
          />
        </label>

        <div className="insp-hint">
          {tr('Objekte doppelklicken zum Schreiben. Alt beim Ziehen pausiert das Raster.')}
        </div>
      </div>

      {paletteManagerOpen && (
        <PaletteManager
          currentId={deck.theme}
          onSelect={(id) => setTheme(id)}
          onClose={() => setPaletteManagerOpen(false)}
        />
      )}
    </aside>
  );
}

function labelOf(el: DocElement) {
  switch (el.type) {
    case 'note':
      return 'Text';
    case 'shape':
      return 'Form';
    case 'line':
      return 'Linie';
    case 'image':
      return 'Bild';
    case 'table':
      return 'Tabelle';
    case 'code':
      return 'Code';
    case 'stroke':
      return 'Strich';
    default:
      return 'Objekt';
  }
}

function Num({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="insp-num">
      <span>{label}</span>
      <input
        type="number"
        value={Math.round(value)}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(n);
        }}
      />
    </label>
  );
}

function ColorField({
  label,
  value,
  onChange,
  allowNone = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  allowNone?: boolean;
}) {
  const none = value === 'transparent' || value === 'none';
  return (
    <div className="insp-field">
      <span className="insp-label">{label}</span>
      <div className="insp-colors">
        {SWATCHES.slice(0, 12).map((c) => (
          <button
            key={c}
            className={`swatch ${value.toLowerCase() === c.toLowerCase() ? 'on' : ''}`}
            style={{ background: c }}
            onClick={() => onChange(c)}
            title={c}
          />
        ))}
        <input
          type="color"
          value={none ? '#ffffff' : value}
          onChange={(e) => onChange(e.target.value)}
          title={tr('Eigene Farbe')}
        />
        {allowNone && (
          <button
            className={`swatch none ${none ? 'on' : ''}`}
            onClick={() => onChange('transparent')}
            title={tr('Ohne Füllung')}
          />
        )}
      </div>
    </div>
  );
}

function NoteFields({
  el,
  onChange,
}: {
  el: NoteElement;
  onChange: (patch: Partial<NoteElement>) => void;
}) {
  return (
    <>
      <label className="insp-field">
        <span className="insp-label">{tr('Schrift')}</span>
        <select
          className="field"
          value={el.fontFamily}
          onChange={(e) => onChange({ fontFamily: e.target.value })}
          style={{ fontFamily: `"${el.fontFamily}", Inter, sans-serif` }}
        >
          {FONTS.map((f) => (
            <option key={f.family} value={f.family}>
              {f.label}
            </option>
          ))}
        </select>
      </label>
      <div className="insp-row">
        <Num label={tr('Größe')} value={el.fontSize} onChange={(fontSize) => onChange({ fontSize })} />
        <Num label="Innen" value={el.padding} onChange={(padding) => onChange({ padding })} />
        <Num label={tr('Radius')} value={el.radius} onChange={(radius) => onChange({ radius })} />
      </div>
      <ColorField label={tr('Textfarbe')} value={el.color} onChange={(color) => onChange({ color })} />
      <ColorField
        label={tr('Fläche')}
        value={el.fill}
        onChange={(fill) => onChange({ fill })}
        allowNone
      />
      <div className="insp-inline">
        <button
          className={`insp-toggle ${el.bold ? 'on' : ''}`}
          onClick={() => onChange({ bold: !el.bold })}
          title={tr('Fett')}
        >
          <Bold />
        </button>
        <button
          className={`insp-toggle ${el.italic ? 'on' : ''}`}
          onClick={() => onChange({ italic: !el.italic })}
          title={tr('Kursiv')}
        >
          <Italic />
        </button>
        <span className="insp-gap" />
        {(['left', 'center', 'right'] as const).map((a) => (
          <button
            key={a}
            className={`insp-toggle ${el.align === a ? 'on' : ''}`}
            onClick={() => onChange({ align: a })}
            title={tr(a === 'left' ? 'Linksbündig' : a === 'center' ? 'Zentriert' : 'Rechtsbündig')}
          >
            {a === 'left' ? <AlignLeft /> : a === 'center' ? <AlignCenter /> : <AlignRight />}
          </button>
        ))}
      </div>
      <label className="insp-check">
        <input
          type="checkbox"
          checked={el.border}
          onChange={(e) => onChange({ border: e.target.checked })}
        />
        Rahmen
      </label>
    </>
  );
}

function ShapeFields({
  el,
  onChange,
}: {
  el: ShapeElement;
  onChange: (patch: Partial<ShapeElement>) => void;
}) {
  return (
    <>
      <label className="insp-field">
        <span className="insp-label">{tr('Form')}</span>
        <select
          className="field"
          value={el.shape}
          onChange={(e) => onChange({ shape: e.target.value as ShapeKind })}
        >
          {SHAPES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <ColorField
        label={tr('Füllung')}
        value={el.fill}
        onChange={(fill) => onChange({ fill })}
        allowNone
      />
      <ColorField
        label={tr('Kontur')}
        value={el.stroke}
        onChange={(stroke) => onChange({ stroke })}
        allowNone
      />
      <div className="insp-row">
        <Num
          label={tr('Stärke')}
          value={el.strokeWidth}
          onChange={(strokeWidth) => onChange({ strokeWidth })}
        />
        <Num label={tr('Radius')} value={el.radius} onChange={(radius) => onChange({ radius })} />
        {el.shape === 'star' || el.shape === 'ngon' ? (
          <Num label={tr('Ecken')} value={el.sides} onChange={(sides) => onChange({ sides })} />
        ) : null}
      </div>
      <label className="insp-check">
        <input
          type="checkbox"
          checked={el.dashed}
          onChange={(e) => onChange({ dashed: e.target.checked })}
        />
        Gestrichelt
      </label>
    </>
  );
}

function LineFields({
  el,
  onChange,
}: {
  el: LineElement;
  onChange: (patch: Partial<LineElement>) => void;
}) {
  return (
    <>
      <ColorField label={tr('Farbe')} value={el.color} onChange={(color) => onChange({ color })} />
      <div className="insp-row">
        <Num label={tr('Stärke')} value={el.width} onChange={(width) => onChange({ width })} />
        <Num label={tr('Kurve')} value={el.curve * 100} onChange={(curve) => onChange({ curve: curve / 100 })} />
      </div>
      <div className="insp-inline">
        <label className="insp-check">
          <input
            type="checkbox"
            checked={el.startArrow}
            onChange={(e) => onChange({ startArrow: e.target.checked })}
          />
          Pfeil Anfang
        </label>
        <label className="insp-check">
          <input
            type="checkbox"
            checked={el.endArrow}
            onChange={(e) => onChange({ endArrow: e.target.checked })}
          />
          Pfeil Ende
        </label>
      </div>
      <label className="insp-check">
        <input
          type="checkbox"
          checked={el.dashed}
          onChange={(e) => onChange({ dashed: e.target.checked })}
        />
        Gestrichelt
      </label>
    </>
  );
}
