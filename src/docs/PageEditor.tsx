import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { TextSelection } from '@tiptap/pm/state';
import type { JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TextStyle } from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import FontFamily from '@tiptap/extension-font-family';
import TextAlign from '@tiptap/extension-text-align';
import Highlight from '@tiptap/extension-highlight';
import { TableKit } from '@tiptap/extension-table';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Image from '@tiptap/extension-image';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Circle,
  ClipboardPaste,
  Copy,
  Diamond,
  GripVertical,
  Pentagon,
  Italic,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Palette,
  Plus,
  Redo2,
  Scissors,
  Sparkles,
  Square,
  Star,
  Strikethrough,
  TextSelect,
  Trash2,
  Triangle,
  Type,
  Underline as UnderlineIcon,
  Undo2,
} from 'lucide-react';
import { tr } from '../lib/i18n';
import { TEXT_FONTS, FONT_SIZES, fontFamilyValue, fontStack, normalizeFont } from '../lib/fonts';
import { paletteById, usePalettes } from '../lib/palettes';
import { getPref, setPref } from '../lib/storage';
import { useBarDragScroll } from '../lib/useBarDragScroll';
import { Pop } from '../components/Pop';
import { setPageEditor } from './editorBridge';
import { FontSize, LineHeight } from './pageExtensions';
import {
  CanvasBlock,
  createCanvasBlockElement,
  type CanvasBlockKind,
} from './canvasBlock';
import { ColorPanel } from './ColorPicker';
import { Inspector } from './Inspector';
import { useDocStore } from './store';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { InsertMenu } from './InsertMenu';
import { GlyphPicker } from './GlyphPicker';
import { FontMenu } from './FontMenu';
import type { ShapeKind } from './types';
import {
  DEFAULT_PAGE_SETUP,
  pageMetrics,
  type PageSetup,
  type PageTransform,
} from './types';

/** Base type size of a page (11 pt), see `.tiptap` in doc.css. */
const DEFAULT_TEXT_SIZE = '15px';

type DockSide = 'top' | 'bottom' | 'left' | 'right';

const BLOCK_STYLES = ['p', 'h1', 'h2', 'h3'];

const ALIGNMENTS = [
  ['left', 'Linksbündig', AlignLeft],
  ['center', 'Zentriert', AlignCenter],
  ['right', 'Rechtsbündig', AlignRight],
  ['justify', 'Blocksatz', AlignJustify],
] as const;

const LISTS = [
  ['bulletList', 'Aufzählung', List],
  ['orderedList', 'Nummerierte Liste', ListOrdered],
  ['taskList', 'Aufgabenliste', ListChecks],
] as const;

const TEXT_SHAPES: { kind: ShapeKind; label: string; Icon: typeof Square }[] = [
  { kind: 'rect', label: 'Rechteck', Icon: Square },
  { kind: 'ellipse', label: 'Ellipse', Icon: Circle },
  { kind: 'triangle', label: 'Dreieck', Icon: Triangle },
  { kind: 'diamond', label: 'Raute', Icon: Diamond },
  { kind: 'star', label: 'Stern', Icon: Star },
  { kind: 'ngon', label: 'n-Eck', Icon: Pentagon },
];

const isEmptyPage = (page: JSONContent) =>
  (page.content ?? []).every(
    (block) => block.type === 'paragraph' && !(block.content ?? []).length,
  );

/** Height available for the editor inside a page sheet. */
const usableHeight = (editor: Editor, pageHeight: number, padY: number) => {
  const dom = editor.view.dom;
  const sheet = dom.closest('.page-paper') as HTMLElement | null;
  if (!sheet) return 0;
  const top = dom.getBoundingClientRect().top - sheet.getBoundingClientRect().top;
  return Math.max(60, pageHeight - top - padY);
};

/**
 * Split a top-level paragraph at the last line that still fits on the page,
 * so long paragraphs continue on the next sheet instead of overflowing.
 * Returns true when the transaction was applied.
 */
const splitParagraphAtLine = (
  editor: Editor,
  blockEl: HTMLElement,
  blockIndex: number,
  avail: number,
) => {
  const domTop = editor.view.dom.getBoundingClientRect().top;
  const block = editor.state.doc.child(blockIndex);
  if (!block || block.type.name !== 'paragraph') return false;
  const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT);
  const runs: { node: Text; start: number }[] = [];
  let total = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    runs.push({ node: text, start: total });
    total += text.data.length;
  }
  if (!total) return false;

  const locate = (index: number) => {
    let run = runs[0];
    for (const item of runs) {
      if (item.start <= index) run = item;
      else break;
    }
    return { run, offset: Math.min(index - run.start, run.node.data.length - 1) };
  };
  const rectAt = (index: number) => {
    const { run, offset } = locate(Math.max(0, Math.min(index, total - 1)));
    const range = document.createRange();
    range.setStart(run.node, offset);
    range.setEnd(run.node, offset + 1);
    return range.getBoundingClientRect();
  };

  if (rectAt(0).top - domTop > avail) return false;
  let lo = 0;
  let hi = total;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (rectAt(mid).bottom - domTop > avail) hi = mid;
    else lo = mid + 1;
  }
  let cut = lo;
  if (cut <= 0 || cut >= total) return false;

  /* Keep whole words: back up to the previous space when it is close by. */
  const flat = blockEl.textContent ?? '';
  const space = flat.lastIndexOf(' ', cut);
  if (space > 0 && cut - space < 40) cut = space + 1;
  if (cut <= 0 || cut >= total) return false;

  /* Map the flattened character offset onto a ProseMirror position. */
  let blockStart = 0;
  for (let i = 0; i < blockIndex; i += 1) blockStart += editor.state.doc.child(i).nodeSize;
  let pos = blockStart + 1;
  let remaining = cut;
  block.forEach((child) => {
    if (remaining <= 0) return;
    if (child.isText) {
      const length = child.text?.length ?? 0;
      pos += Math.min(remaining, length);
      remaining -= Math.min(remaining, length);
    } else {
      pos += child.nodeSize;
      remaining -= child.nodeSize;
    }
  });
  if (remaining > 0 || pos <= blockStart || pos >= blockStart + block.nodeSize) return false;
  const $pos = editor.state.doc.resolve(pos);
  if ($pos.depth !== 1 || $pos.parent.type.name !== 'paragraph') return false;
  try {
    editor.view.dispatch(editor.state.tr.split(pos, 1).setMeta('addToHistory', false));
    return true;
  } catch {
    return false;
  }
};

