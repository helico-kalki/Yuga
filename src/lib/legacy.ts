import { stageDeckToCanvas } from '../docs/stageMigration';
import { vectorDocToCanvas } from '../docs/vectorMigration';
import type { WorkspaceFile } from './storage';

type LegacyRecord = WorkspaceFile & { app: string; kind: string; data?: unknown };

const CURRENT_APPS = new Set(['text', 'canvas', 'math', 'files', 'pics', 'vid', 'yuga']);

const KIND_ROUTES: Record<string, { app: string; kind: string }> = {
  page: { app: 'text', kind: 'text.page' },
  canvas: { app: 'canvas', kind: 'canvas.doc' },
  sheet: { app: 'math', kind: 'math.sheet' },
  image: { app: 'pics', kind: 'pics.image' },
};

/**
 * One-time migration for workspaces created before the document app was split
 * into Text and Canvas. Unknown app ids are inferred from the file kind, so no
 * retired identifier has to live in the codebase.
 */
export function migrateLegacyFile(file: LegacyRecord): WorkspaceFile | null {
  const app = String(file.app);
  const dataMode =
    file.data && typeof file.data === 'object'
      ? (file.data as { mode?: string }).mode
      : undefined;
  const suffix = file.kind.split('.').pop() ?? '';
  const fromSuffix = KIND_ROUTES[suffix];

  let nextApp: string | null = null;
  let nextKind = file.kind;

  /* Stage decks are now Canvas scenes. Each slide becomes one scene, with the
     same elements and artboard size. */
  if (app === 'stage') {
    const doc = stageDeckToCanvas(file.data);
    if (!doc) return null;
    return {
      ...file,
      app: 'canvas',
      kind: 'canvas.doc',
      data: doc,
      meta: {
        ...file.meta,
        mode: 'canvas',
        excerpt: `${doc.scenes?.length ?? 0} Szenen`,
      },
    };
  }

  /* Vector is now part of Canvas. Convert old drawings once, so their shapes
     stay editable instead of turning into orphaned files. */
  if (app === 'vector') {
    const doc = vectorDocToCanvas(file.data);
    if (!doc) return null;
    return {
      ...file,
      app: 'canvas',
      kind: 'canvas.doc',
      data: doc,
      meta: {
        ...file.meta,
        mode: 'canvas',
        excerpt: `${doc.elements.length} Objekte`,
      },
    };
  }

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
