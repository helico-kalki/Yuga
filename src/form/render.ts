import {
  basisFor,
  objectCorners,
  objectMesh,
  pointOnPlane,
  sceneBounds,
  type Bounds,
  type Tri,
  type Vec3,
} from './geometry';
import type {
  FormCamera,
  FormDoc,
  FormObject,
  FormPlaneFrame,
  SketchPlane,
  SketchPoint,
} from './types';
import type { SliceLayer } from './slice';
import { drawScene } from './scene';

const NEAR = 0.6;
const FOV = (42 * Math.PI) / 180;
const LIGHT = { x: -0.38, y: -0.48, z: 0.79 };
const PLATE = 360;

/**
 * Build plate half-size. Starts comfortably larger than the old plate and
 * grows so objects placed or scaled beyond it always stay on a visible plane.
 */
function plateHalf(doc: FormDoc) {
  const bounds = sceneBounds(doc.objects);
  const reach = Math.max(
    Math.abs(bounds.min.x),
    Math.abs(bounds.max.x),
    Math.abs(bounds.min.y),
    Math.abs(bounds.max.y),
  );
  return Math.max(PLATE / 2, Math.ceil((reach + 24) / 50) * 50);
}

const PLANE_STYLE: Record<SketchPlane, string> = {
  xy: '#8B9DFF',
  xz: '#D9A066',
  yz: '#6FD39A',
};

const AXES: { axis: 'x' | 'y' | 'z'; color: string; label: string }[] = [
  { axis: 'x', color: '#E4685F', label: 'X' },
  { axis: 'y', color: '#63C98B', label: 'Y' },
  { axis: 'z', color: '#5C8DF5', label: 'Z' },
];

const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
const sub = (a: Vec3, b: Vec3): Vec3 => v3(a.x - b.x, a.y - b.y, a.z - b.z);
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 =>
  v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const norm = (a: Vec3): Vec3 => {
  const length = Math.hypot(a.x, a.y, a.z) || 1;
  return v3(a.x / length, a.y / length, a.z / length);
};

export interface CameraBasis {
  eye: Vec3;
  /** Point the camera looks at; the face light uses it as the view origin. */
  target: Vec3;
  right: Vec3;
  up: Vec3;
  forward: Vec3;
  focal: number;
  /** World-to-pixel scale when the camera is orthographic. */
  scale: number;
  ortho: boolean;
  cx: number;
  cy: number;
}

export interface Projected {
  x: number;
  y: number;
  z: number;
}

export function cameraBasis(camera: FormCamera, width: number, height: number): CameraBasis {
  const cp = Math.cos(camera.pitch);
  const sp = Math.sin(camera.pitch);
  const offset = v3(
    cp * Math.sin(camera.yaw),
    -cp * Math.cos(camera.yaw),
    sp,
  );
  const eye = v3(
    camera.tx + offset.x * camera.distance,
    camera.ty + offset.y * camera.distance,
    camera.tz + offset.z * camera.distance,
  );
  const forward = norm(v3(-offset.x, -offset.y, -offset.z));
  /* Looking straight down/up makes forward parallel to Z; use Y as the
     reference so the face views do not collapse to a zero-width camera. */
  let right = cross(forward, v3(0, 0, 1));
  if (Math.hypot(right.x, right.y, right.z) < 1e-5) {
    right = cross(forward, v3(0, 1, 0));
  }
  right = norm(right);
  const up = cross(right, forward);
  const focal = height / 2 / Math.tan(FOV / 2);
  return {
    eye,
    target: v3(camera.tx, camera.ty, camera.tz),
    right,
    up,
    forward,
    focal,
    scale: focal / Math.max(NEAR, camera.distance),
    ortho: Boolean(camera.ortho),
    cx: width / 2,
    cy: height / 2,
  };
}

export function projectPoint(p: Vec3, cam: CameraBasis): Projected | null {
  const d = sub(p, cam.eye);
  const z = dot(d, cam.forward);
  if (z <= NEAR) return null;
  return {
    x: cam.cx + (cam.ortho ? dot(d, cam.right) * cam.scale : (dot(d, cam.right) / z) * cam.focal),
    y: cam.cy - (cam.ortho ? dot(d, cam.up) * cam.scale : (dot(d, cam.up) / z) * cam.focal),
    z,
  };
}

/** Screen position of a world point even when it sits behind the camera. */
export function projectLoose(p: Vec3, cam: CameraBasis): Projected {
  const d = sub(p, cam.eye);
  const z = Math.max(dot(d, cam.forward), 0.05);
  return {
    x: cam.cx + (cam.ortho ? dot(d, cam.right) * cam.scale : (dot(d, cam.right) / z) * cam.focal),
    y: cam.cy - (cam.ortho ? dot(d, cam.up) * cam.scale : (dot(d, cam.up) / z) * cam.focal),
    z,
  };
}

function screenLine(a: Vec3, b: Vec3, cam: CameraBasis): [Projected, Projected] | null {
  const za = dot(sub(a, cam.eye), cam.forward);
  const zb = dot(sub(b, cam.eye), cam.forward);
  if (za <= NEAR && zb <= NEAR) return null;
  if (za > NEAR && zb > NEAR) {
    const pa = projectPoint(a, cam);
    const pb = projectPoint(b, cam);
    return pa && pb ? [pa, pb] : null;
  }
  // Clip at the near plane so a line leaving the view does not shoot across it.
  const t = (NEAR + 0.01 - za) / (zb - za);
  const cut = v3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
  const pa = za > NEAR ? projectPoint(a, cam) : projectPoint(cut, cam);
  const pb = zb > NEAR ? projectPoint(b, cam) : projectPoint(cut, cam);
  return pa && pb ? [pa, pb] : null;
}

