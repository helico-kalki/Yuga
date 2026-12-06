import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Circle,
  Copy,
  Download,
  Minus,
  MousePointer2,
  Redo2,
  Square,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react';
import { getFile, putFile, type WorkspaceFile } from '../lib/storage';
import { download, slugify, uid } from '../lib/utils';
import { toast } from '../lib/toast';
import { vectorExcerpt, vectorSvg } from '../vector/model';
import { tr } from '../lib/i18n';
import type { VectorDoc, VectorShape } from '../vector/types';

type SaveState = 'saved' | 'saving' | 'dirty';
type Tool = 'select' | 'rect' | 'ellipse' | 'line' | 'text';
type Point = { x: number; y: number };
type Draft = { kind: 'rect' | 'ellipse' | 'line'; start: Point; current: Point } | null;
type Drag = { id: string; start: Point; origin: VectorShape; moved: boolean } | null;

const TOOLS: { id: Tool; label: string; icon: React.ReactNode }[] = [
  { id: 'select', label: 'Auswahl', icon: <MousePointer2 /> },
  { id: 'rect', label: 'Rechteck', icon: <Square /> },
  { id: 'ellipse', label: 'Ellipse', icon: <Circle /> },
  { id: 'line', label: 'Linie', icon: <Minus /> },
  { id: 'text', label: 'Text', icon: <Type /> },
];

const shapeBounds = (shape: VectorShape) => {
  if (shape.kind === 'rect' || shape.kind === 'ellipse') {
    return { x: shape.x, y: shape.y, w: shape.w, h: shape.h };
  }
  if (shape.kind === 'line') {
    return {
      x: Math.min(shape.x1, shape.x2),
      y: Math.min(shape.y1, shape.y2),
      w: Math.abs(shape.x2 - shape.x1),
      h: Math.abs(shape.y2 - shape.y1),
    };
  }
  return {
    x: shape.x,
    y: shape.y,
    w: Math.max(24, shape.text.length * shape.fontSize * 0.56),
    h: shape.fontSize * 1.2,
  };
};

