import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Download,
  Eye,
  EyeOff,
  Plus,
  RotateCcw,
  Terminal as TerminalIcon,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  deleteFile,
  getFile,
  listFiles,
  putFile,
  type WorkspaceFile,
} from '../lib/storage';
import { download, formatDate, slugify, uid } from '../lib/utils';
import { toast } from '../lib/toast';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { createMathFile, sheetExcerpt } from '../math/model';
import { openTerminalForFile } from '../lib/openTerminal';
import { useFileUpdated } from '../lib/aiActions';
import { evaluate, formatNumber } from '../math/engine';
import { MathPlot } from '../math/Plot';
import { tr } from '../lib/i18n';
import {
  CURVE_COLORS,
  type MathEntry,
  type MathFunction,
  type MathSheet,
} from '../math/types';

type SaveState = 'saved' | 'saving' | 'dirty';

const KEYS: { label: string; value: string; kind?: 'op' | 'fn' | 'clear' }[] = [
  { label: '7', value: '7' },
  { label: '8', value: '8' },
  { label: '9', value: '9' },
  { label: '÷', value: '/', kind: 'op' },
  { label: '4', value: '4' },
  { label: '5', value: '5' },
  { label: '6', value: '6' },
  { label: '×', value: '*', kind: 'op' },
  { label: '1', value: '1' },
  { label: '2', value: '2' },
  { label: '3', value: '3' },
  { label: '−', value: '-', kind: 'op' },
  { label: '0', value: '0' },
  { label: '.', value: '.' },
  { label: '(', value: '(' },
  { label: ')', value: ')' },
  { label: 'x²', value: '^2' },
  { label: '√', value: 'sqrt(', kind: 'fn' },
  { label: 'π', value: 'pi' },
  { label: 'x', value: 'x' },
  { label: 'sin', value: 'sin(', kind: 'fn' },
  { label: 'cos', value: 'cos(', kind: 'fn' },
  { label: 'tan', value: 'tan(', kind: 'fn' },
  { label: 'ans', value: 'ans' },
];

