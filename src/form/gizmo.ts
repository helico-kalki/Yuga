import { cameraBasis, projectPoint, type CameraBasis } from './render';
import { objectBounds, type Vec3 } from './geometry';
import type { FormCamera, FormObject } from './types';

/**
 * In-canvas transform handles: three coloured axes for moving and scaling and
 * three arcs for rotating. Everything is projected from the orbit camera, so a
 * handle always sits on the axis it edits.
 */

export type GizmoMode = 'move' | 'rotate' | 'scale';
export type GizmoAxis = 'x' | 'y' | 'z';

const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });

export const AXIS_COLORS: Record<GizmoAxis, string> = {
  x: '#E4685F',
  y: '#63C98B',
  z: '#5C8DF5',
};

const AXIS_VECTORS: Record<GizmoAxis, Vec3> = {
  x: v3(1, 0, 0),
  y: v3(0, 1, 0),
  z: v3(0, 0, 1),
};

const AXES: GizmoAxis[] = ['x', 'y', 'z'];

export function gizmoCenter(object: FormObject): Vec3 {
  return objectBounds(object).center;
}

export function gizmoCenterScreen(
  camera: FormCamera,
  width: number,
  height: number,
  object: FormObject,
): { x: number; y: number } | null {
  const screen = projectPoint(gizmoCenter(object), cameraBasis(camera, width, height));
  return screen ? { x: screen.x, y: screen.y } : null;
}

export function gizmoLength(camera: FormCamera) {
  return Math.max(6, Math.min(120, camera.distance * 0.16));
}

interface ScreenPoint {
  x: number;
  y: number;
}

function axisScreen(
  cam: CameraBasis,
  center: Vec3,
  axis: GizmoAxis,
  length: number,
): { from: ScreenPoint; to: ScreenPoint } | null {
  const vector = AXIS_VECTORS[axis];
  const from = projectPoint(center, cam);
  const to = projectPoint(
    v3(center.x + vector.x * length, center.y + vector.y * length, center.z + vector.z * length),
    cam,
  );
  if (!from || !to) return null;
  return { from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y } };
}

function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared
    ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared))
    : 0;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

