import wasmUrl from './scene.wasm?url';
import type { Tri } from './geometry';
import type { CameraBasis } from './render';

/**
 * The 3D scene raster of the Form viewport, from `form-rs` built to
 * WebAssembly. It keeps a depth buffer, so a surface, an edge line or the
 * plate shadow never shows up through a body that stands in front of it.
 *
 * While the module loads (or when it cannot load) `render.ts` paints the
 * triangles itself.
 */
interface SceneExports {
  memory: WebAssembly.Memory;
  scene_begin: (width: number, height: number, wireframe: number) => void;
  scene_setup: (ptr: number) => void;
  input_ptr: (bytes: number) => number;
  scene_tris: (count: number) => void;
  scene_fill: () => void;
  scene_edges: () => void;
  pixels_ptr: () => number;
}

const SETUP_FLOATS = 23;
const TRI_FLOATS = 16;
/** Most pixels the raster draws; the buffer stays small on huge screens. */
const PIXEL_BUDGET = 4_200_000;

let scene: SceneExports | null = null;
let loading: Promise<SceneExports | null> | null = null;
let canvas: HTMLCanvasElement | null = null;
let image: ImageData | null = null;

function load(): Promise<SceneExports | null> {
  if (!loading) {
    loading = (async () => {
      try {
        const response = await fetch(wasmUrl);
        if (!response.ok) return null;
        const bytes = await response.arrayBuffer();
        const { instance } = await WebAssembly.instantiate(bytes, {});
        scene = instance.exports as unknown as SceneExports;
        return scene;
      } catch {
        return null;
      }
    })();
  }
  return loading;
}

/** The loaded raster, or null while the module is still loading. */
export function sceneRaster(): SceneExports | null {
  return scene;
}

export interface SceneFrame {
  ctx: CanvasRenderingContext2D;
  /** Viewport size in CSS pixels. */
  width: number;
  height: number;
  devicePixelRatio: number;
  camera: CameraBasis;
  tris: Tri[];
  wireframe: boolean;
  light: { x: number; y: number; z: number };
}

/**
 * Draws the bodies, their edges and the plate shadow. Returns false when the
 * module is not ready, so the caller can fall back to the canvas renderer.
 */
export function drawScene(frame: SceneFrame): boolean {
  const exports = scene;
  if (!exports) {
    void load();
    return false;
  }
  const { ctx, width, height, tris } = frame;
  if (width < 4 || height < 4 || tris.length === 0) return false;

  // Draw at device resolution so edges stay sharp, but keep the buffer in a
  // sane size on large high-density screens.
  const budgetScale = Math.sqrt(PIXEL_BUDGET / (width * height));
  const scale = Math.max(0.5, Math.min(frame.devicePixelRatio || 1, budgetScale));
  const pw = Math.max(4, Math.round(width * scale));
  const ph = Math.max(4, Math.round(height * scale));

  exports.scene_begin(pw, ph, frame.wireframe ? 1 : 0);

  const setup = new Float32Array(SETUP_FLOATS);
  const cam = frame.camera;
  setup.set([
    cam.eye.x,
    cam.eye.y,
    cam.eye.z,
    cam.right.x,
    cam.right.y,
    cam.right.z,
    cam.up.x,
    cam.up.y,
    cam.up.z,
    cam.forward.x,
    cam.forward.y,
    cam.forward.z,
    cam.focal * scale,
    cam.scale * scale,
    cam.ortho ? 1 : 0,
    cam.cx * scale,
    cam.cy * scale,
    frame.light.x,
    frame.light.y,
    frame.light.z,
  ]);
  // The view vector points from the model centre towards the eye.
  const viewLength = Math.hypot(cam.eye.x, cam.eye.y, cam.eye.z) || 1;
  setup.set(
    [cam.eye.x / viewLength, cam.eye.y / viewLength, cam.eye.z / viewLength],
    SETUP_FLOATS - 3,
  );
  const setupPtr = exports.input_ptr(SETUP_FLOATS * 4);
  new Float32Array(exports.memory.buffer, setupPtr, SETUP_FLOATS).set(setup);
  exports.scene_setup(setupPtr);

  const objects = new Map<string, number>();
  const buffer = new Float32Array(tris.length * TRI_FLOATS);
  for (let i = 0; i < tris.length; i += 1) {
    const tri = tris[i];
    let object = objects.get(tri.objectId);
    if (object === undefined) {
      object = objects.size;
      objects.set(tri.objectId, object);
    }
    const [r, g, b] = colourOf(tri.color);
    const at = i * TRI_FLOATS;
    buffer[at] = tri.a.x;
    buffer[at + 1] = tri.a.y;
    buffer[at + 2] = tri.a.z;
    buffer[at + 3] = tri.b.x;
    buffer[at + 4] = tri.b.y;
    buffer[at + 5] = tri.b.z;
    buffer[at + 6] = tri.c.x;
    buffer[at + 7] = tri.c.y;
    buffer[at + 8] = tri.c.z;
    buffer[at + 9] = tri.normal.x;
    buffer[at + 10] = tri.normal.y;
    buffer[at + 11] = tri.normal.z;
    buffer[at + 12] = r;
    buffer[at + 13] = g;
    buffer[at + 14] = b;
    buffer[at + 15] = object;
  }
  const triPtr = exports.input_ptr(buffer.byteLength);
  new Float32Array(exports.memory.buffer, triPtr, buffer.length).set(buffer);
  exports.scene_tris(tris.length);

  exports.scene_fill();
  exports.scene_edges();

  const pixels = new Uint8ClampedArray(
    exports.memory.buffer,
    exports.pixels_ptr(),
    pw * ph * 4,
  );
  if (!image || image.width !== pw || image.height !== ph) {
    image = new ImageData(pw, ph);
    canvas = document.createElement('canvas');
    canvas.width = pw;
    canvas.height = ph;
  }
  image.data.set(pixels);
  const off = canvas!;
  off.getContext('2d')!.putImageData(image, 0, 0);
  ctx.drawImage(off, 0, 0, width, height);
  return true;
}

const shades = new Map<string, [number, number, number]>();

function colourOf(color: string): [number, number, number] {
  const cached = shades.get(color);
  if (cached) return cached;
  const hex = color.replace('#', '').trim();
  let value: [number, number, number] = [139, 157, 255];
  if (hex.length === 3) {
    value = [
      parseInt(hex[0] + hex[0], 16),
      parseInt(hex[1] + hex[1], 16),
      parseInt(hex[2] + hex[2], 16),
    ];
  } else if (hex.length >= 6) {
    value = [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }
  shades.set(color, value);
  return value;
}

/* The module loads once per page, in the background. */
void load();
