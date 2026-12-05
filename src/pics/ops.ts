/**
 * Pixel operations behind the Pics editor (Kalki-inspired).
 * Everything works on plain 2D canvases so it stays dependency free.
 */

export type Point = { x: number; y: number };

export type Selection = {
  kind: 'rect' | 'ellipse' | 'lasso';
  x: number;
  y: number;
  w: number;
  h: number;
  /** Outline in image pixels (rect corners or lasso points). */
  points: Point[];
};

export type EffectId =
  | 'invert'
  | 'grayscale'
  | 'sepia'
  | 'blur'
  | 'smooth'
  | 'smoothMore'
  | 'sharpen'
  | 'unsharp'
  | 'detail'
  | 'emboss'
  | 'findEdges'
  | 'contour'
  | 'edgeEnhance'
  | 'warm'
  | 'cool';

export const EFFECTS: { id: EffectId; label: string }[] = [
  { id: 'invert', label: 'Invertieren' },
  { id: 'grayscale', label: 'Graustufen' },
  { id: 'sepia', label: 'Sepia' },
  { id: 'blur', label: 'Weichzeichnen' },
  { id: 'smooth', label: 'Glätten' },
  { id: 'smoothMore', label: 'Stark glätten' },
  { id: 'sharpen', label: 'Schärfen' },
  { id: 'unsharp', label: 'Unscharf maskieren' },
  { id: 'detail', label: 'Detail' },
  { id: 'emboss', label: 'Relief' },
  { id: 'findEdges', label: 'Kanten finden' },
  { id: 'contour', label: 'Kontur' },
  { id: 'edgeEnhance', label: 'Kanten betonen' },
  { id: 'warm', label: 'Wärmer' },
  { id: 'cool', label: 'Kälter' },
];

export const PIC_COLORS = [
  '#000000', '#202020', '#404040', '#808080', '#c8c8c8', '#ffffff',
  '#ff0000', '#ff5000', '#ffa500', '#ffff00', '#cdff00', '#00ff00',
  '#00ffaf', '#00ffff', '#55aaff', '#0030ff', '#5a00ff', '#a000ff',
  '#ff00ff', '#ff0080', '#640000', '#965000', '#009696', '#008000',
  '#008050', '#005a80', '#000080', '#1e8000', '#6e006e', '#ff8080',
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

export function selectionPath(sel: Selection): Path2D {
  const path = new Path2D();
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

/* ---------------------------------------------------------------- *
 * Flood fill
 * ---------------------------------------------------------------- */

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

export function applyEffect(canvas: HTMLCanvasElement, effect: EffectId) {
  const ctx = canvas.getContext('2d')!;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  switch (effect) {
    case 'invert':
      eachPixel(image, (r, g, b, a) => [255 - r, 255 - g, 255 - b, a]);
      break;
    case 'grayscale':
      eachPixel(image, (r, g, b, a) => {
        const v = 0.299 * r + 0.587 * g + 0.114 * b;
        return [v, v, v, a];
      });
      break;
    case 'sepia':
      eachPixel(image, (r, g, b, a) => [
        clamp255(0.393 * r + 0.769 * g + 0.189 * b),
        clamp255(0.349 * r + 0.686 * g + 0.168 * b),
        clamp255(0.272 * r + 0.534 * g + 0.131 * b),
        a,
      ]);
      break;
    case 'blur':
      boxBlur(image, 3);
      break;
    case 'smooth':
      boxBlur(image, 1);
      break;
    case 'smoothMore':
      boxBlur(image, 2);
      break;
    case 'sharpen':
    case 'edgeEnhance':
      convolve(image, [0, -1, 0, -1, 5, -1, 0, -1, 0]);
      break;
    case 'detail':
      convolve(image, [0, -1, 0, -1, 10, -1, 0, -1, 0], 6);
      break;
    case 'unsharp': {
      const blurred = new ImageData(
        new Uint8ClampedArray(image.data),
        image.width,
        image.height,
      );
      boxBlur(blurred, 2);
      const data = image.data;
      for (let i = 0; i < data.length; i += 4) {
        for (let c = 0; c < 3; c += 1) {
          data[i + c] = clamp255(
            data[i + c] + 1.1 * (data[i + c] - blurred.data[i + c]),
          );
        }
      }
      break;
    }
    case 'emboss':
      convolve(image, [-2, -1, 0, -1, 1, 1, 0, 1, 2], 1, 0);
      eachPixel(image, (r, g, b, a) => [
        clamp255(r + 128),
        clamp255(g + 128),
        clamp255(b + 128),
        a,
      ]);
      break;
    case 'findEdges':
    case 'contour': {
      const edges = sobel(image);
      const data = image.data;
      for (let p = 0, i = 0; p < edges.length; p += 1, i += 4) {
        const v = clamp255(edges[p]);
        if (effect === 'findEdges') {
          data[i] = v;
          data[i + 1] = v;
          data[i + 2] = v;
        } else {
          const on = v > 60 ? 0 : 255;
          data[i] = on;
          data[i + 1] = on;
          data[i + 2] = on;
        }
      }
      break;
    }
    case 'warm':
      eachPixel(image, (r, g, b, a) => [
        clamp255(r + 24),
        clamp255(g + 6),
        clamp255(b - 18),
        a,
      ]);
      break;
    case 'cool':
      eachPixel(image, (r, g, b, a) => [
        clamp255(r - 18),
        clamp255(g + 4),
        clamp255(b + 26),
        a,
      ]);
      break;
  }
  ctx.putImageData(image, 0, 0);
}
