import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  ClipboardEvent as ReactClipboardEvent,
  FocusEvent as ReactFocusEvent,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import { mergeAttributes, Node } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type ReactNodeViewProps,
} from '@tiptap/react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Circle,
  Diamond,
  GripVertical,
  Minus,
  PenLine,
  Square,
  StickyNote,
  Trash2,
  Triangle,
  X,
} from 'lucide-react';
import {
  shapeDetailPath,
  shapeFlipTransform,
  shapePath,
  shapeShadePaths,
  strokeOutline,
  strokePath,
  strokeWidths,
} from './geometry';
import { SHAPE_LABEL_SIZE, fitShapeLabelSize, shapeTextBox } from './shapeText';
import { dashArray, lineStyleOf, type LineStyle } from '../lib/lineStyle';
import { withAlpha } from '../lib/palettes';
import { LineHead } from './LineHead';
import { WidgetView } from './WidgetView';
import { MediaSourceDialog } from './MediaSourceDialog';
import { createWidget, widgetMeta } from './widgets';
import {
  moveTableColumn as reorderTableColumn,
  moveTableRow as reorderTableRow,
  removeTableColumn as deleteTableColumn,
  removeTableRow as deleteTableRow,
  tableCellFill,
  tableColWidths,
  tableRowHeights,
} from './tableOps';
import { tr } from '../lib/i18n';
import { isStylusOnlyOnIpad } from '../lib/settings';
import { useDocStore } from './store';
import type {
  CodeElement,
  DocElement,
  ImageElement,
  LineElement,
  NoteElement,
  ShapeElement,
  ShapeKind,
  StrokeElement,
  TableElement,
  WidgetKind,
} from './types';

const DEFAULT_HEIGHT = 320;
const MIN_WIDTH = 40;
const MIN_HEIGHT = 30;

let canvasElementSeq = 0;
const elementId = () => `ce_${Date.now().toString(36)}_${(canvasElementSeq++).toString(36)}`;

type Palette = {
  background: string;
  surface: string;
  ink: string;
  accent: string;
  muted: string;
};

const FALLBACK_PALETTE: Palette = {
  background: '#ffffff',
  surface: '#ffffff',
  ink: '#171717',
  accent: '#f5b23d',
  muted: '#777777',
};

function paletteOf(element: HTMLElement | null): Palette {
  if (!element) return FALLBACK_PALETTE;
  const style = getComputedStyle(element);
  const read = (name: string, fallback: string) =>
    style.getPropertyValue(name).trim() || fallback;
  return {
    background: read('--doc-bg', FALLBACK_PALETTE.background),
    surface: read('--doc-surface', FALLBACK_PALETTE.surface),
    ink: read('--doc-ink', FALLBACK_PALETTE.ink),
    accent: read('--doc-accent', FALLBACK_PALETTE.accent),
    muted: read('--doc-muted', FALLBACK_PALETTE.muted),
  };
}

/* New elements start at the origin; the user moves them from there. */
function nextPosition(_count: number) {
  return { x: 0, y: 0 };
}

function createNote(count: number, palette: Palette): NoteElement {
  const position = nextPosition(count);
  return {
    id: elementId(),
    type: 'note',
    x: position.x,
    y: position.y,
    w: 232,
    h: 132,
    text: '',
    fontSize: 15,
    fontFamily: 'Geist',
    color: palette.ink,
    fill: palette.surface,
    radius: 9,
    padding: 12,
    align: 'left',
    bold: false,
    italic: false,
    border: true,
  };
}

function createShape(count: number, palette: Palette, shape: ShapeKind): ShapeElement {
  const position = nextPosition(count);
  return {
    id: elementId(),
    type: 'shape',
    x: position.x,
    y: position.y,
    w: 176,
    h: 116,
    shape,
    fill: palette.surface,
    stroke: palette.accent,
    strokeWidth: 1.5,
    dashed: false,
    radius: shape === 'rect' ? 10 : 0,
    sides: 5,
  };
}

function createLine(count: number, palette: Palette): LineElement {
  const position = nextPosition(count);
  return {
    id: elementId(),
    type: 'line',
    x: position.x,
    y: position.y,
    w: 190,
    h: 82,
    color: palette.accent,
    width: 2,
    dashed: false,
    startArrow: false,
    endArrow: true,
    curve: 0,
  };
}

const SHAPE_KINDS: ShapeKind[] = [
  'rect',
  'ellipse',
  'triangle',
  'diamond',
  'star',
  'ngon',
];

/** Every element the Canvas insert menu offers can start a text canvas too. */
export type CanvasBlockKind =
  | 'note'
  | 'table'
  | 'code'
  | 'image'
  | 'line'
  | ShapeKind
  | WidgetKind;

/**
 * One in-place editable table cell. Enter or Escape leaves the cell, Tab and
 * Shift+Tab move to the next/previous cell, and pasted markup is flattened
 * to plain text so pasting from a website cannot break the table.
 */
