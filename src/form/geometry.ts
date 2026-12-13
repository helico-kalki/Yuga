import { subtractPolygons, unionPolygons, type Polygon } from './csg';
import type { BevelMode, FormObject, FormPlaneFrame, SketchPlane, SketchPoint } from './types';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Tri {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  /** Unit normal in world space. */
  normal: Vec3;
  color: string;
  objectId: string;
}

export interface Bounds {
  min: Vec3;
  max: Vec3;
  center: Vec3;
  size: Vec3;
}

export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });

/** Orthonormal frame of a construction plane, in local object space. */
export interface PlaneBasis {
  u: Vec3;
  v: Vec3;
  n: Vec3;
}

export function planeBasis(plane: SketchPlane = 'xy'): PlaneBasis {
  if (plane === 'xz') return { u: v3(1, 0, 0), v: v3(0, 0, -1), n: v3(0, 1, 0) };
  if (plane === 'yz') return { u: v3(0, 1, 0), v: v3(0, 0, 1), n: v3(1, 0, 0) };
  return { u: v3(1, 0, 0), v: v3(0, 1, 0), n: v3(0, 0, 1) };
}

/** Sketch point on a construction plane → world point. */
export function planePoint(plane: SketchPlane, offset: number, point: SketchPoint): Vec3 {
  return pointOnPlane(plane, offset, point);
}

/** Basis of an axis plane, or of a face frame when one is active. */
export function basisFor(
  plane?: SketchPlane,
  frame?: FormPlaneFrame | null,
): PlaneBasis {
  if (frame) return { u: frame.u, v: frame.v, n: frame.n };
  return planeBasis(plane);
}

/** Sketch point in world space, on an axis plane or on a face frame. */
export function pointOnPlane(
  plane: SketchPlane | undefined,
  offset: number,
  point: SketchPoint,
  frame?: FormPlaneFrame | null,
): Vec3 {
  const { u, v, n } = basisFor(plane, frame);
  const origin = frame
    ? v3(
        frame.origin.x + n.x * offset,
        frame.origin.y + n.y * offset,
        frame.origin.z + n.z * offset,
      )
    : v3(n.x * offset, n.y * offset, n.z * offset);
  return v3(
    origin.x + u.x * point.x + v.x * point.y,
    origin.y + u.y * point.x + v.y * point.y,
    origin.z + u.z * point.x + v.z * point.y,
  );
}

/** Orthonormal plane frame on a triangle: u/v lie in the face, n points out. */
export function faceFrame(origin: Vec3, normal: Vec3): FormPlaneFrame {
  const n = norm(normal);
  const reference = Math.abs(n.z) < 0.9 ? v3(0, 0, 1) : v3(1, 0, 0);
  const u = norm(cross(reference, n));
  const v = norm(cross(n, u));
  return { origin, u, v, n };
}
const sub = (a: Vec3, b: Vec3): Vec3 => v3(a.x - b.x, a.y - b.y, a.z - b.z);
const cross = (a: Vec3, b: Vec3): Vec3 =>
  v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const norm = (a: Vec3): Vec3 => {
  const length = Math.hypot(a.x, a.y, a.z) || 1;
  return v3(a.x / length, a.y / length, a.z / length);
};
const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** Rotate a point around the object origin (Euler XYZ, degrees). */
function rotate(p: Vec3, object: FormObject): Vec3 {
  let { x, y, z } = p;
  const [ax, ay, az] = [rad(object.rx), rad(object.ry), rad(object.rz)];
  if (ax) {
    const c = Math.cos(ax);
    const s = Math.sin(ax);
    const ny = y * c - z * s;
    z = y * s + z * c;
    y = ny;
  }
  if (ay) {
    const c = Math.cos(ay);
    const s = Math.sin(ay);
    const nx = x * c + z * s;
    z = -x * s + z * c;
    x = nx;
  }
  if (az) {
    const c = Math.cos(az);
    const s = Math.sin(az);
    const nx = x * c - y * s;
    y = x * s + y * c;
    x = nx;
  }
  return v3(x + object.x, y + object.y, z + object.z);
}

function addTri(out: Tri[], object: FormObject, a: Vec3, b: Vec3, c: Vec3) {
  const wa = rotate(a, object);
  const wb = rotate(b, object);
  const wc = rotate(c, object);
  out.push({
    a: wa,
    b: wb,
    c: wc,
    normal: norm(cross(sub(wb, wa), sub(wc, wa))),
    color: object.color,
    objectId: object.id,
  });
}

const SEGMENTS = 40;

