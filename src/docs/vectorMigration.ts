import { uid } from '../lib/utils';
import type { CanvasScene, Doc, DocElement } from './types';

type UnknownRecord = Record<string, unknown>;

const record = (value: unknown): UnknownRecord | null =>
  value && typeof value === 'object' ? (value as UnknownRecord) : null;

const num = (value: unknown, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const text = (value: unknown, fallback: string) =>
  typeof value === 'string' && value ? value : fallback;

/**
 * Old Vector files stored a flat list of shapes. Canvas has richer elements,
 * so map every supported shape to the closest Canvas element and wrap the
 * drawing in one scene that keeps the original artboard size.
 */
export function vectorDocToCanvas(data: unknown): Doc | null {
  const source = record(data);
  if (!source || !Array.isArray(source.shapes)) return null;

  const elements: DocElement[] = [];

  for (const entry of source.shapes) {
    const shape = record(entry);
    if (!shape || typeof shape.kind !== 'string') continue;

    if (shape.kind === 'rect') {
      elements.push({
        id: text(shape.id, uid('s_')),
        type: 'shape',
        shape: 'rect',
        x: num(shape.x, 0),
        y: num(shape.y, 0),
        w: Math.max(1, num(shape.w, 160)),
        h: Math.max(1, num(shape.h, 120)),
        fill: text(shape.fill, '#E8DFD0'),
        stroke: text(shape.stroke, '#1B1712'),
        strokeWidth: Math.max(0.5, num(shape.strokeWidth, 1.5)),
        dashed: false,
        radius: Math.max(0, num(shape.radius, 0)),
        sides: 6,
      });
      continue;
    }

    if (shape.kind === 'ellipse') {
      elements.push({
        id: text(shape.id, uid('s_')),
        type: 'shape',
        shape: 'ellipse',
        x: num(shape.x, 0),
        y: num(shape.y, 0),
        w: Math.max(1, num(shape.w, 160)),
        h: Math.max(1, num(shape.h, 120)),
        fill: text(shape.fill, '#E8DFD0'),
        stroke: text(shape.stroke, '#1B1712'),
        strokeWidth: Math.max(0.5, num(shape.strokeWidth, 1.5)),
        dashed: false,
        radius: 0,
        sides: 6,
      });
      continue;
    }

    if (shape.kind === 'line') {
      const x1 = num(shape.x1, 0);
      const y1 = num(shape.y1, 0);
      elements.push({
        id: text(shape.id, uid('l_')),
        type: 'line',
        x: x1,
        y: y1,
        w: num(shape.x2, x1 + 100) - x1,
        h: num(shape.y2, y1) - y1,
        color: text(shape.stroke, '#1B1712'),
        width: Math.max(0.5, num(shape.strokeWidth, 1.5)),
        dashed: false,
        startArrow: false,
        endArrow: false,
        curve: 0,
        bendAt: 0.5,
      });
      continue;
    }

    if (shape.kind === 'text') {
      const fontSize = Math.max(6, num(shape.fontSize, 18));
      const value = text(shape.text, '');
      const lines = value.split('\n');
      const width = Math.max(
        160,
        ...lines.map((line) => line.length * fontSize * 0.6 + 24),
      );
      elements.push({
        id: text(shape.id, uid('n_')),
        type: 'note',
        x: num(shape.x, 0),
        y: num(shape.y, 0),
        w: width,
        h: Math.max(fontSize * 1.4, lines.length * fontSize * 1.3 + 8),
        text: value,
        fontSize,
        fontFamily: text(shape.fontFamily, 'Inter'),
        color: text(shape.fill, '#1B1712'),
        fill: 'transparent',
        radius: 0,
        padding: 0,
        align: 'left',
        bold: false,
        italic: false,
        border: false,
      });
    }
  }

  const width = Math.max(160, num(source.width, 1280));
  const height = Math.max(90, num(source.height, 800));
  const scene: CanvasScene = {
    id: uid('sc_'),
    name: 'Seite 1',
    x: 0,
    y: 0,
    w: width,
    h: height,
    background: text(source.background, '#FFFFFF'),
    transition: 'jump',
    sequence: [],
  };

  return {
    version: 1,
    mode: 'canvas',
    palette: 'paper',
    page: { type: 'doc', content: [{ type: 'paragraph' }] },
    elements,
    connections: [],
    scenes: [scene],
    view: { x: 0, y: 0, zoom: 1 },
    defaultFont: 'Inter',
    defaultFontSize: 17,
  };
}
