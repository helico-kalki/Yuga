import { pressureWidth } from '../lib/settings';
import type { DocElement, LineElement, ShapeKind } from './types';

export function elementBounds(el: DocElement) {
  const x = Math.min(el.x, el.x + el.w);
  const y = Math.min(el.y, el.y + el.h);
  return { x, y, w: Math.abs(el.w), h: Math.abs(el.h) };
}

export function roundedRectPath(w: number, h: number, r: number): string {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  return [
    `M ${radius} 0`,
    `H ${w - radius}`,
    `Q ${w} 0 ${w} ${radius}`,
    `V ${h - radius}`,
    `Q ${w} ${h} ${w - radius} ${h}`,
    `H ${radius}`,
    `Q 0 ${h} 0 ${h - radius}`,
    `V ${radius}`,
    `Q 0 0 ${radius} 0`,
    'Z',
  ].join(' ');
}

export function polygonPoints(
  w: number,
  h: number,
  sides: number,
  rotation = -Math.PI / 2,
): string {
  const n = Math.max(3, sides);
  const cx = w / 2;
  const cy = h / 2;
  const rx = w / 2;
  const ry = h / 2;
  return Array.from({ length: n }, (_, i) => {
    const a = rotation + (i * Math.PI * 2) / n;
    return `${cx + Math.cos(a) * rx},${cy + Math.sin(a) * ry}`;
  }).join(' ');
}

export function starPoints(w: number, h: number, points = 5): string {
  const cx = w / 2;
  const cy = h / 2;
  const inner = 0.42;
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const r = i % 2 === 0 ? 1 : inner;
    pts.push(`${cx + Math.cos(a) * (w / 2) * r},${cy + Math.sin(a) * (h / 2) * r}`);
  }
  return pts.join(' ');
}

export function shapePath(
  kind: ShapeKind,
  w: number,
  h: number,
  radius: number,
  sides: number,
): string {
  switch (kind) {
    case 'rect':
      return roundedRectPath(w, h, radius);
    case 'ellipse': {
      const rx = w / 2;
      const ry = h / 2;
      return `M 0 ${ry} A ${rx} ${ry} 0 1 1 ${w} ${ry} A ${rx} ${ry} 0 1 1 0 ${ry} Z`;
    }
    case 'triangle':
      return `M ${w / 2} 0 L ${w} ${h} L 0 ${h} Z`;
    case 'diamond':
      return `M ${w / 2} 0 L ${w} ${h / 2} L ${w / 2} ${h} L 0 ${h / 2} Z`;
    case 'star': {
      const pts = starPoints(w, h, Math.max(3, sides)).split(' ');
      return 'M ' + pts.join(' L ') + ' Z';
    }
    case 'ngon': {
      const pts = polygonPoints(w, h, sides).split(' ');
      return 'M ' + pts.join(' L ') + ' Z';
    }
    default:
      return roundedRectPath(w, h, radius);
  }
}

/** Stroke widths per point: pen pressure tapers, mouse stays at full size. */
export function strokeWidths(size: number, count: number, pressures?: number[]): number[] {
  if (!pressures || pressures.length !== count) {
    return Array.from({ length: count }, () => size);
  }
  return pressures.map((pressure) => pressureWidth(size, pressure));
}

/**
 * Closed outline for a variable-width stroke. SVG cannot vary stroke-width
 * along a path, so the ribbon is built from the two offset sides plus round
 * caps and filled with the stroke colour.
 */
export function strokeOutline(points: [number, number][], widths: number[]): string {
  const count = points.length;
  if (!count) return '';
  if (count === 1) {
    const [x, y] = points[0];
    const r = Math.max(0.5, widths[0] / 2);
    return `M ${x - r} ${y} A ${r} ${r} 0 1 0 ${x + r} ${y} A ${r} ${r} 0 1 0 ${x - r} ${y} Z`;
  }
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    const previous = points[Math.max(0, i - 1)];
    const next = points[Math.min(count - 1, i + 1)];
    let tx = next[0] - previous[0];
    let ty = next[1] - previous[1];
    const length = Math.hypot(tx, ty);
    if (length < 1e-6) {
      tx = 0;
      ty = 0;
    } else {
      tx /= length;
      ty /= length;
    }
    const nx = -ty;
    const ny = tx;
    const half = Math.max(0.4, widths[i] / 2);
    const [x, y] = points[i];
    left.push([x + nx * half, y + ny * half]);
    right.push([x - nx * half, y - ny * half]);
  }
  const start = left[0];
  const rStart = Math.max(0.4, widths[0] / 2);
  const rEnd = Math.max(0.4, widths[count - 1] / 2);
  let d = `M ${start[0]} ${start[1]}`;
  for (let i = 1; i < count; i++) {
    d += ` L ${left[i][0]} ${left[i][1]}`;
  }
  d += ` A ${rEnd} ${rEnd} 0 0 1 ${right[count - 1][0]} ${right[count - 1][1]}`;
  for (let i = count - 2; i >= 0; i--) {
    d += ` L ${right[i][0]} ${right[i][1]}`;
  }
  d += ` A ${rStart} ${rStart} 0 0 1 ${start[0]} ${start[1]} Z`;
  return d;
}

/** Smooth path through points, used for pen strokes. */
export function strokePath(points: [number, number][]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const [x, y] = points[0];
    return `M ${x} ${y} l 0.01 0`;
  }
  let d = `M ${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[i + 1];
    d += ` Q ${x1} ${y1} ${(x1 + x2) / 2} ${(y1 + y2) / 2}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last[0]} ${last[1]}`;
  return d;
}

export function lineControls(el: LineElement) {
  const x1 = el.x;
  const y1 = el.y;
  const x2 = el.x + el.w;
  const y2 = el.y + el.h;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const cx = mx - (dy / len) * el.curve * len * 0.5;
  const cy = my + (dx / len) * el.curve * len * 0.5;
  return { x1, y1, x2, y2, cx, cy };
}

export function linePath(el: LineElement): string {
  const { x1, y1, x2, y2, cx, cy } = lineControls(el);
  return `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`;
}

export function arrowHead(
  x: number,
  y: number,
  angle: number,
  size = 8,
): string {
  const a1 = angle + Math.PI - 0.42;
  const a2 = angle + Math.PI + 0.42;
  const p1 = `${x + Math.cos(a1) * size} ${y + Math.sin(a1) * size}`;
  const p2 = `${x + Math.cos(a2) * size} ${y + Math.sin(a2) * size}`;
  return `M ${x} ${y} L ${p1} L ${p2} Z`;
}

export function connectionGeometry(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) {
  const ax = a.x + a.w / 2;
  const ay = a.y + a.h / 2;
  const bx = b.x + b.w / 2;
  const by = b.y + b.h / 2;
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy) || 1;
  const curve = Math.min(120, dist * 0.35);
  const c1x = ax + dx * 0.25;
  const c1y = ay + dy * 0.25 - curve;
  const c2x = ax + dx * 0.75;
  const c2y = ay + dy * 0.75 - curve;
  return {
    ax,
    ay,
    bx,
    by,
    d: `M ${ax} ${ay} C ${c1x} ${c1y} ${c2x} ${c2y} ${bx} ${by}`,
  };
}
