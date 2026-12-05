import type { JSONContent } from '@tiptap/react';

export type DocMode = 'page' | 'canvas';

export type ShapeKind = 'rect' | 'ellipse' | 'triangle' | 'diamond' | 'star' | 'ngon';

export interface BaseElement {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface NoteElement extends BaseElement {
  type: 'note';
  text: string;
  fontSize: number;
  fontFamily: string;
  color: string;
  fill: string;
  radius: number;
  padding: number;
  align: 'left' | 'center' | 'right';
  bold: boolean;
  italic: boolean;
  border: boolean;
}

export interface ShapeElement extends BaseElement {
  type: 'shape';
  shape: ShapeKind;
  fill: string;
  stroke: string;
  strokeWidth: number;
  dashed: boolean;
  radius: number;
  sides: number;
}

export interface StrokeElement extends BaseElement {
  type: 'stroke';
  points: [number, number][];
  color: string;
  size: number;
  mode: 'pen' | 'marker';
  alpha: number;
}

export interface LineElement extends BaseElement {
  type: 'line';
  color: string;
  width: number;
  dashed: boolean;
  startArrow: boolean;
  endArrow: boolean;
  curve: number;
}

export interface ImageElement extends BaseElement {
  type: 'image';
  src: string;
  radius: number;
}

export interface TableElement extends BaseElement {
  type: 'table';
  rows: string[][];
  header: boolean;
  fontSize: number;
  color: string;
  fill: string;
  stroke: string;
}

export interface CodeElement extends BaseElement {
  type: 'code';
  code: string;
  language: string;
  fontSize: number;
  fill: string;
  color: string;
}

export type DocElement =
  | NoteElement
  | ShapeElement
  | StrokeElement
  | LineElement
  | ImageElement
  | TableElement
  | CodeElement;

export interface Connection {
  id: string;
  from: string;
  to: string;
  label?: string;
}

export interface CanvasView {
  x: number;
  y: number;
  zoom: number;
}

export type PageFormat = 'a4' | 'letter' | 'a5';
export type PageOrientation = 'portrait' | 'landscape';
export type PageMargin = 'narrow' | 'normal' | 'wide';

export interface PageSetup {
  format: PageFormat;
  orientation: PageOrientation;
  margin: PageMargin;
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

export function pageMetrics(setup?: PageSetup) {
  const config = setup ?? DEFAULT_PAGE_SETUP;
  const size = PAGE_GEOMETRY[config.format] ?? PAGE_GEOMETRY.a4;
  const margin = PAGE_MARGINS[config.margin] ?? PAGE_MARGINS.normal;
  const landscape = config.orientation === 'landscape';
  const width = landscape ? size.height : size.width;
  const height = landscape ? size.width : size.height;
  const padX = margin.x;
  const padY = margin.y;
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
  elements: DocElement[];
  connections: Connection[];
  view: CanvasView;
  defaultFont: string;
  defaultFontSize: number;
}

export const isTextual = (el: DocElement) =>
  el.type === 'note' || el.type === 'table' || el.type === 'code';
