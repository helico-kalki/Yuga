/** Shared helpers for photo-based document scans. */

export type ScannedPage = {
  src: string;
  width: number;
  height: number;
  name: string;
};

export const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

const clampByte = (value: number) => Math.max(0, Math.min(255, Math.round(value)));

/** Flattens a canvas into a high-contrast grey "scan" and returns JPEG data. */
export const scanCanvas = (canvas: HTMLCanvasElement) => {
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas.toDataURL('image/jpeg', 0.92);
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = frame.data;
  for (let i = 0; i < px.length; i += 4) {
    const luma = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    /* Stretch the mid tones to paper white and ink black. */
    const value = Math.max(0, Math.min(255, ((luma - 70) / 130) * 255));
    px[i] = value;
    px[i + 1] = value;
    px[i + 2] = value;
  }
  ctx.putImageData(frame, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.92);
};

/** Flattens a photo into a high-contrast grey "scan" of the page. */
export const scanify = (src: string) =>
  new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(src);
        return;
      }
      ctx.drawImage(img, 0, 0);
      resolve(scanCanvas(canvas));
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });

const imageSize = (src: string) =>
  new Promise<{ width: number; height: number }>((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({
        width: img.naturalWidth || 800,
        height: img.naturalHeight || 1100,
      });
    img.onerror = () => resolve({ width: 800, height: 1100 });
    img.src = src;
  });

/** Load an image file into a canvas, capped so large photos stay fast. */
export async function loadImageCanvas(file: File): Promise<HTMLCanvasElement> {
  const src = await readAsDataUrl(file);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 2400 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('No 2D context'));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas);
    };
    img.onerror = () => reject(new Error('Could not load image'));
    img.src = src;
  });
}

/**
 * Local scan enhancement ("local AI", on device, no model download):
 * removes uneven lighting, stretches contrast, sharpens text and
 * straightens small skew angles. Pure pixel work; works on every browser.
 */