function EditableCell({
  text,
  borderColor,
  borderStyle,
  fill,
  onCommit,
  onFocusCell,
  onBlurCell,
}: {
  text: string;
  borderColor: string;
  borderStyle?: LineStyle;
  fill?: string | null;
  onCommit: (next: string) => void;
  onFocusCell?: () => void;
  onBlurCell?: (event: ReactFocusEvent<HTMLTableCellElement>) => void;
}) {
  const ref = useRef<HTMLTableCellElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (node && node.textContent !== text) node.textContent = text;
  }, [text]);
  const props = {
    ref,
    contentEditable: true,
    suppressContentEditableWarning: true,
    spellCheck: false,
    'data-cell': '',
    style: {
      borderColor,
      borderStyle: borderStyle === 'none' ? 'none' : borderStyle,
      background: fill && fill !== 'transparent' ? fill : undefined,
    },
    onFocus: () => onFocusCell?.(),
    onPointerDown: (event: ReactPointerEvent) => event.stopPropagation(),
    onPaste: (event: ReactClipboardEvent<HTMLTableCellElement>) => {
      event.preventDefault();
      const plain = event.clipboardData.getData('text/plain').replace(/\s+/g, ' ');
      document.execCommand('insertText', false, plain);
    },
    onKeyDown: (event: ReactKeyboardEvent<HTMLTableCellElement>) => {
      event.stopPropagation();
      if (event.key === 'Tab') {
        event.preventDefault();
        const table = event.currentTarget.closest('table');
        if (!table) {
          event.currentTarget.blur();
          return;
        }
        const cells = Array.from(table.querySelectorAll<HTMLElement>('[data-cell]'));
        const index = cells.indexOf(event.currentTarget);
        const next = cells[index + (event.shiftKey ? -1 : 1)];
        if (next) next.focus();
        else event.currentTarget.blur();
        return;
      }
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault();
        if (event.key === 'Escape' && ref.current) ref.current.textContent = text;
        event.currentTarget.blur();
      }
    },
    onBlur: (event: ReactFocusEvent<HTMLTableCellElement>) => {
      const next = (event.currentTarget.textContent ?? '').trim();
      if (next !== text) onCommit(next);
      onBlurCell?.(event);
    },
  };
  return <td {...props} />;
}

const IMAGE_MAX_W = 320;
const IMAGE_MAX_H = 220;

/** Build the first element of a freshly inserted text canvas area. */
export function createCanvasBlockElement(
  kind: CanvasBlockKind,
  palette: Palette,
  image?: { src: string; width: number; height: number },
): { element: DocElement; height: number } {
  let element: DocElement;
  if (kind === 'note') {
    element = createNote(0, palette);
  } else if (kind === 'line') {
    element = createLine(0, palette);
  } else if (kind === 'table') {
    const table: TableElement = {
      id: elementId(),
      type: 'table',
      x: 0,
      y: 0,
      w: 380,
      h: 150,
      rows: [
        ['', '', ''],
        ['', '', ''],
        ['', '', ''],
      ],
      fontSize: 13,
      color: palette.ink,
      fill: palette.background,
      stroke: palette.ink,
      radius: 0,
    };
    element = table;
  } else if (kind === 'code') {
    const code: CodeElement = {
      id: elementId(),
      type: 'code',
      x: 0,
      y: 0,
      w: 400,
      h: 180,
      code: '',
      language: 'python',
      fontSize: 12.5,
      fill: palette.surface,
      color: palette.ink,
      radius: 10,
    };
    element = code;
  } else if (kind === 'image') {
    const ratio = image && image.width > 0 ? image.height / image.width : 0.66;
    let width = image ? Math.min(IMAGE_MAX_W, image.width) : 280;
    let height = width * ratio;
    if (height > IMAGE_MAX_H) {
      height = IMAGE_MAX_H;
      width = height / ratio;
    }
    const imageEl: ImageElement = {
      id: elementId(),
      type: 'image',
      x: 0,
      y: 0,
      w: Math.max(40, Math.round(width)),
      h: Math.max(30, Math.round(height)),
      src: image?.src ?? '',
      radius: 8,
    };
    element = imageEl;
  } else if (SHAPE_KINDS.includes(kind as ShapeKind)) {
    element = createShape(0, palette, kind as ShapeKind);
  } else {
    const meta = widgetMeta(kind as WidgetKind);
    element = createWidget(
      kind as WidgetKind,
      { x: meta.w / 2, y: meta.h / 2 },
      palette,
    );
  }
  return { element, height: Math.max(DEFAULT_HEIGHT, Math.round(element.y + element.h + 48)) };
}

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

type Gesture =
  | {
      mode: 'move';
      id: string;
      startX: number;
      startY: number;
      x: number;
      y: number;
    }
  | {
      mode: 'resize';
      dir: ResizeDir;
      id: string;
      startX: number;
      startY: number;
      x: number;
      y: number;
      w: number;
      h: number;
    };

type Draw = { points: [number, number][] };

