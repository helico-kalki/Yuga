import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Download,
  Eye,
  EyeOff,
  Plus,
  RotateCcw,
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
import { useProgressTask } from '../lib/progress';
import { createRamaFile, sheetExcerpt } from '../rama/model';
import { evaluate, formatNumber } from '../rama/engine';
import { RamaPlot } from '../rama/Plot';
import {
  CURVE_COLORS,
  type RamaEntry,
  type RamaFunction,
  type RamaSheet,
} from '../rama/types';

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

export function RamaPage() {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();

  const [files, setFiles] = useState<WorkspaceFile<RamaSheet>[] | null>(null);
  const [file, setFile] = useState<WorkspaceFile<RamaSheet> | null>(null);
  const [sheet, setSheet] = useState<RamaSheet | null>(null);
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [expr, setExpr] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [rangeOpen, setRangeOpen] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const readyRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  const latestRef = useRef<{ file: WorkspaceFile<RamaSheet> | null; sheet: RamaSheet | null; title: string }>({
    file: null,
    sheet: null,
    title: '',
  });

  useProgressTask('rama-sheet', loading);

  useEffect(() => {
    let cancelled = false;
    listFiles('rama').then((rows) => {
      if (!cancelled) setFiles(rows as WorkspaceFile<RamaSheet>[]);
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
        const rows = (await listFiles('rama')) as WorkspaceFile<RamaSheet>[];
        if (cancelled) return;
        if (rows.length > 0) {
          navigate(`/math/${rows[0].id}`, { replace: true });
          return;
        }
        const created = await createRamaFile();
        if (cancelled) return;
        setFiles((await listFiles('rama')) as WorkspaceFile<RamaSheet>[]);
        navigate(`/math/${created.id}`, { replace: true });
      })();
      return () => {
        cancelled = true;
      };
    }

    getFile<RamaSheet>(id).then((f) => {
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
      setFiles((await listFiles('rama')) as WorkspaceFile<RamaSheet>[]);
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
      return { error: e instanceof Error ? e.message : 'Ungültiger Ausdruck' };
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
      const entry: RamaEntry = {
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
      setError(e instanceof Error ? e.message : 'Ungültiger Ausdruck');
    }
  };

  const patchFunction = (fnId: string, patch: Partial<RamaFunction>) => {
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

  const patchView = (key: keyof RamaSheet['view'], value: string) => {
    const parsed = Number(value.replace(',', '.'));
    if (!Number.isFinite(parsed)) return;
    setSheet((current) =>
      current ? { ...current, view: { ...current.view, [key]: parsed } } : current,
    );
  };

  const newSheet = async () => {
    const count = (await listFiles('rama')).length + 1;
    const created = await createRamaFile(`Math Sheet ${count}`);
    setFiles((await listFiles('rama')) as WorkspaceFile<RamaSheet>[]);
    navigate(`/math/${created.id}`);
  };

  const removeSheet = async (target: WorkspaceFile<RamaSheet>) => {
    if (!window.confirm(`„${target.name}“ löschen?`)) return;
    dirtyRef.current = false;
    await deleteFile(target.id);
    setFiles((await listFiles('rama')) as WorkspaceFile<RamaSheet>[]);
    toast('Sheet gelöscht');
    if (target.id === id) navigate('/math', { replace: true });
  };

  const exportJson = () => {
    if (!sheet) return;
    download(
      slugify(title || 'rama-sheet') + '.json',
      JSON.stringify({ app: 'rama', name: title, kind: 'rama.sheet', data: sheet }, null, 2),
      'application/json',
    );
  };

  if (notFound) {
    return (
      <main className="rama rama-empty-page">
        <span className="eyebrow">Math</span>
        <h1>Sheet nicht gefunden</h1>
        <p>Es wurde gelöscht oder liegt in einem anderen Browser-Profil.</p>
        <button className="btn primary" onClick={() => navigate('/math')}>
          Neues Sheet
        </button>
      </main>
    );
  }

  if (loading || !sheet) {
    return (
      <main className="rama rama-empty-page" aria-busy="true">
        <span className="eyebrow">Math · Rechner</span>
        <h1>Sheet wird geladen</h1>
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
    <main className="rama">
      <div className="rama-head">
        <div className="rama-head-main">
          <span className="eyebrow">Math · Rechner</span>
          <input
            className="rama-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Unbenanntes Sheet"
            aria-label="Sheet-Name"
          />
        </div>
        <div className="rama-head-actions">
          <span className={`rama-save mono ${saveState}`}>{statusLabel}</span>
          <button className="btn ghost sm" onClick={exportJson} title="Als JSON exportieren">
            <Download size={13} /> JSON
          </button>
          <button className="btn primary sm" onClick={newSheet}>
            <Plus size={13} /> Neues Sheet
          </button>
        </div>
      </div>

      <div className="rama-body">
        <aside className="rama-rail">
          <div className="rama-rail-label mono">
            Sheets <span>{files?.length ?? 0}</span>
          </div>
          <div className="rama-sheet-list">
            {(files ?? []).map((f) => (
              <button
                key={f.id}
                className={`rama-sheet ${f.id === id ? 'active' : ''}`}
                onClick={() => navigate(`/math/${f.id}`)}
              >
                <span className="rama-sheet-name truncate">{f.name}</span>
                <span className="rama-sheet-meta mono">
                  {sheetExpressionCount(f)} Ausdr. · {formatDate(f.updatedAt)}
                </span>
                <span
                  className="rama-sheet-del"
                  role="button"
                  tabIndex={0}
                  title="Löschen"
                  onClick={(e) => {
                    e.stopPropagation();
                    void removeSheet(f);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      void removeSheet(f);
                    }
                  }}
                >
                  <Trash2 size={12} />
                </span>
              </button>
            ))}
            {files === null && <div className="rama-rail-loading mono">lädt …</div>}
          </div>
          <div className="rama-rail-foot mono">
            lokal · IndexedDB
            <br />
            Variablen und Kurven bleiben im Sheet.
          </div>
        </aside>

        <div className="rama-work">
          <section className="rama-panel rama-calc">
            <div className="rama-panel-head">
              <span className="mono">Rechner</span>
              <button
                className="rama-linkbtn mono"
                onClick={() => setSheet({ ...sheet, history: [], vars: {} })}
              >
                Verlauf leeren
              </button>
            </div>

            <form
              className="rama-input-row"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <input
                ref={inputRef}
                className="rama-input"
                value={expr}
                onChange={(e) => {
                  setExpr(e.target.value);
                  setError(null);
                }}
                placeholder="2x + sin(pi/2)   ·   a = 3"
                spellCheck={false}
                autoComplete="off"
                inputMode="text"
                aria-label="Ausdruck"
              />
              <button className="rama-submit" type="submit" aria-label="Berechnen">
                =
              </button>
            </form>

            <div className={`rama-preview ${error || preview?.error ? 'has-error' : ''}`}>
              {error || preview?.error ? (
                <span className="rama-error">{error ?? preview?.error}</span>
              ) : preview ? (
                <>
                  <span className="rama-preview-value">{preview.text}</span>
                  {preview.assigned && (
                    <span className="rama-preview-note mono">{preview.assigned} gesetzt</span>
                  )}
                </>
              ) : (
                <span className="rama-preview-note mono">
                  Enter berechnet · Zuweisungen gelten im ganzen Sheet
                </span>
              )}
            </div>

            <div className="rama-keypad">
              {KEYS.map((key) => (
                <button
                  key={key.label}
                  className={`rama-key ${key.kind ?? ''}`}
                  onClick={() => insert(key.value)}
                  type="button"
                >
                  {key.label}
                </button>
              ))}
              <button className="rama-key fn" onClick={backspace} type="button" title="Löschen">
                ⌫
              </button>
              <button
                className="rama-key clear"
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
              <div className="rama-vars">
                <span className="rama-vars-label mono">Variablen</span>
                <div className="rama-chips">
                  {vars.map(([name, value]) => (
                    <span className="rama-chip" key={name}>
                      <button onClick={() => insert(name)} title="Einfügen">
                        {name} = {formatNumber(value)}
                      </button>
                      <button
                        className="rama-chip-x"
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

            <div className="rama-history">
              <div className="rama-history-head">
                <span className="mono">Verlauf</span>
                <span className="mono">{sheet.history.length}</span>
              </div>
              {sheet.history.length === 0 && (
                <p className="rama-history-empty">
                  Noch nichts gerechnet. Tippe eine Formel ein oder nutze die Tasten.
                </p>
              )}
              {sheet.history.map((entry) => (
                <button
                  key={entry.id}
                  className="rama-history-row"
                  onClick={() => {
                    setExpr(entry.expression);
                    inputRef.current?.focus();
                  }}
                  title="In den Rechner übernehmen"
                >
                  <span className="rama-history-expr mono truncate">{entry.expression}</span>
                  <span className="rama-history-eq">=</span>
                  <span className="rama-history-result mono">{entry.result}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="rama-panel rama-plot">
            <div className="rama-panel-head">
              <span className="mono">Graph</span>
              <div className="rama-plot-tools">
                <button
                  className={`rama-tool ${sheet.degrees ? 'active' : ''}`}
                  onClick={() => setSheet({ ...sheet, degrees: !sheet.degrees })}
                  title="Winkelmaß umschalten"
                >
                  {sheet.degrees ? 'DEG' : 'RAD'}
                </button>
                <button className="rama-tool" onClick={() => zoomPlot(0.7)} title="Hineinzoomen">
                  <ZoomIn size={14} />
                </button>
                <button className="rama-tool" onClick={() => zoomPlot(1 / 0.7)} title="Herauszoomen">
                  <ZoomOut size={14} />
                </button>
                <button
                  className="rama-tool"
                  onClick={() =>
                    setSheet({
                      ...sheet,
                      view: { xmin: -10, xmax: 10, ymin: -6, ymax: 6 },
                    })
                  }
                  title="Ansicht zurücksetzen"
                >
                  <RotateCcw size={13} />
                </button>
              </div>
            </div>

            <RamaPlot
              functions={sheet.functions}
              view={sheet.view}
              degrees={sheet.degrees}
              vars={sheet.vars}
            />

            <div className="rama-funcs">
              {sheet.functions.map((fn) => (
                <div className="rama-func-row" key={fn.id}>
                  <span className="rama-func-swatch" style={{ background: fn.color }} />
                  <span className="rama-func-label mono">f(x)</span>
                  <input
                    className="rama-func-input mono"
                    value={fn.expression}
                    onChange={(e) => patchFunction(fn.id, { expression: e.target.value })}
                    placeholder="sin(x)"
                    spellCheck={false}
                    aria-label="Funktionsterm"
                  />
                  <button
                    className="rama-tool"
                    onClick={() => patchFunction(fn.id, { visible: !fn.visible })}
                    title={fn.visible ? 'Ausblenden' : 'Einblenden'}
                  >
                    {fn.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                  </button>
                  <button
                    className="rama-tool"
                    onClick={() => removeFunction(fn.id)}
                    title="Kurve entfernen"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              <button className="rama-add-fn mono" onClick={addFunction}>
                <Plus size={12} /> Kurve
              </button>
            </div>

            <div className="rama-range">
              <button
                className="rama-linkbtn mono"
                onClick={() => setRangeOpen((open) => !open)}
                aria-expanded={rangeOpen}
              >
                Bereich {rangeOpen ? '−' : '+'}
              </button>
              {rangeOpen && (
                <div className="rama-range-fields">
                  {(['xmin', 'xmax', 'ymin', 'ymax'] as const).map((key) => (
                    <label key={key} className="rama-range-field mono">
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
    </main>
  );
}

function sheetExpressionCount(file: WorkspaceFile<RamaSheet>) {
  return file.data.history.length;
}
