import { create } from 'zustand';
import type { WorkspaceFile } from '../lib/storage';
import { clamp, uid } from '../lib/utils';
import type { GitaElement } from '../gita/types';
import type { StageDeck, StageSlide } from './types';

export type StageTool = 'select' | 'text' | 'rect' | 'ellipse' | 'line' | 'image';

const clone = <T,>(value: T): T =>
  typeof structuredClone === 'function'
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value));

const trim = (list: StageDeck[]) => list.slice(-60);

interface StageStore {
  file: WorkspaceFile<StageDeck> | null;
  deck: StageDeck | null;
  title: string;
  dirty: boolean;
  loading: boolean;
  notFound: boolean;

  current: number;
  selected: string[];
  tool: StageTool;
  inspectorOpen: boolean;

  past: StageDeck[];
  future: StageDeck[];

  init: (file: WorkspaceFile<StageDeck>) => void;
  clear: () => void;
  setNotFound: (v: boolean) => void;
  setTitle: (title: string) => void;
  setTheme: (id: string) => void;

  setCurrent: (index: number) => void;
  addSlide: () => void;
  duplicateSlide: (index?: number) => void;
  deleteSlide: (index?: number) => void;
  moveSlide: (from: number, to: number) => void;
  updateSlide: (patch: Partial<StageSlide>) => void;

  setTool: (tool: StageTool) => void;
  select: (ids: string[], additive?: boolean) => void;
  selectAll: () => void;
  toggleInspector: () => void;

  pushHistory: () => void;
  undo: () => void;
  redo: () => void;

  addElement: (element: GitaElement) => void;
  updateElement: (id: string, patch: Partial<GitaElement>) => void;
  deleteSelected: () => void;
  duplicateSelected: () => void;
  reorderSelected: (dir: 'front' | 'back') => void;
  replaceElement: (id: string, element: GitaElement) => void;
}

const newSlide = (): StageSlide => ({ id: uid('sl_'), elements: [] });

