import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { mergeAttributes, Node } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type ReactNodeViewProps,
} from '@tiptap/react';
import {
  Circle,
  Diamond,
  GripVertical,
  Minus,
  PenLine,
  Square,
  StickyNote,
  Trash2,
  Triangle,
  X,
} from 'lucide-react';
import { shapePath, strokeOutline, strokeWidths } from './geometry';
import { LineHead } from './LineHead';
import { WidgetView } from './WidgetView';
import { createWidget, widgetMeta } from './widgets';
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
  WidgetKind,
} from './types';

const DEFAULT_HEIGHT = 320;
const MIN_WIDTH = 40;
const MIN_HEIGHT = 30;

let canvasElementSeq = 0;
const elementId = () => `ce_${Date.now().toString(36)}_${(canvasElementSeq++).toString(36)}`;

type Palette = {
  background: string;
  surface: string;
  ink: string;
  accent: string;
  muted: string;
};

const FALLBACK_PALETTE: Palette = {
  background: '#ffffff',
  surface: '#ffffff',
  ink: '#171717',
  accent: '#f5b23d',
  muted: '#777777',
};

function paletteOf(element: HTMLElement | null): Palette {
  if (!element) return FALLBACK_PALETTE;
  const style = getComputedStyle(element);
  const read = (name: string, fallback: string) =>
    style.getPropertyValue(name).trim() || fallback;
  return {
    background: read('--doc-bg', FALLBACK_PALETTE.background),
    surface: read('--doc-surface', FALLBACK_PALETTE.surface),
    ink: read('--doc-ink', FALLBACK_PALETTE.ink),
    accent: read('--doc-accent', FALLBACK_PALETTE.accent),
    muted: read('--doc-muted', FALLBACK_PALETTE.muted),
  };
}

function nextPosition(count: number) {
  const offset = 24 + (count % 6) * 18;
  return { x: offset, y: offset };
}

function createNote(count: number, palette: Palette): NoteElement {
  const position = nextPosition(count);
  return {
    id: elementId(),
    type: 'note',
    x: position.x,
    y: position.y,
    w: 232,
    h: 132,
    text: '',
    fontSize: 15,
    fontFamily: 'Inter',
    color: palette.ink,
    fill: palette.surface,
    radius: 9,
    padding: 12,
    align: 'left',
    bold: false,
    italic: false,
    border: true,
  };
}

function createShape(count: number, palette: Palette, shape: ShapeKind): ShapeElement {
  const position = nextPosition(count);
  return {
    id: elementId(),
    type: 'shape',
    x: position.x,
    y: position.y,
    w: 176,
    h: 116,
    shape,
    fill: palette.surface,
    stroke: palette.accent,
    strokeWidth: 1.5,
    dashed: false,
    radius: shape === 'rect' ? 10 : 0,
    sides: 5,
  };
}

function createLine(count: number, palette: Palette): LineElement {
  const position = nextPosition(count);
  return {
    id: elementId(),
    type: 'line',
    x: position.x,
    y: position.y,
    w: 190,
    h: 82,
    color: palette.accent,
    width: 2,
    dashed: false,
    startArrow: false,
    endArrow: true,
    curve: 0,
  };
}

const SHAPE_KINDS: ShapeKind[] = [
  'rect',
  'ellipse',
  'triangle',
  'diamond',
  'star',
  'ngon',
];

/** Every element the Canvas insert menu offers can start a text canvas too. */
export type CanvasBlockKind =
  | 'note'
  | 'table'
  | 'code'
  | 'image'
  | 'line'
  | ShapeKind
  | WidgetKind;

const IMAGE_MAX_W = 320;
const IMAGE_MAX_H = 220;

