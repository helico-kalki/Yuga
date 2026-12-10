import type { Tri } from './geometry';
import type { FormMaterial, FormSliceSettings } from './types';

export type Point2 = [number, number];
export type Segment2 = [Point2, Point2];

export interface SliceLayer {
  z: number;
  loops: Point2[][];
  infill: Segment2[];
}

export interface SliceStats {
  layers: number;
  pathMm: number;
  filamentMm: number;
  massG: number;
  cost: number;
  seconds: number;
  height: number;
}

export const MATERIALS: Record<
  FormMaterial,
  { density: number; nozzleTemp: number; bedTemp: number; label: string }
> = {
  PLA: { density: 1.24, nozzleTemp: 210, bedTemp: 60, label: 'PLA' },
  PETG: { density: 1.27, nozzleTemp: 235, bedTemp: 80, label: 'PETG' },
  ABS: { density: 1.04, nozzleTemp: 250, bedTemp: 100, label: 'ABS' },
};

const FILAMENT_RADIUS = 1.75 / 2;
const FILAMENT_AREA = Math.PI * FILAMENT_RADIUS * FILAMENT_RADIUS;
const CELL = 0.05; // 50 µm grid; neighbours are checked too, so rounding is safe
const SNAP = CELL * 1.5;

const distance = (a: Point2, b: Point2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function planeSegments(tris: Tri[], z: number): Segment2[] {
  const segments: Segment2[] = [];
  for (const tri of tris) {
    const points = [tri.a, tri.b, tri.c];
    const dist = points.map((p) => p.z - z);
    if ((dist[0] > 0 && dist[1] > 0 && dist[2] > 0) || (dist[0] < 0 && dist[1] < 0 && dist[2] < 0))
      continue;
    const hits: Point2[] = [];
    const push = (p: Point2) => {
      if (!hits.some((q) => Math.abs(q[0] - p[0]) < 1e-4 && Math.abs(q[1] - p[1]) < 1e-4))
        hits.push(p);
    };
    for (let i = 0; i < 3; i += 1) {
      const j = (i + 1) % 3;
      const di = dist[i];
      const dj = dist[j];
      if ((di > 0 && dj <= 0) || (di <= 0 && dj > 0)) {
        const t = di / (di - dj);
        push([
          points[i].x + (points[j].x - points[i].x) * t,
          points[i].y + (points[j].y - points[i].y) * t,
        ]);
      }
    }
    if (hits.length >= 2) segments.push([hits[0], hits[1]]);
  }
  return segments;
}

/** Join the loose plane segments into closed contour loops. */
function chainLoops(segments: Segment2[]): Point2[][] {
  if (!segments.length) return [];
  const bucketKey = (p: Point2) => `${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`;
  const buckets = new Map<string, number[]>();
  segments.forEach((segment, index) => {
    for (const point of segment) {
      const key = bucketKey(point);
      const list = buckets.get(key);
      if (list) list.push(index);
      else buckets.set(key, [index]);
    }
  });
  const near = (point: Point2) => {
    const gx = Math.floor(point[0] / CELL);
    const gy = Math.floor(point[1] / CELL);
    const found = new Set<number>();
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (const index of buckets.get(`${gx + dx},${gy + dy}`) ?? []) {
          const [a, b] = segments[index];
          if (distance(a, point) <= SNAP || distance(b, point) <= SNAP) found.add(index);
        }
      }
    }
    return [...found];
  };
  const used = new Uint8Array(segments.length);
  const loops: Point2[][] = [];
  for (let start = 0; start < segments.length; start += 1) {
    if (used[start]) continue;
    used[start] = 1;
    const first = segments[start][0];
    let current = segments[start][1];
    const loop: Point2[] = [first, current];
    let guard = segments.length + 2;
    while (distance(current, first) > SNAP && guard > 0) {
      guard -= 1;
      const next = near(current).find((index) => !used[index]);
      if (next === undefined) break;
      used[next] = 1;
      const [p, q] = segments[next];
      const other = distance(p, current) <= distance(q, current) ? q : p;
      if (distance(other, first) <= SNAP) break;
      loop.push(other);
      current = other;
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}

/** Scanline infill inside the contours; rotates 45° on every second layer. */
function hatch(loops: Point2[][], spacing: number, angle: number): Segment2[] {
  if (spacing <= 0 || !loops.length) return [];
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const rotate = ([x, y]: Point2): Point2 => [x * cos - y * sin, x * sin + y * cos];
  const unrotate = ([x, y]: Point2): Point2 => [x * cos + y * sin, -x * sin + y * cos];
  const polygons = loops.map((loop) => loop.map(rotate));
  let minY = Infinity;
  let maxY = -Infinity;
  for (const loop of polygons) {
    for (const [, y] of loop) {
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  if (!Number.isFinite(minY)) return [];
  const out: Segment2[] = [];
  const limit = 4000;
  for (let y = minY + spacing / 2; y < maxY; y += spacing) {
    const hits: number[] = [];
    for (const loop of polygons) {
      for (let i = 0; i < loop.length; i += 1) {
        const a = loop[i];
        const b = loop[(i + 1) % loop.length];
        if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
          const t = (y - a[1]) / (b[1] - a[1]);
          hits.push(a[0] + (b[0] - a[0]) * t);
        }
      }
    }
    hits.sort((left, right) => left - right);
    for (let i = 0; i + 1 < hits.length; i += 2) {
      if (hits[i + 1] - hits[i] < 0.05) continue;
      out.push([unrotate([hits[i], y]), unrotate([hits[i + 1], y])]);
      if (out.length > limit) return out;
    }
  }
  return out;
}

export function sliceModel(tris: Tri[], settings: FormSliceSettings): SliceLayer[] {
  if (!tris.length) return [];
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const tri of tris) {
    for (const point of [tri.a, tri.b, tri.c]) {
      minZ = Math.min(minZ, point.z);
      maxZ = Math.max(maxZ, point.z);
    }
  }
  const height = Math.max(0.05, Math.min(1.2, settings.layerHeight));
  const count = Math.max(1, Math.min(700, Math.ceil((maxZ - minZ) / height)));
  const nozzle = Math.max(0.1, settings.nozzle);
  const infill = Math.max(0, Math.min(100, settings.infill));
  const spacing = infill > 0 ? Math.max(0.6, (nozzle * 2) / (infill / 100)) : 0;
  const layers: SliceLayer[] = [];
  for (let i = 0; i < count; i += 1) {
    const z = minZ + (i + 0.5) * height;
    const loops = chainLoops(planeSegments(tris, z));
    const angle = (i % 2 ? 45 : -45) * (Math.PI / 180);
    layers.push({ z, loops, infill: hatch(loops, spacing, angle) });
  }
  return layers;
}

const loopLength = (loop: Point2[]) => {
  let length = 0;
  for (let i = 0; i < loop.length; i += 1) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    length += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return length;
};

export function sliceStats(layers: SliceLayer[], settings: FormSliceSettings): SliceStats {
  const material = MATERIALS[settings.material];
  let pathMm = 0;
  let loops = 0;
  for (const layer of layers) {
    for (const loop of layer.loops) {
      pathMm += loopLength(loop);
      loops += 1;
    }
    for (const [a, b] of layer.infill) pathMm += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const extrusionMm = ((settings.nozzle * settings.layerHeight) / FILAMENT_AREA) * pathMm;
  const massG = (FILAMENT_AREA * extrusionMm * material.density) / 1000;
  const perimeterMm = layers.reduce(
    (sum, layer) => sum + layer.loops.reduce((inner, loop) => inner + loopLength(loop), 0),
    0,
  );
  const infillMm = Math.max(0, pathMm - perimeterMm);
  const seconds =
    perimeterMm / 38 + infillMm / 52 + loops * 1.4 + layers.length * 1.1;
  return {
    layers: layers.length,
    pathMm,
    filamentMm: extrusionMm,
    massG,
    cost: (massG / 1000) * settings.pricePerKg,
    seconds,
    height: layers.length * settings.layerHeight,
  };
}

export function formatMass(grams: number) {
  return grams >= 1000 ? `${(grams / 1000).toFixed(2)} kg` : `${grams.toFixed(1)} g`;
}

export function formatTime(seconds: number) {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours > 0) return `${hours} h ${String(minutes).padStart(2, '0')} min`;
  const rest = total % 60;
  if (minutes > 0) return `${minutes} min ${String(rest).padStart(2, '0')} s`;
  return `${rest} s`;
}

export function sliceGcode(
  layers: SliceLayer[],
  settings: FormSliceSettings,
  title = 'Yuga 3D',
): string {
  const material = MATERIALS[settings.material];
  const extrusionPerMm = (settings.nozzle * settings.layerHeight) / FILAMENT_AREA;
  const lines: string[] = [];
  const stats = sliceStats(layers, settings);
  let e = 0;
  const move = (x: number, y: number, feed: number) =>
    lines.push(`G1 X${x.toFixed(2)} Y${y.toFixed(2)} E${e.toFixed(4)} F${feed}`);
  const travel = (x: number, y: number) => lines.push(`G0 X${x.toFixed(2)} Y${y.toFixed(2)} F7200`);
  const extrude = (a: Point2, b: Point2, feed: number) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 0.01) return;
    e += length * extrusionPerMm;
    move(b[0], b[1], feed);
  };

  lines.push(
    `; ${title}`,
    `; Yuga 3D — ${settings.material}, ${settings.layerHeight} mm, ${settings.infill}% Infill`,
    `; ${stats.layers} Schichten · ${(stats.filamentMm / 1000).toFixed(2)} m Filament · ${formatMass(stats.massG)}`,
    '; Projektion: Marlin (absolute E, mm)',
    'M82',
    'G21',
    'G90',
    `M104 S${material.nozzleTemp}`,
    `M140 S${material.bedTemp}`,
    'G28',
    'G92 E0',
    'G1 Z5 F600',
    `M109 S${material.nozzleTemp}`,
    `M190 S${material.bedTemp}`,
    'G1 X0 Y0 F6000',
  );

  layers.forEach((layer, index) => {
    if (!layer.loops.length) return;
    lines.push(`;LAYER:${index}`, `G0 Z${layer.z.toFixed(2)} F600`);
    for (const loop of layer.loops) {
      const start = loop[0];
      travel(start[0], start[1]);
      move(start[0], start[1], 2400);
      for (let i = 1; i < loop.length; i += 1) extrude(loop[i - 1], loop[i], 2400);
      extrude(loop[loop.length - 1], start, 2400);
    }
    for (const [a, b] of layer.infill) {
      travel(a[0], a[1]);
      move(a[0], a[1], 3600);
      extrude(a, b, 3600);
    }
  });

  lines.push(
    '; Ende',
    'M104 S0',
    'M140 S0',
    'G91',
    'G1 Z10 F600',
    'G90',
    'G28 X Y',
    'M84',
  );
  return lines.join('\n');
}

