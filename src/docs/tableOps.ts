import type { TableElement } from './types';

const MIN_COL_WIDTH = 48;
const MIN_ROW_HEIGHT = 24;
const DEFAULT_COL_WIDTH = 120;

/** Number of columns of a table: the longest row counts. */
export function tableColumnCount(table: TableElement): number {
  return Math.max(1, ...table.rows.map((row) => row.length));
}

/** Column widths in document units. Stored widths scale with the table box. */
export function tableColWidths(table: TableElement): number[] {
  const cols = tableColumnCount(table);
  const base = table.w / cols;
  const stored = table.colWidths;
  if (
    Array.isArray(stored) &&
    stored.length === cols &&
    stored.every((value) => Number.isFinite(value) && value > 0)
  ) {
    const total = stored.reduce((sum, value) => sum + value, 0);
    if (total > 0) {
      return Math.abs(total - table.w) > 0.5
        ? stored.map((value) => (value / total) * table.w)
        : [...stored];
    }
  }
  return Array.from({ length: cols }, () => base);
}

/** Row heights in document units. Stored heights scale with the table box. */
export function tableRowHeights(table: TableElement): number[] {
  const rows = Math.max(1, table.rows.length);
  const base = table.h / rows;
  const stored = table.rowHeights;
  if (
    Array.isArray(stored) &&
    stored.length === rows &&
    stored.every((value) => Number.isFinite(value) && value > 0)
  ) {
    const total = stored.reduce((sum, value) => sum + value, 0);
    if (total > 0) {
      return Math.abs(total - table.h) > 0.5
        ? stored.map((value) => (value / total) * table.h)
        : [...stored];
    }
  }
  return Array.from({ length: rows }, () => base);
}

/** Per-cell fill colour; null means the table fill shows through. */
export function tableCellFill(
  table: TableElement,
  row: number,
  col: number,
): string | null {
  return table.cellFills?.[row]?.[col] ?? null;
}

/** Sets one cell fill. `null` removes the override so the table fill shows. */
export function setTableCellFill(
  table: TableElement,
  row: number,
  col: number,
  color: string | null,
) {
  const cols = tableColumnCount(table);
  const matrix: (string | null)[][] = Array.from({ length: table.rows.length }, (_, ri) =>
    Array.from({ length: Math.max(cols, table.rows[ri]?.length ?? 0) }, (__, ci) =>
      table.cellFills?.[ri]?.[ci] ?? null,
    ),
  );
  if (row < 0 || row >= matrix.length || col < 0 || col >= matrix[row].length) return {};
  matrix[row][col] = color;
  const hasAny = matrix.some((cells) => cells.some((value) => value !== null));
  return { cellFills: hasAny ? matrix : undefined };
}

/** Appends an empty row and grows the element so the new row has room. */
export function addTableRow(table: TableElement) {
  const columns = tableColumnCount(table);
  const rowHeight = Math.max(
    MIN_ROW_HEIGHT,
    Math.round(table.h / Math.max(1, table.rows.length)),
  );
  const heights =
    Array.isArray(table.rowHeights) && table.rowHeights.length === table.rows.length
      ? [...table.rowHeights, rowHeight]
      : undefined;
  const nextFills = Array.isArray(table.cellFills)
    ? [...table.cellFills, Array.from({ length: columns }, () => null)]
    : undefined;
  const nextRich = Array.isArray(table.cellRich)
    ? [...table.cellRich, Array.from({ length: columns }, () => null)]
    : undefined;
  return {
    rows: [...table.rows, Array.from({ length: columns }, () => '')],
    h: table.h + rowHeight,
    ...(heights ? { rowHeights: heights } : {}),
    ...(nextFills ? { cellFills: nextFills } : {}),
    ...(nextRich ? { cellRich: nextRich } : {}),
  };
}

/** Appends an empty column to every row. */
export function addTableColumn(table: TableElement) {
  const columns = tableColumnCount(table);
  const rows = table.rows.length ? table.rows.map((row) => [...row, '']) : [['']];
  const widths =
    Array.isArray(table.colWidths) && table.colWidths.length === columns
      ? [
          ...table.colWidths,
          Math.max(DEFAULT_COL_WIDTH, Math.round(table.w / Math.max(1, columns))),
        ]
      : undefined;
  const nextFills = Array.isArray(table.cellFills)
    ? table.cellFills.map((cells) => [...cells, null])
    : undefined;
  const nextRich = Array.isArray(table.cellRich)
    ? table.cellRich.map((cells) => [...cells, null])
    : undefined;
  return {
    rows,
    ...(widths
      ? { colWidths: widths, w: widths.reduce((sum, value) => sum + value, 0) }
      : {}),
    ...(nextFills ? { cellFills: nextFills } : {}),
    ...(nextRich ? { cellRich: nextRich } : {}),
  };
}

