import { uiText } from '../lib/i18n';
import { getSettings } from '../lib/settings';
import { elementBounds } from './geometry';
import type { CanvasScene, Doc, DocElement } from './types';

export const SCENE_GRID = 8;
/** Visible dot grid and magnetic canvas spacing. */
export const CANVAS_GRID = 24;
export const SCENE_ASPECT = 16 / 9;

/** Largest centered 16:9 rectangle inside a world-space viewport. */
export function sceneFromViewport(viewport: {
  x: number;
  y: number;
  w: number;
  h: number;
}): { x: number; y: number; w: number; h: number } {
  const w = Math.max(160, viewport.w);
  const h = Math.max(90, viewport.h);
  const width = Math.max(160, Math.floor(Math.min(w, h * SCENE_ASPECT) / 16) * 16);
  const height = (width * 9) / 16;
  return {
    x: Math.round((viewport.x + (w - width) / 2) / SCENE_GRID) * SCENE_GRID,
    y: Math.round((viewport.y + (h - height) / 2) / SCENE_GRID) * SCENE_GRID,
    w: width,
    h: height,
  };
}

export const sceneElements = (doc: Doc, scene: CanvasScene): DocElement[] =>
  doc.elements.filter((el) => {
    const b = elementBounds(el);
    return (
      b.x < scene.x + scene.w &&
      b.x + b.w > scene.x &&
      b.y < scene.y + scene.h &&
      b.y + b.h > scene.y
    );
  });

/** Explicit reveal groups. An empty list means everything appears at once. */
export function sceneSteps(doc: Doc, scene: CanvasScene): string[][] {
  const ids = new Set(sceneElements(doc, scene).map((el) => el.id));
  const steps: string[][] = [];
  for (const entry of scene.sequence) {
    const group = (Array.isArray(entry) ? entry : [entry]).filter((id) => ids.has(id));
    if (group.length) steps.push([...new Set(group)]);
  }
  return steps;
}

/** Flattened ids, e.g. for progress checks. */
export function sceneSequence(doc: Doc, scene: CanvasScene): string[] {
  return sceneSteps(doc, scene).flat();
}

export const sceneTitle = (doc: Doc, scene: CanvasScene, index: number) => {
  if (scene.name) return scene.name;
  const note = sceneElements(doc, scene).find(
    (el) => el.type === 'note' && el.text.trim(),
  );
  const text = note && note.type === 'note' ? note.text.trim().split('\n')[0] : '';
  return text
    ? text.slice(0, 32)
    : `${uiText(getSettings().language, 'Szene')} ${index + 1}`;
};

