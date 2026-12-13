import {
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Binary,
  Calendar,
  CalendarClock,
  ChevronDown,
  Clock,
  DollarSign,
  Euro,
  Hash,
  Percent,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { tr } from '../lib/i18n';
import {
  evaluateSheet,
  SHEET_FORMATS,
  SHEET_FUNCTIONS,
  shiftSheetFormula,
  sheetColumnName,
  type SheetFormat,
} from './sheet';
import { useDocStore } from './store';
import type { WidgetElement } from './types';

const MIN_ROWS = 8;
const MIN_COLS = 5;

/* One icon per number format, like the alignment picker of the text overlay. */
const FORMAT_ICONS: Record<SheetFormat, typeof Hash> = {
  auto: Sparkles,
  number: Hash,
  integer: Binary,
  percent: Percent,
  currencyEUR: Euro,
  currencyUSD: DollarSign,
  date: Calendar,
  time: Clock,
  datetime: CalendarClock,
  text: Type,
};

function ActiveFormatIcon({ format }: { format: SheetFormat }) {
  const Icon = FORMAT_ICONS[format];
  return <Icon size={12} />;
}

const normalise = (cells: string[][] | undefined): string[][] => {
  const width = Math.max(MIN_COLS, ...(cells ?? []).map((row) => row.length));
  const height = Math.max(MIN_ROWS, cells?.length ?? 0);
  return Array.from({ length: height }, (_, row) =>
    Array.from({ length: width }, (_, col) => cells?.[row]?.[col] ?? ''),
  );
};

const normaliseFormats = (
  formats: string[][] | undefined,
  cells: string[][],
): SheetFormat[][] =>
  cells.map((row, rowIndex) =>
    row.map((_, colIndex) => {
      const value = formats?.[rowIndex]?.[colIndex];
      return SHEET_FORMATS.some((format) => format.value === value)
        ? (value as SheetFormat)
        : 'auto';
    }),
  );

type FillDrag = {
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
  axis: 'row' | 'col' | null;
};

export function MathTableView({
  el,
  onPatch,
}: {
  el: WidgetElement;
  onPatch?: (patch: Partial<WidgetElement>) => void;
}) {
  const cells = useMemo(() => normalise(el.cells), [el.cells]);
  const formats = useMemo(() => normaliseFormats(el.formats, cells), [el.formats, cells]);
  const computed = useMemo(() => evaluateSheet(cells, formats), [cells, formats]);
  const [active, setActive] = useState({ row: 0, col: 0 });
  const [draft, setDraft] = useState(() => cells[0]?.[0] ?? '');
  const [fill, setFill] = useState<FillDrag | null>(null);
  const [caret, setCaret] = useState(0);
  const [suggestionsHidden, setSuggestionsHidden] = useState(false);
  const [fnOpen, setFnOpen] = useState(false);
  const [formatOpen, setFormatOpen] = useState(false);
  /* Selected row or column band, for removal. */
  const [band, setBand] = useState<{ kind: 'row' | 'col'; index: number } | null>(null);
  const [fnQuery, setFnQuery] = useState('');
  const [fnIndex, setFnIndex] = useState(0);
  const fillRef = useRef<FillDrag | null>(null);
  const clipboardRef = useRef('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const patchSheet = (next: string[][], nextFormats: SheetFormat[][] = formats) => {
    const alignedFormats = normaliseFormats(nextFormats, next);
    if (onPatch) onPatch({ cells: next, formats: alignedFormats });
    else {
      useDocStore
        .getState()
        .updateElement(el.id, { cells: next, formats: alignedFormats }, true);
    }
  };

  const patchCells = (next: string[][]) => patchSheet(next);

  const activeFormat = formats[active.row]?.[active.col] ?? 'auto';

  const setActiveFormat = (format: SheetFormat) => {
    const nextFormats = formats.map((row) => [...row]);
    nextFormats[active.row][active.col] = format;
    patchSheet(pendingCells(), nextFormats);
  };

  const commit = () => {
    const current = cells[active.row]?.[active.col] ?? '';
    if (draft === current) return;
    const next = cells.map((row) => [...row]);
    next[active.row][active.col] = draft;
    patchCells(next);
  };

  const selectCell = (row: number, col: number) => {
    setFnOpen(false);
    setBand(null);
    if (row === active.row && col === active.col) return;
    setActive({ row, col });
    setDraft(cells[row]?.[col] ?? '');
  };

  /** Current grid with an uncommitted formula-bar edit applied. */
  const pendingCells = () => {
    const next = cells.map((row) => [...row]);
    next[active.row][active.col] = draft;
    return next;
  };

  const move = (rowDelta: number, colDelta: number) => {
    const nextRow = Math.max(0, Math.min(cells.length - 1, active.row + rowDelta));
    const nextCol = Math.max(0, Math.min(cells[0].length - 1, active.col + colDelta));
    selectCell(nextRow, nextCol);
    inputRef.current?.focus();
  };

  const selectBand = (kind: 'row' | 'col', index: number) => {
    setBand({ kind, index });
    selectCell(kind === 'row' ? index : active.row, kind === 'col' ? index : active.col);
    setBand({ kind, index });
  };

  const removeBand = () => {
    if (!band) return;
    const next = cells.map((row) => [...row]);
    const nextFormats = formats.map((row) => [...row]);
    if (band.kind === 'row') {
      if (next.length <= MIN_ROWS) return;
      next.splice(band.index, 1);
      nextFormats.splice(band.index, 1);
    } else {
      if ((next[0]?.length ?? 0) <= MIN_COLS) return;
      next.forEach((row) => row.splice(band.index, 1));
      nextFormats.forEach((row) => row.splice(band.index, 1));
    }
    const row = Math.min(band.kind === 'row' ? band.index : active.row, next.length - 1);
    const col = Math.min(
      band.kind === 'col' ? band.index : active.col,
      (next[0]?.length ?? 1) - 1,
    );
    setBand(null);
    setActive({ row, col });
    setDraft(next[row]?.[col] ?? '');
    patchSheet(next, nextFormats);
  };

  const addRow = () => {
    const next = pendingCells();
    patchCells([...next, next[0].map(() => '')]);
  };

  const addColumn = () => {
    patchCells(pendingCells().map((row) => [...row, '']));
  };

  const formulaFragment = (() => {
    if (!draft.trimStart().startsWith('=')) return null;
    const before = draft.slice(0, Math.max(0, Math.min(caret, draft.length)));
    const match = /([A-Za-z][A-Za-z0-9.]*)$/.exec(before);
    if (match) return { text: match[1], start: before.length - match[1].length };
    /* Right after `=` the whole catalog should already be available. */
    if (/=\s*$/.test(before)) return { text: '', start: before.length };
    return null;
  })();

  const suggestions = useMemo(() => {
    if (!formulaFragment || fnOpen || suggestionsHidden) return [];
    const fragment = formulaFragment.text.toUpperCase();
    if (!fragment) return SHEET_FUNCTIONS;
    return SHEET_FUNCTIONS.filter((fn) => fn.name.includes(fragment))
      .sort((a, b) => {
        const aStarts = a.name.startsWith(fragment) ? 1 : 0;
        const bStarts = b.name.startsWith(fragment) ? 1 : 0;
        return bStarts - aStarts || a.name.localeCompare(b.name);
      })
      .slice(0, 8);
  }, [draft, caret, fnOpen, suggestionsHidden]);

  const activeSuggestion = Math.min(fnIndex, Math.max(0, suggestions.length - 1));

  const fnResults = useMemo(() => {
    const query = fnQuery.trim().toLowerCase();
    if (!query) return SHEET_FUNCTIONS;
    return SHEET_FUNCTIONS.filter((fn) =>
      `${fn.name} ${fn.signature} ${fn.category} ${fn.description}`.toLowerCase().includes(query),
    );
  }, [fnQuery]);

  const insertFunction = (name: string) => {
    const fragment = formulaFragment;
    let next = `=${name}(`;
    let position = next.length;
    if (fragment) {
      next = `${draft.slice(0, fragment.start)}${name}(${draft.slice(caret)}`;
      position = fragment.start + name.length + 1;
    } else if (draft.trimStart().startsWith('=')) {
      const at = caret > 0 ? Math.min(caret, draft.length) : draft.length;
      next = `${draft.slice(0, at)}${name}(${draft.slice(at)}`;
      position = at + name.length + 1;
    }
    setDraft(next);
    setFnOpen(false);
    setFnQuery('');
    setFnIndex(0);
    setSuggestionsHidden(false);
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(position, position);
      setCaret(position);
    });
  };

  const copyActive = () => {
    clipboardRef.current = draft;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(draft).catch(() => undefined);
    }
  };

  const clearActive = () => {
    const next = pendingCells();
    next[active.row][active.col] = '';
    setDraft('');
    patchCells(next);
  };

  const cutActive = () => {
    copyActive();
    clearActive();
  };

  const pasteAtActive = async () => {
    let text = '';
    try {
      text = navigator.clipboard?.readText ? await navigator.clipboard.readText() : '';
    } catch {
      text = '';
    }
    if (!text) text = clipboardRef.current;
    if (!text) return;
    const rows = text
      .replace(/\r/g, '')
      .replace(/\n$/, '')
      .split('\n')
      .map((row) => row.split('\t'));
    if (!rows.length || !rows.some((row) => row.some((value) => value !== ''))) return;
    const base = pendingCells();
    const width = Math.max(
      MIN_COLS,
      base[0].length,
      active.col + Math.max(...rows.map((row) => row.length)),
    );
    const height = Math.max(MIN_ROWS, base.length, active.row + rows.length);
    const next = Array.from({ length: height }, (_, row) =>
      Array.from({ length: width }, (_, col) => base[row]?.[col] ?? ''),
    );
    rows.forEach((row, rowIndex) => {
      row.forEach((value, colIndex) => {
        next[active.row + rowIndex][active.col + colIndex] = value;
      });
    });
    patchCells(next);
    setDraft(next[active.row]?.[active.col] ?? '');
  };

  const onGridKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const editing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !editing) {
      if (key === 'c') {
        event.preventDefault();
        event.stopPropagation();
        copyActive();
      } else if (key === 'x') {
        event.preventDefault();
        event.stopPropagation();
        cutActive();
      } else if (key === 'v') {
        event.preventDefault();
        event.stopPropagation();
        void pasteAtActive();
      }
      return;
    }
    if (editing) return;
    if (key === 'delete' || key === 'backspace') {
      event.preventDefault();
      event.stopPropagation();
      clearActive();
      return;
    }
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(key)) {
      event.preventDefault();
      event.stopPropagation();
      const rowDelta = key === 'arrowup' ? -1 : key === 'arrowdown' ? 1 : 0;
      const colDelta = key === 'arrowleft' ? -1 : key === 'arrowright' ? 1 : 0;
      move(rowDelta, colDelta);
    }
  };

  const cellAtPoint = (clientX: number, clientY: number) => {
    const hit = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
    const attr = hit?.closest('[data-sheet-cell]')?.getAttribute('data-sheet-cell');
    if (!attr) return null;
    const [row, col] = attr.split(':').map(Number);
    return Number.isFinite(row) && Number.isFinite(col) ? { row, col } : null;
  };

  const beginFill = (event: ReactPointerEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const drag: FillDrag = {
      startRow: active.row,
      startCol: active.col,
      endRow: active.row,
      endCol: active.col,
      axis: null,
    };
    fillRef.current = drag;
    setFill(drag);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveFill = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = fillRef.current;
    if (!drag) return;
    const hit = cellAtPoint(event.clientX, event.clientY);
    if (!hit) return;
    const rowDelta = hit.row - drag.startRow;
    const colDelta = hit.col - drag.startCol;
    let endRow = drag.startRow;
    let endCol = drag.startCol;
    let axis: FillDrag['axis'] = null;
    if (Math.abs(rowDelta) >= Math.abs(colDelta) && rowDelta !== 0) {
      endRow = hit.row;
      axis = 'row';
    } else if (colDelta !== 0) {
      endCol = hit.col;
      axis = 'col';
    }
    const next = { ...drag, endRow, endCol, axis };
    fillRef.current = next;
    setFill(next);
  };

  const endFill = () => {
    const drag = fillRef.current;
    fillRef.current = null;
    setFill(null);
    if (!drag?.axis) return;
    const base = pendingCells();
    const nextFormats = formats.map((row) => [...row]);
    const sourceFormat = formats[drag.startRow]?.[drag.startCol] ?? 'auto';
    const raw = base[drag.startRow]?.[drag.startCol] ?? '';
    if (drag.axis === 'row') {
      const from = Math.min(drag.startRow, drag.endRow);
      const to = Math.max(drag.startRow, drag.endRow);
      for (let row = from; row <= to; row += 1) {
        if (row !== drag.startRow) {
          base[row][drag.startCol] = shiftSheetFormula(raw, row - drag.startRow, 0);
        }
        nextFormats[row][drag.startCol] = sourceFormat;
      }
      patchSheet(base, nextFormats);
      setActive({ row: drag.endRow, col: drag.startCol });
      setDraft(base[drag.endRow]?.[drag.startCol] ?? '');
    } else {
      const from = Math.min(drag.startCol, drag.endCol);
      const to = Math.max(drag.startCol, drag.endCol);
      for (let col = from; col <= to; col += 1) {
        if (col !== drag.startCol) {
          base[drag.startRow][col] = shiftSheetFormula(raw, 0, col - drag.startCol);
        }
        nextFormats[drag.startRow][col] = sourceFormat;
      }
      patchSheet(base, nextFormats);
      setActive({ row: drag.startRow, col: drag.endCol });
      setDraft(base[drag.startRow]?.[drag.endCol] ?? '');
    }
  };

  const cancelFill = () => {
    fillRef.current = null;
    setFill(null);
  };

  const inFill = (row: number, col: number) => {
    if (!fill?.axis) return false;
    if (fill.axis === 'row') {
      return (
        col === fill.startCol &&
        row >= Math.min(fill.startRow, fill.endRow) &&
        row <= Math.max(fill.startRow, fill.endRow)
      );
    }
    return (
      row === fill.startRow &&
      col >= Math.min(fill.startCol, fill.endCol) &&
      col <= Math.max(fill.startCol, fill.endCol)
    );
  };

  return (
    <div
      className="w-sheet"
      data-widget-hit
      tabIndex={0}
      onKeyDown={onGridKeyDown}
    >
      <div className="w-sheet-formula">
        <span className="w-sheet-ref mono">
          {sheetColumnName(active.col)}
          {active.row + 1}
        </span>
        <button
          type="button"
          className="w-sheet-fx mono"
          title={tr('Funktionen durchsuchen')}
          aria-label={tr('Funktionen durchsuchen')}
          data-widget-hit
          onClick={() => {
            setFnOpen((open) => !open);
            setFnQuery('');
          }}
        >
          fx
        </button>
        <input
          ref={inputRef}
          className="w-sheet-input"
          value={draft}
          spellCheck={false}
          aria-label={tr('Formel oder Wert')}
          data-widget-hit
          onChange={(event) => {
            setDraft(event.target.value);
            setCaret(event.target.selectionStart ?? event.target.value.length);
            setSuggestionsHidden(false);
            setFnIndex(0);
          }}
          onClick={(event) => setCaret(event.currentTarget.selectionStart ?? 0)}
          onKeyUp={(event) => setCaret(event.currentTarget.selectionStart ?? 0)}
          onFocus={(event) => {
            setCaret(event.currentTarget.selectionStart ?? draft.length);
            setSuggestionsHidden(false);
          }}
          onBlur={() => {
            commit();
            setSuggestionsHidden(true);
          }}
          onKeyDown={(event) => {
            if (suggestions.length) {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setFnIndex((index) => (index + 1) % suggestions.length);
                return;
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault();
                setFnIndex((index) => (index - 1 + suggestions.length) % suggestions.length);
                return;
              }
              if (event.key === 'Enter' || event.key === 'Tab') {
                event.preventDefault();
                insertFunction(suggestions[activeSuggestion].name);
                return;
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                setSuggestionsHidden(true);
                return;
              }
            }
            if (event.key === 'Enter') {
              event.preventDefault();
              commit();
              move(1, 0);
            } else if (event.key === 'Escape') {
              setDraft(cells[active.row]?.[active.col] ?? '');
              event.currentTarget.blur();
            } else if (event.key === 'Tab') {
              event.preventDefault();
              commit();
              move(0, event.shiftKey ? -1 : 1);
            } else if (event.key === 'ArrowDown') {
              event.preventDefault();
              commit();
              move(1, 0);
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              commit();
              move(-1, 0);
            }
          }}
        />
        <span className="w-sheet-format-wrap" data-widget-hit>
          <button
            type="button"
            className="w-sheet-format"
            title={tr('Zahlenformat')}
            aria-label={tr('Zahlenformat')}
            aria-expanded={formatOpen}
            onClick={() => setFormatOpen((open) => !open)}
          >
            <ActiveFormatIcon format={activeFormat} />
            <ChevronDown size={9} />
          </button>
          {formatOpen && (
            <div
              className="w-sheet-format-menu"
              onPointerDown={(event) => event.stopPropagation()}
            >
              {SHEET_FORMATS.map((format) => {
                const Icon = FORMAT_ICONS[format.value];
                return (
                  <button
                    key={format.value}
                    type="button"
                    className={activeFormat === format.value ? 'on' : ''}
                    title={tr(format.label)}
                    aria-label={tr(format.label)}
                    onClick={() => {
                      setActiveFormat(format.value);
                      setFormatOpen(false);
                    }}
                  >
                    <Icon size={13} />
                  </button>
                );
              })}
            </div>
          )}
        </span>
      </div>

      {suggestions.length > 0 && !fnOpen && (
        <div className="w-sheet-fn-suggest" data-widget-hit>
          {suggestions.map((fn, index) => (
            <button
              key={fn.name}
              type="button"
              className={`w-sheet-fn-suggest-item${index === activeSuggestion ? ' on' : ''}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => insertFunction(fn.name)}
            >
              <span className="w-sheet-fn-name mono">{fn.name}</span>
              <span className="w-sheet-fn-sig mono">{fn.signature}</span>
            </button>
          ))}
        </div>
      )}

      {fnOpen && (
        <div className="w-sheet-fn-picker" data-widget-hit>
          <div className="w-sheet-fn-search">
            <Search size={11} />
            <input
              autoFocus
              value={fnQuery}
              placeholder={tr('Funktion suchen …')}
              aria-label={tr('Funktion suchen')}
              spellCheck={false}
              data-widget-hit
              onChange={(event) => setFnQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  setFnOpen(false);
                } else if (event.key === 'Enter' && fnResults[0]) {
                  event.preventDefault();
                  insertFunction(fnResults[0].name);
                }
              }}
            />
            <button
              type="button"
              className="w-sheet-fn-close"
              title={tr('Schließen')}
              aria-label={tr('Schließen')}
              onClick={() => setFnOpen(false)}
            >
              <X size={11} />
            </button>
          </div>
          <div className="w-sheet-fn-results">
            {fnResults.map((fn) => (
              <button
                key={fn.name}
                type="button"
                className="w-sheet-fn-result"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => insertFunction(fn.name)}
              >
                <span className="w-sheet-fn-name mono">{fn.name}</span>
                <span className="w-sheet-fn-cat">{fn.category}</span>
                <span className="w-sheet-fn-sig mono">{fn.signature}</span>
                <span className="w-sheet-fn-desc">{fn.description}</span>
              </button>
            ))}
            {!fnResults.length && (
              <div className="w-sheet-fn-empty">{tr('Keine Funktion gefunden.')}</div>
            )}
          </div>
        </div>
      )}

      <div className="w-sheet-scroll">
        <div
          className="w-sheet-grid"
          style={{
            gridTemplateColumns: `30px repeat(${cells[0].length}, minmax(58px, 1fr))`,
          }}
        >
          <span className="w-sheet-corner" />
          {cells[0].map((_, col) => (
            <button
              key={`col-${col}`}
              type="button"
              className={`w-sheet-head mono${
                band?.kind === 'col' && band.index === col ? ' on' : ''
              }`}
              title={tr('Spalte auswählen')}
              data-widget-hit
              onClick={() => selectBand('col', col)}
            >
              {sheetColumnName(col)}
            </button>
          ))}
          {cells.map((row, rowIndex) => (
            <div key={`row-${rowIndex}`} className="w-sheet-row">
              <button
                type="button"
                className={`w-sheet-head mono${
                  band?.kind === 'row' && band.index === rowIndex ? ' on' : ''
                }`}
                title={tr('Zeile auswählen')}
                data-widget-hit
                onClick={() => selectBand('row', rowIndex)}
              >
                {rowIndex + 1}
              </button>
              {row.map((_raw, colIndex) => {
                const cell = computed[rowIndex]?.[colIndex];
                const selected = active.row === rowIndex && active.col === colIndex;
                return (
                  <button
                    key={`${rowIndex}-${colIndex}`}
                    type="button"
                    className={`w-sheet-cell${selected ? ' on' : ''}${
                      inFill(rowIndex, colIndex) ? ' fill' : ''
                    }${cell?.error ? ' error' : ''}${
                      band &&
                      ((band.kind === 'row' && band.index === rowIndex) ||
                        (band.kind === 'col' && band.index === colIndex))
                        ? ' band'
                        : ''
                    }`}
                    title={cell?.raw || undefined}
                    data-widget-hit
                    data-sheet-cell={`${rowIndex}:${colIndex}`}
                    onClick={() => selectCell(rowIndex, colIndex)}
                    onDoubleClick={() => {
                      selectCell(rowIndex, colIndex);
                      inputRef.current?.focus();
                    }}
                  >
                    {cell?.display ?? ''}
                    {selected && (
                      <span
                        className="w-sheet-fill-handle"
                        role="button"
                        tabIndex={-1}
                        aria-label={tr('Ziehen zum Ausfüllen')}
                        title={tr('Ziehen zum Ausfüllen')}
                        data-widget-hit
                        onPointerDown={beginFill}
                        onPointerMove={moveFill}
                        onPointerUp={endFill}
                        onPointerCancel={cancelFill}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="w-sheet-foot">
        <button type="button" onClick={addRow} data-widget-hit>
          <Plus size={10} /> {tr('Zeile')}
        </button>
        <button type="button" onClick={addColumn} data-widget-hit>
          <Plus size={10} /> {tr('Spalte')}
        </button>
        {band && (
          <button
            type="button"
            className="w-sheet-del"
            onClick={removeBand}
            disabled={band.kind === 'row' ? cells.length <= MIN_ROWS : cells[0].length <= MIN_COLS}
            data-widget-hit
            title={band.kind === 'row' ? tr('Zeile löschen') : tr('Spalte löschen')}
          >
            <Trash2 size={10} />{' '}
            {band.kind === 'row' ? tr('Zeile löschen') : tr('Spalte löschen')}
          </button>
        )}
      </div>
    </div>
  );
}
