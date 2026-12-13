import { createFile, type WorkspaceFile } from '../lib/storage';
import { tr } from '../lib/i18n';
import { pointOnPlane } from './geometry';
import type {
  FormDoc,
  FormObject,
  FormPrimitive,
  FormSketch,
  FormSliceSettings,
  SketchPoint,
} from './types';

export const PRIMITIVES: { kind: FormPrimitive; label: string }[] = [
  { kind: 'box', label: 'Quader' },
  { kind: 'cylinder', label: 'Zylinder' },
  { kind: 'sphere', label: 'Kugel' },
  { kind: 'cone', label: 'Kegel' },
];

export const KIND_LABEL: Record<FormPrimitive, string> = {
  box: 'Quader',
  cylinder: 'Zylinder',
  sphere: 'Kugel',
  cone: 'Kegel',
  extrude: 'Extrusion',
  mesh: 'Formteil',
  sketch: 'Skizze',
};

export const DEFAULT_FORM_NAME = '3D model';

export const OBJECT_COLORS = [
  '#8B9DFF',
  '#5FE0A0',
  '#F5B23D',
  '#E0679A',
  '#7CC5FF',
  '#C084FC',
  '#F08060',
  '#D6D8DF',
];

export function createObject(kind: FormPrimitive, index: number): FormObject {
  const round = kind === 'cylinder' || kind === 'sphere' || kind === 'cone';
  return {
    id: `obj-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`,
    kind,
    name: `${KIND_LABEL[kind]} ${index}`,
    x: 0,
    y: 0,
    z: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    w: 40,
    d: round ? 40 : 40,
    h: kind === 'sphere' ? 40 : 40,
    color: OBJECT_COLORS[index % OBJECT_COLORS.length],
  };
}

/** Drop repeated and duplicate closing points so a profile stays a clean ring. */
export function cleanSketchPoints(points: SketchPoint[]): SketchPoint[] {
  const out: SketchPoint[] = [];
  for (const point of points) {
    const last = out[out.length - 1];
    if (last && Math.hypot(last.x - point.x, last.y - point.y) < 0.01) continue;
    out.push({ x: point.x, y: point.y });
  }
  return out;
}

/** A contour counts as closed when its ends meet, within a size-dependent snap. */
export function sketchIsClosed(points: SketchPoint[], explicit?: boolean): boolean {
  if (explicit !== undefined) return explicit;
  if (points.length < 3) return false;
  const first = points[0];
  const last = points[points.length - 1];
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  return Math.hypot(last.x - first.x, last.y - first.y) <= Math.max(6, size * 0.07);
}

/** Turn a drawn sketch into a scene object: one face when closed, lines when open. */
export function createSketchObject(
  sketch: FormSketch,
  index: number,
  sketchId?: string,
): FormObject {
  const cleaned = cleanSketchPoints(sketch.points);
  const closed = sketchIsClosed(cleaned, sketch.closed);
  const lastPoint = cleaned[cleaned.length - 1];
  const points =
    closed &&
    cleaned.length > 3 &&
    lastPoint &&
    Math.hypot(lastPoint.x - cleaned[0].x, lastPoint.y - cleaned[0].y) < 0.01
      ? cleaned.slice(0, -1)
      : cleaned;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const base = pointOnPlane(sketch.plane ?? 'xy', sketch.offset ?? 0, { x: cx, y: cy }, sketch.frame);
  return {
    id: `obj-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`,
    kind: 'sketch',
    /* Stored names stay English: a point, a line or a closed shape. */
    name:
      points.length === 1
        ? `Point ${index}`
        : closed
          ? `Shape ${index}`
          : `Line ${index}`,
    x: Math.round(base.x * 100) / 100,
    y: Math.round(base.y * 100) / 100,
    z: Math.round(base.z * 100) / 100,
    rx: 0,
    ry: 0,
    rz: 0,
    w: Math.max(1, Math.round(Math.max(...xs) - Math.min(...xs))),
    d: Math.max(1, Math.round(Math.max(...ys) - Math.min(...ys))),
    h: 0,
    color: '#8B9DFF',
    profile: points.map((point) => ({
      x: Math.round((point.x - cx) * 100) / 100,
      y: Math.round((point.y - cy) * 100) / 100,
    })),
    plane: sketch.plane ?? 'xy',
    frame: sketch.frame,
    closed,
    sketchId,
  };
}

/** Fills slicer fields added after older documents were saved. */
export function normalizeSlice(
  source: Partial<FormSliceSettings> & { nozzle?: number } | null | undefined,
): FormSliceSettings {
  return {
    layerHeight: source?.layerHeight ?? 0.2,
    nozzleWidth: source?.nozzleWidth ?? source?.nozzle ?? 0.4,
    infill: source?.infill ?? 20,
    infillPattern: source?.infillPattern ?? 'grid',
    wallLoops: source?.wallLoops ?? 2,
    topLayers: source?.topLayers ?? 4,
    bottomLayers: source?.bottomLayers ?? 3,
    supports: source?.supports ?? false,
    supportAngle: source?.supportAngle ?? 45,
    material: source?.material ?? 'PLA',
    pricePerKg: source?.pricePerKg ?? 22,
  };
}

export function createFormDoc(): FormDoc {
  return {
    version: 1,
    objects: [],
    sketch: null,
    sketches: [],
    sketchGroups: [],
    planes: { xy: true, xz: true, yz: true },
    sketchPlane: 'xy',
    sketchOffset: 0,
    workFrame: null,
    camera: { yaw: 0.72, pitch: 0.55, distance: 175, tx: 0, ty: 0, tz: 18 },
    grid: true,
    wireframe: false,
    slice: normalizeSlice(null),
  };
}

export async function createFormFile(
  name = DEFAULT_FORM_NAME,
): Promise<WorkspaceFile<FormDoc>> {
  return createFile<FormDoc>({
    app: 'form',
    name,
    kind: 'form.model',
    data: createFormDoc(),
    meta: { excerpt: '1 object' },
  });
}

export const formExcerpt = (doc: FormDoc) =>
  doc.sketch?.points.length
    ? `Sketch · ${doc.sketch.points.length} points`
    : `${doc.objects.length} ${doc.objects.length === 1 ? 'object' : 'objects'}`;
