import type { JSONContent } from '@tiptap/react';

export type GitaMode = 'page' | 'canvas';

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

export type GitaElement =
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

export interface GitaDoc {
  version: 1;
  mode: GitaMode;
  palette: string;
  page: JSONContent;
  elements: GitaElement[];
  connections: Connection[];
  view: CanvasView;
  defaultFont: string;
  defaultFontSize: number;
}

export const isTextual = (el: GitaElement) =>
  el.type === 'note' || el.type === 'table' || el.type === 'code';