/**
 * Editor events that start inside an inline canvas block belong to that block:
 * its note textarea and inspector fields are normal form controls. Claiming
 * these in `handleDOMEvents` keeps ProseMirror from preventDefault'ing the
 * mousedown (which blocked focus) and from applying keystrokes to the page.
 */
export const inCanvasBlock: Record<string, (view: unknown, event: Event) => boolean> = Object.fromEntries(
  ['mousedown', 'keydown', 'beforeinput', 'input', 'paste', 'cut', 'copy'].map((type) => [
    type,
    (_view: unknown, event: Event) => {
      const target = event.target;
      return target instanceof Element && Boolean(target.closest('.canvas-block'));
    },
  ]),
);

function createExtensions() {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: false, autolink: true },
    }),
    TextStyle,
    Color,
    FontFamily,
    FontSize,
    LineHeight,
    TextAlign.configure({ types: ['heading', 'paragraph', 'canvasBlock'] }),
    Highlight.configure({ multicolor: true }),
    TableKit.configure({ table: { resizable: false } }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Image.configure({ inline: false }),
    CanvasBlock,
  ];
}

function useEditorTick(editor: Editor | null) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!editor) return;
    const update = () => setTick((t) => t + 1);
    editor.on('transaction', update);
    editor.on('selectionUpdate', update);
    return () => {
      editor.off('transaction', update);
      editor.off('selectionUpdate', update);
    };
  }, [editor]);
}

function applyLineHeight(editor: Editor, value: string) {
  const { state, view } = editor;
  const { from, to } = state.selection;
  const tr = state.tr;
  let changed = false;
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.name === 'paragraph' || node.type.name === 'heading') {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, lineHeight: value });
      changed = true;
    }
  });
  if (changed) view.dispatch(tr.scrollIntoView());
  editor.chain().focus().run();
}

/** #root is scaled with zoom: var(--ui); pointer coords share that space. */
const uiScale = () => {
  const value = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--ui'),
  );
  return Number.isFinite(value) && value > 0 ? value : 1;
};

