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

const NEAR = 0.6;
const FOV = (42 * Math.PI) / 180;
const LIGHT = { x: -0.38, y: -0.48, z: 0.79 };
const PLATE = 220;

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
  right: Vec3;
  up: Vec3;
  forward: Vec3;
  focal: number;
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
  const right = norm(cross(forward, v3(0, 0, 1)));
  const up = cross(right, forward);
  return {
    eye,
    right,
    up,
    forward,
    focal: height / 2 / Math.tan(FOV / 2),
    cx: width / 2,
    cy: height / 2,
  };
}

export function projectPoint(p: Vec3, cam: CameraBasis): Projected | null {
  const d = sub(p, cam.eye);
  const z = dot(d, cam.forward);
  if (z <= NEAR) return null;
  return {
    x: cam.cx + (dot(d, cam.right) / z) * cam.focal,
    y: cam.cy - (dot(d, cam.up) / z) * cam.focal,
    z,
  };
}

/** Screen position of a world point even when it sits behind the camera. */
export function projectLoose(p: Vec3, cam: CameraBasis): Projected {
  const d = sub(p, cam.eye);
  const z = Math.max(dot(d, cam.forward), 0.05);
  return {
    x: cam.cx + (dot(d, cam.right) / z) * cam.focal,
    y: cam.cy - (dot(d, cam.up) / z) * cam.focal,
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
  const dx = (screenX - cam.cx) / cam.focal;
  const dy = -(screenY - cam.cy) / cam.focal;
  const dir = v3(
    cam.forward.x + cam.right.x * dx + cam.up.x * dy,
    cam.forward.y + cam.right.y * dx + cam.up.y * dy,
    cam.forward.z + cam.right.z * dx + cam.up.z * dy,
  );
  const basis = basisFor(plane, frame);
  const denominator = dot(dir, basis.n);
  if (Math.abs(denominator) < 1e-5) return null;
  const origin = pointOnPlane(plane, offset, { x: 0, y: 0 }, frame);
  const t = dot(sub(origin, cam.eye), basis.n) / denominator;
  if (t <= 0) return null;
  const hit = v3(cam.eye.x + dir.x * t, cam.eye.y + dir.y * t, cam.eye.z + dir.z * t);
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
    const step = 10;
    const half = PLATE / 2;
    ctx.lineWidth = 1;
    for (let offset = -half; offset <= half + 0.001; offset += step) {
      const major = Math.abs(offset % 50) < 0.001;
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

  const view = norm(sub(cam.eye, v3(camera.tx, camera.ty, camera.tz)));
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
  // The sketch is a construction overlay: draw it after the bodies so a
  // profile on a face stays visible instead of being covered by that face.
  drawSketchOverlay(ctx, cam, colors, sketch, onPlane, sketchCursor, sketchPreview);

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

function drawSketchOverlay(
  ctx: CanvasRenderingContext2D,
  cam: CameraBasis,
  colors: { accent: string },
  sketch: SketchPoint[],
  onPlane: (point: SketchPoint) => Vec3,
  sketchCursor?: SketchPoint | null,
  sketchPreview?: SketchPoint[] | null,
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
    for (const point of sketch) {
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
    const edges = new Map<
      string,
      { a: Vec3; b: Vec3; normalA: Vec3; normalB: Vec3 | null }
    >();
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
          edges.set(edgeKey, { a: points.get(k1)!, b: points.get(k2)!, normalA: normal, normalB: null });
        } else if (!edge.normalB) {
          edge.normalB = normal;
        }
      }
    }

    const sample = group[0]?.color ?? '#8B9DFF';
    const [r, g, b] = parseColor(sample);
    ctx.strokeStyle = `rgba(${Math.round(r * 0.18)}, ${Math.round(g * 0.18)}, ${Math.round(b * 0.22)}, 0.85)`;

    ctx.beginPath();
    let drawn = false;
    for (const edge of edges.values()) {
      const boundary = !edge.normalB;
      const frontA = dot(edge.normalA, cam.forward) < 0;
      const frontB = edge.normalB ? dot(edge.normalB, cam.forward) < 0 : frontA;
      // Hide the edges that only belong to faces turned away from the camera.
      if (!frontA && !frontB) continue;
      const silhouette = frontA !== frontB;
      const crease =
        !!edge.normalB && dot(edge.normalA, edge.normalB) < 0.88;
      if (!boundary && !silhouette && !crease) continue;
      const line = screenLine(edge.a, edge.b, cam);
      if (!line) continue;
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
  const half = PLATE / 2;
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
    for (let step = -half; step <= half + 0.001; step += 10) {
      const lines: [Vec3, Vec3][] = [
        [
          pointOnPlane(plane, offset, { x: step, y: -half }, frame),
          pointOnPlane(plane, offset, { x: step, y: half }, frame),
        ],
        [
          pointOnPlane(plane, offset, { x: -half, y: step }, frame),
          pointOnPlane(plane, offset, { x: half, y: step }, frame),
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
  const dx = (x - cam.cx) / cam.focal;
  const dy = -(y - cam.cy) / cam.focal;
  const direction = norm(
    v3(
      cam.forward.x + cam.right.x * dx + cam.up.x * dy,
      cam.forward.y + cam.right.y * dx + cam.up.y * dy,
      cam.forward.z + cam.right.z * dx + cam.up.z * dy,
    ),
  );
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
      const t = dot(sub(tri.a, cam.eye), tri.normal) / denominator;
      if (t > 0) {
        point = v3(
          cam.eye.x + direction.x * t,
          cam.eye.y + direction.y * t,
          cam.eye.z + direction.z * t,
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
