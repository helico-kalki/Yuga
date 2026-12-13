import type { TableElement } from './types';

/** Appends an empty row and grows the element so the new row has room. */
export function addTableRow(table: TableElement) {
  const columns = table.rows.reduce((max, row) => Math.max(max, row.length), 0);
  const rowHeight = Math.max(26, Math.round(table.h / Math.max(1, table.rows.length)));
  return {
    rows: [...table.rows, Array.from({ length: columns }, () => '')],
    h: table.h + rowHeight,
  };
}

/** Appends an empty column to every row. */
export function addTableColumn(table: TableElement) {
  return {
    rows: table.rows.length ? table.rows.map((row) => [...row, '']) : [['']],
  };
}
