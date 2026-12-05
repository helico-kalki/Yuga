interface ShapeBase {
  id: string;
}

export interface RectShape extends ShapeBase {
  kind: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
}

export interface EllipseShape extends ShapeBase {
  kind: 'ellipse';
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
}

export interface LineShape extends ShapeBase {
  kind: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: string;
  strokeWidth: number;
}

export interface TextShape extends ShapeBase {
  kind: 'text';
  x: number;
  y: number;
  text: string;
  fontSize: number;
  fontFamily: string;
  fill: string;
}

export type VectorShape = RectShape | EllipseShape | LineShape | TextShape;

export interface VectorDoc {
  version: 1;
  width: number;
  height: number;
  background: string;
  shapes: VectorShape[];
}

export const VECTOR_W = 1280;
export const VECTOR_H = 800;
