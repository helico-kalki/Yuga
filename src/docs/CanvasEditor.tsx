import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Code2,
  Copy,
  Eraser,
  Hand,
  Highlighter,
  Image as ImageIcon,
  Link2,
  Maximize,
  Minus,
  MousePointer2,
  PenTool,
  Plus,
  Square,
  Table2,
  Trash2,
  Type,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { paletteById } from '../lib/palettes';
import { clamp, uid } from '../lib/utils';
import { Inspector } from './Inspector';
import { useDocStore, type Tool } from './store';
import { isTextual } from './types';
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
} from './types';
import {
  arrowHead,
  connectionGeometry,
  elementBounds,
  lineControls,
  shapePath,
  strokePath,
} from './geometry';

type Point = { x: number; y: number };

type Gesture =
  | { kind: 'pan'; startClient: Point; startView: Point & { zoom: number } }
  | {
      kind: 'drag';
      startWorld: Point;
      positions: Map<string, Point>;
      recorded: boolean;
    }
  | { kind: 'marquee'; start: Point; additive: boolean }
  | { kind: 'draw'; points: [number, number][]; tool: 'pen' | 'marker' }
  | { kind: 'shape'; start: Point; shape: ShapeKind }
  | { kind: 'line'; start: Point }
  | { kind: 'erase'; ids: Set<string> }
  | {
      kind: 'resize';
      id: string;
      corner: string;
      start: { x: number; y: number; w: number; h: number };
      startWorld: Point;
    }
  | { kind: 'endpoint'; id: string; which: 'start' | 'end'; start: LineElement };

