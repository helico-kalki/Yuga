import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowDownUp,
  Copy,
  Download,
  FileText,
  Frame,
  MoreHorizontal,
  PenLine,
  Plus,
  Search,
  Trash2,
  Type,
} from 'lucide-react';
import { createGitaFile, docExcerpt, pageWords } from '../gita/model';
import type { GitaDoc } from '../gita/types';
import { paletteById } from '../lib/palettes';
import {
  createFile,
  deleteFile,
  listFiles,
  putFile,
  type WorkspaceFile,
} from '../lib/storage';
import { download, formatDate, slugify } from '../lib/utils';
import { toast } from '../lib/toast';

type Sort = 'updated' | 'name' | 'created';

export function GitaLibrary() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [files, setFiles] = useState<WorkspaceFile<GitaDoc>[]>([]);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('updated');
  const [menuId, setMenuId] = useState<string | null>(null);
  const [newMenu, setNewMenu] = useState(false);
  const [rename, setRename] = useState<WorkspaceFile<GitaDoc> | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<WorkspaceFile | null>(null);
  const creating = useRef(false);

  const reload = () => {
    listFiles('gita').then((rows) => setFiles(rows as WorkspaceFile<GitaDoc>[]));
  };

  useEffect(() => {
    reload();
    const onChange = () => reload();
    window.addEventListener('yuga:files-changed', onChange);
    return () => window.removeEventListener('yuga:files-changed', onChange);
  }, []);

  useEffect(() => {
    const kind = params.get('new');
    if (!kind || creating.current) return;
    creating.current = true;
    const mode = kind === 'canvas' ? 'canvas' : 'page';
    createGitaFile(mode).then((file) => {
      setParams({}, { replace: true });
      navigate(`/gita/${file.id}`);
    });
  }, [params, navigate, setParams]);

  useEffect(() => {
    if (!menuId && !newMenu) return;
    const close = () => {
      setMenuId(null);
      setNewMenu(false);
    };
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [menuId, newMenu]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = files.filter(
      (f) =>
        !q ||
        f.name.toLowerCase().includes(q) ||
        docExcerpt(f.data, 400).toLowerCase().includes(q),
    );
    return [...filtered].sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name, 'de');
      if (sort === 'created') return b.createdAt - a.createdAt;
      return b.updatedAt - a.updatedAt;
    });
  }, [files, query, sort]);

  const open = (id: string) => navigate(`/gita/${id}`);

  const create = async (mode: 'page' | 'canvas') => {
    setNewMenu(false);
    const file = await createGitaFile(mode);
    navigate(`/gita/${file.id}`);
  };

  const doDuplicate = async (file: WorkspaceFile<GitaDoc>) => {
    setMenuId(null);
    const copy = await createFile<GitaDoc>({
      app: 'gita',
      name: file.name + ' Kopie',
      kind: file.kind,
      data: structuredClone(file.data),
      meta: file.meta,
    });
    toast('Dokument dupliziert');
    navigate(`/gita/${copy.id}`);
  };

  const doRename = async () => {
    if (!rename) return;
    await putFile({ ...rename, name: renameValue.trim() || 'Unbenannt' });
    setRename(null);
    reload();
    toast('Umbenannt');
  };

  const doDelete = async () => {
    if (!confirmDelete) return;
    await deleteFile(confirmDelete.id);
    setConfirmDelete(null);
    reload();
    toast('Dokument gelöscht');
  };

  const exportJson = (file: WorkspaceFile<GitaDoc>) => {
    setMenuId(null);
    download(
      slugify(file.name) + '.json',
      JSON.stringify({ name: file.name, kind: file.kind, document: file.data }, null, 2),
      'application/json',
    );
  };

  return (
    <main className="gita-lib">
      <div className="lib-head">
        <div>
          <span className="eyebrow">Gita · Bibliothek</span>
          <h1>Dokumente</h1>
          <p>
            Textdokumente und Infinite Canvases. Alles liegt lokal in diesem
            Browser und lässt sich jederzeit als Datei mitnehmen.
          </p>
        </div>
        <div className="lib-head-actions">
          <div style={{ position: 'relative' }}>
            <div style={{ display: 'flex' }}>
              <button
                className="btn primary"
                style={{ borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
                onClick={() => create('page')}
              >
                <Plus size={14} /> Neu
              </button>
              <button
                className="btn primary"
                style={{
                  padding: '0 7px',
                  borderTopLeftRadius: 0,
                  borderBottomLeftRadius: 0,
                  borderLeft: '1px solid rgba(0,0,0,0.18)',
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  setNewMenu((v) => !v);
                }}
                aria-label="Dokumenttyp wählen"
              >
                ▾
              </button>
            </div>
            {newMenu && (
              <div
                className="popover"
                style={{ right: 0, top: 38, minWidth: 240 }}
                onClick={(e) => e.stopPropagation()}
              >
                <button className="menu-item" onClick={() => create('page')}>
                  <FileText /> Textdokument
                  <span className="mono" style={{ marginLeft: 'auto', fontSize: 9, color: 'var(--muted)' }}>
                    Text first
                  </span>
                </button>
                <button className="menu-item" onClick={() => create('canvas')}>
                  <PenLine /> Infinite Canvas
                  <span className="mono" style={{ marginLeft: 'auto', fontSize: 9, color: 'var(--muted)' }}>
                    Draw first
                  </span>
                </button>
              </div>
            )}
          </div>
          <button className="btn" onClick={() => navigate('/vac')} title="Alle Dateien">
            Vāc
          </button>
        </div>
      </div>

      <div className="lib-toolbar">
        <div className="search">
          <Search />
          <input
            className="field"
            placeholder="Dokumente durchsuchen …"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="spacer" />
        <span className="lib-count">{shown.length} Dokumente</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <ArrowDownUp size={12} className="muted" />
          <select
            className="field"
            style={{ width: 138, height: 29 }}
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
          >
            <option value="updated">Zuletzt bearbeitet</option>
            <option value="created">Erstelldatum</option>
            <option value="name">Name</option>
          </select>
        </div>
      </div>

      {shown.length === 0 && files.length === 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill,minmax(258px,1fr))',
            gap: 14,
          }}
        >
          <button className="new-card" onClick={() => create('page')} style={{ minHeight: 232 }}>
            <span className="plus">
              <Type size={15} />
            </span>
            <span>Erstes Textdokument</span>
            <span className="mono" style={{ fontSize: 8.5, opacity: 0.5 }}>
              tippen, formatieren, exportieren
            </span>
          </button>
          <button className="new-card" onClick={() => create('canvas')} style={{ minHeight: 232 }}>
            <span className="plus">
              <Frame size={15} />
            </span>
            <span>Erster Canvas</span>
            <span className="mono" style={{ fontSize: 8.5, opacity: 0.5 }}>
              zeichnen, formen, verbinden
            </span>
          </button>
        </div>
      )}

      {files.length > 0 && shown.length === 0 && (
        <div className="lib-empty">Keine Treffer für „{query}“. </div>
      )}

      {shown.length > 0 && (
        <div className="doc-grid">
          {shown.map((file) => (
            <div
              key={file.id}
              className={`doc-card ${menuId === file.id ? 'menu-open' : ''}`}
              onClick={() => open(file.id)}
            >
              <DocPreview file={file} />
              <div className="doc-meta">
                <div className="text">
                  <div className="name truncate">{file.name}</div>
                  <div className="sub">
                    <span>{formatDate(file.updatedAt)}</span>
                    <span>·</span>
                    <span>
                      {file.data.mode === 'page'
                        ? `${pageWords(file.data)} Wörter`
                        : `${file.data.elements.length} Elemente`}
                    </span>
                  </div>
                </div>
                <div style={{ position: 'relative' }} onClick={(e) => e.stopPropagation()}>
                  <button
                    className="iconbtn more"
                    style={{ width: 26, height: 26 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuId(menuId === file.id ? null : file.id);
                    }}
                  >
                    <MoreHorizontal />
                  </button>
                  {menuId === file.id && (
                    <div
                      className="popover"
                      style={{ right: 0, top: 30 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        className="menu-item"
                        onClick={() => {
                          setMenuId(null);
                          setRename(file);
                          setRenameValue(file.name);
                        }}
                      >
                        <PenLine /> Umbenennen
                      </button>
                      <button className="menu-item" onClick={() => doDuplicate(file)}>
                        <Copy /> Duplizieren
                      </button>
                      <button className="menu-item" onClick={() => exportJson(file)}>
                        <Download /> Als JSON exportieren
                      </button>
                      <div className="menu-sep" />
                      <button
                        className="menu-item danger"
                        onClick={() => {
                          setMenuId(null);
                          setConfirmDelete(file);
                        }}
                      >
                        <Trash2 /> Löschen
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
          <button className="new-card" onClick={() => create('page')}>
            <span className="plus">
              <Plus size={15} />
            </span>
            <span>Neues Dokument</span>
          </button>
        </div>
      )}

      <div className="lib-foot">
        <span>Gita v0.1 · lokal gespeichert (IndexedDB)</span>
        <span style={{ display: 'flex', gap: 16 }}>
          <span className="mono">⌘K Befehlspalette</span>
          <span className="mono">Strg+Z Undo</span>
        </span>
      </div>

      {rename && (
        <div className="scrim" onMouseDown={() => setRename(null)}>
          <div className="modal" style={{ maxWidth: 420 }} onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <span className="modal-title">Umbenennen</span>
            </div>
            <div className="modal-body">
              <input
                className="field"
                autoFocus
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && doRename()}
              />
            </div>
            <div className="modal-foot">
              <button className="btn ghost" onClick={() => setRename(null)}>
                Abbrechen
              </button>
              <button className="btn primary" onClick={doRename}>
                Speichern
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="scrim" onMouseDown={() => setConfirmDelete(null)}>
          <div className="modal" style={{ maxWidth: 420 }} onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <span className="modal-title">Dokument löschen?</span>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: 12.5, color: 'var(--dim)', lineHeight: 1.6 }}>
                „{confirmDelete.name}“ wird endgültig aus diesem Browser entfernt.
                Exportiere es vorher, wenn du es behalten möchtest.
              </p>
            </div>
            <div className="modal-foot">
              <button className="btn ghost" onClick={() => setConfirmDelete(null)}>
                Abbrechen
              </button>
              <button className="btn danger" onClick={doDelete}>
                Löschen
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function DocPreview({ file }: { file: WorkspaceFile<GitaDoc> }) {
  const p = paletteById(file.data.palette);
  const excerpt = docExcerpt(file.data, 120);
  const bg = { background: p.background, color: p.ink };

  if (file.data.mode === 'canvas') {
    return (
      <div className="doc-preview" style={bg}>
        <div className="pv-inner">
          <div className="pv-kicker" style={{ color: p.ink }}>
            Canvas · {p.name}
          </div>
        </div>
        {file.data.elements.slice(0, 7).map((el, i) => {
          if (el.type === 'note')
            return (
              <div
                key={el.id}
                className="pv-node"
                style={{
                  left: '12%',
                  top: `${20 + (i % 3) * 24}%`,
                  width: `${Math.min(46, Math.max(26, el.w / 14))}%`,
                  height: 34,
                  color: p.ink,
                  background: el.fill === 'transparent' ? 'transparent' : el.fill,
                  borderColor: p.ink,
                }}
              >
                {el.text.slice(0, 28)}
              </div>
            );
          if (el.type === 'shape')
            return (
              <div
                key={el.id}
                className="pv-node"
                style={{
                  right: '10%',
                  top: '18%',
                  width: 46,
                  height: 34,
                  borderRadius: el.shape === 'ellipse' ? '50%' : 5,
                  background: el.fill,
                  color: p.ink,
                }}
              />
            );
          return null;
        })}
        <svg className="pv-scribble" width="120" height="60" style={{ left: '20%', bottom: '8%' }}>
          <path
            d="M2 40c14-28 24 8 38-10s18-22 34-8 12 24 30 14"
            fill="none"
            stroke={p.accent}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
        <span className="pv-badge" style={{ color: p.ink }}>
          Infinite
        </span>
      </div>
    );
  }

  return (
    <div className="doc-preview" style={bg}>
      <div className="pv-inner">
        <div className="pv-kicker" style={{ color: p.ink }}>
          Text · {p.name}
        </div>
        <div className="pv-title">
          {excerpt ? file.name : 'Ein leeres Blatt.'}
        </div>
        {[92, 100, 78, 86].map((w, i) => (
          <div key={i} className="pv-line" style={{ width: `${w}%`, color: p.ink }} />
        ))}
        {excerpt && (
          <div
            style={{
              marginTop: 6,
              fontFamily: 'var(--serif)',
              fontSize: 10,
              fontStyle: 'italic',
              color: p.accent,
              overflow: 'hidden',
              whiteSpace: 'nowrap',
              textOverflow: 'ellipsis',
            }}
          >
            {excerpt}
          </div>
        )}
      </div>
      <span className="pv-badge" style={{ color: p.ink }}>
        Text
      </span>
    </div>
  );
}