/** Build the first element of a freshly inserted text canvas area. */
export function createCanvasBlockElement(
  kind: CanvasBlockKind,
  palette: Palette,
  image?: { src: string; width: number; height: number },
): { element: DocElement; height: number } {
  let element: DocElement;
  if (kind === 'note') {
    element = createNote(0, palette);
  } else if (kind === 'line') {
    element = createLine(0, palette);
  } else if (kind === 'table') {
    const table: TableElement = {
      id: elementId(),
      type: 'table',
      x: 24,
      y: 24,
      w: 380,
      h: 150,
      rows: [
        ['Spalte', 'Spalte', 'Spalte'],
        ['', '', ''],
        ['', '', ''],
      ],
      header: true,
      fontSize: 13,
      color: palette.ink,
      fill: palette.background,
      stroke: palette.ink,
      radius: 8,
    };
    element = table;
  } else if (kind === 'code') {
    const code: CodeElement = {
      id: elementId(),
      type: 'code',
      x: 24,
      y: 24,
      w: 400,
      h: 180,
      code: '// Doc · Code\nexport function idee() {\n  return "Platz für Gedanken";\n}',
      language: 'typescript',
      fontSize: 12.5,
      fill: palette.surface,
      color: palette.ink,
      radius: 10,
    };
    element = code;
  } else if (kind === 'image') {
    const ratio = image && image.width > 0 ? image.height / image.width : 0.66;
    let width = image ? Math.min(IMAGE_MAX_W, image.width) : 280;
    let height = width * ratio;
    if (height > IMAGE_MAX_H) {
      height = IMAGE_MAX_H;
      width = height / ratio;
    }
    const imageEl: ImageElement = {
      id: elementId(),
      type: 'image',
      x: 24,
      y: 24,
      w: Math.max(40, Math.round(width)),
      h: Math.max(30, Math.round(height)),
      src: image?.src ?? '',
      radius: 8,
    };
    element = imageEl;
  } else if (SHAPE_KINDS.includes(kind as ShapeKind)) {
    element = createShape(0, palette, kind as ShapeKind);
  } else {
    const meta = widgetMeta(kind as WidgetKind);
    element = createWidget(
      kind as WidgetKind,
      { x: 24 + meta.w / 2, y: 24 + meta.h / 2 },
      palette,
    );
  }
  return { element, height: Math.max(DEFAULT_HEIGHT, Math.round(element.y + element.h + 48)) };
}

type Gesture =
  | {
      mode: 'move';
      id: string;
      startX: number;
      startY: number;
      x: number;
      y: number;
    }
  | {
      mode: 'resize';
      id: string;
      startX: number;
      startY: number;
      x: number;
      y: number;
      w: number;
      h: number;
    };

type Draw = { points: [number, number][] };

