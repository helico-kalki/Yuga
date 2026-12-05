import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Database,
  Download,
  FilePlus2,
  FolderOpen,
  HardDrive,
  Search,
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
} from '../lib/storage';
import { download, formatDate, slugify } from '../lib/utils';
import { toast } from '../lib/toast';
import { docExcerpt } from '../gita/model';
import type { GitaDoc } from '../gita/types';
import type { StageDeck } from '../stage/types';

export function VacPage() {
  const navigate = useNavigate();
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const fileInput = useRef<HTMLInputElement>(null);

  const reload = () => listFiles().then(setFiles);
  useEffect(() => {
    reload();
    const onChange = () => reload();
    window.addEventListener('yuga:files-changed', onChange);
    return () => window.removeEventListener('yuga:files-changed', onChange);
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return files.filter(
      (f) =>
        (filter === 'all' || f.app === filter) &&
        (!q || f.name.toLowerCase().includes(q) || f.kind.toLowerCase().includes(q)),
    );
  }, [files, query, filter]);

  const size = files.reduce((sum, f) => sum + JSON.stringify(f.data).length, 0);

  const open = (file: WorkspaceFile) => {
    const app = appById(file.app);
    if (!app) return;
    if (file.app === 'gita') navigate(`/gita/${file.id}`);
    else if (file.app === 'stage') navigate(`/stage/${file.id}`);
    else navigate(app.path);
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
          document?: GitaDoc;
          data?: GitaDoc;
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
        const data = parsed.document ?? parsed.data;
        if (!data) throw new Error('no data');
        const created = await createFile({
          app: 'gita',
          name: (parsed.name || f.name.replace(/\.json$/i, '') || 'Import').replace(
            / Kopie$/,
            '',
          ),
          kind: data.mode === 'canvas' ? 'gita.canvas' : 'gita.page',
          data,
          meta: { imported: true, mode: data.mode, excerpt: docExcerpt(data) },
        });
        toast('Dokument importiert');
        navigate(`/gita/${created.id}`);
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
            Vāc · Dateien
          </span>
          <h1>Alles an<br />einem Ort.</h1>
          <p>
            Der gemeinsame Workspace der Suite. Jede Datei, die Gita oder eine
            andere App erzeugt, landet hier – lokal in diesem Browser.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn" onClick={() => fileInput.current?.click()}>
            <Upload size={13} /> Importieren
          </button>
          <button className="btn primary" onClick={() => navigate('/gita?new=page')}>
            <FilePlus2 size={13} /> Neues Dokument
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, marginTop: 26, flexWrap: 'wrap' }}>
        <button
          className={`chip ${filter === 'all' ? 'active' : ''}`}
          style={filter === 'all' ? { color: 'var(--fg)', borderColor: '#3a3a3a' } : undefined}
          onClick={() => setFilter('all')}
        >
          Alle <span style={{ color: 'var(--accent)' }}>{files.length}</span>
        </button>
        {APPS.map((app) => {
          const count = files.filter((f) => f.app === app.id).length;
          return (
            <button
              key={app.id}
              className="chip"
              style={
                filter === app.id
                  ? { color: 'var(--fg)', borderColor: app.accent }
                  : undefined
              }
              onClick={() => setFilter(app.id)}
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

      {shown.length === 0 ? (
        <div className="lib-empty" style={{ marginTop: 10 }}>
          <FolderOpen size={20} style={{ margin: '0 auto 12px' }} />
          {files.length === 0
            ? 'Noch keine Dateien. Erstelle ein Gita-Dokument oder importiere JSON.'
            : 'Keine Dateien für diesen Filter.'}
        </div>
      ) : (
        <div style={{ marginTop: 4, borderTop: '1px solid var(--line)' }}>
          {shown.map((f) => {
            const app = appById(f.app);
            return (
              <div
                key={f.id}
                className="vac-row"
                style={{
                  display: 'grid',
                  gridTemplateColumns: '34px minmax(0, 1fr) 100px 150px 92px',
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
                    {f.app} · {f.kind}
                    {f.app === 'gita'
                      ? ` · ${
                          (f.data as GitaDoc).mode === 'page'
                            ? 'Dokument'
                            : 'Canvas'
                        }`
                      : f.app === 'stage'
                        ? ` · ${(f.data as StageDeck).slides.length} Folien`
                        : ''}
                  </div>
                </button>
                <span
                  className="mono vac-size"
                  style={{ fontSize: 9, color: 'var(--muted)' }}
                >
                  {(JSON.stringify(f.data).length / 1024).toFixed(1)} KB
                </span>
                <span
                  className="mono vac-date"
                  style={{ fontSize: 9, color: 'var(--muted)' }}
                >
                  {formatDate(f.updatedAt)}
                </span>
                <span
                  className="vac-actions"
                  style={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}
                >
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

      <div className="soon-banner" style={{ marginTop: 30, ['--app-soft' as string]: 'rgba(95,224,160,0.08)' }}>
        <div style={{ flex: 1 }}>
          <div className="big">Vāc als gemeinsamer Speicher</div>
          <p>
            Gita legt jedes Dokument als WorkspaceFile ab. Weitere Apps können
            dieselbe Ablage nutzen – Dateien, Verweise und Suche inklusive.
            Cloud-Sync (Cloudflare R2 / D1) ist vorbereitet, aber noch nicht aktiv.
          </p>
        </div>
        <span className="chip">
          <span className="dot" style={{ background: 'var(--accent)' }} /> lokal
        </span>
      </div>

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