export function VectorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [file, setFile] = useState<WorkspaceFile<VectorDoc> | null>(null);
  const [doc, setDoc] = useState<VectorDoc | null>(null);
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [tool, setTool] = useState<Tool>('select');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(null);
  const [drag, setDrag] = useState<Drag>(null);
  const [, bumpHistory] = useState(0);

  const svgRef = useRef<SVGSVGElement>(null);
  const past = useRef<VectorDoc[]>([]);
  const future = useRef<VectorDoc[]>([]);
  const beforeDrag = useRef<VectorDoc | null>(null);
  const readyRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  const latestRef = useRef<{
    file: WorkspaceFile<VectorDoc> | null;
    doc: VectorDoc | null;
    title: string;
  }>({ file: null, doc: null, title: '' });

  useEffect(() => {
    if (!id) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    getFile<VectorDoc>(id).then((f) => {
      if (cancelled) return;
      if (!f || f.app !== 'vector') {
        setNotFound(true);
        setLoading(false);
        return;
      }
      setFile(f);
      setDoc(f.data);
      setTitle(f.name);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Autosave.
  useEffect(() => {
    if (!file || !doc) return;
    if (readyRef.current !== file.id) {
      readyRef.current = file.id;
      return;
    }
    setSaveState('dirty');
    dirtyRef.current = true;
    const timer = window.setTimeout(async () => {
      setSaveState('saving');
      await putFile({
        ...file,
        name: title.trim() || 'Grafik',
        data: doc,
        meta: { shapes: doc.shapes.length, excerpt: vectorExcerpt(doc) },
      });
      dirtyRef.current = false;
      setSaveState('saved');
    }, 600);
    return () => window.clearTimeout(timer);
  }, [doc, title, file]);

  useEffect(() => {
    latestRef.current = { file, doc, title };
  }, [file, doc, title]);

  useEffect(() => {
    const flush = () => {
      const latest = latestRef.current;
      if (!dirtyRef.current || !latest.file || !latest.doc) return;
      if (readyRef.current !== latest.file.id) return;
      dirtyRef.current = false;
      void putFile({
        ...latest.file,
        name: latest.title.trim() || 'Grafik',
        data: latest.doc,
        meta: { shapes: latest.doc.shapes.length, excerpt: vectorExcerpt(latest.doc) },
      });
    };
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA'].includes(target.tagName)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedId) {
          e.preventDefault();
          removeSelected();
        }
      } else if (e.key === 'Escape') {
        setSelectedId(null);
        setTool('select');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const record = (snapshot: VectorDoc) => {
    past.current.push(snapshot);
    if (past.current.length > 60) past.current.shift();
    future.current = [];
    bumpHistory((n) => n + 1);
  };

  const commit = (next: VectorDoc) => {
    if (doc) record(doc);
    setDoc(next);
  };

  const undo = () => {
    const previous = past.current.pop();
    if (!previous || !doc) return;
    future.current.push(doc);
    setDoc(previous);
    setSelectedId(null);
    bumpHistory((n) => n + 1);
  };

  const redo = () => {
    const next = future.current.pop();
    if (!next || !doc) return;
    past.current.push(doc);
    setDoc(next);
    bumpHistory((n) => n + 1);
  };

  const selected = doc?.shapes.find((s) => s.id === selectedId) ?? null;

  const updateShape = (shapeId: string, patch: Partial<VectorShape>, withHistory = false) => {
    if (!doc) return;
    if (withHistory) record(doc);
    setDoc({
      ...doc,
      shapes: doc.shapes.map((shape) =>
        shape.id === shapeId ? ({ ...shape, ...patch } as VectorShape) : shape,
      ),
    });
  };

  const removeSelected = () => {
    if (!doc || !selectedId) return;
    commit({ ...doc, shapes: doc.shapes.filter((s) => s.id !== selectedId) });
    setSelectedId(null);
  };

  const duplicateSelected = () => {
    if (!doc || !selected) return;
    const copy = { ...selected, id: uid('v_') } as VectorShape;
    if ('x' in copy) copy.x += 24;
    if ('y' in copy) copy.y += 24;
    commit({ ...doc, shapes: [...doc.shapes, copy] });
    setSelectedId(copy.id);
  };

  const toPoint = (e: React.PointerEvent<SVGSVGElement>): Point => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const point = svg.createSVGPoint();
    point.x = e.clientX;
    point.y = e.clientY;
    const matrix = svg.getScreenCTM();
    const result = matrix ? point.matrixTransform(matrix.inverse()) : point;
    return { x: result.x, y: result.y };
  };

  const addText = (p: Point) => {
    if (!doc) return;
    const shape: VectorShape = {
      id: uid('v_'),
      kind: 'text',
      x: p.x,
      y: p.y,
      text: 'Text',
      fontSize: 48,
      fontFamily: 'Space Grotesk',
      fill: '#ededed',
    };
    commit({ ...doc, shapes: [...doc.shapes, shape] });
    setSelectedId(shape.id);
    setTool('select');
  };

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!doc || e.button !== 0) return;
    const point = toPoint(e);
    const shapeId = (e.target as Element).closest('[data-shape-id]')?.getAttribute('data-shape-id');

    if (tool === 'select') {
      if (shapeId) {
        const shape = doc.shapes.find((s) => s.id === shapeId);
        if (!shape) return;
        setSelectedId(shapeId);
        beforeDrag.current = doc;
        setDrag({ id: shapeId, start: point, origin: shape, moved: false });
        e.currentTarget.setPointerCapture(e.pointerId);
      } else {
        setSelectedId(null);
      }
      return;
    }

    if (tool === 'text') {
      addText(point);
      return;
    }

    setDraft({ kind: tool, start: point, current: point });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!doc) return;
    const point = toPoint(e);

    if (drag) {
      const dx = point.x - drag.start.x;
      const dy = point.y - drag.start.y;
      if (!drag.moved && Math.hypot(dx, dy) < 2) return;
      setDrag({ ...drag, moved: true });
      setDoc((current) => {
        if (!current) return current;
        return {
          ...current,
          shapes: current.shapes.map((shape) => {
            if (shape.id !== drag.id) return shape;
            const origin = drag.origin;
            if (origin.kind === 'line') {
              return {
                ...origin,
                x1: origin.x1 + dx,
                y1: origin.y1 + dy,
                x2: origin.x2 + dx,
                y2: origin.y2 + dy,
              };
            }
            return { ...origin, x: origin.x + dx, y: origin.y + dy };
          }),
        };
      });
      return;
    }

    if (draft) setDraft({ ...draft, current: point });
  };

  const onPointerUp = () => {
    if (drag) {
      if (drag.moved && beforeDrag.current) record(beforeDrag.current);
      beforeDrag.current = null;
      setDrag(null);
      return;
    }

    if (!draft || !doc) return;
    const { start, current, kind } = draft;
    setDraft(null);

    if (kind === 'line') {
      if (Math.hypot(current.x - start.x, current.y - start.y) < 3) return;
      const shape: VectorShape = {
        id: uid('v_'),
        kind: 'line',
        x1: start.x,
        y1: start.y,
        x2: current.x,
        y2: current.y,
        stroke: '#35D6C4',
        strokeWidth: 3,
      };
      commit({ ...doc, shapes: [...doc.shapes, shape] });
      setSelectedId(shape.id);
      setTool('select');
      return;
    }

    const x = Math.min(start.x, current.x);
    const y = Math.min(start.y, current.y);
    const w = Math.abs(current.x - start.x);
    const h = Math.abs(current.y - start.y);
    if (w < 3 || h < 3) return;

    const shape: VectorShape =
      kind === 'rect'
        ? {
            id: uid('v_'),
            kind: 'rect',
            x,
            y,
            w,
            h,
            radius: 12,
            fill: '#153f3b',
            stroke: '#35D6C4',
            strokeWidth: 2,
          }
        : {
            id: uid('v_'),
            kind: 'ellipse',
            x,
            y,
            w,
            h,
            fill: '#153f3b',
            stroke: '#35D6C4',
            strokeWidth: 2,
          };

    commit({ ...doc, shapes: [...doc.shapes, shape] });
    setSelectedId(shape.id);
    setTool('select');
  };

  const exportSvg = () => {
    if (!doc) return;
    download(slugify(title || 'grafik') + '.svg', vectorSvg(doc, title), 'image/svg+xml');
  };

  if (notFound) {
    return (
      <main className="vector vector-empty">
        <span className="eyebrow">Vector</span>
        <h1>{tr('Grafik nicht gefunden')}</h1>
        <button className="btn primary" onClick={() => navigate('/?app=vector')}>
          Zu Files
        </button>
      </main>
    );
  }

  if (loading || !doc) {
    return (
      <main className="vector vector-empty" aria-busy="true">
        <span className="eyebrow">Vector</span>
        <div className="page-loading-dots" aria-hidden>
          <i />
          <i />
          <i />
        </div>
      </main>
    );
  }

  const statusLabel =
    saveState === 'saved' ? 'gespeichert' : saveState === 'saving' ? 'speichert …' : 'ungespeichert';

  const draftRect = draft && draft.kind !== 'line'
    ? {
        x: Math.min(draft.start.x, draft.current.x),
        y: Math.min(draft.start.y, draft.current.y),
        w: Math.abs(draft.current.x - draft.start.x),
        h: Math.abs(draft.current.y - draft.start.y),
      }
    : null;

  return (
    <div className="vector">
      <div className="doc-bar vector-bar">
        <button className="doc-back" onClick={() => navigate('/?app=vector')} title={tr('Files · Dateien')}>
          <ArrowLeft size={16} />
        </button>
        <div className="doc-title">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Grafik"
            aria-label="Grafikname"
          />
        </div>
        <span className={`save-dot ${saveState === 'saving' ? 'saving' : ''}`} />
        <span className="vector-status mono">{statusLabel}</span>
        <span style={{ marginLeft: 'auto' }} />
        <button className="btn ghost sm" onClick={undo} disabled={past.current.length === 0} title="Undo">
          <Undo2 size={13} />
        </button>
        <button className="btn ghost sm" onClick={redo} disabled={future.current.length === 0} title="Redo">
          <Redo2 size={13} />
        </button>
        <button className="btn primary sm" onClick={exportSvg}>
          <Download size={13} /> SVG
        </button>
      </div>

      <div className="vector-body">
        <div className="vector-tools">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              className={`vector-tool ${tool === t.id ? 'active' : ''}`}
              onClick={() => setTool(t.id)}
              title={t.label}
              aria-label={t.label}
            >
              {t.icon}
            </button>
          ))}
          <span className="vector-tools-sep" />
          <button
            className="vector-tool"
            onClick={duplicateSelected}
            disabled={!selected}
            title={tr('Duplizieren')}
            aria-label={tr('Duplizieren')}
          >
            <Copy />
          </button>
          <button
            className="vector-tool danger"
            onClick={removeSelected}
            disabled={!selected}
            title={tr('Löschen')}
            aria-label={tr('Löschen')}
          >
            <Trash2 />
          </button>
        </div>

        <div className="vector-stage">
          <svg
            ref={svgRef}
            className="vector-svg"
            viewBox={`0 0 ${doc.width} ${doc.height}`}
            preserveAspectRatio="xMidYMid meet"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            style={{ cursor: tool === 'select' ? 'default' : 'crosshair' }}
          >
            <rect width={doc.width} height={doc.height} fill={doc.background} />

            {doc.shapes.map((shape) => {
              if (shape.kind === 'rect') {
                return (
                  <rect
                    key={shape.id}
                    data-shape-id={shape.id}
                    x={shape.x}
                    y={shape.y}
                    width={shape.w}
                    height={shape.h}
                    rx={shape.radius}
                    fill={shape.fill}
                    stroke={shape.stroke}
                    strokeWidth={shape.strokeWidth}
                  />
                );
              }
              if (shape.kind === 'ellipse') {
                return (
                  <ellipse
                    key={shape.id}
                    data-shape-id={shape.id}
                    cx={shape.x + shape.w / 2}
                    cy={shape.y + shape.h / 2}
                    rx={shape.w / 2}
                    ry={shape.h / 2}
                    fill={shape.fill}
                    stroke={shape.stroke}
                    strokeWidth={shape.strokeWidth}
                  />
                );
              }
              if (shape.kind === 'line') {
                return (
                  <line
                    key={shape.id}
                    data-shape-id={shape.id}
                    x1={shape.x1}
                    y1={shape.y1}
                    x2={shape.x2}
                    y2={shape.y2}
                    stroke={shape.stroke}
                    strokeWidth={shape.strokeWidth}
                    strokeLinecap="round"
                  />
                );
              }
              return (
                <text
                  key={shape.id}
                  data-shape-id={shape.id}
                  x={shape.x}
                  y={shape.y}
                  fill={shape.fill}
                  fontFamily={`${shape.fontFamily}, system-ui, sans-serif`}
                  fontSize={shape.fontSize}
                  dominantBaseline="hanging"
                >
                  {shape.text}
                </text>
              );
            })}

            {draftRect && draft?.kind === 'rect' && (
              <rect
                x={draftRect.x}
                y={draftRect.y}
                width={draftRect.w}
                height={draftRect.h}
                fill="rgba(53,214,196,0.12)"
                stroke="#35D6C4"
                strokeWidth={2}
                strokeDasharray="6 6"
              />
            )}
            {draftRect && draft?.kind === 'ellipse' && (
              <ellipse
                cx={draftRect.x + draftRect.w / 2}
                cy={draftRect.y + draftRect.h / 2}
                rx={draftRect.w / 2}
                ry={draftRect.h / 2}
                fill="rgba(53,214,196,0.12)"
                stroke="#35D6C4"
                strokeWidth={2}
                strokeDasharray="6 6"
              />
            )}
            {draft?.kind === 'line' && (
              <line
                x1={draft.start.x}
                y1={draft.start.y}
                x2={draft.current.x}
                y2={draft.current.y}
                stroke="#35D6C4"
                strokeWidth={2}
                strokeDasharray="6 6"
              />
            )}

            {selected && (
              <rect
                {...shapeBounds(selected)}
                fill="none"
                stroke="#35D6C4"
                strokeWidth={1.5}
                strokeDasharray="5 5"
                pointerEvents="none"
              />
            )}
          </svg>
        </div>

        <aside className="vector-panel">
          <div className="vector-panel-head mono">
            {selected ? `${selected.kind}` : 'Grafik'}
          </div>

          {!selected && (
            <div className="vector-hint">
              {tr('Objekt wählen oder ein Werkzeug benutzen. Alles bleibt lokal im Workspace.')}
            </div>
          )}

          {selected && (
            <>
              <div className="vector-grid2">
                {'x' in selected && (
                  <Field
                    label="X"
                    value={selected.x}
                    onChange={(v) => updateShape(selected.id, { x: v } as Partial<VectorShape>, true)}
                  />
                )}
                {'y' in selected && (
                  <Field
                    label="Y"
                    value={selected.y}
                    onChange={(v) => updateShape(selected.id, { y: v } as Partial<VectorShape>, true)}
                  />
                )}
                {(selected.kind === 'rect' || selected.kind === 'ellipse') && (
                  <>
                    <Field
                      label="B"
                      value={selected.w}
                      onChange={(v) => updateShape(selected.id, { w: v } as Partial<VectorShape>, true)}
                    />
                    <Field
                      label="H"
                      value={selected.h}
                      onChange={(v) => updateShape(selected.id, { h: v } as Partial<VectorShape>, true)}
                    />
                  </>
                )}
                {selected.kind === 'line' && (
                  <>
                    <Field
                      label="X2"
                      value={selected.x2}
                      onChange={(v) => updateShape(selected.id, { x2: v } as Partial<VectorShape>, true)}
                    />
                    <Field
                      label="Y2"
                      value={selected.y2}
                      onChange={(v) => updateShape(selected.id, { y2: v } as Partial<VectorShape>, true)}
                    />
                  </>
                )}
              </div>

              {selected.kind === 'text' && (
                <>
                  <label className="vector-field">
                    <span>{tr('Text')}</span>
                    <textarea
                      value={selected.text}
                      onChange={(e) =>
                        updateShape(selected.id, { text: e.target.value } as Partial<VectorShape>)
                      }
                    />
                  </label>
                  <Field
                    label={tr('Größe')}
                    value={selected.fontSize}
                    onChange={(v) =>
                      updateShape(selected.id, { fontSize: Math.max(6, v) } as Partial<VectorShape>, true)
                    }
                  />
                </>
              )}

              {selected.kind !== 'line' && (
                <ColorField
                  label={tr(selected.kind === 'text' ? 'Farbe' : 'Füllung')}
                  value={selected.fill}
                  onChange={(v) => updateShape(selected.id, { fill: v } as Partial<VectorShape>, true)}
                />
              )}
              {selected.kind !== 'text' && (
                <>
                  <ColorField
                    label={tr('Kontur')}
                    value={selected.stroke === 'none' ? '#000000' : selected.stroke}
                    onChange={(v) => updateShape(selected.id, { stroke: v } as Partial<VectorShape>, true)}
                  />
                  <Field
                    label="Kontur-B"
                    value={selected.strokeWidth}
                    onChange={(v) =>
                      updateShape(selected.id, { strokeWidth: Math.max(0, v) } as Partial<VectorShape>, true)
                    }
                  />
                </>
              )}
              {selected.kind === 'rect' && (
                <Field
                  label={tr('Radius')}
                  value={selected.radius}
                  onChange={(v) =>
                    updateShape(selected.id, { radius: Math.max(0, v) } as Partial<VectorShape>, true)
                  }
                />
              )}

              <div className="vector-actions">
                <button className="btn ghost sm" onClick={duplicateSelected}>
                  <Copy size={12} /> Duplizieren
                </button>
                <button
                  className="btn ghost sm"
                  onClick={() =>
                    commit({
                      ...doc,
                      shapes: [...doc.shapes.filter((s) => s.id !== selected.id), selected],
                    })
                  }
                >
                  nach vorn
                </button>
                <button
                  className="btn ghost sm"
                  onClick={() =>
                    commit({
                      ...doc,
                      shapes: [selected, ...doc.shapes.filter((s) => s.id !== selected.id)],
                    })
                  }
                >
                  nach hinten
                </button>
                <button className="btn ghost sm danger" onClick={removeSelected}>
                  <Trash2 size={12} /> Löschen
                </button>
              </div>
            </>
          )}

          <div className="vector-panel-head mono" style={{ marginTop: 6 }}>
            {tr('Fläche')}
          </div>
          <ColorField
            label={tr('Hintergrund')}
            value={doc.background}
            onChange={(v) => commit({ ...doc, background: v })}
          />
          <div className="vector-meta mono">
            {doc.width} × {doc.height} · {vectorExcerpt(doc)}
          </div>
        </aside>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="vector-field inline">
      <span>{label}</span>
      <input
        type="number"
        value={Number(value.toFixed(2))}
        onChange={(e) => {
          const next = Number(e.target.value);
          if (Number.isFinite(next)) onChange(next);
        }}
      />
    </label>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="vector-field inline">
      <span>{label}</span>
      <span className="vector-color">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
        <span className="mono">{value}</span>
      </span>
    </label>
  );
}
