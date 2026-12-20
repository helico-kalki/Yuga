import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { appById } from '../lib/apps';
import { deskPath, type DeskLayout } from '../lib/desk';
import { matchesShortcut, useSettings } from '../lib/settings';
import { CommandPalette } from './CommandPalette';
import { Dock } from './Dock';
import { ToastHost } from './Toast';
import { CollabCursors } from './CollabCursors';
import { LivePip } from './LivePip';
import { recordUsage } from '../lib/usageStats';

const FILE_APPS = new Set(['text', 'canvas', 'vid', 'pics', 'map', 'form', 'code']);
const recentOpens = new Map<string, number>();

function usageTarget(pathname: string, search: string) {
  if (pathname === '/desk') return null;
  const segments = pathname.split('/').filter(Boolean);
  const queryApp = new URLSearchParams(search).get('app');
  const rawApp = segments[0] ?? queryApp ?? 'files';
  const meta = appById(rawApp);
  const appId = meta?.id ?? rawApp;
  const fileId =
    FILE_APPS.has(appId) && segments[1] && segments[1] !== 'view'
      ? decodeURIComponent(segments[1])
      : undefined;
  return { appId, fileId };
}

export function Shell() {
  const location = useLocation();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const { shortcuts } = useSettings();
  const embedded = search.get('embed') === '1' || window.self !== window.top;
  /* The desk has tabs over the whole screen, so the cards live in the tab
     frames; the desk itself would only paint a second copy of them. */
  const onDesk = location.pathname === '/desk';

  const appId = location.pathname.split('/')[1] || 'files';
  const app = appById(appId);

  useEffect(() => {
    document.documentElement.classList.toggle('embed', embedded);
    return () => document.documentElement.classList.remove('embed');
  }, [embedded]);

  useEffect(() => {
    if (!embedded || window.parent === window) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('embed');
    window.parent.postMessage(
      { type: 'yuga:tab-route', path: url.pathname + url.search },
      window.location.origin,
    );
  }, [embedded, location.pathname, location.search]);

  useEffect(() => {
    if (embedded) return;
    const activeFirst = () => {
      if (location.pathname === '/desk') {
        return new URLSearchParams(location.search).get('p0') || '/';
      }
      return location.pathname + location.search;
    };
    const openDesk = (layout: DeskLayout, first?: string) =>
      navigate(deskPath(layout, first ?? activeFirst()));

    const onKey = (e: KeyboardEvent) => {
      // A running presentation owns the keyboard: no palette, no layout jumps.
      if (document.querySelector('.scene-present')) return;
      if (matchesShortcut(e, shortcuts.palette)) {
        e.preventDefault();
        setCmdkOpen((v) => !v);
        return;
      }
      const layouts: [keyof typeof shortcuts, DeskLayout][] = [
        ['layout1', 1],
        ['layout2', 2],
        ['layout3', 3],
        ['layout4', 4],
      ];
      const match = layouts.find(([id]) => matchesShortcut(e, shortcuts[id]));
      if (match) {
        e.preventDefault();
        const layout = match[1];
        if (location.pathname === '/desk') {
          window.dispatchEvent(new CustomEvent('yuga:desk-layout', { detail: { layout } }));
        } else {
          openDesk(layout);
        }
        return;
      }
      if (matchesShortcut(e, shortcuts.layout0)) {
        e.preventDefault();
        if (location.pathname === '/desk') {
          window.dispatchEvent(new CustomEvent('yuga:desk-layout', { detail: { layout: 1 } }));
        } else {
          navigate('/');
        }
      }
    };

    const onWindowCommand = (event: Event) => {
      const detail = (event as CustomEvent<{ layout?: DeskLayout; path?: string }>).detail;
      if (!detail?.layout) return;
      if (location.pathname === '/desk') {
        window.dispatchEvent(new CustomEvent('yuga:desk-layout', { detail: { layout: detail.layout } }));
      } else {
        openDesk(detail.layout, detail.path);
      }
      setCmdkOpen(false);
    };

    window.addEventListener('keydown', onKey);
    window.addEventListener('yuga:window', onWindowCommand);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('yuga:window', onWindowCommand);
    };
  }, [embedded, location.pathname, location.search, navigate, shortcuts]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  /* Local screentime: flush active time when the route changes, the tab is
     hidden, or every fifteen seconds while it stays open. */
  const usageNow = usageTarget(location.pathname, location.search);
  const usageKey = usageNow
    ? `${usageNow.appId}|${usageNow.fileId ?? ''}|${location.pathname}`
    : null;
  const usageSession = useRef<{
    appId: string;
    fileId?: string;
    startedAt: number | null;
    opened: boolean;
    openKey: string;
  } | null>(null);
  useEffect(() => {
    const target = usageTarget(location.pathname, location.search);
    if (!target) {
      usageSession.current = null;
      return;
    }
    const session = {
      ...target,
      startedAt: document.visibilityState === 'visible' ? Date.now() : null,
      opened: false,
      openKey: usageKey ?? `${target.appId}|${target.fileId ?? ''}|${location.pathname}`,
    };
    usageSession.current = session;
    const flush = () => {
      if (usageSession.current !== session) return;
      const now = Date.now();
      const seconds = session.startedAt === null ? 0 : (now - session.startedAt) / 1000;
      const lastOpen = recentOpens.get(session.openKey) ?? 0;
      const opens = !session.opened && now - lastOpen > 1500 ? 1 : 0;
      session.startedAt = document.visibilityState === 'visible' ? now : null;
      if (seconds >= 0.05 || opens) {
        recordUsage({
          appId: session.appId,
          fileId: session.fileId,
          seconds,
          opens,
        });
      }
      if (opens) {
        session.opened = true;
        recentOpens.set(session.openKey, now);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
      else if (session.startedAt === null) session.startedAt = Date.now();
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') flush();
    }, 15000);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [usageKey]);

  return (
    <div
      className={`shell ${embedded ? 'shell-embed' : ''} ${onDesk ? 'shell-desk' : ''}`}
      style={{ ['--accent' as string]: app?.accent ?? '#F5B23D' }}
    >
      <Outlet />

      {!embedded && <Dock />}

      {!embedded && cmdkOpen && <CommandPalette onClose={() => setCmdkOpen(false)} />}
      <ToastHost />
      <CollabCursors />
      {!onDesk && <LivePip />}
    </div>
  );
}
