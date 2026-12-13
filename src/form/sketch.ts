import type { SketchPoint } from './types';

/** A circle drawn on a construction plane, sampled into a closed profile. */
export function circleProfile(
  center: SketchPoint,
  edge: SketchPoint,
  segments = 48,
): SketchPoint[] {
  const radius = Math.max(1, Math.hypot(edge.x - center.x, edge.y - center.y));
  const points: SketchPoint[] = [];
  for (let step = 0; step < segments; step += 1) {
    const angle = (step / segments) * Math.PI * 2;
    points.push({
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius,
    });
  }
  return points;
}

const catmull = (
  p0: SketchPoint,
  p1: SketchPoint,
  p2: SketchPoint,
  p3: SketchPoint,
  t: number,
): SketchPoint => {
  const t2 = t * t;
  const t3 = t2 * t;
  const axis = (a: number, b: number, c: number, d: number) =>
    0.5 *
    (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: axis(p0.x, p1.x, p2.x, p3.x), y: axis(p0.y, p1.y, p2.y, p3.y) };
};

/** Catmull-Rom spline through the clicked control points, sampled to a profile. */
const area = (points: SketchPoint[]) => {
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
};

/**
 * Parallel copy of a sketch line. Positive values grow a closed shape and
 * move an open line to its left side.
 */
export function offsetSketch(
  points: SketchPoint[],
  closed: boolean,
  amount: number,
): SketchPoint[] {
  if (points.length < 2 || !Number.isFinite(amount) || Math.abs(amount) < 1e-6) return points;
  const ring = [...points];
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (closed && ring.length > 3 && Math.hypot(last.x - first.x, last.y - first.y) < 0.01) ring.pop();
  if (ring.length < 2) return points;

  const edgeNormal = (a: SketchPoint, b: SketchPoint): SketchPoint => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy) || 1;
    /* Left of the travel direction, or outward for a counter-clockwise ring. */
    return { x: -dy / length, y: dx / length };
  };
  /* Left normals point inside a counter-clockwise ring, so flip them there. */
  const flip = closed && ring.length >= 3 && area(ring) > 0 ? -1 : 1;

  const shifted = ring.map((point, index) => {
    const hasPrev = closed || index > 0;
    const hasNext = closed || index < ring.length - 1;
    const prev = hasPrev ? edgeNormal(ring[(index - 1 + ring.length) % ring.length], point) : null;
    const next = hasNext ? edgeNormal(point, ring[(index + 1) % ring.length]) : null;
    const n1 = prev ?? next;
    const n2 = next ?? prev;
    if (!n1 || !n2) return point;
    const sx = (n1.x + n2.x) * flip;
    const sy = (n1.y + n2.y) * flip;
    const length = Math.hypot(sx, sy) || 1;
    /* Miter keeps the corners sharp, but not without limit. */
    const dotN = Math.min(0.999, Math.max(-0.999, n1.x * n2.x + n1.y * n2.y));
    const miter = 1 / Math.max(0.35, Math.sqrt((1 + dotN) / 2));
    return {
      x: point.x + (sx / length) * amount * miter,
      y: point.y + (sy / length) * amount * miter,
    };
  });
  return closed && shifted.length > 2 ? [...shifted, { ...shifted[0] }] : shifted;
}

const pointInPolygon = (point: SketchPoint, polygon: SketchPoint[]) => {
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

const polylineLength = (points: SketchPoint[]) => {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return total;
};

/**
 * Trim: finds the crossing of the sketch line that is nearest to the click
 * and keeps the longer piece. The short overhang loop is removed.
 */
export function trimSketch(points: SketchPoint[], click: SketchPoint): SketchPoint[] | null {
  if (points.length < 3) return null;
  let best: { at: SketchPoint; distance: number; index: number; t: number } | null = null;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    for (let j = i + 2; j < points.length - 1; j += 1) {
      const c = points[j];
      const d = points[j + 1];
      const r = { x: b.x - a.x, y: b.y - a.y };
      const s = { x: d.x - c.x, y: d.y - c.y };
      const denom = r.x * s.y - r.y * s.x;
      if (Math.abs(denom) < 1e-9) continue;
      const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / denom;
      const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / denom;
      if (t <= 0.001 || t >= 0.999 || u <= 0.001 || u >= 0.999) continue;
      const at = { x: a.x + r.x * t, y: a.y + r.y * t };
      const distance = Math.hypot(at.x - click.x, at.y - click.y);
      if (!best || distance < best.distance) best = { at, distance, index: i, t };
    }
  }
  if (!best) return null;
  const cut: SketchPoint = { ...best.at };
  const firstHalf = [...points.slice(0, best.index + 1), cut];
  const secondHalf = [cut, ...points.slice(best.index + 1)];
  return polylineLength(firstHalf) >= polylineLength(secondHalf) ? firstHalf : secondHalf;
}

/**
 * Catmull-Rom spline through the control points, sampled to a profile.
 * A closed spline runs back into its first point, so the seam is a curve and
 * not a corner.
 */
export function splineProfile(
  controls: SketchPoint[],
  perSegment = 12,
  closed = false,
): SketchPoint[] {
  const points: SketchPoint[] = [];
  for (const point of controls) {
    const last = points[points.length - 1];
    if (last && Math.hypot(last.x - point.x, last.y - point.y) < 0.01) continue;
    points.push({ x: point.x, y: point.y });
  }
  if (points.length < 2) return points;
  const out: SketchPoint[] = [];

  if (closed && points.length > 2) {
    const count = points.length;
    const ring = (index: number) => points[((index % count) + count) % count];
    for (let index = 0; index < count; index += 1) {
      const p0 = ring(index - 1);
      const p1 = ring(index);
      const p2 = ring(index + 1);
      const p3 = ring(index + 2);
      for (let step = 0; step < perSegment; step += 1) {
        out.push(catmull(p0, p1, p2, p3, step / perSegment));
      }
    }
    out.push({ x: points[0].x, y: points[0].y });
    return out;
  }

  const at = (index: number) =>
    points[Math.max(0, Math.min(points.length - 1, index))];
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = at(index - 1);
    const p1 = at(index);
    const p2 = at(index + 1);
    const p3 = at(index + 2);
    for (let step = 0; step < perSegment; step += 1) {
      out.push(catmull(p0, p1, p2, p3, step / perSegment));
    }
  }
  out.push(points[points.length - 1]);
  return out;
}
