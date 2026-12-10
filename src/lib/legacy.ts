import { stageDeckToCanvas } from '../docs/stageMigration';
import { vectorDocToCanvas } from '../docs/vectorMigration';
import { DEFAULT_PAGE_SETUP } from '../docs/types';
import type { WorkspaceFile } from './storage';

type LegacyRecord = WorkspaceFile & { app: string; kind: string; data?: unknown };

const CURRENT_APPS = new Set(['text', 'canvas', 'files', 'pics', 'vid', 'yuga']);

/**
 * The Math app is gone; its sheets become plain text documents so the saved
 * expressions, solutions and curves stay readable instead of dangling.
 */
function mathSheetToText(file: LegacyRecord): WorkspaceFile {
  const data = (file.data ?? {}) as {
    functions?: { expression?: string; visible?: boolean }[];
    history?: { expression?: string; result?: string }[];
  };
  const lines: string[] = [];
  for (const fn of data.functions ?? []) {
    if (!fn.expression) continue;
    lines.push(`f(x) = ${fn.expression}${fn.visible === false ? ' (ausgeblendet)' : ''}`);
  }
  for (const entry of (data.history ?? []).slice(0, 60)) {
    if (!entry.expression) continue;
    lines.push(entry.result ? `${entry.expression} = ${entry.result}` : entry.expression);
  }
  if (!lines.length) lines.push('Leeres Math-Sheet – Rechner, Gleichungen und Graphen gibt es jetzt als Widgets.');
  const content = lines.map((line) => ({
    type: 'paragraph',
    content: [{ type: 'text', text: line }],
  }));
  const page = { type: 'doc', content };
  return {
    ...file,
    app: 'text',
    kind: 'text.page',
    data: {
      version: 1,
      mode: 'page',
      palette: 'paper',
      page,
      pages: [page],
      pageSetup: { ...DEFAULT_PAGE_SETUP },
      elements: [],
      connections: [],
      view: { x: 0, y: 0, zoom: 1 },
      defaultFont: 'Geist',
      defaultFontSize: 17,
    },
    meta: { ...file.meta, excerpt: lines[0].slice(0, 180) },
  } as WorkspaceFile;
}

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

  /* Math was retired in favour of the math widgets. Old sheets keep their
     expressions as a text document. */
  if (app === 'math' || fromSuffix?.app === 'math') {
    return mathSheetToText(file);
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
