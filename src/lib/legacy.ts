import type { WorkspaceFile } from './storage';

type LegacyRecord = WorkspaceFile & { app: string; kind: string; data?: { mode?: string } };

const CURRENT_APPS = new Set(['text', 'canvas', 'stage', 'math', 'files', 'pics', 'vid', 'vector', 'yuga']);

const KIND_ROUTES: Record<string, { app: string; kind: string }> = {
  page: { app: 'text', kind: 'text.page' },
  canvas: { app: 'canvas', kind: 'canvas.doc' },
  deck: { app: 'stage', kind: 'stage.deck' },
  sheet: { app: 'math', kind: 'math.sheet' },
  image: { app: 'pics', kind: 'pics.image' },
  drawing: { app: 'vector', kind: 'vector.drawing' },
};

/**
 * One-time migration for workspaces created before the document app was split
 * into Text and Canvas. Unknown app ids are inferred from the file kind, so no
 * retired identifier has to live in the codebase.
 */
export function migrateLegacyFile(file: LegacyRecord): WorkspaceFile | null {
  const app = String(file.app);
  const dataMode = file.data?.mode;
  const suffix = file.kind.split('.').pop() ?? '';
  const fromSuffix = KIND_ROUTES[suffix];

  let nextApp: string | null = null;
  let nextKind = file.kind;

  if (!CURRENT_APPS.has(app)) {
    if (!fromSuffix) return null;
    nextApp = fromSuffix.app;
    nextKind = fromSuffix.kind;
  } else if ((app === 'text' || app === 'canvas') && file.kind.startsWith('doc.')) {
    nextKind = app === 'canvas' ? 'canvas.doc' : 'text.page';
  } else {
    return null;
  }

  return {
    ...file,
    app: (nextApp ?? app) as WorkspaceFile['app'],
    kind: nextKind,
    meta: { ...file.meta, ...(dataMode ? { mode: dataMode } : {}) },
  };
}
