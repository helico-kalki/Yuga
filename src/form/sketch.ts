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
export function splineProfile(controls: SketchPoint[], perSegment = 12): SketchPoint[] {
  const points: SketchPoint[] = [];
  for (const point of controls) {
    const last = points[points.length - 1];
    if (last && Math.hypot(last.x - point.x, last.y - point.y) < 0.01) continue;
    points.push({ x: point.x, y: point.y });
  }
  if (points.length < 2) return points;
  const at = (index: number) =>
    points[Math.max(0, Math.min(points.length - 1, index))];
  const out: SketchPoint[] = [];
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
