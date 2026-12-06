import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Calculator,
  Database,
  Download,
  FileText,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  PenLine,
  Pin,
  Plus,
  Presentation,
  Search,
  Shapes,
  Trash2,
  Upload,
} from 'lucide-react';
import { APPS, appById } from '../lib/apps';
import {
  createFile,
  deleteFile,
  listFiles,
  putFile,
  type WorkspaceFile,
  getPref,
  setPref,
} from '../lib/storage';
import { filePath } from '../lib/fileRoutes';
import { download, formatDate, slugify } from '../lib/utils';
import { toast } from '../lib/toast';
import { createDocFile, docExcerpt } from '../docs/model';
import { createStageFile } from '../stage/model';
import { createMathFile } from '../math/model';
import { createPicsFile, picsExcerpt } from '../pics/model';
import { createVidFile } from '../vid/model';
import { createVectorFile, vectorExcerpt } from '../vector/model';
import type { Doc } from '../docs/types';
import type { StageDeck } from '../stage/types';
import type { MathSheet } from '../math/types';
import type { PicsDoc } from '../pics/types';
import type { VectorDoc } from '../vector/types';
import { LibrarySkeleton } from '../components/PageFallback';
import { preloadRoute } from '../lib/lazyRoutes';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useI18n } from '../lib/i18n';

/** Keep the last listing in memory so returning to the library is instant. */
let fileCache: WorkspaceFile[] | null = null;

/** Apps that can create a file, mapped to the creator used by the chips. */
const CREATE_KINDS: Record<
  string,
  'page' | 'canvas' | 'stage' | 'math' | 'pics' | 'vector' | 'vid'
> = {
  text: 'page',
  canvas: 'canvas',
  stage: 'stage',
  math: 'math',
  vid: 'vid',
  pics: 'pics',
  vector: 'vector',
};