export function drawGizmo(
  ctx: CanvasRenderingContext2D,
  camera: FormCamera,
  width: number,
  height: number,
  object: FormObject,
  mode: GizmoMode,
  active: GizmoAxis | null,
) {
  const cam = cameraBasis(camera, width, height);
  const center = gizmoCenter(object);
  const length = gizmoLength(camera);
  const projectedCenter = projectPoint(center, cam);
  if (!projectedCenter) return;

  ctx.save();
  ctx.lineCap = 'round';
  for (const axis of AXES) {
    const color = AXIS_COLORS[axis];
    const emphasized = active === axis;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.globalAlpha = active && !emphasized ? 0.35 : 1;
    ctx.lineWidth = emphasized ? 3.2 : 2;

    if (mode === 'rotate') {
      const basis =
        axis === 'x'
          ? { a: v3(0, 1, 0), b: v3(0, 0, 1) }
          : axis === 'y'
            ? { a: v3(1, 0, 0), b: v3(0, 0, 1) }
            : { a: v3(1, 0, 0), b: v3(0, 1, 0) };
      const samples = 64;
      let started = false;
      ctx.beginPath();
      for (let step = 0; step <= samples; step += 1) {
        const angle = (step / samples) * Math.PI * 2;
        const point = v3(
          center.x + (basis.a.x * Math.cos(angle) + basis.b.x * Math.sin(angle)) * length * 0.8,
          center.y + (basis.a.y * Math.cos(angle) + basis.b.y * Math.sin(angle)) * length * 0.8,
          center.z + (basis.a.z * Math.cos(angle) + basis.b.z * Math.sin(angle)) * length * 0.8,
        );
        const screen = projectPoint(point, cam);
        if (!screen) {
          started = false;
          continue;
        }
        if (!started) {
          ctx.moveTo(screen.x, screen.y);
          started = true;
        } else ctx.lineTo(screen.x, screen.y);
      }
      ctx.stroke();
      continue;
    }

    const line = axisScreen(cam, center, axis, length);
    if (!line) continue;
    ctx.beginPath();
    ctx.moveTo(line.from.x, line.from.y);
    ctx.lineTo(line.to.x, line.to.y);
    ctx.stroke();

    const dx = line.to.x - line.from.x;
    const dy = line.to.y - line.from.y;
    const screenLength = Math.hypot(dx, dy) || 1;
    const ux = dx / screenLength;
    const uy = dy / screenLength;
    if (mode === 'move') {
      // Arrow head in screen space, pointing away from the pivot.
      const size = emphasized ? 10 : 8;
      ctx.beginPath();
      ctx.moveTo(line.to.x, line.to.y);
      ctx.lineTo(line.to.x - ux * size - uy * size * 0.42, line.to.y - uy * size + ux * size * 0.42);
      ctx.lineTo(line.to.x - ux * size + uy * size * 0.42, line.to.y - uy * size - ux * size * 0.42);
      ctx.closePath();
      ctx.fill();
    } else {
      const size = emphasized ? 5 : 4;
      ctx.fillRect(line.to.x - size, line.to.y - size, size * 2, size * 2);
    }
  }

  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(projectedCenter.x, projectedCenter.y, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Which handle is under the pointer, if any. */
export function pickGizmoAxis(
  camera: FormCamera,
  width: number,
  height: number,
  object: FormObject,
  mode: GizmoMode,
  x: number,
  y: number,
): GizmoAxis | null {
  const cam = cameraBasis(camera, width, height);
  const center = gizmoCenter(object);
  const length = gizmoLength(camera);
  let best: { axis: GizmoAxis; distance: number } | null = null;

  for (const axis of AXES) {
    if (mode === 'rotate') {
      const basis =
        axis === 'x'
          ? { a: v3(0, 1, 0), b: v3(0, 0, 1) }
          : axis === 'y'
            ? { a: v3(1, 0, 0), b: v3(0, 0, 1) }
            : { a: v3(1, 0, 0), b: v3(0, 1, 0) };
      let previous: { x: number; y: number } | null = null;
      for (let step = 0; step <= 48; step += 1) {
        const angle = (step / 48) * Math.PI * 2;
        const point = v3(
          center.x + (basis.a.x * Math.cos(angle) + basis.b.x * Math.sin(angle)) * length * 0.8,
          center.y + (basis.a.y * Math.cos(angle) + basis.b.y * Math.sin(angle)) * length * 0.8,
          center.z + (basis.a.z * Math.cos(angle) + basis.b.z * Math.sin(angle)) * length * 0.8,
        );
        const screen = projectPoint(point, cam);
        if (screen && previous) {
          const distance = distanceToSegment(x, y, previous.x, previous.y, screen.x, screen.y);
          if (distance < 7 && (!best || distance < best.distance)) best = { axis, distance };
        }
        previous = screen ? { x: screen.x, y: screen.y } : null;
      }
      continue;
    }
    const line = axisScreen(cam, center, axis, length);
    if (!line) continue;
    const distance = distanceToSegment(x, y, line.from.x, line.from.y, line.to.x, line.to.y);
    if (distance < 8 && (!best || distance < best.distance)) best = { axis, distance };
  }
  return best?.axis ?? null;
}

export interface Ray {
  origin: Vec3;
  direction: Vec3;
}

export function pointerRay(
  camera: FormCamera,
  width: number,
  height: number,
  x: number,
  y: number,
): Ray {
  const cam = cameraBasis(camera, width, height);
  if (cam.ortho) {
    const dx = (x - cam.cx) / cam.scale;
    const dy = -(y - cam.cy) / cam.scale;
    return {
      origin: v3(
        cam.eye.x + cam.right.x * dx + cam.up.x * dy,
        cam.eye.y + cam.right.y * dx + cam.up.y * dy,
        cam.eye.z + cam.right.z * dx + cam.up.z * dy,
      ),
      direction: cam.forward,
    };
  }
  const dx = (x - cam.cx) / cam.focal;
  const dy = -(y - cam.cy) / cam.focal;
  const direction = v3(
    cam.forward.x + cam.right.x * dx + cam.up.x * dy,
    cam.forward.y + cam.right.y * dx + cam.up.y * dy,
    cam.forward.z + cam.right.z * dx + cam.up.z * dy,
  );
  const length = Math.hypot(direction.x, direction.y, direction.z) || 1;
  return {
    origin: cam.eye,
    direction: v3(direction.x / length, direction.y / length, direction.z / length),
  };
}

/** Distance along an axis of the point closest to the pointer ray. */
export function axisParameter(ray: Ray, center: Vec3, axis: GizmoAxis): number {
  const direction = AXIS_VECTORS[axis];
  const w = v3(center.x - ray.origin.x, center.y - ray.origin.y, center.z - ray.origin.z);
  const b = ray.direction.x * direction.x + ray.direction.y * direction.y + ray.direction.z * direction.z;
  const d = ray.direction.x * w.x + ray.direction.y * w.y + ray.direction.z * w.z;
  const e = direction.x * w.x + direction.y * w.y + direction.z * w.z;
  const denominator = 1 - b * b;
  if (Math.abs(denominator) < 1e-6) return 0;
  return (b * d - e) / denominator;
}

/** Rotation sign for an axis: positive when it points towards the camera. */
export function rotationSign(camera: FormCamera, object: FormObject, axis: GizmoAxis): number {
  const center = gizmoCenter(object);
  const vector = AXIS_VECTORS[axis];
  const cp = Math.cos(camera.pitch);
  const sp = Math.sin(camera.pitch);
  const eye = v3(
    camera.tx + cp * Math.sin(camera.yaw) * camera.distance,
    camera.ty - cp * Math.cos(camera.yaw) * camera.distance,
    camera.tz + sp * camera.distance,
  );
  const toward = v3(eye.x - center.x, eye.y - center.y, eye.z - center.z);
  return toward.x * vector.x + toward.y * vector.y + toward.z * vector.z >= 0 ? 1 : -1;
}