/** Moves a row to another position; row heights and cell data follow their rows. */
export function moveTableRow(table: TableElement, from: number, to: number) {
  if (from === to || from < 0 || to < 0) return {};
  if (from >= table.rows.length || to >= table.rows.length) return {};
  const move = <T>(list: T[]) => {
    const next = [...list];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    return next;
  };
  const rows = move(table.rows);
  const patch: Partial<TableElement> = { rows };
  if (Array.isArray(table.rowHeights) && table.rowHeights.length === table.rows.length) {
    patch.rowHeights = move(table.rowHeights);
  }
  if (Array.isArray(table.cellFills) && table.cellFills.length === table.rows.length) {
    patch.cellFills = move(table.cellFills);
  }
  if (Array.isArray(table.cellRich) && table.cellRich.length === table.rows.length) {
    patch.cellRich = move(table.cellRich);
  }
  return patch;
}

/** Moves a column to another position; column widths and cell data follow. */
export function moveTableColumn(table: TableElement, from: number, to: number) {
  const cols = tableColumnCount(table);
  if (from === to || from < 0 || to < 0 || from >= cols || to >= cols) return {};
  const rows = table.rows.map((row) => {
    if (from >= row.length) return row;
    const next = [...row];
    const [cell] = next.splice(from, 1);
    next.splice(Math.min(to, next.length), 0, cell ?? '');
    return next;
  });
  const moveCells = <C>(cells: (C | null)[] | undefined): (C | null)[] | undefined => {
    if (!Array.isArray(cells)) return cells;
    const next = [...cells];
    while (next.length < cols) next.push(null);
    const [moved] = next.splice(from, 1);
    next.splice(Math.min(to, next.length), 0, moved ?? null);
    return next;
  };
  const patch: Partial<TableElement> = { rows };
  if (Array.isArray(table.colWidths) && table.colWidths.length === cols) {
    const widths = [...table.colWidths];
    const [moved] = widths.splice(from, 1);
    widths.splice(to, 0, moved);
    patch.colWidths = widths;
  }
  if (Array.isArray(table.cellFills)) {
    patch.cellFills = table.cellFills.map((cells) => moveCells(cells) ?? []);
  }
  if (Array.isArray(table.cellRich)) {
    patch.cellRich = table.cellRich.map((cells) => moveCells(cells) ?? []);
  }
  return patch;
}

/** Removes one row; the last row cannot be removed. */
export function removeTableRow(table: TableElement, at: number) {
  if (table.rows.length <= 1 || at < 0 || at >= table.rows.length) return {};
  const rows = table.rows.filter((_, index) => index !== at);
  const patch: Partial<TableElement> = { rows };
  if (Array.isArray(table.rowHeights) && table.rowHeights.length === table.rows.length) {
    patch.rowHeights = table.rowHeights.filter((_, index) => index !== at);
  }
  if (Array.isArray(table.cellFills)) {
    patch.cellFills = table.cellFills.filter((_, index) => index !== at);
  }
  if (Array.isArray(table.cellRich)) {
    patch.cellRich = table.cellRich.filter((_, index) => index !== at);
  }
  return patch;
}

/** Removes one column; the last column cannot be removed. */
export function removeTableColumn(table: TableElement, at: number) {
  const cols = tableColumnCount(table);
  if (cols <= 1 || at < 0 || at >= cols) return {};
  const rows = table.rows.map((row) => row.filter((_, index) => index !== at));
  const patch: Partial<TableElement> = { rows };
  if (Array.isArray(table.colWidths) && table.colWidths.length === cols) {
    patch.colWidths = table.colWidths.filter((_, index) => index !== at);
  }
  if (Array.isArray(table.cellFills)) {
    patch.cellFills = table.cellFills.map((cells) =>
      cells.filter((_, index) => index !== at),
    );
  }
  if (Array.isArray(table.cellRich)) {
    patch.cellRich = table.cellRich.map((cells) =>
      cells.filter((_, index) => index !== at),
    );
  }
  return patch;
}

/** Width sanity helper used while dragging a column boundary. */
export function clampTableColumnWidth(value: number) {
  return Math.max(MIN_COL_WIDTH, Math.round(value));
}

/** Height sanity helper used while dragging a row boundary. */
export function clampTableRowHeight(value: number) {
  return Math.max(MIN_ROW_HEIGHT, Math.round(value));
}
