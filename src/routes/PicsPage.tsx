import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Aperture,
  ArrowLeft,
  Blend,
  Brush,
  Check,
  Circle,
  CircleDot,
  CloudFog,
  Contrast,
  Copy,
  Crop,
  Download,
  Eraser,
  Eye,
  EyeOff,
  Focus,
  Grid2x2,
  GripVertical,
  History as HistoryIcon,
  FilePlus2,
  FlipHorizontal2,
  FlipVertical2,
  ImagePlus,
  Layers,
  Lasso,
  Maximize,
  Minus,
  MousePointer2,
  Pipette,
  PaintBucket,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Shapes,
  ScanLine,
  SlidersHorizontal,
  Spline,
  SquareDashed,
  Sparkles,
  Square,
  Terminal as TerminalIcon,
  Thermometer,
  Trash2,
  Triangle,
  TriangleRight,
  Type,
  Wand2,
  Undo2,
  Upload,
  Waves,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getFile, putFile, type WorkspaceFile } from '../lib/storage';
import { download, slugify } from '../lib/utils';
import { toast } from '../lib/toast';
import { FONTS } from '../lib/fonts';
import { pressureWidth } from '../lib/settings';
import { createPicsDoc, picsExcerpt } from '../pics/model';
import { openTerminalForFile } from '../lib/openTerminal';
import { useFileUpdated } from '../lib/aiActions';
import { ColorControls, SliderRow } from '../pics/ColorControls';
import { CurvesDialog } from '../pics/CurvesDialog';
import { applyCurvesToCanvas, createCurves, type CurvesState } from '../pics/curves';
import { hexToRgb, hslToRgb, rgbToHex, rgbToHsl, splitHex } from '../pics/color';
import {
  PICS_DEFAULTS,
  type LayerBlendMode,
  type PicsDoc,
  type PicsLayer,
} from '../pics/types';
import { tr } from '../lib/i18n';
import { FontMenu } from '../docs/FontMenu';
import {
  EFFECTS,
  EFFECT_PARAMS,
  defaultEffectParams,
  PIC_COLORS,
  applyCombined,
  applyEffect,
  applyInSelection,
  bakeFilter,
  combinedActive,
  pointInSelection,
  translateSelection,
  clearSelection,
  compositeSelection,
  copySelection,
  createCanvas,
  cropToSelection,
  fillCanvas,
  flipCanvas,
  FILL_TOLERANCE_MAX,
  WAND_TOLERANCE_MAX,
  floodFill,
  magicSelection,
  maskBoundaryPath,
  maskToCanvas,
  rotateSelectionToMask,
  scaleSelection,
  resizeCanvas,
  rgba,
  rotateCanvas,
  selectionFromPoints,
  selectionPath,
  strokeSelectionOutline,
  type EffectId,
  type Point,
  type Selection,
} from '../pics/ops';

type SaveState = 'saved' | 'saving' | 'dirty';
/** One undo step: the pixels of the base image or of a single layer. */
type HistoryEntry = { target: 'base' | string; src: string };
type ShapeKind = 'rect' | 'ellipse' | 'triangle' | 'rightTriangle' | 'line';
type Tool =
  | 'select'
  | 'wand'
  | 'shape'
  | 'text'
  | 'brush'
  | 'eraser'
  | 'picker'
  | 'fill'
  | 'gradient'
  | 'outline';
type SelKind = Selection['kind'];
type LineStyle = 'solid' | 'dashed' | 'dotted';
type CornerStyle = 'miter' | 'round' | 'bevel';
/** Where the outline sits relative to the selection edge. */
type OutlineLocation = 'inside' | 'outside' | 'center';
type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

const LAYER_BLENDS: { value: LayerBlendMode; label: string }[] = [
  { value: 'source-over', label: 'Normal' },
  { value: 'multiply', label: 'Multiplizieren' },
  { value: 'screen', label: 'Negativ multiplizieren' },
  { value: 'overlay', label: 'Überlagern' },
  { value: 'darken', label: 'Abdunkeln' },
  { value: 'lighten', label: 'Aufhellen' },
  { value: 'color-dodge', label: 'Farbig abwedeln' },
  { value: 'color-burn', label: 'Farbig nachbelichten' },
  { value: 'hard-light', label: 'Hartes Licht' },
  { value: 'soft-light', label: 'Weiches Licht' },
  { value: 'difference', label: 'Differenz' },
  { value: 'exclusion', label: 'Ausschluss' },
  { value: 'hue', label: 'Farbton' },
  { value: 'saturation', label: 'Sättigung' },
  { value: 'color', label: 'Farbe' },
  { value: 'luminosity', label: 'Leuchtkraft' },
  { value: 'xor', label: 'XOR' },
];

const HANDLE_CURSORS: Record<Handle, string> = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
};

const selectionSpots = (sel: Selection): { handle: Handle; x: number; y: number }[] => {
  const right = sel.x + sel.w;
  const bottom = sel.y + sel.h;
  const midX = sel.x + sel.w / 2;
  const midY = sel.y + sel.h / 2;
  return [
    { handle: 'nw', x: sel.x, y: sel.y },
    { handle: 'n', x: midX, y: sel.y },
    { handle: 'ne', x: right, y: sel.y },
    { handle: 'e', x: right, y: midY },
    { handle: 'se', x: right, y: bottom },
    { handle: 's', x: midX, y: bottom },
    { handle: 'sw', x: sel.x, y: bottom },
    { handle: 'w', x: sel.x, y: midY },
  ];
};

const scaledBounds = (
  origin: { x: number; y: number; w: number; h: number },
  handle: Handle,
  point: Point,
) => {
  const min = 4;
  let { x, y, w, h } = origin;
  const right = x + w;
  const bottom = y + h;
  if (handle.includes('w')) {
    x = Math.min(point.x, right - min);
    w = right - x;
  }
  if (handle.includes('e')) w = Math.max(min, point.x - x);
  if (handle.includes('n')) {
    y = Math.min(point.y, bottom - min);
    h = bottom - y;
  }
  if (handle.includes('s')) h = Math.max(min, point.y - y);
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
};

type Gesture =
  | { kind: 'pan'; startClient: Point; startView: { x: number; y: number; zoom: number } }
  | { kind: 'brush'; last: Point }
  | { kind: 'shape'; start: Point; tool: ShapeKind; snapshot: ImageData }
  | { kind: 'gradient'; start: Point; snapshot: ImageData }
  | { kind: 'select'; start: Point; additive: boolean }
  | { kind: 'lasso'; points: Point[] }
  | {
      kind: 'moveSel';
      start: Point;
      origin: Selection;
      snapshot: ImageData;
      clip: HTMLCanvasElement;
      recorded: boolean;
    }
  | {
      kind: 'scaleSel';
      handle: Handle;
      origin: Selection;
      snapshot: ImageData;
      clip: HTMLCanvasElement;
      maskCanvas: HTMLCanvasElement | null;
      recorded: boolean;
    }
  | {
      kind: 'rotateSel';
      origin: Selection;
      snapshot: ImageData;
      clip: HTMLCanvasElement;
      center: Point;
      recorded: boolean;
    }
  | null;

const EFFECT_ICONS: Record<EffectId, React.ReactNode> = {
  invert: <Contrast />,
  blur: <CloudFog />,
  smooth: <Waves />,
  sharpen: <Aperture />,
  unsharp: <Focus />,
  detail: <ScanLine />,
  emboss: <Grid2x2 />,
  findEdges: <ScanLine />,
  contour: <CircleDot />,
  edgeEnhance: <Sparkles />,
};

const TOOLS: { id: Tool; label: string; icon: React.ReactNode; group: number }[] = [
  { id: 'select', label: 'Auswahl (V)', icon: <MousePointer2 />, group: 0 },
  { id: 'wand', label: 'Zauberstab (W)', icon: <Wand2 />, group: 0 },
  { id: 'shape', label: 'Formen (R)', icon: <Shapes />, group: 1 },
  { id: 'outline', label: 'Kontur (O)', icon: <SquareDashed />, group: 1 },
  { id: 'text', label: 'Text (T)', icon: <Type />, group: 1 },
  { id: 'brush', label: 'Pinsel (B)', icon: <Brush />, group: 2 },
  { id: 'eraser', label: 'Radierer (E)', icon: <Eraser />, group: 2 },
  { id: 'picker', label: 'Pipette (K)', icon: <Pipette />, group: 3 },
  { id: 'fill', label: 'Füllen (F)', icon: <PaintBucket />, group: 3 },
  { id: 'gradient', label: 'Verlauf (G)', icon: <Blend />, group: 3 },
];

