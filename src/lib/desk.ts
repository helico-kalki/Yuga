export type DeskLayout = 1 | 2 | 3 | 4;

const FILLERS = ['/yuga', '/yuga/calendar', '/yuga/tasks', '/yuga/mail'];

/**
 * Builds a /desk URL with `layout` panes. The first pane is usually the page
 * the window command was triggered from; the rest get sensible defaults.
 */
export function deskPath(layout: DeskLayout, first = '/'): string {
  const start = first.startsWith('/desk') || !first.startsWith('/') ? '/' : first;
  const params = new URLSearchParams({ layout: String(layout) });
  for (let i = 0; i < layout; i++) {
    params.set(`p${i}`, i === 0 ? start : FILLERS[i - 1] ?? '/');
  }
  return `/desk?${params.toString()}`;
}