export function FilesPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const [files, setFiles] = useState<WorkspaceFile[] | null>(fileCache);
  const [query, setQuery] = useState('');
  const [newMenu, setNewMenu] = useState(false);
  const [pins, setPins] = useState<string[]>([]);
  const [pendingDelete, setPendingDelete] = useState<WorkspaceFile | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const requested = params.get('app');
  const requestedApp = requested ? appById(requested) : undefined;
  const filter = requestedApp?.id ?? 'all';
  const setFilter = (next: string) => {
    setParams(next === 'all' ? {} : { app: next }, { replace: true });
  };

  const reload = () =>
    listFiles().then((next) => {
      fileCache = next;
      setFiles(next);
    });
  useEffect(() => {
    reload();
    void getPref<string[]>('yuga:pins', []).then(setPins);
    const onChange = () => reload();
    const onNewFile = () => setNewMenu(true);
    window.addEventListener('yuga:files-changed', onChange);
    window.addEventListener('yuga:new-file', onNewFile);
    return () => {
      window.removeEventListener('yuga:files-changed', onChange);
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

  const togglePin = (id: string) => {
    const next = pins.includes(id) ? pins.filter((pin) => pin !== id) : [...pins, id];
    setPins(next);
    void setPref('yuga:pins', next);
    window.dispatchEvent(new CustomEvent('yuga:pins-changed'));
  };

  useEffect(() => {
    if (!newMenu) return;
    const close = () => setNewMenu(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [newMenu]);

  const create = async (
    kind: 'page' | 'canvas' | 'stage' | 'math' | 'pics' | 'vector' | 'vid',
  ) => {
    setNewMenu(false);
    if (kind === 'vid') {
      const file = await createVidFile();
      navigate(`/vid/${file.id}`);
      return;
    }
    if (kind === 'stage') {
      const file = await createStageFile();
      navigate(`/stage/${file.id}`);
      return;
    }
    if (kind === 'math') {
      const file = await createMathFile();
      navigate(`/math/${file.id}`);
      return;
    }
    if (kind === 'pics') {
      const file = await createPicsFile();
      navigate(`/pix/${file.id}`);
      return;
    }
    if (kind === 'vector') {
      const file = await createVectorFile();
      navigate(`/vector/${file.id}`);
      return;
    }
    const file = await createDocFile(kind);
    navigate(kind === 'page' ? `/text/${file.id}` : `/canvas/${file.id}`);
  };
  const rows = files ?? [];

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (files ?? []).filter(
      (f) =>
        (filter === 'all' || f.app === filter) &&
        (!q || f.name.toLowerCase().includes(q) || f.kind.toLowerCase().includes(q)),
    );
  }, [files, query, filter]);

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
          deck?: StageDeck;
          app?: string;
        };
        if (parsed.app === 'stage' && parsed.deck) {
          const created = await createFile<StageDeck>({
            app: 'stage',
            name: (parsed.name || f.name.replace(/\.json$/i, '') || 'Import').replace(
              / Kopie$/,
              '',
            ),
            kind: 'stage.deck',
            data: parsed.deck,
            meta: { imported: true, slides: parsed.deck.slides.length },
          });
          toast(t('files.deckImported'));
          navigate(`/stage/${created.id}`);
          return;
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
          parsed.app === 'vector' &&
          parsed.data &&
          Array.isArray((parsed.data as VectorDoc).shapes)
        ) {
          const data = parsed.data as VectorDoc;
          const created = await createFile<VectorDoc>({
            app: 'vector',
            name: (parsed.name || f.name.replace(/\.json$/i, '') || t('files.graphic')).replace(
              / Kopie$/,
              '',
            ),
            kind: 'vector.drawing',
            data,
            meta: { imported: true, excerpt: vectorExcerpt(data) },
          });
          toast(t('files.graphicImported'));
          navigate(`/vector/${created.id}`);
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

  return (
    <main className="fit-page">
      <div className="files-top">
        <div className="files-chips">
          <div className="chip-split">
            <button
              className={`chip chip-filter ${filter === 'all' ? 'active' : ''}`}
              onClick={() => setFilter('all')}
            >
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
                  <button className="menu-item" onClick={() => void create('stage')}>
                    <Presentation /> {t('files.deck')}
                    <span className="mono" style={{ marginLeft: 'auto', fontSize: 9, color: 'var(--muted)' }}>
                      Stage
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
                      Vid
                    </span>
                  </button>
                  <button className="menu-item" onClick={() => void create('pics')}>
                    <ImageIcon /> {t('files.image')}
                    <span className="mono" style={{ marginLeft: 'auto', fontSize: 9, color: 'var(--muted)' }}>
                      Pix
                    </span>
                  </button>
                  <button className="menu-item" onClick={() => void create('vector')}>
                    <Shapes /> {t('files.graphic')}
                    <span className="mono" style={{ marginLeft: 'auto', fontSize: 9, color: 'var(--muted)' }}>
                      Vector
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
            const chip = (
              <button
                className={`chip chip-filter ${active ? 'active' : ''}`}
                style={active ? { color: 'var(--fg)', borderColor: app.accent } : undefined}
                onClick={() => setFilter(app.slug)}
              >
                <span className="dot" style={{ background: app.accent }} />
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
      ) : shown.length === 0 ? (
        <div className="lib-empty" style={{ marginTop: 10 }}>
          <FolderOpen size={20} style={{ margin: '0 auto 12px' }} />
          {rows.length === 0 ? t('files.noFiles') : t('files.noFiltered')}
        </div>
      ) : (
        <div style={{ marginTop: 4, borderTop: '1px solid var(--line)' }}>
          {shown.map((f) => {
            const app = appById(f.app);
            return (
              <div
                key={f.id}
                className="files-row"
                style={{
                  display: 'grid',
                  gridTemplateColumns: '34px minmax(0, 1fr) 100px 150px 124px',
                  gap: 12,
                  alignItems: 'center',
                  padding: '11px 4px',
                  borderBottom: '1px solid var(--line)',
                }}
              >
                <span
                  className="app-glyph"
                  style={{
                    ['--app-accent' as string]: app?.accent,
                    ['--app-soft' as string]: app?.accentSoft,
                    width: 26,
                    height: 26,
                    fontSize: 11,
                  }}
                >
                  {app?.name[0]}
                </span>
                <button
                  style={{ textAlign: 'left', minWidth: 0 }}
                  onPointerEnter={() => {
                    const path = filePath(f);
                    if (path) preloadRoute(path);
                  }}
                  onFocus={() => {
                    const path = filePath(f);
                    if (path) preloadRoute(path);
                  }}
                  onClick={() => open(f)}
                >
                  <div className="truncate" style={{ fontSize: 12.5 }}>
                    {f.name}
                  </div>
                  <div
                    className="mono truncate"
                    style={{ fontSize: 8.5, color: 'var(--muted)', marginTop: 2 }}
                  >
                    {app?.name}
                    {f.app === 'text'
                      ? ` · ${t('files.document')}`
                      : f.app === 'canvas'
                        ? ''
                        : f.app === 'stage'
                        ? ` · ${(f.data as StageDeck).slides.length} ${t('files.slides')}`
                        : f.app === 'math'
                          ? ` · ${(f.data as MathSheet).history.length} ${t('files.expressions')}`
                          : f.app === 'pics'
                            ? ` · ${(f.data as PicsDoc).src ? `${(f.data as PicsDoc).width}×${(f.data as PicsDoc).height}` : t('files.noImage')}`
                            : f.app === 'vector'
                              ? ` · ${(f.data as VectorDoc).shapes.length} ${t('files.objects')}`
                              : ''}
                  </div>
                </button>
                <span
                  className="mono files-size"
                  style={{ fontSize: 9, color: 'var(--muted)' }}
                >
                  {(JSON.stringify(f.data).length / 1024).toFixed(1)} KB
                </span>
                <span
                  className="mono files-date"
                  style={{ fontSize: 9, color: 'var(--muted)' }}
                >
                  {formatDate(f.updatedAt)}
                </span>
                <span
                  className="files-actions"
                  style={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}
                >
                  <button
                    className={`iconbtn ${pins.includes(f.id) ? 'active' : ''}`}
                    onClick={() => togglePin(f.id)}
                    title={pins.includes(f.id) ? t('files.unpin') : t('files.pin')}
                    aria-pressed={pins.includes(f.id)}
                  >
                    <Pin fill={pins.includes(f.id) ? 'currentColor' : 'none'} />
                  </button>
                  <button className="iconbtn" onClick={() => open(f)} title={t('files.open')}>
                    <ArrowUpRight />
                  </button>
                  <button
                    className="iconbtn"
                    title={t('files.exportJson')}
                    onClick={() =>
                      download(
                        slugify(f.name) + '.json',
                        JSON.stringify(f, null, 2),
                        'application/json',
                      )
                    }
                  >
                    <Download />
                  </button>
                  <button
                    className="iconbtn"
                    onClick={() => setPendingDelete(f)}
                    title={t('files.delete')}
                  >
                    <Trash2 />
                  </button>
                </span>
              </div>
            );
          })}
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
    </main>
  );
}