export function MathPage() {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();

  const [files, setFiles] = useState<WorkspaceFile<MathSheet>[] | null>(null);
  const [pendingDelete, setPendingDelete] = useState<WorkspaceFile<MathSheet> | null>(null);
  const [file, setFile] = useState<WorkspaceFile<MathSheet> | null>(null);
  const [sheet, setSheet] = useState<MathSheet | null>(null);
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [expr, setExpr] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [rangeOpen, setRangeOpen] = useState(false);

  /* The chat can flip the angle unit or rename the sheet from its own tab. */
  useFileUpdated(file?.id, (update) => {
    if (update.name) setTitle(update.name);
    const data = update.data as Partial<MathSheet> | undefined;
    if (typeof data?.degrees !== 'boolean') return;
    setSheet((current) =>
      !current || current.degrees === data.degrees ? current : { ...current, degrees: data.degrees! },
    );
  });

  const openTerminalForSheet = async () => {
    if (!file || !sheet) return;
    await putFile({
      ...file,
      name: title.trim() || 'Math Sheet',
      data: sheet,
      meta: {
        expressions: sheet.history.length,
        functions: sheet.functions.filter((f) => f.expression.trim()).length,
        excerpt: sheetExcerpt(sheet),
      },
    });
    openTerminalForFile(navigate, file.id);
  };

  const inputRef = useRef<HTMLInputElement>(null);
  const readyRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  const latestRef = useRef<{ file: WorkspaceFile<MathSheet> | null; sheet: MathSheet | null; title: string }>({
    file: null,
    sheet: null,
    title: '',
  });

  useEffect(() => {
    let cancelled = false;
    listFiles('math').then((rows) => {
      if (!cancelled) setFiles(rows as WorkspaceFile<MathSheet>[]);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load the sheet from the route, or pick/create one for /math.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    setError(null);

    if (!id) {
      (async () => {
        const rows = (await listFiles('math')) as WorkspaceFile<MathSheet>[];
        if (cancelled) return;
        if (rows.length > 0) {
          navigate(`/math/${rows[0].id}`, { replace: true });
          return;
        }
        const created = await createMathFile();
        if (cancelled) return;
        setFiles((await listFiles('math')) as WorkspaceFile<MathSheet>[]);
        navigate(`/math/${created.id}`, { replace: true });
      })();
      return () => {
        cancelled = true;
      };
    }

    getFile<MathSheet>(id).then((f) => {
      if (cancelled) return;
      if (!f) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      setFile(f);
      setSheet(f.data);
      setTitle(f.name);
      setSaveState('saved');
      setLoading(false);
      setExpr('');
    });

    return () => {
      cancelled = true;
    };
  }, [id, navigate]);

  // Autosave the sheet into the shared workspace.
  useEffect(() => {
    if (!file || !sheet) return;
    if (readyRef.current !== file.id) {
      readyRef.current = file.id;
      return;
    }
    setSaveState('dirty');
    dirtyRef.current = true;
    const timer = window.setTimeout(async () => {
      setSaveState('saving');
      await putFile({
        ...file,
        name: title.trim() || 'Math Sheet',
        data: sheet,
        meta: {
          expressions: sheet.history.length,
          functions: sheet.functions.filter((f) => f.expression.trim()).length,
          excerpt: sheetExcerpt(sheet),
        },
      });
      dirtyRef.current = false;
      setSaveState('saved');
      setFiles((await listFiles('math')) as WorkspaceFile<MathSheet>[]);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [sheet, title, file]);

  useEffect(() => {
    latestRef.current = { file, sheet, title };
  }, [file, sheet, title]);

  // Flush pending edits when the tab closes or the sheet is left.
  useEffect(() => {
    const flush = () => {
      const latest = latestRef.current;
      if (!dirtyRef.current || !latest.file || !latest.sheet) return;
      if (readyRef.current !== latest.file.id) return;
      dirtyRef.current = false;
      void putFile({
        ...latest.file,
        name: latest.title.trim() || 'Math Sheet',
        data: latest.sheet,
        meta: {
          expressions: latest.sheet.history.length,
          functions: latest.sheet.functions.filter((f) => f.expression.trim()).length,
          excerpt: sheetExcerpt(latest.sheet),
        },
      });
    };
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, []);

  const preview = useMemo(() => {
    if (!sheet || !expr.trim()) return null;
    try {
      const result = evaluate(expr, { vars: sheet.vars, degrees: sheet.degrees });
      return {
        text: formatNumber(result.value),
        assigned: result.assigned?.name,
      };
    } catch (e) {
      return { error: e instanceof Error ? e.message : tr('Ungültiger Ausdruck') };
    }
  }, [expr, sheet]);

  const insert = (text: string) => {
    const el = inputRef.current;
    if (!el) {
      setExpr((value) => value + text);
      return;
    }
    const start = el.selectionStart ?? expr.length;
    const end = el.selectionEnd ?? start;
    const next = expr.slice(0, start) + text + expr.slice(end);
    setExpr(next);
    requestAnimationFrame(() => {
      el.focus();
      const caret = start + text.length;
      el.setSelectionRange(caret, caret);
    });
  };

  const backspace = () => {
    const el = inputRef.current;
    if (!el) {
      setExpr((value) => value.slice(0, -1));
      return;
    }
    const start = el.selectionStart ?? expr.length;
    const end = el.selectionEnd ?? start;
    if (start !== end) {
      setExpr(expr.slice(0, start) + expr.slice(end));
      return;
    }
    if (start === 0) return;
    setExpr(expr.slice(0, start - 1) + expr.slice(start));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start - 1, start - 1);
    });
  };

  const submit = () => {
    if (!sheet) return;
    const src = expr.trim();
    if (!src) return;
    try {
      const result = evaluate(src, { vars: sheet.vars, degrees: sheet.degrees });
      const entry: MathEntry = {
        id: uid('e_'),
        expression: src,
        result: formatNumber(result.value),
        ok: true,
        at: Date.now(),
      };
      setSheet({
        ...sheet,
        vars: {
          ...sheet.vars,
          ...(result.assigned ? { [result.assigned.name]: result.assigned.value } : {}),
          ans: result.value,
        },
        history: [entry, ...sheet.history].slice(0, 100),
      });
      setExpr('');
      setError(null);
      inputRef.current?.focus();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('Ungültiger Ausdruck'));
    }
  };

  const patchFunction = (fnId: string, patch: Partial<MathFunction>) => {
    setSheet((current) =>
      current
        ? {
            ...current,
            functions: current.functions.map((f) => (f.id === fnId ? { ...f, ...patch } : f)),
          }
        : current,
    );
  };

  const addFunction = () => {
    if (!sheet) return;
    if (sheet.functions.length >= CURVE_COLORS.length) {
      toast(`Höchstens ${CURVE_COLORS.length} Kurven`, 'error');
      return;
    }
    setSheet({
      ...sheet,
      functions: [
        ...sheet.functions,
        {
          id: uid('fn_'),
          expression: '',
          color: CURVE_COLORS[sheet.functions.length % CURVE_COLORS.length],
          visible: true,
        },
      ],
    });
  };

  const removeFunction = (fnId: string) => {
    setSheet((current) =>
      current
        ? { ...current, functions: current.functions.filter((f) => f.id !== fnId) }
        : current,
    );
  };

  const zoomPlot = (factor: number) => {
    setSheet((current) => {
      if (!current) return current;
      const { xmin, xmax, ymin, ymax } = current.view;
      const cx = (xmin + xmax) / 2;
      const cy = (ymin + ymax) / 2;
      const hx = ((xmax - xmin) / 2) * factor;
      const hy = ((ymax - ymin) / 2) * factor;
      return {
        ...current,
        view: { xmin: cx - hx, xmax: cx + hx, ymin: cy - hy, ymax: cy + hy },
      };
    });
  };

  const patchView = (key: keyof MathSheet['view'], value: string) => {
    const parsed = Number(value.replace(',', '.'));
    if (!Number.isFinite(parsed)) return;
    setSheet((current) =>
      current ? { ...current, view: { ...current.view, [key]: parsed } } : current,
    );
  };

  const newSheet = async () => {
    const count = (await listFiles('math')).length + 1;
    const created = await createMathFile(`Math Sheet ${count}`);
    setFiles((await listFiles('math')) as WorkspaceFile<MathSheet>[]);
    navigate(`/math/${created.id}`);
  };

  const removeSheet = async (target: WorkspaceFile<MathSheet>) => {
    setPendingDelete(null);
    dirtyRef.current = false;
    await deleteFile(target.id);
    setFiles((await listFiles('math')) as WorkspaceFile<MathSheet>[]);
    toast(tr('Sheet gelöscht'));
    if (target.id === id) navigate('/math', { replace: true });
  };

  const exportJson = () => {
    if (!sheet) return;
    download(
      slugify(title || 'math-sheet') + '.json',
      JSON.stringify({ app: 'math', name: title, kind: 'math.sheet', data: sheet }, null, 2),
      'application/json',
    );
  };

  if (notFound) {
    return (
      <main className="math math-empty-page">
        <span className="eyebrow">Math</span>
        <h1>{tr('Sheet nicht gefunden')}</h1>
        <p>{tr('Es wurde gelöscht oder liegt in einem anderen Browser-Profil.')}</p>
        <button className="btn primary" onClick={() => navigate('/math')}>
          Neues Sheet
        </button>
      </main>
    );
  }

  if (loading || !sheet) {
    return (
      <main className="math math-empty-page" aria-busy="true">
        <span className="eyebrow">Math · Rechner</span>
        <h1>{tr('Sheet wird geladen')}</h1>
        <div className="page-loading-dots" aria-hidden>
          <i />
          <i />
          <i />
        </div>
      </main>
    );
  }

  const vars = Object.entries(sheet.vars);
  const statusLabel =
    saveState === 'saved' ? 'gespeichert' : saveState === 'saving' ? 'speichert …' : 'ungespeichert';

  return (
    <main className="math">
      <div className="math-head">
        <div className="math-head-main">
          <span className="eyebrow">Math · Rechner</span>
          <input
            className="math-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Math Sheet"
            aria-label="Sheet-Name"
          />
        </div>
        <div className="math-head-actions">
          <span className={`math-save mono ${saveState}`}>{statusLabel}</span>
          <button
            className="btn ghost sm"
            onClick={() => void openTerminalForSheet()}
            disabled={!file}
            title={tr('Chat mit diesem Sheet als Kontext')}
          >
            <TerminalIcon size={13} /> Terminal
          </button>
          <button className="btn ghost sm" onClick={exportJson} title="Als JSON exportieren">
            <Download size={13} /> JSON
          </button>
          <button className="btn primary sm" onClick={newSheet}>
            <Plus size={13} /> Neues Sheet
          </button>
        </div>
      </div>

      <div className="math-body">
        <aside className="math-rail">
          <div className="math-rail-label mono">
            Sheets <span>{files?.length ?? 0}</span>
          </div>
          <div className="math-sheet-list">
            {(files ?? []).map((f) => (
              <button
                key={f.id}
                className={`math-sheet ${f.id === id ? 'active' : ''}`}
                onClick={() => navigate(`/math/${f.id}`)}
              >
                <span className="math-sheet-name truncate">{f.name}</span>
                <span className="math-sheet-meta mono">
                  {sheetExpressionCount(f)} Ausdr. · {formatDate(f.updatedAt)}
                </span>
                <span
                  className="math-sheet-del"
                  role="button"
                  tabIndex={0}
                  title={tr('Löschen')}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPendingDelete(f);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      setPendingDelete(f);
                    }
                  }}
                >
                  <Trash2 size={12} />
                </span>
              </button>
            ))}
            {files === null && <div className="math-rail-loading mono">{tr('lädt …')}</div>}
          </div>
          <div className="math-rail-foot mono">
            {tr('lokal · IndexedDB')}
            <br />
            {tr('Variablen und Kurven bleiben im Sheet.')}
          </div>
        </aside>

        <div className="math-work">
          <section className="math-panel math-calc">
            <div className="math-panel-head">
              <span className="mono">Rechner</span>
              <button
                className="math-linkbtn mono"
                onClick={() => setSheet({ ...sheet, history: [], vars: {} })}
              >
                Verlauf leeren
              </button>
            </div>

            <form
              className="math-input-row"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <input
                ref={inputRef}
                className="math-input"
                value={expr}
                onChange={(e) => {
                  setExpr(e.target.value);
                  setError(null);
                }}
                placeholder="2x + sin(pi/2)   ·   a = 3"
                spellCheck={false}
                autoComplete="off"
                inputMode="text"
                aria-label={tr('Ausdruck')}
              />
              <button className="math-submit" type="submit" aria-label="Berechnen">
                =
              </button>
            </form>

            <div className={`math-preview ${error || preview?.error ? 'has-error' : ''}`}>
              {error || preview?.error ? (
                <span className="math-error">{tr(error ?? preview?.error ?? '')}</span>
              ) : preview ? (
                <>
                  <span className="math-preview-value">{preview.text}</span>
                  {preview.assigned && (
                    <span className="math-preview-note mono">{preview.assigned} gesetzt</span>
                  )}
                </>
              ) : (
                <span className="math-preview-note mono">
                  Enter berechnet · Zuweisungen gelten im ganzen Sheet
                </span>
              )}
            </div>

            <div className="math-keypad">
              {KEYS.map((key) => (
                <button
                  key={key.label}
                  className={`math-key ${key.kind ?? ''}`}
                  onClick={() => insert(key.value)}
                  type="button"
                >
                  {key.label}
                </button>
              ))}
              <button className="math-key fn" onClick={backspace} type="button" title={tr('Löschen')}>
                ⌫
              </button>
              <button
                className="math-key clear"
                onClick={() => {
                  setExpr('');
                  setError(null);
                  inputRef.current?.focus();
                }}
                type="button"
              >
                C
              </button>
            </div>

            {vars.length > 0 && (
              <div className="math-vars">
                <span className="math-vars-label mono">Variablen</span>
                <div className="math-chips">
                  {vars.map(([name, value]) => (
                    <span className="math-chip" key={name}>
                      <button onClick={() => insert(name)} title={tr('Einfügen')}>
                        {name} = {formatNumber(value)}
                      </button>
                      <button
                        className="math-chip-x"
                        onClick={() =>
                          setSheet((current) => {
                            if (!current) return current;
                            const next = { ...current.vars };
                            delete next[name];
                            return { ...current, vars: next };
                          })
                        }
                        title="Variable entfernen"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="math-history">
              <div className="math-history-head">
                <span className="mono">Verlauf</span>
                <span className="mono">{sheet.history.length}</span>
              </div>
              {sheet.history.length === 0 && (
                <p className="math-history-empty">
                  {tr('Noch nichts gerechnet. Tippe eine Formel ein oder nutze die Tasten.')}
                </p>
              )}
              {sheet.history.map((entry) => (
                <button
                  key={entry.id}
                  className="math-history-row"
                  onClick={() => {
                    setExpr(entry.expression);
                    inputRef.current?.focus();
                  }}
                  title={tr('In den Rechner übernehmen')}
                >
                  <span className="math-history-expr mono truncate">{entry.expression}</span>
                  <span className="math-history-eq">=</span>
                  <span className="math-history-result mono">{entry.result}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="math-panel math-plot">
            <div className="math-panel-head">
              <span className="mono">Graph</span>
              <div className="math-plot-tools">
                <button
                  className={`math-tool ${sheet.degrees ? 'active' : ''}`}
                  onClick={() => setSheet({ ...sheet, degrees: !sheet.degrees })}
                  title={tr('Winkelmaß umschalten')}
                >
                  {sheet.degrees ? 'DEG' : 'RAD'}
                </button>
                <button className="math-tool" onClick={() => zoomPlot(0.7)} title={tr('Hineinzoomen')}>
                  <ZoomIn size={14} />
                </button>
                <button className="math-tool" onClick={() => zoomPlot(1 / 0.7)} title={tr('Herauszoomen')}>
                  <ZoomOut size={14} />
                </button>
                <button
                  className="math-tool"
                  onClick={() =>
                    setSheet({
                      ...sheet,
                      view: { xmin: -10, xmax: 10, ymin: -6, ymax: 6 },
                    })
                  }
                  title={tr('Ansicht zurücksetzen')}
                >
                  <RotateCcw size={13} />
                </button>
              </div>
            </div>

            <MathPlot
              functions={sheet.functions}
              view={sheet.view}
              degrees={sheet.degrees}
              vars={sheet.vars}
            />

            <div className="math-funcs">
              {sheet.functions.map((fn) => (
                <div className="math-func-row" key={fn.id}>
                  <span className="math-func-swatch" style={{ background: fn.color }} />
                  <span className="math-func-label mono">f(x)</span>
                  <input
                    className="math-func-input mono"
                    value={fn.expression}
                    onChange={(e) => patchFunction(fn.id, { expression: e.target.value })}
                    placeholder="sin(x)"
                    spellCheck={false}
                    aria-label="Funktionsterm"
                  />
                  <button
                    className="math-tool"
                    onClick={() => patchFunction(fn.id, { visible: !fn.visible })}
                    title={fn.visible ? 'Ausblenden' : 'Einblenden'}
                  >
                    {fn.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                  </button>
                  <button
                    className="math-tool"
                    onClick={() => removeFunction(fn.id)}
                    title="Kurve entfernen"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              <button className="math-add-fn mono" onClick={addFunction}>
                <Plus size={12} /> Kurve
              </button>
            </div>

            <div className="math-range">
              <button
                className="math-linkbtn mono"
                onClick={() => setRangeOpen((open) => !open)}
                aria-expanded={rangeOpen}
              >
                Bereich {rangeOpen ? '−' : '+'}
              </button>
              {rangeOpen && (
                <div className="math-range-fields">
                  {(['xmin', 'xmax', 'ymin', 'ymax'] as const).map((key) => (
                    <label key={key} className="math-range-field mono">
                      {key}
                      <input
                        type="number"
                        value={Number(sheet.view[key].toFixed(6))}
                        onChange={(e) => patchView(key, e.target.value)}
                      />
                    </label>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={tr('Sheet löschen')}
        message={
          pendingDelete
            ? `„${pendingDelete.name}“ wird endgültig aus diesem Browser gelöscht. Das lässt sich nicht rückgängig machen.`
            : ''
        }
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) void removeSheet(pendingDelete);
        }}
      />
    </main>
  );
}

function sheetExpressionCount(file: WorkspaceFile<MathSheet>) {
  return file.data.history.length;
}
