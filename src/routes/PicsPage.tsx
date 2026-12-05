import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Brush,
  Circle,
  Copy,
  Crop,
  Download,
  Eraser,
  FilePlus2,
  FlipHorizontal2,
  FlipVertical2,
  Hand,
  Highlighter,
  ImagePlus,
  Lasso,
  Minus,
  MousePointer2,
  PaintBucket,
  Pencil,
  Pipette,
  Redo2,
  RotateCcw,
  RotateCw,
  Sparkles,
  Square,
  Trash2,
  Triangle,
  TriangleRight,
  Type,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getFile, putFile, type WorkspaceFile } from '../lib/storage';
import { download, slugify } from '../lib/utils';
import { toast } from '../lib/toast';
import { useProgressTask } from '../lib/progress';
import { FONTS } from '../lib/fonts';
import { picsExcerpt } from '../pics/model';
import { PICS_DEFAULTS, type PicsDoc } from '../pics/types';
import {
  EFFECTS,
  PIC_COLORS,
  applyEffect,
  bakeFilter,
  clearSelection,
  copySelection,
  createCanvas,
  cropToSelection,
  fillCanvas,
  flipCanvas,
  floodFill,
  resizeCanvas,
  rgba,
  rotateCanvas,
  selectionFromPoints,
  selectionPath,
  type EffectId,
  type Point,
  type Selection,
} from '../pics/ops';

type SaveState = 'saved' | 'saving' | 'dirty';
type Tool =
  | 'move'
  | 'select'
  | 'rect'
  | 'ellipse'
  | 'triangle'
  | 'rightTriangle'
  | 'line'
  | 'text'
  | 'pen'
  | 'marker'
  | 'brush'
  | 'eraser'
  | 'picker'
  | 'fill'
  | 'gradient';
type SelKind = Selection['kind'];
type LineStyle = 'solid' | 'dashed' | 'dotted';

type Gesture =
  | { kind: 'pan'; startClient: Point; startView: { x: number; y: number; zoom: number } }
  | { kind: 'brush'; last: Point }
  | { kind: 'shape'; start: Point; tool: Tool; snapshot: ImageData }
  | { kind: 'gradient'; start: Point; snapshot: ImageData }
  | { kind: 'select'; start: Point; additive: boolean }
  | { kind: 'lasso'; points: Point[] }
  | null;

const TOOLS: { id: Tool; label: string; icon: React.ReactNode; group: number }[] = [
  { id: 'move', label: 'Verschieben / Hand (H)', icon: <Hand />, group: 0 },
  { id: 'select', label: 'Auswahl (V)', icon: <MousePointer2 />, group: 0 },
  { id: 'rect', label: 'Rechteck (R)', icon: <Square />, group: 1 },
  { id: 'ellipse', label: 'Ellipse (O)', icon: <Circle />, group: 1 },
  { id: 'triangle', label: 'Dreieck', icon: <Triangle />, group: 1 },
  { id: 'rightTriangle', label: 'Rechtwinkliges Dreieck', icon: <TriangleRight />, group: 1 },
  { id: 'line', label: 'Linie (L)', icon: <Minus />, group: 1 },
  { id: 'text', label: 'Text (T)', icon: <Type />, group: 1 },
  { id: 'pen', label: 'Stift (P)', icon: <Pencil />, group: 2 },
  { id: 'brush', label: 'Pinsel (B)', icon: <Brush />, group: 2 },
  { id: 'marker', label: 'Marker (M)', icon: <Highlighter />, group: 2 },
  { id: 'eraser', label: 'Radierer (E)', icon: <Eraser />, group: 2 },
  { id: 'picker', label: 'Pipette (K)', icon: <Pipette />, group: 3 },
  { id: 'fill', label: 'Füllen (F)', icon: <PaintBucket />, group: 3 },
  { id: 'gradient', label: 'Verlauf (G)', icon: <Sparkles />, group: 3 },
];

const DEFAULT_SIZE: Record<string, number> = {
  pen: 3,
  brush: 12,
  marker: 24,
  eraser: 30,
  rect: 4,
  ellipse: 4,
  triangle: 4,
  rightTriangle: 4,
  line: 4,
};

const SLIDERS: {
  key: 'brightness' | 'contrast' | 'saturation' | 'blur' | 'grayscale' | 'sepia';
  label: string;
  min: number;
  max: number;
  step: number;
}[] = [
  { key: 'brightness', label: 'Helligkeit', min: 0, max: 2, step: 0.01 },
  { key: 'contrast', label: 'Kontrast', min: 0, max: 2, step: 0.01 },
  { key: 'saturation', label: 'Sättigung', min: 0, max: 2, step: 0.01 },
  { key: 'blur', label: 'Weichzeichnen', min: 0, max: 20, step: 0.1 },
  { key: 'grayscale', label: 'Graustufen', min: 0, max: 1, step: 0.01 },
  { key: 'sepia', label: 'Sepia', min: 0, max: 1, step: 0.01 },
];

const filterString = (doc: PicsDoc) =>
  `brightness(${doc.brightness}) contrast(${doc.contrast}) saturate(${doc.saturation}) blur(${doc.blur}px) grayscale(${doc.grayscale}) sepia(${doc.sepia})`;

const dashFor = (style: LineStyle): number[] =>
  style === 'dashed' ? [12, 8] : style === 'dotted' ? [2, 7] : [];

const hexOf = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

const clampView = (zoom: number) => Math.min(8, Math.max(0.05, zoom));

