import type { FormCamera } from './types';
import { cameraBasis } from './render';

/**
 * The small orientation cube in the viewport corner. It is projected in the
 * same orbit frame as the model, so the face you see is the side you look at;
 * clicking a face snaps the camera to that side.
 */

export interface CubeFace {
  key: string;
  /** German source label, translated by the caller. */
  label: string;
  /** View direction (from the model towards the camera). */
  normal: { x: number; y: number; z: number };
  points: { x: number; y: number }[];
  center: { x: number; y: number };
  /** 0 = dark side, 1 = top light. */
  shade: number;
  depth: number;
}

export interface CubeAxis {
  label: string;
  color: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
}

const LIGHT = { x: -0.38, y: -0.48, z: 0.79 };

const FACE_DATA: {
  key: string;
  label: string;
  normal: [number, number, number];
  corners: [number, number, number][];
}[] = [
  {
    key: 'top',
    label: 'OBEN',
    normal: [0, 0, 1],
    corners: [
      [-0.5, -0.5, 0.5],
      [0.5, -0.5, 0.5],
      [0.5, 0.5, 0.5],
      [-0.5, 0.5, 0.5],
    ],
  },
  {
    key: 'bottom',
    label: 'UNTEN',
    normal: [0, 0, -1],
    corners: [
      [-0.5, 0.5, -0.5],
      [0.5, 0.5, -0.5],
      [0.5, -0.5, -0.5],
      [-0.5, -0.5, -0.5],
    ],
  },
  {
    key: 'front',
    label: 'VORNE',
    normal: [0, -1, 0],
    corners: [
      [-0.5, -0.5, -0.5],
      [0.5, -0.5, -0.5],
      [0.5, -0.5, 0.5],
      [-0.5, -0.5, 0.5],
    ],
  },
  {
    key: 'back',
    label: 'HINTEN',
    normal: [0, 1, 0],
    corners: [
      [0.5, 0.5, -0.5],
      [-0.5, 0.5, -0.5],
      [-0.5, 0.5, 0.5],
      [0.5, 0.5, 0.5],
    ],
  },
  {
    key: 'right',
    label: 'RECHTS',
    normal: [1, 0, 0],
    corners: [
      [0.5, -0.5, -0.5],
      [0.5, 0.5, -0.5],
      [0.5, 0.5, 0.5],
      [0.5, -0.5, 0.5],
    ],
  },
  {
    key: 'left',
    label: 'LINKS',
    normal: [-1, 0, 0],
    corners: [
      [-0.5, 0.5, -0.5],
      [-0.5, -0.5, -0.5],
      [-0.5, -0.5, 0.5],
      [-0.5, 0.5, 0.5],
    ],
  },
];

/** Orthographic frame of the cube widget, independent of zoom and pan. */
export function cubeFrame(camera: FormCamera, size: number) {
  const basis = cameraBasis({ ...camera, distance: 1, tx: 0, ty: 0, tz: 0 }, size, size);
  const scale = size * 0.27;
  const project = (x: number, y: number, z: number) => {
    const p = { x, y, z };
    return {
      x: size / 2 + (p.x * basis.right.x + p.y * basis.right.y + p.z * basis.right.z) * scale,
      y: size / 2 - (p.x * basis.up.x + p.y * basis.up.y + p.z * basis.up.z) * scale,
    };
  };
  return { basis, project, scale };
}

export function cubeFaces(camera: FormCamera, size: number): CubeFace[] {
  const { basis, project } = cubeFrame(camera, size);
  const towardCamera = { x: -basis.forward.x, y: -basis.forward.y, z: -basis.forward.z };
  const faces: CubeFace[] = [];
  for (const face of FACE_DATA) {
    const normal = { x: face.normal[0], y: face.normal[1], z: face.normal[2] };
    const facing = normal.x * towardCamera.x + normal.y * towardCamera.y + normal.z * towardCamera.z;
    if (facing <= 0.02) continue;
    const points = face.corners.map(([x, y, z]) => project(x, y, z));
    faces.push({
      key: face.key,
      label: face.label,
      normal,
      points,
      center: {
        x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
        y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
      },
      shade: Math.max(0, normal.x * LIGHT.x + normal.y * LIGHT.y + normal.z * LIGHT.z),
      depth:
        normal.x * basis.forward.x + normal.y * basis.forward.y + normal.z * basis.forward.z,
    });
  }
  // Farthest faces first.
  faces.sort((a, b) => b.depth - a.depth);
  return faces;
}