export function drawSlicePreview(
  canvas: HTMLCanvasElement,
  layers: SliceLayer[],
  index: number,
  settings: FormSliceSettings,
) {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(40, rect.width);
  const height = Math.max(40, rect.height);
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const style = getComputedStyle(canvas);
  const read = (name: string, fallback: string) =>
    style.getPropertyValue(name).trim() || fallback;
  const accent = read('--accent', '#8B9DFF');
  const dim = read('--dim', '#8a8f99');
  const line = read('--line-strong', 'rgba(255,255,255,0.16)');

  // Fit the plate plus model footprint.
  let minX = -110;
  let maxX = 110;
  let minY = -110;
  let maxY = 110;
  for (const layer of layers) {
    for (const loop of layer.loops) {
      for (const [x, y] of loop) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
  }
  const spanX = Math.max(20, maxX - minX);
  const spanY = Math.max(20, maxY - minY);
  const scale = Math.min((width - 24) / spanX, (height - 24) / spanY);
  const cx = width / 2 - ((minX + maxX) / 2) * scale;
  const cy = height / 2 + ((minY + maxY) / 2) * scale;
  const px = (x: number) => cx + x * scale;
  const py = (y: number) => cy - y * scale;

  ctx.strokeStyle = line;
  ctx.lineWidth = 1;
  ctx.strokeRect(px(-110), py(110), 220 * scale, 220 * scale);

  const layer = layers[index];
  if (!layer) {
    ctx.fillStyle = dim;
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Keine Schicht', width / 2, height / 2);
    return;
  }
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(1, settings.nozzle * scale);
  ctx.lineJoin = 'round';
  for (const loop of layer.loops) {
    ctx.beginPath();
    ctx.moveTo(px(loop[0][0]), py(loop[0][1]));
    for (let i = 1; i < loop.length; i += 1) ctx.lineTo(px(loop[i][0]), py(loop[i][1]));
    ctx.closePath();
    ctx.stroke();
  }
  ctx.strokeStyle = dim;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1;
  for (const [a, b] of layer.infill) {
    ctx.beginPath();
    ctx.moveTo(px(a[0]), py(a[1]));
    ctx.lineTo(px(b[0]), py(b[1]));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