export const useStage = create<StageStore>((set, get) => ({
  file: null,
  deck: null,
  title: '',
  dirty: false,
  loading: true,
  notFound: false,

  current: 0,
  selected: [],
  tool: 'select',
  inspectorOpen: typeof window !== 'undefined' ? window.innerWidth > 1100 : true,
  past: [],
  future: [],

  init: (file) =>
    set({
      file,
      deck: clone(file.data),
      title: file.name,
      dirty: false,
      loading: false,
      notFound: false,
      current: 0,
      selected: [],
      tool: 'select',
      past: [],
      future: [],
    }),

  clear: () =>
    set({
      file: null,
      deck: null,
      title: '',
      dirty: false,
      loading: true,
      notFound: false,
      current: 0,
      selected: [],
      past: [],
      future: [],
    }),

  setNotFound: (notFound) => set({ notFound, loading: false }),

  setTitle: (title) => {
    const { file, deck } = get();
    if (!file || !deck) return;
    set({ title, dirty: true, file: { ...file, name: title, data: deck } });
  },

  setTheme: (theme) => {
    const { deck } = get();
    if (!deck) return;
    get().pushHistory();
    set({ deck: { ...deck, theme }, dirty: true });
  },

  setCurrent: (index) => {
    const deck = get().deck;
    if (!deck) return;
    set({
      current: clamp(index, 0, deck.slides.length - 1),
      selected: [],
    });
  },

  addSlide: () => {
    const { deck, current } = get();
    if (!deck) return;
    get().pushHistory();
    const slides = [...deck.slides];
    slides.splice(current + 1, 0, newSlide());
    set({ deck: { ...deck, slides }, current: current + 1, selected: [], dirty: true });
  },

  duplicateSlide: (index) => {
    const { deck } = get();
    if (!deck) return;
    const at = index ?? get().current;
    const source = deck.slides[at];
    if (!source) return;
    get().pushHistory();
    const copy: StageSlide = {
      ...clone(source),
      id: uid('sl_'),
      elements: source.elements.map((el) => ({ ...clone(el), id: uid(el.type[0] + '_') })),
    };
    const slides = [...deck.slides];
    slides.splice(at + 1, 0, copy);
    set({ deck: { ...deck, slides }, current: at + 1, selected: [], dirty: true });
  },

  deleteSlide: (index) => {
    const { deck } = get();
    if (!deck) return;
    const at = index ?? get().current;
    if (deck.slides.length <= 1) {
      get().pushHistory();
      set({ deck: { ...deck, slides: [newSlide()] }, current: 0, selected: [], dirty: true });
      return;
    }
    get().pushHistory();
    const slides = deck.slides.filter((_, i) => i !== at);
    set({
      deck: { ...deck, slides },
      current: Math.min(at, slides.length - 1),
      selected: [],
      dirty: true,
    });
  },

  moveSlide: (from, to) => {
    const { deck } = get();
    if (!deck) return;
    if (from === to || from < 0 || from >= deck.slides.length) return;
    const target = clamp(to, 0, deck.slides.length - 1);
    if (from === target) return;
    get().pushHistory();
    const slides = [...deck.slides];
    const [moved] = slides.splice(from, 1);
    slides.splice(target, 0, moved);
    set({ deck: { ...deck, slides }, current: target, dirty: true });
  },

  updateSlide: (patch) => {
    const { deck, current } = get();
    if (!deck) return;
    const slides = deck.slides.map((s, i) => (i === current ? { ...s, ...patch } : s));
    set({ deck: { ...deck, slides }, dirty: true });
  },

  setTool: (tool) => set({ tool, selected: tool === 'select' ? get().selected : [] }),
  select: (ids, additive = false) =>
    set({
      selected: additive ? [...new Set([...get().selected, ...ids])] : ids,
    }),
  selectAll: () => {
    const slide = get().deck?.slides[get().current];
    if (!slide) return;
    set({ tool: 'select', selected: slide.elements.map((el) => el.id) });
  },
  toggleInspector: () => set({ inspectorOpen: !get().inspectorOpen }),

  pushHistory: () => {
    const { deck, past } = get();
    if (!deck) return;
    set({ past: trim([...past, clone(deck)]), future: [] });
  },

  undo: () => {
    const { deck, past, future } = get();
    if (!deck || !past.length) return;
    const previous = past[past.length - 1];
    set({
      deck: previous,
      past: past.slice(0, -1),
      future: trim([...future, clone(deck)]),
      dirty: true,
      selected: [],
      current: clamp(get().current, 0, previous.slides.length - 1),
    });
  },

  redo: () => {
    const { deck, past, future } = get();
    if (!deck || !future.length) return;
    const next = future[future.length - 1];
    set({
      deck: next,
      future: future.slice(0, -1),
      past: trim([...past, clone(deck)]),
      dirty: true,
      selected: [],
      current: clamp(get().current, 0, next.slides.length - 1),
    });
  },

  addElement: (element) => {
    const { deck, current, past } = get();
    if (!deck) return;
    const slides = deck.slides.map((s, i) =>
      i === current ? { ...s, elements: [...s.elements, element] } : s,
    );
    set({
      deck: { ...deck, slides },
      past: trim([...past, clone(deck)]),
      future: [],
      selected: [element.id],
      tool: 'select',
      dirty: true,
    });
  },

  updateElement: (id, patch) => {
    const { deck, current } = get();
    if (!deck) return;
    const slides = deck.slides.map((s, i) =>
      i === current
        ? {
            ...s,
            elements: s.elements.map((el) =>
              el.id === id ? ({ ...el, ...patch } as GitaElement) : el,
            ),
          }
        : s,
    );
    set({ deck: { ...deck, slides }, dirty: true });
  },

  replaceElement: (id, element) => {
    const { deck, current } = get();
    if (!deck) return;
    const slides = deck.slides.map((s, i) =>
      i === current
        ? { ...s, elements: s.elements.map((el) => (el.id === id ? element : el)) }
        : s,
    );
    set({ deck: { ...deck, slides }, dirty: true });
  },

  deleteSelected: () => {
    const { deck, current, selected } = get();
    if (!deck || !selected.length) return;
    get().pushHistory();
    const ids = new Set(selected);
    const slides = deck.slides.map((s, i) =>
      i === current ? { ...s, elements: s.elements.filter((el) => !ids.has(el.id)) } : s,
    );
    set({ deck: { ...deck, slides }, selected: [], dirty: true });
  },

  duplicateSelected: () => {
    const { deck, current, selected } = get();
    if (!deck || !selected.length) return;
    get().pushHistory();
    const slide = deck.slides[current];
    const copies = slide.elements
      .filter((el) => selected.includes(el.id))
      .map((el) => ({
        ...clone(el),
        id: uid(el.type[0] + '_'),
        x: el.x + 24,
        y: el.y + 24,
      }));
    const slides = deck.slides.map((s, i) =>
      i === current ? { ...s, elements: [...s.elements, ...copies] } : s,
    );
    set({
      deck: { ...deck, slides },
      selected: copies.map((c) => c.id),
      dirty: true,
    });
  },

  reorderSelected: (dir) => {
    const { deck, current, selected } = get();
    if (!deck || !selected.length) return;
    get().pushHistory();
    const slide = deck.slides[current];
    const chosen = slide.elements.filter((el) => selected.includes(el.id));
    const rest = slide.elements.filter((el) => !selected.includes(el.id));
    const slides = deck.slides.map((s, i) =>
      i === current
        ? {
            ...s,
            elements: dir === 'front' ? [...rest, ...chosen] : [...chosen, ...rest],
          }
        : s,
    );
    set({ deck: { ...deck, slides }, dirty: true });
  },
}));
