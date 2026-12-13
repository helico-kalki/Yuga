import { createCanvas, type Point } from './ops';

/**
 * Perspective and warp use normalized destination points. The source is always
 * the regular rectangle of the active canvas; the points describe where its
 * grid lands in the output.
 */
export type TransformKind = 'perspective' | 'warp';

export const perspectivePoints = (): Point[] => [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export const warpPoints = (steps = 4): Point[] => {
  const points: Point[] = [];
  for (let row = 0; row < steps; row += 1) {
    for (let column = 0; column < steps; column += 1) {
      points.push({ x: column / (steps - 1), y: row / (steps - 1) });
    }
  }
  return points;
};

/** Eight homography coefficients followed by the constant 1. */
type Homography = number[];

function solveLinear(matrix: number[][]): number[] | null {
  const size = matrix.length;
  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(matrix[row][column]) > Math.abs(matrix[pivot][column])) pivot = row;
    }
    if (Math.abs(matrix[pivot][column]) < 1e-10) return null;
    [matrix[column], matrix[pivot]] = [matrix[pivot], matrix[column]];
    const divisor = matrix[column][column];
    for (let cell = column; cell <= size; cell += 1) matrix[column][cell] /= divisor;
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const factor = matrix[row][column];
      if (!factor) continue;
      for (let cell = column; cell <= size; cell += 1) {
        matrix[row][cell] -= factor * matrix[column][cell];
      }
    }
  }
  return matrix.map((row) => row[size]);
}

/** Maps points in `from` onto the matching points in `to`. */
function homography(from: Point[], to: Point[]): Homography | null {
  const rows: number[][] = [];
  for (let index = 0; index < 4; index += 1) {
    const u = from[index].x;
    const v = from[index].y;
    const x = to[index].x;
    const y = to[index].y;
    rows.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x]);
    rows.push([0, 0, 0, u, v, 1, -u * y, -v * y, y]);
  }
  const solution = solveLinear(rows);
  return solution ? [...solution, 1] : null;
}

const project = (matrix: Homography, x: number, y: number): Point | null => {
  const divisor = matrix[6] * x + matrix[7] * y + matrix[8];
  if (Math.abs(divisor) < 1e-10) return null;
  return {
    x: (matrix[0] * x + matrix[1] * y + matrix[2]) / divisor,
    y: (matrix[3] * x + matrix[4] * y + matrix[5]) / divisor,
  };
};

/**
 * Bilinear sampling, clamped at the image edge. Coordinates are in source
 * pixels, with the pixel centre at (x + 0.5, y + 0.5).
 */
function sample(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  out: Uint8ClampedArray,
  index: number,
) {
  const sx = Math.min(width - 1, Math.max(0, x));
  const sy = Math.min(height - 1, Math.max(0, y));
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const fx = sx - x0;
  const fy = sy - y0;
  const i00 = (y0 * width + x0) * 4;
  const i10 = (y0 * width + x1) * 4;
  const i01 = (y1 * width + x0) * 4;
  const i11 = (y1 * width + x1) * 4;
  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;
  for (let channel = 0; channel < 4; channel += 1) {
    out[index + channel] =
      data[i00 + channel] * w00 +
      data[i10 + channel] * w10 +
      data[i01 + channel] * w01 +
      data[i11 + channel] * w11;
  }
}

const EPSILON = 1e-7;

/** Warps `source` with either a projective quad or a bilinear mesh. */
export function transformCanvas(
  source: HTMLCanvasElement,
  kind: TransformKind,
  points: Point[],
  width = source.width,
  height = source.height,
): HTMLCanvasElement {
  const output = createCanvas(width, height);
  const outCtx = output.getContext('2d')!;
  const sourceCtx = source.getContext('2d')!;
  const sourceData = sourceCtx.getImageData(0, 0, source.width, source.height);
  const outImage = outCtx.createImageData(width, height);
  const data = sourceData.data;
  const out = outImage.data;
  const sw = source.width;
  const sh = source.height;

  if (kind === 'perspective') {
    const sourceCorners = perspectivePoints();
    const inverse = homography(points, sourceCorners);
    if (!inverse) {
      outCtx.putImageData(outImage, 0, 0);
      return output;
    }
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const mapped = project(inverse, (x + 0.5) / width, (y + 0.5) / height);
        if (!mapped || mapped.x < 0 || mapped.x > 1 || mapped.y < 0 || mapped.y > 1) continue;
        sample(data, sw, sh, mapped.x * sw, mapped.y * sh, out, (y * width + x) * 4);
      }
    }
    outCtx.putImageData(outImage, 0, 0);
    return output;
  }

  const steps = Math.max(2, Math.round(Math.sqrt(points.length)));
  const srcGrid = (column: number, row: number) => ({
    x: (column / (steps - 1)) * sw,
    y: (row / (steps - 1)) * sh,
  });
  const dstGrid = (column: number, row: number) => ({
    x: points[row * steps + column].x * width,
    y: points[row * steps + column].y * height,
  });

  const drawTriangle = (
    q0: Point,
    q1: Point,
    q2: Point,
    s0: Point,
    s1: Point,
    s2: Point,
  ) => {
    const minX = Math.max(0, Math.floor(Math.min(q0.x, q1.x, q2.x)));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(q0.x, q1.x, q2.x)));
    const minY = Math.max(0, Math.floor(Math.min(q0.y, q1.y, q2.y)));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(q0.y, q1.y, q2.y)));
    const denominator =
      (q1.x - q0.x) * (q2.y - q0.y) - (q2.x - q0.x) * (q1.y - q0.y);
    if (Math.abs(denominator) < EPSILON) return;
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const px = x + 0.5;
        const py = y + 0.5;
        const l1 =
          ((px - q0.x) * (q2.y - q0.y) - (q2.x - q0.x) * (py - q0.y)) / denominator;
        const l2 =
          ((q1.x - q0.x) * (py - q0.y) - (px - q0.x) * (q1.y - q0.y)) / denominator;
        const l0 = 1 - l1 - l2;
        if (l1 < -EPSILON || l2 < -EPSILON || l0 < -EPSILON) continue;
        const sourceX = l0 * s0.x + l1 * s1.x + l2 * s2.x;
        const sourceY = l0 * s0.y + l1 * s1.y + l2 * s2.y;
        sample(data, sw, sh, sourceX, sourceY, out, (y * width + x) * 4);
      }
    }
  };

  for (let row = 0; row < steps - 1; row += 1) {
    for (let column = 0; column < steps - 1; column += 1) {
      const q00 = dstGrid(column, row);
      const q10 = dstGrid(column + 1, row);
      const q11 = dstGrid(column + 1, row + 1);
      const q01 = dstGrid(column, row + 1);
      const s00 = srcGrid(column, row);
      const s10 = srcGrid(column + 1, row);
      const s11 = srcGrid(column + 1, row + 1);
      const s01 = srcGrid(column, row + 1);
      drawTriangle(q00, q10, q11, s00, s10, s11);
      drawTriangle(q00, q11, q01, s00, s11, s01);
    }
  }
  outCtx.putImageData(outImage, 0, 0);
  return output;
}
