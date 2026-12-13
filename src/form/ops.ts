import {
  basisFor,
  cleanProfile,
  meshToPolygons,
  objectMesh,
  objectBounds,
  planeBasis,
  pointOnPlane,
  polygonsToTris,
  triangulateProfile,
  type Tri,
  type Vec3,
} from './geometry';
import { subtractPolygons, unionPolygons } from './csg';
import type {
  FormObject,
  FormSketch,
  SketchPlane,
  SketchPoint,
} from './types';

const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
const sub = (a: Vec3, b: Vec3): Vec3 => v3(a.x - b.x, a.y - b.y, a.z - b.z);
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 =>
  v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const norm = (a: Vec3): Vec3 => {
  const length = Math.hypot(a.x, a.y, a.z) || 1;
  return v3(a.x / length, a.y / length, a.z / length);
};
const add = (a: Vec3, b: Vec3): Vec3 => v3(a.x + b.x, a.y + b.y, a.z + b.z);

let counter = 0;
export const nextObjectId = () => `obj-${Math.random().toString(36).slice(2, 8)}${(counter += 1).toString(36)}`;

/** Turn world-space triangles into a selectable, scalable mesh body. */
export function meshObjectFromTris(
  tris: Tri[],
  options: { name: string; color: string; id?: string },
): FormObject | null {
  if (!tris.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const tri of tris) {
    for (const point of [tri.a, tri.b, tri.c]) {
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
      minZ = Math.min(minZ, point.z);
      maxZ = Math.max(maxZ, point.z);
    }
  }
  const center = v3((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
  const verts: { x: number; y: number; z: number }[] = [];
  const faces: [number, number, number][] = [];
  for (const tri of tris) {
    const base = verts.length;
    for (const point of [tri.a, tri.b, tri.c]) {
      verts.push({
        x: Math.round((point.x - center.x) * 1000) / 1000,
        y: Math.round((point.y - center.y) * 1000) / 1000,
        z: Math.round((point.z - center.z) * 1000) / 1000,
      });
    }
    faces.push([base, base + 1, base + 2]);
  }
  const base = {
    w: Math.max(0.1, maxX - minX),
    d: Math.max(0.1, maxY - minY),
    h: Math.max(0.1, maxZ - minZ),
  };
  return {
    id: options.id ?? nextObjectId(),
    kind: 'mesh',
    name: options.name,
    x: Math.round(center.x * 100) / 100,
    y: Math.round(center.y * 100) / 100,
    z: Math.round(center.z * 100) / 100,
    rx: 0,
    ry: 0,
    rz: 0,
    w: base.w,
    d: base.d,
    h: base.h,
    color: options.color,
    mesh: { verts, tris: faces, base },
  };
}

function signedVolume(tris: Tri[]) {
  let volume = 0;
  for (const tri of tris) volume += dot(tri.a, cross(tri.b, tri.c));
  return volume / 6;
}

function orient(tris: Tri[]): Tri[] {
  if (signedVolume(tris) >= 0) return tris;
  return tris.map((tri) => ({ ...tri, b: tri.c, c: tri.b }));
}

/** Union of several bodies as one mesh body (Fusion "Combine"). */
export function combineObjects(
  objects: FormObject[],
  options: { name: string; color: string },
): FormObject | null {
  if (objects.length < 2) return null;
  let polygons = meshToPolygons(objectMesh(objects[0]));
  for (let index = 1; index < objects.length; index += 1) {
    polygons = unionPolygons(polygons, meshToPolygons(objectMesh(objects[index])));
  }
  const tris = orient(polygonsToTris(polygons, 'combine'));
  return meshObjectFromTris(tris, options);
}

/** A big solid covering one side of a plane, used as a splitting knife. */
function halfSpace(plane: SketchPlane, offset: number, side: 1 | -1, reach: number): FormObject {
  const basis = planeBasis(plane);
  const center = add(
    v3(basis.n.x * offset, basis.n.y * offset, basis.n.z * offset),
    v3(basis.n.x * side * reach * 0.5, basis.n.y * side * reach * 0.5, basis.n.z * side * reach * 0.5),
  );
  return {
    id: 'knife',
    kind: 'box',
    name: 'knife',
    x: center.x,
    y: center.y,
    z: center.z - reach * 0.5,
    rx: 0,
    ry: 0,
    rz: 0,
    w: plane === 'yz' ? reach : reach * 2,
    d: plane === 'xz' ? reach : reach * 2,
    h: plane === 'xy' ? reach : reach * 2,
    color: '#ffffff',
  };
}

/** Split a body with the active construction plane into two bodies. */
export function splitObject(
  object: FormObject,
  plane: SketchPlane,
  offset: number,
  name: string,
): FormObject[] {
  const bounds = objectBounds(object);
  const reach = Math.max(80, Math.hypot(bounds.size.x, bounds.size.y, bounds.size.z) * 3);
  const body = meshToPolygons(objectMesh(object));
  const plus = meshToPolygons(objectMesh(halfSpace(plane, offset, 1, reach)));
  const minus = meshToPolygons(objectMesh(halfSpace(plane, offset, -1, reach)));
  const first = orient(polygonsToTris(subtractPolygons(body, plus), 'split-a'));
  const second = orient(polygonsToTris(subtractPolygons(body, minus), 'split-b'));
  const out: FormObject[] = [];
  const a = meshObjectFromTris(first, { name: `${name} A`, color: object.color });
  const b = meshObjectFromTris(second, { name: `${name} B`, color: object.color });
  if (a) out.push(a);
  if (b) out.push(b);
  return out;
}

/** Mirror a body across a construction plane, keeping the original. */
export function mirrorObject(
  object: FormObject,
  plane: SketchPlane,
  offset: number,
  name: string,
): FormObject | null {
  const basis = planeBasis(plane);
  const tris = orient(objectMesh(object)).map((tri) => {
    const mirror = (point: Vec3): Vec3 => {
      const distance = dot(point, basis.n) - offset;
      return v3(
        point.x - 2 * distance * basis.n.x,
        point.y - 2 * distance * basis.n.y,
        point.z - 2 * distance * basis.n.z,
      );
    };
    const a = mirror(tri.a);
    const b = mirror(tri.b);
    const c = mirror(tri.c);
    return {
      ...tri,
      a,
      b: c,
      c: b,
    };
  });
  return meshObjectFromTris(tris, { name, color: object.color });
}

/** Resample a closed profile to a fixed number of evenly spaced points. */
export function resampleProfile(points: SketchPoint[], count = 64): SketchPoint[] {
  const ring = points.filter(
    (point, index) =>
      index === 0 ||
      Math.hypot(point.x - points[index - 1].x, point.y - points[index - 1].y) > 1e-6,
  );
  if (ring.length < 3) return points;
  const lengths: number[] = [];
  let total = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const next = ring[(index + 1) % ring.length];
    const length = Math.hypot(next.x - ring[index].x, next.y - ring[index].y);
    lengths.push(length);
    total += length;
  }
  const out: SketchPoint[] = [];
  for (let step = 0; step < count; step += 1) {
    let target = (step / count) * total;
    for (let index = 0; index < ring.length; index += 1) {
      if (target <= lengths[index]) {
        const from = ring[index];
        const to = ring[(index + 1) % ring.length];
        const t = lengths[index] ? target / lengths[index] : 0;
        out.push({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
        break;
      }
      target -= lengths[index];
    }
  }
  return out;
}

function sketchPlaneOf(sketch: FormSketch): SketchPlane {
  return sketch.plane ?? 'xy';
}

function worldProfile(sketch: FormSketch, count = 0): Vec3[] {
  const plane = sketchPlaneOf(sketch);
  const offset = sketch.offset ?? 0;
  const points = count ? resampleProfile(sketch.points, count) : sketch.points;
  return points.map((point) => pointOnPlane(plane, offset, point, sketch.frame));
}

/** Loft between two closed profiles, with flat caps at both ends. */
export function loftSketches(
  first: FormSketch,
  second: FormSketch,
  options: { name: string; color: string },
): FormObject | null {
  if (first.points.length < 3 || second.points.length < 3) return null;
  const count = 64;
  const lower = worldProfile(first, count);
  const upper = worldProfile(second, count);
  const tris: Tri[] = [];
  const push = (a: Vec3, b: Vec3, c: Vec3) =>
    tris.push({ a, b, c, normal: v3(0, 0, 1), color: options.color, objectId: 'loft' });
  for (let index = 0; index < count; index += 1) {
    const next = (index + 1) % count;
    push(lower[index], lower[next], upper[next]);
    push(lower[index], upper[next], upper[index]);
  }
  const lowerProfile = resampleProfile(first.points, count);
  const upperProfile = resampleProfile(second.points, count);
  for (const triangle of triangulateProfile(lowerProfile)) {
    push(
      pointOnPlane(sketchPlaneOf(first), first.offset ?? 0, triangle[0], first.frame),
      pointOnPlane(sketchPlaneOf(first), first.offset ?? 0, triangle[1], first.frame),
      pointOnPlane(sketchPlaneOf(first), first.offset ?? 0, triangle[2], first.frame),
    );
  }
  for (const triangle of triangulateProfile(upperProfile)) {
    push(
      pointOnPlane(sketchPlaneOf(second), second.offset ?? 0, triangle[0], second.frame),
      pointOnPlane(sketchPlaneOf(second), second.offset ?? 0, triangle[1], second.frame),
      pointOnPlane(sketchPlaneOf(second), second.offset ?? 0, triangle[2], second.frame),
    );
  }
  return meshObjectFromTris(orient(tris), options);
}

function rotateAround(point: Vec3, origin: Vec3, axis: Vec3, angle: number): Vec3 {
  const relative = sub(point, origin);
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const mixed = add(
    add(
      v3(relative.x * cosine, relative.y * cosine, relative.z * cosine),
      v3(
        cross(axis, relative).x * sine,
        cross(axis, relative).y * sine,
        cross(axis, relative).z * sine,
      ),
    ),
    v3(
      axis.x * dot(axis, relative) * (1 - cosine),
      axis.y * dot(axis, relative) * (1 - cosine),
      axis.z * dot(axis, relative) * (1 - cosine),
    ),
  );
  return add(origin, mixed);
}

/** Loft from a closed profile to a single point: a cone. */
export function loftToPoint(
  face: FormSketch,
  apex: FormSketch,
  options: { name: string; color: string },
): FormObject | null {
  if (face.points.length < 3 || apex.points.length < 1) return null;
  const count = 64;
  const ring = worldProfile(face, count);
  const tip = pointOnPlane(sketchPlaneOf(apex), apex.offset ?? 0, apex.points[0], apex.frame);
  const tris: Tri[] = [];
  const push = (a: Vec3, b: Vec3, c: Vec3) =>
    tris.push({ a, b, c, normal: v3(0, 0, 1), color: options.color, objectId: 'loft' });
  for (let index = 0; index < count; index += 1) {
    push(ring[index], ring[(index + 1) % count], tip);
  }
  const plane = sketchPlaneOf(face);
  const offset = face.offset ?? 0;
  for (const triangle of triangulateProfile(resampleProfile(face.points, count))) {
    push(
      pointOnPlane(plane, offset, triangle[0], face.frame),
      pointOnPlane(plane, offset, triangle[1], face.frame),
      pointOnPlane(plane, offset, triangle[2], face.frame),
    );
  }
  return meshObjectFromTris(orient(tris), options);
}

/** A scene sketch object as a plane sketch, for lofting it with another one. */
export function sketchFromObject(object: FormObject, minPoints = 3): FormSketch | null {
  if (!object.profile || object.profile.length < minPoints) return null;
  const basis = basisFor(object.plane, object.frame);
  return {
    points: object.profile,
    plane: 'xy',
    offset: 0,
    closed: object.closed,
    frame: {
      origin: { x: object.x, y: object.y, z: object.z },
      u: basis.u,
      v: basis.v,
      n: basis.n,
    },
  };
}

/**
 * Loft between two closed sketch objects in the scene, or from one closed
 * sketch to a single point (a cone).
 */
export function loftObjects(
  first: FormObject,
  second: FormObject,
  options: { name: string; color: string },
): FormObject | null {
  if (first.kind !== 'sketch' || second.kind !== 'sketch') return null;
  const isPoint = (object: FormObject) => (object.profile?.length ?? 0) === 1;
  if (isPoint(first) || isPoint(second)) {
    const faceObject = isPoint(first) ? second : first;
    const apexObject = isPoint(first) ? first : second;
    if (faceObject.closed === false) return null;
    const face = sketchFromObject(faceObject);
    const apex = sketchFromObject(apexObject, 1);
    if (!face || !apex) return null;
    return loftToPoint(face, apex, options);
  }
  if (first.closed === false || second.closed === false) return null;
  const a = sketchFromObject(first);
  const b = sketchFromObject(second);
  if (!a || !b) return null;
  return loftSketches(a, b, options);
}

/** Revolve a scene sketch around a world axis through the origin. */
export function revolveSketchObject(
  object: FormObject,
  axis: 'x' | 'y' | 'z',
  angleDegrees: number,
  options: { name: string; color: string },
  segments = 64,
): FormObject | null {
  const profile = cleanProfile(object.profile ?? []);
  if (profile.length < 2) return null;
  const basis = basisFor(object.plane, object.frame);
  const origin = v3(object.x, object.y, object.z);
  const world = profile.map((point) =>
    add(
      origin,
      v3(
        basis.u.x * point.x + basis.v.x * point.y,
        basis.u.y * point.x + basis.v.y * point.y,
        basis.u.z * point.x + basis.v.z * point.y,
      ),
    ),
  );
  const closed = object.closed !== false && profile.length >= 3;
  const direction = axis === 'x' ? v3(1, 0, 0) : axis === 'y' ? v3(0, 1, 0) : v3(0, 0, 1);
  const pivot = v3(0, 0, 0);
  const angle = (Math.max(-360, Math.min(360, angleDegrees)) * Math.PI) / 180;
  const full = Math.abs(angle) >= Math.PI * 2 - 1e-3;
  const steps = Math.max(6, Math.min(160, Math.round(segments)));
  const rings: Vec3[][] = [];
  for (let step = 0; step <= steps; step += 1) {
    const turn = (angle * step) / steps;
    rings.push(world.map((point) => rotateAround(point, pivot, direction, turn)));
  }
  const tris: Tri[] = [];
  const push = (a: Vec3, b: Vec3, c: Vec3) =>
    tris.push({ a, b, c, normal: v3(0, 0, 1), color: options.color, objectId: 'revolve' });
  const sides = closed ? profile.length : profile.length - 1;
  for (let step = 0; step < steps; step += 1) {
    const ring = rings[step];
    const nextRing = rings[step + 1];
    for (let index = 0; index < sides; index += 1) {
      const next = (index + 1) % profile.length;
      push(ring[index], ring[next], nextRing[next]);
      push(ring[index], nextRing[next], nextRing[index]);
    }
  }
  if (!full && closed) {
    for (const triangle of triangulateProfile(profile)) {
      const local = triangle.map((point) =>
        add(
          origin,
          v3(
            basis.u.x * point.x + basis.v.x * point.y,
            basis.u.y * point.x + basis.v.y * point.y,
            basis.u.z * point.x + basis.v.z * point.y,
          ),
        ),
      );
      const start = local.map((point) => rotateAround(point, pivot, direction, 0));
      const end = local.map((point) => rotateAround(point, pivot, direction, angle));
      push(start[0], start[1], start[2]);
      push(end[0], end[1], end[2]);
    }
  }
  return meshObjectFromTris(closed ? orient(tris) : tris, options);
}

/** Revolve a profile around the u or v axis of its construction plane. */
export function revolveSketch(
  sketch: FormSketch,
  axis: 'u' | 'v',
  angleDegrees: number,
  options: { name: string; color: string },
  segments = 64,
): FormObject | null {
  if (sketch.points.length < 3) return null;
  const plane = sketchPlaneOf(sketch);
  const basis = basisFor(plane, sketch.frame);
  const offset = sketch.offset ?? 0;
  const origin = pointOnPlane(plane, offset, { x: 0, y: 0 }, sketch.frame);
  const direction = norm(axis === 'u' ? basis.u : basis.v);
  const angle = (Math.max(-360, Math.min(360, angleDegrees)) * Math.PI) / 180;
  const full = Math.abs(angle) >= Math.PI * 2 - 1e-3;
  const steps = Math.max(6, Math.min(160, Math.round(segments)));
  const profile = sketch.points;
  const rings: Vec3[][] = [];
  for (let step = 0; step <= steps; step += 1) {
    const turn = (angle * step) / steps;
    rings.push(
      profile.map((point) =>
        rotateAround(pointOnPlane(plane, offset, point, sketch.frame), origin, direction, turn),
      ),
    );
  }
  const tris: Tri[] = [];
  const push = (a: Vec3, b: Vec3, c: Vec3) =>
    tris.push({ a, b, c, normal: v3(0, 0, 1), color: options.color, objectId: 'revolve' });
  for (let step = 0; step < steps; step += 1) {
    const nextRing = rings[(step + 1) % rings.length];
    const ring = rings[step];
    for (let index = 0; index < profile.length; index += 1) {
      const next = (index + 1) % profile.length;
      push(ring[index], ring[next], nextRing[next]);
      push(ring[index], nextRing[next], nextRing[index]);
    }
  }
  if (!full) {
    const capped: Tri[] = [];
    for (const triangle of triangulateProfile(profile)) {
      const start = triangle.map((point) =>
        rotateAround(pointOnPlane(plane, offset, point, sketch.frame), origin, direction, 0),
      );
      const end = triangle.map((point) =>
        rotateAround(pointOnPlane(plane, offset, point, sketch.frame), origin, direction, angle),
      );
      capped.push({
        a: start[0],
        b: start[1],
        c: start[2],
        normal: v3(0, 0, 1),
        color: options.color,
        objectId: 'revolve',
      });
      capped.push({
        a: end[0],
        b: end[1],
        c: end[2],
        normal: v3(0, 0, 1),
        color: options.color,
        objectId: 'revolve',
      });
    }
    tris.push(...capped);
  }
  return meshObjectFromTris(orient(tris), options);
}
