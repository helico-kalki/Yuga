import { create } from 'zustand';
import type { JSONContent } from '@tiptap/react';
import type { WorkspaceFile } from '../lib/storage';
import { paletteById } from '../lib/palettes';
import { clamp, uid } from '../lib/utils';
import {
  DEFAULT_PAGE_SETUP,
  type CanvasView,
  type Connection,
  type Doc,
  type DocElement,
  type DocMode,
  type PageSetup,
  type ShapeKind,
} from './types';

export type Tool =
  | 'select'
  | 'hand'
  | 'pen'
  | 'marker'
  | 'eraser'
  | 'line'
  | 'shape'
  | 'note'
  | 'image'
  | 'connect';

export interface CanvasStyle {
  penColor: string;
  penSize: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
  dashed: boolean;
  shape: ShapeKind;
  textColor: string;
  fontFamily: string;
  fontSize: number;
  arrowEnd: boolean;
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
  connectingFrom: string | null;
  past: Doc[];
  future: Doc[];
  style: CanvasStyle;
  leftPanel: 'tool' | 'doc';
  inspectorOpen: boolean;
  loading: boolean;
  notFound: boolean;

  init: (file: WorkspaceFile<Doc>) => void;
  clear: () => void;
  setLoading: (loading: boolean) => void;
  setNotFound: (v: boolean) => void;
  setTitle: (title: string) => void;
  setPages: (pages: JSONContent[]) => void;
  setPageSetup: (setup: PageSetup) => void;
  setPalette: (id: string) => void;
  setTool: (tool: Tool) => void;
  setStyle: (patch: Partial<CanvasStyle>) => void;
  select: (ids: string[], additive?: boolean) => void;
  selectAll: () => void;
  setConnectingFrom: (id: string | null) => void;
  pushHistory: () => void;
  undo: () => void;
  redo: () => void;
  addElement: (element: DocElement) => void;
  updateElement: (id: string, patch: Partial<DocElement>, record?: boolean) => void;
  deleteSelected: () => void;
  deleteElements: (ids: string[]) => void;
  duplicateSelected: () => void;
  reorderSelected: (dir: 'front' | 'back') => void;
  addConnection: (from: string, to: string) => void;
  removeConnection: (id: string) => void;
  setView: (view: Partial<CanvasView>) => void;
  toggleInspector: () => void;
}

const defaultStyle: CanvasStyle = {
  penColor: '#B4472A',
  penSize: 4,
  fill: '#E8DFD0',
  stroke: '#1B1712',
  strokeWidth: 1.5,
  dashed: false,
  shape: 'rect',
  textColor: '#1B1712',
  fontFamily: 'Inter',
  fontSize: 18,
  arrowEnd: true,
};

const trimHistory = (list: Doc[]) => list.slice(-60);

export const useDocStore = create<DocStore>((set, get) => ({
  file: null,
  doc: null,
  title: '',
  dirty: false,
  tool: 'select',
  selected: [],
  connectingFrom: null,
  past: [],
  future: [],
  style: defaultStyle,
  leftPanel: 'tool',
  inspectorOpen: typeof window !== 'undefined' ? window.innerWidth > 960 : true,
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
        return data;
      })(),
      title: file.name,
      dirty: false,
      tool: 'select',
      selected: [],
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
        fontFamily: file.data.defaultFont,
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
      past: [],
      future: [],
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

  setPalette: (id) => {
    const { doc } = get();
    if (!doc) return;
    get().pushHistory();
    set({ doc: { ...doc, palette: id }, dirty: true });
  },

  setTool: (tool) =>
    set({
      tool,
      selected: tool === 'select' ? get().selected : [],
      connectingFrom: null,
    }),

  setStyle: (patch) => set({ style: { ...get().style, ...patch } }),

  select: (ids, additive = false) => {
    const current = get().selected;
    const next = additive
      ? [...new Set([...current, ...ids])]
      : ids;
    set({ selected: next });
  },

  selectAll: () => {
    const doc = get().doc;
    if (!doc) return;
    set({ tool: 'select', selected: doc.elements.map((e) => e.id) });
  },

  setConnectingFrom: (id) => set({ connectingFrom: id }),

  pushHistory: () => {
    const { doc, past } = get();
    if (!doc) return;
    set({ past: trimHistory([...past, clone(doc)]), future: [] });
  },

  undo: () => {
    const { doc, past, future } = get();
    if (!doc || past.length === 0) return;
    const previous = past[past.length - 1];
    set({
      doc: previous,
      past: past.slice(0, -1),
      future: trimHistory([...future, clone(doc)]),
      dirty: true,
      selected: [],
    });
  },

  redo: () => {
    const { doc, future, past } = get();
    if (!doc || future.length === 0) return;
    const next = future[future.length - 1];
    set({
      doc: next,
      future: future.slice(0, -1),
      past: trimHistory([...past, clone(doc)]),
      dirty: true,
      selected: [],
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
      tool: get().tool === 'select' ? 'select' : get().tool,
    });
  },

  updateElement: (id, patch, record = false) => {
    const { doc, past } = get();
    if (!doc) return;
    set({
      doc: {
        ...doc,
        elements: doc.elements.map((el) =>
          el.id === id ? ({ ...el, ...patch } as DocElement) : el,
        ),
      },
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
      },
      selected: get().selected.filter((id) => !set_.has(id)),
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

  addConnection: (from, to) => {
    const { doc } = get();
    if (!doc || from === to) return;
    if (doc.connections.some((c) => c.from === from && c.to === to)) return;
    get().pushHistory();
    set({
      doc: {
        ...doc,
        connections: [...doc.connections, { id: uid('c_'), from, to }],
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

  setView: (view) => {
    const { doc } = get();
    if (!doc) return;
    const next = { ...doc.view, ...view };
    next.zoom = clamp(next.zoom, 0.15, 4);
    set({ doc: { ...doc, view: next } });
  },

  toggleInspector: () => set({ inspectorOpen: !get().inspectorOpen }),
}));
