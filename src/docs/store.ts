import { create } from 'zustand';
import type { JSONContent } from '@tiptap/react';
import type { WorkspaceFile } from '../lib/storage';
import type { LineStyle } from '../lib/lineStyle';
import { paletteById, type Palette } from '../lib/palettes';
import { getSettings } from '../lib/settings';
import { clamp, uid } from '../lib/utils';
import { normalizeFont } from '../lib/fonts';
import {
  DEFAULT_PAGE_SETUP,
  type CanvasScene,
  type CanvasView,
  type Connection,
  type Doc,
  type DocElement,
  type DocMode,
  type LineElement,
  type LineHeadKind,
  type PageSetup,
  type PageTransform,
  type ShapeKind,
} from './types';
import { anchorPoint, elementBounds } from './geometry';

/** A widget selected inside a text page's canvas block. The page inspector
 *  renders it like a canvas element while the block owns the storage. */
export interface PageInspect {
  element: DocElement;
  patch: (patch: Partial<DocElement>, record?: boolean) => void;
  arrange: (action: 'front' | 'back' | 'duplicate' | 'delete') => void;
  /** Clear the selection in the owning canvas block. */
  close: () => void;
}

export type Tool =
  | 'select'
  | 'pen'
  | 'marker'
  | 'eraser'
  | 'vector'
  | 'text'
  | 'shape'
  | 'note'
  | 'image'
  | 'laser'
  | 'connect';

export type LaserMode = 'infinite' | 'capped' | 'point';

export interface CanvasStyle {
  penColor: string;
  penSize: number;
  /** Ink opacity for new pen strokes, 0–1. */
  penAlpha: number;
  /** Opacity of vector lines, 0–1; separate from the pen ink. */
  vectorAlpha: number;
  /** The highlighter keeps its own colour, base width and opacity. */
  markerColor: string;
  markerSize: number;
  markerAlpha: number;
  /** Round highlighter nib or a flat, rectangular one. */
  markerTip: 'round' | 'rect';
  /** Pattern for new pen strokes and shapes. */
  lineStyle: LineStyle;
  fill: string;
  /** 0–1 opacity of the shape fill. */
  fillAlpha: number;
  stroke: string;
  /** 0–1 opacity of the shape outline. */
  strokeAlpha: number;
  strokeWidth: number;
  dashed: boolean;
  shape: ShapeKind;
  textColor: string;
  /** 0–1 opacity of the text colour. */
  textColorAlpha: number;
  fontFamily: string;
  fontSize: number;
  /** Highlight behind selected new text; `transparent` means none. */
  textHighlight: string;
  /** 0–1 opacity of the highlight colour. */
  textHighlightAlpha: number;
  /** Background colour of a new text box; separate from the highlight. */
  textBackground: string;
  /** 0–1 opacity of the text box background. */
  textBackgroundAlpha: number;
  /** Border colour of a new text box; `transparent` means no border. */
  textStroke: string;
  /** 0–1 opacity of the text box border. */
  textStrokeAlpha: number;
  /** Width of the text box border in pixels. */
  textBorderWidth: number;
  /** Border pattern of a new text box. */
  textLineStyle: LineStyle;
  /** Horizontal and vertical inner spacing of a new text box. */
  textPaddingX: number;
  textPaddingY: number;
  /** Corner radius of a new text box; 0 is square. */
  textRadius: number;
  /** Colour of the text box shadow/glow; `transparent` means none. */
  textShadowColor: string;
  /** 0–1 opacity of a new text box shadow/glow. */
  textShadowAlpha: number;
  /** Blur radius of the text box shadow/glow in pixels. */
  textShadowRadius: number;
  /** Colour of the shape shadow/glow; `transparent` means none. */
  shapeShadowColor: string;
  /** 0–1 opacity of a new shape shadow/glow. */
  shapeShadowAlpha: number;
  /** Blur radius of the shape shadow/glow in pixels. */
  shapeShadowRadius: number;
  /** Colour of the vector line shadow/glow; `transparent` means none. */
  vectorShadowColor: string;
  /** 0–1 opacity of a new vector shadow/glow. */
  vectorShadowAlpha: number;
  /** Blur radius of the vector line shadow/glow in pixels. */
  vectorShadowRadius: number;
  textAlign: 'left' | 'center' | 'right' | 'justify';
  textLineHeight: number;
  /** Type style for new text: bold, italic, underline and strike. */
  textBold: boolean;
  textItalic: boolean;
  textUnderline: boolean;
  textStrike: boolean;
  /** Superscript or subscript text. */
  textScript: 'none' | 'sub' | 'super';
  arrowEnd: boolean;
  /** Arrow at the start point of a new line. */
  arrowStart: boolean;
  /** Head shape for new lines; `none` draws a plain end. */
  headKind: LineHeadKind;
  /** Pen pressure from graphic tablets controls stroke width. */
  pressure: boolean;
  /** How long the laser trail is kept while drawing. */
  laserMode: LaserMode;
  /** Whole strokes disappear, or only the part under the eraser circle. */
  eraserMode: 'partial' | 'whole';
  /** Eraser circle radius in canvas units. */
  eraserSize: number;
}

