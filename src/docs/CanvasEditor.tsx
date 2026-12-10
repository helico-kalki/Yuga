import { memo, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Clapperboard,
  Copy,
  Eraser,
  Flashlight,
  GripVertical,
  Highlighter,
  Maximize,
  MousePointer2,
  PenTool,
  Play,
  Plus,
  Ruler,
  Spline,
  Square,
  StickyNote,
  Table2,
  Trash2,
  Type,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useUiText } from '../lib/i18n';
import { paletteById } from '../lib/palettes';
import { clamp, copyText, uid } from '../lib/utils';
import { Inspector } from './Inspector';
import { InsertMenu } from './InsertMenu';
import { ScenePresenter } from './ScenePresenter';
import { WidgetView } from './WidgetView';
import { MediaSourceDialog } from './MediaSourceDialog';
import { createWidget } from './widgets';
import { CANVAS_GRID, SCENE_GRID, sceneFromViewport } from './scenes';
import { addTableColumn, addTableRow } from './tableOps';
import { useDocStore, type Tool } from './store';
import { isTextual } from './types';
import type {
  CanvasScene,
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
import {
  connectionGeometry,
  elementBounds,
  lineArrowDirections,
  lineGeometry,
  shapePath,
  strokeOutline,
  strokePath,
  strokeWidths,
  vectorPointRadius,
} from './geometry';
import { LineHead } from './LineHead';

type Point = { x: number; y: number };
type Rect = { x: number; y: number; w: number; h: number };
type SnapGuide = {
  x?: { at: number; from: number; to: number };
  y?: { at: number; from: number; to: number };
};

const SNAP_PX = 6;

/** A finished stroke only re-renders when its element changes, so a long
 *  drawing does not rebuild every outline on each pointer move. */
const InkStroke = memo(function InkStroke({ element }: { element: StrokeElement }) {
  const points = element.points.map(
    ([x, y]) => [x + element.x, y + element.y] as [number, number],
  );
  return (
    <path
      d={strokeOutline(points, strokeWidths(element.size, points.length, element.pressures))}
      fill={element.color}
      fillOpacity={element.alpha}
      style={{ pointerEvents: 'none' }}
    />
  );
});

const RULER_STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];

/** Ticks of a canvas ruler in stage pixels, with document values. */
const rulerTicks = (offset: number, zoom: number, length: number) => {
  const step = RULER_STEPS.find((value) => value * zoom >= 54) ?? 20000;
  const minor = step / 5;
  const unit = minor * zoom >= 5 ? minor : step;
  const start = Math.floor(-offset / zoom / unit);
  const count = Math.ceil(length / (unit * zoom)) + 2;
  const ticks: { px: number; value: number; major: boolean }[] = [];
  for (let index = 0; index < count; index += 1) {
    const value = (start + index) * unit;
    const px = value * zoom + offset;
    if (px < -1 || px > length + 1) continue;
    ticks.push({
      px,
      value: Math.round(value * 100) / 100,
      major: Math.abs(value / step - Math.round(value / step)) < 1e-6,
    });
  }
  return ticks;
};

const snapGuideFor = (
  target: { at: number; from: number; to: number },
  axis: 'x' | 'y',
): SnapGuide =>
  axis === 'x'
    ? { x: { at: target.at, from: target.from, to: target.to } }
    : { y: { at: target.at, from: target.from, to: target.to } };

/** Nearest scene edge/center for one axis, with a guide spanning that scene. */
const snapAxis = (
  current: number,
  size: number,
  scenes: CanvasScene[],
  axis: 'x' | 'y',
  threshold: number,
) => {
  let best:
    | { value: number; at: number; from: number; to: number; distance: number }
    | null = null;
  for (const scene of scenes) {
    const start = axis === 'x' ? scene.x : scene.y;
    const length = axis === 'x' ? scene.w : scene.h;
    const crossStart = axis === 'x' ? scene.y : scene.x;
    const crossLength = axis === 'x' ? scene.h : scene.w;
    for (const at of [start, start + length / 2, start + length]) {
      for (const offset of [0, size / 2, size]) {
        const value = at - offset;
        const distance = Math.abs(value - current);
        if (distance <= threshold && (!best || distance < best.distance)) {
          best = {
            value,
            at,
            from: crossStart - 24,
            to: crossStart + crossLength + 24,
            distance,
          };
        }
      }
    }
  }
  return best;
};

/** Snap a whole box to the canvas grid, then override with scene magnets. */
const snapBoxPosition = (box: Rect, scenes: CanvasScene[], zoom: number) => {
  const threshold = SNAP_PX / Math.max(0.01, zoom);
  const x = snapAxis(box.x, box.w, scenes, 'x', threshold);
  const y = snapAxis(box.y, box.h, scenes, 'y', threshold);
  const guide: SnapGuide = {};
  if (x) guide.x = { at: x.at, from: x.from, to: x.to };
  if (y) guide.y = { at: y.at, from: y.from, to: y.to };
  return {
    x: x?.value ?? Math.round(box.x / CANVAS_GRID) * CANVAS_GRID,
    y: y?.value ?? Math.round(box.y / CANVAS_GRID) * CANVAS_GRID,
    guide: guide.x || guide.y ? guide : null,
  };
};

/** Snap one resized edge to the canvas grid or a scene magnet. */
const snapEdge = (
  value: number,
  scenes: CanvasScene[],
  axis: 'x' | 'y',
  zoom: number,
) => {
  const target = snapAxis(value, 0, scenes, axis, SNAP_PX / Math.max(0.01, zoom));
  if (target) return { value: target.at, guide: snapGuideFor(target, axis) };
  return {
    value: Math.round(value / CANVAS_GRID) * CANVAS_GRID,
    guide: null as SnapGuide | null,
  };
};

const selectionBounds = (elements: DocElement[]): Rect => {
  if (!elements.length) return { x: 0, y: 0, w: 0, h: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of elements) {
    const b = elementBounds(el);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
};

const pointInPolygon = (point: Point, polygon: Point[]) => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
};

const segmentsCross = (a: Point, b: Point, c: Point, d: Point) => {
  const cross = (o: Point, p: Point, q: Point) =>
    (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return (
    ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
    ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
  );
};

/** Lasso hits an element when it touches or encloses its bounding box. */
const polygonHitsRect = (
  polygon: Point[],
  rect: { x: number; y: number; w: number; h: number },
) => {
  if (polygon.length < 3) return false;
  const corners = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.w, y: rect.y },
    { x: rect.x + rect.w, y: rect.y + rect.h },
    { x: rect.x, y: rect.y + rect.h },
  ];
  if (corners.some((corner) => pointInPolygon(corner, polygon))) return true;
  if (
    polygon.some(
      (point) =>
        point.x >= rect.x &&
        point.x <= rect.x + rect.w &&
        point.y >= rect.y &&
        point.y <= rect.y + rect.h,
    )
  ) {
    return true;
  }
  return polygon.some((point, index) => {
    const next = polygon[(index + 1) % polygon.length];
    return corners.some((corner, cornerIndex) =>
      segmentsCross(point, next, corner, corners[(cornerIndex + 1) % corners.length]),
    );
  });
};

/** Graphic-tablet pressure; mouse and touch always draw at full width. */
const penPressure = (event: { pointerType: string; pressure: number }) => {
  if (event.pointerType !== 'pen') return 1;
  return event.pressure > 0 ? event.pressure : 0.5;
};

type Gesture =
  | { kind: 'pan'; startClient: Point; startView: Point & { zoom: number } }
  | {
      kind: 'drag';
      startWorld: Point;
      positions: Map<string, Point>;
      startBounds: Rect;
      recorded: boolean;
    }
  | { kind: 'lasso'; points: Point[]; additive: boolean }
  | {
      kind: 'draw';
      points: [number, number][];
      pressures: number[];
      tool: 'pen' | 'marker';
      /* Cached so coalesced samples never measure the stage again. */
      rect: { left: number; top: number };
      view: { x: number; y: number; zoom: number };
    }
  | { kind: 'shape'; start: Point; shape: ShapeKind }
  | { kind: 'line'; start: Point; fromId: string | null }
  | { kind: 'erase'; ids: Set<string> }
  | {
      kind: 'resize';
      id: string;
      corner: string;
      start: { x: number; y: number; w: number; h: number };
      startWorld: Point;
      /* Freehand strokes need their points and pen thickness scaled too. */
      stroke?: { points: [number, number][]; size: number };
    }
  | { kind: 'endpoint'; id: string; which: 'start' | 'end'; start: LineElement }
  | { kind: 'line-bend'; id: string; start: LineElement }
  | { kind: 'line-node'; id: string; index: number; start: LineElement }
  | {
      kind: 'radius';
      id: string;
      radius: number;
      box: Rect;
      startWorld: Point;
    }
  | { kind: 'star-ratio'; id: string; start: ShapeElement }
  | { kind: 'shape-count'; id: string; start: ShapeElement; startWorld: Point }
  | {
      kind: 'scene-drag';
      id: string;
      startWorld: Point;
      start: Point;
      recorded: boolean;
    }
  | {
      kind: 'scene-resize';
      id: string;
      startWorld: Point;
      start: { x: number; y: number; w: number; h: number };
    }
  | { kind: 'laser'; points: Point[] };

const TOOLS: { id: Tool; label: string; icon: React.ReactNode; key: string }[] = [
  { id: 'select', label: 'Auswahl', icon: <MousePointer2 />, key: 'V' },
  { id: 'pen', label: 'Stift', icon: <PenTool />, key: 'P' },
  { id: 'marker', label: 'Marker', icon: <Highlighter />, key: 'M' },
  { id: 'eraser', label: 'Radierer', icon: <Eraser />, key: 'E' },
  { id: 'vector', label: 'Vektor / Linie', icon: <Spline />, key: 'G / L' },
  { id: 'text', label: 'Text', icon: <Type />, key: 'T' },
  { id: 'shape', label: 'Form', icon: <Square />, key: 'R' },
  { id: 'note', label: 'Notiz', icon: <StickyNote />, key: 'N' },
  { id: 'laser', label: 'Laserpointer', icon: <Flashlight />, key: 'K' },
];

const SHAPE_OPTIONS: { id: ShapeKind; path: string; label: string }[] = [
  { id: 'rect', path: 'M3 3h14v14H3z', label: 'Rechteck' },
  { id: 'ellipse', path: 'M10 3a7 7 0 100 14 7 7 0 000-14z', label: 'Ellipse' },
  { id: 'triangle', path: 'M10 3l7 14H3z', label: 'Dreieck' },
  { id: 'diamond', path: 'M10 2l8 8-8 8-8-8z', label: 'Raute' },
  { id: 'star', path: 'M10 2l2.5 5.2 5.5.8-4 3.9 1 5.5-5-2.6-5 2.6 1-5.5-4-3.9 5.5-.8z', label: 'Stern' },
  { id: 'ngon', path: 'M10 2l7 4.2v7.6L10 18l-7-4.2V6.2z', label: 'n-Eck' },
];

