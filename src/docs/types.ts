import type { JSONContent } from '@tiptap/react';
import type { LineStyle } from '../lib/lineStyle';
import type { AnchorId } from './geometry';
import type { CalcSeq } from './calcTree';

export type DocMode = 'page' | 'canvas';

export type ShapeKind =
  | 'rect'
  | 'ellipse'
  | 'triangle'
  | 'diamond'
  | 'star'
  | 'ngon'
  | 'drop'
  | 'heart'
  | 'speech'
  | 'thought'
  | 'lightning'
  | 'moon'
  | 'scroll'
  | 'scrollHorizontal'
  | 'flag'
  | 'arrow'
  | 'rightTriangle'
  | 'parallelogram'
  | 'trapezoid'
  | 'cuboid'
  | 'ellipsoid'
  | 'cylinder'
  | 'beveledRect'
  | 'isoCuboid'
  | 'gear'
  | 'prism'
  | 'nhedron';

/** Optional entrance animation while a scene step reveals the element. */
export type CanvasAnim = 'none' | 'fade' | 'slide-up' | 'slide-left' | 'zoom';

export interface BaseElement {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Entrance animation; missing means no animation. */
  anim?: CanvasAnim;
  /** Animation length in milliseconds. */
  animDuration?: number;
}

/** Formatting overrides for one range of text inside a note. */
export interface NoteTextRange {
  start: number;
  end: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  /** `none` cancels a superscript or subscript inherited from the note. */
  script?: 'none' | 'sub' | 'super';
  color?: string;
  colorAlpha?: number;
  /** Highlight behind these characters; separate from the box background. */
  highlight?: string;
  highlightAlpha?: number;
  fontSize?: number;
  fontFamily?: string;
}

export interface NoteElement extends BaseElement {
  type: 'note';
  text: string;
  fontSize: number;
  fontFamily: string;
  color: string;
  /** 0–1 opacity of `color`; older notes are fully opaque. */
  colorAlpha?: number;
  /** Box background colour; separate from the text highlight. */
  fill: string;
  /** 0–1 opacity of `fill`; older notes are fully opaque. */
  fillAlpha?: number;
  /** Highlight behind the whole note text; used by older documents. */
  highlight?: string;
  /** 0–1 opacity of the whole-note highlight. */
  highlightAlpha?: number;
  radius: number;
  /** Padding on both axes; when `paddingX`/`paddingY` are missing. */
  padding: number;
  paddingX?: number;
  paddingY?: number;
  /** Line height of the text; older notes use 1.32. */
  lineHeight?: number;
  align: 'left' | 'center' | 'right' | 'justify';
  bold: boolean;
  italic: boolean;
  underline?: boolean;
  strike?: boolean;
  /** Superscript or subscript text. */
  script?: 'sub' | 'super';
  border: boolean;
  /** Box border colour; transparent means no border. */
  stroke?: string;
  strokeAlpha?: number;
  strokeWidth?: number;
  /** Box border pattern: solid, dashed or dotted. */
  lineStyle?: LineStyle;
  /** Colour of the box shadow/glow; transparent means none. */
  shadowColor?: string;
  /** 0–1 opacity of the box shadow/glow; older notes are fully opaque. */
  shadowAlpha?: number;
  /** Blur radius of the box shadow/glow in pixels; 0 means none. */
  shadowRadius?: number;
  /** Formatting overrides for selected character ranges. */
  rich?: NoteTextRange[];
}

export interface SpeechTail {
  /** X position (0–1) of the left tail base on the bubble bottom edge. */
  left: number;
  /** X position (0–1) of the right tail base on the bubble bottom edge. */
  right: number;
  /** Tail tip position as normalized [x, y] of the shape box. */
  tip: [number, number];
}

/** Normalized centers of the two small thought-bubble circles. */
export type ThoughtBubbles = [[number, number], [number, number]];