function PageSheet({
  index,
  content,
  pageSetup,
  transform,
  paletteId,
  defaultFont,
  registerEditor,
  onUpdate,
  onFocus,
  onPageAction,
}: {
  index: number;
  content: JSONContent;
  pageSetup: PageSetup;
  transform?: PageTransform;
  paletteId: string;
  defaultFont: string;
  registerEditor: (index: number, editor: Editor | null) => void;
  onUpdate: (index: number, page: JSONContent) => void;
  onFocus: (index: number, editor: Editor) => void;
  onPageAction?: (index: number, action: 'duplicate' | 'up' | 'down' | 'delete') => void;
}) {
  const p = paletteById(paletteId);
  usePalettes();
  const metrics = pageMetrics(pageSetup);
  const extensions = useMemo(() => createExtensions(), []);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const onFocusRef = useRef(onFocus);
  onFocusRef.current = onFocus;

  const editor = useEditor(
    {
      extensions,
      content,
      autofocus: false,
      editorProps: {
        attributes: { class: 'tiptap', spellcheck: 'false' },
        /* Fields inside an inline canvas block are ordinary form controls. The
           editor must not steal their mouse and key events, otherwise they
           never take focus and typing lands in the page instead. */
        handleDOMEvents: inCanvasBlock,
      },
      onUpdate: ({ editor: instance }) => onUpdateRef.current(index, instance.getJSON()),
      onFocus: ({ editor: instance }) => onFocusRef.current(index, instance),
    },
    [],
  );

  useEffect(() => {
    if (!editor) return;
    registerEditor(index, editor);
    return () => registerEditor(index, null);
  }, [editor, index, registerEditor]);

  /* The chat edits this page from another tab: the store gets the new
     document, but the Tiptap instance keeps its own copy. Push external
     changes in, without looping back through onUpdate. */
  useEffect(() => {
    if (!editor) return;
    if (JSON.stringify(content) === JSON.stringify(editor.getJSON())) return;
    editor.commands.setContent(content, { emitUpdate: false });
  }, [editor, content]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('.page-ctx-menu')) return;
      setContextMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  if (!editor) return null;

  const selectedText = () => {
    const { from, to } = editor.state.selection;
    return from === to ? '' : editor.state.doc.textBetween(from, to, '\n');
  };

  const copySelection = async () => {
    const value = selectedText();
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      /* clipboard access can be blocked by the host */
    }
  };

  const cutSelection = async () => {
    const value = selectedText();
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      /* clipboard access can be blocked by the host */
    }
    editor.chain().focus().deleteSelection().run();
  };

  const pasteClipboard = async () => {
    try {
      const value = await navigator.clipboard.readText();
      if (!value) return;
      const { from, to } = editor.state.selection;
      editor
        .chain()
        .focus()
        .command(({ tr }) => {
          tr.insertText(value, from, to);
          return true;
        })
        .run();
    } catch {
      /* clipboard access can be blocked by the host */
    }
  };

  return (
    <div
      className="page-paper"
      data-page={index + 1}
      onContextMenu={(event) => {
        event.preventDefault();
        /* The menu is fixed to the viewport: use the real pointer position,
           only clamped at the edges. Dividing by the UI scale shifted it. */
        setContextMenu({
          x: Math.max(8, Math.min(event.clientX, window.innerWidth - 200)),
          y: Math.max(8, Math.min(event.clientY, window.innerHeight - 250)),
        });
      }}
      style={{
        width: metrics.width,
        minHeight: metrics.height,
        maxWidth: '100%',
        padding: `${metrics.padY}px ${metrics.padX}px`,
        background: p.background,
        color: p.ink,
        ['--doc-bg' as string]: p.background,
        ['--doc-surface' as string]: p.surface,
        ['--doc-ink' as string]: p.ink,
        ['--doc-muted' as string]: p.muted,
        ['--doc-accent' as string]: p.accent,
        fontFamily: fontStack(defaultFont),
        ...(transform && (transform.rotate || transform.flipX || transform.flipY)
          ? {
              transform: `rotate(${transform.rotate ?? 0}deg) scaleX(${transform.flipX ? -1 : 1}) scaleY(${transform.flipY ? -1 : 1})`,
              transformOrigin: 'center center',
            }
          : {}),
      }}
    >
      <EditorContent editor={editor} />

      {contextMenu && (
        <div
          className="ctx-menu page-ctx-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onMouseDown={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
          role="menu"
        >
          <button
            className="menu-item"
            disabled={editor.state.selection.empty}
            onClick={() => {
              void cutSelection();
              setContextMenu(null);
            }}
            role="menuitem"
          >
            <Scissors /> {tr('Ausschneiden')}
          </button>
          <button
            className="menu-item"
            disabled={editor.state.selection.empty}
            onClick={() => {
              void copySelection();
              setContextMenu(null);
            }}
            role="menuitem"
          >
            <Copy /> {tr('Kopieren')}
          </button>
          <button
            className="menu-item"
            onClick={() => {
              void pasteClipboard();
              setContextMenu(null);
            }}
            role="menuitem"
          >
            <ClipboardPaste /> {tr('Einfügen (Zwischenablage)')}
          </button>
          <div className="menu-sep" />
          <button
            className={`menu-item ${editor.isActive('bold') ? 'active' : ''}`}
            onClick={() => {
              editor.chain().focus().toggleBold().run();
              setContextMenu(null);
            }}
            role="menuitem"
          >
            <Bold /> {tr('Fett')}
          </button>
          <button
            className={`menu-item ${editor.isActive('italic') ? 'active' : ''}`}
            onClick={() => {
              editor.chain().focus().toggleItalic().run();
              setContextMenu(null);
            }}
            role="menuitem"
          >
            <Italic /> {tr('Kursiv')}
          </button>
          <button
            className={`menu-item ${editor.isActive('underline') ? 'active' : ''}`}
            onClick={() => {
              editor.chain().focus().toggleUnderline().run();
              setContextMenu(null);
            }}
            role="menuitem"
          >
            <UnderlineIcon /> {tr('Unterstrichen')}
          </button>
          <div className="menu-sep" />
          <button
            className="menu-item"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('yuga:doc-select-all'));
              setContextMenu(null);
            }}
            role="menuitem"
          >
            <TextSelect /> {tr('Alles auswählen')}
          </button>
          <div className="menu-sep" />
          <button
            className="menu-item"
            onClick={() => {
              onPageAction?.(index, 'duplicate');
              setContextMenu(null);
            }}
            role="menuitem"
          >
            <Copy /> {tr('Seite duplizieren')}
          </button>
          <button
            className="menu-item"
            disabled={index === 0}
            onClick={() => {
              onPageAction?.(index, 'up');
              setContextMenu(null);
            }}
            role="menuitem"
          >
            ↑ {tr('Seite nach oben')}
          </button>
          <button
            className="menu-item"
            onClick={() => {
              onPageAction?.(index, 'down');
              setContextMenu(null);
            }}
            role="menuitem"
          >
            ↓ {tr('Seite nach unten')}
          </button>
          <button
            className="menu-item"
            onClick={() => {
              if (onPageAction) onPageAction(index, 'delete');
              else window.dispatchEvent(new CustomEvent('yuga:doc-remove-page', { detail: { index } }));
              setContextMenu(null);
            }}
            role="menuitem"
          >
            <Trash2 /> {tr('Seite entfernen')}
          </button>
        </div>
      )}
    </div>
  );
}