const clone = <T,>(value: T): T =>
  typeof structuredClone === 'function'
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value));

interface DocStore {
  file: WorkspaceFile<Doc> | null;
  doc: Doc | null;
  title: string;
  dirty: boolean;
  tool: Tool;
  selected: string[];
  /** Selected vector node; the owning line stays in `selected`. */
  selectedNode: { id: string; index: number } | null;
  selectedScene: string | null;
  connectingFrom: string | null;
  past: Doc[];
  future: Doc[];
  style: CanvasStyle;
  leftPanel: 'tool' | 'doc';
  inspectorOpen: boolean;
  /** Page text docs put their selected widget here; canvas mode leaves it null. */
  pageInspect: PageInspect | null;
  setPageInspect: (value: PageInspect | null) => void;
  loading: boolean;
  notFound: boolean;

  init: (file: WorkspaceFile<Doc>) => void;
  clear: () => void;
  setLoading: (loading: boolean) => void;
  setNotFound: (v: boolean) => void;
  setTitle: (title: string) => void;
  setPages: (pages: JSONContent[]) => void;
  setPageSetup: (setup: PageSetup) => void;
  setPageTransforms: (transforms: PageTransform[]) => void;
  setPalette: (id: string) => void;
  /** Replace the loaded document after the chat changed it in another tab. */
  replaceDoc: (data: Doc, dirty?: boolean) => void;
  /** Repaint palette-linked colors after a custom palette was edited in place. */
  recolorPalette: (from: Palette, to: Palette) => void;
  setTool: (tool: Tool) => void;
  setStyle: (patch: Partial<CanvasStyle>) => void;
  select: (ids: string[], additive?: boolean) => void;
  selectNode: (id: string, index: number | null) => void;
  selectAll: () => void;
  setConnectingFrom: (id: string | null) => void;
  pushHistory: () => void;
  undo: () => void;
  redo: () => void;
  addElement: (element: DocElement) => void;
  /** Insert several elements as one undo step, optionally replacing others. */
  addElements: (
    elements: DocElement[],
    removeIds?: string[],
    placement?: 'front' | 'back',
  ) => void;
  /** Append elements and connections without replacing the current canvas. */
  importElements: (elements: DocElement[], connections?: Connection[]) => void;
  updateElement: (id: string, patch: Partial<DocElement>, record?: boolean) => void;
  deleteSelected: () => void;
  deleteElements: (ids: string[]) => void;
  /** Replace elements in place without adding another undo step. */
  replaceElements: (
    replacements: { removeId: string; elements: DocElement[] }[],
  ) => void;
  duplicateSelected: () => void;
  reorderSelected: (dir: 'front' | 'back') => void;
  reorderElements: (ids: string[]) => void;
  addConnection: (
    from: string,
    to: string,
    fromAnchor?: Connection['fromAnchor'],
    toAnchor?: Connection['toAnchor'],
  ) => void;
  removeConnection: (id: string) => void;
  addScene: (scene: CanvasScene) => void;
  updateScene: (id: string, patch: Partial<CanvasScene>, record?: boolean) => void;
  deleteScene: (id: string) => void;
  moveScene: (id: string, dir: 'up' | 'down') => void;
  moveSceneTo: (id: string, to: number) => void;
  selectScene: (id: string | null) => void;
  setView: (view: Partial<CanvasView>) => void;
  toggleInspector: () => void;
}

