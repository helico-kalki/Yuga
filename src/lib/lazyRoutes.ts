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
export const MathApp = lazy(() =>
  import('../routes/MathPage').then((m) => ({ default: m.MathPage })),
);
export const VidApp = lazy(() =>
  import('../routes/VidPage').then((m) => ({ default: m.VidPage })),
);
export const PicsApp = lazy(() =>
  import('../routes/PicsPage').then((m) => ({ default: m.PicsPage })),
);
export const MapApp = lazy(() =>
  import('../routes/MapPage').then((m) => ({ default: m.MapPage })),
);
export const CodeApp = lazy(() =>
  import('../routes/CodePage').then((m) => ({ default: m.CodePage })),
);
export const TerminalApp = lazy(() =>
  import('../routes/TerminalPage').then((m) => ({ default: m.TerminalPage })),
);

const loaders: { test: RegExp; load: () => Promise<unknown> }[] = [
  { test: /^\/text(\/|$)/, load: () => import('../routes/DocEditor') },
  { test: /^\/canvas(\/|$)/, load: () => import('../routes/DocEditor') },
  { test: /^\/stage(\/|$)/, load: () => import('../routes/DocEditor') },
  { test: /^\/math(\/|$)/, load: () => import('../routes/MathPage') },
  { test: /^\/vid(\/|$)/, load: () => import('../routes/VidPage') },
  { test: /^\/pix(\/|$)/, load: () => import('../routes/PicsPage') },
  { test: /^\/pics(\/|$)/, load: () => import('../routes/PicsPage') },
  { test: /^\/vector(\/|$)/, load: () => import('../routes/DocEditor') },
  { test: /^\/map(\/|$)/, load: () => import('../routes/MapPage') },
  { test: /^\/code(\/|$)/, load: () => import('../routes/CodePage') },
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