export interface ShapeElement extends BaseElement {
  type: 'shape';
  shape: ShapeKind;
  /** Mirror the shape outline left to right. */
  flipX?: boolean;
  /** Mirror the shape outline top to bottom. */
  flipY?: boolean;
  /** Rotation in degrees around the shape centre. */
  rotation?: number;
  fill: string;
  /** 0–1 opacity of the fill; older shapes are fully opaque. */
  fillAlpha?: number;
  stroke: string;
  /** 0–1 opacity of the outline; older shapes are fully opaque. */
  strokeAlpha?: number;
  strokeWidth: number;
  dashed: boolean;
  /** Solid, dashed or dotted outline; `dashed` stays for older documents. */
  lineStyle?: LineStyle;
  radius: number;
  /** Per-corner radii for rectangles: top-left, top-right, bottom-right, bottom-left. */
  cornerRadii?: [number, number, number, number];
  sides: number;
  /** Inner radius of a star as a fraction of the outer radius (0–1). */
  starRatio?: number;
  /** Arrow shaft thickness as a fraction of its height (0.08–0.68). */
  arrowRatio?: number;
  /** Moon phase: 0 = new moon, 0.5 = half moon, 1 = full moon. */
  moonPhase?: number;
  /** Flag wave amplitude: 0 = flat, 0.5 = default wave, 1 = strongest wave. */
  flagAmplitude?: number;
  /** Custom speech-bubble tail points; missing uses the default tail. */
  speechTail?: SpeechTail;
  /** Custom centers of the two small thought-bubble circles. */
  thoughtBubbles?: ThoughtBubbles;
  /** Gear tooth root radius as a fraction of the outer radius (0.35–0.92). */
  gearRatio?: number;
  /** Centered label inside the shape; older shapes have none. */
  text?: string;
  /** Font size of the label; 16 when missing. */
  fontSize?: number;
  /** Font family of the label; the document font when missing. */
  fontFamily?: string;
  /** Colour of the label; the stroke colour when missing. */
  color?: string;
  /** Colour of the shape shadow/glow; transparent means none. */
  shadowColor?: string;
  /** 0–1 opacity of the shape shadow/glow; older shapes are fully opaque. */
  shadowAlpha?: number;
  /** Blur radius of the shape shadow/glow in pixels; 0 means none. */
  shadowRadius?: number;
  /** Shape element converted into a minimizable canvas. */
  minimizable?: boolean;
  /** Minimizable shape folded to its small plus button. */
  collapsed?: boolean;
  /** Elements that belong inside the shape and hide while it is folded. */
  contentIds?: string[];
  /** Geometry saved while the shape is folded. */
  openState?: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
}

export interface StrokeElement extends BaseElement {
  type: 'stroke';
  points: [number, number][];
  /** Optional per-point pen pressure (0–1), recorded from pointer events. */
  pressures?: number[];
  color: string;
  size: number;
  mode: 'pen' | 'marker';
  alpha: number;
  lineStyle?: LineStyle;
  /** Highlighter nib shape for this stroke; older strokes are round. */
  tip?: 'round' | 'rect';
}

export type LineHeadKind = 'none' | 'round' | 'edge' | 'chevron' | 'triangle';
export type NodeMirroring = 'free' | 'smooth' | 'symmetric';

export interface LineLink {
  id: string;
  anchor: AnchorId;
}

export interface LineElement extends BaseElement {
  type: 'line';
  color: string;
  /** 0–1 opacity of the line colour; older lines are fully opaque. */
  colorAlpha?: number;
  width: number;
  dashed: boolean;
  lineStyle?: LineStyle;
  startArrow: boolean;
  endArrow: boolean;
  /** Shared cap style for both arrow ends; older lines are triangles. */
  headKind?: LineHeadKind;
  curve: number;
  /** Position of the bend along the chord, 0…1. */
  bendAt?: number;
  /** Editable intermediate nodes, offset from the line start. */
  nodes?: [number, number][];
  /** Handle mirroring per intermediate node; missing values stay sharp. */
  nodeMirroring?: NodeMirroring[];
  /** Smoothing radius (px) applied to sharp corners of the vector path. */
  cornerRadius?: number;
  /** Closed vector paths join the last anchor back to the first. */
  closed?: boolean;
  /** Fill for closed vector paths; open lines never use it. */
  fill?: string;
  /** Colour of the line shadow/glow; transparent means none. */
  shadowColor?: string;
  /** 0–1 opacity of the line shadow/glow; older lines are fully opaque. */
  shadowAlpha?: number;
  /** Blur radius of the line shadow/glow in pixels; 0 means none. */
  shadowRadius?: number;
  /** Closed vector shape converted into a minimizable canvas. */
  minimizable?: boolean;
  /** Minimizable shape folded to a small version of itself. */
  collapsed?: boolean;
  /** Elements that belong inside the shape and hide while it is folded. */
  contentIds?: string[];
  /** Geometry saved while the shape is folded. */
  openState?: {
    x: number;
    y: number;
    w: number;
    h: number;
    nodes?: [number, number][];
    width?: number;
  };
  /** A one-anchor vector path; rendered as a dot at its x/y position. */
  vectorPoint?: boolean;
  /** Element anchors that the start/end of the line follows. */
  startLink?: LineLink;
  endLink?: LineLink;
  /** Optional anchor links for the intermediate nodes. */
  nodeLinks?: (LineLink | null)[];
}

