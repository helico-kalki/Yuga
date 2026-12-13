/**
 * Pixel operations behind the Pics editor (Kalki-inspired).
 * Everything works on plain 2D canvases so it stays dependency free.
 *
 * The heavy effects (blur, convolution, unsharp, edges) run in Rust compiled
 * to WebAssembly (`pix-rs`). The JavaScript versions below stay as the
 * fallback while the module loads or when it cannot load.
 */

import { wasmBoxBlur, wasmConvolve, wasmEdges, wasmUnsharp } from './wasm';

export type Point = { x: number; y: number };

/** How a path node connects to its neighbours. */
export type NodeMode = 'straight' | 'spline' | 'bezier';

export type PathNode = {
  x: number;
  y: number;
  mode: NodeMode;
  /** Absolute bezier control points; only used by `bezier` nodes. */
  hIn?: Point;
  hOut?: Point;
};

export type Selection = {
  kind: 'rect' | 'ellipse' | 'lasso' | 'mask' | 'path';
  x: number;
  y: number;
  w: number;
  h: number;
  /** Outline in image pixels (rect corners or lasso points). */
  points: Point[];
  /** Editable nodes of a `path` selection. */
  nodes?: PathNode[];
  /** Magic wand pixels: one byte per image pixel, 1 = selected. */
  mask?: Uint8Array;
  maskW?: number;
  maskH?: number;
};

export type EffectId =
  | 'invert'
  | 'blur'
  | 'smooth'
  | 'sharpen'
  | 'unsharp'
  | 'detail'
  | 'emboss'
  | 'findEdges'
  | 'contour'
  | 'edgeEnhance'
  | 'halftone';

export const EFFECTS: { id: EffectId; label: string }[] = [
  { id: 'invert', label: 'Invertieren' },
  { id: 'blur', label: 'Weichzeichnen' },
  { id: 'smooth', label: 'Glätten' },
  { id: 'sharpen', label: 'Schärfen' },
  { id: 'unsharp', label: 'Unscharf maskieren' },
  { id: 'detail', label: 'Detail' },
  { id: 'emboss', label: 'Relief' },
  { id: 'findEdges', label: 'Kanten finden' },
  { id: 'contour', label: 'Konturen' },
  { id: 'edgeEnhance', label: 'Kanten betonen' },
  { id: 'halftone', label: 'Halbtonraster' },
];

export const PIC_COLORS = [
  '#000000', '#202020', '#404040', '#808080', '#c8c8c8', '#ffffff',
  '#ff0000', '#ff5000', '#ffa500', '#ffff00', '#cdff00', '#00ff00',
  '#00ffaf', '#00ffff', '#55aaff', '#0030ff', '#5a00ff', '#a000ff',
  '#ff00ff', '#ff0080', '#640000', '#009696', '#008000',
  '#008050', '#005a80', '#000080', '#6e006e', '#ff8080',
  '#ffb46e', '#ffd25a', '#dce180', '#a0ff80', '#96ffff', '#8096ff',
  '#d280ff', '#ff80f0', '#ff80b4', '#ffd2aa', '#804623', '#321e14',
];

/** Parsed colour, alpha 0–1. */
export type Rgba = [number, number, number, number];

export function parseColor(color: string): Rgba {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return [r, g, b, a / 255];
}

export function rgba(color: string, alpha: number): string {
  const [r, g, b, a] = parseColor(color);
  return `rgba(${r}, ${g}, ${b}, ${a * alpha})`;
}

export const createCanvas = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
};

export const fillCanvas = (canvas: HTMLCanvasElement, color: string) => {
  const ctx = canvas.getContext('2d')!;
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
};

/* ---------------------------------------------------------------- *
 * Selection
 * ---------------------------------------------------------------- */

export const selectionFromPoints = (
  kind: Selection['kind'],
  points: Point[],
): Selection => {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  if (!Number.isFinite(minX)) return { kind, x: 0, y: 0, w: 0, h: 0, points: [] };
  return {
    kind,
    x: Math.floor(minX),
    y: Math.floor(minY),
    w: Math.ceil(maxX - minX),
    h: Math.ceil(maxY - minY),
    points,
  };
};

/** Bounding box of editable path nodes, as a `path` selection. */
export function selectionFromNodes(nodes: PathNode[]): Selection {
  const base = selectionFromPoints('path', nodes.map((n) => ({ x: n.x, y: n.y })));
  return { ...base, nodes };
}

/**
 * Builds the path through editable nodes. `straight` joins with lines,
 * `spline` uses Catmull-Rom tangents, and `bezier` uses explicit handles when
 * they exist (falling back to the same smooth tangents).
 */
