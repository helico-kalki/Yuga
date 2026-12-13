import { useRef } from 'react';
import { tr } from '../lib/i18n';

export interface PadKey {
  label: string;
  insert: string;
  kind?: 'digit' | 'op' | 'action';
}

const ROWS: PadKey[][] = [
  [
    { label: '7', insert: '7' },
    { label: '8', insert: '8' },
    { label: '9', insert: '9' },
    { label: '÷', insert: '/', kind: 'op' },
    { label: '⌫', insert: '__back', kind: 'action' },
    { label: 'C', insert: '__clear', kind: 'action' },
  ],
  [
    { label: '4', insert: '4' },
    { label: '5', insert: '5' },
    { label: '6', insert: '6' },
    { label: '×', insert: '*', kind: 'op' },
    { label: '(', insert: '(' },
    { label: ')', insert: ')' },
  ],
  [
    { label: '1', insert: '1' },
    { label: '2', insert: '2' },
    { label: '3', insert: '3' },
    { label: '−', insert: '-', kind: 'op' },
    { label: '^', insert: '^', kind: 'op' },
    { label: 'x', insert: 'x', kind: 'op' },
  ],
  [
    { label: '0', insert: '0' },
    { label: '.', insert: '.' },
    { label: 'π', insert: 'pi' },
    { label: '√', insert: 'sqrt(', kind: 'op' },
    { label: '+', insert: '+', kind: 'op' },
    { label: '=', insert: '=', kind: 'op' },
  ],
];

/** Apply one key to the draft at the caret; returns the next text and caret. */
export function applyPadKey(
  draft: string,
  key: string,
  input: HTMLInputElement | null,
): { value: string; caret: number } {
  const start = input?.selectionStart ?? draft.length;
  const end = input?.selectionEnd ?? start;
  if (key === '__clear') return { value: '', caret: 0 };
  if (key === '__back') {
    if (start === end) {
      if (start === 0) return { value: draft, caret: 0 };
      return { value: draft.slice(0, start - 1) + draft.slice(end), caret: start - 1 };
    }
    return { value: draft.slice(0, start) + draft.slice(end), caret: start };
  }
  return {
    value: draft.slice(0, start) + key + draft.slice(end),
    caret: start + key.length,
  };
}

/**
 * Number and operator pad for the math widgets. The buttons keep the input
 * focused (`mousedown` is prevented), so typing on the pad keeps the caret.
 */
export function MathKeypad({
  onKey,
  withX = true,
}: {
  onKey: (key: string) => void;
  withX?: boolean;
}) {
  const keys = useRef(
    ROWS.map((row) =>
      withX ? row : row.map((key) => (key.label === 'x' ? { ...key, label: '%', insert: '%' } : key)),
    ),
  ).current;
  return (
    <div className="w-math-pad" onPointerDown={(event) => event.stopPropagation()}>
      {keys.flat().map((key) => (
        <button
          key={key.label}
          type="button"
          className={`w-math-key ${key.kind ?? ''}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onKey(key.insert)}
          aria-label={key.insert === '__back' ? tr('Löschen') : key.label}
        >
          {key.label}
        </button>
      ))}
    </div>
  );
}