/** Build the triangle soup of a primitive, positioned and rotated. */
export function objectMesh(object: FormObject): Tri[] {
  const out: Tri[] = [];
  const { w, d, h } = object;
  if (object.kind === 'mesh') {
    const mesh = object.mesh;
    if (!mesh) return out;
    const sx = object.w / (mesh.base.w || 1);
    const sy = object.d / (mesh.base.d || 1);
    const sz = object.h / (mesh.base.h || 1);
    const points = mesh.verts.map((vertex) =>
      v3(vertex.x * sx, vertex.y * sy, vertex.z * sz),
    );
    for (const [a, b, c] of mesh.tris) {
      const first = points[a];
      const second = points[b];
      const third = points[c];
      if (!first || !second || !third) continue;
      addTri(out, object, first, second, third);
    }
    return out;
  }

  if (object.kind === 'box') {
    const bevel = object.bevel && object.bevel > 0
      ? Math.min(object.bevel, Math.min(w, d, h) / 2 - 0.01)
      : 0;
    if (bevel > 0) {
      const selectedEdges = object.bevelEdges ?? [];
      const solids =
        selectedEdges.length > 0 && selectedEdges.length < BOX_EDGE_PAIRS.length
          ? bevelSelectedBoxEdges(
              w,
              d,
              h,
              bevel,
              object.bevelMode ?? 'round',
              selectedEdges,
            )
          : object.bevelMode === 'bevel'
            ? chamferBox(w, d, h, bevel)
            : roundBox(w, d, h, bevel);
      for (const [a, b, c] of solids) addTri(out, object, a, b, c);
      return out;
    }
    const x0 = -w / 2;
    const x1 = w / 2;
    const y0 = -d / 2;
    const y1 = d / 2;
    const z0 = 0;
    const z1 = h;
    // Objects grow upwards from their base, like on a printer bed.
    const p = (x: number, y: number, z: number) => v3(x, y, z);
    const corners = [
      p(x0, y0, z0),
      p(x1, y0, z0),
      p(x1, y1, z0),
      p(x0, y1, z0),
      p(x0, y0, z1),
      p(x1, y0, z1),
      p(x1, y1, z1),
      p(x0, y1, z1),
    ];
    const faces = [
      [0, 2, 1],
      [0, 3, 2],
      [4, 5, 6],
      [4, 6, 7],
      [0, 1, 5],
      [0, 5, 4],
      [1, 2, 6],
      [1, 6, 5],
      [2, 3, 7],
      [2, 7, 6],
      [3, 0, 4],
      [3, 4, 7],
    ];
    for (const [a, b, c] of faces) addTri(out, object, corners[a], corners[b], corners[c]);
    return out;
  }

  if (object.kind === 'sketch') {
    const raw = cleanProfile(object.profile ?? []);
    if (raw.length < 2) return out;
    const basis = basisFor(object.plane, object.frame);
    const at = (point: SketchPoint) =>
      v3(
        basis.u.x * point.x + basis.v.x * point.y,
        basis.u.y * point.x + basis.v.y * point.y,
        basis.u.z * point.x + basis.v.z * point.y,
      );
    if (object.closed && raw.length >= 3) {
      /* One closed contour becomes a single two-sided face. */
      for (const [p, q, r] of triangulateProfile(raw)) {
        addTri(out, object, at(p), at(q), at(r));
        addTri(out, object, at(r), at(q), at(p));
      }
      return out;
    }
    /* Open sketches render as a thin strip so they stay pickable. */
    const half = 0.45;
    for (let index = 0; index < raw.length - 1; index += 1) {
      const a = raw[index];
      const b = raw[index + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = Math.hypot(dx, dy) || 1;
      const nx = (-dy / length) * half;
      const ny = (dx / length) * half;
      const a1 = at({ x: a.x + nx, y: a.y + ny });
      const a2 = at({ x: a.x - nx, y: a.y - ny });
      const b1 = at({ x: b.x + nx, y: b.y + ny });
      const b2 = at({ x: b.x - nx, y: b.y - ny });
      addTri(out, object, a1, b1, b2);
      addTri(out, object, a1, b2, a2);
      addTri(out, object, a2, b2, b1);
      addTri(out, object, a2, b1, a1);
    }
    return out;
  }

  if (object.kind === 'extrude') {
    const raw = cleanProfile(object.profile ?? []);
    const bevel = Math.max(0, object.bevel ?? 0);
    const profile =
      bevel > 0.01 && raw.length >= 3
        ? object.bevelMode === 'bevel'
          ? chamferProfile(raw, bevel)
          : roundProfile(raw, bevel)
        : raw;
    if (profile.length < 3) return out;
    const basis = basisFor(object.plane, object.frame);
    const at = (point: SketchPoint, z: number) =>
      v3(
        basis.u.x * point.x + basis.v.x * point.y + basis.n.x * z,
        basis.u.y * point.x + basis.v.y * point.y + basis.n.y * z,
        basis.u.z * point.x + basis.v.z * point.y + basis.n.z * z,
      );
    const z0 = object.centered ? -h / 2 : 0;
    const z1 = object.centered ? h / 2 : h;
    for (const [p, q, r] of triangulateProfile(profile)) {
      addTri(out, object, at(p, z1), at(q, z1), at(r, z1));
      addTri(out, object, at(r, z0), at(q, z0), at(p, z0));
    }
    for (let i = 0; i < profile.length; i += 1) {
      const a = profile[i];
      const b = profile[(i + 1) % profile.length];
      addTri(out, object, at(a, z0), at(b, z0), at(b, z1));
      addTri(out, object, at(a, z0), at(b, z1), at(a, z1));
    }
    return out;
  }

  if (object.kind === 'sphere') {
    const rings = 24;
    const vertex = (lat: number, lon: number) => {
      const phi = (lat / rings) * Math.PI;
      const theta = (lon / SEGMENTS) * Math.PI * 2;
      return v3(
        Math.sin(phi) * Math.cos(theta) * (w / 2),
        Math.sin(phi) * Math.sin(theta) * (d / 2),
        (1 - Math.cos(phi)) * (h / 2),
      );
    };
    for (let lat = 0; lat < rings; lat += 1) {
      for (let lon = 0; lon < SEGMENTS; lon += 1) {
        const a = vertex(lat, lon);
        const b = vertex(lat + 1, lon);
        const c = vertex(lat + 1, lon + 1);
        const e = vertex(lat, lon + 1);
        addTri(out, object, a, b, c);
        addTri(out, object, a, c, e);
      }
    }
    return out;
  }

  const r = w / 2;
  const rim: Vec3[] = [];
  for (let i = 0; i < SEGMENTS; i += 1) {
    const theta = (i / SEGMENTS) * Math.PI * 2;
    const x = Math.cos(theta) * r;
    const y = Math.sin(theta) * (d / 2 || r);
    rim.push(v3(x, y, 0));
  }
  const centerBottom = v3(0, 0, 0);
  const centerTop = v3(0, 0, h / 2);

  if (object.kind === 'cone') {
    for (let i = 0; i < SEGMENTS; i += 1) {
      const a = rim[i];
      const b = rim[(i + 1) % SEGMENTS];
      addTri(out, object, a, b, centerTop);
      addTri(out, object, centerBottom, b, a);
    }
    return out;
  }

  for (let i = 0; i < SEGMENTS; i += 1) {
    const a = rim[i];
    const b = rim[(i + 1) % SEGMENTS];
    const c = v3(b.x, b.y, h / 2);
    const e = v3(a.x, a.y, h / 2);
    addTri(out, object, a, b, c);
    addTri(out, object, a, c, e);
    addTri(out, object, centerBottom, b, a);
    addTri(out, object, centerTop, e, c);
  }
  return out;
}

function profileBox(profile: SketchPoint[]) {
  const xs = profile.map((point) => point.x);
  const ys = profile.map((point) => point.y);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

/** Cut every corner with a straight chamfer of the given width. */
export function chamferProfile(profile: SketchPoint[], amount: number): SketchPoint[] {
  return cornerProfile(profile, amount, 'bevel');
}

/** Round every corner of a closed profile with a quadratic arc. */
export function roundProfile(profile: SketchPoint[], radius: number): SketchPoint[] {
  return cornerProfile(profile, radius, 'round');
}

function cornerProfile(
  profile: SketchPoint[],
  radius: number,
  mode: 'round' | 'bevel',
): SketchPoint[] {
  const out: SketchPoint[] = [];
  const length = profile.length;
  for (let index = 0; index < length; index += 1) {
    const current = profile[index];
    const previous = profile[(index - 1 + length) % length];
    const next = profile[(index + 1) % length];
    const toPrevious = { x: previous.x - current.x, y: previous.y - current.y };
    const toNext = { x: next.x - current.x, y: next.y - current.y };
    const lengthPrevious = Math.hypot(toPrevious.x, toPrevious.y) || 1;
    const lengthNext = Math.hypot(toNext.x, toNext.y) || 1;
    const inset = Math.min(radius, lengthPrevious / 2, lengthNext / 2);
    if (inset < 0.05) {
      out.push(current);
      continue;
    }
    const first = {
      x: current.x + (toPrevious.x / lengthPrevious) * inset,
      y: current.y + (toPrevious.y / lengthPrevious) * inset,
    };
    const second = {
      x: current.x + (toNext.x / lengthNext) * inset,
      y: current.y + (toNext.y / lengthNext) * inset,
    };
    out.push(first);
    if (mode === 'round') {
      const steps = 4;
      for (let step = 1; step < steps; step += 1) {
        const t = step / steps;
        out.push({
          x: (1 - t) * (1 - t) * first.x + 2 * (1 - t) * t * current.x + t * t * second.x,
          y: (1 - t) * (1 - t) * first.y + 2 * (1 - t) * t * current.y + t * t * second.y,
        });
      }
    }
    out.push(second);
  }
  return cleanProfile(out);
}

/** Chamfered box: flat 45° strips along every edge, triangle at each corner. */
function chamferBox(w: number, d: number, h: number, t: number): [Vec3, Vec3, Vec3][] {
  const a = w / 2;
  const b = d / 2;
  const c = h / 2;
  const A = Math.max(0.01, a - t);
  const B = Math.max(0.01, b - t);
  const C = Math.max(0.01, c - t);
  const P = (x: number, y: number, z: number) => v3(x, y, z + c);
  const center = v3(0, 0, c);
  const tris: [Vec3, Vec3, Vec3][] = [];
  const push = (ring: Vec3[]) => {
    if (ring.length < 3) return;
    const mid = v3(
      ring.reduce((sum, p) => sum + p.x, 0) / ring.length,
      ring.reduce((sum, p) => sum + p.y, 0) / ring.length,
      ring.reduce((sum, p) => sum + p.z, 0) / ring.length,
    );
    const normal = norm(cross(sub(ring[1], ring[0]), sub(ring[2], ring[0])));
    const ordered = dot(normal, sub(mid, center)) >= 0 ? ring : [...ring].reverse();
    for (let i = 2; i < ordered.length; i += 1) tris.push([ordered[0], ordered[i - 1], ordered[i]]);
  };
  const quad = (p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3) => push([p0, p1, p2, p3]);

  for (const sx of [-1, 1]) {
    quad(P(sx * a, -B, -C), P(sx * a, B, -C), P(sx * a, B, C), P(sx * a, -B, C));
  }
  for (const sy of [-1, 1]) {
    quad(P(-A, sy * b, -C), P(A, sy * b, -C), P(A, sy * b, C), P(-A, sy * b, C));
  }
  for (const sz of [-1, 1]) {
    quad(P(-A, -B, sz * c), P(A, -B, sz * c), P(A, B, sz * c), P(-A, B, sz * c));
  }

  /* Edge strips, one per pair of faces. */
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      quad(
        P(sx * a, sy * B, -C),
        P(sx * a, sy * B, C),
        P(sx * A, sy * b, C),
        P(sx * A, sy * b, -C),
      );
    }
  }
  for (const sy of [-1, 1]) {
    for (const sz of [-1, 1]) {
      quad(
        P(-A, sy * b, sz * C),
        P(A, sy * b, sz * C),
        P(A, sy * B, sz * c),
        P(-A, sy * B, sz * c),
      );
    }
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      quad(
        P(sx * a, -B, sz * C),
        P(sx * a, B, sz * C),
        P(sx * A, B, sz * c),
        P(sx * A, -B, sz * c),
      );
    }
  }

  /* One triangle at each corner. */
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        push([
          P(sx * a, sy * B, sz * C),
          P(sx * A, sy * b, sz * C),
          P(sx * A, sy * B, sz * c),
        ]);
      }
    }
  }
  return tris;
}