const defaultStyle: CanvasStyle = {
  penColor: '#B4472A',
  penSize: 1,
  penAlpha: 1,
  vectorAlpha: 1,
  markerColor: '#FFE66D',
  markerSize: 4,
  markerAlpha: 0.5,
  markerTip: 'round',
  lineStyle: 'solid',
  fill: '#E8DFD0',
  fillAlpha: 1,
  stroke: '#1B1712',
  strokeAlpha: 1,
  strokeWidth: 1.5,
  dashed: false,
  shape: 'rect',
  textColor: '#1B1712',
  textColorAlpha: 1,
  fontFamily: 'Geist',
  fontSize: 18,
  textHighlight: 'transparent',
  textHighlightAlpha: 1,
  textBackground: 'transparent',
  textBackgroundAlpha: 1,
  textStroke: 'transparent',
  textStrokeAlpha: 1,
  textBorderWidth: 1.5,
  textLineStyle: 'solid',
  textPaddingX: 0,
  textPaddingY: 0,
  textRadius: 0,
  textShadowColor: 'transparent',
  textShadowAlpha: 1,
  textShadowRadius: 0,
  shapeShadowColor: 'transparent',
  shapeShadowAlpha: 1,
  shapeShadowRadius: 0,
  vectorShadowColor: 'transparent',
  vectorShadowAlpha: 1,
  vectorShadowRadius: 0,
  textAlign: 'left',
  textLineHeight: 1.32,
  textBold: false,
  textItalic: false,
  textUnderline: false,
  textStrike: false,
  textScript: 'none',
  arrowEnd: true,
  arrowStart: false,
  headKind: 'triangle',
  pressure: true,
  laserMode: 'capped',
  eraserMode: 'partial',
  eraserSize: 13,
};

type PaletteRole = 'background' | 'surface' | 'ink' | 'muted' | 'accent' | 'highlight';
const PALETTE_ROLES: PaletteRole[] = [
  'background',
  'surface',
  'ink',
  'muted',
  'accent',
  'highlight',
];

type ColorRemap = (color: string, preferred?: PaletteRole[]) => string;

/**
 * Map a palette-linked color onto another palette. Preferred roles resolve
 * collisions, e.g. when a palette uses the same value for ink and accent.
 */
const remapColor = (
  color: string,
  from: Palette,
  to: Palette,
  preferred: PaletteRole[] = [],
): string => {
  if (!color) return color;
  const value = color.toLowerCase();
  const roles = [
    ...preferred,
    ...PALETTE_ROLES.filter((role) => !preferred.includes(role)),
  ];
  for (const role of roles) {
    if (from[role].toLowerCase() === value) return to[role];
  }
  return color;
};

const recolorStyle = (style: CanvasStyle, remap: ColorRemap): CanvasStyle => ({
  ...style,
  fill: remap(style.fill, ['surface', 'background']),
  stroke: remap(style.stroke, ['ink', 'accent']),
  textColor: remap(style.textColor, ['ink']),
  textHighlight: remap(style.textHighlight, ['highlight']),
  textBackground: remap(style.textBackground, ['surface', 'background']),
  textStroke: remap(style.textStroke, ['ink', 'accent']),
  textShadowColor: remap(style.textShadowColor, ['ink', 'accent']),
  shapeShadowColor: remap(style.shapeShadowColor, ['ink', 'accent']),
  vectorShadowColor: remap(style.vectorShadowColor, ['ink', 'accent']),
  penColor: remap(style.penColor, ['accent']),
  markerColor: remap(style.markerColor, ['highlight']),
});

const recolorElement = (el: DocElement, remap: ColorRemap): DocElement => {
  switch (el.type) {
    case 'note':
      return {
        ...el,
        color: remap(el.color, ['ink']),
        fill: remap(el.fill, ['surface', 'background']),
        stroke: el.stroke ? remap(el.stroke, ['ink', 'accent']) : el.stroke,
        shadowColor: el.shadowColor ? remap(el.shadowColor, ['ink', 'accent']) : el.shadowColor,
        highlight: el.highlight ? remap(el.highlight, ['highlight']) : el.highlight,
        rich: el.rich?.map((run) => ({
          ...run,
          color: run.color ? remap(run.color, ['ink']) : run.color,
          highlight: run.highlight ? remap(run.highlight, ['highlight']) : run.highlight,
        })),
      };
    case 'shape':
      return {
        ...el,
        fill: remap(el.fill, ['surface', 'background']),
        stroke: remap(el.stroke, ['ink', 'accent']),
        shadowColor: el.shadowColor ? remap(el.shadowColor, ['ink', 'accent']) : el.shadowColor,
      };
    case 'stroke':
      return {
        ...el,
        color: remap(el.color, el.mode === 'marker' ? ['highlight', 'accent'] : ['accent', 'ink']),
      };
    case 'line':
      return { ...el, color: remap(el.color, ['accent', 'ink']) };
    case 'table':
      return {
        ...el,
        color: remap(el.color, ['ink']),
        fill: remap(el.fill, ['background', 'surface']),
        stroke: remap(el.stroke, ['ink', 'accent']),
      };
    case 'code':
      return {
        ...el,
        fill: remap(el.fill, ['surface', 'background']),
        color: remap(el.color, ['ink']),
      };
    case 'widget':
      return {
        ...el,
        fill: remap(el.fill, ['surface', 'background']),
        color: remap(el.color, ['ink']),
        accent: remap(el.accent, ['accent']),
        borderColor: el.borderColor ? remap(el.borderColor, ['ink', 'accent']) : el.borderColor,
        shadowColor: el.shadowColor ? remap(el.shadowColor, ['ink', 'accent']) : el.shadowColor,
      };
    default:
      return el;
  }
};