export function pathFromNodes(nodes: PathNode[]) {
  const path = new Path2D();
  if (nodes.length < 2) return path;
  const closed = nodes.length > 2;
  const at = (index: number) => nodes[(index + nodes.length) % nodes.length];
  const tangent = (index: number) => {
    const prev = at(index - 1);
    const next = at(index + 1);
    return { x: (next.x - prev.x) / 6, y: (next.y - prev.y) / 6 };
  };
  path.moveTo(nodes[0].x, nodes[0].y);
  const last = closed ? nodes.length : nodes.length - 1;
  for (let i = 0; i < last; i += 1) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    if (a.mode === 'straight' && b.mode === 'straight') {
      path.lineTo(b.x, b.y);
      continue;
    }
    let c1: Point;
    let c2: Point;
    if (a.mode === 'bezier' && a.hOut) c1 = a.hOut;
    else {
      const t = tangent(i);
      c1 = { x: a.x + t.x, y: a.y + t.y };
    }
    if (b.mode === 'bezier' && b.hIn) c2 = b.hIn;
    else {
      const t = tangent((i + 1) % nodes.length);
      c2 = { x: b.x - t.x, y: b.y - t.y };
    }
    path.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, b.x, b.y);
  }
  if (closed) path.closePath();
  return path;
}