/** Corner pairs of a box; index order matches objectCorners(). */
export const BOX_EDGE_PAIRS: [number, number][] = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

/** World-space segments of the box edges, used for picking and drawing. */
export function objectBoxEdges(object: FormObject) {
  const corners = objectCorners(object);
  return BOX_EDGE_PAIRS.map(([a, b], index) => ({
    index,
    a: corners[a],
    b: corners[b],
  }));
}

type CutPlane = { normal: Vec3; d: number };

type EdgeInfo =
  | { axis: 'x'; sy: number; zSide: 0 | 1 }
  | { axis: 'y'; sx: number; zSide: 0 | 1 }
  | { axis: 'z'; sx: number; sy: number };

const BOX_EDGE_INFO: EdgeInfo[] = [
  { axis: 'x', sy: -1, zSide: 0 },
  { axis: 'x', sy: 1, zSide: 0 },
  { axis: 'x', sy: -1, zSide: 1 },
  { axis: 'x', sy: 1, zSide: 1 },
  { axis: 'y', sx: -1, zSide: 0 },
  { axis: 'y', sx: -1, zSide: 1 },
  { axis: 'y', sx: 1, zSide: 0 },
  { axis: 'y', sx: 1, zSide: 1 },
  { axis: 'z', sx: -1, sy: -1 },
  { axis: 'z', sx: -1, sy: 1 },
  { axis: 'z', sx: 1, sy: -1 },
  { axis: 'z', sx: 1, sy: 1 },
];

