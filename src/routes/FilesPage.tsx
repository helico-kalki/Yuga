import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Box,
  CalendarDays,
  CheckSquare,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Code2,
  Copy,
  CopyPlus,
  Database,
  Download,
  FileText,
  Film,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Link2,
  Mail,
  Map as MapIcon,
  Orbit,
  Palette,
  PenLine,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Scissors,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  Upload,
  X,
  type LucideIcon,
} from 'lucide-react';
import { appById } from '../lib/apps';
import { fileTypeName, folderTypeName } from '../lib/fileTypes';
import {
  createFile,
  createFolder,
  deleteFile,
  deleteFolder,
  emptyTrash,
  getFile,
  listFiles,
  listTrash,
  restoreFile,
  trashFile,
  listFolders,
  putFile,
  moveFolder,
  renameFile,
  renameFolder,
  updateFileMeta,
  updateFolderMeta,
  type WorkspaceFile,
  type WorkspaceFolder,
  getPref,
  setPref,
} from '../lib/storage';
import { filePath } from '../lib/fileRoutes';
import { ColorPicker } from '../docs/ColorPicker';
import {
  FileGlyph,
  FILE_ICON_MAP,
  FILE_ICON_OPTIONS,
  fileIconColor,
  fileIconKey,
} from '../lib/fileIcons';
import { RecordIcon } from '../lib/recordIcons';
import { download, formatDate, slugify } from '../lib/utils';
import { toast } from '../lib/toast';
import { createDocFile, docExcerpt } from '../docs/model';
import { stageDeckToCanvas } from '../docs/stageMigration';
import { vectorDocToCanvas } from '../docs/vectorMigration';
import { createPicsFile, picsExcerpt } from '../pics/model';
import { createVidFile, vidExcerpt } from '../vid/model';
import type { VidDoc } from '../vid/types';
import {
  docxToDoc,
  imageToPics,
  importKindOf,
  odtToDoc,
  pdfToDoc,
  videoToVid,
} from '../lib/importFiles';
import { createMapDoc, createMapFile, mapExcerpt } from '../map/model';
import { createFormFile } from '../form/model';
import { createCodeFile, codeExcerpt, normalizeCodeDoc } from '../code/model';
import type { CodeDoc } from '../code/model';
import type { Doc } from '../docs/types';
import type { PicsDoc } from '../pics/types';
import type { MapDoc } from '../map/model';
import { MAILBOX_KEY, type Mailbox } from '../mail/types';
import { LibrarySkeleton } from '../components/PageFallback';
import { GitPanel } from '../components/GitPanel';
import { Github } from 'lucide-react';
import { preloadRoute } from '../lib/lazyRoutes';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { tr, useI18n } from '../lib/i18n';
import { DbChip } from '../yuga/DatabasesApp';
import {
  categoryTables,
  connectFilesToEntry,
  ensureCollectionsDatabase,
  ensureDatabaseFolders,
  fileCategory,
  loadDatabases,
  onDatabasesChanged,
  setEntryConnections,
  syncPinnedEntry,
  type DbTable,
  type YugaDatabase,
} from '../yuga/databases';

/** Keep the last listing in memory so returning to the library is instant. */
let fileCache: WorkspaceFile[] | null = null;

/** Apps that can create a file, mapped to the creator used by the chips. */
const CREATE_KINDS: Record<
  string,
  'page' | 'canvas' | 'pics' | 'vid' | 'map' | 'form' | 'code'
> = {
  text: 'page',
  canvas: 'canvas',
  vid: 'vid',
  pics: 'pics',
  map: 'map',
  form: 'form',
  code: 'code',
};

const APP_CHIP_ICONS: Record<string, LucideIcon> = {
  text: FileText,
  canvas: PenLine,
  vid: Film,
  pics: ImageIcon,
  map: MapIcon,
  form: Box,
  code: Code2,
  files: FolderOpen,
  yuga: Orbit,
};

type FilesView = 'list' | 'grid';
type FileClipboard = { mode: 'copy' | 'cut'; fileIds: string[] };
type FilesContextMenu = {
  x: number;
  y: number;
  file: WorkspaceFile | null;
  folder?: WorkspaceFolder | null;
};
type FilesSortKey = 'name' | 'type' | 'size' | 'modified';
type FilesSort = { key: FilesSortKey; dir: 'asc' | 'desc' };
type Marquee = { x: number; y: number; w: number; h: number };
type MarqueeOrigin = {
  left: number;
  top: number;
  zoom: number;
  x0: number;
  y0: number;
  base: string[];
};

const fileKey = (id: string) => `file:${id}`;
const folderKey = (id: string) => `folder:${id}`;

/** Internal file drags also carry these types into other tabs/windows. */
const FILE_DRAG_TYPES = ['application/x-yuga-files', 'application/x-yuga-file'];

const isFileDrag = (dataTransfer: DataTransfer | null) =>
  !!dataTransfer &&
  Array.from(dataTransfer.types).some((type) => FILE_DRAG_TYPES.includes(type));

/** Folder silhouette used as the badge behind a folder's glyph. The viewBox is
 *  square so the badge reads as a box rather than a wide strip. */
const FolderShape = () => (
  <svg className="files-folder-shape" viewBox="0 0 30 30" aria-hidden>
    <path d="M1 27.5V6.5A1.5 1.5 0 0 1 2.5 5h7.1a1.5 1.5 0 0 1 1.15.56L13.1 8H27.5A1.5 1.5 0 0 1 29 9.5v18A1.5 1.5 0 0 1 27.5 29h-25A1.5 1.5 0 0 1 1 27.5Z" />
  </svg>
);

/** The app scales #root with `zoom: var(--ui)`; pointer and rect values are
 *  reported in that scaled space, so layout offsets must be divided by it. */
const uiZoom = () => {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--ui');
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) && value > 0 ? value : 1;
};

const fileBytes = (file: WorkspaceFile) => JSON.stringify(file.data).length;
const formatBytes = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
const fileTypeLabel = (file: WorkspaceFile) => fileTypeName(file);
const compareNames = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

const cloneData = <T,>(value: T): T => {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
};

function copyName(name: string, used: Set<string>): string {
  const base = name.replace(/ Kopie(?: \d+)?$/, '');
  let candidate = `${base} Kopie`;
  let index = 2;
  while (used.has(candidate)) candidate = `${base} Kopie ${index++}`;
  used.add(candidate);
  return candidate;
}

