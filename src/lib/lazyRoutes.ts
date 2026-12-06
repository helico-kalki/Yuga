import { lazy } from 'react';

/**
 * Route chunks. Kept in one module so hover/focus can warm the exact chunk
 * the navigation is about to need.
 */

export const TextEditor = lazy(() =>
  import('../routes/DocEditor').then((m) => ({ default: m.TextEditor })),
);
export const CanvasEditor = lazy(() =>
  import('../routes/DocEditor').then((m) => ({ default: m.CanvasEditor })),
);
export const StageEditor = lazy(() =>
  import('../routes/StageEditor').then((m) => ({ default: m.StageEditor })),
);
export const MathApp = lazy(() =>
  import('../routes/MathPage').then((m) => ({ default: m.MathPage })),
);
export const VidApp = lazy(() =>
  import('../routes/VidPage').then((m) => ({ default: m.VidPage })),
);
export const PicsApp = lazy(() =>
  import('../routes/PicsPage').then((m) => ({ default: m.PicsPage })),
);
export const VectorApp = lazy(() =>
  import('../routes/VectorPage').then((m) => ({ default: m.VectorPage })),
);
export const TerminalApp = lazy(() =>
  import('../routes/TerminalPage').then((m) => ({ default: m.TerminalPage })),
);

const loaders: { test: RegExp; load: () => Promise<unknown> }[] = [
  { test: /^\/text(\/|$)/, load: () => import('../routes/DocEditor') },
  { test: /^\/canvas(\/|$)/, load: () => import('../routes/DocEditor') },
  { test: /^\/stage(\/|$)/, load: () => import('../routes/StageEditor') },
  { test: /^\/math(\/|$)/, load: () => import('../routes/MathPage') },
  { test: /^\/vid(\/|$)/, load: () => import('../routes/VidPage') },
  { test: /^\/pix(\/|$)/, load: () => import('../routes/PicsPage') },
  { test: /^\/pics(\/|$)/, load: () => import('../routes/PicsPage') },
  { test: /^\/vector(\/|$)/, load: () => import('../routes/VectorPage') },
  { test: /^\/terminal(\/|$)/, load: () => import('../routes/TerminalPage') },
];

const warmed = new Set<string>();

/** Fetch the chunk for a route before the user clicks (hover/focus/touch). */
export function preloadRoute(path: string) {
  const match = loaders.find((l) => l.test.test(path));
  if (!match || warmed.has(path)) return;
  warmed.add(path);
  match.load().catch(() => {
    warmed.delete(path);
  });
}