/** Planes that carve one selected box edge, either flat (bevel) or faceted round. */
function edgeCutPlanes(
  info: EdgeInfo,
  w: number,
  d: number,
  h: number,
  amount: number,
  mode: BevelMode,
): CutPlane[] {
  const a = w / 2;
  const b = d / 2;
  const planes: CutPlane[] = [];
  if (mode === 'bevel') {
    if (info.axis === 'x') {
      const sz = info.zSide ? 1 : -1;
      const n = v3(0, info.sy / Math.SQRT2, sz / Math.SQRT2);
      planes.push({ normal: n, d: dot(n, v3(0, info.sy * b, info.zSide ? h : 0)) - amount / Math.SQRT2 });
    } else if (info.axis === 'y') {
      const sz = info.zSide ? 1 : -1;
      const n = v3(info.sx / Math.SQRT2, 0, sz / Math.SQRT2);
      planes.push({ normal: n, d: dot(n, v3(info.sx * a, 0, info.zSide ? h : 0)) - amount / Math.SQRT2 });
    } else {
      const n = v3(info.sx / Math.SQRT2, info.sy / Math.SQRT2, 0);
      planes.push({ normal: n, d: dot(n, v3(info.sx * a, info.sy * b, 0)) - amount / Math.SQRT2 });
    }
    return planes;
  }

  const steps = 6;
  const radius = amount;
  for (let step = 0; step <= steps; step += 1) {
    const angle = (step / steps) * (Math.PI / 2);
    if (info.axis === 'x') {
      const sz = info.zSide ? 1 : -1;
      const n = v3(0, info.sy * Math.cos(angle), sz * Math.sin(angle));
      const center = v3(0, info.sy * (b - radius), (info.zSide ? h : 0) - sz * radius);
      planes.push({ normal: n, d: dot(n, center) + radius });
    } else if (info.axis === 'y') {
      const sz = info.zSide ? 1 : -1;
      const n = v3(info.sx * Math.cos(angle), 0, sz * Math.sin(angle));
      const center = v3(info.sx * (a - radius), 0, (info.zSide ? h : 0) - sz * radius);
      planes.push({ normal: n, d: dot(n, center) + radius });
    } else {
      const n = v3(info.sx * Math.cos(angle), info.sy * Math.sin(angle), 0);
      const center = v3(info.sx * (a - radius), info.sy * (b - radius), 0);
      planes.push({ normal: n, d: dot(n, center) + radius });
    }
  }
  return planes;
}

