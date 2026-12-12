import { createCanvas, rgba } from './ops';

export interface ShadowOptions {
  kind: 'outer' | 'inner';
  color: string;
  /** Direction of the cast shadow in degrees (0 = right, 90 = down). */
  angle: number;
  /** Distance of the shadow from the object in pixels. */
  length: number;
  /** Shadow intensity; 1 is the natural strength, 2 is fully opaque. */
  strength: number;
}

/** Adds a layer-style drop shadow or inner shadow to the painted alpha. */
export function applyShadow(canvas: HTMLCanvasElement, options: ShadowOptions) {
  const { width, height } = canvas;
  const original = createCanvas(width, height);
  original.getContext('2d')!.drawImage(canvas, 0, 0);
  const radians = (options.angle * Math.PI) / 180;
  const length = Math.max(0, options.length);
  const offsetX = Math.cos(radians) * length;
  const offsetY = Math.sin(radians) * length;
  const opacity = Math.min(1, Math.max(0, options.strength) * 0.55);
  const blur = Math.max(0, length * 0.35);
  const color = rgba(options.color, opacity);
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, width, height);

  if (options.kind === 'outer') {
    const silhouette = createCanvas(width, height);
    const silhouetteCtx = silhouette.getContext('2d')!;
    silhouetteCtx.drawImage(original, 0, 0);
    silhouetteCtx.globalCompositeOperation = 'source-in';
    silhouetteCtx.fillStyle = options.color;
    silhouetteCtx.fillRect(0, 0, width, height);

    const shadow = createCanvas(width, height);
    const shadowCtx = shadow.getContext('2d')!;
    shadowCtx.shadowColor = color;
    shadowCtx.shadowBlur = blur;
    shadowCtx.shadowOffsetX = offsetX;
    shadowCtx.shadowOffsetY = offsetY;
    shadowCtx.drawImage(silhouette, 0, 0);
    /* Keep only the cast shadow, not the silhouette itself. */
    shadowCtx.globalCompositeOperation = 'destination-out';
    shadowCtx.drawImage(silhouette, 0, 0);
    ctx.drawImage(shadow, 0, 0);
    ctx.drawImage(original, 0, 0);
    return;
  }

  /* Inner shadow: draw the inverse silhouette with a shadow while clipped to
     the original pixels, so the shadow only appears inside the object. */
  const inverse = createCanvas(width, height);
  const inverseCtx = inverse.getContext('2d')!;
  inverseCtx.fillStyle = options.color;
  inverseCtx.fillRect(0, 0, width, height);
  inverseCtx.globalCompositeOperation = 'destination-out';
  inverseCtx.drawImage(original, 0, 0);

  ctx.drawImage(original, 0, 0);
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  ctx.shadowOffsetX = offsetX;
  ctx.shadowOffsetY = offsetY;
  ctx.drawImage(inverse, 0, 0);
  ctx.restore();
}
