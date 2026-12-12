import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  FileCode2,
  FilePlus2,
  FolderOpen,
  PanelLeft,
  Pencil,
  Play,
  Redo2,
  Scissors,
  Terminal,
  TextSelect,
  Trash2,
  Undo2,
} from 'lucide-react';
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { indentWithTab, redo, undo } from '@codemirror/commands';
import { syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { tags as hlTags } from '@lezer/highlight';
import { basicSetup } from 'codemirror';
import {
  getFile,
  listFiles,
  onFilesChanged,
  putFile,
  renameFile,
  trashFile,
  type WorkspaceFile,
} from '../lib/storage';
import { debounce, formatDate } from '../lib/utils';
import { toast } from '../lib/toast';
import { copyText, readClipboard } from '../lib/clipboard';
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import { CODE_LANGUAGES, languageById, languageForFile } from '../code/languages';
import { createCodeFile, normalizeCodeDoc, type CodeDoc } from '../code/model';
import { FILE_EDITED_EVENT } from '../code/edit';
import { RunnerPanel } from '../code/RunnerPanel';
import { MarkdownPreview } from '../code/MarkdownPreview';

type SaveState = 'saved' | 'saving' | 'dirty';

const OS = 'Yuga Code';

/** Editor chrome and syntax palette, tuned to the app's dark surfaces. */
const codeTheme = EditorView.theme(
  {
    '&': {
      height: '100%',
      backgroundColor: 'transparent',
      color: 'var(--fg)',
      fontSize: '12.5px',
    },
    '.cm-scroller': {
      fontFamily: 'var(--code-mono)',
      fontWeight: 'var(--code-font-weight)',
      lineHeight: '1.65',
      overflow: 'auto',
    },
    '.cm-content': { padding: '10px 0 120px', caretColor: 'var(--accent)' },
    '.cm-line': { padding: '0 14px 0 8px' },
    '.cm-gutters': {
      backgroundColor: 'var(--bg-soft)',
      color: 'var(--muted)',
      borderRight: '1px solid var(--line)',
    },
    '.cm-lineNumbers .cm-gutterElement': { padding: '0 10px 0 14px', minWidth: '34px' },
    '.cm-activeLineGutter': { backgroundColor: 'rgba(255,255,255,0.045)', color: 'var(--dim)' },
    '.cm-activeLine': { backgroundColor: 'rgba(255,255,255,0.035)' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--accent)' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: 'rgba(124, 197, 255, 0.22)',
    },
    '.cm-selectionMatch': { backgroundColor: 'rgba(245, 178, 61, 0.18)' },
    '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': {
      backgroundColor: 'rgba(124, 197, 255, 0.2)',
      outline: '1px solid rgba(124, 197, 255, 0.45)',
    },
    '.cm-foldPlaceholder': {
      backgroundColor: 'var(--raise)',
      border: '1px solid var(--line-strong)',
      color: 'var(--dim)',
    },
    '.cm-tooltip': {
      backgroundColor: 'var(--panel)',
      border: '1px solid var(--line-strong)',
      color: 'var(--fg)',
    },
    '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
      backgroundColor: 'var(--hover)',
      color: 'var(--fg)',
    },
    '.cm-panels': { backgroundColor: 'var(--panel)', color: 'var(--fg)' },
    '.cm-searchMatch': { backgroundColor: 'rgba(245, 178, 61, 0.25)' },
    '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'rgba(245, 178, 61, 0.5)' },
  },
  { dark: true },
);