const rawBoxPolygons = (w: number, d: number, h: number): Vec3[][] => {
  const a = w / 2;
  const b = d / 2;
  const p = (x: number, y: number, z: number) => v3(x, y, z);
  const corners = [
    p(-a, -b, 0),
    p(-a, -b, h),
    p(-a, b, 0),
    p(-a, b, h),
    p(a, -b, 0),
    p(a, -b, h),
    p(a, b, 0),
    p(a, b, h),
  ];
  return [
    [0, 1, 3, 2],
    [4, 6, 7, 5],
    [0, 4, 5, 1],
    [2, 3, 7, 6],
    [0, 2, 6, 4],
    [1, 5, 7, 3],
  ].map((face) => face.map((index) => corners[index]));
};

const clipPolygon = (polygon: Vec3[], plane: CutPlane, cuts: Vec3[]): Vec3[] => {
  const out: Vec3[] = [];
  const epsilon = 1e-5;
  for (let index = 0; index < polygon.length; index += 1) {
    const previous = polygon[(index - 1 + polygon.length) % polygon.length];
    const current = polygon[index];
    const prevDistance = dot(plane.normal, previous) - plane.d;
    const currentDistance = dot(plane.normal, current) - plane.d;
    const prevInside = prevDistance <= epsilon;
    const currentInside = currentDistance <= epsilon;
    if (currentInside) {
      if (!prevInside) {
        const t = prevDistance / (prevDistance - currentDistance || 1);
        const cut = v3(
          previous.x + (current.x - previous.x) * t,
          previous.y + (current.y - previous.y) * t,
          previous.z + (current.z - previous.z) * t,
        );
        out.push(cut);
        cuts.push(cut);
      }
      out.push(current);
    } else if (prevInside) {
      const t = prevDistance / (prevDistance - currentDistance || 1);
      const cut = v3(
        previous.x + (current.x - previous.x) * t,
        previous.y + (current.y - previous.y) * t,
        previous.z + (current.z - previous.z) * t,
      );
      out.push(cut);
      cuts.push(cut);
    }
  }
  return out;
};

/** Insert vertices that lie on a neighbouring polygon's edge, removing T-junctions. */
function weldPolygonEdges(polygons: Vec3[][]): Vec3[][] {
  const pointKey = (point: Vec3) =>
    `${Math.round(point.x * 1000)},${Math.round(point.y * 1000)},${Math.round(point.z * 1000)}`;
  const unique = new Map<string, Vec3>();
  for (const polygon of polygons) {
    for (const point of polygon) unique.set(pointKey(point), point);
  }
  const points = [...unique.values()];
  const epsilon = 1e-4;
  return polygons.map((polygon) => {
    const out: Vec3[] = [];
    for (let index = 0; index < polygon.length; index += 1) {
      const a = polygon[index];
      const b = polygon[(index + 1) % polygon.length];
      out.push(a);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const lengthSquared = dx * dx + dy * dy + dz * dz;
      if (lengthSquared < epsilon) continue;
      const insert: { t: number; point: Vec3 }[] = [];
      for (const point of points) {
        const key = pointKey(point);
        if (key === pointKey(a) || key === pointKey(b)) continue;
        const t = ((point.x - a.x) * dx + (point.y - a.y) * dy + (point.z - a.z) * dz) / lengthSquared;
        if (t <= epsilon || t >= 1 - epsilon) continue;
        const distanceSquared =
          (point.x - (a.x + dx * t)) ** 2 +
          (point.y - (a.y + dy * t)) ** 2 +
          (point.z - (a.z + dz * t)) ** 2;
        if (distanceSquared <= epsilon * epsilon) insert.push({ t, point });
      }
      insert.sort((left, right) => left.t - right.t);
      for (const item of insert) out.push(item.point);
    }
    return out;
  });
}

