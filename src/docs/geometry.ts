import { pressureWidth } from '../lib/settings';
import type {
  DocElement,
  LineElement,
  LineHeadKind,
  ShapeKind,
  SpeechTail,
  ThoughtBubbles,
} from './types';

export function vectorPointRadius(el: LineElement) {
  return Math.max(3, el.width * 1.5);
}

export function elementBounds(el: DocElement) {
  if (el.type === 'line') {
    if (el.vectorPoint) {
      const r = vectorPointRadius(el);
      return { x: el.x - r, y: el.y - r, w: r * 2, h: r * 2 };
    }
    const g = lineGeometry(el);
    const xs = g.points.map(([x]) => x);
    const ys = g.points.map(([, y]) => y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const maxX = Math.max(...xs);
    const maxY = Math.max(...ys);
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }
  const x = Math.min(el.x, el.x + el.w);
  const y = Math.min(el.y, el.y + el.h);
  return { x, y, w: Math.abs(el.w), h: Math.abs(el.h) };
}

export function roundedRectPath(w: number, h: number, r: number): string {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  return [
    `M ${radius} 0`,
    `H ${w - radius}`,
    `Q ${w} 0 ${w} ${radius}`,
    `V ${h - radius}`,
    `Q ${w} ${h} ${w - radius} ${h}`,
    `H ${radius}`,
    `Q 0 ${h} 0 ${h - radius}`,
    `V ${radius}`,
    `Q 0 0 ${radius} 0`,
    'Z',
  ].join(' ');
}

/** Rectangle with independent top-left, top-right, bottom-right, bottom-left radii. */
export function roundedRectCornersPath(w: number, h: number, radii: number[]): string {
  const max = Math.max(0, Math.min(w, h) / 2);
  const [tl, tr, br, bl] = [0, 1, 2, 3].map((index) =>
    Math.max(0, Math.min(radii[index] ?? 0, max)),
  );
  return [
    `M ${tl} 0`,
    `H ${w - tr}`,
    `Q ${w} 0 ${w} ${tr}`,
    `V ${h - br}`,
    `Q ${w} ${h} ${w - br} ${h}`,
    `H ${bl}`,
    `Q 0 ${h} 0 ${h - bl}`,
    `V ${tl}`,
    `Q 0 0 ${tl} 0`,
    'Z',
  ].join(' ');
}

function roundBoxPath(x: number, y: number, bw: number, bh: number, r: number): string {
  const rr = Math.max(0, Math.min(r, bw / 2, bh / 2));
  return [
    `M ${x + rr} ${y}`,
    `H ${x + bw - rr}`,
    `Q ${x + bw} ${y} ${x + bw} ${y + rr}`,
    `V ${y + bh - rr}`,
    `Q ${x + bw} ${y + bh} ${x + bw - rr} ${y + bh}`,
    `H ${x + rr}`,
    `Q ${x} ${y + bh} ${x} ${y + bh - rr}`,
    `V ${y + rr}`,
    `Q ${x} ${y} ${x + rr} ${y}`,
    'Z',
  ].join(' ');
}

function circlePath(cx: number, cy: number, r: number): string {
  if (r <= 0) return '';
  return `M ${cx - r} ${cy} a ${r} ${r} 0 1 1 ${r * 2} 0 a ${r} ${r} 0 1 1 ${-r * 2} 0 Z`;
}

function ellipsePath(cx: number, cy: number, rx: number, ry: number): string {
  return `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
}

function scrollMetrics(w: number, h: number) {
  const sheetLeft = w * 0.1263;
  const sheetRight = w * 0.8737;
  const rollH = h * 0.1151;
  const rollR = rollH / 2;
  const rollX = sheetLeft;
  const rollRight = w;
  const rollCenterY = rollR;
  const cornerR = Math.min(w, h) * 0.083;
  const curlRx = sheetLeft / 2;
  const curlRy = rollH / 2;
  const curlCx = curlRx;
  const curlCy = h - curlRy;
  const curlTop = h - rollH;
  const topBlobCx = rollX + rollR * 1.17;
  const topBlobCy = rollCenterY + rollR * 0.48;
  const topBlobRx = rollR * 0.85;
  const topBlobRy = rollR * 0.5;
  const curlCurveC1: Point2 = [curlCx + curlRx * 0.55, curlTop + curlRy * 0.15];
  const curlCurveC2: Point2 = [curlCx + curlRx * 0.55, curlCy - curlRy * 0.25];
  return {
    sheetLeft,
    sheetRight,
    rollH,
    rollR,
    rollX,
    rollRight,
    rollCenterY,
    cornerR,
    curlRx,
    curlRy,
    curlCx,
    curlCy,
    curlTop,
    topBlobCx,
    topBlobCy,
    topBlobRx,
    topBlobRy,
    curlCurveC1,
    curlCurveC2,
  };
}

function scrollHorizontalMetrics(w: number, h: number) {
  const bodyX = w * 0.2508;
  const bodyRight = w - bodyX;
  const bodyW = bodyRight - bodyX;
  const bodyR = Math.min(w, h) * 0.057;
  const bodyBottom = h * 0.8369;
  const tailTop = h * 0.1631;
  const tailBottom = h;
  const notchX = w * 0.1205;
  const notchY = (tailTop + tailBottom) / 2;
  const rollW = w * 0.1238;
  const rollH = h * 0.1631;
  const leftInnerX = bodyX + rollW;
  const rightInnerX = bodyRight - rollW;
  const tipR = rollH * 0.28;
  const bandH = rollH * 0.56;
  const bandStartY = bodyBottom + bandH * 0.4;
  const leftCurveC1: Point2 = [bodyX + rollW * 0.1, bodyBottom + bandH * 0.95];
  const leftCurveC2: Point2 = [bodyX + rollW * 0.35, bodyBottom + bandH * 0.72];
  const leftCurveEnd: Point2 = [leftInnerX, bodyBottom + bandH];
  const rightCurveC1: Point2 = [bodyRight - rollW * 0.1, bodyBottom + bandH * 0.95];
  const rightCurveC2: Point2 = [bodyRight - rollW * 0.35, bodyBottom + bandH * 0.72];
  const rightCurveEnd: Point2 = [rightInnerX, bodyBottom + bandH];
  return {
    bodyX,
    bodyRight,
    bodyW,
    bodyR,
    bodyBottom,
    tailTop,
    tailBottom,
    notchX,
    notchY,
    rollW,
    rollH,
    leftInnerX,
    rightInnerX,
    tipR,
    bandH,
    bandStartY,
    leftCurveC1,
    leftCurveC2,
    leftCurveEnd,
    rightCurveC1,
    rightCurveC2,
    rightCurveEnd,
  };
}

/** Spiral of a rolled paper end, from the centre outwards. */
function spiralPath(cx: number, cy: number, r: number): string {
  const steps = 34;
  const turns = 1.2;
  const points: string[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const angle = -Math.PI / 2 + t * turns * Math.PI * 2;
    const radius = r * (0.16 + 0.84 * t);
    points.push(`${(cx + Math.cos(angle) * radius).toFixed(2)} ${(cy + Math.sin(angle) * radius).toFixed(2)}`);
  }
  return `M ${points[0]} ${points.slice(1).map((point) => `L ${point}`).join(' ')}`;
}

export function polygonPoints(
  w: number,
  h: number,
  sides: number,
  rotation = -Math.PI / 2,
): string {
  const n = Math.max(3, sides);
  const cx = w / 2;
  const cy = h / 2;
  const rx = w / 2;
  const ry = h / 2;
  return Array.from({ length: n }, (_, i) => {
    const a = rotation + (i * Math.PI * 2) / n;
    return `${cx + Math.cos(a) * rx},${cy + Math.sin(a) * ry}`;
  }).join(' ');
}

export function gearPoints(w: number, h: number, teeth = 10, ratio = 0.72): string {
  const n = Math.max(3, Math.round(teeth));
  const inner = Math.max(0.35, Math.min(0.92, ratio));
  const cx = w / 2;
  const cy = h / 2;
  const pitch = (Math.PI * 2) / n;
  const pts: string[] = [];
  for (let i = 0; i < n; i += 1) {
    const center = -Math.PI / 2 + i * pitch;
    const angles = [
      [center - pitch * 0.3, inner],
      [center - pitch * 0.17, 1],
      [center + pitch * 0.17, 1],
      [center + pitch * 0.3, inner],
    ] as const;
    for (const [angle, radius] of angles) {
      pts.push(
        `${cx + Math.cos(angle) * (w / 2) * radius},${cy + Math.sin(angle) * (h / 2) * radius}`,
      );
    }
  }
  return pts.join(' ');
}

export function starPoints(w: number, h: number, points = 5, ratio = 0.42): string {
  const cx = w / 2;
  const cy = h / 2;
  const inner = Math.max(0.05, Math.min(0.95, ratio));
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const r = i % 2 === 0 ? 1 : inner;
    pts.push(`${cx + Math.cos(a) * (w / 2) * r},${cy + Math.sin(a) * (h / 2) * r}`);
  }
  return pts.join(' ');
}

/** Round every corner of a closed polygon with quadratic fillets. */
type Point2 = [number, number];

function convexHull(points: Point2[]): Point2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length <= 1) return sorted;
  const cross = (o: Point2, a: Point2, b: Point2) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Point2[] = [];
  for (const point of sorted) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0
    ) {
      lower.pop();
    }
    lower.push(point);
  }
  const upper: Point2[] = [];
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const point = sorted[i];
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0
    ) {
      upper.pop();
    }
    upper.push(point);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

interface PrismGeometry {
  base: number;
  top: Point2[];
  bottom: Point2[];
  angles: number[];
}

/** An n-faced prism: the two caps plus an (n − 2)-sided body. */
function prismGeometry(w: number, h: number, sides: number): PrismGeometry {
  const faces = Math.max(5, Math.round(sides || 8));
  const base = faces - 2;
  const rx = w / 2;
  const ry = Math.min(h * 0.18, w * 0.24);
  const cx = w / 2;
  const topCy = ry;
  const bottomCy = h - ry;
  const top: Point2[] = [];
  const bottom: Point2[] = [];
  const angles: number[] = [];
  for (let i = 0; i < base; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI * 2) / base;
    const x = cx + Math.cos(angle) * rx;
    top.push([x, topCy + Math.sin(angle) * ry]);
    bottom.push([x, bottomCy + Math.sin(angle) * ry]);
    angles.push(angle);
  }
  return { base, top, bottom, angles };
}

function pointList(points: Point2[]): string {
  return points.map((point) => `${point[0]} ${point[1]}`).join(' L ');
}

type Vec3 = [number, number, number];

const PLATONIC_FACE_COUNTS = [4, 6, 8, 12, 20] as const;

/** Snap a face count to the nearest Platonic solid. */
export function nearestPlatonicFaces(sides: number): number {
  const n = Number.isFinite(sides) ? Math.round(sides) : 8;
  let best: number = PLATONIC_FACE_COUNTS[0];
  for (const count of PLATONIC_FACE_COUNTS) {
    if (Math.abs(count - n) < Math.abs(best - n)) best = count;
  }
  return best;
}

function vecSub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function vecCross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function vecDot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function vecLength(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

function vecNormalize(a: Vec3): Vec3 {
  const length = vecLength(a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
}

function platonicVertices(faces: number): Vec3[] {
  const phi = (1 + Math.sqrt(5)) / 2;
  const inv = 1 / phi;
  switch (faces) {
    case 4:
      return [
        [1, 1, 1],
        [1, -1, -1],
        [-1, 1, -1],
        [-1, -1, 1],
      ];
    case 6: {
      const out: Vec3[] = [];
      for (const x of [-1, 1]) {
        for (const y of [-1, 1]) {
          for (const z of [-1, 1]) out.push([x, y, z]);
        }
      }
      return out;
    }
    case 8:
      return [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
      ];
    case 12:
      return [
        [1, 1, 1],
        [1, 1, -1],
        [1, -1, 1],
        [1, -1, -1],
        [-1, 1, 1],
        [-1, 1, -1],
        [-1, -1, 1],
        [-1, -1, -1],
        [0, inv, phi],
        [0, inv, -phi],
        [0, -inv, phi],
        [0, -inv, -phi],
        [inv, phi, 0],
        [inv, -phi, 0],
        [-inv, phi, 0],
        [-inv, -phi, 0],
        [phi, 0, inv],
        [phi, 0, -inv],
        [-phi, 0, inv],
        [-phi, 0, -inv],
      ];
    case 20:
      return [
        [0, 1, phi],
        [0, 1, -phi],
        [0, -1, phi],
        [0, -1, -phi],
        [1, phi, 0],
        [1, -phi, 0],
        [-1, phi, 0],
        [-1, -phi, 0],
        [phi, 0, 1],
        [phi, 0, -1],
        [-phi, 0, 1],
        [-phi, 0, -1],
      ];
    default:
      return platonicVertices(nearestPlatonicFaces(faces));
  }
}

/** Planes that carry a face of the convex hull become ordered polygons. */
function convexFaces(vertices: Vec3[]): number[][] {
  const faces: number[][] = [];
  const seen = new Set<string>();
  const count = vertices.length;
  for (let i = 0; i < count; i += 1) {
    for (let j = i + 1; j < count; j += 1) {
      for (let k = j + 1; k < count; k += 1) {
        const normal = vecCross(
          vecSub(vertices[j], vertices[i]),
          vecSub(vertices[k], vertices[i]),
        );
        const length = vecLength(normal);
        if (length < 1e-6) continue;
        const unit: Vec3 = [normal[0] / length, normal[1] / length, normal[2] / length];
        const d = vecDot(unit, vertices[i]);
        let positive = false;
        let negative = false;
        const coplanar: number[] = [];
        for (let m = 0; m < count; m += 1) {
          const dist = vecDot(unit, vertices[m]) - d;
          if (Math.abs(dist) < 1e-6) coplanar.push(m);
          else if (dist > 0) positive = true;
          else negative = true;
        }
        if ((positive && negative) || coplanar.length < 3) continue;
        const key = [...coplanar].sort((a, b) => a - b).join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        const center: Vec3 = [0, 0, 0];
        for (const index of coplanar) {
          center[0] += vertices[index][0];
          center[1] += vertices[index][1];
          center[2] += vertices[index][2];
        }
        center[0] /= coplanar.length;
        center[1] /= coplanar.length;
        center[2] /= coplanar.length;
        const u = vecNormalize(vecSub(vertices[coplanar[0]], center));
        const v = vecCross(unit, u);
        const ordered = [...coplanar].sort((p, q) => {
          const ap = vecSub(vertices[p], center);
          const aq = vecSub(vertices[q], center);
          return Math.atan2(vecDot(ap, v), vecDot(ap, u)) - Math.atan2(vecDot(aq, v), vecDot(aq, u));
        });
        faces.push(ordered);
      }
    }
  }
  return faces;
}

interface PolyhedronData {
  vertices: Vec3[];
  faces: number[][];
}

const polyhedronCache = new Map<number, PolyhedronData>();

function polyhedronData(sides: number): PolyhedronData {
  const count = nearestPlatonicFaces(sides);
  const cached = polyhedronCache.get(count);
  if (cached) return cached;
  const vertices = platonicVertices(count);
  const data = { vertices, faces: convexFaces(vertices) };
  polyhedronCache.set(count, data);
  return data;
}

function rotateEuler(value: Vec3, rx: number, ry: number, rz: number): Vec3 {
  const [x, y, z] = value;
  const cosY = Math.cos(ry);
  const sinY = Math.sin(ry);
  const x1 = x * cosY + z * sinY;
  const z1 = -x * sinY + z * cosY;
  const cosX = Math.cos(rx);
  const sinX = Math.sin(rx);
  const y1 = y * cosX - z1 * sinX;
  const z2 = y * sinX + z1 * cosX;
  const cosZ = Math.cos(rz);
  const sinZ = Math.sin(rz);
  return [x1 * cosZ - y1 * sinZ, x1 * sinZ + y1 * cosZ, z2];
}

function outwardNormal(vertices: Vec3[], face: number[]): Vec3 {
  const a = vertices[face[0]];
  const b = vertices[face[1]];
  const c = vertices[face[2]];
  const normal = vecNormalize(vecCross(vecSub(b, a), vecSub(c, a)));
  const center: Vec3 = [0, 0, 0];
  for (const index of face) {
    center[0] += vertices[index][0];
    center[1] += vertices[index][1];
    center[2] += vertices[index][2];
  }
  center[0] /= face.length;
  center[1] /= face.length;
  center[2] /= face.length;
  return vecDot(normal, center) < 0
    ? [-normal[0], -normal[1], -normal[2]]
    : normal;
}

interface PolyhedronProjection {
  hull: Point2[];
  faces: { points: Point2[]; fill: string }[];
  edges: [Point2, Point2][];
}

function polyhedronProjection(w: number, h: number, sides: number): PolyhedronProjection {
  const data = polyhedronData(sides);
  const count = nearestPlatonicFaces(sides);
  const view = (() => {
    switch (count) {
      case 4:
        return { rx: -0.2, ry: 0.18, rz: -1.02, alignFace: false, alignVertex: true };
      case 6:
        return { rx: 0.5, ry: 0.6, rz: 0, alignFace: false, alignVertex: false };
      case 8:
        return { rx: 0.2, ry: 0.35, rz: 0, alignFace: false, alignVertex: false };
      default:
        return { rx: 0, ry: 0, rz: 0, alignFace: true, alignVertex: false };
    }
  })();
  let rotated = data.vertices.map((vertex) => rotateEuler(vertex, view.rx, view.ry, view.rz));
  if (view.alignVertex) {
    const direction = vecNormalize(data.vertices[0]);
    const yaw = -Math.atan2(direction[0], direction[2]);
    const pitch = Math.atan2(direction[1], Math.hypot(direction[0], direction[2]));
    rotated = data.vertices.map((vertex) =>
      rotateEuler(rotateEuler(vertex, pitch, yaw, 0), view.rx, view.ry, view.rz),
    );
  } else if (view.alignFace) {
    const normal = outwardNormal(data.vertices, data.faces[0]);
    const yaw = -Math.atan2(normal[0], normal[2]);
    const pitch = Math.atan2(normal[1], Math.hypot(normal[0], normal[2]));
    rotated = data.vertices.map((vertex) => rotateEuler(vertex, pitch, yaw, view.rz));
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const vertex of rotated) {
    minX = Math.min(minX, vertex[0]);
    maxX = Math.max(maxX, vertex[0]);
    minY = Math.min(minY, vertex[1]);
    maxY = Math.max(maxY, vertex[1]);
  }
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const project = (vertex: Vec3): Point2 => [
    ((vertex[0] - minX) / spanX) * w,
    ((maxY - vertex[1]) / spanY) * h,
  ];
  const hull = convexHull(rotated.map(project));
  const light = vecNormalize([-0.45, 0.62, 0.64]);
  const faces: { points: Point2[]; fill: string }[] = [];
  const edges: [Point2, Point2][] = [];
  const seenEdges = new Set<string>();
  for (const face of data.faces) {
    const normal = outwardNormal(rotated, face);
    if (normal[2] <= 0.02) continue;
    const points = face.map((index) => project(rotated[index]));
    const brightness = Math.max(0, Math.min(1, vecDot(normal, light)));
    const fill =
      brightness > 0.52
        ? `rgba(255,255,255,${((brightness - 0.52) * 0.55).toFixed(3)})`
        : `rgba(0,0,0,${((0.52 - brightness) * 0.48).toFixed(3)})`;
    faces.push({ points, fill });
    for (let i = 0; i < face.length; i += 1) {
      const a = face[i];
      const b = face[(i + 1) % face.length];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (seenEdges.has(key)) continue;
      seenEdges.add(key);
      edges.push([project(rotated[a]), project(rotated[b])]);
    }
  }
  return { hull, faces, edges };
}

function polygonPath(points: Point2[]): string {
  return points.length >= 3 ? `M ${pointList(points)} Z` : '';
}

export function roundedPolygonPath(pts: string, radius: number): string {
  const points = pts
    .trim()
    .split(/\s+/)
    .map((pair) => pair.split(',').map(Number) as [number, number]);
  if (points.length < 3) return '';
  if (radius <= 0) return `M ${pts.trim().replace(/ /g, ' L ')} Z`;
  const parts: string[] = [];
  points.forEach((curr, index) => {
    const prev = points[(index - 1 + points.length) % points.length];
    const next = points[(index + 1) % points.length];
    const inLen = Math.hypot(prev[0] - curr[0], prev[1] - curr[1]) || 1;
    const outLen = Math.hypot(next[0] - curr[0], next[1] - curr[1]) || 1;
    const r = Math.min(radius, inLen / 2, outLen / 2);
    const from: [number, number] = [
      curr[0] + ((prev[0] - curr[0]) / inLen) * r,
      curr[1] + ((prev[1] - curr[1]) / inLen) * r,
    ];
    const to: [number, number] = [
      curr[0] + ((next[0] - curr[0]) / outLen) * r,
      curr[1] + ((next[1] - curr[1]) / outLen) * r,
    ];
    parts.push(`${index === 0 ? 'M' : 'L'} ${from[0]} ${from[1]}`);
    parts.push(`Q ${curr[0]} ${curr[1]} ${to[0]} ${to[1]}`);
  });
  parts.push('Z');
  return parts.join(' ');
}

type CubicSegment = [
  [number, number],
  [number, number],
  [number, number],
  [number, number],
];

const mixPoint = (
  a: [number, number],
  b: [number, number],
  t: number,
): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

const splitCubicSegment = (seg: CubicSegment, t: number) => {
  const [p0, p1, p2, p3] = seg;
  const q0 = mixPoint(p0, p1, t);
  const q1 = mixPoint(p1, p2, t);
  const q2 = mixPoint(p2, p3, t);
  const r0 = mixPoint(q0, q1, t);
  const r1 = mixPoint(q1, q2, t);
  const s = mixPoint(r0, r1, t);
  return {
    left: [p0, q0, r0, s] as CubicSegment,
    right: [s, r1, q2, p3] as CubicSegment,
  };
};

const pointText = (p: [number, number]) => `${p[0]} ${p[1]}`;
const cubicTo = (seg: CubicSegment) =>
  `C ${pointText(seg[1])} ${pointText(seg[2])} ${pointText(seg[3])}`;
const cornerTrim = (
  corner: [number, number],
  control: [number, number],
  radius: number,
) => {
  const distance = Math.hypot(control[0] - corner[0], control[1] - corner[1]) || 1;
  return Math.max(0, Math.min(0.55, radius / (3 * distance)));
};

/** Shapes that have no corner-radius control. */
const SHAPES_WITHOUT_RADIUS: ShapeKind[] = [
  'ellipse',
  'ellipsoid',
  'thought',
  'cuboid',
  'beveledRect',
  'isoCuboid',
  'cylinder',
  'scroll',
  'scrollHorizontal',
  'prism',
  'nhedron',
];

export function shapeSupportsRadius(kind: ShapeKind): boolean {
  return !SHAPES_WITHOUT_RADIUS.includes(kind);
}

export const DEFAULT_SPEECH_TAIL: SpeechTail = {
  left: 0.24,
  right: 0.4,
  tip: [0.16, 1],
};

export const DEFAULT_THOUGHT_BUBBLES: ThoughtBubbles = [
  [0.18, 0.84],
  [0.08, 0.95],
];

export function shapePath(
  kind: ShapeKind,
  w: number,
  h: number,
  radius: number,
  sides: number,
  starRatio = 0.42,
  cornerRadii?: number[],
  arrowRatio = 0.3,
  moonPhase = 0.25,
  flagAmplitude = 0.5,
  speechTail?: SpeechTail,
  thoughtBubbles?: ThoughtBubbles,
  gearRatio = 0.72,
): string {
  switch (kind) {
    case 'rect':
      return cornerRadii
        ? roundedRectCornersPath(w, h, cornerRadii)
        : roundedRectPath(w, h, radius);
    case 'ellipse': {
      const rx = w / 2;
      const ry = h / 2;
      return `M 0 ${ry} A ${rx} ${ry} 0 1 1 ${w} ${ry} A ${rx} ${ry} 0 1 1 0 ${ry} Z`;
    }
    case 'triangle':
      return roundedPolygonPath(`${w / 2},0 ${w},${h} 0,${h}`, radius);
    case 'diamond':
      return roundedPolygonPath(`${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}`, radius);
    case 'star':
      return roundedPolygonPath(
        starPoints(w, h, Math.max(3, sides), starRatio),
        radius,
      );
    case 'ngon':
      return roundedPolygonPath(polygonPoints(w, h, sides), radius);
    case 'gear':
      return roundedPolygonPath(
        gearPoints(w, h, Math.max(3, sides), gearRatio),
        radius,
      );
    case 'prism': {
      const g = prismGeometry(w, h, sides);
      const hull = convexHull([...g.top, ...g.bottom]);
      return hull.length >= 3 ? polygonPath(hull) : roundedRectPath(w, h, 0);
    }
    case 'nhedron':
      return polygonPath(polyhedronProjection(w, h, sides).hull);
    case 'drop': {
      const apex: [number, number] = [w / 2, 0];
      const rightEnd: [number, number] = [w, h * 0.66];
      const leftEnd: [number, number] = [0, h * 0.66];
      const rightCurve: CubicSegment = [
        apex,
        [w * 0.62, h * 0.2],
        [w, h * 0.42],
        rightEnd,
      ];
      const leftCurve: CubicSegment = [
        leftEnd,
        [0, h * 0.42],
        [w * 0.38, h * 0.2],
        apex,
      ];
      if (radius <= 0) {
        return `M ${pointText(apex)} ${cubicTo(rightCurve)} A ${w / 2} ${h * 0.34} 0 0 1 ${pointText(leftEnd)} ${cubicTo(leftCurve)} Z`;
      }
      const trim = cornerTrim(apex, rightCurve[1], radius);
      const right = splitCubicSegment(rightCurve, trim).right;
      const left = splitCubicSegment(leftCurve, 1 - trim).left;
      return `M ${pointText(right[0])} ${cubicTo(right)} A ${w / 2} ${h * 0.34} 0 0 1 ${pointText(leftEnd)} ${cubicTo(left)} Q ${pointText(apex)} ${pointText(right[0])} Z`;
    }
    case 'heart': {
      const tip: [number, number] = [w / 2, h];
      const left: [number, number] = [0, h * 0.28];
      const leftLobe: [number, number] = [w * 0.27, 0];
      const dip: [number, number] = [w / 2, h * 0.2];
      const rightLobe: [number, number] = [w * 0.73, 0];
      const right: [number, number] = [w, h * 0.28];
      const s1: CubicSegment = [tip, [w * 0.08, h * 0.72], [0, h * 0.46], left];
      const s2: CubicSegment = [left, [0, h * 0.11], [w * 0.12, 0], leftLobe];
      const s3: CubicSegment = [leftLobe, [w * 0.4, 0], [w * 0.48, h * 0.08], dip];
      const s4: CubicSegment = [dip, [w * 0.52, h * 0.08], [w * 0.6, 0], rightLobe];
      const s5: CubicSegment = [rightLobe, [w * 0.88, 0], [w, h * 0.11], right];
      const s6: CubicSegment = [right, [w, h * 0.46], [w * 0.92, h * 0.72], tip];
      if (radius <= 0) {
        return `M ${pointText(tip)} ${cubicTo(s1)} ${cubicTo(s2)} ${cubicTo(s3)} ${cubicTo(s4)} ${cubicTo(s5)} ${cubicTo(s6)} Z`;
      }
      const tipTrim = cornerTrim(tip, s1[1], radius);
      const dipTrim = Math.min(cornerTrim(dip, s3[2], radius), 0.45);
      const s1r = splitCubicSegment(s1, tipTrim).right;
      const s6l = splitCubicSegment(s6, 1 - tipTrim).left;
      const s3l = splitCubicSegment(s3, 1 - dipTrim).left;
      const s4r = splitCubicSegment(s4, dipTrim).right;
      return `M ${pointText(s1r[0])} ${cubicTo(s1r)} ${cubicTo(s2)} ${cubicTo(s3l)} Q ${pointText(dip)} ${pointText(s4r[0])} ${cubicTo(s4r)} ${cubicTo(s5)} ${cubicTo(s6l)} Q ${pointText(tip)} ${pointText(s1r[0])} Z`;
    }
    case 'speech': {
      const base = Math.min(w, h) * 0.16;
      const bh = h * 0.78;
      const r = Math.max(0, Math.min(base + radius, Math.min(w, bh) / 2));
      const custom = speechTail ?? DEFAULT_SPEECH_TAIL;
      const tailLeft = Math.max(0.02, Math.min(0.98, custom.left));
      const tailRight = Math.max(0.02, Math.min(0.98, custom.right));
      const leftX = Math.min(tailLeft, tailRight) * w;
      const rightX = Math.max(tailLeft, tailRight) * w;
      const tipX = Math.max(0.01, Math.min(0.99, custom.tip[0])) * w;
      const tipY = Math.max(0.8, Math.min(1, custom.tip[1])) * h;
      const tailTip: [number, number] = [tipX, tipY];
      const tailStart: [number, number] = [rightX, bh];
      const tailEnd: [number, number] = [leftX, bh];
      const tail = `H ${tailStart[0]} L ${pointText(tailTip)} L ${pointText(tailEnd)}`;
      return `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${bh - r} Q ${w} ${bh} ${w - r} ${bh} ${tail} H ${r} Q 0 ${bh} 0 ${bh - r} V ${r} Q 0 0 ${r} 0 Z`;
    }
    case 'thought': {
      const s = Math.min(w, h);
      const r1 = s * 0.06;
      const r2 = s * 0.035;
      const blobs = thoughtBubbles ?? DEFAULT_THOUGHT_BUBBLES;
      const b1x = Math.max(0, Math.min(1, blobs[0][0])) * w;
      const b1y = Math.max(0, Math.min(1, blobs[0][1])) * h;
      const b2x = Math.max(0, Math.min(1, blobs[1][0])) * w;
      const b2y = Math.max(0, Math.min(1, blobs[1][1])) * h;
      return `M ${w * 0.18} ${h * 0.7} C ${w * 0.06} ${h * 0.68} 0 ${h * 0.56} 0 ${h * 0.44} C 0 ${h * 0.28} ${w * 0.12} ${h * 0.16} ${w * 0.28} ${h * 0.18} C ${w * 0.34} ${h * 0.06} ${w * 0.5} 0 ${w * 0.62} ${h * 0.1} C ${w * 0.78} ${h * 0.05} ${w * 0.94} ${h * 0.16} ${w * 0.94} ${h * 0.32} C ${w} ${h * 0.44} ${w * 0.97} ${h * 0.6} ${w * 0.82} ${h * 0.68} C ${w * 0.66} ${h * 0.76} ${w * 0.36} ${h * 0.76} ${w * 0.18} ${h * 0.7} Z M ${b1x - r1} ${b1y} a ${r1} ${r1} 0 1 0 ${r1 * 2} 0 a ${r1} ${r1} 0 1 0 ${-r1 * 2} 0 Z M ${b2x - r2} ${b2y} a ${r2} ${r2} 0 1 0 ${r2 * 2} 0 a ${r2} ${r2} 0 1 0 ${-r2 * 2} 0 Z`;
    }
    case 'lightning':
      return roundedPolygonPath(
        `${w * 0.58},0 ${w * 0.12},${h * 0.56} ${w * 0.42},${h * 0.56} ${w * 0.3},${h} ${w * 0.88},${h * 0.4} ${w * 0.56},${h * 0.4}`,
        radius,
      );
    case 'moon': {
      const phase = Math.max(0.03, Math.min(0.97, moonPhase));
      const cx = w / 2;
      const cy = h / 2;
      const rx = w / 2;
      const ry = h / 2;
      const outer = `M ${cx} 0 A ${rx} ${ry} 0 0 0 ${cx} ${h}`;
      const crescent = phase <= 0.5;
      const rtx = crescent ? rx * (1 - phase * 2) : rx * (phase * 2 - 1);
      if (radius <= 0) {
        if (crescent) {
          const term = rtx < 0.01 ? `L ${cx} 0` : `A ${rtx} ${ry} 0 0 1 ${cx} 0`;
          return `${outer} ${term} Z`;
        }
        return `${outer} A ${rtx} ${ry} 0 0 0 ${cx} 0 Z`;
      }
      const cut = Math.min(radius, ry * 0.4);
      const f = Math.sqrt(Math.max(0, 1 - (1 - cut / ry) * (1 - cut / ry)));
      const yTop = cy - ry + cut;
      const yBottom = cy + ry - cut;
      const outerX = rx * f;
      const termX = rtx * f;
      const sign = crescent ? -1 : 1;
      const outerTop: [number, number] = [cx - outerX, yTop];
      const outerBottom: [number, number] = [cx - outerX, yBottom];
      const termTop: [number, number] = [cx + sign * termX, yTop];
      const termBottom: [number, number] = [cx + sign * termX, yBottom];
      const terminator =
        rtx < 0.01
          ? `L ${pointText(termTop)}`
          : `A ${rtx} ${ry} 0 0 ${crescent ? 1 : 0} ${pointText(termTop)}`;
      return `M ${pointText(outerTop)} A ${rx} ${ry} 0 0 0 ${pointText(outerBottom)} Q ${cx} ${h} ${pointText(termBottom)} ${terminator} Q ${cx} 0 ${pointText(outerTop)} Z`;
    }
    case 'scroll': {
      const g = scrollMetrics(w, h);
      return [
        `M ${g.rollX} ${g.rollCenterY}`,
        `A ${g.rollR} ${g.rollR} 0 0 1 ${g.rollX + g.rollR} 0`,
        `H ${w - g.rollR}`,
        `A ${g.rollR} ${g.rollR} 0 0 1 ${w - g.rollR} ${g.rollH}`,
        `H ${g.sheetRight}`,
        `V ${h - g.cornerR}`,
        `A ${g.cornerR} ${g.cornerR} 0 0 1 ${g.sheetRight - g.cornerR} ${h}`,
        `H ${g.curlCx}`,
        `A ${g.curlRx} ${g.curlRy} 0 0 1 ${g.curlCx} ${g.curlTop}`,
        `H ${g.sheetLeft}`,
        `V ${g.rollCenterY}`,
        'Z',
      ].join(' ');
    }
    case 'scrollHorizontal': {
      const g = scrollHorizontalMetrics(w, h);
      return [
        `M 0 ${g.tailTop}`,
        `H ${g.bodyX}`,
        `V ${g.bodyR}`,
        `A ${g.bodyR} ${g.bodyR} 0 0 1 ${g.bodyX + g.bodyR} 0`,
        `H ${g.bodyRight - g.bodyR}`,
        `A ${g.bodyR} ${g.bodyR} 0 0 1 ${g.bodyRight} ${g.bodyR}`,
        `V ${g.tailTop}`,
        `H ${w}`,
        `L ${w - g.notchX} ${g.notchY}`,
        `L ${w} ${g.tailBottom}`,
        `H ${g.rightInnerX + g.tipR}`,
        `Q ${g.rightInnerX} ${g.tailBottom} ${g.rightInnerX} ${g.tailBottom - g.tipR}`,
        `V ${g.bodyBottom}`,
        `H ${g.leftInnerX}`,
        `V ${g.tailBottom - g.tipR}`,
        `Q ${g.leftInnerX} ${g.tailBottom} ${g.leftInnerX - g.tipR} ${g.tailBottom}`,
        `H 0`,
        `L ${g.notchX} ${g.notchY}`,
        'Z',
      ].join(' ');
    }
    case 'flag': {
      const amp = Math.max(0, Math.min(1, flagAmplitude));
      const k = amp * 2;
      const x0 = w * 0.05;
      const x1 = w * 0.95;
      const yt = h * 0.16;
      const yb = h * 0.78;
      const midTop = yt + h * 0.02 * k;
      const midBottom = yb + h * 0.02 * k;
      const top1: CubicSegment = [
        [x0, yt],
        [w * 0.18, yt + h * 0.14 * k],
        [w * 0.32, yt + h * 0.14 * k],
        [w * 0.46, midTop],
      ];
      const top2: CubicSegment = [
        [w * 0.46, midTop],
        [w * 0.58, yt - h * 0.1 * k],
        [w * 0.78, yt - h * 0.1 * k],
        [x1, yt],
      ];
      const bottom1: CubicSegment = [
        [x1, yb],
        [w * 0.78, yb - h * 0.1 * k],
        [w * 0.58, yb - h * 0.1 * k],
        [w * 0.46, midBottom],
      ];
      const bottom2: CubicSegment = [
        [w * 0.46, midBottom],
        [w * 0.32, yb + h * 0.14 * k],
        [w * 0.18, yb + h * 0.14 * k],
        [x0, yb],
      ];
      if (radius <= 0) {
        return `M ${pointText(top1[0])} ${cubicTo(top1)} ${cubicTo(top2)} L ${pointText([x1, yb])} ${cubicTo(bottom1)} ${cubicTo(bottom2)} Z`;
      }
      const r = Math.max(0, Math.min(radius, Math.min(x1 - x0, yb - yt) / 2));
      const t1 = splitCubicSegment(
        top1,
        cornerTrim(top1[0], top1[1], r),
      ).right;
      const t2 = splitCubicSegment(
        top2,
        1 - cornerTrim(top2[3], top2[2], r),
      ).left;
      const b1 = splitCubicSegment(
        bottom1,
        cornerTrim(bottom1[0], bottom1[1], r),
      ).right;
      const b2 = splitCubicSegment(
        bottom2,
        1 - cornerTrim(bottom2[3], bottom2[2], r),
      ).left;
      const start: [number, number] = [x0, yt + r];
      const rightTop: [number, number] = [x1, yt + r];
      const rightBottom: [number, number] = [x1, yb - r];
      const leftBottom: [number, number] = [x0, yb - r];
      return `M ${pointText(start)} Q ${pointText(top1[0])} ${pointText(t1[0])} ${cubicTo(t1)} ${cubicTo(t2)} Q ${pointText(top2[3])} ${pointText(rightTop)} L ${pointText(rightBottom)} Q ${pointText(bottom1[0])} ${pointText(b1[0])} ${cubicTo(b1)} ${cubicTo(b2)} Q ${pointText(bottom2[3])} ${pointText(leftBottom)} Z`;
    }
    case 'arrow': {
      const ratio = Math.max(0.08, Math.min(0.68, arrowRatio));
      const shaftTop = h * (0.5 - ratio / 2);
      const shaftBottom = h * (0.5 + ratio / 2);
      const headTop = Math.min(shaftTop, h * 0.08);
      const headBottom = Math.max(shaftBottom, h * 0.92);
      return roundedPolygonPath(
        `0,${shaftTop} ${w * 0.65},${shaftTop} ${w * 0.65},${headTop} ${w},${h * 0.5} ${w * 0.65},${headBottom} ${w * 0.65},${shaftBottom} 0,${shaftBottom}`,
        radius,
      );
    }
    case 'rightTriangle':
      return roundedPolygonPath(`0,0 ${w},${h} 0,${h}`, radius);
    case 'parallelogram':
      return roundedPolygonPath(
        `${w * 0.22},0 ${w},0 ${w * 0.78},${h} 0,${h}`,
        radius,
      );
    case 'trapezoid':
      return roundedPolygonPath(
        `${w * 0.22},0 ${w * 0.78},0 ${w},${h} 0,${h}`,
        radius,
      );
    case 'beveledRect':
      return roundedRectPath(w, h, radius);
    case 'cuboid': {
      const d = Math.min(w, h) * 0.26;
      return roundedPolygonPath(
        `0,${d} ${d},0 ${w},0 ${w},${h - d} ${w - d},${h} 0,${h}`,
        radius,
      );
    }
    case 'ellipsoid':
      return `M 0 ${h / 2} A ${w / 2} ${h / 2} 0 1 1 ${w} ${h / 2} A ${w / 2} ${h / 2} 0 1 1 0 ${h / 2} Z`;
    case 'cylinder': {
      const ry = Math.min(h * 0.18, w * 0.24);
      const rx = w / 2;
      return `M 0 ${ry} A ${rx} ${ry} 0 0 1 ${w} ${ry} V ${h - ry} A ${rx} ${ry} 0 0 1 0 ${h - ry} Z`;
    }
    case 'isoCuboid':
      return roundedPolygonPath(
        `${w / 2},0 ${w},${h * 0.25} ${w},${h * 0.75} ${w / 2},${h} 0,${h * 0.75} 0,${h * 0.25}`,
        radius,
      );
    default:
      return roundedRectPath(w, h, radius);
  }
}

/** Inner edges for the 3D shapes; returns null for flat shapes. */
export function shapeDetailPath(
  kind: ShapeKind,
  w: number,
  h: number,
  sides = 5,
): string | null {
  switch (kind) {
    case 'cuboid': {
      const d = Math.min(w, h) * 0.26;
      return `M 0 ${d} L ${w - d} ${d} L ${w - d} ${h} M ${w - d} ${d} L ${w} 0`;
    }
    case 'cylinder': {
      const ry = Math.min(h * 0.18, w * 0.24);
      const rx = w / 2;
      return `M 0 ${ry} A ${rx} ${ry} 0 1 1 ${w} ${ry} A ${rx} ${ry} 0 1 1 0 ${ry} Z`;
    }
    case 'isoCuboid':
      return `M ${w / 2} ${h / 2} L 0 ${h * 0.25} M ${w / 2} ${h / 2} L ${w} ${h * 0.25} M ${w / 2} ${h / 2} L ${w / 2} ${h}`;
    case 'prism': {
      const g = prismGeometry(w, h, sides);
      const parts = [`M ${pointList(g.top)} Z`];
      for (let i = 0; i < g.base; i += 1) {
        if (Math.sin(g.angles[i]) < -0.001) continue;
        parts.push(`M ${pointText(g.top[i])} L ${pointText(g.bottom[i])}`);
      }
      return parts.join(' ');
    }
    case 'nhedron':
      return polyhedronProjection(w, h, sides)
        .edges.map(([a, b]) => `M ${pointText(a)} L ${pointText(b)}`)
        .join(' ');
    case 'scroll': {
      const g = scrollMetrics(w, h);
      const { curlCurveC1, curlCurveC2 } = g;
      const capArc = `M ${g.rollX + g.rollR} 0 A ${g.rollR} ${g.rollR} 0 0 1 ${g.rollX + g.rollR} ${g.rollH} H ${g.rollRight - g.rollR}`;
      const curlTopEdge = `M ${g.rollX + g.rollR * 0.88} ${g.rollCenterY} H ${g.rollX + g.rollR * 2}`;
      const curlInner = `M ${g.curlCx} ${g.curlTop} C ${pointText(curlCurveC1)} ${pointText(curlCurveC2)} ${g.curlCx} ${g.curlCy} H ${g.sheetLeft} V ${g.curlTop}`;
      return `${capArc} ${curlTopEdge} ${curlInner}`;
    }
    case 'scrollHorizontal': {
      const g = scrollHorizontalMetrics(w, h);
      const leftRoll = `M ${g.bodyX} ${g.tailTop} V ${g.bandStartY} C ${pointText(g.leftCurveC1)} ${pointText(g.leftCurveC2)} ${pointText(g.leftCurveEnd)}`;
      const rightRoll = `M ${g.bodyRight} ${g.tailTop} V ${g.bandStartY} C ${pointText(g.rightCurveC1)} ${pointText(g.rightCurveC2)} ${pointText(g.rightCurveEnd)}`;
      return `${leftRoll} ${rightRoll}`;
    }
    case 'beveledRect': {
      const b = Math.min(w, h) * 0.08;
      return `M ${b} ${b} H ${w - b} V ${h - b} H ${b} Z M 0 0 L ${b} ${b} M ${w} 0 L ${w - b} ${b} M ${w} ${h} L ${w - b} ${h - b} M 0 ${h} L ${b} ${h - b}`;
    }
    default:
      return null;
  }
}

/** Translucent light and dark faces that shade 3D and beveled shapes. */
export function shapeShadePaths(
  kind: ShapeKind,
  w: number,
  h: number,
  sides = 5,
): { d: string; fill: string }[] {
  switch (kind) {
    case 'cuboid': {
      const d = Math.min(w, h) * 0.26;
      return [
        { d: `M 0 ${d} L ${d} 0 L ${w} 0 L ${w - d} ${d} Z`, fill: 'rgba(255,255,255,0.22)' },
        {
          d: `M ${w - d} ${d} L ${w} 0 L ${w} ${h - d} L ${w - d} ${h} Z`,
          fill: 'rgba(0,0,0,0.18)',
        },
      ];
    }
    case 'isoCuboid':
      return [
        {
          d: `M ${w / 2} 0 L ${w} ${h * 0.25} L ${w / 2} ${h / 2} L 0 ${h * 0.25} Z`,
          fill: 'rgba(255,255,255,0.22)',
        },
        {
          d: `M ${w / 2} ${h / 2} L ${w} ${h * 0.25} L ${w} ${h * 0.75} L ${w / 2} ${h} Z`,
          fill: 'rgba(0,0,0,0.18)',
        },
        {
          d: `M 0 ${h * 0.25} L ${w / 2} ${h / 2} L ${w / 2} ${h} L 0 ${h * 0.75} Z`,
          fill: 'rgba(0,0,0,0.08)',
        },
      ];
    case 'cylinder': {
      const ry = Math.min(h * 0.18, w * 0.24);
      const rx = w / 2;
      const bx = w * 0.68;
      return [
        {
          d: `M ${bx} ${ry} L ${w} ${ry} L ${w} ${h - ry} Q ${w * 0.84} ${h} ${bx} ${h - ry} Z`,
          fill: 'rgba(0,0,0,0.16)',
        },
        {
          d: `M 0 ${ry} A ${rx} ${ry} 0 1 1 ${w} ${ry} A ${rx} ${ry} 0 1 1 0 ${ry} Z`,
          fill: 'rgba(255,255,255,0.22)',
        },
      ];
    }
    case 'scroll': {
      const g = scrollMetrics(w, h);
      const curlGray = [
        `M ${g.curlCx} ${g.curlTop}`,
        `A ${g.curlRx} ${g.curlRy} 0 1 0 ${g.curlCx + g.curlRx} ${g.curlCy}`,
        `L ${g.curlCx} ${g.curlCy}`,
        `C ${pointText(g.curlCurveC2)} ${pointText(g.curlCurveC1)} ${g.curlCx} ${g.curlTop}`,
        'Z',
      ].join(' ');
      return [
        {
          d: ellipsePath(g.topBlobCx, g.topBlobCy, g.topBlobRx, g.topBlobRy),
          fill: 'rgba(0,0,0,0.2)',
        },
        { d: curlGray, fill: 'rgba(0,0,0,0.2)' },
      ];
    }
    case 'scrollHorizontal': {
      const g = scrollHorizontalMetrics(w, h);
      const leftBand = [
        `M ${g.bodyX} ${g.bodyBottom}`,
        `H ${g.leftInnerX}`,
        `V ${g.leftCurveEnd[1]}`,
        `C ${pointText(g.leftCurveC2)} ${pointText(g.leftCurveC1)} ${g.bodyX} ${g.bandStartY}`,
        'Z',
      ].join(' ');
      const rightBand = [
        `M ${g.bodyRight} ${g.bodyBottom}`,
        `H ${g.rightInnerX}`,
        `V ${g.rightCurveEnd[1]}`,
        `C ${pointText(g.rightCurveC2)} ${pointText(g.rightCurveC1)} ${g.bodyRight} ${g.bandStartY}`,
        'Z',
      ].join(' ');
      return [
        { d: leftBand, fill: 'rgba(0,0,0,0.2)' },
        { d: rightBand, fill: 'rgba(0,0,0,0.2)' },
      ];
    }
    case 'ellipsoid': {
      const cx = w / 2;
      const cy = h / 2;
      const rx = w / 2;
      const ry = h / 2;
      const pt = (deg: number, scale: number) => {
        const a = (deg * Math.PI) / 180;
        return `${(cx + Math.cos(a) * rx * scale).toFixed(2)} ${(cy + Math.sin(a) * ry * scale).toFixed(2)}`;
      };
      const ellipse = (ex: number, ey: number, erx: number, ery: number) =>
        `M ${(ex - erx).toFixed(2)} ${ey.toFixed(2)} A ${erx.toFixed(2)} ${ery.toFixed(2)} 0 1 1 ${(ex + erx).toFixed(2)} ${ey.toFixed(2)} A ${erx.toFixed(2)} ${ery.toFixed(2)} 0 1 1 ${(ex - erx).toFixed(2)} ${ey.toFixed(2)} Z`;
      return [
        {
          d: `M ${pt(15, 0.93)} A ${rx * 0.93} ${ry * 0.93} 0 0 1 ${pt(152, 0.93)} A ${rx * 0.98} ${ry * 0.68} 0 0 0 ${pt(15, 0.93)} Z`,
          fill: 'rgba(0,0,0,0.16)',
        },
        {
          d: ellipse(w * 0.38, h * 0.31, w * 0.24, h * 0.18),
          fill: 'rgba(255,255,255,0.15)',
        },
        {
          d: ellipse(w * 0.31, h * 0.24, w * 0.09, h * 0.06),
          fill: 'rgba(255,255,255,0.24)',
        },
      ];
    }
    case 'prism': {
      const g = prismGeometry(w, h, sides);
      const out: { d: string; fill: string }[] = [];
      for (let i = 0; i < g.base; i += 1) {
        const next = (i + 1) % g.base;
        const mid = g.angles[i] + Math.PI / g.base;
        if (Math.sin(mid) < -0.001) continue;
        const light = (Math.cos(mid) + 1) / 2;
        const alpha = 0.07 + 0.15 * light;
        out.push({
          d: `M ${pointText(g.top[i])} L ${pointText(g.top[next])} L ${pointText(g.bottom[next])} L ${pointText(g.bottom[i])} Z`,
          fill: `rgba(0,0,0,${alpha.toFixed(3)})`,
        });
      }
      out.push({ d: `M ${pointList(g.top)} Z`, fill: 'rgba(255,255,255,0.22)' });
      return out;
    }
    case 'nhedron':
      return polyhedronProjection(w, h, sides).faces.map((face) => ({
        d: polygonPath(face.points),
        fill: face.fill,
      }));
    case 'beveledRect': {
      const b = Math.min(w, h) * 0.08;
      return [
        { d: `M 0 0 H ${w} L ${w - b} ${b} H ${b} Z`, fill: 'rgba(255,255,255,0.22)' },
        {
          d: `M ${w} 0 V ${h} L ${w - b} ${h - b} V ${b} Z`,
          fill: 'rgba(0,0,0,0.20)',
        },
        {
          d: `M ${w} ${h} H 0 L ${b} ${h - b} H ${w - b} Z`,
          fill: 'rgba(0,0,0,0.12)',
        },
        { d: `M 0 ${h} V 0 L ${b} ${b} V ${h - b} Z`, fill: 'rgba(0,0,0,0.06)' },
      ];
    }
    default:
      return [];
  }
}

/** SVG transform that mirrors a shape around its own box. */
export function shapeFlipTransform(
  flipX: boolean | undefined,
  flipY: boolean | undefined,
  w: number,
  h: number,
): string | undefined {
  if (!flipX && !flipY) return undefined;
  if (flipX && flipY) return `translate(${w} ${h}) scale(-1 -1)`;
  if (flipX) return `translate(${w} 0) scale(-1 1)`;
  return `translate(0 ${h}) scale(1 -1)`;
}

/** Stroke widths per point: pen pressure tapers, mouse stays at full size. */
export function strokeWidths(size: number, count: number, pressures?: number[]): number[] {
  if (!pressures || pressures.length !== count) {
    return Array.from({ length: count }, () => size);
  }
  return pressures.map((pressure) => pressureWidth(size, pressure));
}

/**
 * Closed outline for a variable-width stroke. SVG cannot vary stroke-width
 * along a path, so the ribbon is built from the two offset sides plus round
 * caps and filled with the stroke colour.
 */
export function strokeOutline(
  rawPoints: [number, number][],
  rawWidths: number[],
): string {
  if (!rawPoints.length) return '';
  if (rawPoints.length === 1) {
    const [x, y] = rawPoints[0];
    const r = Math.max(0.5, rawWidths[0] / 2);
    return `M ${x - r} ${y} A ${r} ${r} 0 1 0 ${x + r} ${y} A ${r} ${r} 0 1 0 ${x - r} ${y} Z`;
  }
  /* One smoothing pass removes the pen jitter that otherwise shows up as a
     saw-tooth edge in the filled ribbon. */
  const points: [number, number][] = [rawPoints[0]];
  const widths: number[] = [rawWidths[0]];
  for (let index = 1; index < rawPoints.length - 1; index += 1) {
    const previous = rawPoints[index - 1];
    const current = rawPoints[index];
    const next = rawPoints[index + 1];
    points.push([
      (previous[0] + current[0] * 2 + next[0]) / 4,
      (previous[1] + current[1] * 2 + next[1]) / 4,
    ]);
    widths.push(
      (rawWidths[index - 1] + rawWidths[index] * 2 + rawWidths[index + 1]) / 4,
    );
  }
  points.push(rawPoints[rawPoints.length - 1]);
  widths.push(rawWidths[rawWidths.length - 1]);
  const count = points.length;
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    const previous = points[Math.max(0, i - 1)];
    const next = points[Math.min(count - 1, i + 1)];
    let tx = next[0] - previous[0];
    let ty = next[1] - previous[1];
    const length = Math.hypot(tx, ty);
    if (length < 1e-6) {
      tx = 0;
      ty = 0;
    } else {
      tx /= length;
      ty /= length;
    }
    const nx = -ty;
    const ny = tx;
    const half = Math.max(0.4, widths[i] / 2);
    const [x, y] = points[i];
    left.push([x + nx * half, y + ny * half]);
    right.push([x - nx * half, y - ny * half]);
  }
  const start = left[0];
  const rStart = Math.max(0.4, widths[0] / 2);
  const rEnd = Math.max(0.4, widths[count - 1] / 2);
  let d = `M ${start[0]} ${start[1]}`;
  for (let i = 1; i < count; i++) {
    d += ` L ${left[i][0]} ${left[i][1]}`;
  }
  /* Sweep 0 bulges each cap outward; sweep 1 cuts a crescent into the stroke. */
  d += ` A ${rEnd} ${rEnd} 0 0 0 ${right[count - 1][0]} ${right[count - 1][1]}`;
  for (let i = count - 2; i >= 0; i--) {
    d += ` L ${right[i][0]} ${right[i][1]}`;
  }
  d += ` A ${rStart} ${rStart} 0 0 0 ${start[0]} ${start[1]} Z`;
  return d;
}

/** Smooth path through points, used for pen strokes. */
export function strokePath(points: [number, number][]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const [x, y] = points[0];
    return `M ${x} ${y} l 0.01 0`;
  }
  let d = `M ${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[i + 1];
    d += ` Q ${x1} ${y1} ${(x1 + x2) / 2} ${(y1 + y2) / 2}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last[0]} ${last[1]}`;
  return d;
}

export interface LineGeometry {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  bendX: number;
  bendY: number;
  startAngle: number;
  endAngle: number;
  points: [number, number][];
  path: string;
}

/**
 * Builds the SVG path and tangent directions for a line. Paths with
 * intermediate nodes curve through them; each node's mirroring decides whether
 * it stays smooth or becomes a corner.
 */
function lineGeometryBase(el: LineElement): LineGeometry {
  const x1 = el.x;
  const y1 = el.y;
  const x2 = el.x + el.w;
  const y2 = el.y + el.h;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) {
    return {
      x1,
      y1,
      x2,
      y2,
      bendX: x1,
      bendY: y1,
      startAngle: 0,
      endAngle: 0,
      points: [
        [x1, y1],
        [x2, y2],
      ],
      path: `M ${x1} ${y1} L ${x2} ${y2}`,
    };
  }
  const nx = -dy / len;
  const ny = dx / len;
  const nodes = el.nodes ?? [];

  if (nodes.length) {
    const anchors: [number, number][] = [
      [x1, y1],
      ...nodes.map(([nodeX, nodeY]) => [x1 + nodeX, y1 + nodeY] as [number, number]),
      [x2, y2],
    ];
    const first = anchors[0];
    const last = anchors[anchors.length - 1];
    const prev = anchors[anchors.length - 2];
    const next = anchors[1];

    {
      const tension = 0.28;
      const mirrors = el.nodeMirroring ?? [];
      const handles = anchors.map(
        (point, index): { in: [number, number]; out: [number, number] } => {
          if (index === 0) {
            const dx = anchors[1][0] - point[0];
            const dy = anchors[1][1] - point[1];
            return { in: [0, 0], out: [dx * tension, dy * tension] };
          }
          if (index === anchors.length - 1) {
            const dx = anchors[index - 1][0] - point[0];
            const dy = anchors[index - 1][1] - point[1];
            return { in: [dx * tension, dy * tension], out: [0, 0] };
          }
          const prevPoint = anchors[index - 1];
          const nextPoint = anchors[index + 1];
          const beforeX = prevPoint[0] - point[0];
          const beforeY = prevPoint[1] - point[1];
          const afterX = nextPoint[0] - point[0];
          const afterY = nextPoint[1] - point[1];
          const mirror = mirrors[index - 1] ?? 'free';
          /* A free node keeps the segments sharp; smooth and symmetric add
             tangents through it. */
          if (mirror === 'free') {
            return { in: [0, 0], out: [0, 0] };
          }
          const tangentX = nextPoint[0] - prevPoint[0];
          const tangentY = nextPoint[1] - prevPoint[1];
          const tangentLength = Math.hypot(tangentX, tangentY) || 1;
          const dirX = tangentX / tangentLength;
          const dirY = tangentY / tangentLength;
          const inLength =
            mirror === 'smooth'
              ? Math.hypot(beforeX, beforeY) * tension
              : tangentLength * tension;
          const outLength =
            mirror === 'smooth'
              ? Math.hypot(afterX, afterY) * tension
              : tangentLength * tension;
          return {
            in: [-dirX * inLength, -dirY * inLength],
            out: [dirX * outLength, dirY * outLength],
          };
        },
      );
      const radius = Math.max(0, el.cornerRadius ?? 0);
      const closed = !!el.closed;
      const count = anchors.length;
      const isCorner = (index: number) => {
        if (index === 0 || index === count - 1) return closed;
        return (mirrors[index - 1] ?? 'free') === 'free';
      };
      const trims = anchors.map((point, index) => {
        if (!closed && (index === 0 || index === count - 1)) return 0;
        if (radius <= 0 || !isCorner(index)) return 0;
        const prevPoint = anchors[(index - 1 + count) % count];
        const nextPoint = anchors[(index + 1) % count];
        const before = Math.hypot(prevPoint[0] - point[0], prevPoint[1] - point[1]);
        const after = Math.hypot(nextPoint[0] - point[0], nextPoint[1] - point[1]);
        return Math.min(radius, before / 2, after / 2);
      });
      const along = (
        from: [number, number],
        to: [number, number],
        amount: number,
      ): [number, number] => {
        const dx = to[0] - from[0];
        const dy = to[1] - from[1];
        const length = Math.hypot(dx, dy);
        if (length < 1e-6 || amount <= 0) return from;
        const t = amount / length;
        return [from[0] + dx * t, from[1] + dy * t];
      };
      const startPoint =
        trims[0] > 0 ? along(anchors[0], anchors[1], trims[0]) : anchors[0];
      const segments = closed ? count : count - 1;
      let path = `M ${startPoint[0]} ${startPoint[1]}`;
      for (let i = 0; i < segments; i += 1) {
        const p1 = anchors[i];
        const p2 = anchors[(i + 1) % count];
        const from =
          i === 0
            ? startPoint
            : trims[i] > 0
              ? along(p1, p2, trims[i])
              : p1;
        const cornerIndex = (i + 1) % count;
        const to =
          trims[cornerIndex] > 0
            ? along(p2, p1, trims[cornerIndex])
            : p2;
        const c1x = from[0] + handles[i].out[0];
        const c1y = from[1] + handles[i].out[1];
        const c2x = to[0] + handles[cornerIndex].in[0];
        const c2y = to[1] + handles[cornerIndex].in[1];
        path += ` C ${c1x} ${c1y} ${c2x} ${c2y} ${to[0]} ${to[1]}`;
        if (trims[cornerIndex] > 0 && (closed || cornerIndex < count - 1)) {
          const corner = anchors[cornerIndex];
          const nextAnchor = anchors[(cornerIndex + 1) % count];
          const after = along(corner, nextAnchor, trims[cornerIndex]);
          path += ` Q ${corner[0]} ${corner[1]} ${after[0]} ${after[1]}`;
        }
      }
      const startOut = handles[0].out;
      const endIn = handles[handles.length - 1].in;
      const startAngle =
        Math.hypot(startOut[0], startOut[1]) > 1e-6
          ? Math.atan2(startOut[1], startOut[0])
          : Math.atan2(next[1] - first[1], next[0] - first[0]);
      const endAngle =
        Math.hypot(endIn[0], endIn[1]) > 1e-6
          ? Math.atan2(-endIn[1], -endIn[0])
          : Math.atan2(last[1] - prev[1], last[0] - prev[0]);
      return {
        x1,
        y1,
        x2,
        y2,
        bendX: next[0],
        bendY: next[1],
        startAngle,
        endAngle,
        points: anchors,
        path,
      };
    }
  }

  const t = Math.max(0.06, Math.min(0.94, el.bendAt ?? 0.5));
  const bendX = x1 + dx * t + nx * el.curve * len * 0.5;
  const bendY = y1 + dy * t + ny * el.curve * len * 0.5;

  if (Math.abs(el.curve) > 1e-6) {
    return {
      x1,
      y1,
      x2,
      y2,
      bendX,
      bendY,
      startAngle: Math.atan2(bendY - y1, bendX - x1),
      endAngle: Math.atan2(y2 - bendY, x2 - bendX),
      points: [
        [x1, y1],
        [bendX, bendY],
        [x2, y2],
      ],
      path: `M ${x1} ${y1} Q ${bendX} ${bendY} ${x2} ${y2}`,
    };
  }

  return {
    x1,
    y1,
    x2,
    y2,
    bendX: x1 + dx / 2,
    bendY: y1 + dy / 2,
    startAngle: Math.atan2(dy, dx),
    endAngle: Math.atan2(dy, dx),
    points: [
      [x1, y1],
      [x2, y2],
    ],
    path: `M ${x1} ${y1} L ${x2} ${y2}`,
  };
}

export function lineGeometry(el: LineElement): LineGeometry {
  const geometry = lineGeometryBase(el);
  return el.closed ? { ...geometry, path: `${geometry.path} Z` } : geometry;
}

export function linePath(el: LineElement): string {
  return lineGeometry(el).path;
}

/**
 * Directions for arrowheads. With two heads they face each other; a single
 * head points outwards at its free end.
 */
export function lineArrowDirections(el: LineElement) {
  const g = lineGeometry(el);
  /* Both ends point away from the path, also when both heads are enabled. */
  return {
    start: g.startAngle + Math.PI,
    end: g.endAngle,
  };
}

export function lineHeadSize(width: number) {
  return Math.max(7, 6 + Math.max(0.5, width) * 1.55);
}

/** How far the stroke should stop before the tip so it sits inside the head. */
export function lineHeadInset(width: number, kind: LineHeadKind = 'triangle') {
  if (kind === 'none') return 0;
  const size = lineHeadSize(width);
  if (kind === 'round') return size * 0.18;
  return size * 0.72;
}

/**
 * The visible stroke path for a straight/curved line with arrowheads. Trimming
 * the ends keeps round line caps from poking past the arrow tip and makes the
 * head and shaft read as one shape. Node paths keep their full geometry.
 */
export function lineRenderPath(el: LineElement) {
  const g = lineGeometry(el);
  if (
    el.closed ||
    el.vectorPoint ||
    (!el.startArrow && !el.endArrow) ||
    (el.nodes?.length ?? 0) > 0
  ) {
    return g.path;
  }
  const dx = g.x2 - g.x1;
  const dy = g.y2 - g.y1;
  const length = Math.hypot(dx, dy);
  if (length < 0.01) return g.path;
  const maxInset = length * 0.42;
  const startInset = el.startArrow
    ? Math.min(maxInset, lineHeadInset(el.width, el.headKind))
    : 0;
  const endInset = el.endArrow
    ? Math.min(maxInset, lineHeadInset(el.width, el.headKind))
    : 0;
  const sx = g.x1 + Math.cos(g.startAngle) * startInset;
  const sy = g.y1 + Math.sin(g.startAngle) * startInset;
  const ex = g.x2 - Math.cos(g.endAngle) * endInset;
  const ey = g.y2 - Math.sin(g.endAngle) * endInset;
  if (Math.abs(el.curve) > 1e-6) {
    return `M ${sx} ${sy} Q ${g.bendX} ${g.bendY} ${ex} ${ey}`;
  }
  return `M ${sx} ${sy} L ${ex} ${ey}`;
}

export interface LineHeadGeometry {
  d: string;
  fill: boolean;
  strokeWidth: number;
  linecap: 'butt' | 'round';
}

/** Arrow/end shapes share the same tip and outward direction. */
export function lineHead(
  x: number,
  y: number,
  angle: number,
  size: number,
  kind: LineHeadKind = 'triangle',
  lineWidth = 1.5,
): LineHeadGeometry {
  const back = angle + Math.PI;
  /* No arrowhead: the line keeps its plain end. */
  if (kind === 'none') {
    return { d: '', fill: false, strokeWidth: 0, linecap: 'butt' };
  }
  if (kind === 'round') {
    const r = Math.max(2.2, size * 0.34);
    return {
      d: `M ${x - r} ${y} a ${r} ${r} 0 1 0 ${r * 2} 0 a ${r} ${r} 0 1 0 ${-r * 2} 0`,
      fill: true,
      strokeWidth: 0,
      linecap: 'round',
    };
  }
  if (kind === 'edge') {
    const across = angle + Math.PI / 2;
    const half = size * 0.52;
    const x1 = x + Math.cos(across) * half;
    const y1 = y + Math.sin(across) * half;
    const x2 = x + Math.cos(across + Math.PI) * half;
    const y2 = y + Math.sin(across + Math.PI) * half;
    return {
      d: `M ${x1} ${y1} L ${x2} ${y2}`,
      fill: false,
      strokeWidth: Math.max(1.2, lineWidth),
      linecap: 'butt',
    };
  }
  if (kind === 'chevron') {
    const spread = 0.7;
    const x1 = x + Math.cos(back - spread) * size;
    const y1 = y + Math.sin(back - spread) * size;
    const x2 = x + Math.cos(back + spread) * size;
    const y2 = y + Math.sin(back + spread) * size;
    return {
      d: `M ${x1} ${y1} L ${x} ${y} L ${x2} ${y2}`,
      fill: false,
      strokeWidth: Math.max(1.2, lineWidth),
      linecap: 'round',
    };
  }
  const spread = 0.5;
  const base = size * 1.02;
  const x1 = x + Math.cos(back - spread) * base;
  const y1 = y + Math.sin(back - spread) * base;
  const x2 = x + Math.cos(back + spread) * base;
  const y2 = y + Math.sin(back + spread) * base;
  return {
    d: `M ${x} ${y} L ${x1} ${y1} L ${x2} ${y2} Z`,
    fill: true,
    strokeWidth: 0,
    linecap: 'round',
  };
}

export type AnchorId = 'tl' | 't' | 'tr' | 'r' | 'br' | 'b' | 'bl' | 'l';

export const ANCHOR_IDS: AnchorId[] = ['tl', 't', 'tr', 'r', 'br', 'b', 'bl', 'l'];

/** Position of one of the eight anchors around an element's bounds. */
export function anchorPoint(
  bounds: { x: number; y: number; w: number; h: number },
  anchor: AnchorId,
) {
  const x =
    anchor === 'tl' || anchor === 'bl' || anchor === 'l'
      ? bounds.x
      : anchor === 'tr' || anchor === 'br' || anchor === 'r'
        ? bounds.x + bounds.w
        : bounds.x + bounds.w / 2;
  const y =
    anchor === 'tl' || anchor === 'tr' || anchor === 't'
      ? bounds.y
      : anchor === 'bl' || anchor === 'br' || anchor === 'b'
        ? bounds.y + bounds.h
        : bounds.y + bounds.h / 2;
  return { x, y };
}

export function connectionGeometry(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  fromAnchor?: AnchorId,
  toAnchor?: AnchorId,
) {
  const start = fromAnchor ? anchorPoint(a, fromAnchor) : { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const end = toAnchor ? anchorPoint(b, toAnchor) : { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const ax = start.x;
  const ay = start.y;
  const bx = end.x;
  const by = end.y;
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy) || 1;
  const curve = Math.min(120, dist * 0.35);
  const c1x = ax + dx * 0.25;
  const c1y = ay + dy * 0.25 - curve;
  const c2x = ax + dx * 0.75;
  const c2y = ay + dy * 0.75 - curve;
  return {
    ax,
    ay,
    bx,
    by,
    d: `M ${ax} ${ay} C ${c1x} ${c1y} ${c2x} ${c2y} ${bx} ${by}`,
  };
}
