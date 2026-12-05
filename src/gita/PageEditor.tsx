import { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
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
  Code2,
  Columns3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Palette,
  Plus,
  Redo2,
  Rows3,
  Strikethrough,
  Table2,
  TerminalSquare,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
} from 'lucide-react';
import { FONTS, FONT_SIZES, fontStack } from '../lib/fonts';
import { SWATCHES, paletteById } from '../lib/palettes';
import { Pop } from '../components/Pop';
import { setPageEditor } from './editorBridge';
import { FontSize, LineHeight } from './pageExtensions';
import { Inspector } from './Inspector';
import { useGita } from './store';

const HIGHLIGHTS = ['#FFE58A', '#C7F0D8', '#CDE2FF', '#FFD6E0', '#EADCFF', '#FFE0C2'];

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

export function PageWorkspace({
  page,
  paletteId,
  docTitle,
  defaultFont,
  onPageChange,
  savedLabel,
}: {
  page: JSONContent;
  paletteId: string;
  docTitle: string;
  defaultFont: string;
  onPageChange: (page: JSONContent) => void;
  savedLabel: string;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const p = paletteById(paletteId);
  const [wordCount, setWordCount] = useState(0);

  const editor = useEditor({
    extensions: [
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
      Placeholder.configure({ placeholder: 'Schreibe los …' }),
    ],
    content: page,
    autofocus: false,
    editorProps: {
      attributes: { class: 'tiptap', spellcheck: 'false' },
    },
    onUpdate: ({ editor }) => {
      onPageChange(editor.getJSON());
      setWordCount(editor.getText().trim().split(/\s+/).filter(Boolean).length);
    },
  });

  useEditorTick(editor);

  useEffect(() => {
    if (!editor) return;
    setPageEditor(editor);
    setWordCount(editor.getText().trim().split(/\s+/).filter(Boolean).length);
    return () => setPageEditor(null);
  }, [editor]);

  if (!editor) return <div className="gita-body" />;

  const insertImage = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      editor.chain().focus().setImage({ src: String(reader.result) }).run();
    };
    reader.readAsDataURL(file);
  };

  const activeBlock = editor.isActive('heading', { level: 1 })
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

  const textStyle = editor.getAttributes('textStyle');
  const lineHeight =
    editor.getAttributes('paragraph').lineHeight ??
    editor.getAttributes('heading').lineHeight ??
    '1.7';

  return (
    <>
      <div className="format-bar">
        <button className="fb-btn" title="Rückgängig (⌘Z)" onClick={() => editor.chain().focus().undo().run()}>
          <Undo2 />
        </button>
        <button className="fb-btn" title="Wiederholen (⇧⌘Z)" onClick={() => editor.chain().focus().redo().run()}>
          <Redo2 />
        </button>
        <span className="sep-v" />
        <select
          className="fb-select"
          style={{ width: 98 }}
          value={activeBlock}
          onChange={(e) => {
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
          <option value="p">Text</option>
          <option value="h1">Überschrift 1</option>
          <option value="h2">Überschrift 2</option>
          <option value="h3">Überschrift 3</option>
          <option value="quote">Zitat</option>
          <option value="code">Codeblock</option>
        </select>
        <select
          className="fb-select"
          style={{ width: 108 }}
          value={textStyle.fontFamily ?? ''}
          onChange={(e) =>
            e.target.value
              ? editor.chain().focus().setFontFamily(e.target.value).run()
              : editor.chain().focus().unsetFontFamily().run()
          }
        >
          <option value="">Schrift</option>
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
          onChange={(e) => {
            if (!e.target.value) {
              editor.chain().focus().setMark('textStyle', { fontSize: null }).removeEmptyTextStyle().run();
            } else {
              editor.chain().focus().setMark('textStyle', { fontSize: e.target.value }).run();
            }
          }}
        >
          <option value="">Größe</option>
          {FONT_SIZES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <span className="sep-v" />
        <button
          className={`fb-btn ${editor.isActive('bold') ? 'on' : ''}`}
          onClick={() => editor.chain().focus().toggleBold().run()}
          title="Fett"
        >
          <Bold />
        </button>
        <button
          className={`fb-btn ${editor.isActive('italic') ? 'on' : ''}`}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          title="Kursiv"
        >
          <Italic />
        </button>
        <button
          className={`fb-btn ${editor.isActive('underline') ? 'on' : ''}`}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          title="Unterstrichen"
        >
          <UnderlineIcon />
        </button>
        <button
          className={`fb-btn ${editor.isActive('strike') ? 'on' : ''}`}
          onClick={() => editor.chain().focus().toggleStrike().run()}
          title="Durchgestrichen"
        >
          <Strikethrough />
        </button>

        <Pop
          trigger={() => (
            <button className="fb-color" title="Textfarbe">
              <Palette size={14} />
              <span
                className="bar"
                style={{ background: textStyle.color ?? 'var(--accent)' }}
              />
            </button>
          )}
        >
          {(close) => (
            <>
              <div className="pop-label">Textfarbe</div>
              <div className="swatch-grid">
                {SWATCHES.map((c) => (
                  <button
                    key={c}
                    className="swatch"
                    style={{ background: c }}
                    onClick={() => {
                      editor.chain().focus().setColor(c).run();
                      close();
                    }}
                  />
                ))}
              </div>
              <div className="menu-sep" />
              <button
                className="menu-item"
                onClick={() => {
                  editor.chain().focus().unsetColor().run();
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
            <button className="fb-color" title="Markieren" style={{ fontSize: 11 }}>
              <span
                style={{
                  width: 13,
                  height: 13,
                  borderRadius: 3,
                  background: editor.getAttributes('highlight').color ?? '#FFE58A',
                }}
              />
            </button>
          )}
        >
          {(close) => (
            <>
              <div className="pop-label">Markieren</div>
              <div className="swatch-grid">
                {HIGHLIGHTS.map((c) => (
                  <button
                    key={c}
                    className="swatch"
                    style={{ background: c }}
                    onClick={() => {
                      editor.chain().focus().toggleHighlight({ color: c }).run();
                      close();
                    }}
                  />
                ))}
              </div>
              <div className="menu-sep" />
              <button
                className="menu-item"
                onClick={() => {
                  editor.chain().focus().unsetHighlight().run();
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
          className={`fb-btn ${editor.isActive({ textAlign: 'left' }) ? 'on' : ''}`}
          onClick={() => editor.chain().focus().setTextAlign('left').run()}
          title="Linksbündig"
        >
          <AlignLeft />
        </button>
        <button
          className={`fb-btn ${editor.isActive({ textAlign: 'center' }) ? 'on' : ''}`}
          onClick={() => editor.chain().focus().setTextAlign('center').run()}
          title="Zentriert"
        >
          <AlignCenter />
        </button>
        <button
          className={`fb-btn ${editor.isActive({ textAlign: 'right' }) ? 'on' : ''}`}
          onClick={() => editor.chain().focus().setTextAlign('right').run()}
          title="Rechtsbündig"
        >
          <AlignRight />
        </button>
        <button
          className={`fb-btn ${editor.isActive({ textAlign: 'justify' }) ? 'on' : ''}`}
          onClick={() => editor.chain().focus().setTextAlign('justify').run()}
          title="Blocksatz"
        >
          <AlignJustify />
        </button>
        <select
          className="fb-select"
          style={{ width: 74 }}
          title="Zeilenabstand"
          value={lineHeight}
          onChange={(e) => applyLineHeight(editor, e.target.value)}
        >
          <option value="1.2">1,2</option>
          <option value="1.45">1,45</option>
          <option value="1.7">1,7</option>
          <option value="2">2,0</option>
          <option value="2.4">2,4</option>
        </select>
        <span className="sep-v" />
        <button
          className={`fb-btn ${editor.isActive('bulletList') ? 'on' : ''}`}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          title="Aufzählung"
        >
          <List />
        </button>
        <button
          className={`fb-btn ${editor.isActive('orderedList') ? 'on' : ''}`}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          title="Nummerierte Liste"
        >
          <ListOrdered />
        </button>
        <button
          className={`fb-btn ${editor.isActive('taskList') ? 'on' : ''}`}
          onClick={() => editor.chain().focus().toggleTaskList().run()}
          title="Aufgabenliste"
        >
          <ListChecks />
        </button>
        <button
          className={`fb-btn ${editor.isActive('code') ? 'on' : ''}`}
          onClick={() => editor.chain().focus().toggleCode().run()}
          title="Inline-Code"
        >
          <Code2 />
        </button>

        <Pop
          align="right"
          trigger={() => (
            <button className="fb-btn wide" title="Einfügen">
              <Plus />
              <ChevronDown style={{ width: 9, marginLeft: -4 }} />
            </button>
          )}
        >
          {(close) => (
            <>
              <button
                className="menu-item"
                onClick={() => {
                  editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
                  close();
                }}
              >
                <Table2 /> Tabelle einfügen
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  editor.chain().focus().addRowAfter().run();
                  close();
                }}
              >
                <Rows3 /> Zeile darunter
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  editor.chain().focus().addColumnAfter().run();
                  close();
                }}
              >
                <Columns3 /> Spalte rechts
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  editor.chain().focus().deleteTable().run();
                  close();
                }}
              >
                <Trash2 /> Tabelle löschen
              </button>
              <div className="menu-sep" />
              <button
                className="menu-item"
                onClick={() => {
                  fileInput.current?.click();
                  close();
                }}
              >
                <ImagePlus /> Bild einfügen
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  editor.chain().focus().setHorizontalRule().run();
                  close();
                }}
              >
                <Minus /> Trennlinie
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  editor.chain().focus().selectAll().run();
                  close();
                }}
              >
                Alles auswählen
              </button>
            </>
          )}
        </Pop>

        <Pop
          align="right"
          trigger={() => (
            <button
              className={`fb-btn ${editor.isActive('link') ? 'on' : ''}`}
              title="Link"
            >
              <Link2 />
            </button>
          )}
        >
          {(close) => <LinkForm editor={editor} close={close} />}
        </Pop>

        <span className="sep-v" />
        <button
          className="fb-btn"
          title="Terminal (Ctrl+`)"
          onClick={() => useGita.getState().toggleTerminal()}
        >
          <TerminalSquare />
        </button>
      </div>

      <div className="gita-body">
        <div className="page-scroll">
          <div
            className="page-paper"
            style={{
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
              <span>Gita · {p.name}</span>
              <span>{docTitle}</span>
            </div>
            <EditorContent editor={editor} />
            <div className="page-status">
              <span>
                {wordCount} Wörter · {editor.getText().length} Zeichen
              </span>
              <span>{savedLabel}</span>
            </div>
          </div>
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
          if (file) insertImage(file);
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
            if (url.trim()) editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run();
            close();
          }
        }}
      />
      <div className="row" style={{ marginTop: 7 }}>
        <button
          className="btn sm primary"
          style={{ flex: 1 }}
          onClick={() => {
            if (url.trim()) editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run();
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