/** Clip a convex box by a set of half-spaces and close every cut with a cap. */
function clippedBox(w: number, d: number, h: number, planes: CutPlane[]): Vec3[][] {
  let polygons = rawBoxPolygons(w, d, h);
  for (const plane of planes) {
    const cuts: Vec3[] = [];
    const next: Vec3[][] = [];
    for (const polygon of polygons) {
      const clipped = clipPolygon(polygon, plane, cuts);
      if (clipped.length >= 3) next.push(clipped);
    }
    const unique = new Map<string, Vec3>();
    for (const cut of cuts) {
      const key = `${Math.round(cut.x * 1000)},${Math.round(cut.y * 1000)},${Math.round(cut.z * 1000)}`;
      unique.set(key, cut);
    }
    const points = [...unique.values()];
    if (points.length >= 3) {
      const center = points.reduce(
        (sum, point) => v3(sum.x + point.x, sum.y + point.y, sum.z + point.z),
        v3(0, 0, 0),
      );
      center.x /= points.length;
      center.y /= points.length;
      center.z /= points.length;
      const helper = Math.abs(plane.normal.z) < 0.9 ? v3(0, 0, 1) : v3(1, 0, 0);
      const u = norm(cross(plane.normal, helper));
      const v = cross(plane.normal, u);
      points.sort(
        (left, right) =>
          Math.atan2(dot(v, sub(left, center)), dot(u, sub(left, center))) -
          Math.atan2(dot(v, sub(right, center)), dot(u, sub(right, center))),
      );
      const capNormal = cross(sub(points[1], points[0]), sub(points[2], points[0]));
      if (dot(capNormal, plane.normal) < 0) points.reverse();
      next.push(points);
    }
    polygons = next;
  }
  return weldPolygonEdges(polygons);
}

function bevelSelectedBoxEdges(
  w: number,
  d: number,
  h: number,
  amount: number,
  mode: BevelMode,
  edges: number[],
): [Vec3, Vec3, Vec3][] {
  const limit = Math.min(w, d, h) / 2 - 0.01;
  const radius = Math.max(0.01, Math.min(amount, limit));
  const planes = edges.flatMap((index) => {
    const info = BOX_EDGE_INFO[index];
    return info ? edgeCutPlanes(info, w, d, h, radius, mode) : [];
  });
  const tris: [Vec3, Vec3, Vec3][] = [];
  for (const polygon of clippedBox(w, d, h, planes)) {
    for (let index = 2; index < polygon.length; index += 1) {
      const a = polygon[0];
      const b = polygon[index - 1];
      const c = polygon[index];
      const ab = sub(b, a);
      const ac = sub(c, a);
      const normal = cross(ab, ac);
      if (Math.hypot(normal.x, normal.y, normal.z) < 1e-7) continue;
      tris.push([a, b, c]);
    }
  }
  return tris;
}

/** Rounded box as a superellipsoid; larger radii soften the exponent. */
function roundBox(w: number, d: number, h: number, radius: number): [Vec3, Vec3, Vec3][] {
  const ratio = Math.max(0, Math.min(1, (2 * radius) / Math.min(w, d, h)));
  const exponent = Math.max(2.2, 2 + 12 * (1 - ratio));
  const e = 2 / exponent;
  const signedPow = (value: number) => Math.sign(value) * Math.pow(Math.abs(value), e);
  const rings = 18;
  const segments = 28;
  const points: Vec3[][] = [];
  for (let lat = 0; lat <= rings; lat += 1) {
    const v = -Math.PI / 2 + (lat / rings) * Math.PI;
    const row: Vec3[] = [];
    for (let lon = 0; lon <= segments; lon += 1) {
      const u = -Math.PI + (lon / segments) * Math.PI * 2;
      row.push(
        v3(
          (w / 2) * signedPow(Math.cos(v)) * signedPow(Math.cos(u)),
          (d / 2) * signedPow(Math.cos(v)) * signedPow(Math.sin(u)),
          (h / 2) * signedPow(Math.sin(v)) + h / 2,
        ),
      );
    }
    points.push(row);
  }
  const center = v3(0, 0, h / 2);
  const tris: [Vec3, Vec3, Vec3][] = [];
  const push = (ring: Vec3[]) => {
    const mid = v3(
      ring.reduce((sum, p) => sum + p.x, 0) / ring.length,
      ring.reduce((sum, p) => sum + p.y, 0) / ring.length,
      ring.reduce((sum, p) => sum + p.z, 0) / ring.length,
    );
    const normal = norm(cross(sub(ring[1], ring[0]), sub(ring[2], ring[0])));
    const ordered = dot(normal, sub(mid, center)) >= 0 ? ring : [...ring].reverse();
    for (let i = 2; i < ordered.length; i += 1) tris.push([ordered[0], ordered[i - 1], ordered[i]]);
  };
  for (let lat = 0; lat < rings; lat += 1) {
    for (let lon = 0; lon < segments; lon += 1) {
      const a = points[lat][lon];
      const b = points[lat + 1][lon];
      const c = points[lat + 1][lon + 1];
      const dPoint = points[lat][lon + 1];
      push([a, b, c, dPoint]);
    }
  }
  return tris;
}