export function FilesPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const [files, setFiles] = useState<WorkspaceFile[] | null>(fileCache);
  const [folders, setFolders] = useState<WorkspaceFolder[]>([]);
  const [query, setQuery] = useState('');
  const [pins, setPins] = useState<string[]>([]);
  const [iconEditor, setIconEditor] = useState<string | null>(null);
  const [iconQuery, setIconQuery] = useState('');
  const [view, setView] = useState<FilesView>('list');
  const [sort, setSort] = useState<FilesSort>({ key: 'modified', dir: 'desc' });
  const [clipboard, setClipboard] = useState<FileClipboard | null>(null);
  const [contextMenu, setContextMenu] = useState<FilesContextMenu | null>(null);
  const [renamingFile, setRenamingFile] = useState<{ id: string; name: string } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<WorkspaceFile | null>(null);
  const [pendingFolderDelete, setPendingFolderDelete] = useState<WorkspaceFolder | null>(null);
  const [folderDraft, setFolderDraft] = useState<string | null>(null);
  const [editingFolder, setEditingFolder] = useState<{ id: string; name: string } | null>(null);
  const [draggingFile, setDraggingFile] = useState<string | null>(null);
  const [dropFolder, setDropFolder] = useState<string | null>(null);
  const [fileDragActive, setFileDragActive] = useState(false);
  const [gitOpen, setGitOpen] = useState(false);
  /* Phones: filter chips and file tools stay folded into one button. */
  const [toolsOpen, setToolsOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [marquee, setMarquee] = useState<Marquee | null>(null);
  const [pendingBulkDelete, setPendingBulkDelete] = useState(false);
  const [trash, setTrash] = useState<WorkspaceFile[]>([]);
  const [emptyTrashOpen, setEmptyTrashOpen] = useState(false);
  const [databases, setDatabases] = useState<YugaDatabase[]>([]);
  const [mailAttachments, setMailAttachments] = useState<string[]>([]);
  const [connectFiles, setConnectFiles] = useState<string[] | null>(null);
  /* Chip groups the user folded away; the choice survives a reload. */
  const [closedGroups, setClosedGroups] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('yuga:files:chipgroups') ?? '[]');
      return Array.isArray(saved) ? saved.map(String) : [];
    } catch {
      return [];
    }
  });
  const toggleGroup = (id: string) => {
    setClosedGroups((current) => {
      const next = current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id];
      try {
        localStorage.setItem('yuga:files:chipgroups', JSON.stringify(next));
      } catch {
        /* private mode keeps the choice for this page only */
      }
      return next;
    });
  };
  const fileInput = useRef<HTMLInputElement>(null);
  const marqueeEl = useRef<HTMLDivElement | null>(null);
  const marqueeOrigin = useRef<MarqueeOrigin | null>(null);
  const selectAnchor = useRef<string | null>(null);

  type YugaFilter = 'cal' | 'task' | 'db' | 'mail';
  const requested = params.get('app');
  const requestedApp = requested ? appById(requested) : undefined;
  const yugaFilters: YugaFilter[] = ['cal', 'task', 'db', 'mail'];
  const filter =
    requested === 'trash'
      ? 'trash'
      : requested?.startsWith('cat:')
        ? requested
        : requestedApp?.id ??
          (requested && yugaFilters.includes(requested as YugaFilter)
            ? (requested as YugaFilter)
            : 'all');
  /* `cat:<table>:<entry>` sorts by one tag of a database table. */
  const tagFilter = filter.startsWith('cat:') ? filter.slice(4) : null;
  const folderFilter = params.get('folder');
  const currentFolder = folderFilter ? folders.find((folder) => folder.id === folderFilter) : undefined;
  const setFilter = (next: string) => {
    const nextParams = new URLSearchParams(params);
    if (next === 'all') nextParams.delete('app');
    else nextParams.set('app', next);
    if (next === 'trash') nextParams.delete('folder');
    setParams(nextParams, { replace: true });
    setContextMenu(null);
    setSelected([]);
  };
  /* A chosen filter folds the mobile tools away again. */
  const chooseFilter = (next: string) => {
    setFilter(next);
    setToolsOpen(false);
  };
  const setFolderFilter = (next: string | null) => {
    const nextParams = new URLSearchParams(params);
    if (next) nextParams.set('folder', next);
    else nextParams.delete('folder');
    setParams(nextParams, { replace: true });
    setContextMenu(null);
    setSelected([]);
  };

  const reload = () =>
    listFiles().then((next) => {
      fileCache = next;
      setFiles(next);
    });
  const reloadFolders = () => listFolders().then(setFolders);
  useEffect(() => {
    reload();
    reloadFolders();
    /* The collections table holds the pins, so it has to exist first. */
    void ensureCollectionsDatabase().then(() =>
      getPref<string[]>('yuga:pins', []).then((saved) => {
        setPins(saved);
        void syncPinnedEntry(saved);
      }),
    );
    const onChange = () => {
      reload();
      void listTrash().then(setTrash);
    };
    void listTrash().then(setTrash);
    const onFolders = () => reloadFolders();
    const syncDatabases = (next: YugaDatabase[]) => {
      setDatabases(next);
      void ensureDatabaseFolders(next);
    };
    const onDatabases = () => void loadDatabases().then(syncDatabases);
    void loadDatabases().then(syncDatabases);
    void getPref<Mailbox | null>(MAILBOX_KEY, null).then((mailbox) =>
      setMailAttachments(
        (mailbox?.messages ?? []).flatMap((message) =>
          (message.attachments ?? []).map((attachment) => attachment.name.toLowerCase()),
        ),
      ),
    );
    const offDatabases = onDatabasesChanged(onDatabases);
    window.addEventListener('yuga:files-changed', onChange);
    window.addEventListener('yuga:folders-changed', onFolders);
    return () => {
      offDatabases();
      window.removeEventListener('yuga:files-changed', onChange);
      window.removeEventListener('yuga:folders-changed', onFolders);
    };
  }, []);

  useEffect(() => {
    void getPref<FilesView>('yuga:files-view', 'list').then((saved) => {
      if (saved === 'grid' || saved === 'list') setView(saved);
    });
  }, []);

  const writePins = (next: string[]) => {
    setPins(next);
    /* A pin is a connection to the “Angepinnt” entry of the collections. */
    void syncPinnedEntry(next);
    void setPref('yuga:pins', next).then(() => {
      window.dispatchEvent(new CustomEvent('yuga:pins-changed'));
      try {
        if (window.parent !== window) {
          window.parent.postMessage({ type: 'yuga:pins-changed' }, window.location.origin);
        }
      } catch {
        /* cross-frame messaging may be blocked in unusual hosts */
      }
    });
  };

  const togglePin = (id: string) => {
    writePins(pins.includes(id) ? pins.filter((pin) => pin !== id) : [...pins, id]);
  };

  const changeView = (next: FilesView) => {
    setView(next);
    void setPref('yuga:files-view', next);
  };

  const addFolder = async () => {
    const name = folderDraft?.trim() ?? '';
    setFolderDraft(null);
    if (!name) return;
    await createFolder(name, currentFolder?.id ?? null);
    toast(t('files.folderCreated'));
  };

  /** Creates a folder in the open folder and starts renaming it right away. */
  const newFolderHere = async () => {
    setContextMenu(null);
    const used = new Set(folders.map((folder) => folder.name));
    const base = t('files.newFolder');
    let name = base;
    let index = 2;
    while (used.has(name)) name = `${base} ${index++}`;
    const folder = await createFolder(name, currentFolder?.id ?? null);
    setEditingFolder({ id: folder.id, name: folder.name });
    toast(t('files.folderCreated'));
  };

  /** Creates a folder and moves the given files/folders into it. */
  const moveToNewFolder = async (
    fileTargets: WorkspaceFile[],
    folderTargets: WorkspaceFolder[],
  ) => {
    setContextMenu(null);
    if (!fileTargets.length && !folderTargets.length) return;
    const used = new Set(folders.map((folder) => folder.name));
    const base = t('files.newFolder');
    let name = base;
    let index = 2;
    while (used.has(name)) name = `${base} ${index++}`;
    const folder = await createFolder(name, currentFolder?.id ?? null);
    for (const file of fileTargets) await putFile({ ...file, folderId: folder.id });
    for (const item of folderTargets) await moveFolder(item.id, folder.id);
    clearSelection();
    setEditingFolder({ id: folder.id, name: folder.name });
    toast(t('files.folderCreated'));
  };

  const saveFolderName = async () => {
    const current = editingFolder;
    setEditingFolder(null);
    const name = current?.name.trim() ?? '';
    if (!current || !name) return;
    await renameFolder(current.id, name);
  };

  const updateFileLook = async (
    file: WorkspaceFile,
    patch: Record<string, unknown | null>,
  ) => {
    await updateFileMeta(file.id, patch);
  };

  const startRename = (file: WorkspaceFile) => {
    setContextMenu(null);
    setIconEditor(null);
    setRenamingFile({ id: file.id, name: file.name });
  };

  const commitRename = async () => {
    const current = renamingFile;
    setRenamingFile(null);
    const name = current?.name.trim() ?? '';
    if (!current || !name) return;
    const file = files?.find((item) => item.id === current.id);
    if (!file || file.name === name) return;
    await renameFile(current.id, name);
    toast(t('files.renamed'));
  };

  const openContextMenu = (
    event: React.MouseEvent,
    file: WorkspaceFile | null = null,
    folder: WorkspaceFolder | null = null,
  ) => {
    const target = event.target as Element;
    if (target.closest('.file-icon-popover')) return;
    /* Empty areas get the background menu, except on the page chrome. */
    if (
      !file &&
      !folder &&
      target.closest(
        'input, textarea, select, .files-top, .lib-toolbar, .files-path-bar, .files-selection-bar, .files-list-head',
      )
    )
      return;
    event.preventDefault();
    if (file || folder) event.stopPropagation();
    const height = folder ? 136 : file ? 380 : 124;
    setIconEditor(null);
    setContextMenu({
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - 222)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - height)),
      file,
      folder,
    });
  };

  const setFileClipboard = (mode: 'copy' | 'cut', fileIds: string[]) => {
    if (!fileIds.length) return;
    setClipboard({ mode, fileIds });
    setContextMenu(null);
    toast(mode === 'copy' ? t('files.copied') : t('files.cutDone'));
  };

  const duplicateFiles = async (targets: WorkspaceFile[]) => {
    setContextMenu(null);
    const used = new Set((files ?? []).map((item) => item.name));
    for (const file of targets) {
      await createFile({
        app: file.app,
        name: copyName(file.name, used),
        kind: file.kind,
        folderId: file.folderId ?? null,
        data: cloneData(file.data),
        meta: file.meta ? cloneData(file.meta) : undefined,
      });
    }
    toast(t('files.duplicated'));
  };

  const moveFilesToFolder = async (ids: string[], folderId: string | null) => {
    setDraggingFile(null);
    setDropFolder(null);
    let moved = 0;
    for (const id of ids) {
      const file = files?.find((item) => item.id === id) ?? (await getFile(id));
      if (!file || (file.folderId ?? null) === folderId) continue;
      await putFile({ ...file, folderId });
      moved += 1;
    }
    if (moved) {
      clearSelection();
      toast(t('files.moved'));
    }
  };

  const startFileDrag = (event: React.DragEvent, file: WorkspaceFile) => {
    /* Grabbing one item of a selection drags the whole selection. */
    const ids =
      selectedSet.has(fileKey(file.id)) && selectedFiles.length
        ? selectedFiles.map((item) => item.id)
        : [file.id];
    setDraggingFile(file.id);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-yuga-files', JSON.stringify(ids));
    event.dataTransfer.setData('application/x-yuga-file', file.id);
    event.dataTransfer.setData('text/plain', file.id);
  };

  const endFileDrag = () => {
    setDraggingFile(null);
    setDropFolder(null);
    try {
      if (window.parent !== window) {
        window.parent.postMessage({ type: 'yuga:file-drag-end' }, window.location.origin);
      }
    } catch {
      /* cross-frame messaging may be blocked in unusual hosts */
    }
  };

  /* Dropping a file on another Files tab in the desk hands it to this frame. */
  useEffect(() => {
    const onDeskDrop = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; ids?: unknown } | null;
      if (data?.type !== 'yuga:files-drop' || !Array.isArray(data.ids)) return;
      const ids = data.ids.filter((id): id is string => typeof id === 'string');
      if (!ids.length) return;
      void moveFilesToFolder(ids, currentFolder?.id ?? null);
    };
    window.addEventListener('message', onDeskDrop);
    return () => window.removeEventListener('message', onDeskDrop);
  }, [currentFolder, files]);

  const dropOnFolder = (event: React.DragEvent, folderId: string | null) => {
    let ids: string[] = [];
    const raw = event.dataTransfer.getData('application/x-yuga-files');
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed))
          ids = parsed.filter((id): id is string => typeof id === 'string');
      } catch {
        /* malformed payload: fall back to the single id below */
      }
    }
    if (!ids.length) {
      const single =
        event.dataTransfer.getData('application/x-yuga-file') ||
        event.dataTransfer.getData('text/plain') ||
        draggingFile;
      if (single) ids = [single];
    }
    if (!ids.length) return;
    event.preventDefault();
    event.stopPropagation();
    void moveFilesToFolder(ids, folderId);
  };

  const pasteClipboard = async () => {
    if (!clipboard) return;
    setContextMenu(null);
    const sources = clipboard.fileIds
      .map((id) => files?.find((file) => file.id === id))
      .filter((file): file is WorkspaceFile => Boolean(file));
    if (!sources.length) {
      setClipboard(null);
      return;
    }
    const targetFolderId = currentFolder?.id ?? null;
    const targetFiles = (files ?? []).filter(
      (file) => (file.folderId ?? null) === targetFolderId,
    );
    if (clipboard.mode === 'cut') {
      const moving = sources.filter((file) => (file.folderId ?? null) !== targetFolderId);
      for (const source of moving) await putFile({ ...source, folderId: targetFolderId });
      setClipboard(null);
      toast(moving.length ? t('files.moved') : t('files.alreadyHere'));
      return;
    }
    const used = new Set(targetFiles.map((file) => file.name));
    for (const source of sources) {
      let name = source.name;
      if (used.has(name)) name = copyName(name, used);
      else used.add(name);
      await createFile({
        app: source.app,
        name,
        kind: source.kind,
        folderId: targetFolderId,
        data: cloneData(source.data),
        meta: source.meta ? cloneData(source.meta) : undefined,
      });
    }
    toast(t('files.pasted'));
  };

  const removeFolder = async (folder: WorkspaceFolder) => {
    setPendingFolderDelete(null);
    await deleteFolder(folder.id);
    if (currentFolder?.id === folder.id) setFolderFilter(folder.parentId ?? null);
    toast(t('files.folderDeleted'));
  };

  useEffect(() => {
    if (!iconEditor) return;
    const close = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-file-icon-editor]')) return;
      setIconEditor(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIconEditor(null);
    };
    /* pointerdown, not mousedown: the page swallows mouse events when a
       selection rectangle starts, which would keep the popover open. */
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [iconEditor]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('.files-context-menu')) return;
      setContextMenu(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [contextMenu]);

  const enterCreated = async (file: WorkspaceFile, path: string) => {
    if (currentFolder) await putFile({ ...file, folderId: currentFolder.id });
    navigate(path);
  };

  const create = async (
    kind: 'page' | 'canvas' | 'pics' | 'vid' | 'map' | 'form' | 'code',
  ) => {
    if (kind === 'code') {
      const file = await createCodeFile();
      await enterCreated(file, `/code/${file.id}`);
      return;
    }
    if (kind === 'vid') {
      const file = await createVidFile();
      await enterCreated(file, `/vid/${file.id}`);
      return;
    }
    if (kind === 'pics') {
      const file = await createPicsFile();
      await enterCreated(file, `/pix/${file.id}`);
      return;
    }
    if (kind === 'map') {
      const file = await createMapFile();
      await enterCreated(file, `/map/${file.id}`);
      return;
    }
    if (kind === 'form') {
      const file = await createFormFile();
      await enterCreated(file, `/form/${file.id}`);
      return;
    }
    const file = await createDocFile(kind);
    await enterCreated(file, kind === 'page' ? `/text/${file.id}` : `/canvas/${file.id}`);
  };
  const rows = files ?? [];
  const activeFolderId = currentFolder?.id ?? null;

  /* The Yuga app was one chip; its four areas get their own compact chip. */
  const yugaChips = [
    {
      id: 'cal' as const,
      label: 'CAL',
      title: tr('Kalender'),
      icon: CalendarDays,
      count: rows.filter(
        (file) => file.app === 'yuga' && file.kind === 'appointment',
      ).length,
    },
    {
      id: 'task' as const,
      label: 'TASK',
      title: tr('Tasks'),
      icon: CheckSquare,
      count: rows.filter((file) => file.app === 'yuga' && file.kind === 'task').length,
    },
    {
      id: 'db' as const,
      label: 'DB',
      title: tr('Datenbanken'),
      icon: Database,
      count: rows.filter((file) =>
        databases.some((database) =>
          database.tables.some((table) =>
            table.entries.some((entry) => entry.fileIds.includes(file.id)),
          ),
        ),
      ).length,
    },
    {
      id: 'mail' as const,
      label: 'MAIL',
      title: tr('E-Mail'),
      icon: Mail,
      count: rows.filter((file) =>
        mailAttachments.includes(file.name.toLowerCase()),
      ).length,
    },
  ];

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const mailNames = new Set(mailAttachments);
    return (files ?? []).filter((file) => {
      if ((file.folderId ?? null) !== activeFolderId) return false;
      if (tagFilter) {
        const separator = tagFilter.indexOf(':');
        const tableId = tagFilter.slice(0, separator);
        const entryId = tagFilter.slice(separator + 1);
        const entry = databases
          .flatMap((database) => database.tables)
          .find((table) => table.id === tableId)
          ?.entries.find((item) => item.id === entryId);
        if (!entry || !entry.fileIds.includes(file.id)) return false;
      } else if (filter !== 'all') {
        if (filter === 'cal') {
          if (file.app !== 'yuga' || file.kind !== 'appointment') return false;
        } else if (filter === 'task') {
          if (file.app !== 'yuga' || file.kind !== 'task') return false;
        } else if (filter === 'db') {
          const linked = databases.some((database) =>
            database.tables.some((table) =>
              table.entries.some((entry) => entry.fileIds.includes(file.id)),
            ),
          );
          if (!linked) return false;
        } else if (filter === 'mail') {
          if (!mailNames.has(file.name.toLowerCase())) return false;
        } else if (file.app !== filter) {
          return false;
        }
      }
      return (
        !q || file.name.toLowerCase().includes(q) || file.kind.toLowerCase().includes(q)
      );
    });
  }, [files, query, filter, tagFilter, activeFolderId, databases, mailAttachments]);

  const shownFolders = useMemo(() => {
    if (filter !== 'all') return [];
    const q = query.trim().toLowerCase();
    return folders.filter(
      (folder) =>
        (folder.parentId ?? null) === activeFolderId &&
        (!q || folder.name.toLowerCase().includes(q)),
    );
  }, [activeFolderId, filter, query, folders]);

  /** Breadcrumb from the root down to the open folder. */
  const folderChain = useMemo(() => {
    const chain: WorkspaceFolder[] = [];
    const seen = new Set<string>();
    let current = currentFolder;
    while (current && !seen.has(current.id) && chain.length < 32) {
      seen.add(current.id);
      chain.unshift(current);
      const parentId = current.parentId ?? null;
      current = parentId ? folders.find((folder) => folder.id === parentId) : undefined;
    }
    return chain;
  }, [currentFolder, folders]);

  const toggleSort = (key: FilesSortKey) => {
    setSort((current) =>
      current.key === key
        ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'size' || key === 'modified' ? 'desc' : 'asc' },
    );
  };

  const sortedFiles = useMemo(() => {
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...shown].sort((a, b) => {
      const pinOrder = Number(pins.includes(b.id)) - Number(pins.includes(a.id));
      if (pinOrder) return pinOrder;
      if (sort.key === 'name') return compareNames(a.name, b.name) * dir;
      if (sort.key === 'type')
        return (compareNames(fileTypeLabel(a), fileTypeLabel(b)) || compareNames(a.name, b.name)) * dir;
      if (sort.key === 'size') return (fileBytes(a) - fileBytes(b)) * dir;
      return (a.updatedAt - b.updatedAt) * dir;
    });
  }, [shown, sort, pins]);

  const pinnedFiles = useMemo(
    () => sortedFiles.filter((file) => pins.includes(file.id)),
    [sortedFiles, pins],
  );
  const unpinnedFiles = useMemo(
    () => sortedFiles.filter((file) => !pins.includes(file.id)),
    [sortedFiles, pins],
  );

  const folderCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const file of files ?? []) {
      if (file.folderId) counts.set(file.folderId, (counts.get(file.folderId) ?? 0) + 1);
    }
    return counts;
  }, [files]);

  /** A folder's size is the sum of the files it contains. */
  const folderSizes = useMemo(() => {
    const sizes = new Map<string, number>();
    for (const file of files ?? []) {
      if (!file.folderId) continue;
      sizes.set(file.folderId, (sizes.get(file.folderId) ?? 0) + fileBytes(file));
    }
    return sizes;
  }, [files]);

  const sortedFolders = useMemo(() => {
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...shownFolders].sort((a, b) => {
      if (sort.key === 'size')
        return ((folderSizes.get(a.id) ?? 0) - (folderSizes.get(b.id) ?? 0)) * dir;
      if (sort.key === 'modified') return (a.updatedAt - b.updatedAt) * dir;
      return compareNames(a.name, b.name) * dir;
    });
  }, [shownFolders, sort, folderSizes]);

  const orderedKeys = useMemo(
    () => [
      ...pinnedFiles.map((file) => fileKey(file.id)),
      ...sortedFolders.map((folder) => folderKey(folder.id)),
      ...unpinnedFiles.map((file) => fileKey(file.id)),
    ],
    [pinnedFiles, sortedFolders, unpinnedFiles],
  );

  const fileCategoryTables = categoryTables(databases, 'files');
  /* Name of the active filter for the mobile tools button. */
  const activeFilterLabel = (() => {
    if (filter === 'all') return t('files.all');
    if (filter === 'trash') return t('files.trash');
    if (filter.startsWith('cat:')) {
      for (const { table: categoryTable } of fileCategoryTables) {
        const entry = categoryTable.entries.find(
          (item) => `cat:${categoryTable.id}:${item.id}` === filter,
        );
        if (entry) return entry.name;
      }
      return t('files.all');
    }
    const chip = yugaChips.find((item) => item.id === filter);
    if (chip) return chip.title;
    return appById(filter)?.name ?? t('files.all');
  })();
  const openConnections = (ids: string[]) => {
    setContextMenu(null);
    setConnectFiles(ids);
  };

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const selectedFiles = useMemo(
    () => (files ?? []).filter((file) => selectedSet.has(fileKey(file.id))),
    [files, selectedSet],
  );
  const selectedFolders = useMemo(
    () => folders.filter((folder) => selectedSet.has(folderKey(folder.id))),
    [folders, selectedSet],
  );

  const clearSelection = () => {
    setSelected([]);
    selectAnchor.current = null;
  };

  const selectItem = (event: React.MouseEvent, key: string) => {
    const additive = event.metaKey || event.ctrlKey;
    const anchor = selectAnchor.current;
    if (event.shiftKey && anchor && anchor !== key) {
      const from = orderedKeys.indexOf(anchor);
      const to = orderedKeys.indexOf(key);
      if (from >= 0 && to >= 0) {
        const range = orderedKeys.slice(Math.min(from, to), Math.max(from, to) + 1);
        setSelected(additive ? Array.from(new Set([...selected, ...range])) : range);
        return;
      }
    }
    if (additive) {
      setSelected((current) =>
        current.includes(key)
          ? current.filter((item) => item !== key)
          : [...current, key],
      );
      selectAnchor.current = key;
      return;
    }
    setSelected([key]);
    selectAnchor.current = key;
  };

  const startMarquee = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const target = event.target as Element;
    if (
      target.closest(
        '[data-select-key], button, input, select, a, .files-list-head, .files-top, .lib-toolbar, .files-path-bar, .files-selection-bar, .files-context-menu, .file-icon-popover',
      )
    )
      return;
    const container = event.currentTarget;
    const rect = container.getBoundingClientRect();
    const zoom = uiZoom();
    const x0 = (event.clientX - rect.left) / zoom;
    const y0 = (event.clientY - rect.top) / zoom;
    const additive = event.metaKey || event.ctrlKey || event.shiftKey;
    marqueeEl.current = container;
    marqueeOrigin.current = {
      left: rect.left,
      top: rect.top,
      zoom,
      x0,
      y0,
      base: additive ? selected : [],
    };
    if (!additive) clearSelection();
    setMarquee({ x: x0, y: y0, w: 0, h: 0 });
    event.preventDefault();
  };

  const marqueeActive = marquee !== null;
  useEffect(() => {
    if (!marqueeActive) return;
    const origin = marqueeOrigin.current;
    const container = marqueeEl.current;
    if (!origin || !container) return;
    const move = (event: PointerEvent) => {
      const x = (event.clientX - origin.left) / origin.zoom;
      const y = (event.clientY - origin.top) / origin.zoom;
      setMarquee({ x: origin.x0, y: origin.y0, w: x - origin.x0, h: y - origin.y0 });
      const left = Math.min(origin.x0, x);
      const right = Math.max(origin.x0, x);
      const top = Math.min(origin.y0, y);
      const bottom = Math.max(origin.y0, y);
      const hits: string[] = [];
      container.querySelectorAll<HTMLElement>('[data-select-key]').forEach((el) => {
        const box = el.getBoundingClientRect();
        const elLeft = (box.left - origin.left) / origin.zoom;
        const elRight = (box.right - origin.left) / origin.zoom;
        const elTop = (box.top - origin.top) / origin.zoom;
        const elBottom = (box.bottom - origin.top) / origin.zoom;
        if (elLeft < right && elRight > left && elTop < bottom && elBottom > top) {
          const key = el.dataset.selectKey;
          if (key) hits.push(key);
        }
      });
      setSelected(Array.from(new Set([...origin.base, ...hits])));
    };
    const end = () => {
      setMarquee(null);
      marqueeOrigin.current = null;
      marqueeEl.current = null;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
  }, [marqueeActive]);

  useEffect(() => {
    setSelected((current) => {
      const next = current.filter((key) => {
        const id = key.slice(key.indexOf(':') + 1);
        return key.startsWith('file:')
          ? (files ?? []).some((file) => file.id === id)
          : folders.some((folder) => folder.id === id);
      });
      return next.length === current.length ? current : next;
    });
  }, [files, folders]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest('input, textarea, [contenteditable="true"]')
      )
        return;
      if (event.key === 'Escape') {
        if (selected.length) clearSelection();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
        if (!orderedKeys.length) return;
        event.preventDefault();
        setSelected(orderedKeys);
        return;
      }
      if (event.key === 'F2') {
        const onlyFile =
          selectedFiles.length === 1 && selectedFolders.length === 0 ? selectedFiles[0] : null;
        const onlyFolder =
          selectedFolders.length === 1 && selectedFiles.length === 0 ? selectedFolders[0] : null;
        if (onlyFile) {
          event.preventDefault();
          setRenamingFile({ id: onlyFile.id, name: onlyFile.name });
        } else if (onlyFolder) {
          event.preventDefault();
          setEditingFolder({ id: onlyFolder.id, name: onlyFolder.name });
        }
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && selected.length) {
        event.preventDefault();
        setPendingBulkDelete(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [orderedKeys, selected.length, selectedFiles, selectedFolders]);

  const pinSelection = () => {
    const ids = selectedFiles.map((file) => file.id);
    if (!ids.length) return;
    const allPinned = ids.every((id) => pins.includes(id));
    writePins(
      allPinned
        ? pins.filter((pin) => !ids.includes(pin))
        : Array.from(new Set([...pins, ...ids])),
    );
  };

  const exportSelection = () => {
    selectedFiles.forEach((file) => exportJson(file));
  };

  const copySelection = () => setFileClipboard('copy', selectedFiles.map((file) => file.id));

  const cutSelection = () => setFileClipboard('cut', selectedFiles.map((file) => file.id));

  const duplicateSelection = () => void duplicateFiles(selectedFiles);

  const renameSelection = () => {
    if (selectedFolders.length === 1 && selectedFiles.length === 0) {
      const folder = selectedFolders[0];
      setEditingFolder({ id: folder.id, name: folder.name });
      return;
    }
    if (selectedFiles.length === 1 && selectedFolders.length === 0) {
      const file = selectedFiles[0];
      setRenamingFile({ id: file.id, name: file.name });
    }
  };

  const moveSelectionToNewFolder = () =>
    void moveToNewFolder(selectedFiles, selectedFolders);

  const deleteSelection = async () => {
    setPendingBulkDelete(false);
    const fileIds = selectedFiles.map((file) => file.id);
    const folderIds = selectedFolders.map((folder) => folder.id);
    for (const id of fileIds) await trashFile(id);
    for (const id of folderIds) await deleteFolder(id);
    if (currentFolder && folderIds.includes(currentFolder.id)) setFolderFilter(null);
    clearSelection();
    toast(t('files.deletedCount', { count: fileIds.length + folderIds.length }));
  };

  const visibleIcons = useMemo(() => {
    const q = iconQuery.trim().toLowerCase();
    if (!q) return FILE_ICON_OPTIONS;
    return FILE_ICON_OPTIONS.filter((option) =>
      `${option.label} ${option.id}`.toLowerCase().includes(q),
    );
  }, [iconQuery]);

  const size = rows.reduce((sum, f) => sum + JSON.stringify(f.data).length, 0);

  const open = (file: WorkspaceFile) => {
    const path = filePath(file);
    if (path) navigate(path);
  };

  const remove = async (file: WorkspaceFile) => {
    setPendingDelete(null);
    await trashFile(file.id);
    toast(t('files.deleted'));
  };

  /* Trash ------------------------------------------------------------------
   * Deleted files rest here until they are restored or removed for good.
   */
  const restoreFromTrash = async (file: WorkspaceFile) => {
    await restoreFile(file.id);
    toast(t('files.restored'));
  };

  const destroyFromTrash = async (file: WorkspaceFile) => {
    await deleteFile(file.id);
    toast(t('files.deletedForever'));
  };

  const clearTrash = async () => {
    setEmptyTrashOpen(false);
    await emptyTrash();
    toast(t('files.deletedForever'));
  };

  /** Non-JSON imports: image → Pix, video → Trax, DOCX/ODT/PDF → Dox. */
  const importOther = async (f: File) => {
    const kind = importKindOf(f);
    try {
      if (kind === 'image') {
        const { name, data } = await imageToPics(f);
        const created = await createFile<PicsDoc>({
          app: 'pics',
          name,
          kind: 'pics.image',
          data,
          meta: { imported: true, hasImage: true, excerpt: picsExcerpt(data) },
        });
        toast(tr(`Bild importiert: ${f.name}`));
        navigate(`/pics/${created.id}`);
        return;
      }
      if (kind === 'video') {
        const { name, data } = await videoToVid(f);
        const created = await createFile<VidDoc>({
          app: 'vid',
          name,
          kind: 'vid.project',
          data,
          meta: { imported: true, clips: data.clips.length, excerpt: vidExcerpt(data) },
        });
        toast(tr(`Video importiert: ${f.name}`));
        navigate(`/vid/${created.id}`);
        return;
      }
      const parsed =
        kind === 'docx'
          ? await docxToDoc(f)
          : kind === 'odt'
            ? await odtToDoc(f)
            : kind === 'pdf'
              ? await pdfToDoc(f)
              : null;
      if (!parsed) {
        toast(t('files.importFailed'), 'error');
        return;
      }
      const created = await createFile<Doc>({
        app: 'text',
        name: parsed.name,
        kind: 'text.page',
        data: parsed.data,
        meta: { imported: true, mode: 'page', excerpt: docExcerpt(parsed.data) },
      });
      toast(tr(`Dokument importiert: ${f.name}`));
      navigate(`/text/${created.id}`);
    } catch (error) {
      toast(error instanceof Error ? error.message : t('files.importFailed'), 'error');
    }
  };

  const importFile = (f: File) => {
    if (importKindOf(f) !== 'json') {
      void importOther(f);
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as {
          name?: string;
          kind?: string;
          document?: Doc;
          data?: unknown;
          deck?: unknown;
          app?: string;
        };
        if (parsed.app === 'stage') {
          const doc = stageDeckToCanvas(parsed.deck ?? parsed.data);
          if (doc) {
            const created = await createFile<Doc>({
              app: 'canvas',
              name: (parsed.name || f.name.replace(/\.json$/i, '') || 'Import').replace(
                / Kopie$/,
                '',
              ),
              kind: 'canvas.doc',
              data: doc,
              meta: { imported: true, mode: 'canvas', excerpt: docExcerpt(doc) },
            });
            toast(t('files.canvasImported'));
            navigate(`/canvas/${created.id}`);
            return;
          }
        }
        if (parsed.app === 'vector' && parsed.data) {
          const doc = vectorDocToCanvas(parsed.data);
          if (doc) {
            const created = await createFile<Doc>({
              app: 'canvas',
              name: (parsed.name || f.name.replace(/\.json$/i, '') || t('files.graphic')).replace(
                / Kopie$/,
                '',
              ),
              kind: 'canvas.doc',
              data: doc,
              meta: { imported: true, mode: 'canvas', excerpt: docExcerpt(doc) },
            });
            toast(t('files.canvasImported'));
            navigate(`/canvas/${created.id}`);
            return;
          }
        }
        if (
          parsed.app === 'pics' &&
          parsed.data &&
          typeof (parsed.data as PicsDoc).src === 'string'
        ) {
          const data = parsed.data as PicsDoc;
          const created = await createFile<PicsDoc>({
            app: 'pics',
            name: (parsed.name || f.name.replace(/\.json$/i, '') || t('files.image')).replace(
              / Kopie$/,
              '',
            ),
            kind: 'pics.image',
            data,
            meta: { imported: true, excerpt: picsExcerpt(data) },
          });
          toast(t('files.imageImported'));
          navigate(`/pics/${created.id}`);
          return;
        }
        if (
          parsed.app === 'map' &&
          parsed.data &&
          (parsed.data as MapDoc).center
        ) {
          const data: MapDoc = { ...createMapDoc(), ...(parsed.data as MapDoc) };
          const created = await createFile<MapDoc>({
            app: 'map',
            name: (parsed.name || f.name.replace(/\.json$/i, '') || t('files.map')).replace(
              / Kopie$/,
              '',
            ),
            kind: 'map.map',
            data,
            meta: { imported: true, excerpt: mapExcerpt(data) },
          });
          toast(t('files.mapImported'));
          navigate(`/map/${created.id}`);
          return;
        }
        if (
          parsed.app === 'code' &&
          parsed.data &&
          typeof (parsed.data as CodeDoc).content === 'string'
        ) {
          const doc = normalizeCodeDoc(parsed.data as CodeDoc);
          const created = await createFile<CodeDoc>({
            app: 'code',
            name: (parsed.name || f.name.replace(/\.json$/i, '') || 'main.py').replace(
              / Kopie$/,
              '',
            ),
            kind: 'code.file',
            data: doc,
            meta: { imported: true, excerpt: codeExcerpt(doc) },
          });
          toast(t('files.codeImported'));
          navigate(`/code/${created.id}`);
          return;
        }
        const data = parsed.document ?? (parsed.data as Doc | undefined);
        if (!data) throw new Error('no data');
        const isCanvas = data.mode === 'canvas';
        const app = isCanvas ? 'canvas' : 'text';
        const created = await createFile<Doc>({
          app,
          name: (parsed.name || f.name.replace(/\.json$/i, '') || 'Import').replace(
            / Kopie$/,
            '',
          ),
          kind: isCanvas ? 'canvas.doc' : 'text.page',
          data,
          meta: { imported: true, mode: data.mode, excerpt: docExcerpt(data) },
        });
        toast(isCanvas ? t('files.canvasImported') : t('files.documentImported'));
        navigate(`/${app}/${created.id}`);
      } catch {
        toast(t('files.importFailed'), 'error');
      }
    };
    reader.readAsText(f);
  };

  const fileSize = (file: WorkspaceFile) => formatBytes(fileBytes(file));

  /** Shared icon/color editor body for files, selections and folders. */
  const renderIconPopover = (
    currentIcon: string,
    currentColor: string,
    apply: (patch: { icon?: string | null; iconColor?: string | null }) => void,
  ) => {
    return (
      <div
        className="file-icon-popover"
        onMouseDown={(event) => event.stopPropagation()}
        onContextMenu={(event) => event.stopPropagation()}
      >
        <div className="file-icon-popover-head">
          <span>{t('files.icon')}</span>
          <span className="file-icon-popover-actions">
            <button
              className="iconbtn"
              onClick={() => apply({ icon: null, iconColor: null })}
              title={t('files.resetIcon')}
              aria-label={t('files.resetIcon')}
            >
              <RotateCcw size={11} />
            </button>
            <button
              className="iconbtn"
              onClick={() => setIconEditor(null)}
              title={t('files.close')}
              aria-label={t('files.close')}
            >
              <X size={11} />
            </button>
          </span>
        </div>
        <label className="file-icon-search">
          <Search size={11} />
          <input
            className="field"
            value={iconQuery}
            onChange={(event) => setIconQuery(event.target.value)}
            placeholder={t('files.searchIcons')}
            aria-label={t('files.searchIcons')}
          />
        </label>
        <div className="file-icon-grid">
                        {visibleIcons.map((option) => {
                const Icon = option.Icon;
                const selected = currentIcon === option.id;
                return (
                  <button
                    key={option.id}
                    className={`file-icon-choice ${selected ? 'active' : ''}`}
                    onClick={() => apply({ icon: option.id })}
                title={option.label}
                aria-label={option.label}
                aria-pressed={selected}
              >
                <Icon size={15} />
              </button>
            );
          })}
          {visibleIcons.length === 0 && (
            <span className="file-icon-empty">{t('files.noIcons')}</span>
          )}
        </div>
        <div className="file-icon-color">
          <span>{t('files.iconColor')}</span>
          <ColorPicker
            value={currentColor}
            showVariables={false}
            onChange={(color) => apply({ iconColor: color })}
          />
        </div>
      </div>
    );
  };

  const renderFileIconPopover = (targets: WorkspaceFile[]) => {
    const primary = targets[0];
    if (!primary) return null;
    const app = appById(primary.app);
    return renderIconPopover(
      fileIconKey(primary),
      fileIconColor(primary, app?.accent ?? '#F5B23D'),
      (patch) => {
        for (const item of targets) void updateFileLook(item, patch);
      },
    );
  };

  const folderAccent = appById('files')?.accent ?? '#F5B23D';
  /** Folder glyphs reuse the file icon set, defaulting to the folder symbol. */
  const folderLook = (folder: WorkspaceFolder) => ({
    app: 'files' as const,
    kind: folder.kind,
    meta: {
      icon:
        folder.icon ??
        (folder.kind === 'calendar'
          ? 'calendar'
          : folder.kind === 'database'
            ? 'database'
            : undefined),
      iconColor: folder.iconColor,
    } as Record<string, unknown>,
  });
  const folderTint = (folder: WorkspaceFolder) => folder.iconColor ?? folderAccent;

  /** Icon/colour editor for a mixed selection: files and folders alike. */
  const renderSelectionIconPopover = () => {
    const file = selectedFiles[0];
    const folder = selectedFolders[0];
    if (!file && !folder) return null;
    const currentIcon = file
      ? fileIconKey(file)
      : folder.icon && FILE_ICON_MAP[folder.icon]
        ? folder.icon
        : 'folder';
    const currentColor = file
      ? fileIconColor(file, appById(file.app)?.accent ?? folderAccent)
      : folderTint(folder);
    return renderIconPopover(currentIcon, currentColor, (patch) => {
      for (const item of selectedFiles) void updateFileLook(item, patch);
      for (const item of selectedFolders) void updateFolderMeta(item.id, patch);
    });
  };

  const renderFolderIconPopover = (folder: WorkspaceFolder) =>
    renderIconPopover(
      folder.icon && FILE_ICON_MAP[folder.icon] ? folder.icon : 'folder',
      folderTint(folder),
      (patch) => void updateFolderMeta(folder.id, patch),
    );

  const renderIconControl = (
    file: WorkspaceFile,
    size: number,
    iconSize: number,
    variant: 'list' | 'grid',
  ) => {
    const app = appById(file.app);
    const open = iconEditor === file.id;
    return (
      <span
        className={`files-glyph-wrap ${variant === 'grid' ? 'files-card-glyph-wrap' : ''}`}
        data-file-icon-editor
        onClick={(event) => event.stopPropagation()}
      >
        <button
          className={`app-glyph files-glyph-btn ${
            variant === 'grid' ? 'files-card-glyph-btn' : ''
          }`}
          style={{
            ['--app-accent' as string]: app?.accent,
            ['--app-soft' as string]: app?.accentSoft,
            width: size,
            height: size,
          }}
          onClick={(event) => {
            event.stopPropagation();
            const opening = !open;
            setIconEditor(opening ? file.id : null);
            if (opening) {
              setIconQuery('');
              setContextMenu(null);
            }
          }}
          title={t('files.changeIcon')}
          aria-label={t('files.changeIcon')}
          aria-expanded={open}
        >
          <FileGlyph file={file} size={iconSize} />
        </button>
        {open && renderFileIconPopover([file])}
      </span>
    );
  };

  const sortHeader = (key: FilesSortKey, label: string, className = '') => (
    <button
      type="button"
      className={`files-sort ${sort.key === key ? 'active' : ''} ${className}`.trim()}
      onClick={() => toggleSort(key)}
      title={label}
    >
      <span>{label}</span>
      {sort.key === key &&
        (sort.dir === 'asc' ? <ArrowUp size={10} /> : <ArrowDown size={10} />)}
    </button>
  );

  const exportJson = (file: WorkspaceFile) => {
    setContextMenu(null);
    download(slugify(file.name) + '.json', JSON.stringify(file, null, 2), 'application/json');
  };

  const renderFolderRow = (folder: WorkspaceFolder) => {
    const count = folderCounts.get(folder.id) ?? 0;
    const editing = editingFolder?.id === folder.id;
    return (
      <div
        key={folder.id}
        className={`files-row files-row-folder ${
          dropFolder === folder.id ? 'drop-target' : ''
        } ${selectedSet.has(folderKey(folder.id)) ? 'is-selected' : ''} ${
          iconEditor === folderKey(folder.id) ? 'has-icon-popover' : ''
        }`}
        data-select-key={folderKey(folder.id)}
        onDragOver={(event) => {
          if (!draggingFile && !isFileDrag(event.dataTransfer)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          setDropFolder(folder.id);
        }}
        onDragLeave={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node)) return;
          setDropFolder((current) => (current === folder.id ? null : current));
        }}
        onDrop={(event) => dropOnFolder(event, folder.id)}
        onClick={(event) => selectItem(event, folderKey(folder.id))}
        onDoubleClick={() => {
          /* A database folder opens its app; other folders open their files. */
          if (folder.kind === 'database') navigate('/yuga/databases');
          else setFolderFilter(folder.id);
        }}
        onContextMenu={(event) => openContextMenu(event, null, folder)}
      >
        <span className="files-folder-glyph" data-file-icon-editor>
          <button
            className="files-folder-btn"
            style={{ color: folderTint(folder) }}
            onClick={(event) => {
              event.stopPropagation();
              const opening = iconEditor !== folderKey(folder.id);
              setIconEditor(opening ? folderKey(folder.id) : null);
              if (opening) {
                setIconQuery('');
                setContextMenu(null);
              }
            }}
            title={t('files.changeIcon')}
            aria-label={t('files.changeIcon')}
            aria-expanded={iconEditor === folderKey(folder.id)}
          >
            <FolderShape />
            <span className="files-folder-symbol">
              <FileGlyph file={folderLook(folder)} size={12} />
            </span>
          </button>
          {count > 0 && <span className="files-folder-count">{count}</span>}
          {iconEditor === folderKey(folder.id) && renderFolderIconPopover(folder)}
        </span>
        <div className="files-name-cell">
          {editing ? (
            <input
              className="field files-rename-input"
              autoFocus
              value={editingFolder.name}
              onClick={(event) => event.stopPropagation()}
              onChange={(event) =>
                setEditingFolder({ id: folder.id, name: event.target.value })
              }
              onBlur={() => void saveFolderName()}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur();
                if (event.key === 'Escape') setEditingFolder(null);
              }}
              aria-label={t('files.folderName')}
            />
          ) : (
            <div className="truncate files-name-text">{folder.name}</div>
          )}
        </div>
        <span className="mono truncate files-type">{folderTypeName(folder)}</span>
        <span className="mono files-size">{formatBytes(folderSizes.get(folder.id) ?? 0)}</span>
        <span className="mono files-date">{formatDate(folder.updatedAt)}</span>
        <span />
      </div>
    );
  };

  const renderFolderCard = (folder: WorkspaceFolder) => {
    const count = folderCounts.get(folder.id) ?? 0;
    const editing = editingFolder?.id === folder.id;
    return (
      <div
        key={folder.id}
        className={`files-card files-card-folder ${
          dropFolder === folder.id ? 'drop-target' : ''
        } ${selectedSet.has(folderKey(folder.id)) ? 'is-selected' : ''} ${
          iconEditor === folderKey(folder.id) ? 'has-icon-popover' : ''
        }`}
        data-select-key={folderKey(folder.id)}
        onDragOver={(event) => {
          if (!draggingFile && !isFileDrag(event.dataTransfer)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          setDropFolder(folder.id);
        }}
        onDragLeave={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node)) return;
          setDropFolder((current) => (current === folder.id ? null : current));
        }}
        onDrop={(event) => dropOnFolder(event, folder.id)}
        onClick={(event) => selectItem(event, folderKey(folder.id))}
        onDoubleClick={() => {
          /* A database folder opens its app; other folders open their files. */
          if (folder.kind === 'database') navigate('/yuga/databases');
          else setFolderFilter(folder.id);
        }}
        onContextMenu={(event) => openContextMenu(event, null, folder)}
      >
        <span className="files-card-art files-card-folder-art" data-file-icon-editor>
          <button
            className="files-folder-btn files-card-folder-btn"
            style={{ color: folderTint(folder) }}
            onClick={(event) => {
              event.stopPropagation();
              const opening = iconEditor !== folderKey(folder.id);
              setIconEditor(opening ? folderKey(folder.id) : null);
              if (opening) {
                setIconQuery('');
                setContextMenu(null);
              }
            }}
            title={t('files.changeIcon')}
            aria-label={t('files.changeIcon')}
            aria-expanded={iconEditor === folderKey(folder.id)}
          >
            <FolderShape />
            <span className="files-folder-symbol">
              <FileGlyph file={folderLook(folder)} size={20} />
            </span>
          </button>
          {count > 0 && <span className="files-folder-count">{count}</span>}
          {iconEditor === folderKey(folder.id) && renderFolderIconPopover(folder)}
        </span>
        {editing ? (
          <input
            className="field files-rename-input"
            autoFocus
            value={editingFolder.name}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) =>
              setEditingFolder({ id: folder.id, name: event.target.value })
            }
            onBlur={() => void saveFolderName()}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
              if (event.key === 'Escape') setEditingFolder(null);
            }}
            aria-label={t('files.folderName')}
          />
        ) : (
          <div className="truncate files-card-name">{folder.name}</div>
        )}
      </div>
    );
  };

  const renderFileRow = (file: WorkspaceFile) => {
    const cut = clipboard?.mode === 'cut' && clipboard.fileIds.includes(file.id);
    const renaming = renamingFile?.id === file.id;
    return (
      <div
        key={file.id}
        className={`files-row ${cut ? 'is-cut' : ''} ${
          draggingFile !== null && selectedSet.has(fileKey(file.id)) ? 'is-dragging' : ''
        } ${selectedSet.has(fileKey(file.id)) ? 'is-selected' : ''} ${
          iconEditor === file.id ? 'has-icon-popover' : ''
        }`}
        data-select-key={fileKey(file.id)}
        draggable
        onDragStart={(event) => startFileDrag(event, file)}
        onDragEnd={endFileDrag}
        onClick={(event) => selectItem(event, fileKey(file.id))}
        onDoubleClick={() => open(file)}
        onContextMenu={(event) => openContextMenu(event, file)}
      >
        {renderIconControl(file, 26, 13, 'list')}
        <div className="files-name-cell">
          {renaming ? (
            <input
              className="field files-rename-input"
              autoFocus
              value={renamingFile.name}
              onChange={(event) =>
                setRenamingFile({ id: file.id, name: event.target.value })
              }
              onBlur={() => void commitRename()}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur();
                if (event.key === 'Escape') setRenamingFile(null);
              }}
              aria-label={t('files.rename')}
            />
          ) : (
            <button
              className="files-name-button"
              onPointerEnter={() => {
                const path = filePath(file);
                if (path) preloadRoute(path);
              }}
              onFocus={() => {
                const path = filePath(file);
                if (path) preloadRoute(path);
              }}
              onClick={(event) => {
                event.stopPropagation();
                selectItem(event, fileKey(file.id));
              }}
              onDoubleClick={(event) => {
                event.stopPropagation();
                open(file);
              }}
            >
              <div className="truncate files-name-text">{file.name}</div>
            </button>
          )}
          {fileCategoryTables.length > 0 && (
            <span className="files-row-tags">
              {fileCategoryTables.map(({ table: categoryTable }) => (
                <DbChip
                  key={categoryTable.id}
                  entry={fileCategory(file, categoryTable)}
                  small
                />
              ))}
            </span>
          )}
        </div>
        <span className="mono truncate files-type">{fileTypeLabel(file)}</span>
        <span className="mono files-size">{fileSize(file)}</span>
        <span className="mono files-date">{formatDate(file.updatedAt)}</span>
        <span className="files-pin">
          {pins.includes(file.id) && <Pin size={12} fill="currentColor" />}
        </span>
      </div>
    );
  };

  const renderFileCard = (file: WorkspaceFile) => {
    const app = appById(file.app);
    const cut = clipboard?.mode === 'cut' && clipboard.fileIds.includes(file.id);
    const renaming = renamingFile?.id === file.id;
    return (
      <div
        key={file.id}
        className={`files-card files-card-file ${cut ? 'is-cut' : ''} ${
          draggingFile !== null && selectedSet.has(fileKey(file.id)) ? 'is-dragging' : ''
        } ${selectedSet.has(fileKey(file.id)) ? 'is-selected' : ''} ${
          iconEditor === file.id ? 'has-icon-popover' : ''
        }`}
        data-select-key={fileKey(file.id)}
        draggable
        onDragStart={(event) => startFileDrag(event, file)}
        onDragEnd={endFileDrag}
        onClick={(event) => selectItem(event, fileKey(file.id))}
        onDoubleClick={() => open(file)}
        onContextMenu={(event) => openContextMenu(event, file)}
      >
        <div
          className="files-card-actions"
          onClick={(event) => event.stopPropagation()}
        >
          <button
            className={`iconbtn ${pins.includes(file.id) ? 'active' : ''}`}
            onClick={() => togglePin(file.id)}
            title={pins.includes(file.id) ? t('files.unpin') : t('files.pin')}
            aria-pressed={pins.includes(file.id)}
          >
            <Pin fill={pins.includes(file.id) ? 'currentColor' : 'none'} />
          </button>
        </div>
        {renderIconControl(file, 48, 24, 'grid')}
        {renaming ? (
          <input
            className="field files-rename-input"
            autoFocus
            value={renamingFile.name}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) =>
              setRenamingFile({ id: file.id, name: event.target.value })
            }
            onBlur={() => void commitRename()}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
              if (event.key === 'Escape') setRenamingFile(null);
            }}
            aria-label={t('files.rename')}
          />
        ) : (
          <div className="truncate files-card-name">{file.name}</div>
        )}
        {fileCategoryTables.length > 0 && (
          <div className="files-card-tags">
            {fileCategoryTables.map(({ table: categoryTable }) => (
              <DbChip
                key={categoryTable.id}
                entry={fileCategory(file, categoryTable)}
                small
              />
            ))}
          </div>
        )}
        <div className="mono truncate files-card-meta">
          {app?.name} · {fileSize(file)}
        </div>
      </div>
    );
  };

  const selectionPinned =
    selectedFiles.length > 0 && selectedFiles.every((file) => pins.includes(file.id));

  const marqueeBox = marquee ? (
    <div
      className="files-marquee"
      style={{
        left: Math.min(marquee.x, marquee.x + marquee.w),
        top: Math.min(marquee.y, marquee.y + marquee.h),
        width: Math.abs(marquee.w),
        height: Math.abs(marquee.h),
      }}
    />
  ) : null;

  const emptyState = (
    <div className="lib-empty files-empty">
      <FolderOpen size={20} style={{ margin: '0 auto 12px' }} />
      {currentFolder
        ? t('files.emptyFolder')
        : rows.length === 0
          ? t('files.noFiles')
          : t('files.noFiltered')}
    </div>
  );

  return (
    <main
      className={`fit-page files-page ${toolsOpen ? 'tools-open' : ''}`}
      ref={marqueeEl}
      onPointerDown={startMarquee}
      onContextMenu={openContextMenu}
      onDragOver={(event) => {
        if (draggingFile || isFileDrag(event.dataTransfer)) return;
        if (!Array.from(event.dataTransfer.types).includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        setFileDragActive(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node)) return;
        setFileDragActive(false);
      }}
      onDrop={(event) => {
        if (draggingFile || isFileDrag(event.dataTransfer)) return;
        event.preventDefault();
        setFileDragActive(false);
        const dropped = event.dataTransfer.files?.[0];
        if (dropped) importFile(dropped);
      }}
    >
      <div className="files-top">
        <div className="files-mobile-row">
          <button
            type="button"
            className={`files-mobile-tools ${toolsOpen ? 'open' : ''}`}
            aria-expanded={toolsOpen}
            aria-label={t('files.filters')}
            title={t('files.filters')}
            onClick={() => setToolsOpen((open) => !open)}
          >
            <SlidersHorizontal size={13} />
            <span>{activeFilterLabel}</span>
            <ChevronDown size={11} />
          </button>
          {!toolsOpen && (
            <div className="search files-mobile-search">
              <Search
                size={14}
                style={{ position: 'absolute', left: 9, top: 9, color: 'var(--muted)' }}
              />
              <input
                className="field"
                style={{ paddingLeft: 30 }}
                placeholder={t('files.search')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          )}
        </div>
        <div className="files-chips">
          <div className="chip-split">
            <button
              className={`chip chip-filter ${filter === 'all' ? 'active' : ''}`}
              onClick={() => chooseFilter('all')}
            >
              <FolderOpen size={11} style={{ color: 'var(--accent)' }} />
              {t('files.all')} <span style={{ color: 'var(--accent)' }}>{rows.length}</span>
            </button>
            <button
              className={`chip chip-add ${filter === 'all' ? 'active' : ''}`}
              onClick={() => void newFolderHere()}
              title={t('files.newFolder')}
              aria-label={t('files.newFolder')}
            >
              <Plus size={11} />
            </button>
          </div>
          {/* Trash sits right next to All, where the eye looks first. */}
          <div className="chip-split solo" key="trash">
            <button
              className={`chip chip-filter ${filter === 'trash' ? 'active' : ''}`}
              onClick={() => chooseFilter('trash')}
              title={t('files.trash')}
              aria-pressed={filter === 'trash'}
            >
              <Trash2 size={11} style={{ color: 'var(--muted)' }} />
              {t('files.trash')}{' '}
              {trash.length > 0 && <span style={{ opacity: 0.6 }}>{trash.length}</span>}
            </button>
          </div>
          <div className="sep-v" />

          {/* Three chip groups. A click on the group name folds it away. */}
          <div className={`files-group${closedGroups.includes('apps') ? ' is-closed' : ''}`}>
            <button
              className="files-group-head"
              onClick={() => toggleGroup('apps')}
              aria-expanded={!closedGroups.includes('apps')}
              title={t('files.groupApps')}
            >
              {closedGroups.includes('apps') ? <ChevronRight size={10} /> : <ChevronDown size={10} />}
              {t('files.groupApps')}
            </button>
            {!closedGroups.includes('apps') && (
              <div className="files-group-body">
                {['canvas', 'text', 'pics', 'form', 'vid', 'code', 'map'].map((id) => {
                  const app = appById(id);
                  if (!app) return null;
                  const count = rows.filter((f) => f.app === app.id).length;
                  const kind = CREATE_KINDS[app.id];
                  const active = filter === app.id;
                  const Icon = APP_CHIP_ICONS[app.id] ?? FolderOpen;
                  const chip = (
                    <button
                      className={`chip chip-filter ${active ? 'active' : ''}`}
                      style={active ? { color: 'var(--fg)', borderColor: app.accent } : undefined}
                      onClick={() => chooseFilter(app.slug)}
                    >
                      <Icon size={11} style={{ color: app.accent }} />
                      {app.name} {count > 0 && <span style={{ opacity: 0.6 }}>{count}</span>}
                    </button>
                  );
                  if (!kind) return <div className="chip-split solo" key={app.id}>{chip}</div>;
                  return (
                    <div className="chip-split" key={app.id}>
                      {chip}
                      <button
                        className="chip chip-add"
                        onClick={() => void create(kind)}
                        title={t('files.newFor', { name: app.name })}
                        aria-label={t('files.newFor', { name: app.name })}
                      >
                        <Plus size={11} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className={`files-group${closedGroups.includes('system') ? ' is-closed' : ''}`}>
            <button
              className="files-group-head"
              onClick={() => toggleGroup('system')}
              aria-expanded={!closedGroups.includes('system')}
              title={t('files.groupSystem')}
            >
              {closedGroups.includes('system') ? <ChevronRight size={10} /> : <ChevronDown size={10} />}
              {t('files.groupSystem')}
            </button>
            {!closedGroups.includes('system') && (
              <div className="files-group-body">
                {yugaChips.map((chip) => {
                  const Icon = chip.icon;
                  return (
                    <div className="chip-split solo" key={chip.id}>
                      <button
                        className={`chip chip-filter ${filter === chip.id ? 'active' : ''}`}
                        onClick={() => chooseFilter(chip.id)}
                        title={chip.title}
                        aria-pressed={filter === chip.id}
                      >
                        <Icon size={11} style={{ color: 'var(--muted)' }} />
                        {chip.label}{' '}
                        {chip.count > 0 && <span style={{ opacity: 0.6 }}>{chip.count}</span>}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className={`files-group${closedGroups.includes('db') ? ' is-closed' : ''}`}>
            <button
              className="files-group-head"
              onClick={() => toggleGroup('db')}
              aria-expanded={!closedGroups.includes('db')}
              title={t('files.groupDb')}
            >
              {closedGroups.includes('db') ? <ChevronRight size={10} /> : <ChevronDown size={10} />}
              {t('files.groupDb')}
            </button>
            {!closedGroups.includes('db') && (
              <div className="files-group-body">
                {/* One chip per tag of a database table that sorts files. */}
                {fileCategoryTables.flatMap(({ table: categoryTable }) =>
                  categoryTable.entries.map((entry) => {
                    const key = `cat:${categoryTable.id}:${entry.id}`;
                    const count = rows.filter((file) => entry.fileIds.includes(file.id)).length;
                    return (
                      <div className="chip-split solo" key={key}>
                        <button
                          className={`chip chip-filter ${filter === key ? 'active' : ''}`}
                          onClick={() => chooseFilter(key)}
                          title={`${categoryTable.name} · ${entry.name}`}
                          aria-pressed={filter === key}
                        >
                          <RecordIcon
                            icon={entry.icon}
                            fallback="tag"
                            size={11}
                            color={entry.color ?? undefined}
                          />
                          {entry.name}{' '}
                          {count > 0 && <span style={{ opacity: 0.6 }}>{count}</span>}
                        </button>
                      </div>
                    );
                  }),
                )}
              </div>
            )}
          </div>
          <button
            className={`btn files-import files-git ${gitOpen ? 'on' : ''}`}
            onClick={() => setGitOpen((open) => !open)}
            title="Git and GitHub"
          >
            <Github size={13} /> Git
          </button>
          <button className="btn files-import" onClick={() => fileInput.current?.click()}>
            <Upload size={13} /> {t('files.import')}
          </button>
        </div>
      </div>

      <nav className="files-path-bar" aria-label={t('files.path')}>
        {currentFolder && (
          <button
            className="iconbtn files-back"
            onClick={() => setFolderFilter(currentFolder.parentId ?? null)}
            title={t('files.back')}
            aria-label={t('files.back')}
          >
            <ArrowLeft />
          </button>
        )}
        <div className="files-breadcrumb">
          <button
            className={`files-crumb ${currentFolder ? '' : 'current'} ${
              dropFolder === '__root__' ? 'drop-target' : ''
            }`}
            onClick={() => setFolderFilter(null)}
            onDragOver={(event) => {
              if (!draggingFile && !isFileDrag(event.dataTransfer)) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              setDropFolder('__root__');
            }}
            onDragLeave={(event) => {
              if (event.currentTarget.contains(event.relatedTarget as Node)) return;
              setDropFolder((current) => (current === '__root__' ? null : current));
            }}
            onDrop={(event) => dropOnFolder(event, null)}
          >
            <FolderOpen size={12} />
            {t('files.allFiles')}
          </button>
          {folderChain.map((folder, index) => (
            <Fragment key={folder.id}>
              <span className="files-crumb-sep">/</span>
              <button
                className={`files-crumb truncate ${
                  index === folderChain.length - 1 ? 'current' : ''
                } ${dropFolder === folder.id ? 'drop-target' : ''}`}
                onClick={() => setFolderFilter(folder.id)}
                title={folder.name}
                onDragOver={(event) => {
                  if (!draggingFile && !isFileDrag(event.dataTransfer)) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  setDropFolder(folder.id);
                }}
                onDragLeave={(event) => {
                  if (event.currentTarget.contains(event.relatedTarget as Node)) return;
                  setDropFolder((current) => (current === folder.id ? null : current));
                }}
                onDrop={(event) => dropOnFolder(event, folder.id)}
              >
                {folder.name}
              </button>
            </Fragment>
          ))}
        </div>
      </nav>

      <div className="lib-toolbar">
        <div className="search" style={{ position: 'relative', width: 280 }}>
          <Search
            size={14}
            style={{ position: 'absolute', left: 9, top: 9, color: 'var(--muted)' }}
          />
          <input
            className="field"
            style={{ paddingLeft: 30 }}
            placeholder={t('files.search')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="spacer" />
        {folderDraft === null ? (
          <button
            className="btn ghost sm files-new-folder"
            onClick={() => setFolderDraft('')}
          >
            <FolderPlus size={12} /> {t('files.newFolder')}
          </button>
        ) : (
          <input
            className="field folder-input"
            autoFocus
            value={folderDraft}
            placeholder={t('files.folderName')}
            onChange={(event) => setFolderDraft(event.target.value)}
            onBlur={() => void addFolder()}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
              if (event.key === 'Escape') setFolderDraft(null);
            }}
            aria-label={t('files.folderName')}
          />
        )}
        <div className="files-view-toggle" role="group">
          <button
            className={view === 'list' ? 'active' : ''}
            onClick={() => changeView('list')}
            title={t('files.listView')}
            aria-label={t('files.listView')}
            aria-pressed={view === 'list'}
          >
            <List size={13} />
          </button>
          <button
            className={view === 'grid' ? 'active' : ''}
            onClick={() => changeView('grid')}
            title={t('files.gridView')}
            aria-label={t('files.gridView')}
            aria-pressed={view === 'grid'}
          >
            <LayoutGrid size={13} />
          </button>
        </div>
        <span className="lib-count" style={{ display: 'flex', gap: 14 }}>
          <span style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
            <Database size={11} /> {formatBytes(size)}
          </span>
        </span>
      </div>

      {filter === 'trash' ? (
        <div className="files-trash">
          <div className="files-trash-head">
            <span className="mono">{t('files.trashHint')}</span>
            <button
              className="btn sm"
              disabled={trash.length === 0}
              onClick={() => setEmptyTrashOpen(true)}
            >
              <Trash2 size={12} /> {t('files.emptyTrash')}
            </button>
          </div>
          <div className="files-list">
            {trash.map((file) => (
              <div className="files-row files-row-trash" key={file.id}>
                <span className="files-trash-glyph">
                  <FileGlyph file={file} size={13} />
                </span>
                <div className="files-name-cell">
                  <div className="truncate files-name-text">{file.name}</div>
                </div>
                <span className="mono truncate files-type">{fileTypeLabel(file)}</span>
                <span className="mono files-size">{fileSize(file)}</span>
                <span className="mono files-date">
                  {formatDate(file.trashedAt ?? file.updatedAt)}
                </span>
                <span className="files-trash-actions">
                  <button
                    className="iconbtn"
                    title={t('files.restore')}
                    aria-label={t('files.restore')}
                    onClick={() => void restoreFromTrash(file)}
                  >
                    <RotateCcw />
                  </button>
                  <button
                    className="iconbtn"
                    title={t('files.deleteForever')}
                    aria-label={t('files.deleteForever')}
                    onClick={() => void destroyFromTrash(file)}
                  >
                    <Trash2 />
                  </button>
                </span>
              </div>
            ))}
            {trash.length === 0 && (
              <div className="files-trash-empty mono">{t('files.trashEmpty')}</div>
            )}
          </div>
        </div>
      ) : files === null ? (
        <LibrarySkeleton count={5} />
      ) : view === 'list' ? (
        <div className="files-list">
          {(shownFolders.length > 0 || shown.length > 0) && (
            <div className="files-list-head">
              <span />
              {sortHeader('name', t('files.name'))}
              {sortHeader('type', t('files.type'))}
              {sortHeader('size', t('files.size'), 'files-col-size')}
              {sortHeader('modified', t('files.modified'), 'files-col-date')}
              <span />
            </div>
          )}
          {pinnedFiles.map(renderFileRow)}
          {sortedFolders.map(renderFolderRow)}
          {unpinnedFiles.map(renderFileRow)}
          {shownFolders.length === 0 && shown.length === 0 && emptyState}
        </div>
      ) : (
        <div className="files-grid">
          {pinnedFiles.map(renderFileCard)}
          {sortedFolders.map(renderFolderCard)}
          {unpinnedFiles.map(renderFileCard)}
          {shownFolders.length === 0 && shown.length === 0 && emptyState}
        </div>
      )}

      {selected.length > 0 && (
        <div className="files-selection-bar" role="toolbar" aria-label={t('files.selection')}>
          {selected.length === 1 && (
            <button
              className="iconbtn"
              onClick={renameSelection}
              title={t('files.rename')}
              aria-label={t('files.rename')}
            >
              <Pencil />
            </button>
          )}
          <span className="files-selection-icon" data-file-icon-editor>
            <button
              className={`iconbtn ${iconEditor === 'selection' ? 'active' : ''}`}
              onClick={() => {
                setIconEditor(iconEditor === 'selection' ? null : 'selection');
                setIconQuery('');
              }}
              title={t('files.changeIcon')}
              aria-label={t('files.changeIcon')}
              aria-expanded={iconEditor === 'selection'}
            >
              <Palette />
            </button>
            {iconEditor === 'selection' && renderSelectionIconPopover()}
          </span>
          {selectedFiles.length > 0 && (
            <>
              <button
                className="iconbtn"
                onClick={copySelection}
                title={t('files.copy')}
                aria-label={t('files.copy')}
              >
                <Copy />
              </button>
              <button
                className="iconbtn"
                onClick={cutSelection}
                title={t('files.cut')}
                aria-label={t('files.cut')}
              >
                <Scissors />
              </button>
            </>
          )}
          <button
            className="iconbtn"
            onClick={() => void pasteClipboard()}
            disabled={!clipboard}
            title={t('files.paste')}
            aria-label={t('files.paste')}
          >
            <ClipboardPaste />
          </button>
          {selectedFiles.length > 0 && (
            <>
              <button
                className="iconbtn"
                onClick={duplicateSelection}
                title={t('files.duplicate')}
                aria-label={t('files.duplicate')}
              >
                <CopyPlus />
              </button>
            </>
          )}
          <button
            className="iconbtn"
            onClick={moveSelectionToNewFolder}
            title={t('files.moveToNewFolder')}
            aria-label={t('files.moveToNewFolder')}
          >
            <FolderPlus />
          </button>
          {selectedFiles.length > 0 && (
            <button
              className="iconbtn"
              onClick={() => openConnections(selectedFiles.map((file) => file.id))}
              title={tr('Verbindungen')}
              aria-label={tr('Verbindungen')}
            >
              <Link2 />
            </button>
          )}
          {selectedFiles.length > 0 && (
            <>
              <span className="files-selection-sep" />
              <button
                className="iconbtn"
                onClick={pinSelection}
                title={selectionPinned ? t('files.unpin') : t('files.pin')}
                aria-label={selectionPinned ? t('files.unpin') : t('files.pin')}
              >
                <Pin fill={selectionPinned ? 'currentColor' : 'none'} />
              </button>
              <button
                className="iconbtn"
                onClick={exportSelection}
                title={t('files.exportJson')}
                aria-label={t('files.exportJson')}
              >
                <Download />
              </button>
            </>
          )}
          <span className="files-selection-sep" />
          <button
            className="iconbtn files-selection-delete"
            onClick={() => setPendingBulkDelete(true)}
            title={t('files.delete')}
            aria-label={t('files.delete')}
          >
            <Trash2 />
          </button>
          <button
            className="iconbtn"
            onClick={clearSelection}
            title={t('files.clearSelection')}
            aria-label={t('files.clearSelection')}
          >
            <X />
          </button>
        </div>
      )}

      {contextMenu && (
        <div
          className="popover files-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          role="menu"
          onContextMenu={(event) => event.preventDefault()}
        >
          {contextMenu.folder ? (
            <>
              <button
                className="menu-item"
                onClick={() => {
                  const folder = contextMenu.folder!;
                  setContextMenu(null);
                  setEditingFolder({ id: folder.id, name: folder.name });
                }}
                role="menuitem"
              >
                <Pencil /> {t('files.rename')}
              </button>
              <div className="menu-sep" />
              <button
                className="menu-item"
                onClick={() => void moveToNewFolder([], [contextMenu.folder!])}
                role="menuitem"
              >
                <FolderPlus /> {t('files.moveToNewFolder')}
              </button>
              <div className="menu-sep" />
              <button
                className="menu-item danger"
                onClick={() => {
                  const folder = contextMenu.folder!;
                  setContextMenu(null);
                  setPendingFolderDelete(folder);
                }}
                role="menuitem"
              >
                <Trash2 /> {t('files.delete')}
              </button>
            </>
          ) : contextMenu.file ? (
            <>
              <button
                className="menu-item"
                onClick={() => startRename(contextMenu.file!)}
                role="menuitem"
              >
                <Pencil /> {t('files.rename')}
              </button>
              <button
                className="menu-item"
                onClick={() => setFileClipboard('copy', [contextMenu.file!.id])}
                role="menuitem"
              >
                <Copy /> {t('files.copy')}
              </button>
              <button
                className="menu-item"
                onClick={() => setFileClipboard('cut', [contextMenu.file!.id])}
                role="menuitem"
              >
                <Scissors /> {t('files.cut')}
              </button>
              <button
                className="menu-item"
                onClick={() => void duplicateFiles([contextMenu.file!])}
                role="menuitem"
              >
                <CopyPlus /> {t('files.duplicate')}
              </button>
              <button
                className="menu-item"
                onClick={() => exportJson(contextMenu.file!)}
                role="menuitem"
              >
                <Download /> {t('files.exportJson')}
              </button>
              <button
                className="menu-item"
                onClick={() => void moveToNewFolder([contextMenu.file!], [])}
                role="menuitem"
              >
                <FolderPlus /> {t('files.moveToNewFolder')}
              </button>
              <button
                className="menu-item"
                onClick={() => openConnections([contextMenu.file!.id])}
                role="menuitem"
              >
                <Link2 /> {tr('Verbindungen')}
              </button>
              <div className="menu-sep" />
              <button
                className="menu-item"
                onClick={() => {
                  togglePin(contextMenu.file!.id);
                  setContextMenu(null);
                }}
                role="menuitem"
              >
                {pins.includes(contextMenu.file.id) ? (
                  <PinOff />
                ) : (
                  <Pin fill="none" />
                )}
                {pins.includes(contextMenu.file.id) ? t('files.unpin') : t('files.pin')}
              </button>
              <div className="menu-sep" />
              <button
                className="menu-item danger"
                onClick={() => {
                  const file = contextMenu.file;
                  setContextMenu(null);
                  if (file) setPendingDelete(file);
                }}
                role="menuitem"
              >
                <Trash2 /> {t('files.delete')}
              </button>
            </>
          ) : (
            <>
              <button
                className="menu-item"
                onClick={() => void newFolderHere()}
                role="menuitem"
              >
                <FolderPlus /> {t('files.newFolder')}
              </button>
              <div className="menu-sep" />
              <button
                className="menu-item"
                disabled={!clipboard}
                onClick={() => void pasteClipboard()}
                role="menuitem"
              >
                <ClipboardPaste /> {t('files.paste')}
              </button>
            </>
          )}
        </div>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t('files.deleteTitle')}
        message={
          pendingDelete
            ? t('files.deleteMessage', { name: pendingDelete.name })
            : ''
        }
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) void remove(pendingDelete);
        }}
      />

      <ConfirmDialog
        open={pendingFolderDelete !== null}
        title={t('files.deleteFolderTitle')}
        message={
          pendingFolderDelete
            ? t('files.deleteFolderMessage', { name: pendingFolderDelete.name })
            : ''
        }
        onCancel={() => setPendingFolderDelete(null)}
        onConfirm={() => {
          if (pendingFolderDelete) void removeFolder(pendingFolderDelete);
        }}
      />

      <ConfirmDialog
        open={pendingBulkDelete}
        title={t('files.deleteSelectionTitle')}
        message={t('files.deleteSelectionMessage', { count: selected.length })}
        onCancel={() => setPendingBulkDelete(false)}
        onConfirm={() => void deleteSelection()}
      />

      {gitOpen && (
        <GitPanel files={files ?? []} onClose={() => setGitOpen(false)} />
      )}

      {connectFiles && (
        <FilesConnectionPicker
          databases={databases}
          fileIds={connectFiles}
          onClose={() => setConnectFiles(null)}
        />
      )}

      <ConfirmDialog
        open={emptyTrashOpen}
        title={t('files.emptyTrashTitle')}
        message={t('files.emptyTrashMessage', { count: trash.length })}
        onCancel={() => setEmptyTrashOpen(false)}
        onConfirm={() => void clearTrash()}
      />

      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json,image/*,video/*,.docx,.odt,.pdf"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) importFile(f);
          e.target.value = '';
        }}
      />

      {fileDragActive && (
        <div className="files-drop-overlay">
          <Upload size={22} />
          <span>{t('files.dropImport')}</span>
        </div>
      )}

      {marqueeBox}
    </main>
  );
}

/** Pick database-table entries to link the selected files with. */
function FilesConnectionPicker({
  databases,
  fileIds,
  onClose,
}: {
  databases: YugaDatabase[];
  fileIds: string[];
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const tables = databases.flatMap((database) =>
    database.tables.map((table) => ({ database, table })),
  );
  const totalEntries = tables.reduce((count, item) => count + item.table.entries.length, 0);

  const toggle = async (table: DbTable, entryId: string, linked: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      if (linked) await setEntryConnections(table.id, entryId, fileIds, false);
      else await connectFilesToEntry(table.id, entryId, fileIds);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="db-modal-backdrop" onClick={onClose}>
      <div className="db-modal db-connect-modal" onClick={(event) => event.stopPropagation()}>
        <div className="db-modal-head">
          <span>
            <Link2 size={13} /> {tr('Verbindungen')}
          </span>
          <button className="iconbtn" onClick={onClose} title={tr('Schließen')}>
            <X />
          </button>
        </div>
        <p className="yuga-muted db-modal-note">
          {fileIds.length === 1
            ? tr('Wähle Datenbank-Einträge, mit denen diese Datei verbunden wird.')
            : tr('Wähle Datenbank-Einträge, mit denen die Auswahl verbunden wird.')}
        </p>

        {totalEntries === 0 ? (
          <p className="yuga-muted">
            {tr('Lege zuerst in der Datenbank-App eine Tabelle mit Einträgen an.')}
          </p>
        ) : (
          <div className="db-connect-list">
            {tables
              .filter(({ table }) => table.entries.length > 0)
              .map(({ database, table }) => (
                <div key={table.id} className="db-connect-table">
                  <div className="db-connect-table-head">
                    <span className="db-title-icon">
                      <RecordIcon icon={table.icon} fallback="file-text" size={14} />
                    </span>
                    <span>{table.name}</span>
                    <span className="mono">{database.name}</span>
                    {table.sortInFiles && (
                      <span className="db-flag">
                        <Tag size={9} /> {tr('Sortierkategorie')}
                      </span>
                    )}
                  </div>
                  <div className="db-connect-entries">
                    {table.entries.map((entry) => {
                      const linked = fileIds.every((id) => entry.fileIds.includes(id));
                      return (
                        <button
                          key={entry.id}
                          className={`db-connect-entry ${linked ? 'linked' : ''}`}
                          disabled={busy}
                          onClick={() => void toggle(table, entry.id, linked)}
                        >
                          <DbChip entry={entry} small />
                          {linked && <Check size={11} />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}
