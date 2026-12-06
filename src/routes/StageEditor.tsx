import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Circle,
  Download,
  Image as ImageIcon,
  Maximize,
  Minus,
  MousePointer2,
  PanelRight,
  Play,
  Redo2,
  Square,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { paletteById, usePalettes } from '../lib/palettes';
import { getFile, putFile, type WorkspaceFile } from '../lib/storage';
import { download, slugify } from '../lib/utils';
import { toast } from '../lib/toast';
import { elementBounds } from '../docs/geometry';
import type {
  DocElement,
  LineElement,
  NoteElement,
  ShapeElement,
  ShapeKind,
} from '../docs/types';
import { useStage, type StageTool } from '../stage/store';
import { SlideView } from '../stage/SlideView';
import { StageInspector } from '../stage/StageInspector';
import { Presenter } from '../stage/Presenter';
import { deckHtml, deckJson } from '../stage/export';
import { printHtml } from '../docs/export';
import { SLIDE_H, SLIDE_W, type StageDeck, type StageSlide } from '../stage/types';
import { tr } from '../lib/i18n';
import { deckExcerpt } from '../stage/model';

type SaveState = 'saved' | 'saving' | 'dirty';
type Point = { x: number; y: number };
type Rect = { x: number; y: number; w: number; h: number };

type Gesture =
  | {
      kind: 'move';
      start: Point;
      origins: Map<string, Point>;
      recorded: boolean;
    }
  | {
      kind: 'resize';
      id: string;
      corner: string;
      start: Rect;
      recorded: boolean;
    }
  | { kind: 'shape'; start: Point; shape: ShapeKind; current: Point }
  | { kind: 'line'; start: Point; current: Point }
  | { kind: 'text'; start: Point }
  | { kind: 'pan'; startClient: Point; startPan: Point }
  | { kind: 'marquee'; start: Point; current: Point; additive: boolean; base: string[] };

const TOOLS: { id: StageTool; label: string; key: string; icon: React.ReactNode }[] = [
  { id: 'select', label: 'Auswahl', key: 'V', icon: <MousePointer2 /> },
  { id: 'text', label: 'Text', key: 'T', icon: <Type /> },
  { id: 'rect', label: 'Rechteck', key: 'R', icon: <Square /> },
  { id: 'ellipse', label: 'Ellipse', key: 'E', icon: <Circle /> },
  { id: 'line', label: 'Linie', key: 'L', icon: <Minus /> },
  { id: 'image', label: 'Bild', key: 'I', icon: <ImageIcon /> },
];

const norm = (a: Point, b: Point): Rect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(b.x - a.x),
  h: Math.abs(b.y - a.y),
});