export function enhanceScanCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const maxSide = 2200;
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height));
  const w = Math.max(1, Math.round(source.width * scale));
  const h = Math.max(1, Math.round(source.height * scale));
  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const wctx = work.getContext('2d');
  if (!wctx) return source;
  wctx.drawImage(source, 0, 0, w, h);
  const frame = wctx.getImageData(0, 0, w, h);
  const px = frame.data;
  const n = w * h;
  const gray = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    gray[i] = 0.299 * px[p] + 0.587 * px[p + 1] + 0.114 * px[p + 2];
  }

  /* Illumination map: average brightness in 1/8 cells, then upsample. */
  const cell = 8;
  const bw = Math.ceil(w / cell);
  const bh = Math.ceil(h / cell);
  const bg = new Float32Array(bw * bh);
  const counts = new Float32Array(bw * bh);
  for (let y = 0; y < h; y++) {
    const by = Math.min(bh - 1, Math.floor(y / cell));
    for (let x = 0; x < w; x++) {
      const bx = Math.min(bw - 1, Math.floor(x / cell));
      const idx = by * bw + bx;
      bg[idx] += gray[y * w + x];
      counts[idx]++;
    }
  }
  for (let i = 0; i < bg.length; i++) bg[i] /= Math.max(1, counts[i]);
  /* Blur the cell map so text does not bleed into the background estimate. */
  const smooth = new Float32Array(bg.length);
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      let sum = 0;
      let cnt = 0;
      for (let dy = -2; dy <= 2; dy++) {
        const yy = by + dy;
        if (yy < 0 || yy >= bh) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const xx = bx + dx;
          if (xx < 0 || xx >= bw) continue;
          sum += bg[yy * bw + xx];
          cnt++;
        }
      }
      smooth[by * bw + bx] = sum / Math.max(1, cnt);
    }
  }

  const corrected = new Float32Array(n);
  const histogram = new Uint32Array(256);
  for (let y = 0; y < h; y++) {
    const fy = y / cell - 0.5;
    const y0 = Math.max(0, Math.min(bh - 1, Math.floor(fy)));
    const y1 = Math.min(bh - 1, y0 + 1);
    const ty = Math.max(0, Math.min(1, fy - y0));
    for (let x = 0; x < w; x++) {
      const fx = x / cell - 0.5;
      const x0 = Math.max(0, Math.min(bw - 1, Math.floor(fx)));
      const x1 = Math.min(bw - 1, x0 + 1);
      const tx = Math.max(0, Math.min(1, fx - x0));
      const b00 = smooth[y0 * bw + x0];
      const b10 = smooth[y0 * bw + x1];
      const b01 = smooth[y1 * bw + x0];
      const b11 = smooth[y1 * bw + x1];
      const b0 = b00 + (b10 - b00) * tx;
      const b1 = b01 + (b11 - b01) * tx;
      const background = Math.max(18, b0 + (b1 - b0) * ty);
      const value = Math.max(0, Math.min(255, (gray[y * w + x] / background) * 248));
      corrected[y * w + x] = value;
      histogram[Math.round(value)]++;
    }
  }

  /* Percentile stretch: paper becomes near white, ink becomes near black. */
  const percentile = (fraction: number) => {
    let target = Math.floor(n * fraction);
    for (let i = 0; i < 256; i++) {
      target -= histogram[i];
      if (target <= 0) return i;
    }
    return 255;
  };
  const low = percentile(0.04);
  const high = Math.max(low + 20, percentile(0.78));
  const span = high - low;
  for (let i = 0; i < n; i++) {
    const value = ((corrected[i] - low) / span) * 245 + 8;
    corrected[i] = Math.max(0, Math.min(255, value));
  }

  /* Sharpen (unsharp mask) so letters get crisp edges. */
  const sharpened = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    const ym = y > 0 ? y - 1 : y;
    const yp = y < h - 1 ? y + 1 : y;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : x;
      const xp = x < w - 1 ? x + 1 : x;
      const blur =
        (corrected[ym * w + xm] +
          corrected[ym * w + x] +
          corrected[ym * w + xp] +
          corrected[y * w + xm] +
          corrected[y * w + x] +
          corrected[y * w + xp] +
          corrected[yp * w + xm] +
          corrected[yp * w + x] +
          corrected[yp * w + xp]) /
        9;
      const value = corrected[y * w + x] + 0.55 * (corrected[y * w + x] - blur);
      sharpened[y * w + x] = Math.max(0, Math.min(255, value));
    }
  }

  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const value = clampByte(sharpened[i]);
    px[p] = value;
    px[p + 1] = value;
    px[p + 2] = value;
    px[p + 3] = 255;
  }
  wctx.putImageData(frame, 0, 0);

  const angle = detectSkew(work);
  return Math.abs(angle) >= 0.75 ? rotateAndTrim(work, angle) : work;
}

/** Estimate text skew in degrees by maximising line-profile sharpness. */
function detectSkew(canvas: HTMLCanvasElement): number {
  const scale = Math.min(1, 480 / Math.max(1, canvas.width));
  const sw = Math.max(1, Math.round(canvas.width * scale));
  const sh = Math.max(1, Math.round(canvas.height * scale));
  const small = document.createElement('canvas');
  small.width = sw;
  small.height = sh;
  const ctx = small.getContext('2d');
  if (!ctx) return 0;
  ctx.drawImage(canvas, 0, 0, sw, sh);
  const data = ctx.getImageData(0, 0, sw, sh).data;
  const pts: number[] = [];
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const i = (y * sw + x) * 4;
      if (data[i] < 135) {
        pts.push(x, y);
      }
    }
  }
  const pointCount = pts.length / 2;
  if (pointCount < 60 || pointCount > 120000) return 0;

  const scoreAt = (deg: number) => {
    const rad = (deg * Math.PI) / 180;
    const sin = Math.sin(rad);
    const cos = Math.cos(rad);
    const offset = Math.ceil(sw * Math.abs(sin)) + 2;
    const rows = sh + offset * 2;
    const counts = new Uint32Array(rows);
    for (let i = 0; i < pts.length; i += 2) {
      const row = Math.round(pts[i] * sin + pts[i + 1] * cos) + offset;
      if (row >= 0 && row < rows) counts[row]++;
    }
    let score = 0;
    for (let i = 0; i < rows; i++) score += counts[i] * counts[i];
    return score;
  };

  const base = scoreAt(0);
  if (!base) return 0;
  let best = 0;
  let bestScore = base;
  for (let angle = -8; angle <= 8.001; angle += 0.5) {
    if (Math.abs(angle) < 0.01) continue;
    const score = scoreAt(angle);
    if (score > bestScore) {
      bestScore = score;
      best = angle;
    }
  }
  return bestScore > base * 1.07 ? best : 0;
}