const codeHighlight = HighlightStyle.define([
  { tag: [hlTags.keyword, hlTags.moduleKeyword, hlTags.controlKeyword], color: '#c792ea' },
  { tag: [hlTags.name, hlTags.variableName, hlTags.propertyName], color: '#e8e8e8' },
  { tag: [hlTags.function(hlTags.variableName), hlTags.labelName], color: '#82aaff' },
  { tag: [hlTags.typeName, hlTags.className, hlTags.namespace], color: '#ffcb6b' },
  { tag: [hlTags.number, hlTags.bool, hlTags.null, hlTags.constant(hlTags.name)], color: '#f78c6c' },
  { tag: [hlTags.string, hlTags.special(hlTags.string)], color: '#c3e88d' },
  { tag: [hlTags.comment, hlTags.lineComment, hlTags.blockComment], color: '#8aa7bf', fontStyle: 'italic' },
  { tag: [hlTags.operator, hlTags.punctuation, hlTags.bracket], color: '#89ddff' },
  { tag: [hlTags.heading, hlTags.heading1, hlTags.heading2], color: '#f5b23d', fontWeight: '600' },
  { tag: [hlTags.link, hlTags.url], color: '#82aaff', textDecoration: 'underline' },
  { tag: hlTags.invalid, color: '#ff6b6b' },
]);

const STATUS_LABEL: Record<SaveState, string> = {
  saved: 'saved',
  saving: 'saving …',
  dirty: 'unsaved',
};

