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
  LocateFixed,
  Minus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { FONTS, FONT_SIZES, normalizeFont } from '../lib/fonts';
import { useUiText } from '../lib/i18n';
import { paletteById, usePalettes } from '../lib/palettes';
import { useDocStore } from './store';
import { docPages } from './model';
import { elementBounds, type AnchorId } from './geometry';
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
import { ColorPicker } from './ColorPicker';
import { WidgetControls } from './WidgetInspector';
import { widgetMeta, widgetPreview, widgetTitle } from './widgets';
import { ElementIcon } from './elementIcons';
import { LINE_STYLES, lineStyleOf, type LineStyle } from '../lib/lineStyle';
import type {
  CodeElement,
  DocElement,
  ImageElement,
  LineElement,
  LineHeadKind,
  NodeMirroring,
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

function MirroringIcon({ mode }: { mode: NodeMirroring }) {
  return (
    <svg width="18" height="12" viewBox="0 0 20 12" aria-hidden="true">
      <path d="M2 6h16" stroke="currentColor" strokeWidth="1" opacity="0.35" />
      {mode === 'free' && (
        <path d="M10 6 4 2M10 6l6 2" stroke="currentColor" strokeWidth="1.4" />
      )}
      {mode === 'smooth' && (
        <path d="M10 6 3 3M10 6l5 2" stroke="currentColor" strokeWidth="1.4" />
      )}
      {mode === 'symmetric' && (
        <path d="M10 6 4 2M10 6l6 4" stroke="currentColor" strokeWidth="1.4" />
      )}
      <circle cx="10" cy="6" r="1.8" fill="currentColor" />
    </svg>
  );
}

function ColorField({
  label,
  value,
  onChange,
  allowTransparent = false,
  showRgb = false,
  alpha,
  onAlpha,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  allowTransparent?: boolean;
  showRgb?: boolean;
  alpha?: number;
  onAlpha?: (v: number) => void;
}) {
  return (
    <div className="insp-field">
      <span>{label}</span>
      <ColorPicker
        value={value}
        onChange={onChange}
        allowTransparent={allowTransparent}
        showRgb={showRgb}
        alpha={alpha}
        onAlpha={onAlpha}
      />
    </div>
  );
}

/** Three-way solid/dashed/dotted control for outlines and lines. */
function LineStyleField({
  value,
  onChange,
  disabled = false,
}: {
  value: LineStyle;
  onChange: (value: LineStyle) => void;
  disabled?: boolean;
}) {
  const tx = useUiText();
  return (
    <div className="insp-field">
      <span>{tx('Linienstil')}</span>
      <div className="mini-seg" style={{ width: 126 }}>
        {LINE_STYLES.map((option) => (
          <button
            key={option.value}
            className={value === option.value ? 'on' : ''}
            disabled={disabled}
            title={tx(option.label)}
            aria-label={tx(option.label)}
            onClick={() => onChange(option.value)}
          >
            <svg width="22" height="6" aria-hidden="true">
              <path
                d="M0 3h22"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap={option.value === 'dotted' ? 'round' : 'butt'}
                strokeDasharray={
                  option.value === 'dashed'
                    ? '4 3'
                    : option.value === 'dotted'
                      ? '0.6 3.4'
                      : undefined
                }
              />
            </svg>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Defaults for new canvas elements, used by the Setup dialog. */
export function ElementDefaults() {
  const tx = useUiText();
  const style = useDocStore((s) => s.style);
  const setStyle = useDocStore((s) => s.setStyle);
  const doc = useDocStore((s) => s.doc);
  if (!doc) return null;
  return (
    <>
      <ColorField
        label={tx('Füllung')}
        value={style.fill}
        onChange={(v) => setStyle({ fill: v })}
      />
      <ColorField
        label={tx('Kontur')}
        value={style.stroke}
        onChange={(v) => setStyle({ stroke: v })}
      />
      <ColorField
        label={tx('Stiftfarbe')}
        value={style.penColor}
        showRgb
        alpha={style.penAlpha}
        onAlpha={(v) => setStyle({ penAlpha: v })}
        onChange={(v) => setStyle({ penColor: v })}
      />
      <LineStyleField
        value={style.lineStyle}
        onChange={(v) => setStyle({ lineStyle: v, dashed: v !== 'solid' })}
      />
      <ColorField
        label={tx('Schriftfarbe')}
        value={style.textColor}
        onChange={(v) => setStyle({ textColor: v })}
      />
      <div className="insp-field">
        <span>{tx('Schrift')}</span>
        <select
          className="field"
          value={normalizeFont(style.fontFamily)}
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
    </>
  );
}

/** Shared with the canvas-block inspector in text pages. */
export function SizeFields({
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

interface InspectorProps {
  /** A widget selected inside a text page's canvas block. */
  pageElement?: DocElement | null;
  onPagePatch?: (patch: Partial<DocElement>, record?: boolean) => void;
  onPageArrange?: (action: 'front' | 'back' | 'duplicate' | 'delete') => void;
  onPageClose?: () => void;
}

export function Inspector({
  pageElement,
  onPagePatch,
  onPageArrange,
  onPageClose,
}: InspectorProps = {}) {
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
  const [dragLayer, setDragLayer] = useState<string | null>(null);
  const [overLayer, setOverLayer] = useState<string | null>(null);
  /* Collapse runs of ink strokes into one layer row so the drawing does not
     bury the elements it sits between. */
  /* A pen leaves many small strokes; the layer list groups them by default. */
  const [pileStrokes, setPileStrokes] = useState(true);
  /* Keep every hook above this guard: the inspector mounts and unmounts with
     `inspectorOpen`, and late hooks would change the hook order. A page
     widget always shows, even if the canvas sidebar was toggled off. */
  const pageEditing = Boolean(pageElement);
  if (!doc || (!inspectorOpen && !pageEditing)) return null;
  const els = pageElement
    ? [pageElement]
    : doc.elements.filter((e) => selected.includes(e.id));
  const el = pageElement ?? (els.length === 1 ? els[0] : null);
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

  const layerRows: (
    | { kind: 'single'; el: DocElement }
    | { kind: 'strokes'; ids: string[] }
  )[] = [];
  for (const item of [...doc.elements].reverse()) {
    if (pileStrokes && item.type === 'stroke') {
      const last = layerRows[layerRows.length - 1];
      if (last?.kind === 'strokes') last.ids.push(item.id);
      else layerRows.push({ kind: 'strokes', ids: [item.id] });
    } else {
      layerRows.push({ kind: 'single', el: item });
    }
  }

  const patchEl = (patch: Partial<DocElement>, record = false) => {
    if (!el) return;
    if (pageElement) {
      onPagePatch?.(patch, record);
      return;
    }
    updateElement(el.id, patch, record);
  };

  /* Centre the canvas on the selected element and fit it into view. */
  const jumpToElement = () => {
    if (!el || pageEditing) return;
    const stage = document.querySelector<HTMLElement>('.canvas-stage');
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const bounds = elementBounds(el);
    const pad = 96;
    const zoom = Math.max(
      0.2,
      Math.min(
        1.6,
        Math.min(
          (rect.width - pad) / Math.max(1, bounds.w),
          (rect.height - pad) / Math.max(1, bounds.h),
        ),
      ),
    );
    useDocStore.getState().setView({
      zoom,
      x: rect.width / 2 - (bounds.x + bounds.w / 2) * zoom,
      y: rect.height / 2 - (bounds.y + bounds.h / 2) * zoom,
    });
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
        {pageEditing && (
          <button
            className="iconbtn"
            onClick={() => onPageClose?.()}
            title={tx('Schließen')}
            aria-label={tx('Schließen')}
            style={{ width: 22, height: 22, marginLeft: 'auto' }}
          >
            <X size={12} />
          </button>
        )}
      </div>

      {doc.mode === 'canvas' && <ScenesPanel />}

      {el ? (
        <>
          <div className="insp-sec">
            <div className="insp-sec-title">
              <span>{tx('Geometrie')}</span>
              {!pageEditing && (
                <button
                  className="insp-link"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  onClick={jumpToElement}
                  title={tx('Zum Element springen')}
                >
                  <LocateFixed size={11} /> {tx('Springen')}
                </button>
              )}
            </div>
            <SizeFields el={el} onChange={(patch) => patchEl(patch, true)} />
          </div>
          <ElementControls el={el} patchEl={patchEl} />
          <div className="insp-sec">
            <div className="insp-sec-title">{tx('Animation')}</div>
            <div className="row">
              <select
                className="field"
                value={el.anim ?? 'none'}
                onChange={(event) =>
                  patchEl({ anim: event.target.value as DocElement['anim'] }, true)
                }
                aria-label={tx('Animation')}
              >
                <option value="none">{tx('Keine')}</option>
                <option value="fade">Fade</option>
                <option value="slide-up">{tx('Von unten')}</option>
                <option value="slide-left">{tx('Von rechts')}</option>
                <option value="zoom">Zoom</option>
              </select>
              <input
                className="field"
                type="number"
                min={100}
                max={4000}
                step={50}
                value={el.animDuration ?? 450}
                onChange={(event) =>
                  patchEl({ animDuration: Math.max(100, Math.min(4000, Number(event.target.value) || 450)) })
                }
                title={tx('Dauer in ms')}
                aria-label={tx('Dauer in ms')}
                style={{ width: 76 }}
              />
            </div>
          </div>
          <div className="insp-sec">
            <div className="insp-sec-title">{tx('Anordnung')}</div>
            <div className="row">
              <button
                className="btn sm"
                style={{ flex: 1 }}
                onClick={() =>
                  pageEditing
                    ? onPageArrange?.('front')
                    : useDocStore.getState().reorderSelected('front')
                }
              >
                <ArrowUp /> {tx('Nach vorn')}
              </button>
              <button
                className="btn sm"
                style={{ flex: 1 }}
                onClick={() =>
                  pageEditing
                    ? onPageArrange?.('back')
                    : useDocStore.getState().reorderSelected('back')
                }
              >
                <ArrowDown /> {tx('Nach hinten')}
              </button>
            </div>
            <div className="row">
              <button
                className="btn sm"
                style={{ flex: 1 }}
                onClick={() =>
                  pageEditing
                    ? onPageArrange?.('duplicate')
                    : useDocStore.getState().duplicateSelected()
                }
              >
                {tx('Duplizieren')}
              </button>
              <button
                className="btn sm danger"
                onClick={() =>
                  pageEditing
                    ? onPageArrange?.('delete')
                    : useDocStore.getState().deleteSelected()
                }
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
                      marginX: undefined,
                      marginY: undefined,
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
                {tx('Neue Seiten hängst du mit „Seite hinzufügen“ unter dem letzten Blatt an.')}
              </p>
            </div>
          )}

          {doc.mode === 'canvas' && (
            <>
              <div className="insp-sec">
                <div className="insp-sec-title">
                  <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <Layers size={11} /> {tx('Elemente')}
                  </span>
                  <span>{doc.elements.length}</span>
                </div>
                <div className="insp-field" style={{ paddingBottom: 6 }}>
                  <span>{tx('Striche bündeln')}</span>
                  <button
                    className={`btn sm ${pileStrokes ? 'primary' : ''}`}
                    style={{ height: 25 }}
                    aria-pressed={pileStrokes}
                    title={tx('Striche zwischen Elementen als einen Stapel zeigen')}
                    onClick={() => setPileStrokes((on) => !on)}
                  >
                    {pileStrokes ? <Check size={12} /> : null}
                    {pileStrokes ? tx('An') : tx('Aus')}
                  </button>
                </div>
                <div className="layer-list">
                  {layerRows.map((row) => {
                    if (row.kind === 'strokes') {
                      const on = row.ids.every((id) => selected.includes(id));
                      return (
                        <button
                          key={`pile-${row.ids[0]}`}
                          className={`layer pile ${on ? 'on' : ''}`}
                          title={tx('Strichstapel auswählen')}
                          onClick={() => select(row.ids)}
                        >
                          <Layers size={11} className="drag-grip" />
                          <span className="lname">
                            {tx('Strichstapel')} · {row.ids.length}
                          </span>
                          <span className="ltype">{tx('Striche')}</span>
                        </button>
                      );
                    }
                    const e = row.el;
                    return (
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
                    );
                  })}
                  {doc.elements.length === 0 && (
                    <span className="insp-empty" style={{ padding: '4px 6px' }}>
                      {tx('Noch keine Elemente.')}
                    </span>
                  )}
                </div>
              </div>
            </>
          )}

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

/** Shared with the canvas-block inspector in text pages. */
export function ElementControls({
  el,
  patchEl,
}: {
  el: DocElement;
  patchEl: (patch: Partial<DocElement>, record?: boolean) => void;
}) {
  const tx = useUiText();
  const activeNode = useDocStore((s) => s.selectedNode);
  const doc = useDocStore((s) => s.doc);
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
              value={normalizeFont(note.fontFamily)}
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
          {shape.shape === 'star' && (
            <div className="insp-field">
              <span>{tx('Verhältnis')}</span>
              <div className="range-row" style={{ width: 126 }}>
                <input
                  type="range"
                  min={0.15}
                  max={0.85}
                  step={0.01}
                  value={shape.starRatio ?? 0.42}
                  onChange={(e) =>
                    patchEl({ starRatio: Number(e.target.value) } as Partial<DocElement>)
                  }
                />
                <span className="val">
                  {Math.round((shape.starRatio ?? 0.42) * 100)}%
                </span>
              </div>
            </div>
          )}
          <div className="insp-field">
            <span>{tx('Abrundung')}</span>
            <div className="range-row" style={{ width: 126 }}>
              <input
                type="range"
                min={0}
                max={80}
                value={shape.radius}
                onChange={(e) =>
                  patchEl({
                    radius: Number(e.target.value),
                    cornerRadii: undefined,
                  } as Partial<DocElement>)
                }
              />
              <span className="val">{shape.radius}</span>
            </div>
          </div>
        </div>
        <div className="insp-sec">
          <div className="insp-sec-title">{tx('Farbe & Kontur')}</div>
          <ColorField
            label={tx('Füllung')}
            value={shape.fill}
            allowTransparent
            onChange={(v) => patchEl({ fill: v } as Partial<DocElement>)}
          />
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
          <LineStyleField
            value={lineStyleOf(shape)}
            onChange={(v) =>
              patchEl({ lineStyle: v, dashed: v !== 'solid' } as Partial<DocElement>, true)
            }
          />
        </div>
      </>
    );
  }

  if (el.type === 'line') {
    const line = el as LineElement;
    if (line.vectorPoint) {
      return (
        <div className="insp-sec">
          <div className="insp-sec-title">{tx('Vektorpunkt')}</div>
          <ColorField
            label={tx('Farbe')}
            value={line.color}
            onChange={(v) => patchEl({ color: v } as Partial<DocElement>)}
          />
          <div className="insp-field">
            <span>{tx('Größe')}</span>
            <div className="range-row" style={{ width: 126 }}>
              <input
                type="range"
                min={1}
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
          <p className="insp-empty" style={{ padding: 0 }}>
            {tx('Punkt mit dem Auswahlwerkzeug verschieben.')}
          </p>
        </div>
      );
    }
    const nodeIndex =
      activeNode?.id === line.id && activeNode.index < (line.nodes?.length ?? 0)
        ? activeNode.index
        : -1;
    const nodeMirroring = line.nodeMirroring?.[nodeIndex] ?? 'free';
    const setNodeMirroring = (mode: NodeMirroring) => {
      const next = [...(line.nodeMirroring ?? [])];
      for (let i = 0; i < (line.nodes?.length ?? 0); i += 1) {
        if (!next[i]) next[i] = 'free';
      }
      next[nodeIndex] = mode;
      patchEl({ nodeMirroring: next } as Partial<DocElement>, true);
    };
    const anchorName = (anchor: AnchorId) =>
      tx(
        ({
          tl: 'Oben links',
          t: 'Oben',
          tr: 'Oben rechts',
          r: 'Rechts',
          br: 'Unten rechts',
          b: 'Unten',
          bl: 'Unten links',
          l: 'Links',
        } as const)[anchor],
      );
    const targetName = (id: string) => {
      const target = doc?.elements.find((item) => item.id === id);
      if (!target) return tx('Element fehlt');
      if (target.type === 'widget') return widgetTitle(target);
      if (target.type === 'note' && target.text.trim()) {
        return target.text.trim().slice(0, 32);
      }
      return labelFor(target, tx);
    };
    const linkedNodes = (line.nodeLinks ?? [])
      .map((link, index) => ({ link, index }))
      .filter((item) => !!item.link);
    const hasLinks = !!line.startLink || !!line.endLink || linkedNodes.length > 0;
    const unlinkNode = (index: number) => {
      const nodeLinks = Array.from(
        { length: line.nodes?.length ?? 0 },
        (_, node) => line.nodeLinks?.[node] ?? null,
      );
      nodeLinks[index] = null;
      patchEl(
        { nodeLinks: nodeLinks.some(Boolean) ? nodeLinks : undefined } as Partial<DocElement>,
        true,
      );
    };
    return (
      <div className="insp-sec">
        <div className="insp-sec-title">
          {nodeIndex >= 0
            ? `${tx('Linie')} · ${tx('Knoten')} ${nodeIndex + 1}`
            : tx('Linie')}
        </div>
        <div className="line-links">
          <div className="line-links-title">
            <Link2 size={10} /> {tx('Verbindungen')}
          </div>
          {line.startLink && (
            <div className="line-link-row">
              <span className="line-link-slot">{tx('Start')}</span>
              <span className="line-link-target" title={targetName(line.startLink.id)}>
                {targetName(line.startLink.id)} · {anchorName(line.startLink.anchor)}
              </span>
              <button
                type="button"
                className="x iconbtn"
                title={tx('Verbindung lösen')}
                aria-label={tx('Startverbindung lösen')}
                onClick={() =>
                  patchEl({ startLink: undefined } as Partial<DocElement>, true)
                }
              >
                <X size={10} />
              </button>
            </div>
          )}
          {line.endLink && (
            <div className="line-link-row">
              <span className="line-link-slot">{tx('Ende')}</span>
              <span className="line-link-target" title={targetName(line.endLink.id)}>
                {targetName(line.endLink.id)} · {anchorName(line.endLink.anchor)}
              </span>
              <button
                type="button"
                className="x iconbtn"
                title={tx('Verbindung lösen')}
                aria-label={tx('Endverbindung lösen')}
                onClick={() => patchEl({ endLink: undefined } as Partial<DocElement>, true)}
              >
                <X size={10} />
              </button>
            </div>
          )}
          {linkedNodes.map(({ link, index }) =>
            link ? (
              <div className="line-link-row" key={`node-link-${index}`}>
                <span className="line-link-slot">
                  {tx('Knoten')} {index + 1}
                </span>
                <span className="line-link-target" title={targetName(link.id)}>
                  {targetName(link.id)} · {anchorName(link.anchor)}
                </span>
                <button
                  type="button"
                  className="x iconbtn"
                  title={tx('Verbindung lösen')}
                  aria-label={tx('Knotenverbindung lösen')}
                  onClick={() => unlinkNode(index)}
                >
                  <X size={10} />
                </button>
              </div>
            ) : null,
          )}
          {!hasLinks && (
            <div className="line-links-hint">
              {tx(
                'Endpunkt auf einen Verbindungspunkt ziehen oder bei ausgewählter Linie einen Verbindungspunkt anklicken.',
              )}
            </div>
          )}
        </div>
        {nodeIndex >= 0 && (
          <>
            <div className="insp-field">
              <span>{tx('Spiegelung')}</span>
              <div className="mini-seg" style={{ width: 126 }}>
                {(['free', 'smooth', 'symmetric'] as const).map((mode) => (
                  <button
                    key={mode}
                    className={nodeMirroring === mode ? 'on' : ''}
                    title={tx(
                      mode === 'free' ? 'Frei' : mode === 'smooth' ? 'Weich' : 'Symmetrisch',
                    )}
                    aria-label={tx(
                      mode === 'free' ? 'Frei' : mode === 'smooth' ? 'Weich' : 'Symmetrisch',
                    )}
                    onClick={() => setNodeMirroring(mode)}
                  >
                    <MirroringIcon mode={mode} />
                  </button>
                ))}
              </div>
            </div>
            <div className="insp-empty" style={{ padding: '0 0 8px' }}>
              {tx('Gilt nur für diesen Knoten.')}
            </div>
          </>
        )}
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
        {(line.startArrow || line.endArrow) && (
          <div className="insp-field">
            <span>{tx('Pfeilspitze')}</span>
            <select
              className="field"
              value={line.headKind ?? 'triangle'}
              onChange={(e) =>
                patchEl({ headKind: e.target.value as LineHeadKind } as Partial<DocElement>, true)
              }
            >
              <option value="none">{tx('Keine')}</option>
              <option value="triangle">{tx('Dreieck')}</option>
              <option value="chevron">{tx('Chevron')}</option>
              <option value="round">{tx('Rund')}</option>
              <option value="edge">{tx('Kante')}</option>
            </select>
          </div>
        )}
        <div className="insp-field">
          <span>{tx('Geschlossen')}</span>
          <button
            className={`btn sm ${line.closed ? 'primary' : ''}`}
            style={{ height: 25, padding: '0 9px' }}
            aria-pressed={!!line.closed}
            onClick={() =>
              patchEl(
                {
                  closed: !line.closed,
                  ...(line.closed ? {} : { fill: line.fill ?? 'transparent' }),
                } as Partial<DocElement>,
                true,
              )
            }
          >
            {line.closed ? tx('Ja') : tx('Nein')}
          </button>
        </div>
        {line.closed && (
          <ColorField
            label={tx('Füllung')}
            value={line.fill ?? 'transparent'}
            allowTransparent
            onChange={(v) => patchEl({ fill: v } as Partial<DocElement>)}
          />
        )}
        <div className="insp-field">
          <span>{tx('Punkte')}</span>
          <span className="mono" style={{ fontSize: 9.5, color: 'var(--dim)' }}>
            {(line.nodes?.length ?? 0) + 2}
          </span>
        </div>
        {(line.nodes?.length ?? 0) === 0 && line.curve !== 0 && (
          <>
            <div className="insp-field">
              <span>{tx('Biegung')}</span>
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
            <p className="insp-empty" style={{ padding: 0 }}>
              {tx('Biegung und Knickpunkt am Griff auf der Zeichenfläche ziehen.')}
            </p>
          </>
        )}
        <LineStyleField
          value={lineStyleOf(line)}
          disabled={!!line.vectorPoint}
          onChange={(v) =>
            patchEl({ lineStyle: v, dashed: v !== 'solid' } as Partial<DocElement>, true)
          }
        />
        <p className="insp-empty" style={{ padding: 0 }}>
          {tx('Knoten über das + auf der Linie hinzufügen; Doppelklick auf einen Knoten entfernt ihn.')}
        </p>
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
        <LineStyleField
          value={lineStyleOf(stroke)}
          onChange={(v) =>
            patchEl({ lineStyle: v, dashed: v !== 'solid' } as Partial<DocElement>, true)
          }
        />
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
        <div className="insp-field">
          <span>{tx('Abrundung')}</span>
          <div className="range-row" style={{ width: 126 }}>
            <input
              type="range"
              min={0}
              max={80}
              value={table.radius ?? 8}
              onChange={(e) =>
                patchEl({ radius: Number(e.target.value) } as Partial<DocElement>)
              }
            />
            <span className="val">{table.radius ?? 8}</span>
          </div>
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
      <div className="insp-field">
        <span>{tx('Abrundung')}</span>
        <div className="range-row" style={{ width: 126 }}>
          <input
            type="range"
            min={0}
            max={80}
            value={code.radius ?? 10}
            onChange={(e) =>
              patchEl({ radius: Number(e.target.value) } as Partial<DocElement>)
            }
          />
          <span className="val">{code.radius ?? 10}</span>
        </div>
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
      return (el as LineElement).vectorPoint ? tx('Vektorpunkt') : tx('Linie');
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
  if (el.type === 'line') return (el as LineElement).vectorPoint ? 'Punkt' : 'Linie';
  if (el.type === 'shape') return el.shape;
  if (el.type === 'image') return 'Bild';
  if (el.type === 'table') return 'Tabelle';
  if (el.type === 'widget') return widgetPreview(el);
  return 'Strich';
}

