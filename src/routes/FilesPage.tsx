import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Calculator,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Database,
  Download,
  FileText,
  Film,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Map as MapIcon,
  Orbit,
  PenLine,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Presentation,
  RotateCcw,
  Scissors,
  Search,
  Trash2,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import { APPS, appById } from '../lib/apps';
import {
  createFile,
  createFolder,
  deleteFile,
  deleteFolder,
  listFiles,
  listFolders,
  putFile,
  renameFile,
  renameFolder,
  updateFileMeta,
  type WorkspaceFile,
  type WorkspaceFolder,
  getPref,
  setPref,
} from '../lib/storage';
import { filePath } from '../lib/fileRoutes';
import { ColorPicker } from '../docs/ColorPicker';
import {
  FileGlyph,
  FILE_ICON_OPTIONS,
  fileIconColor,
  fileIconKey,
} from '../lib/fileIcons';
import { download, formatDate, slugify } from '../lib/utils';
import { toast } from '../lib/toast';
import { createDocFile, docExcerpt } from '../docs/model';
import { stageDeckToCanvas } from '../docs/stageMigration';
import { vectorDocToCanvas } from '../docs/vectorMigration';
import { createMathFile } from '../math/model';
import { createPicsFile, picsExcerpt } from '../pics/model';
import { createVidFile } from '../vid/model';
import { createMapDoc, createMapFile, mapExcerpt } from '../map/model';
import type { Doc } from '../docs/types';
import type { MathSheet } from '../math/types';
import type { PicsDoc } from '../pics/types';
import type { MapDoc } from '../map/model';
import { LibrarySkeleton } from '../components/PageFallback';
import { preloadRoute } from '../lib/lazyRoutes';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useI18n } from '../lib/i18n';

/** Keep the last listing in memory so returning to the library is instant. */
let fileCache: WorkspaceFile[] | null = null;

/** Apps that can create a file, mapped to the creator used by the chips. */
const CREATE_KINDS: Record<
  string,
  'page' | 'canvas' | 'math' | 'pics' | 'vid' | 'map'
> = {
  text: 'page',
  canvas: 'canvas',
  math: 'math',
  vid: 'vid',
  pics: 'pics',
  map: 'map',
};

const APP_CHIP_ICONS: Record<string, LucideIcon> = {
  text: FileText,
  canvas: PenLine,
  math: Calculator,
  vid: Film,
  pics: ImageIcon,
  map: MapIcon,
  files: FolderOpen,
  yuga: Orbit,
};

type FilesView = 'list' | 'grid';
type FileClipboard = { mode: 'copy' | 'cut'; fileId: string };
type FilesContextMenu = { x: number; y: number; file: WorkspaceFile | null };

const LIST_COLUMNS = '34px minmax(0, 1fr) 100px 150px 124px';

const cloneData = <T,>(value: T): T => {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
};

function copyName(name: string, files: WorkspaceFile[]): string {
  const base = name.replace(/ Kopie(?: \d+)?$/, '');
  let candidate = `${base} Kopie`;
  let index = 2;
  while (files.some((file) => file.name === candidate)) candidate = `${base} Kopie ${index++}`;
  return candidate;
}