export function PicsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [file, setFile] = useState<WorkspaceFile<PicsDoc> | null>(null);
  const [doc, setDoc] = useState<PicsDoc | null>(null);
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('saved');

  const [tool, setTool] = useState<Tool>('move');
  const [selKind, setSelKind] = useState<SelKind>('rect');
  const [selection, setSelection] = useState<Selection | null>(null);
  const [color1, setColor1] = useState('#000000');
  const [color2, setColor2] = useState('#ffffff');
  const [size, setSize] = useState(6);
  const [opacity, setOpacity] = useState(1);
  const [lineStyle, setLineStyle] = useState<LineStyle>('solid');
  const [filled, setFilled] = useState(false);
  const [textFont, setTextFont] = useState('Inter');
  const [textSize, setTextSize] = useState(48);
  const [textBold, setTextBold] = useState(false);
  const [textDraft, setTextDraft] = useState<{ x: number; y: number; value: string } | null>(
    null,
  );
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const [space, setSpace] = useState(false);
  const [menu, setMenu] = useState<'effects' | null>(null);
  const [menuAt, setMenuAt] = useState<{ left: number; top: number } | null>(null);
  const [dialog, setDialog] = useState<
    { kind: 'resize' | 'new'; width: number; height: number; background: 'white' | 'transparent' } | null
  >(null);
  const [, setHistoryVersion] = useState(0);
  const [busy, setBusy] = useState(false);

  const baseRef = useRef<HTMLCanvasElement | null>(null);
  if (!baseRef.current) baseRef.current = createCanvas(1, 1);
  const displayRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const textInputRef = useRef<HTMLTextAreaElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);

  const gesture = useRef<Gesture>(null);
  const spaceRef = useRef(false);
  const docRef = useRef<PicsDoc | null>(null);
  const viewRef = useRef(view);
  const selRef = useRef<Selection | null>(null);
  const loadedSrc = useRef<string | null>(null);
  const previousSize = useRef({ width: 0, height: 0 });
  const past = useRef<string[]>([]);
  const future = useRef<string[]>([]);
  const clipboard = useRef<HTMLCanvasElement | null>(null);
  const readyRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  const latestRef = useRef<{
    file: WorkspaceFile<PicsDoc> | null;
    doc: PicsDoc | null;
    title: string;
  }>({ file: null, doc: null, title: '' });

  useProgressTask('pics-doc', loading || busy);
  docRef.current = doc;
  viewRef.current = view;

  /* ---------------------------------------------------------- *
   * Loading
   * ---------------------------------------------------------- */
  useEffect(() => {
    if (!id) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    getFile<PicsDoc>(id).then((f) => {
      if (cancelled) return;
      if (!f || f.app !== 'pics') {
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

  /**
   * The canvas is displayed at `zoom * UI-Zoom * devicePixelRatio`. Giving it a
   * backing store in exactly that resolution keeps the image crisp instead of
   * letting the browser resample the bitmap (which looked blurred).
   */
  const displayScale = () => {
    const display = displayRef.current;
    const base = baseRef.current;
    if (!display || !base || base.width <= 1) return { scale: 1, pixelated: false };
    const rect = display.getBoundingClientRect();
    if (!rect.width) return { scale: 1, pixelated: false };
    const needed = (rect.width / base.width) * (window.devicePixelRatio || 1);
    const maxScale = Math.min(2, Math.sqrt(12_000_000 / (base.width * base.height)));
    const scale = Math.max(0.02, Math.min(needed, maxScale));
    return { scale, pixelated: needed > scale * 1.05 };
  };

  const drawOverlay = () => {
    const overlay = overlayRef.current;
    const base = baseRef.current;
    const display = displayRef.current;
    if (!overlay || !base || !display || base.width <= 1) return;
    if (overlay.width !== display.width) overlay.width = display.width;
    if (overlay.height !== display.height) overlay.height = display.height;
    const ctx = overlay.getContext('2d')!;
    const { scale } = displayScale();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    const sel = selRef.current;
    if (!sel) return;
    const path = selectionPath(sel);
    const width = 1.6 / viewRef.current.zoom;
    ctx.save();
    ctx.scale(scale, scale);
    ctx.lineWidth = width;
    ctx.strokeStyle = '#ffffff';
    ctx.setLineDash([6 / viewRef.current.zoom, 5 / viewRef.current.zoom]);
    ctx.stroke(path);
    ctx.strokeStyle = '#000000';
    ctx.lineDashOffset = 6 / viewRef.current.zoom;
    ctx.stroke(path);
    ctx.restore();
  };

  const drawDisplay = () => {
    const base = baseRef.current;
    const display = displayRef.current;
    if (!base || !display || base.width <= 1) return;
    const { scale, pixelated } = displayScale();
    const width = Math.max(1, Math.round(base.width * scale));
    const height = Math.max(1, Math.round(base.height * scale));
    if (display.width !== width) display.width = width;
    if (display.height !== height) display.height = height;
    display.style.imageRendering = pixelated ? 'pixelated' : 'auto';
    const ctx = display.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, display.width, display.height);
    ctx.save();
    ctx.scale(scale, scale);
    if (docRef.current) ctx.filter = filterString(docRef.current);
    ctx.drawImage(base, 0, 0);
    ctx.restore();
    drawOverlay();
  };

  const updateSelection = (sel: Selection | null) => {
    selRef.current = sel;
    setSelection(sel);
    drawOverlay();
  };

  const mountBase = (next: HTMLCanvasElement) => {
    const base = baseRef.current!;
    base.width = next.width;
    base.height = next.height;
    const ctx = base.getContext('2d')!;
    ctx.clearRect(0, 0, base.width, base.height);
    ctx.drawImage(next, 0, 0);
    drawDisplay();
  };

  const fit = () => {
    const base = baseRef.current;
    const stage = stageRef.current;
    if (!base || !stage || base.width <= 1) return;
    const rect = stage.getBoundingClientRect();
    const zoom = clampView(
      Math.min((rect.width - 72) / base.width, (rect.height - 72) / base.height, 2),
    );
    setView({
      zoom,
      x: Math.round((rect.width - base.width * zoom) / 2),
      y: Math.round((rect.height - base.height * zoom) / 2),
    });
  };

  /* ---------------------------------------------------------- *
   * Source image → base bitmap
   * ---------------------------------------------------------- */
  useEffect(() => {
    const src = doc?.src;
    if (!src || loadedSrc.current === src) return;
    loadedSrc.current = src;
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (cancelled) return;
      let next = createCanvas(image.naturalWidth, image.naturalHeight);
      next.getContext('2d')!.drawImage(image, 0, 0);
      const legacy = (doc!.rotate ?? 0) !== 0 || !!doc!.flipX || !!doc!.flipY;
      if (doc!.rotate === 90) next = rotateCanvas(next, true);
      if (doc!.rotate === 180) {
        next = rotateCanvas(next, true);
        next = rotateCanvas(next, true);
      }
      if (doc!.rotate === 270) next = rotateCanvas(next, false);
      if (doc!.flipX) next = flipCanvas(next, 'x');
      if (doc!.flipY) next = flipCanvas(next, 'y');
      mountBase(next);
      if (legacy) {
        const normalized = baseRef.current!.toDataURL('image/png');
        loadedSrc.current = normalized;
        setDoc((current) =>
          current
            ? {
                ...current,
                src: normalized,
                width: baseRef.current!.width,
                height: baseRef.current!.height,
                rotate: 0,
                flipX: false,
                flipY: false,
              }
            : current,
        );
      }
      if (
        previousSize.current.width !== next.width ||
        previousSize.current.height !== next.height
      ) {
        previousSize.current = { width: next.width, height: next.height };
        fit();
      }
    };
    image.onerror = () => toast('Bild konnte nicht gelesen werden', 'error');
    image.src = src;
    return () => {
      cancelled = true;
      image.onload = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.src]);

  /* ---------------------------------------------------------- *
   * Autosave
   * ---------------------------------------------------------- */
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
        name: title.trim() || 'Bild',
        data: doc,
        meta: {
          hasImage: !!doc.src,
          width: doc.width,
          height: doc.height,
          excerpt: picsExcerpt(doc),
        },
      });
      dirtyRef.current = false;
      setSaveState('saved');
    }, 700);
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
        name: latest.title.trim() || 'Bild',
        data: latest.doc,
        meta: {
          hasImage: !!latest.doc.src,
          width: latest.doc.width,
          height: latest.doc.height,
        },
      });
    };
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, []);

  /* ---------------------------------------------------------- *
   * Commit helpers / history
   * ---------------------------------------------------------- */
  const commitBase = () => {
    const base = baseRef.current!;
    const src = base.toDataURL('image/png');
    loadedSrc.current = src;
    previousSize.current = { width: base.width, height: base.height };
    setDoc((current) =>
      current ? { ...current, src, width: base.width, height: base.height } : current,
    );
    drawDisplay();
  };

  const pushHistory = () => {
    const d = docRef.current;
    if (!d?.src) return;
    past.current.push(d.src);
    if (past.current.length > 24) past.current.shift();
    future.current = [];
    setHistoryVersion((v) => v + 1);
  };

  const restore = (src: string) => {
    loadedSrc.current = null;
    setDoc((current) => (current ? { ...current, src } : current));
    setHistoryVersion((v) => v + 1);
  };

  const undo = () => {
    const d = docRef.current;
    if (!d || !past.current.length) return;
    const previous = past.current.pop()!;
    future.current.push(d.src);
    restore(previous);
  };

  const redo = () => {
    const d = docRef.current;
    if (!d || !future.current.length) return;
    const next = future.current.pop()!;
    past.current.push(d.src);
    restore(next);
  };

  const replaceBase = (next: HTMLCanvasElement, refit = true) => {
    pushHistory();
    mountBase(next);
    commitBase();
    updateSelection(null);
    if (refit) previousSize.current = { width: 0, height: 0 };
    if (refit) window.setTimeout(fit, 0);
  };

  /* ---------------------------------------------------------- *
   * Pointer interaction
   * ---------------------------------------------------------- */
  const toImage = (clientX: number, clientY: number): Point => {
    const display = displayRef.current!;
    const base = baseRef.current!;
    const rect = display.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * base.width,
      y: ((clientY - rect.top) / rect.height) * base.height,
    };
  };

  const strokeStyle = () => rgba(color1, opacity);

  const paintDot = (ctx: CanvasRenderingContext2D, point: Point, eraser: boolean) => {
    ctx.save();
    ctx.globalCompositeOperation = eraser ? 'destination-out' : 'source-over';
    ctx.globalAlpha = eraser ? 1 : opacity;
    ctx.fillStyle = eraser ? '#000000' : color1;
    ctx.beginPath();
    ctx.arc(point.x, point.y, Math.max(0.5, size / 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const paintShape = (
    ctx: CanvasRenderingContext2D,
    shape: Tool,
    a: Point,
    b: Point,
  ) => {
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    const w = Math.abs(b.x - a.x);
    const h = Math.abs(b.y - a.y);
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.strokeStyle = color1;
    ctx.fillStyle = color1;
    ctx.lineWidth = Math.max(1, size);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.setLineDash(dashFor(lineStyle));
    ctx.beginPath();
    if (shape === 'rect') ctx.rect(x, y, w, h);
    else if (shape === 'ellipse') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else if (shape === 'triangle') {
      ctx.moveTo(x + w / 2, y);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y + h);
      ctx.closePath();
    } else if (shape === 'rightTriangle') {
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + h);
      ctx.lineTo(x + w, y + h);
      ctx.closePath();
    } else {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    if (shape === 'line') ctx.stroke();
    else {
      if (filled) ctx.fill();
      if (size > 0) ctx.stroke();
    }
    ctx.restore();
  };

  const beginPan = (e: React.PointerEvent<HTMLElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = {
      kind: 'pan',
      startClient: { x: e.clientX, y: e.clientY },
      startView: viewRef.current,
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button === 2) return;
    const d = docRef.current;
    const base = baseRef.current;
    if (!d || !base || !d.src) return;
    if (e.button === 1 || spaceRef.current || tool === 'move') {
      beginPan(e);
      return;
    }
    const point = toImage(e.clientX, e.clientY);
    if (point.x < 0 || point.y < 0 || point.x > base.width || point.y > base.height) return;
    const ctx = base.getContext('2d')!;

    if (tool === 'picker') {
      const [r, g, b] = ctx.getImageData(
        Math.min(base.width - 1, Math.floor(point.x)),
        Math.min(base.height - 1, Math.floor(point.y)),
        1,
        1,
      ).data;
      setColor1(hexOf(r, g, b));
      toast(`Farbe ${hexOf(r, g, b)} übernommen`);
      return;
    }

    if (tool === 'fill') {
      pushHistory();
      const changed = floodFill(base, point, rgba(color1, opacity));
      if (changed) commitBase();
      else past.current.pop();
      return;
    }

    if (tool === 'text') {
      setTextDraft({ x: point.x, y: point.y, value: '' });
      return;
    }

    if (tool === 'select') {
      e.currentTarget.setPointerCapture(e.pointerId);
      if (selKind === 'lasso') {
        gesture.current = { kind: 'lasso', points: [point] };
        updateSelection(selectionFromPoints('lasso', [point]));
      } else {
        gesture.current = { kind: 'select', start: point, additive: e.shiftKey };
        updateSelection(
          selectionFromPoints(selKind, [
            point,
            { x: point.x, y: point.y },
            { x: point.x, y: point.y },
          ]),
        );
      }
      return;
    }

    if (tool === 'gradient') {
      pushHistory();
      e.currentTarget.setPointerCapture(e.pointerId);
      gesture.current = {
        kind: 'gradient',
        start: point,
        snapshot: ctx.getImageData(0, 0, base.width, base.height),
      };
      return;
    }

    if (['rect', 'ellipse', 'triangle', 'rightTriangle', 'line'].includes(tool)) {
      pushHistory();
      e.currentTarget.setPointerCapture(e.pointerId);
      gesture.current = {
        kind: 'shape',
        start: point,
        tool,
        snapshot: ctx.getImageData(0, 0, base.width, base.height),
      };
      return;
    }

    // pen / brush / marker / eraser
    pushHistory();
    e.currentTarget.setPointerCapture(e.pointerId);
    paintDot(ctx, point, tool === 'eraser');
    drawDisplay();
    gesture.current = { kind: 'brush', last: point };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const g = gesture.current;
    if (!g) return;
    const base = baseRef.current!;
    if (g.kind === 'pan') {
      setView({
        ...g.startView,
        x: g.startView.x + (e.clientX - g.startClient.x),
        y: g.startView.y + (e.clientY - g.startClient.y),
      });
      return;
    }
    const point = toImage(e.clientX, e.clientY);
    const ctx = base.getContext('2d')!;
    if (g.kind === 'brush') {
      ctx.save();
      ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
      ctx.globalAlpha = tool === 'eraser' ? 1 : opacity;
      ctx.strokeStyle = tool === 'eraser' ? '#000000' : color1;
      ctx.lineWidth = Math.max(0.5, size);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(g.last.x, g.last.y);
      ctx.lineTo(point.x, point.y);
      ctx.stroke();
      ctx.restore();
      g.last = point;
      drawDisplay();
      return;
    }
    if (g.kind === 'shape') {
      ctx.putImageData(g.snapshot, 0, 0);
      paintShape(ctx, g.tool, g.start, point);
      drawDisplay();
      return;
    }
    if (g.kind === 'gradient') {
      ctx.putImageData(g.snapshot, 0, 0);
      const gradient = ctx.createLinearGradient(g.start.x, g.start.y, point.x, point.y);
      gradient.addColorStop(0, rgba(color1, opacity));
      gradient.addColorStop(1, rgba(color2, opacity));
      ctx.save();
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, base.width, base.height);
      ctx.restore();
      drawDisplay();
      return;
    }
    if (g.kind === 'select') {
      updateSelection(
        selectionFromPoints(selKind, [
          g.start,
          { x: point.x, y: g.start.y },
          point,
          { x: g.start.x, y: point.y },
        ]),
      );
      return;
    }
    if (g.kind === 'lasso') {
      const last = g.points[g.points.length - 1];
      if (Math.hypot(point.x - last.x, point.y - last.y) > 2) {
        g.points.push(point);
        updateSelection(selectionFromPoints('lasso', g.points));
      }
    }
  };

  const onPointerUp = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (g.kind === 'brush' || g.kind === 'shape' || g.kind === 'gradient') {
      commitBase();
    }
    if (g.kind === 'select' || g.kind === 'lasso') {
      const sel = selRef.current;
      if (sel && (sel.w < 2 || sel.h < 2)) updateSelection(null);
    }
  };

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = stage.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const current = viewRef.current;
        const zoom = clampView(current.zoom * Math.exp(-e.deltaY * 0.0022));
        setView({
          zoom,
          x: px - ((px - current.x) / current.zoom) * zoom,
          y: py - ((py - current.y) / current.zoom) * zoom,
        });
      } else {
        setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
      }
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
    // Re-attach once the editor (and therefore the stage) is mounted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, notFound]);

  /* Redraw when the canvas element (re)mounts, e.g. after a new canvas. */
  useEffect(() => {
    const base = baseRef.current;
    if (!base || !doc?.src) return;
    if (base.width === doc.width && base.height === doc.height) drawDisplay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.src, doc?.width, doc?.height]);

  /* Zoom changes the displayed resolution, so the backing store is rebuilt. */
  useEffect(() => {
    drawDisplay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.zoom]);

  /* Desk windows and the mobile layout resize the stage without a zoom change. */
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(drawDisplay);
    });
    observer.observe(stage);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, notFound]);

  useEffect(() => {
    if (!textDraft) return;
    const input = textInputRef.current;
    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }, [textDraft?.x, textDraft?.y]);

  const commitText = () => {
    if (!textDraft) return;
    const text = textDraft.value.replace(/\r/g, '');
    setTextDraft(null);
    if (!text.trim()) return;
    const base = baseRef.current!;
    const ctx = base.getContext('2d')!;
    pushHistory();
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.fillStyle = color1;
    ctx.textBaseline = 'top';
    ctx.font = `${textBold ? '700 ' : ''}${textSize}px "${textFont}", Inter, sans-serif`;
    text.split('\n').forEach((line, index) => {
      ctx.fillText(line, textDraft.x, textDraft.y + index * textSize * 1.25);
    });
    ctx.restore();
    commitBase();
  };

  /* ---------------------------------------------------------- *
   * Image actions
   * ---------------------------------------------------------- */
  const pickImage = (f: File) => {
    if (!f.type.startsWith('image/')) {
      toast('Bitte eine Bilddatei wählen', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result);
      const image = new Image();
      image.onload = () => {
        pushHistory();
        setDoc((current) => ({
          ...(current ?? {
            version: 1,
            rotate: 0,
            flipX: false,
            flipY: false,
            ...PICS_DEFAULTS,
            src: '',
            width: 0,
            height: 0,
          }),
          src,
          width: image.naturalWidth,
          height: image.naturalHeight,
          rotate: 0,
          flipX: false,
          flipY: false,
        }));
        updateSelection(null);
        previousSize.current = { width: 0, height: 0 };
      };
      image.onerror = () => toast('Bild konnte nicht gelesen werden', 'error');
      image.src = src;
    };
    reader.readAsDataURL(f);
  };

  const newCanvas = (width: number, height: number, background: 'white' | 'transparent') => {
    const next = createCanvas(width, height);
    if (background === 'white') fillCanvas(next, '#ffffff');
    pushHistory();
    mountBase(next);
    commitBase();
    updateSelection(null);
    previousSize.current = { width: 0, height: 0 };
    window.setTimeout(fit, 0);
  };

  const exportImage = (type: 'image/png' | 'image/jpeg') => {
    const base = baseRef.current;
    const d = docRef.current;
    if (!base || !d) return;
    let output = bakeFilter(base, filterString(d));
    if (type === 'image/jpeg') {
      const flat = createCanvas(output.width, output.height);
      const ctx = flat.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, flat.width, flat.height);
      ctx.drawImage(output, 0, 0);
      output = flat;
    }
    output.toBlob(
      (blob) => {
        if (blob) {
          download(
            slugify(title || 'bild') + (type === 'image/png' ? '.png' : '.jpg'),
            blob,
            type,
          );
        }
      },
      type,
      type === 'image/jpeg' ? 0.92 : undefined,
    );
  };

  const patch = (changes: Partial<PicsDoc>) =>
    setDoc((current) => (current ? { ...current, ...changes } : current));

  const applyAdjustments = () => {
    const base = baseRef.current;
    if (!base || !docRef.current) return;
    pushHistory();
    const baked = bakeFilter(base, filterString(docRef.current));
    mountBase(baked);
    commitBase();
    patch(PICS_DEFAULTS);
    toast('Anpassungen übernommen');
  };

  const addEffect = (effect: EffectId) => {
    const base = baseRef.current;
    if (!base || !docRef.current?.src) return;
    setMenu(null);
    setBusy(true);
    pushHistory();
    window.setTimeout(() => {
      applyEffect(base, effect);
      commitBase();
      setBusy(false);
    }, 16);
  };

  const cropSelection = () => {
    const base = baseRef.current;
    const sel = selRef.current;
    if (!base || !sel) return;
    replaceBase(cropToSelection(base, sel));
  };

  const deleteSelection = () => {
    const base = baseRef.current;
    const sel = selRef.current;
    if (!base) return;
    pushHistory();
    if (sel) clearSelection(base, sel);
    else {
      const ctx = base.getContext('2d')!;
      ctx.clearRect(0, 0, base.width, base.height);
    }
    commitBase();
  };

  const copyArea = () => {
    const base = baseRef.current;
    const sel = selRef.current;
    if (!base || !sel) return;
    clipboard.current = copySelection(base, sel);
    toast('Auswahl kopiert');
  };

  const pasteArea = () => {
    const base = baseRef.current;
    const clip = clipboard.current;
    if (!base || !clip) return;
    const sel = selRef.current;
    const x = sel ? sel.x : Math.round((base.width - clip.width) / 2);
    const y = sel ? sel.y : Math.round((base.height - clip.height) / 2);
    pushHistory();
    base.getContext('2d')!.drawImage(clip, x, y);
    commitBase();
  };

  const rotate = (clockwise: boolean) => {
    const base = baseRef.current;
    if (!base) return;
    replaceBase(rotateCanvas(base, clockwise));
  };

  const flip = (axis: 'x' | 'y') => {
    const base = baseRef.current;
    if (!base) return;
    replaceBase(flipCanvas(base, axis));
  };

  const changeTool = (next: Tool) => {
    setTool(next);
    if (DEFAULT_SIZE[next] !== undefined) setSize(DEFAULT_SIZE[next]);
    setTextDraft(null);
    setMenu(null);
  };

  /* ---------------------------------------------------------- *
   * Keyboard
   * ---------------------------------------------------------- */
  useEffect(() => {
    const isTyping = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return !!(
        el &&
        (el.closest('input, textarea, select') || el.closest('[contenteditable="true"]'))
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === ' ') setSpace(true);
      if (e.key === 'Escape') {
        setMenu(null);
        setDialog(null);
        setTextDraft(null);
        if (selRef.current) updateSelection(null);
      }
      if (isTyping(e.target)) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && key === '0') {
        e.preventDefault();
        fit();
        return;
      }
      if (mod && (key === '=' || key === '+')) {
        e.preventDefault();
        setView((v) => ({ ...v, zoom: clampView(v.zoom * 1.25) }));
        return;
      }
      if (mod && key === '-') {
        e.preventDefault();
        setView((v) => ({ ...v, zoom: clampView(v.zoom / 1.25) }));
        return;
      }
      if (mod && key === 'c') {
        e.preventDefault();
        copyArea();
        return;
      }
      if (mod && key === 'v') {
        e.preventDefault();
        pasteArea();
        return;
      }
      if (key === 'delete' || key === 'backspace') {
        e.preventDefault();
        deleteSelection();
        return;
      }
      if (mod) return;
      const shortcuts: Record<string, Tool> = {
        v: 'select',
        h: 'move',
        p: 'pen',
        b: 'brush',
        m: 'marker',
        e: 'eraser',
        t: 'text',
        r: 'rect',
        o: 'ellipse',
        l: 'line',
        g: 'gradient',
        f: 'fill',
        k: 'picker',
      };
      if (shortcuts[key]) changeTool(shortcuts[key]);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    spaceRef.current = space;
  }, [space]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menu]);

  /* ---------------------------------------------------------- *
   * Render
   * ---------------------------------------------------------- */
  if (notFound) {
    return (
      <main className="pics pics-empty">
        <span className="eyebrow">Pics</span>
        <h1>Bild nicht gefunden</h1>
        <button className="btn primary" onClick={() => navigate('/?app=pics')}>
          Zu Files
        </button>
      </main>
    );
  }

  if (loading || !doc) {
    return (
      <main className="pics pics-empty" aria-busy="true">
        <span className="eyebrow">Pics</span>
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
  const hasImage = !!doc.src;
  const cursor =
    space || tool === 'move'
      ? 'grab'
      : tool === 'picker'
        ? 'crosshair'
        : tool === 'text'
          ? 'text'
          : tool === 'select'
            ? 'crosshair'
            : 'crosshair';

  return (
    <div className="pics">
      <div className="doc-bar pics-bar">
        <button className="doc-back" onClick={() => navigate('/?app=pics')} title="Files · Dateien">
          <ArrowLeft size={16} />
        </button>
        <div className="doc-title">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Bild"
            aria-label="Bildname"
          />
        </div>
        <span className={`save-dot ${saveState === 'saving' ? 'saving' : ''}`} />
        <span className="pics-status mono">{statusLabel}</span>

        <div className="pics-top-actions">
          <div className="pics-group">
            <button className="pics-top" onClick={undo} disabled={!past.current.length} title="Rückgängig (⌘Z)">
              <Undo2 size={14} />
            </button>
            <button className="pics-top" onClick={redo} disabled={!future.current.length} title="Wiederholen (⇧⌘Z)">
              <Redo2 size={14} />
            </button>
          </div>
          <div className="pics-group">
            <button
              className="pics-top"
              onClick={() => setView((v) => ({ ...v, zoom: clampView(v.zoom / 1.2) }))}
              title="Zoom verkleinern"
            >
              <ZoomOut size={14} />
            </button>
            <button className="pics-top" onClick={fit} title="Einpassen (⌘0)">
              <span className="pics-zoom mono">{Math.round(view.zoom * 100)}%</span>
            </button>
            <button
              className="pics-top"
              onClick={() => setView((v) => ({ ...v, zoom: clampView(v.zoom * 1.2) }))}
              title="Zoom vergrößern"
            >
              <ZoomIn size={14} />
            </button>
          </div>
          <div className="pics-group">
            <button className="pics-top" onClick={() => rotate(true)} disabled={!hasImage} title="90° im Uhrzeigersinn">
              <RotateCw size={14} />
            </button>
            <button className="pics-top" onClick={() => rotate(false)} disabled={!hasImage} title="90° gegen den Uhrzeigersinn">
              <RotateCcw size={14} />
            </button>
            <button className="pics-top" onClick={() => flip('x')} disabled={!hasImage} title="Horizontal spiegeln">
              <FlipHorizontal2 size={14} />
            </button>
            <button className="pics-top" onClick={() => flip('y')} disabled={!hasImage} title="Vertikal spiegeln">
              <FlipVertical2 size={14} />
            </button>
          </div>
          <div className="pics-group">
            <button
              className="pics-top"
              onClick={cropSelection}
              disabled={!selection}
              title="Auf Auswahl zuschneiden"
            >
              <Crop size={14} />
            </button>
            <button
              className="pics-top"
              onClick={() =>
                baseRef.current &&
                setDialog({
                  kind: 'resize',
                  width: baseRef.current.width,
                  height: baseRef.current.height,
                  background: 'transparent',
                })
              }
              disabled={!hasImage}
              title="Leinwandgröße ändern"
            >
              <Square size={14} />
            </button>
            <div className="pics-menu-wrap">
              <button
                className="pics-top"
                onClick={(e) => {
                  e.stopPropagation();
                  if (menu === 'effects') {
                    setMenu(null);
                    return;
                  }
                  const rect = e.currentTarget.getBoundingClientRect();
                  setMenuAt({
                    left: Math.max(8, Math.min(rect.right - 210, window.innerWidth - 222)),
                    top: rect.bottom + 6,
                  });
                  setMenu('effects');
                }}
                disabled={!hasImage}
                title="Effekte"
              >
                <Sparkles size={14} />
                <span className="pics-top-label">Effekte</span>
              </button>
            </div>
          </div>
          <div className="pics-group">
            <button className="btn sm" onClick={() => imageInput.current?.click()}>
              <Upload size={13} /> Bild
            </button>
            <button className="btn sm" onClick={() => setDialog({ kind: 'new', width: 1280, height: 800, background: 'white' })}>
              <FilePlus2 size={13} /> Neu
            </button>
            <button className="btn primary sm" onClick={() => exportImage('image/png')} disabled={!hasImage}>
              <Download size={13} /> PNG
            </button>
            <button className="btn sm" onClick={() => exportImage('image/jpeg')} disabled={!hasImage}>
              JPG
            </button>
          </div>
        </div>
      </div>

      <div className="pics-body">
        <div className="pics-tools" role="toolbar" aria-label="Werkzeuge">
          {TOOLS.map((entry, index) => (
            <div key={entry.id} className="pics-tool-slot">
              {index > 0 && TOOLS[index - 1].group !== entry.group && <span className="pics-tool-sep" />}
              <button
                className={`pics-tool ${tool === entry.id ? 'on' : ''}`}
                onClick={() => changeTool(entry.id)}
                title={entry.label}
                aria-pressed={tool === entry.id}
              >
                {entry.icon}
              </button>
            </div>
          ))}
        </div>

        <div
          className="pics-stage"
          ref={stageRef}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) pickImage(f);
          }}
          style={{ cursor }}
        >
          {hasImage ? (
            <div
              className="pics-page"
              style={{
                width: doc.width * view.zoom,
                height: doc.height * view.zoom,
                transform: `translate(${view.x}px, ${view.y}px)`,
              }}
            >
              <canvas
                ref={displayRef}
                className="pics-canvas"
                width={doc.width}
                height={doc.height}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onContextMenu={(e) => e.preventDefault()}
              />
              <canvas ref={overlayRef} className="pics-overlay" aria-hidden />
              {textDraft && (
                <textarea
                  ref={textInputRef}
                  className="pics-text-input"
                  value={textDraft.value}
                  onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      commitText();
                    }
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setTextDraft(null);
                    }
                  }}
                  style={{
                    left: textDraft.x * view.zoom,
                    top: textDraft.y * view.zoom,
                    color: color1,
                    fontSize: textSize * view.zoom,
                    fontFamily: `"${textFont}", Inter, sans-serif`,
                    fontWeight: textBold ? 700 : 400,
                  }}
                  placeholder="Text tippen…"
                  rows={1}
                />
              )}
            </div>
          ) : (
            <div className="pics-drop">
              <ImagePlus size={26} />
              <span className="pics-drop-title">Bild öffnen</span>
              <span className="pics-drop-sub mono">klicken, hierher ziehen oder leere Leinwand</span>
              <div className="pics-drop-actions">
                <button className="btn primary sm" onClick={() => imageInput.current?.click()}>
                  <Upload size={13} /> Bild wählen
                </button>
                <button
                  className="btn sm"
                  onClick={() => setDialog({ kind: 'new', width: 1280, height: 800, background: 'white' })}
                >
                  <FilePlus2 size={13} /> Neue Leinwand
                </button>
              </div>
            </div>
          )}
        </div>

        <aside className="pics-panel">
          <div className="pics-panel-head mono">Werkzeug</div>

          {tool === 'select' && (
            <div className="pics-field">
              <span className="pics-field-label">Auswahlform</span>
              <div className="mini-seg">
                <button className={selKind === 'rect' ? 'on' : ''} onClick={() => setSelKind('rect')} title="Rechteck">
                  <Square size={13} />
                </button>
                <button className={selKind === 'ellipse' ? 'on' : ''} onClick={() => setSelKind('ellipse')} title="Ellipse">
                  <Circle size={13} />
                </button>
                <button className={selKind === 'lasso' ? 'on' : ''} onClick={() => setSelKind('lasso')} title="Lasso">
                  <Lasso size={13} />
                </button>
              </div>
            </div>
          )}

          {['pen', 'marker', 'brush', 'eraser', 'rect', 'ellipse', 'triangle', 'rightTriangle', 'line'].includes(tool) && (
            <label className="pics-field">
              <span className="pics-field-label">
                {tool === 'eraser' ? 'Radierergröße' : 'Stärke'}
                <span className="mono">{size}</span>
              </span>
              <input
                type="range"
                min={1}
                max={150}
                value={size}
                onChange={(e) => setSize(Number(e.target.value))}
              />
            </label>
          )}

          {['pen', 'marker', 'brush', 'eraser', 'rect', 'ellipse', 'triangle', 'rightTriangle', 'line', 'text', 'gradient', 'fill'].includes(tool) && (
            <label className="pics-field">
              <span className="pics-field-label">
                Deckkraft
                <span className="mono">{Math.round(opacity * 100)}%</span>
              </span>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.01}
                value={opacity}
                onChange={(e) => setOpacity(Number(e.target.value))}
              />
            </label>
          )}

          {['rect', 'ellipse', 'triangle', 'rightTriangle'].includes(tool) && (
            <>
              <div className="pics-field">
                <span className="pics-field-label">Füllung</span>
                <div className="mini-seg">
                  <button className={!filled ? 'on' : ''} onClick={() => setFilled(false)}>
                    Kontur
                  </button>
                  <button className={filled ? 'on' : ''} onClick={() => setFilled(true)}>
                    Gefüllt
                  </button>
                </div>
              </div>
              <div className="pics-field">
                <span className="pics-field-label">Linienstil</span>
                <div className="mini-seg">
                  <button className={lineStyle === 'solid' ? 'on' : ''} onClick={() => setLineStyle('solid')}>
                    —
                  </button>
                  <button className={lineStyle === 'dashed' ? 'on' : ''} onClick={() => setLineStyle('dashed')}>
                    – –
                  </button>
                  <button className={lineStyle === 'dotted' ? 'on' : ''} onClick={() => setLineStyle('dotted')}>
                    · ·
                  </button>
                </div>
              </div>
            </>
          )}

          {tool === 'line' && (
            <div className="pics-field">
              <span className="pics-field-label">Linienstil</span>
              <div className="mini-seg">
                <button className={lineStyle === 'solid' ? 'on' : ''} onClick={() => setLineStyle('solid')}>
                  durchgezogen
                </button>
                <button className={lineStyle === 'dashed' ? 'on' : ''} onClick={() => setLineStyle('dashed')}>
                  gestrichelt
                </button>
                <button className={lineStyle === 'dotted' ? 'on' : ''} onClick={() => setLineStyle('dotted')}>
                  gepunktet
                </button>
              </div>
            </div>
          )}

          {tool === 'text' && (
            <>
              <div className="pics-field">
                <span className="pics-field-label">Schrift</span>
                <select className="field" value={textFont} onChange={(e) => setTextFont(e.target.value)}>
                  {FONTS.map((font) => (
                    <option key={font.family} value={font.family}>
                      {font.label}
                    </option>
                  ))}
                </select>
              </div>
              <label className="pics-field">
                <span className="pics-field-label">
                  Schriftgröße
                  <span className="mono">{textSize}</span>
                </span>
                <input
                  type="range"
                  min={8}
                  max={128}
                  value={textSize}
                  onChange={(e) => setTextSize(Number(e.target.value))}
                />
              </label>
              <button
                className={`btn sm ${textBold ? 'primary' : ''}`}
                onClick={() => setTextBold(!textBold)}
              >
                fett
              </button>
              <div className="pics-hint mono">Klick auf die Leinwand · Enter setzt den Text · Esc bricht ab</div>
            </>
          )}

          <div className="pics-panel-head mono" style={{ marginTop: 4 }}>
            Farbe
          </div>
          <div className="pics-colors">
            <label className="pics-color" title="Vordergrundfarbe">
              <input type="color" value={color1} onChange={(e) => setColor1(e.target.value)} />
              <span style={{ background: color1 }} />
            </label>
            <label className="pics-color" title="Hintergrund-/Verlaufsfarbe">
              <input type="color" value={color2} onChange={(e) => setColor2(e.target.value)} />
              <span style={{ background: color2 }} />
            </label>
            <button
              className="pics-swap"
              title="Farben tauschen"
              onClick={() => {
                setColor1(color2);
                setColor2(color1);
              }}
            >
              ⇄
            </button>
          </div>
          <div className="pics-swatches">
            {PIC_COLORS.map((swatch) => (
              <button
                key={swatch}
                className={`pics-swatch ${swatch === color1 ? 'on' : ''}`}
                style={{ background: swatch }}
                title={swatch}
                onClick={() => setColor1(swatch)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setColor2(swatch);
                }}
              />
            ))}
          </div>

          <div className="pics-panel-head mono" style={{ marginTop: 4 }}>
            Auswahl
          </div>
          <div className="pics-actions">
            <button className="pics-action" onClick={cropSelection} disabled={!selection} title="Auf Auswahl zuschneiden">
              <Crop size={15} />
            </button>
            <button className="pics-action" onClick={copyArea} disabled={!selection} title="Auswahl kopieren">
              <Copy size={15} />
            </button>
            <button className="pics-action" onClick={pasteArea} disabled={!clipboard.current} title="Einfügen">
              <Download size={15} />
            </button>
            <button className="pics-action" onClick={deleteSelection} disabled={!hasImage} title="Auswahl löschen">
              <Trash2 size={15} />
            </button>
          </div>
          <div className="pics-info mono">
            {selection
              ? `Auswahl ${selection.w} × ${selection.h} px`
              : 'keine Auswahl · Umschalt zieht eine Auswahl auf'}
          </div>

          <div className="pics-panel-head mono" style={{ marginTop: 4 }}>
            Anpassen
          </div>
          {SLIDERS.map((slider) => (
            <label className="pics-field" key={slider.key}>
              <span className="pics-field-label">
                {slider.label}
                <span className="mono">{Number(doc[slider.key]).toFixed(slider.step < 0.1 ? 1 : 2)}</span>
              </span>
              <input
                type="range"
                min={slider.min}
                max={slider.max}
                step={slider.step}
                value={Number(doc[slider.key])}
                onChange={(e) => patch({ [slider.key]: Number(e.target.value) } as Partial<PicsDoc>)}
                disabled={!hasImage}
              />
            </label>
          ))}
          <div className="pics-row2">
            <button className="btn ghost sm" onClick={applyAdjustments} disabled={!hasImage}>
              übernehmen
            </button>
            <button
              className="btn ghost sm"
              onClick={() => patch({ ...PICS_DEFAULTS })}
              disabled={!hasImage}
            >
              zurücksetzen
            </button>
          </div>

          <div className="pics-info mono">
            {doc.src ? `${doc.width} × ${doc.height} px · ${Math.round(view.zoom * 100)} %` : 'kein Bild geladen'}
          </div>
        </aside>
      </div>

      <input
        ref={imageInput}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) pickImage(f);
          e.target.value = '';
        }}
      />

      {dialog && (
        <div className="pics-modal-scrim" onMouseDown={() => setDialog(null)}>
          <div className="pics-modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="pics-modal-head">
              <span>{dialog.kind === 'new' ? 'Neue Leinwand' : 'Leinwandgröße'}</span>
              <button className="pics-top" onClick={() => setDialog(null)}>
                <X size={14} />
              </button>
            </div>
            <div className="pics-modal-body">
              <label className="pics-field">
                <span className="pics-field-label">Breite</span>
                <input
                  className="field"
                  type="number"
                  min={4}
                  max={8000}
                  value={dialog.width}
                  onChange={(e) => setDialog({ ...dialog, width: Number(e.target.value) })}
                />
              </label>
              <label className="pics-field">
                <span className="pics-field-label">Höhe</span>
                <input
                  className="field"
                  type="number"
                  min={4}
                  max={8000}
                  value={dialog.height}
                  onChange={(e) => setDialog({ ...dialog, height: Number(e.target.value) })}
                />
              </label>
              {dialog.kind === 'new' && (
                <div className="pics-field">
                  <span className="pics-field-label">Hintergrund</span>
                  <div className="mini-seg">
                    <button
                      className={dialog.background === 'white' ? 'on' : ''}
                      onClick={() => setDialog({ ...dialog, background: 'white' })}
                    >
                      weiß
                    </button>
                    <button
                      className={dialog.background === 'transparent' ? 'on' : ''}
                      onClick={() => setDialog({ ...dialog, background: 'transparent' })}
                    >
                      transparent
                    </button>
                  </div>
                </div>
              )}
              <div className="pics-modal-actions">
                <button className="btn ghost sm" onClick={() => setDialog(null)}>
                  abbrechen
                </button>
                <button
                  className="btn primary sm"
                  onClick={() => {
                    const width = Math.max(4, Math.min(8000, Math.round(dialog.width) || 1));
                    const height = Math.max(4, Math.min(8000, Math.round(dialog.height) || 1));
                    if (dialog.kind === 'new') {
                      newCanvas(width, height, dialog.background);
                    } else if (baseRef.current) {
                      replaceBase(resizeCanvas(baseRef.current, width, height));
                    }
                    setDialog(null);
                  }}
                >
                  {dialog.kind === 'new' ? 'anlegen' : 'anwenden'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {menu === 'effects' && menuAt && (
        <div
          className="pics-menu pics-menu-fixed"
          style={{ left: menuAt.left, top: menuAt.top }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {EFFECTS.map((effect) => (
            <button key={effect.id} onClick={() => addEffect(effect.id)}>
              {effect.label}
            </button>
          ))}
        </div>
      )}

      {busy && <div className="pics-busy mono">Effekt wird berechnet …</div>}
    </div>
  );
}
