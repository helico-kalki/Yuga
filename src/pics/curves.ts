export type CurveMode = 'rgb' | 'luminance';
export type CurveChannel = 'red' | 'green' | 'blue' | 'luminance';

export interface CurvePoint {
  /** Input level, 0…1. */
  x: number;
  /** Output level, 0…1. */
  y: number;
}

export interface CurvesState {
  mode: CurveMode;
  active: CurveChannel;
  enabled: Record<CurveChannel, boolean>;
  red: CurvePoint[];
  green: CurvePoint[];
  blue: CurvePoint[];
  luminance: CurvePoint[];
}

export const identityCurve = (): CurvePoint[] => [
  { x: 0, y: 0 },
  { x: 1, y: 1 },
];

export const createCurves = (): CurvesState => ({
  mode: 'rgb',
  active: 'red',
  enabled: { red: true, green: true, blue: true, luminance: true },
  red: identityCurve(),
  green: identityCurve(),
  blue: identityCurve(),
  luminance: identityCurve(),
});

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** Sort points and guarantee an endpoint at 0 and 1. */
export function normalizeCurve(points: CurvePoint[]): CurvePoint[] {
  const sorted = points
    .map((point) => ({ x: clamp01(point.x), y: clamp01(point.y) }))
    .sort((a, b) => a.x - b.x);
  if (!sorted.length) return identityCurve();
  if (sorted[0].x > 0) sorted.unshift({ x: 0, y: sorted[0].y });
  if (sorted[sorted.length - 1].x < 1) {
    sorted.push({ x: 1, y: sorted[sorted.length - 1].y });
  }
  const unique: CurvePoint[] = [];
  for (const point of sorted) {
    const previous = unique[unique.length - 1];
    if (previous && Math.abs(previous.x - point.x) < 0.0001) {
      unique[unique.length - 1] = point;
    } else {
      unique.push(point);
    }
  }
  return unique;
}

/** The index at which a point at x belongs, keeping both endpoints intact. */
export function insertCurvePoint(
  points: CurvePoint[],
  x: number,
  y: number,
): { points: CurvePoint[]; index: number } {
  const curve = normalizeCurve(points);
  const px = clamp01(x);
  const py = clamp01(y);
  let index = curve.findIndex((point) => point.x > px);
  if (index < 0) index = curve.length;
  if (index === 0) index = 1;
  if (index >= curve.length) index = curve.length - 1;
  const next = [...curve];
  next.splice(index, 0, { x: px, y: py });
  return { points: normalizeCurve(next), index };
}

/** Move a point without letting it cross its neighbours or the endpoints. */
export function moveCurvePoint(
  points: CurvePoint[],
  index: number,
  x: number,
  y: number,
): CurvePoint[] {
  const curve = normalizeCurve(points);
  if (index <= 0 || index >= curve.length - 1) {
    /* Endpoints stay at the left/right edge but can move vertically. */
    const next = [...curve];
    const endpoint = index <= 0 ? 0 : curve.length - 1;
    next[endpoint] = { x: endpoint === 0 ? 0 : 1, y: clamp01(y) };
    return next;
  }
  const min = curve[index - 1].x + 0.008;
  const max = curve[index + 1].x - 0.008;
  const next = [...curve];
  next[index] = {
    x: Math.min(max, Math.max(min, clamp01(x))),
    y: clamp01(y),
  };
  return next;
}

export function removeCurvePoint(points: CurvePoint[], index: number): CurvePoint[] {
  const curve = normalizeCurve(points);
  if (index <= 0 || index >= curve.length - 1) return curve;
  return curve.filter((_, pointIndex) => pointIndex !== index);
}

/** Monotone cubic Hermite interpolation through the control points. */
export function evaluateCurve(points: CurvePoint[], x: number): number {
  const curve = normalizeCurve(points);
  if (x <= curve[0].x) return curve[0].y;
  if (x >= curve[curve.length - 1].x) return curve[curve.length - 1].y;
  if (curve.length === 1) return curve[0].y;

  const n = curve.length;
  const h: number[] = [];
  const delta: number[] = [];
  for (let i = 0; i < n - 1; i += 1) {
    const dx = curve[i + 1].x - curve[i].x;
    h.push(dx);
    delta.push((curve[i + 1].y - curve[i].y) / dx);
  }

  const slope: number[] = new Array(n);
  slope[0] = delta[0];
  slope[n - 1] = delta[n - 2];
  for (let i = 1; i < n - 1; i += 1) {
    if (delta[i - 1] * delta[i] <= 0) {
      slope[i] = 0;
    } else {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      slope[i] = (w1 + w2) / (w1 / delta[i - 1] + w2 / delta[i]);
    }
  }

  let index = 0;
  while (index < n - 2 && x > curve[index + 1].x) index += 1;
  const x0 = curve[index].x;
  const x1 = curve[index + 1].x;
  const t = (x - x0) / (x1 - x0);
  const t2 = t * t;
  const t3 = t2 * t;
  const y =
    (2 * t3 - 3 * t2 + 1) * curve[index].y +
    (t3 - 2 * t2 + t) * h[index] * slope[index] +
    (-2 * t3 + 3 * t2) * curve[index + 1].y +
    (t3 - t2) * h[index] * slope[index + 1];
  return clamp01(y);
}

export function curveLut(points: CurvePoint[]): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i += 1) {
    lut[i] = Math.round(evaluateCurve(points, i / 255) * 255);
  }
  return lut;
}

export function curvesActive(state: CurvesState): boolean {
  if (state.mode === 'luminance') return state.enabled.luminance;
  return state.enabled.red || state.enabled.green || state.enabled.blue;
}

/** Apply the curves to the pixels of a canvas, preserving alpha. */
export function applyCurvesToCanvas(
  canvas: HTMLCanvasElement,
  state: CurvesState,
): void {
  if (!curvesActive(state)) return;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;

  if (state.mode === 'luminance') {
    if (!state.enabled.luminance) return;
    const lut = curveLut(state.luminance);
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const next = lut[Math.round(luma)];
      if (luma <= 0.0001) {
        data[i] = next;
        data[i + 1] = next;
        data[i + 2] = next;
      } else {
        const factor = next / luma;
        data[i] = Math.round(Math.min(255, r * factor));
        data[i + 1] = Math.round(Math.min(255, g * factor));
        data[i + 2] = Math.round(Math.min(255, b * factor));
      }
    }
    ctx.putImageData(image, 0, 0);
    return;
  }

  const red = state.enabled.red ? curveLut(state.red) : null;
  const green = state.enabled.green ? curveLut(state.green) : null;
  const blue = state.enabled.blue ? curveLut(state.blue) : null;
  for (let i = 0; i < data.length; i += 4) {
    if (red) data[i] = red[data[i]];
    if (green) data[i + 1] = green[data[i + 1]];
    if (blue) data[i + 2] = blue[data[i + 2]];
  }
  ctx.putImageData(image, 0, 0);
}