export function pointInSelection(sel: Selection, point: Point) {
  if (point.x < sel.x || point.y < sel.y) return false;
  if (point.x > sel.x + sel.w || point.y > sel.y + sel.h) return false;
  if (sel.kind === 'mask') {
    const x = Math.floor(point.x);
    const y = Math.floor(point.y);
    if (!sel.mask || x < 0 || y < 0 || x >= (sel.maskW ?? 0) || y >= (sel.maskH ?? 0)) {
      return false;
    }
    return !!sel.mask[y * (sel.maskW ?? 0) + x];
  }
  if (sel.kind === 'rect') return true;
  if (sel.kind === 'ellipse') {
    const rx = Math.max(0.5, sel.w / 2);
    const ry = Math.max(0.5, sel.h / 2);
    const dx = (point.x - (sel.x + rx)) / rx;
    const dy = (point.y - (sel.y + ry)) / ry;
    return dx * dx + dy * dy <= 1;
  }
  if (sel.points.length < 3) return false;
  let inside = false;
  for (let i = 0, j = sel.points.length - 1; i < sel.points.length; j = i++) {
    const a = sel.points[i];
    const b = sel.points[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/** Moves a selection outline, keeping its kind and lasso points. */
export function translateSelection(sel: Selection, dx: number, dy: number): Selection {
  if (sel.kind === 'mask' && sel.mask) {
    return shiftMask(sel, Math.round(dx), Math.round(dy));
  }
  return {
    ...sel,
    x: Math.round(sel.x + dx),
    y: Math.round(sel.y + dy),
    points: sel.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
    nodes: sel.nodes?.map((n) => ({
      ...n,
      x: n.x + dx,
      y: n.y + dy,
      hIn: n.hIn ? { x: n.hIn.x + dx, y: n.hIn.y + dy } : undefined,
      hOut: n.hOut ? { x: n.hOut.x + dx, y: n.hOut.y + dy } : undefined,
    })),
  };
}

function boundsOf(mask: Uint8Array, width: number, height: number) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function shiftMask(sel: Selection, dx: number, dy: number): Selection {
  const width = sel.maskW ?? 0;
  const height = sel.maskH ?? 0;
  const next = new Uint8Array(width * height);
  const source = sel.mask!;
  for (let y = 0; y < height; y++) {
    const ty = y + dy;
    if (ty < 0 || ty >= height) continue;
    for (let x = 0; x < width; x++) {
      if (!source[y * width + x]) continue;
      const tx = x + dx;
      if (tx < 0 || tx >= width) continue;
      next[ty * width + tx] = 1;
    }
  }
  const bounds = boundsOf(next, width, height);
  if (bounds.x === width) return { ...sel, mask: next, points: [], w: 0, h: 0 };
  return {
    ...sel,
    ...bounds,
    mask: next,
    points: [],
  };
}

/**
 * Magic wand: flood-selects the pixels that match the clicked colour within
 * `tolerance` (0–255 per channel distance). Shift-click unions with `previous`.
 */
/** Slider maximum for the magic wand; at this value it selects everything. */
export const WAND_TOLERANCE_MAX = 160;

export function magicSelection(
  canvas: HTMLCanvasElement,
  point: Point,
  tolerance: number,
  previous?: Selection | null,
): Selection | null {
  const { width, height } = canvas;
  const sx = Math.floor(point.x);
  const sy = Math.floor(point.y);
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return null;
  const data = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
  const start = (sy * width + sx) * 4;
  const target = [data[start], data[start + 1], data[start + 2], data[start + 3]];
  const tol = Math.max(0, tolerance) * Math.max(0, tolerance) * 4;
  /* At the slider maximum the wand stops comparing colours and takes every
     pixel of the image (Shift still unions with the previous mask). */
  const everything = tolerance >= WAND_TOLERANCE_MAX;
  const mask = new Uint8Array(width * height);
  const stack = [sx, sy];
  while (stack.length) {
    const y = stack.pop()!;
    const x = stack.pop()!;
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const index = y * width + x;
    if (mask[index]) continue;
    const i = index * 4;
    const dr = data[i] - target[0];
    const dg = data[i + 1] - target[1];
    const db = data[i + 2] - target[2];
    const da = data[i + 3] - target[3];
    if (!everything && dr * dr + dg * dg + db * db + da * da > tol) continue;
    mask[index] = 1;
    stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
  }
  if (previous?.kind === 'mask' && previous.mask && previous.maskW === width && previous.maskH === height) {
    for (let i = 0; i < mask.length; i++) if (previous.mask[i]) mask[i] = 1;
  }
  const bounds = boundsOf(mask, width, height);
  if (bounds.x === width) return null;
  return { kind: 'mask', ...bounds, points: [], mask, maskW: width, maskH: height };
}

export type SelectionCombine = 'replace' | 'add' | 'subtract' | 'cut' | 'xor';

/** Rasterises any selection kind so different shapes can be combined. */
function selectionToMask(
  sel: Selection,
  width: number,
  height: number,
): Uint8Array {
  if (sel.kind === 'mask' && sel.mask && sel.maskW === width && sel.maskH === height) {
    return sel.mask;
  }
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fill(selectionPath(sel));
  const data = ctx.getImageData(0, 0, width, height).data;
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i += 1) {
    if (data[i * 4 + 3] > 8) mask[i] = 1;
  }
  return mask;
}

/**
 * Merges a freshly drawn selection with the previous one. `cut` keeps the
 * overlap (the selection intersection); `xor` keeps everything but the overlap.
 */
export function combineSelection(
  previous: Selection | null,
  next: Selection,
  mode: SelectionCombine,
  width: number,
  height: number,
): Selection | null {
  if (!previous || mode === 'replace') return next;
  const a = selectionToMask(previous, width, height);
  const b = selectionToMask(next, width, height);
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i += 1) {
    if (mode === 'add') mask[i] = a[i] || b[i] ? 1 : 0;
    else if (mode === 'subtract') mask[i] = a[i] && !b[i] ? 1 : 0;
    else if (mode === 'cut') mask[i] = a[i] && b[i] ? 1 : 0;
    else mask[i] = a[i] !== b[i] ? 1 : 0;
  }
  const bounds = boundsOf(mask, width, height);
  if (bounds.x === width) return null;
  return { kind: 'mask', ...bounds, points: [], mask, maskW: width, maskH: height };
}

export type SelectionRect = { x: number; y: number; w: number; h: number };

/** Paints a mask selection into a canvas so it can be resampled. */
export function maskToCanvas(sel: Selection): HTMLCanvasElement | null {
  if (sel.kind !== 'mask' || !sel.mask) return null;
  const width = sel.maskW ?? 0;
  const height = sel.maskH ?? 0;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(width, height);
  for (let i = 0; i < sel.mask.length; i++) {
    if (!sel.mask[i]) continue;
    image.data[i * 4] = 255;
    image.data[i * 4 + 1] = 255;
    image.data[i * 4 + 2] = 255;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/**
 * Scales a selection from `origin` to `next`. Mask selections resample their
 * pixel mask, geometric ones map their outline/points.
 */
export function scaleSelection(
  sel: Selection,
  origin: SelectionRect,
  next: SelectionRect,
  maskCanvas?: HTMLCanvasElement | null,
): Selection {
  if (next.w < 1 || next.h < 1) return sel;
  if (sel.kind === 'mask' && sel.mask && maskCanvas) {
    const width = sel.maskW ?? 0;
    const height = sel.maskH ?? 0;
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(
      maskCanvas,
      origin.x,
      origin.y,
      origin.w,
      origin.h,
      next.x,
      next.y,
      next.w,
      next.h,
    );
    const data = ctx.getImageData(0, 0, width, height).data;
    const mask = new Uint8Array(width * height);
    for (let i = 0; i < mask.length; i++) {
      if (data[i * 4 + 3] > 8) mask[i] = 1;
    }
    const bounds = boundsOf(mask, width, height);
    if (bounds.x === width) return { ...sel, ...next, mask, points: [] };
    return { kind: 'mask', ...bounds, points: [], mask, maskW: width, maskH: height };
  }
  const sx = next.w / Math.max(1, origin.w);
  const sy = next.h / Math.max(1, origin.h);
  const map = (p: Point) => ({
    x: next.x + (p.x - origin.x) * sx,
    y: next.y + (p.y - origin.y) * sy,
  });
  return {
    ...sel,
    ...next,
    points: sel.points.map(map),
    nodes: sel.nodes?.map((n) => ({
      ...n,
      ...map(n),
      hIn: n.hIn ? map(n.hIn) : undefined,
      hOut: n.hOut ? map(n.hOut) : undefined,
    })),
  };
}

/**
 * Inverse of the selection over the whole image, as a mask selection.
 * The result is null when the whole image was already selected.
 */
export function invertSelectionToMask(
  sel: Selection,
  width: number,
  height: number,
): Selection | null {
  const mask = new Uint8Array(width * height);
  if (sel.kind === 'mask' && sel.mask) {
    const sw = sel.maskW ?? 0;
    const sh = sel.maskH ?? 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const inside = x < sw && y < sh && sel.mask[y * sw + x];
        mask[y * width + x] = inside ? 0 : 1;
      }
    }
  } else {
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fill(selectionPath(sel));
    const data = ctx.getImageData(0, 0, width, height).data;
    for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] > 8 ? 0 : 1;
  }
  const bounds = boundsOf(mask, width, height);
  if (bounds.x === width) return null;
  return { kind: 'mask', ...bounds, points: [], mask, maskW: width, maskH: height };
}

/**
 * Rotates a selection around its own centre and bakes the result into a mask
 * selection, so clipping, effects and moving keep working on the new outline.
 */
