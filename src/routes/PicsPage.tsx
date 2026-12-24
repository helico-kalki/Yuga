import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlignCenterHorizontal,
  Aperture,
  ArrowLeft,
  Blend,
  Brush,
  Check,
  ChevronDown,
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
  GripHorizontal,
  GripVertical,
  History as HistoryIcon,
  FilePlus2,
  FlipHorizontal2,
  FlipVertical2,
  ImagePlus,
  Layers,
  Lasso,
  Maximize,
  Maximize2,
  Minus,
  Move,
  MousePointer2,
  Pipette,
  PaintBucket,
  PanelRight,
  Pencil,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Scaling,
  Scissors,
  Shapes,
  ScanLine,
  SlidersHorizontal,
  Spline,
  SquareDashed,
  SquareStack,
  Sparkles,
  Square,
  Stamp,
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
import { Pop } from '../components/Pop';
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import { getFile, getPref, putFile, setPref, type WorkspaceFile } from '../lib/storage';
import { download, slugify } from '../lib/utils';
import { toast } from '../lib/toast';
import { FONTS, fontStack } from '../lib/fonts';
import { isStylusOnlyOnIpad, pressureWidth } from '../lib/settings';
import { createPicsDoc, createPicsFile, picsExcerpt } from '../pics/model';
import { openTerminalForFile } from '../lib/openTerminal';
import { useFileUpdated } from '../lib/aiActions';
import { RenameDialog } from '../components/RenameDialog';
import { MobileBarMenu } from '../components/MobileBarMenu';
import {
  collabColor,
  publishPixSelection,
  subscribeCollab,
  useCollabPeerCount,
  type CollabPixSelection,
} from '../lib/collab';
import { useBarDragScroll } from '../lib/useBarDragScroll';
import { useMobileMode } from '../lib/useMobileMode';
import { attachPinchZoom } from '../lib/pinchZoom';
import { ColorControls, SliderRow } from '../pics/ColorControls';
import { CurvesDialog } from '../pics/CurvesDialog';
import { TransformDialog } from '../pics/TransformDialog';
import { ShadowDialog } from '../pics/ShadowDialog';
import { OutlineDialog, type OutlineOptions } from '../pics/OutlineDialog';
import { AlignDialog } from '../pics/AlignDialog';
import { PicsWindow } from '../pics/PicsWindow';
import { applyShadow, type ShadowOptions } from '../pics/shadow';
import { alignCanvasContent } from '../pics/align';
import type { TransformKind } from '../pics/transform';
import { applyCurvesToCanvas, createCurves, type CurvesState } from '../pics/curves';
import { hexToRgb, hslToRgb, rgbToHex, rgbToHsl, splitHex } from '../pics/color';
import {
  PICS_DEFAULTS,
  type LayerBlendMode,
  type PicsDoc,
  type PicsEffectSettings,
  type PicsLayer,
  type PicsSettings,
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
  invertSelectionToMask,
  magicSelection,
  maskBoundaryPath,
  maskToCanvas,
  rotateSelectionToMask,
  combineSelection,
  type SelectionCombine,
  scaleSelection,
  resizeCanvas,
  rgba,
  rotateCanvas,
  selectionFromPoints,
  selectionFromNodes,
  selectionPath,
  strokeSelectionOutline,
  type EffectId,
  type NodeMode,
  type PathNode,
  type Point,
  type Selection,
} from '../pics/ops';
import { fillGradient, type GradientStyle } from '../pics/gradients';
import { GradientStyles } from '../pics/GradientStyles';

type SaveState = 'saved' | 'saving' | 'dirty';
/** One undo step: the pixels of the base image or of a single layer. */
type HistoryEntry = { target: 'base' | string; src: string };
type ShapeKind = 'rect' | 'ellipse' | 'triangle' | 'rightTriangle' | 'line';
type Tool =
  | 'select'
  | 'wand'
  | 'node'
  | 'shape'
  | 'text'
  | 'brush'
  | 'eraser'
  | 'clone'
  | 'picker'
  | 'fill'
  | 'gradient';
type SelKind = Selection['kind'];
type SelectionMove = 'selection' | 'pixels';
type LineStyle = 'solid' | 'dashed' | 'dotted';
type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

/** A shape that is placed but not yet baked into the pixels. */
type PendingShape = {
  kind: 'shape';
  shape: ShapeKind;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Rotation in radians around the shape center. */
  angle: number;
  filled: boolean;
  style: GradientStyle;
  color: string;
  altColor: string;
  strokeWidth: number;
  lineStyle: LineStyle;
  corner: number;
  arrowEnd: boolean;
  /** A line drawn from bottom-right to top-left keeps its direction. */
  lineReverse: boolean;
};

/** A gradient that is placed but not yet baked into the pixels. */
type PendingGradient = {
  kind: 'gradient';
  style: GradientStyle;
  start: Point;
  end: Point;
  from: string;
  to: string;
};

type PendingObject = PendingShape | PendingGradient;
type PendingNode =
  | { kind: 'corner'; index: number }
  | { kind: 'rotate' }
  | { kind: 'start' }
  | { kind: 'end' };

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
  | { kind: 'shape'; start: Point; tool: ShapeKind }
  | { kind: 'gradient'; start: Point }
  | { kind: 'pendingScale'; index: number; origin: PendingShape }
  | { kind: 'pendingRotate'; origin: PendingShape; startAngle: number }
  | { kind: 'pendingGradient'; which: 'start' | 'end' }
  | {
      kind: 'select';
      start: Point;
      base: Selection | null;
      combine: SelectionCombine;
    }
  | { kind: 'lasso'; points: Point[]; base: Selection | null; combine: SelectionCombine }
  /** Drags one editable node or one of its bezier handles. */
  | { kind: 'node'; index: number; handle?: 'in' | 'out' }
  | {
      kind: 'moveSel';
      start: Point;
      origin: Selection;
      snapshot: ImageData;
      clip: HTMLCanvasElement;
      recorded: boolean;
      movePixels: boolean;
    }
  | {
      kind: 'scaleSel';
      handle: Handle;
      origin: Selection;
      snapshot: ImageData;
      clip: HTMLCanvasElement;
      maskCanvas: HTMLCanvasElement | null;
      recorded: boolean;
      movePixels: boolean;
    }
  | {
      kind: 'rotateSel';
      origin: Selection;
      snapshot: ImageData;
      clip: HTMLCanvasElement;
      center: Point;
      recorded: boolean;
      movePixels: boolean;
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
  halftone: <CircleDot />,
};

const EFFECT_GROUPS: { label: string; effects: EffectId[] }[] = [
  { label: 'Raster', effects: ['halftone'] },
  { label: 'Weichzeichnen', effects: ['blur', 'smooth', 'unsharp'] },
  {
    label: 'Kanten',
    effects: ['sharpen', 'detail', 'emboss', 'findEdges', 'contour', 'edgeEnhance'],
  },
];

function EffectScope({
  label,
  open,
  onToggle,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="pics-effect-scope">
      <button
        type="button"
        className="pics-menu-scope"
        onClick={onToggle}
        aria-expanded={open}
      >
        <span>{tr(label)}</span>
        <ChevronDown size={12} className={open ? '' : 'closed'} />
      </button>
      {open && <div className="pics-menu-group">{children}</div>}
    </div>
  );
}

/** The original picture is stored in `src` but appears as a regular layer. */
const baseLayer = (): PicsLayer => ({
  id: 'base',
  name: tr('Basis'),
  src: '',
  visible: true,
  opacity: 1,
  mode: 'source-over',
});

/** Older documents predate the base-layer entry; add it below their layers. */
const withBaseLayer = (doc: PicsDoc): PicsDoc => {
  if (!doc.src || doc.baseRemoved) return doc;
  if ((doc.layers ?? []).some((layer) => layer.id === 'base')) return doc;
  return { ...doc, layers: [baseLayer(), ...(doc.layers ?? [])] };
};

const TOOLS: { id: Tool; label: string; icon: React.ReactNode; group: number }[] = [
  { id: 'select', label: 'Selection (V)', icon: <MousePointer2 />, group: 0 },
  { id: 'shape', label: 'Formen (R)', icon: <Shapes />, group: 1 },
  { id: 'text', label: 'Text (T)', icon: <Type />, group: 1 },
  { id: 'brush', label: 'Pinsel (B)', icon: <Brush />, group: 2 },
  { id: 'eraser', label: 'Radierer (E)', icon: <Eraser />, group: 2 },
  { id: 'clone', label: 'Klonen (S)', icon: <Stamp />, group: 2 },
  { id: 'fill', label: 'Füllen (F)', icon: <PaintBucket />, group: 3 },
  { id: 'gradient', label: 'Verlauf (G)', icon: <Blend />, group: 3 },
];

const SELECTION_COMBINES: { id: SelectionCombine; label: string; icon: ReactNode }[] = [
  { id: 'replace', label: 'Ersetzen', icon: <SquareDashed size={13} /> },
  { id: 'add', label: 'Hinzufügen', icon: <Plus size={14} /> },
  { id: 'subtract', label: 'Subtrahieren', icon: <Minus size={14} /> },
  { id: 'cut', label: 'Schnitt (Cut)', icon: <Scissors size={13} /> },
  { id: 'xor', label: 'XOR', icon: <X size={14} /> },
];

const RULER_STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];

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

const DEFAULT_SIZE: Record<string, number> = {
  brush: 12,
  eraser: 30,
  clone: 24,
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

type PicsExport = 'png' | 'jpg' | 'tiff' | 'webp';
const PICS_EXPORTS: { id: PicsExport; label: string; ext: string }[] = [
  { id: 'png', label: 'PNG', ext: 'png' },
  { id: 'jpg', label: 'JPG', ext: 'jpg' },
  { id: 'tiff', label: 'TIFF', ext: 'tiff' },
  { id: 'webp', label: 'WEBP', ext: 'webp' },
];

/** Minimal uncompressed RGB TIFF encoder; Canvas has no TIFF export. */
function canvasToTiff(canvas: HTMLCanvasElement): Blob {
  const context = canvas.getContext('2d')!;
  const { width, height } = canvas;
  const source = context.getImageData(0, 0, width, height).data;
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0, j = 0; i < source.length; i += 4) {
    const alpha = source[i + 3] / 255;
    rgb[j++] = Math.round(source[i] * alpha + 255 * (1 - alpha));
    rgb[j++] = Math.round(source[i + 1] * alpha + 255 * (1 - alpha));
    rgb[j++] = Math.round(source[i + 2] * alpha + 255 * (1 - alpha));
  }

  const entries = 13;
  const ifdOffset = 8;
  const ifdSize = 2 + entries * 12 + 4;
  const bitsOffset = ifdOffset + ifdSize;
  const xResOffset = bitsOffset + 6;
  const yResOffset = xResOffset + 8;
  const dataOffset = yResOffset + 8;
  const buffer = new ArrayBuffer(dataOffset + rgb.length);
  const view = new DataView(buffer);

  view.setUint16(0, 0x4949, true);
  view.setUint16(2, 42, true);
  view.setUint32(4, ifdOffset, true);
  view.setUint16(ifdOffset, entries, true);

  let offset = ifdOffset + 2;
  const entry = (tag: number, type: number, count: number, value: number) => {
    view.setUint16(offset, tag, true);
    view.setUint16(offset + 2, type, true);
    view.setUint32(offset + 4, count, true);
    view.setUint32(offset + 8, value, true);
    offset += 12;
  };
  entry(256, 4, 1, width);
  entry(257, 4, 1, height);
  entry(258, 3, 3, bitsOffset);
  entry(259, 3, 1, 1);
  entry(262, 3, 1, 2);
  entry(273, 4, 1, dataOffset);
  entry(277, 3, 1, 3);
  entry(278, 4, 1, height);
  entry(279, 4, 1, rgb.length);
  entry(282, 5, 1, xResOffset);
  entry(283, 5, 1, yResOffset);
  entry(284, 3, 1, 1);
  entry(296, 3, 1, 2);
  view.setUint32(offset, 0, true);

  view.setUint16(bitsOffset, 8, true);
  view.setUint16(bitsOffset + 2, 8, true);
  view.setUint16(bitsOffset + 4, 8, true);
  view.setUint32(xResOffset, 72, true);
  view.setUint32(xResOffset + 4, 1, true);
  view.setUint32(yResOffset, 72, true);
  view.setUint32(yResOffset + 4, 1, true);
  new Uint8Array(buffer, dataOffset).set(rgb);

  return new Blob([buffer], { type: 'image/tiff' });
}

const hexOf = (r: number, g: number, b: number, a = 255) =>
  '#' +
  [r, g, b, a].slice(0, a < 255 ? 4 : 3).map((v) => v.toString(16).padStart(2, '0')).join('');

const clampView = (zoom: number) => Math.min(64, Math.max(0.05, zoom));

/** #root is scaled with zoom: var(--ui); pointer coords share that space. */
const uiScale = () => {
  const value = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--ui'),
  );
  return Number.isFinite(value) && value > 0 ? value : 1;
};