export function StageEditor() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const file = useStage((s) => s.file);
  const deck = useStage((s) => s.deck);
  const title = useStage((s) => s.title);
  const dirty = useStage((s) => s.dirty);
  const loading = useStage((s) => s.loading);
  const notFound = useStage((s) => s.notFound);
  const current = useStage((s) => s.current);
  const selected = useStage((s) => s.selected);
  const tool = useStage((s) => s.tool);
  const inspectorOpen = useStage((s) => s.inspectorOpen);
  const undo = useStage((s) => s.undo);
  const redo = useStage((s) => s.redo);
  const setTitle = useStage((s) => s.setTitle);
  const setTool = useStage((s) => s.setTool);
  const setCurrent = useStage((s) => s.setCurrent);
  const addSlide = useStage((s) => s.addSlide);
  const duplicateSlide = useStage((s) => s.duplicateSlide);
  const deleteSlide = useStage((s) => s.deleteSlide);
  const moveSlide = useStage((s) => s.moveSlide);
  const toggleInspector = useStage((s) => s.toggleInspector);
  /* Re-render the deck when a custom palette is edited. */
  usePalettes();

  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [dragSlide, setDragSlide] = useState<number | null>(null);
  const [overSlide, setOverSlide] = useState<number | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [fitScale, setFitScale] = useState(0.6);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [space, setSpace] = useState(false);
  const panRef = useRef(pan);
  const zoomRef = useRef(zoom);
  const fitRef = useRef(fitScale);
  const spaceRef = useRef(false);
  panRef.current = pan;
  zoomRef.current = zoom;
  fitRef.current = fitScale;
  spaceRef.current = space;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ shape: ShapeKind | 'line'; rect: Rect } | null>(null);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [guides, setGuides] = useState({ v: false, h: false });

  const viewportRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const presentingRef = useRef(false);
  presentingRef.current = presenting;

  const scale = Math.max(0.08, fitScale * zoom);

  /* loading + persistence ----------------------------------- */
  const saveNow = async () => {
    const state = useStage.getState();
    if (!state.file || !state.deck) return;
    const snapshotDeck = state.deck;
    const snapshotTitle = state.title;
    const latest: WorkspaceFile<StageDeck> = {
      ...state.file,
      name: snapshotTitle,
      kind: 'stage.deck',
      data: snapshotDeck,
      meta: {
        ...state.file.meta,
        slides: snapshotDeck.slides.length,
        theme: snapshotDeck.theme,
        excerpt: deckExcerpt(snapshotDeck),
      },
    };
    await putFile(latest);
    const now = useStage.getState();
    if (now.deck === snapshotDeck && now.title === snapshotTitle) {
      useStage.setState({ dirty: false, file: { ...latest, updatedAt: Date.now() } });
      setSaveState('saved');
    }
  };

  useEffect(() => {
    if (!id) return;
    useStage.getState().clear();
    let cancelled = false;
    getFile<StageDeck>(id).then((f) => {
      if (cancelled) return;
      if (!f || f.app !== 'stage') {
        useStage.getState().setNotFound(true);
        return;
      }
      useStage.getState().init(f as WorkspaceFile<StageDeck>);
      setSaveState(f.updatedAt ? 'saved' : 'dirty');
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (!dirty || !deck || !file) return;
    setSaveState('saving');
    const timer = setTimeout(() => void saveNow(), 700);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, deck, title, file]);

  useEffect(() => {
    const flush = () => {
      if (useStage.getState().dirty) void saveNow();
    };
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setEditingId(null);
    setMarquee(null);
    setDraft(null);
  }, [current]);

  /* viewport fit -------------------------------------------- */
  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return;
    const measure = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width < 80 || rect.height < 80) return;
      setFitScale(
        Math.max(
          0.12,
          Math.min((rect.width - 72) / SLIDE_W, (rect.height - 72) / SLIDE_H),
        ),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [loading]);

  /* wheel: ctrl/meta zooms around the cursor, plain wheel pans ---------- */
  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return;
    const onWheel = (e: WheelEvent) => {
      if (presentingRef.current) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const rect = node.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        const base = fitRef.current;
        const currentScale = base * zoomRef.current;
        const nextZoom = Math.max(0.25, Math.min(3, zoomRef.current * Math.exp(-e.deltaY * 0.002)));
        const nextScale = base * nextZoom;
        if (nextScale === currentScale) return;
        const left = rect.width / 2 - (SLIDE_W * currentScale) / 2 + panRef.current.x;
        const top = rect.height / 2 - (SLIDE_H * currentScale) / 2 + panRef.current.y;
        const worldX = (cx - left) / currentScale;
        const worldY = (cy - top) / currentScale;
        setZoom(nextZoom);
        setPan({
          x: cx - worldX * nextScale - (rect.width / 2 - (SLIDE_W * nextScale) / 2),
          y: cy - worldY * nextScale - (rect.height / 2 - (SLIDE_H * nextScale) / 2),
        });
      } else {
        setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
      }
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  const toWorld = (clientX: number, clientY: number): Point => {
    const rect = frameRef.current!.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / scale,
      y: (clientY - rect.top) / scale,
    };
  };

  const currentSlide = deck?.slides[current];
  const p = paletteById(deck?.theme ?? 'signal');

  /* keyboard ------------------------------------------------ */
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
    const onKey = (e: KeyboardEvent) => {
      // The presenter owns keyboard input while it is open.
      if (presentingRef.current) return;
      const state = useStage.getState();
      const d = state.deck;
      if (!d) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'enter') {
        e.preventDefault();
        setPresenting(true);
        return;
      }
      if (isTyping(e.target)) return;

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
      if (mod && (key === '0' || key === '1')) {
        e.preventDefault();
        setZoom(1);
        setPan({ x: 0, y: 0 });
        return;
      }
      if (key === ' ') {
        e.preventDefault();
        setSpace(true);
        return;
      }
      if (key === 'pagedown') {
        e.preventDefault();
        state.setCurrent(state.current + 1);
        return;
      }
      if (key === 'pageup') {
        e.preventDefault();
        state.setCurrent(state.current - 1);
        return;
      }
      if (key === 'delete' || key === 'backspace') {
        e.preventDefault();
        state.deleteSelected();
        return;
      }
      if (key === 'escape') {
        if (editingId) {
          setEditingId(null);
          return;
        }
        state.select([]);
        setMarquee(null);
        setDraft(null);
        return;
      }
      if (key === 'enter' && state.selected.length === 1) {
        const slide = d.slides[state.current];
        const el = slide?.elements.find((x) => x.id === state.selected[0]);
        if (el?.type === 'note') {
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
        const slide = d.slides[state.current];
        if (!slide) return;
        for (const el of slide.elements) {
          if (state.selected.includes(el.id))
            state.updateElement(el.id, { x: el.x + dx, y: el.y + dy });
        }
        return;
      }
      const shortcuts: Record<string, StageTool> = {
        v: 'select',
        t: 'text',
        r: 'rect',
        e: 'ellipse',
        l: 'line',
        i: 'image',
      };
      if (!mod && shortcuts[key]) setTool(shortcuts[key]);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ') setSpace(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [editingId, setTool]);

  /* element creation ---------------------------------------- */
  const makeNote = (point: Point): NoteElement => ({
    id: Math.random().toString(36).slice(2),
    type: 'note',
    x: Math.round(point.x),
    y: Math.round(point.y),
    w: 560,
    h: 84,
    text: '',
    fontSize: 44,
    fontFamily: 'Newsreader',
    color: p.ink,
    fill: 'transparent',
    radius: 0,
    padding: 0,
    align: 'left',
    bold: false,
    italic: false,
    border: false,
  });

  const createElement = (el: DocElement) => {
    useStage.getState().addElement(el);
  };

  const insertImage = (src: string) => {
    const img = new Image();
    img.onload = () => {
      const maxW = 720;
      const maxH = 500;
      const ratio = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight, 1);
      const w = Math.round(img.naturalWidth * ratio);
      const h = Math.round(img.naturalHeight * ratio);
      createElement({
        id: Math.random().toString(36).slice(2),
        type: 'image',
        x: Math.round((SLIDE_W - w) / 2),
        y: Math.round((SLIDE_H - h) / 2),
        w,
        h,
        src,
        radius: 0,
      });
    };
    img.src = src;
  };

  const readImage = (fileToRead: File) => {
    const reader = new FileReader();
    reader.onload = () => insertImage(String(reader.result));
    reader.readAsDataURL(fileToRead);
  };

  const commitNote = (noteId: string, text: string, height: number) => {
    const state = useStage.getState();
    setEditingId(null);
    if (!text.trim()) {
      state.select([noteId]);
      state.deleteSelected();
      return;
    }
    state.updateElement(noteId, { text, h: Math.max(40, Math.round(height)) });
  };

  /* pointer interactions ------------------------------------ */
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (spaceRef.current || e.button === 1) return;
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('[contenteditable="true"]')) return;
    const state = useStage.getState();
    const d = state.deck;
    if (!d) return;
    const slide = d.slides[state.current];
    if (!slide) return;
    const world = toWorld(e.clientX, e.clientY);
    const elId = target.closest('[data-el-id]')?.getAttribute('data-el-id') ?? null;
    const activeTool = state.tool;

    const capture = () => frameRef.current?.setPointerCapture(e.pointerId);

    if (activeTool === 'select') {
      if (elId) {
        if (e.shiftKey) {
          const already = state.selected.includes(elId);
          state.select([elId], true);
          if (already) {
            state.select(
              state.selected.filter((sid) => sid !== elId),
            );
            return;
          }
        } else if (!state.selected.includes(elId)) {
          state.select([elId]);
        }
        const ids = useStage.getState().selected;
        const origins = new Map<string, Point>();
        for (const el of slide.elements) {
          if (ids.includes(el.id)) origins.set(el.id, { x: el.x, y: el.y });
        }
        gesture.current = { kind: 'move', start: world, origins, recorded: false };
        capture();
      } else {
        const base = e.shiftKey ? state.selected : [];
        if (!e.shiftKey) state.select([]);
        gesture.current = {
          kind: 'marquee',
          start: world,
          current: world,
          additive: e.shiftKey,
          base,
        };
        setMarquee({ x: world.x, y: world.y, w: 0, h: 0 });
        capture();
      }
      return;
    }

    if (activeTool === 'text') {
      // Create on pointer-up so the freshly mounted contenteditable keeps
      // focus instead of being blurred by the still-running mouse event.
      gesture.current = { kind: 'text', start: world };
      capture();
      return;
    }

    if (activeTool === 'rect' || activeTool === 'ellipse' || activeTool === 'line') {
      gesture.current =
        activeTool === 'line'
          ? { kind: 'line', start: world, current: world }
          : { kind: 'shape', start: world, current: world, shape: activeTool };
      setDraft({ shape: activeTool, rect: norm(world, world) });
      capture();
    }

    if (activeTool === 'image') {
      imageInput.current?.click();
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g) return;
    const world = toWorld(e.clientX, e.clientY);
    const state = useStage.getState();
    const d = state.deck;
    const slide = d?.slides[state.current];
    if (!d || !slide) return;

    if (g.kind === 'move') {
      if (!g.recorded) {
        state.pushHistory();
        g.recorded = true;
      }
      let dx = world.x - g.start.x;
      let dy = world.y - g.start.y;

      const first = [...g.origins.entries()][0];
      if (!e.altKey) {
        if (first) {
          dx = Math.round((first[1].x + dx) / 8) * 8 - first[1].x;
          dy = Math.round((first[1].y + dy) / 8) * 8 - first[1].y;
        }
      }

      const chosen = slide.elements.filter((el) => g.origins.has(el.id));
      if (chosen.length && !e.altKey) {
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const el of chosen) {
          const o = g.origins.get(el.id)!;
          minX = Math.min(minX, o.x + dx);
          maxX = Math.max(maxX, o.x + dx + el.w);
          minY = Math.min(minY, o.y + dy);
          maxY = Math.max(maxY, o.y + dy + el.h);
        }
        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;
        const snapV = Math.abs(cx - SLIDE_W / 2) < 6;
        const snapH = Math.abs(cy - SLIDE_H / 2) < 6;
        if (snapV) dx += SLIDE_W / 2 - cx;
        if (snapH) dy += SLIDE_H / 2 - cy;
        setGuides({ v: snapV, h: snapH });
      } else {
        setGuides({ v: false, h: false });
      }

      for (const [elId, origin] of g.origins) {
        state.updateElement(elId, {
          x: Math.round(origin.x + dx),
          y: Math.round(origin.y + dy),
        });
      }
      return;
    }

    if (g.kind === 'resize') {
      if (!g.recorded) {
        state.pushHistory();
        g.recorded = true;
      }
      const s = g.start;
      let x = s.x;
      let y = s.y;
      let w = s.w;
      let h = s.h;
      if (g.corner.includes('e')) w = Math.max(16, world.x - s.x);
      if (g.corner.includes('s')) h = Math.max(16, world.y - s.y);
      if (g.corner.includes('w')) {
        x = Math.min(world.x, s.x + s.w - 16);
        w = s.x + s.w - x;
      }
      if (g.corner.includes('n')) {
        y = Math.min(world.y, s.y + s.h - 16);
        h = s.y + s.h - y;
      }
      state.updateElement(g.id, {
        x: Math.round(x),
        y: Math.round(y),
        w: Math.round(w),
        h: Math.round(h),
      });
      return;
    }

    if (g.kind === 'shape' || g.kind === 'line') {
      g.current = world;
      setDraft({ shape: g.kind === 'line' ? 'line' : g.shape, rect: norm(g.start, world) });
      return;
    }

    if (g.kind === 'marquee') {
      g.current = world;
      const rect = norm(g.start, world);
      setMarquee(rect);
      const hits = slide.elements
        .filter((el) => {
          const b = elementBounds(el);
          return !(b.x > rect.x + rect.w || b.x + b.w < rect.x || b.y > rect.y + rect.h || b.y + b.h < rect.y);
        })
        .map((el) => el.id);
      state.select(g.additive ? [...g.base, ...hits] : hits);
    }
  };

  const onPointerUp = () => {
    const g = gesture.current;
    gesture.current = null;
    setGuides({ v: false, h: false });
    if (!g) return;
    const state = useStage.getState();

    if (g.kind === 'shape') {
      setDraft(null);
      const rect = norm(g.start, g.current);
      const w = rect.w < 12 ? 320 : Math.round(rect.w);
      const h = rect.h < 12 ? 220 : Math.round(rect.h);
      const el: ShapeElement = {
        id: Math.random().toString(36).slice(2),
        type: 'shape',
        x: Math.round(rect.w < 12 ? g.start.x : rect.x),
        y: Math.round(rect.h < 12 ? g.start.y : rect.y),
        w,
        h,
        shape: g.shape,
        fill: p.accent,
        stroke: 'none',
        strokeWidth: 0,
        dashed: false,
        radius: g.shape === 'rect' ? 10 : 0,
        sides: 6,
      };
      state.addElement(el);
      return;
    }

    if (g.kind === 'text') {
      const el = makeNote({ x: g.start.x - 8, y: g.start.y - 30 });
      state.addElement(el);
      setEditingId(el.id);
      return;
    }

    if (g.kind === 'line') {
      setDraft(null);
      const rect = norm(g.start, g.current);
      const el: LineElement = {
        id: Math.random().toString(36).slice(2),
        type: 'line',
        x: Math.round(g.start.x),
        y: Math.round(g.start.y),
        w: Math.round(g.current.x - g.start.x),
        h: Math.round(g.current.y - g.start.y),
        color: p.ink,
        width: 2,
        dashed: false,
        startArrow: false,
        endArrow: false,
        curve: 0,
      };
      if (rect.w + rect.h > 6) state.addElement(el);
      return;
    }

    if (g.kind === 'marquee') {
      setMarquee(null);
    }
  };

  /* panning the viewport (space/middle drag) ---------------- */
  const onViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!(e.button === 1 || spaceRef.current)) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = {
      kind: 'pan',
      startClient: { x: e.clientX, y: e.clientY },
      startPan: panRef.current,
    };
  };

  const onViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (g?.kind !== 'pan') return;
    setPan({
      x: g.startPan.x + (e.clientX - g.startClient.x),
      y: g.startPan.y + (e.clientY - g.startClient.y),
    });
  };

  const onViewportPointerUp = () => {
    if (gesture.current?.kind === 'pan') gesture.current = null;
  };

  /* modifier keys while dragging ---------------------------- */
  useEffect(() => {
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setGuides({ v: false, h: false });
    };
    window.addEventListener('keyup', onKeyUp);
    return () => window.removeEventListener('keyup', onKeyUp);
  }, []);

  /* rendering ----------------------------------------------- */
  if (loading) {
    return (
      <div style={{ height: 'calc(100vh - 52px)', display: 'grid', placeItems: 'center' }}>
        <div className="mono" style={{ fontSize: 10, color: 'var(--muted)', letterSpacing: '0.14em' }}>
          STAGE WIRD GELADEN …
        </div>
      </div>
    );
  }

  if (notFound || !file || !deck || !currentSlide) {
    return (
      <div style={{ height: 'calc(100vh - 52px)', display: 'grid', placeItems: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="label" style={{ marginBottom: 14 }}>
            {tr('Deck nicht gefunden')}
          </div>
          <h2
            style={{
              fontFamily: 'var(--display)',
              fontSize: 30,
              fontWeight: 400,
              letterSpacing: '-0.04em',
              marginBottom: 20,
            }}
          >
            {tr('Diese Bühne ist leer.')}
          </h2>
          <button className="btn primary" onClick={() => navigate('/?app=stage')}>
            Zu den Dateien
          </button>
        </div>
      </div>
    );
  }

  const chosen = currentSlide.elements.filter((el) => selected.includes(el.id));
  const single = chosen.length === 1 ? chosen[0] : null;

  return (
    <div className="stage-app">
      <div className="doc-bar stage-bar">
        <button className="doc-back" onClick={() => navigate('/?app=stage')} title={tr('Files · Dateien')}>
          <ArrowLeft size={16} />
        </button>
        <div className="doc-title">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Unbenanntes Deck"
            aria-label="Decktitel"
          />
        </div>
        <span className={`save-dot ${saveState === 'saving' ? 'saving' : ''}`}>
          {saveState === 'saving'
            ? '● speichert'
            : saveState === 'dirty'
              ? '○ ungespeichert'
              : '✓ gespeichert'}
        </span>
        <div className="spacer" />
        <button className="iconbtn" onClick={undo} title={tr('Rückgängig (⌘Z)')}>
          <Undo2 />
        </button>
        <button className="iconbtn" onClick={redo} title={tr('Wiederholen (⇧⌘Z)')}>
          <Redo2 />
        </button>
        <span className="sep-v" />
        <button className="btn sm primary" onClick={() => setPresenting(true)}>
          <Play size={12} /> Präsentieren
        </button>
        <button
          className={`iconbtn ${inspectorOpen ? 'on' : ''}`}
          onClick={toggleInspector}
          title="Inspector"
        >
          <PanelRight />
        </button>
        <button className="iconbtn" onClick={() => setExportOpen(true)} title="Export">
          <Download />
        </button>
      </div>

      <div className="stage-body">
        <aside className="stage-rail">
          <div className="stage-rail-head">
            <span>Folien</span>
            <span className="mono">{deck.slides.length}</span>
          </div>
          <div className="stage-rail-list">
            {deck.slides.map((slide: StageSlide, i: number) => (
              <button
                key={slide.id}
                className={`stage-thumb ${i === current ? 'on' : ''} ${
                  dragSlide === i ? 'dragging' : ''
                } ${overSlide === i ? 'drag-over' : ''}`}
                draggable
                onClick={() => setCurrent(i)}
                title={`Folie ${i + 1}`}
                onDragStart={(event) => {
                  setDragSlide(i);
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', String(i));
                }}
                onDragOver={(event) => {
                  if (dragSlide === null || dragSlide === i) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  setOverSlide(i);
                }}
                onDragLeave={() =>
                  setOverSlide((current) => (current === i ? null : current))
                }
                onDrop={(event) => {
                  event.preventDefault();
                  if (dragSlide !== null && dragSlide !== i) moveSlide(dragSlide, i);
                  setDragSlide(null);
                  setOverSlide(null);
                }}
                onDragEnd={() => {
                  setDragSlide(null);
                  setOverSlide(null);
                }}
              >
                <span className="stage-thumb-num">{i + 1}</span>
                <div className="stage-thumb-frame">
                  <SlideView slide={slide} theme={deck.theme} width={168} />
                </div>
              </button>
            ))}
          </div>
          <div className="stage-rail-foot">
            <button onClick={addSlide} title={tr('Neue Folie')}>
              + Folie
            </button>
            <button onClick={() => duplicateSlide()} title="Folie duplizieren">
              Kopie
            </button>
            <div className="rail-row">
              <button
                onClick={() => deleteSlide()}
                title={tr('Folie löschen')}
                className="danger"
              >
                {tr('Löschen')}
              </button>
            </div>
          </div>
        </aside>

        <div className="stage-main">
          <div className="stage-tools">
            {TOOLS.map((t) => (
              <button
                key={t.id}
                className={`stage-tool ${tool === t.id ? 'on' : ''}`}
                onClick={() => {
                  if (t.id === 'image') {
                    imageInput.current?.click();
                    setTool('select');
                  } else setTool(t.id);
                }}
                title={`${t.label} (${t.key})`}
              >
                {t.icon}
                <span className="rail-tip">
                  {t.label} <span style={{ opacity: 0.4 }}>{t.key}</span>
                </span>
              </button>
            ))}
            <span className="stage-tools-sep" />
            <div className="stage-zoom">
              <button onClick={() => setZoom((z) => Math.max(0.25, z / 1.2))} title={tr('Herauszoomen')}>
                <ZoomOut />
              </button>
              <button
                className="zval"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                title={tr('Einpassen (⌘0)')}
              >
                {Math.round(scale * 100)}%
              </button>
              <button onClick={() => setZoom((z) => Math.min(3, z * 1.2))} title={tr('Hineinzoomen')}>
                <ZoomIn />
              </button>
              <button
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                title={tr('Einpassen')}
              >
                <Maximize />
              </button>
            </div>
            <div className="spacer" />
            <span className="stage-slide-counter">
              FOLIE {String(current + 1).padStart(2, '0')} /{' '}
              {String(deck.slides.length).padStart(2, '0')}
            </span>
          </div>

          <div
            className="stage-viewport"
            ref={viewportRef}
            onPointerDown={onViewportPointerDown}
            onPointerMove={onViewportPointerMove}
            onPointerUp={onViewportPointerUp}
            onPointerCancel={onViewportPointerUp}
            onContextMenu={(e) => e.preventDefault()}
            style={{ cursor: space ? 'grab' : undefined }}
          >
            <div
              className="stage-frame"
              ref={frameRef}
              style={{
                width: SLIDE_W * scale,
                height: SLIDE_H * scale,
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0)`,
              }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              <SlideView
                slide={currentSlide}
                theme={deck.theme}
                width={SLIDE_W * scale}
                interactive
                editingId={editingId}
                emptyHint
                onElementPointerDown={() => undefined}
                onNoteCommit={commitNote}
                onNoteStartEdit={(noteId) => {
                  useStage.getState().pushHistory();
                  setEditingId(noteId);
                }}
              />

              <div
                className="stage-overlay"
                style={{
                  width: SLIDE_W,
                  height: SLIDE_H,
                  transform: `scale(${scale})`,
                  transformOrigin: '0 0',
                }}
              >
                {chosen.map((el) => {
                  const b = elementBounds(el);
                  return (
                    <div
                      key={el.id}
                      className="stage-sel"
                      style={{ left: b.x, top: b.y, width: b.w, height: b.h }}
                    />
                  );
                })}

                {single &&
                  (() => {
                    const b = elementBounds(single);
                    return ['nw', 'ne', 'sw', 'se'].map((corner) => (
                      <div
                        key={corner}
                        className="stage-handle"
                        style={{
                          left: b.x + (corner.includes('e') ? b.w : 0) - 5,
                          top: b.y + (corner.includes('s') ? b.h : 0) - 5,
                          width: 10 / scale,
                          height: 10 / scale,
                          borderWidth: 1.4 / scale,
                          cursor: `${corner}-resize`,
                        }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          useStage.getState().pushHistory();
                          frameRef.current?.setPointerCapture(e.pointerId);
                          gesture.current = {
                            kind: 'resize',
                            id: single.id,
                            corner,
                            start: { x: single.x, y: single.y, w: single.w, h: single.h },
                            recorded: true,
                          };
                        }}
                      />
                    ));
                  })()}

                {guides.v && <div className="stage-guide v" />}
                {guides.h && <div className="stage-guide h" />}

                {draft?.shape === 'line' ? (
                  <svg
                    width={SLIDE_W}
                    height={SLIDE_H}
                    style={{ position: 'absolute', inset: 0, overflow: 'visible', pointerEvents: 'none' }}
                  >
                    <line
                      x1={draft.rect.x}
                      y1={draft.rect.y}
                      x2={draft.rect.x + draft.rect.w}
                      y2={draft.rect.y + draft.rect.h}
                      stroke={p.accent}
                      strokeWidth={2}
                      strokeDasharray="7 5"
                    />
                  </svg>
                ) : draft ? (
                  <div
                    className="stage-draft"
                    style={{
                      left: draft.rect.x,
                      top: draft.rect.y,
                      width: Math.max(2, draft.rect.w),
                      height: Math.max(2, draft.rect.h),
                      borderColor: p.accent,
                      background: `${p.accent}22`,
                      borderRadius: draft.shape === 'ellipse' ? '50%' : 4,
                    }}
                  />
                ) : null}

                {marquee && (
                  <div
                    className="stage-marquee"
                    style={{
                      left: marquee.x,
                      top: marquee.y,
                      width: marquee.w,
                      height: marquee.h,
                    }}
                  />
                )}
              </div>
            </div>
          </div>

          <div className="stage-foot">
            <span>
              {tool === 'select'
                ? tr('Ziehen zum Verschieben · Doppelklick zum Schreiben · Alt pausiert das Raster')
                : tool === 'text'
                  ? tr('Auf die Fläche klicken und schreiben')
                  : tool === 'image'
                    ? tr('Bild auswählen')
                    : tr('Ziehen, um das Objekt aufzuziehen')}
            </span>
            <span className="mono">{tr('⌘⏎ Präsentieren · ⌘Z Undo')}</span>
          </div>
        </div>

        {inspectorOpen && <StageInspector />}
      </div>

      <input
        ref={imageInput}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) readImage(f);
        }}
      />

      {presenting && (
        <Presenter
          deck={deck}
          start={current}
          title={title}
          onClose={() => setPresenting(false)}
        />
      )}

      {exportOpen && (
        <div className="scrim" onMouseDown={() => setExportOpen(false)}>
          <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <div className="modal-title">Deck exportieren</div>
                <div className="dialog-note" style={{ marginTop: 4 }}>
                  {deck.slides.length} Folien · lokal, ohne Server
                </div>
              </div>
              <button className="iconbtn" onClick={() => setExportOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <div className="modal-body">
              <div className="export-grid">
                <button
                  className="export-opt"
                  onClick={() => {
                    const ok = printHtml(deckHtml(deck, title));
                    if (!ok) toast(tr('Popup wurde blockiert'), 'error');
                    else toast(tr('Druckdialog geöffnet'));
                    setExportOpen(false);
                  }}
                >
                  <span className="fmt">PDF</span>
                  <span>
                    <span className="t">{tr('Druck / PDF')}</span>
                    <div className="d">{tr('Jede Folie als 16:9-Seite.')}</div>
                  </span>
                </button>
                <button
                  className="export-opt"
                  onClick={() => {
                    download(slugify(title) + '.html', deckHtml(deck, title), 'text/html');
                    toast('HTML exportiert');
                    setExportOpen(false);
                  }}
                >
                  <span className="fmt">HTML</span>
                  <span>
                    <span className="t">{tr('Webseite')}</span>
                    <div className="d">{tr('Eigenständige Datei mit allen Folien.')}</div>
                  </span>
                </button>
                <button
                  className="export-opt"
                  onClick={() => {
                    download(slugify(title) + '.json', deckJson(deck, title), 'application/json');
                    toast('Deck exportiert');
                    setExportOpen(false);
                  }}
                >
                  <span className="fmt">JSON</span>
                  <span>
                    <span className="t">Deck-Daten</span>
                    <div className="d">{tr('Vollständig, zum Wiederimport.')}</div>
                  </span>
                </button>
              </div>
            </div>
            <div className="modal-foot">
              <span className="dialog-note" style={{ marginRight: 'auto' }}>
                {tr('Tipp: Präsentieren mit ⌘⏎, Folien wechseln mit ← →.')}
              </span>
              <button className="btn ghost" onClick={() => setExportOpen(false)}>
                {tr('Schließen')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
