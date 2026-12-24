import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Check,
  CaseLower,
  CaseUpper,
  Circle,
  Clapperboard,
  Dot,
  Copy,
  Scissors,
  ClipboardPaste,
  Download,
  Eraser,
  Eye,
  EyeOff,
  Flashlight,
  Grid2x2,
  Lasso,
  Magnet,
  LayoutGrid,
  Minus,
  Square,
  GripHorizontal,
  GripVertical,
  Hand,
  ChevronDown,
  Highlighter,
  IndentDecrease,
  Infinity as InfinityIcon,
  IndentIncrease,
  Italic,
  List,
  ListChecks,
  ListOrdered,
  Maximize,
  MousePointer2,
  MoveHorizontal,
  MoveVertical,
  PenTool,
  Play,
  Plus,
  Redo2,
  Ruler,
  Shapes,
  Settings,
  SlidersHorizontal,
  Spline,
  Strikethrough,
  Subscript,
  Sun,
  Superscript,
  Table2,
  Trash2,
  Type,
  Underline,
  Undo2,
  Pencil,
  Save,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { dashArray, lineStyleOf, LINE_STYLES } from '../lib/lineStyle';
import { TEXT_FONTS, fontStack, normalizeFont } from '../lib/fonts';
import { FontMenu } from './FontMenu';
import { useUiText } from '../lib/i18n';
import { paletteById, withAlpha } from '../lib/palettes';
import { clamp, copyText, download, slugify, uid } from '../lib/utils';
import { createFile, getPref, setPref } from '../lib/storage';
import { toast } from '../lib/toast';
import {
  INFINITE_SNAP_CANDIDATE_RADIUS,
  getSettings,
  isStylusOnlyOnIpad,
} from '../lib/settings';
import { useBarDragScroll } from '../lib/useBarDragScroll';
import { useMobileMode } from '../lib/useMobileMode';
import {
  LASER_CAPPED_LENGTH,
  collabColor,
  publishCursor,
  publishLaser,
  publishLaserClear,
  publishLaserEnd,
  subscribeCollab,
} from '../lib/collab';
import { attachPinchZoom } from '../lib/pinchZoom';
import { ColorPanel, ColorPicker } from './ColorPicker';
import { FlyoutSwatch } from './FlyoutSwatch';
import { ElementControls, Inspector, MirroringIcon, SizeFields } from './Inspector';
import { InsertMenu } from './InsertMenu';
import { ScenePresenter } from './ScenePresenter';
import { WidgetView } from './WidgetView';
import { MediaSourceDialog } from './MediaSourceDialog';
import { createWidget, widgetTitle } from './widgets';
import { CANVAS_GRID, SCENE_GRID, sceneFromViewport, sceneTitle } from './scenes';
import {
  addTableColumn,
  addTableRow,
  clampTableColumnWidth,
  clampTableRowHeight,
  moveTableColumn,
  moveTableRow,
  tableCellFill,
  tableColWidths,
  tableColumnCount,
  tableRowHeights,
} from './tableOps';
import { canvasSvg, printHtml, sceneSvg, svgToJpeg, svgToPdf, svgToPng } from './export';
import { useDocStore, type CanvasStyle, type Tool } from './store';
import { isTextual } from './types';
import type {
  CanvasScene,
  CodeElement,
  Connection,
  Doc,
  DocElement,
  ImageElement,
  LineElement,
  LineLink,
  LineHeadKind,
  NodeMirroring,
  NoteElement,
  NoteTextRange,
  ShapeElement,
  ShapeKind,
  SpeechTail,
  StrokeElement,
  ThoughtBubbles,
  TableElement,
  WidgetKind,
} from './types';
import {
  ANCHOR_IDS,
  anchorPoint,
  DEFAULT_SPEECH_TAIL,
  DEFAULT_THOUGHT_BUBBLES,
  elementBounds,
  lineArrowDirections,
  lineGeometry,
  lineRenderPath,
  nearestPlatonicFaces,
  shapeDetailPath,
  shapeFlipTransform,
  shapePath,
  shapeShadePaths,
  shapeSupportsRadius,
  strokeOutline,
  strokePath,
  strokeWidths,
  vectorPointRadius,
  type AnchorId,
} from './geometry';
import { LineHead } from './LineHead';
import { SHAPE_LABEL_SIZE, fitShapeLabelSize, shapeTextBox } from './shapeText';

/** #root is scaled with zoom: var(--ui); pointer coords share that space. */
const uiScale = () => {
  const value = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--ui'),
  );
  return Number.isFinite(value) && value > 0 ? value : 1;
};

type Point = { x: number; y: number };
type Rect = { x: number; y: number; w: number; h: number };

/** Rotate a point around a pivot by degrees (clockwise on screen). */
const rotatePoint = (point: Point, center: Point, degrees: number): Point => {
  if (!degrees) return point;
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  };
};

/** Rotate a direction vector by degrees (clockwise on screen). */
const rotateVector = (dx: number, dy: number, degrees: number): Point => {
  if (!degrees) return { x: dx, y: dy };
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
};

/** Snap an angle to the nearest multiple of 45° when it is close enough. */
const snapRotation = (degrees: number): number => {
  const normalized = ((degrees % 360) + 360) % 360;
  const nearest = Math.round(normalized / 45) * 45;
  if (Math.abs(normalized - nearest) <= 7) return ((nearest % 360) + 360) % 360;
  return Math.round(normalized * 10) / 10;
};
type SnapGuide = {
  x?: { at: number; from: number; to: number };
  y?: { at: number; from: number; to: number };
};

const SNAP_PX = 6;

/** Synced from the zoom-overlay toggles each render. */
let nodeSnapEnabled = true;
let gridSnapEnabled = true;

/** Bright marker inks, shown instead of the general palette swatches. */
const HIGHLIGHTER_SWATCHES = [
  '#FFF176',
  '#FFE66D',
  '#FFD54F',
  '#FFB74D',
  '#FF8A65',
  '#F48FB1',
  '#CE93D8',
  '#90CAF9',
  '#80DEEA',
  '#A5D6A7',
];

type RichOverride = Omit<NoteTextRange, 'start' | 'end'>;

const richStyleOf = (range: NoteTextRange): RichOverride => {
  const style: RichOverride = {};
  if (range.bold !== undefined) style.bold = range.bold;
  if (range.italic !== undefined) style.italic = range.italic;
  if (range.underline !== undefined) style.underline = range.underline;
  if (range.strike !== undefined) style.strike = range.strike;
  if (range.script !== undefined) style.script = range.script;
  if (range.color !== undefined) style.color = range.color;
  if (range.colorAlpha !== undefined) style.colorAlpha = range.colorAlpha;
  if (range.highlight !== undefined) style.highlight = range.highlight;
  if (range.highlightAlpha !== undefined) style.highlightAlpha = range.highlightAlpha;
  if (range.fontSize !== undefined) style.fontSize = range.fontSize;
  if (range.fontFamily !== undefined) style.fontFamily = range.fontFamily;
  return style;
};

const sameRichStyle = (a: RichOverride, b: RichOverride) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof RichOverride>;
  for (const key of keys) if (a[key] !== b[key]) return false;
  return true;
};

/** Splits text into runs with their resolved formatting overrides. */
const richSegmentsOf = (text: string, rich?: NoteTextRange[] | null) => {
  const len = text.length;
  const ranges = (rich ?? [])
    .filter(
      (range) =>
        Number.isFinite(range.start) &&
        Number.isFinite(range.end) &&
        range.end > range.start &&
        range.start < len,
    )
    .map((range) => ({
      ...range,
      start: Math.max(0, range.start),
      end: Math.min(len, range.end),
    }));
  const points = new Set<number>([0, len]);
  for (const range of ranges) {
    points.add(range.start);
    points.add(range.end);
  }
  const sorted = [...points].sort((a, b) => a - b);
  const segments: { start: number; end: number; text: string; style: RichOverride }[] = [];
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const start = sorted[i];
    const end = sorted[i + 1];
    if (end <= start) continue;
    const style: RichOverride = {};
    for (const range of ranges) {
      if (range.start <= start && range.end >= end) Object.assign(style, richStyleOf(range));
    }
    segments.push({ start, end, text: text.slice(start, end), style });
  }
  if (!segments.length) segments.push({ start: 0, end: len, text, style: {} });
  return segments;
};

/** Splits a note into text runs with their resolved formatting overrides. */
const noteRichSegments = (el: NoteElement) => richSegmentsOf(el.text, el.rich);

/** Adds a style patch to one character range, leaving other text untouched. */
const applyTextRichPatch = (
  text: string,
  rich: NoteTextRange[] | null | undefined,
  start: number,
  end: number,
  patch: Partial<CanvasStyle>,
): NoteTextRange[] => {
  const len = text.length;
  const s = Math.max(0, Math.min(start, len));
  const e = Math.max(s, Math.min(end, len));
  if (e <= s) return rich ?? [];
  const segments = richSegmentsOf(text, rich);
  const points = new Set<number>([0, len, s, e]);
  for (const seg of segments) {
    points.add(seg.start);
    points.add(seg.end);
  }
  const sorted = [...points].sort((a, b) => a - b);
  const out: NoteTextRange[] = [];
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (b <= a) continue;
    const source = segments.find((seg) => seg.start <= a && seg.end >= b);
    const style: RichOverride = source ? { ...source.style } : {};
    if (a >= s && b <= e) {
      if (patch.textBold !== undefined) style.bold = patch.textBold;
      if (patch.textItalic !== undefined) style.italic = patch.textItalic;
      if (patch.textUnderline !== undefined) style.underline = patch.textUnderline;
      if (patch.textStrike !== undefined) style.strike = patch.textStrike;
      if (patch.textScript !== undefined) style.script = patch.textScript;
      if (patch.textColor !== undefined) style.color = patch.textColor;
      if (patch.textColorAlpha !== undefined) style.colorAlpha = patch.textColorAlpha;
      if (patch.textHighlight !== undefined) style.highlight = patch.textHighlight;
      if (patch.textHighlightAlpha !== undefined) style.highlightAlpha = patch.textHighlightAlpha;
      if (patch.fontSize !== undefined) style.fontSize = patch.fontSize;
      if (patch.fontFamily !== undefined) style.fontFamily = patch.fontFamily;
    }
    if (!Object.values(style).some((value) => value !== undefined)) continue;
    const prev = out[out.length - 1];
    if (prev && prev.end === a && sameRichStyle(richStyleOf(prev), style)) {
      prev.end = b;
    } else {
      out.push({ start: a, end: b, ...style });
    }
  }
  return out;
};

const applyRichPatch = (
  el: NoteElement,
  start: number,
  end: number,
  patch: Partial<CanvasStyle>,
): NoteTextRange[] => applyTextRichPatch(el.text, el.rich, start, end, patch);

/** Moves rich ranges after a text edit so unchanged text keeps its style. */
const rebaseRich = (
  ranges: NoteTextRange[] | undefined,
  oldText: string,
  newText: string,
): NoteTextRange[] | undefined => {
  if (!ranges?.length || oldText === newText) return ranges;
  let prefix = 0;
  while (
    prefix < oldText.length &&
    prefix < newText.length &&
    oldText[prefix] === newText[prefix]
  ) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < oldText.length - prefix &&
    suffix < newText.length - prefix &&
    oldText[oldText.length - 1 - suffix] === newText[newText.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  const oldEnd = oldText.length - suffix;
  const delta = newText.length - oldText.length;
  const inserted = newText.length - prefix - suffix;
  const out: NoteTextRange[] = [];
  for (const range of ranges) {
    let start = range.start;
    let end = range.end;
    if (end <= prefix) {
      /* Before the edit: keep the offsets. */
    } else if (start >= oldEnd) {
      start += delta;
      end += delta;
    } else if (start < prefix && end > oldEnd) {
      end += delta;
    } else if (start < prefix && end > prefix && end <= oldEnd) {
      end = prefix;
    } else if (start >= prefix && start < oldEnd && end > oldEnd) {
      start = prefix;
      end += delta;
    } else {
      start = prefix;
      end = prefix + Math.max(0, inserted);
    }
    start = Math.max(0, Math.min(newText.length, start));
    end = Math.max(0, Math.min(newText.length, end));
    if (end > start) out.push({ ...range, start, end });
  }
  return out;
};

const notePad = (el: NoteElement) => ({
  x: Math.max(0, el.paddingX ?? el.padding),
  y: Math.max(0, el.paddingY ?? el.padding),
});

const noteBoxBorder = (el: NoteElement): string => {
  if (el.lineStyle === 'none') return 'none';
  const width = Math.max(0, el.strokeWidth ?? 1.5);
  if (el.stroke && el.stroke !== 'transparent' && width > 0) {
    const pattern =
      el.lineStyle === 'dashed' ? 'dashed' : el.lineStyle === 'dotted' ? 'dotted' : 'solid';
    return `${width}px ${pattern} ${withAlpha(el.stroke, el.strokeAlpha ?? 1)}`;
  }
  if (el.border) return `1px solid ${el.color}2e`;
  return 'none';
};

interface RichBaseStyle {
  color: string;
  colorAlpha?: number;
  fontSize: number;
  fontFamily: string;
  lineHeight?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  script?: 'sub' | 'super' | 'none';
  highlight?: string;
  highlightAlpha?: number;
}

const richRunStyle = (base: RichBaseStyle, style: RichOverride): Record<string, string> => {
  const script = style.script ?? base.script ?? 'none';
  const size = style.fontSize ?? base.fontSize;
  const underline = style.underline ?? base.underline;
  const strike = style.strike ?? base.strike;
  const highlight = style.highlight ?? base.highlight;
  const highlightAlpha = style.highlightAlpha ?? base.highlightAlpha ?? 1;
  const out: Record<string, string> = {
    color: withAlpha(style.color ?? base.color, style.colorAlpha ?? base.colorAlpha ?? 1),
    fontFamily: fontStack(style.fontFamily ?? base.fontFamily),
    fontSize: `${script === 'none' ? size : size * 0.72}px`,
    lineHeight: String(base.lineHeight ?? 1.32),
    fontWeight: (style.bold ?? base.bold) ? '700' : '400',
    fontStyle: (style.italic ?? base.italic) ? 'italic' : 'normal',
    textDecoration:
      [underline ? 'underline' : '', strike ? 'line-through' : '']
        .filter(Boolean)
        .join(' ') || 'none',
  };
  if (script !== 'none') out.verticalAlign = script === 'super' ? 'super' : 'sub';
  if (highlight && highlight !== 'transparent') {
    out.backgroundColor = withAlpha(highlight, highlightAlpha);
    out.boxDecorationBreak = 'clone';
  }
  return out;
};

const richSpanStyle = (el: NoteElement, style: RichOverride): Record<string, string> =>
  richRunStyle(el, style);

const fillRichSpans = (host: HTMLElement, el: NoteElement) => {
  host.replaceChildren();
  for (const segment of noteRichSegments(el)) {
    const span = document.createElement('span');
    Object.assign(span.style, richSpanStyle(el, segment.style));
    span.textContent = segment.text;
    host.appendChild(span);
  }
};

const editableSelectionOffsets = (
  host: HTMLElement,
): { start: number; end: number } | null => {
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!host.contains(range.startContainer) || !host.contains(range.endContainer)) return null;
  const before = document.createRange();
  before.selectNodeContents(host);
  before.setEnd(range.startContainer, range.startOffset);
  const start = before.toString().length;
  return { start, end: start + range.toString().length };
};

const placeEditableSelection = (host: HTMLElement, start: number, end: number) => {
  const range = document.createRange();
  let pos = 0;
  let startNode: Node | null = null;
  let startOff = 0;
  let endNode: Node | null = null;
  let endOff = 0;
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const len = node.textContent?.length ?? 0;
    if (!startNode && start <= pos + len) {
      startNode = node;
      startOff = Math.max(0, start - pos);
    }
    if (!endNode && end <= pos + len) {
      endNode = node;
      endOff = Math.max(0, end - pos);
      break;
    }
    pos += len;
    node = walker.nextNode();
  }
  if (startNode) range.setStart(startNode, startOff);
  else {
    range.selectNodeContents(host);
    range.collapse(false);
  }
  if (endNode) range.setEnd(endNode, endOff);
  else range.setEnd(host, host.childNodes.length);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
};

interface PenProfile {
  id: string;
  name: string;
  marker: boolean;
  color: string;
  /** Stored in the same base units as CanvasStyle.penSize/markerSize. */
  size: number;
  alpha: number;
  lineStyle: CanvasStyle['lineStyle'];
  /** Highlighter nib; optional for profiles saved before this setting. */
  tip?: CanvasStyle['markerTip'];
}

const isPenProfile = (value: unknown): value is PenProfile => {
  if (!value || typeof value !== 'object') return false;
  const profile = value as Partial<PenProfile>;
  return (
    typeof profile.id === 'string' &&
    typeof profile.name === 'string' &&
    typeof profile.marker === 'boolean' &&
    typeof profile.color === 'string' &&
    typeof profile.size === 'number' &&
    Number.isFinite(profile.size) &&
    typeof profile.alpha === 'number' &&
    Number.isFinite(profile.alpha) &&
    LINE_STYLES.some((option) => option.value === profile.lineStyle) &&
    (profile.tip === undefined || profile.tip === 'round' || profile.tip === 'rect')
  );
};

/** Keep only the trailing part of a capped laser stroke within its length. */
const capLaserTrail = (points: Point[]) => {
  let length = 0;
  for (let index = points.length - 1; index > 0; index -= 1) {
    length += Math.hypot(
      points[index].x - points[index - 1].x,
      points[index].y - points[index - 1].y,
    );
    if (length > LASER_CAPPED_LENGTH) return points.slice(index);
  }
  return points;
};

/** Smooth quadratic path through a laser trail; the pointer samples are dense. */
const laserTrail = (points: Point[]) => {
  if (points.length < 2) return '';
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const mid = {
      x: (points[i].x + points[i + 1].x) / 2,
      y: (points[i].y + points[i + 1].y) / 2,
    };
    d += ` Q ${points[i].x} ${points[i].y} ${mid.x} ${mid.y}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
};

/** A finished stroke only re-renders when its element changes, so a long
 *  drawing does not rebuild every outline on each pointer move. */
const InkStroke = memo(function InkStroke({ element }: { element: StrokeElement }) {
  const points = element.points.map(
    ([x, y]) => [x + element.x, y + element.y] as [number, number],
  );
  const style = lineStyleOf(element);
  const flatMarker = element.mode === 'marker' && element.tip === 'rect';
  if (style !== 'solid' || flatMarker) {
    /* Dashed strokes and flat highlighters use the centreline so the cap and
       join can follow the selected nib shape. */
    return (
      <path
        d={strokePath(points)}
        fill="none"
        stroke={element.color}
        strokeOpacity={element.alpha}
        strokeWidth={element.size}
        strokeDasharray={dashArray(style, element.size)}
        strokeLinecap={flatMarker ? 'square' : 'round'}
        strokeLinejoin={flatMarker ? 'miter' : 'round'}
        style={{ pointerEvents: 'none' }}
      />
    );
  }
  return (
    <path
      d={strokeOutline(points, strokeWidths(element.size, points.length, element.pressures))}
      fill={element.color}
      fillOpacity={element.alpha}
      style={{ pointerEvents: 'none' }}
    />
  );
});

/** Split a stroke where the eraser circle crosses it, keeping the outside runs. */
function splitStrokeByEraser(
  element: StrokeElement,
  center: Point,
  radius: number,
): StrokeElement[] | null {
  const count = element.points.length;
  if (!count) return null;
  const points = element.points.map(
    ([x, y]) => [x + element.x, y + element.y] as [number, number],
  );
  const pressures =
    element.pressures && element.pressures.length === count ? element.pressures : undefined;
  const pressureAt = (index: number, t: number) =>
    pressures
      ? pressures[index] + (pressures[index + 1] - pressures[index]) * t
      : 0;
  const distance = (point: [number, number]) =>
    Math.hypot(point[0] - center.x, point[1] - center.y);

  if (count === 1) return distance(points[0]) <= radius ? [] : null;

  type Run = { points: [number, number][]; pressures: number[] };
  const runs: Run[] = [];
  let current: Run | null = null;
  let removed = false;
  const finish = () => {
    if (current && current.points.length > 1) runs.push(current);
    current = null;
  };
  const start = (point: [number, number], pressure: number) => {
    current = { points: [point], pressures: [pressure] };
  };
  const append = (point: [number, number], pressure: number) => {
    if (!current) start(point, pressure);
    else {
      const last = current.points[current.points.length - 1];
      if (Math.hypot(point[0] - last[0], point[1] - last[1]) > 1e-5) {
        current.points.push(point);
        current.pressures.push(pressure);
      }
    }
  };

  for (let index = 0; index < count - 1; index += 1) {
    const a = points[index];
    const b = points[index + 1];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared < 1e-9) continue;
    const fx = a[0] - center.x;
    const fy = a[1] - center.y;
    const bTerm = 2 * (fx * dx + fy * dy);
    const cTerm = fx * fx + fy * fy - radius * radius;
    const discriminant = bTerm * bTerm - 4 * lengthSquared * cTerm;
    const cuts = [0, 1];
    if (discriminant > 0) {
      const root = Math.sqrt(discriminant);
      for (const t of [
        (-bTerm - root) / (2 * lengthSquared),
        (-bTerm + root) / (2 * lengthSquared),
      ]) {
        if (t > 1e-6 && t < 1 - 1e-6) cuts.push(t);
      }
    }
    cuts.sort((left, right) => left - right);
    for (let section = 0; section < cuts.length - 1; section += 1) {
      const t0 = cuts[section];
      const t1 = cuts[section + 1];
      if (t1 - t0 < 1e-6) continue;
      const midT = (t0 + t1) / 2;
      const mid: [number, number] = [
        a[0] + dx * midT,
        a[1] + dy * midT,
      ];
      if (distance(mid) < radius - 1e-6) {
        removed = true;
        finish();
        continue;
      }
      const p0: [number, number] = [a[0] + dx * t0, a[1] + dy * t0];
      const p1: [number, number] = [a[0] + dx * t1, a[1] + dy * t1];
      const pr0 = pressureAt(index, t0);
      const pr1 = pressureAt(index, t1);
      if (t0 > 1e-6) finish();
      const active = current as Run | null;
      if (!active) start(p0, pr0);
      else {
        const last = active.points[active.points.length - 1];
        if (Math.hypot(p0[0] - last[0], p0[1] - last[1]) > 1e-4) {
          finish();
          start(p0, pr0);
        }
      }
      append(p1, pr1);
      if (t1 < 1 - 1e-6) finish();
    }
  }
  finish();
  if (!removed) return null;
  return runs.map((run) => {
    const xs = run.points.map((point) => point[0]);
    const ys = run.points.map((point) => point[1]);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const x = Math.round(minX);
    const y = Math.round(minY);
    return {
      ...element,
      id: uid('w_'),
      x,
      y,
      w: Math.round(Math.max(...xs) - minX),
      h: Math.round(Math.max(...ys) - minY),
      points: run.points.map(
        ([pointX, pointY]) => [pointX - x, pointY - y] as [number, number],
      ),
      pressures: pressures ? run.pressures : undefined,
    };
  });
}

/** Selection tool overlay: lasso or rectangle with an optional aspect ratio. */
function SelectionFlyout({
  dock,
  mode,
  ratioId,
  sceneFromSelection,
  onMode,
  onRatio,
  onSceneFromView,
  onSceneFromSelection,
}: {
  dock: 'left' | 'right' | 'top' | 'bottom';
  mode: SelectionMode;
  ratioId: string;
  sceneFromSelection: boolean;
  onMode: (mode: SelectionMode) => void;
  onRatio: (ratioId: string) => void;
  onSceneFromView: () => void;
  onSceneFromSelection: (value: boolean) => void;
}) {
  const tx = useUiText();
  const horizontal = dock === 'top' || dock === 'bottom';
  const [ratiosOpen, setRatiosOpen] = useState(false);
  const currentRatio = selectionRatioFor(ratioId);
  const customMatch = CUSTOM_RATIO_RE.exec(ratioId);
  const [customW, setCustomW] = useState(customMatch?.[1] ?? '');
  const [customH, setCustomH] = useState(customMatch?.[2] ?? '');
  const customWidthValue = Number(customW.replace(',', '.'));
  const customHeightValue = Number(customH.replace(',', '.'));
  const customValid =
    customW.trim() !== '' &&
    customH.trim() !== '' &&
    Number.isFinite(customWidthValue) &&
    Number.isFinite(customHeightValue) &&
    customWidthValue > 0 &&
    customHeightValue > 0;
  const applyCustomRatio = () => {
    if (!customValid) return;
    setRatiosOpen(false);
    onRatio(`custom:${customWidthValue}:${customHeightValue}`);
  };
  return (
    <div
      className={`pen-flyout selection-flyout dock-${dock} ${
        horizontal ? 'horizontal' : 'vertical'
      }`}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="selection-modes">
        <button
          className={mode === 'lasso' ? 'on' : ''}
          title={tx('Lasso')}
          aria-label={tx('Lasso')}
          aria-pressed={mode === 'lasso'}
          onClick={() => {
            setRatiosOpen(false);
            onMode('lasso');
          }}
        >
          <Lasso />
        </button>
        <button
          className={mode === 'rect' ? 'on' : ''}
          title={tx('Rechteck')}
          aria-label={tx('Rechteck')}
          aria-pressed={mode === 'rect'}
          onClick={() => {
            setRatiosOpen(false);
            onMode('rect');
          }}
        >
          <Square />
        </button>
      </div>
      {mode === 'rect' && (
        <div className="selection-ratio-wrap">
          <button
            className={`selection-ratio-btn ${ratiosOpen ? 'on' : ''}`}
            title={tx('Seitenverhältnis')}
            aria-label={tx('Seitenverhältnis')}
            aria-expanded={ratiosOpen}
            onClick={() => setRatiosOpen((open) => !open)}
          >
            <span className="ratio-glyph" style={ratioGlyphStyle(currentRatio, 12)} />
            <span>{tx(currentRatio.label)}</span>
            <ChevronDown />
          </button>
          {ratiosOpen && (
            <div className="selection-menu" role="menu">
              {SELECTION_RATIOS.map((ratio) => (
                <button
                  key={ratio.id}
                  role="menuitemradio"
                  aria-checked={ratioId === ratio.id}
                  className={ratioId === ratio.id ? 'on' : ''}
                  onClick={() => {
                    setRatiosOpen(false);
                    onRatio(ratio.id);
                  }}
                >
                  <span className="ratio-glyph" style={ratioGlyphStyle(ratio, 13)} />
                  <span>{tx(ratio.label)}</span>
                  {ratioId === ratio.id && <Check className="ratio-check" />}
                </button>
              ))}
              <div className="selection-menu-sep" />
              <form
                className={`selection-custom${ratioId.startsWith('custom:') ? ' on' : ''}`}
                onSubmit={(event) => {
                  event.preventDefault();
                  applyCustomRatio();
                }}
              >
                <span className="selection-custom-label">{tx('Benutzerdefiniert')}</span>
                <div className="selection-custom-fields">
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    inputMode="decimal"
                    value={customW}
                    placeholder="W"
                    aria-label={tx('Breite')}
                    onChange={(event) => setCustomW(event.target.value)}
                  />
                  <span className="selection-custom-colon">:</span>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    inputMode="decimal"
                    value={customH}
                    placeholder="H"
                    aria-label={tx('Höhe')}
                    onChange={(event) => setCustomH(event.target.value)}
                  />
                  <button
                    type="submit"
                    className="selection-custom-apply"
                    disabled={!customValid}
                    title={tx('Anwenden')}
                    aria-label={tx('Anwenden')}
                  >
                    <Check size={11} />
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
      <div className="selection-scene-wrap">
        <button
          className="selection-ratio-btn selection-scene-btn"
          title={tx('Neue Szene aus der aktuellen Ansicht')}
          aria-label={tx('Neue Szene aus der aktuellen Ansicht')}
          onClick={onSceneFromView}
        >
          <Clapperboard />
        </button>
        <button
          className={`selection-ratio-btn selection-scene-toggle${
            sceneFromSelection ? ' on' : ''
          }`}
          title={tx('Szene aus Auswahl erstellen')}
          aria-label={tx('Szene aus Auswahl erstellen')}
          aria-pressed={sceneFromSelection}
          onClick={() => {
            const next = !sceneFromSelection;
            if (next && mode !== 'rect') onMode('rect');
            onSceneFromSelection(next);
          }}
        >
          <Clapperboard />
          <span>{tx('Szene')}</span>
        </button>
      </div>
    </div>
  );
}

/** Compact, text-free pen settings anchored to the pen button. */
function PenFlyout({
  style,
  dock,
  marker = false,
  onChange,
}: {
  style: CanvasStyle;
  dock: 'left' | 'right' | 'top' | 'bottom';
  /** The highlighter multiplies the stored base width by three. */
  marker?: boolean;
  onChange: (patch: Partial<CanvasStyle>) => void;
}) {
  const tx = useUiText();
  const horizontal = dock === 'top' || dock === 'bottom';
  const dragScroll = useBarDragScroll(horizontal ? 'x' : 'y');
  const [colorOpen, setColorOpen] = useState(false);
  const color = marker ? style.markerColor : style.penColor;
  const width = marker ? Math.round(style.markerSize * 3) : style.penSize;
  const widthMin = marker ? 3 : 1;
  const widthMax = marker ? 96 : 32;
  const opacity = marker ? style.markerAlpha : style.penAlpha;
  const setOpacity = (value: number) =>
    onChange(marker ? { markerAlpha: value } : { penAlpha: value });
  const setColor = (value: string) =>
    onChange(marker ? { markerColor: value } : { penColor: value });
  const [profiles, setProfiles] = useState<PenProfile[]>([]);

  useEffect(() => {
    let alive = true;
    void getPref<unknown>('canvasPenProfiles', []).then((value) => {
      if (!alive || !Array.isArray(value)) return;
      setProfiles(value.filter(isPenProfile).slice(-40));
    });
    return () => {
      alive = false;
    };
  }, []);

  const visibleProfiles = profiles.filter((profile) => profile.marker === marker);
  const storeProfiles = (next: PenProfile[]) => {
    setProfiles(next);
    void setPref('canvasPenProfiles', next);
  };
  const saveProfile = () => {
    const count = visibleProfiles.length + 1;
    const profile: PenProfile = {
      id: uid(),
      name: `${tx(marker ? 'Marker' : 'Stift')} ${count}`,
      marker,
      color,
      size: marker ? style.markerSize : style.penSize,
      alpha: opacity,
      lineStyle: style.lineStyle,
      tip: marker ? style.markerTip : undefined,
    };
    storeProfiles([...profiles, profile].slice(-40));
  };
  const applyProfile = (profile: PenProfile) => {
    onChange(
      marker
        ? {
            markerColor: profile.color,
            markerSize: profile.size,
            markerAlpha: profile.alpha,
            markerTip: profile.tip ?? 'round',
            lineStyle: profile.lineStyle,
            dashed: profile.lineStyle !== 'solid',
          }
        : {
            penColor: profile.color,
            penSize: profile.size,
            penAlpha: profile.alpha,
            lineStyle: profile.lineStyle,
            dashed: profile.lineStyle !== 'solid',
          },
    );
  };
  const updateProfile = (profile: PenProfile) => {
    storeProfiles(
      profiles.map((item) =>
        item.id === profile.id
          ? {
              ...item,
              color,
              size: marker ? style.markerSize : style.penSize,
              alpha: opacity,
              lineStyle: style.lineStyle,
              tip: marker ? style.markerTip : undefined,
            }
          : item,
      ),
    );
  };
  const renameProfile = (profile: PenProfile, name: string) => {
    storeProfiles(
      profiles.map((item) => (item.id === profile.id ? { ...item, name } : item)),
    );
  };
  const deleteProfile = (profile: PenProfile) => {
    storeProfiles(profiles.filter((item) => item.id !== profile.id));
  };
  const moveProfile = (from: string, to: string, after: boolean) => {
    if (from === to) return;
    const next = profiles.slice();
    const fromIndex = next.findIndex((profile) => profile.id === from);
    if (fromIndex < 0) return;
    const [moved] = next.splice(fromIndex, 1);
    const targetIndex = next.findIndex((profile) => profile.id === to);
    if (targetIndex < 0) return;
    next.splice(after ? targetIndex + 1 : targetIndex, 0, moved);
    storeProfiles(next);
  };
  return (
    <div
      className={`pen-flyout dock-${dock} ${horizontal ? 'horizontal' : 'vertical'}`}
      {...dragScroll}
      onPointerDown={(event) => {
        event.stopPropagation();
        dragScroll.onPointerDown(event);
      }}
    >
      <button
        className={`pen-swatch ${colorOpen ? 'on' : ''}`}
        style={{
          backgroundImage: `linear-gradient(0deg, color-mix(in srgb, ${color} ${Math.round(
            opacity * 100,
          )}%, transparent), color-mix(in srgb, ${color} ${Math.round(
            opacity * 100,
          )}%, transparent)), repeating-conic-gradient(#2a2a2a 0% 25%, #1c1c1c 0% 50%)`,
          backgroundSize: '100% 100%, 8px 8px',
        }}
        title={tx('Farbe')}
        aria-label={tx('Farbe')}
        onClick={() => setColorOpen((open) => !open)}
      />
      {colorOpen && (
        <div className="popover pen-color-panel" onPointerDown={(e) => e.stopPropagation()}>
          <ColorPanel
            value={color}
            onChange={setColor}
            alpha={opacity}
            onAlpha={setOpacity}
            swatches={marker ? HIGHLIGHTER_SWATCHES : undefined}
            swatchAlpha={marker ? 0.5 : undefined}
          />
        </div>
      )}
      <div className="pen-range">
        <input
          type="range"
          min={widthMin}
          max={widthMax}
          value={width}
          aria-label={tx('Stiftstärke')}
          style={{
            ['--pen-fill' as string]: `${((width - widthMin) / (widthMax - widthMin)) * 100}%`,
          }}
          onChange={(e) => {
            const next = Number(e.target.value);
            onChange(
              marker
                ? { markerSize: Math.max(1, Math.round(next / 3)) }
                : { penSize: next },
            );
          }}
        />
        <EditableVal
          value={width}
          min={widthMin}
          label={tx('Stiftstärke')}
          onChange={(next) =>
            onChange(
              marker
                ? { markerSize: Math.max(1, Math.round(next / 3)) }
                : { penSize: next },
            )
          }
        />
      </div>
      <div className="mini-seg pen-lines">
        {LINE_STYLES.map((option) => (
          <button
            key={option.value}
            className={style.lineStyle === option.value ? 'on' : ''}
            title={tx(option.label)}
            aria-label={tx(option.label)}
            onClick={() => onChange({ lineStyle: option.value, dashed: option.value !== 'solid' })}
          >
            <svg width="18" height="6" aria-hidden="true">
              <path
                d="M0 3h18"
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
      {marker && (
        <div className="mini-seg pen-tip" role="group" aria-label={tx('Markerspitze')}>
          <button
            className={style.markerTip === 'round' ? 'on' : ''}
            title={tx('Runde Spitze und Rundung')}
            aria-label={tx('Runde Spitze und Rundung')}
            onClick={() => onChange({ markerTip: 'round' })}
          >
            <svg width="18" height="8" aria-hidden="true">
              <path
                d="M3 4h12"
                stroke="currentColor"
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <button
            className={style.markerTip === 'rect' ? 'on' : ''}
            title={tx('Rechteckige Spitze und Ecken')}
            aria-label={tx('Rechteckige Spitze und Ecken')}
            onClick={() => onChange({ markerTip: 'rect' })}
          >
            <svg width="18" height="8" aria-hidden="true">
              <path
                d="M3 4h12"
                stroke="currentColor"
                strokeWidth="5"
                strokeLinecap="square"
                strokeLinejoin="miter"
              />
            </svg>
          </button>
        </div>
      )}
      <ProfileStrip
        addTitle={tx('Aktuelle Einstellung als Profil speichern')}
        profiles={visibleProfiles.map((profile) => ({
          id: profile.id,
          name: profile.name,
          color: profile.color,
        }))}
        onSave={saveProfile}
        onApply={(id) => {
          const profile = profiles.find((item) => item.id === id);
          if (profile) applyProfile(profile);
        }}
        onOverwrite={(id) => {
          const profile = profiles.find((item) => item.id === id);
          if (profile) updateProfile(profile);
        }}
        onRename={(id, name) => {
          const profile = profiles.find((item) => item.id === id);
          if (profile) renameProfile(profile, name);
        }}
        onDelete={(id) => {
          const profile = profiles.find((item) => item.id === id);
          if (profile) deleteProfile(profile);
        }}
        onMove={moveProfile}
      />
    </div>
  );
}

/** One saved style, shown as a dot and a name in a profile strip. */
type StripProfile = {
  id: string;
  name: string;
  color: string;
  /** Text profiles show their initial in the saved type style. */
  letter?: {
    glyph: string;
    fontFamily: string;
    bold: boolean;
    italic: boolean;
  };
};

/**
 * Add button, profile chips and the right-click menu shared by the pen,
 * vector, shape and text overlays. The menu opens at the chip it belongs to.
 */
function ProfileStrip({
  profiles,
  addTitle,
  onSave,
  onApply,
  onOverwrite,
  onRename,
  onDelete,
  onMove,
}: {
  profiles: StripProfile[];
  addTitle: string;
  onSave: () => void;
  onApply: (id: string) => void;
  onOverwrite: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onMove: (from: string, to: string, after: boolean) => void;
}) {
  const tx = useUiText();
  const stripRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ id: string; left: number; top: number } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [drop, setDrop] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);
  const cancelRename = useRef(false);
  const horizontal = true;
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
  return (
    <div
      className={`pen-profiles${menu ? ' has-menu' : ''}`}
      ref={stripRef}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        className="pen-profile-add"
        title={addTitle}
        aria-label={addTitle}
        onClick={onSave}
      >
        <Plus size={12} />
      </button>
      {profiles.map((profile) =>
        renaming?.id === profile.id ? (
          <input
            key={profile.id}
            className="pen-profile-rename"
            autoFocus
            value={renaming.value}
            aria-label={tx('Profilname')}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) =>
              setRenaming({ id: profile.id, value: event.target.value })
            }
            onBlur={() => {
              if (!cancelRename.current) {
                const name = renaming.value.trim();
                if (name) onRename(profile.id, name);
              }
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
          key={profile.id}
          className={`pen-profile-chip${dragging === profile.id ? ' is-dragging' : ''}${
            drop === profile.id ? ' drop-target' : ''
          }`}
          draggable
          title={`${profile.name} · ${tx('Ziehen zum Sortieren')} · ${tx(
            'Rechtsklick zum Bearbeiten',
          )}`}
          onClick={() => {
            onApply(profile.id);
            setMenu(null);
          }}
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', profile.id);
            setDragging(profile.id);
            setMenu(null);
          }}
          onDragOver={(event) => {
            if (!dragging || dragging === profile.id) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            setDrop(profile.id);
          }}
          onDragLeave={() => {
            setDrop((current) => (current === profile.id ? null : current));
          }}
          onDrop={(event) => {
            event.preventDefault();
            const from = event.dataTransfer.getData('text/plain') || dragging;
            if (!from) return;
            const rect = event.currentTarget.getBoundingClientRect();
            const after = horizontal
              ? event.clientX > rect.left + rect.width / 2
              : event.clientY > rect.top + rect.height / 2;
            onMove(from, profile.id, after);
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
            const rect = event.currentTarget.getBoundingClientRect();
            const host = stripRef.current?.getBoundingClientRect();
            if (!host) return;
            const zoom = uiScale();
            setMenu({
              id: profile.id,
              left: (rect.left - host.left) / zoom + (stripRef.current?.scrollLeft ?? 0),
              top:
                (rect.bottom - host.top) / zoom + (stripRef.current?.scrollTop ?? 0) + 4,
            });
          }}
        >
          {profile.letter ? (
            <span
              className="pen-profile-letter"
              style={{
                color: profile.color,
                fontFamily: fontStack(profile.letter.fontFamily),
                fontWeight: profile.letter.bold ? 700 : 400,
                fontStyle: profile.letter.italic ? 'italic' : 'normal',
              }}
            >
              {profile.letter.glyph}
            </span>
          ) : (
            <span
              className="pen-profile-dot"
              style={{ background: profile.color, opacity: 1 }}
            />
          )}
          <span className="pen-profile-name">{profile.name}</span>
        </button>
        ),
      )}
      {menu && (
        <div
          className="popover pen-profile-menu"
          style={{ left: menu.left, top: menu.top }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            className="menu-item"
            onClick={() => {
              onOverwrite(menu.id);
              setMenu(null);
            }}
          >
            <Save /> {tx('Overwrite')}
          </button>
          <button
            className="menu-item"
            onClick={() => {
              const profile = profiles.find((item) => item.id === menu.id);
              if (profile) setRenaming({ id: profile.id, value: profile.name });
              setMenu(null);
            }}
          >
            <Pencil /> {tx('Umbenennen')}
          </button>
          <button
            className="menu-item danger"
            onClick={() => {
              onDelete(menu.id);
              setMenu(null);
            }}
          >
            <Trash2 /> {tx('Löschen')}
          </button>
        </div>
      )}
    </div>
  );
}

