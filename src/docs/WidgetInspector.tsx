import { tr } from '../lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LayoutGrid, Loader2, MapPin, Pencil, Plus, ScanLine, Square, Star, Sun, Trash2, Type, Upload } from 'lucide-react';
import { listFiles, onFilesChanged, type WorkspaceFile } from '../lib/storage';
import { filePath } from '../lib/fileRoutes';
import { toast } from '../lib/toast';
import { uid } from '../lib/utils';
import { LINE_STYLES, lineStyleOf } from '../lib/lineStyle';
import { renderPdfPages } from './pdf';
import { useDocStore } from './store';
import {
  DEFAULT_INTERVAL_PLAN,
  WHEEL_COLORS,
  WIDGETS,
  defaultWidgetShadow,
} from './widgets';
import { toLatex } from './latex';
import { GlyphPicker, iconGlyphId, QUICK_GLYPHS } from './GlyphPicker';
import { RecordIcon } from '../lib/recordIcons';
import { MediaSourceDialog } from './MediaSourceDialog';
import { scanFilePage } from './docScan';
import { reversePlace } from '../lib/weather';
import { STOCK_RANGES } from '../lib/stocks';
import { Pop } from '../components/Pop';
import { ColorPanel, ColorPicker } from './ColorPicker';
import { paletteById } from '../lib/palettes';
import type { GlyphShape, ImageElement, WidgetElement, WidgetInterval } from './types';

const METERS: [number, number][] = [
  [2, 4],
  [3, 4],
  [4, 4],
  [5, 4],
  [6, 8],
  [7, 8],
  [9, 8],
  [12, 8],
];
const GLYPH_SHAPES: { value: GlyphShape; label: string }[] = [
  { value: 'none', label: 'Keine' },
  { value: 'circle', label: 'Kreis' },
  { value: 'square', label: 'Quadrat' },
  { value: 'rounded', label: 'Abgerundet' },
  { value: 'diamond', label: 'Raute' },
];
const MEDIA_ACCEPT: Record<string, string> = {
  audio: 'audio/*',
  video: 'video/*',
};

const FALLBACK_ZONES = [
  'Europe/Berlin',
  'Europe/London',
  'Europe/Paris',
  'Europe/Madrid',
  'Europe/Rome',
  'Europe/Moscow',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Sao_Paulo',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Asia/Singapore',
  'Australia/Sydney',
  'Pacific/Auckland',
  'UTC',
];

/** Every zone the browser knows, grouped by region for a readable picker. */
const ZONE_GROUPS: Record<string, string[]> = (() => {
  const supported = (
    Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
  ).supportedValuesOf?.('timeZone');
  const zones = Array.from(new Set([...FALLBACK_ZONES, ...(supported ?? [])])).sort();
  const groups: Record<string, string[]> = {};
  for (const zone of zones) {
    const region = zone.includes('/') ? zone.split('/')[0] : 'Other';
    (groups[region] ??= []).push(zone);
  }
  return groups;
})();

function Row({ label, children }: { label?: string; children: React.ReactNode }) {
  return (
    <label className="insp-field">
      {label && <span>{label}</span>}
      {children}
    </label>
  );
}