const DEFAULT_SIZE: Record<string, number> = {
  brush: 12,
  eraser: 30,
  shape: 4,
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

/** Kalki's combined adjustments: channel offsets plus temperature / tint. */
const COMBINED_SLIDERS: {
  key: 'red' | 'blue' | 'yellow' | 'temp' | 'tint';
  label: string;
}[] = [
  { key: 'red', label: 'Rot' },
  { key: 'yellow', label: 'Gelb' },
  { key: 'blue', label: 'Blau' },
  { key: 'temp', label: 'Temperatur' },
  { key: 'tint', label: 'Farbstich' },
];

const CHANNEL_SLIDERS = COMBINED_SLIDERS.filter(
  (slider) => slider.key !== 'temp' && slider.key !== 'tint',
);
const TEMP_SLIDERS = COMBINED_SLIDERS.filter(
  (slider) => slider.key === 'temp' || slider.key === 'tint',
);

/** Every live adjustment, used for the dialog snapshot and its reset. */
const ADJUSTMENT_KEYS = [
  'brightness',
  'contrast',
  'saturation',
  'blur',
  'grayscale',
  'sepia',
  'red',
  'yellow',
  'blue',
  'temp',
  'tint',
] as const;

const effectReset = (kind: 'combined' | 'temperature'): Partial<PicsDoc> =>
  kind === 'combined'
    ? {
        brightness: 1,
        contrast: 1,
        saturation: 1,
        blur: 0,
        grayscale: 0,
        sepia: 0,
        red: 0,
        yellow: 0,
        blue: 0,
      }
    : { temp: 0, tint: 0 };

const filterString = (doc: PicsDoc) =>
  `brightness(${doc.brightness}) contrast(${doc.contrast}) saturate(${doc.saturation}) blur(${doc.blur}px) grayscale(${doc.grayscale}) sepia(${doc.sepia})`;

const dashFor = (style: LineStyle): number[] =>
  style === 'dashed' ? [12, 8] : style === 'dotted' ? [2, 7] : [];

const hexOf = (r: number, g: number, b: number, a = 255) =>
  '#' +
  [r, g, b, a].slice(0, a < 255 ? 4 : 3).map((v) => v.toString(16).padStart(2, '0')).join('');

const clampView = (zoom: number) => Math.min(64, Math.max(0.05, zoom));

export function PicsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [file, setFile] = useState<WorkspaceFile<PicsDoc> | null>(null);
  const [doc, setDoc] = useState<PicsDoc | null>(null);
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [dragLayer, setDragLayer] = useState<string | null>(null);
  const [overLayer, setOverLayer] = useState<string | null>(null);
  /** `base` or the id of the layer the painting tools write to. */
  const [activeLayer, setActiveLayer] = useState<'base' | string>('base');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');

  const [tool, setTool] = useState<Tool>('select');
  const [selKind, setSelKind] = useState<SelKind>('rect');
  const [wandTolerance, setWandTolerance] = useState(32);
  const [fillTolerance, setFillTolerance] = useState(40);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [color1, setColor1] = useState('#000000');
  const [color2, setColor2] = useState('#ffffff');
  const [colorTarget, setColorTarget] = useState<'fg' | 'bg'>('fg');
  const [size, setSize] = useState(6);
  const [opacity, setOpacity] = useState(1);
  const [lineStyle, setLineStyle] = useState<LineStyle>('solid');
  const [cornerStyle, setCornerStyle] = useState<CornerStyle>('miter');
  const [outlineLocation, setOutlineLocation] = useState<OutlineLocation>('center');
  const [shapeKind, setShapeKind] = useState<ShapeKind>('rect');
  const [shapeFill, setShapeFill] = useState<'solid' | 'gradient'>('solid');
  const [capStyle, setCapStyle] = useState<'round' | 'flat'>('round');
  /* Graphic-tablet pressure thins brush/eraser strokes; toggleable. */
  const [pressure, setPressure] = useState(true);
  const [filled, setFilled] = useState(false);
  const [corner, setCorner] = useState(0);
  const [arrowEnd, setArrowEnd] = useState(false);
  const [brushStyle, setBrushStyle] = useState<'round' | 'soft'>('round');
  const [pixelGrid, setPixelGrid] = useState(true);
  /* The displayed canvas can differ from doc.width/height (e.g. legacy images).
     The pixel grid must divide the page by the real source pixels. */
  const [baseDims, setBaseDims] = useState({ width: 0, height: 0 });
  const [historyOpen, setHistoryOpen] = useState(false);
  const [curveOpen, setCurveOpen] = useState(false);
  const [curves, setCurves] = useState<CurvesState>(createCurves);
  const curvesRef = useRef(curves);
  curvesRef.current = curves;
  const curveOpenRef = useRef(false);
  const curvePreviewRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null);
  const [hoverEffect, setHoverEffect] = useState<EffectId | null>(null);
  const hoverEffectRef = useRef<EffectId | null>(null);
  const effectPreviewCache = useRef(new Map<string, HTMLCanvasElement>());
  const [textFont, setTextFont] = useState(FONTS[0].family);
  const [textSize, setTextSize] = useState(48);
  const [textBold, setTextBold] = useState(false);
  const [textDraft, setTextDraft] = useState<{ x: number; y: number; value: string } | null>(
    null,
  );
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  /* Tool antialiasing: off paints hard, pixel-exact edges. */
  const [toolSmooth, setToolSmooth] = useState(true);
  const [space, setSpace] = useState(false);
  const [menu, setMenu] = useState<'effects' | null>(null);
  const [menuAt, setMenuAt] = useState<{ left: number; top: number } | null>(null);
  const [dialog, setDialog] = useState<
    { kind: 'resize' | 'new'; width: number; height: number; background: 'white' | 'transparent' } | null
  >(null);
  const [effectDialog, setEffectDialog] = useState<
    | {
        kind: 'combined' | 'temperature';
        snapshot: Pick<PicsDoc, (typeof ADJUSTMENT_KEYS)[number]>;
      }
    | {
        kind: 'filter';
        effect: EffectId;
        label: string;
        params: Record<string, number>;
      }
    | null
  >(null);
  const [, setHistoryVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  /* The effect dialog floats free of the scrim and can be dragged by its head. */
  const [effectPos, setEffectPos] = useState<{ x: number; y: number } | null>(null);
  const effectDrag = useRef<{ dx: number; dy: number } | null>(null);

  const baseRef = useRef<HTMLCanvasElement | null>(null);
    if (!baseRef.current) baseRef.current = createCanvas(1, 1);
  /** Pixels of every layer above the base bitmap; the painting target. */
  const layerCanvases = useRef(new Map<string, HTMLCanvasElement>());
  const activeRef = useRef<'base' | string>('base');
  const layerInput = useRef<HTMLInputElement>(null);
  const displayRef = useRef<HTMLCanvasElement>(null);
  const filterPreviewRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const textInputRef = useRef<HTMLTextAreaElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);

  const gesture = useRef<Gesture>(null);
  const spaceRef = useRef(false);
  /* The chat can adjust the picture or rename it from its own tab. */
  useFileUpdated(file?.id, (update) => {
    if (update.name) setTitle(update.name);
    const data = update.data as Partial<PicsDoc> | undefined;
    if (!data) return;
    const keys = ['brightness', 'contrast', 'saturation', 'grayscale', 'sepia'] as const;
    const patch: Partial<Record<(typeof keys)[number], number>> = {};
    for (const key of keys) if (typeof data[key] === 'number') patch[key] = data[key];
    if (!Object.keys(patch).length) return;
    setDoc((current) => (current ? { ...current, ...patch } : current));
  });

  const docRef = useRef<PicsDoc | null>(null);
  const viewRef = useRef(view);
  const toolSmoothRef = useRef(toolSmooth);
  toolSmoothRef.current = toolSmooth;
  const selRef = useRef<Selection | null>(null);
  const loadedSrc = useRef<string | null>(null);
  const previousSize = useRef({ width: 0, height: 0 });
  const past = useRef<HistoryEntry[]>([]);
  const future = useRef<HistoryEntry[]>([]);
  const clipboard = useRef<HTMLCanvasElement | null>(null);
  /** Bumped whenever the base bitmap changes, so the preview cache expires. */
  const baseRev = useRef(0);
  const previewRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null);
  const paintingRef = useRef(false);
  const pickFor = useRef<'fg' | 'bg'>('fg');
  /** Colour of the running gesture: left button = foreground, right = background. */
  const paintColor = useRef('#000000');
  const hardLayer = useRef<{ canvas: HTMLCanvasElement; eraser: boolean } | null>(null);
  const spriteCache = useRef(new Map<string, HTMLCanvasElement>());
  const paintSecondary = useRef(false);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [hoverHandle, setHoverHandle] = useState<Handle | null>(null);
  const [hoverRotate, setHoverRotate] = useState(false);
  const rotatePreview = useRef<{ center: Point; angle: number } | null>(null);
  const rotateOffset = 18;
  /** Screen-space offset of the marching ants (animated). */
  const dashPhase = useRef(0);
  const accentRef = useRef('#8b9dff');
  const drawOverlayRef = useRef<() => void>(() => {});
  const pathCache = useRef<{ sel: Selection; path: Path2D } | null>(null);
  const boundaryCache = useRef<{ sel: Selection; path: Path2D } | null>(null);
  const readyRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  const latestRef = useRef<{
    file: WorkspaceFile<PicsDoc> | null;
    doc: PicsDoc | null;
    title: string;
  }>({ file: null, doc: null, title: '' });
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
      layerCanvases.current.clear();
      activeRef.current = 'base';
      setActiveLayer('base');
      past.current = [];
      future.current = [];
      setHistoryVersion((v) => v + 1);
      setDoc({ ...createPicsDoc(), ...f.data });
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
    if (!display || !base || base.width <= 1) return { scale: 1 };
    const rect = display.getBoundingClientRect();
    if (!rect.width) return { scale: 1 };
    const needed = (rect.width / base.width) * (window.devicePixelRatio || 1);
    const maxScale = Math.min(2, Math.sqrt(12_000_000 / (base.width * base.height)));
    const scale = Math.max(0.02, Math.min(needed, maxScale));
    return { scale };
  };

  const drawOverlay = () => {
    const overlay = overlayRef.current;
    const base = baseRef.current;
    if (!overlay || !base || base.width <= 1) return;
    const rect = overlay.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));
    if (overlay.width !== targetW) overlay.width = targetW;
    if (overlay.height !== targetH) overlay.height = targetH;
    const ctx = overlay.getContext('2d')!;
    /* The overlay lives in screen space, independent of the image backing
       store. Selection ants therefore stay crisp at every zoom level. */
    const scaleX = overlay.clientWidth ? overlay.width / overlay.clientWidth : dpr;
    const scaleY = overlay.clientHeight ? overlay.height / overlay.clientHeight : dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    const sel = selRef.current;
    if (!sel) return;
    const view = viewRef.current;
    const zoom = view.zoom;
    const width = 1.6 / zoom;
    ctx.save();
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.translate(view.x, view.y);
    ctx.scale(zoom, zoom);
    const rotation = rotatePreview.current;
    if (rotation) {
      ctx.translate(rotation.center.x, rotation.center.y);
      ctx.rotate(rotation.angle);
      ctx.translate(-rotation.center.x, -rotation.center.y);
    }
    ctx.lineWidth = width;
    const accent = accentRef.current;
    const dash = [7 / zoom, 7 / zoom];
    const phase = dashPhase.current / zoom;
    /* White and accent alternate along the outline and march with time, with
       a soft dark halo so the ants stay legible on light and dark images. */
    const ants = (path: Path2D) => {
      ctx.setLineDash([]);
      ctx.lineWidth = width * 2.6;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.stroke(path);
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.strokeStyle = '#ffffff';
      ctx.lineDashOffset = -phase;
      ctx.stroke(path);
      ctx.strokeStyle = accent;
      ctx.lineDashOffset = -phase + dash[0];
      ctx.stroke(path);
      ctx.lineDashOffset = 0;
    };
    if (sel.kind === 'mask') {
      /* The wand selects arbitrary pixels, so tint the area and trace only
         its outer edge instead of stroking every span. */
      ctx.fillStyle = rgba(accent, 0.16);
      ctx.fill(selectionPathFor(sel));
      ants(boundaryFor(sel));
    } else {
      ants(selectionPathFor(sel));
    }
    if (!rotation && (tool === 'select' || tool === 'wand')) {
      const size = 7 / zoom;
      ctx.setLineDash([]);
      ctx.lineWidth = 1 / zoom;
      for (const spot of selectionSpots(sel)) {
        ctx.fillStyle = accent;
        ctx.fillRect(spot.x - size / 2, spot.y - size / 2, size, size);
        ctx.strokeStyle = '#111111';
        ctx.strokeRect(spot.x - size / 2, spot.y - size / 2, size, size);
      }
      const grip = rotateGrip(sel, zoom, rotateOffset);
      ctx.strokeStyle = accent;
      ctx.beginPath();
      ctx.moveTo(sel.x + sel.w / 2, sel.y);
      ctx.lineTo(grip.x, grip.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(grip.x, grip.y, 4.5 / zoom, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.strokeStyle = '#111111';
      ctx.stroke();
    }
    ctx.restore();
  };

  drawOverlayRef.current = drawOverlay;

  /** Memoised outlines so the animated repaint stays cheap. */
  const selectionPathFor = (sel: Selection) => {
    if (pathCache.current?.sel === sel) return pathCache.current.path;
    const path = selectionPath(sel);
    pathCache.current = { sel, path };
    return path;
  };

  const boundaryFor = (sel: Selection) => {
    if (boundaryCache.current?.sel === sel) return boundaryCache.current.path;
    const path = maskBoundaryPath(sel);
    boundaryCache.current = { sel, path };
    return path;
  };

  /**
   * Colour adjustments are real per-pixel maths (channel offsets, temperature,
   * tint), so the live preview draws a cached copy instead of a CSS filter.
   */
  const adjustedSource = (d: PicsDoc | null) => {
    const base = baseRef.current!;
    if (!d || !combinedActive(d) || paintingRef.current) return base;
    const key = `${baseRev.current}|${base.width}x${base.height}|${d.red},${d.blue},${d.yellow},${d.temp},${d.tint}`;
    if (previewRef.current?.key === key) return previewRef.current.canvas;
    const canvas = createCanvas(base.width, base.height);
    canvas.getContext('2d')!.drawImage(base, 0, 0);
    applyCombined(canvas, d);
    previewRef.current = { key, canvas };
    return canvas;
  };

  /** While the curves dialog is open, draw its live preview over the image. */
  const curvedSource = (source: HTMLCanvasElement) => {
    const d = docRef.current;
    const key = `${baseRev.current}|${source.width}x${source.height}|${d?.red},${d?.blue},${d?.yellow},${d?.temp},${d?.tint}|${JSON.stringify(curvesRef.current)}`;
    if (curvePreviewRef.current?.key === key) return curvePreviewRef.current.canvas;
    const canvas = createCanvas(source.width, source.height);
    canvas.getContext('2d')!.drawImage(source, 0, 0);
    applyCurvesToCanvas(canvas, curvesRef.current);
    curvePreviewRef.current = { key, canvas };
    return canvas;
  };

  const drawDisplay = () => {
    const base = baseRef.current;
    const display = displayRef.current;
    if (!base || !display || base.width <= 1) return;
    const d = docRef.current;
    const source = adjustedSource(d);
    const previewSource = curveOpenRef.current ? curvedSource(source) : source;
    const { scale } = displayScale();
    const width = Math.max(1, Math.round(base.width * scale));
    const height = Math.max(1, Math.round(base.height * scale));
    if (display.width !== width) display.width = width;
    if (display.height !== height) display.height = height;
    display.style.imageRendering = 'pixelated';
    const ctx = display.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, display.width, display.height);
    ctx.imageSmoothingEnabled = false;
    ctx.save();
    ctx.scale(scale, scale);
    const filter = d ? filterString(d) : '';
    const sel = selRef.current;
    if (sel) {
      /* With a selection the filter preview only covers the selected pixels,
         matching what "übernehmen" will bake. */
      ctx.drawImage(base, 0, 0);
      ctx.save();
      ctx.clip(selectionPath(sel));
      ctx.filter = filter;
      ctx.drawImage(previewSource, 0, 0);
      ctx.restore();
    } else {
      if (filter) ctx.filter = filter;
      ctx.drawImage(previewSource, 0, 0);
    }
    /* Hovering an effect in the menu previews it on the canvas (or selection). */
    const previewEffectId = hoverEffectRef.current;
    if (previewEffectId) {
      const effectSource = surface();
      const key = `${baseRev.current}|${activeRef.current}|${base.width}x${base.height}|${previewEffectId}`;
      let preview = effectPreviewCache.current.get(key);
      if (!preview) {
        preview = createCanvas(base.width, base.height);
        preview.getContext('2d')!.drawImage(effectSource, 0, 0);
        applyEffect(preview, previewEffectId, defaultEffectParams(previewEffectId));
        effectPreviewCache.current.set(key, preview);
      }
      ctx.save();
      if (sel) ctx.clip(selectionPath(sel));
      if (filter) ctx.filter = filter;
      ctx.drawImage(preview, 0, 0);
      ctx.restore();
    }
    /* Layer canvases sit above the retouched base picture. */
    for (const layer of docRef.current?.layers ?? []) {
      if (!layer.visible || layer.opacity <= 0) continue;
      const canvas = layerCanvases.current.get(layer.id);
      if (!canvas) continue;
      ctx.save();
      ctx.globalAlpha = layer.opacity;
      ctx.globalCompositeOperation = layer.mode ?? 'source-over';
      ctx.drawImage(canvas, 0, 0, base.width, base.height);
      ctx.restore();
    }
    /* The running stroke previews on top of the whole stack. */
    const hard = hardLayer.current;
    if (hard) {
      ctx.save();
      clipToSelection(ctx);
      ctx.globalCompositeOperation = hard.eraser ? 'destination-out' : 'source-over';
      ctx.globalAlpha = hard.eraser ? opacity : 1;
      ctx.drawImage(hard.canvas, 0, 0);
      ctx.restore();
    }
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
    /* Layers follow the document size, so new pixels always line up. */
    for (const [id, canvas] of layerCanvases.current) {
      if (canvas.width === base.width && canvas.height === base.height) continue;
      const scaled = createCanvas(base.width, base.height);
      scaled.getContext('2d')!.drawImage(canvas, 0, 0, base.width, base.height);
      layerCanvases.current.set(id, scaled);
    }
    baseRev.current += 1;
    setBaseDims({ width: base.width, height: base.height });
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
    image.onerror = () => toast(tr('Bild konnte nicht gelesen werden'), 'error');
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
        name: title.trim() || 'Pic',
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
        name: latest.title.trim() || 'Pic',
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
    baseRev.current += 1;
    setBaseDims({ width: base.width, height: base.height });
    drawDisplay();
  };

  /* ---------------------------------------------------------- *
   * Active surface: base bitmap or one of the layer canvases
   * ---------------------------------------------------------- */
  const layerCanvasFor = (id: string): HTMLCanvasElement => {
    const existing = layerCanvases.current.get(id);
    if (existing) return existing;
    const base = baseRef.current;
    const width = Math.max(1, base?.width ?? docRef.current?.width ?? 1);
    const height = Math.max(1, base?.height ?? docRef.current?.height ?? 1);
    const canvas = createCanvas(width, height);
    layerCanvases.current.set(id, canvas);
    return canvas;
  };

  /** The canvas the painting tools currently write to. */
  const surface = (): HTMLCanvasElement => {
    const id = activeRef.current;
    return id === 'base' ? baseRef.current! : layerCanvasFor(id);
  };

  /** Stores the active surface: the base bitmap or a layer's PNG. */
  const commitSurface = () => {
    const id = activeRef.current;
    if (id === 'base') {
      commitBase();
      return;
    }
    const canvas = layerCanvases.current.get(id);
    if (!canvas) return;
    const src = canvas.toDataURL('image/png');
    setDoc((current) =>
      current
        ? {
            ...current,
            layers: (current.layers ?? []).map((layer) =>
              layer.id === id ? { ...layer, src } : layer,
            ),
          }
        : current,
    );
    baseRev.current += 1;
    drawDisplay();
  };

  /** Structural image actions always belong to the base picture. */
  const targetBase = () => {
    if (activeRef.current === 'base') return;
    commitSurface();
    activeRef.current = 'base';
    setActiveLayer('base');
  };

  const selectLayer = (id: 'base' | string) => {
    if (activeRef.current === id) return;
    if (id !== 'base' && !(docRef.current?.layers ?? []).some((layer) => layer.id === id)) {
      return;
    }
    commitSurface();
    activeRef.current = id;
    setActiveLayer(id);
    drawDisplay();
  };

  const pushHistory = () => {
    const d = docRef.current;
    if (!d?.src) return;
    const entry = snapshotOf(activeRef.current);
    if (!entry) return;
    past.current.push(entry);
    if (past.current.length > 24) past.current.shift();
    future.current = [];
    setHistoryVersion((v) => v + 1);
  };

  /** Current pixels of a surface, for the undo stack. */
  const snapshotOf = (target: 'base' | string): HistoryEntry | null => {
    if (target === 'base') {
      const src = docRef.current?.src;
      return src ? { target, src } : null;
    }
    const canvas = layerCanvases.current.get(target);
    return canvas ? { target, src: canvas.toDataURL('image/png') } : null;
  };

  const restore = (entry: HistoryEntry) => {
    const exists =
      entry.target === 'base' ||
      (docRef.current?.layers ?? []).some((layer) => layer.id === entry.target);
    /* A step of a layer that no longer exists cannot be restored. */
    if (!exists) return;
    const target = entry.target;
    activeRef.current = target;
    setActiveLayer(target);
    if (target === 'base') {
      loadedSrc.current = null;
      setDoc((current) => (current ? { ...current, src: entry.src } : current));
      setHistoryVersion((v) => v + 1);
      return;
    }
    const image = new Image();
    image.onload = () => {
      const canvas = layerCanvasFor(target);
      const ctx = canvas.getContext('2d')!;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      setDoc((current) =>
        current
          ? {
              ...current,
              layers: (current.layers ?? []).map((layer) =>
                layer.id === target ? { ...layer, src: entry.src } : layer,
              ),
            }
          : current,
      );
      baseRev.current += 1;
      drawDisplay();
    };
    image.src = entry.src;
    setHistoryVersion((v) => v + 1);
  };

  const undo = () => {
    const d = docRef.current;
    if (!d || !past.current.length) return;
    const previous = past.current.pop()!;
    const current = snapshotOf(previous.target);
    if (current) future.current.push(current);
    restore(previous);
  };

  const redo = () => {
    const d = docRef.current;
    if (!d || !future.current.length) return;
    const next = future.current.pop()!;
    const current = snapshotOf(next.target);
    if (current) past.current.push(current);
    restore(next);
  };

  const replaceBase = (next: HTMLCanvasElement, refit = true) => {
    targetBase();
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

  const rotateGrip = (sel: Selection, zoom: number, offset: number) => ({
    x: sel.x + sel.w / 2,
    y: sel.y - offset / zoom,
  });

  const rotateHandleAt = (e: React.PointerEvent<HTMLElement>) => {
    const sel = selRef.current;
    const display = displayRef.current;
    const base = baseRef.current;
    if (!sel || !display || !base) return false;
    const rect = display.getBoundingClientRect();
    if (!rect.width) return false;
    const grip = rotateGrip(sel, viewRef.current.zoom, rotateOffset);
    const cx = rect.left + (grip.x / base.width) * rect.width;
    const cy = rect.top + (grip.y / base.height) * rect.height;
    return Math.hypot(e.clientX - cx, e.clientY - cy) <= 9;
  };

  /** Which resize grip of the current selection sits under the pointer. */
  const handleAt = (e: React.PointerEvent<HTMLElement>): Handle | null => {
    const sel = selRef.current;
    const display = displayRef.current;
    const base = baseRef.current;
    if (!sel || !display || !base) return null;
    const rect = display.getBoundingClientRect();
    if (!rect.width) return null;
    for (const spot of selectionSpots(sel)) {
      const cx = rect.left + (spot.x / base.width) * rect.width;
      const cy = rect.top + (spot.y / base.height) * rect.height;
      if (Math.abs(e.clientX - cx) <= 7 && Math.abs(e.clientY - cy) <= 7) return spot.handle;
    }
    return null;
  };

  const strokeStyle = () => rgba(color1, opacity);

  /** Brush, shapes and fills only touch pixels inside an active selection. */
  const clipToSelection = (ctx: CanvasRenderingContext2D) => {
    const sel = selRef.current;
    if (sel) ctx.clip(selectionPath(sel));
  };

  /** Pen pressure thins the stroke; mice and touch keep the full size. */
  const strokeWidth = (e: React.PointerEvent<HTMLElement>, base = size) => {
    if (!pressure || e.pointerType !== 'pen' || !e.pressure) return base;
    return pressureWidth(base, e.pressure);
  };

  const paintDot = (
    ctx: CanvasRenderingContext2D,
    point: Point,
    eraser: boolean,
    width = size,
  ) => {
    ctx.save();
    clipToSelection(ctx);
    ctx.globalCompositeOperation = eraser ? 'destination-out' : 'source-over';
    ctx.globalAlpha = eraser ? opacity : 1;
    const radius = Math.max(0.5, width / 2);
    if (!eraser && brushStyle === 'soft') {
      /* Soft round brush: a radial falloff instead of a hard disc. */
      const gradient = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, radius);
      gradient.addColorStop(0, rgba(paintColor.current, 1));
      gradient.addColorStop(0.55, rgba(paintColor.current, 0.7));
      gradient.addColorStop(1, rgba(paintColor.current, 0));
      ctx.fillStyle = gradient;
    } else {
      ctx.fillStyle = eraser ? '#000000' : paintColor.current;
    }
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  /**
   * The eraser collects its stroke in a coverage mask first. The mask is
   * composited once when the stroke ends, so opacity is the share of alpha
   * removed per stroke instead of being applied again at every overlap.
   */
  const paintEraseMaskDot = (
    ctx: CanvasRenderingContext2D,
    point: Point,
    width: number,
  ) => {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(point.x, point.y, Math.max(0.5, width / 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const paintEraseMaskLine = (
    ctx: CanvasRenderingContext2D,
    from: Point,
    to: Point,
    width: number,
  ) => {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(0.5, width);
    ctx.lineCap = capStyle === 'flat' ? 'butt' : 'round';
    ctx.lineJoin = capStyle === 'flat' ? 'miter' : 'round';
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  };

  /** Thresholds an offscreen tool layer to hard 0/255 edges. */
  const hardenAlpha = (canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext('2d')!;
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = image.data;
    for (let i = 3; i < data.length; i += 4) data[i] = data[i] >= 128 ? 255 : 0;
    ctx.putImageData(image, 0, 0);
  };

  /** Hard brush stamp, cached by size, cap and colour. */
  const hardSprite = (width: number, colour: string) => {
    const d = Math.max(1, Math.round(width));
    const key = `${d}|${capStyle}|${colour}`;
    const cached = spriteCache.current.get(key);
    if (cached) return cached;
    const canvas = createCanvas(d, d);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = colour;
    if (capStyle === 'flat') {
      ctx.fillRect(0, 0, d, d);
    } else {
      const radius = d / 2;
      const limit = radius * radius;
      for (let y = 0; y < d; y += 1) {
        for (let x = 0; x < d; x += 1) {
          const dx = x + 0.5 - radius;
          const dy = y + 0.5 - radius;
          if (dx * dx + dy * dy <= limit) ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    spriteCache.current.set(key, canvas);
    return canvas;
  };

  const stampHard = (
    ctx: CanvasRenderingContext2D,
    point: Point,
    eraser: boolean,
    width: number,
  ) => {
    const sprite = hardSprite(Math.max(1, width), eraser ? '#000000' : paintColor.current);
    ctx.drawImage(
      sprite,
      Math.round(point.x - sprite.width / 2),
      Math.round(point.y - sprite.height / 2),
    );
  };

  const paintHardLine = (
    ctx: CanvasRenderingContext2D,
    from: Point,
    to: Point,
    eraser: boolean,
    width: number,
  ) => {
    const step = Math.max(1, Math.round(width) * 0.34);
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const count = Math.max(1, Math.ceil(distance / step));
    for (let i = 1; i <= count; i += 1) {
      const t = i / count;
      stampHard(
        ctx,
        { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t },
        eraser,
        width,
      );
    }
  };

  const drawShape = (
    ctx: CanvasRenderingContext2D,
    shape: ShapeKind,
    a: Point,
    b: Point,
    alpha: number,
  ) => {
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    const w = Math.abs(b.x - a.x);
    const h = Math.abs(b.y - a.y);
    ctx.save();
    clipToSelection(ctx);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = paintColor.current;
    let fill: string | CanvasGradient = paintColor.current;
    if (filled && shape !== 'line' && shapeFill === 'gradient') {
      const gradient = ctx.createLinearGradient(x, y, x + w, y + h);
      gradient.addColorStop(0, paintColor.current);
      gradient.addColorStop(1, paintSecondary.current ? color1 : color2);
      fill = gradient;
    }
    ctx.fillStyle = fill;
    ctx.lineWidth = Math.max(1, size);
    ctx.lineJoin = capStyle === 'flat' ? 'miter' : 'round';
    ctx.lineCap = capStyle === 'flat' ? 'butt' : 'round';
    ctx.setLineDash(dashFor(lineStyle));
    ctx.beginPath();
    if (shape === 'rect') {
      if (corner > 0) {
        const r = Math.min(corner, w / 2, h / 2);
        ctx.roundRect(x, y, w, h, r);
      } else ctx.rect(x, y, w, h);
    } else if (shape === 'ellipse') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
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
    if (shape === 'line') {
      ctx.stroke();
      if (arrowEnd) {
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        const head = Math.max(8, size * 3);
        ctx.setLineDash([]);
        ctx.fillStyle = paintColor.current;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(
          b.x - Math.cos(angle - Math.PI / 7) * head,
          b.y - Math.sin(angle - Math.PI / 7) * head,
        );
        ctx.lineTo(
          b.x - Math.cos(angle + Math.PI / 7) * head,
          b.y - Math.sin(angle + Math.PI / 7) * head,
        );
        ctx.closePath();
        ctx.fill();
      }
    } else {
      if (filled) ctx.fill();
      if (size > 0) ctx.stroke();
    }
    ctx.restore();
  };

  const paintShape = (
    ctx: CanvasRenderingContext2D,
    shape: ShapeKind,
    a: Point,
    b: Point,
  ) => {
    if (toolSmoothRef.current) {
      drawShape(ctx, shape, a, b, 1);
      return;
    }
    const base = baseRef.current!;
    const layer = createCanvas(base.width, base.height);
    drawShape(layer.getContext('2d')!, shape, a, b, 1);
    hardenAlpha(layer);
    ctx.drawImage(layer, 0, 0);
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
    /* Right button paints with the secondary colour instead of opening the
       browser menu (the canvas swallows contextmenu). */
    paintSecondary.current = e.button === 2;
    paintColor.current = e.button === 2 ? color2 : color1;
    const d = docRef.current;
    const base = baseRef.current;
    if (!d || !base || !d.src) return;
    if (e.button === 1 || spaceRef.current) {
      beginPan(e);
      return;
    }
    const point = toImage(e.clientX, e.clientY);
    const target = surface();
    const ctx = target.getContext('2d')!;

    if ((tool === 'select' || tool === 'wand') && selRef.current && rotateHandleAt(e)) {
      const origin = selRef.current;
      paintingRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      gesture.current = {
        kind: 'rotateSel',
        origin,
        snapshot: ctx.getImageData(0, 0, base.width, base.height),
        clip: copySelection(target, origin),
        center: { x: origin.x + origin.w / 2, y: origin.y + origin.h / 2 },
        recorded: false,
      };
      return;
    }

    if ((tool === 'select' || tool === 'wand') && selRef.current) {
      const handle = handleAt(e);
      if (handle) {
        const origin = selRef.current;
        paintingRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        gesture.current = {
          kind: 'scaleSel',
          handle,
          origin,
          snapshot: ctx.getImageData(0, 0, base.width, base.height),
          clip: copySelection(target, origin),
          maskCanvas: origin.kind === 'mask' ? maskToCanvas(origin) : null,
          recorded: false,
        };
        return;
      }
    }

    if (point.x < 0 || point.y < 0 || point.x > base.width || point.y > base.height) return;

    if (tool === 'picker') {
      const [r, g, b, a] = ctx.getImageData(
        Math.min(base.width - 1, Math.floor(point.x)),
        Math.min(base.height - 1, Math.floor(point.y)),
        1,
        1,
      ).data;
      const picked = hexOf(r, g, b, a);
      /* Right button fills the secondary colour, like the painting tools. */
      const secondary = paintSecondary.current || pickFor.current === 'bg';
      if (secondary) setColor2(picked);
      else setColor1(picked);
      pickFor.current = 'fg';
      toast(`${tr('Farbe')} ${picked} · ${tr(secondary ? 'Sekundär' : 'Primär')}`);
      return;
    }

    if (tool === 'fill') {
      pushHistory();
      const sel = selRef.current;
      if (sel) {
        const layer = createCanvas(base.width, base.height);
        layer.getContext('2d')!.drawImage(target, 0, 0);
        if (floodFill(layer, point, paintColor.current, fillTolerance)) {
          compositeSelection(target, layer, sel);
          commitSurface();
        } else {
          past.current.pop();
        }
      } else {
        const changed = floodFill(target, point, paintColor.current, fillTolerance);
        if (changed) commitSurface();
        else past.current.pop();
      }
      return;
    }

    if (tool === 'text') {
      setTextDraft({ x: point.x, y: point.y, value: '' });
      return;
    }

    if (tool === 'wand') {
      const next = magicSelection(target, point, wandTolerance, e.shiftKey ? selRef.current : null);
      if (!next)
        toast(tr('Keine Fläche gefunden – Toleranz erhöhen'), 'error');
      else updateSelection(next);
      return;
    }

    if (tool === 'select') {
      const current = selRef.current;
      if (current && !e.shiftKey && pointInSelection(current, point)) {
        paintingRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        gesture.current = {
          kind: 'moveSel',
          start: point,
          origin: current,
          snapshot: ctx.getImageData(0, 0, base.width, base.height),
          clip: copySelection(target, current),
          recorded: false,
        };
        return;
      }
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
      paintingRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      gesture.current = {
        kind: 'gradient',
        start: point,
        snapshot: ctx.getImageData(0, 0, base.width, base.height),
      };
      return;
    }

    if (tool === 'outline') {
      const sel = selRef.current;
      if (!sel) {
        toast(tr('Zuerst eine Auswahl treffen'), 'error');
        return;
      }
      pushHistory();
      strokeSelectionOutline(ctx, sel, {
        width: size,
        color: paintColor.current,
        dash: dashFor(lineStyle),
        corner: cornerStyle,
        location: outlineLocation,
      });
      commitSurface();
      toast(tr('Kontur gezeichnet'));
      return;
    }

    if (tool === 'shape') {
      pushHistory();
      paintingRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      gesture.current = {
        kind: 'shape',
        start: point,
        tool: shapeKind,
        snapshot: ctx.getImageData(0, 0, base.width, base.height),
      };
      return;
    }

    // brush / eraser
    pushHistory();
    paintingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === 'eraser') {
      const layer = createCanvas(base.width, base.height);
      hardLayer.current = { canvas: layer, eraser: true };
      const layerCtx = layer.getContext('2d')!;
      if (toolSmoothRef.current) paintEraseMaskDot(layerCtx, point, strokeWidth(e));
      else stampHard(layerCtx, point, true, strokeWidth(e));
    } else if (toolSmoothRef.current) {
      paintDot(ctx, point, false, strokeWidth(e));
    } else {
      const layer = createCanvas(base.width, base.height);
      hardLayer.current = { canvas: layer, eraser: false };
      stampHard(layer.getContext('2d')!, point, false, strokeWidth(e));
    }
    drawDisplay();
    gesture.current = { kind: 'brush', last: point };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const g = gesture.current;
    if (docRef.current?.src) {
      const p = toImage(e.clientX, e.clientY);
      setCursorPos({ x: Math.round(p.x), y: Math.round(p.y) });
    }
    if (!g) {
      const selectionTool = tool === 'select' || tool === 'wand';
      setHoverHandle(selectionTool ? handleAt(e) : null);
      setHoverRotate(selectionTool ? rotateHandleAt(e) : false);
      return;
    }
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
    const target = surface();
    const ctx = target.getContext('2d')!;
    if (g.kind === 'brush') {
      const hard = hardLayer.current;
      if (hard?.eraser) {
        const layerCtx = hard.canvas.getContext('2d')!;
        if (toolSmoothRef.current) {
          paintEraseMaskLine(layerCtx, g.last, point, strokeWidth(e));
        } else {
          paintHardLine(layerCtx, g.last, point, true, strokeWidth(e));
        }
        g.last = point;
        drawDisplay();
        return;
      }
      if (!toolSmoothRef.current && hard) {
        paintHardLine(
          hard.canvas.getContext('2d')!,
          g.last,
          point,
          false,
          strokeWidth(e),
        );
        g.last = point;
        drawDisplay();
        return;
      }
      if (tool === 'brush' && brushStyle === 'soft') {
        const width = strokeWidth(e);
        const distance = Math.hypot(point.x - g.last.x, point.y - g.last.y);
        const steps = Math.max(1, Math.ceil(distance / Math.max(1, width * 0.15)));
        for (let i = 1; i <= steps; i += 1) {
          const t = i / steps;
          paintDot(
            ctx,
            { x: g.last.x + (point.x - g.last.x) * t, y: g.last.y + (point.y - g.last.y) * t },
            false,
            width,
          );
        }
        g.last = point;
        drawDisplay();
        return;
      }
      ctx.save();
      clipToSelection(ctx);
      ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
      ctx.globalAlpha = tool === 'eraser' ? opacity : 1;
      ctx.strokeStyle = tool === 'eraser' ? '#000000' : paintColor.current;
      ctx.lineWidth = strokeWidth(e);
      ctx.lineCap = capStyle === 'flat' ? 'butt' : 'round';
      ctx.lineJoin = capStyle === 'flat' ? 'miter' : 'round';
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
      let end = point;
      if (e.shiftKey) {
        /* Shift snaps squares/circles and lines to 45° steps. */
        if (g.tool === 'line') {
          const angle = Math.round(Math.atan2(point.y - g.start.y, point.x - g.start.x) / (Math.PI / 4)) * (Math.PI / 4);
          const length = Math.hypot(point.x - g.start.x, point.y - g.start.y);
          end = {
            x: g.start.x + Math.cos(angle) * length,
            y: g.start.y + Math.sin(angle) * length,
          };
        } else {
          const dx = point.x - g.start.x;
          const dy = point.y - g.start.y;
          const side = Math.max(Math.abs(dx), Math.abs(dy));
          end = {
            x: g.start.x + (dx < 0 ? -side : side),
            y: g.start.y + (dy < 0 ? -side : side),
          };
        }
      }
      paintShape(ctx, g.tool, g.start, end);
      drawDisplay();
      return;
    }
    if (g.kind === 'gradient') {
      ctx.putImageData(g.snapshot, 0, 0);
      const gradient = ctx.createLinearGradient(g.start.x, g.start.y, point.x, point.y);
      const from = paintSecondary.current ? color2 : color1;
      const to = paintSecondary.current ? color1 : color2;
      gradient.addColorStop(0, from);
      gradient.addColorStop(1, to);
      ctx.save();
      clipToSelection(ctx);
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
      return;
    }
    if (g.kind === 'moveSel') {
      const dx = point.x - g.start.x;
      const dy = point.y - g.start.y;
      if (!g.recorded) {
        if (Math.hypot(dx, dy) < 1) return;
        pushHistory();
        g.recorded = true;
      }
      const moved = translateSelection(g.origin, dx, dy);
      ctx.putImageData(g.snapshot, 0, 0);
      ctx.save();
      ctx.clip(selectionPath(g.origin));
      ctx.clearRect(g.origin.x, g.origin.y, g.origin.w, g.origin.h);
      ctx.restore();
      ctx.save();
      ctx.clip(selectionPath(moved));
      ctx.clearRect(moved.x, moved.y, moved.w, moved.h);
      ctx.drawImage(g.clip, moved.x, moved.y);
      ctx.restore();
      updateSelection(moved);
      drawDisplay();
      return;
    }
    if (g.kind === 'scaleSel') {
      const originRect = { x: g.origin.x, y: g.origin.y, w: g.origin.w, h: g.origin.h };
      const next = scaledBounds(originRect, g.handle, point);
      if (!g.recorded) {
        if (Math.abs(next.w - originRect.w) < 1 && Math.abs(next.h - originRect.h) < 1) return;
        pushHistory();
        g.recorded = true;
      }
      const nextSel = scaleSelection(g.origin, originRect, next, g.maskCanvas);
      ctx.putImageData(g.snapshot, 0, 0);
      ctx.save();
      ctx.clip(selectionPath(g.origin));
      ctx.clearRect(originRect.x, originRect.y, originRect.w, originRect.h);
      ctx.restore();
      ctx.save();
      ctx.clip(selectionPath(nextSel));
      ctx.clearRect(next.x, next.y, next.w, next.h);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(
        g.clip,
        0,
        0,
        originRect.w,
        originRect.h,
        next.x,
        next.y,
        next.w,
        next.h,
      );
      ctx.restore();
      updateSelection(nextSel);
      drawDisplay();
      return;
    }
    if (g.kind === 'rotateSel') {
      let angle = Math.atan2(point.y - g.center.y, point.x - g.center.x) + Math.PI / 2;
      if (e.shiftKey) angle = Math.round(angle / (Math.PI / 12)) * (Math.PI / 12);
      if (!g.recorded) {
        if (Math.abs(angle) < 0.01) return;
        pushHistory();
        g.recorded = true;
      }
      rotatePreview.current = { center: g.center, angle };
      ctx.putImageData(g.snapshot, 0, 0);
      ctx.save();
      ctx.clip(selectionPath(g.origin));
      ctx.clearRect(g.origin.x, g.origin.y, g.origin.w, g.origin.h);
      ctx.restore();
      ctx.save();
      ctx.translate(g.center.x, g.center.y);
      ctx.rotate(angle);
      ctx.translate(-g.center.x, -g.center.y);
      ctx.save();
      ctx.clip(selectionPath(g.origin));
      ctx.clearRect(g.origin.x, g.origin.y, g.origin.w, g.origin.h);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(g.clip, g.origin.x, g.origin.y);
      ctx.restore();
      ctx.restore();
      drawDisplay();
    }
  };

  const onPointerUp = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (g.kind === 'brush') {
      paintingRef.current = false;
      const hard = hardLayer.current;
      if (hard) {
        hardLayer.current = null;
        const target = surface();
        const ctx = target.getContext('2d')!;
        ctx.save();
        clipToSelection(ctx);
        ctx.globalCompositeOperation = hard.eraser ? 'destination-out' : 'source-over';
        ctx.globalAlpha = hard.eraser ? opacity : 1;
        ctx.drawImage(hard.canvas, 0, 0);
        ctx.restore();
      }
      commitSurface();
    }
    if (g.kind === 'shape' || g.kind === 'gradient') {
      paintingRef.current = false;
      commitSurface();
    }
    if (g.kind === 'moveSel' || g.kind === 'scaleSel') {
      paintingRef.current = false;
      commitSurface();
    }
    if (g.kind === 'scaleSel') setHoverHandle(null);
    if (g.kind === 'rotateSel') {
      const rotation = rotatePreview.current;
      rotatePreview.current = null;
      paintingRef.current = false;
      const base = baseRef.current;
      if (rotation && g.recorded && base) {
        const next = rotateSelectionToMask(g.origin, rotation.angle, base.width, base.height);
        if (next) updateSelection(next);
        commitSurface();
      } else {
        drawDisplay();
      }
      setHoverRotate(false);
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

  /* Marching ants: repaint only the overlay, at display refresh rate. */
  useEffect(() => {
    const stage = stageRef.current;
    if (stage) {
      const value = getComputedStyle(stage).getPropertyValue('--accent').trim();
      if (value) accentRef.current = value;
    }
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;
    let frame = 0;
    const tick = (time: number) => {
      if (selRef.current) {
        dashPhase.current = (time / 1000) * 26;
        drawOverlayRef.current();
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, notFound]);

  /* Decode stored layers once the document is available. */
  useEffect(() => {
    if (!doc) return;
    syncLayers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.layers]);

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

  /* The selection overlay is screen-space; panning and zooming move its
     outlines without touching the canvas bitmap. */
  useEffect(() => {
    drawOverlay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.x, view.y, view.zoom, selection]);


  /* Sliders repaint the live preview (CSS filters + combined adjustments). */
  useEffect(() => {
    drawDisplay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    doc?.brightness,
    doc?.contrast,
    doc?.saturation,
    doc?.blur,
    doc?.grayscale,
    doc?.sepia,
    doc?.red,
    doc?.blue,
    doc?.yellow,
    doc?.temp,
    doc?.tint,
  ]);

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

  const drawText = (
    ctx: CanvasRenderingContext2D,
    draft: { x: number; y: number; value: string },
    text: string,
    alpha: number,
  ) => {
    ctx.save();
    clipToSelection(ctx);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = paintColor.current;
    ctx.textBaseline = 'top';
    ctx.font = `${textBold ? '700 ' : ''}${textSize}px "${textFont}", system-ui, sans-serif`;
    text.split('\n').forEach((line, index) => {
      ctx.fillText(line, draft.x, draft.y + index * textSize * 1.25);
    });
    ctx.restore();
  };

  const commitText = () => {
    if (!textDraft) return;
    const text = textDraft.value.replace(/\r/g, '');
    setTextDraft(null);
    if (!text.trim()) return;
    const target = surface();
    const ctx = target.getContext('2d')!;
    pushHistory();
    if (toolSmoothRef.current) {
      drawText(ctx, textDraft, text, 1);
    } else {
      const layer = createCanvas(target.width, target.height);
      drawText(layer.getContext('2d')!, textDraft, text, 1);
      hardenAlpha(layer);
      ctx.drawImage(layer, 0, 0);
    }
    commitSurface();
  };

  /* ---------------------------------------------------------- *
   * Image actions
   * ---------------------------------------------------------- */
  const pickImage = (f: File) => {
    if (!f.type.startsWith('image/')) {
      toast(tr('Bitte eine Bilddatei wählen'), 'error');
      return;
    }
    targetBase();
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
      image.onerror = () => toast(tr('Bild konnte nicht gelesen werden'), 'error');
      image.src = src;
    };
    reader.readAsDataURL(f);
  };

  const newCanvas = (width: number, height: number, background: 'white' | 'transparent') => {
    const next = createCanvas(width, height);
    if (background === 'white') fillCanvas(next, '#ffffff');
    targetBase();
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
    const outCtx = output.getContext('2d')!;
    for (const layer of d.layers ?? []) {
      if (!layer.visible || layer.opacity <= 0) continue;
      const canvas = layerCanvases.current.get(layer.id);
      if (!canvas) continue;
      outCtx.save();
      outCtx.globalAlpha = layer.opacity;
      outCtx.globalCompositeOperation = layer.mode ?? 'source-over';
      outCtx.drawImage(canvas, 0, 0, output.width, output.height);
      outCtx.restore();
    }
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

  /** A new, empty layer above the current ones, ready to be painted on. */
  const addBlankLayer = () => {
    const base = baseRef.current;
    const d = docRef.current;
    if (!base || !d?.src) return;
    commitSurface();
    const id = `layer_${Math.random().toString(36).slice(2, 8)}`;
    layerCanvases.current.set(id, createCanvas(base.width, base.height));
    setDoc((current) =>
      current
        ? {
            ...current,
            layers: [
              ...(current.layers ?? []),
              {
                id,
                name: `${tr('Ebene')} ${(current.layers?.length ?? 0) + 1}`,
                src: '',
                visible: true,
                opacity: 1,
                mode: 'source-over',
              },
            ],
          }
        : current,
    );
    activeRef.current = id;
    setActiveLayer(id);
    setSaveState('dirty');
    window.setTimeout(drawDisplay, 0);
  };

  /** An image file placed on its own layer. */
  const importLayer = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result);
      const image = new Image();
      image.onload = () => {
        const base = baseRef.current;
        if (!base) return;
        const id = `layer_${Math.random().toString(36).slice(2, 8)}`;
        const canvas = createCanvas(base.width, base.height);
        canvas.getContext('2d')!.drawImage(image, 0, 0, base.width, base.height);
        commitSurface();
        layerCanvases.current.set(id, canvas);
        const encoded = canvas.toDataURL('image/png');
        setDoc((current) =>
          current
            ? {
                ...current,
                layers: [
                  ...(current.layers ?? []),
                  {
                    id,
                    name:
                      file.name.replace(/\.[^.]+$/, '') ||
                      `${tr('Ebene')} ${(current.layers?.length ?? 0) + 1}`,
                    src: encoded,
                    visible: true,
                    opacity: 1,
                    mode: 'source-over',
                  },
                ],
              }
            : current,
        );
        activeRef.current = id;
        setActiveLayer(id);
        setSaveState('dirty');
        drawDisplay();
      };
      image.onerror = () => toast(tr('Bild konnte nicht gelesen werden'), 'error');
      image.src = src;
    };
    reader.readAsDataURL(file);
  };

  const patchLayer = (id: string, changes: Partial<PicsLayer>) => {
    setDoc((current) =>
      current
        ? {
            ...current,
            layers: (current.layers ?? []).map((layer) =>
              layer.id === id ? { ...layer, ...changes } : layer,
            ),
          }
        : current,
    );
    setSaveState('dirty');
    window.setTimeout(drawDisplay, 0);
  };

  const removeLayer = (id: string) => {
    layerCanvases.current.delete(id);
    if (activeRef.current === id) {
      activeRef.current = 'base';
      setActiveLayer('base');
    }
    setDoc((current) =>
      current
        ? { ...current, layers: (current.layers ?? []).filter((layer) => layer.id !== id) }
        : current,
    );
    setSaveState('dirty');
    window.setTimeout(drawDisplay, 0);
  };

  /** Copies a layer, naming the copy like the other editors do. */
  const duplicateLayer = (id: string) => {
    const source = docRef.current?.layers?.find((layer) => layer.id === id);
    const sourceCanvas = layerCanvases.current.get(id);
    if (!source || !sourceCanvas) return;
    commitSurface();
    const copyId = `layer_${Math.random().toString(36).slice(2, 8)}`;
    const copyCanvas = createCanvas(sourceCanvas.width, sourceCanvas.height);
    copyCanvas.getContext('2d')!.drawImage(sourceCanvas, 0, 0);
    layerCanvases.current.set(copyId, copyCanvas);
    const encoded = copyCanvas.toDataURL('image/png');
    setDoc((current) => {
      if (!current?.layers) return current;
      const list = [...current.layers];
      const index = list.findIndex((layer) => layer.id === id);
      if (index < 0) return current;
      list.splice(index + 1, 0, {
        ...source,
        id: copyId,
        name: `${source.name} ${tr('Kopie')}`,
        src: encoded,
      });
      return { ...current, layers: list };
    });
    activeRef.current = copyId;
    setActiveLayer(copyId);
    setSaveState('dirty');
    window.setTimeout(drawDisplay, 0);
  };

  const renameLayer = (id: string, name: string) => {
    const clean = name.trim();
    setRenaming(null);
    if (clean) patchLayer(id, { name: clean.slice(0, 60) });
  };

  /** `to` is an index in the reversed (top-first) layer list. */
  const moveLayerTo = (id: string, to: number) => {
    setDoc((current) => {
      if (!current?.layers) return current;
      const display = [...current.layers].reverse();
      const from = display.findIndex((layer) => layer.id === id);
      if (from < 0 || from === to) return current;
      const [moved] = display.splice(from, 1);
      display.splice(Math.max(0, Math.min(to, display.length)), 0, moved);
      return { ...current, layers: display.reverse() };
    });
    setSaveState('dirty');
    window.setTimeout(drawDisplay, 0);
  };

  /** Decodes stored layer PNGs into paint canvases (once per layer). */
  const syncLayers = () => {
    const d = docRef.current;
    if (!d) return;
    for (const layer of d.layers ?? []) {
      if (layerCanvases.current.has(layer.id)) continue;
      if (!layer.src) {
        /* Empty layers still need a transparent, paintable canvas. */
        layerCanvasFor(layer.id);
        continue;
      }
      const image = new Image();
      image.onload = () => {
        const canvas = layerCanvasFor(layer.id);
        const ctx = canvas.getContext('2d')!;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        drawDisplay();
      };
      image.src = layer.src;
    }
    window.setTimeout(drawDisplay, 0);
  };

  const addEffect = (effect: EffectId, params: Record<string, number> = {}) => {
    if (!baseRef.current || !docRef.current?.src) return;
    hoverEffectRef.current = null;
    setHoverEffect(null);
    setMenu(null);
    setBusy(true);
    pushHistory();
    const sel = selRef.current;
    window.setTimeout(() => {
      applyInSelection(surface(), sel, (layer) => applyEffect(layer, effect, params));
      commitSurface();
      setBusy(false);
      if (sel) toast(tr('Effekt in der Auswahl angewendet'));
    }, 16);
  };

  /** Effects with adjustable values open a dialog; the rest apply at once. */
  const pickEffect = (effect: EffectId) => {
    clearEffectPreview();
    if (!EFFECT_PARAMS[effect]?.length) {
      addEffect(effect);
      return;
    }
    setMenu(null);
    setEffectDialog({
      kind: 'filter',
      effect,
      label: EFFECTS.find((entry) => entry.id === effect)?.label ?? effect,
      params: defaultEffectParams(effect),
    });
  };

  /* Combined adjustments and temperature live in the Effects menu, as in
     Kalki, and are baked through a small dialog. */
  const openEffectDialog = (kind: 'combined' | 'temperature') => {
    const d = docRef.current;
    if (!d) return;
    clearEffectPreview();
    setMenu(null);
    const snapshot = {} as Pick<PicsDoc, (typeof ADJUSTMENT_KEYS)[number]>;
    for (const key of ADJUSTMENT_KEYS) snapshot[key] = d[key];
    setEffectDialog({ kind, snapshot });
  };

  const closeEffectDialog = () => {
    if (effectDialog && effectDialog.kind !== 'filter') patch(effectDialog.snapshot);
    setEffectDialog(null);
  };

  const applyEffectDialog = () => {
    const current = docRef.current;
    const ed = effectDialog;
    if (!baseRef.current || !current || !ed) return;
    const sel = selRef.current;
    if (ed.kind === 'filter') {
      pushHistory();
      applyInSelection(surface(), sel, (layer) => applyEffect(layer, ed.effect, ed.params));
      commitSurface();
      setEffectDialog(null);
      toast(sel ? 'Effekt in der Auswahl übernommen' : 'Effekt übernommen');
      return;
    }
    /* The combined sliders describe the whole picture, not one layer. */
    targetBase();
    pushHistory();
    applyInSelection(baseRef.current!, sel, (layer) => {
      if (ed.kind === 'combined') {
        const baked = bakeFilter(layer, filterString(current));
        const ctx = layer.getContext('2d')!;
        ctx.clearRect(0, 0, layer.width, layer.height);
        ctx.drawImage(baked, 0, 0);
      }
      applyCombined(layer, current);
    });
    commitBase();
    patch(effectReset(ed.kind));
    setEffectDialog(null);
    toast(sel ? 'Effekt in der Auswahl übernommen' : 'Effekt übernommen');
  };

  /* The filter dialog shows a live preview of the effect and its current values. */
  useEffect(() => {
    if (effectDialog?.kind !== 'filter') return;
    const canvas = filterPreviewRef.current;
    const base = baseRef.current;
    if (!canvas || !base || base.width < 2) return;
    const sel = selRef.current;
    const sx = sel ? Math.max(0, Math.floor(sel.x)) : 0;
    const sy = sel ? Math.max(0, Math.floor(sel.y)) : 0;
    const sw = sel
      ? Math.max(1, Math.min(base.width - sx, Math.ceil(sel.w)))
      : base.width;
    const sh = sel
      ? Math.max(1, Math.min(base.height - sy, Math.ceil(sel.h)))
      : base.height;
    /* Compute at native/capped resolution, then show it at a readable size. */
    const displayScale = Math.min(300 / sw, 180 / sh);
    const workScale = Math.min(1, displayScale);
    const workW = Math.max(1, Math.round(sw * workScale));
    const workH = Math.max(1, Math.round(sh * workScale));
    const work = document.createElement('canvas');
    work.width = workW;
    work.height = workH;
    work.getContext('2d')!.drawImage(surface(), sx, sy, sw, sh, 0, 0, workW, workH);
    applyEffect(work, effectDialog.effect, effectDialog.params);
    canvas.width = Math.max(1, Math.round(sw * displayScale));
    canvas.height = Math.max(1, Math.round(sh * displayScale));
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(work, 0, 0, canvas.width, canvas.height);
  }, [effectDialog]);

  const updateCurves = (next: CurvesState) => {
    curvesRef.current = next;
    setCurves(next);
    if (curveOpenRef.current) drawDisplay();
  };

  const openCurves = () => {
    const next = createCurves();
    curvesRef.current = next;
    setCurves(next);
    curvePreviewRef.current = null;
    curveOpenRef.current = true;
    setCurveOpen(true);
    setMenu(null);
    drawDisplay();
  };

  const closeCurves = () => {
    curveOpenRef.current = false;
    curvePreviewRef.current = null;
    setCurveOpen(false);
    drawDisplay();
  };

  const commitCurves = () => {
    if (!baseRef.current) return;
    /* The live curves preview runs on the base picture, so bake it there. */
    targetBase();
    pushHistory();
    applyInSelection(baseRef.current!, selRef.current, (layer) => {
      applyCurvesToCanvas(layer, curvesRef.current);
    });
    commitBase();
    closeCurves();
    toast(tr('Kurve übernommen'));
  };

  const jumpHistory = (index: number) => {
    const target = past.current[index];
    if (!target) return;
    const current = snapshotOf(target.target);
    future.current = [
      ...(current ? [current] : []),
      ...past.current.slice(index + 1),
      ...future.current,
    ];
    past.current = past.current.slice(0, index);
    restore(target);
    setHistoryOpen(false);
  };

  const cropSelection = () => {
    const base = baseRef.current;
    const sel = selRef.current;
    if (!base || !sel) return;
    replaceBase(cropToSelection(base, sel));
  };

  const deleteSelection = () => {
    const target = surface();
    const sel = selRef.current;
    pushHistory();
    if (sel) clearSelection(target, sel);
    else {
      const ctx = target.getContext('2d')!;
      ctx.clearRect(0, 0, target.width, target.height);
    }
    commitSurface();
  };

  const copyArea = () => {
    const target = surface();
    const sel = selRef.current;
    if (!sel) return;
    clipboard.current = copySelection(target, sel);
    toast(tr('Auswahl kopiert'));
  };

  const pasteArea = () => {
    const target = surface();
    const clip = clipboard.current;
    if (!clip) return;
    const sel = selRef.current;
    const x = sel ? sel.x : Math.round((target.width - clip.width) / 2);
    const y = sel ? sel.y : Math.round((target.height - clip.height) / 2);
    pushHistory();
    const ctx = target.getContext('2d')!;
    if (sel) {
      ctx.save();
      ctx.clip(selectionPath(sel));
    }
    ctx.drawImage(clip, x, y);
    if (sel) ctx.restore();
    commitSurface();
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
      const shapeKeys: Record<string, ShapeKind> = {
        r: 'rect',
        o: 'ellipse',
        l: 'line',
        d: 'triangle',
        q: 'rightTriangle',
      };
      if (shapeKeys[key]) {
        setShapeKind(shapeKeys[key]);
        changeTool('shape');
        return;
      }
      const shortcuts: Record<string, Tool> = {
        v: 'select',
        b: 'brush',
        e: 'eraser',
        t: 'text',
        g: 'gradient',
        f: 'fill',
        k: 'picker',
        w: 'wand',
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
    if (tool !== 'select' && tool !== 'wand') {
      setHoverHandle(null);
      setHoverRotate(false);
    }
  }, [tool]);

  useEffect(() => {
    if (!menu) return;
    const close = () => {
      const hadPreview = hoverEffectRef.current;
      hoverEffectRef.current = null;
      setHoverEffect(null);
      setMenu(null);
      if (hadPreview) drawDisplay();
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menu]);

  const previewEffect = (effect: EffectId) => {
    hoverEffectRef.current = effect;
    setHoverEffect(effect);
    drawDisplay();
  };

  const clearEffectPreview = () => {
    if (!hoverEffectRef.current) return;
    hoverEffectRef.current = null;
    setHoverEffect(null);
    drawDisplay();
  };

  useEffect(() => {
    if (menu === 'effects') {
      effectPreviewCache.current.clear();
      return;
    }
    const hadPreview = hoverEffectRef.current;
    hoverEffectRef.current = null;
    setHoverEffect(null);
    if (hadPreview) drawDisplay();
  }, [menu]);

  /* ---------------------------------------------------------- *
   * Render
   * ---------------------------------------------------------- */
  if (notFound) {
    return (
      <main className="pics pics-empty">
        <span className="eyebrow">Pix</span>
        <h1>{tr('Bild nicht gefunden')}</h1>
        <button className="btn primary" onClick={() => navigate('/?app=pix')}
        >
          {tr('Zu Files')}
        </button>
      </main>
    );
  }

  if (loading || !doc) {
    return (
      <main className="pics pics-empty" aria-busy="true">
        <span className="eyebrow">Pix</span>
        <div className="page-loading-dots" aria-hidden>
          <i />
          <i />
          <i />
        </div>
      </main>
    );
  }

  const openTerminalForPic = async () => {
    if (!file || !doc) return;
    await putFile({
      ...file,
      name: title.trim() || 'Pic',
      data: doc,
      meta: { ...file.meta, hasImage: !!doc.src, width: doc.width, height: doc.height },
    });
    openTerminalForFile(navigate, file.id);
  };

  const statusLabel = tr(
    saveState === 'saved' ? 'gespeichert' : saveState === 'saving' ? 'speichert …' : 'ungespeichert',
  );
  const hasImage = !!doc.src;
  const designBase = rgbToHsl(hexToRgb(splitHex(colorTarget === 'fg' ? color1 : color2).base));
  const harmony = (delta: number, light = 0) =>
    rgbToHex(
      hslToRgb({
        h: (designBase.h + delta + 360) % 360,
        s: designBase.s,
        l: Math.max(0.05, Math.min(0.95, designBase.l + light)),
      }),
    );
  const recommendations = [
    { label: 'Komplementär', color: harmony(180) },
    { label: 'Analog −30°', color: harmony(-30) },
    { label: 'Analog +30°', color: harmony(30) },
    { label: 'Triade', color: harmony(120) },
    { label: 'Hell', color: harmony(0, 0.22) },
    { label: 'Dunkel', color: harmony(0, -0.22) },
  ];

  const cursor =
    hoverRotate && selection && (tool === 'select' || tool === 'wand')
      ? 'grab'
      : hoverHandle && selection && (tool === 'select' || tool === 'wand')
      ? HANDLE_CURSORS[hoverHandle]
      : space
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
        <button className="doc-back" onClick={() => navigate('/?app=pics')} title={tr('Files · Dateien')}>
          <ArrowLeft size={16} />
        </button>
        <div className="doc-title">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={tr('Pic')}
            aria-label={tr('Bildname')}
          />
        </div>
        <span className={`save-dot ${saveState === 'saving' ? 'saving' : ''}`} />
        <span className="pics-status mono">{statusLabel}</span>

        <div className="pics-top-actions">
          <button
            className="pics-top"
            onClick={() => void openTerminalForPic()}
            disabled={!file}
            title={tr('Chat mit diesem Bild als Kontext')}
          >
            <TerminalIcon size={14} />
          </button>
          <div className="pics-group">
            <button className="pics-top" onClick={undo} disabled={!past.current.length} title={tr('Rückgängig (⌘Z)')}>
              <Undo2 size={14} />
            </button>
            <button className="pics-top" onClick={redo} disabled={!future.current.length} title={tr('Wiederholen (⇧⌘Z)')}>
              <Redo2 size={14} />
            </button>
            <div className="pics-menu-wrap">
              <button
                className={`pics-top ${historyOpen ? 'on' : ''}`}
                onClick={() => setHistoryOpen((value) => !value)}
                title={tr('Verlauf (History)')}
              >
                <HistoryIcon size={14} />
              </button>
              {historyOpen && (
                <div className="pics-history" onMouseDown={(e) => e.stopPropagation()}>
                  <div className="pics-history-head mono">{tr('Verlauf (History)')}</div>
                  {past.current.length === 0 && (
                    <span className="pics-hint mono">{tr('Noch keine Schritte.')}</span>
                  )}
                  {[...past.current].reverse().map((entry, reverseIndex) => {
                    const index = past.current.length - 1 - reverseIndex;
                    return (
                      <button key={index} onClick={() => jumpHistory(index)}>
                        <img src={entry.src} alt="" />
                        {tr('Schritt')} {index + 1}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          <div className="pics-group">
            <button
              className={`pics-top ${toolSmooth ? 'on' : ''}`}
              onClick={() => setToolSmooth((v) => !v)}
              title={
                toolSmooth
                  ? 'Kantenglättung der Werkzeuge ausschalten (harte Pixel)'
                  : 'Kantenglättung der Werkzeuge einschalten'
              }
              aria-pressed={toolSmooth}
            >
              <span className="pics-top-label mono">AA</span>
            </button>
            <button
              className={`pics-top ${pixelGrid ? 'on' : ''}`}
              onClick={() => setPixelGrid((value) => !value)}
              title={tr('Pixelraster bei starkem Zoom')}
              aria-pressed={pixelGrid}
            >
              <Grid2x2 size={14} />
            </button>
          </div>
          <div className="pics-group">
            <button className="pics-top" onClick={() => rotate(true)} disabled={!hasImage} title={tr('90° im Uhrzeigersinn')}>
              <RotateCw size={14} />
            </button>
            <button className="pics-top" onClick={() => rotate(false)} disabled={!hasImage} title={tr('90° gegen den Uhrzeigersinn')}>
              <RotateCcw size={14} />
            </button>
            <button className="pics-top" onClick={() => flip('x')} disabled={!hasImage} title={tr('Horizontal spiegeln')}>
              <FlipHorizontal2 size={14} />
            </button>
            <button className="pics-top" onClick={() => flip('y')} disabled={!hasImage} title={tr('Vertikal spiegeln')}>
              <FlipVertical2 size={14} />
            </button>
          </div>
          <div className="pics-group">
            <button
              className="pics-top"
              onClick={cropSelection}
              disabled={!selection}
              title={tr('Auf Auswahl zuschneiden')}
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
              title={tr('Leinwandgröße ändern')}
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
                    left: Math.max(8, Math.min(rect.right - 244, window.innerWidth - 256)),
                    top: rect.bottom + 6,
                  });
                  setMenu('effects');
                }}
                disabled={!hasImage}
                title={tr('Effekte')}
              >
                <Sparkles size={14} />
                <span className="pics-top-label">{tr('Effekte')}</span>
              </button>
            </div>
          </div>
          <div className="pics-group">
            <button className="btn sm" onClick={() => imageInput.current?.click()}>
              <Upload size={13} /> {tr('Bild')}
            </button>
            <button className="btn sm" onClick={() => setDialog({ kind: 'new', width: 1280, height: 800, background: 'white' })}>
              <FilePlus2 size={13} /> {tr('Neu')}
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
        <div className="pics-tools" role="toolbar" aria-label={tr('Werkzeuge')}>
          {TOOLS.map((entry, index) => (
            <div key={entry.id} className="pics-tool-slot">
              {index > 0 && TOOLS[index - 1].group !== entry.group && <span className="pics-tool-sep" />}
              <button
                className={`pics-tool ${tool === entry.id ? 'on' : ''}`}
                onClick={() => changeTool(entry.id)}
                title={tr(entry.label)}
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
            <>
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
                onPointerLeave={() => setCursorPos(null)}
                onContextMenu={(e) => e.preventDefault()}
              />
              {pixelGrid && view.zoom >= 4 && (
                <div
                  className="pics-pixel-grid"
                  style={{
                    backgroundSize: `${100 / (baseDims.width || doc.width)}% ${100 / (baseDims.height || doc.height)}%`,
                    backgroundPosition: '0 0',
                  }}
                  aria-hidden
                />
              )}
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
                    color: paintColor.current,
                    fontSize: textSize * view.zoom,
                    fontFamily: `"${textFont}", system-ui, sans-serif`,
                    fontWeight: textBold ? 700 : 400,
                  }}
                  placeholder={tr('Text tippen…')}
                  rows={1}
                />
              )}
            </div>
            <canvas ref={overlayRef} className="pics-overlay" aria-hidden />
            {selection && (
              <div className="pics-hud mono">
                <span>
                  {selection.w} × {selection.h} px
                </span>
              </div>
            )}
            </>
          ) : (
            <div className="pics-drop">
              <ImagePlus size={26} />
              <span className="pics-drop-title">{tr('Bild öffnen')}</span>
              <span className="pics-drop-sub mono">{tr('klicken, hierher ziehen oder leere Leinwand')}</span>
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
          <div className="zoom-chip pics-zoom-chip">
            <button
              className="iconbtn"
              onClick={() => setView((v) => ({ ...v, zoom: clampView(v.zoom / 1.2) }))}
              title={tr('Zoom verkleinern')}
              disabled={!hasImage}
            >
              <ZoomOut />
            </button>
            <span className="zval">{Math.round(view.zoom * 100)}%</span>
            <button
              className="iconbtn"
              onClick={() => setView((v) => ({ ...v, zoom: clampView(v.zoom * 1.2) }))}
              title={tr('Zoom vergrößern')}
              disabled={!hasImage}
            >
              <ZoomIn />
            </button>
            <button
              className="iconbtn"
              onClick={fit}
              title={tr('Einpassen (⌘0)')}
              disabled={!hasImage}
            >
              <Maximize />
            </button>
            <span className="zoom-sep" />
            <span className="zoom-pos mono">
              x {cursorPos ? Math.round(cursorPos.x) : '—'} · y{' '}
              {cursorPos ? Math.round(cursorPos.y) : '—'}
            </span>
          </div>
        </div>

        <aside className="pics-panel">
          <div className="pics-panel-head mono">{tr('Werkzeug')}</div>

          {tool === 'wand' && (
            <>
              <SliderRow
                label="Toleranz"
                min={0}
                max={WAND_TOLERANCE_MAX}
                value={wandTolerance}
                onChange={setWandTolerance}
              />
              <div className="pics-hint mono">
                {tr('Klick wählt die zusammenhängende Fläche, am Anschlag das ganze Bild · Umschalt+Klick ergänzt die Auswahl')}
              </div>
            </>
          )}

          {tool === 'fill' && (
            <>
              <SliderRow
                label="Toleranz"
                min={0}
                max={FILL_TOLERANCE_MAX}
                value={fillTolerance}
                onChange={setFillTolerance}
              />
            </>
          )}

          {tool === 'select' && (
            <div className="pics-field">
              <span className="pics-field-label">{tr('Auswahlform')}</span>
              <div className="mini-seg">
                <button className={selKind === 'rect' ? 'on' : ''} onClick={() => setSelKind('rect')} title={tr('Rechteck')}>
                  <Square size={13} />
                </button>
                <button className={selKind === 'ellipse' ? 'on' : ''} onClick={() => setSelKind('ellipse')} title={tr('Ellipse')}>
                  <Circle size={13} />
                </button>
                <button className={selKind === 'lasso' ? 'on' : ''} onClick={() => setSelKind('lasso')} title="Lasso">
                  <Lasso size={13} />
                </button>
              </div>
            </div>
          )}

          {tool === 'shape' && (
            <>
              <div className="pics-field">
                <span className="pics-field-label">{tr('Form')}</span>
                <div className="mini-seg">
                  <button className={shapeKind === 'rect' ? 'on' : ''} onClick={() => setShapeKind('rect')} title={tr('Rechteck (R)')}>
                    <Square size={13} />
                  </button>
                  <button className={shapeKind === 'ellipse' ? 'on' : ''} onClick={() => setShapeKind('ellipse')} title={tr('Ellipse (O)')}>
                    <Circle size={13} />
                  </button>
                  <button className={shapeKind === 'triangle' ? 'on' : ''} onClick={() => setShapeKind('triangle')} title={tr('Dreieck (D)')}>
                    <Triangle size={13} />
                  </button>
                  <button className={shapeKind === 'rightTriangle' ? 'on' : ''} onClick={() => setShapeKind('rightTriangle')} title={tr('Rechtwinkliges Dreieck (Q)')}>
                    <TriangleRight size={13} />
                  </button>
                  <button className={shapeKind === 'line' ? 'on' : ''} onClick={() => setShapeKind('line')} title={tr('Linie (L)')}>
                    <Minus size={13} />
                  </button>
                </div>
              </div>
            </>
          )}

          {['brush', 'eraser', 'shape', 'outline'].includes(tool) && (
            <SliderRow
              label={tr(tool === 'eraser' ? 'Radierer' : 'Stärke')}
              min={1}
              max={150}
              value={size}
              allowOverMax
              onChange={setSize}
            />
          )}

          {(tool === 'brush' || tool === 'eraser') && (
            <div className="pics-field">
              <span className="pics-field-label">{tr('Pinselstil')}</span>
              <div className="mini-seg">
                <button
                  className={brushStyle === 'round' ? 'on' : ''}
                  onClick={() => setBrushStyle('round')}
                >
                  {tr('Rund')}
                </button>
                <button
                  className={brushStyle === 'soft' ? 'on' : ''}
                  onClick={() => setBrushStyle('soft')}
                >
                  {tr('Weich')}
                </button>
              </div>
            </div>
          )}

          {tool === 'outline' && (
            <>
              <p className="pics-hint mono">
                {tr('Zeichnet die Kontur der aktiven Auswahl mit der aktuellen Farbe und Stärke.')}
              </p>
              <div className="pics-field">
                <span className="pics-field-label">{tr('Ecken')}</span>
                <div className="mini-seg">
                  <button
                    className={cornerStyle === 'miter' ? 'on' : ''}
                    onClick={() => setCornerStyle('miter')}
                    title={tr('Gehrung')}
                  >
                    {tr('Gehrung')}
                  </button>
                  <button
                    className={cornerStyle === 'round' ? 'on' : ''}
                    onClick={() => setCornerStyle('round')}
                    title={tr('Rund')}
                  >
                    {tr('Rund')}
                  </button>
                  <button
                    className={cornerStyle === 'bevel' ? 'on' : ''}
                    onClick={() => setCornerStyle('bevel')}
                    title={tr('Fase')}
                  >
                    {tr('Fase')}
                  </button>
                </div>
              </div>
              <div className="pics-field">
                <span className="pics-field-label">{tr('Lage')}</span>
                <div className="mini-seg">
                  <button
                    className={outlineLocation === 'inside' ? 'on' : ''}
                    onClick={() => setOutlineLocation('inside')}
                    title={tr('Innen')}
                  >
                    {tr('Innen')}
                  </button>
                  <button
                    className={outlineLocation === 'outside' ? 'on' : ''}
                    onClick={() => setOutlineLocation('outside')}
                    title={tr('Außen')}
                  >
                    {tr('Außen')}
                  </button>
                  <button
                    className={outlineLocation === 'center' ? 'on' : ''}
                    onClick={() => setOutlineLocation('center')}
                    title={tr('Beide')}
                  >
                    {tr('Beide')}
                  </button>
                </div>
              </div>
            </>
          )}

          {['brush', 'eraser', 'shape'].includes(tool) && (
            <div className="pics-field">
              <span className="pics-field-label">
                {tr('Enden')}
                <span className="mono">{tr(capStyle === 'flat' ? 'kantig' : 'rund')}</span>
              </span>
              <div className="mini-seg">
                <button className={capStyle === 'round' ? 'on' : ''} onClick={() => setCapStyle('round')}>
                  {tr('Rund')}
                </button>
                <button className={capStyle === 'flat' ? 'on' : ''} onClick={() => setCapStyle('flat')}>
                  {tr('Kantig')}
                </button>
              </div>
            </div>
          )}

          {(tool === 'brush' || tool === 'eraser') && (
            <div className="pics-field">
              <span className="pics-field-label">
                {tr('Druck')}
                <span className="mono">{tr(pressure ? 'an' : 'aus')}</span>
              </span>
              <button
                className={`btn sm ${pressure ? 'primary' : ''}`}
                style={{ height: 24 }}
                onClick={() => setPressure((value) => !value)}
                title={tr('Stiftdruck vom Grafiktablett')}
              >
                {pressure ? tr('An') : tr('Aus')}
              </button>
            </div>
          )}

          {tool === 'eraser' && (
            <SliderRow
              label={tr('Deckkraft')}
              min={0}
              max={255}
              value={Math.round(opacity * 255)}
              onChange={(value) => setOpacity(value / 255)}
            />
          )}

          {tool === 'shape' && shapeKind !== 'line' && (
            <div className="pics-field">
              <span className="pics-field-label">{tr('Füllung')}</span>
              <div className="mini-seg">
                <button className={!filled ? 'on' : ''} onClick={() => setFilled(false)}>
                  {tr('Kontur')}
                </button>
                <button className={filled ? 'on' : ''} onClick={() => setFilled(true)}>
                  {tr('Gefüllt')}
                </button>
              </div>
            </div>
          )}

          {tool === 'shape' && shapeKind === 'rect' && (
            <SliderRow
              label={tr('Ecken')}
              min={0}
              max={160}
              value={corner}
              onChange={setCorner}
            />
          )}

          {tool === 'shape' && filled && shapeKind !== 'line' && (
            <div className="pics-field">
              <span className="pics-field-label">{tr('Verlauf')}</span>
              <div className="mini-seg">
                <button className={shapeFill === 'solid' ? 'on' : ''} onClick={() => setShapeFill('solid')}>
                  {tr('Vollton')}
                </button>
                <button className={shapeFill === 'gradient' ? 'on' : ''} onClick={() => setShapeFill('gradient')}>
                  {tr('Primär → Sekundär')}
                </button>
              </div>
            </div>
          )}

          {(tool === 'shape' || tool === 'outline') && (
            <div className="pics-field">
              <span className="pics-field-label">{tr('Linienstil')}</span>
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
          )}

          {tool === 'shape' && shapeKind === 'line' && (
            <div className="pics-field">
              <span className="pics-field-label">{tr('Pfeil')}</span>
              <button
                className={`btn sm ${arrowEnd ? 'primary' : ''}`}
                style={{ height: 24 }}
                onClick={() => setArrowEnd((value) => !value)}
              >
                {arrowEnd ? tr('An') : tr('Aus')}
              </button>
            </div>
          )}

          {tool === 'text' && (
            <>
              <div className="pics-field">
                <span className="pics-field-label">{tr('Schrift')}</span>
                <FontMenu
                  value={textFont}
                  onPick={setTextFont}
                  trigger={() => (
                    <button className="field pics-font-trigger">{textFont}</button>
                  )}
                />
              </div>
              <SliderRow
                label={tr('Schriftgröße')}
                min={8}
                max={128}
                value={textSize}
                allowOverMax
                onChange={setTextSize}
              />
              <button
                className={`btn sm ${textBold ? 'primary' : ''}`}
                onClick={() => setTextBold(!textBold)}
              >
                {tr('fett')}
              </button>
              <div className="pics-hint mono">{tr('Klick auf die Leinwand · Enter setzt den Text · Esc bricht ab')}</div>
            </>
          )}

          <div className="pics-panel-head mono" style={{ marginTop: 4 }}>
            {tr('Farbe')}
            <span className="pics-scope mono">
              {tr(colorTarget === 'fg' ? 'Primär' : 'Sekundär')}
            </span>
          </div>
          <div className="pics-colors">
            <button
              className={`pics-color ${colorTarget === 'fg' ? 'on' : ''}`}
              title={tr('Primärfarbe bearbeiten')}
              onClick={() => setColorTarget('fg')}
            >
              <span style={{ background: color1 }} />
            </button>
            <button
              className={`pics-color ${colorTarget === 'bg' ? 'on' : ''}`}
              title={tr('Sekundärfarbe bearbeiten')}
              onClick={() => setColorTarget('bg')}
            >
              <span style={{ background: color2 }} />
            </button>
            <button
              className="pics-swap"
              title={tr('Farben tauschen')}
              onClick={() => {
                setColor1(color2);
                setColor2(color1);
              }}
            >
              ⇄
            </button>
            <button
              className="pics-swap"
              title={tr('Pipette (K) · Linksklick Primär, Rechtsklick Sekundär')}
              onClick={() => {
                pickFor.current = colorTarget;
                changeTool('picker');
              }}
            >
              <Pipette size={14} />
            </button>
          </div>
          <div className="pics-swatches">
            {PIC_COLORS.map((swatch) => (
              <button
                key={swatch}
                className={`pics-swatch ${
                  swatch === (colorTarget === 'fg' ? color1 : color2) ? 'on' : ''
                }`}
                style={{ background: swatch }}
                title={swatch}
                onClick={() =>
                  colorTarget === 'fg' ? setColor1(swatch) : setColor2(swatch)
                }
                onContextMenu={(e) => {
                  e.preventDefault();
                  setColor2(swatch);
                }}
              />
            ))}
          </div>
          <ColorControls
            value={colorTarget === 'fg' ? color1 : color2}
            onChange={colorTarget === 'fg' ? setColor1 : setColor2}
          />

          <div className="pics-recommend">
            <div className="pics-subhead mono">{tr('Farbvorschläge')}</div>
            <div className="pics-recommend-row">
              {recommendations.map((item) => (
                <button
                  key={item.label}
                  className="pics-recommend-chip"
                  title={tr(item.label)}
                  onClick={() =>
                    colorTarget === 'fg' ? setColor1(item.color) : setColor2(item.color)
                  }
                >
                  <span style={{ background: item.color }} />
                </button>
              ))}
            </div>
            <p className="pics-hint mono">
              {tr('Komplementär, analoge Nachbarn und Triade aus der aktuellen Farbe.')}
            </p>
          </div>

          <div className="pics-panel-head mono" style={{ marginTop: 4 }}>
            {tr('Ebenen')}
            <span className="pics-layer-add-group">
              <button
                className="pics-layer-add"
                onClick={addBlankLayer}
                disabled={!doc.src}
                title={tr('Neue Ebene')}
              >
                <Plus size={11} />
              </button>
              <button
                className="pics-layer-add"
                onClick={() => layerInput.current?.click()}
                disabled={!doc.src}
                title={tr('Bild als Ebene importieren')}
              >
                <ImagePlus size={11} />
              </button>
            </span>
          </div>
          <div className="pics-layers">
            {[...(doc.layers ?? [])].reverse().map((layer, index) => (
              <div
                className={`pics-layer ${layer.visible ? '' : 'off'} ${
                  activeLayer === layer.id ? 'on' : ''
                } ${dragLayer === layer.id ? 'dragging' : ''} ${
                  overLayer === layer.id ? 'drag-over' : ''
                }`}
                key={layer.id}
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest('button, input, select')) return;
                  selectLayer(layer.id);
                }}
                onDragOver={(event) => {
                  if (!dragLayer || dragLayer === layer.id) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  setOverLayer(layer.id);
                }}
                onDragLeave={() =>
                  setOverLayer((current) => (current === layer.id ? null : current))
                }
                onDrop={(event) => {
                  event.preventDefault();
                  if (dragLayer) moveLayerTo(dragLayer, index);
                  setDragLayer(null);
                  setOverLayer(null);
                }}
              >
                <span
                  className="pics-layer-grip"
                  draggable
                  title={tr('Ziehen zum Sortieren')}
                  onDragStart={(event) => {
                    setDragLayer(layer.id);
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', layer.id);
                  }}
                  onDragEnd={() => {
                    setDragLayer(null);
                    setOverLayer(null);
                  }}
                >
                  <GripVertical size={11} />
                </span>
                <button
                  className="pics-layer-eye"
                  onClick={() => patchLayer(layer.id, { visible: !layer.visible })}
                  title={layer.visible ? tr('Ausblenden') : tr('Einblenden')}
                >
                  {layer.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                </button>
                {renaming === layer.id ? (
                  <input
                    className="field pics-layer-rename"
                    value={nameDraft}
                    autoFocus
                    maxLength={60}
                    aria-label={tr('Umbenennen')}
                    onChange={(event) => setNameDraft(event.target.value)}
                    onBlur={() => renameLayer(layer.id, nameDraft)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') renameLayer(layer.id, nameDraft);
                      if (event.key === 'Escape') {
                        setNameDraft(layer.name);
                        setRenaming(null);
                      }
                    }}
                  />
                ) : (
                  <span
                    className="pics-layer-name"
                    title={`${tr('Doppelklick zum Umbenennen')}\n${layer.name}`}
                    onDoubleClick={() => {
                      setRenaming(layer.id);
                      setNameDraft(layer.name);
                    }}
                  >
                    {layer.name}
                  </span>
                )}
                <button onClick={() => duplicateLayer(layer.id)} title={tr('Ebene duplizieren')}>
                  <Copy size={11} />
                </button>
                <button onClick={() => removeLayer(layer.id)} title={tr('Ebene löschen')}>
                  <Trash2 size={11} />
                </button>
                <div className="pics-layer-controls">
                  <select
                    className="field pics-layer-mode"
                    value={layer.mode ?? 'source-over'}
                    title={tr('Füllmethode')}
                    aria-label={tr('Füllmethode')}
                    onChange={(event) =>
                      patchLayer(layer.id, { mode: event.target.value as LayerBlendMode })
                    }
                  >
                    {LAYER_BLENDS.map((mode) => (
                      <option key={mode.value} value={mode.value}>
                        {tr(mode.label)}
                      </option>
                    ))}
                  </select>
                  <input
                    className="pics-layer-opacity"
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={layer.opacity}
                    aria-label={tr('Deckkraft')}
                    onChange={(event) =>
                      patchLayer(layer.id, { opacity: Number(event.target.value) })
                    }
                  />
                  <span className="pics-layer-percent mono">
                    {Math.round(layer.opacity * 100)}%
                  </span>
                </div>
              </div>
            ))}
            <div
              className={`pics-layer base ${activeLayer === 'base' ? 'on' : ''}`}
              onClick={() => selectLayer('base')}
              title={tr('Auf der Basis malen')}
            >
              <Layers size={11} /> <span className="pics-layer-name">{tr('Basis')}</span>
            </div>
          </div>

          <div className="pics-panel-head mono" style={{ marginTop: 4 }}>
            {tr('Auswahl')}
          </div>
          <div className="pics-actions">
            <button className="pics-action" onClick={cropSelection} disabled={!selection} title={tr('Auf Auswahl zuschneiden')}>
              <Crop size={15} />
            </button>
            <button className="pics-action" onClick={copyArea} disabled={!selection} title={tr('Auswahl kopieren')}>
              <Copy size={15} />
            </button>
            <button className="pics-action" onClick={pasteArea} disabled={!clipboard.current} title={tr('Einfügen')}>
              <Download size={15} />
            </button>
            <button className="pics-action" onClick={deleteSelection} disabled={!hasImage} title={tr('Auswahl löschen')}>
              <Trash2 size={15} />
            </button>
          </div>

          <div className="pics-info mono pics-cursor">
            <span>
              {doc.src ? `${doc.width} × ${doc.height} px` : 'kein Bild geladen'}
            </span>
          </div>
        </aside>
      </div>

      <input
        ref={layerInput}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(event) => {
          const picked = event.target.files?.[0];
          if (picked) importLayer(picked);
          event.target.value = '';
        }}
      />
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
                <span className="pics-field-label">{tr('Breite')}</span>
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
                <span className="pics-field-label">{tr('Höhe')}</span>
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
                  <span className="pics-field-label">{tr('Hintergrund')}</span>
                  <div className="mini-seg">
                    <button
                      className={dialog.background === 'white' ? 'on' : ''}
                      onClick={() => setDialog({ ...dialog, background: 'white' })}
                    >
                      {tr('weiß')}
                    </button>
                    <button
                      className={dialog.background === 'transparent' ? 'on' : ''}
                      onClick={() => setDialog({ ...dialog, background: 'transparent' })}
                    >
                      {tr('Transparent')}
                    </button>
                  </div>
                </div>
              )}
              <div className="pics-modal-actions">
                <button className="btn ghost sm" onClick={() => setDialog(null)}>
                  {tr('abbrechen')}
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

      {effectDialog && doc && (
        <div className="pics-modal-scrim pics-scrim-clear" onMouseDown={closeEffectDialog}>
          <div
            className="pics-modal pics-effect-modal"
            style={
              effectPos
                ? { left: effectPos.x, top: effectPos.y }
                : { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
            }
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div
              className="pics-modal-head"
              style={{ cursor: 'grab', touchAction: 'none' }}
              onPointerDown={(e) => {
                const rect = e.currentTarget.parentElement!.getBoundingClientRect();
                effectDrag.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                const drag = effectDrag.current;
                if (!drag) return;
                setEffectPos({
                  x: Math.min(window.innerWidth - 220, Math.max(8, e.clientX - drag.dx)),
                  y: Math.min(window.innerHeight - 80, Math.max(8, e.clientY - drag.dy)),
                });
              }}
              onPointerUp={() => {
                effectDrag.current = null;
              }}
            >
              <span>
                {effectDialog.kind === 'filter'
                  ? tr(effectDialog.label)
                  : tr(effectDialog.kind === 'combined' ? 'Kombinierte Anpassungen' : 'Temperatur')}
              </span>
              <button className="pics-top" onClick={closeEffectDialog}>
                <X size={14} />
              </button>
            </div>
            <div className="pics-modal-body">
              {effectDialog.kind === 'filter' && (
                <div className="pics-effect-preview">
                  <canvas ref={filterPreviewRef} />
                  <span className="mono">
                    {tr('Vorschau')}
                    {selection
                      ? ` · ${tr('Auswahl')} ${Math.round(selection.w)}×${Math.round(selection.h)}`
                      : ''}
                  </span>
                </div>
              )}
              {effectDialog.kind === 'combined' &&
                SLIDERS.map((slider) => (
                  <SliderRow
                    key={slider.key}
                    label={tr(slider.label)}
                    min={slider.min}
                    max={slider.max}
                    step={slider.step}
                    value={Number(doc[slider.key])}
                    onChange={(value) =>
                      patch({ [slider.key]: value } as Partial<PicsDoc>)
                    }
                  />
                ))}
              {effectDialog.kind !== 'filter' &&
                (effectDialog.kind === 'combined' ? CHANNEL_SLIDERS : TEMP_SLIDERS).map((slider) => (
                  <SliderRow
                    key={slider.key}
                    label={tr(slider.label)}
                    min={-100}
                    max={100}
                    value={Number(doc[slider.key]) || 0}
                    onChange={(value) =>
                      patch({ [slider.key]: value } as Partial<PicsDoc>)
                    }
                  />
                ))}
              {effectDialog.kind === 'filter' &&
                (EFFECT_PARAMS[effectDialog.effect] ?? []).map((spec) => (
                  <SliderRow
                    key={spec.key}
                    label={tr(spec.label)}
                    min={spec.min}
                    max={spec.max}
                    step={spec.step}
                    value={effectDialog.params[spec.key] ?? spec.value}
                    onChange={(value) =>
                      setEffectDialog({
                        ...effectDialog,
                        params: { ...effectDialog.params, [spec.key]: value },
                      })
                    }
                  />
                ))}
              <div className="pics-modal-actions">
                <button
                  className="btn ghost sm"
                  onClick={() => {
                    if (effectDialog.kind === 'filter') {
                      setEffectDialog({
                        ...effectDialog,
                        params: defaultEffectParams(effectDialog.effect),
                      });
                    } else {
                      patch(effectReset(effectDialog.kind));
                    }
                  }}
                >
                  {tr('zurücksetzen')}
                </button>
                <button className="btn primary sm" onClick={applyEffectDialog}>
                  {tr('übernehmen')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {curveOpen && (
        <CurvesDialog
          state={curves}
          onChange={updateCurves}
          onApply={commitCurves}
          onCancel={closeCurves}
        />
      )}

      {menu === 'effects' && menuAt && (
        <div
          className="pics-menu pics-menu-fixed"
          style={{ left: menuAt.left, top: menuAt.top }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button className="pics-effect-item" onClick={() => openEffectDialog('combined')}>
            <span className="pics-effect-icon">
              <SlidersHorizontal />
            </span>
            <span className="pics-effect-label">{tr('Kombinierte Anpassungen')} …</span>
          </button>
          <button className="pics-effect-item" onClick={() => openEffectDialog('temperature')}>
            <span className="pics-effect-icon">
              <Thermometer />
            </span>
            <span className="pics-effect-label">{tr('Temperatur')} …</span>
          </button>
          <button onClick={openCurves}>
            <span className="pics-effect-icon"><Spline /></span>
            {tr('Kurven')} …
          </button>
          {EFFECTS.map((effect) => (
            <button
              key={effect.id}
              className={`pics-effect-item ${hoverEffect === effect.id ? 'on' : ''}`}
              onClick={() => pickEffect(effect.id)}
              onMouseEnter={() => previewEffect(effect.id)}
              onMouseLeave={clearEffectPreview}
              onFocus={() => previewEffect(effect.id)}
              onBlur={clearEffectPreview}
            >
              <span className="pics-effect-icon">{EFFECT_ICONS[effect.id]}</span>
              <span className="pics-effect-label">
                {tr(effect.label)}
                {EFFECT_PARAMS[effect.id]?.length ? ' …' : ''}
              </span>
            </button>
          ))}
        </div>
      )}

      {busy && <div className="pics-busy mono">{tr('Effekt wird berechnet …')}</div>}
    </div>
  );
}