export interface ImageElement extends BaseElement {
  type: 'image';
  src: string;
  radius: number;
  /** PDF printout page: sits below ink so drawings stay on top by default. */
  underlay?: boolean;
}

export interface TableElement extends BaseElement {
  type: 'table';
  rows: string[][];
  fontSize: number;
  color: string;
  fill: string;
  /** Border colour of the table grid. */
  stroke: string;
  /** Border pattern: solid, dashed, dotted or none. */
  borderStyle?: LineStyle;
  radius?: number;
  /** Column widths in document units; missing means equal columns. */
  colWidths?: number[];
  /** Row heights in document units; missing means equal rows. */
  rowHeights?: number[];
  /** Per-cell surface colours; null uses the table fill. */
  cellFills?: (string | null)[][];
  /** Per-cell text formatting overrides for selected character ranges. */
  cellRich?: (NoteTextRange[] | null)[][];
}

export interface CodeElement extends BaseElement {
  type: 'code';
  code: string;
  language: string;
  fontSize: number;
  fill: string;
  color: string;
  radius?: number;
}

export type WidgetKind =
  | 'link'
  | 'file'
  | 'filecard'
  | 'site'
  | 'pdf'
  | 'date'
  | 'contact'
  | 'place'
  | 'quote'
  | 'task'
  | 'emoji'
  | 'symbol'
  | 'timer'
  | 'interval'
  | 'stopwatch'
  | 'alarm'
  | 'worldclock'
  | 'metronome'
  | 'calculator'
  | 'unit'
  | 'equation'
  | 'graph'
  | 'graph3d'
  | 'chart'
  | 'mathtable'
  | 'flashcard'
  | 'quiz'
  | 'poll'
  | 'wheel'
  | 'dice'
  | 'coin'
  | 'chess'
  | 'weather'
  | 'stock'
  | 'tuner'
  | 'audio'
  | 'video'
  | 'pinned'
  | 'recent'
  | 'tasks'
  | 'mail'
  | 'minimizable'
  /** Old name of `minimizable`; kept so saved documents still open. */
  | 'compromised';

/** Optional badge shape behind an emoji or symbol glyph. */
export type GlyphShape = 'none' | 'circle' | 'square' | 'rounded' | 'diamond';

/** One step of an interval timer. */
export interface WidgetInterval {
  label: string;
  seconds: number;
}

/** One point of a note stroke, relative to the note area (0..1). */
export interface NotePoint {
  x: number;
  y: number;
}

/** One drawn item inside a minimizable note, in 0..1 of the note area. */
export type NoteItemTool =
  | 'pen'
  | 'marker'
  | 'vector'
  | 'shape'
  | 'text'
  /* Old notes kept shapes under their own name. */
  | 'rect'
  | 'ellipse';

export interface NoteStroke {
  tool: NoteItemTool;
  color: string;
  width: number;
  points: NotePoint[];
  /** Kind of a `shape` item; old `rect`/`ellipse` items fall back to theirs. */
  shape?: ShapeKind;
  fill?: string;
  /** 0–1, for the highlighter. */
  opacity?: number;
  dashed?: boolean;
  text?: string;
  /** Text size in pixels. */
  size?: number;
}