export function PicsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const mobileMode = useMobileMode();

  const [file, setFile] = useState<WorkspaceFile<PicsDoc> | null>(null);
  const [doc, setDoc] = useState<PicsDoc | null>(null);
  const [title, setTitle] = useState('');
  const [fileRenaming, setFileRenaming] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const collabPeers = useCollabPeerCount(id);
  const [dragLayer, setDragLayer] = useState<string | null>(null);
  const [overLayer, setOverLayer] = useState<string | null>(null);
  /** `base` or the id of the layer the painting tools write to. */
  const [activeLayer, setActiveLayer] = useState<'base' | string>('base');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');

  const [tool, setTool] = useState<Tool>('select');
  const [selKind, setSelKind] = useState<SelKind>('rect');
  const [selCombine, setSelCombine] = useState<SelectionCombine>('replace');
  const [selMove, setSelMove] = useState<SelectionMove>('selection');
  const [wandTolerance, setWandTolerance] = useState(32);
  const [fillTolerance, setFillTolerance] = useState(40);
  const [selection, setSelection] = useState<Selection | null>(null);
  /** Node tool: how new nodes join, and which node is selected. */
  const [nodeMode, setNodeMode] = useState<NodeMode>('spline');
  const [selectedNode, setSelectedNode] = useState<number | null>(null);
  /** Right-click menu position in viewport coordinates. */
  const [contextAt, setContextAt] = useState<{ x: number; y: number } | null>(null);
  const [rulers, setRulers] = useState(false);
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
  const [color1, setColor1] = useState('#000000');
  const [color2, setColor2] = useState('#ffffff');
  const [colorTarget, setColorTarget] = useState<'fg' | 'bg'>('fg');
  const [size, setSize] = useState(6);
  const [opacity, setOpacity] = useState(1);
  const [lineStyle, setLineStyle] = useState<LineStyle>('solid');
  const [shapeKind, setShapeKind] = useState<ShapeKind>('rect');
  const [gradientStyle, setGradientStyle] = useState<GradientStyle>('linear');
  /* Placed shape or gradient; it keeps its handles until Enter or a tool change. */
  const [pending, setPending] = useState<PendingObject | null>(null);
  const pendingRef = useRef<PendingObject | null>(null);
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
  const [shadowOpen, setShadowOpen] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [alignOpen, setAlignOpen] = useState(false);
  const [curveOpen, setCurveOpen] = useState(false);
  const [curves, setCurves] = useState<CurvesState>(createCurves);
  const curvesRef = useRef(curves);
  curvesRef.current = curves;
  const curveOpenRef = useRef(false);
  const curvePreviewRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null);
  const [effectSettings, setEffectSettings] = useState<PicsEffectSettings>({});
  const [hoverEffect, setHoverEffect] = useState<EffectId | null>(null);
  const hoverEffectRef = useRef<EffectId | null>(null);
  const effectDialogPreviewRef = useRef<{
    effect: EffectId;
    params: Record<string, number>;
  } | null>(null);
  const effectPreviewCache = useRef(new Map<string, HTMLCanvasElement>());
  const [textFont, setTextFont] = useState(FONTS[0].family);
  const [textSize, setTextSize] = useState(48);
  const [textBold, setTextBold] = useState(false);
  const [textDraft, setTextDraft] = useState<{ x: number; y: number; value: string } | null>(
    null,
  );
  const [cloneSource, setCloneSource] = useState<Point | null>(null);
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  /* Tool antialiasing: off paints hard, pixel-exact edges. */
  const [toolSmooth, setToolSmooth] = useState(true);
  const [space, setSpace] = useState(false);
  const [menu, setMenu] = useState<'effects' | null>(null);
  const [menuAt, setMenuAt] = useState<{ left: number; top: number } | null>(null);
  const [collapsedScopes, setCollapsedScopes] = useState<Record<string, boolean>>({});
  const scopeOpen = (label: string) => !collapsedScopes[label];
  const toggleScope = (label: string) =>
    setCollapsedScopes((current) => ({ ...current, [label]: !current[label] }));
  const [dialog, setDialog] = useState<
    { kind: 'resize' | 'new'; width: number; height: number; background: 'white' | 'transparent' } | null
  >(null);
  /** Image picked for import, waiting for the layer/canvas/file choice. */
  const [pendingImport, setPendingImport] = useState<File | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [optionsOpen, setOptionsOpen] = useState(false);
  /* The tool rail floats over the stage, snaps to its edges and remembers where. */
  const [railAt, setRailAt] = useState<{ x: number; y: number } | null>(null);
  const [railDock, setRailDock] = useState<'left' | 'right' | 'top' | 'bottom'>('top');
  const topActionsDrag = useBarDragScroll('x');
  const selectionBarDrag = useBarDragScroll('x');
  const toolsBarDrag = useBarDragScroll(
    railDock === 'top' || railDock === 'bottom' ? 'x' : 'y',
  );
  const railRef = useRef<HTMLDivElement | null>(null);
  const railGrab = useRef<{ dx: number; dy: number } | null>(null);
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
    | {
        kind: 'transform';
        mode: TransformKind;
        label: string;
        source: HTMLCanvasElement;
        origin: Point;
        selection: Selection | null;
      }
    | null
  >(null);
  const [, setHistoryVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  /* The effect dialog floats free of the scrim and can be dragged by its head. */


  const baseRef = useRef<HTMLCanvasElement | null>(null);
    if (!baseRef.current) baseRef.current = createCanvas(1, 1);
  /** Pixels of every layer above the base bitmap; the painting target. */
  const layerCanvases = useRef(new Map<string, HTMLCanvasElement>());
  const activeRef = useRef<'base' | string>('base');
  const layerInput = useRef<HTMLInputElement>(null);
  const displayRef = useRef<HTMLCanvasElement>(null);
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
  /* Active touch pointers: the second finger belongs to pinch zoom. */
  const activeTouches = useRef(0);
  const toolSmoothRef = useRef(toolSmooth);
  toolSmoothRef.current = toolSmooth;
  const selRef = useRef<Selection | null>(null);
  const skipRemoteSaveRef = useRef(false);
  const remoteSelectionRef = useRef<{
    sender: string;
    selection: CollabPixSelection;
  } | null>(null);
  const loadedSrc = useRef<string | null>(null);
  const previousSize = useRef({ width: 0, height: 0 });
  const past = useRef<HistoryEntry[]>([]);
  const future = useRef<HistoryEntry[]>([]);
  const clipboard = useRef<HTMLCanvasElement | null>(null);
  const cloneSnapshot = useRef<HTMLCanvasElement | null>(null);
  const cloneOffset = useRef<Point | null>(null);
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
  const [hoverMove, setHoverMove] = useState(false);
  const [hoverNode, setHoverNode] = useState<number | null>(null);
  const rotatePreview = useRef<{ center: Point; angle: number } | null>(null);
  const rotateOffset = 18;
  const accentRef = useRef('#8b9dff');
  const animateOverlayRef = useRef(true);
  const overlayFrame = useRef(0);
  const drawOverlayRef = useRef<() => void>(() => {});
  const pathCache = useRef<{ sel: Selection; path: Path2D } | null>(null);
  const boundaryCache = useRef<{ sel: Selection; path: Path2D } | null>(null);
  const readyRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  /** Serialised tool/effect settings last written into the document. */
  const settingsKeyRef = useRef('');
  const latestRef = useRef<{
    file: WorkspaceFile<PicsDoc> | null;
    doc: PicsDoc | null;
    title: string;
  }>({ file: null, doc: null, title: '' });
  docRef.current = doc;
  viewRef.current = view;

  /* Tool and effect options live in the document so each Pix file reopens
     with the settings it was last edited with. */
  const editorSettings = useMemo<PicsSettings>(
    () => ({
      tool: {
        tool,
        selKind,
        selCombine,
        selMove,
        wandTolerance,
        fillTolerance,
        color1,
        color2,
        size,
        opacity,
        lineStyle,
        shapeKind,
        gradientStyle,
        capStyle,
        pressure,
        filled,
        corner,
        arrowEnd,
        brushStyle,
        toolSmooth,
        pixelGrid,
        rulers,
        textFont,
        textSize,
        textBold,
      },
      effects: effectSettings,
    }),
    [
      tool,
      selKind,
      selCombine,
      selMove,
      wandTolerance,
      fillTolerance,
      color1,
      color2,
      size,
      opacity,
      lineStyle,
      shapeKind,
      gradientStyle,
      capStyle,
      pressure,
      filled,
      corner,
      arrowEnd,
      brushStyle,
      toolSmooth,
      pixelGrid,
      rulers,
      textFont,
      textSize,
      textBold,
      effectSettings,
    ],
  );
  const editorSettingsKey = JSON.stringify(editorSettings);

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
      setDoc(withBaseLayer({ ...createPicsDoc(), ...f.data }));
      setTitle(f.name);
      const saved = f.data.settings?.tool;
      if (saved) {
        if (saved.tool !== undefined) setTool(saved.tool);
        if (saved.selKind !== undefined) setSelKind(saved.selKind);
        if (saved.selCombine !== undefined) setSelCombine(saved.selCombine);
        if (saved.selMove !== undefined) setSelMove(saved.selMove);
        if (saved.wandTolerance !== undefined) setWandTolerance(saved.wandTolerance);
        if (saved.fillTolerance !== undefined) setFillTolerance(saved.fillTolerance);
        if (saved.color1 !== undefined) setColor1(saved.color1);
        if (saved.color2 !== undefined) setColor2(saved.color2);
        if (saved.size !== undefined) setSize(saved.size);
        if (saved.opacity !== undefined) setOpacity(saved.opacity);
        if (saved.lineStyle !== undefined) setLineStyle(saved.lineStyle);
        if (saved.shapeKind !== undefined) setShapeKind(saved.shapeKind);
        if (saved.gradientStyle !== undefined && saved.gradientStyle !== 'solid') {
          setGradientStyle(saved.gradientStyle);
        } else if (saved.shapeFill === 'gradient') setGradientStyle('linear');
        if (saved.capStyle !== undefined) setCapStyle(saved.capStyle);
        if (saved.pressure !== undefined) setPressure(saved.pressure);
        if (saved.filled !== undefined) setFilled(saved.filled);
        if (saved.corner !== undefined) setCorner(saved.corner);
        if (saved.arrowEnd !== undefined) setArrowEnd(saved.arrowEnd);
        if (saved.brushStyle !== undefined) setBrushStyle(saved.brushStyle);
        if (saved.toolSmooth !== undefined) setToolSmooth(saved.toolSmooth);
        if (saved.pixelGrid !== undefined) setPixelGrid(saved.pixelGrid);
        if (saved.rulers !== undefined) setRulers(saved.rulers);
        if (saved.textFont !== undefined) setTextFont(saved.textFont);
        if (saved.textSize !== undefined) setTextSize(saved.textSize);
        if (saved.textBold !== undefined) setTextBold(saved.textBold);
      }
      if (f.data.settings?.effects) setEffectSettings(f.data.settings.effects);
      settingsKeyRef.current = JSON.stringify(f.data.settings ?? {});
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (!docRef.current) return;
    if (settingsKeyRef.current === editorSettingsKey) return;
    settingsKeyRef.current = editorSettingsKey;
    setDoc((current) => (current ? { ...current, settings: editorSettings } : current));
  }, [editorSettings, editorSettingsKey]);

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
    /* No fixed cap: small canvases zoomed in need a matching backing store,
       otherwise the browser stretches few pixels and they render unevenly. */
    const maxScale = Math.sqrt(12_000_000 / (base.width * base.height));
    const scale = Math.max(0.02, Math.min(needed, maxScale));
    return { scale };
  };

  /** Handles of the placed shape (corners, rotate knob) or gradient (two nodes). */
  const drawPendingNodes = (
    ctx: CanvasRenderingContext2D,
    obj: PendingObject,
    zoom: number,
  ) => {
    const accent = accentRef.current;
    const size = 7 / zoom;
    ctx.setLineDash([]);
    ctx.lineWidth = 1.4 / zoom;
    if (obj.kind === 'shape') {
      const center = pendingCenter(obj);
      ctx.save();
      ctx.translate(center.x, center.y);
      ctx.rotate(obj.angle);
      ctx.setLineDash([6 / zoom, 5 / zoom]);
      ctx.strokeStyle = accent;
      ctx.strokeRect(-obj.w / 2, -obj.h / 2, obj.w, obj.h);
      ctx.restore();
      for (const corner of pendingCorners(obj)) {
        ctx.fillStyle = accent;
        ctx.fillRect(corner.x - size / 2, corner.y - size / 2, size, size);
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 1 / zoom;
        ctx.strokeRect(corner.x - size / 2, corner.y - size / 2, size, size);
      }
      const top = rotatePoint({ x: center.x, y: obj.y }, center, obj.angle);
      const knob = pendingRotateSpot(obj, zoom);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.2 / zoom;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(knob.x, knob.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(knob.x, knob.y, 4.5 / zoom, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 1.2 / zoom;
      ctx.stroke();
      return;
    }
    ctx.setLineDash([6 / zoom, 5 / zoom]);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.2 / zoom;
    ctx.beginPath();
    ctx.moveTo(obj.start.x, obj.start.y);
    ctx.lineTo(obj.end.x, obj.end.y);
    ctx.stroke();
    ctx.setLineDash([]);
    for (const spot of [obj.start, obj.end]) {
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, 5.5 / zoom, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.6 / zoom;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, 2 / zoom, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
    }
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
    const remote = remoteSelectionRef.current;
    const pendingObj = pendingRef.current;
    const cloneMark = tool === 'clone' && cloneSource;
    if (!sel && !remote && !pendingObj && !cloneMark) return;
    const view = viewRef.current;
    const zoom = view.zoom;
    const width = 1.6 / zoom;
    /* Time-based phase keeps the marching ants smooth and in sync with the
       pointer preview, because every repaint uses the same clock. */
    const phase = animateOverlayRef.current ? ((performance.now() / 1000) * 36) / zoom : 0;
    ctx.save();
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.translate(view.x, view.y);
    ctx.scale(zoom, zoom);
    /* The clone tool keeps a visible anchor while it is the active tool. */
    if (cloneMark) {
      const mark = cloneSource!;
      const radius = 10 / zoom;
      const arm = 16 / zoom;
      ctx.save();
      ctx.beginPath();
      ctx.arc(mark.x, mark.y, radius, 0, Math.PI * 2);
      ctx.moveTo(mark.x - arm, mark.y);
      ctx.lineTo(mark.x + arm, mark.y);
      ctx.moveTo(mark.x, mark.y - arm);
      ctx.lineTo(mark.x, mark.y + arm);
      ctx.lineWidth = 3.4 / zoom;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.stroke();
      ctx.lineWidth = 1.6 / zoom;
      ctx.strokeStyle = accentRef.current;
      ctx.stroke();
      ctx.restore();
    }
    if (remote) {
      const shape = remote.selection;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, base.width, base.height);
      ctx.clip();
      ctx.beginPath();
      if (shape.kind === 'ellipse') {
        ctx.ellipse(
          shape.x + shape.w / 2,
          shape.y + shape.h / 2,
          Math.max(0.5, shape.w / 2),
          Math.max(0.5, shape.h / 2),
          0,
          0,
          Math.PI * 2,
        );
      } else if (shape.kind === 'lasso' && shape.points.length > 2) {
        ctx.moveTo(shape.points[0].x, shape.points[0].y);
        for (const point of shape.points.slice(1)) ctx.lineTo(point.x, point.y);
        ctx.closePath();
      } else {
        ctx.rect(shape.x, shape.y, shape.w, shape.h);
      }
      ctx.setLineDash([5 / zoom, 4 / zoom]);
      ctx.lineDashOffset = -phase;
      ctx.lineWidth = 1.6 / zoom;
      ctx.strokeStyle = collabColor(remote.sender);
      ctx.stroke();
      ctx.restore();
    }
    if (!sel) {
      if (pendingObj) drawPendingNodes(ctx, pendingObj, zoom);
      ctx.restore();
      return;
    }
    const rotation = rotatePreview.current;
    if (rotation) {
      ctx.translate(rotation.center.x, rotation.center.y);
      ctx.rotate(rotation.angle);
      ctx.translate(-rotation.center.x, -rotation.center.y);
    }
    ctx.lineWidth = width;
    const accent = accentRef.current;
    const dash = [7 / zoom, 7 / zoom];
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
    /* The selection may extend past the image after moving it, but its
       outline and mask tint only make sense on the canvas. Nodes stay
       unrestricted below. */
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, base.width, base.height);
    ctx.clip();
    if (sel.kind === 'mask') {
      /* The wand selects arbitrary pixels, so tint the area and trace only
         its outer edge instead of stroking every span. */
      ctx.fillStyle = rgba(accent, 0.16);
      ctx.fill(selectionPathFor(sel));
      ants(boundaryFor(sel));
    } else {
      ants(selectionPathFor(sel));
    }
    ctx.restore();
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
      const move = moveGrip(sel, zoom);
      const gap = 3 / zoom;
      const dot = 1.25 / zoom;
      for (let row = -1; row <= 1; row += 1) {
        for (let col = -0.5; col <= 0.5; col += 1) {
          ctx.beginPath();
          ctx.arc(move.x + col * gap, move.y + row * gap, dot, 0, Math.PI * 2);
          ctx.fillStyle = accent;
          ctx.fill();
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)';
          ctx.lineWidth = 0.8 / zoom;
          ctx.stroke();
        }
      }
      const grip = rotateGrip(sel, zoom, rotateOffset);
      ctx.lineWidth = 1 / zoom;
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
    /* Node tool: show every editable node, its mode and bezier handles. */
    if (tool === 'node' && sel.nodes?.length) {
      const size = 7 / zoom;
      ctx.setLineDash([]);
      for (const [index, node] of sel.nodes.entries()) {
        if (node.mode === 'bezier') {
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1 / zoom;
          for (const handle of [node.hIn, node.hOut]) {
            if (!handle) continue;
            ctx.beginPath();
            ctx.moveTo(node.x, node.y);
            ctx.lineTo(handle.x, handle.y);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(handle.x, handle.y, 3.5 / zoom, 0, Math.PI * 2);
            ctx.fillStyle = '#ffffff';
            ctx.fill();
            ctx.strokeStyle = accent;
            ctx.stroke();
          }
        }
        const selected = selectedNode === index || hoverNode === index;
        ctx.fillStyle = selected ? accent : '#ffffff';
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 1.2 / zoom;
        ctx.beginPath();
        ctx.rect(node.x - size / 2, node.y - size / 2, size, size);
        ctx.fill();
        ctx.stroke();
        /* Mirror mode marker: square = straight, circle = spline, diamond = bezier. */
        ctx.beginPath();
        const r = 2 / zoom;
        if (node.mode === 'spline') ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
        else if (node.mode === 'bezier') {
          ctx.moveTo(node.x, node.y - r);
          ctx.lineTo(node.x + r, node.y);
          ctx.lineTo(node.x, node.y + r);
          ctx.lineTo(node.x - r, node.y);
          ctx.closePath();
        } else ctx.rect(node.x - r, node.y - r, r * 2, r * 2);
        ctx.fillStyle = selected ? '#111111' : accent;
        ctx.fill();
      }
    }
    if (pendingObj) drawPendingNodes(ctx, pendingObj, zoom);
    ctx.restore();
  };

  drawOverlayRef.current = drawOverlay;

  /** Coalesce overlay repaints into one animation frame. */
  const scheduleOverlay = () => {
    if (overlayFrame.current) return;
    overlayFrame.current = window.requestAnimationFrame(() => {
      overlayFrame.current = 0;
      drawOverlayRef.current();
    });
  };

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
    const drawBaseLayer = (layer: PicsLayer) => {
      if (!layer.visible || layer.opacity <= 0) return;
      ctx.save();
      ctx.globalAlpha = layer.opacity;
      ctx.globalCompositeOperation = layer.mode ?? 'source-over';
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
      ctx.restore();
    };
    /* The original picture is a normal entry in the same bottom-to-top stack. */
    for (const layer of d?.layers ?? []) {
      if (layer.id === 'base') {
        drawBaseLayer(layer);
        continue;
      }
      if (!layer.visible || layer.opacity <= 0) continue;
      const canvas = layerCanvases.current.get(layer.id);
      if (!canvas) continue;
      ctx.save();
      ctx.globalAlpha = layer.opacity;
      ctx.globalCompositeOperation = layer.mode ?? 'source-over';
      ctx.drawImage(canvas, 0, 0, base.width, base.height);
      ctx.restore();
    }
    /* Hovering an effect and adjusting its dialog both preview on the canvas. */
    const dialogPreview = effectDialogPreviewRef.current;
    const previewEffectId = dialogPreview?.effect ?? hoverEffectRef.current;
    if (previewEffectId) {
      const previewParams =
        dialogPreview?.params ?? defaultEffectParams(previewEffectId);
      const effectSource = surface();
      const key = `${baseRev.current}|${activeRef.current}|${base.width}x${base.height}|${previewEffectId}|${JSON.stringify(previewParams)}`;
      let preview = effectPreviewCache.current.get(key);
      if (!preview) {
        preview = createCanvas(base.width, base.height);
        preview.getContext('2d')!.drawImage(effectSource, 0, 0);
        applyEffect(preview, previewEffectId, previewParams);
        effectPreviewCache.current.set(key, preview);
      }
      ctx.save();
      if (sel) ctx.clip(selectionPath(sel));
      if (filter) ctx.filter = filter;
      ctx.drawImage(preview, 0, 0);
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
    /* A placed shape or gradient keeps showing until Enter or a tool change. */
    const visualPending = pendingRef.current;
    if (visualPending) {
      if (visualPending.kind === 'shape') drawPendingShape(ctx, visualPending);
      else drawPendingGradient(ctx, visualPending);
    }
    ctx.restore();
    drawOverlay();
  };

  const publishSelection = (sel: Selection | null) => {
    if (!id) return;
    publishPixSelection(
      id,
      sel
        ? {
            kind: sel.kind,
            x: sel.x,
            y: sel.y,
            w: sel.w,
            h: sel.h,
            points: sel.points.map((point) => ({ x: point.x, y: point.y })),
          }
        : null,
    );
  };

  /** Live drag preview: update the ref and redraw without a React render. */
  const previewSelection = (sel: Selection | null) => {
    selRef.current = sel;
    scheduleOverlay();
  };

  const updateSelection = (sel: Selection | null) => {
    selRef.current = sel;
    setSelection(sel);
    scheduleOverlay();
    publishSelection(sel);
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
    const raw = Math.min((rect.width - 72) / base.width, (rect.height - 72) / base.height);
    /* Whole-pixel zoom keeps tiny canvases crisp and their pixel grid even. */
    const zoom = clampView(raw >= 1 ? Math.floor(raw) : raw);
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
    /* A remote snapshot is already stored; never echo it back as a new save. */
    if (skipRemoteSaveRef.current) {
      skipRemoteSaveRef.current = false;
      setSaveState('saved');
      dirtyRef.current = false;
      return;
    }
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

  /* Another tab's save replaces the picture when this tab is idle. Local
     settings stay local, so the tool state does not bounce between tabs. */
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const comparable = (value: PicsDoc | null | undefined) => {
      if (!value) return '';
      const { settings: _settings, ...rest } = value;
      return JSON.stringify(rest);
    };
    const unsubscribe = subscribeCollab(id, (message) => {
      if (message.type !== 'file' || message.file.app !== 'pics') return;
      if (dirtyRef.current) return;
      const incoming = message.file.data as PicsDoc;
      if (comparable(incoming) === comparable(docRef.current)) {
        setFile(message.file as WorkspaceFile<PicsDoc>);
        setTitle(message.file.name);
        return;
      }
      const next = withBaseLayer({
        ...incoming,
        settings: docRef.current?.settings ?? incoming.settings,
      });
      const loadLayer = (src: string) =>
        new Promise<HTMLCanvasElement>((resolve) => {
          const canvas = createCanvas(next.width, next.height);
          if (!src) {
            resolve(canvas);
            return;
          }
          const image = new Image();
          image.onload = () => {
            canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
            resolve(canvas);
          };
          image.onerror = () => resolve(canvas);
          image.src = src;
        });
      void Promise.all(
        (next.layers ?? [])
          .filter((layer) => layer.id !== 'base')
          .map(async (layer) => [layer.id, await loadLayer(layer.src)] as const),
      ).then((entries) => {
        if (cancelled) return;
        if (docRef.current?.src !== next.src) loadedSrc.current = null;
        layerCanvases.current = new Map(entries);
        skipRemoteSaveRef.current = true;
        setFile(message.file as WorkspaceFile<PicsDoc>);
        setTitle(message.file.name);
        setDoc(next);
        past.current = [];
        future.current = [];
        setHistoryVersion((value) => value + 1);
        setSaveState('saved');
        dirtyRef.current = false;
        baseRev.current += 1;
        window.setTimeout(drawDisplay, 0);
      });
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [id]);

  /* Remote Pix selections are drawn alongside the local marching ants. */
  useEffect(() => {
    if (!id) return;
    return subscribeCollab(id, (message) => {
      if (message.type === 'leave') {
        if (remoteSelectionRef.current?.sender !== message.sender) return;
        remoteSelectionRef.current = null;
        drawOverlay();
        return;
      }
      if (message.type !== 'pix-selection') return;
      remoteSelectionRef.current = message.selection
        ? { sender: message.sender, selection: message.selection }
        : null;
      drawOverlay();
    });
  }, [id]);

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
    if (!(docRef.current?.layers ?? []).some((layer) => layer.id === id)) return;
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
    cancelPending();
    const d = docRef.current;
    if (!d || !past.current.length) return;
    const previous = past.current.pop()!;
    const current = snapshotOf(previous.target);
    if (current) future.current.push(current);
    restore(previous);
  };

  const redo = () => {
    cancelPending();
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

  /** Selection outlines never extend past the image edges. */
  const clampToImage = (point: Point): Point => {
    const base = baseRef.current!;
    return {
      x: Math.min(base.width, Math.max(0, point.x)),
      y: Math.min(base.height, Math.max(0, point.y)),
    };
  };

  const rotateGrip = (sel: Selection, zoom: number, offset: number) => ({
    x: sel.x + sel.w / 2,
    y: sel.y - offset / zoom,
  });

  /** Six-dot grip in the selection's top-left corner that moves it. */
  const moveGrip = (sel: Selection, zoom: number) => {
    const inset = Math.min(10 / zoom, sel.w / 2, sel.h / 2);
    return { x: sel.x + inset, y: sel.y + inset };
  };

  const moveHandleAt = (e: React.PointerEvent<HTMLElement>) => {
    const sel = selRef.current;
    const display = displayRef.current;
    const base = baseRef.current;
    if (!sel || !display || !base) return false;
    const rect = display.getBoundingClientRect();
    if (!rect.width) return false;
    const grip = moveGrip(sel, viewRef.current.zoom);
    const cx = rect.left + (grip.x / base.width) * rect.width;
    const cy = rect.top + (grip.y / base.height) * rect.height;
    return Math.hypot(e.clientX - cx, e.clientY - cy) <= 9;
  };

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

  /** Distance travelled once at the start of a brush stroke.
   *  The dash pattern alternates painted and skipped stamps along the path. */
  const brushDash = useRef(0);
  const brushPaints = (advance: number, eraser: boolean) => {
    if (eraser || tool !== 'brush' || lineStyle === 'solid') return true;
    const [on, off] = dashFor(lineStyle);
    const period = on + off;
    brushDash.current = (brushDash.current + advance) % period;
    return brushDash.current < on;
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
      const point = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
      if (!brushPaints(distance / count, eraser)) continue;
      stampHard(ctx, point, eraser, width);
    }
  };

  /** Traces one shape into the current path. */
  const traceShape = (
    ctx: CanvasRenderingContext2D,
    shape: ShapeKind,
    x: number,
    y: number,
    w: number,
    h: number,
    corner: number,
  ) => {
    if (shape === 'rect') {
      if (corner > 0) {
        const r = Math.min(corner, w / 2, h / 2);
        ctx.roundRect(x, y, w, h, r);
      } else ctx.rect(x, y, w, h);
    } else if (shape === 'ellipse') {
      ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    } else if (shape === 'triangle') {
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
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y + h);
    }
  };

  /** Paints a placed shape, including its rotation and gradient fill. */
  const drawPendingShape = (ctx: CanvasRenderingContext2D, obj: PendingShape) => {
    const { x, y, w, h } = obj;
    ctx.save();
    clipToSelection(ctx);
    if (obj.angle) {
      const cx = x + w / 2;
      const cy = y + h / 2;
      ctx.translate(cx, cy);
      ctx.rotate(obj.angle);
      ctx.translate(-cx, -cy);
    }
    ctx.strokeStyle = obj.color;
    ctx.lineWidth = Math.max(1, obj.strokeWidth);
    ctx.lineJoin = capStyle === 'flat' ? 'miter' : 'round';
    ctx.lineCap = capStyle === 'flat' ? 'butt' : 'round';
    ctx.setLineDash(dashFor(obj.lineStyle));
    ctx.beginPath();
    if (obj.shape !== 'line') traceShape(ctx, obj.shape, x, y, w, h, obj.corner);
    if (obj.shape === 'line') {
      const endX = obj.lineReverse ? x : x + w;
      const endY = obj.lineReverse ? y : y + h;
      const startX = obj.lineReverse ? x + w : x;
      const startY = obj.lineReverse ? y + h : y;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      if (obj.arrowEnd) {
        const angle = Math.atan2(endY - startY, endX - startX);
        const head = Math.max(8, obj.strokeWidth * 3);
        ctx.setLineDash([]);
        ctx.fillStyle = obj.color;
        ctx.beginPath();
        ctx.moveTo(endX, endY);
        ctx.lineTo(
          endX - Math.cos(angle - Math.PI / 7) * head,
          endY - Math.sin(angle - Math.PI / 7) * head,
        );
        ctx.lineTo(
          endX - Math.cos(angle + Math.PI / 7) * head,
          endY - Math.sin(angle + Math.PI / 7) * head,
        );
        ctx.closePath();
        ctx.fill();
      }
    } else {
      if (obj.filled) {
        if (obj.style === 'solid') {
          ctx.fillStyle = obj.color;
          ctx.fill();
        } else {
          ctx.save();
          ctx.clip();
          const cx = x + w / 2;
          const cy = y + h / 2;
          const diagonal = Math.hypot(w, h) / 2;
          const pixelStyle =
            obj.style === 'radial' ||
            obj.style === 'diamond' ||
            obj.style === 'spiral' ||
            obj.style === 'spiral-reverse';
          fillGradient(
            ctx,
            obj.style,
            pixelStyle ? { x: cx, y: cy } : { x, y },
            pixelStyle ? { x: cx + diagonal, y: cy } : { x: x + w, y: y + h },
            obj.color,
            obj.altColor,
            x,
            y,
            w,
            h,
          );
          ctx.restore();
        }
      }
      if (obj.strokeWidth > 0) ctx.stroke();
    }
    ctx.restore();
  };

  /** Paints a placed gradient over the whole canvas (clipped to a selection). */
  const drawPendingGradient = (ctx: CanvasRenderingContext2D, obj: PendingGradient) => {
    const base = baseRef.current;
    if (!base) return;
    ctx.save();
    clipToSelection(ctx);
    fillGradient(
      ctx,
      obj.style,
      obj.start,
      obj.end,
      obj.from,
      obj.to,
      0,
      0,
      base.width,
      base.height,
    );
    ctx.restore();
  };

  const setPendingObject = (obj: PendingObject | null) => {
    pendingRef.current = obj;
    setPending(obj);
  };

  /* A placed gradient still follows the colour and style controls, so its
     nodes and its look can be changed before Enter bakes it. */
  useEffect(() => {
    const obj = pendingRef.current;
    if (!obj || obj.kind !== 'gradient') return;
    if (obj.style === gradientStyle && obj.from === color1 && obj.to === color2) return;
    setPendingObject({ ...obj, style: gradientStyle, from: color1, to: color2 });
    drawDisplay();
  }, [color1, color2, gradientStyle]);

  /** Bakes the placed shape or gradient into the active surface. */
  const commitPending = () => {
    const obj = pendingRef.current;
    const base = baseRef.current;
    if (!obj || !base) return;
    pushHistory();
    const target = surface();
    const ctx = target.getContext('2d')!;
    const render = (context: CanvasRenderingContext2D) => {
      if (obj.kind === 'shape') drawPendingShape(context, obj);
      else drawPendingGradient(context, obj);
    };
    if (toolSmoothRef.current) {
      render(ctx);
    } else {
      const layer = createCanvas(base.width, base.height);
      render(layer.getContext('2d')!);
      hardenAlpha(layer);
      ctx.save();
      clipToSelection(ctx);
      ctx.drawImage(layer, 0, 0);
      ctx.restore();
    }
    setPendingObject(null);
    commitSurface();
    drawDisplay();
  };

  const cancelPending = () => {
    if (!pendingRef.current) return;
    setPendingObject(null);
    drawDisplay();
  };

  const rotatePoint = (point: Point, center: Point, angle: number): Point => ({
    x: center.x + Math.cos(angle) * (point.x - center.x) - Math.sin(angle) * (point.y - center.y),
    y: center.y + Math.sin(angle) * (point.x - center.x) + Math.cos(angle) * (point.y - center.y),
  });

  const pendingCenter = (obj: PendingShape): Point => ({
    x: obj.x + obj.w / 2,
    y: obj.y + obj.h / 2,
  });

  const pendingCorners = (obj: PendingShape): Point[] => {
    const center = pendingCenter(obj);
    return [
      { x: obj.x, y: obj.y },
      { x: obj.x + obj.w, y: obj.y },
      { x: obj.x + obj.w, y: obj.y + obj.h },
      { x: obj.x, y: obj.y + obj.h },
    ].map((point) => rotatePoint(point, center, obj.angle));
  };

  /** Round knob above the shape that turns it. */
  const pendingRotateSpot = (obj: PendingShape, zoom: number): Point => {
    const center = pendingCenter(obj);
    const top = rotatePoint({ x: center.x, y: obj.y }, center, obj.angle);
    const offset = 22 / Math.max(0.05, zoom);
    return {
      x: top.x + Math.sin(obj.angle) * offset,
      y: top.y - Math.cos(obj.angle) * offset,
    };
  };

  /** Which handle of the placed object sits under a point in image space. */
  const pendingNodeAt = (point: Point): PendingNode | null => {
    const obj = pendingRef.current;
    if (!obj) return null;
    const hit = 11 / Math.max(0.05, viewRef.current.zoom);
    if (obj.kind === 'gradient') {
      if (Math.hypot(point.x - obj.start.x, point.y - obj.start.y) <= hit)
        return { kind: 'start' };
      if (Math.hypot(point.x - obj.end.x, point.y - obj.end.y) <= hit) return { kind: 'end' };
      return null;
    }
    const knob = pendingRotateSpot(obj, viewRef.current.zoom);
    if (Math.hypot(point.x - knob.x, point.y - knob.y) <= hit) return { kind: 'rotate' };
    const corners = pendingCorners(obj);
    for (let index = 0; index < corners.length; index += 1) {
      if (Math.hypot(point.x - corners[index].x, point.y - corners[index].y) <= hit)
        return { kind: 'corner', index };
    }
    return null;
  };

  const stampClone = (
    ctx: CanvasRenderingContext2D,
    point: Point,
    width = size,
  ) => {
    const snapshot = cloneSnapshot.current;
    const offset = cloneOffset.current;
    if (!snapshot || !offset) return;
    ctx.save();
    clipToSelection(ctx);
    ctx.globalAlpha = opacity;
    ctx.globalCompositeOperation = 'source-over';
    ctx.beginPath();
    ctx.arc(point.x, point.y, Math.max(0.5, width / 2), 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(snapshot, offset.x, offset.y);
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
    if (e.pointerType === 'touch') {
      const others = activeTouches.current;
      activeTouches.current += 1;
      if (others > 0) return;
    }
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
    /* With stylus-only drawing on iPad, a finger pans instead of painting. */
    if (
      e.pointerType === 'touch' &&
      isStylusOnlyOnIpad() &&
      (tool === 'brush' ||
        tool === 'eraser' ||
        tool === 'clone' ||
        tool === 'fill' ||
        tool === 'gradient' ||
        tool === 'shape')
    ) {
      beginPan(e);
      return;
    }
    const point = toImage(e.clientX, e.clientY);
    const target = surface();
    const ctx = target.getContext('2d')!;

    /* Right-click on a selection opens its context menu instead of painting
       with the secondary colour. */
    if (
      e.button === 2 &&
      tool === 'select' &&
      selRef.current &&
      pointInSelection(selRef.current, point)
    ) {
      e.preventDefault();
      setContextAt({ x: e.clientX, y: e.clientY });
      return;
    }

    /* Handles of a placed shape or gradient win over starting something new. */
    if (pendingRef.current && e.button === 0) {
      const pendingKind = pendingRef.current.kind;
      if ((pendingKind === 'shape' && tool === 'shape') || (pendingKind === 'gradient' && tool === 'gradient')) {
        const node = pendingNodeAt(point);
        if (node) {
          e.currentTarget.setPointerCapture(e.pointerId);
          if (node.kind === 'corner' && pendingRef.current.kind === 'shape') {
            gesture.current = {
              kind: 'pendingScale',
              index: node.index,
              origin: { ...pendingRef.current },
            };
          } else if (node.kind === 'rotate' && pendingRef.current.kind === 'shape') {
            const origin = { ...pendingRef.current };
            const center = pendingCenter(origin);
            gesture.current = {
              kind: 'pendingRotate',
              origin,
              startAngle:
                Math.atan2(point.y - center.y, point.x - center.x) - origin.angle,
            };
          } else if (node.kind === 'start' || node.kind === 'end') {
            gesture.current = { kind: 'pendingGradient', which: node.kind };
          }
          if (gesture.current) return;
        }
      }
      /* Any other click finishes the placed object first. */
      commitPending();
    }

    if (tool === 'node') {
      if (e.button !== 0) return;
      const sel = selRef.current;
      const scale = viewRef.current.zoom;
      const hit = 9 / Math.max(0.05, scale);
      if (sel?.nodes?.length) {
        /* Bezier handles take priority over the node body. */
        for (let index = 0; index < sel.nodes.length; index += 1) {
          const node = sel.nodes[index];
          if (node.mode !== 'bezier') continue;
          for (const [handle, at] of [
            ['in', node.hIn],
            ['out', node.hOut],
          ] as const) {
            if (!at || Math.hypot(point.x - at.x, point.y - at.y) > hit) continue;
            setSelectedNode(index);
            e.currentTarget.setPointerCapture(e.pointerId);
            gesture.current = { kind: 'node', index, handle };
            return;
          }
        }
        for (let index = 0; index < sel.nodes.length; index += 1) {
          const node = sel.nodes[index];
          if (Math.hypot(point.x - node.x, point.y - node.y) > hit) continue;
          setSelectedNode(index);
          e.currentTarget.setPointerCapture(e.pointerId);
          gesture.current = { kind: 'node', index };
          return;
        }
      }
      /* Click on empty space adds a node; lasso corners convert to nodes. */
      const nodes: PathNode[] =
        sel?.kind === 'path' && sel.nodes?.length
          ? [...sel.nodes, { x: point.x, y: point.y, mode: nodeMode }]
          : sel?.kind === 'lasso' && sel.points.length > 2
            ? sel.points.map((p) => ({ x: p.x, y: p.y, mode: nodeMode }))
            : [{ x: point.x, y: point.y, mode: nodeMode }];
      setSelectedNode(nodes.length - 1);
      updateSelection(selectionFromNodes(nodes));
      e.currentTarget.setPointerCapture(e.pointerId);
      gesture.current = { kind: 'node', index: nodes.length - 1 };
      return;
    }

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
        movePixels: selMove === 'pixels',
      };
      return;
    }

    /* The move grip sits inside the bounding box, which for lasso and ellipse
       selections can be outside the selected shape. Grab it before any new
       selection gesture starts. */
    if ((tool === 'select' || tool === 'wand') && selRef.current && moveHandleAt(e)) {
      const origin = selRef.current;
      paintingRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      gesture.current = {
        kind: 'moveSel',
        start: point,
        origin,
        snapshot: ctx.getImageData(0, 0, base.width, base.height),
        clip: copySelection(target, origin),
        recorded: false,
        movePixels: selMove === 'pixels',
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
          movePixels: selMove === 'pixels',
        };
        return;
      }
    }

    if (point.x < 0 || point.y < 0 || point.x > base.width || point.y > base.height) return;

    if (tool === 'clone') {
      if (e.altKey) {
        setCloneSource(point);
        toast(tr('Klonquelle gesetzt'));
        return;
      }
      if (!cloneSource) {
        toast(tr('Alt-Klick setzt zuerst die Klonquelle'), 'error');
        return;
      }
      pushHistory();
      paintingRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      const snapshot = createCanvas(base.width, base.height);
      snapshot.getContext('2d')!.drawImage(target, 0, 0);
      cloneSnapshot.current = snapshot;
      cloneOffset.current = {
        x: point.x - cloneSource.x,
        y: point.y - cloneSource.y,
      };
      stampClone(ctx, point, strokeWidth(e));
      drawDisplay();
      gesture.current = { kind: 'brush', last: point };
      return;
    }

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
      const next = magicSelection(target, point, wandTolerance);
      if (!next) {
        toast(tr('Keine Fläche gefunden – Toleranz erhöhen'), 'error');
      } else {
        updateSelection(
          combineSelection(
            selRef.current,
            next,
            e.shiftKey ? 'add' : selCombine,
            base.width,
            base.height,
          ),
        );
      }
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
          movePixels: selMove === 'pixels',
        };
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      const combine = e.shiftKey ? 'add' : selCombine;
      const baseSelection = selRef.current;
      if (selKind === 'lasso') {
        gesture.current = { kind: 'lasso', points: [point], base: baseSelection, combine };
        updateSelection(
          combineSelection(
            baseSelection,
            selectionFromPoints('lasso', [point]),
            combine,
            base.width,
            base.height,
          ),
        );
      } else {
        gesture.current = { kind: 'select', start: point, base: baseSelection, combine };
        updateSelection(
          combineSelection(
            baseSelection,
            selectionFromPoints(selKind, [
              point,
              { x: point.x, y: point.y },
              { x: point.x, y: point.y },
            ]),
            combine,
            base.width,
            base.height,
          ),
        );
      }
      return;
    }

    if (tool === 'gradient') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setPendingObject({
        kind: 'gradient',
        style: gradientStyle,
        start: point,
        end: point,
        from: paintSecondary.current ? color2 : color1,
        to: paintSecondary.current ? color1 : color2,
      });
      gesture.current = { kind: 'gradient', start: point };
      drawDisplay();
      return;
    }

    if (tool === 'shape') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setPendingObject({
        kind: 'shape',
        shape: shapeKind,
        x: point.x,
        y: point.y,
        w: 0,
        h: 0,
        angle: 0,
        filled: filled && shapeKind !== 'line',
        style: 'solid',
        color: paintColor.current,
        altColor: paintSecondary.current ? color1 : color2,
        strokeWidth: Math.max(1, size),
        lineStyle,
        corner,
        arrowEnd,
        lineReverse: false,
      });
      gesture.current = { kind: 'shape', start: point, tool: shapeKind };
      drawDisplay();
      return;
    }

    // brush / eraser
    pushHistory();
    brushDash.current = 0;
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
    /* Freeze the cursor readout during gestures: a React render per pointer
       move made the live selection preview trail the pointer. */
    if (!g && docRef.current?.src) {
      const p = toImage(e.clientX, e.clientY);
      const nextX = Math.round(p.x);
      const nextY = Math.round(p.y);
      setCursorPos((previous) =>
        previous && previous.x === nextX && previous.y === nextY
          ? previous
          : { x: nextX, y: nextY },
      );
    }
    if (!g) {
      const selectionTool = tool === 'select' || tool === 'wand';
      setHoverHandle(selectionTool ? handleAt(e) : null);
      setHoverRotate(selectionTool ? rotateHandleAt(e) : false);
      setHoverMove(selectionTool ? moveHandleAt(e) : false);
      if (tool === 'node' && docRef.current?.src) {
        const p = toImage(e.clientX, e.clientY);
        const nodes = selRef.current?.nodes ?? [];
        const hit = 9 / Math.max(0.05, viewRef.current.zoom);
        let found: number | null = null;
        for (let index = 0; index < nodes.length; index += 1) {
          if (Math.hypot(p.x - nodes[index].x, p.y - nodes[index].y) <= hit) {
            found = index;
            break;
          }
        }
        setHoverNode(found);
      } else if (hoverNode !== null) setHoverNode(null);
      return;
    }
    const base = baseRef.current!;
    if (g.kind === 'node') {
      const sel = selRef.current;
      if (!sel?.nodes) return;
      const point = toImage(e.clientX, e.clientY);
      const node = sel.nodes[g.index];
      if (!node) return;
      if (g.handle) {
        /* Bezier handles mirror each other around the node. */
        const opposite = g.handle === 'in' ? 'hOut' : 'hIn';
        const dx = point.x - node.x;
        const dy = point.y - node.y;
        const oppositeAt = node[opposite];
        const length = oppositeAt
          ? Math.hypot(oppositeAt.x - node.x, oppositeAt.y - node.y)
          : Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx) + Math.PI;
        const oppositePoint = {
          x: node.x + Math.cos(angle) * length,
          y: node.y + Math.sin(angle) * length,
        };
        const nodes = sel.nodes.map((item, index) => {
          if (index !== g.index) return item;
          const next: PathNode = { ...item, mode: 'bezier' };
          if (g.handle === 'in') {
            next.hIn = { x: point.x, y: point.y };
            next.hOut = oppositePoint;
          } else {
            next.hOut = { x: point.x, y: point.y };
            next.hIn = oppositePoint;
          }
          return next;
        });
        previewSelection(selectionFromNodes(nodes));
        return;
      }
      const nodes = sel.nodes.map((item, index) =>
        index === g.index ? { ...item, x: point.x, y: point.y } : item,
      );
      previewSelection(selectionFromNodes(nodes));
      return;
    }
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
      if (tool === 'clone') {
        const width = strokeWidth(e);
        const distance = Math.hypot(point.x - g.last.x, point.y - g.last.y);
        const steps = Math.max(1, Math.ceil(distance / Math.max(1, width * 0.2)));
        for (let i = 1; i <= steps; i += 1) {
          const t = i / steps;
          stampClone(
            ctx,
            { x: g.last.x + (point.x - g.last.x) * t, y: g.last.y + (point.y - g.last.y) * t },
            width,
          );
        }
        g.last = point;
        drawDisplay();
        return;
      }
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
          if (!brushPaints(distance / steps, false)) continue;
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
      if (tool === 'brush' && lineStyle !== 'solid') {
        brushDash.current += Math.hypot(point.x - g.last.x, point.y - g.last.y);
        ctx.setLineDash(dashFor(lineStyle));
        ctx.lineDashOffset = -brushDash.current;
      } else {
        ctx.setLineDash([]);
      }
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
      const obj = pendingRef.current;
      if (obj?.kind === 'shape') {
        let end = point;
        if (e.shiftKey) {
          /* Shift snaps squares/circles and lines to 45° steps. */
          if (g.tool === 'line') {
            const angle =
              Math.round(
                Math.atan2(point.y - g.start.y, point.x - g.start.x) / (Math.PI / 4),
              ) * (Math.PI / 4);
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
        pendingRef.current = {
          ...obj,
          x: Math.min(g.start.x, end.x),
          y: Math.min(g.start.y, end.y),
          w: Math.abs(end.x - g.start.x),
          h: Math.abs(end.y - g.start.y),
          lineReverse: g.tool === 'line' ? end.x < g.start.x : obj.lineReverse,
        };
        drawDisplay();
      }
      return;
    }
    if (g.kind === 'gradient') {
      const obj = pendingRef.current;
      if (obj?.kind === 'gradient') {
        let end = point;
        if (e.shiftKey) {
          const angle =
            Math.round(
              Math.atan2(point.y - g.start.y, point.x - g.start.x) / (Math.PI / 4),
            ) * (Math.PI / 4);
          const length = Math.hypot(point.x - g.start.x, point.y - g.start.y);
          end = {
            x: g.start.x + Math.cos(angle) * length,
            y: g.start.y + Math.sin(angle) * length,
          };
        }
        pendingRef.current = { ...obj, end };
        drawDisplay();
      }
      return;
    }
    if (g.kind === 'pendingScale') {
      const origin = g.origin;
      const center = pendingCenter(origin);
      const corners = [
        { x: origin.x, y: origin.y },
        { x: origin.x + origin.w, y: origin.y },
        { x: origin.x + origin.w, y: origin.y + origin.h },
        { x: origin.x, y: origin.y + origin.h },
      ];
      const opposite = rotatePoint(corners[(g.index + 2) % 4], center, origin.angle);
      const local = rotatePoint(point, opposite, -origin.angle);
      const dx = local.x - opposite.x;
      const dy = local.y - opposite.y;
      const w = Math.max(2, Math.abs(dx));
      const h = Math.max(2, Math.abs(dy));
      /* Keep the opposite corner fixed on screen. */
      const middle = rotatePoint(
        { x: opposite.x + dx / 2, y: opposite.y + dy / 2 },
        opposite,
        origin.angle,
      );
      pendingRef.current = {
        ...origin,
        x: middle.x - w / 2,
        y: middle.y - h / 2,
        w,
        h,
      };
      drawDisplay();
      return;
    }
    if (g.kind === 'pendingRotate') {
      const origin = g.origin;
      const center = pendingCenter(origin);
      let angle =
        Math.atan2(point.y - center.y, point.x - center.x) - g.startAngle;
      if (e.shiftKey) angle = Math.round(angle / (Math.PI / 12)) * (Math.PI / 12);
      pendingRef.current = { ...origin, angle };
      drawDisplay();
      return;
    }
    if (g.kind === 'pendingGradient') {
      const obj = pendingRef.current;
      if (obj?.kind === 'gradient') {
        let end = point;
        if (e.shiftKey) {
          const anchor = g.which === 'start' ? obj.end : obj.start;
          const angle =
            Math.round(Math.atan2(point.y - anchor.y, point.x - anchor.x) / (Math.PI / 4)) *
            (Math.PI / 4);
          const length = Math.hypot(point.x - anchor.x, point.y - anchor.y);
          end = {
            x: anchor.x + Math.cos(angle) * length,
            y: anchor.y + Math.sin(angle) * length,
          };
        }
        pendingRef.current =
          g.which === 'start' ? { ...obj, start: end } : { ...obj, end };
        drawDisplay();
      }
      return;
    }
    if (g.kind === 'select') {
      const corner = clampToImage(point);
      previewSelection(
        combineSelection(
          g.base,
          selectionFromPoints(selKind, [
            g.start,
            { x: corner.x, y: g.start.y },
            corner,
            { x: g.start.x, y: corner.y },
          ]),
          g.combine,
          base.width,
          base.height,
        ),
      );
      return;
    }
    if (g.kind === 'lasso') {
      const nextPoint = clampToImage(point);
      const last = g.points[g.points.length - 1];
      if (Math.hypot(nextPoint.x - last.x, nextPoint.y - last.y) > 2) {
        g.points.push(nextPoint);
        previewSelection(
          combineSelection(
            g.base,
            selectionFromPoints('lasso', g.points),
            g.combine,
            base.width,
            base.height,
          ),
        );
      }
      return;
    }
    if (g.kind === 'moveSel') {
      /* The selection and its nodes may leave the image; the dashed outline
         is clipped to the canvas when drawn. */
      const dx = point.x - g.start.x;
      const dy = point.y - g.start.y;
      if (!g.movePixels) {
        previewSelection(translateSelection(g.origin, dx, dy));
        return;
      }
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
      previewSelection(moved);
      drawDisplay();
      return;
    }
    if (g.kind === 'scaleSel') {
      const originRect = { x: g.origin.x, y: g.origin.y, w: g.origin.w, h: g.origin.h };
      const next = scaledBounds(originRect, g.handle, point);
      const nextSel = scaleSelection(g.origin, originRect, next, g.maskCanvas);
      if (!g.movePixels) {
        if (Math.abs(next.w - originRect.w) < 1 && Math.abs(next.h - originRect.h) < 1) return;
        previewSelection(nextSel);
        return;
      }
      if (!g.recorded) {
        if (Math.abs(next.w - originRect.w) < 1 && Math.abs(next.h - originRect.h) < 1) return;
        pushHistory();
        g.recorded = true;
      }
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
      previewSelection(nextSel);
      drawDisplay();
      return;
    }
    if (g.kind === 'rotateSel') {
      let angle = Math.atan2(point.y - g.center.y, point.x - g.center.x) + Math.PI / 2;
      if (e.shiftKey) angle = Math.round(angle / (Math.PI / 12)) * (Math.PI / 12);
      if (!g.movePixels) {
        rotatePreview.current = { center: g.center, angle };
        scheduleOverlay();
        return;
      }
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

  const onPointerUp = (event?: React.PointerEvent<HTMLElement>) => {
    if (event?.pointerType === 'touch') {
      activeTouches.current = Math.max(0, activeTouches.current - 1);
    }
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
      const obj = pendingRef.current;
      if (obj?.kind === 'shape') {
        if (obj.w < 3 && obj.h < 3) cancelPending();
        else {
          setPendingObject({ ...obj });
          drawDisplay();
        }
      } else if (obj?.kind === 'gradient') {
        if (Math.hypot(obj.end.x - obj.start.x, obj.end.y - obj.start.y) < 2) {
          cancelPending();
        } else {
          setPendingObject({ ...obj });
          drawDisplay();
        }
      }
    }
    if (g.kind === 'moveSel' || g.kind === 'scaleSel') {
      paintingRef.current = false;
      if (g.movePixels) commitSurface();
      const sel = selRef.current;
      if (sel) updateSelection(sel);
    }
    if (g.kind === 'node') {
      const sel = selRef.current;
      if (sel) updateSelection(sel);
    }
    if (g.kind === 'scaleSel') setHoverHandle(null);
    if (g.kind === 'rotateSel') {
      const rotation = rotatePreview.current;
      rotatePreview.current = null;
      paintingRef.current = false;
      const base = baseRef.current;
      if (rotation && g.movePixels && g.recorded && base) {
        const next = rotateSelectionToMask(g.origin, rotation.angle, base.width, base.height);
        if (next) updateSelection(next);
        commitSurface();
      } else if (rotation && !g.movePixels && base) {
        const next = rotateSelectionToMask(g.origin, rotation.angle, base.width, base.height);
        if (next) updateSelection(next);
        else drawOverlay();
      } else {
        drawDisplay();
      }
      setHoverRotate(false);
    }
    if (g.kind === 'select' || g.kind === 'lasso') {
      const sel = selRef.current;
      if (sel && (sel.w < 2 || sel.h < 2)) updateSelection(null);
      else if (sel) updateSelection(sel);
    }
  };

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const update = () => setStageSize({ w: stage.clientWidth, h: stage.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [loading, notFound]);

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

  /* Two-finger pinch zooms the picture around the midpoint. */
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    return attachPinchZoom(stage, {
      ignore: (target) => !!(target as HTMLElement | null)?.closest('button, input, select, .popover'),
      onStart: () => {
        gesture.current = null;
        paintingRef.current = false;
      },
      onZoom: ({ scale, clientX, clientY, dx, dy }) => {
        const rect = stage.getBoundingClientRect();
        const px = clientX - rect.left;
        const py = clientY - rect.top;
        const current = viewRef.current;
        const zoom = clampView(current.zoom * scale);
        /* Anchor on the previous midpoint so the view also follows a drag. */
        const next = {
          zoom,
          x: px - ((px - dx - current.x) / current.zoom) * zoom,
          y: py - ((py - dy - current.y) / current.zoom) * zoom,
        };
        viewRef.current = next;
        setView(next);
      },
    });
    // Re-attach once the editor (and therefore the stage) is mounted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, notFound]);

  /* Show or hide the clone anchor as soon as the tool or source changes. */
  useEffect(() => {
    drawOverlayRef.current();
  }, [tool, cloneSource]);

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
    animateOverlayRef.current = !reduced;
    if (reduced) return;
    let frame = 0;
    const tick = () => {
      if (
        selRef.current ||
        remoteSelectionRef.current ||
        pendingRef.current ||
        rotatePreview.current
      ) {
        scheduleOverlay();
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      if (overlayFrame.current) {
        cancelAnimationFrame(overlayFrame.current);
        overlayFrame.current = 0;
      }
    };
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
    ctx.font = `${textBold ? '700 ' : ''}${textSize}px ${fontStack(textFont)}`;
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
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result);
      const image = new Image();
      image.onload = () => {
        targetBase();
        /* A canvas opened from an image is a fresh document surface: older
           layers no longer match its size and would distort the result. */
        layerCanvases.current.clear();
        activeRef.current = 'base';
        setActiveLayer('base');
        past.current = [];
        future.current = [];
        setCloneSource(null);
        setHistoryVersion((v) => v + 1);
        setDoc((current) => ({
          ...(current ?? createPicsDoc()),
          src,
          width: image.naturalWidth,
          height: image.naturalHeight,
          rotate: 0,
          flipX: false,
          flipY: false,
          layers: [baseLayer()],
          baseRemoved: false,
        }));
        updateSelection(null);
        previousSize.current = { width: 0, height: 0 };
      };
      image.onerror = () => toast(tr('Bild konnte nicht gelesen werden'), 'error');
      image.src = src;
    };
    reader.readAsDataURL(f);
  };

  /** Opens the picked image as its own Pix document in a new desk tab. */
  const openImageAsPixFile = (f: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result);
      const image = new Image();
      image.onload = async () => {
        const name = f.name.replace(/\.[^.]+$/, '') || 'Pic';
        const created = await createPicsFile(name);
        const width = image.naturalWidth;
        const height = image.naturalHeight;
        const next: WorkspaceFile<PicsDoc> = {
          ...created,
          name,
          data: { ...createPicsDoc(), src, width, height },
          meta: { ...created.meta, hasImage: true, width, height, excerpt: `${width} × ${height}` },
        };
        await putFile(next);
        setPendingImport(null);
        const path = `/pix/${next.id}`;
        if (window.parent !== window) {
          window.parent.postMessage(
            { type: 'yuga:open-tab', path, title: name },
            window.location.origin,
          );
        } else {
          navigate(path);
        }
      };
      image.onerror = () => toast(tr('Bild konnte nicht gelesen werden'), 'error');
      image.src = src;
    };
    reader.onerror = () => toast(tr('Bild konnte nicht gelesen werden'), 'error');
    reader.readAsDataURL(f);
  };

  const queueImport = (f: File) => {
    if (!f.type.startsWith('image/')) {
      toast(tr('Bitte eine Bilddatei wählen'), 'error');
      return;
    }
    setPendingImport(f);
  };

  const newCanvas = (width: number, height: number, background: 'white' | 'transparent') => {
    const next = createCanvas(width, height);
    if (background === 'white') fillCanvas(next, '#ffffff');
    targetBase();
    pushHistory();
    layerCanvases.current.clear();
    mountBase(next);
    commitBase();
    setCloneSource(null);
    setDoc((current) =>
      current ? { ...current, layers: [baseLayer()], baseRemoved: false } : current,
    );
    updateSelection(null);
    previousSize.current = { width: 0, height: 0 };
    window.setTimeout(fit, 0);
  };

  const exportImage = (format: PicsExport) => {
    const base = baseRef.current;
    const d = docRef.current;
    if (!base || !d) return;
    const filteredBase = bakeFilter(base, filterString(d));
    let output = createCanvas(base.width, base.height);
    const outCtx = output.getContext('2d')!;
    for (const layer of d.layers ?? []) {
      if (!layer.visible || layer.opacity <= 0) continue;
      const canvas = layer.id === 'base' ? filteredBase : layerCanvases.current.get(layer.id);
      if (!canvas) continue;
      outCtx.save();
      outCtx.globalAlpha = layer.opacity;
      outCtx.globalCompositeOperation = layer.mode ?? 'source-over';
      outCtx.drawImage(canvas, 0, 0, output.width, output.height);
      outCtx.restore();
    }
    if (format === 'jpg') {
      const flat = createCanvas(output.width, output.height);
      const ctx = flat.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, flat.width, flat.height);
      ctx.drawImage(output, 0, 0);
      output = flat;
    }
    const meta = PICS_EXPORTS.find((item) => item.id === format)!;
    const name = `${slugify(title || 'bild')}.${meta.ext}`;

    if (format === 'tiff') {
      download(name, canvasToTiff(output), 'image/tiff');
      return;
    }
    const mime =
      format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
    output.toBlob(
      (blob) => {
        if (blob) download(name, blob, mime);
      },
      mime,
      format === 'png' ? undefined : 0.92,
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
                name: `${tr('Ebene')} ${(current.layers ?? []).filter((layer) => layer.id !== 'base').length + 1}`,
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
    const current = docRef.current;
    if (!current) return;
    layerCanvases.current.delete(id);
    let layers = (current.layers ?? []).filter((layer) => layer.id !== id);
    /* Deleting the background image leaves the canvas empty but paintable. */
    if (!layers.length && current.src && baseRef.current) {
      const blankId = `layer_${Math.random().toString(36).slice(2, 8)}`;
      layerCanvases.current.set(
        blankId,
        createCanvas(baseRef.current.width, baseRef.current.height),
      );
      layers = [
        {
          id: blankId,
          name: `${tr('Ebene')} 1`,
          src: '',
          visible: true,
          opacity: 1,
          mode: 'source-over',
        },
      ];
    }
    if (activeRef.current === id) {
      const next = layers[layers.length - 1]?.id ?? 'base';
      activeRef.current = next;
      setActiveLayer(next);
    }
    setDoc({
      ...current,
      layers,
      baseRemoved: id === 'base' ? true : current.baseRemoved,
    });
    setSaveState('dirty');
    window.setTimeout(drawDisplay, 0);
  };

  /** Copies a layer, naming the copy like the other editors do. */
  const duplicateLayer = (id: string) => {
    const source = docRef.current?.layers?.find((layer) => layer.id === id);
    const sourceCanvas = id === 'base' ? baseRef.current : layerCanvases.current.get(id);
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
      if (layer.id === 'base') continue;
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
      params: {
        ...defaultEffectParams(effect),
        ...(effectSettings.filters?.[effect] ?? {}),
      },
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

  /* Perspective and warp preview the whole active canvas (or the selected
     region) with a draggable transform grid. */
  const openTransformDialog = (mode: TransformKind) => {
    if (!docRef.current?.src) return;
    clearEffectPreview();
    setMenu(null);
    const target = surface();
    const sel = selRef.current;
    let source = target;
    let origin: Point = { x: 0, y: 0 };
    if (sel) {
      const x = Math.max(0, Math.floor(sel.x));
      const y = Math.max(0, Math.floor(sel.y));
      const width = Math.max(1, Math.min(target.width - x, Math.ceil(sel.w)));
      const height = Math.max(1, Math.min(target.height - y, Math.ceil(sel.h)));
      source = createCanvas(width, height);
      const sourceCtx = source.getContext('2d')!;
      sourceCtx.drawImage(target, x, y, width, height, 0, 0, width, height);
      sourceCtx.save();
      sourceCtx.translate(-x, -y);
      sourceCtx.globalCompositeOperation = 'destination-in';
      sourceCtx.fill(selectionPath(sel));
      sourceCtx.restore();
      origin = { x, y };
    }
    setEffectDialog({
      kind: 'transform',
      mode,
      label: mode === 'perspective' ? 'Perspektive' : 'Verzerren',
      source,
      origin,
      selection: sel,
    });
  };

  const applyTransformDialog = (result: HTMLCanvasElement) => {
    if (effectDialog?.kind !== 'transform') return;
    const target = surface();
    pushHistory();
    if (effectDialog.selection) {
      const sel = effectDialog.selection;
      const layer = createCanvas(target.width, target.height);
      const ctx = layer.getContext('2d')!;
      ctx.drawImage(target, 0, 0);
      /* Remove the old pixels first so a quad dragged inwards leaves
         transparency where the selection used to be. */
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fill(selectionPath(sel));
      ctx.restore();
      ctx.drawImage(result, effectDialog.origin.x, effectDialog.origin.y);
      compositeSelection(target, layer, sel);
    } else {
      const ctx = target.getContext('2d')!;
      ctx.clearRect(0, 0, target.width, target.height);
      ctx.drawImage(result, 0, 0);
    }
    commitSurface();
    setEffectDialog(null);
    toast(effectDialog.selection ? 'Effekt in der Auswahl übernommen' : 'Effekt übernommen');
  };

  const closeEffectDialog = () => {
    if (effectDialog && (effectDialog.kind === 'combined' || effectDialog.kind === 'temperature')) {
      patch(effectDialog.snapshot);
    }
    setEffectDialog(null);
  };

  const applyLayerShadow = (options: ShadowOptions) => {
    setEffectSettings((current) => ({ ...current, shadow: options }));
    if (!baseRef.current) return;
    const sel = selRef.current;
    const target = surface();
    pushHistory();
    if (!sel) {
      applyShadow(target, options);
    } else {
      /* Outer shadows extend past a tight selection. Isolate the selected
         pixels first, then draw the shadow back over the whole layer instead
         of clipping the result to the selection bounds. */
      const layer = createCanvas(target.width, target.height);
      const layerCtx = layer.getContext('2d')!;
      layerCtx.drawImage(target, 0, 0);
      layerCtx.globalCompositeOperation = 'destination-in';
      layerCtx.fill(selectionPath(sel));
      applyShadow(layer, options);
      target.getContext('2d')!.drawImage(layer, 0, 0);
    }
    commitSurface();
    setShadowOpen(false);
    toast(sel ? tr('Schatten in der Auswahl übernommen') : tr('Schatten übernommen'));
  };

  const applyLayerOutline = (options: OutlineOptions) => {
    setEffectSettings((current) => ({ ...current, outline: options }));
    const sel = selRef.current;
    if (!sel) {
      toast(tr('Zuerst eine Auswahl treffen'), 'error');
      return;
    }
    const target = surface();
    pushHistory();
    strokeSelectionOutline(target.getContext('2d')!, sel, {
      width: options.width,
      color: options.color,
      dash: dashFor(options.style),
      corner: options.corner,
      location: options.location,
    });
    commitSurface();
    setOutlineOpen(false);
    toast(tr('Kontur gezeichnet'));
  };

  const applyAlign = (horizontal: 'left' | 'center' | 'right', vertical: 'top' | 'middle' | 'bottom') => {
    const target = surface();
    const selection = selRef.current;
    const box = selection ?? { x: 0, y: 0, w: target.width, h: target.height };
    pushHistory();
    if (alignCanvasContent(target, box, horizontal, vertical)) {
      commitSurface();
      toast(
        selection
          ? tr('Objekt in der Auswahl ausgerichtet')
          : tr('Objekt am Bild ausgerichtet'),
      );
    } else {
      past.current.pop();
      setHistoryVersion((value) => value + 1);
      toast(tr('Keine sichtbaren Pixel zum Ausrichten'), 'error');
    }
    setAlignOpen(false);
  };

  const applyEffectDialog = () => {
    const current = docRef.current;
    const ed = effectDialog;
    if (!baseRef.current || !current || !ed || ed.kind === 'transform') return;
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

  /* Effect dialogs preview their current values directly on the main canvas. */
  useEffect(() => {
    if (effectDialog?.kind === 'filter') {
      effectDialogPreviewRef.current = {
        effect: effectDialog.effect,
        params: effectDialog.params,
      };
      effectPreviewCache.current.clear();
      drawDisplay();
      return;
    }
    if (effectDialogPreviewRef.current) {
      effectDialogPreviewRef.current = null;
      drawDisplay();
    }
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
  };

  /** Turn the selection inside out: everything outside it becomes selected. */
  const invertSelection = () => {
    const sel = selRef.current;
    const d = docRef.current;
    if (!sel || !d) return;
    const inverted = invertSelectionToMask(sel, d.width, d.height);
    updateSelection(inverted);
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

  const removeSelectedNode = () => {
    const sel = selRef.current;
    if (!sel?.nodes || selectedNode === null) return;
    const nodes = sel.nodes.filter((_, index) => index !== selectedNode);
    setSelectedNode(null);
    if (!nodes.length) {
      updateSelection(null);
      return;
    }
    updateSelection(selectionFromNodes(nodes));
  };

  /** Context menu of the selection under the pointer. */
  const selectionMenuItems = (): ContextMenuItem[] => {
    const sel = selRef.current;
    const isPath = sel?.kind === 'path' && !!sel.nodes?.length;
    const items: ContextMenuItem[] = [
      {
        id: 'copy',
        label: tr('Kopieren'),
        icon: <Copy size={13} />,
        hint: '⌘C',
        onSelect: copyArea,
      },
      {
        id: 'cut',
        label: tr('Ausschneiden'),
        icon: <Scissors size={13} />,
        hint: '⌘X',
        onSelect: () => {
          copyArea();
          deleteSelection();
        },
      },
      {
        id: 'paste',
        label: tr('Einfügen'),
        icon: <Copy size={13} />,
        hint: '⌘V',
        onSelect: pasteArea,
      },
      {
        id: 'delete',
        label: tr('Löschen'),
        icon: <Trash2 size={13} />,
        hint: '⌫',
        danger: true,
        onSelect: deleteSelection,
      },
      {
        id: 'crop',
        label: tr('Auf Auswahl zuschneiden'),
        icon: <Crop size={13} />,
        onSelect: cropSelection,
      },
    ];
    if (isPath) {
      items.push({
        id: 'nodes',
        label: tr('In Knoten bearbeiten'),
        icon: <PenTool size={13} />,
        onSelect: () => {
          const index = selectedNode;
          changeTool('node');
          if (index !== null) setSelectedNode(index);
        },
      });
    }
    items.push({
      id: 'deselect',
      label: tr('Auswahl aufheben'),
      icon: <X size={13} />,
      onSelect: () => updateSelection(null),
    });
    return items;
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
    /* A placed shape or gradient is baked before the tool changes. */
    if (pendingRef.current) commitPending();
    setTool(next);
    if (DEFAULT_SIZE[next] !== undefined) setSize(DEFAULT_SIZE[next]);
    setTextDraft(null);
    setMenu(null);
  };

  const chooseSelectionShape = (shape: 'rect' | 'ellipse' | 'lasso' | 'wand') => {
    if (shape === 'wand') {
      changeTool('wand');
      return;
    }
    setSelKind(shape);
    changeTool('select');
  };

  const openEffectsMenu = (event: React.MouseEvent<HTMLElement>) => {
    event.stopPropagation();
    if (menu === 'effects') {
      setMenu(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const menuHeight = Math.min(620, window.innerHeight - 16);
    let top = rect.bottom + 6;
    if (top + menuHeight > window.innerHeight) top = rect.top - menuHeight - 6;
    setMenuAt({
      left: Math.max(8, Math.min(rect.right - 244, window.innerWidth - 256)),
      top: Math.max(8, top),
    });
    setMenu('effects');
  };

  const railDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    const stage = stageRef.current;
    const rail = railRef.current;
    if (!stage || !rail || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const stageRect = stage.getBoundingClientRect();
    const railRect = rail.getBoundingClientRect();
    railGrab.current = { dx: event.clientX - railRect.left, dy: event.clientY - railRect.top };
    const scale = uiScale();
    setRailAt({
      x: (railRect.left - stageRect.left) / scale,
      y: (railRect.top - stageRect.top) / scale,
    });
  };

  const railMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const stage = stageRef.current;
    const rail = railRef.current;
    if (!railGrab.current || !stage || !rail) return;
    const scale = uiScale();
    const rect = stage.getBoundingClientRect();
    const width = rect.width / scale;
    const height = rect.height / scale;
    setRailAt({
      x: Math.min(
        Math.max(
          (event.clientX - rect.left - railGrab.current.dx) / scale,
          4,
        ),
        Math.max(4, width - rail.offsetWidth - 4),
      ),
      y: Math.min(
        Math.max(
          (event.clientY - rect.top - railGrab.current.dy) / scale,
          4,
        ),
        Math.max(4, height - rail.offsetHeight - 4),
      ),
    });
  };

  const railUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    const grabbed = railGrab.current;
    railGrab.current = null;
    const stage = stageRef.current;
    if (!grabbed || !stage) return;
    const rect = stage.getBoundingClientRect();
    const gaps = {
      left: Math.max(0, event.clientX - rect.left),
      right: Math.max(0, rect.right - event.clientX),
      top: Math.max(0, event.clientY - rect.top),
      bottom: Math.max(0, rect.bottom - event.clientY),
    };
    const side = (Object.keys(gaps) as ('left' | 'right' | 'top' | 'bottom')[]).reduce(
      (best, key) => (gaps[key] < gaps[best] ? key : best),
    );
    setRailDock(side);
    setRailAt(null);
    void setPref('picsActionDock', side);
  };

  useEffect(() => {
    let alive = true;
    void getPref<string>('picsActionDock', 'top').then((value) => {
      if (
        alive &&
        (value === 'left' || value === 'right' || value === 'top' || value === 'bottom')
      ) {
        setRailDock(value);
      }
    });
    return () => {
      alive = false;
    };
  }, []);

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
        if (pendingRef.current) {
          e.preventDefault();
          cancelPending();
        }
        setMenu(null);
        setDialog(null);
        setTextDraft(null);
        if (selRef.current) updateSelection(null);
      }
      if (isTyping(e.target)) return;
      if (e.key === 'Enter' && pendingRef.current && !textDraft) {
        e.preventDefault();
        commitPending();
        return;
      }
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
        n: 'node',
        b: 'brush',
        e: 'eraser',
        t: 'text',
        g: 'gradient',
        f: 'fill',
        k: 'picker',
        w: 'wand',
        s: 'clone',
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

  const statusLabel =
    collabPeers > 0
      ? tr('Live')
      : saveState === 'saving'
        ? tr('Speichert …')
        : saveState === 'dirty'
          ? tr('○ ungespeichert')
          : tr('✓ gespeichert');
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
  const rulerX = rulers ? rulerTicks(view.x, view.zoom, stageSize.w) : [];
  const rulerY = rulers ? rulerTicks(view.y, view.zoom, stageSize.h) : [];
  const showSelectionOverlay =
    hasImage && (tool === 'select' || tool === 'wand' || tool === 'node' || !!selection);

  const picsZoomControls = (
    <>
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
      <button className="iconbtn" onClick={fit} title={tr('Einpassen (⌘0)')} disabled={!hasImage}>
        <Maximize />
      </button>
      <button
        className={`iconbtn ${rulers ? 'on' : ''}`}
        onClick={() => setRulers((value) => !value)}
        title={tr('Lineale')}
        aria-pressed={rulers}
      >
        <Ruler />
      </button>
      <span className="zoom-sep" />
      <span className="zoom-pos mono pics-readout">
        <span>
          x {cursorPos ? Math.round(cursorPos.x) : '—'} · y{' '}
          {cursorPos ? Math.round(cursorPos.y) : '—'}
        </span>
        {selection && (
          <span className="pics-readout-selection">
            {selection.w} × {selection.h} px
          </span>
        )}
        <span className="pics-readout-image">
          {doc.width} × {doc.height} px
        </span>
      </span>
    </>
  );

  const cursor =
    hoverRotate && selection && (tool === 'select' || tool === 'wand')
      ? 'grab'
      : hoverMove && selection && (tool === 'select' || tool === 'wand')
      ? 'move'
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
          <button
            type="button"
            className="doc-title-btn title-btn"
            title={tr('Umbenennen')}
            onClick={() => setFileRenaming(true)}
          >
            {title || tr('Pic')}
          </button>
        </div>
        <span className={`save-dot ${saveState === 'saving' ? 'saving' : ''}`} />
        <span className="pics-status mono">{statusLabel}</span>

        <div className="pics-top-actions bar-desktop" {...topActionsDrag}>
          <div className="pics-group">
            <button
              className={`pics-top ${toolSmooth ? 'on' : ''}`}
              onClick={() => setToolSmooth((v) => !v)}
              title={
                toolSmooth
                  ? 'Turn off tool anti-aliasing (hard pixels)'
                  : 'Turn on tool anti-aliasing'
              }
              aria-pressed={toolSmooth}
            >
              <Waves size={13} />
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
          </div>
          <div className="pics-group">
            <button
              className={`form-top-btn ${panelOpen ? 'on' : ''}`}
              onClick={() => setPanelOpen((value) => !value)}
              title={tr('Seitenleiste ein- und ausblenden')}
              aria-pressed={panelOpen}
            >
              <PanelRight size={14} />
            </button>
            <button
              className="form-top-btn"
              onClick={() => void openTerminalForPic()}
              disabled={!file}
              title={tr('Chat mit diesem Bild als Kontext')}
            >
              <TerminalIcon size={14} />
            </button>
            <button
              className="form-top-btn"
              onClick={() => imageInput.current?.click()}
              title={tr('Bild')}
            >
              <Upload size={14} />
            </button>
            <button
              className="form-top-btn"
              onClick={() =>
                setDialog({ kind: 'new', width: 1280, height: 800, background: 'white' })
              }
              title={tr('Neu')}
            >
              <FilePlus2 size={14} />
            </button>
            <Pop
              align="right"
              fixed
              trigger={(open) => (
                <button
                  className={`form-top-btn ${open ? 'on' : ''}`}
                  disabled={!hasImage}
                  title={tr('Exportieren')}
                >
                  <Download size={14} />
                </button>
              )}
            >
              {(close) => (
                <div className="pics-export-menu">
                  {PICS_EXPORTS.map((format) => (
                    <button
                      key={format.id}
                      className="menu-item"
                      onClick={() => {
                        exportImage(format.id);
                        close();
                      }}
                    >
                      {format.label}
                      <span className="mono pics-export-ext">.{format.ext}</span>
                    </button>
                  ))}
                </div>
              )}
            </Pop>
          </div>
        </div>
        <MobileBarMenu
          items={[
            {
              id: 'rename',
              label: tr('Umbenennen'),
              icon: <Pencil size={12} />,
              onSelect: () => setFileRenaming(true),
            },
            {
              id: 'smooth',
              label: tr('Kantenglättung'),
              icon: <Waves size={12} />,
              hint: toolSmooth ? tr('aktiv') : undefined,
              onSelect: () => setToolSmooth((v) => !v),
            },
            {
              id: 'pixel-grid',
              label: tr('Pixelraster bei starkem Zoom'),
              icon: <Grid2x2 size={12} />,
              hint: pixelGrid ? tr('aktiv') : undefined,
              onSelect: () => setPixelGrid((value) => !value),
            },
            {
              id: 'crop',
              label: tr('Auf Auswahl zuschneiden'),
              icon: <Crop size={12} />,
              disabled: !selection,
              onSelect: cropSelection,
            },
            {
              id: 'resize',
              label: tr('Leinwandgröße ändern'),
              icon: <Square size={12} />,
              disabled: !hasImage,
              onSelect: () => {
                if (!baseRef.current) return;
                setDialog({
                  kind: 'resize',
                  width: baseRef.current.width,
                  height: baseRef.current.height,
                  background: 'transparent',
                });
              },
            },
            {
              id: 'sidebar',
              label: tr('Seitenleiste ein- und ausblenden'),
              icon: <PanelRight size={12} />,
              hint: panelOpen ? tr('aktiv') : undefined,
              onSelect: () => setPanelOpen((value) => !value),
            },
            {
              id: 'chat',
              label: tr('Chat mit diesem Bild als Kontext'),
              icon: <TerminalIcon size={12} />,
              disabled: !file,
              onSelect: () => void openTerminalForPic(),
            },
            {
              id: 'image',
              label: tr('Bild'),
              icon: <Upload size={12} />,
              onSelect: () => imageInput.current?.click(),
            },
            {
              id: 'new',
              label: tr('Neu'),
              icon: <FilePlus2 size={12} />,
              onSelect: () =>
                setDialog({ kind: 'new', width: 1280, height: 800, background: 'white' }),
            },
            ...PICS_EXPORTS.map((format) => ({
              id: `export-${format.id}`,
              label: `${tr('Exportieren')} · ${format.label}`,
              icon: <Download size={12} />,
              disabled: !hasImage,
              onSelect: () => exportImage(format.id),
            })),
          ]}
        />
      </div>

      <div className="pics-body">
        <div
          className="pics-stage"
          ref={stageRef}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) queueImport(f);
          }}
          style={{ cursor }}
        >
          {rulers && hasImage && (
            <>
              <div className="pics-ruler pics-ruler-top">
                {rulerX.map((tick) => (
                  <span
                    key={tick.value}
                    className={`pics-ruler-tick ${tick.major ? 'major' : ''}`}
                    style={{ left: tick.px }}
                  />
                ))}
                {rulerX
                  .filter((tick) => tick.major)
                  .map((tick) => (
                    <span
                      key={`label-${tick.value}`}
                      className="pics-ruler-label"
                      style={{ left: tick.px + 2 }}
                    >
                      {tick.value}
                    </span>
                  ))}
              </div>
              <div className="pics-ruler pics-ruler-left">
                {rulerY.map((tick) => (
                  <span
                    key={tick.value}
                    className={`pics-ruler-tick ${tick.major ? 'major' : ''}`}
                    style={{ top: tick.px }}
                  />
                ))}
                {rulerY
                  .filter((tick) => tick.major)
                  .map((tick) => (
                    <span
                      key={`label-${tick.value}`}
                      className="pics-ruler-label"
                      style={{ top: tick.px + 1 }}
                    >
                      {tick.value}
                    </span>
                  ))}
              </div>
              <span className="pics-ruler-corner mono">0</span>
              {cursorPos && (
                <>
                  <span
                    className="pics-ruler-guide x"
                    style={{ left: view.x + cursorPos.x * view.zoom }}
                  />
                  <span
                    className="pics-ruler-guide y"
                    style={{ top: view.y + cursorPos.y * view.zoom }}
                  />
                </>
              )}
            </>
          )}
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
                onContextMenu={(e) => {
                  e.preventDefault();
                  if (selRef.current) setContextAt({ x: e.clientX, y: e.clientY });
                }}
              />
              {contextAt && (
                <ContextMenu
                  x={contextAt.x}
                  y={contextAt.y}
                  items={selectionMenuItems()}
                  onClose={() => setContextAt(null)}
                />
              )}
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
                    fontFamily: fontStack(textFont),
                    fontWeight: textBold ? 700 : 400,
                  }}
                  placeholder={tr('Text tippen…')}
                  rows={1}
                />
              )}
            </div>
            <canvas ref={overlayRef} className="pics-overlay" aria-hidden />
            {showSelectionOverlay && (
              <div
                className={`pics-selection-overlay dock-${railDock}`}
                role="toolbar"
                aria-label={tr('Auswahl')}
                {...selectionBarDrag}
                onPointerDown={(event) => {
                  event.stopPropagation();
                  selectionBarDrag.onPointerDown(event);
                }}
              >
                <div className="pics-overlay-group">
                  <button
                    className={tool !== 'wand' && selKind === 'rect' ? 'on' : ''}
                    onClick={() => chooseSelectionShape('rect')}
                    title={tr('Rechteck')}
                    aria-pressed={tool !== 'wand' && selKind === 'rect'}
                  >
                    <Square size={13} />
                  </button>
                  <button
                    className={tool !== 'wand' && selKind === 'ellipse' ? 'on' : ''}
                    onClick={() => chooseSelectionShape('ellipse')}
                    title={tr('Ellipse')}
                    aria-pressed={tool !== 'wand' && selKind === 'ellipse'}
                  >
                    <Circle size={13} />
                  </button>
                  <button
                    className={tool !== 'wand' && selKind === 'lasso' ? 'on' : ''}
                    onClick={() => chooseSelectionShape('lasso')}
                    title="Lasso"
                    aria-pressed={tool !== 'wand' && selKind === 'lasso'}
                  >
                    <Lasso size={13} />
                  </button>
                  <button
                    className={tool === 'wand' ? 'on' : ''}
                    onClick={() => chooseSelectionShape('wand')}
                    title={tr('Zauberstab (W)')}
                    aria-pressed={tool === 'wand'}
                  >
                    <Wand2 size={13} />
                  </button>
                  <button
                    className={tool === 'node' ? 'on' : ''}
                    onClick={() => changeTool('node')}
                    title={tr('Knoten (N)')}
                    aria-pressed={tool === 'node'}
                  >
                    <PenTool size={13} />
                  </button>
                </div>

                {tool === 'node' && (
                  <div className="pics-overlay-group">
                    {(
                      [
                        ['straight', tr('Gerade'), <Minus size={13} key="s" />],
                        ['spline', tr('Spline'), <Spline size={13} key="p" />],
                        ['bezier', tr('Bezier'), <PenTool size={13} key="b" />],
                      ] as const
                    ).map(([mode, label, icon]) => (
                      <button
                        key={mode}
                        className={nodeMode === mode ? 'on' : ''}
                        onClick={() => {
                          setNodeMode(mode);
                          const sel = selRef.current;
                          if (sel?.nodes) {
                            const nodes = sel.nodes.map((node, index) =>
                              selectedNode === null || index === selectedNode
                                ? { ...node, mode }
                                : node,
                            );
                            updateSelection(selectionFromNodes(nodes));
                          }
                        }}
                        title={`${label} – ${tr('Knoten verbinden')}`}
                        aria-pressed={nodeMode === mode}
                      >
                        {icon}
                      </button>
                    ))}
                    <button
                      onClick={() => removeSelectedNode()}
                      disabled={selectedNode === null}
                      title={tr('Knoten entfernen')}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                )}

                {tool === 'wand' && (
                  <label className="pics-overlay-range" title={tr('Toleranz')}>
                    <input
                      type="range"
                      min={0}
                      max={WAND_TOLERANCE_MAX}
                      value={wandTolerance}
                      aria-label={tr('Toleranz')}
                      onChange={(event) => setWandTolerance(Number(event.target.value))}
                    />
                    <span className="mono">{wandTolerance}</span>
                  </label>
                )}

                <span className="pics-overlay-sep" />
                <div className="pics-overlay-group">
                  <button
                    className={selMove === 'selection' ? 'on' : ''}
                    onClick={() => setSelMove('selection')}
                    disabled={!selection}
                    title={tr('Auswahl bewegen')}
                    aria-pressed={selMove === 'selection'}
                  >
                    <Move size={13} />
                  </button>
                  <button
                    className={selMove === 'pixels' ? 'on' : ''}
                    onClick={() => setSelMove('pixels')}
                    disabled={!selection}
                    title={tr('Pixel bewegen')}
                    aria-pressed={selMove === 'pixels'}
                  >
                    <Scaling size={13} />
                  </button>
                </div>

                <span className="pics-overlay-sep" />
                <div className="pics-overlay-group">
                  {SELECTION_COMBINES.map((mode) => (
                    <button
                      key={mode.id}
                      className={selCombine === mode.id ? 'on' : ''}
                      onClick={() => setSelCombine(mode.id)}
                      title={tr(mode.label)}
                      aria-pressed={selCombine === mode.id}
                    >
                      {mode.icon}
                    </button>
                  ))}
                </div>

                <span className="pics-overlay-sep" />
                <div className="pics-overlay-group">
                  <button
                    onClick={invertSelection}
                    disabled={!selection}
                    title={tr('Auswahl umkehren')}
                  >
                    <Contrast size={13} />
                  </button>
                  <button
                    onClick={cropSelection}
                    disabled={!selection}
                    title={tr('Auf Auswahl zuschneiden')}
                  >
                    <Crop size={13} />
                  </button>
                  <button
                    onClick={() => updateSelection(null)}
                    disabled={!selection}
                    title={tr('Auswahl aufheben')}
                  >
                    <X size={13} />
                  </button>
                  <button
                    onClick={deleteSelection}
                    disabled={!selection}
                    title={tr('Auswahl löschen')}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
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
                  <Upload size={13} /> {tr('Bild wählen')}
                </button>
                <button
                  className="btn sm"
                  onClick={() => setDialog({ kind: 'new', width: 1280, height: 800, background: 'white' })}
                >
                  <FilePlus2 size={13} /> {tr('Neue Leinwand')}
                </button>
              </div>
            </div>
          )}
          <div className="zoom-chip pics-zoom-chip">{picsZoomControls}</div>

          <div
            className={`pics-tools dock-${railDock}${railAt ? ' is-dragging' : ''}${mobileMode && optionsOpen ? ' mobile-overlay-open' : ''}`}
            ref={railRef}
            style={
              railAt
                ? {
                    left: railAt.x,
                    top: railAt.y,
                    right: 'auto',
                    bottom: 'auto',
                    transform: 'none',
                  }
                : undefined
            }
            role="toolbar"
            aria-label={tr('Werkzeuge')}
            {...toolsBarDrag}
          >
            {mobileMode && optionsOpen && (
              <button
                className="rail-back"
                data-no-drag-scroll
                title={tr('Zur Werkzeugleiste')}
                aria-label={tr('Zur Werkzeugleiste')}
                onClick={() => setOptionsOpen(false)}
              >
                <SlidersHorizontal size={15} />
              </button>
            )}
            {mobileMode && optionsOpen && (
              <div className="flyout-open">
                <div className="pics-zoom-inline">{picsZoomControls}</div>
              </div>
            )}
            <button
              className="pics-rail-grip"
              data-no-drag-scroll
              title={tr('Leiste verschieben')}
              aria-label={tr('Leiste verschieben')}
              onPointerDown={railDown}
              onPointerMove={railMove}
              onPointerUp={railUp}
              onPointerCancel={railUp}
            >
              {railDock === 'top' || railDock === 'bottom' ? (
                <GripHorizontal size={13} />
              ) : (
                <GripVertical size={13} />
              )}
            </button>
            <button
              className="pics-tool"
              onClick={undo}
              disabled={!past.current.length}
              title={tr('Rückgängig (⌘Z)')}
            >
              <Undo2 size={15} />
            </button>
            <button
              className="pics-tool"
              onClick={redo}
              disabled={!future.current.length}
              title={tr('Wiederholen (⇧⌘Z)')}
            >
              <Redo2 size={15} />
            </button>
            {mobileMode && (
              <button
                className={`pics-tool canvas-options-btn${optionsOpen ? ' on' : ''}`}
                onClick={() => setOptionsOpen((open) => !open)}
                title={tr('Canvas-Optionen')}
                aria-label={tr('Canvas-Optionen')}
                aria-pressed={optionsOpen}
              >
                <SlidersHorizontal size={15} />
              </button>
            )}
            {TOOLS.map((entry, index) => (
              <div key={entry.id} className="pics-tool-slot">
                {index > 0 && TOOLS[index - 1].group !== entry.group && (
                  <span className="pics-tool-sep" />
                )}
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
            <span className="pics-tool-sep" />
            <button
              className={`pics-tool ${menu === 'effects' ? 'on' : ''}`}
              onClick={openEffectsMenu}
              disabled={!hasImage}
              title={tr('Effekte')}
            >
              <Sparkles size={15} />
            </button>
          </div>
        </div>

        <aside className={`pics-panel ${panelOpen ? '' : 'off'}`}>
          <div className="pics-panel-head mono">{tr('Werkzeug')}</div>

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

          {['brush', 'eraser', 'clone', 'shape'].includes(tool) && (
            <SliderRow
              label={tr(tool === 'eraser' ? 'Radierer' : 'Stärke')}
              min={1}
              max={150}
              value={size}
              allowOverMax
              onChange={setSize}
            />
          )}

          {tool === 'clone' && (
            <div className="pics-field">
              <span className="pics-field-label">{tr('Klonquelle')}</span>
              <div className="pics-clone-source">
                <span className="mono">
                  {cloneSource
                    ? `${Math.round(cloneSource.x)}, ${Math.round(cloneSource.y)}`
                    : tr('Noch keine Quelle')}
                </span>
                {cloneSource && (
                  <button className="btn ghost sm" onClick={() => setCloneSource(null)}>
                    {tr('zurücksetzen')}
                  </button>
                )}
              </div>
              <p className="pics-hint mono">
                {tr('Alt-Klick setzt die Klonquelle, danach wie ein Pinsel malen.')}
              </p>
            </div>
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

          {['brush', 'eraser', 'shape'].includes(tool) && (
            <div className="pics-field">
              <span className="pics-field-label">{tr('Enden')}</span>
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
              <span className="pics-field-label">{tr('Stylus-Druck')}</span>
              <button
                className={`btn sm ${pressure ? 'primary' : ''}`}
                style={{ height: 24 }}
                onClick={() => setPressure((value) => !value)}
                title={tr('Stiftdruck vom Grafiktablett')}
              >
                {pressure ? <Check size={12} /> : null}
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

          {tool === 'gradient' && (
            <div className="pics-field">
              <span className="pics-field-label">{tr('Verlauf')}</span>
              <GradientStyles value={gradientStyle} onChange={setGradientStyle} />
            </div>
          )}

          {(tool === 'brush' || tool === 'shape') && (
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
          </div>

          <div className="pics-panel-head mono" style={{ marginTop: 4 }}>
            <HistoryIcon size={11} /> {tr('Verlauf (History)')}
          </div>
          <div className="pics-history inline">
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
          if (f) queueImport(f);
          e.target.value = '';
        }}
      />

      {pendingImport && (
        <PicsWindow
          className="pics-import-modal"
          label={tr('Bild importieren')}
          onClose={() => setPendingImport(null)}
        >
            <div className="pics-modal-head">
              <span>{tr('Bild importieren')}</span>
              <button className="pics-top" onClick={() => setPendingImport(null)}>
                <X size={14} />
              </button>
            </div>
            <div className="pics-modal-body">
              <p className="pics-hint">{tr('Wohin soll das Bild?')}</p>
              <button
                className="pics-import-option"
                disabled={!hasImage}
                onClick={() => {
                  importLayer(pendingImport);
                  setPendingImport(null);
                }}
              >
                <Layers size={16} />
                <span>{tr('Als neue Ebene öffnen')}</span>
              </button>
              <button
                className="pics-import-option"
                onClick={() => {
                  pickImage(pendingImport);
                  setPendingImport(null);
                }}
              >
                <Square size={16} />
                <span>{tr('Als neue Leinwand öffnen')}</span>
              </button>
              <button
                className="pics-import-option"
                onClick={() => openImageAsPixFile(pendingImport)}
              >
                <FilePlus2 size={16} />
                <span>{tr('Als neue Pix-Datei öffnen')}</span>
              </button>
            </div>
        </PicsWindow>
      )}

      {dialog && (
        <PicsWindow
          label={dialog.kind === 'new' ? tr('Neue Leinwand') : tr('Leinwandgröße')}
          onClose={() => setDialog(null)}
        >
            <div className="pics-modal-head">
              <span>
                {dialog.kind === 'new' ? tr('Neue Leinwand') : tr('Leinwandgröße')}
              </span>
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
        </PicsWindow>
      )}

      {effectDialog?.kind === 'transform' && (
        <TransformDialog
          kind={effectDialog.mode}
          source={effectDialog.source}
          label={effectDialog.label}
          onCancel={closeEffectDialog}
          onApply={applyTransformDialog}
        />
      )}

      {effectDialog && effectDialog.kind !== 'transform' && doc && (
        <PicsWindow
          className="pics-effect-modal"
          label={
            effectDialog.kind === 'filter'
              ? tr(effectDialog.label)
              : tr(effectDialog.kind === 'combined' ? 'Kombinierte Anpassungen' : 'Temperatur')
          }
          onClose={closeEffectDialog}
          dismissOnOutside={false}
        >
            <div className="pics-modal-head">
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
                (EFFECT_PARAMS[effectDialog.effect] ?? []).map((spec) => {
                  const value = effectDialog.params[spec.key] ?? spec.value;
                  const update = (next: number) => {
                    setEffectDialog({
                      ...effectDialog,
                      params: { ...effectDialog.params, [spec.key]: next },
                    });
                    setEffectSettings((current) => ({
                      ...current,
                      filters: {
                        ...current.filters,
                        [effectDialog.effect]: {
                          ...current.filters?.[effectDialog.effect],
                          [spec.key]: next,
                        },
                      },
                    }));
                  };
                  if (spec.kind === 'select') {
                    return (
                      <label className="pics-effect-select" key={spec.key}>
                        <span>{tr(spec.label)}</span>
                        <select
                          className="field"
                          value={value}
                          onChange={(event) => update(Number(event.target.value))}
                        >
                          {(spec.options ?? []).map((option) => (
                            <option key={option.value} value={option.value}>
                              {tr(option.label)}
                            </option>
                          ))}
                        </select>
                      </label>
                    );
                  }
                  if (spec.kind === 'toggle') {
                    return (
                      <label className="pics-effect-check" key={spec.key}>
                        <input
                          type="checkbox"
                          checked={value >= 0.5}
                          onChange={(event) => update(event.target.checked ? 1 : 0)}
                        />
                        <span>{tr(spec.label)}</span>
                      </label>
                    );
                  }
                  return (
                    <SliderRow
                      key={spec.key}
                      label={tr(spec.label)}
                      min={spec.min}
                      max={spec.max}
                      step={spec.step}
                      value={value}
                      onChange={update}
                    />
                  );
                })}
              <div className="pics-modal-actions">
                <button
                  className="btn ghost sm"
                  onClick={() => {
                    if (effectDialog.kind === 'filter') {
                      setEffectDialog({
                        ...effectDialog,
                        params: defaultEffectParams(effectDialog.effect),
                      });
                      setEffectSettings((current) => ({
                        ...current,
                        filters: { ...current.filters, [effectDialog.effect]: {} },
                      }));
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
        </PicsWindow>
      )}

      {shadowOpen && (
        <ShadowDialog
          initial={effectSettings.shadow}
          onApply={applyLayerShadow}
          onClose={() => setShadowOpen(false)}
        />
      )}

      {outlineOpen && (
        <OutlineDialog
          width={size}
          color={paintColor.current}
          initial={effectSettings.outline}
          onApply={applyLayerOutline}
          onClose={() => setOutlineOpen(false)}
        />
      )}

      {alignOpen && (
        <AlignDialog onApply={applyAlign} onClose={() => setAlignOpen(false)} />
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
          <EffectScope
            label="Transformieren"
            open={scopeOpen('Transformieren')}
            onToggle={() => toggleScope('Transformieren')}
          >
          <button
            className="pics-effect-item"
            onClick={() => {
              flip('x');
              setMenu(null);
            }}
          >
            <span className="pics-effect-icon"><FlipHorizontal2 /></span>
            <span className="pics-effect-label">{tr('Horizontal spiegeln')}</span>
          </button>
          <button
            className="pics-effect-item"
            onClick={() => {
              flip('y');
              setMenu(null);
            }}
          >
            <span className="pics-effect-icon"><FlipVertical2 /></span>
            <span className="pics-effect-label">{tr('Vertikal spiegeln')}</span>
          </button>
          <button
            className="pics-effect-item"
            onClick={() => {
              rotate(true);
              setMenu(null);
            }}
          >
            <span className="pics-effect-icon"><RotateCw /></span>
            <span className="pics-effect-label">{tr('90° im Uhrzeigersinn')}</span>
          </button>
          <button
            className="pics-effect-item"
            onClick={() => {
              rotate(false);
              setMenu(null);
            }}
          >
            <span className="pics-effect-icon"><RotateCcw /></span>
            <span className="pics-effect-label">{tr('90° gegen den Uhrzeigersinn')}</span>
          </button>
          <button className="pics-effect-item" onClick={() => openTransformDialog('perspective')}>
            <span className="pics-effect-icon"><Maximize2 /></span>
            <span className="pics-effect-label">{tr('Perspektive')} …</span>
          </button>
          <button className="pics-effect-item" onClick={() => openTransformDialog('warp')}>
            <span className="pics-effect-icon"><Grid2x2 /></span>
            <span className="pics-effect-label">{tr('Verzerren')} …</span>
          </button>
          <button
            className="pics-effect-item"
            onClick={() => {
              setAlignOpen(true);
              setMenu(null);
            }}
          >
            <span className="pics-effect-icon"><AlignCenterHorizontal /></span>
            <span className="pics-effect-label">{tr('Objekt ausrichten')} …</span>
          </button>

          </EffectScope>

          <EffectScope
            label="Farbe"
            open={scopeOpen('Farbe')}
            onToggle={() => toggleScope('Farbe')}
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
          <button
            className={`pics-effect-item ${hoverEffect === 'invert' ? 'on' : ''}`}
            onClick={() => pickEffect('invert')}
            onMouseEnter={() => previewEffect('invert')}
            onMouseLeave={clearEffectPreview}
            onFocus={() => previewEffect('invert')}
            onBlur={clearEffectPreview}
          >
            <span className="pics-effect-icon"><Contrast /></span>
            <span className="pics-effect-label">{tr('Invertieren')}</span>
          </button>
          </EffectScope>

          <EffectScope
            label="Stil"
            open={scopeOpen('Stil')}
            onToggle={() => toggleScope('Stil')}
          >
          <button
            className="pics-effect-item"
            onClick={() => {
              setShadowOpen(true);
              setMenu(null);
            }}
          >
            <span className="pics-effect-icon"><SquareStack /></span>
            <span className="pics-effect-label">{tr('Schatten')} …</span>
          </button>
          <button
            className="pics-effect-item"
            onClick={() => {
              setOutlineOpen(true);
              setMenu(null);
            }}
          >
            <span className="pics-effect-icon"><SquareDashed /></span>
            <span className="pics-effect-label">{tr('Kontur')} …</span>
          </button>
          </EffectScope>
          {EFFECT_GROUPS.map((group) => (
            <EffectScope
              key={group.label}
              label={group.label}
              open={scopeOpen(group.label)}
              onToggle={() => toggleScope(group.label)}
            >
              {group.effects.map((id) => {
                const effect = EFFECTS.find((entry) => entry.id === id)!;
                return (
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
                );
              })}
            </EffectScope>
          ))}
        </div>
      )}

      <RenameDialog
        open={fileRenaming}
        name={title}
        placeholder={tr('Pic')}
        onConfirm={(name) => {
          setFileRenaming(false);
          setTitle(name);
        }}
        onCancel={() => setFileRenaming(false)}
      />

      {busy && <div className="pics-busy mono">{tr('Effekt wird berechnet …')}</div>}
    </div>
  );
}
