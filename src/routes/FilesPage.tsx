import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Calculator,
  Database,
  Download,
  FilePlus2,
  FileText,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  PenLine,
  Pin,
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
import { createVectorFile, vectorExcerpt } from '../vector/model';
import type { Doc } from '../docs/types';
import type { StageDeck } from '../stage/types';
import type { MathSheet } from '../math/types';
import type { PicsDoc } from '../pics/types';
import type { VectorDoc } from '../vector/types';
import { useProgressTask } from '../lib/progress';
import { LibrarySkeleton } from '../components/PageFallback';

export function FilesPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [files, setFiles] = useState<WorkspaceFile[] | null>(null);
  const [query, setQuery] = useState('');
  const [newMenu, setNewMenu] = useState(false);
  const [pins, setPins] = useState<string[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  const requested = params.get('app');
  const requestedApp = requested ? appById(requested) : undefined;
  const filter = requestedApp?.id ?? 'all';
  const setFilter = (next: string) => {
    setParams(next === 'all' ? {} : { app: next }, { replace: true });
  };

  const reload = () => listFiles().then(setFiles);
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

  const create = async (kind: 'page' | 'canvas' | 'stage' | 'math' | 'pics' | 'vector') => {
    setNewMenu(false);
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
      navigate(`/pics/${file.id}`);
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

  useProgressTask('files', files === null);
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
    if (!window.confirm(`"${file.name}" löschen?`)) return;
    await deleteFile(file.id);
    toast('Datei gelöscht');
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
          toast('Deck importiert');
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
          toast('Math-Sheet importiert');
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
            name: (parsed.name || f.name.replace(/\.json$/i, '') || 'Bild').replace(
              / Kopie$/,
              '',
            ),
            kind: 'pics.image',
            data,
            meta: { imported: true, excerpt: picsExcerpt(data) },
          });
          toast('Bild importiert');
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
            name: (parsed.name || f.name.replace(/\.json$/i, '') || 'Grafik').replace(
              / Kopie$/,
              '',
            ),
            kind: 'vector.drawing',
            data,
            meta: { imported: true, excerpt: vectorExcerpt(data) },
          });
          toast('Grafik importiert');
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
        toast(isCanvas ? 'Canvas importiert' : 'Dokument importiert');
        navigate(`/${app}/${created.id}`);
      } catch {
        toast('Datei konnte nicht gelesen werden', 'error');
      }
    };
    reader.readAsText(f);
  };

  return (
    <main className="fit-page">
      <div className="fit-hero">
        <div>
          <span className="eyebrow" style={{ color: 'var(--accent)' }}>
            Files · Dateien
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn" onClick={() => fileInput.current?.click()}>
            <Upload size={13} /> Importieren
          </button>
          <div
            style={{ position: 'relative' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex' }}>
              <button
                className="btn primary"
                style={{ borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
                onClick={() => void create('page')}
              >
                <FilePlus2 size={13} /> Neu
              </button>
              <button
                className="btn primary"
                style={{
                  padding: '0 7px',
                  borderTopLeftRadius: 0,
                  borderBottomLeftRadius: 0,
                  borderLeft: '1px solid rgba(0,0,0,0.18)',
                }}
                onClick={() => setNewMenu((open) => !open)}
                aria-label="Dateityp wählen"
              >
                ▾
              </button>
            </div>
            {newMenu && (
              <div className="popover" style={{ right: 0, top: 38, minWidth: 236 }}>
                <button className="menu-item" onClick={() => void create('page')}>
                  <FileText /> Textdokument
                  <span className="mono" style={{ marginLeft: 'auto', fontSize: 9, color: 'var(--muted)' }}>
                    Text
                  </span>
                </button>
                <button className="menu-item" onClick={() => void create('canvas')}>
                  <PenLine /> Infinite Canvas
                  <span className="mono" style={{ marginLeft: 'auto', fontSize: 9, color: 'var(--muted)' }}>
                    Canvas
                  </span>
                </button>
                <button className="menu-item" onClick={() => void create('stage')}>
                  <Presentation /> Deck
                  <span className="mono" style={{ marginLeft: 'auto', fontSize: 9, color: 'var(--muted)' }}>
                    Stage
                  </span>
                </button>
                <button className="menu-item" onClick={() => void create('math')}>
                  <Calculator /> Sheet
                  <span className="mono" style={{ marginLeft: 'auto', fontSize: 9, color: 'var(--muted)' }}>
                    Math
                  </span>
                </button>
                <button className="menu-item" onClick={() => void create('pics')}>
                  <ImageIcon /> Bild
                  <span className="mono" style={{ marginLeft: 'auto', fontSize: 9, color: 'var(--muted)' }}>
                    Pics
                  </span>
                </button>
                <button className="menu-item" onClick={() => void create('vector')}>
                  <Shapes /> Grafik
                  <span className="mono" style={{ marginLeft: 'auto', fontSize: 9, color: 'var(--muted)' }}>
                    Vector
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, marginTop: 26, flexWrap: 'wrap' }}>
        <button
          className={`chip ${filter === 'all' ? 'active' : ''}`}
          style={filter === 'all' ? { color: 'var(--fg)', borderColor: '#3a3a3a' } : undefined}
          onClick={() => setFilter('all')}
        >
          Alle <span style={{ color: 'var(--accent)' }}>{rows.length}</span>
        </button>
        {APPS.map((app) => {
          const count = rows.filter((f) => f.app === app.id).length;
          return (
            <button
              key={app.id}
              className="chip"
              style={
                filter === app.id
                  ? { color: 'var(--fg)', borderColor: app.accent }
                  : undefined
              }
              onClick={() => setFilter(app.slug)}
            >
              <span className="dot" style={{ background: app.accent }} />
              {app.name} {count > 0 && <span style={{ opacity: 0.6 }}>{count}</span>}
            </button>
          );
        })}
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
            placeholder="Dateien durchsuchen …"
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
          {rows.length === 0 ? 'Noch keine Dateien.' : 'Keine Dateien für diesen Filter.'}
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
                      ? ' · Dokument'
                      : f.app === 'canvas'
                        ? ' · Infinite Canvas'
                        : f.app === 'stage'
                        ? ` · ${(f.data as StageDeck).slides.length} Folien`
                        : f.app === 'math'
                          ? ` · ${(f.data as MathSheet).history.length} Ausdrücke`
                          : f.app === 'pics'
                            ? ` · ${(f.data as PicsDoc).src ? `${(f.data as PicsDoc).width}×${(f.data as PicsDoc).height}` : 'ohne Bild'}`
                            : f.app === 'vector'
                              ? ` · ${(f.data as VectorDoc).shapes.length} Objekte`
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
                    title={pins.includes(f.id) ? 'Loslösen' : 'Anpinnen'}
                    aria-pressed={pins.includes(f.id)}
                  >
                    <Pin fill={pins.includes(f.id) ? 'currentColor' : 'none'} />
                  </button>
                  <button className="iconbtn" onClick={() => open(f)} title="Öffnen">
                    <ArrowUpRight />
                  </button>
                  <button
                    className="iconbtn"
                    title="JSON exportieren"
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
                  <button className="iconbtn" onClick={() => remove(f)} title="Löschen">
                    <Trash2 />
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      )}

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