function parseColor(color: string): [number, number, number] {
  const hex = color.replace('#', '').trim();
  if (hex.length === 3) {
    return [
      parseInt(hex[0] + hex[0], 16),
      parseInt(hex[1] + hex[1], 16),
      parseInt(hex[2] + hex[2], 16),
    ];
  }
  if (hex.length >= 6) {
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }
  return [139, 157, 255];
}

const SHADE_STEPS = 16;
function shadeCacheFor(color: string): string[] {
  const [r, g, b] = parseColor(color);
  const shades: string[] = [];
  for (let i = 0; i <= SHADE_STEPS; i += 1) {
    const t = 0.32 + (i / SHADE_STEPS) * 0.78;
    shades.push(
      `rgb(${Math.min(255, Math.round(r * t))}, ${Math.min(255, Math.round(g * t))}, ${Math.min(255, Math.round(b * t))})`,
    );
  }
  return shades;
}

export interface RenderOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  doc: FormDoc;
  tris: Tri[];
  camera: FormCamera;
  selectedIds: string[];
  /** 2D profile on the plate and the cursor point while sketching. */
  sketchCursor?: SketchPoint | null;
  /** Live preview of the circle or spline currently being drawn. */
  sketchPreview?: SketchPoint[] | null;
}

/** Screen point → sketch coordinates on a construction plane. */
export function planePointAt(
  camera: FormCamera,
  width: number,
  height: number,
  screenX: number,
  screenY: number,
  plane: SketchPlane = 'xy',
  offset = 0,
  frame?: FormPlaneFrame | null,
): SketchPoint | null {
  const cam = cameraBasis(camera, width, height);
  let rayOrigin = cam.eye;
  let dir = cam.forward;
  if (cam.ortho) {
    const dx = (screenX - cam.cx) / cam.scale;
    const dy = -(screenY - cam.cy) / cam.scale;
    rayOrigin = v3(
      cam.eye.x + cam.right.x * dx + cam.up.x * dy,
      cam.eye.y + cam.right.y * dx + cam.up.y * dy,
      cam.eye.z + cam.right.z * dx + cam.up.z * dy,
    );
  } else {
    const dx = (screenX - cam.cx) / cam.focal;
    const dy = -(screenY - cam.cy) / cam.focal;
    dir = v3(
      cam.forward.x + cam.right.x * dx + cam.up.x * dy,
      cam.forward.y + cam.right.y * dx + cam.up.y * dy,
      cam.forward.z + cam.right.z * dx + cam.up.z * dy,
    );
  }
  const basis = basisFor(plane, frame);
  const denominator = dot(dir, basis.n);
  if (Math.abs(denominator) < 1e-5) return null;
  const origin = pointOnPlane(plane, offset, { x: 0, y: 0 }, frame);
  const t = dot(sub(origin, rayOrigin), basis.n) / denominator;
  if (t <= 0) return null;
  const hit = v3(
    rayOrigin.x + dir.x * t,
    rayOrigin.y + dir.y * t,
    rayOrigin.z + dir.z * t,
  );
  const local = sub(hit, origin);
  return { x: dot(local, basis.u), y: dot(local, basis.v) };
}

function themeColors(canvas: HTMLCanvasElement) {
  const style = getComputedStyle(canvas);
  const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    dim: read('--dim', '#8a8f99'),
    line: read('--line-strong', 'rgba(255,255,255,0.16)'),
    accent: read('--accent', '#8B9DFF'),
    fg: read('--fg', '#e8e9ee'),
  };
}

