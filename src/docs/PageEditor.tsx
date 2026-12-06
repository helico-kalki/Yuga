import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { TextSelection } from '@tiptap/pm/state';
import type { JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TextStyle } from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import FontFamily from '@tiptap/extension-font-family';
import TextAlign from '@tiptap/extension-text-align';
import Highlight from '@tiptap/extension-highlight';
import Placeholder from '@tiptap/extension-placeholder';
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
  ChevronDown,
  Circle,
  Code2,
  Columns3,
  Diamond,
  Hexagon,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Palette,
  PenLine,
  Plus,
  Redo2,
  Rows3,
  Square,
  Star,
  Strikethrough,
  Table2,
  Trash2,
  Triangle,
  Type,
  Underline as UnderlineIcon,
  Undo2,
} from 'lucide-react';
import { tr } from '../lib/i18n';
import { FONTS, FONT_SIZES, fontStack } from '../lib/fonts';
import { SWATCHES, paletteById, usePalettes } from '../lib/palettes';
import { Pop } from '../components/Pop';
import { setPageEditor } from './editorBridge';
import { FontSize, LineHeight } from './pageExtensions';
import {
  CanvasBlock,
  createCanvasBlockElement,
  type CanvasBlockKind,
} from './canvasBlock';
import { Inspector } from './Inspector';
import { WidgetIcon } from './elementIcons';
import { WIDGETS, WIDGET_GROUPS } from './widgets';
import type { ShapeKind } from './types';
import { textOfNode } from './model';
import {
  DEFAULT_PAGE_SETUP,
  pageMetrics,
  type PageSetup,
} from './types';

const HIGHLIGHTS = ['#FFE58A', '#C7F0D8', '#CDE2FF', '#FFD6E0', '#EADCFF', '#FFE0C2'];

const TEXT_SHAPES: { kind: ShapeKind; label: string; Icon: typeof Square }[] = [
  { kind: 'rect', label: 'Rechteck', Icon: Square },
  { kind: 'ellipse', label: 'Ellipse', Icon: Circle },
  { kind: 'triangle', label: 'Dreieck', Icon: Triangle },
  { kind: 'diamond', label: 'Raute', Icon: Diamond },
  { kind: 'star', label: 'Stern', Icon: Star },
  { kind: 'ngon', label: 'n-Eck', Icon: Hexagon },
];

const countWords = (text: string) => {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
};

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
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Highlight.configure({ multicolor: true }),
    TableKit.configure({ table: { resizable: false } }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Image.configure({ inline: false }),
    CanvasBlock,
    Placeholder.configure({ placeholder: 'Schreibe los …' }),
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

function PageSheet({
  index,
  content,
  pageSetup,
  paletteId,
  defaultFont,
  docTitle,
  savedLabel,
  totalPages,
  registerEditor,
  onUpdate,
  onFocus,
}: {
  index: number;
  content: JSONContent;
  pageSetup: PageSetup;
  paletteId: string;
  defaultFont: string;
  docTitle: string;
  savedLabel: string;
  totalPages: number;
  registerEditor: (index: number, editor: Editor | null) => void;
  onUpdate: (index: number, page: JSONContent) => void;
  onFocus: (index: number, editor: Editor) => void;
}) {
  const p = paletteById(paletteId);
  usePalettes();
  const metrics = pageMetrics(pageSetup);
  const extensions = useMemo(() => createExtensions(), []);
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

  if (!editor) return null;

  const text = textOfNode(content);

  return (
    <div
      className="page-paper"
      data-page={index + 1}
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
      }}
    >
      <div className="paper-rule" />
      <div className="paper-head">
        <span>Doc · {p.name}</span>
        <span>
          {tr('Seite')} {index + 1} / {totalPages}
        </span>
      </div>
      <EditorContent editor={editor} />
      <div className="page-status">
        <span>
          {docTitle || tr('Dokument')} · {countWords(text)} {tr('Wörter')} · {text.length} {tr('Zeichen (Anzahl)')}
        </span>
        <span>{savedLabel}</span>
      </div>
    </div>
  );
}

