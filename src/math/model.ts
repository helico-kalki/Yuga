import { createFile, type WorkspaceFile } from '../lib/storage';
import type { MathSheet } from './types';

export function createMathSheet(): MathSheet {
  return {
    version: 1,
    vars: {},
    history: [],
    functions: [],
    view: { xmin: -10, xmax: 10, ymin: -6, ymax: 6 },
    degrees: false,
  };
}

export async function createMathFile(
  name = 'Math Sheet',
): Promise<WorkspaceFile<MathSheet>> {
  return createFile<MathSheet>({
    app: 'math',
    name,
    kind: 'math.sheet',
    data: createMathSheet(),
    meta: { expressions: 0, functions: 0 },
  });
}

export function sheetExcerpt(sheet: MathSheet): string {
  const last = sheet.history[0];
  if (last) return `${last.expression} = ${last.result}`;
  const fn = sheet.functions.find((f) => f.visible && f.expression);
  return fn ? `f(x) = ${fn.expression}` : 'Leeres Sheet';
}

export const sheetExpressionCount = (sheet: MathSheet) => sheet.history.length;