export function rotateSelectionToMask(
  sel: Selection,
  angle: number,
  width: number,
  height: number,
): Selection | null {
  const cx = sel.x + sel.w / 2;
  const cy = sel.y + sel.h / 2;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d')!;
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.translate(-cx, -cy);
  ctx.fillStyle = '#ffffff';
  ctx.fill(selectionPath(sel));
  const data = ctx.getImageData(0, 0, width, height).data;
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) {
    if (data[i * 4 + 3] > 8) mask[i] = 1;
  }
  const bounds = boundsOf(mask, width, height);
  if (bounds.x === width) return null;
  return { kind: 'mask', ...bounds, points: [], mask, maskW: width, maskH: height };
}

/** Outline of a mask selection as separate unit edges, for the marching ants. */
export function maskBoundaryPath(sel: Selection): Path2D {
  const path = new Path2D();
  const mask = sel.mask;
  const width = sel.maskW ?? 0;
  const height = sel.maskH ?? 0;
  if (!mask) return path;
  const on = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height && !!mask[y * width + x];
  for (let y = sel.y; y < sel.y + sel.h; y++) {
    for (let x = sel.x; x < sel.x + sel.w; x++) {
      if (!on(x, y)) continue;
      if (!on(x, y - 1)) {
        path.moveTo(x, y);
        path.lineTo(x + 1, y);
      }
      if (!on(x, y + 1)) {
        path.moveTo(x, y + 1);
        path.lineTo(x + 1, y + 1);
      }
      if (!on(x - 1, y)) {
        path.moveTo(x, y);
        path.lineTo(x, y + 1);
      }
      if (!on(x + 1, y)) {
        path.moveTo(x + 1, y);
        path.lineTo(x + 1, y + 1);
      }
    }
  }
  return path;
}

export function selectionPath(sel: Selection): Path2D {
  const path = new Path2D();
  if (sel.kind === 'mask') {
    const mask = sel.mask;
    const width = sel.maskW ?? 0;
    if (!mask) return path;
    for (let y = sel.y; y < sel.y + sel.h; y++) {
      let run = -1;
      for (let x = sel.x; x < sel.x + sel.w; x++) {
        const on = !!mask[y * width + x];
        if (on && run < 0) run = x;
        if (!on && run >= 0) {
          path.rect(run, y, x - run, 1);
          run = -1;
        }
      }
      if (run >= 0) path.rect(run, y, sel.x + sel.w - run, 1);
    }
    return path;
  }
  if (sel.kind === 'path' && sel.nodes?.length) {
    path.addPath(pathFromNodes(sel.nodes));
    return path;
  }
  if (sel.kind === 'rect') {
    path.rect(sel.x, sel.y, sel.w, sel.h);
  } else if (sel.kind === 'ellipse') {
    path.ellipse(
      sel.x + sel.w / 2,
      sel.y + sel.h / 2,
      Math.max(0.5, sel.w / 2),
      Math.max(0.5, sel.h / 2),
      0,
      0,
      Math.PI * 2,
    );
  } else if (sel.points.length > 2) {
    path.moveTo(sel.points[0].x, sel.points[0].y);
    for (const p of sel.points.slice(1)) path.lineTo(p.x, p.y);
    path.closePath();
  }
  return path;
}

export function clearSelection(
  canvas: HTMLCanvasElement,
  sel: Selection,
) {
  const ctx = canvas.getContext('2d')!;
  ctx.save();
  ctx.clip(selectionPath(sel));
  ctx.clearRect(sel.x, sel.y, sel.w, sel.h);
  ctx.restore();
}

/** Copies `source` into `target` but only inside the selection outline. */
export function compositeSelection(
  target: HTMLCanvasElement,
  source: HTMLCanvasElement,
  sel: Selection,
) {
  const ctx = target.getContext('2d')!;
  ctx.save();
  ctx.clip(selectionPath(sel));
  ctx.clearRect(sel.x, sel.y, sel.w, sel.h);
  ctx.drawImage(source, 0, 0);
  ctx.restore();
}

/**
 * Runs an edit on a copy and merges it back only within the selection, so
 * effects and filters behave like a mask instead of touching the whole image.
 */
export function applyInSelection(
  canvas: HTMLCanvasElement,
  sel: Selection | null,
  edit: (layer: HTMLCanvasElement) => void,
) {
  if (!sel) {
    edit(canvas);
    return;
  }
  const layer = createCanvas(canvas.width, canvas.height);
  layer.getContext('2d')!.drawImage(canvas, 0, 0);
  edit(layer);
  compositeSelection(canvas, layer, sel);
}

export type OutlineOptions = {
  width: number;
  color: string;
  /** Dash pattern, e.g. `[12, 8]`; empty for a solid line. */
  dash?: number[];
  corner?: 'miter' | 'round' | 'bevel';
  /** Centred on the edge, or clipped to the inside/outside half of it. */
  location?: 'inside' | 'outside' | 'center';
};