/** Small sample of the line end, used by the arrowhead picker. */
function HeadPreview({ kind }: { kind: LineHeadKind }) {
  return (
    <svg
      className="head-preview"
      width="26"
      height="12"
      viewBox="0 0 26 12"
      aria-hidden="true"
    >
      <path d="M1 6h15" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      {kind === 'triangle' && <path d="M16 1.8 24 6l-8 4.2Z" fill="currentColor" />}
      {kind === 'chevron' && (
        <path
          d="m17 2.2 6 3.8-6 3.8"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {kind === 'round' && <circle cx="21" cy="6" r="3.2" fill="currentColor" />}
      {kind === 'edge' && (
        <path d="M21 2v8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      )}
    </svg>
  );
}

const LINE_HEAD_OPTIONS: { id: LineHeadKind; label: string }[] = [
  { id: 'none', label: 'Keine' },
  { id: 'triangle', label: 'Dreieck' },
  { id: 'chevron', label: 'Chevron' },
  { id: 'round', label: 'Rund' },
  { id: 'edge', label: 'Kante' },
];

/** Compact slider with the accent fill of the pen width control. */
function FlyoutRange({
  value,
  min,
  max,
  step,
  label,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  label: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="pen-range">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        style={{
          ['--pen-fill' as string]: `${((value - min) / Math.max(0.001, max - min)) * 100}%`,
        }}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <EditableVal value={value} min={min} label={label} onChange={onChange} />
    </div>
  );
}

/** The small number next to a slider; click it to type an exact value. */
function EditableVal({
  value,
  min,
  label,
  onChange,
}: {
  value: number;
  min: number;
  /** Slider top; a typed value may go above it. */
  label: string;
  onChange: (value: number) => void;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const next = Number(text.replace(',', '.'));
    if (!Number.isFinite(next)) {
      setText(String(value));
      return;
    }
    const clamped = Math.max(min, next);
    setText(String(clamped));
    onChange(clamped);
  };
  return (
    <input
      className="val mono val-input"
      type="text"
      inputMode="decimal"
      value={text}
      aria-label={label}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          commit();
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          setText(String(value));
          event.currentTarget.blur();
        }
      }}
    />
  );
}

/**
 * Settings for the vector, shape and text tools, floating next to the tool
 * button like the pen settings. Values apply to the next element.
 */
const TEXT_ALIGN: {
  id: 'left' | 'center' | 'right' | 'justify';
  label: string;
  icon: ReactNode;
}[] = [
  { id: 'left', label: 'Linksbündig', icon: <AlignLeft /> },
  { id: 'center', label: 'Zentriert', icon: <AlignCenter /> },
  { id: 'right', label: 'Rechtsbündig', icon: <AlignRight /> },
  { id: 'justify', label: 'Blocksatz', icon: <AlignJustify /> },
];

/** Menu behind the chevron: vertical position and letter case. */
const TEXT_MORE: {
  id: 'super' | 'sub' | 'upper' | 'lower';
  label: string;
  icon: ReactNode;
  run: (
    style: CanvasStyle,
    onChange: (patch: Partial<CanvasStyle>) => void,
    onCase?: (kind: 'lower' | 'upper') => void,
  ) => void;
}[] = [
  {
    id: 'super',
    label: 'Hochgestellt',
    icon: <Superscript />,
    run: (style, onChange) =>
      onChange({ textScript: style.textScript === 'super' ? 'none' : 'super' }),
  },
  {
    id: 'sub',
    label: 'Tiefgestellt',
    icon: <Subscript />,
    run: (style, onChange) =>
      onChange({ textScript: style.textScript === 'sub' ? 'none' : 'sub' }),
  },
  { id: 'upper', label: 'Großbuchstaben', icon: <CaseUpper />, run: (_s, _c, onCase) => onCase?.('upper') },
  { id: 'lower', label: 'Kleinbuchstaben', icon: <CaseLower />, run: (_s, _c, onCase) => onCase?.('lower') },
];

const TEXT_MARKS: {
  id: string;
  label: string;
  glyph: ReactNode;
  className: string;
  on: (style: CanvasStyle) => boolean;
  patch: (value: boolean) => Partial<CanvasStyle>;
}[] = [
  {
    id: 'bold',
    label: 'Fett',
    glyph: <Bold />,
    className: 'is-bold',
    on: (style) => style.textBold,
    patch: (value) => ({ textBold: value }),
  },
  {
    id: 'italic',
    label: 'Kursiv',
    glyph: <Italic />,
    className: 'is-italic',
    on: (style) => style.textItalic,
    patch: (value) => ({ textItalic: value }),
  },
  {
    id: 'underline',
    label: 'Unterstrichen',
    glyph: <Underline />,
    className: 'is-underline',
    on: (style) => style.textUnderline,
    patch: (value) => ({ textUnderline: value }),
  },
  {
    id: 'strike',
    label: 'Durchgestrichen',
    glyph: <Strikethrough />,
    className: 'is-strike',
    on: (style) => style.textStrike,
    patch: (value) => ({ textStrike: value }),
  },
];

const TEXT_LISTS: { id: 'bullet' | 'ordered' | 'check'; label: string; icon: ReactNode }[] = [
  { id: 'bullet', label: 'Aufzählung', icon: <List /> },
  { id: 'ordered', label: 'Nummerierte Liste', icon: <ListOrdered /> },
  { id: 'check', label: 'Checkliste', icon: <ListChecks /> },
];

/** Style keys a profile stores for each object tool. */
const OBJECT_PROFILE_KEYS: Record<'vector' | 'shape' | 'text', (keyof CanvasStyle)[]> = {
  vector: [
    'penColor',
    'vectorAlpha',
    'strokeWidth',
    'lineStyle',
    'arrowStart',
    'arrowEnd',
    'headKind',
    'fill',
    'vectorShadowColor',
    'vectorShadowAlpha',
    'vectorShadowRadius',
  ],
  shape: [
    'shape',
    'fill',
    'fillAlpha',
    'stroke',
    'strokeAlpha',
    'strokeWidth',
    'lineStyle',
    'shapeShadowColor',
    'shapeShadowAlpha',
    'shapeShadowRadius',
  ],
  text: [
    'fontFamily',
    'fontSize',
    'textBold',
    'textItalic',
    'textUnderline',
    'textStrike',
    'textColor',
    'textColorAlpha',
    'textAlign',
    'textLineHeight',
    'textHighlight',
    'textHighlightAlpha',
    'textBackground',
    'textBackgroundAlpha',
    'textStroke',
    'textStrokeAlpha',
    'textBorderWidth',
    'textLineStyle',
    'textPaddingX',
    'textPaddingY',
    'textRadius',
    'textShadowColor',
    'textShadowAlpha',
    'textShadowRadius',
  ],
};

interface ObjectProfile {
  id: string;
  name: string;
  kind: 'vector' | 'shape' | 'text';
  patch: Partial<CanvasStyle>;
  /** Dot colour on the chip. */
  color: string;
}

const isObjectProfile = (value: unknown): value is ObjectProfile => {
  if (!value || typeof value !== 'object') return false;
  const profile = value as Partial<ObjectProfile>;
  return (
    typeof profile.id === 'string' &&
    typeof profile.name === 'string' &&
    (profile.kind === 'vector' || profile.kind === 'shape' || profile.kind === 'text') &&
    typeof profile.color === 'string' &&
    !!profile.patch &&
    typeof profile.patch === 'object'
  );
};

/** Saved styles for the vector, shape and text overlays. */
function ObjectProfiles({
  kind,
  style,
  onChange,
}: {
  kind: 'vector' | 'shape' | 'text';
  style: CanvasStyle;
  onChange: (patch: Partial<CanvasStyle>) => void;
}) {
  const tx = useUiText();
  const [profiles, setProfiles] = useState<ObjectProfile[]>([]);
  useEffect(() => {
    let alive = true;
    void getPref<unknown>('canvasObjectProfiles', []).then((value) => {
      if (!alive || !Array.isArray(value)) return;
      setProfiles(value.filter(isObjectProfile).slice(-60));
    });
    return () => {
      alive = false;
    };
  }, []);
  const store = (next: ObjectProfile[]) => {
    setProfiles(next);
    void setPref('canvasObjectProfiles', next);
  };
  const visible = profiles.filter((profile) => profile.kind === kind);
  const patchOf = (source: CanvasStyle): Partial<CanvasStyle> => {
    const patch: Partial<CanvasStyle> = {};
    for (const key of OBJECT_PROFILE_KEYS[kind]) {
      (patch as Record<string, unknown>)[key] = source[key];
    }
    return patch;
  };
  const colorOf = (patch: Partial<CanvasStyle>) =>
    patch.fill && patch.fill !== 'transparent'
      ? patch.fill
      : patch.penColor ?? patch.textColor ?? patch.stroke ?? '#888888';
  const saveProfile = () => {
    const patch = patchOf(style);
    const profile: ObjectProfile = {
      id: uid(),
      name: `${tx('Profil')} ${visible.length + 1}`,
      kind,
      patch,
      color: colorOf(patch),
    };
    store([...profiles, profile].slice(-60));
  };
  const overwriteProfile = (id: string) => {
    const patch = patchOf(style);
    store(
      profiles.map((profile) =>
        profile.id === id ? { ...profile, patch, color: colorOf(patch) } : profile,
      ),
    );
  };
  const renameProfile = (id: string, name: string) => {
    store(profiles.map((item) => (item.id === id ? { ...item, name } : item)));
  };
  const moveProfile = (from: string, to: string, after: boolean) => {
    if (from === to) return;
    const next = profiles.slice();
    const fromIndex = next.findIndex((profile) => profile.id === from);
    if (fromIndex < 0) return;
    const [moved] = next.splice(fromIndex, 1);
    const targetIndex = next.findIndex((profile) => profile.id === to);
    if (targetIndex < 0) return;
    next.splice(after ? targetIndex + 1 : targetIndex, 0, moved);
    store(next);
  };
  return (
    <ProfileStrip
      addTitle={tx('Aktuelle Einstellung als Profil speichern')}
      profiles={visible.map((profile) => ({
        id: profile.id,
        name: profile.name,
        color:
          kind === 'text'
            ? profile.patch.textColor ?? profile.color
            : profile.color,
        letter:
          kind === 'text'
            ? {
                glyph: (profile.name.trim()[0] ?? '?').toUpperCase(),
                fontFamily: profile.patch.fontFamily ?? style.fontFamily,
                bold: !!profile.patch.textBold,
                italic: !!profile.patch.textItalic,
              }
            : undefined,
      }))}
      onSave={saveProfile}
      onApply={(id) => {
        const profile = profiles.find((item) => item.id === id);
        if (profile) onChange(profile.patch);
      }}
      onOverwrite={overwriteProfile}
      onRename={renameProfile}
      onDelete={(id) => store(profiles.filter((profile) => profile.id !== id))}
      onMove={moveProfile}
    />
  );
}

function ObjectFlyout({
  kind,
  style,
  dock,
  onChange,
  onList,
  onCase,
  onIndent,
}: {
  kind: 'vector' | 'shape' | 'text';
  style: CanvasStyle;
  dock: 'left' | 'right' | 'top' | 'bottom';
  onChange: (patch: Partial<CanvasStyle>) => void;
  /** Adds or removes list markers on the selected text. */
  onList?: (kind: 'bullet' | 'ordered' | 'check') => void;
  /** Rewrites the selected text in lower or upper case. */
  onCase?: (kind: 'lower' | 'upper') => void;
  /** Adds or removes two spaces at the start of each line. */
  onIndent?: (direction: 'in' | 'out') => void;
}) {
  const tx = useUiText();
  /* One popup at a time: a colour panel, a menu or the font preview. */
  const [popup, setPopup] = useState<string | null>(null);
  const togglePopup = (id: string) => setPopup((current) => (current === id ? null : id));
  const more = popup === 'more';
  const alignOpen = popup === 'align';
  const listsOpen = popup === 'lists';
  const headOpen = popup === 'head';
  /* A click outside the open popup, or Escape, closes it. */
  useEffect(() => {
    if (!popup) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      const owner = target?.closest?.('[data-popup]')?.getAttribute('data-popup') ?? null;
      if (owner !== popup) setPopup(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPopup(null);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [popup]);
  const horizontal = dock === 'top' || dock === 'bottom';
  const shapeOpen = popup === 'shape';
  const moreShapesOpen = popup === 'more-shapes';
  const hasMoreShapeSelected = MORE_SHAPE_OPTIONS.some((option) => option.id === style.shape);
  return (
    <div
      className={`pen-flyout object-flyout dock-${dock} is-${kind} ${
        horizontal ? 'horizontal' : 'vertical'
      }`}
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => {
        /* Keep the text caret and its selection while the text overlay is used. */
        if (kind === 'text' && (event.target as Element).closest('button')) event.preventDefault();
      }}
    >
      {kind === 'shape' && (
        <div className="object-shapes">
          {SHAPE_OPTIONS.map((option) => (
            <button
              key={option.id}
              className={style.shape === option.id ? 'on' : ''}
              title={tx(option.label)}
              aria-label={tx(option.label)}
              onClick={() => onChange({ shape: option.id })}
            >
              <svg viewBox="0 0 20 20">
                <path d={option.path} fill="none" stroke="currentColor" strokeWidth="1.3" />
              </svg>
            </button>
          ))}
          <div className="object-more-wrap shape-more-wrap" data-popup="more-shapes">
            <button
              className={moreShapesOpen || hasMoreShapeSelected ? 'on' : ''}
              title={tx('Weitere Formen')}
              aria-label={tx('Weitere Formen')}
              aria-expanded={moreShapesOpen}
              onClick={() => togglePopup('more-shapes')}
            >
              <Shapes />
              <ChevronDown className="shape-more-chevron" />
            </button>
            {moreShapesOpen && (
              <div className="shape-more-menu">
                {MORE_SHAPE_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    className={style.shape === option.id ? 'on' : ''}
                    title={tx(option.label)}
                    aria-label={tx(option.label)}
                    onClick={() => {
                      onChange({ shape: option.id });
                      setPopup(null);
                    }}
                  >
                    <svg viewBox="-1 -1 20 20">
                      <path d={option.path} fill="none" stroke="currentColor" strokeWidth="1.3" />
                    </svg>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      {/* Text colours live in the text block, right after the marks. */}
      {kind !== 'text' && (
        <div className="object-swatches">
          {kind === 'vector' && (
            <FlyoutSwatch
              value={style.penColor}
              onChange={(v) => onChange({ penColor: v })}
              showVariables
              alpha={style.vectorAlpha ?? 1}
              onAlpha={(v) => onChange({ vectorAlpha: v })}
              title={tx('Farbe')}
              popup="pen-color"
              open={popup === 'pen-color'}
              onToggle={() => togglePopup('pen-color')}
            />
          )}
          {kind === 'shape' && (
            <>
              <FlyoutSwatch
                value={style.fill}
                allowTransparent
                showVariables
                alpha={style.fillAlpha ?? 1}
                onAlpha={(v) => onChange({ fillAlpha: v })}
                onChange={(v) => onChange({ fill: v })}
                title={tx('Füllung')}
                popup="fill"
                open={popup === 'fill'}
                onToggle={() => togglePopup('fill')}
              />
              <FlyoutSwatch
                value={style.stroke}
                ring
                allowTransparent
                showVariables
                center={style.fill}
                centerAlpha={style.fillAlpha ?? 1}
                alpha={style.strokeAlpha ?? 1}
                onAlpha={(v) => onChange({ strokeAlpha: v })}
                onChange={(v) => onChange({ stroke: v })}
                title={tx('Kontur')}
                popup="stroke"
                open={popup === 'stroke'}
                onToggle={() => togglePopup('stroke')}
              />
            </>
          )}
        </div>
      )}
      {/* Border width sits right next to the border colour chip. */}
      {kind !== 'text' && (
        <FlyoutRange
          label={tx('Stärke')}
          min={0}
          max={10}
          step={0.5}
          value={style.strokeWidth}
          onChange={(value) => onChange({ strokeWidth: value })}
        />
      )}
      {kind === 'shape' && (
        <div className="object-shadow">
          <FlyoutSwatch
            value={style.shapeShadowColor}
            allowTransparent
            showVariables
            icon={<Sun />}
            alpha={style.shapeShadowAlpha}
            onAlpha={(v) => onChange({ shapeShadowAlpha: v })}
            swatchAlpha={0.5}
            onChange={(v) => onChange({ shapeShadowColor: v })}
            title={tx('Schattenfarbe')}
          />
          <label className="object-line" title={tx('Schattenradius')}>
            <Sun aria-hidden="true" />
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              aria-label={tx('Schattenradius')}
              value={Math.round(style.shapeShadowRadius)}
              onChange={(event) => {
                const next = Number(event.target.value);
                if (!Number.isFinite(next)) return;
                onChange({ shapeShadowRadius: Math.max(0, next) });
              }}
            />
          </label>
        </div>
      )}
      {kind === 'text' && (
        <>
          {/* Same font menu as the text app. */}
          <FontMenu
            value={normalizeFont(style.fontFamily)}
            onPick={(family) => onChange({ fontFamily: family })}
            trigger={() => (
              <button
                className="object-font-btn"
                title={tx('Schriftart')}
                style={{ fontFamily: fontStack(style.fontFamily) }}
              >
                {normalizeFont(style.fontFamily)}
              </button>
            )}
          />
          <label className="object-line" title={tx('Größe')}>
            <Type aria-hidden="true" />
            <input
              type="number"
              min={10}
              step={1}
              aria-label={tx('Größe')}
              value={Math.round(style.fontSize)}
              onChange={(event) => {
                const next = Number(event.target.value);
                if (!Number.isFinite(next)) return;
                onChange({ fontSize: Math.max(10, next) });
              }}
            />
          </label>
          <div className="object-marks">
            {TEXT_MARKS.map((option) => (
              <button
                key={option.id}
                className={`${option.className}${option.on(style) ? ' on' : ''}`}
                title={tx(option.label)}
                aria-label={tx(option.label)}
                onClick={() => onChange(option.patch(!option.on(style)))}
              >
                {option.glyph}
              </button>
            ))}
          </div>
          {/* The two colours sit right after the marks. */}
          <div className="object-swatches">
            <FlyoutSwatch
              value={style.textColor}
              onChange={(v) => onChange({ textColor: v })}
              title={tx('Farbe')}
              showVariables
              alpha={style.textColorAlpha}
              onAlpha={(v) => onChange({ textColorAlpha: v })}
              popup="text-color"
              open={popup === 'text-color'}
              onToggle={() => togglePopup('text-color')}
            />
            <FlyoutSwatch
              value={style.textHighlight}
              allowTransparent
              onChange={(v) => onChange({ textHighlight: v })}
              title={tx('Markierung')}
              showVariables
              alpha={style.textHighlightAlpha}
              onAlpha={(v) => onChange({ textHighlightAlpha: v })}
              swatches={HIGHLIGHTER_SWATCHES}
              swatchAlpha={0.5}
              popup="highlight"
              open={popup === 'highlight'}
              onToggle={() => togglePopup('highlight')}
            />
          </div>
          <div className="object-more-wrap" data-popup="more">
            <button
              className={`object-more${more ? ' on' : ''}`}
              title={tx('Weitere Textformate')}
              aria-label={tx('Weitere Textformate')}
              aria-expanded={more}
              onClick={() => togglePopup('more')}
            >
              <ChevronDown />
            </button>
            {more && (
              <div className="object-menu">
                {TEXT_MORE.map((option) => (
                  <button
                    key={option.id}
                    className={
                      option.id === 'upper' || option.id === 'lower'
                        ? ''
                        : style.textScript === option.id
                          ? 'on'
                          : ''
                    }
                    onClick={() => {
                      option.run(style, onChange, onCase);
                      setPopup(null);
                    }}
                  >
                    {option.icon}
                    <span>{tx(option.label)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="object-more-wrap" data-popup="align">
            <button
              className={`object-groups${alignOpen ? ' on' : ''}`}
              title={tx('Ausrichtung')}
              aria-label={tx('Ausrichtung')}
              aria-expanded={alignOpen}
              onClick={() => togglePopup('align')}
            >
              <AlignLeft />
            </button>
            {alignOpen && (
              <div className="object-menu">
                {TEXT_ALIGN.map((option) => (
                  <button
                    key={option.id}
                    className={style.textAlign === option.id ? 'on' : ''}
                    onClick={() => {
                      onChange({ textAlign: option.id });
                      setPopup(null);
                    }}
                  >
                    {option.icon}
                    <span>{tx(option.label)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="object-more-wrap" data-popup="lists">
            <button
              className={`object-groups${listsOpen ? ' on' : ''}`}
              title={tx('Listen')}
              aria-label={tx('Listen')}
              aria-expanded={listsOpen}
              onClick={() => togglePopup('lists')}
            >
              <List />
            </button>
            {listsOpen && (
              <div className="object-menu">
                {TEXT_LISTS.map((option) => (
                  <button
                    key={option.id}
                    onClick={() => {
                      onList?.(option.id);
                      setPopup(null);
                    }}
                  >
                    {option.icon}
                    <span>{tx(option.label)}</span>
                  </button>
                ))}
                {/* Indent moves the whole line, not just its marker. */}
                <button
                  onClick={() => {
                    onIndent?.('out');
                    setPopup(null);
                  }}
                >
                  <IndentDecrease />
                  <span>{tx('Einzug verkleinern')}</span>
                </button>
                <button
                  onClick={() => {
                    onIndent?.('in');
                    setPopup(null);
                  }}
                >
                  <IndentIncrease />
                  <span>{tx('Einzug vergrößern')}</span>
                </button>
              </div>
            )}
          </div>
          <label className="object-line" title={tx('Zeilenhöhe')}>
            <MoveVertical aria-hidden="true" />
            <input
              type="number"
              min={0.8}
              max={3}
              step={0.02}
              aria-label={tx('Zeilenhöhe')}
              value={Math.round(style.textLineHeight * 100) / 100}
              onChange={(event) => {
                const next = Number(event.target.value);
                if (!Number.isFinite(next)) return;
                onChange({ textLineHeight: Math.min(3, Math.max(0.8, next)) });
              }}
            />
          </label>
          <div className="object-more-wrap" data-popup="shape">
            <button
              className={`object-groups object-shape-toggle${shapeOpen ? ' on' : ''}`}
              title={tx('Form')}
              aria-label={tx('Form')}
              aria-expanded={shapeOpen}
              onClick={() => togglePopup('shape')}
            >
              <Square />
              <ChevronDown />
            </button>
            {shapeOpen && (
              <div className="object-menu text-shape-menu">
                <div className="text-shape-colors">
                  <FlyoutSwatch
                    value={style.textBackground}
                    allowTransparent
                    showVariables
                    alpha={style.textBackgroundAlpha}
                    onAlpha={(v) => onChange({ textBackgroundAlpha: v })}
                    onChange={(v) => onChange({ textBackground: v })}
                    title={tx('Hintergrund')}
                  />
                  <FlyoutSwatch
                    value={style.textStroke}
                    ring
                    allowTransparent
                    showVariables
                    center={style.textBackground}
                    centerAlpha={style.textBackgroundAlpha}
                    alpha={style.textStrokeAlpha}
                    onAlpha={(v) => onChange({ textStrokeAlpha: v })}
                    onChange={(v) => onChange({ textStroke: v })}
                    title={tx('Rahmen')}
                  />
                  <div className="mini-seg text-shape-lines">
                    {LINE_STYLES.map((option) => (
                      <button
                        key={option.value}
                        className={style.textLineStyle === option.value ? 'on' : ''}
                        title={tx(option.label)}
                        aria-label={tx(option.label)}
                        onClick={() =>
                          onChange({
                            textLineStyle:
                              style.textLineStyle === option.value ? 'none' : option.value,
                          })
                        }
                      >
                        <svg width="16" height="6" aria-hidden="true">
                          <path
                            d="M0 3h16"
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
                <div className="text-shape-fields">
                  <label className="object-line" title={tx('Innenabstand')}>
                    <MoveHorizontal aria-hidden="true" />
                    <input
                      type="number"
                      min={0}
                      max={80}
                      step={1}
                      aria-label={`${tx('Innenabstand')} X`}
                      value={Math.round(style.textPaddingX)}
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        if (!Number.isFinite(next)) return;
                        onChange({ textPaddingX: Math.max(0, next) });
                      }}
                    />
                  </label>
                  <label className="object-line" title={tx('Innenabstand')}>
                    <MoveVertical aria-hidden="true" />
                    <input
                      type="number"
                      min={0}
                      max={80}
                      step={1}
                      aria-label={`${tx('Innenabstand')} Y`}
                      value={Math.round(style.textPaddingY)}
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        if (!Number.isFinite(next)) return;
                        onChange({ textPaddingY: Math.max(0, next) });
                      }}
                    />
                  </label>
                </div>
                <div className="text-shape-colors text-shape-shadow">
                  <FlyoutSwatch
                    value={style.textShadowColor}
                    allowTransparent
                    showVariables
                    icon={<Sun />}
                    alpha={style.textShadowAlpha}
                    onAlpha={(v) => onChange({ textShadowAlpha: v })}
                    swatchAlpha={0.5}
                    onChange={(v) => onChange({ textShadowColor: v })}
                    title={tx('Schattenfarbe')}
                  />
                  <div className="text-shape-fields">
                    <label className="object-line" title={tx('Schattenradius')}>
                      <Sun aria-hidden="true" />
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        aria-label={tx('Schattenradius')}
                        value={Math.round(style.textShadowRadius)}
                        onChange={(event) => {
                          const next = Number(event.target.value);
                          if (!Number.isFinite(next)) return;
                          onChange({ textShadowRadius: Math.max(0, next) });
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}
      {kind === 'vector' && (
        <>
          <div className="mini-seg object-arrows">
            <button
              className={style.arrowStart ? 'on' : ''}
              title={tx('Pfeil am Start')}
              aria-label={tx('Pfeil am Start')}
              onClick={() => onChange({ arrowStart: !style.arrowStart })}
            >
              ←
            </button>
            <button
              className={style.arrowEnd ? 'on' : ''}
              title={tx('Pfeil am Ende')}
              aria-label={tx('Pfeil am Ende')}
              onClick={() => onChange({ arrowEnd: !style.arrowEnd })}
            >
              →
            </button>
          </div>
          <div className="object-more-wrap" data-popup="head">
            <button
              className={`object-groups object-head-btn${headOpen ? ' on' : ''}`}
              title={tx('Pfeilspitze')}
              aria-label={tx('Pfeilspitze')}
              aria-expanded={headOpen}
              onClick={() => togglePopup('head')}
            >
              <HeadPreview kind={style.headKind} />
            </button>
            {headOpen && (
              <div className="object-menu">
                {LINE_HEAD_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    className={style.headKind === option.id ? 'on' : ''}
                    onClick={() => {
                      onChange({ headKind: option.id });
                      setPopup(null);
                    }}
                  >
                    <HeadPreview kind={option.id} />
                    <span>{tx(option.label)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}
      {kind !== 'text' && (
        <div className="mini-seg pen-lines">
          {LINE_STYLES.map((option) => (
            <button
              key={option.value}
              className={style.lineStyle === option.value ? 'on' : ''}
              title={tx(option.label)}
              aria-label={tx(option.label)}
              onClick={() =>
                onChange({
                  lineStyle:
                    kind === 'shape' && style.lineStyle === option.value
                      ? 'none'
                      : option.value,
                })
              }
            >
              <svg width="18" height="6" aria-hidden="true">
                <path
                  d="M0 3h18"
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
      )}
      {kind === 'vector' && (
        <div className="object-more-wrap" data-popup="shape">
          <button
            className={`object-groups object-shape-toggle${shapeOpen ? ' on' : ''}`}
            title={tx('Form')}
            aria-label={tx('Form')}
            aria-expanded={shapeOpen}
            onClick={() => togglePopup('shape')}
          >
            <Square />
            <ChevronDown />
          </button>
          {shapeOpen && (
            <div className="object-menu text-shape-menu vector-shape-menu">
              <div className="text-shape-colors">
                <FlyoutSwatch
                  value={style.fill}
                  allowTransparent
                  showVariables
                  icon={<Square />}
                  onChange={(v) => onChange({ fill: v })}
                  title={tx('Formfarbe')}
                />
                <FlyoutSwatch
                  value={style.vectorShadowColor}
                  allowTransparent
                  showVariables
                  icon={<Sun />}
                  alpha={style.vectorShadowAlpha}
                  onAlpha={(v) => onChange({ vectorShadowAlpha: v })}
                  swatchAlpha={0.5}
                  onChange={(v) => onChange({ vectorShadowColor: v })}
                  title={tx('Schattenfarbe')}
                />
                <div className="text-shape-fields">
                  <label className="object-line" title={tx('Schattenradius')}>
                    <Sun aria-hidden="true" />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      aria-label={tx('Schattenradius')}
                      value={Math.round(style.vectorShadowRadius)}
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        if (!Number.isFinite(next)) return;
                        onChange({ vectorShadowRadius: Math.max(0, next) });
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      <ObjectProfiles kind={kind} style={style} onChange={onChange} />
    </div>
  );
}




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
  if (!gridSnapEnabled) {
    return { x: Math.round(box.x), y: Math.round(box.y), guide: null as SnapGuide | null };
  }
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
  if (!gridSnapEnabled) return { value: Math.round(value), guide: null as SnapGuide | null };
  const target = snapAxis(value, 0, scenes, axis, SNAP_PX / Math.max(0.01, zoom));
  if (target) return { value: target.at, guide: snapGuideFor(target, axis) };
  return {
    value: Math.round(value / CANVAS_GRID) * CANVAS_GRID,
    guide: null as SnapGuide | null,
  };
};

type NodeSnapTarget = { x: number; y: number; scene?: boolean };

/** Scene centers win over element nodes: a closer node never replaces them. */
const preferSnapTarget = (
  current: { scene: boolean; distance: number } | null,
  candidate: { scene: boolean; distance: number },
): boolean => {
  if (!current) return true;
  if (candidate.scene !== current.scene) return candidate.scene;
  return candidate.distance < current.distance;
};

/** World positions of every snap node: line ends, path nodes, points, the
 *  eight connection nodes of other elements and the centers of scenes. */
const nodeSnapTargets = (
  elements: DocElement[],
  exclude?: Set<string>,
  excludeElementIds?: Set<string>,
  scenes?: CanvasScene[],
): NodeSnapTarget[] => {
  const targets: NodeSnapTarget[] = [];
  const push = (key: string, x: number, y: number, scene = false) => {
    if (exclude?.has(key)) return;
    targets.push(scene ? { x, y, scene: true } : { x, y });
  };
  for (const el of elements) {
    if (excludeElementIds?.has(el.id)) continue;
    if (el.type === 'line') {
      if (el.vectorPoint) {
        push(`${el.id}:p`, el.x, el.y);
        continue;
      }
      push(`${el.id}:s`, el.x, el.y);
      push(`${el.id}:e`, el.x + el.w, el.y + el.h);
      (el.nodes ?? []).forEach(([nx, ny], index) =>
        push(`${el.id}:n${index}`, el.x + nx, el.y + ny),
      );
      continue;
    }
    /* Connectors and ink strokes have no connection nodes. */
    if (el.type === 'stroke') continue;
    const bounds = elementBounds(el);
    for (const anchor of ANCHOR_IDS) {
      const point = anchorPoint(bounds, anchor);
      push(`${el.id}:a${anchor}`, point.x, point.y);
    }
  }
  for (const scene of scenes ?? []) {
    push(`scene:${scene.id}`, scene.x + scene.w / 2, scene.y + scene.h / 2, true);
  }
  return targets;
};

/** Snap a node to the x/y axes of other nodes and show those axes as guides. */
const snapNodePoint = (
  point: Point,
  targets: NodeSnapTarget[],
  zoom: number,
): { point: Point; guide: SnapGuide | null } => {
  if (!nodeSnapEnabled) return { point, guide: null };
  const settings = getSettings();
  const scale = Math.max(0.01, zoom);
  const thresholdX = settings.snapRadiusX / scale;
  const thresholdY = settings.snapRadiusY / scale;
  const reach =
    settings.snapCandidateRadius === INFINITE_SNAP_CANDIDATE_RADIUS
      ? Infinity
      : settings.snapCandidateRadius / scale;
  let nearX: { at: number; from: number; distance: number; scene: boolean } | null = null;
  let nearY: { at: number; from: number; distance: number; scene: boolean } | null = null;
  for (const target of targets) {
    const scene = target.scene === true;
    const dx = target.x - point.x;
    const dy = target.y - point.y;
    if (Math.hypot(dx, dy) > reach) continue;
    if (Math.abs(dx) <= thresholdX && preferSnapTarget(nearX, { scene, distance: Math.abs(dx) })) {
      nearX = { at: target.x, from: target.y, distance: Math.abs(dx), scene };
    }
    if (Math.abs(dy) <= thresholdY && preferSnapTarget(nearY, { scene, distance: Math.abs(dy) })) {
      nearY = { at: target.y, from: target.x, distance: Math.abs(dy), scene };
    }
  }
  const x = nearX ? nearX.at : point.x;
  const y = nearY ? nearY.at : point.y;
  const pad = 18;
  const guide: SnapGuide = {};
  if (nearX) {
    guide.x = {
      at: nearX.at,
      from: Math.min(nearX.from, y) - pad,
      to: Math.max(nearX.from, y) + pad,
    };
  }
  if (nearY) {
    guide.y = {
      at: nearY.at,
      from: Math.min(nearY.from, x) - pad,
      to: Math.max(nearY.from, x) + pad,
    };
  }
  return { point: { x, y }, guide: guide.x || guide.y ? guide : null };
};

/** Snap the connection nodes of moving boxes to the x/y axes of other nodes. */
const snapBoxesToNodes = (
  boxes: Rect[],
  targets: NodeSnapTarget[],
  zoom: number,
): { dx: number; dy: number; guide: SnapGuide | null } => {
  if (!nodeSnapEnabled) return { dx: 0, dy: 0, guide: null };
  const settings = getSettings();
  const scale = Math.max(0.01, zoom);
  const thresholdX = settings.snapRadiusX / scale;
  const thresholdY = settings.snapRadiusY / scale;
  const reach =
    settings.snapCandidateRadius === INFINITE_SNAP_CANDIDATE_RADIUS
      ? Infinity
      : settings.snapCandidateRadius / scale;
  let bestX: {
    delta: number;
    at: number;
    from: number;
    nodeCross: number;
    distance: number;
    scene: boolean;
  } | null = null;
  let bestY: {
    delta: number;
    at: number;
    from: number;
    nodeCross: number;
    distance: number;
    scene: boolean;
  } | null = null;
  for (const box of boxes) {
    for (const anchor of ANCHOR_IDS) {
      const node = anchorPoint(box, anchor);
      for (const target of targets) {
        const scene = target.scene === true;
        const dx = target.x - node.x;
        const dyRaw = target.y - node.y;
        if (Math.hypot(dx, dyRaw) > reach) continue;
        const distanceX = Math.abs(dx);
        if (distanceX <= thresholdX && preferSnapTarget(bestX, { scene, distance: distanceX })) {
          bestX = {
            delta: dx,
            at: target.x,
            from: target.y,
            nodeCross: node.y,
            distance: distanceX,
            scene,
          };
        }
        const dy = target.y - node.y;
        const distanceY = Math.abs(dy);
        if (distanceY <= thresholdY && preferSnapTarget(bestY, { scene, distance: distanceY })) {
          bestY = {
            delta: dy,
            at: target.y,
            from: target.x,
            nodeCross: node.x,
            distance: distanceY,
            scene,
          };
        }
      }
    }
  }
  const pad = 18;
  const guide: SnapGuide = {};
  if (bestX) {
    guide.x = {
      at: bestX.at,
      from: Math.min(bestX.from, bestX.nodeCross) - pad,
      to: Math.max(bestX.from, bestX.nodeCross) + pad,
    };
  }
  if (bestY) {
    guide.y = {
      at: bestY.at,
      from: Math.min(bestY.from, bestY.nodeCross) - pad,
      to: Math.max(bestY.from, bestY.nodeCross) + pad,
    };
  }
  return {
    dx: bestX?.delta ?? 0,
    dy: bestY?.delta ?? 0,
    guide: guide.x || guide.y ? guide : null,
  };
};

/** Snap one edge value to the x/y axes of nearby nodes, with a guide. */
const snapNodeAxis = (
  value: number,
  axis: 'x' | 'y',
  targets: NodeSnapTarget[],
  zoom: number,
  cross: number,
): { value: number; guide: SnapGuide } | null => {
  if (!nodeSnapEnabled) return null;
  const settings = getSettings();
  const scale = Math.max(0.01, zoom);
  const threshold = (axis === 'x' ? settings.snapRadiusX : settings.snapRadiusY) / scale;
  const reach =
    settings.snapCandidateRadius === INFINITE_SNAP_CANDIDATE_RADIUS
      ? Infinity
      : settings.snapCandidateRadius / scale;
  let best: { at: number; from: number; distance: number; scene: boolean } | null = null;
  for (const target of targets) {
    const scene = target.scene === true;
    const at = axis === 'x' ? target.x : target.y;
    const far = axis === 'x' ? target.y - cross : target.x - cross;
    if (Math.hypot(at - value, far) > reach) continue;
    const distance = Math.abs(at - value);
    if (distance <= threshold && preferSnapTarget(best, { scene, distance })) {
      best = { at, from: axis === 'x' ? target.y : target.x, distance, scene };
    }
  }
  if (!best) return null;
  const pad = 18;
  return axis === 'x'
    ? {
        value: best.at,
        guide: {
          x: {
            at: best.at,
            from: Math.min(best.from, cross) - pad,
            to: Math.max(best.from, cross) + pad,
          },
        },
      }
    : {
        value: best.at,
        guide: {
          y: {
            at: best.at,
            from: Math.min(best.from, cross) - pad,
            to: Math.max(best.from, cross) + pad,
          },
        },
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

type MinimizableShapeElement = LineElement | ShapeElement;

const isMinimizableContainer = (el: DocElement): el is MinimizableShapeElement => {
  if (el.type === 'line') return el.closed === true && el.minimizable === true;
  if (el.type === 'shape') return el.minimizable === true;
  return false;
};

/** A closed vector shape or any shape element can become minimizable. */
const canBecomeMinimizable = (el: DocElement): el is MinimizableShapeElement =>
  (el.type === 'line' && el.closed === true) || el.type === 'shape';

/** Outline used to decide which drawings are really inside a minimizable frame. */
const minimizablePolygon = (el: MinimizableShapeElement): Point[] => {
  if (el.type === 'line') {
    if (!el.closed) return [];
    const g = lineGeometry(el);
    if (g.points.length < 3) return [];
    return g.points.map(([x, y]) => ({ x, y }));
  }
  const b = elementBounds(el);
  return [
    { x: b.x, y: b.y },
    { x: b.x + b.w, y: b.y },
    { x: b.x + b.w, y: b.y + b.h },
    { x: b.x, y: b.y + b.h },
  ];
};

/** True only when every sampled point of the drawing lies inside the frame. */
const shapeContainsElement = (
  container: MinimizableShapeElement,
  other: DocElement,
): boolean => {
  const polygon = minimizablePolygon(container);
  if (polygon.length < 3) return false;
  const points: Point[] = [];
  if (other.type === 'stroke') {
    /* Stroke points are stored relative to the stroke element's x/y. */
    for (const [x, y] of other.points) points.push({ x: x + other.x, y: y + other.y });
  } else if (other.type === 'line') {
    if (other.vectorPoint) {
      points.push({ x: other.x, y: other.y });
    } else {
      const g = lineGeometry(other);
      if (g.points.length) {
        for (const [x, y] of g.points) points.push({ x, y });
      } else {
        points.push({ x: other.x, y: other.y });
      }
    }
  } else {
    const b = elementBounds(other);
    points.push(
      { x: b.x, y: b.y },
      { x: b.x + b.w, y: b.y },
      { x: b.x + b.w, y: b.y + b.h },
      { x: b.x, y: b.y + b.h },
    );
  }
  return points.length > 0 && points.every((point) => pointInPolygon(point, polygon));
};

const containedElementIds = (
  elements: DocElement[],
  container: MinimizableShapeElement,
): string[] =>
  elements
    .filter(
      (other) =>
        other.id !== container.id &&
        !isMinimizableContainer(other) &&
        shapeContainsElement(container, other),
    )
    .map((other) => other.id);

/** Selected minimizable frames carry their drawings while moving. */
const moveWithContents = (elements: DocElement[], ids: string[]): Set<string> => {
  const moving = new Set(ids);
  for (const id of ids) {
    const el = elements.find((item) => item.id === id);
    if (!el || !isMinimizableContainer(el)) continue;
    const childIds =
      el.collapsed && el.contentIds ? el.contentIds : containedElementIds(elements, el);
    for (const child of childIds) moving.add(child);
  }
  return moving;
};

type SelectionMode = 'lasso' | 'rect';
type SelectionRatio = { id: string; label: string; w: number; h: number };
const SELECTION_RATIOS: SelectionRatio[] = [
  { id: '1:1', label: '1:1', w: 1, h: 1 },
  { id: '16:9', label: '16:9', w: 16, h: 9 },
  { id: '9:16', label: '9:16', w: 9, h: 16 },
  { id: '4:3', label: '4:3', w: 4, h: 3 },
  { id: '3:4', label: '3:4', w: 3, h: 4 },
  { id: '19.5:9', label: '19,5:9', w: 19.5, h: 9 },
  { id: '9:19.5', label: '9:19,5', w: 9, h: 19.5 },
];
const DEFAULT_SELECTION_RATIO = '1:1';
const CUSTOM_RATIO_RE = /^custom:(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/;

/** Look up a preset ratio or decode a stored custom ratio id. */
const selectionRatioFor = (id: string): SelectionRatio => {
  const preset = SELECTION_RATIOS.find((ratio) => ratio.id === id);
  if (preset) return preset;
  const match = CUSTOM_RATIO_RE.exec(id);
  if (match) {
    const w = Number(match[1]);
    const h = Number(match[2]);
    if (w > 0 && h > 0) {
      const label = `${Number(w.toFixed(2))}:${Number(h.toFixed(2))}`;
      return { id, label, w, h };
    }
  }
  return SELECTION_RATIOS[0];
};

/** Pixel box for a ratio icon that keeps the real width/height relation. */
const ratioGlyphStyle = (ratio: SelectionRatio, max = 14) => {
  const aspect = ratio.w / ratio.h;
  if (aspect >= 1) return { width: max, height: Math.max(3, Math.round((max / aspect) * 10) / 10) };
  return { width: Math.max(3, Math.round(max * aspect * 10) / 10), height: max };
};

/** Rectangle between two world points, optionally locked to a ratio. */
const selectionRect = (
  start: Point,
  end: Point,
  constrain: boolean,
  ratio: SelectionRatio,
): Rect => {
  let w = Math.abs(end.x - start.x);
  let h = Math.abs(end.y - start.y);
  if (constrain) {
    const aspect = ratio.w / ratio.h;
    if (w / Math.max(h, 0.0001) > aspect) h = w / aspect;
    else w = h * aspect;
  }
  return {
    x: end.x < start.x ? start.x - w : start.x,
    y: end.y < start.y ? start.y - h : start.y,
    w,
    h,
  };
};

const rectsIntersect = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Copy elements and their connections with fresh ids and an optional offset. */
const cloneCanvasContent = (
  elements: DocElement[],
  connections: Connection[],
  offset: Point = { x: 0, y: 0 },
) => {
  const idMap = new Map<string, string>();
  for (const el of elements) idMap.set(el.id, uid(`${el.type[0] ?? 'e'}_`));
  const remapLink = (link: LineLink | null | undefined): LineLink | null => {
    if (!link) return null;
    const id = idMap.get(link.id);
    return id ? { ...link, id } : null;
  };
  const copies = elements.map((el) => {
    const copy = structuredClone(el) as DocElement;
    copy.id = idMap.get(el.id)!;
    copy.x = el.x + offset.x;
    copy.y = el.y + offset.y;
    if (copy.type === 'line') {
      if (copy.startLink) copy.startLink = remapLink(copy.startLink) ?? undefined;
      if (copy.endLink) copy.endLink = remapLink(copy.endLink) ?? undefined;
      if (copy.nodeLinks) {
        const links = copy.nodeLinks.map((link) => remapLink(link));
        copy.nodeLinks = links.some(Boolean) ? links : undefined;
      }
    }
    return copy;
  });
  const nextConnections = connections
    .filter((connection) => idMap.has(connection.from) && idMap.has(connection.to))
    .map((connection) => ({
      ...structuredClone(connection),
      id: uid('c_'),
      from: idMap.get(connection.from)!,
      to: idMap.get(connection.to)!,
    }));
  return { elements: copies, connections: nextConnections };
};

/** Append the elements of an exported canvas JSON file to the open canvas. */
export function importCanvasJsonText(
  text: string,
): { ok: true; count: number } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(text) as unknown;
    const root =
      parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    const data = (
      root.document && typeof root.document === 'object' ? root.document : root
    ) as Record<string, unknown>;
    const rawElements = Array.isArray(data.elements) ? data.elements : [];
    const rawConnections = Array.isArray(data.connections) ? data.connections : [];
    const elements = rawElements
      .filter(
        (item): item is DocElement =>
          !!item &&
          typeof item === 'object' &&
          typeof (item as { id?: unknown }).id === 'string' &&
          typeof (item as { type?: unknown }).type === 'string',
      )
      .map((item) => structuredClone(item));
    if (!elements.length) return { ok: false, error: 'Keine Elemente in der JSON-Datei' };
    const connections = rawConnections
      .filter(
        (item): item is Connection =>
          !!item &&
          typeof item === 'object' &&
          typeof (item as { from?: unknown }).from === 'string' &&
          typeof (item as { to?: unknown }).to === 'string',
      )
      .map((item) => structuredClone(item));
    const cloned = cloneCanvasContent(elements, connections);
    useDocStore.getState().importElements(cloned.elements, cloned.connections);
    return { ok: true, count: cloned.elements.length };
  } catch {
    return { ok: false, error: 'Ungültige JSON-Datei' };
  }
}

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
      kind: 'marquee';
      start: Point;
      current: Point;
      ratio: SelectionRatio;
      constrained: boolean;
    }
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
  | {
      kind: 'line';
      start: Point;
      fromId: string | null;
      fromAnchor?: AnchorId;
      /* Continue the active vector path instead of creating a new line. */
      appendToVector?: boolean;
    }
  | { kind: 'erase'; recorded: boolean }
  | {
      kind: 'resize';
      id: string;
      corner: string;
      start: { x: number; y: number; w: number; h: number };
      startWorld: Point;
      rotation: number;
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
      rotation: number;
    }
  | {
      kind: 'corner-radius';
      id: string;
      index: number;
      radii: number[];
      box: Rect;
      startWorld: Point;
      rotation: number;
    }
  | { kind: 'star-ratio'; id: string; start: ShapeElement }
  | { kind: 'gear-ratio'; id: string; start: ShapeElement }
  | { kind: 'arrow-ratio'; id: string; start: ShapeElement }
  | { kind: 'moon-phase'; id: string; start: ShapeElement }
  | { kind: 'flag-amplitude'; id: string; start: ShapeElement }
  | {
      kind: 'speech-tail';
      id: string;
      start: ShapeElement;
      point: 'left' | 'right' | 'tip';
    }
  | {
      kind: 'thought-bubble';
      id: string;
      start: ShapeElement;
      index: 0 | 1;
    }
  | { kind: 'shape-count'; id: string; start: ShapeElement; startWorld: Point }
  | {
      kind: 'shape-rotate';
      id: string;
      center: Point;
      startAngle: number;
      startRotation: number;
    }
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
  | { kind: 'laser'; strokeId: number; points: Point[] };

type LaserStroke = { id: number; points: Point[] };

const TOOLS: { id: Tool; label: string; icon: React.ReactNode; key: string }[] = [
  { id: 'select', label: 'Auswahl', icon: <MousePointer2 />, key: 'V' },
  /* Touch screens get a drag tool: one finger pans the canvas. */
  { id: 'drag', label: 'Ziehen', icon: <Hand />, key: '' },
  { id: 'pen', label: 'Stift', icon: <PenTool />, key: 'P' },
  { id: 'marker', label: 'Marker', icon: <Highlighter />, key: 'M' },
  { id: 'eraser', label: 'Radierer', icon: <Eraser />, key: 'E' },
  { id: 'vector', label: 'Vektor / Linie', icon: <Spline />, key: 'G / L' },
  { id: 'shape', label: 'Form', icon: <Shapes />, key: 'R' },
  { id: 'text', label: 'Text', icon: <Type />, key: 'T' },
  { id: 'laser', label: 'Laserpointer', icon: <Flashlight />, key: 'K' },
];

const LASER_OPTIONS: {
  id: 'infinite' | 'capped' | 'point';
  label: string;
  icon: React.ReactNode;
}[] = [
  { id: 'infinite', label: 'Unendliche Linie', icon: <InfinityIcon /> },
  { id: 'capped', label: 'Begrenzte Linie', icon: <Minus /> },
  { id: 'point', label: 'Punkt', icon: <Dot /> },
];

const ERASER_OPTIONS: {
  id: 'partial' | 'whole';
  label: string;
  icon: React.ReactNode;
}[] = [
  { id: 'partial', label: 'Teilweise radieren', icon: <Circle /> },
  { id: 'whole', label: 'Erase whole lines', icon: <Eraser /> },
];

const SHAPE_OPTIONS: { id: ShapeKind; path: string; label: string }[] = [
  { id: 'rect', path: 'M3 3h14v14H3z', label: 'Rechteck' },
  { id: 'ellipse', path: 'M10 3a7 7 0 100 14 7 7 0 000-14z', label: 'Ellipse' },
  { id: 'star', path: 'M10 2l2.5 5.2 5.5.8-4 3.9 1 5.5-5-2.6-5 2.6 1-5.5-4-3.9 5.5-.8z', label: 'Stern' },
  { id: 'ngon', path: 'M10 2l7.4 5.4-2.8 8.6H5.4L2.6 7.4z', label: 'n-Eck' },
];

const MORE_SHAPE_OPTIONS: { id: ShapeKind; path: string; label: string }[] = (
  [
    { id: 'triangle' as ShapeKind, label: 'Dreieck' },
    { id: 'diamond' as ShapeKind, label: 'Raute' },
    { id: 'drop' as ShapeKind, label: 'Tropfen' },
    { id: 'heart' as ShapeKind, label: 'Herz' },
    { id: 'speech' as ShapeKind, label: 'Sprechblase' },
    { id: 'thought' as ShapeKind, label: 'Gedankenblase' },
    { id: 'lightning' as ShapeKind, label: 'Blitz' },
    { id: 'moon' as ShapeKind, label: 'Mond' },
    { id: 'scroll' as ShapeKind, label: 'Schriftrolle' },
    { id: 'scrollHorizontal' as ShapeKind, label: 'Querschriftrolle' },
    { id: 'flag' as ShapeKind, label: 'Flagge' },
    { id: 'arrow' as ShapeKind, label: 'Pfeil' },
    { id: 'rightTriangle' as ShapeKind, label: 'Rechtwinkliges Dreieck' },
    { id: 'parallelogram' as ShapeKind, label: 'Parallelogramm' },
    { id: 'trapezoid' as ShapeKind, label: 'Trapez' },
    { id: 'cuboid' as ShapeKind, label: 'Quader' },
    { id: 'ellipsoid' as ShapeKind, label: 'Ellipsoid' },
    { id: 'cylinder' as ShapeKind, label: 'Zylinder' },
    { id: 'beveledRect' as ShapeKind, label: 'Abgeschrägtes Rechteck' },
    { id: 'isoCuboid' as ShapeKind, label: 'Isometrischer Quader' },
    { id: 'gear' as ShapeKind, label: 'Zahnrad' },
    { id: 'prism' as ShapeKind, label: 'n-gonales Prisma' },
    { id: 'nhedron' as ShapeKind, label: 'n-Flächner' },
  ] as { id: ShapeKind; label: string }[]
).map((option) => ({
  ...option,
  path: shapePath(
    option.id,
    18,
    18,
    1,
    option.id === 'gear' ? 10 : option.id === 'prism' || option.id === 'nhedron' ? 8 : 5,
  ),
}));

export function CanvasWorkspace({ paletteId }: { paletteId: string }) {
  const tx = useUiText();
  const mobileMode = useMobileMode();
  const doc = useDocStore((s) => s.doc)!;
  const tool = useDocStore((s) => s.tool);
  const setTool = useDocStore((s) => s.setTool);
  const style = useDocStore((s) => s.style);
  const setStyle = useDocStore((s) => s.setStyle);
  const selected = useDocStore((s) => s.selected);
  const selectedNode = useDocStore((s) => s.selectedNode);
  const selectedScene = useDocStore((s) => s.selectedScene);
  const canUndo = useDocStore((s) => s.past.length > 0);
  const canRedo = useDocStore((s) => s.future.length > 0);
  const view = doc.view;
  const p = paletteById(paletteId);

  const stageRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  /* Active touch pointers: the second finger belongs to pinch zoom, not drawing. */
  const activeTouches = useRef(0);
  const clipboard = useRef<{ elements: DocElement[]; connections: Connection[] }>({
    elements: [],
    connections: [],
  });
  const imagePos = useRef<Point>({ x: 300, y: 300 });
  const fileInput = useRef<HTMLInputElement>(null);

  const [space, setSpace] = useState(false);
  const draftPathRef = useRef<SVGPathElement | null>(null);
  const draftPointsRef = useRef<[number, number][]>([]);
  const [draftRect, setDraftRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [draftLine, setDraftLine] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [vectorDraft, setVectorDraft] = useState<Point[] | null>(null);
  const [vectorDraftLinks, setVectorDraftLinks] = useState<(LineLink | null)[]>([]);
  const [vectorCursor, setVectorCursor] = useState<Point | null>(null);
  const vectorDraftRef = useRef<Point[] | null>(null);
  const finishVectorRef = useRef<(closed: boolean) => void>(() => {});
  vectorDraftRef.current = vectorDraft;
  const [lasso, setLasso] = useState<Point[] | null>(null);
  const [selectionMode, setSelectionMode] = useState<SelectionMode>('lasso');
  const [selectionRatioId, setSelectionRatioId] = useState<string>(DEFAULT_SELECTION_RATIO);
  const [sceneFromSelection, setSceneFromSelection] = useState(false);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [exportSelection, setExportSelection] = useState<string[] | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  /* Selected character range inside the text that is being edited. */
  const textSelectionRef = useRef<{ id: string; start: number; end: number } | null>(null);
  /* Image element whose source is being replaced. */
  const [mediaFor, setMediaFor] = useState<string | null>(null);
  const [flyout, setFlyout] = useState<
    | 'shape'
    | 'insert'
    | 'pen'
    | 'marker'
    | 'laser'
    | 'eraser'
    | 'vector'
    | 'text'
    | 'select'
    | 'options'
    | null
  >(null);
  const [linkPreview, setLinkPreview] = useState<{ id: string; anchor: AnchorId } | null>(null);
  const cursorRef = useRef<Point | null>(null);
  const coordRef = useRef<HTMLSpanElement | null>(null);
  const rulerMarkTopRef = useRef<HTMLSpanElement | null>(null);
  const rulerMarkLeftRef = useRef<HTMLSpanElement | null>(null);
  const rulerGuideXRef = useRef<HTMLSpanElement | null>(null);
  const rulerGuideYRef = useRef<HTMLSpanElement | null>(null);
  const eraserRingRef = useRef<HTMLDivElement | null>(null);
  const [snapGuide, setSnapGuide] = useState<SnapGuide | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    selection?: boolean;
    scene?: { id: string };
    lineNode?: { id: string; index: number };
    lineEnd?: { id: string; which: 'start' | 'end' };
  } | null>(null);
  /* Settings menu of the selected element, opened from the chip next to the
     move grip. Desktop: floating menu. Small screens: dialog. */
  const [selectionMenu, setSelectionMenu] = useState<{
    x: number;
    y: number;
    maxHeight?: number;
  } | null>(null);
  /* Property labels stay hidden until their node is clicked or dragged. */
  const [activeProp, setActiveProp] = useState<
    | 'radius'
    | 'ratio'
    | 'count'
    | 'rotate'
    | 'tail-left'
    | 'tail-right'
    | 'tail-tip'
    | 'bubble-0'
    | 'bubble-1'
    | null
  >(null);
  const [presenting, setPresenting] = useState(false);
  const [presentFrom, setPresentFrom] = useState<string | null>(null);
  /* The action rail docks to a canvas edge and remembers where it was left. */
  const [railAt, setRailAt] = useState<{ x: number; y: number } | null>(null);
  const [railDock, setRailDock] = useState<'left' | 'right' | 'top' | 'bottom'>('top');
  const railDrag = useBarDragScroll(
    railDock === 'top' || railDock === 'bottom' ? 'x' : 'y',
  );

  useEffect(() => {
    let alive = true;
    void getPref<string>('canvasActionDock', 'top').then((value) => {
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
  const railRef = useRef<HTMLDivElement | null>(null);
  const railGrab = useRef<{ dx: number; dy: number } | null>(null);
  const [laser, setLaser] = useState<LaserStroke[]>([]);
  const [laserFading, setLaserFading] = useState(false);
  const collabFile = useDocStore((s) => s.file?.id);
  const laserSentAt = useRef(0);
  const laserSeq = useRef(0);
  const collabCursorSentAt = useRef(0);
  const [collabCursors, setCollabCursors] = useState<
    Record<string, { x: number; y: number; at: number }>
  >({});
  const [rulers, setRulers] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [snapNodes, setSnapNodes] = useState(true);
  const [snapGrid, setSnapGrid] = useState(true);
  nodeSnapEnabled = snapNodes;
  gridSnapEnabled = snapGrid;
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
  const laserTimer = useRef<number | undefined>(undefined);

  /* Peer cursors on the canvas live in document coordinates, so they land on
     the same spot in every window size, zoom and UI scale. */
  useEffect(() => {
    setCollabCursors({});
    if (!collabFile) return;
    const unsubscribe = subscribeCollab(collabFile, (message) => {
      if (message.type === 'cursor') {
        if (
          message.space === 'canvas' &&
          typeof message.wx === 'number' &&
          typeof message.wy === 'number'
        ) {
          setCollabCursors((current) => ({
            ...current,
            [message.sender]: { x: message.wx!, y: message.wy!, at: Date.now() },
          }));
        } else {
          setCollabCursors((current) => {
            if (!(message.sender in current)) return current;
            const next = { ...current };
            delete next[message.sender];
            return next;
          });
        }
      } else if (message.type === 'leave') {
        setCollabCursors((current) => {
          if (!(message.sender in current)) return current;
          const next = { ...current };
          delete next[message.sender];
          return next;
        });
      }
    });
    const prune = window.setInterval(() => {
      const now = Date.now();
      setCollabCursors((current) => {
        let changed = false;
        const next = { ...current };
        for (const [id, cursor] of Object.entries(next)) {
          if (now - cursor.at > 6000) {
            delete next[id];
            changed = true;
          }
        }
        return changed ? next : current;
      });
    }, 2000);
    return () => {
      unsubscribe();
      window.clearInterval(prune);
    };
  }, [collabFile]);

  /** Corner radius shown and edited for rectangular elements and shapes. */
  const boxRadius = (el: DocElement): number | null => {
    if (el.type === 'table') return el.radius ?? 0;
    if (el.type === 'code') return el.radius ?? 10;
    if (el.type === 'shape') return shapeSupportsRadius(el.shape) ? el.radius : null;
    if (el.type === 'note' || el.type === 'image' || el.type === 'widget') {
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
      x: clamp(
        (event.clientX - rect.left - railGrab.current.dx) / scale,
        4,
        Math.max(4, width - rail.offsetWidth - 4),
      ),
      y: clamp(
        (event.clientY - rect.top - railGrab.current.dy) / scale,
        4,
        Math.max(4, height - rail.offsetHeight - 4),
      ),
    });
  };

  const railUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    const grabbed = railGrab.current;
    railGrab.current = null;
    const stage = stageRef.current;
    if (!grabbed || !stage) return;
    /* Snap to the nearest canvas edge, like the 3D app's floating bar. */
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
    void setPref('canvasActionDock', side);
  };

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
    const ring = eraserRingRef.current;
    if (ring) {
      if (world && v && tool === 'eraser') {
        const diameter = Math.max(2, style.eraserSize) * 2 * v.zoom;
        ring.style.display = 'block';
        ring.style.width = `${diameter}px`;
        ring.style.height = `${diameter}px`;
        ring.style.left = `${v.x + world.x * v.zoom - diameter / 2}px`;
        ring.style.top = `${v.y + world.y * v.zoom - diameter / 2}px`;
      } else {
        ring.style.display = 'none';
      }
    }
  };

  /* Follow the text selection while a note is edited, so overlay controls only
     change the selected characters. */
  useEffect(() => {
    const sync = () => {
      const selection = window.getSelection();
      if (!selection || !selection.rangeCount) return;
      const anchor = selection.anchorNode;
      const anchorEl =
        anchor?.nodeType === Node.TEXT_NODE
          ? anchor.parentElement
          : (anchor as HTMLElement | null);
      const host = anchorEl?.closest?.('.el.note') as HTMLElement | null;
      if (!host || host.dataset.elId !== editingId) return;
      const offsets = editableSelectionOffsets(host);
      if (!offsets) return;
      textSelectionRef.current =
        offsets.end > offsets.start
          ? { id: editingId!, start: offsets.start, end: offsets.end }
          : null;
    };
    document.addEventListener('selectionchange', sync);
    window.addEventListener('mouseup', sync);
    window.addEventListener('keyup', sync);
    return () => {
      document.removeEventListener('selectionchange', sync);
      window.removeEventListener('mouseup', sync);
      window.removeEventListener('keyup', sync);
    };
  }, [editingId]);

  /* A tool overlay also edits a matching selection, so a selected shape, line
     or text can be changed where it was drawn. */
  const objectTargets = (kind: 'vector' | 'shape' | 'text'): DocElement[] => {
    if (!selected.length) return [];
    const wanted: DocElement['type'] =
      kind === 'vector' ? 'line' : kind === 'text' ? 'note' : 'shape';
    const ids = new Set(selected);
    return doc.elements.filter((el) => ids.has(el.id) && el.type === wanted);
  };

  /* Values of the first selected element feed the overlay controls. */
  const objectStyle = (kind: 'vector' | 'shape' | 'text'): CanvasStyle => {
    const el = objectTargets(kind)[0];
    if (!el) return style;
    if (kind === 'vector' && el.type === 'line') {
      return {
        ...style,
        penColor: el.color,
        vectorAlpha: el.colorAlpha ?? 1,
        strokeWidth: el.width,
        arrowStart: el.startArrow,
        arrowEnd: el.endArrow,
        headKind: el.headKind ?? 'triangle',
        lineStyle: el.lineStyle ?? (el.dashed ? 'dashed' : 'solid'),
        fill: el.fill ?? 'transparent',
        vectorShadowColor: el.shadowColor ?? 'transparent',
        vectorShadowAlpha: el.shadowAlpha ?? 1,
        vectorShadowRadius: el.shadowRadius ?? 0,
      };
    }
    if (kind === 'shape' && el.type === 'shape') {
      return {
        ...style,
        shape: el.shape,
        fill: el.fill,
        fillAlpha: el.fillAlpha ?? 1,
        stroke: el.stroke,
        strokeAlpha: el.strokeAlpha ?? 1,
        strokeWidth: el.strokeWidth,
        lineStyle: el.lineStyle ?? (el.dashed ? 'dashed' : 'solid'),
        shapeShadowColor: el.shadowColor ?? 'transparent',
        shapeShadowAlpha: el.shadowAlpha ?? 1,
        shapeShadowRadius: el.shadowRadius ?? 0,
      };
    }
    if (kind === 'text' && el.type === 'note') {
      const selection = textSelectionRef.current;
      const selected =
        selection && selection.id === el.id && selection.end > selection.start
          ? noteRichSegments(el).find(
              (seg) => seg.start <= selection.start && seg.end >= selection.start,
            )?.style
          : undefined;
      const pad = notePad(el);
      return {
        ...style,
        textColor: selected?.color ?? el.color,
        textColorAlpha: selected?.colorAlpha ?? el.colorAlpha ?? 1,
        fontSize: selected?.fontSize ?? el.fontSize,
        fontFamily: normalizeFont(selected?.fontFamily ?? el.fontFamily),
        textHighlight: selected?.highlight ?? el.highlight ?? 'transparent',
        textHighlightAlpha: selected?.highlightAlpha ?? el.highlightAlpha ?? 1,
        textBackground: el.fill,
        textBackgroundAlpha: el.fillAlpha ?? 1,
        textStroke: el.stroke ?? 'transparent',
        textStrokeAlpha: el.strokeAlpha ?? 1,
        textBorderWidth: el.strokeWidth ?? 1.5,
        textLineStyle: el.lineStyle ?? 'solid',
        textPaddingX: pad.x,
        textPaddingY: pad.y,
        textRadius: el.radius,
        textShadowColor: el.shadowColor ?? 'transparent',
        textShadowAlpha: el.shadowAlpha ?? 1,
        textShadowRadius: el.shadowRadius ?? 0,
        textAlign: el.align,
        textLineHeight: el.lineHeight ?? 1.32,
        textBold: selected?.bold ?? el.bold,
        textItalic: selected?.italic ?? el.italic,
        textUnderline: selected?.underline ?? !!el.underline,
        textStrike: selected?.strike ?? !!el.strike,
        textScript: selected?.script ?? el.script ?? 'none',
      };
    }
    return style;
  };

  /* Rapid changes, such as a slider drag, share one undo step. */
  const lastObjectEdit = useRef(0);

  const applyObject = (
    kind: 'vector' | 'shape' | 'text',
    patch: Partial<CanvasStyle>,
  ) => {
    const targets = objectTargets(kind);
    if (!targets.length) {
      setStyle(patch);
      return;
    }
    const store = useDocStore.getState();
    const now = Date.now();
    if (now - lastObjectEdit.current > 1200) {
      store.pushHistory();
      lastObjectEdit.current = now;
    }
    for (const el of targets) {
      if (el.type === 'line') {
        const next: Partial<LineElement> = {};
        if (patch.penColor !== undefined) next.color = patch.penColor;
        if (patch.vectorAlpha !== undefined) next.colorAlpha = patch.vectorAlpha;
        if (patch.strokeWidth !== undefined) next.width = Math.max(1, patch.strokeWidth);
        if (patch.arrowStart !== undefined) next.startArrow = patch.arrowStart;
        if (patch.arrowEnd !== undefined) next.endArrow = patch.arrowEnd;
        if (patch.headKind !== undefined) next.headKind = patch.headKind;
        if (patch.lineStyle !== undefined) {
          next.lineStyle = patch.lineStyle;
          next.dashed = patch.lineStyle !== 'solid' && patch.lineStyle !== 'none';
        }
        if (patch.fill !== undefined) next.fill = patch.fill;
        if (patch.vectorShadowColor !== undefined) next.shadowColor = patch.vectorShadowColor;
        if (patch.vectorShadowAlpha !== undefined) {
          next.shadowAlpha = Math.max(0, Math.min(1, patch.vectorShadowAlpha));
        }
        if (patch.vectorShadowRadius !== undefined) {
          next.shadowRadius = Math.max(0, patch.vectorShadowRadius);
        }
        store.updateElement(el.id, next);
      } else if (el.type === 'shape') {
        const next: Partial<ShapeElement> = {};
        if (patch.shape !== undefined) next.shape = patch.shape;
        if (patch.fill !== undefined) next.fill = patch.fill;
        if (patch.fillAlpha !== undefined) next.fillAlpha = patch.fillAlpha;
        if (patch.stroke !== undefined) next.stroke = patch.stroke;
        if (patch.strokeAlpha !== undefined) next.strokeAlpha = patch.strokeAlpha;
        if (patch.strokeWidth !== undefined) next.strokeWidth = patch.strokeWidth;
        if (patch.lineStyle !== undefined) {
          next.lineStyle = patch.lineStyle;
          next.dashed = patch.lineStyle !== 'solid' && patch.lineStyle !== 'none';
        }
        if (patch.shapeShadowColor !== undefined) next.shadowColor = patch.shapeShadowColor;
        if (patch.shapeShadowAlpha !== undefined) {
          next.shadowAlpha = Math.max(0, Math.min(1, patch.shapeShadowAlpha));
        }
        if (patch.shapeShadowRadius !== undefined) {
          next.shadowRadius = Math.max(0, patch.shapeShadowRadius);
        }
        store.updateElement(el.id, next);
      } else if (el.type === 'note') {
        const next: Partial<NoteElement> = {};
        if (patch.textBackground !== undefined) next.fill = patch.textBackground;
        if (patch.textBackgroundAlpha !== undefined) next.fillAlpha = patch.textBackgroundAlpha;
        if (patch.textStroke !== undefined) {
          next.stroke = patch.textStroke;
          next.border = patch.textStroke !== 'transparent';
        }
        if (patch.textStrokeAlpha !== undefined) next.strokeAlpha = patch.textStrokeAlpha;
        if (patch.textBorderWidth !== undefined) {
          next.strokeWidth = Math.max(0, patch.textBorderWidth);
        }
        if (patch.textLineStyle !== undefined) {
          next.lineStyle = patch.textLineStyle;
          if (patch.textLineStyle === 'none') next.border = false;
        }
        if (patch.textPaddingX !== undefined) {
          next.paddingX = Math.max(0, patch.textPaddingX);
          next.padding = next.paddingX;
        }
        if (patch.textPaddingY !== undefined) next.paddingY = Math.max(0, patch.textPaddingY);
        if (patch.textRadius !== undefined) next.radius = Math.max(0, patch.textRadius);
        if (patch.textShadowColor !== undefined) next.shadowColor = patch.textShadowColor;
        if (patch.textShadowAlpha !== undefined) {
          next.shadowAlpha = Math.max(0, Math.min(1, patch.textShadowAlpha));
        }
        if (patch.textShadowRadius !== undefined) {
          next.shadowRadius = Math.max(0, patch.textShadowRadius);
        }
        if (patch.textAlign !== undefined) next.align = patch.textAlign;
        if (patch.textLineHeight !== undefined) next.lineHeight = patch.textLineHeight;
        const richKeys: (keyof CanvasStyle)[] = [
          'textBold',
          'textItalic',
          'textUnderline',
          'textStrike',
          'textScript',
          'textColor',
          'textColorAlpha',
          'textHighlight',
          'textHighlightAlpha',
          'fontSize',
          'fontFamily',
        ];
        const hasRich = richKeys.some((key) => patch[key] !== undefined);
        const selection = textSelectionRef.current;
        if (
          hasRich &&
          selection &&
          selection.id === el.id &&
          selection.end > selection.start &&
          selection.start < el.text.length
        ) {
          next.rich = applyRichPatch(el, selection.start, selection.end, patch);
        }
        if (Object.keys(next).length) store.updateElement(el.id, next);
      }
    }
    if (kind === 'text') setStyle(patch);
  };

  /* Lists stay plain text: the button adds or removes a marker on each line. */
  const applyList = (kind: 'bullet' | 'ordered' | 'check') => {
    const targets = objectTargets('text').filter((el) => el.type === 'note');
    if (!targets.length) return;
    const store = useDocStore.getState();
    store.pushHistory();
    const markers: Record<string, RegExp> = {
      bullet: /^\s*[•·-]\s+/,
      ordered: /^\s*\d{1,3}[.)]\s+/,
      check: /^\s*[☐☑]\s+/,
    };
    const first = kind === 'bullet' ? '• ' : kind === 'ordered' ? '1. ' : '☐ ';
    const all = /^\s*(?:[•·-]|\d{1,3}[.)]|[☐☑])\s+/;
    for (const el of targets) {
      if (el.type !== 'note') continue;
      if (!el.text.trim()) {
        store.updateElement(el.id, { text: first } as Partial<DocElement>);
        continue;
      }
      const lines = el.text.split('\n');
      const filled = lines.filter((line) => line.trim());
      const on = filled.length > 0 && filled.every((line) => markers[kind].test(line));
      let index = 0;
      const text = lines
        .map((line) => {
          const bare = line.replace(all, '');
          if (!bare.trim() || on) return bare;
          index += 1;
          if (kind === 'bullet') return `• ${bare}`;
          if (kind === 'ordered') return `${index}. ${bare}`;
          return `☐ ${bare}`;
        })
        .join('\n');
      store.updateElement(el.id, { text } as Partial<DocElement>);
    }
  };

  /* Indent adds two spaces to every line, outdent takes them back. */
  const applyIndent = (direction: 'in' | 'out') => {
    const targets = objectTargets('text').filter((el) => el.type === 'note');
    if (!targets.length) return;
    const store = useDocStore.getState();
    store.pushHistory();
    for (const el of targets) {
      if (el.type !== 'note' || !el.text) continue;
      const text = el.text
        .split('\n')
        .map((line) =>
          direction === 'in'
            ? `  ${line}`
            : line.startsWith('\t')
              ? line.slice(1)
              : line.replace(/^ {1,2}/, ''),
        )
        .join('\n');
      if (text === el.text) continue;
      store.updateElement(el.id, { text } as Partial<DocElement>);
    }
  };

  /* Lower and upper case rewrite the selected text itself. */
  const applyCase = (kind: 'lower' | 'upper') => {
    const targets = objectTargets('text').filter((el) => el.type === 'note');
    if (!targets.length) return;
    const store = useDocStore.getState();
    store.pushHistory();
    for (const el of targets) {
      if (el.type !== 'note') continue;
      const text = kind === 'lower' ? el.text.toLowerCase() : el.text.toUpperCase();
      if (text === el.text) continue;
      store.updateElement(el.id, { text } as Partial<DocElement>);
    }
  };

  const updateDraft = (show: boolean) => {
    const path = draftPathRef.current;
    if (!path) return;
    if (!show) {
      path.setAttribute('d', '');
      return;
    }
    const size = tool === 'marker' ? style.markerSize : style.penSize;
    path.setAttribute('stroke', tool === 'marker' ? style.markerColor : style.penColor);
    path.setAttribute(
      'stroke-opacity',
      String(tool === 'marker' ? style.markerAlpha : style.penAlpha),
    );
    path.setAttribute('stroke-width', String(tool === 'marker' ? size * 3 : size));
    path.setAttribute('stroke-dasharray', dashArray(style.lineStyle, size) ?? 'none');
    const flatMarker = tool === 'marker' && style.markerTip === 'rect';
    path.setAttribute('stroke-linecap', flatMarker ? 'square' : 'round');
    path.setAttribute('stroke-linejoin', flatMarker ? 'miter' : 'round');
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

  const addSceneFromRect = (rect: { x: number; y: number; w: number; h: number }) => {
    const state = useDocStore.getState();
    const d = state.doc;
    if (!d) return;
    const x = Math.round(Math.min(rect.x, rect.x + rect.w) / SCENE_GRID) * SCENE_GRID;
    const y = Math.round(Math.min(rect.y, rect.y + rect.h) / SCENE_GRID) * SCENE_GRID;
    const w = Math.max(SCENE_GRID, Math.round(Math.abs(rect.w) / SCENE_GRID) * SCENE_GRID);
    const h = Math.max(SCENE_GRID, Math.round(Math.abs(rect.h) / SCENE_GRID) * SCENE_GRID);
    const scene: CanvasScene = {
      id: uid('sc_'),
      name: `${tx('Szene')} ${(d.scenes?.length ?? 0) + 1}`,
      x,
      y,
      w,
      h,
      background: p.background,
      transition: 'jump',
      sequence: [],
    };
    state.addScene(scene);
  };

  /** Turn a closed vector shape or shape element into a foldable canvas frame. */
  const makeShapeMinimizable = (id: string) => {
    const state = useDocStore.getState();
    const el = state.doc?.elements.find((item) => item.id === id);
    if (!el || !canBecomeMinimizable(el)) return;
    state.updateElement(id, { minimizable: true, collapsed: false }, true);
  };

  const toggleMinimizableShape = (id: string) => {
    const state = useDocStore.getState();
    const docNow = state.doc;
    const el = docNow?.elements.find((item) => item.id === id);
    if (!docNow || !el || !isMinimizableContainer(el)) return;
    if (el.collapsed) {
      if (el.type === 'line') {
        const open = el.openState;
        if (!open) {
          state.updateElement(id, { collapsed: false }, true);
          return;
        }
        state.updateElement(
          id,
          {
            collapsed: false,
            openState: undefined,
            contentIds: undefined,
            x: open.x,
            y: open.y,
            w: open.w,
            h: open.h,
            nodes: open.nodes,
            ...(open.width !== undefined ? { width: open.width } : {}),
          },
          true,
        );
        return;
      }
      const open = el.openState;
      if (!open) {
        state.updateElement(id, { collapsed: false }, true);
        return;
      }
      state.updateElement(
        id,
        {
          collapsed: false,
          openState: undefined,
          contentIds: undefined,
          x: open.x,
          y: open.y,
          w: open.w,
          h: open.h,
        },
        true,
      );
      return;
    }
    const contentIds = containedElementIds(docNow.elements, el);
    const openState =
      el.type === 'line'
        ? {
            x: el.x,
            y: el.y,
            w: el.w,
            h: el.h,
            nodes: el.nodes?.map(([nodeX, nodeY]) => [nodeX, nodeY] as [number, number]),
            width: el.width,
          }
        : { x: el.x, y: el.y, w: el.w, h: el.h };
    state.updateElement(id, { collapsed: true, contentIds, openState }, true);
    const remaining = useDocStore
      .getState()
      .selected.filter(
        (selectedId) => selectedId !== id && !contentIds.includes(selectedId),
      );
    if (remaining.length !== state.selected.length) state.select(remaining);
  };

  const minimizableDrag = useRef<{
    pointerId: number;
    id: string;
    startClient: Point;
    startX: number;
    startY: number;
    openX?: number;
    openY?: number;
    contents: { id: string; x: number; y: number }[];
    moved: boolean;
    recorded: boolean;
  } | null>(null);

  const minimizableToggleDown = (
    event: React.PointerEvent<HTMLButtonElement>,
    el: MinimizableShapeElement,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const contents = (el.contentIds ?? [])
      .map((id) => {
        const child = doc.elements.find((item) => item.id === id);
        return child ? { id, x: child.x, y: child.y } : null;
      })
      .filter((entry): entry is { id: string; x: number; y: number } => Boolean(entry));
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* synthetic pointers have no capture target */
    }
    minimizableDrag.current = {
      pointerId: event.pointerId,
      id: el.id,
      startClient: { x: event.clientX, y: event.clientY },
      startX: el.x,
      startY: el.y,
      openX: el.openState?.x,
      openY: el.openState?.y,
      contents,
      moved: false,
      recorded: false,
    };
  };

  const minimizableToggleMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const g = minimizableDrag.current;
    if (!g || g.pointerId !== event.pointerId) return;
    const state = useDocStore.getState();
    const zoom = Math.max(0.01, state.doc?.view.zoom ?? 1);
    const dx = (event.clientX - g.startClient.x) / zoom;
    const dy = (event.clientY - g.startClient.y) / zoom;
    if (!g.recorded && Math.hypot(dx, dy) < 3) return;
    const current = state.doc?.elements.find((item) => item.id === g.id);
    if (!current || !isMinimizableContainer(current) || !current.collapsed) return;
    if (!g.recorded) {
      state.pushHistory();
      g.recorded = true;
      g.moved = true;
    }
    const patch: Partial<MinimizableShapeElement> = {
      x: Math.round(g.startX + dx),
      y: Math.round(g.startY + dy),
    };
    if (current.openState && g.openX !== undefined && g.openY !== undefined) {
      patch.openState = {
        ...current.openState,
        x: Math.round(g.openX + dx),
        y: Math.round(g.openY + dy),
      };
    }
    state.updateElement(g.id, patch);
    for (const child of g.contents) {
      state.updateElement(child.id, {
        x: Math.round(child.x + dx),
        y: Math.round(child.y + dy),
      });
    }
  };

  const minimizableToggleUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    const g = minimizableDrag.current;
    if (!g || g.pointerId !== event.pointerId) return;
    minimizableDrag.current = null;
    if (!g.moved) toggleMinimizableShape(g.id);
  };

  const minimizableToggleCancel = (event: React.PointerEvent<HTMLButtonElement>) => {
    const g = minimizableDrag.current;
    if (!g || g.pointerId !== event.pointerId) return;
    minimizableDrag.current = null;
  };

  /* A running window jumps back here with `?el=` or an event: centre the
     widget, so the jump really lands on it. */
  const focusElement = (id: string) => {
    const state = useDocStore.getState();
    const d = state.doc;
    const stage = stageRef.current;
    const target = d?.elements.find((item) => item.id === id);
    if (!d || !stage || !target) return;
    const rect = stage.getBoundingClientRect();
    const box = elementBounds(target);
    state.setView({
      x: rect.width / 2 - (box.x + box.w / 2) * d.view.zoom,
      y: rect.height / 2 - (box.y + box.h / 2) * d.view.zoom,
    });
    state.select([target.id]);
  };

  const focusRequest = useRef(
    typeof window === 'undefined'
      ? null
      : new URLSearchParams(window.location.search).get('el'),
  );

  useEffect(() => {
    const id = focusRequest.current;
    if (!id || !doc?.elements.some((item) => item.id === id)) return;
    focusRequest.current = null;
    focusElement(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });

  useEffect(() => {
    const onFocus = (event: Event) => {
      const id = (event as CustomEvent<{ id?: string }>).detail?.id;
      if (id) focusElement(id);
    };
    window.addEventListener('yuga:focus-widget', onFocus);
    return () => window.removeEventListener('yuga:focus-widget', onFocus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      if ((e.target as HTMLElement | null)?.closest('.insert-flyout, .pen-flyout, .popover'))
        return;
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

  /* Pinch: two fingers zoom around their midpoint. */
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    return attachPinchZoom(stage, {
      ignore: (target) =>
        !!(target as HTMLElement | null)?.closest('.insert-flyout, .pen-flyout, .popover'),
      onStart: () => {
        gesture.current = null;
        setDraftLine(null);
        draftPointsRef.current = [];
        updateDraft(false);
        setVectorCursor(null);
        setSnapGuide(null);
      },
      onZoom: ({ scale, clientX, clientY, dx, dy }) => {
        const state = useDocStore.getState();
        const d = state.doc;
        if (!d) return;
        const rect = stage.getBoundingClientRect();
        const z = clamp(d.view.zoom * scale, 0.15, 4);
        const px = clientX - rect.left;
        const py = clientY - rect.top;
        /* Anchor on the previous midpoint so the view also follows a drag. */
        const wx = (px - dx - d.view.x) / d.view.zoom;
        const wy = (py - dy - d.view.y) / d.view.zoom;
        state.setView({ zoom: z, x: px - wx * z, y: py - wy * z });
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* selection clipboard, JSON import and selection export -- */
  const copySelectionToClipboard = () => {
    const state = useDocStore.getState();
    const doc = state.doc;
    if (!doc) return;
    const ids = new Set(state.selected);
    clipboard.current = {
      elements: doc.elements
        .filter((el) => ids.has(el.id))
        .map((el) => structuredClone(el)),
      connections: doc.connections
        .filter((connection) => ids.has(connection.from) && ids.has(connection.to))
        .map((connection) => structuredClone(connection)),
    };
  };

  const pasteClipboard = () => {
    const { elements, connections } = clipboard.current;
    if (!elements.length) return;
    const cloned = cloneCanvasContent(elements, connections, { x: 28, y: 28 });
    useDocStore.getState().importElements(cloned.elements, cloned.connections);
  };

  const subsetDocFor = (ids: string[]): Doc | null => {
    const source = useDocStore.getState().doc;
    if (!source) return null;
    const set = new Set(ids);
    return {
      ...source,
      elements: source.elements
        .filter((el) => set.has(el.id))
        .map((el) => structuredClone(el)),
      connections: source.connections
        .filter((connection) => set.has(connection.from) && set.has(connection.to))
        .map((connection) => structuredClone(connection)),
      scenes: [],
    };
  };

  const exportSelectionAs = async (fmt: string) => {
    const state = useDocStore.getState();
    const ids = exportSelection;
    if (!state.doc || !ids || !ids.length) return;
    const subset = subsetDocFor(ids);
    if (!subset) return;
    const base = `${slugify(state.title)}-selection`;
    try {
      if (fmt === 'json') {
        await createFile<Doc>({
          app: 'canvas',
          name: `${state.title} Selection`,
          kind: 'canvas.doc',
          data: { ...subset, mode: 'canvas' },
          meta: { excerpt: '', mode: 'canvas' },
        });
        toast(tx('Neue Canvas aus Auswahl erstellt'));
      } else if (fmt === 'svg') {
        download(base + '.svg', canvasSvg(subset).svg, 'image/svg+xml');
        toast(tx('Export gestartet'));
      } else if (fmt === 'png') {
        const { svg, width, height } = canvasSvg(subset);
        const blob = await svgToPng(svg, width, height);
        download(base + '.png', blob);
        toast(tx('Export gestartet'));
      } else if (fmt === 'jpg') {
        const { svg, width, height } = canvasSvg(subset);
        const blob = await svgToJpeg(svg, width, height);
        download(base + '.jpg', blob);
        toast(tx('Export gestartet'));
      } else if (fmt === 'pdf') {
        const { svg, width, height } = canvasSvg(subset);
        const blob = await svgToPdf(svg, width, height);
        download(base + '.pdf', blob, 'application/pdf');
        toast(tx('Export gestartet'));
      } else if (fmt === 'print') {
        const ok = printHtml(
          `<!doctype html><html><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#fff">${canvasSvg(subset).svg}</body></html>`,
        );
        if (!ok) toast(tx('Popup wurde blockiert'), 'error');
      }
      setExportSelection(null);
    } catch {
      toast(tx('Export fehlgeschlagen'), 'error');
    }
  };

  /* keyboard ---------------------------------------------- */
  useEffect(() => {
    const isTyping = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return !!(
        el &&
        (el.closest('input, textarea, select') ||
          el.closest('[contenteditable="true"]') ||
          /* A note draws its own lines; its keys must not switch canvas tools. */
          el.closest('.w-note') ||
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
        copySelectionToClipboard();
        return;
      }
      if (mod && key === 'v') {
        e.preventDefault();
        pasteClipboard();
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
        const active = gesture.current;
        if (active && (active.kind === 'line' || active.kind === 'draw')) {
          gesture.current = null;
          setDraftLine(null);
          if (active.kind === 'draw') {
            draftPointsRef.current = [];
            updateDraft(false);
          }
        }
        setEditingId(null);
        setVectorDraft(null);
        setVectorDraftLinks([]);
        setVectorCursor(null);
        setSnapGuide(null);
        window.clearTimeout(laserTimer.current);
        setLaser([]);
        setLaserFading(false);
        if (collabFile) publishLaserClear(collabFile);
        state.select([]);
        state.selectScene(null);
        setFlyout(null);
        return;
      }
      if (key === 'enter' && vectorDraftRef.current?.length) {
        e.preventDefault();
        finishVectorRef.current(false);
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
        const moving = moveWithContents(doc.elements, state.selected);
        doc.elements
          .filter((el) => moving.has(el.id))
          .forEach((el) => {
            /* A linked line follows its anchor instead of moving twice. */
            if (
              el.type === 'line' &&
              ((el.startLink && moving.has(el.startLink.id)) ||
                (el.endLink && moving.has(el.endLink.id)) ||
                (el.nodeLinks?.some((link) => link && moving.has(link.id)) ?? false))
            ) {
              return;
            }
            state.updateElement(el.id, { x: el.x + dx, y: el.y + dy });
          });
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
        k: 'laser',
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
    const close = (event: MouseEvent) => {
      /* Clicks inside the menu must reach their button instead of closing it
         on mousedown before the click event fires. */
      if ((event.target as Element | null)?.closest('.ctx-menu')) return;
      setContextMenu(null);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [contextMenu]);

  useEffect(() => {
    if (!selectionMenu) return;
    const close = (event: MouseEvent) => {
      if (
        (event.target as Element | null)?.closest(
          '.element-settings-menu, .element-settings-dialog, .popover, .color-pop, .modal, .scrim, .glyph-picker, [role="menu"]',
        )
      ) {
        return;
      }
      setSelectionMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectionMenu(null);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [selectionMenu]);

  useEffect(() => {
    setSelectionMenu(null);
  }, [selected.join('|')]);

  useEffect(() => {
    if (tool === 'vector') return;
    setVectorDraft(null);
    setVectorDraftLinks([]);
    setVectorCursor(null);
  }, [tool]);

  useEffect(() => {
    if (tool !== 'laser') {
      window.clearTimeout(laserTimer.current);
      setLaser([]);
      setLaserFading(false);
      if (collabFile) publishLaserClear(collabFile);
    }
  }, [tool, collabFile]);

  useEffect(() => () => window.clearTimeout(laserTimer.current), []);

  useEffect(() => {
    updateCursor(cursorRef.current);
  }, [rulers, tool, style.eraserSize]);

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
    const height = Math.max(
      28,
      Math.ceil(style.fontSize * style.textLineHeight + style.textPaddingY * 2 + 4),
    );
    const docNow = useDocStore.getState().doc;
    const elements = docNow?.elements ?? [];
    const placed = snapNodePoint(
      point,
      nodeSnapTargets(elements, undefined, undefined, docNow?.scenes),
      view.zoom,
    ).point;
    const el: NoteElement = {
      id: uid('n_'),
      type: 'note',
      x: Math.round(placed.x - 120),
      y: Math.round(placed.y - height / 2),
      w: 260,
      h: height,
      text: '',
      fontSize: style.fontSize,
      fontFamily: style.fontFamily,
      color: style.textColor,
      colorAlpha: style.textColorAlpha,
      /* Box background is separate from the text highlight. */
      fill: style.textBackground,
      fillAlpha: style.textBackgroundAlpha,
      stroke: style.textStroke,
      strokeAlpha: style.textStrokeAlpha,
      strokeWidth: style.textBorderWidth,
      lineStyle: style.textLineStyle,
      /* Text boxes start square; a radius can be chosen in the shape menu. */
      radius: style.textRadius,
      shadowColor: style.textShadowColor,
      shadowAlpha: style.textShadowAlpha,
      shadowRadius: style.textShadowRadius,
      padding: style.textPaddingX,
      paddingX: style.textPaddingX,
      paddingY: style.textPaddingY,
      lineHeight: style.textLineHeight,
      align: style.textAlign,
      bold: style.textBold,
      italic: style.textItalic,
      underline: style.textUnderline,
      strike: style.textStrike,
      script: style.textScript === 'none' ? undefined : style.textScript,
      border: style.textStroke !== 'transparent' && style.textLineStyle !== 'none',
    };
    textSelectionRef.current = null;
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
      fillAlpha: style.fillAlpha ?? 1,
      stroke: style.stroke,
      strokeAlpha: style.strokeAlpha ?? 1,
      strokeWidth: style.strokeWidth,
      dashed: style.lineStyle !== 'solid',
      lineStyle: style.lineStyle,
      /* Only rectangles round by default; other shapes use the radius node. */
      radius: style.shape === 'rect' ? 12 : 0,
      sides:
        style.shape === 'gear'
          ? 10
          : style.shape === 'prism' || style.shape === 'nhedron'
            ? 8
            : 5,
      shadowColor: style.shapeShadowColor,
      shadowAlpha: style.shapeShadowAlpha,
      shadowRadius: style.shapeShadowRadius,
    };
    useDocStore.getState().addElement(el);
    setTool('select');
  };

  const createLine = (
    start: Point,
    current: Point,
    links?: { startLink?: LineElement['startLink']; endLink?: LineElement['endLink'] },
  ) => {
    const el: LineElement = {
      id: uid('l_'),
      type: 'line',
      x: Math.round(start.x),
      y: Math.round(start.y),
      w: Math.round(current.x - start.x),
      h: Math.round(current.y - start.y),
      color: style.penColor,
      colorAlpha: style.vectorAlpha ?? 1,
      width: Math.max(1, style.strokeWidth),
      dashed: style.lineStyle !== 'solid',
      lineStyle: style.lineStyle,
      startArrow: style.arrowStart,
      endArrow: style.arrowEnd,
      headKind: style.headKind,
      curve: 0,
      bendAt: 0.5,
      fill: 'transparent',
      shadowColor: style.vectorShadowColor,
      shadowAlpha: style.vectorShadowAlpha,
      shadowRadius: style.vectorShadowRadius,
      ...(links?.startLink ? { startLink: links.startLink } : {}),
      ...(links?.endLink ? { endLink: links.endLink } : {}),
    };
    const store = useDocStore.getState();
    store.addElement(el);
    /* Keep drawing: the merged vector tool stays active. */
    setTool('vector');
    store.select([el.id]);
  };

  const finishVector = (closed: boolean) => {
    const points = vectorDraft ?? [];
    if (!points.length) {
      setVectorDraft(null);
      setVectorDraftLinks([]);
      setVectorCursor(null);
      return;
    }
    const pointLinks = Array.from(
      { length: points.length },
      (_, index) => vectorDraftLinks[index] ?? null,
    );
    const startLink = pointLinks[0] ?? undefined;
    const endLink = pointLinks[pointLinks.length - 1] ?? undefined;
    const nodeLinks = pointLinks.slice(1, -1);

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
        colorAlpha: style.vectorAlpha ?? 1,
        width: Math.max(1.5, style.strokeWidth),
        dashed: style.lineStyle !== 'solid',
        lineStyle: style.lineStyle,
        startArrow: false,
        endArrow: false,
        curve: 0,
        bendAt: 0.5,
        closed: false,
        fill: 'transparent',
        vectorPoint: true,
        ...(startLink ? { startLink } : {}),
      };
      const store = useDocStore.getState();
      store.addElement(el);
      store.select([el.id]);
      setVectorDraft(null);
      setVectorDraftLinks([]);
      setVectorCursor(null);
      setTool('select');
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
      colorAlpha: style.vectorAlpha ?? 1,
      width: Math.max(1, style.strokeWidth),
      dashed: style.lineStyle !== 'solid',
      lineStyle: style.lineStyle,
      startArrow: isClosed ? false : style.arrowStart,
      /* Open vector paths inherit the line tool's arrow-head setting. */
      endArrow: isClosed ? false : style.arrowEnd,
      headKind: style.headKind,
      curve: 0,
      bendAt: 0.5,
      nodes: points.slice(1, -1).map((point) => [
        Math.round(point.x) - x,
        Math.round(point.y) - y,
      ]),
      nodeMirroring: points.slice(1, -1).map(() => 'free' as const),
      closed: isClosed,
      fill: isClosed ? style.fill : 'transparent',
      shadowColor: style.vectorShadowColor,
      shadowAlpha: style.vectorShadowAlpha,
      shadowRadius: style.vectorShadowRadius,
      ...(startLink ? { startLink } : {}),
      ...(endLink ? { endLink } : {}),
      ...(nodeLinks.some(Boolean) ? { nodeLinks } : {}),
    };
    const store = useDocStore.getState();
    store.addElement(el);
    store.select([el.id]);
    setVectorDraft(null);
    setVectorDraftLinks([]);
    setVectorCursor(null);
    /* Open paths keep the vector tool ready for the next line; a closed shape
       hands over to selection so its handles can be edited directly. */
    setTool(isClosed ? 'select' : 'vector');
  };

  finishVectorRef.current = finishVector;

  /* Mobile has no Enter or Escape key: leave the open path as it is or drop it. */
  const cancelVector = () => {
    gesture.current = null;
    setDraftLine(null);
    setVectorDraft(null);
    setVectorDraftLinks([]);
    setVectorCursor(null);
    setSnapGuide(null);
  };

  const addLineNode = (line: LineElement, segment: number) => {
    const nodes = line.nodes ?? [];
    const anchors: [number, number][] = [[0, 0], ...nodes, [line.w, line.h]];
    const closingSegment = line.closed === true && segment === anchors.length - 1;
    const a = anchors[segment];
    const b = closingSegment ? anchors[0] : anchors[segment + 1];
    if (!a || !b) return;
    const midpoint = {
      x: line.x + (a[0] + b[0]) / 2,
      y: line.y + (a[1] + b[1]) / 2,
    };
    const nearest = nearestAnchor(midpoint, line.id);
    const nextPoint: [number, number] = [
      Math.round((nearest ? nearest.position.x : midpoint.x) - line.x),
      Math.round((nearest ? nearest.position.y : midpoint.y) - line.y),
    ];
    const verify = useDocStore.getState();
    verify.pushHistory();
    if (closingSegment) {
      /* The closing edge runs from the end anchor back to the start anchor:
         the old end becomes a node and the new point becomes the end, so the
         outline keeps its shape. */
      const mirroring = Array.from(
        { length: nodes.length + 1 },
        (_, i) => line.nodeMirroring?.[i] ?? 'free',
      );
      const nodeLinks = Array.from(
        { length: nodes.length + 1 },
        (_, i) => line.nodeLinks?.[i] ?? null,
      );
      nodeLinks[nodes.length] = line.endLink ?? null;
      verify.updateElement(line.id, {
        nodes: [...nodes, [line.w, line.h] as [number, number]],
        nodeMirroring: mirroring,
        nodeLinks: nodeLinks.some(Boolean) ? nodeLinks : undefined,
        endLink: nearest ? { id: nearest.id, anchor: nearest.anchor } : undefined,
        w: nextPoint[0],
        h: nextPoint[1],
      });
      verify.selectNode(line.id, nodes.length);
      return;
    }
    const next = [...nodes];
    next.splice(segment, 0, nextPoint);
    const mirroring = Array.from(
      { length: nodes.length },
      (_, i) => line.nodeMirroring?.[i] ?? 'free',
    );
    mirroring.splice(segment, 0, 'free');
    const nodeLinks = Array.from(
      { length: nodes.length },
      (_, i) => line.nodeLinks?.[i] ?? null,
    );
    nodeLinks.splice(
      segment,
      0,
      nearest ? { id: nearest.id, anchor: nearest.anchor } : null,
    );
    verify.updateElement(line.id, {
      nodes: next,
      nodeMirroring: mirroring,
      nodeLinks,
    });
    verify.selectNode(line.id, segment);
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
      nodeLinks: line.nodeLinks?.filter((_, i) => i !== index),
    });
    state.selectNode(line.id, null);
  };

  /** Remove the first or last anchor of a node path; its neighbour becomes the new end. */
  const removeLineEndNode = (line: LineElement, which: 'start' | 'end') => {
    const nodes = line.nodes ?? [];
    if (!nodes.length) return;
    const state = useDocStore.getState();
    state.pushHistory();
    if (which === 'start') {
      const [nx, ny] = nodes[0];
      const x = line.x + nx;
      const y = line.y + ny;
      state.updateElement(line.id, {
        x,
        y,
        w: line.x + line.w - x,
        h: line.y + line.h - y,
        nodes: nodes.slice(1).map(([px, py]) => [px - nx, py - ny] as [number, number]),
        nodeMirroring: line.nodeMirroring?.slice(1),
        nodeLinks: line.nodeLinks?.slice(1),
        startLink: undefined,
      });
    } else {
      const last = nodes[nodes.length - 1];
      state.updateElement(line.id, {
        w: last[0],
        h: last[1],
        nodes: nodes.slice(0, -1),
        nodeMirroring: line.nodeMirroring?.slice(0, -1),
        nodeLinks: line.nodeLinks?.slice(0, -1),
        endLink: undefined,
      });
    }
    state.selectNode(line.id, null);
  };

  /** Detach a node from its element anchor without deleting the node. */
  const unlinkLineNode = (line: LineElement, index: number) => {
    const nodeLinks = Array.from(
      { length: line.nodes?.length ?? 0 },
      (_, i) => line.nodeLinks?.[i] ?? null,
    );
    if (!nodeLinks[index]) return;
    nodeLinks[index] = null;
    const state = useDocStore.getState();
    state.pushHistory();
    state.updateElement(line.id, {
      nodeLinks: nodeLinks.some(Boolean) ? nodeLinks : undefined,
    });
  };

  const unlinkLineEnd = (line: LineElement, which: 'start' | 'end') => {
    const link = which === 'start' ? line.startLink : line.endLink;
    if (!link) return;
    const state = useDocStore.getState();
    state.pushHistory();
    state.updateElement(line.id, which === 'start' ? { startLink: undefined } : { endLink: undefined });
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
          ['', '', ''],
          ['', '', ''],
          ['', '', ''],
        ],
        fontSize: 13,
        color: style.textColor,
        fill: p.background,
        stroke: p.ink,
        radius: 0,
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
    const docNow = useDocStore.getState().doc;
    const elements = docNow?.elements ?? [];
    const center = snapNodePoint(
      worldCenter(),
      nodeSnapTargets(elements, undefined, undefined, docNow?.scenes),
      view.zoom,
    ).point;
    const el = createWidget(kind, center, {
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
  const eraseAt = (point: Point, record: boolean) => {
    const state = useDocStore.getState();
    const doc = state.doc!;
    const radius = Math.max(2, style.eraserSize);
    const replacements: { removeId: string; elements: DocElement[] }[] = [];
    for (const el of doc.elements) {
      if (el.type !== 'stroke') continue;
      const pieces = splitStrokeByEraser(el, point, radius + el.size / 2);
      if (pieces === null) continue;
      replacements.push({
        removeId: el.id,
        elements: style.eraserMode === 'whole' ? [] : pieces,
      });
    }
    if (!replacements.length) return false;
    if (record) state.pushHistory();
    state.replaceElements(replacements);
    return true;
  };

  /* Nearest anchor in world space, matching the 44px connection-node hitbox. */
  const nearestAnchor = (point: Point, excludeId?: string | null) => {
    const current = useDocStore.getState().doc;
    if (!current) return null;
    const threshold = 22;
    let best: {
      id: string;
      anchor: AnchorId;
      distance: number;
      position: Point;
    } | null = null;
    for (const element of current.elements) {
      /* Lines and ink strokes are not connection targets. */
      if (
        element.id === excludeId ||
        element.type === 'line' ||
        element.type === 'stroke'
      ) {
        continue;
      }
      const bounds = elementBounds(element);
      for (const anchor of ANCHOR_IDS) {
        const position = anchorPoint(bounds, anchor);
        const distance = Math.hypot(point.x - position.x, point.y - position.y);
        if (distance <= threshold && (!best || distance < best.distance)) {
          best = { id: element.id, anchor, distance, position };
        }
      }
    }
    return best;
  };

  /** Attach or detach one line endpoint/node after dragging it. */
  const linkLinePoint = (
    line: LineElement,
    point: 'start' | 'end' | number,
    target: { id: string; anchor: AnchorId } | null,
  ) => {
    const state = useDocStore.getState();
    if (point === 'start' || point === 'end') {
      if (!target) {
        state.updateElement(
          line.id,
          point === 'start' ? { startLink: undefined } : { endLink: undefined },
        );
        return;
      }
      const element = state.doc?.elements.find((item) => item.id === target.id);
      if (!element || element.id === line.id || element.type === 'line' || element.type === 'stroke') {
        return;
      }
      const position = anchorPoint(elementBounds(element), target.anchor);
      if (line.vectorPoint) {
        state.updateElement(line.id, {
          x: Math.round(position.x),
          y: Math.round(position.y),
          w: 0,
          h: 0,
          startLink: { id: target.id, anchor: target.anchor },
        });
        return;
      }
      const oldX = line.x;
      const oldY = line.y;
      let x = line.x;
      let y = line.y;
      let w = line.w;
      let h = line.h;
      if (point === 'start') {
        x = Math.round(position.x);
        y = Math.round(position.y);
        w = Math.round(line.x + line.w - position.x);
        h = Math.round(line.y + line.h - position.y);
      } else {
        w = Math.round(position.x - line.x);
        h = Math.round(position.y - line.y);
      }
      const nodes = line.nodes?.map(
        ([nodeX, nodeY]) =>
          [Math.round(oldX + nodeX - x), Math.round(oldY + nodeY - y)] as [
            number,
            number,
          ],
      );
      state.updateElement(
        line.id,
        point === 'start'
          ? { x, y, w, h, nodes, startLink: { id: target.id, anchor: target.anchor } }
          : { w, h, nodes, endLink: { id: target.id, anchor: target.anchor } },
      );
      return;
    }

    const nodes = [...(line.nodes ?? [])];
    if (!nodes[point]) return;
    const nodeLinks = Array.from(
      { length: nodes.length },
      (_, index) => line.nodeLinks?.[index] ?? null,
    );
    if (!target) {
      nodeLinks[point] = null;
    } else {
      const element = state.doc?.elements.find((item) => item.id === target.id);
      if (!element || element.id === line.id || element.type === 'line' || element.type === 'stroke') {
        return;
      }
      const position = anchorPoint(elementBounds(element), target.anchor);
      nodes[point] = [
        Math.round(position.x - line.x),
        Math.round(position.y - line.y),
      ];
      nodeLinks[point] = { id: target.id, anchor: target.anchor };
    }
    state.updateElement(line.id, { nodes, nodeLinks });
  };

  /** Connect any unlinked line point that sits inside an anchor hitbox. */
  const linkLinePointsAtHitboxes = (lineId: string) => {
    const getLine = () => {
      const found = useDocStore.getState().doc?.elements.find((el) => el.id === lineId);
      return found?.type === 'line' ? found : null;
    };
    let line = getLine();
    if (!line) return;
    if (!line.startLink) {
      const nearest = nearestAnchor({ x: line.x, y: line.y }, line.id);
      if (nearest) {
        linkLinePoint(line, 'start', nearest);
        line = getLine();
        if (!line) return;
      }
    }
    if (!line.endLink) {
      const nearest = nearestAnchor({ x: line.x + line.w, y: line.y + line.h }, line.id);
      if (nearest) {
        linkLinePoint(line, 'end', nearest);
        line = getLine();
        if (!line) return;
      }
    }
    const nodes = line.nodes ?? [];
    for (let index = 0; index < nodes.length; index += 1) {
      if (line.nodeLinks?.[index]) continue;
      const [nodeX, nodeY] = nodes[index];
      const nearest = nearestAnchor({ x: line.x + nodeX, y: line.y + nodeY }, line.id);
      if (nearest) {
        linkLinePoint(line, index, nearest);
        line = getLine();
        if (!line) return;
      }
    }
  };

  /* pointer handlers --------------------------------------- */
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') {
      const others = activeTouches.current;
      activeTouches.current += 1;
      if (others > 0) return;
    }
    setSnapGuide(null);
    setActiveProp(null);
    setLinkPreview(null);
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
    let targetId = target.closest('[data-el-id]')?.getAttribute('data-el-id') ?? null;
    let anchorId = target.closest('[data-anchor]')?.getAttribute('data-anchor') as
      | AnchorId
      | null;
    /* The wrapper hitboxes overlap on small elements; snap to the truly
       nearest node instead of whichever wrapper happens to be on top. */
    if (anchorId && state.tool === 'vector') {
      const nearest = nearestAnchor(world);
      if (nearest) {
        targetId = nearest.id;
        anchorId = nearest.anchor;
      }
    }
    /* With a line selected, clicking an element connection node attaches the
       nearest line endpoint. This is the edit-later path for existing lines. */
    if (anchorId && targetId && state.tool === 'select') {
      const selectedLineElement = d.elements.find((el) =>
        state.selected.includes(el.id),
      );
      const selectedLine =
        selectedLineElement?.type === 'line' ? selectedLineElement : null;
      const nearest = selectedLine ? nearestAnchor(world, selectedLine.id) : null;
      if (selectedLine && nearest && selectedLine.id !== nearest.id) {
        const targetElement = d.elements.find((el) => el.id === nearest.id);
        if (targetElement) {
          const position = anchorPoint(elementBounds(targetElement), nearest.anchor);
          const start = { x: selectedLine.x, y: selectedLine.y };
          const end = {
            x: selectedLine.x + selectedLine.w,
            y: selectedLine.y + selectedLine.h,
          };
          const toStart = Math.hypot(position.x - start.x, position.y - start.y);
          const toEnd = Math.hypot(position.x - end.x, position.y - end.y);
          e.preventDefault();
          linkLinePoint(selectedLine, toStart <= toEnd ? 'start' : 'end', {
            id: nearest.id,
            anchor: nearest.anchor,
          });
          return;
        }
      }
    }
    /* The touch drag tool pans the canvas from anywhere, including widgets. */
    if (state.tool === 'drag') {
      e.preventDefault();
      try {
        stage.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic events have no active pointer to capture */
      }
      gesture.current = {
        kind: 'pan',
        startClient: { x: e.clientX, y: e.clientY },
        startView: { x: d.view.x, y: d.view.y, zoom: d.view.zoom },
      };
      return;
    }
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
      /* A widget opens its flyout, not the sidebar. */
      return;
    }
    const edgeHit = !!target.closest('[data-el-edge]');
    const currentTool = state.tool;

    /* With stylus-only drawing on iPad, a finger pans while a drawing tool is
       active instead of leaving a stroke. */
    if (
      e.pointerType === 'touch' &&
      isStylusOnlyOnIpad() &&
      (currentTool === 'pen' ||
        currentTool === 'marker' ||
        currentTool === 'eraser' ||
        currentTool === 'shape' ||
        currentTool === 'vector')
    ) {
      stage.setPointerCapture(e.pointerId);
      gesture.current = {
        kind: 'pan',
        startClient: { x: e.clientX, y: e.clientY },
        startView: { x: d.view.x, y: d.view.y, zoom: d.view.zoom },
      };
      return;
    }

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
      /* Laser points live in the document, so they move with a pan. */
      const point = toWorld(e.clientX, e.clientY);
      window.clearTimeout(laserTimer.current);
      try {
        stage.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic events have no active pointer to capture */
      }
      const strokeId = ++laserSeq.current;
      const points = [point];
      const stroke = { id: strokeId, points };
      gesture.current = { kind: 'laser', strokeId, points };
      setLaserFading(false);
      setLaser(style.laserMode === 'point' ? [stroke] : [...laser, stroke]);
      if (collabFile) {
        const clientX = rect.left + point.x * d.view.zoom + d.view.x;
        const clientY = rect.top + point.y * d.view.zoom + d.view.y;
        publishLaser(
          collabFile,
          clientX / Math.max(1, window.innerWidth),
          clientY / Math.max(1, window.innerHeight),
          style.laserMode,
          strokeId,
        );
      }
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
        /* Edge clicks always reveal the inspector. Text and media have no
           inner controls, so their whole body can do the same. Shapes keep
           the sidebar closed until the user opens it. */
        const openOnBody = hit.type !== 'widget' && hit.type !== 'shape';
        /* Lines and vectors keep the sidebar closed; their handles and
           contexts carry the controls. */
        if (
          (edgeHit || openOnBody) &&
          hit.type !== 'widget' &&
          hit.type !== 'line' &&
          !state.inspectorOpen
        )
          state.toggleInspector();
        const movingIds = moveWithContents(d.elements, ids);
        const positions = new Map<string, Point>();
        for (const el of d.elements) {
          if (movingIds.has(el.id)) positions.set(el.id, { x: el.x, y: el.y });
        }
        stage.setPointerCapture(e.pointerId);
        gesture.current = {
          kind: 'drag',
          startWorld: world,
          positions,
          startBounds: selectionBounds(d.elements.filter((el) => movingIds.has(el.id))),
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
      if (selectionMode === 'rect') {
        const ratio = selectionRatioFor(selectionRatioId);
        state.select([]);
        stage.setPointerCapture(e.pointerId);
        gesture.current = {
          kind: 'marquee',
          start: world,
          current: world,
          ratio,
          constrained: e.shiftKey,
        };
        setMarquee(selectionRect(world, world, e.shiftKey, ratio));
        return;
      }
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
        try {
          stage.setPointerCapture(e.pointerId);
        } catch {
          /* synthetic events have no active pointer to capture */
        }
        const element = targetId
          ? d.elements.find((item) => item.id === targetId)
          : null;
        const rawStart =
          element && anchorId ? anchorPoint(elementBounds(element), anchorId) : world;
        const nearestStart = nearestAnchor(rawStart);
        const placedStart = nearestStart
          ? { point: nearestStart.position, guide: null }
          : snapNodePoint(
              rawStart,
              nodeSnapTargets(d.elements, undefined, undefined, d.scenes),
              view.zoom,
            );
        const start = placedStart.point;
        setSnapGuide(placedStart.guide);
        gesture.current = {
          kind: 'line',
          start,
          fromId: nearestStart?.id ?? targetId,
          fromAnchor: nearestStart?.anchor ?? anchorId ?? undefined,
        };
        setDraftLine({ x: start.x, y: start.y, w: 0, h: 0 });
        return;
      }

      const previous = points[points.length - 1];
      /* Ignore a duplicate click on the last anchor. */
      if (
        previous &&
        Math.hypot(world.x - previous.x, world.y - previous.y) < 4 / Math.max(0.01, view.zoom)
      )
        return;
      /* Tapping adds a point on release. Holding and dragging from the last
         point extends the path like a line gesture. */
      try {
        stage.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic events have no active pointer to capture */
      }
      gesture.current = {
        kind: 'line',
        start: previous,
        fromId: null,
        appendToVector: true,
      };
      setVectorCursor(
        snapNodePoint(
          world,
          [...nodeSnapTargets(d.elements, undefined, undefined, d.scenes), ...points],
          view.zoom,
        ).point,
      );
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
      gesture.current = { kind: 'erase', recorded: eraseAt(world, true) };
      return;
    }

    if (currentTool === 'shape') {
      stage.setPointerCapture(e.pointerId);
      const startSnap = snapNodePoint(
        world,
        nodeSnapTargets(d.elements, undefined, undefined, d.scenes),
        view.zoom,
      );
      const start = startSnap.point;
      gesture.current = { kind: 'shape', start, shape: style.shape };
      setDraftRect({ x: start.x, y: start.y, w: 0, h: 0 });
      setSnapGuide(startSnap.guide);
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

  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    const state = useDocStore.getState();
    const world = toWorld(e.clientX, e.clientY);
    updateCursor(world);
    if (collabFile) {
      const now = performance.now();
      if (now - collabCursorSentAt.current > 45) {
        collabCursorSentAt.current = now;
        const width = Math.max(
          1,
          document.documentElement.clientWidth || window.innerWidth,
        );
        const height = Math.max(
          1,
          document.documentElement.clientHeight || window.innerHeight,
        );
        publishCursor(
          collabFile,
          e.clientX / width,
          e.clientY / height,
          { space: 'canvas', x: world.x, y: world.y },
        );
      }
    }

    if (g && (g.kind === 'endpoint' || g.kind === 'line-node')) {
      const nearest = nearestAnchor(world, g.start.id);
      setLinkPreview((previous) => {
        if (!nearest) return previous ? null : previous;
        if (previous?.id === nearest.id && previous.anchor === nearest.anchor) {
          return previous;
        }
        return { id: nearest.id, anchor: nearest.anchor };
      });
    } else if (linkPreview) {
      setLinkPreview(null);
    }

    if (!g && state.tool === 'vector') {
      const d = state.doc;
      if (d) {
        const snapped = snapNodePoint(
          world,
          [
            ...nodeSnapTargets(d.elements, undefined, undefined, d.scenes),
            ...(vectorDraftRef.current ?? []),
          ],
          d.view.zoom,
        );
        setVectorCursor(snapped.point);
        setSnapGuide(snapped.guide);
      } else {
        setVectorCursor(world);
      }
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
        const d = state.doc!;
        const movingIds = new Set(g.positions.keys());
        /* Widgets, shapes and text boxes move freely in 1px steps instead of
           snapping to the grid. */
        const freeDrag =
          movingIds.size > 0 &&
          d.elements
            .filter((el) => movingIds.has(el.id))
            .every(
              (el) => el.type === 'widget' || el.type === 'shape' || el.type === 'note',
            );
        let snappedX: number;
        let snappedY: number;
        let guideOverride: SnapGuide | null;
        if (freeDrag) {
          const movingElements = d.elements.filter((el) => movingIds.has(el.id));
          const boxes = movingElements.map((el) => {
            const b = elementBounds(el);
            return { x: b.x + dx, y: b.y + dy, w: b.w, h: b.h };
          });
          const nodeSnap = snapBoxesToNodes(
            boxes,
            nodeSnapTargets(d.elements, undefined, movingIds, d.scenes),
            d.view.zoom,
          );
          const totalX = g.startBounds.x + dx + nodeSnap.dx;
          const totalY = g.startBounds.y + dy + nodeSnap.dy;
          snappedX = nodeSnap.guide?.x ? totalX : Math.round(totalX);
          snappedY = nodeSnap.guide?.y ? totalY : Math.round(totalY);
          guideOverride = nodeSnap.guide;
        } else {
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
          snappedX = snapped.x;
          snappedY = snapped.y;
          guideOverride = snapped.guide;
        }
        setSnapGuide(guideOverride);
        const ndx = snappedX - g.startBounds.x;
        const ndy = snappedY - g.startBounds.y;
        const moving = new Set(g.positions.keys());
        for (const [id, pos] of g.positions) {
          const current = d.elements.find((el) => el.id === id);
          /* A linked line follows its anchor instead of moving twice. */
          if (
            current?.type === 'line' &&
            ((current.startLink && moving.has(current.startLink.id)) ||
              (current.endLink && moving.has(current.endLink.id)) ||
              (current.nodeLinks?.some((link) => link && moving.has(link.id)) ?? false))
          ) {
            continue;
          }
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
      case 'marquee': {
        g.current = world;
        g.constrained = e.shiftKey;
        setMarquee(selectionRect(g.start, world, e.shiftKey, g.ratio));
        break;
      }
      case 'laser': {
        const rect = stageRef.current?.getBoundingClientRect();
        if (!rect) break;
        const native = e.nativeEvent;
        const coalesced =
          typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
        const samples = coalesced.length ? coalesced : [native];
        let changed = false;
        for (const sample of samples) {
          const point = toWorld(sample.clientX, sample.clientY);
          const last = g.points[g.points.length - 1];
          if (Math.hypot(point.x - last.x, point.y - last.y) <= 0.6) continue;
          if (style.laserMode === 'point') {
            g.points = [point];
            changed = true;
          } else {
            const next = [...g.points, point];
            g.points = style.laserMode === 'capped' ? capLaserTrail(next) : next;
            changed = true;
          }
        }
        if (changed) {
          setLaser((current) =>
            style.laserMode === 'point'
              ? [{ id: g.strokeId, points: g.points }]
              : current.map((stroke) =>
                  stroke.id === g.strokeId ? { ...stroke, points: g.points } : stroke,
                ),
          );
          const now = performance.now();
          if (collabFile && now - laserSentAt.current > 35) {
            laserSentAt.current = now;
            const last = g.points[g.points.length - 1];
            const view = useDocStore.getState().doc?.view ?? { x: 0, y: 0, zoom: 1 };
            publishLaser(
              collabFile,
              (rect.left + last.x * view.zoom + view.x) / Math.max(1, window.innerWidth),
              (rect.top + last.y * view.zoom + view.y) / Math.max(1, window.innerHeight),
              style.laserMode,
              g.strokeId,
            );
          }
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
        const d = state.doc;
        const snapped = d
          ? snapNodePoint(world, nodeSnapTargets(d.elements, undefined, undefined, d.scenes), d.view.zoom)
          : { point: world, guide: null };
        setSnapGuide(snapped.guide);
        let point = snapped.point;
        if (e && e.shiftKey) {
          const side = Math.max(
            Math.abs(point.x - g.start.x),
            Math.abs(point.y - g.start.y),
          );
          point = {
            x: g.start.x + (point.x >= g.start.x ? side : -side),
            y: g.start.y + (point.y >= g.start.y ? side : -side),
          };
        }
        setDraftRect({
          x: Math.min(g.start.x, point.x),
          y: Math.min(g.start.y, point.y),
          w: Math.abs(point.x - g.start.x),
          h: Math.abs(point.y - g.start.y),
        });
        break;
      }
      case 'line': {
        const d = state.doc;
        const snapped = d
          ? snapNodePoint(
              world,
              [
                ...nodeSnapTargets(d.elements, undefined, undefined, d.scenes),
                ...(vectorDraftRef.current ?? []),
              ],
              d.view.zoom,
            )
          : { point: world, guide: null };
        setSnapGuide(snapped.guide);
        if (g.appendToVector) {
          setVectorCursor(snapped.point);
          break;
        }
        setDraftLine({
          x: g.start.x,
          y: g.start.y,
          w: snapped.point.x - g.start.x,
          h: snapped.point.y - g.start.y,
        });
        break;
      }
      case 'erase': {
        if (g.recorded) eraseAt(world, false);
        else g.recorded = eraseAt(world, true);
        break;
      }
      case 'resize': {
        const resizeEl = state.doc?.elements.find((el) => el.id === g.id);
        const squareResize =
          e.shiftKey && (resizeEl?.type === 'shape' || resizeEl?.type === 'widget');
        if (g.rotation) {
          const sx = g.corner.includes('e') ? 1 : -1;
          const sy = g.corner.includes('s') ? 1 : -1;
          const startCenter = {
            x: g.start.x + g.start.w / 2,
            y: g.start.y + g.start.h / 2,
          };
          const delta = rotateVector(
            world.x - g.startWorld.x,
            world.y - g.startWorld.y,
            -g.rotation,
          );
          let width = Math.max(16, g.start.w + sx * delta.x);
          let height = Math.max(16, g.start.h + sy * delta.y);
          if (squareResize) {
            const side = Math.max(width, height);
            width = side;
            height = side;
          }
          const fixedWorld = rotatePoint(
            {
              x: startCenter.x - (sx * g.start.w) / 2,
              y: startCenter.y - (sy * g.start.h) / 2,
            },
            startCenter,
            g.rotation,
          );
          const offset = rotateVector((sx * width) / 2, (sy * height) / 2, g.rotation);
          const cx = fixedWorld.x + offset.x;
          const cy = fixedWorld.y + offset.y;
          state.updateElement(g.id, {
            x: Math.round(cx - width / 2),
            y: Math.round(cy - height / 2),
            w: Math.max(16, Math.round(width)),
            h: Math.max(16, Math.round(height)),
          });
          break;
        }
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
        const nodeTargets = nodeSnapTargets(d.elements, undefined, new Set([g.id]), d.scenes);
        const crossY = (top + bottom) / 2;
        const crossX = (left + right) / 2;
        if (g.corner.includes('w')) {
          const node = snapNodeAxis(left, 'x', nodeTargets, d.view.zoom, crossY);
          if (node) {
            left = node.value;
            if (node.guide.x) guide.x = node.guide.x;
          } else {
            const edge = snapEdge(left, scenes, 'x', d.view.zoom);
            left = edge.value;
            if (edge.guide?.x) guide.x = edge.guide.x;
          }
        }
        if (g.corner.includes('e')) {
          const node = snapNodeAxis(right, 'x', nodeTargets, d.view.zoom, crossY);
          if (node) {
            right = node.value;
            if (node.guide.x) guide.x = node.guide.x;
          } else {
            const edge = snapEdge(right, scenes, 'x', d.view.zoom);
            right = edge.value;
            if (edge.guide?.x) guide.x = edge.guide.x;
          }
        }
        if (g.corner.includes('n')) {
          const node = snapNodeAxis(top, 'y', nodeTargets, d.view.zoom, crossX);
          if (node) {
            top = node.value;
            if (node.guide.y) guide.y = node.guide.y;
          } else {
            const edge = snapEdge(top, scenes, 'y', d.view.zoom);
            top = edge.value;
            if (edge.guide?.y) guide.y = edge.guide.y;
          }
        }
        if (g.corner.includes('s')) {
          const node = snapNodeAxis(bottom, 'y', nodeTargets, d.view.zoom, crossX);
          if (node) {
            bottom = node.value;
            if (node.guide.y) guide.y = node.guide.y;
          } else {
            const edge = snapEdge(bottom, scenes, 'y', d.view.zoom);
            bottom = edge.value;
            if (edge.guide?.y) guide.y = edge.guide.y;
          }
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
        if (squareResize) {
          const side = Math.max(box.w, box.h);
          const anchorRight = box.x + box.w;
          const anchorBottom = box.y + box.h;
          if (g.corner.includes('w')) box.x = anchorRight - side;
          if (g.corner.includes('n')) box.y = anchorBottom - side;
          box.w = side;
          box.h = side;
        }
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
        const d = state.doc!;
        const exclude = new Set([`${el.id}:${g.which === 'start' ? 's' : 'e'}`]);
        const snapped = snapNodePoint(
          world,
          nodeSnapTargets(d.elements, exclude, undefined, d.scenes),
          d.view.zoom,
        );
        setSnapGuide(snapped.guide);
        if (g.which === 'start') {
          const x = Math.round(snapped.point.x);
          const y = Math.round(snapped.point.y);
          const dx = x - el.x;
          const dy = y - el.y;
          const nodes = el.nodes?.length
            ? el.nodes.map(([nx, ny]) => [nx - dx, ny - dy] as [number, number])
            : undefined;
          state.updateElement(el.id, {
            x,
            y,
            w: Math.round(el.x + el.w - x),
            h: Math.round(el.y + el.h - y),
            ...(nodes ? { nodes } : {}),
          });
        } else {
          state.updateElement(el.id, {
            w: Math.round(snapped.point.x - el.x),
            h: Math.round(snapped.point.y - el.y),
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
        const d = state.doc!;
        const nodes = [...(el.nodes ?? [])];
        const exclude = new Set([`${el.id}:n${g.index}`]);
        const snapped = snapNodePoint(
          world,
          nodeSnapTargets(d.elements, exclude, undefined, d.scenes),
          d.view.zoom,
        );
        setSnapGuide(snapped.guide);
        nodes[g.index] = [
          Math.round(snapped.point.x - el.x),
          Math.round(snapped.point.y - el.y),
        ];
        state.updateElement(el.id, { nodes });
        break;
      }
      case 'radius': {
        /* Dragging the round handle inward grows the corner radius. */
        const max = Math.floor(Math.min(g.box.w, g.box.h) / 2);
        const local = rotateVector(
          world.x - g.startWorld.x,
          world.y - g.startWorld.y,
          -g.rotation,
        );
        const next = clamp(Math.round(g.radius - local.x), 0, max);
        state.updateElement(g.id, { radius: next, cornerRadii: undefined });
        break;
      }
      case 'corner-radius': {
        const max = Math.floor(Math.min(g.box.w, g.box.h) / 2);
        const cornerX = g.index === 0 || g.index === 3 ? g.box.x : g.box.x + g.box.w;
        const cornerY = g.index < 2 ? g.box.y : g.box.y + g.box.h;
        const inwardX = g.box.x + g.box.w / 2 - cornerX;
        const inwardY = g.box.y + g.box.h / 2 - cornerY;
        const length = Math.hypot(inwardX, inwardY) || 1;
        const local = rotateVector(
          world.x - g.startWorld.x,
          world.y - g.startWorld.y,
          -g.rotation,
        );
        const delta = (local.x * inwardX + local.y * inwardY) / length;
        const radii = [...g.radii];
        radii[g.index] = clamp(Math.round(g.radii[g.index] + delta), 0, max);
        state.updateElement(g.id, {
          cornerRadii: radii as [number, number, number, number],
          radius: Math.max(...radii),
        });
        break;
      }
      case 'star-ratio': {
        const el = g.start;
        const local = rotatePoint(
          world,
          { x: el.x + el.w / 2, y: el.y + el.h / 2 },
          -(el.rotation ?? 0),
        );
        const next = clamp(
          (el.y + el.h / 2 - local.y) / Math.max(1, el.h / 2),
          0.08,
          0.95,
        );
        state.updateElement(el.id, { starRatio: Number(next.toFixed(2)) });
        break;
      }
      case 'gear-ratio': {
        const el = g.start;
        const local = rotatePoint(
          world,
          { x: el.x + el.w / 2, y: el.y + el.h / 2 },
          -(el.rotation ?? 0),
        );
        const next = clamp(
          (el.y + el.h / 2 - local.y) / Math.max(1, el.h / 2),
          0.35,
          0.92,
        );
        state.updateElement(el.id, { gearRatio: Number(next.toFixed(2)) });
        break;
      }
      case 'arrow-ratio': {
        const el = g.start;
        const local = rotatePoint(
          world,
          { x: el.x + el.w / 2, y: el.y + el.h / 2 },
          -(el.rotation ?? 0),
        );
        const next = clamp(
          ((el.y + el.h / 2 - local.y) / Math.max(1, el.h)) * 2,
          0.08,
          0.68,
        );
        state.updateElement(el.id, { arrowRatio: Number(next.toFixed(2)) });
        break;
      }
      case 'moon-phase': {
        const el = g.start;
        const local = rotatePoint(
          world,
          { x: el.x + el.w / 2, y: el.y + el.h / 2 },
          -(el.rotation ?? 0),
        );
        const next = clamp((local.x - el.x) / Math.max(1, el.w), 0.03, 0.97);
        state.updateElement(el.id, { moonPhase: Number(next.toFixed(2)) });
        break;
      }
      case 'flag-amplitude': {
        const el = g.start;
        const local = rotatePoint(
          world,
          { x: el.x + el.w / 2, y: el.y + el.h / 2 },
          -(el.rotation ?? 0),
        );
        const next = clamp(
          (local.y - (el.y + el.h * 0.16)) / Math.max(1, el.h * 0.215),
          0,
          1,
        );
        state.updateElement(el.id, { flagAmplitude: Number(next.toFixed(2)) });
        break;
      }
      case 'speech-tail': {
        const el = g.start;
        const local = rotatePoint(
          world,
          { x: el.x + el.w / 2, y: el.y + el.h / 2 },
          -(el.rotation ?? 0),
        );
        const current = el.speechTail ?? DEFAULT_SPEECH_TAIL;
        const x = (local.x - el.x) / Math.max(1, el.w);
        const next: SpeechTail = {
          left: current.left,
          right: current.right,
          tip: [current.tip[0], current.tip[1]],
        };
        if (g.point === 'left') {
          next.left = Number(clamp(x, 0.02, Math.max(0.02, current.right - 0.04)).toFixed(3));
        } else if (g.point === 'right') {
          next.right = Number(
            clamp(x, Math.min(0.98, current.left + 0.04), 0.98).toFixed(3),
          );
        } else {
          next.tip = [
            Number(clamp(x, 0.02, 0.98).toFixed(3)),
            Number(
              clamp((local.y - el.y) / Math.max(1, el.h), 0.8, 1).toFixed(3),
            ),
          ];
        }
        state.updateElement(el.id, { speechTail: next });
        break;
      }
      case 'thought-bubble': {
        const el = g.start;
        const local = rotatePoint(
          world,
          { x: el.x + el.w / 2, y: el.y + el.h / 2 },
          -(el.rotation ?? 0),
        );
        const current = el.thoughtBubbles ?? DEFAULT_THOUGHT_BUBBLES;
        const next: ThoughtBubbles = [
          [current[0][0], current[0][1]],
          [current[1][0], current[1][1]],
        ];
        const x = clamp((local.x - el.x) / Math.max(1, el.w), 0.02, 0.98);
        const y = clamp((local.y - el.y) / Math.max(1, el.h), 0.02, 0.98);
        next[g.index] = [Number(x.toFixed(3)), Number(y.toFixed(3))];
        state.updateElement(el.id, { thoughtBubbles: next });
        break;
      }
      case 'shape-count': {
        const el = g.start;
        /* The node travels over 40% of the width for 3…20 points, so its
           movement matches the pointer during the drag. */
        const step = Math.max(4, (el.w * 0.4) / 17);
        const delta = rotateVector(
          world.x - g.startWorld.x,
          world.y - g.startWorld.y,
          -(el.rotation ?? 0),
        );
        const min = el.shape === 'prism' ? 5 : 3;
        let next = clamp(Math.round(el.sides + delta.x / step), min, 20);
        if (el.shape === 'nhedron') next = nearestPlatonicFaces(next);
        state.updateElement(el.id, { sides: next });
        break;
      }
      case 'shape-rotate': {
        const angle = Math.atan2(world.y - g.center.y, world.x - g.center.x);
        const delta = ((angle - g.startAngle) * 180) / Math.PI;
        state.updateElement(g.id, { rotation: snapRotation(g.startRotation + delta) });
        break;
      }
    }
  };

  const onPointerUp = (e?: React.PointerEvent<HTMLDivElement>) => {
    if (e?.pointerType === 'touch') {
      activeTouches.current = Math.max(0, activeTouches.current - 1);
    }
    setSnapGuide(null);
    setLinkPreview(null);
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    const state = useDocStore.getState();
    const doc = state.doc!;

    /* A plain click on a text element opens it for typing; dragging still
       moves it. */
    if (g.kind === 'drag' && !g.recorded && e) {
      const hit = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)
        ?.closest('[data-el-id]')
        ?.getAttribute('data-el-id');
      const el = hit ? doc.elements.find((item) => item.id === hit) : null;
      if (
        el?.type === 'note' &&
        state.selected.length === 1 &&
        state.selected[0] === el.id
      ) {
        state.pushHistory();
        setEditingId(el.id);
        return;
      }
    }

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
      case 'marquee': {
        setMarquee(null);
        const end = e ? toWorld(e.clientX, e.clientY) : g.current;
        const rect = selectionRect(g.start, end, e ? e.shiftKey : g.constrained, g.ratio);
        if (rect.w < 3 && rect.h < 3) break;
        if (sceneFromSelection) {
          addSceneFromRect(rect);
          break;
        }
        const ids = doc.elements
          .filter((el) => rectsIntersect(rect, elementBounds(el)))
          .map((el) => el.id);
        state.select(ids);
        if (ids.length && e) {
          setContextMenu({ x: e.clientX, y: e.clientY, selection: true });
        }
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
          color: g.tool === 'marker' ? style.markerColor : style.penColor,
          size: g.tool === 'marker' ? style.markerSize * 3 : style.penSize,
          mode: g.tool,
          alpha: g.tool === 'marker' ? style.markerAlpha : style.penAlpha,
          lineStyle: style.lineStyle,
          tip: g.tool === 'marker' ? style.markerTip : undefined,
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
        let end = e ? toWorld(e.clientX, e.clientY) : g.start;
        if (g.appendToVector) {
          const points = vectorDraft ?? [];
          if (!points.length) break;
          const first = points[0];
          const last = points[points.length - 1];
          const closeRadius = 12 / Math.max(0.01, view.zoom);
          if (
            points.length >= 3 &&
            Math.hypot(end.x - first.x, end.y - first.y) <= closeRadius
          ) {
            finishVector(true);
            break;
          }
          if (
            Math.hypot(end.x - last.x, end.y - last.y) >
            4 / Math.max(0.01, view.zoom)
          ) {
            const nearest = nearestAnchor(end);
            const placed = nearest
              ? { point: nearest.position, guide: null }
              : snapNodePoint(
                  end,
                  [...nodeSnapTargets(doc.elements, undefined, undefined, doc.scenes), ...points],
                  view.zoom,
                );
            const nextPoint = placed.point;
            const nextLink = nearest ? { id: nearest.id, anchor: nearest.anchor } : null;
            setVectorDraft([...points, nextPoint]);
            setVectorDraftLinks((current) => {
              const links = Array.from(
                { length: points.length },
                (_, index) => current[index] ?? null,
              );
              links.push(nextLink);
              return links;
            });
            setVectorCursor(nextPoint);
          } else {
            setVectorCursor(null);
          }
          break;
        }
        const target = e
          ? (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)
          : null;
        let toId =
          target?.closest('[data-el-id]')?.getAttribute('data-el-id') ?? null;
        let toAnchor = target?.closest('[data-anchor]')?.getAttribute('data-anchor') as
          | AnchorId
          | null;
        const toElement = toId
          ? doc.elements.find((element) => element.id === toId)
          : null;
        if (toElement?.type === 'line' || toElement?.type === 'stroke') {
          toId = null;
          toAnchor = null;
        }
        const nearestTo = nearestAnchor(end, g.fromId);
        if (nearestTo) {
          toId = nearestTo.id;
          toAnchor = nearestTo.anchor;
          end = nearestTo.position;
        } else {
          end = snapNodePoint(
            end,
            nodeSnapTargets(doc.elements, undefined, undefined, doc.scenes),
            view.zoom,
          ).point;
        }
        const startLink =
          g.fromId && g.fromAnchor
            ? { id: g.fromId, anchor: g.fromAnchor }
            : undefined;
        const endLink =
          toId && toAnchor && toId !== g.fromId
            ? { id: toId, anchor: toAnchor }
            : undefined;
        if (Math.hypot(end.x - g.start.x, end.y - g.start.y) > 6) {
          createLine(g.start, end, { startLink, endLink });
        } else {
          /* A plain click starts a point or an open multi-point path. */
          setVectorDraft([g.start]);
          setVectorDraftLinks([startLink ?? null]);
          setVectorCursor(g.start);
        }
        break;
      }
      case 'drag': {
        if (g.recorded) {
          for (const id of g.positions.keys()) linkLinePointsAtHitboxes(id);
        }
        break;
      }
      case 'endpoint': {
        if (!e) break;
        const line = doc.elements.find((el) => el.id === g.id);
        if (!line || line.type !== 'line') break;
        const nearest = nearestAnchor(toWorld(e.clientX, e.clientY), line.id);
        linkLinePoint(line, g.which, nearest);
        break;
      }
      case 'line-node': {
        if (!e) break;
        const line = doc.elements.find((el) => el.id === g.id);
        if (!line || line.type !== 'line') break;
        const nearest = nearestAnchor(toWorld(e.clientX, e.clientY), line.id);
        linkLinePoint(line, g.index, nearest);
        break;
      }
      case 'erase': {
        break;
      }
      case 'laser': {
        /* Fade the drawing for one second after the pointer is released,
           while another stroke can still be added during the fade. */
        window.clearTimeout(laserTimer.current);
        setLaserFading(true);
        if (collabFile) publishLaserEnd(collabFile);
        laserTimer.current = window.setTimeout(() => {
          setLaser([]);
          setLaserFading(false);
          if (collabFile) publishLaserClear(collabFile);
        }, 1000);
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
    const target = e.target as HTMLElement;
    /* The scene name tab above a frame and the selected scene border open
       the scene menu instead of the canvas or element menu. */
    const sceneHit =
      target.closest('[data-scene-label]')?.closest('[data-scene-id]') ??
      target.closest('.scene-selection[data-scene-id]');
    const sceneHitId = sceneHit?.getAttribute('data-scene-id');
    if (sceneHitId) {
      useDocStore.getState().selectScene(sceneHitId);
      setContextMenu({ x: e.clientX, y: e.clientY, scene: { id: sceneHitId } });
      return;
    }
    const nodeAttr = target
      .closest('[data-line-node]')
      ?.getAttribute('data-line-node');
    if (nodeAttr) {
      const [id, rawIndex] = nodeAttr.split(':');
      const index = Number(rawIndex);
      if (id && Number.isFinite(index)) {
        useDocStore.getState().selectNode(id, index);
        setContextMenu({ x: e.clientX, y: e.clientY, lineNode: { id, index } });
        return;
      }
    }
    const endAttr = target.closest('[data-line-end]')?.getAttribute('data-line-end');
    if (endAttr) {
      const [id, which] = endAttr.split(':');
      if (id && (which === 'start' || which === 'end')) {
        useDocStore.getState().select([id]);
        setContextMenu({ x: e.clientX, y: e.clientY, lineEnd: { id, which } });
        return;
      }
    }
    /* A right-click near a node of the selected line/vector belongs to that
       node, not to the element menu. The handle is small, so this also covers
       right-clicks just beside it and zoomed out. */
    const state = useDocStore.getState();
    const targetElId = target.closest('[data-el-id]')?.getAttribute('data-el-id') ?? null;
    const singleId = state.selected.length === 1 ? state.selected[0] : null;
    const singleLine =
      singleId && state.doc
        ? state.doc.elements.find((el) => el.id === singleId)
        : null;
    if (
      singleLine?.type === 'line' &&
      !singleLine.vectorPoint &&
      targetElId === singleLine.id
    ) {
      const world = toWorld(e.clientX, e.clientY);
      const reach = 14 / Math.max(0.01, state.doc?.view.zoom ?? 1);
      let bestNode: { index: number; distance: number } | null = null;
      const nodes = singleLine.nodes ?? [];
      const nodeCandidates = nodes.map(([nx, ny], index) => ({
        index,
        x: singleLine.x + nx,
        y: singleLine.y + ny,
      }));
      if (nodes.length > 0) {
        nodeCandidates.push(
          { index: -1, x: singleLine.x, y: singleLine.y },
          {
            index: nodes.length,
            x: singleLine.x + singleLine.w,
            y: singleLine.y + singleLine.h,
          },
        );
      }
      for (const candidate of nodeCandidates) {
        const distance = Math.hypot(candidate.x - world.x, candidate.y - world.y);
        if (distance <= reach && (!bestNode || distance < bestNode.distance)) {
          bestNode = { index: candidate.index, distance };
        }
      }
      if (bestNode) {
        const index = bestNode.index;
        state.selectNode(singleLine.id, index);
        setContextMenu({
          x: e.clientX,
          y: e.clientY,
          lineNode: { id: singleLine.id, index },
        });
        return;
      }
      const ends: { which: 'start' | 'end'; x: number; y: number }[] = [];
      if (singleLine.startLink) {
        ends.push({ which: 'start', x: singleLine.x, y: singleLine.y });
      }
      if (singleLine.endLink) {
        ends.push({
          which: 'end',
          x: singleLine.x + singleLine.w,
          y: singleLine.y + singleLine.h,
        });
      }
      let bestEnd: { which: 'start' | 'end'; distance: number } | null = null;
      for (const end of ends) {
        const distance = Math.hypot(end.x - world.x, end.y - world.y);
        if (distance <= reach && (!bestEnd || distance < bestEnd.distance)) {
          bestEnd = { which: end.which, distance };
        }
      }
      if (bestEnd) {
        const which = bestEnd.which;
        state.select([singleLine.id]);
        setContextMenu({
          x: e.clientX,
          y: e.clientY,
          lineEnd: { id: singleLine.id, which },
        });
        return;
      }
    }
    /* The vector tool owns right-clicks on elements so its line-end menus do
       not clash with the element context menu. */
    if (useDocStore.getState().tool === 'vector') {
      setContextMenu(null);
      return;
    }
    const targetId = targetElId;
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
    const pad = notePad(el);
    const next: Partial<NoteElement> = {
      text,
      h: Math.max(el.h, scrollHeight + pad.y * 2),
    };
    if (el.rich?.length) next.rich = rebaseRich(el.rich, el.text, text);
    useDocStore.getState().updateElement(id, next);
    setEditingId((current) => (current === id ? null : current));
  };

  const commitShapeText = (id: string, text: string) => {
    const el = useDocStore.getState().doc?.elements.find((x) => x.id === id);
    if (!el || el.type !== 'shape') return;
    if ((el.text ?? '') !== text) useDocStore.getState().updateElement(id, { text });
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

  const commitTable = (
    id: string,
    rows: string[][],
    cellRich?: (NoteTextRange[] | null)[][],
  ) => {
    useDocStore.getState().updateElement(id, { rows, cellRich });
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

  /* Elements inside a folded minimizable shape stay hidden until it opens.
     The folded frame itself also disappears: only its + button remains. */
  const hiddenByMinimizable = new Set<string>();
  const collapsedMinimizable = new Set<string>();
  for (const el of doc.elements) {
    if (isMinimizableContainer(el) && el.collapsed) {
      collapsedMinimizable.add(el.id);
      for (const id of el.contentIds ?? []) hiddenByMinimizable.add(id);
    }
  }
  const visibleElements = doc.elements.filter(
    (el) => !hiddenByMinimizable.has(el.id) && !collapsedMinimizable.has(el.id),
  );
  const selectedEls = visibleElements.filter((el) => selected.includes(el.id));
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

  const singleRotation = single?.type === 'shape' ? (single.rotation ?? 0) : 0;
  const selCenter = selBounds
    ? { x: selBounds.x + selBounds.w / 2, y: selBounds.y + selBounds.h / 2 }
    : null;
  const rotSel = (point: Point): Point =>
    selCenter ? rotatePoint(point, selCenter, singleRotation) : point;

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

  /* Ink elements (strokes and lines) live in SVG while shapes and widgets are
     DOM nodes. Grouping consecutive ink elements keeps document order, so a
     shape never sits above a drawing that comes after it. */
  const renderInkElement = (el: StrokeElement | LineElement) => {
    if (el.type === 'stroke') {
      return <InkStroke key={el.id} element={el} />;
    }
    if (el.vectorPoint) {
      return (
        <g key={el.id}>
          <circle
            cx={el.x}
            cy={el.y}
            r={vectorPointRadius(el) + 8 / Math.max(0.01, view.zoom)}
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
            opacity={el.colorAlpha ?? 1}
            style={{ pointerEvents: 'none' }}
          />
        </g>
      );
    }
    const g = lineGeometry(el);
    const visiblePath = lineRenderPath(el);
    const arrows = lineArrowDirections(el);
    return (
      <g
        key={el.id}
        style={{
          pointerEvents: 'none',
          filter:
            el.shadowColor &&
            el.shadowColor !== 'transparent' &&
            (el.shadowRadius ?? 0) > 0
              ? `drop-shadow(0 0 ${el.shadowRadius}px ${withAlpha(el.shadowColor, el.shadowAlpha ?? 1)})`
              : undefined,
        }}
        opacity={el.colorAlpha ?? 1}
      >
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
          d={visiblePath}
          fill={el.closed && el.fill && el.fill !== 'transparent' ? el.fill : 'none'}
          stroke={el.color}
          strokeWidth={el.width}
          strokeDasharray={dashArray(lineStyleOf(el), el.width)}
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
  };

  const renderHtmlElement = (el: DocElement): ReactNode => {
    if (el.type === 'shape') {
      return (
        <ShapeView
          key={el.id}
          el={el}
          editing={editingId === el.id}
          defaultFont={doc.defaultFont}
          onCommit={(text) => commitShapeText(el.id, text)}
        />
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
          defaultFont={doc.defaultFont}
          onCommit={(rows, cellRich) => commitTable(el.id, rows, cellRich)}
          onPatch={(patch, record) =>
            useDocStore.getState().updateElement(el.id, patch, record)
          }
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
      /* A widget can change itself, too: the source picker in the
         widget needs a way to write the file back. */
      return (
        <WidgetView
          key={el.id}
          el={el}
          onPatch={(patch) =>
            useDocStore.getState().updateElement(el.id, patch, true)
          }
        />
      );
    }
    return null;
  };

  const elementLayers: ReactNode[] = [];
  let inkRun: (StrokeElement | LineElement)[] = [];
  const flushInkRun = () => {
    if (!inkRun.length) return;
    const run = inkRun;
    inkRun = [];
    elementLayers.push(
      <svg key={`ink-${run[0].id}`} className="canvas-ink" width="1" height="1">
        {run.map(renderInkElement)}
      </svg>,
    );
  };
  for (const el of visibleElements) {
    if (el.type === 'stroke' || el.type === 'line') {
      inkRun.push(el);
      continue;
    }
    flushInkRun();
    const node = renderHtmlElement(el);
    if (node) elementLayers.push(node);
  }
  flushInkRun();

  const stageCursor =
    tool === 'eraser'
      ? 'none'
      : tool === 'drag'
        ? 'grab'
        : tool === 'pen' ||
          tool === 'marker' ||
          tool === 'vector' ||
          tool === 'shape' ||
          tool === 'laser' ||
          (tool === 'select' && selectionMode === 'rect')
        ? 'crosshair'
        : tool === 'note' || tool === 'text'
          ? 'text'
          : space
            ? 'grab'
            : 'default';

  const rulerX = rulers ? rulerTicks(view.x, view.zoom, stageSize.w) : [];
  const rulerY = rulers ? rulerTicks(view.y, view.zoom, stageSize.h) : [];
  const lastLaserStroke = laser[laser.length - 1];
  const laserTip = lastLaserStroke?.points[lastLaserStroke.points.length - 1];

  /* Canvas view options: the desktop chip at the bottom left and the same
     controls inside the mobile action bar. */
  const canvasZoomControls = (
    <>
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
      <button
        className={`iconbtn ${snapNodes ? 'on' : ''}`}
        onClick={() => setSnapNodes((value) => !value)}
        title={tx('Knoten-Rastung')}
        aria-pressed={snapNodes}
      >
        <Magnet />
      </button>
      <button
        className={`iconbtn ${snapGrid ? 'on' : ''}`}
        onClick={() => setSnapGrid((value) => !value)}
        title={tx('Raster-Rastung')}
        aria-pressed={snapGrid}
      >
        <LayoutGrid />
      </button>
      <button
        className={`iconbtn ${showGrid ? 'on' : ''}`}
        onClick={() => setShowGrid((value) => !value)}
        title={tx('Raster anzeigen')}
        aria-pressed={showGrid}
      >
        <Grid2x2 />
      </button>
      <span className="zoom-sep" />
      <span ref={coordRef} className="zoom-pos mono">
        x — · y —
      </span>
    </>
  );

  /* Actions of the selected elements, shared by the right-click menu and the
     selection settings menu. */
  const selectionActions = (close: () => void): ReactNode => (
    <>
      <button
        className="menu-item"
        onClick={() => {
          useDocStore.getState().duplicateSelected();
          close();
        }}
      >
        <Copy /> {tx('Duplizieren')}
      </button>
      <button
        className="menu-item"
        onClick={() => {
          useDocStore.getState().reorderSelected('front');
          close();
        }}
      >
        <ArrowUp /> {tx('Nach vorn')}
      </button>
      <button
        className="menu-item"
        onClick={() => {
          useDocStore.getState().reorderSelected('back');
          close();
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
              close();
            }}
          >
            <Table2 /> {tx('Zeile hinzufügen')}
          </button>
          <button
            className="menu-item"
            onClick={() => {
              useDocStore.getState().updateElement(single.id, addTableColumn(single), true);
              close();
            }}
          >
            <Table2 /> {tx('Spalte hinzufügen')}
          </button>
        </>
      )}
      {single && canBecomeMinimizable(single) && !single.minimizable && (
        <>
          <div className="menu-sep" />
          <button
            className="menu-item"
            onClick={() => {
              makeShapeMinimizable(single!.id);
              close();
            }}
          >
            <Minus /> {tx('Minimierbares aus Form erstellen')}
          </button>
        </>
      )}
      {single?.type === 'shape' &&
        (![
          'rect',
          'ellipse',
          'triangle',
          'drop',
          'heart',
          'scrollHorizontal',
          'star',
          'ngon',
          'trapezoid',
          'gear',
        ].includes(single.shape) ||
          !['rect', 'ellipse', 'arrow', 'moon', 'gear'].includes(single.shape)) && (
          <>
            <div className="menu-sep" />
            {![
              'rect',
              'ellipse',
              'triangle',
              'drop',
              'heart',
              'scrollHorizontal',
              'star',
              'ngon',
              'trapezoid',
              'gear',
            ].includes(single.shape) && (
              <button
                className="menu-item"
                onClick={() => {
                  useDocStore
                    .getState()
                    .updateElement(single.id, { flipX: !single.flipX }, true);
                  close();
                }}
              >
                <MoveHorizontal /> {tx('Horizontal spiegeln')}
              </button>
            )}
            {!['rect', 'ellipse', 'arrow', 'moon', 'gear'].includes(single.shape) && (
              <button
                className="menu-item"
                onClick={() => {
                  useDocStore
                    .getState()
                    .updateElement(single.id, { flipY: !single.flipY }, true);
                  close();
                }}
              >
                <MoveVertical /> {tx('Vertikal spiegeln')}
              </button>
            )}
          </>
        )}
      <div className="menu-sep" />
      {(() => {
        const animEl = single ?? selectedEls[0];
        if (!animEl) return null;
        const setAnim = (patch: Partial<DocElement>, record = false) => {
          const store = useDocStore.getState();
          if (record) store.pushHistory();
          for (const id of store.selected) store.updateElement(id, patch, false);
        };
        return (
          <>
            <div className="ctx-menu-title mono">{tx('Animation')}</div>
            <div className="ctx-anim-row">
              <select
                value={animEl.anim ?? 'none'}
                aria-label={tx('Animation')}
                onChange={(event) =>
                  setAnim(
                    { anim: event.target.value as DocElement['anim'] },
                    true,
                  )
                }
              >
                <option value="none">{tx('Keine')}</option>
                <option value="fade">Fade</option>
                <option value="slide-up">{tx('Von unten')}</option>
                <option value="slide-left">{tx('Von rechts')}</option>
                <option value="zoom">Zoom</option>
              </select>
              <input
                type="number"
                min={100}
                max={4000}
                step={50}
                value={animEl.animDuration ?? 450}
                title={tx('Dauer in ms')}
                aria-label={tx('Dauer in ms')}
                onFocus={() => useDocStore.getState().pushHistory()}
                onChange={(event) =>
                  setAnim({
                    animDuration: Math.max(
                      100,
                      Math.min(4000, Number(event.target.value) || 450),
                    ),
                  })
                }
              />
            </div>
            <div className="menu-sep" />
          </>
        );
      })()}
      <button
        className="menu-item danger"
        onClick={() => {
          useDocStore.getState().deleteSelected();
          close();
        }}
      >
        <Trash2 /> {tx('Löschen')}
      </button>
    </>
  );

  /* Geometry and overlay controls of the selected element in the settings
     menu. */
  const settingsMenuContent = single ? (
    <>
      <div className="ctx-menu-title mono">{tx('Geometrie')}</div>
      <SizeFields
        el={single}
        onChange={(patch) =>
          useDocStore.getState().updateElement(single.id, patch, true)
        }
      />
      <div className="menu-sep" />
      <div className="element-settings-controls">
        <ElementControls
          el={single}
          patchEl={(patch, record) =>
            useDocStore.getState().updateElement(single.id, patch, record)
          }
        />
      </div>
      <div className="menu-sep" />
      {selectionActions(() => setSelectionMenu(null))}
    </>
  ) : null;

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
        className={`canvas-stage ${showGrid ? 'grid' : ''} ${space ? 'panning' : ''}`}
        ref={stageRef}
        data-collab-surface="canvas"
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
        onPointerLeave={() => {
          updateCursor(null);
          if (!gesture.current) {
            setSnapGuide(null);
            setVectorCursor(null);
          }
        }}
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
        <div ref={eraserRingRef} className="canvas-eraser-ring" style={{ display: 'none' }} />
        {laser.length > 0 && laserTip && (
          <svg
            className={`canvas-laser ${laserFading ? 'fading' : ''}`}
            width="100%"
            height="100%"
            aria-hidden
          >
            {/* SVG transform attributes take bare numbers, not px units. */}
            <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
              {style.laserMode !== 'point' &&
                laser.map((stroke) =>
                  stroke.points.length > 1 ? (
                    <g key={stroke.id}>
                      <path className="canvas-laser-glow" d={laserTrail(stroke.points)} />
                      <path className="canvas-laser-core" d={laserTrail(stroke.points)} />
                    </g>
                  ) : null,
                )}
              <circle
                className="canvas-laser-dot"
                cx={laserTip.x}
                cy={laserTip.y}
                r={4 / Math.max(0.2, view.zoom)}
              />
            </g>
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
          {doc.elements.map((el) => {
            if (!isMinimizableContainer(el) || hiddenByMinimizable.has(el.id)) return null;
            /* The open button sits exactly where the minimize button was, also
               for old folded frames whose geometry was scaled. */
            const b =
              el.collapsed && el.openState
                ? elementBounds({ ...el, ...el.openState } as DocElement)
                : elementBounds(el);
            const zoom = Math.max(0.2, view.zoom);
            return (
              <button
                key={`minimizable-${el.id}`}
                className={`minimizable-toggle${el.collapsed ? ' is-open' : ''}`}
                data-minimizable-toggle={el.id}
                title={el.collapsed ? tx('Öffnen') : tx('Minimieren')}
                aria-label={el.collapsed ? tx('Öffnen') : tx('Minimieren')}
                style={{
                  left: b.x + b.w + 6 / zoom,
                  top: b.y - 24 / zoom,
                  transform: `scale(${1 / zoom})`,
                  ...(el.collapsed ? { cursor: 'grab', touchAction: 'none' } : {}),
                }}
                onPointerDown={(event) => minimizableToggleDown(event, el)}
                onPointerMove={minimizableToggleMove}
                onPointerUp={minimizableToggleUp}
                onPointerCancel={minimizableToggleCancel}
              >
                {el.collapsed ? <Plus /> : <Minus />}
              </button>
            );
          })}
          {elementLayers}

          {(tool === 'vector' || single?.type === 'line') &&
            visibleElements.map((el) => {
              /* Connectors and ink strokes have no connection nodes. */
              if (el.type === 'line' || el.type === 'stroke') return null;
              const bounds = elementBounds(el);
              return ANCHOR_IDS.map((anchor) => {
                const point = anchorPoint(bounds, anchor);
                return (
                  <span
                    key={`anchor-${el.id}-${anchor}`}
                    className={`canvas-anchor${
                      linkPreview?.id === el.id && linkPreview.anchor === anchor ? ' on' : ''
                    }`}
                    data-el-id={el.id}
                    data-anchor={anchor}
                    title={single?.type === 'line' ? tx('Linienende verbinden') : undefined}
                    style={{ left: point.x, top: point.y }}
                  />
                );
              });
            })}

          {visibleElements.map((el) => {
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
                <button
                  className={`scene-present-toggle${scene.excluded ? ' off' : ''}`}
                  title={
                    scene.excluded
                      ? tx('Szene in Präsentation aufnehmen')
                      : tx('Szene aus Präsentation ausschließen')
                  }
                  aria-label={
                    scene.excluded
                      ? tx('Szene in Präsentation aufnehmen')
                      : tx('Szene aus Präsentation ausschließen')
                  }
                  aria-pressed={!scene.excluded}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    useDocStore
                      .getState()
                      .updateScene(scene.id, { excluded: !scene.excluded }, true);
                  }}
                >
                  {scene.excluded ? <EyeOff size={10} /> : <Eye size={10} />}
                </button>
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
                style={(() => {
                  /* Never sit inside the selection: only this chip moves the
                     whole element, so it must not overlap node handles. */
                  const point = rotSel({
                    x: selBounds.x + Math.min(8, Math.max(0, selBounds.w - 22)),
                    y:
                      selBounds.y > 32
                        ? selBounds.y - 29
                        : selBounds.y + selBounds.h + 9,
                  });
                  return { left: point.x, top: point.y };
                })()}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const state = useDocStore.getState();
                  const d = state.doc;
                  if (!d) return;
                  const movingIds = moveWithContents(d.elements, state.selected);
                  const positions = new Map<string, Point>();
                  for (const el of d.elements) {
                    if (movingIds.has(el.id)) {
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
                      d.elements.filter((el) => movingIds.has(el.id)),
                    ),
                    recorded: false,
                  };
                }}
              >
                <GripVertical size={12} />
              </div>
              {single && (
                <button
                  type="button"
                  className={`move-chip settings-chip${selectionMenu ? ' is-open' : ''}`}
                  title={tx('Einstellungen')}
                  aria-label={tx('Einstellungen')}
                  aria-haspopup="dialog"
                  aria-expanded={!!selectionMenu}
                  style={(() => {
                    const point = rotSel({
                      x: selBounds.x + Math.min(8, Math.max(0, selBounds.w - 22)) + 26,
                      y:
                        selBounds.y > 32
                          ? selBounds.y - 29
                          : selBounds.y + selBounds.h + 9,
                    });
                    return { left: point.x, top: point.y };
                  })()}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (selectionMenu) {
                      setSelectionMenu(null);
                      return;
                    }
                    const rect = e.currentTarget.getBoundingClientRect();
                    const below = rect.bottom + 6;
                    const y = Math.min(
                      below,
                      Math.max(8, window.innerHeight - 228),
                    );
                    setSelectionMenu({
                      x: Math.max(8, Math.min(rect.left, window.innerWidth - 308)),
                      y,
                      maxHeight: Math.max(180, window.innerHeight - y - 8),
                    });
                  }}
                >
                  <Settings size={12} />
                </button>
              )}
              <div
                className={`sel-box ${selectedEls.length > 1 ? 'multi' : ''}`}
                style={{
                  left: selBounds.x,
                  top: selBounds.y,
                  width: selBounds.w,
                  height: selBounds.h,
                  transform: singleRotation
                    ? `rotate(${singleRotation}deg)`
                    : undefined,
                  transformOrigin: 'center',
                }}
              />
              {single && single.type !== 'line' &&
                ['nw', 'ne', 'sw', 'se'].map((corner) => {
                  const point = rotSel({
                    x: selBounds.x + (corner.includes('e') ? selBounds.w : 0),
                    y: selBounds.y + (corner.includes('s') ? selBounds.h : 0),
                  });
                  return (
                    <div
                      key={corner}
                      className="handle"
                      style={{
                        left: point.x - 4,
                        top: point.y - 4,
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
                          rotation: singleRotation,
                          stroke:
                            single.type === 'stroke'
                              ? { points: single.points, size: single.size }
                              : undefined,
                        };
                      }}
                    />
                  );
                })}
              {single && (() => {
                const radius = boxRadius(single);
                const shape = single.type === 'shape' ? single : null;
                const hasCount =
                  shape?.shape === 'star' ||
                  shape?.shape === 'ngon' ||
                  shape?.shape === 'gear' ||
                  shape?.shape === 'prism' ||
                  shape?.shape === 'nhedron';
                const cx = selBounds.x + selBounds.w / 2;
                const cy = selBounds.y + selBounds.h / 2;
                return (
                  <>
                    {shape && (
                      <div
                        className={`prop-handle rotate-handle${
                          activeProp === 'rotate' ? ' show-label' : ''
                        }`}
                        title={tx('Form drehen')}
                        style={(() => {
                          const point = rotSel({ x: cx, y: selBounds.y - 24 });
                          return {
                            left: point.x,
                            top: point.y,
                            cursor: 'grab',
                            ['--rotate-stem' as string]: `${singleRotation}deg`,
                          };
                        })()}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setActiveProp('rotate');
                          const state = useDocStore.getState();
                          state.pushHistory();
                          stageRef.current?.setPointerCapture(e.pointerId);
                          const center = {
                            x: selBounds.x + selBounds.w / 2,
                            y: selBounds.y + selBounds.h / 2,
                          };
                          const start = toWorld(e.clientX, e.clientY);
                          gesture.current = {
                            kind: 'shape-rotate',
                            id: shape.id,
                            center,
                            startAngle: Math.atan2(start.y - center.y, start.x - center.x),
                            startRotation: shape.rotation ?? 0,
                          };
                        }}
                      >
                        <span className="prop-handle-dot" />
                        <span className="prop-handle-label mono">
                          {tx('Drehung')}{' '}
                          {Math.round(((((shape.rotation ?? 0) % 360) + 360) % 360) * 10) /
                            10}
                          °
                        </span>
                      </div>
                    )}
                    {radius !== null && (
                      <div
                        className={`prop-handle at-right${
                          activeProp === 'radius' ? ' show-label' : ''
                        }`}
                        title={tx('Abrundung ziehen')}
                        style={(() => {
                          const point = rotSel({
                            x: selBounds.x + selBounds.w - 16 - radius,
                            y: selBounds.y + 14,
                          });
                          return { left: point.x, top: point.y };
                        })()}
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
                            rotation: singleRotation,
                          };
                        }}
                      >
                        <span className="prop-handle-dot" />
                        <span className="prop-handle-label mono">
                          {tx('Abrundung')} {Math.round(radius)}
                        </span>
                      </div>
                    )}
                    {shape?.shape === 'rect' &&
                      (() => {
                        const radii = shape.cornerRadii ?? [
                          shape.radius,
                          shape.radius,
                          shape.radius,
                          shape.radius,
                        ];
                        const dots = [
                          { index: 0, x: selBounds.x + 18, y: selBounds.y + 2 },
                          { index: 1, x: selBounds.x + selBounds.w - 18, y: selBounds.y + 2 },
                          { index: 2, x: selBounds.x + selBounds.w - 18, y: selBounds.y + selBounds.h - 2 },
                          { index: 3, x: selBounds.x + 18, y: selBounds.y + selBounds.h - 2 },
                        ];
                        return dots.map((dot) => {
                          const point = rotSel({ x: dot.x, y: dot.y });
                          return (
                          <div
                            key={`corner-${dot.index}`}
                            className="prop-handle corner-radius"
                            title={tx('Ecke abrunden ziehen')}
                            style={{ left: point.x, top: point.y, cursor: 'crosshair' }}
                            onPointerDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              const state = useDocStore.getState();
                              state.pushHistory();
                              stageRef.current?.setPointerCapture(e.pointerId);
                              gesture.current = {
                                kind: 'corner-radius',
                                id: shape.id,
                                index: dot.index,
                                radii,
                                box: {
                                  x: shape.x,
                                  y: shape.y,
                                  w: shape.w,
                                  h: shape.h,
                                },
                                startWorld: toWorld(e.clientX, e.clientY),
                                rotation: singleRotation,
                              };
                            }}
                          >
                            <span
                              className="prop-handle-dot"
                              style={{ background: radii[dot.index] ? 'var(--doc-accent)' : undefined }}
                            />
                          </div>
                          );
                        });
                      })()}
                    {shape?.shape === 'star' && (
                      <div
                        className={`prop-handle${activeProp === 'ratio' ? ' show-label' : ''}`}
                        title={tx('Verhältnis ziehen')}
                        style={(() => {
                          const point = rotSel({
                            x: cx,
                            y: cy - (selBounds.h / 2) * (shape.starRatio ?? 0.42),
                          });
                          return { left: point.x, top: point.y };
                        })()}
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
                    {shape?.shape === 'gear' &&
                      (() => {
                        const ratio = clamp(shape.gearRatio ?? 0.72, 0.35, 0.92);
                        return (
                          <div
                            className={`prop-handle${
                              activeProp === 'ratio' ? ' show-label' : ''
                            }`}
                            title={tx('Verhältnis ziehen')}
                            style={(() => {
                              const point = rotSel({
                                x: cx,
                                y: cy - (selBounds.h / 2) * ratio,
                              });
                              return { left: point.x, top: point.y };
                            })()}
                            onPointerDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setActiveProp('ratio');
                              const state = useDocStore.getState();
                              state.pushHistory();
                              stageRef.current?.setPointerCapture(e.pointerId);
                              gesture.current = { kind: 'gear-ratio', id: shape.id, start: shape };
                            }}
                          >
                            <span className="prop-handle-dot" />
                            <span className="prop-handle-label mono">
                              {tx('Verhältnis')} {Math.round(ratio * 100)}%
                            </span>
                          </div>
                        );
                      })()}
                    {shape?.shape === 'arrow' &&
                      (() => {
                        const ratio = clamp(shape.arrowRatio ?? 0.3, 0.08, 0.68);
                        return (
                          <div
                            className={`prop-handle${
                              activeProp === 'ratio' ? ' show-label' : ''
                            }`}
                            title={tx('Verhältnis ziehen')}
                            style={(() => {
                              const point = rotSel({
                                x: selBounds.x + selBounds.w * 0.4,
                                y: cy - (selBounds.h * ratio) / 2,
                              });
                              return { left: point.x, top: point.y };
                            })()}
                            onPointerDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setActiveProp('ratio');
                              const state = useDocStore.getState();
                              state.pushHistory();
                              stageRef.current?.setPointerCapture(e.pointerId);
                              gesture.current = { kind: 'arrow-ratio', id: shape.id, start: shape };
                            }}
                          >
                            <span className="prop-handle-dot" />
                            <span className="prop-handle-label mono">
                              {tx('Verhältnis')} {Math.round(ratio * 100)}%
                            </span>
                          </div>
                        );
                      })()}
                    {shape?.shape === 'thought' &&
                      (() => {
                        const bubbles = shape.thoughtBubbles ?? DEFAULT_THOUGHT_BUBBLES;
                        return bubbles.map((bubble, index) => {
                          const prop = `bubble-${index}` as 'bubble-0' | 'bubble-1';
                          const point = rotSel({
                            x: selBounds.x + selBounds.w * bubble[0],
                            y: selBounds.y + selBounds.h * bubble[1],
                          });
                          return (
                            <div
                              key={`thought-${index}`}
                              className={`prop-handle${activeProp === prop ? ' show-label' : ''}`}
                              title={tx('Blase ziehen')}
                              style={{ left: point.x, top: point.y, cursor: 'move' }}
                              onPointerDown={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setActiveProp(prop);
                                const state = useDocStore.getState();
                                state.pushHistory();
                                stageRef.current?.setPointerCapture(e.pointerId);
                                gesture.current = {
                                  kind: 'thought-bubble',
                                  id: shape.id,
                                  start: shape,
                                  index: index === 0 ? 0 : 1,
                                };
                              }}
                            >
                              <span className="prop-handle-dot" />
                              <span className="prop-handle-label mono">{tx('Blase')}</span>
                            </div>
                          );
                        });
                      })()}
                    {shape?.shape === 'speech' &&
                      (() => {
                        const tail = shape.speechTail ?? DEFAULT_SPEECH_TAIL;
                        const left = clamp(tail.left, 0.02, 0.98);
                        const right = clamp(tail.right, 0.02, 0.98);
                        const tipX = clamp(tail.tip[0], 0.02, 0.98);
                        const tipY = clamp(tail.tip[1], 0.8, 1);
                        const baseY = selBounds.y + selBounds.h * 0.78;
                        const nodes: {
                          point: 'left' | 'right' | 'tip';
                          x: number;
                          y: number;
                          label: string;
                          title: string;
                          cursor?: string;
                        }[] = [
                          {
                            point: 'left',
                            x: selBounds.x + selBounds.w * Math.min(left, right),
                            y: baseY,
                            label: tx('Schwanz'),
                            title: tx('Schwanz ziehen'),
                          },
                          {
                            point: 'right',
                            x: selBounds.x + selBounds.w * Math.max(left, right),
                            y: baseY,
                            label: tx('Schwanz'),
                            title: tx('Schwanz ziehen'),
                          },
                          {
                            point: 'tip',
                            x: selBounds.x + selBounds.w * tipX,
                            y: selBounds.y + selBounds.h * tipY,
                            label: tx('Spitze'),
                            title: tx('Schwanzspitze ziehen'),
                            cursor: 'move',
                          },
                        ];
                        return nodes.map((node) => {
                          const prop = `tail-${node.point}` as
                            | 'tail-left'
                            | 'tail-right'
                            | 'tail-tip';
                          const point = rotSel({ x: node.x, y: node.y });
                          return (
                            <div
                              key={node.point}
                              className={`prop-handle${activeProp === prop ? ' show-label' : ''}`}
                              title={node.title}
                              style={{
                                left: point.x,
                                top: point.y,
                                cursor: node.cursor,
                              }}
                              onPointerDown={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setActiveProp(prop);
                                const state = useDocStore.getState();
                                state.pushHistory();
                                stageRef.current?.setPointerCapture(e.pointerId);
                                gesture.current = {
                                  kind: 'speech-tail',
                                  id: shape.id,
                                  start: shape,
                                  point: node.point,
                                };
                              }}
                            >
                              <span className="prop-handle-dot" />
                              <span className="prop-handle-label mono">{node.label}</span>
                            </div>
                          );
                        });
                      })()}
                    {shape?.shape === 'flag' &&
                      (() => {
                        const amplitude = clamp(shape.flagAmplitude ?? 0.5, 0, 1);
                        return (
                          <div
                            className={`prop-handle${
                              activeProp === 'ratio' ? ' show-label' : ''
                            }`}
                            title={tx('Amplitude ziehen')}
                            style={(() => {
                              const point = rotSel({
                                x: selBounds.x + selBounds.w * 0.26,
                                y: selBounds.y + selBounds.h * (0.16 + 0.215 * amplitude),
                              });
                              return { left: point.x, top: point.y };
                            })()}
                            onPointerDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setActiveProp('ratio');
                              const state = useDocStore.getState();
                              state.pushHistory();
                              stageRef.current?.setPointerCapture(e.pointerId);
                              gesture.current = { kind: 'flag-amplitude', id: shape.id, start: shape };
                            }}
                          >
                            <span className="prop-handle-dot" />
                            <span className="prop-handle-label mono">
                              {tx('Amplitude')} {Math.round(amplitude * 100)}%
                            </span>
                          </div>
                        );
                      })()}
                    {shape?.shape === 'moon' &&
                      (() => {
                        const phase = clamp(shape.moonPhase ?? 0.25, 0.03, 0.97);
                        return (
                          <div
                            className={`prop-handle${
                              phase > 0.7 ? ' at-right' : ''
                            }${activeProp === 'ratio' ? ' show-label' : ''}`}
                            title={tx('Mondphase ziehen')}
                            style={(() => {
                              const point = rotSel({
                                x: selBounds.x + selBounds.w * phase,
                                y: cy,
                              });
                              return { left: point.x, top: point.y };
                            })()}
                            onPointerDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setActiveProp('ratio');
                              const state = useDocStore.getState();
                              state.pushHistory();
                              stageRef.current?.setPointerCapture(e.pointerId);
                              gesture.current = { kind: 'moon-phase', id: shape.id, start: shape };
                            }}
                          >
                            <span className="prop-handle-dot" />
                            <span className="prop-handle-label mono">
                              {tx('Mondphase')} {Math.round(phase * 100)}%
                            </span>
                          </div>
                        );
                      })()}
                    {hasCount && shape && (
                      <div
                        className={`prop-handle at-right${
                          activeProp === 'count' ? ' show-label' : ''
                        }`}
                        title={tx(
                          shape.shape === 'star'
                            ? 'Spitzen ziehen'
                            : shape.shape === 'gear'
                              ? 'Zähne ziehen'
                              : shape.shape === 'prism' || shape.shape === 'nhedron'
                                ? 'Flächen ziehen'
                                : 'Ecken ziehen',
                        )}
                        style={(() => {
                          const point = rotSel({
                            x:
                              selBounds.x +
                              selBounds.w * (0.5 + ((shape.sides - 3) / 17) * 0.4),
                            y: cy,
                          });
                          return { left: point.x, top: point.y };
                        })()}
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
                          {tx(
                            shape.shape === 'star'
                              ? 'Spitzen'
                              : shape.shape === 'gear'
                                ? 'Zähne'
                                : shape.shape === 'prism' || shape.shape === 'nhedron'
                                  ? 'Flächen'
                                  : 'Ecken',
                          )} {shape.sides}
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
                      const link = which === 'start' ? line.startLink : line.endLink;
                      const linkedElement = link
                        ? doc.elements.find((item) => item.id === link.id)
                        : null;
                      const linkedName = linkedElement
                        ? linkedElement.type === 'widget'
                          ? widgetTitle(linkedElement)
                          : linkedElement.type === 'note'
                            ? linkedElement.text.trim().slice(0, 24) || tx('Notiz')
                            : tx(linkedElement.type)
                        : tx('Element');
                      if (nodes.length > 0) {
                        const nodeIndex = which === 'start' ? -1 : nodes.length;
                        const isSelectedNode =
                          selectedNode?.id === line.id && selectedNode.index === nodeIndex;
                        return (
                          <div
                            key={which}
                            className="handle"
                            data-line-node={`${line.id}:${nodeIndex}`}
                            data-line-end={`${line.id}:${which}`}
                            title={tx(
                              'Knoten auswählen und ziehen · Doppelklick entfernt · Rechtsklick löst Verbindung',
                            )}
                            style={{
                              left: lx - (isSelectedNode ? 8 : 7),
                              top: ly - (isSelectedNode ? 8 : 7),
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
                              zIndex: 26,
                            }}
                            onPointerDown={(e) => {
                              if (e.button !== 0) {
                                e.stopPropagation();
                                return;
                              }
                              e.preventDefault();
                              e.stopPropagation();
                              const state = useDocStore.getState();
                              state.selectNode(line.id, nodeIndex);
                              state.pushHistory();
                              stageRef.current?.setPointerCapture(e.pointerId);
                              gesture.current = {
                                kind: 'endpoint',
                                id: line.id,
                                which,
                                start: line,
                              };
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              useDocStore.getState().selectNode(line.id, nodeIndex);
                              setContextMenu({
                                x: e.clientX,
                                y: e.clientY,
                                lineNode: { id: line.id, index: nodeIndex },
                              });
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              removeLineEndNode(line, which);
                            }}
                          />
                        );
                      }
                      return (
                        <div
                          key={which}
                          className={`handle${link ? ' is-linked' : ''}`}
                          data-line-end={`${line.id}:${which}`}
                          title={
                            link
                              ? `${tx('Verbunden mit')} ${linkedName} · ${tx(
                                  'Rechtsklick löst die Verbindung',
                                )}`
                              : tx('Auf einen Verbindungspunkt ziehen')
                          }
                          style={{
                            left: lx - 4,
                            top: ly - 4,
                            zIndex: 26,
                            borderRadius: '50%',
                            cursor: 'crosshair',
                          }}
                          onPointerDown={(e) => {
                            if (e.button !== 0) {
                              e.stopPropagation();
                              return;
                            }
                            e.preventDefault();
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
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            useDocStore.getState().select([line.id]);
                            setContextMenu({
                              x: e.clientX,
                              y: e.clientY,
                              lineEnd: { id: line.id, which },
                            });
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
                      const segmentCount = line.closed ? anchors.length : anchors.length - 1;
                      const chord = Math.hypot(line.w, line.h) || 1;
                      const nx = -line.h / chord;
                      const ny = line.w / chord;
                      const shift = showBend ? 15 * (line.curve > 0 ? -1 : 1) : 0;
                      return Array.from({ length: segmentCount }, (_, index) => {
                        const a = anchors[index];
                        const b = anchors[(index + 1) % anchors.length];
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
                          title={tx(
                            'Knoten auswählen und ziehen · Doppelklick entfernt · Rechtsklick löst Verbindung',
                          )}
                          data-line-node={`${line.id}:${index}`}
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
                            zIndex: 26,
                          }}
                          onPointerDown={(e) => {
                            if (e.button !== 0) {
                              e.stopPropagation();
                              return;
                            }
                            e.preventDefault();
                            e.stopPropagation();
                            const state = useDocStore.getState();
                            state.selectNode(line.id, index);
                            state.pushHistory();
                            stageRef.current?.setPointerCapture(e.pointerId);
                            gesture.current = {
                              kind: 'line-node',
                              id: line.id,
                              index,
                              start: line,
                            };
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            useDocStore.getState().selectNode(line.id, index);
                            setContextMenu({
                              x: e.clientX,
                              y: e.clientY,
                              lineNode: { id: line.id, index },
                            });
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
              strokeLinecap={tool === 'marker' && style.markerTip === 'rect' ? 'square' : 'round'}
              strokeLinejoin={tool === 'marker' && style.markerTip === 'rect' ? 'miter' : 'round'}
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
                    0,
                    style.shape === 'gear'
                      ? 10
                      : style.shape === 'prism' || style.shape === 'nhedron'
                        ? 8
                        : style.shape === 'star'
                          ? 5
                          : 6,
                  )}
                  fill={style.fill}
                  stroke={style.stroke}
                  strokeWidth={style.strokeWidth}
                  strokeDasharray="5 4"
                />
                {shapeDetailPath(
                  style.shape,
                  Math.max(2, draftRect.w),
                  Math.max(2, draftRect.h),
                  style.shape === 'prism' || style.shape === 'nhedron' ? 8 : 5,
                ) && (
                  <path
                    d={
                      shapeDetailPath(
                        style.shape,
                        Math.max(2, draftRect.w),
                        Math.max(2, draftRect.h),
                        style.shape === 'prism' || style.shape === 'nhedron' ? 8 : 5,
                      ) ?? undefined
                    }
                    fill="none"
                    stroke={style.stroke}
                    strokeWidth={style.strokeWidth}
                    strokeDasharray="5 4"
                  />
                )}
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
                strokeOpacity={style.vectorAlpha ?? 1}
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
                strokeOpacity={style.vectorAlpha ?? 1}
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

          {marquee && (
            <svg className="canvas-ink canvas-lasso canvas-marquee" width="1" height="1">
              <rect
                x={marquee.x}
                y={marquee.y}
                width={Math.max(0, marquee.w)}
                height={Math.max(0, marquee.h)}
              />
            </svg>
          )}
        </div>

        {Object.entries(collabCursors).map(([id, cursor]) => {
          const color = collabColor(id);
          return (
            <div
              key={`peer-${id}`}
              className="canvas-peer-cursor"
              style={{
                left: view.x + cursor.x * view.zoom,
                top: view.y + cursor.y * view.zoom,
                color,
              }}
              aria-hidden
            >
              <svg viewBox="0 0 24 24" width="18" height="18">
                <path
                  d="M4 2.2 20.2 12l-7.4 1.9L9.5 21 4 2.2Z"
                  fill="currentColor"
                  stroke="rgba(0,0,0,0.55)"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="canvas-peer-cursor-label" style={{ background: color }}>
                Peer {id.slice(0, 4)}
              </span>
            </div>
          );
        })}

        {!mobileMode && <div className="canvas-zoom zoom-chip">{canvasZoomControls}</div>}

        <div
          className={`tool-rail dock-${railDock}${railAt ? ' is-dragging' : ''}${
            flyout && !(mobileMode && flyout === 'insert') ? ' mobile-overlay-open' : ''
          }`}
          ref={railRef}
          style={
            railAt
              ? {
                  left: railAt.x,
                  top: railAt.y,
                  right: 'auto',
                  bottom: 'auto',
                  width: 'max-content',
                  height: 'auto',
                  transform: 'none',
                }
              : undefined
          }
          {...railDrag}
        >
          <button
            className="rail-back"
            data-no-drag-scroll
            title={tx('Zur Werkzeugleiste')}
            aria-label={tx('Zur Werkzeugleiste')}
            onClick={() => setFlyout(null)}
          >
            {flyout === 'options' ? (
              <SlidersHorizontal />
            ) : (
              (TOOLS.find((item) => item.id === tool) ?? TOOLS[0]).icon
            )}
          </button>
          {mobileMode && flyout === 'options' && (
            <div className="tool-slot flyout-open canvas-options-slot">
              <div className="canvas-zoom canvas-zoom-inline">{canvasZoomControls}</div>
            </div>
          )}
          <button
            className="rail-grip"
            data-no-drag-scroll
            title={tx('Leiste verschieben')}
            aria-label={tx('Leiste verschieben')}
            onPointerDown={railDown}
            onPointerMove={railMove}
            onPointerUp={railUp}
            onPointerCancel={railUp}
          >
            {railDock === 'top' || railDock === 'bottom' ? (
              <GripHorizontal />
            ) : (
              <GripVertical />
            )}
          </button>
          <button
            className="tool"
            onClick={() => useDocStore.getState().undo()}
            disabled={!canUndo}
            title={tx('Rückgängig (⌘Z)')}
          >
            <Undo2 />
          </button>
          <button
            className="tool"
            onClick={() => useDocStore.getState().redo()}
            disabled={!canRedo}
            title={tx('Wiederholen (⇧⌘Z)')}
          >
            <Redo2 />
          </button>
          {mobileMode && (
            <button
              className={`tool canvas-options-btn${flyout === 'options' ? ' on' : ''}`}
              onClick={() => setFlyout(flyout === 'options' ? null : 'options')}
              title={tx('Canvas-Optionen')}
              aria-label={tx('Canvas-Optionen')}
              aria-pressed={flyout === 'options'}
            >
              <SlidersHorizontal />
            </button>
          )}
          {TOOLS.filter((t) => t.id !== 'drag' || mobileMode).map((t) => (
            <div
              key={t.id}
              className={`tool-slot${flyout === t.id ? ' flyout-open' : ''}`}
              style={{ position: 'relative' }}
            >
              <button
                className={`tool ${tool === t.id ? 'on' : ''}`}
                onClick={() => {
                  if (t.id === 'select') {
                    setTool(t.id);
                    setFlyout(flyout === 'select' ? null : 'select');
                    return;
                  }
                  if (t.id === 'drag') {
                    setTool(t.id);
                    setFlyout(null);
                    return;
                  }
                  if (
                    t.id === 'pen' ||
                    t.id === 'marker' ||
                    t.id === 'laser' ||
                    t.id === 'eraser' ||
                    t.id === 'vector' ||
                    t.id === 'text'
                  ) {
                    setTool(t.id);
                    setFlyout(flyout === t.id ? null : t.id);
                    return;
                  }
                  setTool(t.id);
                  if (t.id === 'shape') setFlyout(flyout === 'shape' ? null : 'shape');
                  else setFlyout(null);
                }}
                title={t.key ? `${tx(t.label)} (${t.key})` : tx(t.label)}
              >
                {t.icon}
              </button>
              {t.id === 'select' && flyout === 'select' && (
                <SelectionFlyout
                  dock={railDock}
                  mode={selectionMode}
                  ratioId={selectionRatioId}
                  sceneFromSelection={sceneFromSelection}
                  onMode={(mode) => {
                    setSelectionMode(mode);
                    if (mode === 'lasso') {
                      setSceneFromSelection(false);
                      setFlyout(null);
                    }
                  }}
                  onRatio={(ratioId) => {
                    setSelectionRatioId(ratioId);
                    setSelectionMode('rect');
                    setFlyout(null);
                  }}
                  onSceneFromView={addSceneFromView}
                  onSceneFromSelection={setSceneFromSelection}
                />
              )}
              {(t.id === 'pen' || t.id === 'marker') && flyout === t.id && (
                <PenFlyout
                  style={style}
                  dock={railDock}
                  marker={t.id === 'marker'}
                  onChange={setStyle}
                />
              )}
              {t.id === 'vector' &&
                (flyout === 'vector' ||
                  (flyout === null &&
                    (tool === 'select' || tool === 'vector') &&
                    objectTargets('vector').length > 0)) && (
                  <ObjectFlyout
                    kind="vector"
                    style={objectStyle('vector')}
                    dock={railDock}
                    onChange={(patch) => applyObject('vector', patch)}
                  />
                )}
              {t.id === 'shape' &&
                (flyout === 'shape' ||
                  (flyout === null &&
                    (tool === 'select' || tool === 'shape') &&
                    objectTargets('shape').length > 0)) && (
                  <ObjectFlyout
                    kind="shape"
                    style={objectStyle('shape')}
                    dock={railDock}
                    onChange={(patch) => applyObject('shape', patch)}
                  />
                )}
              {t.id === 'text' &&
                (flyout === 'text' ||
                  (flyout === null &&
                    (tool === 'select' || tool === 'text') &&
                    objectTargets('text').length > 0)) && (
                  <ObjectFlyout
                    kind="text"
                    style={objectStyle('text')}
                    dock={railDock}
                    onChange={(patch) => applyObject('text', patch)}
                    onList={applyList}
                    onCase={applyCase}
                    onIndent={applyIndent}
                  />
                )}
              {t.id === 'laser' && flyout === 'laser' && (
                <div
                  className={`pen-flyout dock-${railDock} ${
                    railDock === 'top' || railDock === 'bottom'
                      ? 'horizontal'
                      : 'vertical'
                  } laser-flyout`}
                >
                  {LASER_OPTIONS.map((option) => (
                    <button
                      key={option.id}
                      className={`laser-mode ${style.laserMode === option.id ? 'on' : ''}`}
                      title={tx(option.label)}
                      onClick={() => {
                        setStyle({ laserMode: option.id });
                        setTool('laser');
                        setFlyout(null);
                      }}
                    >
                      {option.icon}
                    </button>
                  ))}
                </div>
              )}
              {t.id === 'eraser' && flyout === 'eraser' && (
                <div className={`pen-flyout dock-${railDock} eraser-flyout`}>
                  <div className="eraser-mode-row">
                    {/* Mode buttons and radius share one line. */}
                    {ERASER_OPTIONS.map((option) => (
                      <button
                        key={option.id}
                        className={`laser-mode ${style.eraserMode === option.id ? 'on' : ''}`}
                        title={tx(option.label)}
                        onClick={() => {
                          setStyle({ eraserMode: option.id });
                          setTool('eraser');
                          setFlyout(null);
                        }}
                      >
                        {option.icon}
                      </button>
                    ))}
                  </div>
                  {/* No label: the slider looks like the pen width control. */}
                  <FlyoutRange
                    label={tx('Radius')}
                    min={2}
                    max={80}
                    step={1}
                    value={Math.round(style.eraserSize)}
                    onChange={(value) => setStyle({ eraserSize: value })}
                  />
                </div>
              )}
            </div>
          ))}
          <div
            className={`tool-slot${flyout === 'insert' ? ' flyout-open' : ''}`}
            style={{ position: 'relative' }}
          >
            <button
              className="tool"
              title={tx('Einfügen')}
              onClick={() => setFlyout(flyout === 'insert' ? null : 'insert')}
            >
              <Plus />
            </button>
            {/* The element menu hangs off the + button, like the other overlays. */}
            {flyout === 'insert' && (
              <InsertMenu
                hideBasic={['note']}
                onClose={() => setFlyout(null)}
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

      {mobileMode && tool === 'vector' && vectorDraft && vectorDraft.length > 0 && (
        <div
          className="canvas-draw-actions"
          role="group"
          aria-label={tx('Vektor / Linie')}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            className="canvas-draw-btn"
            title={tx('Abbrechen')}
            onClick={cancelVector}
          >
            <X /> {tx('Abbrechen')}
          </button>
          <button
            type="button"
            className="canvas-draw-btn primary"
            title={tx('Fertig')}
            onClick={() => finishVector(false)}
          >
            <Check /> {tx('Fertig')}
          </button>
        </div>
      )}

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
          className={`ctx-menu${contextMenu.lineNode ? ' node-menu' : ''}`}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {contextMenu.scene ? (
            (() => {
              const scenes = doc.scenes ?? [];
              const index = scenes.findIndex((item) => item.id === contextMenu.scene!.id);
              const scene = index >= 0 ? scenes[index] : null;
              if (!scene) return null;
              return (
                <>
                  <div className="ctx-menu-title mono">
                    {tx('Szene')} {String(index + 1).padStart(2, '0')}
                  </div>
                  <button
                    className="menu-item"
                    disabled={!!scene.excluded}
                    onClick={() => {
                      const state = useDocStore.getState();
                      state.selectScene(scene.id);
                      setPresentFrom(scene.id);
                      setPresenting(true);
                      setContextMenu(null);
                    }}
                  >
                    <Play /> {tx('Ab hier präsentieren')}
                  </button>
                  <button
                    className="menu-item"
                    onClick={() => {
                      const name = slugify(sceneTitle(doc, scene, index)) || `Scene-${index + 1}`;
                      download(`${name}.svg`, sceneSvg(doc, scene), 'image/svg+xml;charset=utf-8');
                      setContextMenu(null);
                    }}
                  >
                    <Download /> {tx('Szene als SVG exportieren')}
                  </button>
                  <button
                    className="menu-item"
                    onClick={() => {
                      useDocStore
                        .getState()
                        .updateScene(scene.id, { excluded: !scene.excluded }, true);
                      setContextMenu(null);
                    }}
                  >
                    {scene.excluded ? <Eye /> : <EyeOff />}{' '}
                    {scene.excluded
                      ? tx('Szene in Präsentation aufnehmen')
                      : tx('Szene aus Präsentation ausschließen')}
                  </button>
                  <div className="menu-sep" />
                  <button
                    className="menu-item danger"
                    onClick={() => {
                      useDocStore.getState().deleteScene(scene.id);
                      setContextMenu(null);
                    }}
                  >
                    <Trash2 /> {tx('Szene löschen')}
                  </button>
                </>
              );
            })()
          ) : contextMenu.selection ? (
            <>
              <button
                className="menu-item"
                onClick={() => {
                  copySelectionToClipboard();
                  useDocStore.getState().deleteSelected();
                  setContextMenu(null);
                }}
              >
                <Scissors /> {tx('Ausschneiden')}
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  copySelectionToClipboard();
                  setContextMenu(null);
                }}
              >
                <Copy /> {tx('Kopieren')}
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  pasteClipboard();
                  setContextMenu(null);
                }}
              >
                <ClipboardPaste /> {tx('Einfügen (Zwischenablage)')}
              </button>
              <div className="menu-sep" />
              <button
                className="menu-item danger"
                onClick={() => {
                  useDocStore.getState().deleteSelected();
                  setContextMenu(null);
                }}
              >
                <Trash2 /> {tx('Leeren')}
              </button>
              <div className="menu-sep" />
              <button
                className="menu-item"
                onClick={() => {
                  setExportSelection([...useDocStore.getState().selected]);
                  setContextMenu(null);
                }}
              >
                <Download /> {tx('Exportieren')}
              </button>
            </>
          ) : contextMenu.lineNode ? (
            (() => {
              const line = doc.elements.find((el) => el.id === contextMenu.lineNode!.id);
              if (!line || line.type !== 'line') return null;
              const index = contextMenu.lineNode.index;
              const nodeCount = line.nodes?.length ?? 0;
              const isStartNode = index === -1;
              const isEndNode = index === nodeCount;
              const isEndNodeVirtual = isStartNode || isEndNode;
              const linked = isStartNode
                ? !!line.startLink
                : isEndNode
                  ? !!line.endLink
                  : !!line.nodeLinks?.[index];
              const mirroring = line.nodeMirroring?.[index] ?? 'free';
              const setMirroring = (mode: NodeMirroring) => {
                const store = useDocStore.getState();
                const fresh = store.doc?.elements.find((el) => el.id === line.id);
                if (!fresh || fresh.type !== 'line') return;
                const next = Array.from(
                  { length: fresh.nodes?.length ?? 0 },
                  (_, i) => fresh.nodeMirroring?.[i] ?? 'free',
                );
                next[index] = mode;
                store.updateElement(fresh.id, { nodeMirroring: next }, true);
                setContextMenu(null);
              };
              return (
                <>
                  <div className="ctx-menu-title mono">
                    {tx('Knoten')} {isStartNode ? 1 : index + 2}
                  </div>
                  {!isEndNodeVirtual && (
                  <div className="ctx-anim-row">
                    <div className="mini-seg">
                      {(['free', 'smooth', 'symmetric'] as const).map((mode) => (
                        <button
                          key={mode}
                          className={mirroring === mode ? 'on' : ''}
                          title={tx(
                            mode === 'free'
                              ? 'Frei'
                              : mode === 'smooth'
                                ? 'Weich'
                                : 'Symmetrisch',
                          )}
                          aria-label={tx(
                            mode === 'free'
                              ? 'Frei'
                              : mode === 'smooth'
                                ? 'Weich'
                                : 'Symmetrisch',
                          )}
                          onClick={() => setMirroring(mode)}
                        >
                          <MirroringIcon mode={mode} />
                        </button>
                      ))}
                    </div>
                  </div>
                  )}
                  <div className="menu-sep" />
                  {linked && (
                    <button
                      className="menu-item"
                      onClick={() => {
                        if (isEndNodeVirtual) {
                          unlinkLineEnd(line, isStartNode ? 'start' : 'end');
                        } else {
                          unlinkLineNode(line, index);
                        }
                        setContextMenu(null);
                      }}
                    >
                      <X /> {tx('Knotenverbindung lösen')}
                    </button>
                  )}
                  <button
                    className="menu-item danger"
                    onClick={() => {
                      if (isEndNodeVirtual) {
                        removeLineEndNode(line, isStartNode ? 'start' : 'end');
                      } else {
                        removeLineNode(line, index);
                      }
                      setContextMenu(null);
                    }}
                  >
                    <Trash2 /> {tx('Knoten entfernen')}
                  </button>
                </>
              );
            })()
          ) : contextMenu.lineEnd ? (
            (() => {
              const line = doc.elements.find((el) => el.id === contextMenu.lineEnd!.id);
              if (!line || line.type !== 'line') return null;
              const { which } = contextMenu.lineEnd;
              const link = which === 'start' ? line.startLink : line.endLink;
              if (!link) return null;
              return (
                <>
                  <div className="ctx-menu-title mono">
                    {which === 'start' ? tx('Start') : tx('Ende')}
                  </div>
                  <button
                    className="menu-item"
                    onClick={() => {
                      unlinkLineEnd(line, which);
                      setContextMenu(null);
                    }}
                  >
                    <X />{' '}
                    {which === 'start'
                      ? tx('Startverbindung lösen')
                      : tx('Endverbindung lösen')}
                  </button>
                </>
              );
            })()
          ) : selected.length > 0 ? (
            selectionActions(() => setContextMenu(null))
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

      {selectionMenu && single && (() => {
        const close = () => setSelectionMenu(null);
        if (mobileMode) {
          const root = document.getElementById('root') ?? document.body;
          return createPortal(
            <div
              className="scrim element-settings-dialog-scrim"
              onPointerDown={(event) => {
                event.stopPropagation();
                if (event.target === event.currentTarget) close();
              }}
            >
              <div
                className="modal element-settings-dialog"
                role="dialog"
                aria-modal="true"
                aria-label={tx('Einstellungen')}
                onPointerDown={(event) => event.stopPropagation()}
              >
                <div className="modal-head">
                  <span className="modal-title">{tx('Einstellungen')}</span>
                  <button
                    type="button"
                    className="iconbtn"
                    title={tx('Schließen')}
                    aria-label={tx('Schließen')}
                    onClick={close}
                  >
                    <X size={14} />
                  </button>
                </div>
                <div className="modal-body element-settings-body">
                  {settingsMenuContent}
                </div>
              </div>
            </div>,
            root,
          );
        }
        return (
          <div
            className="ctx-menu element-settings-menu"
            role="dialog"
            aria-label={tx('Einstellungen')}
            style={{
              left: selectionMenu.x,
              top: selectionMenu.y,
              maxHeight: selectionMenu.maxHeight,
            }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="ctx-menu-title mono">{tx('Einstellungen')}</div>
            {settingsMenuContent}
          </div>
        );
      })()}

      {exportSelection && (
        <SelectionExportDialog
          onClose={() => setExportSelection(null)}
          onExport={(fmt) => void exportSelectionAs(fmt)}
        />
      )}

      {/* Desktop closes a flyout with an outside click. On touch screens the
          flyout is the tool bar itself and stays open while drawing, so the
          invisible click-catcher must not cover the canvas there. */}
      {flyout && flyout !== 'vector' && !mobileMode && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 20 }}
          onClick={() => setFlyout(null)}
        />
      )}
    </div>
  );
}

const SELECTION_EXPORT_FORMATS = [
  { id: 'json', fmt: 'JSON', title: 'Neue Canvas aus Auswahl', note: 'Gleiche Positionen' },
  { id: 'svg', fmt: 'SVG', title: 'Vektorfläche' },
  { id: 'pdf', fmt: 'PDF', title: 'PDF' },
  { id: 'print', fmt: 'PRINT', title: 'Drucken' },
  { id: 'jpg', fmt: 'JPG', title: 'Bild' },
  { id: 'png', fmt: 'PNG', title: 'Bild' },
] as const;

function SelectionExportDialog({
  onClose,
  onExport,
}: {
  onClose: () => void;
  onExport: (fmt: string) => void;
}) {
  const tx = useUiText();
  return (
    <div className="scrim" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <div className="modal-title">{tx('Auswahl exportieren')}</div>
          <button className="iconbtn" onClick={onClose} title={tx('Schließen')}>
            <X size={15} />
          </button>
        </div>
        <div className="modal-body">
          <div className="export-grid">
            {SELECTION_EXPORT_FORMATS.map((format) => (
              <button
                key={format.id}
                className="export-opt"
                onClick={() => onExport(format.id)}
              >
                <span className="fmt">{format.fmt}</span>
                <span className="t">{tx(format.title)}</span>
                {'note' in format && <span className="d">{tx(format.note)}</span>}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ShapeView({
  el,
  editing,
  defaultFont,
  onCommit,
}: {
  el: ShapeElement;
  editing: boolean;
  defaultFont: string;
  onCommit: (text: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const box = shapeTextBox(el.shape, el.w, el.h, el.sides, el.starRatio, el.gearRatio);
  const text = el.text ?? '';
  /* Shrink long labels until their estimated lines fit the shape box. */
  const size = fitShapeLabelSize(text, box.width - 8, box.height - 4, el.fontSize ?? SHAPE_LABEL_SIZE);

  useEffect(() => {
    const node = ref.current;
    if (!node || !editing) return;
    node.textContent = text;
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
    const retry = window.setTimeout(() => {
      if (ref.current && document.activeElement !== ref.current) focus();
    }, 60);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(retry);
    };
    // The caret must not jump while typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  const ink =
    el.color ??
    (el.stroke && el.stroke !== 'transparent' ? el.stroke : 'var(--doc-ink, #1B1712)');
  const flip = shapeFlipTransform(el.flipX, el.flipY, el.w, el.h);
  const shades =
    el.fill === 'transparent' ? [] : shapeShadePaths(el.shape, el.w, el.h, el.sides);

  return (
    <div
      className={`el shape${editing ? ' is-editing' : ''}`}
      data-el-id={el.id}
      style={{
        left: el.x,
        top: el.y,
        width: el.w,
        height: el.h,
        transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
      }}
    >
      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${el.w} ${el.h}`}
        style={{
          filter:
            el.shadowColor && el.shadowColor !== 'transparent' && (el.shadowRadius ?? 0) > 0
              ? `drop-shadow(0 0 ${el.shadowRadius}px ${withAlpha(el.shadowColor, el.shadowAlpha ?? 1)})`
              : undefined,
        }}
      >
        <g transform={flip}>
        <path
          d={shapePath(
            el.shape,
            el.w,
            el.h,
            el.radius,
            el.sides,
            el.starRatio,
            el.cornerRadii,
            el.arrowRatio,
            el.moonPhase,
            el.flagAmplitude,
            el.speechTail,
            el.thoughtBubbles,
            el.gearRatio,
          )}
          fill={el.fill === 'transparent' ? 'none' : withAlpha(el.fill, el.fillAlpha)}
          stroke={
            el.stroke === 'transparent' || lineStyleOf(el) === 'none'
              ? 'none'
              : withAlpha(el.stroke, el.strokeAlpha)
          }
          strokeWidth={el.strokeWidth}
          strokeDasharray={dashArray(lineStyleOf(el), el.strokeWidth)}
          strokeLinejoin="round"
        />
        {shades.map((shade, index) => (
          <path key={`shade-${index}`} d={shade.d} fill={shade.fill} stroke="none" />
        ))}
        {shapeDetailPath(el.shape, el.w, el.h, el.sides) && (
          <path
            d={shapeDetailPath(el.shape, el.w, el.h, el.sides) ?? undefined}
            fill="none"
            stroke={
              el.stroke === 'transparent' || lineStyleOf(el) === 'none'
                ? 'none'
                : withAlpha(el.stroke, el.strokeAlpha)
            }
            strokeWidth={el.strokeWidth}
            strokeDasharray={dashArray(lineStyleOf(el), el.strokeWidth)}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
        </g>
      </svg>
      {(text || editing) && (
        <div
          ref={ref}
          className="shape-label"
          data-el-id={el.id}
          contentEditable={editing}
          suppressContentEditableWarning
          spellCheck={false}
          onBlur={(event) => onCommit(event.currentTarget.innerText)}
          onPointerDown={(event) => {
            if (editing) event.stopPropagation();
          }}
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
            left: box.x,
            top: box.y,
            width: box.width,
            height: box.height,
            color: ink,
            fontFamily: fontStack(el.fontFamily ?? defaultFont),
            fontSize: size,
            lineHeight: 1.25,
          }}
        >
          {editing ? null : text}
        </div>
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
  const startedRef = useRef(false);
  const pad = notePad(el);
  const contentKey = JSON.stringify([
    el.text,
    el.rich,
    el.fontSize,
    el.fontFamily,
    el.color,
    el.colorAlpha,
    el.highlight,
    el.highlightAlpha,
    el.bold,
    el.italic,
    el.underline,
    el.strike,
    el.script,
  ]);

  useEffect(() => {
    const node = ref.current;
    if (!node || !editing) {
      startedRef.current = false;
      return;
    }
    const active = document.activeElement === node;
    const saved = active ? editableSelectionOffsets(node) : null;
    fillRichSpans(node, el);
    if (!startedRef.current) {
      startedRef.current = true;
      const focus = () => {
        if (!ref.current) return;
        ref.current.focus();
        placeEditableSelection(ref.current, el.text.length, el.text.length);
      };
      focus();
      const raf = requestAnimationFrame(focus);
      /* A new element is created on pointerdown; the pointerup can steal focus
         back to the stage. Retry only if focus was actually lost. */
      const retry = window.setTimeout(() => {
        if (ref.current && document.activeElement !== ref.current) focus();
      }, 60);
      return () => {
        cancelAnimationFrame(raf);
        window.clearTimeout(retry);
      };
    }
    if (active && saved) placeEditableSelection(node, saved.start, saved.end);
    // Only rebuild when the text or its formatting changes; typing stays untouched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, contentKey]);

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
        padding: `${pad.y}px ${pad.x}px`,
        borderRadius: el.radius,
        background: el.fill === 'transparent' ? 'transparent' : withAlpha(el.fill, el.fillAlpha),
        color: withAlpha(el.color, el.colorAlpha),
        fontFamily: fontStack(el.fontFamily),
        fontSize: el.fontSize,
        lineHeight: el.lineHeight ?? 1.32,
        fontWeight: el.bold ? 700 : 400,
        fontStyle: el.italic ? 'italic' : 'normal',
        textDecoration:
          [el.underline ? 'underline' : '', el.strike ? 'line-through' : '']
            .filter(Boolean)
            .join(' ') || 'none',
        textAlign: el.align,
        border: noteBoxBorder(el),
        boxShadow:
          el.shadowColor && el.shadowColor !== 'transparent' && (el.shadowRadius ?? 0) > 0
            ? `0 0 ${el.shadowRadius}px ${withAlpha(el.shadowColor, el.shadowAlpha ?? 1)}`
            : undefined,
        overflow: editing ? 'visible' : 'hidden',
        zIndex: editing ? 30 : undefined,
      }}
    >
      {editing
        ? null
        : noteRichSegments(el).map((segment, index) => (
            <span key={index} style={richSpanStyle(el, segment.style) as CSSProperties}>
              {segment.text}
            </span>
          ))}
    </div>
  );
}

type TableDrag =
  | {
      kind: 'col-resize';
      index: number;
      startX: number;
      scale: number;
      widths: number[];
    }
  | {
      kind: 'row-resize';
      index: number;
      startY: number;
      scale: number;
      heights: number[];
    }
  | {
      kind: 'col-move';
      from: number;
      left: number;
      scale: number;
      widths: number[];
    }
  | {
      kind: 'row-move';
      from: number;
      top: number;
      scale: number;
      heights: number[];
    };

function TableView({
  el,
  editing,
  background,
  defaultFont,
  onCommit,
  onPatch,
}: {
  el: TableElement;
  editing: boolean;
  background: string;
  defaultFont: string;
  onCommit: (rows: string[][], cellRich?: (NoteTextRange[] | null)[][]) => void;
  onPatch: (patch: Partial<TableElement>, record?: boolean) => void;
}) {
  const tx = useUiText();
  const ref = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [dropHint, setDropHint] = useState<{ kind: 'col' | 'row'; index: number } | null>(
    null,
  );
  const [activeCell, setActiveCell] = useState<{ row: number; col: number } | null>(null);
  const [cellSel, setCellSel] = useState<{
    row: number;
    col: number;
    start: number;
    end: number;
  } | null>(null);
  const cellSelRef = useRef<{
    row: number;
    col: number;
    start: number;
    end: number;
  } | null>(null);
  const pendingSelRef = useRef<{
    row: number;
    col: number;
    start: number;
    end: number;
  } | null>(null);

  useEffect(() => {
    if (!ref.current || !editing) return;
    const first = ref.current.querySelector<HTMLElement>('[contenteditable="true"]');
    first?.focus();
  }, [editing]);

  useEffect(() => {
    if (!editing) {
      setActiveCell(null);
      setCellSel(null);
      cellSelRef.current = null;
      pendingSelRef.current = null;
      return;
    }
    const sync = () => {
      const selection = window.getSelection();
      if (!selection || !selection.rangeCount) return;
      const anchor = selection.anchorNode;
      const anchorEl =
        anchor?.nodeType === Node.TEXT_NODE
          ? anchor.parentElement
          : (anchor as HTMLElement | null);
      const td = anchorEl?.closest?.('td[data-cell-r]') as HTMLElement | null;
      if (!td || !ref.current?.contains(td)) return;
      const row = Number(td.dataset.cellR);
      const col = Number(td.dataset.cellC);
      if (!Number.isFinite(row) || !Number.isFinite(col)) return;
      const offsets = editableSelectionOffsets(td);
      if (!offsets) return;
      if (offsets.end > offsets.start) {
        const next = { row, col, start: offsets.start, end: offsets.end };
        cellSelRef.current = next;
        setCellSel(next);
      } else {
        cellSelRef.current = null;
        setCellSel(null);
      }
    };
    document.addEventListener('selectionchange', sync);
    window.addEventListener('mouseup', sync);
    window.addEventListener('keyup', sync);
    return () => {
      document.removeEventListener('selectionchange', sync);
      window.removeEventListener('mouseup', sync);
      window.removeEventListener('keyup', sync);
    };
  }, [editing, el.id]);

  const draftFromDom = (node: HTMLDivElement) => {
    const rows = [...node.querySelectorAll('tbody tr')].map((tr) =>
      [...tr.children].map((cell) => (cell as HTMLElement).innerText),
    );
    let hasRich = false;
    const cellRich = rows.map((row, ri) =>
      row.map((text, ci) => {
        const oldText = el.rows[ri]?.[ci] ?? '';
        const oldRanges = el.cellRich?.[ri]?.[ci] ?? undefined;
        const rebased =
          oldText === text ? oldRanges : rebaseRich(oldRanges, oldText, text);
        const clean = rebased && rebased.length ? rebased : null;
        if (clean) hasRich = true;
        return clean;
      }),
    );
    return { rows, cellRich: hasRich ? cellRich : undefined };
  };

  const applyCellFormat = (patch: Partial<CanvasStyle>) => {
    const node = ref.current;
    const sel = cellSelRef.current;
    if (!node || !sel) return;
    const draft = draftFromDom(node);
    const rows = draft.rows.map((row) => [...row]);
    const text = rows[sel.row]?.[sel.col] ?? '';
    const ranges = draft.cellRich?.[sel.row]?.[sel.col] ?? [];
    const next = applyTextRichPatch(text, ranges, sel.start, sel.end, patch);
    let hasRich = next.length > 0;
    const cellRich = rows.map((row, ri) =>
      row.map((_, ci) => {
        if (ri === sel.row && ci === sel.col) return next.length ? next : null;
        const value = draft.cellRich?.[ri]?.[ci] ?? null;
        if (value?.length) hasRich = true;
        return value;
      }),
    );
    pendingSelRef.current = { ...sel };
    onPatch({ rows, cellRich: hasRich ? cellRich : undefined }, false);
  };

  useLayoutEffect(() => {
    const pending = pendingSelRef.current;
    if (!pending || !editing) return;
    pendingSelRef.current = null;
    const active = document.activeElement as HTMLElement | null;
    if (active && active.closest('.table-format-bar, .popover, .color-pop')) return;
    const td = ref.current?.querySelector<HTMLElement>(
      `td[data-cell-r="${pending.row}"][data-cell-c="${pending.col}"]`,
    );
    if (!td) return;
    td.focus({ preventScroll: true });
    placeEditableSelection(td, pending.start, pending.end);
  }, [el.rows, el.cellRich, editing]);

  const commit = (node: HTMLDivElement) => {
    const draft = draftFromDom(node);
    onCommit(draft.rows, draft.cellRich);
  };

  const cols = tableColumnCount(el);
  const rowCount = Math.max(1, el.rows.length);
  const colWidths = tableColWidths(el);
  const rowHeights = tableRowHeights(el);
  const colEdges = [0];
  for (const width of colWidths) colEdges.push(colEdges[colEdges.length - 1] + width);
  const rowEdges = [0];
  for (const height of rowHeights) rowEdges.push(rowEdges[rowEdges.length - 1] + height);

  const measureScale = () => {
    const rect = ref.current?.getBoundingClientRect();
    return rect && rect.width > 0 && el.w > 0 ? rect.width / el.w : 1;
  };

  const startWindowDrag = (drag: TableDrag) => {
    setDragging(true);
    let recorded = false;
    const indexAt = (position: number, sizes: number[]) => {
      let acc = 0;
      for (let i = 0; i < sizes.length; i += 1) {
        acc += sizes[i];
        if (position < acc) return i;
      }
      return sizes.length - 1;
    };
    const targetOf = (event: PointerEvent) => {
      if (drag.kind === 'col-move') {
        return indexAt((event.clientX - drag.left) / drag.scale, drag.widths);
      }
      if (drag.kind === 'row-move') {
        return indexAt((event.clientY - drag.top) / drag.scale, drag.heights);
      }
      return 0;
    };
    const onMove = (event: PointerEvent) => {
      if (drag.kind === 'col-resize') {
        const delta = (event.clientX - drag.startX) / drag.scale;
        const widths = [...drag.widths];
        widths[drag.index] = clampTableColumnWidth(widths[drag.index] + delta);
        const w = widths.reduce((sum, value) => sum + value, 0);
        if (!recorded) {
          useDocStore.getState().pushHistory();
          recorded = true;
        }
        onPatch({ colWidths: widths, w }, false);
        return;
      }
      if (drag.kind === 'row-resize') {
        const delta = (event.clientY - drag.startY) / drag.scale;
        const heights = [...drag.heights];
        heights[drag.index] = clampTableRowHeight(heights[drag.index] + delta);
        const h = heights.reduce((sum, value) => sum + value, 0);
        if (!recorded) {
          useDocStore.getState().pushHistory();
          recorded = true;
        }
        onPatch({ rowHeights: heights, h }, false);
        return;
      }
      setDropHint({ kind: drag.kind === 'col-move' ? 'col' : 'row', index: targetOf(event) });
    };
    const finish = (event: PointerEvent, cancelled: boolean) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      setDragging(false);
      setDropHint(null);
      if (!cancelled && (drag.kind === 'col-move' || drag.kind === 'row-move')) {
        const target = targetOf(event);
        if (target !== drag.from) {
          onPatch(
            drag.kind === 'col-move'
              ? moveTableColumn(el, drag.from, target)
              : moveTableRow(el, drag.from, target),
            true,
          );
        }
      }
    };
    const onUp = (event: PointerEvent) => finish(event, false);
    const onCancel = (event: PointerEvent) => finish(event, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  const startColResize = (event: React.PointerEvent, index: number) => {
    event.preventDefault();
    event.stopPropagation();
    startWindowDrag({
      kind: 'col-resize',
      index,
      startX: event.clientX,
      scale: measureScale(),
      widths: [...colWidths],
    });
  };

  const startRowResize = (event: React.PointerEvent, index: number) => {
    event.preventDefault();
    event.stopPropagation();
    startWindowDrag({
      kind: 'row-resize',
      index,
      startY: event.clientY,
      scale: measureScale(),
      heights: [...rowHeights],
    });
  };

  const startColMove = (event: React.PointerEvent, from: number) => {
    event.preventDefault();
    event.stopPropagation();
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    startWindowDrag({
      kind: 'col-move',
      from,
      left: rect.left,
      scale: measureScale(),
      widths: [...colWidths],
    });
  };

  const startRowMove = (event: React.PointerEvent, from: number) => {
    event.preventDefault();
    event.stopPropagation();
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    startWindowDrag({
      kind: 'row-move',
      from,
      top: rect.top,
      scale: measureScale(),
      heights: [...rowHeights],
    });
  };

  const borderStyle = el.borderStyle ?? 'solid';
  const cellBase: RichBaseStyle = {
    color: el.color,
    fontSize: el.fontSize,
    fontFamily: defaultFont,
    lineHeight: 1.32,
  };
  const selStyle: RichOverride = (() => {
    if (!cellSel) return {};
    const text = el.rows[cellSel.row]?.[cellSel.col] ?? '';
    const ranges = el.cellRich?.[cellSel.row]?.[cellSel.col] ?? null;
    const segment = richSegmentsOf(text, ranges).find(
      (item) => item.start <= cellSel.start && item.end >= cellSel.start,
    );
    return segment?.style ?? {};
  })();
  const hasSel = !!cellSel;
  const tableMarks: {
    id: string;
    label: string;
    glyph: ReactNode;
    className: string;
    active: boolean;
    patch: Partial<CanvasStyle>;
  }[] = [
    {
      id: 'bold',
      label: 'Fett',
      glyph: <Bold />,
      className: 'is-bold',
      active: !!selStyle.bold,
      patch: { textBold: !selStyle.bold },
    },
    {
      id: 'italic',
      label: 'Kursiv',
      glyph: <Italic />,
      className: 'is-italic',
      active: !!selStyle.italic,
      patch: { textItalic: !selStyle.italic },
    },
    {
      id: 'underline',
      label: 'Unterstrichen',
      glyph: <Underline />,
      className: 'is-underline',
      active: !!selStyle.underline,
      patch: { textUnderline: !selStyle.underline },
    },
    {
      id: 'strike',
      label: 'Durchgestrichen',
      glyph: <Strikethrough />,
      className: 'is-strike',
      active: !!selStyle.strike,
      patch: { textStrike: !selStyle.strike },
    },
  ];

  return (
    <div
      ref={ref}
      className={`el table-el ${editing ? 'editing' : ''}${dragging ? ' is-dragging' : ''}`}
      data-el-id={el.id}
      style={{
        left: el.x,
        top: el.y,
        width: el.w,
        height: el.h,
        color: el.color,
        fontSize: el.fontSize,
        overflow: 'visible',
        zIndex: editing ? 30 : undefined,
      }}
      onBlur={(event) => {
        const next = event.relatedTarget as Element | null;
        if (
          next &&
          (event.currentTarget.contains(next) ||
            next.closest('.table-format-bar, .popover, .color-pop'))
        ) {
          return;
        }
        commit(event.currentTarget);
      }}
    >
      <div
        className="table-el-clip"
        style={{
          background: el.fill === 'transparent' ? background : el.fill,
          borderRadius: el.radius ?? 0,
        }}
      >
        <table>
          <colgroup>
            {colWidths.map((width, index) => (
              <col key={index} style={{ width }} />
            ))}
          </colgroup>
          <tbody>
            {el.rows.map((row, ri) => (
              <tr key={ri} style={{ height: rowHeights[ri] }}>
                {row.map((cell, ci) => {
                  const fill = tableCellFill(el, ri, ci);
                  const segments = richSegmentsOf(
                    cell,
                    el.cellRich?.[ri]?.[ci] ?? null,
                  );
                  return (
                    <td
                      key={ci}
                      data-cell-r={ri}
                      data-cell-c={ci}
                      style={{
                        borderColor:
                          el.stroke === 'transparent' ? 'transparent' : `${el.stroke}55`,
                        borderStyle: borderStyle === 'none' ? 'none' : borderStyle,
                        background:
                          fill && fill !== 'transparent' ? fill : undefined,
                      }}
                      contentEditable={editing}
                      suppressContentEditableWarning
                      spellCheck={false}
                      onFocus={() => {
                        setActiveCell({ row: ri, col: ci });
                        useDocStore
                          .getState()
                          .setTableCell({ id: el.id, row: ri, col: ci });
                      }}
                      onKeyDown={(event: React.KeyboardEvent<HTMLElement>) => {
                        if (event.key === 'Escape') {
                          event.preventDefault();
                          event.currentTarget.blur();
                        }
                      }}
                    >
                      {segments.map((segment, index) => (
                        <span
                          key={index}
                          style={
                            segment.style && Object.keys(segment.style).length
                              ? richRunStyle(cellBase, segment.style)
                              : undefined
                          }
                        >
                          {segment.text}
                        </span>
                      ))}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && activeCell && (
        <div
          className="table-format-bar"
          contentEditable={false}
          onPointerDown={(event) => {
            event.stopPropagation();
            if ((event.target as HTMLElement).closest('input')) return;
            event.preventDefault();
          }}
        >
          {tableMarks.map((option) => (
            <button
              key={option.id}
              type="button"
              disabled={!hasSel}
              className={`${option.className}${option.active ? ' on' : ''}`}
              title={tx(option.label)}
              aria-label={tx(option.label)}
              onClick={() => applyCellFormat(option.patch)}
            >
              {option.glyph}
            </button>
          ))}
          <span className="table-format-sep" />
          <label className="table-format-size" title={tx('Größe')}>
            <Type size={11} aria-hidden="true" />
            <input
              type="number"
              min={8}
              max={96}
              value={Math.round(selStyle.fontSize ?? el.fontSize)}
              disabled={!hasSel}
              aria-label={tx('Größe')}
              onChange={(event) => {
                const next = Number(event.target.value);
                if (Number.isFinite(next)) {
                  applyCellFormat({ fontSize: Math.max(8, next) });
                }
              }}
            />
          </label>
          <ColorPicker
            value={selStyle.color ?? el.color}
            onChange={(value) => applyCellFormat({ textColor: value })}
          />
          <ColorPicker
            value={selStyle.highlight ?? 'transparent'}
            allowTransparent
            onChange={(value) => applyCellFormat({ textHighlight: value })}
          />
        </div>
      )}
      {!editing && (
        <div className="table-overlays">
          {colEdges.slice(1, cols).map((edge, index) => (
            <span
              key={`col-resize-${index}`}
              className="table-overlay table-col-resize"
              title={tx('Spaltenbreite ändern')}
              style={{ left: edge - 4 }}
              onPointerDown={(event) => startColResize(event, index)}
            />
          ))}
          {rowEdges.slice(1, rowCount).map((edge, index) => (
            <span
              key={`row-resize-${index}`}
              className="table-overlay table-row-resize"
              title={tx('Zeilenhöhe ändern')}
              style={{ top: edge - 4 }}
              onPointerDown={(event) => startRowResize(event, index)}
            />
          ))}
          {colWidths.map((width, ci) => (
            <span
              key={`col-grip-${ci}`}
              className="table-overlay table-col-grip"
              title={tx('Spalte verschieben')}
              style={{ left: colEdges[ci] + width / 2 - 9, top: -17 }}
              onPointerDown={(event) => startColMove(event, ci)}
            >
              <GripHorizontal size={11} />
            </span>
          ))}
          {rowHeights.map((height, ri) => (
            <span
              key={`row-grip-${ri}`}
              className="table-overlay table-row-grip"
              title={tx('Zeile verschieben')}
              style={{ left: -17, top: rowEdges[ri] + height / 2 - 9 }}
              onPointerDown={(event) => startRowMove(event, ri)}
            >
              <GripVertical size={11} />
            </span>
          ))}
          <button
            type="button"
            className="table-overlay table-add-row"
            title={tx('Zeile hinzufügen')}
            aria-label={tx('Zeile hinzufügen')}
            style={{
              left: -17,
              top:
                rowEdges[rowCount - 1] +
                rowHeights[rowCount - 1] / 2 +
                11,
            }}
            onPointerDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onClick={(event) => {
              event.stopPropagation();
              onPatch(addTableRow(el), true);
            }}
          >
            <Plus size={11} />
          </button>
          <button
            type="button"
            className="table-overlay table-add-col"
            title={tx('Spalte hinzufügen')}
            aria-label={tx('Spalte hinzufügen')}
            style={{
              left:
                colEdges[cols - 1] + colWidths[cols - 1] / 2 + 11,
              top: -17,
            }}
            onPointerDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onClick={(event) => {
              event.stopPropagation();
              onPatch(addTableColumn(el), true);
            }}
          >
            <Plus size={11} />
          </button>
          {dropHint && (
            <span
              className={`table-overlay table-drop-line ${dropHint.kind}`}
              style={
                dropHint.kind === 'col'
                  ? { left: colEdges[dropHint.index] }
                  : { top: rowEdges[dropHint.index] }
              }
            />
          )}
        </div>
      )}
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