export function CanvasWorkspace({ paletteId }: { paletteId: string }) {
  const tx = useUiText();
  const doc = useDocStore((s) => s.doc)!;
  const tool = useDocStore((s) => s.tool);
  const setTool = useDocStore((s) => s.setTool);
  const style = useDocStore((s) => s.style);
  const setStyle = useDocStore((s) => s.setStyle);
  const selected = useDocStore((s) => s.selected);
  const selectedNode = useDocStore((s) => s.selectedNode);
  const selectedScene = useDocStore((s) => s.selectedScene);
  const connectingFrom = useDocStore((s) => s.connectingFrom);
  const view = doc.view;
  const p = paletteById(paletteId);

  const stageRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const clipboard = useRef<DocElement[]>([]);
  const imagePos = useRef<Point>({ x: 300, y: 300 });
  const fileInput = useRef<HTMLInputElement>(null);

  const [space, setSpace] = useState(false);
  const draftPathRef = useRef<SVGPathElement | null>(null);
  const draftPointsRef = useRef<[number, number][]>([]);
  const [draftRect, setDraftRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [draftLine, setDraftLine] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [vectorDraft, setVectorDraft] = useState<Point[] | null>(null);
  const [vectorCursor, setVectorCursor] = useState<Point | null>(null);
  const [lasso, setLasso] = useState<Point[] | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  /* Image element whose source is being replaced. */
  const [mediaFor, setMediaFor] = useState<string | null>(null);
  const [flyout, setFlyout] = useState<'shape' | 'insert' | null>(null);
  const [connectCursor, setConnectCursor] = useState<Point | null>(null);
  const cursorRef = useRef<Point | null>(null);
  const coordRef = useRef<HTMLSpanElement | null>(null);
  const rulerMarkTopRef = useRef<HTMLSpanElement | null>(null);
  const rulerMarkLeftRef = useRef<HTMLSpanElement | null>(null);
  const rulerGuideXRef = useRef<HTMLSpanElement | null>(null);
  const rulerGuideYRef = useRef<HTMLSpanElement | null>(null);
  const [snapGuide, setSnapGuide] = useState<SnapGuide | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  /* Property labels stay hidden until their node is clicked or dragged. */
  const [activeProp, setActiveProp] = useState<'radius' | 'ratio' | 'count' | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [presentFrom, setPresentFrom] = useState<string | null>(null);
  const [laser, setLaser] = useState<Point[]>([]);
  const [rulers, setRulers] = useState(false);
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
  const laserTimer = useRef<number | undefined>(undefined);

  /** Corner radius shown and edited for rectangular elements and shapes. */
  const boxRadius = (el: DocElement): number | null => {
    if (el.type === 'table') return el.radius ?? 8;
    if (el.type === 'code') return el.radius ?? 10;
    if (el.type === 'note' || el.type === 'image' || el.type === 'shape' || el.type === 'widget') {
      return el.radius;
    }
    return null;
  };

  const toWorld = (clientX: number, clientY: number): Point => {
    const stage = stageRef.current!;
    const rect = stage.getBoundingClientRect();
    const v = useDocStore.getState().doc!.view;
    return {
      x: (clientX - rect.left - v.x) / v.zoom,
      y: (clientY - rect.top - v.y) / v.zoom,
    };
  };

  const worldCenter = (): Point => {
    const stage = stageRef.current!;
    const rect = stage.getBoundingClientRect();
    const v = useDocStore.getState().doc!.view;
    return {
      x: (rect.width / 2 - v.x) / v.zoom,
      y: (rect.height / 2 - v.y) / v.zoom,
    };
  };

  /** Cursor readout and ruler guides, updated imperatively so a pointer move
   *  never re-renders the whole canvas document. */
  const updateCursor = (world: Point | null) => {
    cursorRef.current = world;
    if (coordRef.current) {
      coordRef.current.textContent = world
        ? `x ${Math.round(world.x)} · y ${Math.round(world.y)}`
        : 'x — · y —';
    }
    const v = useDocStore.getState().doc?.view;
    const screenX = world && v ? v.x + world.x * v.zoom : null;
    const screenY = world && v ? v.y + world.y * v.zoom : null;
    const place = (
      element: HTMLElement | null,
      property: 'left' | 'top',
      value: number | null,
    ) => {
      if (!element) return;
      if (value === null) {
        element.style.display = 'none';
        return;
      }
      element.style.display = '';
      element.style[property] = `${value}px`;
    };
    place(rulerMarkTopRef.current, 'left', screenX);
    place(rulerMarkLeftRef.current, 'top', screenY);
    place(rulerGuideXRef.current, 'left', screenX);
    place(rulerGuideYRef.current, 'top', screenY);
  };

  const updateDraft = (show: boolean) => {
    const path = draftPathRef.current;
    if (!path) return;
    if (!show) {
      path.setAttribute('d', '');
      return;
    }
    const size = style.penSize;
    path.setAttribute('stroke', style.penColor);
    path.setAttribute('stroke-opacity', tool === 'marker' ? '0.32' : '1');
    path.setAttribute('stroke-width', String(tool === 'marker' ? size * 3 : size));
    path.setAttribute('d', strokePath(draftPointsRef.current));
  };

  const fit = () => {
    const state = useDocStore.getState();
    const d = state.doc;
    const stage = stageRef.current;
    if (!d || !stage) return;
    if (!d.elements.length) {
      state.setView({ x: 0, y: 0, zoom: 1 });
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const el of d.elements) {
      const b = elementBounds(el);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.w);
      maxY = Math.max(maxY, b.y + b.h);
    }
    const rect = stage.getBoundingClientRect();
    const pad = 120;
    const zoom = clamp(
      Math.min((rect.width - pad) / (maxX - minX || 1), (rect.height - pad) / (maxY - minY || 1)),
      0.2,
      1.6,
    );
    state.setView({
      zoom,
      x: rect.width / 2 - ((minX + maxX) / 2) * zoom,
      y: rect.height / 2 - ((minY + maxY) / 2) * zoom,
    });
  };

  const addSceneFromView = () => {
    const stage = stageRef.current;
    const state = useDocStore.getState();
    const d = state.doc;
    if (!stage || !d) return;
    const rect = stage.getBoundingClientRect();
    const v = d.view;
    const viewport = {
      x: -v.x / v.zoom,
      y: -v.y / v.zoom,
      w: rect.width / v.zoom,
      h: rect.height / v.zoom,
    };
    const frame = sceneFromViewport(viewport);
    const scene: CanvasScene = {
      id: uid('sc_'),
      name: `${tx('Szene')} ${(d.scenes?.length ?? 0) + 1}`,
      ...frame,
      background: p.background,
      transition: 'jump',
      sequence: [],
    };
    state.addScene(scene);
  };

  useEffect(() => {
    const onAdd = () => addSceneFromView();
    const onPresent = () => {
      const state = useDocStore.getState();
      if (!(state.doc?.scenes ?? []).some((scene) => !scene.excluded)) return;
      setPresentFrom(state.selectedScene);
      setPresenting(true);
    };
    window.addEventListener('yuga:add-scene', onAdd);
    window.addEventListener('yuga:present-scene', onPresent);
    return () => {
      window.removeEventListener('yuga:add-scene', onAdd);
      window.removeEventListener('yuga:present-scene', onPresent);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paletteId]);

  /* wheel: pan / zoom ------------------------------------- */
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (e: WheelEvent) => {
      /* Menus over the canvas scroll themselves. */
      if ((e.target as HTMLElement | null)?.closest('.insert-flyout')) return;
      e.preventDefault();
      const state = useDocStore.getState();
      const d = state.doc;
      if (!d) return;
      const rect = stage.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        const factor = Math.exp(-e.deltaY * 0.0024);
        const z = clamp(d.view.zoom * factor, 0.15, 4);
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const wx = (px - d.view.x) / d.view.zoom;
        const wy = (py - d.view.y) / d.view.zoom;
        state.setView({ zoom: z, x: px - wx * z, y: py - wy * z });
      } else {
        state.setView({ x: d.view.x - e.deltaX, y: d.view.y - e.deltaY });
      }
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, []);

  /* keyboard ---------------------------------------------- */
  useEffect(() => {
    const isTyping = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return !!(
        el &&
        (el.closest('input, textarea, select') ||
          el.closest('[contenteditable="true"]') ||
          el.closest('.cmdk'))
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('.scene-present')) return;
      if (e.key === ' ') setSpace(true);
      if (isTyping(e.target)) return;
      const state = useDocStore.getState();
      const doc = state.doc;
      if (!doc) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) state.redo();
        else state.undo();
        return;
      }
      if (mod && key === 'a') {
        e.preventDefault();
        state.selectAll();
        return;
      }
      if (mod && key === 'd') {
        e.preventDefault();
        state.duplicateSelected();
        return;
      }
      if (mod && key === 'c') {
        clipboard.current = doc.elements.filter((el) => state.selected.includes(el.id));
        return;
      }
      if (mod && key === 'v') {
        e.preventDefault();
        if (!clipboard.current.length) return;
        state.pushHistory();
        clipboard.current.forEach((el) => {
          const copy = structuredClone(el);
          copy.id = uid(el.type[0] + '_');
          copy.x += 28;
          copy.y += 28;
          state.addElement(copy);
        });
        return;
      }
      if (mod && (key === '0' || key === '1')) {
        e.preventDefault();
        fit();
        return;
      }
      if (mod && (key === '=' || key === '+')) {
        e.preventDefault();
        state.setView({ zoom: state.doc!.view.zoom * 1.2 });
        return;
      }
      if (mod && key === '-') {
        e.preventDefault();
        state.setView({ zoom: state.doc!.view.zoom / 1.2 });
        return;
      }
      if (key === 'delete' || key === 'backspace') {
        e.preventDefault();
        state.deleteSelected();
        return;
      }
      if (key === 'escape') {
        setEditingId(null);
        setVectorDraft(null);
        setVectorCursor(null);
        setSnapGuide(null);
        setLaser([]);
        state.select([]);
        state.selectScene(null);
        state.setConnectingFrom(null);
        setFlyout(null);
        return;
      }
      if (key === 'enter' && state.selected.length === 1) {
        const el = doc.elements.find((x) => x.id === state.selected[0]);
        if (el && isTextual(el)) {
          e.preventDefault();
          state.pushHistory();
          setEditingId(el.id);
        }
        return;
      }
      if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(key)) {
        if (!state.selected.length) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0;
        const dy = key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0;
        state.pushHistory();
        doc.elements
          .filter((el) => state.selected.includes(el.id))
          .forEach((el) => state.updateElement(el.id, { x: el.x + dx, y: el.y + dy }));
        return;
      }
      const shortcuts: Record<string, Tool> = {
        v: 'select',
        p: 'pen',
        m: 'marker',
        e: 'eraser',
        l: 'vector',
        g: 'vector',
        r: 'shape',
        t: 'text',
        n: 'note',
        k: 'laser',
        c: 'connect',
      };
      if (!mod && shortcuts[key]) setTool(shortcuts[key]);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ') setSpace(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [setTool]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [contextMenu]);

  useEffect(() => {
    if (tool === 'vector') return;
    setVectorDraft(null);
    setVectorCursor(null);
  }, [tool]);

  useEffect(() => {
    if (tool !== 'laser') setLaser([]);
  }, [tool]);

  useEffect(() => {
    updateCursor(cursorRef.current);
  }, [rulers]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => setStageSize({ w: stage.clientWidth, h: stage.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  /* creation helpers --------------------------------------- */
  const createNote = (point: Point) => {
    const el: NoteElement = {
      id: uid('n_'),
      type: 'note',
      x: Math.round(point.x - 120),
      y: Math.round(point.y - 50),
      w: 260,
      h: 130,
      text: '',
      fontSize: style.fontSize,
      fontFamily: style.fontFamily,
      color: style.textColor,
      /* Text elements start as plain text on the canvas — no card fill and no
         border. Fill and frame stay available in the inspector. */
      fill: 'transparent',
      radius: 12,
      padding: 16,
      align: 'left',
      bold: false,
      italic: false,
      border: false,
    };
    useDocStore.getState().addElement(el);
    setTool('select');
    setEditingId(el.id);
  };

  const createShape = (rect: { x: number; y: number; w: number; h: number }) => {
    const el: ShapeElement = {
      id: uid('s_'),
      type: 'shape',
      x: rect.x,
      y: rect.y,
      w: Math.abs(rect.w) < 4 ? 160 : Math.abs(rect.w),
      h: Math.abs(rect.h) < 4 ? 120 : Math.abs(rect.h),
      shape: style.shape,
      fill: style.fill,
      stroke: style.stroke,
      strokeWidth: style.strokeWidth,
      dashed: style.dashed,
      /* Only rectangles round by default; other shapes use the radius node. */
      radius: style.shape === 'rect' ? 12 : 0,
      sides: style.shape === 'star' ? 5 : 6,
    };
    useDocStore.getState().addElement(el);
    setTool('select');
  };

  const createLine = (start: Point, current: Point) => {
    const el: LineElement = {
      id: uid('l_'),
      type: 'line',
      x: Math.round(start.x),
      y: Math.round(start.y),
      w: Math.round(current.x - start.x),
      h: Math.round(current.y - start.y),
      color: style.penColor,
      width: Math.max(1, style.strokeWidth),
      dashed: false,
      startArrow: false,
      endArrow: style.arrowEnd,
      curve: 0,
      bendAt: 0.5,
    };
    const store = useDocStore.getState();
    store.addElement(el);
    /* Keep drawing: the merged vector tool stays active, while the new line is
       ready for style and node edits in the inspector. */
    setTool('vector');
    store.select([el.id]);
    if (!store.inspectorOpen) store.toggleInspector();
  };

  const finishVector = (closed: boolean) => {
    const points = vectorDraft ?? [];
    if (!points.length) {
      setVectorDraft(null);
      setVectorCursor(null);
      return;
    }

    /* A single anchor is a real vector point; it keeps working with the line
       inspector and exports as a dot. */
    if (points.length === 1 && !closed) {
      const point = points[0];
      const el: LineElement = {
        id: uid('v_'),
        type: 'line',
        x: Math.round(point.x),
        y: Math.round(point.y),
        w: 0,
        h: 0,
        color: style.penColor,
        width: Math.max(1.5, style.strokeWidth),
        dashed: false,
        startArrow: false,
        endArrow: false,
        curve: 0,
        bendAt: 0.5,
        closed: false,
        fill: 'transparent',
        vectorPoint: true,
      };
      const store = useDocStore.getState();
      store.addElement(el);
      store.select([el.id]);
      setVectorDraft(null);
      setVectorCursor(null);
      setTool('select');
      if (!store.inspectorOpen) store.toggleInspector();
      return;
    }

    const first = points[0];
    const last = points[points.length - 1];
    const x = Math.round(first.x);
    const y = Math.round(first.y);
    const isClosed = closed && points.length > 2;
    const el: LineElement = {
      id: uid('v_'),
      type: 'line',
      x,
      y,
      w: Math.round(last.x) - x,
      h: Math.round(last.y) - y,
      color: style.penColor,
      width: Math.max(1, style.strokeWidth),
      dashed: false,
      startArrow: false,
      /* Open vector paths inherit the line tool's arrow-head setting. */
      endArrow: isClosed ? false : style.arrowEnd,
      curve: 0,
      bendAt: 0.5,
      nodes: points.slice(1, -1).map((point) => [
        Math.round(point.x) - x,
        Math.round(point.y) - y,
      ]),
      nodeMirroring: points.slice(1, -1).map(() => 'free' as const),
      closed: isClosed,
      fill: isClosed ? style.fill : 'transparent',
    };
    const store = useDocStore.getState();
    store.addElement(el);
    store.select([el.id]);
    setVectorDraft(null);
    setVectorCursor(null);
    /* Open paths keep the vector tool ready for the next line; a closed shape
       hands over to selection so its handles can be edited directly. */
    setTool(isClosed ? 'select' : 'vector');
    if (!store.inspectorOpen) store.toggleInspector();
  };

  const addLineNode = (line: LineElement, segment: number) => {
    const nodes = line.nodes ?? [];
    const anchors: [number, number][] = [[0, 0], ...nodes, [line.w, line.h]];
    const a = anchors[segment];
    const b = anchors[segment + 1];
    if (!a || !b) return;
    const next = [...nodes];
    next.splice(segment, 0, [
      Math.round((a[0] + b[0]) / 2),
      Math.round((a[1] + b[1]) / 2),
    ]);
    const mirroring = Array.from(
      { length: nodes.length },
      (_, i) => line.nodeMirroring?.[i] ?? 'free',
    );
    mirroring.splice(segment, 0, 'free');
    const state = useDocStore.getState();
    state.pushHistory();
    state.updateElement(line.id, { nodes: next, nodeMirroring: mirroring });
    state.selectNode(line.id, segment);
  };

  const removeLineNode = (line: LineElement, index: number) => {
    const state = useDocStore.getState();
    state.pushHistory();
    const mirroring = Array.from(
      { length: line.nodes?.length ?? 0 },
      (_, i) => line.nodeMirroring?.[i] ?? 'free',
    );
    state.updateElement(line.id, {
      nodes: (line.nodes ?? []).filter((_, i) => i !== index),
      nodeMirroring: mirroring.filter((_, i) => i !== index),
    });
    state.selectNode(line.id, null);
  };

  const insertAtCenter = (kind: 'table' | 'code' | 'note') => {
    const c = worldCenter();
    if (kind === 'table') {
      const el: TableElement = {
        id: uid('t_'),
        type: 'table',
        x: c.x - 190,
        y: c.y - 80,
        w: 380,
        h: 150,
        rows: [
          ['Spalte', 'Spalte', 'Spalte'],
          ['', '', ''],
          ['', '', ''],
        ],
        header: true,
        fontSize: 13,
        color: style.textColor,
        fill: p.background,
        stroke: p.ink,
        radius: 8,
      };
      useDocStore.getState().addElement(el);
    } else if (kind === 'code') {
      const el: CodeElement = {
        id: uid('k_'),
        type: 'code',
        x: c.x - 200,
        y: c.y - 90,
        w: 400,
        h: 180,
        code: '',
        language: 'python',
        fontSize: 12.5,
        fill: p.surface,
        color: p.ink,
        radius: 10,
      };
      useDocStore.getState().addElement(el);
    } else {
      createNote(c);
    }
    setFlyout(null);
  };

  const insertWidget = (kind: WidgetKind) => {
    const el = createWidget(kind, worldCenter(), {
      ink: style.textColor,
      accent: p.accent,
      background: p.background,
      surface: p.surface,
    });
    useDocStore.getState().addElement(el);
    setTool('select');
    setFlyout(null);
  };

  /* eraser -------------------------------------------------- */
  const eraseAt = (point: Point, ids: Set<string>) => {
    const doc = useDocStore.getState().doc!;
    const threshold = 12 + style.penSize;
    for (const el of doc.elements) {
      if (el.type !== 'stroke') continue;
      if (ids.has(el.id)) continue;
      const pts = el.points.map(([x, y]) => ({ x: x + el.x, y: y + el.y }));
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len2 = dx * dx + dy * dy || 1;
        const t = clamp(((point.x - a.x) * dx + (point.y - a.y) * dy) / len2, 0, 1);
        const cx = a.x + t * dx;
        const cy = a.y + t * dy;
        if (Math.hypot(point.x - cx, point.y - cy) < threshold) {
          ids.add(el.id);
          break;
        }
      }
    }
  };

  /* pointer handlers --------------------------------------- */
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setSnapGuide(null);
    setActiveProp(null);
    if (e.button === 2) return;
    const stage = stageRef.current;
    if (!stage) return;
    const target = e.target as HTMLElement;
    if (target.closest('[contenteditable="true"]')) return;
    if (target.closest('button,input,select,textarea,a')) return;
    /* Menus over the canvas keep their own pointer gestures (scrollbar, clicks). */
    if (target.closest('.insert-flyout')) return;
    const state = useDocStore.getState();
    const d = state.doc;
    if (!d) return;
    const world = toWorld(e.clientX, e.clientY);
    const targetId = target.closest('[data-el-id]')?.getAttribute('data-el-id') ?? null;
    /* Widgets keep their controls and gestures, but clicking their empty
       background selects the card and reveals the inspector. */
    if (target.closest('[data-widget-hit]')) {
      /* Map widgets own their whole surface: a click there is a map click. */
      if (target.closest('.tilemap')) return;
      if (state.tool !== 'select' || !targetId) return;
      const hit = d.elements.find((el) => el.id === targetId);
      if (!hit) return;
      let ids = state.selected;
      if (e.shiftKey) {
        ids = ids.includes(hit.id)
          ? ids.filter((id) => id !== hit.id)
          : [...ids, hit.id];
      } else if (!ids.includes(hit.id)) {
        ids = [hit.id];
      }
      state.select(ids);
      if (!state.inspectorOpen) state.toggleInspector();
      return;
    }
    const edgeHit = !!target.closest('[data-el-edge]');
    const currentTool = state.tool;

    if (space || e.button === 1) {
      stage.setPointerCapture(e.pointerId);
      gesture.current = {
        kind: 'pan',
        startClient: { x: e.clientX, y: e.clientY },
        startView: { x: d.view.x, y: d.view.y, zoom: d.view.zoom },
      };
      return;
    }

    if (currentTool === 'laser') {
      const rect = stage.getBoundingClientRect();
      const point = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      window.clearTimeout(laserTimer.current);
      try {
        stage.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic events have no active pointer to capture */
      }
      gesture.current = { kind: 'laser', points: [point] };
      setLaser([point]);
      return;
    }

    if (currentTool === 'select') {
      const hit = targetId ? d.elements.find((el) => el.id === targetId) : null;
      if (hit && hit.type !== 'stroke') {
        let ids = state.selected;
        if (e.shiftKey) {
          ids = ids.includes(hit.id)
            ? ids.filter((id) => id !== hit.id)
            : [...ids, hit.id];
        } else if (!ids.includes(hit.id)) {
          ids = [hit.id];
        }
        state.select(ids);
        /* Edge clicks always reveal the inspector. Plain shapes and media
           have no inner controls, so their whole body can do the same. */
        const openOnBody = hit.type !== 'widget';
        if ((edgeHit || openOnBody) && !state.inspectorOpen) state.toggleInspector();
        const positions = new Map<string, Point>();
        for (const el of d.elements) {
          if (ids.includes(el.id)) positions.set(el.id, { x: el.x, y: el.y });
        }
        stage.setPointerCapture(e.pointerId);
        gesture.current = {
          kind: 'drag',
          startWorld: world,
          positions,
          startBounds: selectionBounds(d.elements.filter((el) => ids.includes(el.id))),
          recorded: false,
        };
        return;
      }
      const sceneId = target.closest('[data-scene-id]')?.getAttribute('data-scene-id');
      const scene = sceneId ? d.scenes?.find((item) => item.id === sceneId) : null;
      /* The scene background stays transparent to clicks; its label and an
         already selected scene remain the ways to grab it. */
      const sceneActive = !!scene && (!!target.closest('[data-scene-label]') || selectedScene === scene.id);
      if (scene && sceneActive) {
        state.selectScene(scene.id);
        stage.setPointerCapture(e.pointerId);
        if (target.closest('[data-scene-handle]')) {
          state.pushHistory();
          gesture.current = {
            kind: 'scene-resize',
            id: scene.id,
            startWorld: world,
            start: { x: scene.x, y: scene.y, w: scene.w, h: scene.h },
          };
        } else {
          gesture.current = {
            kind: 'scene-drag',
            id: scene.id,
            startWorld: world,
            start: { x: scene.x, y: scene.y },
            recorded: false,
          };
        }
        return;
      }
      if (selectedScene) state.selectScene(null);
      if (!e.shiftKey) state.select([]);
      stage.setPointerCapture(e.pointerId);
      gesture.current = { kind: 'lasso', points: [world], additive: e.shiftKey };
      setLasso([world]);
      return;
    }

    if (currentTool === 'vector') {
      const points = vectorDraft ?? [];
      const closeRadius = 12 / Math.max(0.01, view.zoom);
      if (
        points.length >= 3 &&
        Math.hypot(world.x - points[0].x, world.y - points[0].y) <= closeRadius
      ) {
        finishVector(true);
        return;
      }

      /* Without an active path, a drag draws a straight line in one gesture;
         a click starts a point/path instead. */
      if (!points.length) {
        stage.setPointerCapture(e.pointerId);
        gesture.current = { kind: 'line', start: world, fromId: targetId };
        setDraftLine({ x: world.x, y: world.y, w: 0, h: 0 });
        return;
      }

      const previous = points[points.length - 1];
      /* Double-click finishing also fires pointerdown twice; keep one anchor. */
      if (
        previous &&
        Math.hypot(world.x - previous.x, world.y - previous.y) < 4 / Math.max(0.01, view.zoom)
      )
        return;
      setVectorDraft([...points, world]);
      setVectorCursor(world);
      return;
    }

    if (currentTool === 'pen' || currentTool === 'marker') {
      stage.setPointerCapture(e.pointerId);
      const points: [number, number][] = [[world.x, world.y]];
      const rect = stage.getBoundingClientRect();
      gesture.current = {
        kind: 'draw',
        points,
        pressures: [penPressure(e)],
        tool: currentTool,
        rect: { left: rect.left, top: rect.top },
        view: { x: d.view.x, y: d.view.y, zoom: d.view.zoom },
      };
      draftPointsRef.current = points;
      updateDraft(true);
      return;
    }

    if (currentTool === 'eraser') {
      stage.setPointerCapture(e.pointerId);
      const ids = new Set<string>();
      eraseAt(world, ids);
      gesture.current = { kind: 'erase', ids };
      return;
    }

    if (currentTool === 'shape') {
      stage.setPointerCapture(e.pointerId);
      gesture.current = { kind: 'shape', start: world, shape: style.shape };
      setDraftRect({ x: world.x, y: world.y, w: 0, h: 0 });
      return;
    }

    if (currentTool === 'note' || currentTool === 'text') {
      createNote(world);
      return;
    }

    if (currentTool === 'image') {
      imagePos.current = world;
      fileInput.current?.click();
      return;
    }

    if (currentTool === 'connect') {
      if (targetId) {
        if (!state.connectingFrom) {
          state.setConnectingFrom(targetId);
          state.select([targetId]);
        } else {
          state.addConnection(state.connectingFrom, targetId);
          state.setConnectingFrom(null);
          state.select([]);
        }
      } else {
        state.setConnectingFrom(null);
      }
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    const state = useDocStore.getState();
    const world = toWorld(e.clientX, e.clientY);
    updateCursor(world);

    if (state.tool === 'connect' && state.connectingFrom) {
      setConnectCursor(world);
    } else if (connectCursor) {
      setConnectCursor(null);
    }

    if (!g && state.tool === 'vector') setVectorCursor(world);

    if (!g) return;
    switch (g.kind) {
      case 'pan': {
        state.setView({
          x: g.startView.x + (e.clientX - g.startClient.x),
          y: g.startView.y + (e.clientY - g.startClient.y),
        });
        break;
      }
      case 'drag': {
        const dx = world.x - g.startWorld.x;
        const dy = world.y - g.startWorld.y;
        if (!g.recorded && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
          state.pushHistory();
          g.recorded = true;
        }
        if (!g.recorded) break;
        const d = state.doc!;
        const snapped = snapBoxPosition(
          {
            x: g.startBounds.x + dx,
            y: g.startBounds.y + dy,
            w: g.startBounds.w,
            h: g.startBounds.h,
          },
          d.scenes ?? [],
          d.view.zoom,
        );
        setSnapGuide(snapped.guide);
        const ndx = snapped.x - g.startBounds.x;
        const ndy = snapped.y - g.startBounds.y;
        for (const [id, pos] of g.positions) {
          state.updateElement(id, {
            x: Math.round(pos.x + ndx),
            y: Math.round(pos.y + ndy),
          });
        }
        break;
      }
      case 'lasso': {
        const last = g.points[g.points.length - 1];
        if (Math.hypot(world.x - last.x, world.y - last.y) > 2) {
          g.points.push(world);
          setLasso([...g.points]);
        }
        break;
      }
      case 'laser': {
        const rect = stageRef.current?.getBoundingClientRect();
        if (!rect) break;
        const point = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        const last = g.points[g.points.length - 1];
        if (Math.hypot(point.x - last.x, point.y - last.y) > 1.5) {
          g.points.push(point);
          if (g.points.length > 400) g.points.shift();
          setLaser([...g.points]);
        }
        break;
      }
      case 'draw': {
        const native = e.nativeEvent;
        const coalesced =
          typeof native.getCoalescedEvents === 'function'
            ? native.getCoalescedEvents()
            : [];
        const samples = coalesced.length ? coalesced : [native];
        for (const sample of samples) {
          const x = (sample.clientX - g.rect.left - g.view.x) / g.view.zoom;
          const y = (sample.clientY - g.rect.top - g.view.y) / g.view.zoom;
          const last = g.points[g.points.length - 1];
          if (Math.hypot(x - last[0], y - last[1]) < 0.8) continue;
          g.points.push([x, y]);
          g.pressures.push(penPressure(sample));
          if (g.points.length > 4000) {
            g.points.shift();
            g.pressures.shift();
          }
        }
        draftPointsRef.current = g.points;
        updateDraft(true);
        break;
      }
      case 'shape': {
        setDraftRect({
          x: Math.min(g.start.x, world.x),
          y: Math.min(g.start.y, world.y),
          w: Math.abs(world.x - g.start.x),
          h: Math.abs(world.y - g.start.y),
        });
        break;
      }
      case 'line': {
        setDraftLine({
          x: g.start.x,
          y: g.start.y,
          w: world.x - g.start.x,
          h: world.y - g.start.y,
        });
        break;
      }
      case 'erase': {
        eraseAt(world, g.ids);
        break;
      }
      case 'resize': {
        const dx = world.x - g.startWorld.x;
        const dy = world.y - g.startWorld.y;
        let { x, y, w, h } = g.start;
        if (g.corner.includes('e')) w = Math.max(16, g.start.w + dx);
        if (g.corner.includes('s')) h = Math.max(16, g.start.h + dy);
        if (g.corner.includes('w')) {
          w = Math.max(16, g.start.w - dx);
          x = g.start.x + g.start.w - w;
        }
        if (g.corner.includes('n')) {
          h = Math.max(16, g.start.h - dy);
          y = g.start.y + g.start.h - h;
        }
        const d = state.doc!;
        const scenes = d.scenes ?? [];
        let left = x;
        let right = x + w;
        let top = y;
        let bottom = y + h;
        const guide: SnapGuide = {};
        if (g.corner.includes('w')) {
          const edge = snapEdge(left, scenes, 'x', d.view.zoom);
          left = edge.value;
          if (edge.guide?.x) guide.x = edge.guide.x;
        }
        if (g.corner.includes('e')) {
          const edge = snapEdge(right, scenes, 'x', d.view.zoom);
          right = edge.value;
          if (edge.guide?.x) guide.x = edge.guide.x;
        }
        if (g.corner.includes('n')) {
          const edge = snapEdge(top, scenes, 'y', d.view.zoom);
          top = edge.value;
          if (edge.guide?.y) guide.y = edge.guide.y;
        }
        if (g.corner.includes('s')) {
          const edge = snapEdge(bottom, scenes, 'y', d.view.zoom);
          bottom = edge.value;
          if (edge.guide?.y) guide.y = edge.guide.y;
        }
        if (right - left < 16) {
          if (g.corner.includes('w')) left = right - 16;
          else right = left + 16;
        }
        if (bottom - top < 16) {
          if (g.corner.includes('n')) top = bottom - 16;
          else bottom = top + 16;
        }
        setSnapGuide(guide.x || guide.y ? guide : null);
        const box = {
          x: Math.round(left),
          y: Math.round(top),
          w: Math.max(16, Math.round(right - left)),
          h: Math.max(16, Math.round(bottom - top)),
        };
        if (g.stroke) {
          const sx = box.w / Math.max(1, g.start.w);
          const sy = box.h / Math.max(1, g.start.h);
          const scale = Math.sqrt(Math.max(0.01, sx) * Math.max(0.01, sy));
          state.updateElement(g.id, {
            ...box,
            points: g.stroke.points.map(([px, py]) => [
              Number((px * sx).toFixed(2)),
              Number((py * sy).toFixed(2)),
            ]),
            size: clamp(g.stroke.size * scale, 0.5, 200),
          });
          break;
        }
        state.updateElement(g.id, box);
        break;
      }
      case 'scene-drag': {
        const dx = world.x - g.startWorld.x;
        const dy = world.y - g.startWorld.y;
        if (!g.recorded && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
          state.pushHistory();
          g.recorded = true;
        }
        if (!g.recorded) break;
        state.updateScene(g.id, {
          x: Math.round((g.start.x + dx) / SCENE_GRID) * SCENE_GRID,
          y: Math.round((g.start.y + dy) / SCENE_GRID) * SCENE_GRID,
        });
        break;
      }
      case 'scene-resize': {
        const dx = world.x - g.startWorld.x;
        const dy = world.y - g.startWorld.y;
        let width = Math.max(160, Math.round((g.start.w + dx) / SCENE_GRID) * SCENE_GRID);
        let height = Math.max(90, Math.round((g.start.h + dy) / SCENE_GRID) * SCENE_GRID);
        if (e.shiftKey) {
          const ratio = g.start.w / Math.max(1, g.start.h);
          if (Math.abs(dx) >= Math.abs(dy)) height = Math.max(90, Math.round(width / ratio));
          else width = Math.max(160, Math.round(height * ratio));
        }
        state.updateScene(g.id, { w: width, h: height });
        break;
      }
      case 'endpoint': {
        const el = g.start;
        if (g.which === 'start') {
          state.updateElement(el.id, {
            x: Math.round(world.x),
            y: Math.round(world.y),
            w: Math.round(el.x + el.w - world.x),
            h: Math.round(el.y + el.h - world.y),
          });
        } else {
          state.updateElement(el.id, {
            w: Math.round(world.x - el.x),
            h: Math.round(world.y - el.y),
          });
        }
        break;
      }
      case 'line-bend': {
        const el = g.start;
        const dx = el.w;
        const dy = el.h;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const t = clamp(
          ((world.x - el.x) * dx + (world.y - el.y) * dy) / (len * len),
          0.06,
          0.94,
        );
        const ax = el.x + dx * t;
        const ay = el.y + dy * t;
        const offset = (world.x - ax) * nx + (world.y - ay) * ny;
        state.updateElement(el.id, {
          curve: clamp(offset / (len * 0.5), -1, 1),
          bendAt: t,
        });
        break;
      }
      case 'line-node': {
        const el = g.start;
        const nodes = [...(el.nodes ?? [])];
        nodes[g.index] = [
          Math.round(world.x - el.x),
          Math.round(world.y - el.y),
        ];
        state.updateElement(el.id, { nodes });
        break;
      }
      case 'radius': {
        /* Dragging the round handle inward grows the corner radius. */
        const max = Math.floor(Math.min(g.box.w, g.box.h) / 2);
        const next = clamp(
          Math.round(g.radius + (g.startWorld.x - world.x)),
          0,
          max,
        );
        state.updateElement(g.id, { radius: next });
        break;
      }
      case 'star-ratio': {
        const el = g.start;
        const next = clamp(
          (el.y + el.h / 2 - world.y) / Math.max(1, el.h / 2),
          0.08,
          0.95,
        );
        state.updateElement(el.id, { starRatio: Number(next.toFixed(2)) });
        break;
      }
      case 'shape-count': {
        const el = g.start;
        /* The node travels over 40% of the width for 3…20 points, so its
           movement matches the pointer during the drag. */
        const step = Math.max(4, (el.w * 0.4) / 17);
        const next = clamp(
          Math.round(el.sides + (world.x - g.startWorld.x) / step),
          3,
          20,
        );
        state.updateElement(el.id, { sides: next });
        break;
      }
    }
  };

  const onPointerUp = (e?: React.PointerEvent<HTMLDivElement>) => {
    setSnapGuide(null);
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    const state = useDocStore.getState();
    const doc = state.doc!;

    switch (g.kind) {
      case 'lasso': {
        setLasso(null);
        if (g.points.length < 3) break;
        const ids = doc.elements
          .filter((el) => polygonHitsRect(g.points, elementBounds(el)))
          .map((el) => el.id);
        state.select(ids, g.additive);
        break;
      }
      case 'draw': {
        updateDraft(false);
        draftPointsRef.current = [];
        if (g.points.length < 2) break;
        const xs = g.points.map((pt) => pt[0]);
        const ys = g.points.map((pt) => pt[1]);
        const minX = Math.min(...xs);
        const minY = Math.min(...ys);
        const el: StrokeElement = {
          id: uid('w_'),
          type: 'stroke',
          x: Math.round(minX),
          y: Math.round(minY),
          w: Math.round(Math.max(...xs) - minX),
          h: Math.round(Math.max(...ys) - minY),
          points: g.points.map(([x, y]) => [x - minX, y - minY] as [number, number]),
          pressures: style.pressure ? g.pressures : undefined,
          color: style.penColor,
          size: g.tool === 'marker' ? style.penSize * 3 : style.penSize,
          mode: g.tool,
          alpha: g.tool === 'marker' ? 0.32 : 1,
        };
        state.addElement(el);
        /* Pen and marker drawings are not picked up by the next stroke. */
        state.select([]);
        break;
      }
      case 'shape': {
        const rect = draftRect;
        setDraftRect(null);
        if (rect) createShape({ x: rect.x, y: rect.y, w: rect.w, h: rect.h });
        break;
      }
      case 'line': {
        setDraftLine(null);
        const end = e ? toWorld(e.clientX, e.clientY) : g.start;
        const target = e
          ? (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)
          : null;
        const toId =
          target?.closest('[data-el-id]')?.getAttribute('data-el-id') ?? null;
        /* Dragging from one element to another still connects them instead of
           drawing a free line. */
        if (g.fromId && toId && toId !== g.fromId) {
          state.addConnection(g.fromId, toId);
          break;
        }
        if (Math.hypot(end.x - g.start.x, end.y - g.start.y) > 6) {
          createLine(g.start, end);
        } else {
          /* A plain click starts a point or an open multi-point path. */
          setVectorDraft([g.start]);
          setVectorCursor(g.start);
        }
        break;
      }
      case 'erase': {
        if (g.ids.size) state.deleteElements([...g.ids]);
        break;
      }
      case 'laser': {
        window.clearTimeout(laserTimer.current);
        laserTimer.current = window.setTimeout(() => setLaser([]), 280);
        break;
      }
    }
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (tool === 'vector' && vectorDraft && vectorDraft.length >= 1) {
      e.preventDefault();
      finishVector(false);
      return;
    }
    // Pointer capture retargets the native dblclick to the stage, so hit-test
    // by pointer position instead of trusting the event target.
    const pointHit =
      (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null) ?? null;
    const targetId = (pointHit ?? (e.target as HTMLElement))
      .closest('[data-el-id]')
      ?.getAttribute('data-el-id');
    if (!targetId) return;
    const el = useDocStore.getState().doc!.elements.find((x) => x.id === targetId);
    if (el && el.type === 'image') {
      useDocStore.getState().select([el.id]);
      setMediaFor(el.id);
      return;
    }
    if (el && isTextual(el) && editingId !== el.id) {
      useDocStore.getState().pushHistory();
      useDocStore.getState().select([el.id]);
      setEditingId(el.id);
    }
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const targetId = (e.target as HTMLElement)
      .closest('[data-el-id]')
      ?.getAttribute('data-el-id');
    if (targetId) {
      const state = useDocStore.getState();
      if (!state.selected.includes(targetId)) state.select([targetId]);
      if (state.doc) {
        const el = state.doc.elements.find((x) => x.id === targetId);
        if (el?.type === 'note' && editingId !== targetId) setEditingId(null);
      }
    }
    setContextMenu({ x: e.clientX, y: e.clientY });
  };

  const commitNote = (id: string, text: string, scrollHeight: number) => {
    const el = useDocStore.getState().doc?.elements.find((x) => x.id === id);
    if (!el || el.type !== 'note') return;
    useDocStore.getState().updateElement(id, {
      text,
      h: Math.max(el.h, scrollHeight + (el as NoteElement).padding * 2),
    });
    setEditingId((current) => (current === id ? null : current));
  };

  const commitText = (id: string, text: string) => {
    const el = useDocStore.getState().doc?.elements.find((x) => x.id === id);
    if (!el) return;
    if (el.type === 'code') {
      if (el.code !== text) useDocStore.getState().updateElement(id, { code: text });
    }
    setEditingId((current) => (current === id ? null : current));
  };

  const commitTable = (id: string, rows: string[][]) => {
    useDocStore.getState().updateElement(id, { rows });
    setEditingId((current) => (current === id ? null : current));
  };

  const handleImageFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result);
      const img = new Image();
      img.onload = () => {
        const max = 460;
        const scale = Math.min(1, max / img.width, (max * 0.8) / img.height);
        const el: ImageElement = {
          id: uid('i_'),
          type: 'image',
          x: Math.round(imagePos.current.x),
          y: Math.round(imagePos.current.y),
          w: Math.round(img.width * scale),
          h: Math.round(img.height * scale),
          src,
          radius: 12,
        };
        useDocStore.getState().addElement(el);
        useDocStore.getState().setTool('select');
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  };

  const selectedEls = doc.elements.filter((el) => selected.includes(el.id));
  const single = selectedEls.length === 1 ? selectedEls[0] : null;
  const selBounds = (() => {
    if (!selectedEls.length) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const el of selectedEls) {
      const b = elementBounds(el);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.w);
      maxY = Math.max(maxY, b.y + b.h);
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  })();

  const vectorPreview = (() => {
    if (!vectorDraft) return null;
    const points = [...vectorDraft];
    if (vectorCursor) {
      const first = points[0];
      const last = points[points.length - 1];
      if (
        points.length >= 3 &&
        Math.hypot(vectorCursor.x - first.x, vectorCursor.y - first.y) <=
          12 / Math.max(0.01, view.zoom)
      ) {
        points.push(first);
      } else if (Math.hypot(vectorCursor.x - last.x, vectorCursor.y - last.y) > 1) {
        points.push(vectorCursor);
      }
    }
    return {
      points,
      path: `M ${points.map((point) => `${point.x} ${point.y}`).join(' L ')}`,
    };
  })();

  const stageCursor =
    tool === 'pen' ||
    tool === 'marker' ||
    tool === 'vector' ||
    tool === 'shape' ||
    tool === 'laser'
      ? 'crosshair'
      : tool === 'note' || tool === 'text'
        ? 'text'
        : space
          ? 'grab'
          : 'default';

  const fromEl = connectingFrom
    ? doc.elements.find((el) => el.id === connectingFrom)
    : null;

  const rulerX = rulers ? rulerTicks(view.x, view.zoom, stageSize.w) : [];
  const rulerY = rulers ? rulerTicks(view.y, view.zoom, stageSize.h) : [];

  return (
    <div className="doc-body">
      {presenting && (doc.scenes ?? []).some((scene) => !scene.excluded) && (
        <ScenePresenter
          doc={doc}
          startScene={presentFrom}
          onClose={() => setPresenting(false)}
        />
      )}
      <div
        className={`canvas-stage grid ${space ? 'panning' : ''}`}
        ref={stageRef}
        style={{
          background: p.background,
          cursor: stageCursor,
          ['--doc-ink' as string]: p.ink,
          ['--doc-accent' as string]: p.accent,
          ['--doc-bg' as string]: p.background,
          ['--doc-surface' as string]: p.surface,
          ['--doc-muted' as string]: p.muted,
          ['--grid-size' as string]: `${CANVAS_GRID * view.zoom}px`,
          ['--grid-x' as string]: `${view.x % (CANVAS_GRID * view.zoom)}px`,
          ['--grid-y' as string]: `${view.y % (CANVAS_GRID * view.zoom)}px`,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => updateCursor(null)}
        onDoubleClick={onDoubleClick}
        onContextMenu={onContextMenu}
      >
        {rulers && (
          <>
            <div className="canvas-ruler canvas-ruler-top">
              {rulerX.map((tick) => (
                <span
                  key={tick.value}
                  className={`canvas-ruler-tick ${tick.major ? 'major' : ''}`}
                  style={{ left: tick.px }}
                />
              ))}
              {rulerX
                .filter((tick) => tick.major)
                .map((tick) => (
                  <span
                    key={`label-${tick.value}`}
                    className="canvas-ruler-label"
                    style={{ left: tick.px + 2 }}
                  >
                    {tick.value}
                  </span>
                ))}
              <span
                ref={rulerMarkTopRef}
                className="canvas-ruler-mark"
                style={{ display: 'none' }}
              />
            </div>
            <div className="canvas-ruler canvas-ruler-left">
              {rulerY.map((tick) => (
                <span
                  key={tick.value}
                  className={`canvas-ruler-tick ${tick.major ? 'major' : ''}`}
                  style={{ top: tick.px }}
                />
              ))}
              {rulerY
                .filter((tick) => tick.major)
                .map((tick) => (
                  <span
                    key={`label-${tick.value}`}
                    className="canvas-ruler-label"
                    style={{ top: tick.px + 2 }}
                  >
                    {tick.value}
                  </span>
                ))}
              <span
                ref={rulerMarkLeftRef}
                className="canvas-ruler-mark"
                style={{ display: 'none' }}
              />
            </div>
            <span className="canvas-ruler-corner mono">0</span>
            <span
              ref={rulerGuideXRef}
              className="canvas-ruler-guide x"
              style={{ display: 'none' }}
            />
            <span
              ref={rulerGuideYRef}
              className="canvas-ruler-guide y"
              style={{ display: 'none' }}
            />
          </>
        )}
        {laser.length > 0 && (
          <svg className="canvas-laser" width="100%" height="100%" aria-hidden>
            {laser.length > 1 && (
              <polyline
                points={laser.map((point) => `${point.x},${point.y}`).join(' ')}
              />
            )}
            <circle
              cx={laser[laser.length - 1].x}
              cy={laser[laser.length - 1].y}
              r={4}
            />
          </svg>
        )}
        <div
          className="canvas-world"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}
        >
          {(doc.scenes ?? []).map((scene, index) => (
            <div
              key={scene.id}
              className={`canvas-scene ${selectedScene === scene.id ? 'on' : ''}`}
              data-scene-id={scene.id}
              style={{
                left: scene.x,
                top: scene.y,
                width: scene.w,
                height: scene.h,
                background: scene.background,
              }}
            >
              <span className="canvas-scene-label mono" data-scene-label>
                {tx('SZENE')} {String(index + 1).padStart(2, '0')}
              </span>
            </div>
          ))}
          <svg className="canvas-ink" width="1" height="1">
            {doc.connections.map((c) => {
              const a = doc.elements.find((el) => el.id === c.from);
              const b = doc.elements.find((el) => el.id === c.to);
              if (!a || !b) return null;
              const g = connectionGeometry(a, b);
              return (
                <g key={c.id}>
                  <path
                    d={g.d}
                    fill="none"
                    stroke={p.muted}
                    strokeOpacity="0.65"
                    strokeWidth={1.4}
                    strokeDasharray="5 5"
                  />
                  <circle cx={g.ax} cy={g.ay} r={3} fill={p.accent} />
                  <circle cx={g.bx} cy={g.by} r={3} fill={p.accent} />
                </g>
              );
            })}

            {fromEl && connectCursor && (
              <path
                d={`M ${fromEl.x + fromEl.w / 2} ${fromEl.y + fromEl.h / 2} L ${connectCursor.x} ${connectCursor.y}`}
                stroke={p.accent}
                strokeWidth={1.4}
                strokeDasharray="5 5"
                fill="none"
              />
            )}

            {doc.elements.map((el) => {
              if (el.type === 'stroke') {
                return <InkStroke key={el.id} element={el} />;
              }
              if (el.type === 'line') {
                if (el.vectorPoint) {
                  return (
                    <g key={el.id}>
                      <circle
                        cx={el.x}
                        cy={el.y}
                        r={
                          vectorPointRadius(el) +
                          8 / Math.max(0.01, view.zoom)
                        }
                        data-el-id={el.id}
                        fill="transparent"
                        style={{
                          pointerEvents: 'all',
                          cursor: tool === 'select' ? 'move' : undefined,
                        }}
                      />
                      <circle
                        cx={el.x}
                        cy={el.y}
                        r={vectorPointRadius(el)}
                        fill={el.color}
                        style={{ pointerEvents: 'none' }}
                      />
                    </g>
                  );
                }
                const g = lineGeometry(el);
                const arrows = lineArrowDirections(el);
                return (
                  <g key={el.id} style={{ pointerEvents: 'none' }}>
                    {/* Transparent hit area so the line itself can be tapped
                        and selected, not just its bounding-box edges. */}
                    <path
                      d={g.path}
                      data-el-id={el.id}
                      fill={el.closed ? 'transparent' : 'none'}
                      stroke="transparent"
                      strokeWidth={Math.max(el.width + 10, 18 / Math.max(0.01, view.zoom))}
                      style={{
                        /* Closed paths are pickable by their area, open ones
                           only near the drawn line. */
                        pointerEvents: el.closed ? 'all' : 'stroke',
                        cursor: tool === 'select' ? 'move' : undefined,
                      }}
                    />
                    <path
                      d={g.path}
                      fill={
                        el.closed && el.fill && el.fill !== 'transparent' ? el.fill : 'none'
                      }
                      stroke={el.color}
                      strokeWidth={el.width}
                      strokeDasharray={el.dashed ? '7 6' : undefined}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {el.endArrow && (
                      <LineHead
                        x={g.x2}
                        y={g.y2}
                        angle={arrows.end}
                        width={el.width}
                        kind={el.headKind}
                        color={el.color}
                      />
                    )}
                    {el.startArrow && (
                      <LineHead
                        x={g.x1}
                        y={g.y1}
                        angle={arrows.start}
                        width={el.width}
                        kind={el.headKind}
                        color={el.color}
                      />
                    )}
                  </g>
                );
              }
              return null;
            })}
          </svg>

          {doc.elements.map((el) => {
            if (el.type === 'shape') {
              return (
                <div
                  key={el.id}
                  className="el shape"
                  data-el-id={el.id}
                  style={{ left: el.x, top: el.y, width: el.w, height: el.h }}
                >
                  <svg width="100%" height="100%" viewBox={`0 0 ${el.w} ${el.h}`}>
                    <path
                      d={shapePath(el.shape, el.w, el.h, el.radius, el.sides, el.starRatio)}
                      fill={el.fill === 'transparent' ? 'none' : el.fill}
                      stroke={el.stroke}
                      strokeWidth={el.strokeWidth}
                      strokeDasharray={el.dashed ? '7 6' : undefined}
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              );
            }
            if (el.type === 'note') {
              return (
                <NoteView
                  key={el.id}
                  el={el}
                  editing={editingId === el.id}
                  onCommit={(text, height) => commitNote(el.id, text, height)}
                />
              );
            }
            if (el.type === 'image') {
              return (
                <div
                  key={el.id}
                  className={`el image ${el.underlay ? 'underlay' : ''}`}
                  data-el-id={el.id}
                  style={{
                    left: el.x,
                    top: el.y,
                    width: el.w,
                    height: el.h,
                    borderRadius: el.radius,
                    overflow: 'hidden',
                  }}
                >
                  <img src={el.src} alt="" draggable={false} />
                </div>
              );
            }
            if (el.type === 'table') {
              return (
                <TableView
                  key={el.id}
                  el={el}
                  editing={editingId === el.id}
                  background={p.background}
                  onCommit={(rows) => commitTable(el.id, rows)}
                />
              );
            }
            if (el.type === 'code') {
              return (
                <CodeView
                  key={el.id}
                  el={el}
                  editing={editingId === el.id}
                  onCommit={(code) => commitText(el.id, code)}
                />
              );
            }
            if (el.type === 'widget') {
              return <WidgetView key={el.id} el={el} />;
            }
            return null;
          })}

          {doc.elements.map((el) => {
            const bounds = elementBounds(el);
            return (
              <div
                key={`edge-${el.id}`}
                className="el-edge"
                data-el-id={el.id}
                data-el-edge
                style={{
                  left: bounds.x,
                  top: bounds.y,
                  width: Math.max(2, bounds.w),
                  height: Math.max(2, bounds.h),
                }}
              >
                <span className="el-edge-t" />
                <span className="el-edge-r" />
                <span className="el-edge-b" />
                <span className="el-edge-l" />
              </div>
            );
          })}

          {selectedScene && (() => {
            const scene = (doc.scenes ?? []).find((item) => item.id === selectedScene);
            if (!scene) return null;
            return (
              <div
                className="scene-selection"
                data-scene-id={scene.id}
                style={{
                  left: scene.x,
                  top: scene.y,
                  width: scene.w,
                  height: scene.h,
                }}
              >
                <div
                  className="scene-resize-handle"
                  data-scene-handle
                  title={tx('Größe ändern · Shift hält das Format')}
                />
              </div>
            );
          })()}

          {snapGuide && (
            <svg className="canvas-ink canvas-snap" width="1" height="1" aria-hidden="true">
              {snapGuide.x && (
                <line
                  x1={snapGuide.x.at}
                  y1={snapGuide.x.from}
                  x2={snapGuide.x.at}
                  y2={snapGuide.x.to}
                  stroke={p.accent}
                  strokeWidth={1.2}
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {snapGuide.y && (
                <line
                  x1={snapGuide.y.from}
                  y1={snapGuide.y.at}
                  x2={snapGuide.y.to}
                  y2={snapGuide.y.at}
                  stroke={p.accent}
                  strokeWidth={1.2}
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </svg>
          )}

          {selBounds && (
            <>
              <div
                className="move-chip"
                title={tx('Element verschieben')}
                style={{
                  left: selBounds.x,
                  top: selBounds.y > 28 ? selBounds.y - 24 : selBounds.y + 6,
                }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const state = useDocStore.getState();
                  const d = state.doc;
                  if (!d) return;
                  const positions = new Map<string, Point>();
                  for (const el of d.elements) {
                    if (state.selected.includes(el.id)) {
                      positions.set(el.id, { x: el.x, y: el.y });
                    }
                  }
                  if (!positions.size) return;
                  stageRef.current?.setPointerCapture(e.pointerId);
                  gesture.current = {
                    kind: 'drag',
                    startWorld: toWorld(e.clientX, e.clientY),
                    positions,
                    startBounds: selectionBounds(
                      d.elements.filter((el) => state.selected.includes(el.id)),
                    ),
                    recorded: false,
                  };
                }}
              >
                <GripVertical size={12} />
              </div>
              <div
                className={`sel-box ${selectedEls.length > 1 ? 'multi' : ''}`}
                style={{
                  left: selBounds.x,
                  top: selBounds.y,
                  width: selBounds.w,
                  height: selBounds.h,
                }}
              />
              {single && single.type !== 'line' && (
                ['nw', 'ne', 'sw', 'se'].map((corner) => (
                  <div
                    key={corner}
                    className="handle"
                    style={{
                      left:
                        selBounds.x +
                        (corner.includes('e') ? selBounds.w : 0) -
                        4,
                      top:
                        selBounds.y +
                        (corner.includes('s') ? selBounds.h : 0) -
                        4,
                      cursor: `${corner}-resize`,
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const state = useDocStore.getState();
                      state.pushHistory();
                      stageRef.current?.setPointerCapture(e.pointerId);
                      gesture.current = {
                        kind: 'resize',
                        id: single.id,
                        corner,
                        start: {
                          x: single.x,
                          y: single.y,
                          w: single.w,
                          h: single.h,
                        },
                        startWorld: toWorld(e.clientX, e.clientY),
                        stroke:
                          single.type === 'stroke'
                            ? { points: single.points, size: single.size }
                            : undefined,
                      };
                    }}
                  />
                ))
              )}
              {single && (() => {
                const radius = boxRadius(single);
                const shape = single.type === 'shape' ? single : null;
                const hasCount = shape?.shape === 'star' || shape?.shape === 'ngon';
                const cx = selBounds.x + selBounds.w / 2;
                const cy = selBounds.y + selBounds.h / 2;
                return (
                  <>
                    {radius !== null && (
                      <div
                        className={`prop-handle at-right${
                          activeProp === 'radius' ? ' show-label' : ''
                        }`}
                        title={tx('Abrundung ziehen')}
                        style={{
                          left: selBounds.x + selBounds.w - 16 - radius,
                          top: selBounds.y + 14,
                        }}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setActiveProp('radius');
                          const state = useDocStore.getState();
                          state.pushHistory();
                          stageRef.current?.setPointerCapture(e.pointerId);
                          gesture.current = {
                            kind: 'radius',
                            id: single.id,
                            radius,
                            box: { x: single.x, y: single.y, w: single.w, h: single.h },
                            startWorld: toWorld(e.clientX, e.clientY),
                          };
                        }}
                      >
                        <span className="prop-handle-dot" />
                        <span className="prop-handle-label mono">
                          {tx('Abrundung')} {Math.round(radius)}
                        </span>
                      </div>
                    )}
                    {shape?.shape === 'star' && (
                      <div
                        className={`prop-handle${activeProp === 'ratio' ? ' show-label' : ''}`}
                        title={tx('Verhältnis ziehen')}
                        style={{
                          left: cx,
                          top: cy - (selBounds.h / 2) * (shape.starRatio ?? 0.42),
                        }}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setActiveProp('ratio');
                          const state = useDocStore.getState();
                          state.pushHistory();
                          stageRef.current?.setPointerCapture(e.pointerId);
                          gesture.current = { kind: 'star-ratio', id: shape.id, start: shape };
                        }}
                      >
                        <span className="prop-handle-dot" />
                        <span className="prop-handle-label mono">
                          {tx('Verhältnis')} {Math.round((shape.starRatio ?? 0.42) * 100)}%
                        </span>
                      </div>
                    )}
                    {hasCount && shape && (
                      <div
                        className={`prop-handle at-right${
                          activeProp === 'count' ? ' show-label' : ''
                        }`}
                        title={tx(shape.shape === 'star' ? 'Spitzen ziehen' : 'Ecken ziehen')}
                        style={{
                          left:
                            selBounds.x +
                            selBounds.w * (0.5 + ((shape.sides - 3) / 17) * 0.4),
                          top: cy,
                        }}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setActiveProp('count');
                          const state = useDocStore.getState();
                          state.pushHistory();
                          stageRef.current?.setPointerCapture(e.pointerId);
                          gesture.current = {
                            kind: 'shape-count',
                            id: shape.id,
                            start: shape,
                            startWorld: toWorld(e.clientX, e.clientY),
                          };
                        }}
                      >
                        <span className="prop-handle-dot" />
                        <span className="prop-handle-label mono">
                          {tx(shape.shape === 'star' ? 'Spitzen' : 'Ecken')} {shape.sides}
                        </span>
                      </div>
                    )}
                  </>
                );
              })()}
              {single?.type === 'line' && (() => {
                const line = single;
                if (line.vectorPoint) return null;
                const g = lineGeometry(line);
                const nodes = line.nodes ?? [];
                const showBend = nodes.length === 0;
                return (
                  <>
                    {(['start', 'end'] as const).map((which) => {
                      const lx = which === 'start' ? line.x : line.x + line.w;
                      const ly = which === 'start' ? line.y : line.y + line.h;
                      return (
                        <div
                          key={which}
                          className="handle"
                          style={{
                            left: lx - 4,
                            top: ly - 4,
                            borderRadius: '50%',
                            cursor: 'crosshair',
                          }}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            const state = useDocStore.getState();
                            state.pushHistory();
                            stageRef.current?.setPointerCapture(e.pointerId);
                            gesture.current = {
                              kind: 'endpoint',
                              id: line.id,
                              which,
                              start: line,
                            };
                          }}
                        />
                      );
                    })}
                    {showBend && (
                      <div
                        className="handle"
                        title={tx('Biegung ziehen')}
                        style={{
                          left: g.bendX - 5,
                          top: g.bendY - 5,
                          width: 10,
                          height: 10,
                          borderRadius: '50%',
                          background: 'var(--doc-accent)',
                          cursor: 'move',
                        }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const state = useDocStore.getState();
                          state.pushHistory();
                          stageRef.current?.setPointerCapture(e.pointerId);
                          gesture.current = {
                            kind: 'line-bend',
                            id: line.id,
                            start: line,
                          };
                        }}
                      />
                    )}
                    {(() => {
                      const anchors: [number, number][] = [
                        [0, 0],
                        ...nodes,
                        [line.w, line.h],
                      ];
                      const chord = Math.hypot(line.w, line.h) || 1;
                      const nx = -line.h / chord;
                      const ny = line.w / chord;
                      const shift = showBend ? 15 * (line.curve > 0 ? -1 : 1) : 0;
                      return anchors.slice(0, -1).map((a, index) => {
                        const b = anchors[index + 1];
                        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 10) return null;
                        const wx = line.x + (a[0] + b[0]) / 2 + nx * shift;
                        const wy = line.y + (a[1] + b[1]) / 2 + ny * shift;
                        return (
                          <div
                            key={`add-${index}`}
                            className="handle"
                            title={tx('Knoten hinzufügen')}
                            style={{
                              left: wx - 7,
                              top: wy - 7,
                              width: 14,
                              height: 14,
                              display: 'grid',
                              placeItems: 'center',
                              borderRadius: '50%',
                              borderStyle: 'dashed',
                              background: 'var(--doc-bg)',
                              cursor: 'copy',
                              zIndex: 20,
                            }}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              addLineNode(line, index);
                            }}
                          >
                            <Plus size={8} />
                          </div>
                        );
                      });
                    })()}
                    {nodes.map(([nodeX, nodeY], index) => {
                      const isSelectedNode =
                        selectedNode?.id === line.id && selectedNode.index === index;
                      return (
                        <div
                          key={`node-${index}`}
                          className="handle"
                          title={tx('Knoten auswählen und ziehen · Doppelklick entfernt')}
                          style={{
                            left: line.x + nodeX - (isSelectedNode ? 8 : 7),
                            top: line.y + nodeY - (isSelectedNode ? 8 : 7),
                            width: isSelectedNode ? 16 : 14,
                            height: isSelectedNode ? 16 : 14,
                            borderRadius: '50%',
                            background: isSelectedNode
                              ? 'var(--doc-bg)'
                              : 'var(--doc-accent)',
                            borderColor: isSelectedNode
                              ? 'var(--doc-accent)'
                              : 'var(--doc-bg)',
                            borderWidth: isSelectedNode ? 2 : 1,
                            cursor: 'move',
                            zIndex: 22,
                          }}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            const state = useDocStore.getState();
                            state.selectNode(line.id, index);
                            if (!state.inspectorOpen) state.toggleInspector();
                            state.pushHistory();
                            stageRef.current?.setPointerCapture(e.pointerId);
                            gesture.current = {
                              kind: 'line-node',
                              id: line.id,
                              index,
                              start: line,
                            };
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            removeLineNode(line, index);
                          }}
                        />
                      );
                    })}
                  </>
                );
              })()}
            </>
          )}

          <svg
            className="canvas-ink canvas-draft"
            width="1"
            height="1"
            style={{ position: 'absolute', overflow: 'visible' }}
            aria-hidden
          >
            <path
              ref={draftPathRef}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>

          {draftRect && (
            <div
              className="el shape"
              style={{
                left: draftRect.x,
                top: draftRect.y,
                width: Math.max(2, draftRect.w),
                height: Math.max(2, draftRect.h),
                opacity: 0.65,
                pointerEvents: 'none',
              }}
            >
              <svg
                width="100%"
                height="100%"
                viewBox={`0 0 ${Math.max(2, draftRect.w)} ${Math.max(2, draftRect.h)}`}
              >
                <path
                  d={shapePath(
                    style.shape,
                    Math.max(2, draftRect.w),
                    Math.max(2, draftRect.h),
                    12,
                    style.shape === 'star' ? 5 : 6,
                  )}
                  fill={style.fill}
                  stroke={style.stroke}
                  strokeWidth={style.strokeWidth}
                  strokeDasharray="5 4"
                />
              </svg>
            </div>
          )}

          {draftLine && (
            <svg
              className="canvas-ink"
              width="1"
              height="1"
              style={{ position: 'absolute', overflow: 'visible' }}
            >
              <line
                x1={draftLine.x}
                y1={draftLine.y}
                x2={draftLine.x + draftLine.w}
                y2={draftLine.y + draftLine.h}
                stroke={style.penColor}
                strokeWidth={style.strokeWidth}
                strokeDasharray="6 4"
              />
            </svg>
          )}

          {vectorPreview && (
            <svg
              className="canvas-ink"
              width="1"
              height="1"
              style={{ position: 'absolute', overflow: 'visible' }}
            >
              <path
                d={vectorPreview.path}
                fill="none"
                stroke={style.penColor}
                strokeWidth={Math.max(1, style.strokeWidth)}
                strokeDasharray="5 4"
                strokeLinejoin="miter"
              />
              {vectorDraft?.map((point, index) => (
                <circle
                  key={index}
                  cx={point.x}
                  cy={point.y}
                  r={index === 0 && vectorDraft.length > 2 ? 6 : 4}
                  fill={index === 0 ? p.accent : p.background}
                  stroke={style.penColor}
                  strokeWidth={1.4}
                />
              ))}
            </svg>
          )}

          {lasso && lasso.length > 1 && (
            <svg className="canvas-ink canvas-lasso" width="1" height="1">
              <path
                d={`M ${lasso.map((point) => `${point.x} ${point.y}`).join(' L ')}${
                  lasso.length > 2 ? ' Z' : ''
                }`}
              />
            </svg>
          )}
        </div>

        {tool === 'connect' && fromEl && (
          <div className="connect-hint">
            <span style={{ color: 'var(--accent)' }}>{tx('Verbinden:')}</span>{' '}
            {tx('zweites Element anklicken · ESC abbrechen')}
          </div>
        )}

        {tool === 'vector' && (
          <div className="connect-hint">
            <span style={{ color: 'var(--accent)' }}>{tx('Vektor:')}</span>{' '}
            {tx('Klicken: Punkt oder Pfad · Ziehen: Linie · Erster Punkt schließt · Doppelklick beendet')}
          </div>
        )}

        <div className="canvas-zoom zoom-chip">
          <button
            className="iconbtn"
            onClick={() => {
              const state = useDocStore.getState();
              state.setView({ zoom: state.doc!.view.zoom / 1.2 });
            }}
            title={tx('Herauszoomen')}
          >
            <ZoomOut />
          </button>
          <span className="zval">{Math.round(view.zoom * 100)}%</span>
          <button
            className="iconbtn"
            onClick={() => {
              const state = useDocStore.getState();
              state.setView({ zoom: state.doc!.view.zoom * 1.2 });
            }}
            title={tx('Hineinzoomen')}
          >
            <ZoomIn />
          </button>
          <button className="iconbtn" onClick={fit} title={tx('Einpassen (⌘0)')}>
            <Maximize />
          </button>
          <button
            className={`iconbtn ${rulers ? 'on' : ''}`}
            onClick={() => setRulers((value) => !value)}
            title={tx('Lineale')}
            aria-pressed={rulers}
          >
            <Ruler />
          </button>
          <span className="zoom-sep" />
          <span ref={coordRef} className="zoom-pos mono">
            x — · y —
          </span>
          <span className="zoom-sep" />
          <button
            className="iconbtn"
            disabled={!(doc.scenes ?? []).some((scene) => !scene.excluded)}
            onClick={() => {
              setPresentFrom(selectedScene);
              setPresenting(true);
            }}
            title={tx('Szenen präsentieren')}
          >
            <Play />
          </button>
        </div>

        <div className="tool-rail">
          {TOOLS.map((t) => (
            <div key={t.id} style={{ position: 'relative' }}>
              <button
                className={`tool ${tool === t.id ? 'on' : ''}`}
                onClick={() => {
                  setTool(t.id);
                  if (t.id === 'shape') setFlyout(flyout === 'shape' ? null : 'shape');
                }}
                title={`${tx(t.label)} (${t.key})`}
              >
                {t.icon}
                <span className="rail-tip">
                  {tx(t.label)} <span style={{ opacity: 0.4 }}>{t.key}</span>
                </span>
              </button>
              {t.id === 'shape' && flyout === 'shape' && (
                <div className="shape-flyout">
                  {SHAPE_OPTIONS.map((s) => (
                    <button
                      key={s.id}
                      className={style.shape === s.id ? 'on' : ''}
                      title={tx(s.label)}
                      onClick={() => {
                        setStyle({ shape: s.id });
                        setTool('shape');
                        setFlyout(null);
                      }}
                    >
                      <svg viewBox="0 0 20 20">
                        <path d={s.path} fill="none" stroke="currentColor" strokeWidth="1.3" />
                      </svg>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          <div style={{ position: 'relative' }}>
            <button
              className="tool"
              title={tx('Einfügen')}
              onClick={() => setFlyout(flyout === 'insert' ? null : 'insert')}
            >
              <Plus />
              <span className="rail-tip">{tx('Einfügen')}</span>
            </button>
          </div>
          <button
            className="tool"
            onClick={addSceneFromView}
            title={tx('Neue Szene aus der aktuellen Ansicht')}
          >
            <Clapperboard />
            <span className="rail-tip">{tx('Neue Szene')}</span>
          </button>
        </div>

        {flyout === 'insert' && (
          <InsertMenu
            onInsert={(kind) => {
              if (kind === 'note' || kind === 'table' || kind === 'code') {
                insertAtCenter(kind);
              } else {
                insertWidget(kind);
              }
            }}
            onImage={() => {
              imagePos.current = worldCenter();
              fileInput.current?.click();
              setFlyout(null);
            }}
          />
        )}

        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleImageFile(f);
            e.target.value = '';
          }}
        />
      </div>

      <Inspector />

      {mediaFor && (
        <MediaSourceDialog
          kind="image"
          onClose={() => setMediaFor(null)}
          onPick={(src) => {
            useDocStore.getState().updateElement(mediaFor, { src }, true);
            setMediaFor(null);
          }}
        />
      )}

      {contextMenu && (
        <div
          className="ctx-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {selected.length > 0 ? (
            <>
              <button
                className="menu-item"
                onClick={() => {
                  useDocStore.getState().duplicateSelected();
                  setContextMenu(null);
                }}
              >
                <Copy /> {tx('Duplizieren')}
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  useDocStore.getState().reorderSelected('front');
                  setContextMenu(null);
                }}
              >
                <ArrowUp /> {tx('Nach vorn')}
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  useDocStore.getState().reorderSelected('back');
                  setContextMenu(null);
                }}
              >
                <ArrowDown /> {tx('Nach hinten')}
              </button>
              {single?.type === 'table' && (
                <>
                  <div className="menu-sep" />
                  <button
                    className="menu-item"
                    onClick={() => {
                      useDocStore.getState().updateElement(single.id, addTableRow(single), true);
                      setContextMenu(null);
                    }}
                  >
                    <Table2 /> {tx('Zeile hinzufügen')}
                  </button>
                  <button
                    className="menu-item"
                    onClick={() => {
                      useDocStore.getState().updateElement(single.id, addTableColumn(single), true);
                      setContextMenu(null);
                    }}
                  >
                    <Table2 /> {tx('Spalte hinzufügen')}
                  </button>
                </>
              )}
              <div className="menu-sep" />
              <button
                className="menu-item danger"
                onClick={() => {
                  useDocStore.getState().deleteSelected();
                  setContextMenu(null);
                }}
              >
                <Trash2 /> {tx('Löschen')}
              </button>
            </>
          ) : (
            <>
              <button
                className="menu-item"
                onClick={() => {
                  useDocStore.getState().selectAll();
                  setContextMenu(null);
                }}
              >
                {tx('Alles auswählen')}
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  fit();
                  setContextMenu(null);
                }}
              >
                <Maximize /> {tx('Einpassen')}
              </button>
            </>
          )}
        </div>
      )}

      {flyout && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 20 }}
          onClick={() => setFlyout(null)}
        />
      )}
    </div>
  );
}