export function CanvasBlockView({
  node,
  editor,
  getPos,
  updateAttributes,
  deleteNode,
  selected: nodeSelected,
}: ReactNodeViewProps) {
  /* Elements live in component state and are mirrored into the node attributes.
     Going through the document on every keystroke re-rendered the node view and
     made the fields feel dead, so the UI always reads this local copy. */
  const [elements, setElements] = useState<DocElement[]>(
    () => (node.attrs.elements ?? []) as DocElement[],
  );
  const elementsRef = useRef(elements);
  elementsRef.current = elements;
  const syncedRef = useRef(JSON.stringify(elements));
  const height = Math.max(180, Number(node.attrs.height) || DEFAULT_HEIGHT);
  /* A single element is plain content: no canvas chrome, it sits in the text
     flow. Only a multi-element block stays a canvas area. */
  const simple = elements.length === 1;
  const single = elements[0];
  const align = (node.attrs.textAlign as string | null | undefined) ?? null;
  const appliedAlign = useRef<string | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const drawRef = useRef<Draw | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /* Image element whose source is being replaced. */
  const [mediaFor, setMediaFor] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [tool, setTool] = useState<'select' | 'pen'>('select');
  const [draft, setDraft] = useState<[number, number][] | null>(null);
  const [elementMenu, setElementMenu] = useState<
    { x: number; y: number; id: string } | null
  >(null);
  /* Table cell with focus; drives the row/column toolbar. */
  const [tableCtx, setTableCtx] = useState<
    { id: string; row: number; col: number } | null
  >(null);

  /** Insert a horizontal rule under this block in the text flow. */
  const insertLineBelow = () => {
    const at = typeof getPos === 'function' ? getPos() : null;
    if (typeof at !== 'number' || !editor) return;
    const pos = at + node.nodeSize;
    editor
      .chain()
      .focus()
      .insertContentAt(pos, [{ type: 'horizontalRule' }, { type: 'paragraph' }])
      .run();
  };

  /* Clicking anywhere outside the block (except its sidebar and popovers)
     drops the selection, like clicking the canvas in the Canvas app. */
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (rootRef.current?.contains(target)) return;
      if (
        target.closest(
          '.inspector, .popover, .ctx-menu, .modal, .scrim, .glyph-picker, [role="menu"]',
        )
      ) {
        return;
      }
      setSelectedId(null);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, []);

  useEffect(() => {
    if (!elementMenu) return;
    const close = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('.element-ctx-menu')) return;
      setElementMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setElementMenu(null);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [elementMenu]);

  const commit = (next: DocElement[]) => {
    elementsRef.current = next;
    syncedRef.current = JSON.stringify(next);
    setElements(next);
    updateAttributes({ elements: next });
  };

  /* Undo, redo and reloads bring elements in from the document. */
  useEffect(() => {
    const incoming = (node.attrs.elements ?? []) as DocElement[];
    const json = JSON.stringify(incoming);
    if (json === syncedRef.current) return;
    syncedRef.current = json;
    elementsRef.current = incoming;
    setElements(incoming);
  }, [node.attrs.elements]);

  /* Picking an alignment in the toolbar snaps the element to that edge of the
     text column. Dragging afterwards keeps the manual position. */
  useEffect(() => {
    if (!simple || !single) return;
    if (appliedAlign.current === align) return;
    appliedAlign.current = align;
    if (!align) return;
    const surface = surfaceRef.current;
    if (!surface) return;
    const width = surface.clientWidth;
    const target =
      align === 'center'
        ? Math.max(0, (width - single.w) / 2)
        : align === 'right'
          ? Math.max(0, width - single.w)
          : 0;
    if (Math.abs(target - single.x) < 0.5) return;
    commit(
      elementsRef.current.map((item) =>
        item.id === single.id ? ({ ...item, x: target } as DocElement) : item,
      ),
    );
  }, [align, simple, single]);

  const updateElement = (id: string, patch: Record<string, unknown>) => {
    commit(
      elementsRef.current.map((element) =>
        element.id === id ? ({ ...element, ...patch } as DocElement) : element,
      ),
    );
  };

  const addElement = (element: DocElement) => {
    commit([...elementsRef.current, element]);
    setSelectedId(element.id);
  };

  /* Row and column edits for the table that owns the focused cell. */
  const tableRows = (id: string): string[][] | null => {
    const target = elementsRef.current.find((item) => item.id === id);
    return target?.type === 'table' ? target.rows : null;
  };

  const moveTableRow = (id: string, from: number, delta: number) => {
    const target = elementsRef.current.find((item) => item.id === id);
    if (!target || target.type !== 'table') return;
    const to = from + delta;
    if (to < 0 || to >= target.rows.length) return;
    const patch = reorderTableRow(target, from, to);
    if (!('rows' in patch)) return;
    updateElement(id, patch);
    setTableCtx((ctx) => (ctx && ctx.id === id ? { ...ctx, row: to } : ctx));
  };

  const removeTableRow = (id: string, at: number) => {
    const target = elementsRef.current.find((item) => item.id === id);
    const rows = tableRows(id);
    if (!target || target.type !== 'table' || !rows || rows.length <= 1) return;
    updateElement(id, deleteTableRow(target, at));
    setTableCtx((ctx) =>
      ctx && ctx.id === id
        ? { ...ctx, row: Math.min(ctx.row, rows.length - 2) }
        : ctx,
    );
  };

  const moveTableColumn = (id: string, from: number, delta: number) => {
    const target = elementsRef.current.find((item) => item.id === id);
    if (!target || target.type !== 'table') return;
    const width = target.rows.reduce((max, row) => Math.max(max, row.length), 0);
    const to = from + delta;
    if (to < 0 || to >= width) return;
    const patch = reorderTableColumn(target, from, to);
    if (!('rows' in patch)) return;
    updateElement(id, patch);
    setTableCtx((ctx) => (ctx && ctx.id === id ? { ...ctx, col: to } : ctx));
  };

  const removeTableColumn = (id: string, at: number) => {
    const target = elementsRef.current.find((item) => item.id === id);
    const rows = tableRows(id);
    if (!target || target.type !== 'table' || !rows) return;
    const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
    if (width <= 1) return;
    updateElement(id, deleteTableColumn(target, at));
    setTableCtx((ctx) =>
      ctx && ctx.id === id ? { ...ctx, col: Math.min(ctx.col, width - 2) } : ctx,
    );
  };

  const addNote = () => {
    const note = createNote(elementsRef.current.length, paletteOf(surfaceRef.current));
    addElement(note);
    setFocusId(note.id);
  };

  const addShape = (shape: ShapeKind) => {
    addElement(createShape(elementsRef.current.length, paletteOf(surfaceRef.current), shape));
  };

  const addLine = () => {
    addElement(createLine(elementsRef.current.length, paletteOf(surfaceRef.current)));
  };

  const removeElement = (id: string) => {
    const next = elementsRef.current.filter((element) => element.id !== id);
    setSelectedId(null);
    setElementMenu(null);
    /* Removing the last element removes the canvas area instead of leaving
       an empty one behind. */
    if (!next.length) {
      deleteNode();
      return;
    }
    commit(next);
  };

  const removeSelected = () => {
    if (!selectedId) return;
    removeElement(selectedId);
  };

  const openElementMenu = (
    event: { clientX: number; clientY: number; preventDefault: () => void; stopPropagation: () => void },
    id: string,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectedId(id);
    /* Fixed coordinates at the pointer; only clamped at the viewport edge. */
    setElementMenu({
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - 196)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - 56)),
      id,
    });
  };

  const localPoint = (event: ReactPointerEvent<HTMLElement>): [number, number] => {
    const surface = surfaceRef.current;
    if (!surface) return [0, 0];
    const rect = surface.getBoundingClientRect();
    return [
      Math.max(0, Math.min(rect.width, event.clientX - rect.left)),
      Math.max(0, Math.min(rect.height, event.clientY - rect.top)),
    ];
  };

  const startMove = (event: ReactPointerEvent<HTMLElement>, element: DocElement) => {
    if (tool === 'pen' || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    gestureRef.current = {
      mode: 'move',
      id: element.id,
      startX: event.clientX,
      startY: event.clientY,
      x: element.x,
      y: element.y,
    };
    setSelectedId(element.id);
  };

  const startResize = (
    event: ReactPointerEvent<HTMLElement>,
    element: DocElement,
    dir: ResizeDir,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    gestureRef.current = {
      mode: 'resize',
      dir,
      id: element.id,
      startX: event.clientX,
      startY: event.clientY,
      x: element.x,
      y: element.y,
      w: element.w,
      h: element.h,
    };
    setSelectedId(element.id);
  };

  const moveGesture = (event: ReactPointerEvent<HTMLElement>) => {
    const gesture = gestureRef.current;
    if (!gesture) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    /* A single element sits in the text column: it must stay inside the page. */
    const pageWidth = simple ? (surfaceRef.current?.clientWidth ?? Infinity) : Infinity;
    if (gesture.mode === 'move') {
      const x = gesture.x + dx;
      const y = gesture.y + dy;
      updateElement(
        gesture.id,
        simple
          ? {
              x: Math.max(0, Math.min(x, Math.max(0, pageWidth - (elementsRef.current.find((item) => item.id === gesture.id)?.w ?? MIN_WIDTH)))),
              y: Math.max(0, y),
            }
          : { x, y },
      );
    } else {
      /* Resize from any side: edges move the one axis, corners both. */
      let x = gesture.x;
      let y = gesture.y;
      let w = gesture.w;
      let h = gesture.h;
      if (gesture.dir.includes('e')) w = gesture.w + dx;
      if (gesture.dir.includes('w')) {
        x = gesture.x + dx;
        w = gesture.w - dx;
      }
      if (gesture.dir.includes('s')) h = gesture.h + dy;
      if (gesture.dir.includes('n')) {
        y = gesture.y + dy;
        h = gesture.h - dy;
      }
      if (w < MIN_WIDTH) {
        if (gesture.dir.includes('w')) x = gesture.x + gesture.w - MIN_WIDTH;
        w = MIN_WIDTH;
      }
      if (h < MIN_HEIGHT) {
        if (gesture.dir.includes('n')) y = gesture.y + gesture.h - MIN_HEIGHT;
        h = MIN_HEIGHT;
      }
      if (simple) {
        if (x < 0) {
          w += x;
          x = 0;
        }
        y = Math.max(0, y);
        if (x + w > pageWidth) w = Math.max(MIN_WIDTH, pageWidth - x);
      }
      updateElement(gesture.id, { x, y, w, h });
    }
  };

  const endGesture = (event: ReactPointerEvent<HTMLElement>) => {
    gestureRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const startDraw = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (tool === 'pen' && event.pointerType === 'touch' && isStylusOnlyOnIpad()) {
      return;
    }
    if (tool !== 'pen') {
      if (event.target === event.currentTarget) setSelectedId(null);
      return;
    }
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = localPoint(event);
    drawRef.current = { points: [point] };
    setDraft([point]);
  };

  const moveDraw = (event: ReactPointerEvent<HTMLDivElement>) => {
    const draw = drawRef.current;
    if (!draw) return;
    const point = localPoint(event);
    const last = draw.points[draw.points.length - 1];
    if (Math.hypot(point[0] - last[0], point[1] - last[1]) < 1.5) return;
    draw.points = [...draw.points, point];
    setDraft([...draw.points]);
  };

  const finishDraw = (event: ReactPointerEvent<HTMLDivElement>) => {
    const draw = drawRef.current;
    if (!draw) return;
    drawRef.current = null;
    setDraft(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (draw.points.length < 2) {
      setTool('select');
      return;
    }
    const xs = draw.points.map(([x]) => x);
    const ys = draw.points.map(([, y]) => y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const maxX = Math.max(...xs);
    const maxY = Math.max(...ys);
    const palette = paletteOf(surfaceRef.current);
    const stroke: StrokeElement = {
      id: elementId(),
      type: 'stroke',
      x: minX,
      y: minY,
      w: Math.max(1, maxX - minX),
      h: Math.max(1, maxY - minY),
      points: draw.points.map(([x, y]) => [x - minX, y - minY]),
      color: palette.accent,
      size: 2.5,
      mode: 'pen',
      alpha: 1,
    };
    addElement(stroke);
    setTool('select');
  };

  const draftPath =
    draft && draft.length > 1
      ? `M ${draft.map(([x, y]) => `${x} ${y}`).join(' L ')}`
      : '';

  const inspected = elements.find((element) => element.id === selectedId);
  /* Layer order and duplication inside this block, mirroring the canvas
     inspector's arrangement section. */
  const moveElement = (id: string, to: 'front' | 'back') => {
    const list = elementsRef.current;
    const element = list.find((item) => item.id === id);
    if (!element) return;
    const rest = list.filter((item) => item.id !== id);
    commit(to === 'front' ? [...rest, element] : [element, ...rest]);
  };

  const duplicateElement = (id: string) => {
    const element = elementsRef.current.find((item) => item.id === id);
    if (!element) return;
    const copy = {
      ...structuredClone(element),
      id: elementId(),
      x: element.x + 16,
      y: element.y + 16,
    } as DocElement;
    addElement(copy);
  };

  /* Every selected element is inspected in the page sidebar, which renders
     the very same Inspector as canvas; there is no inline overlay any more.
     Re-registering on every commit only overwrites the entry, never clears it,
     so inputs in the sidebar keep their focus while typing. */
  useEffect(() => {
    const store = useDocStore.getState();
    if (!inspected) {
      if (store.pageInspect) store.setPageInspect(null);
      return;
    }
    const id = inspected.id;
    store.setPageInspect({
      element: inspected,
      patch: (patch) => updateElement(id, patch),
      arrange: (action) => {
        if (action === 'delete') removeElement(id);
        else if (action === 'duplicate') duplicateElement(id);
        else moveElement(id, action);
      },
      close: () => setSelectedId(null),
    });
    // The element object changes with every commit; that is the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inspected]);

  /* Leaving the page takes the sidebar with it. */
  useEffect(() => () => {
    const current = useDocStore.getState().pageInspect;
    if (current && elementsRef.current.some((item) => item.id === current.element.id)) {
      useDocStore.getState().setPageInspect(null);
    }
  }, []);

  const RESIZE_DIRS: ResizeDir[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  const selectedElement = elements.find((element) => element.id === selectedId);

  return (
    <>
    <NodeViewWrapper
      ref={rootRef}
      className={`canvas-block${simple ? ' is-simple' : ''}${
        nodeSelected ? ' is-node-selected' : ''
      }`}
      contentEditable={false}
    >
      <div className="canvas-block-bar" hidden={simple}>
        <span className="canvas-block-label mono">
          <PenLine size={11} /> Canvas
        </span>
        <span className="canvas-block-sep" />
        <button
          type="button"
          className="canvas-block-tool"
          onClick={addNote}
          title={tr('Notiz hinzufügen')}
        >
          <StickyNote size={12} />
          <span>{tr('Notiz')}</span>
        </button>
        <button
          type="button"
          className="canvas-block-tool"
          onClick={() => addShape('rect')}
          title={tr('Rechteck hinzufügen')}
        >
          <Square size={12} />
        </button>
        <button
          type="button"
          className="canvas-block-tool"
          onClick={() => addShape('ellipse')}
          title={tr('Ellipse hinzufügen')}
        >
          <Circle size={12} />
        </button>
        <button
          type="button"
          className="canvas-block-tool"
          onClick={() => addShape('triangle')}
          title={tr('Dreieck hinzufügen')}
        >
          <Triangle size={12} />
        </button>
        <button
          type="button"
          className="canvas-block-tool"
          onClick={() => addShape('diamond')}
          title={tr('Raute hinzufügen')}
        >
          <Diamond size={12} />
        </button>
        <button
          type="button"
          className="canvas-block-tool"
          onClick={addLine}
          title={tr('Linie hinzufügen')}
        >
          <Minus size={12} />
        </button>
        <button
          type="button"
          className={`canvas-block-tool${tool === 'pen' ? ' active' : ''}`}
          onClick={() => {
            setTool((current) => (current === 'pen' ? 'select' : 'pen'));
            setSelectedId(null);
          }}
          title={tr('Freihand zeichnen')}
          aria-pressed={tool === 'pen'}
        >
          <PenLine size={12} />
        </button>
        <span className="spacer" />
        <button
          type="button"
          className="canvas-block-tool danger"
          onClick={removeSelected}
          disabled={!selectedId}
          title={tr('Ausgewähltes Element löschen')}
        >
          <Trash2 size={12} />
        </button>
        <button
          type="button"
          className="canvas-block-tool"
          onClick={() => deleteNode()}
          title={tr('Canvas-Fläche löschen')}
        >
          <X size={12} />
        </button>
      </div>


      <div
        ref={surfaceRef}
        className={`canvas-block-surface${tool === 'pen' ? ' inking' : ''}`}
        style={
          simple && single
            ? { width: '100%', height: Math.round(single.y + single.h) }
            : { height }
        }
        onPointerDown={startDraw}
        onPointerMove={moveDraw}
        onPointerUp={finishDraw}
        onPointerCancel={finishDraw}
      >
        {elements.map((element) => {
          if (element.type === 'note') {
            return (
              <div
                key={element.id}
                className={`canvas-block-el canvas-block-note${
                  selectedId === element.id ? ' is-selected' : ''
                }`}
                style={{
                  left: element.x,
                  top: element.y,
                  width: element.w,
                  height: element.h,
                  background: element.fill,
                  borderRadius: element.radius,
                  color: element.color,
                  boxShadow: [
                    element.shadowColor &&
                    element.shadowColor !== 'transparent' &&
                    (element.shadowRadius ?? 0) > 0
                      ? `0 0 ${element.shadowRadius}px ${withAlpha(element.shadowColor, element.shadowAlpha ?? 1)}`
                      : '',
                    element.border && element.lineStyle !== 'none'
                      ? 'inset 0 0 0 1px color-mix(in srgb, currentColor 16%, transparent)'
                      : '',
                  ]
                    .filter(Boolean)
                    .join(', ') || 'none',
                }}
                onPointerDown={(event) => startMove(event, element)}
                onPointerMove={moveGesture}
                onPointerUp={endGesture}
                onPointerCancel={endGesture}
                onContextMenu={(event) => openElementMenu(event, element.id)}
              >
                <span
                  className="canvas-block-grip"
                  title="Notiz verschieben"
                  onPointerDown={(event) => startMove(event, element)}
                  onPointerMove={moveGesture}
                  onPointerUp={endGesture}
                  onPointerCancel={endGesture}
                >
                  <GripVertical size={11} />
                </span>
                <textarea
                  className="canvas-block-note-text"
                  value={element.text}
                  autoFocus={focusId === element.id}
                  placeholder="Notiz …"
                  spellCheck={false}
                  style={{
                    padding: element.padding,
                    paddingTop: element.padding + 13,
                    fontSize: element.fontSize,
                    fontFamily: element.fontFamily,
                    textAlign: element.align,
                    fontWeight: element.bold ? 700 : 400,
                    fontStyle: element.italic ? 'italic' : 'normal',
                  }}
                  onChange={(event) => updateElement(element.id, { text: event.target.value })}
                  onFocus={() => setSelectedId(element.id)}
                  onPointerDown={(event) => event.stopPropagation()}
                  onKeyDown={(event) => event.stopPropagation()}
                />
              </div>
            );
          }

          return (
            <div
              key={element.id}
              className={`canvas-block-el${
                selectedId === element.id ? ' is-selected' : ''
              }`}
              style={{
                left: element.x,
                top: element.y,
                width: element.w,
                height: element.h,
                transform:
                  element.type === 'shape' && element.rotation
                    ? `rotate(${element.rotation}deg)`
                    : undefined,
                overflow:
                  element.type === 'image' ||
                  element.type === 'table' ||
                  element.type === 'code' ||
                  element.type === 'widget'
                    ? 'hidden'
                    : undefined,
                borderRadius:
                  element.type === 'image' || element.type === 'widget'
                    ? element.radius
                    : element.type === 'table'
                      ? (element.radius ?? 0)
                      : element.type === 'code'
                        ? (element.radius ?? 10)
                        : undefined,
              }}
              onPointerDown={(event) => {
                /* Widgets keep their own controls: pressing a button, field or
                   editable text works without selecting the card first. */
                if (element.type === 'widget') {
                  event.stopPropagation();
                  const target = event.target;
                  const control =
                    target instanceof Element &&
                    target.closest(
                      'button, input, select, textarea, a, audio, video, iframe, [contenteditable="true"], [contenteditable="plaintext-only"]',
                    );
                  if (!control) setSelectedId(element.id);
                  return;
                }
                startMove(event, element);
              }}
              onPointerMove={moveGesture}
              onPointerUp={endGesture}
              onPointerCancel={endGesture}
              onContextMenu={(event) => openElementMenu(event, element.id)}
            >
              <span
                className="canvas-block-grip canvas-block-move"
                title={tr('Element verschieben')}
                onPointerDown={(event) => startMove(event, element)}
                onPointerMove={moveGesture}
                onPointerUp={endGesture}
                onPointerCancel={endGesture}
              >
                <GripVertical size={11} />
              </span>
              {element.type === 'shape' && (
                <>
                  <svg
                    viewBox={`0 0 ${Math.max(1, element.w)} ${Math.max(1, element.h)}`}
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    style={{
                      filter:
                        element.shadowColor &&
                        element.shadowColor !== 'transparent' &&
                        (element.shadowRadius ?? 0) > 0
                          ? `drop-shadow(0 0 ${element.shadowRadius}px ${withAlpha(element.shadowColor, element.shadowAlpha ?? 1)})`
                          : undefined,
                    }}
                  >
                    <g
                      transform={shapeFlipTransform(
                        element.flipX,
                        element.flipY,
                        element.w,
                        element.h,
                      )}
                    >
                    <path
                      d={shapePath(
                        element.shape,
                        element.w,
                        element.h,
                        element.radius,
                        element.sides,
                        element.starRatio,
                        element.cornerRadii,
                        element.arrowRatio,
                        element.moonPhase,
                        element.flagAmplitude,
                        element.speechTail,
                        element.thoughtBubbles,
                        element.gearRatio,
                      )}
                      fill={element.fill}
                      stroke={lineStyleOf(element) === 'none' ? 'none' : element.stroke}
                      strokeWidth={element.strokeWidth}
                      strokeDasharray={dashArray(lineStyleOf(element), element.strokeWidth)}
                      strokeLinejoin="round"
                    />
                    {element.fill !== 'transparent' &&
                      shapeShadePaths(element.shape, element.w, element.h, element.sides).map((shade, index) => (
                        <path
                          key={`shade-${index}`}
                          d={shade.d}
                          fill={shade.fill}
                          stroke="none"
                        />
                      ))}
                    {shapeDetailPath(element.shape, element.w, element.h, element.sides) && (
                      <path
                        d={shapeDetailPath(element.shape, element.w, element.h, element.sides) ?? undefined}
                        fill="none"
                        stroke={lineStyleOf(element) === 'none' ? 'none' : element.stroke}
                        strokeWidth={element.strokeWidth}
                        strokeDasharray={dashArray(lineStyleOf(element), element.strokeWidth)}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    )}
                    </g>
                  </svg>
                  {element.text
                    ? (() => {
                        const box = shapeTextBox(
                          element.shape,
                          element.w,
                          element.h,
                          element.sides,
                          element.starRatio,
                          element.gearRatio,
                        );
                        const size = fitShapeLabelSize(
                          element.text ?? '',
                          box.width - 8,
                          box.height - 4,
                          element.fontSize ?? SHAPE_LABEL_SIZE,
                        );
                        return (
                          <div
                            className="canvas-block-shape-label"
                            style={{
                              ...box,
                              color:
                                element.color ??
                                (element.stroke && element.stroke !== 'transparent'
                                  ? element.stroke
                                  : '#1B1712'),
                              fontSize: size,
                            }}
                          >
                            {element.text}
                          </div>
                        );
                      })()
                    : null}
                </>
              )}
              {element.type === 'line' && (
                <svg
                  viewBox={`0 0 ${Math.max(1, element.w)} ${Math.max(1, element.h)}`}
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  style={{
                    filter:
                      element.shadowColor &&
                      element.shadowColor !== 'transparent' &&
                      (element.shadowRadius ?? 0) > 0
                        ? `drop-shadow(0 0 ${element.shadowRadius}px ${withAlpha(element.shadowColor, element.shadowAlpha ?? 1)})`
                        : undefined,
                  }}
                >
                  <line
                    x1="0"
                    y1="0"
                    x2={element.w}
                    y2={element.h}
                    stroke={element.color}
                    strokeWidth={element.width}
                    strokeDasharray={dashArray(lineStyleOf(element), element.width)}
                    strokeLinecap="round"
                  />
                  {element.endArrow && (
                    <LineHead
                      x={element.w}
                      y={element.h}
                      angle={Math.atan2(element.h, element.w)}
                      width={element.width}
                      kind={element.headKind}
                      color={element.color}
                    />
                  )}
                  {element.startArrow && (
                    <LineHead
                      x={0}
                      y={0}
                      angle={Math.atan2(element.h, element.w) + Math.PI}
                      width={element.width}
                      kind={element.headKind}
                      color={element.color}
                    />
                  )}
                </svg>
              )}
              {element.type === 'stroke' && (
                <svg
                  viewBox={`0 0 ${Math.max(1, element.w)} ${Math.max(1, element.h)}`}
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  {lineStyleOf(element) === 'solid' &&
                  !(element.mode === 'marker' && element.tip === 'rect') ? (
                    <path
                      d={strokeOutline(
                        element.points,
                        strokeWidths(element.size, element.points.length, element.pressures),
                      )}
                      fill={element.color}
                      fillOpacity={element.alpha}
                    />
                  ) : (
                    <path
                      d={strokePath(element.points)}
                      fill="none"
                      stroke={element.color}
                      strokeOpacity={element.alpha}
                      strokeWidth={element.size}
                      strokeDasharray={dashArray(lineStyleOf(element), element.size)}
                      strokeLinecap={
                        element.mode === 'marker' && element.tip === 'rect' ? 'square' : 'round'
                      }
                      strokeLinejoin={
                        element.mode === 'marker' && element.tip === 'rect' ? 'miter' : 'round'
                      }
                    />
                  )}
                </svg>
              )}
              {element.type === 'image' && (
                <img
                  className="canvas-block-image"
                  src={element.src}
                  alt=""
                  draggable={false}
                  title={tr('Bild ändern')}
                  style={{ borderRadius: element.radius }}
                  onClick={() => setMediaFor(element.id)}
                />
              )}
              {element.type === 'table' && (
                <div
                  className="canvas-block-table"
                  style={{
                    background: element.fill === 'transparent' ? undefined : element.fill,
                    color: element.color,
                    fontSize: element.fontSize,
                  }}
                >
                  <table>
                    <colgroup>
                      {tableColWidths(element).map((width, index) => (
                        <col key={index} style={{ width }} />
                      ))}
                    </colgroup>
                    <tbody>
                      {element.rows.map((row, ri) => (
                        <tr key={ri} style={{ height: tableRowHeights(element)[ri] }}>
                          {row.map((cell, ci) => (
                            <EditableCell
                              key={ci}
                              text={cell}
                              borderColor={
                                element.stroke === 'transparent'
                                  ? 'transparent'
                                  : `${element.stroke}55`
                              }
                              borderStyle={element.borderStyle ?? 'solid'}
                              fill={tableCellFill(element, ri, ci)}
                              onFocusCell={() => {
                                setTableCtx({ id: element.id, row: ri, col: ci });
                                useDocStore
                                  .getState()
                                  .setTableCell({ id: element.id, row: ri, col: ci });
                              }}
                              onBlurCell={(event) => {
                                const next = event.relatedTarget;
                                if (
                                  next instanceof Element &&
                                  next.closest('.canvas-block-table-tools')
                                ) {
                                  return;
                                }
                                setTableCtx((ctx) =>
                                  ctx && ctx.id === element.id ? null : ctx,
                                );
                              }}
                              onCommit={(next) =>
                                updateElement(
                                  element.id,
                                  {
                                    rows: element.rows.map((item, r) =>
                                      r === ri
                                        ? item.map((value, c) => (c === ci ? next : value))
                                        : item,
                                    ),
                                  },
                                )
                              }
                            />
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {element.type === 'code' && (
                <div
                  className="canvas-block-code"
                  style={{
                    background: element.fill,
                    color: element.color,
                    fontSize: element.fontSize,
                  }}
                >
                  <div className="canvas-block-code-head">
                    {element.language?.trim() || 'Code'}
                  </div>
                  <pre>{element.code}</pre>
                </div>
              )}
              {element.type === 'widget' && (
                <div className="canvas-block-widget">
                  <WidgetView
                    el={{ ...element, x: 0, y: 0 }}
                    onPatch={(patch) => updateElement(element.id, { ...patch })}
                  />
                </div>
              )}
            </div>
          );
        })}
        {tableCtx &&
          (() => {
            const table = elements.find(
              (item): item is TableElement =>
                item.id === tableCtx.id && item.type === 'table',
            );
            if (!table) return null;
            const width = table.rows.reduce(
              (max, row) => Math.max(max, row.length),
              0,
            );
            /* Keep the bar inside the surface: below the table when it fits,
               otherwise just above it. */
            const surfaceHeight = simple && single ? single.y + single.h : height;
            const below = table.y + table.h + 6;
            const top = below + 26 <= surfaceHeight ? below : Math.max(2, table.y - 28);
            return (
              <div
                className="canvas-block-table-tools"
                contentEditable={false}
                style={{ left: table.x, top }}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                }}
                onPointerMove={(event) => event.stopPropagation()}
                onContextMenu={(event) => event.stopPropagation()}
              >
                <span className="table-tools-pos mono">
                  {tableCtx.row + 1}·{tableCtx.col + 1}
                </span>
                <button
                  title={tr('Zeile nach oben')}
                  disabled={tableCtx.row <= 0}
                  onClick={() => moveTableRow(table.id, tableCtx.row, -1)}
                >
                  <ArrowUp size={11} />
                </button>
                <button
                  title={tr('Zeile nach unten')}
                  disabled={tableCtx.row >= table.rows.length - 1}
                  onClick={() => moveTableRow(table.id, tableCtx.row, 1)}
                >
                  <ArrowDown size={11} />
                </button>
                <button
                  title={tr('Zeile entfernen')}
                  disabled={table.rows.length <= 1}
                  onClick={() => removeTableRow(table.id, tableCtx.row)}
                >
                  <X size={11} />
                </button>
                <span className="table-tools-sep" />
                <button
                  title={tr('Spalte nach links')}
                  disabled={tableCtx.col <= 0}
                  onClick={() => moveTableColumn(table.id, tableCtx.col, -1)}
                >
                  <ArrowLeft size={11} />
                </button>
                <button
                  title={tr('Spalte nach rechts')}
                  disabled={tableCtx.col >= width - 1}
                  onClick={() => moveTableColumn(table.id, tableCtx.col, 1)}
                >
                  <ArrowRight size={11} />
                </button>
                <button
                  title={tr('Spalte entfernen')}
                  disabled={width <= 1}
                  onClick={() => removeTableColumn(table.id, tableCtx.col)}
                >
                  <X size={11} />
                </button>
              </div>
            );
          })()}
        {selectedElement && (
          <div
            className="canvas-block-resize-frame"
            style={{
              left: selectedElement.x,
              top: selectedElement.y,
              width: selectedElement.w,
              height: selectedElement.h,
            }}
          >
            {RESIZE_DIRS.map((dir) => (
              <span
                key={dir}
                className={`canvas-block-resize dir-${dir}`}
                title={tr('Größe ändern')}
                onPointerDown={(event) => startResize(event, selectedElement, dir)}
                onPointerMove={moveGesture}
                onPointerUp={endGesture}
                onPointerCancel={endGesture}
              />
            ))}
          </div>
        )}
        {mediaFor && (
          <MediaSourceDialog
            kind="image"
            onClose={() => setMediaFor(null)}
            onPick={(src) => {
              updateElement(mediaFor, { src });
              setMediaFor(null);
            }}
          />
        )}
        {draftPath && (
          <svg className="canvas-block-draft" aria-hidden="true">
            <path
              d={draftPath}
              fill="none"
              stroke="var(--doc-accent)"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </div>
    </NodeViewWrapper>
    {elementMenu &&
      createPortal(
        <div
          className="ctx-menu element-ctx-menu"
          style={{ left: elementMenu.x, top: elementMenu.y }}
          role="menu"
          onPointerDown={(event) => event.stopPropagation()}
          onContextMenu={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          <button
            className="menu-item"
            role="menuitem"
            onClick={() => {
              setElementMenu(null);
              insertLineBelow();
            }}
          >
            <Minus />
            {tr('Linie darunter')}
          </button>
          {(() => {
            const menuEl = elements.find((item) => item.id === elementMenu.id);
            if (!menuEl) return null;
            return (
              <>
                <div className="menu-sep" />
                <div className="ctx-menu-title mono">{tr('Animation')}</div>
                <div className="ctx-anim-row">
                  <select
                    value={menuEl.anim ?? 'none'}
                    aria-label={tr('Animation')}
                    onChange={(event) =>
                      updateElement(elementMenu.id, {
                        anim: event.target.value as DocElement['anim'],
                      })
                    }
                  >
                    <option value="none">{tr('Keine')}</option>
                    <option value="fade">Fade</option>
                    <option value="slide-up">{tr('Von unten')}</option>
                    <option value="slide-left">{tr('Von rechts')}</option>
                    <option value="zoom">Zoom</option>
                  </select>
                  <input
                    type="number"
                    min={100}
                    max={4000}
                    step={50}
                    value={menuEl.animDuration ?? 450}
                    title={tr('Dauer in ms')}
                    aria-label={tr('Dauer in ms')}
                    onChange={(event) =>
                      updateElement(elementMenu.id, {
                        animDuration: Math.max(
                          100,
                          Math.min(4000, Number(event.target.value) || 450),
                        ),
                      })
                    }
                  />
                </div>
                <div className="menu-sep" />
              </>
            );
          })()}
          <button
            className="menu-item danger"
            role="menuitem"
            onClick={() => removeElement(elementMenu.id)}
          >
            <Trash2 />
            {tr('Element entfernen')}
          </button>
        </div>,
        document.body,
      )}
    </>
  );
}

export const CanvasBlock = Node.create({
  name: 'canvasBlock',
  group: 'block',
  atom: true,
  selectable: true,
  /* Not draggable: a draggable node view swallows mousedown, so the note
     textarea and the inspector fields could not be focused in the text app. */
  draggable: false,
  isolating: true,

  addAttributes() {
    return {
      elements: {
        default: [],
        parseHTML: (element) => {
          try {
            const parsed = JSON.parse(element.getAttribute('data-elements') ?? '[]');
            return Array.isArray(parsed) ? parsed : [];
          } catch {
            return [];
          }
        },
        renderHTML: (attributes) => ({
          'data-elements': JSON.stringify(attributes.elements ?? []),
        }),
      },
      height: {
        default: DEFAULT_HEIGHT,
        parseHTML: (element) => Number(element.getAttribute('data-height')) || DEFAULT_HEIGHT,
        renderHTML: (attributes) => ({
          'data-height': attributes.height ?? DEFAULT_HEIGHT,
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="canvas-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'canvas-block',
        class: 'canvas-block-export',
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CanvasBlockView);
  },
});
