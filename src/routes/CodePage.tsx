import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { openTerminalForFile } from '../lib/openTerminal';
import {
  ArrowLeft,
  ClipboardList,
  ClipboardPaste,
  Copy,
  Hash,
  Search,
  Eye,
  EyeOff,
  FileCode2,
  FilePlus2,
  FolderOpen,
  Github,
  GripHorizontal,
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
import { indentWithTab, redo, toggleComment, undo } from '@codemirror/commands';
import { openSearchPanel, search } from '@codemirror/search';
import { syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { tags as hlTags } from '@lezer/highlight';
import { basicSetup } from 'codemirror';
import {
  getFile,
  getPref,
  listFiles,
  onFilesChanged,
  putFile,
  renameFile,
  setPref,
  trashFile,
  type WorkspaceFile,
} from '../lib/storage';
import { debounce, formatDate } from '../lib/utils';
import { useBarDragScroll } from '../lib/useBarDragScroll';
import { toast } from '../lib/toast';
import { copyText, readClipboard } from '../lib/clipboard';
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import { RenameDialog } from '../components/RenameDialog';
import { MobileBarMenu } from '../components/MobileBarMenu';
import { tr } from '../lib/i18n';
import { GitPanel } from '../components/GitPanel';
import { CODE_LANGUAGES, languageById, languageForFile } from '../code/languages';
import { createCodeFile, normalizeCodeDoc, type CodeDoc } from '../code/model';
import { FILE_EDITED_EVENT } from '../code/edit';
import { RunnerPanel } from '../code/RunnerPanel';
import { MarkdownPreview } from '../code/MarkdownPreview';
import { Minimap } from '../code/Minimap';

type SaveState = 'saved' | 'saving' | 'dirty';

/** Clipboard entries kept between sessions for the history popover. */
type ClipEntry = { text: string; at: number };
const CLIP_KEY = 'yuga:code-clipboard-history';
const CLIP_LIMIT = 30;

const readClipHistory = (): ClipEntry[] => {
  try {
    const raw = localStorage.getItem(CLIP_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter(
          (item): item is ClipEntry =>
            !!item && typeof item.text === 'string' && typeof item.at === 'number',
        )
      : [];
  } catch {
    return [];
  }
};

const writeClipHistory = (entries: ClipEntry[]) => {
  try {
    localStorage.setItem(CLIP_KEY, JSON.stringify(entries));
  } catch {
    /* storage full or blocked: the list still works for this session */
  }
};

const OS = 'Yuga Code';

/** Editor chrome and syntax palette, tuned to the app's dark surfaces. */
const codeTheme = EditorView.theme(
  {
    '&': {
      height: '100%',
      position: 'relative',
      backgroundColor: 'transparent',
      color: 'var(--fg)',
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
    '.cm-panels': { backgroundColor: 'transparent', color: 'var(--fg)', border: '0' },
    /* Find bar: a compact floating card instead of CodeMirror's plain strip. */
    '.cm-panel.cm-search': {
      position: 'absolute',
      right: '12px',
      zIndex: '40',
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: '6px 8px',
      width: 'min(580px, calc(100% - 24px))',
      maxWidth: 'calc(100% - 24px)',
      padding: '10px 34px 10px 10px',
      border: '1px solid var(--line-strong)',
      borderRadius: '10px',
      background: 'color-mix(in srgb, var(--panel) 96%, transparent)',
      boxShadow: '0 18px 44px rgba(0, 0, 0, 0.45)',
      backdropFilter: 'blur(12px)',
      fontFamily: 'inherit',
      fontSize: '11px',
    },
    '.cm-panels.cm-panels-top .cm-panel.cm-search': { top: '10px' },
    '.cm-panels.cm-panels-bottom .cm-panel.cm-search': { bottom: '10px' },
    '.cm-panel.cm-search .cm-textfield': {
      flex: '1 1 120px',
      minWidth: '90px',
      height: '26px',
      padding: '0 8px',
      border: '1px solid var(--line-strong)',
      borderRadius: '6px',
      background: 'var(--bg-soft)',
      color: 'var(--fg)',
      fontFamily: 'var(--code-mono)',
      fontSize: '11px',
    },
    '.cm-panel.cm-search .cm-textfield:focus': {
      outline: 'none',
      borderColor: 'var(--accent)',
    },
    '.cm-panel.cm-search .cm-button': {
      height: '26px',
      padding: '0 9px',
      border: '1px solid var(--line-strong)',
      borderRadius: '6px',
      background: 'var(--raise)',
      backgroundImage: 'none',
      color: 'var(--fg)',
      fontFamily: 'inherit',
      fontSize: '10px',
      letterSpacing: '0.02em',
    },
    '.cm-panel.cm-search .cm-button:hover': {
      background: 'var(--hover)',
      borderColor: 'var(--accent)',
    },
    '.cm-panel.cm-search label': {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '4px',
      padding: '2px 7px',
      border: '1px solid var(--line)',
      borderRadius: '999px',
      background: 'var(--bg-soft)',
      color: 'var(--dim)',
      fontSize: '9px',
      letterSpacing: '0.05em',
      textTransform: 'uppercase',
      whiteSpace: 'nowrap',
    },
    '.cm-panel.cm-search label input[type="checkbox"]': {
      margin: '0',
      accentColor: 'var(--accent)',
    },
    '.cm-panel.cm-search [name="close"]': {
      position: 'absolute',
      top: '6px',
      right: '6px',
      width: '20px',
      height: '20px',
      padding: '0',
      border: '0',
      background: 'transparent',
      color: 'var(--muted)',
      fontSize: '15px',
      lineHeight: '1',
    },
    '.cm-panel.cm-search [name="close"]:hover': {
      background: 'var(--hover)',
      color: 'var(--fg)',
    },
    '.cm-searchMatch': { backgroundColor: 'rgba(245, 178, 61, 0.25)' },
    '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'rgba(245, 178, 61, 0.5)' },
  },
  { dark: true },
);

/** Plain words for the search panel: "regexp" is jargon most editors hide. */
const searchPhrases = EditorState.phrases.of({
  Find: 'Find',
  Replace: 'Replace with',
  next: 'Next',
  previous: 'Previous',
  all: 'Select all',
  'match case': 'Match case',
  'by word': 'Whole words',
  regexp: 'Pattern',
  replace: 'Replace',
  'replace all': 'Replace all',
  close: 'Close',
});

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

/** Ctrl+scroll changes the text size; 1 is the normal size. */
const BASE_FONT = 12.5;
const ZOOM_MIN = 0.6;
const ZOOM_MAX = 2.4;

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
  const [renaming, setRenaming] = useState(false);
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
  const [clipHistory, setClipHistory] = useState<ClipEntry[]>(readClipHistory);
  const [clipOpen, setClipOpen] = useState(false);
  const [gitOpen, setGitOpen] = useState(false);
  const [view, setView] = useState<EditorView | null>(null);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  const zoomReady = useRef(false);
  /* Editor actions float over the code area and snap to any edge. */
  const [actionDock, setActionDock] = useState<'top' | 'bottom' | 'left' | 'right'>('top');
  const [barDrag, setBarDrag] = useState<{ x: number; y: number } | null>(null);
  const verticalBar = actionDock === 'left' || actionDock === 'right';
  const actionBarDrag = useBarDragScroll(verticalBar ? 'y' : 'x');
  const workspaceRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    void getPref<string>('codeActionDock', 'top').then((value) => {
      if (alive && ['top', 'bottom', 'left', 'right'].includes(value)) {
        setActionDock(value as 'top' | 'bottom' | 'left' | 'right');
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  /* Keep the editor text size, and change it with Ctrl+scroll. */
  useEffect(() => {
    let alive = true;
    void getPref<number>('codeZoom', 1).then((value) => {
      if (!alive) return;
      zoomReady.current = true;
      if (Number.isFinite(value)) setZoom(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value)));
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    zoomRef.current = zoom;
    if (zoomReady.current) void setPref('codeZoom', zoom);
  }, [zoom]);

  useEffect(() => {
    const host = editorHost.current;
    if (!host) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const step = event.deltaY > 0 ? -0.1 : 0.1;
      setZoom((value) =>
        Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round((value + step) * 10) / 10)),
      );
    };
    host.addEventListener('wheel', onWheel, { passive: false });
    return () => host.removeEventListener('wheel', onWheel);
  }, [file !== null]);

  const barScale = () =>
    Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue('--ui'),
    ) || 1;

  const barDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setBarDrag({ x: event.clientX, y: event.clientY });
  };
  const barMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (barDrag) setBarDrag({ x: event.clientX, y: event.clientY });
  };
  const barUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!barDrag) return;
    setBarDrag(null);
    const area = workspaceRef.current?.getBoundingClientRect();
    if (!area) return;
    const gaps = {
      top: Math.max(0, event.clientY - area.top),
      bottom: Math.max(0, area.bottom - event.clientY),
      left: Math.max(0, event.clientX - area.left),
      right: Math.max(0, area.right - event.clientX),
    };
    const side = (Object.keys(gaps) as ('top' | 'bottom' | 'left' | 'right')[]).reduce(
      (best, key) => (gaps[key] < gaps[best] ? key : best),
    );
    setActionDock(side);
    void setPref('codeActionDock', side);
  };
  const barStyle = barDrag
    ? { left: barDrag.x / barScale(), top: barDrag.y / barScale() }
    : undefined;

  const rememberClip = useCallback((text: string) => {
    const value = text.trim();
    if (!value) return;
    setClipHistory((current) => {
      const next = [
        { text: value, at: Date.now() },
        ...current.filter((item) => item.text !== value),
      ].slice(0, CLIP_LIMIT);
      writeClipHistory(next);
      return next;
    });
  }, []);

  /* Copies made anywhere in the editor land in the history. */
  useEffect(() => {
    const onCopy = () => {
      const text = window.getSelection()?.toString() ?? '';
      if (text) rememberClip(text);
    };
    window.addEventListener('copy', onCopy);
    window.addEventListener('cut', onCopy);
    return () => {
      window.removeEventListener('copy', onCopy);
      window.removeEventListener('cut', onCopy);
    };
  }, [rememberClip]);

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
        searchPhrases,
        search({ top: true }),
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
    setView(view);
    view.focus();
    return () => {
      view.destroy();
      viewRef.current = null;
      setView(null);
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
    openTerminalForFile(navigate, fileId);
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
    rememberClip(text);
    const ok = await copyText(text);
    toast(ok ? 'Copied' : 'Could not copy');
  };

  const cutSelection = async () => {
    const view = viewRef.current;
    if (!view) return;
    const { from, to } = view.state.selection.main;
    if (from === to) return;
    const text = view.state.sliceDoc(from, to);
    rememberClip(text);
    await copyText(text);
    view.dispatch({ changes: { from, to, insert: '' } });
    view.focus();
  };

  /** Opens CodeMirror's own find & replace panel. */
  const openFind = () => {
    const view = viewRef.current;
    if (!view) return;
    view.focus();
    openSearchPanel(view);
  };

  const toggleLineComment = () => runEditorCommand(toggleComment);

  /* Opening the list also shows what is on the system clipboard right now. */
  useEffect(() => {
    if (!clipOpen) return;
    let cancelled = false;
    void readClipboard().then((text) => {
      if (!cancelled && text) rememberClip(text);
    });
    return () => {
      cancelled = true;
    };
  }, [clipOpen, rememberClip]);

  const insertClip = (text: string) => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch(view.state.replaceSelection(text));
    view.focus();
    setClipOpen(false);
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
          <button
            type="button"
            className="code-title title-btn"
            title={tr('Umbenennen')}
            onClick={() => setRenaming(true)}
          >
            {title || 'untitled'}
          </button>
        </div>
        <span className={`code-save mono ${saveState}`}>{STATUS_LABEL[saveState]}</span>
        <div className="code-head-actions">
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
              className={`btn sm bar-desktop ${previewOpen ? 'on' : ''}`}
              onClick={() => setPreviewOpen((open) => !open)}
              disabled={!file}
              title={previewOpen ? 'Hide markdown preview' : 'Show markdown preview'}
              aria-pressed={previewOpen}
            >
              {previewOpen ? <EyeOff size={13} /> : <Eye size={13} />} Preview
            </button>
          )}
          <button
            className={`btn sm bar-desktop ${explorer ? 'on' : ''}`}
            onClick={() => setExplorer((open) => !open)}
            title="Toggle explorer"
          >
            <PanelLeft size={13} /> Explorer
          </button>
        </div>
        <MobileBarMenu
          items={[
            {
              id: 'rename',
              label: tr('Umbenennen'),
              icon: <Pencil size={12} />,
              onSelect: () => setRenaming(true),
            },
            ...(isMarkdown
              ? [
                  {
                    id: 'preview',
                    label: tr('Vorschau'),
                    icon: previewOpen ? <EyeOff size={12} /> : <Eye size={12} />,
                    disabled: !file,
                    hint: previewOpen ? tr('aktiv') : undefined,
                    onSelect: () => setPreviewOpen((open) => !open),
                  },
                ]
              : []),
            {
              id: 'explorer',
              label: tr('Explorer'),
              icon: <PanelLeft size={12} />,
              hint: explorer ? tr('aktiv') : undefined,
              onSelect: () => setExplorer((open) => !open),
            },
          ]}
        />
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
          ref={workspaceRef}
          onContextMenu={openEditorMenu}
          onClick={(event) => {
            if (event.target === event.currentTarget) viewRef.current?.focus();
          }}
        >
          <div className={`code-split ${previewOpen && isMarkdown ? 'with-preview' : ''}`}>
            <div
              className={`format-bar code-action-bar dock-${actionDock}${
                verticalBar ? ' is-vertical' : ''
              }${barDrag ? ' is-dragging' : ''}`}
              style={barStyle}
              role="toolbar"
              aria-label="Editor actions"
              {...actionBarDrag}
            >
              <button
                className="fb-grip"
                data-no-drag-scroll
                title="Move bar"
                aria-label="Move bar"
                onPointerDown={barDown}
                onPointerMove={barMove}
                onPointerUp={barUp}
                onPointerCancel={barUp}
              >
                <GripHorizontal />
              </button>
              <button
                className="fb-btn"
                onClick={openFind}
                disabled={!file}
                title="Find & replace (Ctrl/Cmd+F)"
              >
                <Search />
              </button>
              <button
                className="fb-btn"
                onClick={toggleLineComment}
                disabled={!file}
                title="Toggle line comment (Ctrl/Cmd+/)"
              >
                <Hash />
              </button>
              <span className="sep-v" />
              <button
                className={`fb-btn ${clipOpen ? 'on' : ''}`}
                onClick={() => setClipOpen((open) => !open)}
                title="Clipboard history"
              >
                <ClipboardList />
                {clipHistory.length > 0 && (
                  <span className="code-fb-badge">{clipHistory.length}</span>
                )}
              </button>
              <button
                className="fb-btn"
                onClick={() => {
                  setRunnerOpen(true);
                  setRunNonce((value) => value + 1);
                }}
                disabled={!file}
                title="Run (Ctrl/Cmd+Enter)"
              >
                <Play />
              </button>
              <span className="sep-v" />
              <button
                className={`fb-btn ${gitOpen ? 'on' : ''}`}
                onClick={() => setGitOpen((open) => !open)}
                title="Git and GitHub"
              >
                <Github />
              </button>
              <button
                className="fb-btn"
                onClick={() => void openTerminal()}
                disabled={!file}
                title="Open a terminal tab with this file as context"
              >
                <Terminal />
              </button>
            </div>
            {file ? (
              <div
                className="code-editor"
                ref={editorHost}
                title="Ctrl + scroll to zoom"
                style={{ fontSize: `${BASE_FONT * zoom}px` }}
              />
            ) : (
              <div className="code-loading mono">Opening …</div>
            )}
            {file && <Minimap view={view} content={file.data.content} />}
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
          <span>{Math.round(zoom * 100)}%</span>
          <span>UTF-8</span>
        </span>
      </footer>

      {gitOpen && <GitPanel files={files} onClose={() => setGitOpen(false)} />}
      {clipOpen && (
        <div className="code-clip-pop" role="dialog" aria-label="Clipboard history">
          <div className="code-clip-head">
            <span className="code-panel-label">Clipboard history</span>
            <button
              className="iconbtn"
              onClick={() => {
                setClipHistory([]);
                writeClipHistory([]);
              }}
              title="Clear history"
            >
              <Trash2 size={12} />
            </button>
            <button className="iconbtn" onClick={() => setClipOpen(false)} title="Close">
              ×
            </button>
          </div>
          <div className="code-clip-list">
            {clipHistory.length === 0 && (
              <p className="code-explorer-empty">Copied text shows up here.</p>
            )}
            {clipHistory.map((entry) => (
              <button
                key={`${entry.at}-${entry.text.slice(0, 12)}`}
                className="code-clip-item"
                onClick={() => insertClip(entry.text)}
                title="Insert at cursor"
              >
                <span className="code-clip-text">{entry.text}</span>
                <span className="code-clip-meta mono">
                  {entry.text.length}c · {formatDate(entry.at)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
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
      <RenameDialog
        open={renaming}
        name={title}
        placeholder="untitled"
        onConfirm={(name) => {
          setRenaming(false);
          setTitle(name);
          /* Renaming to another extension switches the language too. */
          const detected = languageForFile(name);
          if (file && detected.id !== 'plaintext' && detected.id !== file.data.language) {
            setLanguage(detected.id);
          }
          markDirty();
        }}
        onCancel={() => setRenaming(false)}
      />
    </main>
  );
}
