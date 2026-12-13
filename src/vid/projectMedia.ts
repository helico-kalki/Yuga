import { canvasSvg } from '../docs/export';
import type { Doc } from '../docs/types';
import { applyCombined } from '../pics/ops';
import type { PicsDoc } from '../pics/types';

const MAX_SIDE = 1800;

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image load failed'));
    image.src = src;
  });

const createCanvas = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
};

/** Downscale huge sources so a Trax clip stays a manageable file. */
const fitCanvas = (source: HTMLCanvasElement) => {
  const scale = Math.min(1, MAX_SIDE / Math.max(source.width, source.height));
  if (scale >= 1) return source;
  const out = createCanvas(source.width * scale, source.height * scale);
  out.getContext('2d')!.drawImage(source, 0, 0, out.width, out.height);
  return out;
};

const filterString = (doc: PicsDoc) =>
  `brightness(${doc.brightness}) contrast(${doc.contrast}) saturate(${doc.saturation}) blur(${doc.blur}px) grayscale(${doc.grayscale}) sepia(${doc.sepia})`;

export async function renderPicsProject(doc: PicsDoc): Promise<string> {
  if (!doc.src) return '';
  const image = await loadImage(doc.src);
  const width = Math.max(1, doc.width || image.naturalWidth);
  const height = Math.max(1, doc.height || image.naturalHeight);

  /* Match the Pics display order: combined colour maths on the base, then the
     CSS-style adjustments, then visible layers on top. */
  const combined = createCanvas(width, height);
  const combinedCtx = combined.getContext('2d')!;
  combinedCtx.drawImage(image, 0, 0, width, height);
  applyCombined(combined, doc);

  const out = createCanvas(width, height);
  const ctx = out.getContext('2d')!;
  const filter = filterString(doc);
  if (filter) ctx.filter = filter;
  ctx.drawImage(combined, 0, 0);
  ctx.filter = 'none';

  for (const layer of doc.layers ?? []) {
    if (!layer.visible || !layer.src || layer.opacity <= 0) continue;
    try {
      const layerImage = await loadImage(layer.src);
      ctx.save();
      ctx.globalAlpha = Math.min(1, Math.max(0, layer.opacity));
      ctx.globalCompositeOperation =
        (layer.mode ?? 'source-over') as GlobalCompositeOperation;
      ctx.drawImage(layerImage, 0, 0, width, height);
      ctx.restore();
    } catch {
      /* a broken layer should not block the rest of the project */
    }
  }

  return fitCanvas(out).toDataURL('image/png');
}

export async function renderCanvasProject(doc: Doc): Promise<string> {
  const { svg, width, height } = canvasSvg(doc);
  const image = await loadImage(
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
  );
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height, 1));
  const out = createCanvas(width * scale, height * scale);
  out.getContext('2d')!.drawImage(image, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}