/** Strokes the selection edge with the given width, corner and line style. */
export function strokeSelectionOutline(
  ctx: CanvasRenderingContext2D,
  sel: Selection,
  opts: OutlineOptions,
) {
  const path = selectionPath(sel);
  const location = opts.location ?? 'center';
  ctx.save();
  ctx.strokeStyle = opts.color;
  ctx.lineJoin = opts.corner ?? 'miter';
  ctx.miterLimit = 10;
  ctx.setLineDash(opts.dash ?? []);
  const width = Math.max(1, opts.width);
  if (location === 'center') {
    ctx.lineWidth = width;
    ctx.stroke(path);
  } else {
    /* Inside/outside: stroke twice as wide and clip away the other half. */
    ctx.lineWidth = width * 2;
    if (location === 'inside') {
      ctx.clip(path);
    } else {
      const outside = new Path2D();
      outside.rect(0, 0, ctx.canvas.width, ctx.canvas.height);
      outside.addPath(path);
      ctx.clip(outside, 'evenodd');
    }
    ctx.stroke(path);
  }
  ctx.restore();
}

export function cropToSelection(canvas: HTMLCanvasElement, sel: Selection) {
  const path = selectionPath(sel);
  const out = createCanvas(sel.w, sel.h);
  const ctx = out.getContext('2d')!;
  ctx.save();
  ctx.translate(-sel.x, -sel.y);
  ctx.clip(path);
  ctx.drawImage(canvas, 0, 0);
  ctx.restore();
  return out;
}

export function copySelection(canvas: HTMLCanvasElement, sel: Selection) {
  const path = selectionPath(sel);
  const out = createCanvas(sel.w, sel.h);
  const ctx = out.getContext('2d')!;
  ctx.save();
  ctx.translate(-sel.x, -sel.y);
  ctx.clip(path);
  ctx.drawImage(canvas, 0, 0);
  ctx.restore();
  return out;
}

/* ---------------------------------------------------------------- *
 * Transforms
 * ---------------------------------------------------------------- */

export function rotateCanvas(canvas: HTMLCanvasElement, clockwise: boolean) {
  const out = createCanvas(canvas.height, canvas.width);
  const ctx = out.getContext('2d')!;
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((clockwise ? 90 : -90) * (Math.PI / 180));
  ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return out;
}

export function flipCanvas(canvas: HTMLCanvasElement, axis: 'x' | 'y') {
  const out = createCanvas(canvas.width, canvas.height);
  const ctx = out.getContext('2d')!;
  ctx.translate(axis === 'x' ? canvas.width : 0, axis === 'y' ? canvas.height : 0);
  ctx.scale(axis === 'x' ? -1 : 1, axis === 'y' ? -1 : 1);
  ctx.drawImage(canvas, 0, 0);
  return out;
}

export function resizeCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
) {
  const out = createCanvas(width, height);
  const ctx = out.getContext('2d')!;
  ctx.drawImage(canvas, 0, 0);
  return out;
}

/** Bakes CSS-style filters (brightness, contrast, …) into a new canvas. */
export function bakeFilter(canvas: HTMLCanvasElement, filter: string) {
  const out = createCanvas(canvas.width, canvas.height);
  const ctx = out.getContext('2d')!;
  ctx.filter = filter;
  ctx.drawImage(canvas, 0, 0);
  return out;
}

export type CombinedAdjust = {
  red: number;
  blue: number;
  yellow: number;
  temp: number;
  tint: number;
};

export function combinedActive(adjust: CombinedAdjust) {
  return !!(
    adjust.red ||
    adjust.blue ||
    adjust.yellow ||
    adjust.temp ||
    adjust.tint
  );
}

/**
 * Kalki's combined adjustments: per-channel offsets plus a temperature
 * (blue ↔ orange) and tint (green ↔ magenta) shift, applied per pixel.
 */
export function applyCombined(canvas: HTMLCanvasElement, adjust: CombinedAdjust) {
  if (!combinedActive(adjust)) return;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  const rAdd = adjust.red + adjust.yellow + adjust.temp * 0.8;
  const gAdd = adjust.yellow - adjust.tint * 0.7;
  const bAdd = adjust.blue - adjust.temp * 0.8 + adjust.tint * 0.5;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    data[i] = Math.max(0, Math.min(255, data[i] + rAdd));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + gAdd));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + bAdd));
  }
  ctx.putImageData(image, 0, 0);
}

/* ---------------------------------------------------------------- *
 * Flood fill
 * ---------------------------------------------------------------- */

/** Slider maximum; at this value the fill no longer compares colours. */
export const FILL_TOLERANCE_MAX = 160;

