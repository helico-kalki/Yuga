/** Body patterns: copies of the selected bodies along an axis or around one. */
import { nextObjectId } from './ops';
import type { FormObject } from './types';

export type PatternAxis = 'x' | 'y' | 'z';

const clone = (object: FormObject): FormObject =>
  JSON.parse(JSON.stringify(object)) as FormObject;

/** Rectangular pattern: evenly spaced copies along one axis. */
export function rectangularPattern(
  objects: FormObject[],
  axis: PatternAxis,
  count: number,
  spacing: number,
  suffix: string,
): FormObject[] {
  const total = Math.max(1, Math.floor(count));
  if (total < 2) return [];
  const step = Number.isFinite(spacing) ? spacing : 0;
  const copies: FormObject[] = [];
  for (const object of objects) {
    for (let i = 1; i < total; i += 1) {
      const copy = clone(object);
      copy.id = nextObjectId();
      copy.name = `${object.name} ${suffix} ${i}`;
      if (axis === 'x') copy.x += step * i;
      else if (axis === 'y') copy.y += step * i;
      else copy.z += step * i;
      copies.push(copy);
    }
  }
  return copies;
}

/**
 * Circular pattern: copies turned around one axis through the world origin.
 * `angle` is the total sweep in degrees (360 closes the ring).
 */
export function circularPattern(
  objects: FormObject[],
  axis: PatternAxis,
  count: number,
  angle: number,
  suffix: string,
): FormObject[] {
  const total = Math.max(1, Math.floor(count));
  if (total < 2) return [];
  const sweep = Number.isFinite(angle) ? angle : 360;
  /* A full turn splits the ring into equal steps; a partial one keeps both ends. */
  const stepDeg =
    Math.abs(sweep) >= 359.999 ? sweep / total : sweep / Math.max(1, total - 1);
  const copies: FormObject[] = [];
  for (const object of objects) {
    for (let i = 1; i < total; i += 1) {
      const copy = clone(object);
      copy.id = nextObjectId();
      copy.name = `${object.name} ${suffix} ${i}`;
      const t = (stepDeg * i * Math.PI) / 180;
      const cos = Math.cos(t);
      const sin = Math.sin(t);
      if (axis === 'z') {
        copy.x = object.x * cos - object.y * sin;
        copy.y = object.x * sin + object.y * cos;
        copy.rz = object.rz + stepDeg * i;
      } else if (axis === 'x') {
        copy.y = object.y * cos - object.z * sin;
        copy.z = object.y * sin + object.z * cos;
        copy.rx = object.rx + stepDeg * i;
      } else {
        copy.x = object.x * cos + object.z * sin;
        copy.z = -object.x * sin + object.z * cos;
        copy.ry = object.ry + stepDeg * i;
      }
      copies.push(copy);
    }
  }
  return copies;
}