export function FilesPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const [files, setFiles] = useState<WorkspaceFile[] | null>(fileCache);
  const [folders, setFolders] = useState<WorkspaceFolder[]>([]);
  const [query, setQuery] = useState('');
  const [newMenu, setNewMenu] = useState(false);
  const [pins, setPins] = useState<string[]>([]);
  const [iconEditor, setIconEditor] = useState<string | null>(null);
  const [iconQuery, setIconQuery] = useState('');
  const [view, setView] = useState<FilesView>('list');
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
  const fileInput = useRef<HTMLInputElement>(null);

  const requested = params.get('app');
  const requestedApp = requested ? appById(requested) : undefined;
  const filter = requestedApp?.id ?? 'all';
  const folderFilter = params.get('folder');
  const currentFolder = folderFilter ? folders.find((folder) => folder.id === folderFilter) : undefined;
  const setFilter = (next: string) => {
    const nextParams = new URLSearchParams(params);
    if (next === 'all') nextParams.delete('app');
    else nextParams.set('app', next);
    setParams(nextParams, { replace: true });
    setContextMenu(null);
  };
  const setFolderFilter = (next: string | null) => {
    const nextParams = new URLSearchParams(params);
    if (next) nextParams.set('folder', next);
    else nextParams.delete('folder');
    setParams(nextParams, { replace: true });
    setContextMenu(null);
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
    void getPref<string[]>('yuga:pins', []).then(setPins);
    const onChange = () => reload();
    const onFolders = () => reloadFolders();
    const onNewFile = () => setNewMenu(true);
    window.addEventListener('yuga:files-changed', onChange);
    window.addEventListener('yuga:folders-changed', onFolders);
    window.addEventListener('yuga:new-file', onNewFile);
    return () => {
      window.removeEventListener('yuga:files-changed', onChange);
      window.removeEventListener('yuga:folders-changed', onFolders);
      window.removeEventListener('yuga:new-file', onNewFile);
    };
  }, []);

  useEffect(() => {
    if (!params.get('new')) return;
    setNewMenu(true);
    const next = new URLSearchParams(params);
    next.delete('new');
    setParams(next, { replace: true });
  }, [params, setParams]);

  useEffect(() => {
    void getPref<FilesView>('yuga:files-view', 'list').then((saved) => {
      if (saved === 'grid' || saved === 'list') setView(saved);
    });
  }, []);

  const togglePin = (id: string) => {
    const next = pins.includes(id) ? pins.filter((pin) => pin !== id) : [...pins, id];
    setPins(next);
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

  const changeView = (next: FilesView) => {
    setView(next);
    void setPref('yuga:files-view', next);
  };

  const addFolder = async () => {
    const name = folderDraft?.trim() ?? '';
    setFolderDraft(null);
    if (!name) return;
    const folder = await createFolder(name);
    setFolderFilter(folder.id);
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
  ) => {
    if ((event.target as Element).closest('.file-icon-popover')) return;
    event.preventDefault();
    if (file) event.stopPropagation();
    const height = file ? 296 : 86;
    setIconEditor(null);
    setContextMenu({
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - 222)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - height)),
      file,
    });
  };

  const setFileClipboard = (mode: 'copy' | 'cut', file: WorkspaceFile) => {
    setClipboard({ mode, fileId: file.id });
    setContextMenu(null);
    toast(mode === 'copy' ? t('files.copied') : t('files.cutDone'));
  };

  const duplicateFile = async (file: WorkspaceFile) => {
    setContextMenu(null);
    const siblings = (files ?? []).filter(
      (item) => (item.folderId ?? null) === (file.folderId ?? null),
    );
    await createFile({
      app: file.app,
      name: copyName(file.name, siblings),
      kind: file.kind,
      folderId: file.folderId ?? null,
      data: cloneData(file.data),
      meta: file.meta ? cloneData(file.meta) : undefined,
    });
    toast(t('files.duplicated'));
  };

  const moveFileToFolder = async (fileId: string, folderId: string | null) => {
    setDraggingFile(null);
    setDropFolder(null);
    const file = files?.find((item) => item.id === fileId);
    if (!file || (file.folderId ?? null) === folderId) return;
    await putFile({ ...file, folderId });
    toast(t('files.moved'));
  };

  const startFileDrag = (event: React.DragEvent, file: WorkspaceFile) => {
    setDraggingFile(file.id);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-yuga-file', file.id);
    event.dataTransfer.setData('text/plain', file.id);
  };

  const endFileDrag = () => {
    setDraggingFile(null);
    setDropFolder(null);
  };

  const dropOnFolder = (event: React.DragEvent, folderId: string | null) => {
    const id =
      event.dataTransfer.getData('application/x-yuga-file') ||
      event.dataTransfer.getData('text/plain') ||
      draggingFile;
    if (!id) return;
    event.preventDefault();
    event.stopPropagation();
    void moveFileToFolder(id, folderId);
  };

  const pasteClipboard = async () => {
    if (!clipboard) return;
    setContextMenu(null);
    const source = files?.find((file) => file.id === clipboard.fileId);
    if (!source) {
      setClipboard(null);
      return;
    }
    const targetFolderId = currentFolder?.id ?? null;
    if (clipboard.mode === 'cut') {
      if ((source.folderId ?? null) === targetFolderId) {
        setClipboard(null);
        toast(t('files.alreadyHere'));
        return;
      }
      await putFile({ ...source, folderId: targetFolderId });
      setClipboard(null);
      toast(t('files.moved'));
      return;
    }
    const targetFiles = (files ?? []).filter(
      (file) => (file.folderId ?? null) === targetFolderId,
    );
    const name = targetFiles.some((file) => file.name === source.name)
      ? copyName(source.name, targetFiles)
      : source.name;
    await createFile({
      app: source.app,
      name,
      kind: source.kind,
      folderId: targetFolderId,
      data: cloneData(source.data),
      meta: source.meta ? cloneData(source.meta) : undefined,
    });
    toast(t('files.pasted'));
  };

  const removeFolder = async (folder: WorkspaceFolder) => {
    setPendingFolderDelete(null);
    await deleteFolder(folder.id);
    if (currentFolder?.id === folder.id) setFolderFilter(null);
    toast(t('files.folderDeleted'));
  };

  useEffect(() => {
    if (!newMenu) return;
    const close = () => setNewMenu(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [newMenu]);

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
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('mousedown', close);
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
    kind: 'page' | 'canvas' | 'math' | 'pics' | 'vid' | 'map',
  ) => {
    setNewMenu(false);
    if (kind === 'vid') {
      const file = await createVidFile();
      await enterCreated(file, `/vid/${file.id}`);
      return;
    }
    if (kind === 'math') {
      const file = await createMathFile();
      await enterCreated(file, `/math/${file.id}`);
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
    const file = await createDocFile(kind);
    await enterCreated(file, kind === 'page' ? `/text/${file.id}` : `/canvas/${file.id}`);
  };
  const rows = files ?? [];
  const activeFolderId = currentFolder?.id ?? null;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (files ?? []).filter(
      (f) =>
        (f.folderId ?? null) === activeFolderId &&
        (filter === 'all' || f.app === filter) &&
        (!q || f.name.toLowerCase().includes(q) || f.kind.toLowerCase().includes(q)),
    );
  }, [files, query, filter, activeFolderId]);

  const shownFolders = useMemo(() => {
    if (currentFolder || filter !== 'all') return [];
    const q = query.trim().toLowerCase();
    return folders.filter((folder) => !q || folder.name.toLowerCase().includes(q));
  }, [currentFolder, filter, query, folders]);

  const folderCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const file of files ?? []) {
      if (file.folderId) counts.set(file.folderId, (counts.get(file.folderId) ?? 0) + 1);
    }
    return counts;
  }, [files]);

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
    await deleteFile(file.id);
    toast(t('files.deleted'));
  };

  const importFile = (f: File) => {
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
        if (
          parsed.app === 'math' &&
          parsed.data &&
          Array.isArray((parsed.data as MathSheet).functions)
        ) {
          const created = await createFile<MathSheet>({
            app: 'math',
            name: (parsed.name || f.name.replace(/\.json$/i, '') || 'Import').replace(
              / Kopie$/,
              '',
            ),
            kind: 'math.sheet',
            data: parsed.data as MathSheet,
            meta: { imported: true },
          });
          toast(t('files.sheetImported'));
          navigate(`/math/${created.id}`);
          return;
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

  const fileSize = (file: WorkspaceFile) =>
    `${(JSON.stringify(file.data).length / 1024).toFixed(1)} KB`;

  const fileDescription = (file: WorkspaceFile) => {
    const app = appById(file.app);
    return `${app?.name ?? ''}${
      file.app === 'text'
        ? ` · ${t('files.document')}`
        : file.app === 'canvas'
          ? ''
          : file.app === 'math'
              ? ` · ${(file.data as MathSheet).history.length} ${t('files.expressions')}`
              : file.app === 'pics'
                ? ` · ${(file.data as PicsDoc).src ? `${(file.data as PicsDoc).width}×${(file.data as PicsDoc).height}` : t('files.noImage')}`
                : file.app === 'map'
                    ? ` · ${mapExcerpt(file.data as MapDoc)}`
                    : ''
    }`;
  };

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
        {open && (
          <div
            className="file-icon-popover"
            onMouseDown={(event) => event.stopPropagation()}
            onContextMenu={(event) => event.stopPropagation()}
          >
            <div className="file-icon-popover-head">
              <span>{t('files.icon')}</span>
              <button
                className="iconbtn"
                onClick={() => void updateFileLook(file, { icon: null, iconColor: null })}
                title={t('files.resetIcon')}
                aria-label={t('files.resetIcon')}
              >
                <RotateCcw size={11} />
              </button>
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
                const selected = fileIconKey(file) === option.id;
                return (
                  <button
                    key={option.id}
                    className={`file-icon-choice ${selected ? 'active' : ''}`}
                    onClick={() => void updateFileLook(file, { icon: option.id })}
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
                value={fileIconColor(file, app?.accent ?? '#F5B23D')}
                onChange={(color) => void updateFileLook(file, { iconColor: color })}
              />
            </div>
          </div>
        )}
      </span>
    );
  };

  const renderFolderRow = (folder: WorkspaceFolder) => {
    const count = folderCounts.get(folder.id) ?? 0;
    const editing = editingFolder?.id === folder.id;
    return (
      <div
        key={folder.id}
        className={`files-row files-row-folder ${
          dropFolder === folder.id ? 'drop-target' : ''
        }`}
        onDragOver={(event) => {
          if (!draggingFile) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          setDropFolder(folder.id);
        }}
        onDragLeave={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node)) return;
          setDropFolder((current) => (current === folder.id ? null : current));
        }}
        onDrop={(event) => dropOnFolder(event, folder.id)}
        style={{
          display: 'grid',
          gridTemplateColumns: LIST_COLUMNS,
          gap: 12,
          alignItems: 'center',
          padding: '11px 4px',
          borderBottom: '1px solid var(--line)',
        }}
        onClick={() => setFolderFilter(folder.id)}
      >
        <span className="files-folder-glyph">
          <Folder size={14} />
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
          <div className="mono files-subline">
            {t('files.itemCount', { count })}
          </div>
        </div>
        <span className="mono files-size">—</span>
        <span className="mono files-date">{formatDate(folder.updatedAt)}</span>
        <span
          className="files-actions"
          style={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}
          onClick={(event) => event.stopPropagation()}
        >
          <button
            className="iconbtn"
            onClick={() => setEditingFolder({ id: folder.id, name: folder.name })}
            title={t('files.renameFolder')}
            aria-label={t('files.renameFolder')}
          >
            <Pencil />
          </button>
          <button
            className="iconbtn"
            onClick={() => setPendingFolderDelete(folder)}
            title={t('files.deleteFolder')}
            aria-label={t('files.deleteFolder')}
          >
            <Trash2 />
          </button>
        </span>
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
        }`}
        onClick={() => setFolderFilter(folder.id)}
        onDragOver={(event) => {
          if (!draggingFile) return;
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
        <div
          className="files-card-actions"
          onClick={(event) => event.stopPropagation()}
        >
          <button
            className="iconbtn"
            onClick={() => setEditingFolder({ id: folder.id, name: folder.name })}
            title={t('files.renameFolder')}
            aria-label={t('files.renameFolder')}
          >
            <Pencil />
          </button>
          <button
            className="iconbtn"
            onClick={() => setPendingFolderDelete(folder)}
            title={t('files.deleteFolder')}
            aria-label={t('files.deleteFolder')}
          >
            <Trash2 />
          </button>
        </div>
        <span className="files-card-art files-card-folder-art">
          <Folder size={27} />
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
        <div className="mono files-card-meta">
          {t('files.itemCount', { count })}
        </div>
      </div>
    );
  };

  const renderFileRow = (file: WorkspaceFile) => {
    const app = appById(file.app);
    const cut = clipboard?.mode === 'cut' && clipboard.fileId === file.id;
    const renaming = renamingFile?.id === file.id;
    return (
      <div
        key={file.id}
        className={`files-row ${cut ? 'is-cut' : ''} ${
          draggingFile === file.id ? 'is-dragging' : ''
        }`}
        draggable
        onDragStart={(event) => startFileDrag(event, file)}
        onDragEnd={endFileDrag}
        style={{
          display: 'grid',
          gridTemplateColumns: LIST_COLUMNS,
          gap: 12,
          alignItems: 'center',
          padding: '11px 4px',
          borderBottom: '1px solid var(--line)',
        }}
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
              onClick={() => open(file)}
            >
              <div className="truncate files-name-text">{file.name}</div>
              <div className="mono truncate files-subline">{fileDescription(file)}</div>
            </button>
          )}
        </div>
        <span className="mono files-size">{fileSize(file)}</span>
        <span className="mono files-date">{formatDate(file.updatedAt)}</span>
        <span
          className="files-actions"
          style={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}
        >
          <button
            className={`iconbtn ${pins.includes(file.id) ? 'active' : ''}`}
            onClick={() => togglePin(file.id)}
            title={pins.includes(file.id) ? t('files.unpin') : t('files.pin')}
            aria-pressed={pins.includes(file.id)}
          >
            <Pin fill={pins.includes(file.id) ? 'currentColor' : 'none'} />
          </button>
          <button className="iconbtn" onClick={() => open(file)} title={t('files.open')}>
            <ArrowUpRight />
          </button>
          <button
            className="iconbtn"
            title={t('files.exportJson')}
            onClick={() =>
              download(
                slugify(file.name) + '.json',
                JSON.stringify(file, null, 2),
                'application/json',
              )
            }
          >
            <Download />
          </button>
          <button
            className="iconbtn"
            onClick={() => setPendingDelete(file)}
            title={t('files.delete')}
          >
            <Trash2 />
          </button>
        </span>
      </div>
    );
  };

  const renderFileCard = (file: WorkspaceFile) => {
    const app = appById(file.app);
    const cut = clipboard?.mode === 'cut' && clipboard.fileId === file.id;
    const renaming = renamingFile?.id === file.id;
    return (
      <div
        key={file.id}
        className={`files-card files-card-file ${cut ? 'is-cut' : ''} ${
          draggingFile === file.id ? 'is-dragging' : ''
        }`}
        draggable
        onDragStart={(event) => startFileDrag(event, file)}
        onDragEnd={endFileDrag}
        onClick={() => open(file)}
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
        <div className="mono truncate files-card-meta">
          {app?.name} · {fileSize(file)}
        </div>
      </div>
    );
  };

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
      className="fit-page"
      onDragOver={(event) => {
        if (draggingFile) return;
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
        if (draggingFile) return;
        event.preventDefault();
        setFileDragActive(false);
        const dropped = event.dataTransfer.files?.[0];
        if (dropped) importFile(dropped);
      }}
    >
      <div className="files-top">
        <div className="files-chips">
          <div className="chip-split">
            <button
              className={`chip chip-filter ${filter === 'all' ? 'active' : ''}`}
              onClick={() => setFilter('all')}
            >
              <FolderOpen size={11} style={{ color: 'var(--accent)' }} />
              {t('files.all')} <span style={{ color: 'var(--accent)' }}>{rows.length}</span>
            </button>
            <div className="chip-add-wrap" onClick={(e) => e.stopPropagation()}>
              <button
                className={`chip chip-add ${filter === 'all' ? 'active' : ''}`}
                onClick={() => setNewMenu((open) => !open)}
                title={t('files.newFile')}
                aria-label={t('files.newFile')}
              >
                <Plus size={11} />
              </button>
              {newMenu && (
                <div className="popover chip-popover">
                  <button className="menu-item" onClick={() => void create('page')}>
                    <FileText /> {t('files.textDocument')}
                    <span className="mono" style={{ marginLeft: 'auto', fontSize: 9, color: 'var(--muted)' }}>
                      Text
                    </span>
                  </button>
                  <button className="menu-item" onClick={() => void create('canvas')}>
                    <PenLine /> Canvas
                    <span className="mono" style={{ marginLeft: 'auto', fontSize: 9, color: 'var(--muted)' }}>
                      Canvas
                    </span>
                  </button>
                  <button className="menu-item" onClick={() => void create('math')}>
                    <Calculator /> {t('files.sheet')}
                    <span className="mono" style={{ marginLeft: 'auto', fontSize: 9, color: 'var(--muted)' }}>
                      Math
                    </span>
                  </button>
                  <button className="menu-item" onClick={() => void create('vid')}>
                    <Presentation /> Video / Audio
                    <span className="mono" style={{ marginLeft: 'auto', fontSize: 9, color: 'var(--muted)' }}>
                      Trax
                    </span>
                  </button>
                  <button className="menu-item" onClick={() => void create('pics')}>
                    <ImageIcon /> {t('files.image')}
                    <span className="mono" style={{ marginLeft: 'auto', fontSize: 9, color: 'var(--muted)' }}>
                      Pix
                    </span>
                  </button>
                  <button className="menu-item" onClick={() => void create('map')}>
                    <MapIcon /> {t('files.map')}
                    <span className="mono" style={{ marginLeft: 'auto', fontSize: 9, color: 'var(--muted)' }}>
                      Map
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
          {APPS.filter((app) => app.id !== 'terminal' && app.id !== 'settings').map((app) => {
            const count = rows.filter((f) => f.app === app.id).length;
            const kind = CREATE_KINDS[app.id];
            const active = filter === app.id;
            const Icon = APP_CHIP_ICONS[app.id] ?? FolderOpen;
            const chip = (
              <button
                className={`chip chip-filter ${active ? 'active' : ''}`}
                style={active ? { color: 'var(--fg)', borderColor: app.accent } : undefined}
                onClick={() => setFilter(app.slug)}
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
          <button className="btn files-import" onClick={() => fileInput.current?.click()}>
            <Upload size={13} /> {t('files.import')}
          </button>
        </div>
      </div>

      {currentFolder && (
        <div className="files-explorer-bar">
          <button
            className={`iconbtn files-back ${
              dropFolder === '__root__' ? 'drop-target' : ''
            }`}
            onClick={() => setFolderFilter(null)}
            title={t('files.back')}
            aria-label={t('files.back')}
            onDragOver={(event) => {
              if (!draggingFile) return;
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
            <ArrowLeft />
          </button>
          <nav className="files-breadcrumb" aria-label={t('files.path')}>
            <span className="current truncate">
              <Folder size={12} />
              {currentFolder.name}
            </span>
          </nav>
        </div>
      )}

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
        {!currentFolder &&
          (folderDraft === null ? (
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
          ))}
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
            <Database size={11} /> {(size / 1024).toFixed(1)} KB
          </span>
          <span style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
            <HardDrive size={11} /> IndexedDB
          </span>
        </span>
      </div>

      {files === null ? (
        <LibrarySkeleton count={5} />
      ) : view === 'list' ? (
        <div className="files-list" onContextMenu={openContextMenu}>
          {(shownFolders.length > 0 || shown.length > 0) && (
            <div
              className="files-list-head"
              style={{ gridTemplateColumns: LIST_COLUMNS }}
            >
              <span />
              <span>{t('files.name')}</span>
              <span>{t('files.size')}</span>
              <span>{t('files.modified')}</span>
              <span />
            </div>
          )}
          {shownFolders.map(renderFolderRow)}
          {shown.map(renderFileRow)}
          {shownFolders.length === 0 && shown.length === 0 && emptyState}
        </div>
      ) : (
        <div className="files-grid" onContextMenu={openContextMenu}>
          {shownFolders.map(renderFolderCard)}
          {shown.map(renderFileCard)}
          {shownFolders.length === 0 && shown.length === 0 && emptyState}
        </div>
      )}

      {contextMenu && (
        <div
          className="popover files-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          role="menu"
          onContextMenu={(event) => event.preventDefault()}
        >
          {contextMenu.file ? (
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
                onClick={() => setFileClipboard('copy', contextMenu.file!)}
                role="menuitem"
              >
                <Copy /> {t('files.copy')}
              </button>
              <button
                className="menu-item"
                onClick={() => setFileClipboard('cut', contextMenu.file!)}
                role="menuitem"
              >
                <Scissors /> {t('files.cut')}
              </button>
              <button
                className="menu-item"
                onClick={() => void duplicateFile(contextMenu.file!)}
                role="menuitem"
              >
                <CopyPlus /> {t('files.duplicate')}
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
            <button
              className="menu-item"
              disabled={!clipboard}
              onClick={() => void pasteClipboard()}
              role="menuitem"
            >
              <ClipboardPaste /> {t('files.paste')}
            </button>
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

      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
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
    </main>
  );
}