export function floodFill(
  canvas: HTMLCanvasElement,
  point: Point,
  color: string,
  tolerance = 40,
) {
  const ctx = canvas.getContext('2d')!;
  const { width, height } = canvas;
  const x0 = Math.floor(point.x);
  const y0 = Math.floor(point.y);
  if (x0 < 0 || y0 < 0 || x0 >= width || y0 >= height) return false;
  /* Max tolerance means "everything": the whole canvas is filled, and a
     selection narrows the result down to its own area via compositeSelection. */
  if (tolerance >= FILL_TOLERANCE_MAX) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
    return true;
  }
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  const start = (y0 * width + x0) * 4;
  const target = [data[start], data[start + 1], data[start + 2], data[start + 3]];
  const [r, g, b, a] = parseColor(color);
  const fill = [r, g, b, Math.round(a * 255)];
  if (
    target[0] === fill[0] &&
    target[1] === fill[1] &&
    target[2] === fill[2] &&
    target[3] === fill[3]
  ) {
    return false;
  }
  const tol = tolerance * tolerance * 4;
  const matches = (i: number) => {
    const dr = data[i] - target[0];
    const dg = data[i + 1] - target[1];
    const db = data[i + 2] - target[2];
    const da = data[i + 3] - target[3];
    return dr * dr + dg * dg + db * db + da * da <= tol;
  };
  const stack: number[] = [x0, y0];
  const seen = new Uint8Array(width * height);
  while (stack.length) {
    const y = stack.pop()!;
    const x = stack.pop()!;
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const index = y * width + x;
    if (seen[index]) continue;
    seen[index] = 1;
    const i = index * 4;
    if (!matches(i)) continue;
    data[i] = fill[0];
    data[i + 1] = fill[1];
    data[i + 2] = fill[2];
    data[i + 3] = fill[3];
    stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
  }
  ctx.putImageData(image, 0, 0);
  return true;
}

/* ---------------------------------------------------------------- *
 * Pixel effects
 * ---------------------------------------------------------------- */

const clamp255 = (value: number) => (value < 0 ? 0 : value > 255 ? 255 : value);

function eachPixel(
  image: ImageData,
  fn: (r: number, g: number, b: number, a: number) => [number, number, number, number],
) {
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = fn(data[i], data[i + 1], data[i + 2], data[i + 3]);
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = a;
  }
}

function convolve(
  image: ImageData,
  kernel: number[],
  divisor = 1,
  offset = 0,
) {
  const { width, height, data } = image;
  const src = new Uint8ClampedArray(data);
  const side = Math.round(Math.sqrt(kernel.length));
  const half = Math.floor(side / 2);
  const out = image.data;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let ky = 0; ky < side; ky += 1) {
        for (let kx = 0; kx < side; kx += 1) {
          const px = Math.min(width - 1, Math.max(0, x + kx - half));
          const py = Math.min(height - 1, Math.max(0, y + ky - half));
          const i = (py * width + px) * 4;
          const weight = kernel[ky * side + kx];
          r += src[i] * weight;
          g += src[i + 1] * weight;
          b += src[i + 2] * weight;
        }
      }
      const o = (y * width + x) * 4;
      out[o] = clamp255(r / divisor + offset);
      out[o + 1] = clamp255(g / divisor + offset);
      out[o + 2] = clamp255(b / divisor + offset);
      out[o + 3] = src[o + 3];
    }
  }
}

/** Fast separable box blur (3 passes approximate a Gaussian). */
function boxBlur(image: ImageData, radius: number) {
  if (radius < 1) return;
  if (wasmBoxBlur(image, radius)) return;
  const { width, height, data } = image;
  const temp = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 1) temp[i] = data[i];
  const passes = 3;
  for (let pass = 0; pass < passes; pass += 1) {
    // horizontal
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        let n = 0;
        for (let d = -radius; d <= radius; d += 1) {
          const px = Math.min(width - 1, Math.max(0, x + d));
          const i = (y * width + px) * 4;
          r += temp[i];
          g += temp[i + 1];
          b += temp[i + 2];
          a += temp[i + 3];
          n += 1;
        }
        const o = (y * width + x) * 4;
        data[o] = r / n;
        data[o + 1] = g / n;
        data[o + 2] = b / n;
        data[o + 3] = a / n;
      }
    }
    for (let i = 0; i < data.length; i += 1) temp[i] = data[i];
    // vertical
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        let n = 0;
        for (let d = -radius; d <= radius; d += 1) {
          const py = Math.min(height - 1, Math.max(0, y + d));
          const i = (py * width + x) * 4;
          r += temp[i];
          g += temp[i + 1];
          b += temp[i + 2];
          a += temp[i + 3];
          n += 1;
        }
        const o = (y * width + x) * 4;
        data[o] = r / n;
        data[o + 1] = g / n;
        data[o + 2] = b / n;
        data[o + 3] = a / n;
      }
    }
    for (let i = 0; i < data.length; i += 1) temp[i] = data[i];
  }
}

function sobel(image: ImageData) {
  const { width, height, data } = image;
  const src = new Uint8ClampedArray(data);
  const luma = new Float32Array(width * height);
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    luma[p] = 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
  }
  const gx = [-1, 0, 1, -2, 0, 2, -1, 0, 1];
  const gy = [-1, -2, -1, 0, 0, 0, 1, 2, 1];
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sx = 0;
      let sy = 0;
      for (let ky = 0; ky < 3; ky += 1) {
        for (let kx = 0; kx < 3; kx += 1) {
          const px = Math.min(width - 1, Math.max(0, x + kx - 1));
          const py = Math.min(height - 1, Math.max(0, y + ky - 1));
          const v = luma[py * width + px];
          sx += v * gx[ky * 3 + kx];
          sy += v * gy[ky * 3 + kx];
        }
      }
      out[y * width + x] = Math.hypot(sx, sy);
    }
  }
  return out;
}

export interface EffectParamSpec {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  kind?: 'slider' | 'select' | 'toggle';
  options?: { value: number; label: string }[];
}