/** Cura-style layer view: draws the sliced paths up to the chosen layer. */
export function drawSliceLayers(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  layers: SliceLayer[],
  index: number,
  camera: FormCamera,
) {
  if (!layers.length) return;
  const cam = cameraBasis(camera, width, height);
  const colors = themeColors(ctx.canvas as HTMLCanvasElement);
  const last = Math.min(Math.max(0, index), layers.length - 1);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i <= last; i += 1) {
    const layer = layers[i];
    const t = last > 0 ? i / last : 1;
    const current = i === last;
    const project = (point: [number, number]) =>
      projectPoint(v3(point[0], point[1], layer.z), cam);

    ctx.strokeStyle = current
      ? colors.accent
      : `hsl(${206 - Math.round(t * 18)} 80% ${58 - t * 10}%)`;
    ctx.lineWidth = current ? 1.3 : 0.65;
    ctx.globalAlpha = current ? 1 : 0.28 + t * 0.42;

    for (const loop of layer.loops) {
      ctx.beginPath();
      let drawing = false;
      for (const point of loop) {
        const p = project(point);
        if (!p) {
          drawing = false;
          continue;
        }
        if (drawing) ctx.lineTo(p.x, p.y);
        else ctx.moveTo(p.x, p.y);
        drawing = true;
      }
      if (drawing) ctx.closePath();
      ctx.stroke();
    }

    ctx.lineWidth = current ? 0.9 : 0.5;
    ctx.globalAlpha = current ? 0.9 : 0.18 + t * 0.3;
    for (const [a, b] of layer.infill) {
      const pa = project(a);
      const pb = project(b);
      if (!pa || !pb) continue;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }

    /* Supports get their own warm colour so they stand out from the part. */
    if (layer.supports?.length) {
      ctx.strokeStyle = current ? '#f2a33c' : 'rgba(242, 163, 60, 0.5)';
      ctx.lineWidth = current ? 0.9 : 0.5;
      ctx.globalAlpha = current ? 0.95 : 0.18 + t * 0.3;
      for (const [a, b] of layer.supports) {
        const pa = project(a);
        const pb = project(b);
        if (!pa || !pb) continue;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

export function renderScene({
  ctx,
  width,
  height,
  doc,
  tris,
  camera,
  selectedIds,
  sketchCursor,
  sketchPreview,
}: RenderOptions) {
  const colors = themeColors(ctx.canvas as HTMLCanvasElement);
  const cam = cameraBasis(camera, width, height);
  ctx.clearRect(0, 0, width, height);

  // Build plate and grid, drawn first so the model always sits on top. The
  // active construction plane brings its own grid, so the plate grid rests
  // while the sketch lives on XZ or YZ.
  if (
    doc.grid &&
    (doc.sketchPlane ?? 'xy') === 'xy' &&
    !doc.workFrame &&
    !doc.sketch?.frame
  ) {
    const half = plateHalf(doc);
    const step = Math.max(10, Math.ceil(half / 60 / 10) * 10);
    const majorStep = step * 5;
    ctx.lineWidth = 1;
    for (let offset = -half; offset <= half + 0.001; offset += step) {
      const major = Math.abs(offset % majorStep) < 0.001;
      ctx.strokeStyle = colors.dim;
      ctx.globalAlpha = offset === 0 ? 0.5 : major ? 0.26 : 0.12;
      const x = screenLine(v3(offset, -half, 0), v3(offset, half, 0), cam);
      if (x) {
        ctx.beginPath();
        ctx.moveTo(x[0].x, x[0].y);
        ctx.lineTo(x[1].x, x[1].y);
        ctx.stroke();
      }
      const y = screenLine(v3(-half, offset, 0), v3(half, offset, 0), cam);
      if (y) {
        ctx.beginPath();
        ctx.moveTo(y[0].x, y[0].y);
        ctx.lineTo(y[1].x, y[1].y);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 0.65;
    ctx.strokeStyle = colors.accent;
    const outline = [
      [v3(-half, -half, 0), v3(half, -half, 0)],
      [v3(half, -half, 0), v3(half, half, 0)],
      [v3(half, half, 0), v3(-half, half, 0)],
      [v3(-half, half, 0), v3(-half, -half, 0)],
    ];
    for (const [a, b] of outline) {
      const line = screenLine(a, b, cam);
      if (!line) continue;
      ctx.beginPath();
      ctx.moveTo(line[0].x, line[0].y);
      ctx.lineTo(line[1].x, line[1].y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  drawConstructionPlanes(ctx, doc, cam);

  // The 2D sketch sits on its construction plane; 3D actions turn it into a body.
  const sketch = doc.sketch?.points ?? [];
  const sketchPlane = doc.sketch?.plane ?? doc.sketchPlane ?? 'xy';
  const sketchOffset = doc.sketch?.offset ?? doc.sketchOffset ?? 0;
  const sketchFrame = doc.sketch?.frame ?? doc.workFrame ?? null;
  const onPlane = (point: SketchPoint) =>
    pointOnPlane(sketchPlane, sketchOffset, point, sketchFrame);
  // The wasm raster keeps a depth buffer: bodies and their edges are hidden
  // behind whatever stands in front of them.
  const drewBodies = drawScene({
    ctx,
    width,
    height,
    devicePixelRatio: window.devicePixelRatio || 1,
    camera: cam,
    tris,
    wireframe: Boolean(doc.wireframe),
    light: LIGHT,
  });
  if (!drewBodies) drawBodiesCanvas(ctx, tris, cam, doc);
  // Finished sketches are scene objects; outline them above the bodies so a
  // profile lying on the build plate stays readable.
  drawSketchObjects(ctx, cam, doc.objects, selectedIds, colors);
  // The sketch is a construction overlay: draw it after the bodies so a
  // profile on a face stays visible instead of being covered by that face.
  drawSketchOverlay(
    ctx,
    cam,
    colors,
    sketch,
    onPlane,
    sketchCursor,
    sketchPreview,
    doc.sketch?.controls ?? null,
  );

  // Join and cut bodies are not part of the result mesh; show them as ghosts
  // so the silhouette of a cut is still visible and readable.
  const bodyIds = new Set(
    doc.objects
      .filter((object) => !object.op || object.op === 'new' || !object.target)
      .map((object) => object.id),
  );
  for (const object of doc.objects) {
    if (object.op !== 'join' && object.op !== 'cut') continue;
    if (!object.target || !bodyIds.has(object.target)) continue;
    drawGhost(ctx, objectMesh(object), cam, object.color);
  }

  for (const object of doc.objects) {
    if (selectedIds.includes(object.id)) drawSelection(ctx, object, cam, colors.accent);
  }
}

/**
 * Canvas fallback while the wasm raster loads: sorted fills, then the edges.
 * Without a depth buffer an outline can show through a body in front of it.
 */
function drawBodiesCanvas(
  ctx: CanvasRenderingContext2D,
  tris: Tri[],
  cam: CameraBasis,
  doc: FormDoc,
) {
  type Face = { tri: Tri; depth: number; a: Projected; b: Projected; c: Projected };
  const faces: Face[] = [];
  for (const tri of tris) {
    const a = projectPoint(tri.a, cam);
    const b = projectPoint(tri.b, cam);
    const c = projectPoint(tri.c, cam);
    if (!a || !b || !c) continue;
    faces.push({ tri, depth: (a.z + b.z + c.z) / 3, a, b, c });
  }
  faces.sort((left, right) => right.depth - left.depth);

  const caches = new Map<string, string[]>();
  const shade = (color: string, value: number) => {
    let cache = caches.get(color);
    if (!cache) {
      cache = shadeCacheFor(color);
      caches.set(color, cache);
    }
    return cache[Math.max(0, Math.min(SHADE_STEPS, Math.round(value * SHADE_STEPS)))];
  };

  const view = norm(sub(cam.eye, cam.target));
  for (const face of faces) {
    const normal = face.tri.normal;
    // Two-sided lighting: interior winding should never turn a face black.
    const facing = dot(normal, view) > 0 ? normal : v3(-normal.x, -normal.y, -normal.z);
    const light = Math.max(0, dot(facing, LIGHT));
    const color = shade(face.tri.color, 0.34 + light * 0.66);
    ctx.beginPath();
    ctx.moveTo(face.a.x, face.a.y);
    ctx.lineTo(face.b.x, face.b.y);
    ctx.lineTo(face.c.x, face.c.y);
    ctx.closePath();
    if (doc.wireframe) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      ctx.fillStyle = color;
      ctx.fill();
    }
  }

  if (!doc.wireframe) drawEdges(ctx, tris, cam);
}

/** Turns a vector by the object rotation (X, then Y, then Z). */
function rotateByObject(object: FormObject, x0: number, y0: number, z0: number): Vec3 {
  let x = x0;
  let y = y0;
  let z = z0;
  const [ax, ay, az] = [object.rx, object.ry, object.rz].map(
    (degrees) => (degrees * Math.PI) / 180,
  );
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
  return v3(x, y, z);
}

/** World position of one local sketch point, including object rotation. */
export function sketchWorldPoint(object: FormObject, point: SketchPoint): Vec3 {
  const basis = basisFor(object.plane, object.frame);
  const local = rotateByObject(
    object,
    basis.u.x * point.x + basis.v.x * point.y,
    basis.u.y * point.x + basis.v.y * point.y,
    basis.u.z * point.x + basis.v.z * point.y,
  );
  return v3(local.x + object.x, local.y + object.y, local.z + object.z);
}

/** Local profile point of a scene sketch under a pointer position. */
export function sketchLocalPointAt(
  object: FormObject,
  camera: FormCamera,
  width: number,
  height: number,
  x: number,
  y: number,
): SketchPoint | null {
  const cam = cameraBasis(camera, width, height);
  let origin = cam.eye;
  let dir = cam.forward;
  if (cam.ortho) {
    const dx = (x - cam.cx) / cam.scale;
    const dy = -(y - cam.cy) / cam.scale;
    origin = v3(
      cam.eye.x + cam.right.x * dx + cam.up.x * dy,
      cam.eye.y + cam.right.y * dx + cam.up.y * dy,
      cam.eye.z + cam.right.z * dx + cam.up.z * dy,
    );
  } else {
    const dx = (x - cam.cx) / cam.focal;
    const dy = -(y - cam.cy) / cam.focal;
    dir = v3(
      cam.forward.x + cam.right.x * dx + cam.up.x * dy,
      cam.forward.y + cam.right.y * dx + cam.up.y * dy,
      cam.forward.z + cam.right.z * dx + cam.up.z * dy,
    );
  }
  const basis = basisFor(object.plane, object.frame);
  /* The object rotation also tilts the plane its sketch lies on. */
  const normal = rotateByObject(object, basis.n.x, basis.n.y, basis.n.z);
  const denominator = dot(dir, normal);
  if (Math.abs(denominator) < 1e-5) return null;
  const anchor = v3(object.x, object.y, object.z);
  const t = dot(sub(anchor, origin), normal) / denominator;
  if (t <= 0) return null;
  const hit = v3(origin.x + dir.x * t, origin.y + dir.y * t, origin.z + dir.z * t);
  /* Undo the object rotation, then read the point on the plane basis. */
  let lx = hit.x - object.x;
  let ly = hit.y - object.y;
  let lz = hit.z - object.z;
  const [ax, ay, az] = [object.rx, object.ry, object.rz].map(
    (degrees) => (-degrees * Math.PI) / 180,
  );
  if (az) {
    const c = Math.cos(az);
    const s = Math.sin(az);
    const nx = lx * c - ly * s;
    ly = lx * s + ly * c;
    lx = nx;
  }
  if (ay) {
    const c = Math.cos(ay);
    const s = Math.sin(ay);
    const nx = lx * c + lz * s;
    lz = -lx * s + lz * c;
    lx = nx;
  }
  if (ax) {
    const c = Math.cos(ax);
    const s = Math.sin(ax);
    const ny = ly * c - lz * s;
    lz = ly * s + lz * c;
    ly = ny;
  }
  const local = v3(lx, ly, lz);
  return { x: dot(local, basis.u), y: dot(local, basis.v) };
}

function drawSketchObjects(
  ctx: CanvasRenderingContext2D,
  cam: CameraBasis,
  objects: FormObject[],
  selectedIds: string[],
  colors: { accent: string },
) {
  for (const object of objects) {
    if (object.kind !== 'sketch' || !object.profile || object.profile.length < 1) continue;
    const at = (point: SketchPoint) => sketchWorldPoint(object, point);
    const active = selectedIds.includes(object.id);
    ctx.save();
    ctx.strokeStyle = active ? colors.accent : object.color;
    ctx.lineWidth = active ? 2 : 1.4;
    /* A sketch with one point is a point in the scene: draw it as a dot. */
    if (object.profile.length === 1) {
      const only = projectPoint(at(object.profile[0]), cam);
      if (only) {
        ctx.fillStyle = active ? colors.accent : object.color;
        ctx.beginPath();
        ctx.arc(only.x, only.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      continue;
    }
    ctx.beginPath();
    object.profile.forEach((point, index) => {
      const projected = projectPoint(at(point), cam);
      if (!projected) return;
      if (index === 0) ctx.moveTo(projected.x, projected.y);
      else ctx.lineTo(projected.x, projected.y);
    });
    if (object.closed) ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
}

/** Pick a finished sketch by its corners, lines or filled shape. */
export function pickSketchObject(
  objects: FormObject[],
  camera: FormCamera,
  width: number,
  height: number,
  x: number,
  y: number,
): string | null {
  const cam = cameraBasis(camera, width, height);
  const distanceToSegment = (
    point: { x: number; y: number },
    a: { x: number; y: number },
    b: { x: number; y: number },
  ) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    const t = length
      ? Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length))
      : 0;
    return Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t));
  };
  const inside = (points: { x: number; y: number }[], px: number, py: number) => {
    let hit = false;
    for (let index = 0, previous = points.length - 1; index < points.length; previous = index++) {
      const a = points[index];
      const b = points[previous];
      if (
        a.y > py !== b.y > py &&
        px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y || 1e-9) + a.x
      ) {
        hit = !hit;
      }
    }
    return hit;
  };
  let best: { id: string; priority: number; distance: number; order: number } | null = null;
  objects.forEach((object, order) => {
    if (object.kind !== 'sketch' || !object.profile || object.profile.length < 1) return;
    const projected = object.profile.map((point) =>
      projectPoint(sketchWorldPoint(object, point), cam),
    );
    const push = (id: string, priority: number, distance: number) => {
      if (distance > (priority === 0 ? 9 : 6)) return;
      if (
        !best ||
        priority < best.priority ||
        (priority === best.priority && distance < best.distance) ||
        (priority === best.priority && distance === best.distance && order > best.order)
      ) {
        best = { id, priority, distance, order };
      }
    };
    projected.forEach((point) => {
      if (!point) return;
      push(object.id, 0, Math.hypot(x - point.x, y - point.y));
    });
    const segmentCount = object.closed ? projected.length : projected.length - 1;
    for (let index = 0; index < segmentCount; index += 1) {
      const a = projected[index];
      const b = projected[(index + 1) % projected.length];
      if (a && b) push(object.id, 1, distanceToSegment({ x, y }, a, b));
    }
    if (object.closed && projected[0] && projected.length > 2) {
      const ring = projected.filter((point): point is Projected => Boolean(point));
      if (ring.length === projected.length && inside(ring, x, y)) push(object.id, 2, 0);
    }
  });
  return (best as { id: string } | null)?.id ?? null;
}

function drawSketchOverlay(
  ctx: CanvasRenderingContext2D,
  cam: CameraBasis,
  colors: { accent: string },
  sketch: SketchPoint[],
  onPlane: (point: SketchPoint) => Vec3,
  sketchCursor?: SketchPoint | null,
  sketchPreview?: SketchPoint[] | null,
  /** Points drawn as nodes; a spline has far more samples than clicks. */
  nodes?: SketchPoint[] | null,
) {
  if (sketch.length) {
    ctx.save();
    ctx.strokeStyle = colors.accent;
    ctx.fillStyle = colors.accent;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    let started = false;
    for (const point of sketch) {
      const p = projectPoint(onPlane(point), cam);
      if (!p) continue;
      if (!started) {
        ctx.moveTo(p.x, p.y);
        started = true;
      } else ctx.lineTo(p.x, p.y);
    }
    if (started) ctx.stroke();
    if (sketch.length >= 3) {
      const first = projectPoint(onPlane(sketch[0]), cam);
      const last = projectPoint(onPlane(sketch[sketch.length - 1]), cam);
      if (first && last) {
        ctx.globalAlpha = 0.45;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(first.x, first.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }
    }
    for (const point of nodes && nodes.length ? nodes : sketch) {
      const p = projectPoint(onPlane(point), cam);
      if (!p) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    if (sketchCursor && sketch.length) {
      const last = projectPoint(onPlane(sketch[sketch.length - 1]), cam);
      const cursor = projectPoint(onPlane(sketchCursor), cam);
      if (last && cursor) {
        ctx.globalAlpha = 0.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(cursor.x, cursor.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
  }

  if (sketchPreview && sketchPreview.length > 1) {
    ctx.save();
    ctx.strokeStyle = colors.accent;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    let started = false;
    for (const point of sketchPreview) {
      const p = projectPoint(onPlane(point), cam);
      if (!p) continue;
      if (!started) {
        ctx.moveTo(p.x, p.y);
        started = true;
      } else ctx.lineTo(p.x, p.y);
    }
    if (started) ctx.stroke();
    ctx.restore();
  }
}

interface EdgeRecord {
  a: Vec3;
  b: Vec3;
  normalA: Vec3;
  normalB: Vec3 | null;
  /** Vertex of the second triangle that is not on this edge. */
  oppositeB: Vec3 | null;
  owner: Tri;
}

interface CoverageGroup {
  axis: 0 | 1 | 2;
  cell: number;
  minX: number;
  minY: number;
  triangles: Tri[];
  cells: Map<string, Tri[]>;
}

const canonicalNormal = (normal: Vec3): Vec3 => {
  const x = normal.x;
  const y = normal.y;
  const z = normal.z;
  const flip =
    x < -1e-6 ||
    (Math.abs(x) <= 1e-6 &&
      (y < -1e-6 || (Math.abs(y) <= 1e-6 && z < 0)));
  return flip ? v3(-x, -y, -z) : normal;
};

const normalKey = (normal: Vec3) => {
  const n = canonicalNormal(normal);
  return `${Math.round(n.x * 1000)},${Math.round(n.y * 1000)},${Math.round(n.z * 1000)}`;
};

const projected2d = (point: Vec3, axis: 0 | 1 | 2): [number, number] =>
  axis === 0
    ? [point.y, point.z]
    : axis === 1
      ? [point.x, point.z]
      : [point.x, point.y];

const cross2d = (a: [number, number], b: [number, number], c: [number, number]) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

const pointInProjectedTriangle = (
  point: [number, number],
  a: Tri,
  axis: 0 | 1 | 2,
) => {
  const pa = projected2d(a.a, axis);
  const pb = projected2d(a.b, axis);
  const pc = projected2d(a.c, axis);
  const area = cross2d(pa, pb, pc);
  if (Math.abs(area) < 1e-9) return false;
  const d1 = cross2d(pa, pb, point);
  const d2 = cross2d(pb, pc, point);
  const d3 = cross2d(pc, pa, point);
  const eps = Math.abs(area) * 1e-6;
  const positive = d1 >= -eps && d2 >= -eps && d3 >= -eps;
  const negative = d1 <= eps && d2 <= eps && d3 <= eps;
  return positive || negative;
};

/**
 * Boundary edges from clipped/boolean meshes often sit under a coplanar
 * triangle on the other side of a T-junction. Those must not be drawn as
 * outlines, or every split turns into a dense wireframe hatch.
 */
function buildCoverageIndex(group: Tri[], needed: Set<string>) {
  const index = new Map<string, CoverageGroup>();
  for (const tri of group) {
    const key = normalKey(tri.normal);
    if (!needed.has(key)) continue;
    let entry = index.get(key);
    if (!entry) {
      const n = canonicalNormal(tri.normal);
      const ax = Math.abs(n.x);
      const ay = Math.abs(n.y);
      const az = Math.abs(n.z);
      entry = {
        axis: ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2,
        cell: 1,
        minX: Infinity,
        minY: Infinity,
        triangles: [],
        cells: new Map(),
      };
      index.set(key, entry);
    }
    entry.triangles.push(tri);
  }

  for (const entry of index.values()) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const tri of entry.triangles) {
      for (const vertex of [tri.a, tri.b, tri.c]) {
        const [x, y] = projected2d(vertex, entry.axis);
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
    entry.minX = minX;
    entry.minY = minY;
    entry.cell = Math.max(0.5, Math.max(maxX - minX, maxY - minY) / 48);
    for (const tri of entry.triangles) {
      const points = [tri.a, tri.b, tri.c].map((vertex) =>
        projected2d(vertex, entry.axis),
      );
      const xs = points.map((point) => point[0]);
      const ys = points.map((point) => point[1]);
      const x0 = Math.floor((Math.min(...xs) - minX) / entry.cell);
      const x1 = Math.floor((Math.max(...xs) - minX) / entry.cell);
      const y0 = Math.floor((Math.min(...ys) - minY) / entry.cell);
      const y1 = Math.floor((Math.max(...ys) - minY) / entry.cell);
      for (let x = x0; x <= x1; x += 1) {
        for (let y = y0; y <= y1; y += 1) {
          const key = `${x},${y}`;
          const bucket = entry.cells.get(key);
          if (bucket) bucket.push(tri);
          else entry.cells.set(key, [tri]);
        }
      }
    }
  }
  return index;
}

function isCoveredBoundary(
  edge: EdgeRecord,
  index: Map<string, CoverageGroup>,
) {
  const entry = index.get(normalKey(edge.normalA));
  if (!entry) return false;
  const mid = v3(
    (edge.a.x + edge.b.x) / 2,
    (edge.a.y + edge.b.y) / 2,
    (edge.a.z + edge.b.z) / 2,
  );
  const point = projected2d(mid, entry.axis);
  const key = `${Math.floor((point[0] - entry.minX) / entry.cell)},${Math.floor(
    (point[1] - entry.minY) / entry.cell,
  )}`;
  const candidates = entry.cells.get(key);
  if (!candidates) return false;
  const normal = canonicalNormal(edge.normalA);
  const tolerance = 1e-3 * Math.max(1, Math.hypot(edge.a.x, edge.a.y, edge.a.z));
  for (const candidate of candidates) {
    if (candidate === edge.owner) continue;
    if (Math.abs(dot(normal, sub(candidate.a, edge.a))) > tolerance) continue;
    if (pointInProjectedTriangle(point, candidate, entry.axis)) return true;
  }
  return false;
}

/** Crease and silhouette lines make the shape readable on any face colour. */
function drawEdges(ctx: CanvasRenderingContext2D, tris: Tri[], cam: CameraBasis) {
  const groups = new Map<string, Tri[]>();
  for (const tri of tris) {
    const group = groups.get(tri.objectId);
    if (group) group.push(tri);
    else groups.set(tri.objectId, [tri]);
  }

  ctx.save();
  ctx.lineWidth = 1;
  ctx.lineJoin = 'round';
  const keyOf = (p: Vec3) =>
    `${Math.round(p.x * 100)},${Math.round(p.y * 100)},${Math.round(p.z * 100)}`;

  for (const group of groups.values()) {
    const points = new Map<string, Vec3>();
    const edges = new Map<string, EdgeRecord>();
    for (const tri of group) {
      const keys = [keyOf(tri.a), keyOf(tri.b), keyOf(tri.c)];
      points.set(keys[0], tri.a);
      points.set(keys[1], tri.b);
      points.set(keys[2], tri.c);
      const normal = tri.normal;
      for (let i = 0; i < 3; i += 1) {
        const k1 = keys[i];
        const k2 = keys[(i + 1) % 3];
        const edgeKey = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
        const edge = edges.get(edgeKey);
        if (!edge) {
          edges.set(edgeKey, {
            a: points.get(k1)!,
            b: points.get(k2)!,
            normalA: normal,
            normalB: null,
            oppositeB: null,
            owner: tri,
          });
        } else if (!edge.normalB) {
          edge.normalB = normal;
          edge.oppositeB = points.get(keys[(i + 2) % 3])!;
        }
      }
    }

    const sample = group[0]?.color ?? '#8B9DFF';
    const [r, g, b] = parseColor(sample);
    ctx.strokeStyle = `rgba(${Math.round(r * 0.18)}, ${Math.round(g * 0.18)}, ${Math.round(b * 0.22)}, 0.85)`;

    const boundaryNormals = new Set<string>();
    for (const edge of edges.values()) {
      if (!edge.normalB) boundaryNormals.add(normalKey(edge.normalA));
    }
    const coverage = boundaryNormals.size
      ? buildCoverageIndex(group, boundaryNormals)
      : null;

    ctx.beginPath();
    let drawn = false;
    for (const edge of edges.values()) {
      const boundary = !edge.normalB;
      const frontA = dot(edge.normalA, cam.forward) < 0;
      const frontB = edge.normalB ? dot(edge.normalB, cam.forward) < 0 : frontA;
      // Hide the edges that only belong to faces turned away from the camera.
      if (!frontA && !frontB) continue;
      if (boundary && coverage && isCoveredBoundary(edge, coverage)) continue;

      /* Boolean/clipped meshes sometimes contain coplanar neighbours with
         opposite winding. Treat those as one surface instead of letting every
         triangulation edge flicker as a fold or silhouette. */
      const normalDot = edge.normalB
        ? dot(edge.normalA, edge.normalB)
        : 1;
      const planeError =
        edge.normalB && edge.oppositeB
          ? Math.abs(dot(edge.normalA, sub(edge.oppositeB, edge.a)))
          : Infinity;
      const coplanar =
        !!edge.normalB &&
        Math.abs(normalDot) > 0.9995 &&
        planeError < 1e-3 * Math.max(1, Math.hypot(edge.a.x, edge.a.y, edge.a.z));
      const silhouette = !coplanar && frontA !== frontB;
      // Align normals first: a flipped winding is not a sharp crease.
      const crease =
        !!edge.normalB &&
        !coplanar &&
        dot(edge.normalA, normalDot < 0 ? v3(-edge.normalB.x, -edge.normalB.y, -edge.normalB.z) : edge.normalB) <
          0.88;
      if (!boundary && !silhouette && !crease) continue;
      const line = screenLine(edge.a, edge.b, cam);
      if (!line) continue;
      // Sub-pixel fragments only add noise to silhouettes on dense meshes.
      if (Math.hypot(line[1].x - line[0].x, line[1].y - line[0].y) < 0.6) continue;
      ctx.moveTo(line[0].x, line[0].y);
      ctx.lineTo(line[1].x, line[1].y);
      drawn = true;
    }
    if (drawn) ctx.stroke();
  }
  ctx.restore();
}

function drawConstructionPlanes(
  ctx: CanvasRenderingContext2D,
  doc: FormDoc,
  cam: CameraBasis,
) {
  const half = plateHalf(doc);
  const step = Math.max(10, Math.ceil(half / 60 / 10) * 10);
  // Only the construction plane the sketch is drawn on is shown; the other
  // two would only add clutter around the model.
  const plane: SketchPlane = doc.sketchPlane ?? 'xy';
  const frame = doc.workFrame ?? doc.sketch?.frame ?? null;
  ctx.save();
  {
    const offset = doc.sketch?.offset ?? doc.sketchOffset ?? 0;
    const corners = [
      pointOnPlane(plane, offset, { x: -half, y: -half }, frame),
      pointOnPlane(plane, offset, { x: half, y: -half }, frame),
      pointOnPlane(plane, offset, { x: half, y: half }, frame),
      pointOnPlane(plane, offset, { x: -half, y: half }, frame),
    ].map((point) => projectLoose(point, cam));

    ctx.fillStyle = PLANE_STYLE[plane];
    ctx.globalAlpha = 0.16;
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < corners.length; i += 1) ctx.lineTo(corners[i].x, corners[i].y);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = PLANE_STYLE[plane];
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.42;
    for (let grid = -half; grid <= half + 0.001; grid += step) {
      const lines: [Vec3, Vec3][] = [
        [
          pointOnPlane(plane, offset, { x: grid, y: -half }, frame),
          pointOnPlane(plane, offset, { x: grid, y: half }, frame),
        ],
        [
          pointOnPlane(plane, offset, { x: -half, y: grid }, frame),
          pointOnPlane(plane, offset, { x: half, y: grid }, frame),
        ],
      ];
      for (const [a, b] of lines) {
        const line = screenLine(a, b, cam);
        if (!line) continue;
        ctx.beginPath();
        ctx.moveTo(line[0].x, line[0].y);
        ctx.lineTo(line[1].x, line[1].y);
        ctx.stroke();
      }
    }
    // The frame of the active sketch plane is easier to grab visually.
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < corners.length; i += 1) ctx.lineTo(corners[i].x, corners[i].y);
    ctx.closePath();
    ctx.stroke();
  }

  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 1.5;
  for (const axis of AXES) {
    const from = v3(
      axis.axis === 'x' ? -half : 0,
      axis.axis === 'y' ? -half : 0,
      axis.axis === 'z' ? -half : 0,
    );
    const to = v3(
      axis.axis === 'x' ? half : 0,
      axis.axis === 'y' ? half : 0,
      axis.axis === 'z' ? half : 0,
    );
    const line = screenLine(from, to, cam);
    if (!line) continue;
    ctx.strokeStyle = axis.color;
    ctx.beginPath();
    ctx.moveTo(line[0].x, line[0].y);
    ctx.lineTo(line[1].x, line[1].y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGhost(ctx: CanvasRenderingContext2D, tris: Tri[], cam: CameraBasis, color: string) {
  if (!tris.length) return;
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = color;
  for (const tri of tris) {
    const a = projectPoint(tri.a, cam);
    const b = projectPoint(tri.b, cam);
    const c = projectPoint(tri.c, cam);
    if (!a || !b || !c) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.8;
  ctx.setLineDash([4, 3]);
  for (const tri of tris) {
    const a = projectPoint(tri.a, cam);
    const b = projectPoint(tri.b, cam);
    const c = projectPoint(tri.c, cam);
    if (!a || !b || !c) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

function drawSelection(
  ctx: CanvasRenderingContext2D,
  object: FormObject,
  cam: CameraBasis,
  accent: string,
) {
  const points = objectCorners(object);
  // Corner order: x0y0, x0y1, x1y0, x1y1 per z level, bottom then top.
  const edges = [
    [0, 2],
    [2, 6],
    [6, 4],
    [4, 0],
    [1, 3],
    [3, 7],
    [7, 5],
    [5, 1],
    [0, 1],
    [2, 3],
    [6, 7],
    [4, 5],
  ];
  ctx.save();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.4;
  ctx.setLineDash([5, 3]);
  for (const [i, j] of edges) {
    const line = screenLine(points[i], points[j], cam);
    if (!line) continue;
    ctx.beginPath();
    ctx.moveTo(line[0].x, line[0].y);
    ctx.lineTo(line[1].x, line[1].y);
    ctx.stroke();
  }
  ctx.restore();
}

/** Topmost object whose projected outline contains the screen point. */
export function pickObject(
  tris: Tri[],
  camera: FormCamera,
  width: number,
  height: number,
  x: number,
  y: number,
): string | null {
  const cam = cameraBasis(camera, width, height);
  const rects = new Map<string, { minX: number; minY: number; maxX: number; maxY: number }>();
  for (const tri of tris) {
    for (const point of [tri.a, tri.b, tri.c]) {
      const p = projectPoint(point, cam);
      if (!p) continue;
      const rect = rects.get(tri.objectId);
      if (!rect) {
        rects.set(tri.objectId, { minX: p.x, maxX: p.x, minY: p.y, maxY: p.y });
      } else {
        rect.minX = Math.min(rect.minX, p.x);
        rect.maxX = Math.max(rect.maxX, p.x);
        rect.minY = Math.min(rect.minY, p.y);
        rect.maxY = Math.max(rect.maxY, p.y);
      }
    }
  }
  let best: { id: string; area: number } | null = null;
  for (const [id, rect] of rects) {
    if (x < rect.minX || x > rect.maxX || y < rect.minY || y > rect.maxY) continue;
    const area = (rect.maxX - rect.minX) * (rect.maxY - rect.minY);
    if (!best || area < best.area) best = { id, area };
  }
  return best?.id ?? null;
}

/** Topmost triangle under the pointer, used to sketch on a face. */
export function pickFace(
  tris: Tri[],
  camera: FormCamera,
  width: number,
  height: number,
  x: number,
  y: number,
): { tri: Tri; point: Vec3 } | null {
  const cam = cameraBasis(camera, width, height);
  let rayOrigin = cam.eye;
  let direction = cam.forward;
  if (cam.ortho) {
    const dx = (x - cam.cx) / cam.scale;
    const dy = -(y - cam.cy) / cam.scale;
    rayOrigin = v3(
      cam.eye.x + cam.right.x * dx + cam.up.x * dy,
      cam.eye.y + cam.right.y * dx + cam.up.y * dy,
      cam.eye.z + cam.right.z * dx + cam.up.z * dy,
    );
  } else {
    const dx = (x - cam.cx) / cam.focal;
    const dy = -(y - cam.cy) / cam.focal;
    direction = norm(
      v3(
        cam.forward.x + cam.right.x * dx + cam.up.x * dy,
        cam.forward.y + cam.right.y * dx + cam.up.y * dy,
        cam.forward.z + cam.right.z * dx + cam.up.z * dy,
      ),
    );
  }
  const sign = (px: number, py: number, ax: number, ay: number, bx: number, by: number) =>
    (px - bx) * (ay - by) - (ax - bx) * (py - by);
  let best: { tri: Tri; depth: number; point: Vec3 } | null = null;
  for (const tri of tris) {
    const a = projectPoint(tri.a, cam);
    const b = projectPoint(tri.b, cam);
    const c = projectPoint(tri.c, cam);
    if (!a || !b || !c) continue;
    const d1 = sign(x, y, a.x, a.y, b.x, b.y);
    const d2 = sign(x, y, b.x, b.y, c.x, c.y);
    const d3 = sign(x, y, c.x, c.y, a.x, a.y);
    const hasNegative = d1 < 0 || d2 < 0 || d3 < 0;
    const hasPositive = d1 > 0 || d2 > 0 || d3 > 0;
    if (hasNegative && hasPositive) continue;
    const depth = (a.z + b.z + c.z) / 3;
    if (best && depth >= best.depth) continue;
    let point = tri.a;
    const denominator = dot(direction, tri.normal);
    if (Math.abs(denominator) > 1e-6) {
      const t = dot(sub(tri.a, rayOrigin), tri.normal) / denominator;
      if (t > 0) {
        point = v3(
          rayOrigin.x + direction.x * t,
          rayOrigin.y + direction.y * t,
          rayOrigin.z + direction.z * t,
        );
      }
    }
    best = { tri, depth, point };
  }
  return best ? { tri: best.tri, point: best.point } : null;
}

/** Place the camera on a target so the bounds fill most of the viewport. */
export function frameCamera(
  camera: FormCamera,
  bounds: Bounds | null,
  width: number,
  height: number,
): FormCamera {
  if (!bounds) return camera;
  const diag = Math.max(10, Math.hypot(bounds.size.x, bounds.size.y, bounds.size.z));
  const aspect = width > 0 && height > 0 ? Math.max(0.7, width / height) : 1;
  return {
    ...camera,
    tx: bounds.center.x,
    ty: bounds.center.y,
    tz: bounds.center.z,
    distance: Math.max(45, (diag / Math.tan(FOV / 2) / aspect) * 1.35),
  };
}

export const formSceneBounds = sceneBounds;
export const PLATE_SIZE = PLATE;