export function PageWorkspace({
  pages,
  pageSetup = DEFAULT_PAGE_SETUP,
  paletteId,
  docTitle,
  defaultFont,
  onPagesChange,
  savedLabel,
}: {
  pages: JSONContent[];
  pageSetup?: PageSetup;
  paletteId: string;
  docTitle: string;
  defaultFont: string;
  onPagesChange: (pages: JSONContent[]) => void;
  savedLabel: string;
}) {
  const metrics = pageMetrics(pageSetup);
  const fileInput = useRef<HTMLInputElement>(null);
  const imageTarget = useRef<'text' | 'canvas'>('text');
  const editorsRef = useRef(new Map<number, Editor>());
  const sheetRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [activeEditor, setActiveEditor] = useState<Editor | null>(null);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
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

  const scrollToPage = (index: number) => {
    requestAnimationFrame(() =>
      sheetRefs.current[index]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
    );
  };

  const focusPage = (index: number) => {
    setActiveIndex(index);
    editorsRef.current.get(index)?.commands.focus('end');
    scrollToPage(index);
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

  const totalWords = pages.reduce((sum, page) => sum + countWords(textOfNode(page)), 0);
  const editor = activeEditor;

  useEditorTick(editor);

  const insertImage = (file: File) => {
    if (!editor) return;
    const reader = new FileReader();
    reader.onload = () => {
      editor.chain().focus().setImage({ src: String(reader.result) }).run();
    };
    reader.readAsDataURL(file);
  };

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

  const pickImage = (target: 'text' | 'canvas') => {
    imageTarget.current = target;
    fileInput.current?.click();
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
  const lineHeight = editor
    ? (editor.getAttributes('paragraph').lineHeight ??
      editor.getAttributes('heading').lineHeight ??
      '1.7')
    : '1.7';

  return (
    <>
      <div className="format-bar">
        <button
          className="fb-btn"
          title={tr('Rückgängig (⌘Z)')}
          onClick={() => editor?.chain().focus().undo().run()}
          disabled={!editor}
        >
          <Undo2 />
        </button>
        <button
          className="fb-btn"
          title={tr('Wiederholen (⇧⌘Z)')}
          onClick={() => editor?.chain().focus().redo().run()}
          disabled={!editor}
        >
          <Redo2 />
        </button>
        <span className="sep-v" />
        <select
          className="fb-select"
          style={{ width: 98 }}
          value={activeBlock}
          disabled={!editor}
          onChange={(e) => {
            if (!editor) return;
            const v = e.target.value;
            const chain = editor.chain().focus();
            if (v === 'p') chain.setParagraph().run();
            else if (v === 'h1') chain.toggleHeading({ level: 1 }).run();
            else if (v === 'h2') chain.toggleHeading({ level: 2 }).run();
            else if (v === 'h3') chain.toggleHeading({ level: 3 }).run();
            else if (v === 'quote') chain.toggleBlockquote().run();
            else if (v === 'code') chain.toggleCodeBlock().run();
          }}
        >
          <option value="p">{tr('Text')}</option>
          <option value="h1">{tr('Überschrift 1')}</option>
          <option value="h2">{tr('Überschrift 2')}</option>
          <option value="h3">{tr('Überschrift 3')}</option>
          <option value="quote">{tr('Zitat')}</option>
          <option value="code">{tr('Codeblock')}</option>
        </select>
        <select
          className="fb-select"
          style={{ width: 108 }}
          value={textStyle.fontFamily ?? ''}
          disabled={!editor}
          onChange={(e) => {
            if (!editor) return;
            if (e.target.value)
              editor.chain().focus().setFontFamily(e.target.value).run();
            else editor.chain().focus().unsetFontFamily().run();
          }}
        >
          <option value="">{tr('Schrift')}</option>
          {FONTS.map((f) => (
            <option key={f.family} value={f.family}>
              {f.label}
            </option>
          ))}
        </select>
        <select
          className="fb-select"
          style={{ width: 58 }}
          value={textStyle.fontSize ?? ''}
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
          <option value="">{tr('Größe')}</option>
          {FONT_SIZES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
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
          trigger={() => (
            <button className="fb-color" title={tr('Textfarbe')} disabled={!editor}>
              <Palette size={14} />
              <span className="bar" style={{ background: textStyle.color ?? 'var(--accent)' }} />
            </button>
          )}
        >
          {(close) => (
            <>
              <div className="pop-label">{tr('Textfarbe')}</div>
              <div className="swatch-grid">
                {SWATCHES.map((c) => (
                  <button
                    key={c}
                    className="swatch"
                    style={{ background: c }}
                    onClick={() => {
                      editor?.chain().focus().setColor(c).run();
                      close();
                    }}
                  />
                ))}
              </div>
              <div className="menu-sep" />
              <button
                className="menu-item"
                onClick={() => {
                  editor?.chain().focus().unsetColor().run();
                  close();
                }}
              >
                Farbe entfernen
              </button>
            </>
          )}
        </Pop>

        <Pop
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
              <div className="pop-label">{tr('Markieren')}</div>
              <div className="swatch-grid">
                {HIGHLIGHTS.map((c) => (
                  <button
                    key={c}
                    className="swatch"
                    style={{ background: c }}
                    onClick={() => {
                      editor?.chain().focus().toggleHighlight({ color: c }).run();
                      close();
                    }}
                  />
                ))}
              </div>
              <div className="menu-sep" />
              <button
                className="menu-item"
                onClick={() => {
                  editor?.chain().focus().unsetHighlight().run();
                  close();
                }}
              >
                Markierung entfernen
              </button>
            </>
          )}
        </Pop>

        <span className="sep-v" />
        <button
          className={`fb-btn ${editor?.isActive({ textAlign: 'left' }) ? 'on' : ''}`}
          onClick={() => editor?.chain().focus().setTextAlign('left').run()}
          title={tr('Linksbündig')}
          disabled={!editor}
        >
          <AlignLeft />
        </button>
        <button
          className={`fb-btn ${editor?.isActive({ textAlign: 'center' }) ? 'on' : ''}`}
          onClick={() => editor?.chain().focus().setTextAlign('center').run()}
          title={tr('Zentriert')}
          disabled={!editor}
        >
          <AlignCenter />
        </button>
        <button
          className={`fb-btn ${editor?.isActive({ textAlign: 'right' }) ? 'on' : ''}`}
          onClick={() => editor?.chain().focus().setTextAlign('right').run()}
          title={tr('Rechtsbündig')}
          disabled={!editor}
        >
          <AlignRight />
        </button>
        <button
          className={`fb-btn ${editor?.isActive({ textAlign: 'justify' }) ? 'on' : ''}`}
          onClick={() => editor?.chain().focus().setTextAlign('justify').run()}
          title={tr('Blocksatz')}
          disabled={!editor}
        >
          <AlignJustify />
        </button>
        <select
          className="fb-select"
          style={{ width: 74 }}
          title={tr('Zeilenabstand')}
          value={lineHeight}
          disabled={!editor}
          onChange={(e) => editor && applyLineHeight(editor, e.target.value)}
        >
          <option value="1.2">1,2</option>
          <option value="1.45">1,45</option>
          <option value="1.7">1,7</option>
          <option value="2">2,0</option>
          <option value="2.4">2,4</option>
        </select>
        <span className="sep-v" />
        <button
          className={`fb-btn ${editor?.isActive('bulletList') ? 'on' : ''}`}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
          title={tr('Aufzählung')}
          disabled={!editor}
        >
          <List />
        </button>
        <button
          className={`fb-btn ${editor?.isActive('orderedList') ? 'on' : ''}`}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          title={tr('Nummerierte Liste')}
          disabled={!editor}
        >
          <ListOrdered />
        </button>
        <button
          className={`fb-btn ${editor?.isActive('taskList') ? 'on' : ''}`}
          onClick={() => editor?.chain().focus().toggleTaskList().run()}
          title={tr('Aufgabenliste')}
          disabled={!editor}
        >
          <ListChecks />
        </button>
        <button
          className={`fb-btn ${editor?.isActive('code') ? 'on' : ''}`}
          onClick={() => editor?.chain().focus().toggleCode().run()}
          title={tr('Inline-Code')}
          disabled={!editor}
        >
          <Code2 />
        </button>

        <Pop
          align="right"
          className="insert-pop"
          trigger={() => (
            <button className="fb-btn wide" title={tr('Einfügen')} disabled={!editor}>
              <Plus />
              <ChevronDown style={{ width: 9, marginLeft: -4 }} />
            </button>
          )}
        >
          {(close) => (
            <>
              <div className="insert-group">
                <span className="insert-title mono">{tr('Grundformen')}</span>
                <div className="insert-grid">
                  <button
                    onClick={() => {
                      insertCanvasElement('note');
                      close();
                    }}
                  >
                    <Type size={13} /> {tr('Notiz')}
                  </button>
                  <button
                    onClick={() => {
                      insertCanvasElement('table');
                      close();
                    }}
                  >
                    <Table2 size={13} /> {tr('Tabelle')}
                  </button>
                  <button
                    onClick={() => {
                      insertCanvasElement('code');
                      close();
                    }}
                  >
                    <Code2 size={13} /> {tr('Codeblock')}
                  </button>
                  <button
                    onClick={() => {
                      pickImage('canvas');
                      close();
                    }}
                  >
                    <ImagePlus size={13} /> {tr('Bild / GIF')}
                  </button>
                  {WIDGETS.filter((item) => item.group === 'Inhalt').map((item) => (
                    <button
                      key={item.kind}
                      onClick={() => {
                        insertCanvasElement(item.kind);
                        close();
                      }}
                    >
                      <span className="insert-glyph">
                        <WidgetIcon kind={item.kind} size={14} />
                      </span>
                      {tr(item.label)}
                    </button>
                  ))}
                </div>
              </div>
              {WIDGET_GROUPS.map((group) => {
                const items = WIDGETS.filter((item) => item.group === group);
                if (!items.length) return null;
                return (
                  <div className="insert-group" key={group}>
                    <span className="insert-title mono">{tr(group)}</span>
                    <div className="insert-grid">
                      {items.map((item) => (
                        <button
                          key={item.kind}
                          onClick={() => {
                            insertCanvasElement(item.kind);
                            close();
                          }}
                        >
                          <span className="insert-glyph">
                            <WidgetIcon kind={item.kind} size={14} />
                          </span>
                          {tr(item.label)}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
              <div className="insert-group">
                <span className="insert-title mono">{tr('Formen')}</span>
                <div className="insert-grid">
                  {TEXT_SHAPES.map(({ kind, label, Icon }) => (
                    <button
                      key={kind}
                      onClick={() => {
                        insertCanvasElement(kind);
                        close();
                      }}
                    >
                      <Icon size={13} /> {tr(label)}
                    </button>
                  ))}
                  <button
                    onClick={() => {
                      insertCanvasElement('line');
                      close();
                    }}
                  >
                    <Minus size={13} /> {tr('Linie')}
                  </button>
                </div>
              </div>
              <div className="insert-group">
                <span className="insert-title mono">{tr('Text')}</span>
                <div className="insert-grid">
                  <button
                    onClick={() => {
                      editor
                        ?.chain()
                        .focus()
                        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                        .run();
                      close();
                    }}
                  >
                    <Table2 size={13} /> {tr('Text-Tabelle')}
                  </button>
                  <button
                    onClick={() => {
                      editor?.chain().focus().addRowAfter().run();
                      close();
                    }}
                  >
                    <Rows3 size={13} /> {tr('Zeile darunter')}
                  </button>
                  <button
                    onClick={() => {
                      editor?.chain().focus().addColumnAfter().run();
                      close();
                    }}
                  >
                    <Columns3 size={13} /> {tr('Spalte rechts')}
                  </button>
                  <button
                    onClick={() => {
                      editor?.chain().focus().deleteTable().run();
                      close();
                    }}
                  >
                    <Trash2 size={13} /> {tr('Tabelle löschen')}
                  </button>
                  <button
                    onClick={() => {
                      editor
                        ?.chain()
                        .focus()
                        .insertContent({ type: 'canvasBlock', attrs: { height: 320 } })
                        .run();
                      close();
                    }}
                  >
                    <PenLine size={13} /> {tr('Canvas-Fläche')}
                  </button>
                  <button
                    onClick={() => {
                      pickImage('text');
                      close();
                    }}
                  >
                    <ImagePlus size={13} /> {tr('Text-Bild')}
                  </button>
                  <button
                    onClick={() => {
                      editor?.chain().focus().setHorizontalRule().run();
                      close();
                    }}
                  >
                    <Minus size={13} /> {tr('Trennlinie')}
                  </button>
                  <button
                    onClick={() => {
                      editor?.chain().focus().selectAll().run();
                      close();
                    }}
                  >
                    {tr('Alles auswählen')}
                  </button>
                </div>
              </div>
            </>
          )}
        </Pop>

        <Pop
          align="right"
          trigger={() => (
            <button className={`fb-btn ${editor?.isActive('link') ? 'on' : ''}`} title="Link" disabled={!editor}>
              <Link2 />
            </button>
          )}
        >
          {(close) => (editor ? <LinkForm editor={editor} close={close} /> : null)}
        </Pop>
      </div>

      <div className="doc-body">
        <nav className="page-rail" aria-label={tr('Seiten')}>
          <div className="page-rail-head mono">{tr('Seiten')}</div>
          <div className="page-rail-list">
            {pages.map((page, index) => (
              <button
                key={index}
                className={`page-chip ${index === activeIndex ? 'on' : ''}`}
                onClick={() => focusPage(index)}
                title={`${tr('Seite')} ${index + 1}`}
              >
                <span className="page-chip-num">{index + 1}</span>
                <span className="page-chip-words mono">
                  {countWords(textOfNode(page))} W.
                </span>
              </button>
            ))}
          </div>
          <div className="page-rail-meta mono">
            {metrics.label}
            <br />
            {pages.length} {pages.length === 1 ? tr('Seite') : tr('Seiten')} · {totalWords} {tr('Wörter')}
          </div>
        </nav>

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
                paletteId={paletteId}
                defaultFont={defaultFont}
                docTitle={docTitle}
                savedLabel={savedLabel}
                totalPages={pages.length}
                registerEditor={registerEditor}
                onUpdate={updatePage}
                onFocus={(i, instance) => {
                  setActiveIndex(i);
                  setActiveEditor(instance);
                }}
              />
            </div>
          ))}
        </div>
        <Inspector />
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            if (imageTarget.current === 'canvas') insertCanvasImage(file);
            else insertImage(file);
          }
          imageTarget.current = 'text';
          e.target.value = '';
        }}
      />
    </>
  );
}

function LinkForm({ editor, close }: { editor: Editor; close: () => void }) {
  const existing = String(editor.getAttributes('link').href ?? '');
  const [url, setUrl] = useState(existing);
  return (
    <div style={{ padding: 5, width: 260 }}>
      <div className="pop-label">Link</div>
      <input
        className="field"
        autoFocus
        placeholder="https://…"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            if (url.trim())
              editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run();
            close();
          }
        }}
      />
      <div className="row" style={{ marginTop: 7 }}>
        <button
          className="btn sm primary"
          style={{ flex: 1 }}
          onClick={() => {
            if (url.trim())
              editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run();
            close();
          }}
        >
          Setzen
        </button>
        <button
          className="btn sm"
          onClick={() => {
            editor.chain().focus().unsetLink().run();
            close();
          }}
        >
          Entfernen
        </button>
      </div>
    </div>
  );
}