/** Parameters shown in the effect dialog; effects without entries apply directly. */
export const EFFECT_PARAMS: Partial<Record<EffectId, EffectParamSpec[]>> = {
  blur: [{ key: 'radius', label: 'Radius', min: 0, max: 24, step: 1, value: 3 }],
  smooth: [{ key: 'radius', label: 'Intensität', min: 0, max: 8, step: 1, value: 1 }],
  sharpen: [{ key: 'amount', label: 'Intensität', min: 0, max: 2, step: 0.05, value: 1 }],
  unsharp: [
    { key: 'amount', label: 'Intensität', min: 0, max: 2.5, step: 0.05, value: 1.1 },
    { key: 'radius', label: 'Radius', min: 1, max: 8, step: 1, value: 2 },
  ],
  detail: [{ key: 'amount', label: 'Intensität', min: 0, max: 2, step: 0.05, value: 1 }],
  emboss: [{ key: 'amount', label: 'Intensität', min: 0, max: 2, step: 0.05, value: 1 }],
  contour: [{ key: 'threshold', label: 'Schwelle', min: 0, max: 255, step: 1, value: 60 }],
  edgeEnhance: [{ key: 'amount', label: 'Intensität', min: 0, max: 2, step: 0.05, value: 1 }],
  halftone: [
    {
      key: 'pattern',
      label: 'Muster',
      min: 0,
      max: 3,
      step: 1,
      value: 0,
      kind: 'select',
      options: [
        { value: 0, label: 'Punkte' },
        { value: 1, label: 'Kreise' },
        { value: 2, label: 'Linien' },
        { value: 3, label: 'Gitter' },
      ],
    },
    { key: 'monochrome', label: 'Monochrom', min: 0, max: 1, step: 1, value: 0, kind: 'toggle' },
    { key: 'cell', label: 'Cell size', min: 2, max: 40, step: 1, value: 8 },
    { key: 'angle', label: 'Winkel', min: 0, max: 180, step: 1, value: 45 },
    { key: 'buildup', label: 'Schwarzbau', min: 0, max: 100, step: 1, value: 50 },
    { key: 'softness', label: 'Weichheit', min: 0, max: 10, step: 1, value: 1 },
    { key: 'quality', label: 'Quality', min: 1, max: 4, step: 1, value: 2 },
  ],
};

export const defaultEffectParams = (effect: EffectId): Record<string, number> =>
  Object.fromEntries((EFFECT_PARAMS[effect] ?? []).map((spec) => [spec.key, spec.value]));

