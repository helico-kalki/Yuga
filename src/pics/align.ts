import { createCanvas } from './ops';

export type AlignHorizontal = 'left' | 'center' | 'right';
export type AlignVertical = 'top' | 'middle' | 'bottom';

export interface AlignBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Bounds of all pixels with a non-zero alpha channel. */
export function alphaBounds(canvas: HTMLCanvasElement): AlignBox | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let minX = canvas.width;
  let minY = canvas.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      if (data[(y * canvas.width + x) * 4 + 3] === 0) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** Moves the painted content so its alpha bounds align inside `target`. */
export function alignCanvasContent(
  canvas: HTMLCanvasElement,
  target: AlignBox,
  horizontal: AlignHorizontal,
  vertical: AlignVertical,
) {
  const content = alphaBounds(canvas);
  if (!content) return false;
  const dx =
    horizontal === 'left'
      ? target.x - content.x
      : horizontal === 'right'
        ? target.x + target.w - content.w - content.x
        : target.x + (target.w - content.w) / 2 - content.x;
  const dy =
    vertical === 'top'
      ? target.y - content.y
      : vertical === 'bottom'
        ? target.y + target.h - content.h - content.y
        : target.y + (target.h - content.h) / 2 - content.y;
  const original = createCanvas(canvas.width, canvas.height);
  original.getContext('2d')!.drawImage(canvas, 0, 0);
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(original, Math.round(dx), Math.round(dy));
  return true;
}
