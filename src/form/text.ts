import {
  pointOnPlane,
  triangulateProfile,
  v3,
  type Tri,
  type Vec3,
} from './geometry';
import type { FormPlaneFrame, SketchPlane, SketchPoint } from './types';

/**
 * Text as real outlines: the string is printed to an offscreen canvas, the
 * pixel edges are traced into closed contours, and the contours become a
 * solid body on the chosen sketch plane.
 */

const FONT_PX = 160;
const PAD = 12;
const THRESHOLD = 128;

const inside = (alpha: Uint8Array, w: number, h: number, x: number, y: number) =>
  x >= 0 && y >= 0 && x < w && y < h && alpha[y * w + x] >= THRESHOLD;

/** Trace the edge of a filled mask into closed contours (pixel space). */
function traceContours(alpha: Uint8Array, w: number, h: number): SketchPoint[][] {
  type Segment = [SketchPoint, SketchPoint];
  const segments: Segment[] = [];

  for (let y = 0; y < h - 1; y += 1) {
    for (let x = 0; x < w - 1; x += 1) {
      const tl = inside(alpha, w, h, x, y);
      const tr = inside(alpha, w, h, x + 1, y);
      const br = inside(alpha, w, h, x + 1, y + 1);
      const bl = inside(alpha, w, h, x, y + 1);
      const code = (tl ? 1 : 0) | (tr ? 2 : 0) | (br ? 4 : 0) | (bl ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const top: SketchPoint = { x: x + 0.5, y };
      const right: SketchPoint = { x: x + 1, y: y + 0.5 };
      const bottom: SketchPoint = { x: x + 0.5, y: y + 1 };
      const left: SketchPoint = { x, y: y + 0.5 };
      const push = (a: SketchPoint, b: SketchPoint) => segments.push([a, b]);
      switch (code) {
        case 1:
        case 14:
          push(left, top);
          break;
        case 2:
        case 13:
          push(top, right);
          break;
        case 3:
        case 12:
          push(left, right);
          break;
        case 4:
        case 11:
          push(right, bottom);
          break;
        case 6:
        case 9:
          push(top, bottom);
          break;
        case 7:
        case 8:
          push(left, bottom);
          break;
        case 5:
          if (tl && tr && br) push(left, top);
          else if (!tl && !tr && !br) push(top, right);
          else {
            push(left, top);
            push(right, bottom);
          }
          break;
        case 10:
          if (tl && tr && br) push(top, right);
          else {
            push(left, top);
            push(right, bottom);
          }
          break;
        default:
          break;
      }
    }
  }

  const key = (p: SketchPoint) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  const used = new Uint8Array(segments.length);
  const starts = new Map<string, number[]>();
  segments.forEach((segment, index) => {
    for (const point of segment) {
      const bucket = starts.get(key(point));
      if (bucket) bucket.push(index);
      else starts.set(key(point), [index]);
    }
  });
  const nextFrom = (point: SketchPoint, skip: number) =>
    (starts.get(key(point)) ?? []).find((index) => index !== skip && !used[index]);

  const contours: SketchPoint[][] = [];
  for (let start = 0; start < segments.length; start += 1) {
    if (used[start]) continue;
    used[start] = 1;
    const loop: SketchPoint[] = [segments[start][0], segments[start][1]];
    let current = segments[start][1];
    let guard = segments.length;
    while (guard > 0) {
      guard -= 1;
      const nextIndex = nextFrom(current, start);
      if (nextIndex === undefined) break;
      used[nextIndex] = 1;
      const [a, b] = segments[nextIndex];
      const next = key(a) === key(current) ? b : a;
      if (key(next) === key(segments[start][0])) break;
      loop.push(next);
      current = next;
    }
    if (loop.length >= 3) contours.push(loop);
  }
  return contours;
}

/** Ramer–Douglas–Peucker: keeps the shape, drops the pixel steps. */
function simplify(points: SketchPoint[], tolerance: number): SketchPoint[] {
  if (points.length < 4) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [from, to] = stack.pop() as [number, number];
    const a = points[from];
    const b = points[to];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy) || 1;
    let far = -1;
    let farDistance = tolerance;
    for (let i = from + 1; i < to; i += 1) {
      const p = points[i];
      const distance = Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / length;
      if (distance > farDistance) {
        farDistance = distance;
        far = i;
      }
    }
    if (far > 0) {
      keep[far] = 1;
      stack.push([from, far], [far, to]);
    }
  }
  return points.filter((_, index) => keep[index]);
}

/**
 * Outlines of `text` in millimetres, centred on the origin, y pointing up.
 * The text size is the em size, so capitals come out a little smaller.
 */