export function CanvasBlockView({
  node,
  updateAttributes,
  deleteNode,
  selected: nodeSelected,
}: ReactNodeViewProps) {
  const elements = (node.attrs.elements ?? []) as DocElement[];
  const elementsRef = useRef(elements);
  elementsRef.current = elements;
  const height = Math.max(180, Number(node.attrs.height) || DEFAULT_HEIGHT);

  const surfaceRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const drawRef = useRef<Draw | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [tool, setTool] = useState<'select' | 'pen'>('select');
  const [draft, setDraft] = useState<[number, number][] | null>(null);

  const commit = (next: DocElement[]) => {
    elementsRef.current = next;
    updateAttributes({ elements: next });
  };

  const updateElement = (id: string, patch: Record<string, unknown>) => {
    commit(
      elementsRef.current.map((element) =>
        element.id === id ? ({ ...element, ...patch } as DocElement) : element,
      ),
    );
  };

  const addElement = (element: DocElement) => {
    commit([...elementsRef.current, element]);
    setSelectedId(element.id);
  };

  const addNote = () => {
    const note = createNote(elementsRef.current.length, paletteOf(surfaceRef.current));
    addElement(note);
    setFocusId(note.id);
  };

  const addShape = (shape: ShapeKind) => {
    addElement(createShape(elementsRef.current.length, paletteOf(surfaceRef.current), shape));
  };

  const addLine = () => {
    addElement(createLine(elementsRef.current.length, paletteOf(surfaceRef.current)));
  };

  const removeSelected = () => {
    if (!selectedId) return;
    commit(elementsRef.current.filter((element) => element.id !== selectedId));
    setSelectedId(null);
  };

  const localPoint = (event: ReactPointerEvent<HTMLElement>): [number, number] => {
    const surface = surfaceRef.current;
    if (!surface) return [0, 0];
    const rect = surface.getBoundingClientRect();
    return [
      Math.max(0, Math.min(rect.width, event.clientX - rect.left)),
      Math.max(0, Math.min(rect.height, event.clientY - rect.top)),
    ];
  };

  const startMove = (event: ReactPointerEvent<HTMLElement>, element: DocElement) => {
    if (tool === 'pen') return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    gestureRef.current = {
      mode: 'move',
      id: element.id,
      startX: event.clientX,
      startY: event.clientY,
      x: element.x,
      y: element.y,
    };
    setSelectedId(element.id);
  };

  const startResize = (event: ReactPointerEvent<HTMLElement>, element: DocElement) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    gestureRef.current = {
      mode: 'resize',
      id: element.id,
      startX: event.clientX,
      startY: event.clientY,
      x: element.x,
      y: element.y,
      w: element.w,
      h: element.h,
    };
    setSelectedId(element.id);
  };

  const moveGesture = (event: ReactPointerEvent<HTMLElement>) => {
    const gesture = gestureRef.current;
    if (!gesture) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (gesture.mode === 'move') {
      updateElement(gesture.id, { x: gesture.x + dx, y: gesture.y + dy });
    } else {
      updateElement(gesture.id, {
        w: Math.max(MIN_WIDTH, gesture.w + dx),
        h: Math.max(MIN_HEIGHT, gesture.h + dy),
      });
    }
  };

  const endGesture = (event: ReactPointerEvent<HTMLElement>) => {
    gestureRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const startDraw = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (tool !== 'pen') {
      if (event.target === event.currentTarget) setSelectedId(null);
      return;
    }
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = localPoint(event);
    drawRef.current = { points: [point] };
    setDraft([point]);
  };

  const moveDraw = (event: ReactPointerEvent<HTMLDivElement>) => {
    const draw = drawRef.current;
    if (!draw) return;
    const point = localPoint(event);
    const last = draw.points[draw.points.length - 1];
    if (Math.hypot(point[0] - last[0], point[1] - last[1]) < 1.5) return;
    draw.points = [...draw.points, point];
    setDraft([...draw.points]);
  };

  const finishDraw = (event: ReactPointerEvent<HTMLDivElement>) => {
    const draw = drawRef.current;
    if (!draw) return;
    drawRef.current = null;
    setDraft(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (draw.points.length < 2) {
      setTool('select');
      return;
    }
    const xs = draw.points.map(([x]) => x);
    const ys = draw.points.map(([, y]) => y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const maxX = Math.max(...xs);
    const maxY = Math.max(...ys);
    const palette = paletteOf(surfaceRef.current);
    const stroke: StrokeElement = {
      id: elementId(),
      type: 'stroke',
      x: minX,
      y: minY,
      w: Math.max(1, maxX - minX),
      h: Math.max(1, maxY - minY),
      points: draw.points.map(([x, y]) => [x - minX, y - minY]),
      color: palette.accent,
      size: 2.5,
      mode: 'pen',
      alpha: 1,
    };
    addElement(stroke);
    setTool('select');
  };

  const draftPath =
    draft && draft.length > 1
      ? `M ${draft.map(([x, y]) => `${x} ${y}`).join(' L ')}`
      : '';

  const resizeHandle = (element: DocElement) => (
    <span
      className="canvas-block-resize"
      onPointerDown={(event) => startResize(event, element)}
      onPointerMove={moveGesture}
      onPointerUp={endGesture}
      onPointerCancel={endGesture}
    />
  );

  return (
    <NodeViewWrapper
      className={`canvas-block${nodeSelected ? ' is-node-selected' : ''}`}
      contentEditable={false}
    >
      <div className="canvas-block-bar">
        <span className="canvas-block-label mono">
          <PenLine size={11} /> Canvas
        </span>
        <span className="canvas-block-sep" />
        <button
          type="button"
          className="canvas-block-tool"
          onClick={addNote}
          title="Notiz hinzufügen"
        >
          <StickyNote size={12} />
          <span>Notiz</span>
        </button>
        <button
          type="button"
          className="canvas-block-tool"
          onClick={() => addShape('rect')}
          title="Rechteck hinzufügen"
        >
          <Square size={12} />
        </button>
        <button
          type="button"
          className="canvas-block-tool"
          onClick={() => addShape('ellipse')}
          title="Ellipse hinzufügen"
        >
          <Circle size={12} />
        </button>
        <button
          type="button"
          className="canvas-block-tool"
          onClick={() => addShape('triangle')}
          title="Dreieck hinzufügen"
        >
          <Triangle size={12} />
        </button>
        <button
          type="button"
          className="canvas-block-tool"
          onClick={() => addShape('diamond')}
          title="Raute hinzufügen"
        >
          <Diamond size={12} />
        </button>
        <button
          type="button"
          className="canvas-block-tool"
          onClick={addLine}
          title="Linie hinzufügen"
        >
          <Minus size={12} />
        </button>
        <button
          type="button"
          className={`canvas-block-tool${tool === 'pen' ? ' active' : ''}`}
          onClick={() => {
            setTool((current) => (current === 'pen' ? 'select' : 'pen'));
            setSelectedId(null);
          }}
          title="Freihand zeichnen"
          aria-pressed={tool === 'pen'}
        >
          <PenLine size={12} />
        </button>
        <span className="spacer" />
        <button
          type="button"
          className="canvas-block-tool danger"
          onClick={removeSelected}
          disabled={!selectedId}
          title="Ausgewähltes Element löschen"
        >
          <Trash2 size={12} />
        </button>
        <button
          type="button"
          className="canvas-block-tool"
          onClick={() => deleteNode()}
          title="Canvas-Fläche löschen"
        >
          <X size={12} />
        </button>
      </div>

      <div
        ref={surfaceRef}
        className={`canvas-block-surface${tool === 'pen' ? ' inking' : ''}`}
        style={{ height }}
        onPointerDown={startDraw}
        onPointerMove={moveDraw}
        onPointerUp={finishDraw}
        onPointerCancel={finishDraw}
      >
        {elements.map((element) => {
          if (element.type === 'note') {
            return (
              <div
                key={element.id}
                className={`canvas-block-el canvas-block-note${
                  selectedId === element.id ? ' is-selected' : ''
                }`}
                style={{
                  left: element.x,
                  top: element.y,
                  width: element.w,
                  height: element.h,
                  background: element.fill,
                  borderRadius: element.radius,
                  color: element.color,
                  boxShadow: element.border
                    ? 'inset 0 0 0 1px color-mix(in srgb, currentColor 16%, transparent)'
                    : 'none',
                }}
                onPointerDown={(event) => startMove(event, element)}
                onPointerMove={moveGesture}
                onPointerUp={endGesture}
                onPointerCancel={endGesture}
              >
                <span
                  className="canvas-block-grip"
                  title="Notiz verschieben"
                  onPointerDown={(event) => startMove(event, element)}
                  onPointerMove={moveGesture}
                  onPointerUp={endGesture}
                  onPointerCancel={endGesture}
                >
                  <GripVertical size={11} />
                </span>
                <textarea
                  className="canvas-block-note-text"
                  value={element.text}
                  autoFocus={focusId === element.id}
                  placeholder="Notiz …"
                  spellCheck={false}
                  style={{
                    padding: element.padding,
                    paddingTop: element.padding + 13,
                    fontSize: element.fontSize,
                    fontFamily: element.fontFamily,
                    textAlign: element.align,
                    fontWeight: element.bold ? 700 : 400,
                    fontStyle: element.italic ? 'italic' : 'normal',
                  }}
                  onChange={(event) => updateElement(element.id, { text: event.target.value })}
                  onFocus={() => setSelectedId(element.id)}
                  onPointerDown={(event) => event.stopPropagation()}
                  onKeyDown={(event) => event.stopPropagation()}
                />
                {resizeHandle(element)}
              </div>
            );
          }

          return (
            <div
              key={element.id}
              className={`canvas-block-el${
                selectedId === element.id ? ' is-selected' : ''
              }`}
              style={{
                left: element.x,
                top: element.y,
                width: element.w,
                height: element.h,
                overflow:
                  element.type === 'image' ||
                  element.type === 'table' ||
                  element.type === 'code' ||
                  element.type === 'widget'
                    ? 'hidden'
                    : undefined,
                borderRadius:
                  element.type === 'image' || element.type === 'widget'
                    ? element.radius
                    : element.type === 'table'
                      ? (element.radius ?? 8)
                      : element.type === 'code'
                        ? (element.radius ?? 10)
                        : undefined,
              }}
              onPointerDown={(event) => {
                /* Widgets keep their own controls: selecting must not start a drag. */
                if (element.type === 'widget') {
                  event.stopPropagation();
                  setSelectedId(element.id);
                  return;
                }
                startMove(event, element);
              }}
              onPointerMove={moveGesture}
              onPointerUp={endGesture}
              onPointerCancel={endGesture}
            >
              {element.type === 'shape' && (
                <svg
                  viewBox={`0 0 ${Math.max(1, element.w)} ${Math.max(1, element.h)}`}
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    d={shapePath(
                      element.shape,
                      element.w,
                      element.h,
                      element.radius,
                      element.sides,
                      element.starRatio,
                    )}
                    fill={element.fill}
                    stroke={element.stroke}
                    strokeWidth={element.strokeWidth}
                    strokeDasharray={element.dashed ? '7 6' : undefined}
                    strokeLinejoin="round"
                  />
                </svg>
              )}
              {element.type === 'line' && (
                <svg
                  viewBox={`0 0 ${Math.max(1, element.w)} ${Math.max(1, element.h)}`}
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <line
                    x1="0"
                    y1="0"
                    x2={element.w}
                    y2={element.h}
                    stroke={element.color}
                    strokeWidth={element.width}
                    strokeDasharray={element.dashed ? '7 6' : undefined}
                    strokeLinecap="round"
                  />
                  {element.endArrow && (
                    <LineHead
                      x={element.w}
                      y={element.h}
                      angle={Math.atan2(element.h, element.w)}
                      width={element.width}
                      kind={element.headKind}
                      color={element.color}
                    />
                  )}
                  {element.startArrow && (
                    <LineHead
                      x={0}
                      y={0}
                      angle={Math.atan2(element.h, element.w) + Math.PI}
                      width={element.width}
                      kind={element.headKind}
                      color={element.color}
                    />
                  )}
                </svg>
              )}
              {element.type === 'stroke' && (
                <svg
                  viewBox={`0 0 ${Math.max(1, element.w)} ${Math.max(1, element.h)}`}
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    d={strokeOutline(
                      element.points,
                      strokeWidths(element.size, element.points.length, element.pressures),
                    )}
                    fill={element.color}
                    fillOpacity={element.alpha}
                  />
                </svg>
              )}
              {element.type === 'image' && (
                <img
                  className="canvas-block-image"
                  src={element.src}
                  alt=""
                  draggable={false}
                  style={{ borderRadius: element.radius }}
                />
              )}
              {element.type === 'table' && (
                <div
                  className="canvas-block-table"
                  style={{
                    background: element.fill === 'transparent' ? undefined : element.fill,
                    color: element.color,
                    fontSize: element.fontSize,
                  }}
                >
                  <table>
                    <tbody>
                      {element.rows.map((row, ri) => (
                        <tr key={ri}>
                          {row.map((cell, ci) => {
                            const Cell = element.header && ri === 0 ? 'th' : 'td';
                            return (
                              <Cell key={ci} style={{ borderColor: `${element.stroke}55` }}>
                                {cell}
                              </Cell>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {element.type === 'code' && (
                <div
                  className="canvas-block-code"
                  style={{
                    background: element.fill,
                    color: element.color,
                    fontSize: element.fontSize,
                  }}
                >
                  <div className="canvas-block-code-head">
                    {element.language?.trim() || 'Code'}
                  </div>
                  <pre>{element.code}</pre>
                </div>
              )}
              {element.type === 'widget' && (
                <div className="canvas-block-widget">
                  <WidgetView
                    el={{ ...element, x: 0, y: 0 }}
                    onPatch={(patch) => updateElement(element.id, { ...patch })}
                  />
                </div>
              )}
              {element.type !== 'stroke' && resizeHandle(element)}
            </div>
          );
        })}
        {draftPath && (
          <svg className="canvas-block-draft" aria-hidden="true">
            <path
              d={draftPath}
              fill="none"
              stroke="var(--doc-accent)"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </div>
    </NodeViewWrapper>
  );
}

export const CanvasBlock = Node.create({
  name: 'canvasBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  isolating: true,

  addAttributes() {
    return {
      elements: {
        default: [],
        parseHTML: (element) => {
          try {
            const parsed = JSON.parse(element.getAttribute('data-elements') ?? '[]');
            return Array.isArray(parsed) ? parsed : [];
          } catch {
            return [];
          }
        },
        renderHTML: (attributes) => ({
          'data-elements': JSON.stringify(attributes.elements ?? []),
        }),
      },
      height: {
        default: DEFAULT_HEIGHT,
        parseHTML: (element) => Number(element.getAttribute('data-height')) || DEFAULT_HEIGHT,
        renderHTML: (attributes) => ({
          'data-height': attributes.height ?? DEFAULT_HEIGHT,
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="canvas-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'canvas-block',
        class: 'canvas-block-export',
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CanvasBlockView);
  },
});
