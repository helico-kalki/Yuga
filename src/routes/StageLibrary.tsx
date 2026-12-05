import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowDownUp,
  Copy,
  Download,
  MoreHorizontal,
  PenLine,
  Plus,
  Presentation,
  Search,
  Trash2,
} from 'lucide-react';
import { createStageFile } from '../stage/model';
import type { StageDeck } from '../stage/types';
import { ResponsiveSlide } from '../stage/SlideView';
import { deckJson } from '../stage/export';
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

export function StageLibrary() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [files, setFiles] = useState<WorkspaceFile<StageDeck>[]>([]);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('updated');
  const [menuId, setMenuId] = useState<string | null>(null);
  const [rename, setRename] = useState<WorkspaceFile<StageDeck> | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<WorkspaceFile<StageDeck> | null>(null);
  const creating = useRef(false);

  const reload = () => {
    listFiles('stage').then((rows) => setFiles(rows as WorkspaceFile<StageDeck>[]));
  };

  useEffect(() => {
    reload();
    const onChange = () => reload();
    window.addEventListener('yuga:files-changed', onChange);
    return () => window.removeEventListener('yuga:files-changed', onChange);
  }, []);

  useEffect(() => {
    if (!params.get('new') || creating.current) return;
    creating.current = true;
    createStageFile().then((file) => {
      setParams({}, { replace: true });
      navigate(`/stage/${file.id}`);
    });
  }, [params, navigate, setParams]);

  useEffect(() => {
    if (!menuId) return;
    const close = () => setMenuId(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [menuId]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = files.filter(
      (f) => !q || f.name.toLowerCase().includes(q) || f.data.theme.includes(q),
    );
    return [...filtered].sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name, 'de');
      if (sort === 'created') return b.createdAt - a.createdAt;
      return b.updatedAt - a.updatedAt;
    });
  }, [files, query, sort]);

  const create = async () => {
    const file = await createStageFile();
    navigate(`/stage/${file.id}`);
  };

  const duplicate = async (file: WorkspaceFile<StageDeck>) => {
    setMenuId(null);
    const copy = await createFile<StageDeck>({
      app: 'stage',
      name: file.name + ' Kopie',
      kind: 'stage.deck',
      data: structuredClone(file.data),
      meta: file.meta,
    });
    toast('Deck dupliziert');
    navigate(`/stage/${copy.id}`);
  };

  const doRename = async () => {
    if (!rename) return;
    await putFile({ ...rename, name: renameValue.trim() || 'Unbenanntes Deck' });
    setRename(null);
    reload();
    toast('Umbenannt');
  };

  const doDelete = async () => {
    if (!confirmDelete) return;
    await deleteFile(confirmDelete.id);
    setConfirmDelete(null);
    reload();
    toast('Deck gelöscht');
  };

  return (
    <main className="gita-lib stage-lib">
      <div className="lib-head">
        <div>
          <span className="eyebrow" style={{ color: 'var(--accent)' }}>
            Stage · Bibliothek
          </span>
          <h1>Decks</h1>
          <p>
            Präsentationen als Flächen: freie Objekte, echte Typografie und ein
            Presenter, der ohne Konto und Upload auskommt.
          </p>
        </div>
        <div className="lib-head-actions">
          <button className="btn primary" onClick={create}>
            <Plus size={14} /> Neues Deck
          </button>
          <button className="btn" onClick={() => navigate('/vac')}>
            Vāc
          </button>
        </div>
      </div>

      <div className="lib-toolbar">
        <div className="search">
          <Search />
          <input
            className="field"
            placeholder="Decks durchsuchen …"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="spacer" />
        <span className="lib-count">{shown.length} Decks</span>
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

      {files.length === 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill,minmax(258px,1fr))',
            gap: 14,
          }}
        >
          <button className="new-card" onClick={create} style={{ minHeight: 200 }}>
            <span className="plus">
              <Presentation size={15} />
            </span>
            <span>Erstes Deck</span>
            <span className="mono" style={{ fontSize: 8.5, opacity: 0.5 }}>
              drei Startfolien, sofort präsentierbar
            </span>
          </button>
        </div>
      )}

      {files.length > 0 && shown.length === 0 && (
        <div className="lib-empty">Keine Treffer für „{query}“.</div>
      )}

      {shown.length > 0 && (
        <div className="doc-grid">
          {shown.map((file) => (
            <div
              key={file.id}
              className={`doc-card ${menuId === file.id ? 'menu-open' : ''}`}
              onClick={() => navigate(`/stage/${file.id}`)}
            >
              <div className="stage-preview">
                {file.data.slides[0] ? (
                  <ResponsiveSlide slide={file.data.slides[0]} theme={file.data.theme} />
                ) : (
                  <div className="stage-preview-empty">Keine Folien</div>
                )}
                <span className="stage-preview-count">{file.data.slides.length} Folien</span>
              </div>
              <div className="doc-meta">
                <div className="text">
                  <div className="name truncate">{file.name}</div>
                  <div className="sub">
                    <span>{formatDate(file.updatedAt)}</span>
                    <span>·</span>
                    <span>Stage</span>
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
                      <button className="menu-item" onClick={() => duplicate(file)}>
                        <Copy /> Duplizieren
                      </button>
                      <button
                        className="menu-item"
                        onClick={() => {
                          setMenuId(null);
                          download(
                            slugify(file.name) + '.json',
                            deckJson(file.data, file.name),
                            'application/json',
                          );
                        }}
                      >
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
          <button className="new-card" onClick={create}>
            <span className="plus">
              <Plus size={15} />
            </span>
            <span>Neues Deck</span>
          </button>
        </div>
      )}

      <div className="lib-foot">
        <span>Stage v0.1 · lokal gespeichert (IndexedDB)</span>
        <span style={{ display: 'flex', gap: 16 }}>
          <span className="mono">⌘⏎ Präsentieren</span>
          <span className="mono">⌘Z Undo</span>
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
              <span className="modal-title">Deck löschen?</span>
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
