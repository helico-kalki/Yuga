import { createFile, type WorkspaceFile } from '../lib/storage';
import type { RamaSheet } from './types';

export function createRamaSheet(): RamaSheet {
  return {
    version: 1,
    vars: {},
    history: [],
    functions: [],
    view: { xmin: -10, xmax: 10, ymin: -6, ymax: 6 },
    degrees: false,
  };
}

export async function createRamaFile(
  name = 'Math Sheet',
): Promise<WorkspaceFile<RamaSheet>> {
  return createFile<RamaSheet>({
    app: 'rama',
    name,
    kind: 'rama.sheet',
    data: createRamaSheet(),
    meta: { expressions: 0, functions: 0 },
  });
}

export function sheetExcerpt(sheet: RamaSheet): string {
  const last = sheet.history[0];
  if (last) return `${last.expression} = ${last.result}`;
  const fn = sheet.functions.find((f) => f.visible && f.expression);
  return fn ? `f(x) = ${fn.expression}` : 'Leeres Sheet';
}

export const sheetExpressionCount = (sheet: RamaSheet) => sheet.history.length;
