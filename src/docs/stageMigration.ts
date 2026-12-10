import { paletteById } from '../lib/palettes';
import { uid } from '../lib/utils';
import type { CanvasScene, Doc, DocElement } from './types';

type UnknownRecord = Record<string, unknown>;

const SLIDE_W = 1280;
const SLIDE_H = 720;
const GAP = 80;

const record = (value: unknown): UnknownRecord | null =>
  value && typeof value === 'object' ? (value as UnknownRecord) : null;

const clone = <T,>(value: T): T => {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
};

/**
 * Stage decks were ordered 16:9 slides. Canvas already supports the same
 * elements plus scenes, so each slide becomes one horizontal scene and every
 * element keeps its position inside that scene.
 */
export function stageDeckToCanvas(data: unknown): Doc | null {
  const deck = record(data);
  if (!deck || !Array.isArray(deck.slides)) return null;

  const theme = typeof deck.theme === 'string' ? deck.theme : 'paper';
  const palette = paletteById(theme);
  const scenes: CanvasScene[] = [];
  const elements: DocElement[] = [];

  deck.slides.forEach((entry, index) => {
    const slide = record(entry);
    if (!slide) return;
    const sceneX = index * (SLIDE_W + GAP);
    const source = Array.isArray(slide.elements) ? slide.elements : [];

    for (const item of source) {
      const element = record(item);
      if (!element || typeof element.x !== 'number' || typeof element.y !== 'number') continue;
      const copy = clone(element) as unknown as DocElement;
      copy.x += sceneX;
      elements.push(copy);
    }

    scenes.push({
      id: uid('sc_'),
      name: `Folie ${index + 1}`,
      x: sceneX,
      y: 0,
      w: SLIDE_W,
      h: SLIDE_H,
      background:
        typeof slide.background === 'string' ? slide.background : palette.background,
      transition: 'jump',
      sequence: [],
    });
  });

  if (!scenes.length) {
    scenes.push({
      id: uid('sc_'),
      name: 'Folie 1',
      x: 0,
      y: 0,
      w: SLIDE_W,
      h: SLIDE_H,
      background: palette.background,
      transition: 'jump',
      sequence: [],
    });
  }

  return {
    version: 1,
    mode: 'canvas',
    palette: theme,
    page: { type: 'doc', content: [{ type: 'paragraph' }] },
    elements,
    connections: [],
    scenes,
    view: { x: 40, y: 40, zoom: 1 },
    defaultFont: 'Geist',
    defaultFontSize: 17,
  };
}