/** One live card on the canvas; `widget` selects the renderer. */
export interface WidgetElement extends BaseElement {
  type: 'widget';
  widget: WidgetKind;
  title: string;
  text: string;
  url: string;
  fileId: string;
  date: string;
  time: string;
  author: string;
  role: string;
  email: string;
  phone: string;
  done: boolean;
  glyph: string;
  glyphShape?: GlyphShape;
  zones: string[];
  bpm: number;
  /** Metronome meter; older documents fall back to 4/4. */
  beatsPerBar?: number;
  beatUnit?: number;
  /** Interval timer: steps, rounds and the rest between rounds. */
  intervals?: WidgetInterval[];
  rounds?: number;
  restSeconds?: number;
  seconds: number;
  expression: string;
  /** Calculator widget: visual expression tree, independent of text syntax. */
  calcTree?: CalcSeq;
  /** Calculator widget: result format, angle unit and decimal places. */
  calcOutput?: 'decimal' | 'fraction';
  calcAngle?: 'rad' | 'deg';
  calcDecimals?: number;
  /** Math widgets: show the number/operator pad inside the card. */
  keypad?: boolean;
  value: number;
  fromUnit: string;
  toUnit: string;
  values: number[];
  labels: string[];
  back: string;
  options: string[];
  /** Wheel option colours, aligned with `options`; missing entries use the default palette. */
  optionColors?: string[];
  src: string;
  /** Place widget: map zoom level, overrides the embed URL default. */
  mapZoom?: number;
  /** Weather widget: resolved coordinates of `text` (the place name). */
  lat?: number;
  lon?: number;
  /** Stock widget: the Yahoo Finance ticker in `text` and the chosen period. */
  stockRange?: '1d' | '5d' | '1mo' | '3mo' | '6mo' | '1y' | '5y';
  /** Math table: raw cell contents; formulas start with `=`. */
  cells?: string[][];
  /** Math table: per-cell display formats such as percent, currency, date or time. */
  formats?: string[][];
  /** Chess widget: moves from the initial position, e.g. `e2e4`. */
  chessMoves?: string[];
  /** Quiz widget: correct option and the option the reader picked. */
  quizCorrect?: number;
  quizChoice?: number;
  /** Poll widget: votes per option and the option this reader picked. */
  pollVotes?: number[];
  pollChoice?: number;
  /** Old miniature fields of the former “compromised canvas” widget. */
  previewScale?: number;
  previewHidden?: boolean;
  previewFrames?: boolean;
  /** Minimizable note: ink and shapes, points are 0..1 of the note area. */
  noteStrokes?: NoteStroke[];
  /** A minimizable note that is folded to its small icon. */
  collapsed?: boolean;
  /** Size the note returns to when it opens again. */
  openSize?: { w: number; h: number };
  fill: string;
  /** 0–1 opacity of the fill colour; defaults to 1. */
  fillAlpha?: number;
  color: string;
  /** 0–1 opacity of the text colour; defaults to 1. */
  colorAlpha?: number;
  accent: string;
  /** 0–1 opacity of the accent colour; defaults to 1. */
  accentAlpha?: number;
  radius: number;
  fontSize: number;
  /** Border pattern of the widget card. */
  lineStyle?: LineStyle;
  /** Colour of the widget border; defaults to the text colour. */
  borderColor?: string;
  /** 0–1 opacity of the widget border; defaults to the card border opacity. */
  borderAlpha?: number;
  /** Width of the widget border in pixels; defaults to 1. */
  borderWidth?: number;
  /** Colour of the widget shadow/glow; transparent means none. */
  shadowColor?: string;
  /** 0–1 opacity of the widget shadow/glow; defaults to 1. */
  shadowAlpha?: number;
  /** Blur radius of the widget shadow/glow in pixels; 0 means none. */
  shadowRadius?: number;
}

export type DocElement =
  | NoteElement
  | ShapeElement
  | StrokeElement
  | LineElement
  | ImageElement
  | TableElement
  | CodeElement
  | WidgetElement;

export interface Connection {
  id: string;
  from: string;
  to: string;
  /** Optional anchor side/corner on each element; older links use centres. */
  fromAnchor?: AnchorId;
  toAnchor?: AnchorId;
  label?: string;
}

export interface CanvasView {
  x: number;
  y: number;
  zoom: number;
}

/** Presentation frames placed on the infinite canvas. */
export type SceneTransition = 'move' | 'fade' | 'jump';

export type SceneStep = string | string[];