export function cubeAxes(camera: FormCamera, size: number): CubeAxis[] {
  const { project } = cubeFrame(camera, size);
  const length = 0.92;
  return [
    { label: 'X', color: '#E4685F', from: project(0, 0, 0), to: project(length, 0, 0) },
    { label: 'Y', color: '#63C98B', from: project(0, 0, 0), to: project(0, length, 0) },
    { label: 'Z', color: '#5C8DF5', from: project(0, 0, 0), to: project(0, 0, length) },
  ];
}

function inside(points: { x: number; y: number }[], x: number, y: number) {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const a = points[i];
    const b = points[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/** Face under a pointer position inside the cube canvas, if any. */
export function cubeFaceAt(
  camera: FormCamera,
  size: number,
  x: number,
  y: number,
): CubeFace | null {
  // Walk back to front so the visible face wins.
  for (const face of cubeFaces(camera, size).reverse())
    if (inside(face.points, x, y)) return face;
  return fallbackFaces(camera, size, x, y);
}

/**
 * Labels sit on the visible faces only; a click slightly off the cube should
 * still snap, so near misses fall back to the closest face centre.
 */
function fallbackFaces(camera: FormCamera, size: number, x: number, y: number) {
  let best: { face: CubeFace; distance: number } | null = null;
  for (const face of cubeFaces(camera, size)) {
    const distance = Math.hypot(face.center.x - x, face.center.y - y);
    if (distance < size * 0.22 && (!best || distance < best.distance)) best = { face, distance };
  }
  return best?.face ?? null;
}

/** Paint the widget; called from the viewport draw loop so it follows the orbit. */
export function drawOrientationCube(
  canvas: HTMLCanvasElement,
  camera: FormCamera,
  label: (text: string) => string,
) {
  const size = Math.round(canvas.clientWidth || 92);
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(size * dpr) || canvas.height !== Math.round(size * dpr)) {
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);

  const axes = cubeAxes(camera, size);
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.font = '600 8px var(--mono, monospace)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const axis of axes) {
    ctx.strokeStyle = axis.color;
    ctx.beginPath();
    ctx.moveTo(axis.from.x, axis.from.y);
    ctx.lineTo(axis.to.x, axis.to.y);
    ctx.stroke();
    ctx.fillStyle = axis.color;
    ctx.fillText(axis.label, axis.to.x, axis.to.y);
  }

  for (const face of cubeFaces(camera, size)) {
    const value = 150 + Math.round(face.shade * 90);
    ctx.fillStyle = `rgba(${value}, ${value + 2}, ${value + 10}, 0.94)`;
    ctx.strokeStyle = 'rgba(20, 22, 30, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(face.points[0].x, face.points[0].y);
    for (let i = 1; i < face.points.length; i += 1)
      ctx.lineTo(face.points[i].x, face.points[i].y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(24, 26, 34, 0.82)';
    ctx.font = '600 7px var(--mono, monospace)';
    const text = label(face.label);
    if (text.length <= 6) ctx.fillText(text, face.center.x, face.center.y);
    else {
      // Long labels would spill over the edge; wrap into two short lines.
      const half = Math.ceil(text.length / 2);
      ctx.fillText(text.slice(0, half), face.center.x, face.center.y - 4);
      ctx.fillText(text.slice(half), face.center.x, face.center.y + 4);
    }
  }
}

/** Camera angles that look at a face straight on. */
export function viewForFace(normal: { x: number; y: number; z: number }): {
  yaw: number;
  pitch: number;
} {
  const { x, y, z } = normal;
  if (z > 0.5) return { yaw: 0, pitch: 1.44 };
  if (z < -0.5) return { yaw: 0, pitch: -1.44 };
  if (x > 0.5) return { yaw: Math.PI / 2, pitch: 0 };
  if (x < -0.5) return { yaw: -Math.PI / 2, pitch: 0 };
  if (y > 0.5) return { yaw: Math.PI, pitch: 0 };
  return { yaw: 0, pitch: 0 };
}