function NoteView({
  el,
  editing,
  onCommit,
}: {
  el: NoteElement;
  editing: boolean;
  onCommit: (text: string, height: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node || !editing) return;
    node.textContent = el.text;
    const focus = () => {
      if (!ref.current) return;
      ref.current.focus();
      const range = document.createRange();
      range.selectNodeContents(ref.current);
      range.collapse(false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    };
    focus();
    const raf = requestAnimationFrame(focus);
    return () => cancelAnimationFrame(raf);
    // Text changes while typing must not reset the caret.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  return (
    <div
      ref={ref}
      className={`el note ${editing ? 'editing' : ''}`}
      data-el-id={el.id}
      contentEditable={editing}
      suppressContentEditableWarning
      spellCheck={false}
      onBlur={(event) =>
        onCommit(event.currentTarget.innerText, event.currentTarget.scrollHeight)
      }
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
      style={{
        left: el.x,
        top: el.y,
        width: el.w,
        minHeight: el.h,
        height: editing ? 'auto' : el.h,
        padding: el.padding,
        borderRadius: el.radius,
        background: el.fill === 'transparent' ? 'transparent' : el.fill,
        color: el.color,
        fontFamily: `"${el.fontFamily}", system-ui, sans-serif`,
        fontSize: el.fontSize,
        lineHeight: 1.32,
        fontWeight: el.bold ? 700 : 400,
        fontStyle: el.italic ? 'italic' : 'normal',
        textAlign: el.align,
        border: el.border ? `1px solid ${el.color}2e` : 'none',
        overflow: editing ? 'visible' : 'hidden',
        zIndex: editing ? 30 : undefined,
      }}
    >
      {editing ? null : el.text}
    </div>
  );
}

function TableView({
  el,
  editing,
  background,
  onCommit,
}: {
  el: TableElement;
  editing: boolean;
  background: string;
  onCommit: (rows: string[][]) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current || !editing) return;
    const first = ref.current.querySelector<HTMLElement>('[contenteditable="true"]');
    first?.focus();
  }, [editing]);

  const commit = (node: HTMLDivElement) => {
    const rows = [...node.querySelectorAll('tr')].map((tr) =>
      [...tr.children].map((cell) => (cell as HTMLElement).innerText),
    );
    onCommit(rows);
  };

  return (
    <div
      ref={ref}
      className={`el table-el ${editing ? 'editing' : ''}`}
      data-el-id={el.id}
      style={{
        left: el.x,
        top: el.y,
        width: el.w,
        height: el.h,
        color: el.color,
        fontSize: el.fontSize,
        background: el.fill === 'transparent' ? background : el.fill,
        borderRadius: el.radius ?? 8,
        overflow: 'hidden',
        zIndex: editing ? 30 : undefined,
      }}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        commit(event.currentTarget);
      }}
    >
      <table>
        <tbody>
          {el.rows.map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) => {
                const Cell = el.header && ri === 0 ? 'th' : 'td';
                return (
                  <Cell
                    key={ci}
                    style={{ borderColor: `${el.stroke}55` }}
                    contentEditable={editing}
                    suppressContentEditableWarning
                    spellCheck={false}
                    onKeyDown={(event: React.KeyboardEvent<HTMLElement>) => {
                      if (event.key === 'Escape') {
                        event.preventDefault();
                        event.currentTarget.blur();
                      }
                    }}
                  >
                    {cell}
                  </Cell>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CodeView({
  el,
  editing,
  onCommit,
}: {
  el: CodeElement;
  editing: boolean;
  onCommit: (code: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1400);
    return () => clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    const node = ref.current;
    if (!node || !editing) return;
    node.textContent = el.code;
    node.focus();
    const range = document.createRange();
    range.selectNodeContents(node);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  return (
    <div
      className={`el code-el ${editing ? 'editing' : ''}`}
      data-el-id={el.id}
      style={{
        left: el.x,
        top: el.y,
        width: el.w,
        height: el.h,
        background: el.fill,
        color: el.color,
        fontSize: el.fontSize,
        borderRadius: el.radius ?? 10,
        zIndex: editing ? 30 : undefined,
      }}
    >
      <div className="code-head" contentEditable={false}>
        <span className="code-lang">{el.language?.trim() || 'Code'}</span>
        <button
          className={`code-copy ${copied ? 'done' : ''}`}
          title={copied ? 'Kopiert' : 'Code kopieren'}
          onClick={async (event) => {
            event.stopPropagation();
            if (await copyText(el.code)) setCopied(true);
          }}
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
        </button>
      </div>
      <div
        ref={ref}
        className="code-body"
        contentEditable={editing}
        suppressContentEditableWarning
        spellCheck={false}
        onBlur={(event) => onCommit(event.currentTarget.innerText)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.currentTarget.blur();
          }
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      >
        {editing ? null : el.code}
      </div>
    </div>
  );
}