export function CodePage() {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();

  const [file, setFile] = useState<WorkspaceFile<CodeDoc> | null>(null);
  const [title, setTitle] = useState('');
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [notFound, setNotFound] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [explorer, setExplorer] = useState(true);
  const [runnerOpen, setRunnerOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [explorerMenu, setExplorerMenu] = useState<{
    x: number;
    y: number;
    fileId: string | null;
  } | null>(null);
  const [renamingFile, setRenamingFile] = useState<{ id: string; name: string } | null>(null);
  const [runNonce, setRunNonce] = useState(0);
  const [cursor, setCursor] = useState({ line: 1, col: 1 });

  const editorHost = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const languageCompartment = useRef(new Compartment());
  const latest = useRef<{ file: WorkspaceFile<CodeDoc> | null; title: string }>({ file: null, title: '' });
  latest.current = { file, title };

  /* Load the requested file and the list for the explorer. */
  useEffect(() => {
    if (!id) {
      setFile(null);
      setNotFound(true);
      return;
    }
    /* Switching files must not drop the last keystrokes of the previous one. */
    const previous = latest.current.file;
    if (previous && previous.id !== id) {
      void putFile({
        ...previous,
        name: latest.current.title.trim() || previous.name,
        data: previous.data,
      });
    }
    let cancelled = false;
    setNotFound(false);
    setFile(null);
    getFile<CodeDoc>(id)
      .then((row) => {
        if (cancelled) return;
        if (!row || row.app !== 'code') {
          setNotFound(true);
          return;
        }
        setFile({ ...row, data: normalizeCodeDoc(row.data) });
        setTitle(row.name);
        setSaveState('saved');
      })
      .catch(() => {
        if (!cancelled) setNotFound(true);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    const load = () =>
      listFiles('code').then((rows) => setFiles(rows.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))));
    void load();
    const off = onFilesChanged(() => void load());
    return off;
  }, []);

  const saveNow = useCallback(async () => {
    const current = latest.current;
    if (!current.file) return;
    if (!current.file.data.content && !current.title && !current.file.name) return;
    setSaveState('saving');
    try {
      await putFile({
        ...current.file,
        name: current.title.trim() || current.file.name,
        data: current.file.data,
      });
      setSaveState('saved');
    } catch {
      setSaveState('dirty');
      toast('Could not save the file');
    }
  }, []);

  const debouncedSave = useMemo(() => debounce(() => void saveNow(), 700), [saveNow]);

  useEffect(
    () => () => {
      debouncedSave.cancel();
      void saveNow();
    },
    [debouncedSave, saveNow],
  );

  const markDirty = () => {
    setSaveState('dirty');
    debouncedSave();
  };

  /* Create the editor once per opened file. */
  useEffect(() => {
    if (!file || !editorHost.current) return;
    const state = EditorState.create({
      doc: file.data.content,
      extensions: [
        basicSetup,
        EditorView.lineWrapping,
        codeTheme,
        syntaxHighlighting(codeHighlight),
        languageCompartment.current.of([]),
        keymap.of([
          indentWithTab,
          {
            key: 'Mod-Enter',
            preventDefault: true,
            run: () => {
              setRunnerOpen(true);
              setRunNonce((value) => value + 1);
              return true;
            },
          },
          {
            key: 'Mod-s',
            preventDefault: true,
            run: () => {
              void saveNow();
              return true;
            },
          },
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            setFile((current) => {
              if (!current) return current;
              const content = update.state.doc.toString();
              if (content === current.data.content) return current;
              return { ...current, data: { ...current.data, content } };
            });
            markDirty();
          }
          if (update.selectionSet || update.docChanged) {
            const head = update.state.selection.main.head;
            const line = update.state.doc.lineAt(head);
            setCursor({ line: line.number, col: head - line.from + 1 });
          }
        }),
      ],
    });
    const view = new EditorView({ state, parent: editorHost.current });
    viewRef.current = view;
    view.focus();
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // The editor owns the document while open; only a different file remounts it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file?.id]);

  /* Apply syntax support for the current language. */
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !file) return;
    let cancelled = false;
    void languageById(file.data.language)
      .load()
      .then((extension: Extension) => {
        if (cancelled || !viewRef.current) return;
        viewRef.current.dispatch({ effects: languageCompartment.current.reconfigure(extension) });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [file?.data.language, file !== null]);

  const setLanguage = (languageId: string) => {
    if (languageId !== 'markdown') setPreviewOpen(false);
    setFile((current) =>
      current ? { ...current, data: { ...current.data, language: languageId } } : current,
    );
    markDirty();
  };

  const newFile = async () => {
    const created = await createCodeFile();
    navigate(`/code/${created.id}`);
  };

  /* Explorer context menu: a file row offers open/duplicate/delete, the
     empty list offers a new file. */
  const openExplorerMenu = (
    event: React.MouseEvent,
    fileId: string | null,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setExplorerMenu({ x: event.clientX, y: event.clientY, fileId });
  };

  const duplicateFile = async (fileId: string) => {
    const source = await getFile<CodeDoc>(fileId);
    if (!source || source.app !== 'code') return;
    const dot = source.name.lastIndexOf('.');
    const copyName =
      dot > 0
        ? `${source.name.slice(0, dot)} copy${source.name.slice(dot)}`
        : `${source.name} copy`;
    const copy = await createCodeFile(copyName);
    await putFile({ ...copy, data: normalizeCodeDoc(source.data) });
    navigate(`/code/${copy.id}`);
  };

  const deleteCodeFile = async (fileId: string) => {
    await trashFile(fileId);
    if (fileId === id) {
      /* Do not let the unmount save write the trashed file back. */
      latest.current = { file: null, title: '' };
      setFile(null);
      navigate('/?app=code');
    }
  };

  const startRenameFile = (row: WorkspaceFile) => {
    setExplorerMenu(null);
    setRenamingFile({ id: row.id, name: row.name });
  };

  const commitRenameFile = async () => {
    const current = renamingFile;
    setRenamingFile(null);
    const name = current?.name.trim() ?? '';
    if (!current || !name) return;
    const row = files.find((item) => item.id === current.id);
    if (!row || row.name === name) return;
    await renameFile(current.id, name);
    if (current.id === id) setTitle(name);
  };

  /* The chat lives in its own desk tab: this file stays open to the left of
     it and becomes the chat's context. */
  const openTerminalFor = async (fileId: string) => {
    await saveNow();
    const target = `/terminal?file=${fileId}`;
    if (window.parent !== window) {
      window.parent.postMessage(
        { type: 'yuga:open-tab', path: target, title: 'Terminal' },
        window.location.origin,
      );
      return;
    }
    navigate(target);
  };

  const openTerminal = async () => {
    if (!file) return;
    await openTerminalFor(file.id);
  };

  /* The terminal can write an answer back into this file. */
  useEffect(() => {
    const apply = (payload: { id?: string; content?: string } | null | undefined) => {
      if (!payload?.id || typeof payload.content !== 'string') return;
      if (latest.current.file?.id !== payload.id) return;
      const view = viewRef.current;
      if (!view || view.state.doc.toString() === payload.content) return;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: payload.content },
      });
    };
    const onEdit = (event: Event) =>
      apply((event as CustomEvent<{ id?: string; content?: string }>).detail);
    window.addEventListener(FILE_EDITED_EVENT, onEdit);
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel('yuga:file-edited');
      channel.onmessage = (event: MessageEvent<{ id?: string; content?: string }>) =>
        apply(event.data);
    } catch {
      /* older browsers keep the same-document event */
    }
    return () => {
      window.removeEventListener(FILE_EDITED_EVENT, onEdit);
      channel?.close();
    };
  }, []);

  const runEditorCommand = (command: (view: EditorView) => boolean) => {
    const view = viewRef.current;
    if (!view) return;
    view.focus();
    command(view);
  };

  const selectionText = () => {
    const view = viewRef.current;
    if (!view) return '';
    const { from, to } = view.state.selection.main;
    return view.state.sliceDoc(from, to);
  };

  const copySelection = async () => {
    const text = selectionText();
    if (!text) return;
    const ok = await copyText(text);
    toast(ok ? 'Copied' : 'Could not copy');
  };

  const cutSelection = async () => {
    const view = viewRef.current;
    if (!view) return;
    const { from, to } = view.state.selection.main;
    if (from === to) return;
    await copyText(view.state.sliceDoc(from, to));
    view.dispatch({ changes: { from, to, insert: '' } });
    view.focus();
  };

  const pasteIntoEditor = async () => {
    const view = viewRef.current;
    if (!view) return;
    const text = await readClipboard();
    if (text === null) {
      toast('Clipboard blocked — use Ctrl+V');
      view.focus();
      return;
    }
    view.dispatch(view.state.replaceSelection(text));
    view.focus();
  };

  const openEditorMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    setMenu({ x: event.clientX, y: event.clientY });
  };

  const editorMenuItems: ContextMenuItem[] = menu
    ? [
        {
          id: 'undo',
          label: 'Undo',
          hint: 'Ctrl+Z',
          icon: <Undo2 size={13} />,
          onSelect: () => runEditorCommand(undo),
        },
        {
          id: 'redo',
          label: 'Redo',
          hint: 'Ctrl+Shift+Z',
          icon: <Redo2 size={13} />,
          onSelect: () => runEditorCommand(redo),
        },
        {
          id: 'cut',
          label: 'Cut',
          hint: 'Ctrl+X',
          icon: <Scissors size={13} />,
          disabled: !selectionText(),
          onSelect: () => void cutSelection(),
        },
        {
          id: 'copy',
          label: 'Copy',
          hint: 'Ctrl+C',
          icon: <Copy size={13} />,
          disabled: !selectionText(),
          onSelect: () => void copySelection(),
        },
        {
          id: 'paste',
          label: 'Paste',
          hint: 'Ctrl+V',
          icon: <ClipboardPaste size={13} />,
          onSelect: () => void pasteIntoEditor(),
        },
        {
          id: 'selectall',
          label: 'Select all',
          hint: 'Ctrl+A',
          icon: <TextSelect size={13} />,
          onSelect: () =>
            runEditorCommand((view) => {
              view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
              return true;
            }),
        },
        {
          id: 'run',
          label: 'Run file',
          hint: 'Ctrl+Enter',
          icon: <Play size={13} />,
          disabled: !file,
          onSelect: () => {
            setRunnerOpen(true);
            setRunNonce((value) => value + 1);
          },
        },
        {
          id: 'terminal',
          label: 'Open terminal with this file',
          icon: <Terminal size={13} />,
          disabled: !file,
          onSelect: () => void openTerminal(),
        },
      ]
    : [];

  const explorerMenuItems: ContextMenuItem[] = explorerMenu
    ? explorerMenu.fileId
      ? [
          {
            id: 'open',
            label: 'Open',
            icon: <FileCode2 size={13} />,
            onSelect: () => navigate(`/code/${explorerMenu.fileId}`),
          },
          {
            id: 'rename',
            label: 'Rename',
            icon: <Pencil size={13} />,
            onSelect: () => {
              const row = files.find((item) => item.id === explorerMenu.fileId);
              if (row) startRenameFile(row);
            },
          },
          {
            id: 'terminal',
            label: 'Open in terminal',
            icon: <Terminal size={13} />,
            onSelect: () => void openTerminalFor(explorerMenu.fileId!),
          },
          {
            id: 'duplicate',
            label: 'Duplicate',
            icon: <Copy size={13} />,
            onSelect: () => void duplicateFile(explorerMenu.fileId!),
          },
          {
            id: 'delete',
            label: 'Move to trash',
            icon: <Trash2 size={13} />,
            danger: true,
            onSelect: () => void deleteCodeFile(explorerMenu.fileId!),
          },
        ]
      : [
          {
            id: 'new',
            label: 'New file',
            icon: <FilePlus2 size={13} />,
            onSelect: () => void newFile(),
          },
        ]
    : [];

  const language = file ? languageById(file.data.language) : CODE_LANGUAGES[0];
  const isMarkdown = file?.data.language === 'markdown';
  const lineCount = file ? file.data.content.split('\n').length : 0;

  if (notFound) {
    return (
      <main className="code-page code-empty">
        <FileCode2 size={30} />
        <h1>Code file not found</h1>
        <p className="muted">It may have been deleted or moved to the trash.</p>
        <button className="btn primary" onClick={() => navigate('/?app=code')}>
          <FolderOpen size={13} /> Open files
        </button>
      </main>
    );
  }

  return (
    <main className="code-page">
      <header className="code-head">
        <button className="iconbtn" onClick={() => navigate('/?app=code')} title="Files">
          <ArrowLeft size={16} />
        </button>
        <div className="code-title-wrap">
          <span className="eyebrow">Code · Editor</span>
          <input
            className="code-title"
            value={title}
            placeholder="untitled"
            spellCheck={false}
            onChange={(event) => {
              const nextTitle = event.target.value;
              setTitle(nextTitle);
              /* Renaming to another extension switches the language while
                 typing, so main.py → main.dart turns into Dart at once. */
              const detected = languageForFile(nextTitle);
              if (
                file &&
                detected.id !== 'plaintext' &&
                detected.id !== file.data.language
              ) {
                setLanguage(detected.id);
              }
              markDirty();
            }}
            title="File name (extension chooses the language)"
          />
        </div>
        <span className={`code-save mono ${saveState}`}>{STATUS_LABEL[saveState]}</span>
        <div className="code-head-actions">
          <button
            className="btn primary sm"
            onClick={() => {
              setRunnerOpen(true);
              setRunNonce((value) => value + 1);
            }}
            disabled={!file}
            title="Run (Ctrl/Cmd+Enter)"
          >
            <Play size={12} /> Run
          </button>
          <label className="code-language" title="Language">
            <select
              value={file?.data.language ?? 'plaintext'}
              onChange={(event) => setLanguage(event.target.value)}
              disabled={!file}
            >
              {CODE_LANGUAGES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          {isMarkdown && (
            <button
              className={`btn sm ${previewOpen ? 'on' : ''}`}
              onClick={() => setPreviewOpen((open) => !open)}
              disabled={!file}
              title={previewOpen ? 'Hide markdown preview' : 'Show markdown preview'}
              aria-pressed={previewOpen}
            >
              {previewOpen ? <EyeOff size={13} /> : <Eye size={13} />} Preview
            </button>
          )}
          <button
            className={`btn sm ${explorer ? 'on' : ''}`}
            onClick={() => setExplorer((open) => !open)}
            title="Toggle explorer"
          >
            <PanelLeft size={13} /> Explorer
          </button>
          <button
            className="btn sm"
            onClick={() => void openTerminal()}
            disabled={!file}
            title="Open a terminal tab with this file as context"
          >
            <Terminal size={13} /> Terminal
          </button>
        </div>
      </header>

      <div className="code-body">
        {explorer && (
          <aside className="code-explorer">
            <div className="code-explorer-head">
              <span className="code-panel-label">Explorer</span>
              <button className="iconbtn" onClick={() => void newFile()} title="New code file">
                <FilePlus2 size={13} />
              </button>
            </div>
            <div
              className="code-explorer-list"
              onContextMenu={(event) => openExplorerMenu(event, null)}
            >
              {files.length === 0 && <p className="code-explorer-empty">No code files yet.</p>}
              {files.map((row) => {
                const rowLanguage = languageForFile(row.name);
                const active = row.id === id;
                if (renamingFile?.id === row.id) {
                  return (
                    <div key={row.id} className={`code-file is-renaming ${active ? 'active' : ''}`}>
                      <FileCode2 size={13} style={{ color: active ? 'var(--accent)' : 'var(--muted)' }} />
                      <span className="code-file-body">
                        <input
                          className="code-file-rename"
                          autoFocus
                          value={renamingFile.name}
                          aria-label="Rename file"
                          onChange={(event) =>
                            setRenamingFile({ id: row.id, name: event.target.value })
                          }
                          onBlur={() => void commitRenameFile()}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') event.currentTarget.blur();
                            if (event.key === 'Escape') setRenamingFile(null);
                          }}
                        />
                        <span className="code-file-meta">
                          {rowLanguage.label} · {formatDate(row.updatedAt)}
                        </span>
                      </span>
                    </div>
                  );
                }
                return (
                  <button
                    key={row.id}
                    className={`code-file ${active ? 'active' : ''}`}
                    onClick={() => navigate(`/code/${row.id}`)}
                    onContextMenu={(event) => openExplorerMenu(event, row.id)}
                    title={`${row.name} · ${rowLanguage.label}`}
                  >
                    <FileCode2 size={13} style={{ color: active ? 'var(--accent)' : 'var(--muted)' }} />
                    <span className="code-file-body">
                      <span className="code-file-name">{row.name}</span>
                      <span className="code-file-meta">
                        {rowLanguage.label} · {formatDate(row.updatedAt)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
            <button className="code-explorer-new" onClick={() => void newFile()}>
              <FilePlus2 size={12} /> New file
            </button>
          </aside>
        )}

        <section
          className="code-workspace"
          onContextMenu={openEditorMenu}
          onClick={(event) => {
            if (event.target === event.currentTarget) viewRef.current?.focus();
          }}
        >
          <div className={`code-split ${previewOpen && isMarkdown ? 'with-preview' : ''}`}>
            {file ? (
              <div className="code-editor" ref={editorHost} />
            ) : (
              <div className="code-loading mono">Opening …</div>
            )}
            {file && isMarkdown && previewOpen && (
              <div className="code-preview">
                <MarkdownPreview source={file.data.content} />
              </div>
            )}
          </div>
          {file && runnerOpen && (
            <RunnerPanel
              fileName={title || file.name}
              languageId={file.data.language}
              languageLabel={language.label}
              getContent={() => viewRef.current?.state.doc.toString() ?? file.data.content}
              runNonce={runNonce}
              onClose={() => setRunnerOpen(false)}
            />
          )}
        </section>
      </div>

      <footer className="code-statusbar mono">
        <span>{OS}</span>
        <span className="code-status-sep">·</span>
        <span>{language.label}</span>
        <span className="code-status-right">
          <span>
            Ln {cursor.line}, Col {cursor.col}
          </span>
          <span>{lineCount} lines</span>
          <span>{file ? file.data.content.length : 0} chars</span>
          <span>Spaces: 2</span>
          <span>UTF-8</span>
        </span>
      </footer>

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={editorMenuItems}
          onClose={() => setMenu(null)}
        />
      )}
      {explorerMenu && (
        <ContextMenu
          x={explorerMenu.x}
          y={explorerMenu.y}
          items={explorerMenuItems}
          onClose={() => setExplorerMenu(null)}
        />
      )}
    </main>
  );
}
