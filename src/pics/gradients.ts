/** Gradient styles shared by the fill of shapes and the gradient tool. */
import { hexToRgb, splitHex } from './color';

export type GradientStyle =
  | 'solid'
  | 'linear'
  | 'reflected'
  | 'radial'
  | 'diamond'
  | 'spiral'
  | 'spiral-reverse';

export interface GradientPoint {
  x: number;
  y: number;
}

/** Panel order; the first entry is a flat fill, the rest are gradients. */
export const GRADIENT_STYLES: { id: GradientStyle; label: string }[] = [
  { id: 'solid', label: 'Vollton' },
  { id: 'linear', label: 'Linear' },
  { id: 'reflected', label: 'Gespiegelt' },
  { id: 'radial', label: 'Radial' },
  { id: 'diamond', label: 'Raute' },
  { id: 'spiral', label: 'Spirale' },
  { id: 'spiral-reverse', label: 'Spirale rückwärts' },
];

export const isPixelGradient = (style: GradientStyle) =>
  style === 'diamond' || style === 'spiral' || style === 'spiral-reverse';

const TAU = Math.PI * 2;

/**
 * Fills `x,y,w,h` with the chosen style. `a` is the start point and `b` the
 * end point of the gradient, both in canvas pixels.
 */
export function fillGradient(
  ctx: CanvasRenderingContext2D,
  style: GradientStyle,
  a: GradientPoint,
  b: GradientPoint,
  from: string,
  to: string,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  if (style === 'solid') {
    ctx.fillStyle = from;
    ctx.fillRect(x, y, w, h);
    return;
  }
  if (isPixelGradient(style)) {
    const image = pixelGradient(style, a, b, from, to, x, y, w, h);
    if (image) ctx.drawImage(image, x, y, w, h);
    else {
      ctx.fillStyle = from;
      ctx.fillRect(x, y, w, h);
    }
    return;
  }
  const distance = Math.hypot(b.x - a.x, b.y - a.y);
  let gradient: CanvasGradient;
  if (style === 'radial') {
    gradient = ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, Math.max(1, distance));
    gradient.addColorStop(0, from);
    gradient.addColorStop(1, to);
  } else {
    gradient = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
    if (style === 'reflected') {
      /* Mirror: both ends show `from`, the middle of the run shows `to`. */
      gradient.addColorStop(0, from);
      gradient.addColorStop(0.5, to);
      gradient.addColorStop(1, from);
    } else {
      gradient.addColorStop(0, from);
      gradient.addColorStop(1, to);
    }
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, w, h);
}

/**
 * Builds the pixel-based styles (diamond and the two spirals) as a canvas.
 * Large areas are sampled at reduced resolution, which keeps the live preview
 * fluid; the result is scaled up by the caller.
 */
function pixelGradient(
  style: GradientStyle,
  a: GradientPoint,
  b: GradientPoint,
  from: string,
  to: string,
  originX: number,
  originY: number,
  width: number,
  height: number,
): HTMLCanvasElement | null {
  if (width < 1 || height < 1) return null;
  const maxPixels = 2_000_000;
  const factor = Math.max(1, Math.ceil(Math.sqrt((width * height) / maxPixels)));
  const outW = Math.max(1, Math.ceil(width / factor));
  const outH = Math.max(1, Math.ceil(height / factor));
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const color1 = hexToRgb(from);
  const color2 = hexToRgb(to);
  const alpha1 = splitHex(from).alpha;
  const alpha2 = splitHex(to).alpha;
  const lut = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    const t = i / 255;
    const r = Math.round(color1.r + (color2.r - color1.r) * t);
    const g = Math.round(color1.g + (color2.g - color1.g) * t);
    const bl = Math.round(color1.b + (color2.b - color1.b) * t);
    const al = Math.round(alpha1 + (alpha2 - alpha1) * t);
    lut[i] = ((al & 255) << 24) | ((bl & 255) << 16) | ((g & 255) << 8) | (r & 255);
  }

  const image = ctx.createImageData(outW, outH);
  const pixels = new Uint32Array(image.data.buffer);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.max(1, Math.hypot(dx, dy));
  for (let py = 0; py < outH; py += 1) {
    const localY = (py + 0.5) * factor + originY - a.y;
    for (let px = 0; px < outW; px += 1) {
      const localX = (px + 0.5) * factor + originX - a.x;
      let t = 0;
      if (style === 'diamond') {
        t = (Math.abs(localX) + Math.abs(localY)) / length;
        t = Math.max(0, Math.min(1, t));
      } else {
        const angle = Math.atan2(localY, localX) / TAU;
        const radius = Math.hypot(localX, localY) / length;
        const turn = style === 'spiral' ? angle + radius : -angle + radius;
        const wrapped = turn - Math.floor(turn);
        /* Triangle wave: the spiral repeats without a hard colour seam. */
        t = 1 - Math.abs(2 * wrapped - 1);
      }
      pixels[py * outW + px] = lut[Math.round(t * 255)];
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