function Text({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <input
      className="field"
      value={value}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function Area({ value, onChange, rows = 3 }: { value: string; onChange: (v: string) => void; rows?: number }) {
  return (
    <textarea
      className="field"
      rows={rows}
      value={value}
      style={{ resize: 'vertical', fontSize: 11 }}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

const uiScale = () => {
  const value = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--ui'),
  );
  return Number.isFinite(value) && value > 0 ? value : 1;
};

/** Options as draggable chips, like the pen style presets. */
function OptionChips({
  options,
  colors = [],
  onChange,
  showColors = true,
}: {
  options: string[];
  colors?: string[];
  onChange: (nextOptions: string[], nextColors: string[], sources: number[]) => void;
  showColors?: boolean;
}) {
  const stripRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ index: number; left: number; top: number } | null>(null);
  const [colorEdit, setColorEdit] = useState<{ index: number; left: number; top: number } | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [drop, setDrop] = useState<number | null>(null);
  const [renaming, setRenaming] = useState<{ index: number; value: string } | null>(null);
  const cancelRename = useRef(false);

  useEffect(() => {
    if (!menu) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest?.('.pen-profile-menu, .pen-profile-chip')) setMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(null);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  useEffect(() => {
    if (!colorEdit) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest?.('.wheel-option-color-pop')) setColorEdit(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setColorEdit(null);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [colorEdit]);

  const sameSources = () => options.map((_, index) => index);

  const addOption = () => {
    let count = options.length + 1;
    while (options.includes(`Option ${count}`)) count += 1;
    const name = `Option ${count}`;
    const nextColors = showColors
      ? [...colors, WHEEL_COLORS[options.length % WHEEL_COLORS.length]]
      : colors;
    onChange([...options, name], nextColors, [...sameSources(), -1]);
    setRenaming({ index: options.length, value: name });
  };

  const rename = (index: number, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    onChange(
      options.map((option, i) => (i === index ? trimmed : option)),
      colors,
      sameSources(),
    );
  };

  const remove = (index: number) => {
    if (options.length <= 1) return;
    onChange(
      options.filter((_, i) => i !== index),
      showColors ? colors.filter((_, i) => i !== index) : colors,
      sameSources().filter((i) => i !== index),
    );
  };

  const move = (from: number, to: number, after: boolean) => {
    if (from === to) return;
    let target = to;
    if (from < to) target -= 1;
    const reorder = <T,>(list: T[]) => {
      const next = list.slice();
      const [moved] = next.splice(from, 1);
      next.splice(after ? target + 1 : target, 0, moved);
      return next;
    };
    onChange(
      reorder(options),
      showColors ? reorder(colors) : colors,
      reorder(sameSources()),
    );
  };

  const editColor = (index: number, trigger: HTMLElement) => {
    const rect = trigger.getBoundingClientRect();
    const zoom = uiScale();
    const viewportW = window.innerWidth / zoom;
    const viewportH = window.innerHeight / zoom;
    setMenu(null);
    setColorEdit({
      index,
      left: Math.max(8, Math.min(viewportW - 246, rect.left / zoom - 10)),
      top: Math.max(8, Math.min(viewportH - 420, rect.top / zoom)),
    });
  };

  const updateColor = (index: number, color: string) => {
    onChange(
      options,
      colors.map((item, i) => (i === index ? color : item)),
      sameSources(),
    );
  };

  return (
    <div
      className={`pen-profiles wheel-options${menu ? ' has-menu' : ''}`}
      ref={stripRef}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <button
        className="pen-profile-add"
        title={tr('Option hinzufügen')}
        aria-label={tr('Option hinzufügen')}
        onClick={addOption}
      >
        <Plus size={12} />
      </button>
      {options.map((option, index) =>
        renaming?.index === index ? (
          <input
            key={index}
            className="pen-profile-rename"
            autoFocus
            value={renaming.value}
            aria-label="Option"
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => setRenaming({ index, value: event.target.value })}
            onBlur={() => {
              if (!cancelRename.current) rename(index, renaming.value);
              cancelRename.current = false;
              setRenaming(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                event.currentTarget.blur();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                cancelRename.current = true;
                event.currentTarget.blur();
              }
            }}
          />
        ) : (
          <button
            key={index}
            className={`pen-profile-chip${dragging === index ? ' is-dragging' : ''}${
              drop === index ? ' drop-target' : ''
            }`}
            draggable
            title={`${option} · ${tr('Doppelklick zum Umbenennen')} · ${tr(
              'Ziehen zum Sortieren',
            )} · ${tr('Rechtsklick zum Bearbeiten')}`}
            onDoubleClick={() => setRenaming({ index, value: option })}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', String(index));
              setDragging(index);
              setMenu(null);
              setColorEdit(null);
            }}
            onDragOver={(event) => {
              if (dragging === null || dragging === index) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              setDrop(index);
            }}
            onDragLeave={() => {
              setDrop((current) => (current === index ? null : current));
            }}
            onDrop={(event) => {
              event.preventDefault();
              const from = Number(event.dataTransfer.getData('text/plain'));
              if (!Number.isFinite(from) || from === index) return;
              const rect = event.currentTarget.getBoundingClientRect();
              const after = event.clientX > rect.left + rect.width / 2;
              move(from, index, after);
              setDragging(null);
              setDrop(null);
            }}
            onDragEnd={() => {
              setDragging(null);
              setDrop(null);
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (dragging !== null) return;
              const rect = event.currentTarget.getBoundingClientRect();
              const host = stripRef.current?.getBoundingClientRect();
              if (!host) return;
              const zoom = uiScale();
              const maxLeft = Math.max(0, host.width / zoom - 142);
              setColorEdit(null);
              setMenu({
                index,
                left: Math.min(maxLeft, Math.max(0, (rect.left - host.left) / zoom)),
                top: (rect.bottom - host.top) / zoom + 4,
              });
            }}
          >
            {showColors && (
              <span
                className="pen-profile-dot"
                style={{ background: colors[index] ?? WHEEL_COLORS[index % WHEEL_COLORS.length], opacity: 1 }}
              />
            )}
            <span className="pen-profile-name">{option}</span>
          </button>
        ),
      )}
      {menu && (
        <div
          className="popover pen-profile-menu"
          style={{ left: menu.left, top: menu.top }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {showColors && (
            <button
              className="menu-item"
              onClick={(event) => editColor(menu.index, event.currentTarget)}
            >
              <span
                className="pen-profile-dot"
                style={{
                  background: colors[menu.index] ?? WHEEL_COLORS[menu.index % WHEEL_COLORS.length],
                  opacity: 1,
                }}
              />
              {tr('Farbe bearbeiten')}
            </button>
          )}
          <button
            className="menu-item"
            onClick={() => {
              setRenaming({ index: menu.index, value: options[menu.index] ?? '' });
              setMenu(null);
            }}
          >
            <Pencil /> {tr('Umbenennen')}
          </button>
          {options.length > 1 && (
            <button
              className="menu-item danger"
              onClick={() => {
                remove(menu.index);
                setMenu(null);
              }}
            >
              <Trash2 /> {tr('Löschen')}
            </button>
          )}
        </div>
      )}
      {showColors && colorEdit &&
        createPortal(
          <div
            className="popover wheel-option-color-pop"
            style={{
              left: colorEdit.left,
              top: colorEdit.top,
              maxHeight: `calc(100vh / var(--ui) - ${colorEdit.top}px - 8px)`,
            }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <ColorPanel
              value={colors[colorEdit.index] ?? WHEEL_COLORS[colorEdit.index % WHEEL_COLORS.length]}
              onChange={(color) => updateColor(colorEdit.index, color)}
              showVariables
            />
          </div>,
          document.getElementById('root') ?? document.body,
        )}
    </div>
  );
}

function Color({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="insp-field">
      <span>{label}</span>
      <ColorPicker value={value} onChange={onChange} showVariables />
    </div>
  );
}

/** Dark or light icon ink for a swatch colour. */
function swatchInk(value: string): string {
  const match = /^#([0-9a-f]{6})$/i.exec(value);
  if (!match) return '#ffffff';
  const n = parseInt(match[1], 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.55 ? '#0a0a0a' : '#ffffff';
}

/** Compact pen-style colour chip; its picker opens as a fixed popover. */
function WidgetColor({
  label,
  value,
  onChange,
  allowTransparent = false,
  ring = false,
  center,
  centerAlpha,
  alpha,
  onAlpha,
  swatchAlpha,
  icon,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  allowTransparent?: boolean;
  /** Draw a ring instead of a solid chip, for border colours. */
  ring?: boolean;
  /** Colour shown inside the ring, normally the fill under the border. */
  center?: string;
  /** 0–1 opacity of the centre colour. */
  centerAlpha?: number;
  alpha?: number;
  onAlpha?: (value: number) => void;
  /** Opacity applied when a standard swatch is chosen. */
  swatchAlpha?: number;
  /** Small glyph shown inside the chip, e.g. T for text or a star for accent. */
  icon?: React.ReactNode;
}) {
  const solid = value !== 'transparent';
  const mix = Math.round((alpha ?? 1) * 100);
  const checker = 'repeating-conic-gradient(#2a2a2a 0% 25%, #1c1c1c 0% 50%)';
  const middle =
    center && center !== 'transparent'
      ? `color-mix(in srgb, ${center} ${Math.round((centerAlpha ?? 1) * 100)}%, transparent)`
      : null;
  const ringImage = `radial-gradient(circle, ${
    middle ? `${middle} 0 50%` : 'transparent 0 50%'
  }${
    solid ? `, color-mix(in srgb, ${value} ${mix}%, transparent) 52%` : ''
  }), ${checker}`;
  return (
    <div className="insp-field">
      <span>{label}</span>
      <Pop
        fixed
        align="right"
        className="widget-color-pop"
        trigger={(open) => (
          <button
            type="button"
            className={`pen-swatch widget-color-swatch${open ? ' on' : ''}${ring ? ' is-ring' : ''}`}
            title={`${label} · ${value === 'transparent' ? tr('Transparent') : value.toUpperCase()}`}
            aria-label={label}
            aria-expanded={open}
            style={{
              backgroundColor: solid && !ring ? value : undefined,
              backgroundImage: ring
                ? ringImage
                : solid
                  ? alpha !== undefined
                    ? `linear-gradient(0deg, color-mix(in srgb, ${value} ${mix}%, transparent), color-mix(in srgb, ${value} ${mix}%, transparent)), ${checker}`
                    : undefined
                  : checker,
              backgroundSize:
                ring || (solid && alpha !== undefined) || !solid
                  ? '100% 100%, 8px 8px'
                  : '100% 100%',
            }}
          >
            {icon && (
              <span
                className="widget-color-icon"
                aria-hidden="true"
                style={{ color: solid ? swatchInk(value) : 'var(--muted)' }}
              >
                {icon}
              </span>
            )}
          </button>
        )}
      >
        {() => (
          <div className="pen-color-panel">
            <ColorPanel
              value={value}
              onChange={onChange}
              showVariables
              allowTransparent={allowTransparent}
              alpha={alpha}
              onAlpha={onAlpha}
              swatchAlpha={swatchAlpha}
            />
          </div>
        )}
      </Pop>
    </div>
  );
}

function FileSelect({ onPick, current }: { onPick: (file: WorkspaceFile) => void; current?: string }) {
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () =>
      listFiles().then((rows) => {
        if (alive) setFiles(rows);
      });
    void load();
    const off = onFilesChanged(() => void load());
    return () => {
      alive = false;
      off();
    };
  }, []);

  return (
    <select
      className="field"
      value={current ?? ''}
      onChange={(event) => {
        const file = files.find((row) => row.id === event.target.value);
        if (file) onPick(file);
      }}
    >
      <option value="">{tr('Datei wählen …')}</option>
      {files.map((file) => (
        <option key={file.id} value={file.id}>
          {file.name} · {file.app}
        </option>
      ))}
    </select>
  );
}

function PdfImport({ el }: { el: WidgetElement }) {
  const [busy, setBusy] = useState(false);
  const maxWidth = Math.min(560, Math.max(240, el.w || 420));

  const addPages = (images: ImageElement[]) => {
    if (!images.length) return;
    useDocStore.getState().addElements(images, [el.id], 'back');
  };

  const scanFiles = async (files: FileList) => {
    setBusy(true);
    try {
      const images: ImageElement[] = [];
      let y = el.y;
      for (const file of Array.from(files)) {
        const page = await scanFilePage(file);
        const width = maxWidth;
        const height = Math.round(width * (page.height / Math.max(1, page.width)));
        images.push({
          id: uid('i_'),
          type: 'image',
          x: el.x,
          y,
          w: width,
          h: height,
          src: page.src,
          radius: 8,
          underlay: true,
        });
        y += height + 16;
      }
      addPages(images);
      if (images.length) toast(tr('Dokument gescannt'));
    } catch {
      toast(tr('Scan fehlgeschlagen'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <div className="insp-field" style={{ color: 'var(--muted)', fontSize: 10 }}>
        {tr('PDF-Seiten und Scans werden als einzelne Bildelemente eingefügt.')}
      </div>
      <label className="btn sm" style={{ cursor: 'pointer', justifyContent: 'center' }}>
        {busy ? <Loader2 className="spin" size={12} /> : <Upload size={12} />}
        {busy ? tr('PDF wird gelesen …') : tr('PDF importieren')}
        <input
          type="file"
          accept="application/pdf"
          disabled={busy}
          style={{ display: 'none' }}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            setBusy(true);
            void (async () => {
              try {
                const pages = await renderPdfPages(file, maxWidth);
                if (!pages.length) {
                  toast(tr('PDF enthält keine Seiten'), 'error');
                  return;
                }
                const images: ImageElement[] = [];
                let y = el.y;
                for (const page of pages) {
                  images.push({
                    id: uid('i_'),
                    type: 'image',
                    x: el.x,
                    y,
                    w: page.width,
                    h: page.height,
                    src: page.src,
                    radius: 8,
                    underlay: true,
                  });
                  y += page.height + 16;
                }
                addPages(images);
                toast(tr('PDF-Seiten eingefügt'));
              } catch {
                toast(tr('PDF konnte nicht gelesen werden'), 'error');
              } finally {
                setBusy(false);
              }
            })();
          }}
        />
      </label>
      <label className="btn sm" style={{ cursor: 'pointer', justifyContent: 'center' }}>
        {busy ? <Loader2 className="spin" size={12} /> : <ScanLine size={12} />}
        {busy ? tr('Scan wird verarbeitet …') : tr('Dokument scannen')}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          multiple
          disabled={busy}
          style={{ display: 'none' }}
          onChange={(event) => {
            const files = event.target.files;
            event.target.value = '';
            if (files?.length) void scanFiles(files);
          }}
        />
      </label>
    </div>
  );
}

function MediaFile({
  accept,
  onLoad,
}: {
  accept: string;
  onLoad: (src: string, name: string) => void;
}) {
  return (
    <label className="btn sm" style={{ cursor: 'pointer', justifyContent: 'center' }}>
      <Upload size={12} /> File
      <input
        type="file"
        accept={accept}
        style={{ display: 'none' }}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => onLoad(String(reader.result), file.name);
          reader.readAsDataURL(file);
        }}
      />
    </label>
  );
}

export function WidgetControls({
  el,
  patch,
  bare = false,
}: {
  el: WidgetElement;
  patch: (patch: Partial<WidgetElement>, record?: boolean) => void;
  /** Overlay mode: no section titles and no widget type picker. */
  bare?: boolean;
}) {
  const meta = WIDGETS.find((item) => item.kind === el.widget);
  const defaultShadow = defaultWidgetShadow();
  const paletteInk = paletteById(useDocStore((state) => state.doc?.palette ?? 'mono')).ink;
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);

  return (
    <>
      <div className="insp-sec">

        {(el.widget === 'recent' || el.widget === 'tasks' || el.widget === 'mail') && (
          <>
            <Row label={tr('Titel')}>
              <Text value={el.title} onChange={(value) => patch({ title: value })} />
            </Row>
            <Row label={tr('Einträge')}>
              <input
                className="field"
                type="number"
                min={1}
                max={8}
                value={el.value}
                onChange={(event) =>
                  patch({ value: Math.max(1, Math.min(8, Number(event.target.value) || 4)) }, true)
                }
              />
            </Row>
          </>
        )}

        {(el.widget === 'link' || el.widget === 'site') && (
          <>
            <Row label={tr('Titel')}>
              <Text value={el.title} onChange={(value) => patch({ title: value })} />
            </Row>
            <Row label={tr('Adresse')}>
              <Text value={el.url} placeholder="https://…" onChange={(value) => patch({ url: value })} />
            </Row>
          </>
        )}

        {(el.widget === 'file' || el.widget === 'filecard') && (
          <>
            <FileSelect
              current={el.fileId}
              onPick={(file) =>
                patch({ fileId: file.id, title: file.name, url: filePath(file) ?? '' }, true)
              }
            />
            <div className="insp-field">
              <span>{tr('Ziel')}</span>
              <span className="mono truncate" style={{ fontSize: 9.5, color: 'var(--dim)', maxWidth: 130 }}>
                {el.url || tr('nicht verknüpft')}
              </span>
            </div>
          </>
        )}

        {(el.widget === 'audio' || el.widget === 'video') && (
          <>
            <Row label={tr('Adresse')}>
              <Text value={el.src} placeholder="https://…" onChange={(value) => patch({ src: value })} />
            </Row>
            <div className="row">
              <button className="btn sm" onClick={() => setMediaOpen(true)}>
                <Upload size={12} /> {tr('Datei oder Aufnahme')}
              </button>
              {el.src && (
                <button className="btn sm danger" onClick={() => patch({ src: '' }, true)}>
                  <Trash2 size={12} /> Leeren
                </button>
              )}
            </div>
            {mediaOpen && (
              <MediaSourceDialog
                kind={el.widget}
                floating
                onClose={() => setMediaOpen(false)}
                onPick={(src, name) => {
                  patch({ src, title: name }, true);
                  setMediaOpen(false);
                }}
              />
            )}
          </>
        )}

        {el.widget === 'weather' && (
          <>
            <Row label={bare ? undefined : tr('Ort')}>
              <Text
                value={el.text}
                placeholder={tr('Stadt oder Adresse')}
                onChange={(value) => patch({ text: value, lat: undefined, lon: undefined })}
              />
            </Row>
            <div className="row">
              <button
                className="btn sm"
                onClick={() => {
                  if (!navigator.geolocation) {
                    toast(tr('Standort nicht verfügbar'), 'error');
                    return;
                  }
                  navigator.geolocation.getCurrentPosition(
                    (position) => {
                      const { latitude, longitude } = position.coords;
                      patch({ lat: latitude, lon: longitude }, true);
                      void reversePlace(latitude, longitude).then((name) => {
                        if (name) patch({ text: name }, true);
                      });
                    },
                    () => toast(tr('Standort nicht verfügbar'), 'error'),
                  );
                }}
              >
                <MapPin size={12} /> {tr('Aktueller Standort')}
              </button>
            </div>
          </>
        )}

        {el.widget === 'stock' && (
          <>
            <Row label={tr('Symbol')}>
              <Text
                value={el.text}
                placeholder="NET"
                onChange={(value) =>
                  patch({ text: value.toUpperCase().replace(/\s+/g, '').slice(0, 24) })
                }
              />
            </Row>
            <Row label={tr('Zeitraum')}>
              <select
                className="field"
                value={el.stockRange ?? '1mo'}
                onChange={(event) =>
                  patch(
                    { stockRange: event.target.value as WidgetElement['stockRange'] },
                    true,
                  )
                }
              >
                {STOCK_RANGES.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </select>
            </Row>
            <div className="insp-field" style={{ color: 'var(--muted)', fontSize: 10 }}>
              {tr('Kurse von Yahoo Finance, ohne Gewähr.')}
            </div>
          </>
        )}

        {el.widget === 'pdf' && <PdfImport el={el} />}

        {el.widget === 'date' && (
          <>
            <Row label={tr('Titel')}>
              <Text value={el.title} onChange={(value) => patch({ title: value })} />
            </Row>
            <Row label={tr('Datum')}>
              <input
                className="field"
                type="date"
                value={el.date}
                onChange={(event) => patch({ date: event.target.value }, true)}
              />
            </Row>
            <Row label={tr('Uhrzeit')}>
              <input
                className="field"
                type="time"
                value={el.time}
                onChange={(event) => patch({ time: event.target.value }, true)}
              />
            </Row>
          </>
        )}

        {el.widget === 'contact' && (
          <>
            <Row label={tr('Name')}>
              <Text value={el.title} onChange={(value) => patch({ title: value })} />
            </Row>
            <Row label={tr('Rolle')}>
              <Text value={el.role} onChange={(value) => patch({ role: value })} />
            </Row>
            <Row label={tr('E-Mail')}>
              <Text value={el.email} onChange={(value) => patch({ email: value })} />
            </Row>
            <Row label={tr('Telefon')}>
              <Text value={el.phone} onChange={(value) => patch({ phone: value })} />
            </Row>
          </>
        )}

        {el.widget === 'place' && (
          <>
            <Row label={tr('Adresse')}>
              <Text value={el.text} onChange={(value) => patch({ text: value })} />
            </Row>
            <Row label={tr('Kartenlink')}>
              <Text
                value={el.url}
                placeholder="https://www.openstreetmap.org/export/embed.html?…"
                onChange={(value) => patch({ url: value })}
              />
            </Row>
            <div className="insp-empty" style={{ padding: '0 0 6px' }}>
              {tr('Ein OSM-Embed-Link überschreibt die Adresssuche.')}
            </div>
            <Row label={tr('Zoom')}>
              <div className="range-row" style={{ width: 126 }}>
                <input
                  type="range"
                  min={2}
                  max={19}
                  value={el.mapZoom ?? 15}
                  onChange={(event) =>
                    patch({ mapZoom: Number(event.target.value) })
                  }
                />
                <span className="val">{el.mapZoom ?? 15}</span>
              </div>
            </Row>
          </>
        )}

        {(el.widget === 'task' || el.widget === 'flashcard') && (
          <>
            <Row label={el.widget === 'flashcard' ? 'Vorne' : 'Text'}>
              <Area value={el.text} onChange={(value) => patch({ text: value })} />
            </Row>
            {el.widget === 'flashcard' && (
              <Row label={tr('Hinten')}>
                <Area value={el.back} onChange={(value) => patch({ back: value })} />
              </Row>
            )}
            {el.widget === 'task' && (
              <Row label={tr('Erledigt')}>
                <button
                  className={`btn sm ${el.done ? 'primary' : ''}`}
                  style={{ height: 25 }}
                  onClick={() => patch({ done: !el.done }, true)}
                >
                  {el.done ? 'Ja' : 'Nein'}
                </button>
              </Row>
            )}
          </>
        )}

        {(el.widget === 'minimizable' || el.widget === 'compromised') && (
          <>
            {!bare && (
            <Row label={tr('Notiz')}>
              <button
                className={`btn sm ${el.collapsed ? '' : 'primary'}`}
                style={{ height: 25 }}
                onClick={() =>
                  patch(
                    el.collapsed
                      ? {
                          collapsed: false,
                          w: el.openSize?.w ?? 320,
                          h: el.openSize?.h ?? 240,
                        }
                      : {
                          collapsed: true,
                          openSize: { w: el.w, h: el.h },
                          w: 46,
                          h: 46,
                        },
                    true,
                  )
                }
              >
                {el.collapsed ? tr('Öffnen') : tr('Minimieren')}
              </button>
            </Row>
            )}
            {!bare && (
            <>
            <Row label={tr('Zeichnung')}>
              <button
                className="btn sm danger"
                style={{ height: 25 }}
                disabled={!el.noteStrokes?.length}
                onClick={() => patch({ noteStrokes: [] }, true)}
              >
                <Trash2 size={12} /> {tr('Leeren')}
              </button>
            </Row>
            <div className="insp-field" style={{ color: 'var(--muted)', fontSize: 10 }}>
              {tr('Auf der Canvas zeichnet die aktive Canvas-Werkzeugleiste in der Notiz. In Dox hat die Notiz ihre eigene Leiste.')}
            </div>
            </>
            )}
          </>
        )}

        {(el.widget === 'emoji' || el.widget === 'symbol') && (
          <>
            <Row label={tr('Form')}>
              <select
                className="field"
                value={el.glyphShape ?? 'none'}
                onChange={(event) => patch({ glyphShape: event.target.value as GlyphShape }, true)}
              >
                {GLYPH_SHAPES.map((shape) => (
                  <option key={shape.value} value={shape.value}>
                    {tr(shape.label)}
                  </option>
                ))}
              </select>
            </Row>
            <Row label={tr('Zeichen')}>
              <span className="glyph-current">
                {iconGlyphId(el.glyph) && (
                  <RecordIcon icon={iconGlyphId(el.glyph)} size={20} />
                )}
                <input
                  className="field"
                  value={el.glyph}
                  style={{ width: 70, fontSize: 16, textAlign: 'center' }}
                  onChange={(event) => patch({ glyph: event.target.value })}
                />
              </span>
            </Row>
            <div className="glyph-picks">
              {QUICK_GLYPHS.map((glyph) => (
                <button key={glyph} onClick={() => patch({ glyph }, true)}>
                  {glyph}
                </button>
              ))}
            </div>
            <button
              className="btn sm"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={() => setPickerOpen(true)}
            >
              <LayoutGrid size={12} />
              {tr('Symbol auswählen …')}
            </button>
            {pickerOpen && (
              <GlyphPicker
                icons
                value={el.glyph}
                onPick={(glyph) => patch({ glyph }, true)}
                onClose={() => setPickerOpen(false)}
              />
            )}
          </>
        )}

        {el.widget === 'timer' && (
          <>
            <Row label={tr('Minuten')}>
              <input
                className="field"
                type="number"
                min={0}
                max={999}
                value={Math.floor(el.seconds / 60)}
                onChange={(event) =>
                  patch({ seconds: Math.max(0, Number(event.target.value)) * 60 + (el.seconds % 60) })
                }
              />
            </Row>
            <Row label={tr('Sekunden')}>
              <input
                className="field"
                type="number"
                min={0}
                max={59}
                value={el.seconds % 60}
                onChange={(event) =>
                  patch({
                    seconds: Math.floor(el.seconds / 60) * 60 + Math.max(0, Math.min(59, Number(event.target.value))),
                  })
                }
              />
            </Row>
          </>
        )}

        {el.widget === 'alarm' && (
          <Row label={tr('Klingelt')}>
            <input
              className="field"
              type="time"
              value={el.time}
              onChange={(event) => patch({ time: event.target.value }, true)}
            />
          </Row>
        )}

        {el.widget === 'worldclock' && (
          <div className="insp-field" style={{ alignItems: 'flex-start' }}>
            <span>{tr('Zonen')}</span>
            <div className="interval-rows">
              {el.zones.map((zone, index) => (
                <div className="zone-row" key={`${zone}-${index}`}>
                  <select
                    className="field"
                    value={zone}
                    title={zone}
                    onChange={(event) =>
                      patch({
                        zones: el.zones.map((item, itemIndex) =>
                          itemIndex === index ? event.target.value : item,
                        ),
                      })
                    }
                  >
                    {!Object.values(ZONE_GROUPS).some((list) => list.includes(zone)) && (
                      <option value={zone}>{zone.replace(/_/g, ' ')}</option>
                    )}
                    {Object.entries(ZONE_GROUPS).map(([region, zones]) => (
                      <optgroup key={region} label={region}>
                        {zones.map((item) => (
                          <option key={item} value={item}>
                            {item.split('/').pop()?.replace(/_/g, ' ')}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <button
                    className="iconbtn"
                    title={tr('Entfernen')}
                    disabled={el.zones.length <= 1}
                    onClick={() =>
                      patch({ zones: el.zones.filter((_, itemIndex) => itemIndex !== index) })
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
              <button
                className="btn sm"
                onClick={() => {
                  const used = new Set(el.zones);
                  const next =
                    FALLBACK_ZONES.find((zone) => !used.has(zone)) ??
                    Object.values(ZONE_GROUPS).flat().find((zone) => !used.has(zone));
                  if (next) patch({ zones: [...el.zones, next] });
                }}
              >
                + {tr('Zone')}
              </button>
            </div>
          </div>
        )}

        {el.widget === 'interval' && (() => {
          const plan = el.intervals?.length ? el.intervals : DEFAULT_INTERVAL_PLAN;
          const setPlan = (next: WidgetInterval[]) => patch({ intervals: next });
          return (
            <>
              <div className="insp-field" style={{ alignItems: 'flex-start' }}>
                <span>{tr('Intervalle')}</span>
                <div className="interval-rows">
                  <div className="interval-row interval-head mono">
                    <span>{tr('Name')}</span>
                    <span>{tr('Sek.')}</span>
                  </div>
                  {plan.map((step, index) => (
                    <div className="interval-row" key={index}>
                      <input
                        className="field"
                        value={step.label}
                        placeholder={tr('Name')}
                        onChange={(event) =>
                          setPlan(
                            plan.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, label: event.target.value } : item,
                            ),
                          )
                        }
                      />
                      <input
                        className="field"
                        type="number"
                        min={1}
                        max={86400}
                        value={step.seconds}
                        onChange={(event) =>
                          setPlan(
                            plan.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, seconds: Math.max(1, Number(event.target.value)) }
                                : item,
                            ),
                          )
                        }
                      />
                      <button
                        className="iconbtn"
                        title={tr('Entfernen')}
                        disabled={plan.length <= 1}
                        onClick={() => setPlan(plan.filter((_, itemIndex) => itemIndex !== index))}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <button
                    className="btn sm"
                    onClick={() =>
                      setPlan([...plan, { label: tr('Intervall'), seconds: 60 }])
                    }
                  >
                    + {tr('Intervall')}
                  </button>
                </div>
              </div>
              <Row label={tr('Runden')}>
                <input
                  className="field"
                  type="number"
                  min={1}
                  max={99}
                  value={el.rounds ?? 3}
                  onChange={(event) =>
                    patch({ rounds: Math.max(1, Math.min(99, Number(event.target.value))) }, true)
                  }
                />
              </Row>
              <Row label={tr('Pause (s)')}>
                <input
                  className="field"
                  type="number"
                  min={0}
                  max={3600}
                  value={el.restSeconds ?? 0}
                  onChange={(event) =>
                    patch(
                      { restSeconds: Math.max(0, Math.min(3600, Number(event.target.value))) },
                      true,
                    )
                  }
                />
              </Row>
            </>
          );
        })()}

        {el.widget === 'metronome' && (
          <>
            <div className="insp-field">
              <span>{tr('Tempo')}</span>
              <div className="range-row" style={{ width: 126 }}>
                <input
                  type="range"
                  min={40}
                  max={240}
                  value={el.bpm}
                  onChange={(event) => patch({ bpm: Number(event.target.value) })}
                />
                <span className="val">{el.bpm}</span>
              </div>
            </div>
            <Row label={tr('Taktart')}>
              <select
                className="field"
                value={`${el.beatsPerBar ?? 4}/${el.beatUnit ?? 4}`}
                onChange={(event) => {
                  const [beats, unit] = event.target.value.split('/').map(Number);
                  patch({ beatsPerBar: beats, beatUnit: unit }, true);
                }}
              >
                {METERS.map(([beats, unit]) => (
                  <option key={`${beats}/${unit}`} value={`${beats}/${unit}`}>
                    {beats}/{unit}
                  </option>
                ))}
              </select>
            </Row>
          </>
        )}

        {(el.widget === 'equation' ||
          el.widget === 'graph' ||
          el.widget === 'graph3d') && (
          <>
            <Row label={el.widget === 'graph3d' ? 'f(x, y)' : el.widget === 'graph' ? 'f(x)' : 'Ausdruck'}>
              <input
                className="field mono"
                value={el.expression}
                onChange={(event) => patch({ expression: event.target.value })}
              />
            </Row>
            <Row label={tr('LaTeX')}>
              <div className="insp-latex mono" title={tr('Aus dem Ausdruck erzeugtes LaTeX-Skript')}>
                {toLatex(el.expression) || '—'}
              </div>
            </Row>
            <Row label={tr('Tasten')}>
              <input
                type="checkbox"
                checked={el.keypad ?? el.widget === 'equation'}
                onChange={(event) => patch({ keypad: event.target.checked }, true)}
              />
            </Row>
          </>
        )}

        {el.widget === 'unit' && (
          <>
            <Row label={tr('Wert')}>
              <input
                className="field"
                type="number"
                value={el.value}
                onChange={(event) => patch({ value: Number(event.target.value) })}
              />
            </Row>
            <Row label={tr('Kategorie')}>
              <span className="mono" style={{ fontSize: 9.5, color: 'var(--dim)' }}>
                {el.fromUnit}
              </span>
            </Row>
          </>
        )}

        {el.widget === 'chart' && (
          <>
            <Row label={tr('Werte')}>
              <Text value={el.values.join(', ')} onChange={(value) => patch({ values: value.split(/[,\s;]+/).map((n) => Number(n.replace(',', '.'))).filter((n) => Number.isFinite(n)) })} />
            </Row>
            <Row label={tr('Labels')}>
              <Text value={el.labels.join(', ')} onChange={(value) => patch({ labels: value.split(',').map((s) => s.trim()).filter(Boolean) })} />
            </Row>
          </>
        )}

        {(el.widget === 'quiz' || el.widget === 'poll') && (
          <>
            <Row label={tr('Frage')}>
              <Area value={el.text} onChange={(value) => patch({ text: value })} />
            </Row>
            <div className="insp-field wheel-options-field">
              {!bare && <span>{tr('Optionen')}</span>}
              <OptionChips
                options={el.options}
                showColors={false}
                onChange={(options, _colors, sources) => {
                  if (el.widget === 'poll') {
                    const pollVotes = options.map((_option, index) => {
                      const source = sources[index];
                      return source >= 0 ? Math.max(0, el.pollVotes?.[source] ?? 0) : 0;
                    });
                    patch({ options, pollVotes, pollChoice: -1 });
                  } else {
                    const oldCorrect = el.quizCorrect ?? 0;
                    const nextCorrect = sources.indexOf(oldCorrect);
                    patch({
                      options,
                      quizCorrect:
                        nextCorrect >= 0
                          ? nextCorrect
                          : Math.min(oldCorrect, Math.max(0, options.length - 1)),
                      quizChoice: -1,
                    });
                  }
                }}
              />
            </div>
            {el.widget === 'quiz' && (
              <div className="insp-field">
                <span>{tr('Richtige Antwort')}</span>
                <select
                  className="field"
                  value={Math.min(
                    el.quizCorrect ?? 0,
                    Math.max(0, el.options.length - 1),
                  )}
                  onChange={(event) =>
                    patch({ quizCorrect: Number(event.target.value), quizChoice: -1 })
                  }
                >
                  {el.options.map((option, index) => (
                    <option key={`${index}-${option}`} value={index}>
                      {String.fromCharCode(65 + index)} · {option}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </>
        )}

        {el.widget === 'wheel' && (
          <div className="insp-field wheel-options-field">
            {!bare && <span>{tr('Optionen')}</span>}
            <OptionChips
              options={el.options}
              colors={el.options.map(
                (_, index) => el.optionColors?.[index] ?? WHEEL_COLORS[index % WHEEL_COLORS.length],
              )}
              onChange={(options, optionColors) => patch({ options, optionColors })}
            />
          </div>
        )}

        <div className="insp-empty" style={{ padding: '6px 0 0' }}>
          {tr(meta?.label ?? 'Element')} · X/Y und Größe oben ändern.
        </div>
      </div>

      <div className="insp-sec">
        {!bare && <div className="insp-sec-title">{tr('Farbe & Form')}</div>}
        {bare ? (
          <>
            <WidgetColor
              label={tr('Fläche')}
              value={el.fill}
              alpha={el.fillAlpha ?? 1}
              onAlpha={(value) => patch({ fillAlpha: value })}
              onChange={(value) => patch({ fill: value })}
            />
            <WidgetColor
              label={tr('Akzent')}
              value={el.accent}
              alpha={el.accentAlpha ?? 1}
              onAlpha={(value) => patch({ accentAlpha: value })}
              icon={<Star size={14} />}
              onChange={(value) => patch({ accent: value })}
            />
            <WidgetColor
              label={tr('Kontur')}
              value={el.borderColor ?? paletteInk}
              allowTransparent
              ring
              center={el.fill}
              centerAlpha={el.fillAlpha ?? 1}
              alpha={
                el.borderAlpha ??
                (el.lineStyle === 'dashed' || el.lineStyle === 'dotted' ? 0.32 : 0.16)
              }
              onAlpha={(value) => patch({ borderAlpha: value })}
              onChange={(value) =>
                patch({
                  borderColor: value,
                  ...(el.borderAlpha === undefined && value !== 'transparent'
                    ? { borderAlpha: 1 }
                    : {}),
                })
              }
            />
            <div className="insp-field">
              <div className="mini-seg pen-lines">
                {LINE_STYLES.map((option) => (
                  <button
                    key={option.value}
                    className={lineStyleOf(el) === option.value ? 'on' : ''}
                    title={tr(option.label)}
                    aria-label={tr(option.label)}
                    onClick={() =>
                      patch(
                        { lineStyle: lineStyleOf(el) === option.value ? 'none' : option.value },
                        true,
                      )
                    }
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
            <label className="object-line" title={tr('Rahmenstärke')}>
              <Square aria-hidden="true" />
              <input
                type="number"
                min={0}
                max={20}
                step={0.5}
                aria-label={tr('Rahmenstärke')}
                value={el.borderWidth ?? 1}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  if (!Number.isFinite(next)) return;
                  patch({ borderWidth: Math.max(0, next) });
                }}
              />
            </label>
            <WidgetColor
              label={tr('Text')}
              value={el.color}
              alpha={el.colorAlpha ?? 1}
              onAlpha={(value) => patch({ colorAlpha: value })}
              icon={<Type size={14} />}
              onChange={(value) => patch({ color: value })}
            />
            <label className="object-line" title={tr('Schriftgröße')}>
              <Type aria-hidden="true" />
              <input
                type="number"
                min={8}
                max={48}
                aria-label={tr('Schriftgröße')}
                value={el.fontSize}
                onChange={(event) => patch({ fontSize: Number(event.target.value) })}
              />
            </label>
            <WidgetColor
              label={tr('Schattenfarbe')}
              value={el.shadowColor ?? defaultShadow.color}
              allowTransparent
              alpha={el.shadowAlpha ?? 1}
              onAlpha={(value) => patch({ shadowAlpha: value })}
              swatchAlpha={0.5}
              icon={<Sun size={14} />}
              onChange={(value) => patch({ shadowColor: value })}
            />
            <label className="object-line" title={tr('Schattenradius')}>
              <Sun aria-hidden="true" />
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                aria-label={tr('Schattenradius')}
                value={Math.round(el.shadowRadius ?? defaultShadow.radius)}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  if (!Number.isFinite(next)) return;
                  patch({ shadowRadius: Math.max(0, next) });
                }}
              />
            </label>
          </>
        ) : (
          <>
            <Color label={tr('Fläche')} value={el.fill} onChange={(value) => patch({ fill: value })} />
            <Color label={tr('Text')} value={el.color} onChange={(value) => patch({ color: value })} />
            <Color label={tr('Akzent')} value={el.accent} onChange={(value) => patch({ accent: value })} />
            <div className="insp-field">
              <span>{tr('Linienstil')}</span>
              <div className="mini-seg" style={{ width: 126 }}>
                {LINE_STYLES.map((option) => (
                  <button
                    key={option.value}
                    className={lineStyleOf(el) === option.value ? 'on' : ''}
                    title={tr(option.label)}
                    aria-label={tr(option.label)}
                    onClick={() =>
                      patch(
                        { lineStyle: lineStyleOf(el) === option.value ? 'none' : option.value },
                        true,
                      )
                    }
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
            <div className="insp-field">
              <span>{tr('Radius')}</span>
              <div className="range-row" style={{ width: 126 }}>
                <input
                  type="range"
                  min={0}
                  max={40}
                  value={el.radius}
                  onChange={(event) => patch({ radius: Number(event.target.value) })}
                />
                <span className="val">{el.radius}</span>
              </div>
            </div>
            <Row label={tr('Schriftgröße')}>
              <input
                className="field"
                type="number"
                min={8}
                max={48}
                value={el.fontSize}
                style={{ width: 64 }}
                onChange={(event) => patch({ fontSize: Number(event.target.value) })}
              />
            </Row>
          </>
        )}
      </div>
    </>
  );
}
