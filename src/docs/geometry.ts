import { pressureWidth } from '../lib/settings';
import type { DocElement, LineElement, LineHeadKind, ShapeKind } from './types';

export function vectorPointRadius(el: LineElement) {
  return Math.max(3, el.width * 1.5);
}

export function elementBounds(el: DocElement) {
  if (el.type === 'line') {
    if (el.vectorPoint) {
      const r = vectorPointRadius(el);
      return { x: el.x - r, y: el.y - r, w: r * 2, h: r * 2 };
    }
    const g = lineGeometry(el);
    const xs = g.points.map(([x]) => x);
    const ys = g.points.map(([, y]) => y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const maxX = Math.max(...xs);
    const maxY = Math.max(...ys);
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }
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

/** Rectangle with independent top-left, top-right, bottom-right, bottom-left radii. */
export function roundedRectCornersPath(w: number, h: number, radii: number[]): string {
  const max = Math.max(0, Math.min(w, h) / 2);
  const [tl, tr, br, bl] = [0, 1, 2, 3].map((index) =>
    Math.max(0, Math.min(radii[index] ?? 0, max)),
  );
  return [
    `M ${tl} 0`,
    `H ${w - tr}`,
    `Q ${w} 0 ${w} ${tr}`,
    `V ${h - br}`,
    `Q ${w} ${h} ${w - br} ${h}`,
    `H ${bl}`,
    `Q 0 ${h} 0 ${h - bl}`,
    `V ${tl}`,
    `Q 0 0 ${tl} 0`,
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

export function starPoints(w: number, h: number, points = 5, ratio = 0.42): string {
  const cx = w / 2;
  const cy = h / 2;
  const inner = Math.max(0.05, Math.min(0.95, ratio));
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const r = i % 2 === 0 ? 1 : inner;
    pts.push(`${cx + Math.cos(a) * (w / 2) * r},${cy + Math.sin(a) * (h / 2) * r}`);
  }
  return pts.join(' ');
}

/** Round every corner of a closed polygon with quadratic fillets. */
export function roundedPolygonPath(pts: string, radius: number): string {
  const points = pts
    .trim()
    .split(/\s+/)
    .map((pair) => pair.split(',').map(Number) as [number, number]);
  if (points.length < 3) return '';
  if (radius <= 0) return `M ${pts.trim().replace(/ /g, ' L ')} Z`;
  const parts: string[] = [];
  points.forEach((curr, index) => {
    const prev = points[(index - 1 + points.length) % points.length];
    const next = points[(index + 1) % points.length];
    const inLen = Math.hypot(prev[0] - curr[0], prev[1] - curr[1]) || 1;
    const outLen = Math.hypot(next[0] - curr[0], next[1] - curr[1]) || 1;
    const r = Math.min(radius, inLen / 2, outLen / 2);
    const from: [number, number] = [
      curr[0] + ((prev[0] - curr[0]) / inLen) * r,
      curr[1] + ((prev[1] - curr[1]) / inLen) * r,
    ];
    const to: [number, number] = [
      curr[0] + ((next[0] - curr[0]) / outLen) * r,
      curr[1] + ((next[1] - curr[1]) / outLen) * r,
    ];
    parts.push(`${index === 0 ? 'M' : 'L'} ${from[0]} ${from[1]}`);
    parts.push(`Q ${curr[0]} ${curr[1]} ${to[0]} ${to[1]}`);
  });
  parts.push('Z');
  return parts.join(' ');
}

export function shapePath(
  kind: ShapeKind,
  w: number,
  h: number,
  radius: number,
  sides: number,
  starRatio = 0.42,
  cornerRadii?: number[],
): string {
  switch (kind) {
    case 'rect':
      return cornerRadii
        ? roundedRectCornersPath(w, h, cornerRadii)
        : roundedRectPath(w, h, radius);
    case 'ellipse': {
      const rx = w / 2;
      const ry = h / 2;
      return `M 0 ${ry} A ${rx} ${ry} 0 1 1 ${w} ${ry} A ${rx} ${ry} 0 1 1 0 ${ry} Z`;
    }
    case 'triangle':
      return roundedPolygonPath(`${w / 2},0 ${w},${h} 0,${h}`, radius);
    case 'diamond':
      return roundedPolygonPath(`${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}`, radius);
    case 'star':
      return roundedPolygonPath(
        starPoints(w, h, Math.max(3, sides), starRatio),
        radius,
      );
    case 'ngon':
      return roundedPolygonPath(polygonPoints(w, h, sides), radius);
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
export function strokeOutline(
  rawPoints: [number, number][],
  rawWidths: number[],
): string {
  if (!rawPoints.length) return '';
  if (rawPoints.length === 1) {
    const [x, y] = rawPoints[0];
    const r = Math.max(0.5, rawWidths[0] / 2);
    return `M ${x - r} ${y} A ${r} ${r} 0 1 0 ${x + r} ${y} A ${r} ${r} 0 1 0 ${x - r} ${y} Z`;
  }
  /* One smoothing pass removes the pen jitter that otherwise shows up as a
     saw-tooth edge in the filled ribbon. */
  const points: [number, number][] = [rawPoints[0]];
  const widths: number[] = [rawWidths[0]];
  for (let index = 1; index < rawPoints.length - 1; index += 1) {
    const previous = rawPoints[index - 1];
    const current = rawPoints[index];
    const next = rawPoints[index + 1];
    points.push([
      (previous[0] + current[0] * 2 + next[0]) / 4,
      (previous[1] + current[1] * 2 + next[1]) / 4,
    ]);
    widths.push(
      (rawWidths[index - 1] + rawWidths[index] * 2 + rawWidths[index + 1]) / 4,
    );
  }
  points.push(rawPoints[rawPoints.length - 1]);
  widths.push(rawWidths[rawWidths.length - 1]);
  const count = points.length;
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
  /* Sweep 0 bulges each cap outward; sweep 1 cuts a crescent into the stroke. */
  d += ` A ${rEnd} ${rEnd} 0 0 0 ${right[count - 1][0]} ${right[count - 1][1]}`;
  for (let i = count - 2; i >= 0; i--) {
    d += ` L ${right[i][0]} ${right[i][1]}`;
  }
  d += ` A ${rStart} ${rStart} 0 0 0 ${start[0]} ${start[1]} Z`;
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

export interface LineGeometry {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  bendX: number;
  bendY: number;
  startAngle: number;
  endAngle: number;
  points: [number, number][];
  path: string;
}

/**
 * Builds the SVG path and tangent directions for a line. Paths with
 * intermediate nodes curve through them; each node's mirroring decides whether
 * it stays smooth or becomes a corner.
 */
function lineGeometryBase(el: LineElement): LineGeometry {
  const x1 = el.x;
  const y1 = el.y;
  const x2 = el.x + el.w;
  const y2 = el.y + el.h;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) {
    return {
      x1,
      y1,
      x2,
      y2,
      bendX: x1,
      bendY: y1,
      startAngle: 0,
      endAngle: 0,
      points: [
        [x1, y1],
        [x2, y2],
      ],
      path: `M ${x1} ${y1} L ${x2} ${y2}`,
    };
  }
  const nx = -dy / len;
  const ny = dx / len;
  const nodes = el.nodes ?? [];

  if (nodes.length) {
    const anchors: [number, number][] = [
      [x1, y1],
      ...nodes.map(([nodeX, nodeY]) => [x1 + nodeX, y1 + nodeY] as [number, number]),
      [x2, y2],
    ];
    const first = anchors[0];
    const last = anchors[anchors.length - 1];
    const prev = anchors[anchors.length - 2];
    const next = anchors[1];

    {
      const tension = 0.28;
      const mirrors = el.nodeMirroring ?? [];
      const handles = anchors.map(
        (point, index): { in: [number, number]; out: [number, number] } => {
          if (index === 0) {
            const dx = anchors[1][0] - point[0];
            const dy = anchors[1][1] - point[1];
            return { in: [0, 0], out: [dx * tension, dy * tension] };
          }
          if (index === anchors.length - 1) {
            const dx = anchors[index - 1][0] - point[0];
            const dy = anchors[index - 1][1] - point[1];
            return { in: [dx * tension, dy * tension], out: [0, 0] };
          }
          const prevPoint = anchors[index - 1];
          const nextPoint = anchors[index + 1];
          const beforeX = prevPoint[0] - point[0];
          const beforeY = prevPoint[1] - point[1];
          const afterX = nextPoint[0] - point[0];
          const afterY = nextPoint[1] - point[1];
          const mirror = mirrors[index - 1] ?? 'free';
          /* A free node keeps the segments sharp; smooth and symmetric add
             tangents through it. */
          if (mirror === 'free') {
            return { in: [0, 0], out: [0, 0] };
          }
          const tangentX = nextPoint[0] - prevPoint[0];
          const tangentY = nextPoint[1] - prevPoint[1];
          const tangentLength = Math.hypot(tangentX, tangentY) || 1;
          const dirX = tangentX / tangentLength;
          const dirY = tangentY / tangentLength;
          const inLength =
            mirror === 'smooth'
              ? Math.hypot(beforeX, beforeY) * tension
              : tangentLength * tension;
          const outLength =
            mirror === 'smooth'
              ? Math.hypot(afterX, afterY) * tension
              : tangentLength * tension;
          return {
            in: [-dirX * inLength, -dirY * inLength],
            out: [dirX * outLength, dirY * outLength],
          };
        },
      );
      let path = `M ${first[0]} ${first[1]}`;
      for (let i = 0; i < anchors.length - 1; i += 1) {
        const p1 = anchors[i];
        const p2 = anchors[i + 1];
        const c1x = p1[0] + handles[i].out[0];
        const c1y = p1[1] + handles[i].out[1];
        const c2x = p2[0] + handles[i + 1].in[0];
        const c2y = p2[1] + handles[i + 1].in[1];
        path += ` C ${c1x} ${c1y} ${c2x} ${c2y} ${p2[0]} ${p2[1]}`;
      }
      const startOut = handles[0].out;
      const endIn = handles[handles.length - 1].in;
      const startAngle =
        Math.hypot(startOut[0], startOut[1]) > 1e-6
          ? Math.atan2(startOut[1], startOut[0])
          : Math.atan2(next[1] - first[1], next[0] - first[0]);
      const endAngle =
        Math.hypot(endIn[0], endIn[1]) > 1e-6
          ? Math.atan2(-endIn[1], -endIn[0])
          : Math.atan2(last[1] - prev[1], last[0] - prev[0]);
      return {
        x1,
        y1,
        x2,
        y2,
        bendX: next[0],
        bendY: next[1],
        startAngle,
        endAngle,
        points: anchors,
        path,
      };
    }
  }

  const t = Math.max(0.06, Math.min(0.94, el.bendAt ?? 0.5));
  const bendX = x1 + dx * t + nx * el.curve * len * 0.5;
  const bendY = y1 + dy * t + ny * el.curve * len * 0.5;

  if (Math.abs(el.curve) > 1e-6) {
    return {
      x1,
      y1,
      x2,
      y2,
      bendX,
      bendY,
      startAngle: Math.atan2(bendY - y1, bendX - x1),
      endAngle: Math.atan2(y2 - bendY, x2 - bendX),
      points: [
        [x1, y1],
        [bendX, bendY],
        [x2, y2],
      ],
      path: `M ${x1} ${y1} Q ${bendX} ${bendY} ${x2} ${y2}`,
    };
  }

  return {
    x1,
    y1,
    x2,
    y2,
    bendX: x1 + dx / 2,
    bendY: y1 + dy / 2,
    startAngle: Math.atan2(dy, dx),
    endAngle: Math.atan2(dy, dx),
    points: [
      [x1, y1],
      [x2, y2],
    ],
    path: `M ${x1} ${y1} L ${x2} ${y2}`,
  };
}

export function lineGeometry(el: LineElement): LineGeometry {
  const geometry = lineGeometryBase(el);
  return el.closed ? { ...geometry, path: `${geometry.path} Z` } : geometry;
}

export function linePath(el: LineElement): string {
  return lineGeometry(el).path;
}

/**
 * Directions for arrowheads. With two heads they face each other; a single
 * head points outwards at its free end.
 */
export function lineArrowDirections(el: LineElement) {
  const g = lineGeometry(el);
  /* Both ends point away from the path, also when both heads are enabled. */
  return {
    start: g.startAngle + Math.PI,
    end: g.endAngle,
  };
}

export function lineHeadSize(width: number) {
  return Math.max(7, 6 + Math.max(0.5, width) * 1.55);
}

/** How far the stroke should stop before the tip so it sits inside the head. */
export function lineHeadInset(width: number, kind: LineHeadKind = 'triangle') {
  if (kind === 'none') return 0;
  const size = lineHeadSize(width);
  if (kind === 'round') return size * 0.18;
  return size * 0.72;
}

/**
 * The visible stroke path for a straight/curved line with arrowheads. Trimming
 * the ends keeps round line caps from poking past the arrow tip and makes the
 * head and shaft read as one shape. Node paths keep their full geometry.
 */
export function lineRenderPath(el: LineElement) {
  const g = lineGeometry(el);
  if (
    el.closed ||
    el.vectorPoint ||
    (!el.startArrow && !el.endArrow) ||
    (el.nodes?.length ?? 0) > 0
  ) {
    return g.path;
  }
  const dx = g.x2 - g.x1;
  const dy = g.y2 - g.y1;
  const length = Math.hypot(dx, dy);
  if (length < 0.01) return g.path;
  const maxInset = length * 0.42;
  const startInset = el.startArrow
    ? Math.min(maxInset, lineHeadInset(el.width, el.headKind))
    : 0;
  const endInset = el.endArrow
    ? Math.min(maxInset, lineHeadInset(el.width, el.headKind))
    : 0;
  const sx = g.x1 + Math.cos(g.startAngle) * startInset;
  const sy = g.y1 + Math.sin(g.startAngle) * startInset;
  const ex = g.x2 - Math.cos(g.endAngle) * endInset;
  const ey = g.y2 - Math.sin(g.endAngle) * endInset;
  if (Math.abs(el.curve) > 1e-6) {
    return `M ${sx} ${sy} Q ${g.bendX} ${g.bendY} ${ex} ${ey}`;
  }
  return `M ${sx} ${sy} L ${ex} ${ey}`;
}

export interface LineHeadGeometry {
  d: string;
  fill: boolean;
  strokeWidth: number;
  linecap: 'butt' | 'round';
}

/** Arrow/end shapes share the same tip and outward direction. */
export function lineHead(
  x: number,
  y: number,
  angle: number,
  size: number,
  kind: LineHeadKind = 'triangle',
  lineWidth = 1.5,
): LineHeadGeometry {
  const back = angle + Math.PI;
  /* No arrowhead: the line keeps its plain end. */
  if (kind === 'none') {
    return { d: '', fill: false, strokeWidth: 0, linecap: 'butt' };
  }
  if (kind === 'round') {
    const r = Math.max(2.2, size * 0.34);
    return {
      d: `M ${x - r} ${y} a ${r} ${r} 0 1 0 ${r * 2} 0 a ${r} ${r} 0 1 0 ${-r * 2} 0`,
      fill: true,
      strokeWidth: 0,
      linecap: 'round',
    };
  }
  if (kind === 'edge') {
    const across = angle + Math.PI / 2;
    const half = size * 0.52;
    const x1 = x + Math.cos(across) * half;
    const y1 = y + Math.sin(across) * half;
    const x2 = x + Math.cos(across + Math.PI) * half;
    const y2 = y + Math.sin(across + Math.PI) * half;
    return {
      d: `M ${x1} ${y1} L ${x2} ${y2}`,
      fill: false,
      strokeWidth: Math.max(1.2, lineWidth),
      linecap: 'butt',
    };
  }
  if (kind === 'chevron') {
    const spread = 0.7;
    const x1 = x + Math.cos(back - spread) * size;
    const y1 = y + Math.sin(back - spread) * size;
    const x2 = x + Math.cos(back + spread) * size;
    const y2 = y + Math.sin(back + spread) * size;
    return {
      d: `M ${x1} ${y1} L ${x} ${y} L ${x2} ${y2}`,
      fill: false,
      strokeWidth: Math.max(1.2, lineWidth),
      linecap: 'round',
    };
  }
  const spread = 0.5;
  const base = size * 1.02;
  const x1 = x + Math.cos(back - spread) * base;
  const y1 = y + Math.sin(back - spread) * base;
  const x2 = x + Math.cos(back + spread) * base;
  const y2 = y + Math.sin(back + spread) * base;
  return {
    d: `M ${x} ${y} L ${x1} ${y1} L ${x2} ${y2} Z`,
    fill: true,
    strokeWidth: 0,
    linecap: 'round',
  };
}

export type AnchorId = 'tl' | 't' | 'tr' | 'r' | 'br' | 'b' | 'bl' | 'l';

export const ANCHOR_IDS: AnchorId[] = ['tl', 't', 'tr', 'r', 'br', 'b', 'bl', 'l'];

/** Position of one of the eight anchors around an element's bounds. */
export function anchorPoint(
  bounds: { x: number; y: number; w: number; h: number },
  anchor: AnchorId,
) {
  const x =
    anchor === 'tl' || anchor === 'bl' || anchor === 'l'
      ? bounds.x
      : anchor === 'tr' || anchor === 'br' || anchor === 'r'
        ? bounds.x + bounds.w
        : bounds.x + bounds.w / 2;
  const y =
    anchor === 'tl' || anchor === 'tr' || anchor === 't'
      ? bounds.y
      : anchor === 'bl' || anchor === 'br' || anchor === 'b'
        ? bounds.y + bounds.h
        : bounds.y + bounds.h / 2;
  return { x, y };
}

export function connectionGeometry(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  fromAnchor?: AnchorId,
  toAnchor?: AnchorId,
) {
  const start = fromAnchor ? anchorPoint(a, fromAnchor) : { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const end = toAnchor ? anchorPoint(b, toAnchor) : { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const ax = start.x;
  const ay = start.y;
  const bx = end.x;
  const by = end.y;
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