const TOOLS: { id: Tool; label: string; icon: React.ReactNode; key: string }[] = [
  { id: 'select', label: 'Auswahl', icon: <MousePointer2 />, key: 'V' },
  { id: 'hand', label: 'Verschieben', icon: <Hand />, key: 'H' },
  { id: 'pen', label: 'Stift', icon: <PenTool />, key: 'P' },
  { id: 'marker', label: 'Marker', icon: <Highlighter />, key: 'M' },
  { id: 'eraser', label: 'Radierer', icon: <Eraser />, key: 'E' },
  { id: 'line', label: 'Linie', icon: <Minus />, key: 'L' },
  { id: 'shape', label: 'Form', icon: <Square />, key: 'R' },
  { id: 'note', label: 'Notiz', icon: <Type />, key: 'T' },
  { id: 'image', label: 'Bild', icon: <ImageIcon />, key: 'I' },
  { id: 'connect', label: 'Verbinden', icon: <Link2 />, key: 'C' },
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
  const doc = useDocStore((s) => s.doc)!;
  const tool = useDocStore((s) => s.tool);
  const setTool = useDocStore((s) => s.setTool);
  const style = useDocStore((s) => s.style);
  const setStyle = useDocStore((s) => s.setStyle);
  const selected = useDocStore((s) => s.selected);
  const connectingFrom = useDocStore((s) => s.connectingFrom);
  const view = doc.view;
  const p = paletteById(paletteId);

  const stageRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const clipboard = useRef<DocElement[]>([]);
  const imagePos = useRef<Point>({ x: 300, y: 300 });
  const fileInput = useRef<HTMLInputElement>(null);

  const [space, setSpace] = useState(false);
  const [draftPoints, setDraftPoints] = useState<[number, number][] | null>(null);
  const [draftRect, setDraftRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [draftLine, setDraftLine] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [flyout, setFlyout] = useState<'shape' | 'insert' | null>(null);
  const [connectCursor, setConnectCursor] = useState<Point | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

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

  /* wheel: pan / zoom ------------------------------------- */
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (e: WheelEvent) => {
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
        state.select([]);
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
        h: 'hand',
        p: 'pen',
        m: 'marker',
        e: 'eraser',
        l: 'line',
        r: 'shape',
        t: 'note',
        i: 'image',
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
      fill: style.fill === 'transparent' ? 'transparent' : style.fill,
      radius: 12,
      padding: 16,
      align: 'left',
      bold: false,
      italic: false,
      border: style.fill !== 'transparent',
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
      radius: 12,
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
    };
    useDocStore.getState().addElement(el);
    setTool('select');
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
        code: '// Doc · Code\nexport function idee() {\n  return "Platz für Gedanken";\n}',
        language: 'typescript',
        fontSize: 12.5,
        fill: '#111111',
        color: '#e8e8e8',
      };
      useDocStore.getState().addElement(el);
    } else {
      createNote(c);
    }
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
    if (e.button === 2) return;
    const stage = stageRef.current;
    if (!stage) return;
    const target = e.target as HTMLElement;
    if (target.closest('[contenteditable="true"]')) return;
    if (target.closest('button,input,select')) return;
    const state = useDocStore.getState();
    const d = state.doc;
    if (!d) return;
    const world = toWorld(e.clientX, e.clientY);
    const targetId = target.closest('[data-el-id]')?.getAttribute('data-el-id') ?? null;
    const currentTool = state.tool;

    if (currentTool === 'hand' || space || e.button === 1) {
      stage.setPointerCapture(e.pointerId);
      gesture.current = {
        kind: 'pan',
        startClient: { x: e.clientX, y: e.clientY },
        startView: { x: d.view.x, y: d.view.y, zoom: d.view.zoom },
      };
      return;
    }

    if (currentTool === 'select') {
      if (targetId) {
        const exists = d.elements.some((el) => el.id === targetId);
        if (!exists) return;
        let ids = state.selected;
        if (e.shiftKey) {
          ids = ids.includes(targetId)
            ? ids.filter((id) => id !== targetId)
            : [...ids, targetId];
        } else if (!ids.includes(targetId)) {
          ids = [targetId];
        }
        state.select(ids);
        const positions = new Map<string, Point>();
        for (const el of d.elements) {
          if (ids.includes(el.id)) positions.set(el.id, { x: el.x, y: el.y });
        }
        stage.setPointerCapture(e.pointerId);
        gesture.current = { kind: 'drag', startWorld: world, positions, recorded: false };
        return;
      }
      if (!e.shiftKey) state.select([]);
      stage.setPointerCapture(e.pointerId);
      gesture.current = { kind: 'marquee', start: world, additive: e.shiftKey };
      setMarquee({ x: world.x, y: world.y, w: 0, h: 0 });
      return;
    }

    if (currentTool === 'pen' || currentTool === 'marker') {
      stage.setPointerCapture(e.pointerId);
      const points: [number, number][] = [[world.x, world.y]];
      gesture.current = { kind: 'draw', points, tool: currentTool };
      setDraftPoints(points);
      return;
    }

    if (currentTool === 'eraser') {
      stage.setPointerCapture(e.pointerId);
      const ids = new Set<string>();
      eraseAt(world, ids);
      gesture.current = { kind: 'erase', ids };
      return;
    }

    if (currentTool === 'line') {
      stage.setPointerCapture(e.pointerId);
      gesture.current = { kind: 'line', start: world };
      setDraftLine({ x: world.x, y: world.y, w: 0, h: 0 });
      return;
    }

    if (currentTool === 'shape') {
      stage.setPointerCapture(e.pointerId);
      gesture.current = { kind: 'shape', start: world, shape: style.shape };
      setDraftRect({ x: world.x, y: world.y, w: 0, h: 0 });
      return;
    }

    if (currentTool === 'note') {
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

    if (state.tool === 'connect' && state.connectingFrom) {
      setConnectCursor(world);
    } else if (connectCursor) {
      setConnectCursor(null);
    }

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
        for (const [id, pos] of g.positions) {
          state.updateElement(id, {
            x: Math.round(pos.x + dx),
            y: Math.round(pos.y + dy),
          });
        }
        break;
      }
      case 'marquee': {
        const rect = {
          x: Math.min(g.start.x, world.x),
          y: Math.min(g.start.y, world.y),
          w: Math.abs(world.x - g.start.x),
          h: Math.abs(world.y - g.start.y),
        };
        setMarquee(rect);
        break;
      }
      case 'draw': {
        const last = g.points[g.points.length - 1];
        if (Math.hypot(world.x - last[0], world.y - last[1]) > 1.4) {
          g.points.push([world.x, world.y]);
          setDraftPoints([...g.points]);
        }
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
        state.updateElement(g.id, {
          x: Math.round(x),
          y: Math.round(y),
          w: Math.round(w),
          h: Math.round(h),
        });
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
    }
  };

  const onPointerUp = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    const state = useDocStore.getState();
    const doc = state.doc!;

    switch (g.kind) {
      case 'marquee': {
        const rect = marquee;
        setMarquee(null);
        if (!rect) return;
        const ids = doc.elements
          .filter((el) => {
            const b = elementBounds(el);
            return (
              b.x < rect.x + rect.w &&
              b.x + b.w > rect.x &&
              b.y < rect.y + rect.h &&
              b.y + b.h > rect.y
            );
          })
          .map((el) => el.id);
        state.select(ids, g.additive);
        break;
      }
      case 'draw': {
        setDraftPoints(null);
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
          color: style.penColor,
          size: g.tool === 'marker' ? style.penSize * 3 : style.penSize,
          mode: g.tool,
          alpha: g.tool === 'marker' ? 0.32 : 1,
        };
        state.addElement(el);
        break;
      }
      case 'shape': {
        const rect = draftRect;
        setDraftRect(null);
        if (rect) createShape({ x: rect.x, y: rect.y, w: rect.w, h: rect.h });
        break;
      }
      case 'line': {
        const line = draftLine;
        setDraftLine(null);
        if (line && Math.hypot(line.w, line.h) > 6)
          createLine({ x: line.x, y: line.y }, { x: line.x + line.w, y: line.y + line.h });
        break;
      }
      case 'erase': {
        if (g.ids.size) state.deleteElements([...g.ids]);
        break;
      }
    }
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    // Pointer capture retargets the native dblclick to the stage, so hit-test
    // by pointer position instead of trusting the event target.
    const pointHit =
      (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null) ?? null;
    const targetId = (pointHit ?? (e.target as HTMLElement))
      .closest('[data-el-id]')
      ?.getAttribute('data-el-id');
    if (!targetId) return;
    const el = useDocStore.getState().doc!.elements.find((x) => x.id === targetId);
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

  const stageCursor =
    tool === 'pen' || tool === 'marker' || tool === 'line' || tool === 'shape'
      ? 'crosshair'
      : tool === 'note'
        ? 'text'
        : tool === 'hand' || space
          ? 'grab'
          : 'default';

  const fromEl = connectingFrom
    ? doc.elements.find((el) => el.id === connectingFrom)
    : null;

  return (
    <div className="doc-body">
      <div
        className={`canvas-stage grid ${tool === 'hand' || space ? 'panning' : ''}`}
        ref={stageRef}
        style={{
          background: p.background,
          cursor: stageCursor,
          ['--doc-ink' as string]: p.ink,
          ['--doc-accent' as string]: p.accent,
          ['--doc-bg' as string]: p.background,
          ['--grid-size' as string]: `${24 * view.zoom}px`,
          ['--grid-x' as string]: `${view.x % (24 * view.zoom)}px`,
          ['--grid-y' as string]: `${view.y % (24 * view.zoom)}px`,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onDoubleClick}
        onContextMenu={onContextMenu}
      >
        <div
          className="canvas-world"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}
        >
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
                const pts = el.points.map(
                  ([x, y]) => [x + el.x, y + el.y] as [number, number],
                );
                return (
                  <path
                    key={el.id}
                    d={strokePath(pts)}
                    fill="none"
                    stroke={el.color}
                    strokeOpacity={el.alpha}
                    strokeWidth={el.size}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{ pointerEvents: 'none' }}
                  />
                );
              }
              if (el.type === 'line') {
                const { x1, y1, x2, y2, cx, cy } = lineControls(el);
                const endAngle = Math.atan2(y2 - cy, x2 - cx);
                const startAngle = Math.atan2(cy - y1, cx - x1);
                return (
                  <g key={el.id} style={{ pointerEvents: 'none' }}>
                    <path
                      d={`M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`}
                      fill="none"
                      stroke={el.color}
                      strokeWidth={el.width}
                      strokeDasharray={el.dashed ? '7 6' : undefined}
                      strokeLinecap="round"
                    />
                    {el.endArrow && (
                      <path
                        d={arrowHead(x2, y2, endAngle, 8 + el.width * 1.4)}
                        fill={el.color}
                      />
                    )}
                    {el.startArrow && (
                      <path
                        d={arrowHead(x1, y1, startAngle, 8 + el.width * 1.4)}
                        fill={el.color}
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
                      d={shapePath(el.shape, el.w, el.h, el.radius, el.sides)}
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
                  className="el image"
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
            return null;
          })}

          {selBounds && (
            <>
              <div
                className={`sel-box ${selectedEls.length > 1 ? 'multi' : ''}`}
                style={{
                  left: selBounds.x,
                  top: selBounds.y,
                  width: selBounds.w,
                  height: selBounds.h,
                }}
              />
              {single && single.type !== 'stroke' && single.type !== 'line' && (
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
                      };
                    }}
                  />
                ))
              )}
              {single?.type === 'line' && (
                <>
                  {(['start', 'end'] as const).map((which) => {
                    const lx = which === 'start' ? single.x : single.x + single.w;
                    const ly = which === 'start' ? single.y : single.y + single.h;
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
                            id: single.id,
                            which,
                            start: single,
                          };
                        }}
                      />
                    );
                  })}
                </>
              )}
            </>
          )}

          {draftPoints && (
            <svg
              className="canvas-ink"
              width="1"
              height="1"
              style={{ position: 'absolute', overflow: 'visible' }}
            >
              <path
                d={strokePath(draftPoints)}
                fill="none"
                stroke={style.penColor}
                strokeOpacity={tool === 'marker' ? 0.32 : 1}
                strokeWidth={tool === 'marker' ? style.penSize * 3 : style.penSize}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}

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

          {marquee && (
            <div
              className="marquee"
              style={{
                left: marquee.x,
                top: marquee.y,
                width: marquee.w,
                height: marquee.h,
              }}
            />
          )}
        </div>

        {doc.elements.length === 0 && (
          <div className="canvas-empty-hint" style={{ color: p.ink }}>
            Leere Fläche
            <br />
            Stift, Form oder Notiz wählen
            <br />
            und einfach beginnen
          </div>
        )}

        {tool === 'connect' && fromEl && (
          <div className="connect-hint">
            <span style={{ color: 'var(--accent)' }}>Verbinden:</span> zweites
            Element anklicken · ESC abbrechen
          </div>
        )}

        <div className="canvas-zoom">
          <button
            className="iconbtn"
            onClick={() => {
              const state = useDocStore.getState();
              state.setView({ zoom: state.doc!.view.zoom / 1.2 });
            }}
            title="Herauszoomen"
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
            title="Hineinzoomen"
          >
            <ZoomIn />
          </button>
          <button className="iconbtn" onClick={fit} title="Einpassen (⌘0)">
            <Maximize />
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
                  if (t.id === 'image') {
                    imagePos.current = worldCenter();
                    fileInput.current?.click();
                  }
                }}
                title={`${t.label} (${t.key})`}
              >
                {t.icon}
                <span className="rail-tip">
                  {t.label} <span style={{ opacity: 0.4 }}>{t.key}</span>
                </span>
              </button>
              {t.id === 'shape' && flyout === 'shape' && (
                <div className="shape-flyout">
                  {SHAPE_OPTIONS.map((s) => (
                    <button
                      key={s.id}
                      className={style.shape === s.id ? 'on' : ''}
                      title={s.label}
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
          <div className="rail-sep" />
          <div style={{ position: 'relative' }}>
            <button
              className="tool"
              title="Einfügen"
              onClick={() => setFlyout(flyout === 'insert' ? null : 'insert')}
            >
              <Plus />
              <span className="rail-tip">Einfügen</span>
            </button>
            {flyout === 'insert' && (
              <div className="shape-flyout" style={{ gridTemplateColumns: '1fr', width: 168 }}>
                <button
                  style={{ width: '100%', justifyContent: 'flex-start', gap: 8, padding: '0 8px', fontSize: 11 }}
                  onClick={() => insertAtCenter('table')}
                >
                  <Table2 size={13} /> Tabelle
                </button>
                <button
                  style={{ width: '100%', justifyContent: 'flex-start', gap: 8, padding: '0 8px', fontSize: 11 }}
                  onClick={() => insertAtCenter('code')}
                >
                  <Code2 size={13} /> Codeblock
                </button>
                <button
                  style={{ width: '100%', justifyContent: 'flex-start', gap: 8, padding: '0 8px', fontSize: 11 }}
                  onClick={() => insertAtCenter('note')}
                >
                  <Type size={13} /> Notiz
                </button>
              </div>
            )}
          </div>
        </div>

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
                <Copy /> Duplizieren
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  useDocStore.getState().reorderSelected('front');
                  setContextMenu(null);
                }}
              >
                <ArrowUp /> Nach vorn
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  useDocStore.getState().reorderSelected('back');
                  setContextMenu(null);
                }}
              >
                <ArrowDown /> Nach hinten
              </button>
              <div className="menu-sep" />
              <button
                className="menu-item danger"
                onClick={() => {
                  useDocStore.getState().deleteSelected();
                  setContextMenu(null);
                }}
              >
                <Trash2 /> Löschen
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
                Alles auswählen
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  fit();
                  setContextMenu(null);
                }}
              >
                <Maximize /> Einpassen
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
        fontFamily: `"${el.fontFamily}", Inter, sans-serif`,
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
      ref={ref}
      className={`el code-el ${editing ? 'editing' : ''}`}
      data-el-id={el.id}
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
      style={{
        left: el.x,
        top: el.y,
        width: el.w,
        height: el.h,
        background: el.fill,
        color: el.color,
        fontSize: el.fontSize,
        zIndex: editing ? 30 : undefined,
      }}
    >
      {editing ? null : el.code}
    </div>
  );
}