export interface CanvasScene {
  id: string;
  /** Stable label in the presentation list. */
  name?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Background of the frame while presenting. */
  background: string;
  /**
   * `jump` is a hard cut; `fade` blends the scene in; `move` travels from the
   * previous scene to this one. Going back plays the move in reverse.
   */
  transition: SceneTransition;
  /**
   * Reveal groups in order. A group with several ids reveals them together.
   * Plain string entries are kept for documents from before step grouping.
   */
  sequence: SceneStep[];
  /** Excluded scenes stay on the canvas but are skipped while presenting. */
  excluded?: boolean;
}

export type PageFormat = 'a4' | 'letter' | 'a5';
export type PageOrientation = 'portrait' | 'landscape';
export type PageMargin = 'narrow' | 'normal' | 'wide';

export interface PageSetup {
  format: PageFormat;
  orientation: PageOrientation;
  /** Preset margins; custom values below take precedence when set. */
  margin: PageMargin;
  /** Custom page margins in centimetres. */
  marginX?: number;
  marginY?: number;
  /** Custom page size in millimetres; overrides the format when both are set. */
  customWidthMm?: number;
  customHeightMm?: number;
}

/** Per-page view transform used by the page tools (PDF-style rotate/flip). */
export interface PageTransform {
  rotate?: 0 | 90 | 180 | 270;
  flipX?: boolean;
  flipY?: boolean;
}

/** Defaults for every text document; persisted with the doc. */
export const DEFAULT_PAGE_SETUP: PageSetup = {
  format: 'a4',
  orientation: 'portrait',
  margin: 'normal',
};

/** Page geometry in CSS pixels (96 dpi) and margin presets. */
export const PAGE_GEOMETRY: Record<PageFormat, { width: number; height: number; label: string }> = {
  a4: { width: 794, height: 1123, label: 'A4 · 210 × 297 mm' },
  letter: { width: 816, height: 1056, label: 'Letter · 8,5 × 11 in' },
  a5: { width: 559, height: 794, label: 'A5 · 148 × 210 mm' },
};

export const PAGE_MARGINS: Record<PageMargin, { x: number; y: number; label: string }> = {
  narrow: { x: 44, y: 44, label: 'schmal' },
  normal: { x: 76, y: 70, label: 'normal' },
  wide: { x: 112, y: 96, label: 'breit' },
};

/** Centimetres to CSS pixels at 96 dpi. */
export const CM_PX = 96 / 2.54;

/** Effective page margins in centimetres: custom values win over the preset. */
export function pageMarginsCm(setup?: PageSetup) {
  const config = setup ?? DEFAULT_PAGE_SETUP;
  const preset = PAGE_MARGINS[config.margin] ?? PAGE_MARGINS.normal;
  const round = (value: number) => Math.round(value * 10) / 10;
  return {
    x: config.marginX ?? round(preset.x / CM_PX),
    y: config.marginY ?? round(preset.y / CM_PX),
  };
}

export function pageMetrics(setup?: PageSetup) {
  const config = setup ?? DEFAULT_PAGE_SETUP;
  const size = PAGE_GEOMETRY[config.format] ?? PAGE_GEOMETRY.a4;
  const margins = pageMarginsCm(config);
  const landscape = config.orientation === 'landscape';
  const custom = config.customWidthMm && config.customHeightMm;
  const width = custom
    ? (config.customWidthMm as number) * CM_PX
    : landscape
      ? size.height
      : size.width;
  const height = custom
    ? (config.customHeightMm as number) * CM_PX
    : landscape
      ? size.width
      : size.height;
  const padX = margins.x * CM_PX;
  const padY = margins.y * CM_PX;
  return {
    width,
    height,
    padX,
    padY,
    contentWidth: width - padX * 2,
    contentHeight: height - padY * 2 - 72,
    label: size.label,
  };
}

export interface Doc {
  version: 1;
  mode: DocMode;
  palette: string;
  page: JSONContent;
  /** Text: one entry per sheet. `page` mirrors the first sheet for old code. */
  pages?: JSONContent[];
  pageSetup?: PageSetup;
  /** Rotation and mirroring per page, parallel to `pages`. */
  pageTransforms?: PageTransform[];
  elements: DocElement[];
  connections: Connection[];
  /** Ordered presentation scenes; empty or absent for plain canvases. */
  scenes?: CanvasScene[];
  view: CanvasView;
  defaultFont: string;
  defaultFontSize: number;
}

export const isTextual = (el: DocElement) =>
  el.type === 'note' || el.type === 'table' || el.type === 'code' || el.type === 'shape';
