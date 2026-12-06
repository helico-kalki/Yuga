import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  PanelRight,
  Redo2,
  Undo2,
  X,
} from 'lucide-react';
import { CanvasWorkspace } from '../docs/CanvasEditor';
import { PageWorkspace } from '../docs/PageEditor';
import {
  canvasSvg,
  pageHtml,
  pageJson,
  printHtml,
  svgToPng,
} from '../docs/export';
import { docExcerpt, docPages, pageToMarkdown } from '../docs/model';
import { useDocStore } from '../docs/store';
import type { Doc, DocMode } from '../docs/types';
import { getFile, putFile, type WorkspaceFile } from '../lib/storage';
import { tr } from '../lib/i18n';
import { download, slugify } from '../lib/utils';
import { toast } from '../lib/toast';

type SaveState = 'saved' | 'saving' | 'dirty';

export function DocEditor({ variant }: { variant: 'text' | 'canvas' }) {
  const { id } = useParams<{ id: string }>();
  const mode: DocMode = variant === 'text' ? 'page' : 'canvas';
  const navigate = useNavigate();
  const file = useDocStore((s) => s.file);
  const doc = useDocStore((s) => s.doc);
  const title = useDocStore((s) => s.title);
  const dirty = useDocStore((s) => s.dirty);
  const loading = useDocStore((s) => s.loading);
  const notFound = useDocStore((s) => s.notFound);
  const undo = useDocStore((s) => s.undo);
  const redo = useDocStore((s) => s.redo);
  const setTitle = useDocStore((s) => s.setTitle);
  const setPages = useDocStore((s) => s.setPages);
  const inspectorOpen = useDocStore((s) => s.inspectorOpen);
  const toggleInspector = useDocStore((s) => s.toggleInspector);

  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [exportOpen, setExportOpen] = useState(false);

  const saveNow = async () => {
    const state = useDocStore.getState();
    if (!state.file || !state.doc) return;
    const snapshotDoc = state.doc;
    const snapshotTitle = state.title;
    const latest: WorkspaceFile<Doc> = {
      ...state.file,
      name: snapshotTitle,
      kind: variant === 'text' ? 'text.page' : 'canvas.doc',
      data: snapshotDoc,
      meta: {
        ...state.file.meta,
        mode: snapshotDoc.mode,
        excerpt: docExcerpt(snapshotDoc),
      },
    };
    await putFile(latest);
    const current = useDocStore.getState();
    if (current.doc === snapshotDoc && current.title === snapshotTitle) {
      useDocStore.setState({ dirty: false, file: { ...latest, updatedAt: Date.now() } });
      setSaveState('saved');
    }
  };

  useEffect(() => {
    if (!id) return;
    useDocStore.getState().clear();
    let cancelled = false;
    getFile<Doc>(id).then((f) => {
      if (cancelled) return;
      if (!f) {
        useDocStore.getState().setNotFound(true);
        return;
      }
      const expected = variant === 'text' ? 'text' : 'canvas';
      if (f.app !== expected) {
        useDocStore.getState().setNotFound(true);
        return;
      }
      const normalized: WorkspaceFile<Doc> = {
        ...f,
        kind: variant === 'text' ? 'text.page' : 'canvas.doc',
        data: { ...f.data, mode },
        meta: { ...f.meta, mode },
      };
      useDocStore.getState().init(normalized);
      setSaveState(f.updatedAt ? 'saved' : 'dirty');
    });
    return () => {
      cancelled = true;
    };
  }, [id, mode, variant]);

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
      const state = useDocStore.getState();
      if (state.dirty) void saveNow();
    };
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, []);

  if (loading) {
    return (
      <div style={{ height: 'calc(100vh - 52px)', display: 'grid', placeItems: 'center' }}>
        <div className="mono" style={{ fontSize: 10, color: 'var(--muted)', letterSpacing: '0.14em' }}>
          DOKUMENT WIRD GELADEN …
        </div>
      </div>
    );
  }

  if (notFound || !file || !doc) {
    return (
      <div style={{ height: 'calc(100vh - 52px)', display: 'grid', placeItems: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="label" style={{ marginBottom: 14 }}>
            {tr('Dokument nicht gefunden')}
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
            {tr('Diese Seite ist leer.')}
          </h2>
          <button className="btn primary" onClick={() => navigate(`/?app=${variant}`)}>
            {tr('Zu den Dateien')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="doc">
      <div className="doc-bar">
        <button className="doc-back" onClick={() => navigate(`/?app=${variant}`)} title={tr('Files · Dateien')}>
          <ArrowLeft size={16} />
        </button>
        <div className="doc-title">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={tr(variant === 'text' ? 'Unbenanntes Dokument' : 'Unbenannter Canvas')}
            aria-label={tr(variant === 'text' ? 'Dokumenttitel' : 'Canvas-Name')}
          />
        </div>
        <span className={`save-dot ${saveState === 'saving' ? 'saving' : ''}`}>
          {saveState === 'saving'
            ? tr('● speichert')
            : saveState === 'dirty'
              ? tr('○ ungespeichert')
              : tr('✓ gespeichert')}
        </span>
        <div className="spacer" />
        {doc.mode === 'canvas' && (
          <>
            <button className="iconbtn" onClick={undo} title={tr('Rückgängig (⌘Z)')}>
              <Undo2 />
            </button>
            <button className="iconbtn" onClick={redo} title={tr('Wiederholen (⇧⌘Z)')}>
              <Redo2 />
            </button>
            <span className="sep-v" />
          </>
        )}
        {doc.mode === 'canvas' && (
          <button
            className={`iconbtn ${inspectorOpen ? 'on' : ''}`}
            onClick={toggleInspector}
            title="Inspector"
          >
            <PanelRight />
          </button>
        )}
        <button className="btn sm" onClick={() => setExportOpen(true)}>
          <Download size={13} /> Export
        </button>
      </div>

      {doc.mode === 'page' ? (
        <PageWorkspace
          pages={docPages(doc)}
          pageSetup={doc.pageSetup}
          paletteId={doc.palette}
          docTitle={title}
          defaultFont={doc.defaultFont}
          onPagesChange={setPages}
          savedLabel={tr(saveState === 'saving' ? 'Speichert …' : 'Lokal gespeichert')}
        />
      ) : (
        <CanvasWorkspace paletteId={doc.palette} />
      )}

      {exportOpen && (
        <ExportDialog
          onClose={() => setExportOpen(false)}
          mode={doc.mode}
          onExport={async (fmt) => {
            const state = useDocStore.getState();
            const d = state.doc!;
            const base = slugify(state.title);
            try {
              if (fmt === 'html' && d.mode === 'page') {
                download(base + '.html', pageHtml(d, state.title), 'text/html');
              } else if (fmt === 'md' && d.mode === 'page') {
                download(
                  base + '.md',
                  `# ${state.title}\n\n${docPages(d)
                    .map((page) => pageToMarkdown(page))
                    .join('\n\n---\n\n')}`,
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
                if (!ok) toast(tr('Popup wurde blockiert'), 'error');
              }
              toast(tr('Export gestartet'));
              setExportOpen(false);
            } catch {
              toast(tr('Export fehlgeschlagen'), 'error');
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
            <div className="modal-title">{tr('Exportieren')}</div>
            <div className="dialog-note" style={{ marginTop: 4 }}>
              {tr(mode === 'page' ? 'Textdokument' : 'Canvas')} · {tr('lokal, ohne Server')}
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
                  <span className="t">{tr(f.title)}</span>
                  <div className="d">{tr(f.desc)}</div>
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
            {tr('Tipp: JSON lässt sich in Files wieder importieren.')}
          </span>
          <button className="btn ghost" onClick={onClose}>
            {tr('Schließen')}
          </button>
        </div>
      </div>
    </div>
  );
}

export function TextEditor() {
  return <DocEditor variant="text" />;
}

export function CanvasEditor() {
  return <DocEditor variant="canvas" />;
}
