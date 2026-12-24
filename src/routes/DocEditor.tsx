import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  FileJson,
  Files,
  PanelRight,
  Pencil,
  Play,
  Settings2,
  Terminal as TerminalIcon,
  X,
} from 'lucide-react';
import { PageToolsDialog } from '../docs/PageToolsDialog';
import { CanvasWorkspace, importCanvasJsonText } from '../docs/CanvasEditor';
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
import { ElementDefaults } from '../docs/Inspector';
import type { Doc, DocMode } from '../docs/types';
import { createFile, getFile, putFile, type WorkspaceFile } from '../lib/storage';
import { tr } from '../lib/i18n';
import { download, slugify } from '../lib/utils';
import { openTerminalForFile } from '../lib/openTerminal';
import { useFileUpdated } from '../lib/aiActions';
import { RenameDialog } from '../components/RenameDialog';
import { MobileBarMenu } from '../components/MobileBarMenu';
import { subscribeCollab, useCollabPeerCount } from '../lib/collab';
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
  const setTitle = useDocStore((s) => s.setTitle);
  const setPageSetup = useDocStore((s) => s.setPageSetup);
  const setPages = useDocStore((s) => s.setPages);
  const setPageTransforms = useDocStore((s) => s.setPageTransforms);
  const [pagesOpen, setPagesOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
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

  /* Another tab editing the same document wins only when this one has no
     unsaved edits; local typing is never silently discarded. */
  useEffect(() => {
    if (!id) return;
    const expected = variant === 'text' ? 'text' : 'canvas';
    return subscribeCollab(id, (message) => {
      if (message.type !== 'file') return;
      const state = useDocStore.getState();
      if (!state.doc || state.dirty) return;
      if (message.file.app !== expected) return;
      if (message.file.updatedAt <= (state.file?.updatedAt ?? 0)) return;
      if (JSON.stringify(message.file.data) === JSON.stringify(state.doc)) {
        useDocStore.setState({
          file: { ...state.file!, ...(message.file as WorkspaceFile<Doc>) },
        });
        return;
      }
      state.replaceDoc(message.file.data as Doc, false);
      useDocStore.setState({
        file: message.file as WorkspaceFile<Doc>,
        title: message.file.name,
        dirty: false,
        loading: false,
        notFound: false,
      });
      setSaveState('saved');
    });
  }, [id, variant]);

  const peers = useCollabPeerCount(file?.id);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [exportOpen, setExportOpen] = useState(false);
  const jsonInput = useRef<HTMLInputElement>(null);

  const importJsonFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = importCanvasJsonText(String(reader.result));
      if (result.ok) toast(tr('JSON importiert'));
      else toast(tr(result.error), 'error');
    };
    reader.readAsText(file);
  };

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

  /* Page-level undo: outside the editor, Cmd/Ctrl+Z steps through page actions. */
  useEffect(() => {
    if (doc?.mode !== 'page') return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      if (event.key.toLowerCase() !== 'z') return;
      const target = event.target as Element | null;
      if (
        target?.closest(
          '.tiptap, [contenteditable="true"], input, textarea, select',
        )
      ) {
        return;
      }
      const state = useDocStore.getState();
      if (event.shiftKey) {
        if (!state.future.length) return;
        event.preventDefault();
        state.redo();
        return;
      }
      if (!state.past.length) return;
      event.preventDefault();
      state.undo();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [doc?.mode]);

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
          <button
            type="button"
            className="doc-title-btn title-btn"
            title={tr('Umbenennen')}
            onClick={() => setRenaming(true)}
          >
            {title || tr(variant === 'text' ? 'Doc' : 'Canvas')}
          </button>
        </div>
        <span className={`save-dot ${saveState === 'saving' && peers === 0 ? 'saving' : ''}`}>
          {peers > 0
            ? tr('Live')
            : saveState === 'saving'
              ? tr('Speichert …')
              : saveState === 'dirty'
                ? tr('○ ungespeichert')
                : tr('✓ gespeichert')}
        </span>
        <div className="spacer" />
        {doc.mode === 'page' && (
          <button
            className={`iconbtn bar-desktop ${pagesOpen ? 'on' : ''}`}
            onClick={() => setPagesOpen(true)}
            title={tr('Seiten-Werkzeuge')}
          >
            <Files />
          </button>
        )}
        {doc.mode === 'canvas' && (
          <button
            className="iconbtn"
            disabled={!(doc.scenes ?? []).some((scene) => !scene.excluded)}
            onClick={() => window.dispatchEvent(new CustomEvent('yuga:present-scene'))}
            title={tr('Szenen präsentieren')}
          >
            <Play size={15} />
          </button>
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
        <div className="form-tools bar-desktop">
          <button
            className="form-top-btn"
            onClick={() => setSetupOpen(true)}
            title={tr('Setup')}
          >
            <Settings2 size={14} />
          </button>
          <button
            className="form-top-btn"
            onClick={() => {
              void saveNow().then(() => openTerminalForFile(navigate, file?.id));
            }}
            disabled={!file}
            title={tr('Chat mit dieser Datei als Kontext')}
          >
            <TerminalIcon size={14} />
          </button>
          {doc.mode === 'canvas' && (
            <>
              <button
                className="form-top-btn"
                onClick={() => jsonInput.current?.click()}
                title={tr('JSON importieren')}
              >
                <FileJson size={14} />
              </button>
              <input
                ref={jsonInput}
                type="file"
                accept=".json,application/json"
                style={{ display: 'none' }}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) importJsonFile(file);
                  event.target.value = '';
                }}
              />
            </>
          )}
          <button
            className="form-top-btn"
            onClick={() => setExportOpen(true)}
            title={tr('Exportieren')}
          >
            <Download size={14} />
          </button>
        </div>
        <MobileBarMenu
          items={[
            {
              id: 'rename',
              label: tr('Umbenennen'),
              icon: <Pencil size={12} />,
              onSelect: () => setRenaming(true),
            },
            ...(doc.mode === 'page'
              ? [
                  {
                    id: 'pages',
                    label: tr('Seiten-Werkzeuge'),
                    icon: <Files size={12} />,
                    onSelect: () => setPagesOpen(true),
                  },
                ]
              : []),
            {
              id: 'setup',
              label: tr('Setup'),
              icon: <Settings2 size={12} />,
              onSelect: () => setSetupOpen(true),
            },
            {
              id: 'chat',
              label: tr('Chat mit dieser Datei als Kontext'),
              icon: <TerminalIcon size={12} />,
              disabled: !file,
              onSelect: () => {
                void saveNow().then(() => openTerminalForFile(navigate, file?.id));
              },
            },
            ...(doc.mode === 'canvas'
              ? [
                  {
                    id: 'import',
                    label: tr('JSON importieren'),
                    icon: <FileJson size={12} />,
                    onSelect: () => jsonInput.current?.click(),
                  },
                ]
              : []),
            {
              id: 'export',
              label: tr('Exportieren'),
              icon: <Download size={12} />,
              onSelect: () => setExportOpen(true),
            },
          ]}
        />
      </div>

      <RenameDialog
        open={renaming}
        name={title}
        placeholder={tr(variant === 'text' ? 'Doc' : 'Canvas')}
        onConfirm={(name) => {
          setRenaming(false);
          setTitle(name);
        }}
        onCancel={() => setRenaming(false)}
      />

      {doc.mode === 'page' ? (
        <PageWorkspace
          pages={docPages(doc)}
          pageSetup={doc.pageSetup}
          paletteId={doc.palette}
          defaultFont={doc.defaultFont}
          onPagesChange={setPages}
          pageTransforms={doc.pageTransforms}
          onPageAction={(index, action) => {
            const list = docPages(doc);
            const transforms = list.map((_, i) => doc.pageTransforms?.[i] ?? {});
            if (action === 'add') {
              useDocStore.getState().pushHistory();
              setPages([...list, { type: 'doc', content: [{ type: 'paragraph' }] }]);
              setPageTransforms([...transforms, {}]);
              return;
            }
            if (action === 'delete') {
              if (list.length < 2) {
                toast(tr('Mindestens eine Seite muss bleiben.'), 'error');
                return;
              }
              useDocStore.getState().pushHistory();
              setPages(list.filter((_, i) => i !== index));
              setPageTransforms(transforms.filter((_, i) => i !== index));
              return;
            }
            if (action === 'duplicate') {
              useDocStore.getState().pushHistory();
              const next = [...list];
              next.splice(index + 1, 0, structuredClone(list[index]));
              setPages(next);
              setPageTransforms([...transforms.slice(0, index + 1), { ...transforms[index] }, ...transforms.slice(index + 1)]);
              return;
            }
            const to = action === 'up' ? index - 1 : index + 1;
            if (to < 0 || to >= list.length) return;
            useDocStore.getState().pushHistory();
            const next = [...list];
            [next[index], next[to]] = [next[to], next[index]];
            setPages(next);
            const nextTransforms = [...transforms];
            [nextTransforms[index], nextTransforms[to]] = [nextTransforms[to], nextTransforms[index]];
            setPageTransforms(nextTransforms);
          }}
        />
      ) : (
        <CanvasWorkspace paletteId={doc.palette} />
      )}

      {pagesOpen && doc.mode === 'page' && (
        <PageToolsDialog
          doc={doc}
          title={title}
          pages={docPages(doc)}
          transforms={docPages(doc).map((_, index) => doc.pageTransforms?.[index] ?? {})}
          onCreateDoc={async (name, pages) => {
            await createFile<Doc>({
              app: 'text',
              name,
              kind: 'text.page',
              data: {
                ...doc,
                pages,
                page: pages[0],
                pageTransforms: [],
              },
              meta: { mode: 'page', excerpt: '' },
            });
          }}
          onApply={(pages, transforms, setup) => {
            useDocStore.getState().pushHistory();
            setPages(pages);
            setPageTransforms(transforms);
            if (setup) setPageSetup(setup);
          }}
          onClose={() => setPagesOpen(false)}
        />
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
                <div className="modal-title">Setup</div>
                {doc.mode === 'page' && (
                  <div className="dialog-note" style={{ marginTop: 4 }}>
                    {setupMetrics.width} × {setupMetrics.height} px · {marginsCm.x} × {marginsCm.y} cm
                  </div>
                )}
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
              {doc.mode === 'canvas' && (
                <div className="insp-sec setup-sec">
                  <div className="insp-sec-title">{tr('Standard für neue Elemente')}</div>
                  <ElementDefaults />
                </div>
              )}
              {doc.mode === 'page' && (
              <>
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
              </>
              )}
              <div className="insp-sec setup-sec">
                <div className="insp-sec-title">Theme</div>
                <PaletteManager
                  embedded
                  currentId={doc.palette}
                  onSelect={(paletteId) => useDocStore.getState().setPalette(paletteId)}
                  onEdited={(before, after) =>
                    useDocStore.getState().recolorPalette(before, after)
                  }
                  onClose={() => setSetupOpen(false)}
                />
              </div>
            </div>
          </div>
        </div>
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