export function cleanProfile(profile: SketchPoint[]) {
  const out: SketchPoint[] = [];
  for (const point of profile) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - point.x) < 1e-6 && Math.abs(last.y - point.y) < 1e-6) continue;
    out.push(point);
  }
  const first = out[0];
  const last = out[out.length - 1];
  if (out.length > 1 && first && last && Math.abs(first.x - last.x) < 1e-6 && Math.abs(first.y - last.y) < 1e-6)
    out.pop();
  return out;
}

const cross2 = (a: SketchPoint, b: SketchPoint, c: SketchPoint) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

function pointInTriangle(p: SketchPoint, a: SketchPoint, b: SketchPoint, c: SketchPoint) {
  const d1 = cross2(a, b, p);
  const d2 = cross2(b, c, p);
  const d3 = cross2(c, a, p);
  const negative = d1 < 0 || d2 < 0 || d3 < 0;
  const positive = d1 > 0 || d2 > 0 || d3 > 0;
  return !(negative && positive);
}

/** Ear clipping for the cap faces of an extruded sketch. */
export function triangulateProfile(
  input: SketchPoint[],
): [SketchPoint, SketchPoint, SketchPoint][] {
  const profile = cleanProfile(input);
  if (profile.length < 3) return [];
  const ccw = () => {
    let area = 0;
    for (let i = 0; i < profile.length; i += 1) {
      const a = profile[i];
      const b = profile[(i + 1) % profile.length];
      area += a.x * b.y - b.x * a.y;
    }
    return area > 0;
  };
  const ring = ccw() ? [...profile] : [...profile].reverse();
  const triangles: [SketchPoint, SketchPoint, SketchPoint][] = [];
  let guard = ring.length * ring.length;
  while (ring.length > 3 && guard > 0) {
    guard -= 1;
    let clipped = false;
    for (let i = 0; i < ring.length; i += 1) {
      const prev = ring[(i - 1 + ring.length) % ring.length];
      const current = ring[i];
      const next = ring[(i + 1) % ring.length];
      if (cross2(prev, current, next) <= 1e-9) continue;
      /* Holes are bridged with repeated points; compare by position so the
         duplicate never blocks the ear. */
      const same = (a: SketchPoint, b: SketchPoint) =>
        Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;
      const contains = ring.some(
        (point) =>
          !same(point, prev) &&
          !same(point, current) &&
          !same(point, next) &&
          pointInTriangle(point, prev, current, next),
      );
      if (contains) continue;
      triangles.push([prev, current, next]);
      ring.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (ring.length === 3) triangles.push([ring[0], ring[1], ring[2]]);
  if (!triangles.length) {
    for (let i = 1; i < profile.length - 1; i += 1)
      triangles.push([profile[0], profile[i], profile[i + 1]]);
  }
  return triangles;
}

/** Eight corners of an object in world space (rotated bounding box). */
export function objectCorners(object: FormObject): Vec3[] {
  const { w, d, h } = object;
  let xs = [-w / 2, w / 2];
  let ys = [-d / 2, d / 2];
  const basis = basisFor(object.plane, object.frame);
  const at = (x: number, y: number, z: number) =>
    v3(
      basis.u.x * x + basis.v.x * y + basis.n.x * z,
      basis.u.y * x + basis.v.y * y + basis.n.y * z,
      basis.u.z * x + basis.v.z * y + basis.n.z * z,
    );
  if (
    (object.kind === 'extrude' || object.kind === 'sketch') &&
    object.profile &&
    object.profile.length >= 2
  ) {
    const box = profileBox(object.profile);
    xs = [box.minX, box.maxX];
    ys = [box.minY, box.maxY];
  }
  let zs =
    object.kind === 'sketch'
      ? [0, 0]
      : object.kind === 'extrude' && object.centered
        ? [-h / 2, h / 2]
        : [0, h];
  if (object.kind === 'mesh' && object.mesh) {
    const base = object.mesh.base;
    xs = [(-base.w / 2) * (w / (base.w || 1)), (base.w / 2) * (w / (base.w || 1))];
    ys = [(-base.d / 2) * (d / (base.d || 1)), (base.d / 2) * (d / (base.d || 1))];
    zs = [(-base.h / 2) * (h / (base.h || 1)), (base.h / 2) * (h / (base.h || 1))];
  }
  const corners: Vec3[] = [];
  for (const x of xs)
    for (const y of ys)
      for (const z of zs) corners.push(rotate(at(x, y, z), object));
  return corners;
}

export function objectBounds(object: FormObject): Bounds {
  return boundsOfPoints(objectCorners(object));
}

function boundsOfPoints(points: Vec3[]): Bounds {
  const min = v3(Infinity, Infinity, Infinity);
  const max = v3(-Infinity, -Infinity, -Infinity);
  for (const p of points) {
    min.x = Math.min(min.x, p.x);
    min.y = Math.min(min.y, p.y);
    min.z = Math.min(min.z, p.z);
    max.x = Math.max(max.x, p.x);
    max.y = Math.max(max.y, p.y);
    max.z = Math.max(max.z, p.z);
  }
  if (!points.length) {
    min.x = min.y = min.z = 0;
    max.x = max.y = max.z = 0;
  }
  return {
    min,
    max,
    center: v3((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2),
    size: v3(max.x - min.x, max.y - min.y, max.z - min.z),
  };
}

export function sceneBounds(objects: FormObject[]): Bounds {
  if (!objects.length) return boundsOfPoints([v3(0, 0, 0)]);
  return boundsOfPoints(objects.flatMap(objectCorners));
}

/** All triangles of the scene, ready for the renderer and the slicer. */
export function buildMesh(objects: FormObject[]): Tri[] {
  const sketches = objects.filter((object) => object.kind === 'sketch');
  const bodies = objects.filter(
    (object) =>
      object.kind !== 'sketch' && (!object.op || object.op === 'new' || !object.target),
  );
  const bodyIds = new Set(bodies.map((object) => object.id));
  const needsBoolean = objects.some(
    (object) =>
      (object.op === 'join' || object.op === 'cut') &&
      object.target &&
      bodyIds.has(object.target),
  );
  if (!needsBoolean) return objects.flatMap(objectMesh);

  const out: Tri[] = [];
  for (const body of bodies) {
    const tools = objects.filter(
      (object) => object.target === body.id && (object.op === 'join' || object.op === 'cut'),
    );
    if (!tools.length) {
      out.push(...objectMesh(body));
      continue;
    }
    let polygons = meshToPolygons(objectMesh(body));
    for (const tool of tools) {
      const toolPolygons = meshToPolygons(objectMesh(tool));
      polygons =
        tool.op === 'cut'
          ? subtractPolygons(polygons, toolPolygons)
          : unionPolygons(polygons, toolPolygons);
    }
    out.push(...polygonsToTris(polygons, body.id));
  }
  // Sketch profiles stay selectable overlays and never take part in booleans.
  out.push(...sketches.flatMap(objectMesh));
  return out;
}

export function meshToPolygons(tris: Tri[]): Polygon[] {
  // A solid needs outward-facing polygons; the sphere and some imported
  // profiles are wound the other way round, so flip uniformly when needed.
  let volume = 0;
  for (const tri of tris) volume += dot(tri.a, cross(tri.b, tri.c));
  const flip = volume < 0;
  return tris.map((tri) => ({
    verts: flip ? [tri.a, tri.c, tri.b] : [tri.a, tri.b, tri.c],
    color: tri.color,
    objectId: tri.objectId,
  }));
}

export function polygonsToTris(polygons: Polygon[], objectId: string): Tri[] {
  const out: Tri[] = [];
  for (const polygon of polygons) {
    const verts = polygon.verts;
    for (let i = 2; i < verts.length; i += 1) {
      const a = verts[0];
      const b = verts[i - 1];
      const c = verts[i];
      out.push({
        a,
        b,
        c,
        normal: norm(cross(sub(b, a), sub(c, a))),
        color: polygon.color,
        objectId,
      });
    }
  }
  return out;
}

/**
 * Binary STL of the whole model. PrusaSlicer, Cura and friends open this
 * directly; it is also the format the slicer panel writes next to the G-code.
 */
export function meshToStl(tris: Tri[], title = 'Yuga 3D'): Blob {
  const buffer = new ArrayBuffer(84 + tris.length * 50);
  const view = new DataView(buffer);
  const header = `${title} — Yuga 3D`;
  for (let i = 0; i < Math.min(79, header.length); i += 1)
    view.setUint8(i, header.charCodeAt(i));
  view.setUint32(80, tris.length, true);
  let offset = 84;
  for (const tri of tris) {
    const normal = norm(cross(sub(tri.b, tri.a), sub(tri.c, tri.a)));
    for (const value of [normal.x, normal.y, normal.z]) {
      view.setFloat32(offset, value, true);
      offset += 4;
    }
    for (const point of [tri.a, tri.b, tri.c]) {
      for (const value of [point.x, point.y, point.z]) {
        view.setFloat32(offset, value, true);
        offset += 4;
      }
    }
    view.setUint16(offset, 0, true);
    offset += 2;
  }
  return new Blob([buffer], { type: 'model/stl' });
}
