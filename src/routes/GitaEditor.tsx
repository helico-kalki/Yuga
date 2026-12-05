import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  FileText,
  Frame,
  PanelRight,
  Redo2,
  TerminalSquare,
  Undo2,
  X,
} from 'lucide-react';
import { CanvasWorkspace } from '../gita/CanvasEditor';
import { PageWorkspace } from '../gita/PageEditor';
import { TerminalPanel } from '../gita/Terminal';
import {
  canvasSvg,
  pageHtml,
  pageJson,
  printHtml,
  svgToPng,
} from '../gita/export';
import { docExcerpt, pageToMarkdown } from '../gita/model';
import { useGita } from '../gita/store';
import type { GitaDoc } from '../gita/types';
import { getFile, putFile, type WorkspaceFile } from '../lib/storage';
import { download, slugify } from '../lib/utils';
import { toast } from '../lib/toast';

type SaveState = 'saved' | 'saving' | 'dirty';

export function GitaEditor() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const file = useGita((s) => s.file);
  const doc = useGita((s) => s.doc);
  const title = useGita((s) => s.title);
  const dirty = useGita((s) => s.dirty);
  const loading = useGita((s) => s.loading);
  const notFound = useGita((s) => s.notFound);
  const terminalOpen = useGita((s) => s.terminalOpen);
  const undo = useGita((s) => s.undo);
  const redo = useGita((s) => s.redo);
  const setMode = useGita((s) => s.setMode);
  const setTitle = useGita((s) => s.setTitle);
  const setPage = useGita((s) => s.setPage);
  const toggleTerminal = useGita((s) => s.toggleTerminal);
  const inspectorOpen = useGita((s) => s.inspectorOpen);
  const toggleInspector = useGita((s) => s.toggleInspector);

  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [exportOpen, setExportOpen] = useState(false);
  const loadedRef = useRef<string | null>(null);

  const saveNow = async () => {
    const state = useGita.getState();
    if (!state.file || !state.doc) return;
    const snapshotDoc = state.doc;
    const snapshotTitle = state.title;
    const latest: WorkspaceFile<GitaDoc> = {
      ...state.file,
      name: snapshotTitle,
      kind: snapshotDoc.mode === 'page' ? 'gita.page' : 'gita.canvas',
      data: snapshotDoc,
      meta: {
        ...state.file.meta,
        mode: snapshotDoc.mode,
        excerpt: docExcerpt(snapshotDoc),
      },
    };
    await putFile(latest);
    const current = useGita.getState();
    if (current.doc === snapshotDoc && current.title === snapshotTitle) {
      useGita.setState({ dirty: false, file: { ...latest, updatedAt: Date.now() } });
      setSaveState('saved');
    }
  };

  useEffect(() => {
    if (!id || loadedRef.current === id) return;
    loadedRef.current = id;
    useGita.getState().clear();
    let cancelled = false;
    getFile<GitaDoc>(id).then((f) => {
      if (cancelled) return;
      if (!f) {
        useGita.getState().setNotFound(true);
        return;
      }
      if (f.app !== 'gita') {
        useGita.getState().setNotFound(true);
        return;
      }
      useGita.getState().init(f as WorkspaceFile<GitaDoc>);
      setSaveState(f.updatedAt ? 'saved' : 'dirty');
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // autosave (debounced)
  useEffect(() => {
    if (!dirty || !doc || !file) return;
    setSaveState('saving');
    const timer = setTimeout(() => {
      void saveNow();
    }, 650);
    return () => clearTimeout(timer);
  }, [dirty, doc, title, file]);

  // flush on close / unmount
  useEffect(() => {
    const flush = () => {
      const state = useGita.getState();
      if (state.dirty) void saveNow();
    };
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '`') {
        e.preventDefault();
        toggleTerminal();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleTerminal]);

  if (loading) {
    return (
      <div style={{ height: 'calc(100vh - 52px)', display: 'grid', placeItems: 'center' }}>
        <div className="mono" style={{ fontSize: 10, color: 'var(--muted)', letterSpacing: '0.14em' }}>
          GITA WIRD GELADEN …
        </div>
      </div>
    );
  }

  if (notFound || !file || !doc) {
    return (
      <div style={{ height: 'calc(100vh - 52px)', display: 'grid', placeItems: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="label" style={{ marginBottom: 14 }}>
            Dokument nicht gefunden
          </div>
          <h2
            style={{
              fontFamily: 'var(--display)',
              fontSize: 30,
              fontWeight: 400,
              letterSpacing: '-0.04em',
              marginBottom: 20,
            }}
          >
            Diese Seite ist leer.
          </h2>
          <button className="btn primary" onClick={() => navigate('/gita')}>
            Zur Bibliothek
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="gita">
      <div className="gita-bar">
        <button className="gita-back" onClick={() => navigate('/gita')} title="Bibliothek">
          <ArrowLeft size={16} />
        </button>
        <div className="gita-title">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Unbenannt"
            aria-label="Dokumenttitel"
          />
        </div>
        <span className={`save-dot ${saveState === 'saving' ? 'saving' : ''}`}>
          {saveState === 'saving' ? '● speichert' : saveState === 'dirty' ? '○ ungespeichert' : '✓ gespeichert'}
        </span>
        <div className="mode-switch">
          <button
            className={doc.mode === 'page' ? 'on' : ''}
            onClick={() => setMode('page')}
            title="Textdokument"
          >
            <FileText /> <span>Text</span>
          </button>
          <button
            className={doc.mode === 'canvas' ? 'on' : ''}
            onClick={() => setMode('canvas')}
            title="Infinite Canvas"
          >
            <Frame /> <span>Canvas</span>
          </button>
        </div>
        <div className="spacer" />
        {doc.mode === 'canvas' && (
          <>
            <button className="iconbtn" onClick={undo} title="Rückgängig (⌘Z)">
              <Undo2 />
            </button>
            <button className="iconbtn" onClick={redo} title="Wiederholen (⇧⌘Z)">
              <Redo2 />
            </button>
            <span className="sep-v" />
          </>
        )}
        <button
          className={`iconbtn ${inspectorOpen ? 'on' : ''}`}
          onClick={toggleInspector}
          title="Inspector"
        >
          <PanelRight />
        </button>
        <button
          className={`iconbtn ${terminalOpen ? 'on' : ''}`}
          onClick={toggleTerminal}
          title="Dokument-Terminal (Ctrl+`)"
        >
          <TerminalSquare />
        </button>
        <button className="btn sm" onClick={() => setExportOpen(true)}>
          <Download size={13} /> Export
        </button>
      </div>

      {doc.mode === 'page' ? (
        <PageWorkspace
          page={doc.page}
          paletteId={doc.palette}
          docTitle={title}
          defaultFont={doc.defaultFont}
          onPageChange={setPage}
          savedLabel={saveState === 'saving' ? 'Speichert …' : 'Lokal gespeichert'}
        />
      ) : (
        <CanvasWorkspace paletteId={doc.palette} />
      )}

      {terminalOpen && <TerminalPanel />}

      {exportOpen && (
        <ExportDialog
          onClose={() => setExportOpen(false)}
          mode={doc.mode}
          onExport={async (fmt) => {
            const state = useGita.getState();
            const d = state.doc!;
            const base = slugify(state.title);
            try {
              if (fmt === 'html' && d.mode === 'page') {
                download(base + '.html', pageHtml(d, state.title), 'text/html');
              } else if (fmt === 'md' && d.mode === 'page') {
                download(
                  base + '.md',
                  `# ${state.title}\n\n${pageToMarkdown(d.page)}`,
                  'text/markdown',
                );
              } else if (fmt === 'json') {
                download(base + '.json', pageJson(d), 'application/json');
              } else if (fmt === 'svg' && d.mode === 'canvas') {
                download(base + '.svg', canvasSvg(d).svg, 'image/svg+xml');
              } else if (fmt === 'png' && d.mode === 'canvas') {
                const { svg, width, height } = canvasSvg(d);
                const blob = await svgToPng(svg, width, height);
                download(base + '.png', blob);
              } else if (fmt === 'pdf') {
                const ok =
                  d.mode === 'page'
                    ? printHtml(pageHtml(d, state.title))
                    : printHtml(
                        `<!doctype html><html><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#fff">${canvasSvg(d).svg}</body></html>`,
                      );
                if (!ok) toast('Popup wurde blockiert', 'error');
              }
              toast('Export gestartet');
              setExportOpen(false);
            } catch {
              toast('Export fehlgeschlagen', 'error');
            }
          }}
        />
      )}
    </div>
  );
}

const FORMATS = {
  page: [
    { id: 'html', fmt: 'HTML', title: 'Webseite', desc: 'Eigenständige HTML-Datei mit Inline-Styles.' },
    { id: 'md', fmt: 'MD', title: 'Markdown', desc: 'Portabel für Git, Obsidian und Co.' },
    { id: 'json', fmt: 'JSON', title: 'Dokument', desc: 'Vollständige Daten zum Wiederimport.' },
    { id: 'pdf', fmt: 'PDF', title: 'Druck / PDF', desc: 'Druckdialog mit sauberem Seitenlayout.' },
  ],
  canvas: [
    { id: 'svg', fmt: 'SVG', title: 'Vektorfläche', desc: 'Alle Elemente als editierbares SVG.' },
    { id: 'png', fmt: 'PNG', title: 'Bild', desc: '2× Auflösung, weißer bzw. Paletten-Grund.' },
    { id: 'json', fmt: 'JSON', title: 'Dokument', desc: 'Vollständige Daten zum Wiederimport.' },
    { id: 'pdf', fmt: 'PDF', title: 'Druck / PDF', desc: 'Canvas als druckbare Seite.' },
  ],
} as const;

function ExportDialog({
  onClose,
  mode,
  onExport,
}: {
  onClose: () => void;
  mode: 'page' | 'canvas';
  onExport: (fmt: string) => void;
}) {
  return (
    <div className="scrim" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <div className="modal-title">Exportieren</div>
            <div className="dialog-note" style={{ marginTop: 4 }}>
              {mode === 'page' ? 'Textdokument' : 'Infinite Canvas'} · lokal, ohne Server
            </div>
          </div>
          <button className="iconbtn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>
        <div className="modal-body">
          <div className="export-grid">
            {FORMATS[mode].map((f) => (
              <button key={f.id} className="export-opt" onClick={() => onExport(f.id)}>
                <span className="fmt">{f.fmt}</span>
                <span>
                  <span className="t">{f.title}</span>
                  <div className="d">{f.desc}</div>
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className="modal-foot">
          <span
            className="dialog-note"
            style={{ marginRight: 'auto', lineHeight: 1.5 }}
          >
            Tipp: Das Terminal kennt <b>export json</b>.
          </span>
          <button className="btn ghost" onClick={onClose}>
            Schließen
          </button>
        </div>
      </div>
    </div>
  );
}
