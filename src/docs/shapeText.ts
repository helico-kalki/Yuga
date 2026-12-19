import type { ShapeKind } from './types';

export interface ShapeTextBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Default font size of a shape label. */
export const SHAPE_LABEL_SIZE = 16;

/** Smallest size a label may shrink to before it is clipped. */
export const SHAPE_LABEL_MIN = 8;

/**
 * Breaks a label into lines that fit `width` at `size`. The canvas view wraps
 * with real text layout; this estimate is used for fitting and for export, so
 * both stay on the same font size.
 */
export function wrapShapeLabel(text: string, width: number, size: number): string[] {
  const maxChars = Math.max(1, Math.floor(width / Math.max(1, size * 0.6)));
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (next.length <= maxChars) {
        line = next;
      } else {
        if (line) lines.push(line);
        line = word.length <= maxChars ? word : word.slice(0, maxChars);
      }
    }
    lines.push(line);
  }
  return lines.length ? lines : [''];
}

/** Largest font size (at most `preferred`) whose wrapped lines fit the box. */
export function fitShapeLabelSize(
  text: string,
  width: number,
  height: number,
  preferred = SHAPE_LABEL_SIZE,
): number {
  if (!text.trim() || width <= 0 || height <= 0) return preferred;
  for (let size = Math.max(SHAPE_LABEL_MIN, preferred); size >= SHAPE_LABEL_MIN; size -= 1) {
    const lines = wrapShapeLabel(text, width, size);
    if (lines.length * size * 1.25 <= height) return size;
  }
  return SHAPE_LABEL_MIN;
}

/**
 * Centered box that fits fully inside the shape silhouette.
 *
 * A shape label is rendered in this box with `overflow: hidden`, so the text
 * can never leave the outline — also for stars, triangles and polygons.
 * Coordinates are relative to the shape rectangle (0…w, 0…h).
 */
export function shapeTextBox(
  shape: ShapeKind,
  w: number,
  h: number,
  sides = 5,
  starRatio = 0.42,
  gearRatio = 0.72,
): ShapeTextBox {
  const pad = Math.min(12, Math.max(3, Math.min(w, h) * 0.05));
  const innerW = Math.max(0, w - pad * 2);
  const innerH = Math.max(0, h - pad * 2);
  const centered = (width: number, height: number): ShapeTextBox => ({
    x: (w - width) / 2,
    y: (h - height) / 2,
    width,
    height,
  });

  switch (shape) {
    case 'rect':
      return { x: pad, y: pad, width: innerW, height: innerH };
    case 'ellipse':
      /* An axis-aligned box of 0.7 of the axes stays inside the ellipse. */
      return centered(innerW * 0.7, innerH * 0.7);
    case 'diamond':
      return centered(innerW * 0.5, innerH * 0.5);
    case 'triangle': {
      /* Centroid at 2/3 height; width grows from the tip to the base. */
      const width = innerW * 0.42;
      const height = innerH * 0.4;
      return { x: (w - width) / 2, y: (h * 2) / 3 - height / 2, width, height };
    }
    case 'star': {
      /* The inner vertices form a small polygon around the center. */
      const side =
        safePolygonSide(Math.max(3, Math.round(sides))) *
        Math.min(innerW, innerH) *
        Math.max(0.1, starRatio);
      return centered(side, side);
    }
    case 'ngon': {
      const n = Math.max(3, Math.round(sides));
      if (n === 3) {
        const width = innerW * 0.42;
        const height = innerH * 0.4;
        return { x: (w - width) / 2, y: (h * 2) / 3 - height / 2, width, height };
      }
      if (n === 4) return centered(innerW * 0.5, innerH * 0.5);
      const side = safePolygonSide(n) * Math.min(innerW, innerH);
      return centered(side, side);
    }
    case 'drop':
    case 'heart':
      return centered(innerW * 0.5, innerH * 0.42);
    case 'speech':
      return { x: pad, y: pad, width: innerW, height: innerH * 0.68 };
    case 'thought':
      return { x: w * 0.18, y: h * 0.18, width: w * 0.64, height: h * 0.42 };
    case 'rightTriangle': {
      const width = innerW * 0.46;
      const height = innerH * 0.46;
      return { x: pad, y: h - pad - height, width, height };
    }
    case 'flag':
      return centered(innerW * 0.62, innerH * 0.4);
    case 'gear': {
      const root = Math.max(0.35, Math.min(0.92, gearRatio));
      const side = Math.min(w, h) * root * Math.SQRT1_2 * 0.85;
      return centered(side, side);
    }
    case 'prism':
      return centered(innerW * 0.5, innerH * 0.42);
    case 'nhedron':
      return centered(innerW * 0.5, innerH * 0.42);
    case 'scroll':
      return { x: w * 0.22, y: h * 0.23, width: w * 0.52, height: h * 0.54 };
    case 'scrollHorizontal':
      return { x: w * 0.31, y: h * 0.1, width: w * 0.38, height: h * 0.65 };
    default:
      return { x: pad, y: pad, width: innerW, height: innerH };
  }
}

/**
 * Largest centered square side as a fraction of the smallest shape dimension
 * for a regular n-gon with a vertex at the top. Sampled over one eighth turn;
 * the polygon is symmetric, so the tightest ray lies at 45°.
 * `worst` is the edge distance in units of the circumradius R = min / 2;
 * a square with half-diagonal d has side √2 · d, so side / min = √2 · worst / 2.
 */
function safePolygonSide(n: number): number {
  const step = (Math.PI * 2) / n;
  const apothem = Math.cos(Math.PI / n);
  let worst = Number.POSITIVE_INFINITY;
  for (let degrees = 0; degrees <= 45; degrees += 3) {
    const ray = (degrees * Math.PI) / 180 - Math.PI / 2;
    let offset = (ray - step / 2) % step;
    if (offset > step / 2) offset -= step;
    if (offset < -step / 2) offset += step;
    const reach = apothem / Math.cos(offset);
    if (reach < worst) worst = reach;
  }
  /* 0.92 leaves room for rounded corners and the outline. */
  return (Math.SQRT2 / 2) * worst * 0.92;
}
