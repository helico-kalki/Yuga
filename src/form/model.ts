import { createFile, type WorkspaceFile } from '../lib/storage';
import { tr } from '../lib/i18n';
import type { FormDoc, FormObject, FormPrimitive } from './types';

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
};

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

export function createFormDoc(): FormDoc {
  return {
    version: 1,
    objects: [],
    sketch: null,
    sketches: [],
    planes: { xy: true, xz: true, yz: true },
    sketchPlane: 'xy',
    sketchOffset: 0,
    workFrame: null,
    camera: { yaw: 0.72, pitch: 0.55, distance: 175, tx: 0, ty: 0, tz: 18 },
    grid: true,
    wireframe: false,
    slice: {
      layerHeight: 0.2,
      nozzle: 0.4,
      infill: 20,
      material: 'PLA',
      pricePerKg: 22,
    },
  };
}

export async function createFormFile(name = 'Modell'): Promise<WorkspaceFile<FormDoc>> {
  return createFile<FormDoc>({
    app: 'form',
    name,
    kind: 'form.model',
    data: createFormDoc(),
    meta: { excerpt: '1 Objekt' },
  });
}

export const formExcerpt = (doc: FormDoc) =>
  doc.sketch?.points.length
    ? `${tr('Skizze')} · ${doc.sketch.points.length} ${tr('Punkte')}`
    : `${doc.objects.length} ${doc.objects.length === 1 ? tr('Objekt') : tr('Objekte')}`;