export function textContours(text: string, sizeMm: number): SketchPoint[][] {
  if (!text.trim() || typeof document === 'undefined') return [];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  const font = `600 ${FONT_PX}px "Segoe UI", Arial, sans-serif`;
  ctx.font = font;
  const width = Math.ceil(ctx.measureText(text).width) + PAD * 2;
  const height = Math.ceil(FONT_PX * 1.8);
  canvas.width = width;
  canvas.height = height;
  const draw = canvas.getContext('2d', { willReadFrequently: true });
  if (!draw) return [];
  draw.font = font;
  draw.fillStyle = '#fff';
  draw.textBaseline = 'alphabetic';
  draw.fillText(text, PAD, Math.round(height * 0.72));
  const data = draw.getImageData(0, 0, width, height).data;
  const alpha = new Uint8Array(width * height);
  for (let i = 0; i < alpha.length; i += 1) alpha[i] = data[i * 4 + 3];

  const raw = traceContours(alpha, width, height);
  const scale = Math.max(0.01, sizeMm) / FONT_PX;
  const contours = raw
    .map((loop) => simplify(loop, 0.55))
    .filter((loop) => loop.length >= 3)
    .map((loop) => loop.map((point) => ({ x: point.x, y: point.y })));
  if (!contours.length) return [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const loop of contours) {
    for (const point of loop) {
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
    }
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return contours.map((loop) =>
    loop.map((point) => ({
      x: Math.round((point.x - cx) * scale * 1000) / 1000,
      y: Math.round((cy - point.y) * scale * 1000) / 1000,
    })),
  );
}

const area = (loop: SketchPoint[]) => {
  let sum = 0;
  for (let i = 0; i < loop.length; i += 1) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
};

const pointInPolygon = (point: SketchPoint, loop: SketchPoint[]) => {
  let result = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const a = loop[i];
    const b = loop[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    ) {
      result = !result;
    }
  }
  return result;
};

/** Connect each hole to its outline, so ear clipping sees one ring. */
function ringWithHoles(outer: SketchPoint[], holes: SketchPoint[][]): SketchPoint[] {
  let ring = [...outer];
  const outerSign = Math.sign(area(outer)) || 1;
  for (const original of holes) {
    if (original.length < 3) continue;
    /* Holes must run the other way round, or ear clipping fails. */
    const hole = Math.sign(area(original)) === outerSign ? [...original].reverse() : original;
    let hi = 0;
    for (let i = 1; i < hole.length; i += 1) if (hole[i].x > hole[hi].x) hi = i;
    let ri = 0;
    let best = Infinity;
    for (let i = 0; i < ring.length; i += 1) {
      const distance = Math.hypot(ring[i].x - hole[hi].x, ring[i].y - hole[hi].y);
      if (distance < best) {
        best = distance;
        ri = i;
      }
    }
    ring = [
      ...ring.slice(0, ri + 1),
      ...hole.slice(hi),
      ...hole.slice(0, hi + 1),
      ...ring.slice(ri),
    ];
  }
  return ring;
}

/** Solid text body in world space, standing on the given sketch plane. */
export function textTris(
  text: string,
  sizeMm: number,
  heightMm: number,
  plane: SketchPlane | undefined,
  offset: number,
  frame: FormPlaneFrame | null | undefined,
): Tri[] {
  const contours = textContours(text, sizeMm);
  if (!contours.length) return [];
  const depth = contours.map((loop, index) =>
    contours.reduce(
      (count, other, otherIndex) =>
        otherIndex !== index && pointInPolygon(loop[0], other) ? count + 1 : count,
      0,
    ),
  );
  const triangles: Tri[] = [];
  const add = (a: Vec3, b: Vec3, c: Vec3) =>
    triangles.push({ a, b, c, normal: v3(0, 0, 0), color: '#8B9DFF', objectId: 'text' });
  const height = Math.max(0.01, heightMm);
  const origin = pointOnPlane(plane ?? 'xy', offset, { x: 0, y: 0 }, frame);
  const basis = planeBasisOf(plane, frame);
  const at = (point: SketchPoint, z: number) => ({
    x: origin.x + basis.u.x * point.x + basis.v.x * point.y + basis.n.x * z,
    y: origin.y + basis.u.y * point.x + basis.v.y * point.y + basis.n.y * z,
    z: origin.z + basis.u.z * point.x + basis.v.z * point.y + basis.n.z * z,
  });

  const outers = contours
    .map((_, index) => index)
    .filter((index) => depth[index] % 2 === 0);
  /* Every hole belongs to the smallest outline that contains it. */
  const parentOf = contours.map((loop, index) => {
    if (depth[index] % 2 === 0) return -1;
    let best = -1;
    let bestArea = Infinity;
    for (const candidate of outers) {
      if (!pointInPolygon(loop[0], contours[candidate])) continue;
      const size = Math.abs(area(contours[candidate]));
      if (size < bestArea) {
        bestArea = size;
        best = candidate;
      }
    }
    return best;
  });

  contours.forEach((loop, index) => {
    if (depth[index] % 2 !== 0) return;
    const holes = contours.filter(
      (_, holeIndex) => parentOf[holeIndex] === index,
    );
    const ring = ringWithHoles(loop, holes);
    for (const [a, b, c] of triangulateProfile(ring)) {
      add(at(a, height), at(b, height), at(c, height));
      add(at(c, 0), at(b, 0), at(a, 0));
    }
    for (const contour of [loop, ...holes]) {
      for (let i = 0; i < contour.length; i += 1) {
        const a = contour[i];
        const b = contour[(i + 1) % contour.length];
        add(at(a, 0), at(b, 0), at(b, height));
        add(at(a, 0), at(b, height), at(a, height));
      }
    }
  });
  return triangles;
}

function planeBasisOf(plane: SketchPlane | undefined, frame: FormPlaneFrame | null | undefined) {
  if (frame) return { u: frame.u, v: frame.v, n: frame.n };
  if (plane === 'xz') return { u: { x: 1, y: 0, z: 0 }, v: { x: 0, y: 0, z: -1 }, n: { x: 0, y: 1, z: 0 } };
  if (plane === 'yz') return { u: { x: 0, y: 1, z: 0 }, v: { x: 0, y: 0, z: 1 }, n: { x: 1, y: 0, z: 0 } };
  return { u: { x: 1, y: 0, z: 0 }, v: { x: 0, y: 1, z: 0 }, n: { x: 0, y: 0, z: 1 } };
}
