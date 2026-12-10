import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  Palette as PaletteIcon,
  PanelRight,
  Settings2,
  Redo2,
  Terminal as TerminalIcon,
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
import {
  docToDocx,
  docToEpub,
  docToOdt,
  docToPdf,
  docToRtf,
  docToText,
} from '../docs/docFormats';
import {
  DEFAULT_PAGE_SETUP,
  PAGE_GEOMETRY,
  PAGE_MARGINS,
  pageMarginsCm,
  pageMetrics,
  type PageFormat,
  type PageMargin,
} from '../docs/types';
import { useDocStore } from '../docs/store';
import { PaletteManager } from '../docs/PaletteManager';
import type { Doc, DocMode } from '../docs/types';
import { getFile, putFile, type WorkspaceFile } from '../lib/storage';
import { tr } from '../lib/i18n';
import { download, slugify } from '../lib/utils';
import { openTerminalForFile } from '../lib/openTerminal';
import { useFileUpdated } from '../lib/aiActions';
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
  const setPageSetup = useDocStore((s) => s.setPageSetup);
  const setPages = useDocStore((s) => s.setPages);
  const inspectorOpen = useDocStore((s) => s.inspectorOpen);
  const toggleInspector = useDocStore((s) => s.toggleInspector);

  /* The chat can change the palette or rename the file from its own tab. */
  useFileUpdated(file?.id, (update) => {
    const store = useDocStore.getState();
    if (update.name) store.setTitle(update.name);
    const data = update.data as Doc | undefined;
    if (!data || !store.doc) return;
    const structural =
      JSON.stringify(data.elements ?? null) !== JSON.stringify(store.doc.elements) ||
      JSON.stringify(data.pages ?? null) !== JSON.stringify(store.doc.pages ?? null) ||
      (store.doc.mode === 'page' &&
        JSON.stringify(data.page ?? null) !== JSON.stringify(store.doc.page));
    if (structural) {
      store.replaceDoc(data);
      return;
    }
    if (data.palette && store.doc.palette !== data.palette) store.setPalette(data.palette);
  });

  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [exportOpen, setExportOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);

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
          {tr('DOKUMENT WIRD GELADEN …')}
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

  const setup = doc.pageSetup ?? DEFAULT_PAGE_SETUP;
  const setupMetrics = pageMetrics(setup);
  const marginsCm = pageMarginsCm(setup);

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
            placeholder={tr(variant === 'text' ? 'Doc' : 'Canvas')}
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
        {doc.mode === 'page' && (
          <button
            className="btn sm"
            onClick={() => setSetupOpen(true)}
            title={tr('Seiteneinrichtung')}
          >
            <Settings2 size={13} /> {tr('Seiteneinrichtung')}
          </button>
        )}
        <button
          className="btn sm"
          onClick={() => setThemeOpen(true)}
          title={tr('Theme bearbeiten')}
        >
          <PaletteIcon size={13} /> Theme
        </button>
        <button
          className="btn sm"
          onClick={() => {
            void saveNow().then(() => openTerminalForFile(navigate, file?.id));
          }}
          disabled={!file}
          title={tr('Chat mit dieser Datei als Kontext')}
        >
          <TerminalIcon size={13} /> Terminal
        </button>
        <button className="btn sm" onClick={() => setExportOpen(true)}>
          <Download size={13} /> Export
        </button>
      </div>

      {doc.mode === 'page' ? (
        <PageWorkspace
          pages={docPages(doc)}
          pageSetup={doc.pageSetup}
          paletteId={doc.palette}
          defaultFont={doc.defaultFont}
          onPagesChange={setPages}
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
                if (d.mode === 'page') {
                  download(base + '.pdf', docToPdf(d, state.title), 'application/pdf');
                } else {
                  const ok = printHtml(
                    `<!doctype html><html><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#fff">${canvasSvg(d).svg}</body></html>`,
                  );
                  if (!ok) toast(tr('Popup wurde blockiert'), 'error');
                }
              } else if (fmt === 'print' && d.mode === 'page') {
                const ok = printHtml(pageHtml(d, state.title));
                if (!ok) toast(tr('Popup wurde blockiert'), 'error');
              } else if (fmt === 'docx' && d.mode === 'page') {
                download(base + '.docx', docToDocx(d, state.title), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
              } else if (fmt === 'odt' && d.mode === 'page') {
                download(base + '.odt', docToOdt(d, state.title), 'application/vnd.oasis.opendocument.text');
              } else if (fmt === 'epub' && d.mode === 'page') {
                download(base + '.epub', docToEpub(d, state.title), 'application/epub+zip');
              } else if (fmt === 'rtf' && d.mode === 'page') {
                download(base + '.rtf', docToRtf(d, state.title), 'application/rtf');
              } else if (fmt === 'txt' && d.mode === 'page') {
                download(base + '.txt', docToText(d), 'text/plain');
              }
              toast(tr('Export gestartet'));
              setExportOpen(false);
            } catch {
              toast(tr('Export fehlgeschlagen'), 'error');
            }
          }}
        />
      )}

      {setupOpen && (
        <div className="scrim" onMouseDown={() => setSetupOpen(false)}>
          <div
            className="modal page-setup-modal"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="modal-head">
              <div>
                <div className="modal-title">{tr('Seiteneinrichtung')}</div>
                <div className="dialog-note" style={{ marginTop: 4 }}>
                  {setupMetrics.width} × {setupMetrics.height} px · {marginsCm.x} × {marginsCm.y} cm
                </div>
              </div>
              <button
                className="iconbtn"
                title={tr('Schließen')}
                onClick={() => setSetupOpen(false)}
              >
                <X size={15} />
              </button>
            </div>
            <div className="modal-body">
              <div className="insp-field">
                <span>{tr('Format')}</span>
                <select
                  className="field"
                  value={setup.format}
                  onChange={(event) =>
                    setPageSetup({ ...setup, format: event.target.value as PageFormat })
                  }
                >
                  {(Object.keys(PAGE_GEOMETRY) as PageFormat[]).map((format) => (
                    <option key={format} value={format}>
                      {tr(PAGE_GEOMETRY[format].label)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="insp-field">
                <span>{tr('Ausrichtung')}</span>
                <div className="mini-seg" style={{ width: 126 }}>
                  <button
                    className={setup.orientation === 'portrait' ? 'on' : ''}
                    onClick={() => setPageSetup({ ...setup, orientation: 'portrait' })}
                  >
                    {tr('hoch')}
                  </button>
                  <button
                    className={setup.orientation === 'landscape' ? 'on' : ''}
                    onClick={() => setPageSetup({ ...setup, orientation: 'landscape' })}
                  >
                    {tr('quer')}
                  </button>
                </div>
              </div>
              <div className="insp-field">
                <span>{tr('Horizontal (cm)')}</span>
                <input
                  className="field"
                  type="number"
                  min={0.5}
                  max={6}
                  step={0.1}
                  value={marginsCm.x}
                  onChange={(event) =>
                    setPageSetup({
                      ...setup,
                      marginX: Math.min(6, Math.max(0.5, Number(event.target.value) || 0.5)),
                    })
                  }
                />
              </div>
              <div className="insp-field">
                <span>{tr('Vertikal (cm)')}</span>
                <input
                  className="field"
                  type="number"
                  min={0.5}
                  max={6}
                  step={0.1}
                  value={marginsCm.y}
                  onChange={(event) =>
                    setPageSetup({
                      ...setup,
                      marginY: Math.min(6, Math.max(0.5, Number(event.target.value) || 0.5)),
                    })
                  }
                />
              </div>
              <div className="insp-field">
                <span>{tr('Ränder')}</span>
                <select
                  className="field"
                  value={setup.margin}
                  onChange={(event) =>
                    setPageSetup({
                      ...setup,
                      margin: event.target.value as PageMargin,
                      marginX: undefined,
                      marginY: undefined,
                    })
                  }
                >
                  {(Object.keys(PAGE_MARGINS) as PageMargin[]).map((margin) => (
                    <option key={margin} value={margin}>
                      {tr(PAGE_MARGINS[margin].label)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      )}

      {themeOpen && (
        <PaletteManager
          currentId={doc.palette}
          onSelect={(paletteId) => useDocStore.getState().setPalette(paletteId)}
          onEdited={(before, after) => useDocStore.getState().recolorPalette(before, after)}
          onClose={() => setThemeOpen(false)}
        />
      )}
    </div>
  );
}

const FORMATS = {
  page: [
    { id: 'json', fmt: 'JSON', title: 'JSON', note: 'verlustfrei' },
    { id: 'pdf', fmt: 'PDF', title: 'PDF' },
    { id: 'print', fmt: 'PDF', title: 'Drucken' },
    { id: 'docx', fmt: 'DOCX', title: 'Word' },
    { id: 'odt', fmt: 'ODT', title: 'OpenDocument' },
    { id: 'html', fmt: 'HTML', title: 'Webseite' },
    { id: 'md', fmt: 'MD', title: 'Markdown' },
    { id: 'rtf', fmt: 'RTF', title: 'Rich Text' },
    { id: 'txt', fmt: 'TXT', title: 'Reiner Text' },
    { id: 'epub', fmt: 'EPUB', title: 'E-Book' },
  ],
  canvas: [
    { id: 'svg', fmt: 'SVG', title: 'Vektorfläche' },
    { id: 'png', fmt: 'PNG', title: 'Bild' },
    { id: 'json', fmt: 'JSON', title: 'JSON', note: 'verlustfrei' },
    { id: 'pdf', fmt: 'PDF', title: 'Drucken' },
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
          <div className="modal-title">{tr('Exportieren')}</div>
          <button className="iconbtn" onClick={onClose} title={tr('Schließen')}>
            <X size={15} />
          </button>
        </div>
        <div className="modal-body">
          <div className="export-grid">
            {FORMATS[mode].map((f) => (
              <button key={f.id} className="export-opt" onClick={() => onExport(f.id)}>
                <span className="fmt">{f.fmt}</span>
                <span className="t">{tr(f.title)}</span>
                {'note' in f && <span className="d">{tr(f.note)}</span>}
              </button>
            ))}
          </div>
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
