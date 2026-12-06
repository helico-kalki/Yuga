import { useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Check,
  GripVertical,
  Italic,
  Layers,
  Link2,
  Minus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { FONTS, FONT_SIZES } from '../lib/fonts';
import { useUiText } from '../lib/i18n';
import { SWATCHES, paletteById, usePalettes } from '../lib/palettes';
import { useDocStore } from './store';
import { docPages } from './model';
import {
  DEFAULT_PAGE_SETUP,
  PAGE_GEOMETRY,
  PAGE_MARGINS,
  type PageFormat,
  type PageMargin,
} from './types';
import { addTableColumn, addTableRow } from './tableOps';
import { ScenesPanel } from './ScenesPanel';
import { PaletteManager } from './PaletteManager';
import { WidgetControls } from './WidgetInspector';
import { widgetMeta, widgetPreview } from './widgets';
import { ElementIcon } from './elementIcons';
import type {
  CodeElement,
  DocElement,
  ImageElement,
  LineElement,
  NoteElement,
  ShapeElement,
  ShapeKind,
  StrokeElement,
  TableElement,
  WidgetElement,
} from './types';

const SHAPES: { id: ShapeKind; label: string; path: string }[] = [
  { id: 'rect', label: 'Rechteck', path: 'M3 3h14v14H3z' },
  { id: 'ellipse', label: 'Ellipse', path: 'M10 3a7 7 0 100 14 7 7 0 000-14z' },
  { id: 'triangle', label: 'Dreieck', path: 'M10 3l7 14H3z' },
  { id: 'diamond', label: 'Raute', path: 'M10 2l8 8-8 8-8-8z' },
  { id: 'star', label: 'Stern', path: 'M10 2l2.5 5.2 5.5.8-4 3.9 1 5.5-5-2.6-5 2.6 1-5.5-4-3.9 5.5-.8z' },
  { id: 'ngon', label: 'n-Eck', path: 'M10 2l7 4.2v7.6L10 18l-7-4.2V6.2z' },
];

const isHex = (v: string) => /^#[0-9a-f]{6}$/i.test(v);

function ColorField({
  label,
  value,
  onChange,
  allowTransparent = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  allowTransparent?: boolean;
}) {
  return (
    <div className="insp-field">
      <span>{label}</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
        {allowTransparent && (
          <button
            className={`iconbtn ${value === 'transparent' ? 'on' : ''}`}
            style={{ width: 24, height: 24 }}
            title="Transparent"
            onClick={() => onChange('transparent')}
          >
            <X />
          </button>
        )}
        <label
          style={{
            width: 24,
            height: 24,
            borderRadius: 5,
            border: '1px solid var(--line-strong)',
            background:
              value === 'transparent'
                ? 'repeating-conic-gradient(#222 0 25%, #111 0 50%) 0 0/8px 8px'
                : value,
            cursor: 'pointer',
            overflow: 'hidden',
            flex: 'none',
          }}
        >
          <input
            type="color"
            value={isHex(value) ? value : '#ffffff'}
            onChange={(e) => onChange(e.target.value)}
            style={{ opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }}
          />
        </label>
        <input
          className="field"
          style={{ width: 78, height: 27, fontFamily: 'var(--mono)', fontSize: 10 }}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </div>
  );
}

function Swatches({ onPick }: { onPick: (color: string) => void }) {
  return (
    <div className="insp-swatches">
      {SWATCHES.map((c) => (
        <button key={c} className="swatch" style={{ background: c }} onClick={() => onPick(c)} />
      ))}
    </div>
  );
}

function SizeFields({
  el,
  onChange,
}: {
  el: DocElement;
  onChange: (patch: Partial<DocElement>) => void;
}) {
  return (
    <div className="number-duo">
      <label className="insp-field" style={{ gap: 6 }}>
        <span>X</span>
        <input
          className="field"
          type="number"
          value={Math.round(el.x)}
          onChange={(e) => onChange({ x: Number(e.target.value) } as Partial<DocElement>)}
          style={{ width: 64 }}
        />
      </label>
      <label className="insp-field" style={{ gap: 6 }}>
        <span>Y</span>
        <input
          className="field"
          type="number"
          value={Math.round(el.y)}
          onChange={(e) => onChange({ y: Number(e.target.value) } as Partial<DocElement>)}
          style={{ width: 64 }}
        />
      </label>
      <label className="insp-field" style={{ gap: 6 }}>
        <span>B</span>
        <input
          className="field"
          type="number"
          value={Math.round(el.w)}
          onChange={(e) => onChange({ w: Math.max(8, Number(e.target.value)) } as Partial<DocElement>)}
          style={{ width: 64 }}
        />
      </label>
      <label className="insp-field" style={{ gap: 6 }}>
        <span>H</span>
        <input
          className="field"
          type="number"
          value={Math.round(el.h)}
          onChange={(e) => onChange({ h: Math.max(8, Number(e.target.value)) } as Partial<DocElement>)}
          style={{ width: 64 }}
        />
      </label>
    </div>
  );
}

export function Inspector() {
  const tx = useUiText();
  const {
    doc,
    selected,
    select,
    updateElement,
    style,
    setStyle,
    setPalette,
    setPageSetup,
    inspectorOpen,
  } = useDocStore();
  const palettes = usePalettes();
  const [paletteManagerOpen, setPaletteManagerOpen] = useState(false);
  if (!doc || !inspectorOpen) return null;
  const [dragLayer, setDragLayer] = useState<string | null>(null);
  const [overLayer, setOverLayer] = useState<string | null>(null);
  const els = doc.elements.filter((e) => selected.includes(e.id));
  const el = els.length === 1 ? els[0] : null;
  const p = paletteById(doc.palette);

  const reorderLayer = (sourceId: string, targetId: string) => {
    if (sourceId === targetId) return;
    const ordered = [...doc.elements].reverse();
    const from = ordered.findIndex((item) => item.id === sourceId);
    const to = ordered.findIndex((item) => item.id === targetId);
    if (from < 0 || to < 0) return;
    const [moved] = ordered.splice(from, 1);
    ordered.splice(to, 0, moved);
    useDocStore.getState().reorderElements([...ordered].reverse().map((item) => item.id));
  };

  const patchEl = (patch: Partial<DocElement>, record = false) => {
    if (!el) return;
    updateElement(el.id, patch, record);
  };

  return (
    <aside className="inspector">
      <div className="insp-head">
        <span className="label">
          {el ? labelFor(el, tx) : els.length > 1 ? `${els.length} ${tx('Elemente')}` : tx('Dokument')}
        </span>
        <span className="mono" style={{ fontSize: 8.5, color: 'var(--muted)' }}>
          {el
            ? tx(el.type)
            : `${doc.elements.length} ${tx(doc.elements.length === 1 ? 'Element' : 'Elemente')}`}
        </span>
      </div>

      {doc.mode === 'canvas' && <ScenesPanel />}

      {el ? (
        <>
          <div className="insp-sec">
            <div className="insp-sec-title">{tx('Geometrie')}</div>
            <SizeFields el={el} onChange={(patch) => patchEl(patch, true)} />
          </div>
          <ElementControls el={el} patchEl={patchEl} />
          <div className="insp-sec">
            <div className="insp-sec-title">{tx('Anordnung')}</div>
            <div className="row">
              <button
                className="btn sm"
                style={{ flex: 1 }}
                onClick={() => useDocStore.getState().reorderSelected('front')}
              >
                <ArrowUp /> {tx('Nach vorn')}
              </button>
              <button
                className="btn sm"
                style={{ flex: 1 }}
                onClick={() => useDocStore.getState().reorderSelected('back')}
              >
                <ArrowDown /> {tx('Nach hinten')}
              </button>
            </div>
            <div className="row">
              <button
                className="btn sm"
                style={{ flex: 1 }}
                onClick={() => useDocStore.getState().duplicateSelected()}
              >
                {tx('Duplizieren')}
              </button>
              <button
                className="btn sm danger"
                onClick={() => useDocStore.getState().deleteSelected()}
              >
                <Trash2 /> {tx('Löschen')}
              </button>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="insp-sec">
            <div className="insp-sec-title">
              <span>{tx('Palette')}</span>
              <button
                className="insp-link"
                onClick={() => setPaletteManagerOpen(true)}
              >
                {tx('Verwalten')}
              </button>
            </div>
            <div className="palette-grid">
              {palettes.map((pal) => (
                <button
                  key={pal.id}
                  className={`palette-chip ${doc.palette === pal.id ? 'on' : ''}`}
                  title={pal.name}
                  onClick={() => setPalette(pal.id)}
                >
                  <span className="p-bg" style={{ background: pal.background }} />
                  <span className="p-ink" style={{ color: pal.ink }} />
                  <span
                    style={{
                      position: 'absolute',
                      right: 4,
                      bottom: 4,
                      width: 5,
                      height: 5,
                      borderRadius: '50%',
                      background: pal.accent,
                    }}
                  />
                </button>
              ))}
            </div>
            <div className="palette-name">{p.name} · {tx(p.dark ? 'dunkel' : 'hell')}</div>
          </div>

          {doc.mode === 'page' && (
            <div className="insp-sec">
              <div className="insp-sec-title">
                <span>{tx('Seite')}</span>
                <span>{docPages(doc).length}</span>
              </div>
              <div className="insp-field">
                <span>{tx('Format')}</span>
                <select
                  className="field"
                  value={(doc.pageSetup ?? DEFAULT_PAGE_SETUP).format}
                  onChange={(e) =>
                    setPageSetup({
                      ...(doc.pageSetup ?? DEFAULT_PAGE_SETUP),
                      format: e.target.value as PageFormat,
                    })
                  }
                >
                  {(Object.keys(PAGE_GEOMETRY) as PageFormat[]).map((format) => (
                    <option key={format} value={format}>
                      {tx(PAGE_GEOMETRY[format].label)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="insp-field">
                <span>{tx('Ausrichtung')}</span>
                <div className="mini-seg" style={{ width: 126 }}>
                  <button
                    className={(doc.pageSetup ?? DEFAULT_PAGE_SETUP).orientation === 'portrait' ? 'on' : ''}
                    onClick={() =>
                      setPageSetup({
                        ...(doc.pageSetup ?? DEFAULT_PAGE_SETUP),
                        orientation: 'portrait',
                      })
                    }
                  >
                    {tx('hoch')}
                  </button>
                  <button
                    className={(doc.pageSetup ?? DEFAULT_PAGE_SETUP).orientation === 'landscape' ? 'on' : ''}
                    onClick={() =>
                      setPageSetup({
                        ...(doc.pageSetup ?? DEFAULT_PAGE_SETUP),
                        orientation: 'landscape',
                      })
                    }
                  >
                    {tx('quer')}
                  </button>
                </div>
              </div>
              <div className="insp-field">
                <span>{tx('Ränder')}</span>
                <select
                  className="field"
                  value={(doc.pageSetup ?? DEFAULT_PAGE_SETUP).margin}
                  onChange={(e) =>
                    setPageSetup({
                      ...(doc.pageSetup ?? DEFAULT_PAGE_SETUP),
                      margin: e.target.value as PageMargin,
                    })
                  }
                >
                  {(Object.keys(PAGE_MARGINS) as PageMargin[]).map((margin) => (
                    <option key={margin} value={margin}>
                      {tx(PAGE_MARGINS[margin].label)}
                    </option>
                  ))}
                </select>
              </div>
              <p className="insp-empty" style={{ padding: 0 }}>
                {tx('Neue Seiten legst du in der Seitenleiste links an; ⌘/Strg+Enter hängt eine Seite an.')}
              </p>
            </div>
          )}

          <div className="insp-sec">
            <div className="insp-sec-title">{tx('Standard für neue Elemente')}</div>
            {doc.mode === 'canvas' ? (
              <>
                <div className="insp-field">
                  <span>{tx('Füllung')}</span>
                  <input
                    type="color"
                    value={isHex(style.fill) ? style.fill : '#ffffff'}
                    onChange={(e) => setStyle({ fill: e.target.value })}
                    className="color-input"
                  />
                </div>
                <ColorField
                  label={tx('Kontur')}
                  value={style.stroke}
                  onChange={(v) => setStyle({ stroke: v })}
                />
                <div className="insp-field">
                  <span>{tx('Schriftfarbe')}</span>
                  <input
                    type="color"
                    value={isHex(style.textColor) ? style.textColor : '#000000'}
                    onChange={(e) => setStyle({ textColor: e.target.value })}
                    className="color-input"
                  />
                </div>
                <div className="insp-field">
                  <span>{tx('Schrift')}</span>
                  <select
                    className="field"
                    value={style.fontFamily}
                    onChange={(e) => setStyle({ fontFamily: e.target.value })}
                  >
                    {FONTS.map((f) => (
                      <option key={f.family} value={f.family}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="insp-field">
                  <span>{tx('Stiftstärke')}</span>
                  <div className="range-row" style={{ width: 126 }}>
                    <input
                      type="range"
                      min={1}
                      max={32}
                      value={style.penSize}
                      onChange={(e) => setStyle({ penSize: Number(e.target.value) })}
                    />
                    <span className="val">{style.penSize}</span>
                  </div>
                </div>
                <div className="insp-field">
                  <span>{tx('Stylus-Druck')}</span>
                  <button
                    className={`btn sm ${style.pressure ? 'primary' : ''}`}
                    style={{ height: 25 }}
                    onClick={() => setStyle({ pressure: !style.pressure })}
                  >
                    {style.pressure ? <Check size={12} /> : null}
                    {style.pressure ? tx('An') : tx('Aus')}
                  </button>
                </div>
                <p className="insp-empty" style={{ padding: 0 }}>
                  {tx('Mit Grafiktablett steuert der Stiftdruck die Strichstärke; Maus und Finger zeichnen immer in voller Stärke.')}
                </p>
              </>
            ) : (
              <p className="insp-empty" style={{ padding: 0 }}>
                {tx('Textformatierung und Farben findest du in der Leiste über dem Dokument. Paletten wirken auf Papier und Akzente.')}
              </p>
            )}
          </div>

          {doc.mode === 'canvas' && (
            <>
              <div className="insp-sec">
                <div className="insp-sec-title">
                  <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <Layers size={11} /> {tx('Ebenen')}
                  </span>
                  <span>{doc.elements.length}</span>
                </div>
                <div className="layer-list">
                  {[...doc.elements].reverse().map((e) => (
                    <button
                      key={e.id}
                      className={`layer ${selected.includes(e.id) ? 'on' : ''} ${
                        dragLayer === e.id ? 'dragging' : ''
                      } ${overLayer === e.id ? 'drag-over' : ''}`}
                      draggable
                      onClick={() => select([e.id], true)}
                      onDragStart={(event) => {
                        setDragLayer(e.id);
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/plain', e.id);
                      }}
                      onDragOver={(event) => {
                        if (!dragLayer || dragLayer === e.id) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                        setOverLayer(e.id);
                      }}
                      onDragLeave={() =>
                        setOverLayer((current) => (current === e.id ? null : current))
                      }
                      onDrop={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        if (dragLayer) reorderLayer(dragLayer, e.id);
                        setDragLayer(null);
                        setOverLayer(null);
                      }}
                      onDragEnd={() => {
                        setDragLayer(null);
                        setOverLayer(null);
                      }}
                    >
                      <GripVertical size={11} className="drag-grip" />
                      <ElementIcon el={e} />
                      <span className="lname">{tx(preview(e))}</span>
                      <span className="ltype">{e.type === 'widget' ? e.widget : e.type}</span>
                    </button>
                  ))}
                  {doc.elements.length === 0 && (
                    <span className="insp-empty" style={{ padding: '4px 6px' }}>
                      {tx('Noch keine Elemente.')}
                    </span>
                  )}
                </div>
              </div>
              <div className="insp-sec">
                <div className="insp-sec-title">
                  <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <Link2 size={11} /> {tx('Verbindungen')}
                  </span>
                  <span>{doc.connections.length}</span>
                </div>
                <div className="conn-list">
                  {doc.connections.map((c) => {
                    const a = doc.elements.find((e) => e.id === c.from);
                    const b = doc.elements.find((e) => e.id === c.to);
                    return (
                      <div className="conn-item" key={c.id}>
                        <span className="truncate" style={{ maxWidth: 82 }}>
                          {a ? preview(a) : '—'}
                        </span>
                        <span style={{ opacity: 0.4 }}>→</span>
                        <span className="truncate" style={{ maxWidth: 82 }}>
                          {b ? preview(b) : '—'}
                        </span>
                        <button
                          className="x iconbtn"
                          style={{ width: 18, height: 18 }}
                          onClick={() => useDocStore.getState().removeConnection(c.id)}
                        >
                          <X size={11} />
                        </button>
                      </div>
                    );
                  })}
                  {doc.connections.length === 0 && (
                    <span className="insp-empty" style={{ padding: '4px 6px' }}>
                      {tx('Werkzeug „Verbinden“ wählen, dann zwei Elemente anklicken.')}
                    </span>
                  )}
                </div>
              </div>
            </>
          )}

          <div className="insp-sec" style={{ borderBottom: 0 }}>
            <div className="insp-sec-title">{tx('Dokument')}</div>
            <div className="insp-field">
              <span>{tx('Modus')}</span>
              <span className="mono" style={{ fontSize: 9.5, color: 'var(--dim)' }}>
                {doc.mode === 'page' ? 'Text first' : 'Draw first'}
              </span>
            </div>
            <div className="insp-field">
              <span>{tx('Schriftgröße')}</span>
              <select
                className="field"
                value={doc.defaultFontSize}
                onChange={(e) =>
                  useDocStore.setState({
                    doc: { ...doc, defaultFontSize: Number(e.target.value) },
                    dirty: true,
                  })
                }
              >
                {FONT_SIZES.map((s) => (
                  <option key={s} value={s}>
                    {s} px
                  </option>
                ))}
              </select>
            </div>
            <div className="insp-field">
              <span>{tx('Schrift')}</span>
              <select
                className="field"
                value={doc.defaultFont}
                onChange={(e) =>
                  useDocStore.setState({
                    doc: { ...doc, defaultFont: e.target.value },
                    dirty: true,
                  })
                }
              >
                {FONTS.map((f) => (
                  <option key={f.family} value={f.family}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </>
      )}

      {paletteManagerOpen && (
        <PaletteManager
          currentId={doc.palette}
          onSelect={(id) => setPalette(id)}
          onEdited={(before, after) =>
            useDocStore.getState().recolorPalette(before, after)
          }
          onClose={() => setPaletteManagerOpen(false)}
        />
      )}
    </aside>
  );
}

function ElementControls({
  el,
  patchEl,
}: {
  el: DocElement;
  patchEl: (patch: Partial<DocElement>, record?: boolean) => void;
}) {
  const tx = useUiText();
  if (el.type === 'note') {
    const note = el as NoteElement;
    return (
      <>
        <div className="insp-sec">
          <div className="insp-sec-title">{tx('Text')}</div>
          <div className="insp-empty" style={{ padding: '0 0 4px' }}>
            {tx('Text direkt im Element bearbeiten: Doppelklick oder Enter.')}
          </div>
          <div className="row" style={{ marginTop: 6 }}>
            <select
              className="field"
              value={note.fontFamily}
              onChange={(e) => patchEl({ fontFamily: e.target.value } as Partial<DocElement>, true)}
            >
              {FONTS.map((f) => (
                <option key={f.family} value={f.family}>
                  {f.label}
                </option>
              ))}
            </select>
            <input
              className="field"
              type="number"
              value={note.fontSize}
              style={{ width: 62 }}
              onChange={(e) =>
                patchEl({ fontSize: Number(e.target.value) } as Partial<DocElement>, true)
              }
            />
          </div>
          <div className="row">
            <div className="mini-seg">
              <button
                className={note.bold ? 'on' : ''}
                onClick={() => patchEl({ bold: !note.bold } as Partial<DocElement>, true)}
              >
                <Bold />
              </button>
              <button
                className={note.italic ? 'on' : ''}
                onClick={() => patchEl({ italic: !note.italic } as Partial<DocElement>, true)}
              >
                <Italic />
              </button>
              <button
                className={note.align === 'left' ? 'on' : ''}
                onClick={() => patchEl({ align: 'left' } as Partial<DocElement>, true)}
              >
                <AlignLeft />
              </button>
              <button
                className={note.align === 'center' ? 'on' : ''}
                onClick={() => patchEl({ align: 'center' } as Partial<DocElement>, true)}
              >
                <AlignCenter />
              </button>
              <button
                className={note.align === 'right' ? 'on' : ''}
                onClick={() => patchEl({ align: 'right' } as Partial<DocElement>, true)}
              >
                <AlignRight />
              </button>
            </div>
          </div>
        </div>
        <div className="insp-sec">
          <div className="insp-sec-title">{tx('Farbe & Form')}</div>
          <ColorField
            label={tx('Text')}
            value={note.color}
            onChange={(v) => patchEl({ color: v } as Partial<DocElement>)}
          />
          <Swatches onPick={(c) => patchEl({ color: c } as Partial<DocElement>)} />
          <div style={{ height: 8 }} />
          <ColorField
            label={tx('Fläche')}
            value={note.fill}
            allowTransparent
            onChange={(v) => patchEl({ fill: v } as Partial<DocElement>)}
          />
          <div className="insp-field">
            <span>{tx('Rahmen')}</span>
            <button
              className={`btn sm ${note.border ? 'primary' : ''}`}
              style={{ height: 25 }}
              onClick={() => patchEl({ border: !note.border } as Partial<DocElement>, true)}
            >
              {note.border ? <Check size={12} /> : null}
              {note.border ? 'An' : 'Aus'}
            </button>
          </div>
          <div className="insp-field">
            <span>{tx('Radius')}</span>
            <div className="range-row" style={{ width: 126 }}>
              <input
                type="range"
                min={0}
                max={40}
                value={note.radius}
                onChange={(e) =>
                  patchEl({ radius: Number(e.target.value) } as Partial<DocElement>)
                }
              />
              <span className="val">{note.radius}</span>
            </div>
          </div>
          <div className="insp-field">
            <span>{tx('Innenabstand')}</span>
            <div className="range-row" style={{ width: 126 }}>
              <input
                type="range"
                min={4}
                max={56}
                value={note.padding}
                onChange={(e) =>
                  patchEl({ padding: Number(e.target.value) } as Partial<DocElement>)
                }
              />
              <span className="val">{note.padding}</span>
            </div>
          </div>
        </div>
      </>
    );
  }

  if (el.type === 'shape') {
    const shape = el as ShapeElement;
    return (
      <>
        <div className="insp-sec">
          <div className="insp-sec-title">{tx('Form')}</div>
          <div className="icon-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            {SHAPES.map((s) => (
              <button
                key={s.id}
                className={shape.shape === s.id ? 'on' : ''}
                title={s.label}
                onClick={() => patchEl({ shape: s.id } as Partial<DocElement>, true)}
              >
                <svg viewBox="0 0 20 20" width="16" height="16">
                  <path d={s.path} fill="none" stroke="currentColor" strokeWidth="1.3" />
                </svg>
              </button>
            ))}
          </div>
          {(shape.shape === 'star' || shape.shape === 'ngon') && (
            <div className="insp-field" style={{ marginTop: 8 }}>
              <span>{tx(shape.shape === 'star' ? 'Spitzen' : 'Ecken')}</span>
              <input
                className="field"
                type="number"
                min={3}
                max={20}
                value={shape.sides}
                onChange={(e) =>
                  patchEl({ sides: Math.max(3, Number(e.target.value)) } as Partial<DocElement>, true)
                }
                style={{ width: 64 }}
              />
            </div>
          )}
          {shape.shape === 'rect' && (
            <div className="insp-field">
              <span>{tx('Abrundung')}</span>
              <div className="range-row" style={{ width: 126 }}>
                <input
                  type="range"
                  min={0}
                  max={60}
                  value={shape.radius}
                  onChange={(e) =>
                    patchEl({ radius: Number(e.target.value) } as Partial<DocElement>)
                  }
                />
                <span className="val">{shape.radius}</span>
              </div>
            </div>
          )}
        </div>
        <div className="insp-sec">
          <div className="insp-sec-title">{tx('Farbe & Kontur')}</div>
          <ColorField
            label={tx('Füllung')}
            value={shape.fill}
            allowTransparent
            onChange={(v) => patchEl({ fill: v } as Partial<DocElement>)}
          />
          <Swatches onPick={(c) => patchEl({ fill: c } as Partial<DocElement>)} />
          <div style={{ height: 8 }} />
          <ColorField
            label={tx('Kontur')}
            value={shape.stroke}
            onChange={(v) => patchEl({ stroke: v } as Partial<DocElement>)}
          />
          <div className="insp-field">
            <span>{tx('Stärke')}</span>
            <div className="range-row" style={{ width: 126 }}>
              <input
                type="range"
                min={0}
                max={12}
                step={0.5}
                value={shape.strokeWidth}
                onChange={(e) =>
                  patchEl({ strokeWidth: Number(e.target.value) } as Partial<DocElement>)
                }
              />
              <span className="val">{shape.strokeWidth}</span>
            </div>
          </div>
          <div className="insp-field">
            <span>{tx('Strichelung')}</span>
            <button
              className={`btn sm ${shape.dashed ? 'primary' : ''}`}
              style={{ height: 25, padding: '0 9px' }}
              onClick={() => patchEl({ dashed: !shape.dashed } as Partial<DocElement>, true)}
            >
              <svg width="26" height="6">
                <path d="M0 3h26" stroke="currentColor" strokeWidth="1.4" strokeDasharray={shape.dashed ? '0' : '4 3'} />
              </svg>
            </button>
          </div>
        </div>
      </>
    );
  }

  if (el.type === 'line') {
    const line = el as LineElement;
    return (
      <div className="insp-sec">
        <div className="insp-sec-title">{tx('Linie')}</div>
        <ColorField
          label={tx('Farbe')}
          value={line.color}
          onChange={(v) => patchEl({ color: v } as Partial<DocElement>)}
        />
        <div className="insp-field">
          <span>{tx('Stärke')}</span>
          <div className="range-row" style={{ width: 126 }}>
            <input
              type="range"
              min={0.5}
              max={10}
              step={0.5}
              value={line.width}
              onChange={(e) =>
                patchEl({ width: Number(e.target.value) } as Partial<DocElement>)
              }
            />
            <span className="val">{line.width}</span>
          </div>
        </div>
        <div className="insp-field">
          <span>{tx('Pfeilspitzen')}</span>
          <div className="mini-seg" style={{ width: 126 }}>
            <button
              className={line.startArrow ? 'on' : ''}
              onClick={() => patchEl({ startArrow: !line.startArrow } as Partial<DocElement>, true)}
            >
              ←
            </button>
            <button
              className={line.endArrow ? 'on' : ''}
              onClick={() => patchEl({ endArrow: !line.endArrow } as Partial<DocElement>, true)}
            >
              →
            </button>
          </div>
        </div>
        <div className="insp-field">
          <span>{tx('Kurve')}</span>
          <div className="range-row" style={{ width: 126 }}>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.1}
              value={line.curve}
              onChange={(e) =>
                patchEl({ curve: Number(e.target.value) } as Partial<DocElement>)
              }
            />
            <span className="val">{line.curve.toFixed(1)}</span>
          </div>
        </div>
        <div className="insp-field">
          <span>Strichelung</span>
          <button
            className={`btn sm ${line.dashed ? 'primary' : ''}`}
            style={{ height: 25, padding: '0 9px' }}
            onClick={() => patchEl({ dashed: !line.dashed } as Partial<DocElement>, true)}
          >
            <Minus size={13} />
            {line.dashed ? 'gestrichelt' : 'durchgezogen'}
          </button>
        </div>
      </div>
    );
  }

  if (el.type === 'stroke') {
    const stroke = el as StrokeElement;
    return (
      <div className="insp-sec">
        <div className="insp-sec-title">{tx('Zeichnung')}</div>
        <ColorField
          label={tx('Farbe')}
          value={stroke.color}
          onChange={(v) => patchEl({ color: v } as Partial<DocElement>)}
        />
        <div className="insp-field">
          <span>{tx('Stärke')}</span>
          <div className="range-row" style={{ width: 126 }}>
            <input
              type="range"
              min={1}
              max={40}
              value={stroke.size}
              onChange={(e) =>
                patchEl({ size: Number(e.target.value) } as Partial<DocElement>)
              }
            />
            <span className="val">{stroke.size}</span>
          </div>
        </div>
        <div className="insp-field">
          <span>{tx('Deckkraft')}</span>
          <div className="range-row" style={{ width: 126 }}>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={stroke.alpha}
              onChange={(e) =>
                patchEl({ alpha: Number(e.target.value) } as Partial<DocElement>)
              }
            />
            <span className="val">{Math.round(stroke.alpha * 100)}</span>
          </div>
        </div>
        <div className="insp-field">
          <span>{tx('Modus')}</span>
          <span className="mono" style={{ fontSize: 9.5, color: 'var(--dim)' }}>
            {stroke.mode === 'marker' ? 'Marker' : 'Stift'}
          </span>
        </div>
      </div>
    );
  }

  if (el.type === 'image') {
    const image = el as ImageElement;
    return (
      <div className="insp-sec">
        <div className="insp-sec-title">{tx('Bild')}</div>
        <div className="insp-field">
          <span>{tx('Radius')}</span>
          <div className="range-row" style={{ width: 126 }}>
            <input
              type="range"
              min={0}
              max={80}
              value={image.radius}
              onChange={(e) =>
                patchEl({ radius: Number(e.target.value) } as Partial<DocElement>)
              }
            />
            <span className="val">{image.radius}</span>
          </div>
        </div>
        <div className="insp-empty" style={{ padding: '8px 0 0' }}>
          {tx('Bilder liegen als Daten im Dokument und verlassen den Browser nicht.')}
        </div>
      </div>
    );
  }

  if (el.type === 'table') {
    const table = el as TableElement;
    const columns = table.rows.reduce((max, row) => Math.max(max, row.length), 0);
    const addRow = () => patchEl(addTableRow(table) as Partial<DocElement>, true);
    const addColumn = () => patchEl(addTableColumn(table) as Partial<DocElement>, true);
    return (
      <div className="insp-sec">
        <div className="insp-sec-title">{tx('Tabelle')}</div>
        <div className="insp-field">
          <span>
            {table.rows.length} × {columns}
          </span>
          <div style={{ display: 'flex', gap: 5 }}>
            <button className="btn sm" style={{ height: 25 }} onClick={addRow}>
              <Plus /> Zeile
            </button>
            <button className="btn sm" style={{ height: 25 }} onClick={addColumn}>
              <Plus /> Spalte
            </button>
          </div>
        </div>
        <div className="insp-field">
          <span>{tx('Kopfzeile')}</span>
          <button
            className={`btn sm ${table.header ? 'primary' : ''}`}
            style={{ height: 25 }}
            onClick={() => patchEl({ header: !table.header } as Partial<DocElement>, true)}
          >
            {table.header ? 'An' : 'Aus'}
          </button>
        </div>
        <div className="insp-field">
          <span>{tx('Schriftgröße')}</span>
          <input
            className="field"
            type="number"
            value={table.fontSize}
            style={{ width: 64 }}
            onChange={(e) =>
              patchEl({ fontSize: Number(e.target.value) } as Partial<DocElement>, true)
            }
          />
        </div>
        <ColorField
          label={tx('Fläche')}
          value={table.fill}
          allowTransparent
          onChange={(v) => patchEl({ fill: v } as Partial<DocElement>)}
        />
        <ColorField
          label="Text"
          value={table.color}
          onChange={(v) => patchEl({ color: v } as Partial<DocElement>)}
        />
      </div>
    );
  }

  if (el.type === 'widget') {
    return (
      <WidgetControls
        el={el as WidgetElement}
        patch={(patch, record) => patchEl(patch as Partial<DocElement>, record)}
      />
    );
  }

  const code = el as CodeElement;
  return (
        <div className="insp-sec">
      <div className="insp-sec-title">{tx('Code')}</div>
      <input
        className="field"
        value={code.language}
        placeholder="Sprache"
        onChange={(e) => patchEl({ language: e.target.value } as Partial<DocElement>)}
      />
      <div className="insp-empty" style={{ padding: '8px 0 0' }}>
        {tx('Code direkt im Element bearbeiten: Doppelklick oder Enter.')}
      </div>
      <ColorField
        label={tx('Fläche')}
        value={code.fill}
        onChange={(v) => patchEl({ fill: v } as Partial<DocElement>)}
      />
      <ColorField
        label="Text"
        value={code.color}
        onChange={(v) => patchEl({ color: v } as Partial<DocElement>)}
      />
    </div>
  );
}

function labelFor(el: DocElement, tx: (text: string) => string) {
  switch (el.type) {
    case 'note':
      return tx('Notiz');
    case 'shape':
      return tx('Form');
    case 'line':
      return tx('Linie');
    case 'stroke':
      return tx('Zeichnung');
    case 'image':
      return tx('Bild');
    case 'table':
      return tx('Tabelle');
    case 'code':
      return tx('Code');
    case 'widget':
      return tx(widgetMeta(el.widget).label);
  }
}

function preview(el: DocElement): string {
  if (el.type === 'note') return el.text.split('\n')[0].slice(0, 26) || 'Notiz';
  if (el.type === 'code') return el.code.split('\n')[0].slice(0, 26) || 'Code';
  if (el.type === 'line') return 'Linie';
  if (el.type === 'shape') return el.shape;
  if (el.type === 'image') return 'Bild';
  if (el.type === 'table') return 'Tabelle';
  if (el.type === 'widget') return widgetPreview(el);
  return 'Strich';
}