const linkedAnchor = (
  link: LineElement['startLink'] | null,
  byId: Map<string, DocElement>,
  lineId: string,
) => {
  if (!link || link.id === lineId) return null;
  const target = byId.get(link.id);
  /* Lines and ink strokes cannot be link targets. */
  if (!target || target.type === 'line' || target.type === 'stroke') return null;
  return anchorPoint(elementBounds(target), link.anchor);
};

/** Keep a line's linked endpoints/nodes on their element anchors. */
const syncLinkedLine = (
  line: LineElement,
  byId: Map<string, DocElement>,
): LineElement => {
  const startAnchor = linkedAnchor(line.startLink, byId, line.id);
  const endAnchor = linkedAnchor(line.endLink, byId, line.id);
  const hasNodeLinks = line.nodeLinks?.some(Boolean) ?? false;
  if (!startAnchor && !endAnchor && !hasNodeLinks) return line;

  const start = startAnchor ?? { x: line.x, y: line.y };
  const end = endAnchor ?? { x: line.x + line.w, y: line.y + line.h };
  const x = Math.round(start.x);
  const y = Math.round(start.y);
  const w = Math.round(end.x - start.x);
  const h = Math.round(end.y - start.y);
  const nodes = line.nodes?.map(([nodeX, nodeY], index) => {
    const anchor = linkedAnchor(line.nodeLinks?.[index], byId, line.id);
    return anchor
      ? ([Math.round(anchor.x - x), Math.round(anchor.y - y)] as [number, number])
      : ([Math.round(line.x + nodeX - x), Math.round(line.y + nodeY - y)] as [
          number,
          number,
        ]);
  });
  return { ...line, x, y, w, h, nodes };
};

const trimHistory = (list: Doc[]) => list.slice(-getSettings().undoLimit);