export function PageWorkspace({
  pages,
  pageSetup = DEFAULT_PAGE_SETUP,
  pageTransforms,
  paletteId,
  defaultFont,
  onPagesChange,
  onPageAction,
}: {
  pages: JSONContent[];
  pageSetup?: PageSetup;
  pageTransforms?: PageTransform[];
  paletteId: string;
  defaultFont: string;
  onPagesChange: (pages: JSONContent[]) => void;
  /** Page-level actions; each one is undoable as a single step. */
  onPageAction?: (
    index: number,
    action: 'duplicate' | 'up' | 'down' | 'delete' | 'add',
  ) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const editorsRef = useRef(new Map<number, Editor>());
  const sheetRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [activeEditor, setActiveEditor] = useState<Editor | null>(null);
  const [insertOpen, setInsertOpen] = useState(false);
  const [symbolOpen, setSymbolOpen] = useState(false);
  /* The action bar is an overlay the user can drag to any edge of the page. */
  const [dock, setDock] = useState<DockSide>('top');
  const [dragAt, setDragAt] = useState<{ x: number; y: number } | null>(null);
  const [pendingPageDelete, setPendingPageDelete] = useState<number | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const pageInspect = useDocStore((s) => s.pageInspect);
  /* Page actions are document-level undo steps; text typing keeps the editor history. */
  const pagePast = useDocStore((s) => s.past);
  const pageFuture = useDocStore((s) => s.future);
  const vertical = dock === 'left' || dock === 'right';
  const formatBarDrag = useBarDragScroll(vertical ? 'y' : 'x');

  useEffect(() => {
    let alive = true;
    void getPref<string>('docToolbarDock', 'top').then((value) => {
      if (alive && (value === 'bottom' || value === 'left' || value === 'right')) {
        setDock(value as DockSide);
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  const moveDock = (side: DockSide) => {
    setDock(side);
    void setPref('docToolbarDock', side);
  };

  /* Removing a page asks first, and the last page always stays. */
  useEffect(() => {
    const onRemove = (event: Event) => {
      const index = (event as CustomEvent<{ index?: number }>).detail?.index;
      if (typeof index !== 'number') return;
      if (pagesRef.current.length <= 1) return;
      setPendingPageDelete(index);
    };
    window.addEventListener('yuga:doc-remove-page', onRemove);
    return () => window.removeEventListener('yuga:doc-remove-page', onRemove);
  }, []);

  const gripDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragAt({ x: event.clientX, y: event.clientY });
  };

  const gripMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!dragAt) return;
    setDragAt({ x: event.clientX, y: event.clientY });
  };

  /* Dropping snaps the bar to the closest edge of the editor area. */
  const gripUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!dragAt) return;
    setDragAt(null);
    const area = bodyRef.current?.getBoundingClientRect();
    if (!area) return;
    const gaps: Record<DockSide, number> = {
      top: Math.max(0, event.clientY - area.top),
      bottom: Math.max(0, area.bottom - event.clientY),
      left: Math.max(0, event.clientX - area.left),
      right: Math.max(0, area.right - event.clientX),
    };
    const side = (Object.keys(gaps) as DockSide[]).reduce((best, key) =>
      gaps[key] < gaps[best] ? key : best,
    );
    moveDock(side);
  };

  const dragStyle = dragAt
    ? { left: dragAt.x / uiScale(), top: dragAt.y / uiScale() }
    : undefined;

  const pagesRef = useRef(pages);
  pagesRef.current = pages;

  /*
   * Selecting all covers the whole document, not only the page that holds the
   * caret: every sheet gets its own selection, and copy/cut then join them so
   * the clipboard receives all pages at once.
   */
  const allPagesSelected = useRef(false);

  const documentEditors = useCallback(
    () =>
      [...editorsRef.current.entries()]
        .sort(([a], [b]) => a - b)
        .map(([, instance]) => instance),
    [],
  );

  const selectAllPages = useCallback(() => {
    const editors = documentEditors();
    if (!editors.length) return;
    for (const instance of editors) instance.commands.selectAll();
    allPagesSelected.current = editors.length > 1;
  }, [documentEditors]);

  useEffect(() => {
    const onSelectAll = () => selectAllPages();
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'a') return;
      const target = event.target as HTMLElement | null;
      if (!target?.closest('.doc-body') || bodyRef.current?.contains(target) === false) return;
      event.preventDefault();
      selectAllPages();
    };
    const reset = () => {
      allPagesSelected.current = false;
    };
    const onClipboard = (event: ClipboardEvent) => {
      if (!allPagesSelected.current) return;
      const target = event.target as HTMLElement | null;
      if (!target || !bodyRef.current?.contains(target)) return;
      const editors = documentEditors();
      if (!editors.length) return;
      event.clipboardData?.setData('text/plain', editors.map((item) => item.getText()).join('\n\n'));
      event.clipboardData?.setData('text/html', editors.map((item) => item.getHTML()).join('<hr>'));
      event.preventDefault();
      if (event.type === 'cut') {
        allPagesSelected.current = false;
        for (const instance of editors) instance.commands.clearContent(true);
      }
    };
    window.addEventListener('yuga:doc-select-all', onSelectAll);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', reset, true);
    document.addEventListener('copy', onClipboard, true);
    document.addEventListener('cut', onClipboard, true);
    return () => {
      window.removeEventListener('yuga:doc-select-all', onSelectAll);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', reset, true);
      document.removeEventListener('copy', onClipboard, true);
      document.removeEventListener('cut', onClipboard, true);
    };
  }, [selectAllPages, documentEditors]);

  const rebalancing = useRef(false);
  const pendingFocus = useRef<{ page: number; pos: number } | null>(null);
  const paginateRef = useRef<(() => void) | null>(null);

  const registerEditor = useCallback((index: number, editor: Editor | null) => {
    if (editor) editorsRef.current.set(index, editor);
    else editorsRef.current.delete(index);
    if (editor) setActiveEditor((current) => current ?? editor);
  }, []);

  /* After structural changes remount the sheets, then pick the active editor. */
  useEffect(() => {
    const next =
      editorsRef.current.get(activeIndex) ??
      [...editorsRef.current.values()][0] ??
      null;
    setActiveEditor(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages.length]);

  useEffect(() => {
    const index = Math.min(activeIndex, pages.length - 1);
    if (index !== activeIndex) setActiveIndex(index);
  }, [pages.length, activeIndex]);

  useEffect(() => {
    setPageEditor(activeEditor);
    return () => setPageEditor(null);
  }, [activeEditor]);

  const updatePage = (index: number, page: JSONContent) => {
    if (rebalancing.current || !pages[index]) return;
    onPagesChange(pages.map((item, i) => (i === index ? page : item)));
  };

  /*
   * Automatic pagination: the top-level blocks of each page are measured and
   * whole blocks move forward into the next sheet when they no longer fit,
   * or back when a page has room again. One structural change per pass, so
   * the DOM can settle before the next measurement.
   */
  const paginate = () => {
    if (rebalancing.current) return;
    const list = pagesRef.current;
    if (!list.length) return;
    const { height, padY } = pageMetrics(pageSetup);

    for (let i = 0; i < list.length; i += 1) {
      const source = editorsRef.current.get(i);
      if (!source) continue;
      const avail = usableHeight(source, height, padY);
      if (!avail) continue;
      const dom = source.view.dom;
      const blocks = [...dom.children] as HTMLElement[];
      if (!blocks.length) continue;
      const domTop = dom.getBoundingClientRect().top;
      let split = -1;
      for (let b = 0; b < blocks.length; b += 1) {
        if (blocks[b].getBoundingClientRect().bottom - domTop > avail - 4) {
          split = b;
          break;
        }
      }
      if (split === -1) continue;
      const splitEl = blocks[split];
      if (splitEl && splitEl.getBoundingClientRect().top - domTop < avail - 4) {
        rebalancing.current = true;
        const didSplit = splitParagraphAtLine(source, splitEl, split, avail);
        rebalancing.current = false;
        if (didSplit) split += 1;
      }
      if (split <= 0) continue;

      const pageJson = source.getJSON();
      const content = pageJson.content ?? [];
      if (split >= content.length) continue;
      const moved = content.slice(split);
      if (!moved.length) continue;

      /* Only move complete blocks past the split; remember the caret if it travels. */
      const selection = source.state.selection;
      let splitPos = 0;
      for (let b = 0; b < split; b += 1) splitPos += source.state.doc.child(b).nodeSize;
      const caretInside = selection.from >= splitPos ? selection.from - splitPos : null;

      rebalancing.current = true;
      source.view.dispatch(
        source.state.tr
          .delete(splitPos, source.state.doc.content.size)
          .setMeta('addToHistory', false),
      );
      const trimmed = source.getJSON();
      rebalancing.current = false;

      const next = [...list];
      next[i] = trimmed;
      const target = editorsRef.current.get(i + 1);
      if (target) {
        rebalancing.current = true;
        const insertAt = target.state.doc.content.size;
        const tr = target.state.tr;
        let pos = insertAt;
        for (const json of moved) {
          const node = target.state.schema.nodeFromJSON(json);
          tr.insert(pos, node);
          pos += node.nodeSize;
        }
        tr.setMeta('addToHistory', false);
        tr.setSelection(
          TextSelection.near(tr.doc.resolve(Math.min(target.state.selection.from, insertAt))),
        );
        target.view.dispatch(tr);
        rebalancing.current = false;
        next[i + 1] = target.getJSON();
        if (caretInside !== null) {
          target.chain().focus().setTextSelection(insertAt + caretInside).run();
          setActiveIndex(i + 1);
        }
      } else {
        next.push({ type: 'doc', content: moved });
        if (caretInside !== null) {
          pendingFocus.current = { page: i + 1, pos: caretInside };
        }
      }
      onPagesChange(next);
      return;
    }

    /* Pull the next page's first block back while it fits. */
    for (let i = 0; i < list.length - 1; i += 1) {
      const current = editorsRef.current.get(i);
      const following = editorsRef.current.get(i + 1);
      if (!current || !following) continue;
      const avail = usableHeight(current, height, padY);
      if (!avail) continue;
      const curDom = current.view.dom;
      const curBlocks = [...curDom.children] as HTMLElement[];
      const bottom = curBlocks.length
        ? curBlocks[curBlocks.length - 1].getBoundingClientRect().bottom -
          curDom.getBoundingClientRect().top
        : 0;
      if (!following.state.doc.childCount) continue;
      const first = following.state.doc.child(0);
      if (isEmptyPage({ type: 'doc', content: [first.toJSON()] })) continue;
      const firstEl = following.view.dom.children[0] as HTMLElement | undefined;
      if (!firstEl) continue;
      if (bottom + firstEl.getBoundingClientRect().height + 14 > avail) continue;

      rebalancing.current = true;
      const deleteTr = following.state.tr.delete(0, first.nodeSize);
      if (following.state.doc.childCount === 1) {
        deleteTr.insert(0, following.state.schema.nodes.paragraph.create());
      }
      deleteTr.setMeta('addToHistory', false);
      deleteTr.setSelection(
        TextSelection.near(deleteTr.doc.resolve(Math.min(following.state.selection.from, deleteTr.doc.content.size))),
      );
      following.view.dispatch(deleteTr);

      const insertAt = current.state.doc.content.size;
      const insertTr = current.state.tr.insert(insertAt, first).setMeta('addToHistory', false);
      insertTr.setSelection(
        TextSelection.near(insertTr.doc.resolve(Math.min(current.state.selection.from, insertAt))),
      );
      current.view.dispatch(insertTr);
      rebalancing.current = false;

      const next = [...list];
      next[i] = current.getJSON();
      const shifted = following.getJSON();
      next[i + 1] = shifted;
      if (
        i + 1 === next.length - 1 &&
        next.length > 1 &&
        isEmptyPage(shifted) &&
        !following.isFocused
      ) {
        next.pop();
      }
      onPagesChange(next);
      return;
    }
  };
  paginateRef.current = paginate;

  useEffect(() => {
    const timer = window.setTimeout(() => paginateRef.current?.(), 140);
    return () => window.clearTimeout(timer);
  }, [pages, pageSetup]);

  useEffect(() => {
    const pending = pendingFocus.current;
    if (!pending) return;
    const next = editorsRef.current.get(pending.page);
    if (!next) return;
    pendingFocus.current = null;
    setActiveIndex(pending.page);
    next.commands.focus();
    next.commands.setTextSelection(Math.min(pending.pos, next.state.doc.content.size));
  }, [pages.length]);

  /* The Canvas rail closes its menu on outside clicks; the text rail does too. */
  useEffect(() => {
    if (!insertOpen) return;
    const close = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest('.format-bar') ||
        target?.closest('.doc-insert-flyout') ||
        target?.closest('.scrim')
      )
        return;
      setInsertOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setInsertOpen(false);
    };
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [insertOpen]);

  const editor = activeEditor;

  useEditorTick(editor);

  /* Canvas elements land inside an embedded canvas area, positioned like in
     the Canvas app; only text images still flow with the paragraph. */
  const insertCanvasElement = (
    kind: CanvasBlockKind,
    image?: { src: string; width: number; height: number },
  ) => {
    if (!editor) return;
    const p = paletteById(paletteId);
    const { element, height } = createCanvasBlockElement(kind, p, image);
    /* Insert after the current block: clicking the toolbar may leave a canvas
       area node-selected, and plain insertContent would replace it. */
    editor
      .chain()
      .focus()
      .insertContentAt(editor.state.selection.to, {
        type: 'canvasBlock',
        attrs: { elements: [element], height },
      })
      .run();
  };

  /* Picked glyphs become real Symbol/Emoji widgets, matching the Canvas app
     instead of leaving an `icon:` marker as editable text. */
  const insertGlyphElement = (glyph: string) => {
    if (!editor) return;
    const p = paletteById(paletteId);
    const { element, height } = createCanvasBlockElement('symbol', p);
    if (element.type === 'widget') element.glyph = glyph;
    editor
      .chain()
      .focus()
      .insertContentAt(editor.state.selection.to, {
        type: 'canvasBlock',
        attrs: { elements: [element], height },
      })
      .run();
  };

  const insertCanvasImage = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result);
      const probe = new window.Image();
      probe.onload = () =>
        insertCanvasElement('image', {
          src,
          width: probe.naturalWidth,
          height: probe.naturalHeight,
        });
      probe.onerror = () => insertCanvasElement('image', { src, width: 0, height: 0 });
      probe.src = src;
    };
    reader.readAsDataURL(file);
  };

  const activeBlock = !editor
    ? 'p'
    : editor.isActive('heading', { level: 1 })
      ? 'h1'
      : editor.isActive('heading', { level: 2 })
        ? 'h2'
        : editor.isActive('heading', { level: 3 })
          ? 'h3'
          : editor.isActive('blockquote')
            ? 'quote'
            : editor.isActive('codeBlock')
              ? 'code'
              : 'p';

  const textStyle = editor ? editor.getAttributes('textStyle') : {};
  /* Without a size mark the text keeps the page's base size, so the control
     shows that size instead of an empty "Größe" placeholder. */
  const rawSize = String(textStyle.fontSize ?? DEFAULT_TEXT_SIZE);
  const sizeValue = /^\d+(\.\d+)?$/.test(rawSize) ? `${rawSize}px` : rawSize;
  const sizeOptions = useMemo(() => {
    const list = FONT_SIZES.map((size) => `${size}px`);
    return list.includes(sizeValue) ? list : [sizeValue, ...list];
  }, [sizeValue]);
  /* Unmarked text renders in the document's default face, so the control
     always names the face that is actually in effect. */
  const currentFont = normalizeFont(String(textStyle.fontFamily ?? defaultFont).replace(/"/g, ''));
  const lineHeight = editor
    ? (editor.getAttributes('paragraph').lineHeight ??
      editor.getAttributes('heading').lineHeight ??
      '1.15')
    : '1.15';

  return (
    <>
      <div className={`doc-body dock-${dock}`} ref={bodyRef}>
        <div
          className={`format-bar pen-look dock-${dock}${vertical ? ' is-vertical' : ''}${
            dragAt ? ' is-dragging' : ''
          }`}
          style={dragStyle}
          {...formatBarDrag}
        >
          <button
            className="fb-grip"
            data-no-drag-scroll
            title={tr('Leiste verschieben')}
            aria-label={tr('Leiste verschieben')}
            onPointerDown={gripDown}
            onPointerMove={gripMove}
            onPointerUp={gripUp}
            onPointerCancel={gripUp}
          >
            <GripVertical />
          </button>
          <button
            className="fb-btn"
            title={tr('Rückgängig (⌘Z)')}
            onClick={() => {
              if (pagePast.length) useDocStore.getState().undo();
              else editor?.chain().focus().undo().run();
            }}
            disabled={!editor && !pagePast.length}
          >
            <Undo2 />
          </button>
          <button
            className="fb-btn"
            title={tr('Wiederholen (⇧⌘Z)')}
            onClick={() => {
              if (pageFuture.length) useDocStore.getState().redo();
              else editor?.chain().focus().redo().run();
            }}
            disabled={!editor && !pageFuture.length}
          >
            <Redo2 />
          </button>
          <button
            className={`fb-btn ${insertOpen ? 'on' : ''}`}
            title={tr('Einfügen')}
            onClick={() => setInsertOpen((open) => !open)}
            disabled={!editor}
          >
            <Plus />
          </button>
          <span className="sep-v" />
          <select
            className="fb-select"
            title={tr('Formatvorlage')}
            value={BLOCK_STYLES.includes(activeBlock) ? activeBlock : 'p'}
            disabled={!editor}
            onChange={(e) => {
              if (!editor) return;
              const v = e.target.value;
              const chain = editor.chain().focus();
              if (v === 'p') chain.setParagraph().run();
              else if (v === 'h1') chain.toggleHeading({ level: 1 }).run();
              else if (v === 'h2') chain.toggleHeading({ level: 2 }).run();
              else if (v === 'h3') chain.toggleHeading({ level: 3 }).run();
            }}
          >
            <option value="p">T</option>
            <option value="h1">H1</option>
            <option value="h2">H2</option>
            <option value="h3">H3</option>
          </select>
          <span className="sep-v" />
          <FontMenu
            value={currentFont}
            align={dock === 'right' ? 'right' : 'left'}
            trigger={() => (
              <button
                className="fb-font-btn"
                title={`${tr('Schrift')}: ${currentFont}`}
                disabled={!editor}
              >
                {currentFont}
              </button>
            )}
            onPick={(family) =>
              editor?.chain().focus().setFontFamily(fontFamilyValue(family)).run()
            }
          />
          <select
            className="fb-select"
            style={{ width: 46 }}
            title={tr('Größe')}
            value={sizeValue}
            disabled={!editor}
            onChange={(e) => {
              if (!editor) return;
              if (!e.target.value) {
                editor
                  .chain()
                  .focus()
                  .setMark('textStyle', { fontSize: null })
                  .removeEmptyTextStyle()
                  .run();
              } else {
                editor.chain().focus().setMark('textStyle', { fontSize: e.target.value }).run();
              }
            }}
          >
            {sizeOptions.map((value) => (
              <option key={value} value={value}>
                {Number.parseFloat(value)}
              </option>
            ))}
            <option value="">{tr('Standard')}</option>
          </select>
          <span className="sep-v" />
          <button
            className={`fb-btn ${editor?.isActive('bold') ? 'on' : ''}`}
            onClick={() => editor?.chain().focus().toggleBold().run()}
            title={tr('Fett')}
            disabled={!editor}
          >
            <Bold />
          </button>
          <button
            className={`fb-btn ${editor?.isActive('italic') ? 'on' : ''}`}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
            title={tr('Kursiv')}
            disabled={!editor}
          >
            <Italic />
          </button>
          <button
            className={`fb-btn ${editor?.isActive('underline') ? 'on' : ''}`}
            onClick={() => editor?.chain().focus().toggleUnderline().run()}
            title={tr('Unterstrichen')}
            disabled={!editor}
          >
            <UnderlineIcon />
          </button>
          <button
            className={`fb-btn ${editor?.isActive('strike') ? 'on' : ''}`}
            onClick={() => editor?.chain().focus().toggleStrike().run()}
            title={tr('Durchgestrichen')}
            disabled={!editor}
          >
            <Strikethrough />
          </button>
          <Pop
            align={dock === 'right' ? 'right' : 'left'}
            trigger={() => (
              <button className="fb-color" title={tr('Textfarbe')} disabled={!editor}>
                <Palette size={14} />
                <span className="bar" style={{ background: textStyle.color ?? 'var(--accent)' }} />
              </button>
            )}
          >
            {(close) => (
              <>
                <ColorPanel
                  value={textStyle.color ?? '#111111'}
                  showVariables={false}
                  onChange={(color) => editor?.chain().focus().setColor(color).run()}
                />
                <button
                  className="menu-item"
                  onClick={() => {
                    editor?.chain().focus().unsetColor().run();
                    close();
                  }}
                >
                  {tr('Farbe entfernen')}
                </button>
              </>
            )}
          </Pop>
          <Pop
            align={dock === 'right' ? 'right' : 'left'}
            trigger={() => (
              <button className="fb-color" title={tr('Markieren')} style={{ fontSize: 11 }} disabled={!editor}>
                <span
                  style={{
                    width: 13,
                    height: 13,
                    borderRadius: 3,
                    background: editor?.getAttributes('highlight').color ?? '#FFE58A',
                  }}
                />
              </button>
            )}
          >
            {(close) => (
              <>
                <ColorPanel
                  value={editor?.getAttributes('highlight').color ?? '#FFE58A'}
                  showVariables={false}
                  onChange={(color) => editor?.chain().focus().toggleHighlight({ color }).run()}
                />
                <button
                  className="menu-item"
                  onClick={() => {
                    editor?.chain().focus().unsetHighlight().run();
                    close();
                  }}
                >
                  {tr('Markierung entfernen')}
                </button>
              </>
            )}
          </Pop>
          <span className="sep-v" />
          <Pop
            align={dock === 'right' ? 'right' : 'left'}
            trigger={() => (
              <button className="fb-btn" title={tr('Ausrichtung')} disabled={!editor}>
                {editor?.isActive({ textAlign: 'center' }) ? (
                  <AlignCenter />
                ) : editor?.isActive({ textAlign: 'right' }) ? (
                  <AlignRight />
                ) : editor?.isActive({ textAlign: 'justify' }) ? (
                  <AlignJustify />
                ) : (
                  <AlignLeft />
                )}
              </button>
            )}
          >
            {(close) => (
              <>
                {ALIGNMENTS.map(([value, label, Icon]) => (
                  <button
                    key={value}
                    className="menu-item"
                    onClick={() => {
                      editor?.chain().focus().setTextAlign(value).run();
                      close();
                    }}
                  >
                    <Icon size={13} /> {tr(label)}
                  </button>
                ))}
              </>
            )}
          </Pop>
          <select
            className="fb-select"
            style={{ width: 40 }}
            title={tr('Zeilenabstand')}
            value={lineHeight}
            disabled={!editor}
            onChange={(e) => editor && applyLineHeight(editor, e.target.value)}
          >
            <option value="1.15">1,15</option>
            <option value="1.3">1,3</option>
            <option value="1.45">1,45</option>
            <option value="1.7">1,7</option>
            <option value="2">2,0</option>
            <option value="2.4">2,4</option>
          </select>
          <span className="sep-v" />
          <Pop
            align={dock === 'right' ? 'right' : 'left'}
            trigger={() => (
              <button className="fb-btn" title={tr('Listen')} disabled={!editor}>
                {editor?.isActive('taskList') ? (
                  <ListChecks />
                ) : editor?.isActive('orderedList') ? (
                  <ListOrdered />
                ) : (
                  <List />
                )}
              </button>
            )}
          >
            {(close) => (
              <>
                {LISTS.map(([name, label, Icon]) => (
                  <button
                    key={name}
                    className={`menu-item ${editor?.isActive(name) ? 'active' : ''}`}
                    onClick={() => {
                      const chain = editor?.chain().focus();
                      if (chain) {
                        if (name === 'bulletList') chain.toggleBulletList().run();
                        else if (name === 'orderedList') chain.toggleOrderedList().run();
                        else chain.toggleTaskList().run();
                      }
                      close();
                    }}
                  >
                    <Icon size={13} /> {tr(label)}
                  </button>
                ))}
              </>
            )}
          </Pop>
        </div>

        <div className="page-scroll sheets">
          {pages.map((content, index) => (
            <div
              key={index}
              ref={(node) => {
                sheetRefs.current[index] = node;
              }}
              className="page-sheet"
            >
              <PageSheet
                index={index}
                content={content}
                pageSetup={pageSetup}
                transform={pageTransforms?.[index]}
                onPageAction={onPageAction}
                paletteId={paletteId}
                defaultFont={defaultFont}
                registerEditor={registerEditor}
                onUpdate={updatePage}
                onFocus={(i, instance) => {
                  setActiveIndex(i);
                  setActiveEditor(instance);
                }}
              />
            </div>
          ))}
          <button
                          className="page-add"
              onClick={() => {
                if (onPageAction) {
                  pendingFocus.current = { page: pages.length, pos: 1 };
                  onPageAction(pages.length, 'add');
                  return;
                }
                const next = [...pages, { type: 'doc', content: [{ type: 'paragraph' }] }];
                pendingFocus.current = { page: next.length - 1, pos: 1 };
                onPagesChange(next);
              }}
            title={tr('Seite anhängen')}
          >
            <Plus /> {tr('Seite hinzufügen')}
          </button>
        </div>
        {symbolOpen && (
          <GlyphPicker
            icons
            value=""
            title={tr('Symbol & Emoji')}
            onPick={(glyph) => {
              insertGlyphElement(glyph);
              setSymbolOpen(false);
            }}
            onClose={() => setSymbolOpen(false)}
          />
        )}
        {insertOpen && (
          <InsertMenu
            className="doc-insert-flyout"
            hide={['symbol']}
            hideBasic={['note']}
            onClose={() => setInsertOpen(false)}
            basicExtra={
              <>
                <button
                  onClick={() => {
                    editor?.chain().focus().setHorizontalRule().run();
                    setInsertOpen(false);
                  }}
                >
                  <Minus size={13} /> {tr('Trennlinie')}
                </button>
                <button
                  onClick={() => {
                    setInsertOpen(false);
                    setSymbolOpen(true);
                  }}
                >
                  <Sparkles size={13} /> {tr('Symbol & Emoji')}
                </button>
              </>
            }
            onInsert={(kind) => {
              insertCanvasElement(kind);
              setInsertOpen(false);
            }}
            onImage={() => {
              fileInput.current?.click();
              setInsertOpen(false);
            }}
          >
            <div className="insert-group">
              <span className="insert-title mono">{tr('Formen')}</span>
              <div className="insert-grid">
                {TEXT_SHAPES.map(({ kind, label, Icon }) => (
                  <button
                    key={kind}
                    onClick={() => {
                      insertCanvasElement(kind);
                      setInsertOpen(false);
                    }}
                  >
                    <Icon size={13} /> {tr(label)}
                  </button>
                ))}
                <button
                  onClick={() => {
                    insertCanvasElement('line');
                    setInsertOpen(false);
                  }}
                >
                  <Minus size={13} /> {tr('Linie')}
                </button>
              </div>
            </div>
          </InsertMenu>
        )}

        {/* A widget selected in a text page uses the canvas sidebar. */}
        {pageInspect && (
          <Inspector
            pageElement={pageInspect.element}
            onPagePatch={pageInspect.patch}
            onPageArrange={pageInspect.arrange}
            onPageClose={pageInspect.close}
          />
        )}

        <ConfirmDialog
          open={pendingPageDelete !== null}
          title={tr('Seite entfernen')}
          message={tr('Die Seite und ihr Inhalt werden entfernt.')}
          onCancel={() => setPendingPageDelete(null)}
          onConfirm={() => {
            const index = pendingPageDelete;
            setPendingPageDelete(null);
            if (index === null) return;
            const list = pagesRef.current;
            if (list.length <= 1) return;
            if (onPageAction) onPageAction(index, 'delete');
            else onPagesChange(list.filter((_, i) => i !== index));
          }}
        />
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) insertCanvasImage(file);
          e.target.value = '';
        }}
      />
    </>
  );
}