/** Rasterises the image as a rotated grid of dots, rings, lines or a grid. */
function halftoneImage(image: ImageData, params: Record<string, number>): ImageData {
  const num = (key: string, fallback: number) =>
    Number.isFinite(params[key]) ? params[key] : fallback;
  const { width, height, data } = image;
  const cell = Math.max(2, Math.round(num('cell', 8)));
  const angle = (num('angle', 45) * Math.PI) / 180;
  const pattern = Math.round(num('pattern', 0));
  const monochrome = num('monochrome', 0) >= 0.5;
  const buildup = Math.max(0, Math.min(100, num('buildup', 50))) / 100;
  const softness = Math.max(0, Math.min(10, num('softness', 1)));
  const quality = Math.max(1, Math.min(4, Math.round(num('quality', 2))));
  const output = createCanvas(width, height);
  const ctx = output.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const diagonal = Math.hypot(width, height);
  const centerX = width / 2;
  const centerY = height / 2;
  const sampleStep = cell / quality;

  for (let v = -diagonal / 2; v <= diagonal / 2; v += cell) {
    for (let u = -diagonal / 2; u <= diagonal / 2; u += cell) {
      const x = centerX + u * cos - v * sin;
      const y = centerY + u * sin + v * cos;
      if (x < -cell || y < -cell || x > width + cell || y > height + cell) continue;

      let r = 0;
      let g = 0;
      let b = 0;
      let alpha = 0;
      let samples = 0;
      for (let sy = -cell / 2; sy < cell / 2; sy += sampleStep) {
        for (let sx = -cell / 2; sx < cell / 2; sx += sampleStep) {
          const px = Math.floor(x + sx);
          const py = Math.floor(y + sy);
          if (px < 0 || py < 0 || px >= width || py >= height) continue;
          const i = (py * width + px) * 4;
          const a = data[i + 3] / 255;
          r += data[i] * a;
          g += data[i + 1] * a;
          b += data[i + 2] * a;
          alpha += a;
          samples += 1;
        }
      }
      if (!samples || alpha / samples < 0.01) continue;
      r /= alpha;
      g /= alpha;
      b /= alpha;
      const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const amount = Math.max(0, Math.min(1, (1 - luma) * (0.5 + buildup)));
      const at = Math.min(1, alpha / samples);
      const lr = monochrome ? 0 : Math.round(r);
      const lg = monochrome ? 0 : Math.round(g);
      const lb = monochrome ? 0 : Math.round(b);
      const color = (a = 1) => `rgba(${lr}, ${lg}, ${lb}, ${a * at})`;
      const size = cell * 0.72 * Math.sqrt(amount);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      if (pattern === 1) {
        ctx.strokeStyle = color(1);
        ctx.lineWidth = Math.max(1, size * 0.45);
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(0.5, size), 0, Math.PI * 2);
        ctx.stroke();
      } else if (pattern === 2) {
        ctx.strokeStyle = color(1);
        ctx.lineWidth = Math.max(1, cell * 0.8 * amount);
        ctx.beginPath();
        ctx.moveTo(-cell / 2, 0);
        ctx.lineTo(cell / 2, 0);
        ctx.stroke();
      } else if (pattern === 3) {
        ctx.strokeStyle = color(1);
        ctx.lineWidth = Math.max(1, cell * 0.45 * amount);
        ctx.beginPath();
        ctx.moveTo(-cell / 2, 0);
        ctx.lineTo(cell / 2, 0);
        ctx.moveTo(0, -cell / 2);
        ctx.lineTo(0, cell / 2);
        ctx.stroke();
      } else if (softness > 0 && size > 0) {
        const inner = Math.max(0, size - softness * 0.8);
        const gradient = ctx.createRadialGradient(0, 0, inner, 0, 0, size + softness);
        gradient.addColorStop(0, color(1));
        gradient.addColorStop(1, color(0));
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(0, 0, size + softness, 0, Math.PI * 2);
        ctx.fill();
      } else if (size > 0) {
        ctx.fillStyle = color(1);
        ctx.beginPath();
        ctx.arc(0, 0, size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  const mask = createCanvas(width, height);
  mask.getContext('2d')!.putImageData(image, 0, 0);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(mask, 0, 0);
  return ctx.getImageData(0, 0, width, height);
}

/** Blend an edited ImageData back towards its original by `amount` (0–2). */
function blendOriginal(image: ImageData, original: Uint8ClampedArray, amount: number) {
  if (amount === 1) return;
  const data = image.data;
  for (let i = 0; i < data.length; i += 1) {
    data[i] = clamp255(original[i] + (data[i] - original[i]) * amount);
  }
}

export function applyEffect(
  canvas: HTMLCanvasElement,
  effect: EffectId,
  params: Record<string, number> = {},
) {
  const ctx = canvas.getContext('2d')!;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const num = (key: string, fallback: number) =>
    Number.isFinite(params[key]) ? params[key] : fallback;
  switch (effect) {
    case 'invert':
      eachPixel(image, (r, g, b, a) => [255 - r, 255 - g, 255 - b, a]);
      break;
    case 'blur':
      boxBlur(image, Math.max(0, Math.round(num('radius', 3))));
      break;
    case 'smooth':
      boxBlur(image, Math.max(0, Math.round(num('radius', 1))));
      break;
    case 'sharpen':
    case 'edgeEnhance': {
      const amount = num('amount', 1);
      const kernel = [0, -1, 0, -1, 5, -1, 0, -1, 0];
      if (wasmConvolve(image, kernel, 1, 0, amount)) break;
      const original = new Uint8ClampedArray(image.data);
      convolve(image, kernel);
      blendOriginal(image, original, amount);
      break;
    }
    case 'detail': {
      const amount = num('amount', 1);
      const kernel = [0, -1, 0, -1, 10, -1, 0, -1, 0];
      if (wasmConvolve(image, kernel, 6, 0, amount)) break;
      const original = new Uint8ClampedArray(image.data);
      convolve(image, kernel, 6);
      blendOriginal(image, original, amount);
      break;
    }
    case 'unsharp': {
      const radius = Math.max(1, Math.round(num('radius', 2)));
      const amount = num('amount', 1.1);
      if (wasmUnsharp(image, radius, amount)) break;
      const blurred = new ImageData(
        new Uint8ClampedArray(image.data),
        image.width,
        image.height,
      );
      boxBlur(blurred, radius);
      const data = image.data;
      for (let i = 0; i < data.length; i += 4) {
        for (let c = 0; c < 3; c += 1) {
          data[i + c] = clamp255(
            data[i + c] + amount * (data[i + c] - blurred.data[i + c]),
          );
        }
      }
      break;
    }
    case 'emboss': {
      const amount = num('amount', 1);
      const kernel = [-2, -1, 0, -1, 1, 1, 0, 1, 2];
      if (wasmConvolve(image, kernel, 1, 128, amount)) break;
      const original = new Uint8ClampedArray(image.data);
      convolve(image, kernel, 1, 0);
      eachPixel(image, (r, g, b, a) => [
        clamp255(r + 128),
        clamp255(g + 128),
        clamp255(b + 128),
        a,
      ]);
      blendOriginal(image, original, amount);
      break;
    }
    case 'halftone': {
      const result = halftoneImage(image, params);
      image.data.set(result.data);
      break;
    }
    case 'findEdges':
    case 'contour': {
      if (wasmEdges(image, effect === 'findEdges' ? 0 : 1, num('threshold', 60))) break;
      const edges = sobel(image);
      const data = image.data;
      const threshold = num('threshold', 60);
      for (let p = 0, i = 0; p < edges.length; p += 1, i += 4) {
        const v = clamp255(edges[p]);
        if (effect === 'findEdges') {
          data[i] = v;
          data[i + 1] = v;
          data[i + 2] = v;
        } else {
          const on = v > threshold ? 0 : 255;
          data[i] = on;
          data[i + 1] = on;
          data[i + 2] = on;
        }
      }
      break;
    }
  }
  ctx.putImageData(image, 0, 0);
}