function rotateAndTrim(canvas: HTMLCanvasElement, angleDeg: number): HTMLCanvasElement {
  const rad = (angleDeg * Math.PI) / 180;
  const w = canvas.width;
  const h = canvas.height;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const nw = Math.ceil(w * cos + h * sin);
  const nh = Math.ceil(w * sin + h * cos);
  const out = document.createElement('canvas');
  out.width = nw;
  out.height = nh;
  const ctx = out.getContext('2d');
  if (!ctx) return canvas;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, nw, nh);
  ctx.translate(nw / 2, nh / 2);
  ctx.rotate(rad);
  ctx.drawImage(canvas, -w / 2, -h / 2);

  /* Trim the white wedges left by rotation. */
  const frame = ctx.getImageData(0, 0, nw, nh);
  const px = frame.data;
  let minX = nw;
  let minY = nh;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      const i = (y * nw + x) * 4;
      const luma = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      if (luma < 235) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) return out;
  const pad = 14;
  const cx = Math.max(0, minX - pad);
  const cy = Math.max(0, minY - pad);
  const cw = Math.min(nw - cx, maxX - minX + 1 + pad * 2);
  const ch = Math.min(nh - cy, maxY - minY + 1 + pad * 2);
  if (cw < nw * 0.25 || ch < nh * 0.25) return out;
  const trimmed = document.createElement('canvas');
  trimmed.width = cw;
  trimmed.height = ch;
  const tctx = trimmed.getContext('2d');
  if (!tctx) return out;
  tctx.drawImage(out, cx, cy, cw, ch, 0, 0, cw, ch);
  return trimmed;
}

export type ScanVariants = {
  raw: string;
  enhanced: string;
  width: number;
  height: number;
  enhancedWidth: number;
  enhancedHeight: number;
};

/** Build classic and locally enhanced versions from one photo canvas. */
export function scanVariantsFromCanvas(canvas: HTMLCanvasElement): ScanVariants {
  const raw = scanCanvas(canvas);
  const enhancedCanvas = enhanceScanCanvas(canvas);
  return {
    raw,
    enhanced: enhancedCanvas.toDataURL('image/jpeg', 0.92),
    width: canvas.width,
    height: canvas.height,
    enhancedWidth: enhancedCanvas.width,
    enhancedHeight: enhancedCanvas.height,
  };
}

/** Read an image file, scan it and return the scan with its pixel size. */
export async function scanFilePage(file: File): Promise<ScannedPage> {
  const raw = await readAsDataUrl(file);
  const src = await scanify(raw);
  const size = await imageSize(src);
  return {
    src,
    ...size,
    name: file.name.replace(/\.[^.]+$/, '') || 'Scan',
  };
}

/** Read an image file and return raw plus locally enhanced scan variants. */
export async function scanVariantsFromFile(file: File): Promise<ScanVariants> {
  const canvas = await loadImageCanvas(file);
  return scanVariantsFromCanvas(canvas);
}