export const useDocStore = create<DocStore>((set, get) => ({
  file: null,
  doc: null,
  title: '',
  dirty: false,
  tool: 'select',
  selected: [],
  selectedNode: null,
  selectedScene: null,
  connectingFrom: null,
  past: [],
  future: [],
  style: defaultStyle,
  leftPanel: 'tool',
  inspectorOpen: typeof window !== 'undefined' ? window.innerWidth > 960 : true,
  pageInspect: null,
  setPageInspect: (value) => set({ pageInspect: value }),
  loading: true,
  notFound: false,

  init: (file) =>
    set({
      file,
      doc: (() => {
        const data = clone(file.data);
        if (data.mode === 'page') {
          if (!data.pages || !data.pages.length) data.pages = [data.page];
          if (!data.pageSetup) data.pageSetup = { ...DEFAULT_PAGE_SETUP };
        }
        /* Old documents stored "Inter"; every face now maps through
           normalizeFont, so stored data is rewritten to the current face. */
        data.defaultFont = normalizeFont(data.defaultFont);
        for (const el of data.elements ?? []) {
          if ('fontFamily' in el && typeof el.fontFamily === 'string') {
            el.fontFamily = normalizeFont(el.fontFamily);
          }
        }
        const fixMarks = (node: JSONContent) => {
          for (const mark of node.marks ?? []) {
            const family = mark.attrs?.fontFamily;
            if (typeof family !== 'string') continue;
            const face = normalizeFont(family.replace(/"/g, ''));
            if (face !== family) mark.attrs = { ...mark.attrs, fontFamily: face };
          }
          for (const child of node.content ?? []) fixMarks(child);
        };
        for (const page of [data.page, ...(data.pages ?? [])]) {
          if (page) fixMarks(page);
        }
        /* Scene transitions from before 0.9.42: soft -> fade, keyframe -> move. */
        for (const scene of data.scenes ?? []) {
          const legacy = scene.transition as string;
          if (legacy === 'soft') scene.transition = 'fade';
          else if (legacy === 'keyframe') scene.transition = 'move';
        }
        /* Line types are gone: paths that used to be angular keep their sharp
           corners by switching every node to free mirroring. */
        for (const el of data.elements ?? []) {
          if (el.type !== 'line') continue;
          const legacy = (el as { lineKind?: string }).lineKind;
          if (!legacy) continue;
          if (legacy === 'angular' || legacy === 'straight') {
            el.nodeMirroring = Array.from(
              { length: el.nodes?.length ?? 0 },
              () => 'free' as const,
            );
          }
          delete (el as { lineKind?: string }).lineKind;
        }
        /* Code blocks used to have fixed colors; link them to the palette so
           later palette changes repaint them like every other canvas element. */
        const palette = paletteById(data.palette);
        for (const el of data.elements ?? []) {
          if (
            el.type === 'code' &&
            el.fill.toLowerCase() === '#111111' &&
            el.color.toLowerCase() === '#e8e8e8'
          ) {
            el.fill = palette.surface;
            el.color = palette.ink;
          }
        }
        return data;
      })(),
      title: file.name,
      dirty: false,
      tool: 'select',
      selected: [],
      selectedNode: null,
      selectedScene: null,
      connectingFrom: null,
      past: [],
      future: [],
      loading: false,
      notFound: false,
      style: {
        ...defaultStyle,
        fill: paletteById(file.data.palette).surface,
        stroke: paletteById(file.data.palette).ink,
        textColor: paletteById(file.data.palette).ink,
        penColor: paletteById(file.data.palette).accent,
        markerColor: paletteById(file.data.palette).highlight,
        fontFamily: normalizeFont(file.data.defaultFont),
        fontSize: Math.max(14, file.data.defaultFontSize),
      },
    }),

  clear: () =>
    set({
      file: null,
      doc: null,
      title: '',
      dirty: false,
      selected: [],
      selectedNode: null,
      selectedScene: null,
      past: [],
      future: [],
      pageInspect: null,
      loading: true,
      notFound: false,
    }),

  setLoading: (loading) => set({ loading }),
  setNotFound: (notFound) => set({ notFound, loading: false }),

  setTitle: (title) => {
    const { file, doc } = get();
    if (!file || !doc) return;
    set({
      title,
      dirty: true,
      file: { ...file, name: title, data: doc },
    });
  },

  setPages: (pages) => {
    const { doc } = get();
    if (!doc || !pages.length) return;
    set({ doc: { ...doc, pages, page: pages[0] }, dirty: true });
  },

  setPageSetup: (pageSetup) => {
    const { doc } = get();
    if (!doc) return;
    set({ doc: { ...doc, pageSetup }, dirty: true });
  },

  setPageTransforms: (pageTransforms) => {
    const { doc } = get();
    if (!doc) return;
    set({ doc: { ...doc, pageTransforms }, dirty: true });
  },

  setPalette: (id) => {
    const { doc, style } = get();
    if (!doc) return;
    const from = paletteById(doc.palette);
    const to = paletteById(id);
    const remap: ColorRemap = (color, preferred) =>
      remapColor(color, from, to, preferred);
    get().pushHistory();
    set({
      doc: {
        ...doc,
        palette: id,
        elements: doc.elements.map((el) => recolorElement(el, remap)),
        scenes: doc.scenes?.map((scene) => ({
          ...scene,
          background: remap(scene.background, ['background', 'surface']),
        })),
      },
      style: recolorStyle(style, remap),
      dirty: true,
    });
  },

  replaceDoc: (data, dirty = true) => {
    if (!get().doc) return;
    const next = clone(data);
    if (next.mode === 'page' && (!next.pages || !next.pages.length)) {
      next.pages = [next.page];
    }
    set({
      doc: next,
      selected: [],
      selectedNode: null,
      dirty,
    });
  },

  recolorPalette: (from, to) => {    const { doc, style } = get();
    if (!doc) return;
    const remap: ColorRemap = (color, preferred) =>
      remapColor(color, from, to, preferred);
    get().pushHistory();
    set({
      doc: {
        ...doc,
        elements: doc.elements.map((el) => recolorElement(el, remap)),
        scenes: doc.scenes?.map((scene) => ({
          ...scene,
          background: remap(scene.background, ['background', 'surface']),
        })),
      },
      style: recolorStyle(style, remap),
      dirty: true,
    });
  },

  setTool: (tool) =>
    set({
      tool,
      selected: tool === 'select' ? get().selected : [],
      selectedNode: tool === 'select' ? get().selectedNode : null,
      connectingFrom: null,
    }),

  setStyle: (patch) => set({ style: { ...get().style, ...patch } }),

  select: (ids, additive = false) => {
    const current = get().selected;
    const next = additive
      ? [...new Set([...current, ...ids])]
      : ids;
    set({
      selected: next,
      selectedNode: null,
      selectedScene: next.length ? null : get().selectedScene,
    });
  },

  selectNode: (id, index) => {
    if (index === null) {
      set({ selectedNode: null });
      return;
    }
    set({ selected: [id], selectedNode: { id, index }, selectedScene: null });
  },

  selectAll: () => {
    const doc = get().doc;
    if (!doc) return;
    set({
      tool: 'select',
      selected: doc.elements.map((e) => e.id),
      selectedNode: null,
      selectedScene: null,
    });
  },

  selectScene: (id) =>
    set({
      selectedScene: id,
      selected: id ? [] : get().selected,
      selectedNode: null,
    }),

  setConnectingFrom: (id) => set({ connectingFrom: id }),

  pushHistory: () => {
    const { doc, past } = get();
    if (!doc) return;
    set({ past: trimHistory([...past, clone(doc)]), future: [] });
  },

  undo: () => {
    const { doc, past, future, style } = get();
    if (!doc || past.length === 0) return;
    const previous = past[past.length - 1];
    const from = paletteById(doc.palette);
    const to = paletteById(previous.palette);
    set({
      doc: previous,
      past: past.slice(0, -1),
      future: trimHistory([...future, clone(doc)]),
      style: recolorStyle(style, (color, preferred) =>
        remapColor(color, from, to, preferred),
      ),
      dirty: true,
      selected: [],
      selectedNode: null,
      selectedScene: null,
    });
  },

  redo: () => {
    const { doc, future, past, style } = get();
    if (!doc || future.length === 0) return;
    const next = future[future.length - 1];
    const from = paletteById(doc.palette);
    const to = paletteById(next.palette);
    set({
      doc: next,
      future: future.slice(0, -1),
      past: trimHistory([...past, clone(doc)]),
      style: recolorStyle(style, (color, preferred) =>
        remapColor(color, from, to, preferred),
      ),
      dirty: true,
      selected: [],
      selectedNode: null,
      selectedScene: null,
    });
  },

  addElement: (element) => {
    const { doc, past } = get();
    if (!doc) return;
    set({
      doc: { ...doc, elements: [...doc.elements, element] },
      past: trimHistory([...past, clone(doc)]),
      future: [],
      dirty: true,
      selected: [element.id],
      selectedNode: null,
      selectedScene: null,
      tool: get().tool === 'select' ? 'select' : get().tool,
    });
  },

  addElements: (elements, removeIds = [], placement = 'front') => {
    if (!elements.length) return;
    const { doc, past } = get();
    if (!doc) return;
    const remove = new Set(removeIds);
    const kept = doc.elements.filter((el) => !remove.has(el.id));
    set({
      doc: {
        ...doc,
        elements: placement === 'back' ? [...elements, ...kept] : [...kept, ...elements],
        connections: doc.connections.filter(
          (connection) => !remove.has(connection.from) && !remove.has(connection.to),
        ),
        scenes: doc.scenes?.map((scene) => ({
          ...scene,
          sequence: scene.sequence.map((step) =>
            Array.isArray(step) ? step.filter((id) => !remove.has(id)) : step,
          ),
        })),
      },
      past: trimHistory([...past, clone(doc)]),
      future: [],
      dirty: true,
      selected: elements.map((element) => element.id),
      selectedNode: null,
      selectedScene: null,
      tool: 'select',
    });
  },

  importElements: (elements, connections = []) => {
    if (!elements.length && !connections.length) return;
    const { doc, past } = get();
    if (!doc) return;
    set({
      doc: {
        ...doc,
        elements: [...doc.elements, ...elements],
        connections: [...doc.connections, ...connections],
      },
      past: trimHistory([...past, clone(doc)]),
      future: [],
      dirty: true,
      selected: elements.map((element) => element.id),
      selectedNode: null,
      selectedScene: null,
      tool: 'select',
    });
  },

  updateElement: (id, patch, record = false) => {
    const { doc, past } = get();
    if (!doc) return;
    const elements = doc.elements.map((el) =>
      el.id === id ? ({ ...el, ...patch } as DocElement) : el,
    );
    const byId = new Map(elements.map((el) => [el.id, el]));
    const synced = elements.map((el) => {
      if (el.type !== 'line' || el.id === id) return el;
      const dependsOnMovedElement =
        el.startLink?.id === id ||
        el.endLink?.id === id ||
        (el.nodeLinks?.some((link) => link?.id === id) ?? false);
      return dependsOnMovedElement ? syncLinkedLine(el, byId) : el;
    });
    set({
      doc: { ...doc, elements: synced },
      past: record ? trimHistory([...past, clone(doc)]) : past,
      future: record ? [] : get().future,
      dirty: true,
    });
  },

  deleteSelected: () => {
    const { doc, selected } = get();
    if (!doc || selected.length === 0) return;
    get().pushHistory();
    const ids = new Set(selected);
    set({
      doc: {
        ...doc,
        elements: doc.elements.filter((e) => !ids.has(e.id)),
        connections: doc.connections.filter(
          (c) => !ids.has(c.from) && !ids.has(c.to),
        ),
      },
      selected: [],
      selectedNode: null,
      selectedScene: get().selectedScene,
      dirty: true,
    });
  },

  deleteElements: (ids) => {
    const { doc } = get();
    if (!doc || ids.length === 0) return;
    get().pushHistory();
    const set_ = new Set(ids);
    set({
      doc: {
        ...doc,
        elements: doc.elements.filter((e) => !set_.has(e.id)),
        connections: doc.connections.filter(
          (c) => !set_.has(c.from) && !set_.has(c.to),
        ),
        scenes: doc.scenes?.map((scene) => ({
          ...scene,
          sequence: scene.sequence
            .map((step) => {
              if (Array.isArray(step)) {
                return step.filter((id) => !set_.has(id));
              }
              return set_.has(step) ? null : step;
            })
            .filter((step): step is string | string[] =>
              Array.isArray(step) ? step.length > 0 : step !== null,
            ),
        })),
      },
      selected: get().selected.filter((id) => !set_.has(id)),
      selectedNode: null,
      dirty: true,
    });
  },

  replaceElements: (replacements) => {
    const { doc } = get();
    if (!doc || !replacements.length) return;
    const byOriginal = new Map(replacements.map((item) => [item.removeId, item.elements]));
    const elements = doc.elements.flatMap((element) =>
      byOriginal.has(element.id) ? byOriginal.get(element.id)! : [element],
    );
    const removed = new Set(byOriginal.keys());
    const nextIds = (id: string) =>
      byOriginal.has(id) ? byOriginal.get(id)!.map((element) => element.id) : [id];
    const selected = [
      ...new Set(get().selected.flatMap((id) => nextIds(id))),
    ];
    set({
      doc: {
        ...doc,
        elements,
        connections: doc.connections.filter(
          (connection) => !removed.has(connection.from) && !removed.has(connection.to),
        ),
        scenes: doc.scenes?.map((scene) => ({
          ...scene,
          sequence: scene.sequence
            .map((step) => {
              if (Array.isArray(step)) return step.flatMap((id) => nextIds(id));
              const mapped = nextIds(step);
              return mapped.length === 0 ? null : mapped.length === 1 ? mapped[0] : mapped;
            })
            .filter(
              (step): step is string | string[] =>
                Array.isArray(step) ? step.length > 0 : step !== null,
            ),
        })),
      },
      selected,
      selectedNode: null,
      dirty: true,
    });
  },

  duplicateSelected: () => {
    const { doc, selected } = get();
    if (!doc || selected.length === 0) return;
    get().pushHistory();
    const mapping = new Map<string, string>();
    const copies = doc.elements
      .filter((e) => selected.includes(e.id))
      .map((e) => {
        const next = clone(e);
        next.id = uid(e.type[0] + '_');
        mapping.set(e.id, next.id);
        next.x += 24;
        next.y += 24;
        return next;
      });
    const newConnections: Connection[] = doc.connections
      .filter((c) => mapping.has(c.from) && mapping.has(c.to))
      .map((c) => ({
        ...c,
        id: uid('c_'),
        from: mapping.get(c.from)!,
        to: mapping.get(c.to)!,
      }));
    set({
      doc: {
        ...doc,
        elements: [...doc.elements, ...copies],
        connections: [...doc.connections, ...newConnections],
      },
      selected: copies.map((c) => c.id),
      selectedNode: null,
      dirty: true,
    });
  },

  reorderSelected: (dir) => {
    const { doc, selected } = get();
    if (!doc || selected.length === 0) return;
    get().pushHistory();
    const chosen = doc.elements.filter((e) => selected.includes(e.id));
    const rest = doc.elements.filter((e) => !selected.includes(e.id));
    set({
      doc: {
        ...doc,
        elements: dir === 'front' ? [...rest, ...chosen] : [...chosen, ...rest],
      },
      dirty: true,
    });
  },

  reorderElements: (ids) => {
    const { doc } = get();
    if (!doc) return;
    const byId = new Map(doc.elements.map((element) => [element.id, element]));
    const elements = ids
      .map((id) => byId.get(id))
      .filter((element): element is DocElement => !!element);
    if (elements.length !== doc.elements.length) return;
    get().pushHistory();
    set({ doc: { ...doc, elements }, dirty: true });
  },

  addConnection: (from, to, fromAnchor, toAnchor) => {
    const { doc } = get();
    if (!doc || from === to) return;
    if (
      doc.connections.some(
        (c) =>
          c.from === from &&
          c.to === to &&
          c.fromAnchor === fromAnchor &&
          c.toAnchor === toAnchor,
      )
    )
      return;
    get().pushHistory();
    set({
      doc: {
        ...doc,
        connections: [
          ...doc.connections,
          { id: uid('c_'), from, to, fromAnchor, toAnchor },
        ],
      },
      dirty: true,
      connectingFrom: null,
    });
  },

  removeConnection: (id) => {
    const { doc } = get();
    if (!doc) return;
    get().pushHistory();
    set({
      doc: { ...doc, connections: doc.connections.filter((c) => c.id !== id) },
      dirty: true,
    });
  },

  addScene: (scene) => {
    const { doc } = get();
    if (!doc) return;
    get().pushHistory();
    set({
      doc: { ...doc, scenes: [...(doc.scenes ?? []), scene] },
      selectedScene: scene.id,
      selected: [],
      selectedNode: null,
      dirty: true,
    });
  },

  updateScene: (id, patch, record = false) => {
    const { doc, past } = get();
    if (!doc) return;
    set({
      doc: {
        ...doc,
        scenes: (doc.scenes ?? []).map((scene) =>
          scene.id === id ? { ...scene, ...patch } : scene,
        ),
      },
      past: record ? trimHistory([...past, clone(doc)]) : past,
      future: record ? [] : get().future,
      dirty: true,
    });
  },

  deleteScene: (id) => {
    const { doc } = get();
    if (!doc) return;
    get().pushHistory();
    set({
      doc: { ...doc, scenes: (doc.scenes ?? []).filter((scene) => scene.id !== id) },
      selectedScene: get().selectedScene === id ? null : get().selectedScene,
      dirty: true,
    });
  },

  moveScene: (id, dir) => {
    const { doc } = get();
    if (!doc?.scenes) return;
    const index = doc.scenes.findIndex((scene) => scene.id === id);
    const target = dir === 'up' ? index - 1 : index + 1;
    if (index < 0 || target < 0 || target >= doc.scenes.length) return;
    get().pushHistory();
    const scenes = [...doc.scenes];
    [scenes[index], scenes[target]] = [scenes[target], scenes[index]];
    set({ doc: { ...doc, scenes }, dirty: true });
  },

  moveSceneTo: (id, to) => {
    const { doc } = get();
    if (!doc?.scenes) return;
    const index = doc.scenes.findIndex((scene) => scene.id === id);
    if (index < 0) return;
    const target = clamp(to, 0, doc.scenes.length - 1);
    if (target === index) return;
    get().pushHistory();
    const scenes = [...doc.scenes];
    const [moved] = scenes.splice(index, 1);
    scenes.splice(target, 0, moved);
    set({ doc: { ...doc, scenes }, dirty: true });
  },

  setView: (view) => {
    const { doc } = get();
    if (!doc) return;
    const next = { ...doc.view, ...view };
    next.zoom = clamp(next.zoom, 0.15, 4);
    set({ doc: { ...doc, view: next } });
  },

  toggleInspector: () => set({ inspectorOpen: !get().inspectorOpen }),
}));
