import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { appById } from '../lib/apps';
import { deskPath, type DeskLayout } from '../lib/desk';
import { CommandPalette } from './CommandPalette';
import { Dock } from './Dock';
import { ToastHost } from './Toast';

export function Shell() {
  const location = useLocation();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const embedded = search.get('embed') === '1' || window.self !== window.top;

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
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdkOpen((v) => !v);
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || !e.altKey) return;
      if (e.key === '1' || e.key === '2' || e.key === '4') {
        e.preventDefault();
        const layout = Number(e.key) as DeskLayout;
        if (location.pathname === '/desk') {
          window.dispatchEvent(new CustomEvent('yuga:desk-layout', { detail: { layout } }));
        } else {
          openDesk(layout);
        }
      } else if (e.key === '0') {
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
  }, [embedded, location.pathname, location.search, navigate]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div
      className={`shell ${embedded ? 'shell-embed' : ''}`}
      style={{ ['--accent' as string]: app?.accent ?? '#F5B23D' }}
    >
      <Outlet />

      {!embedded && <Dock />}

      {!embedded && cmdkOpen && <CommandPalette onClose={() => setCmdkOpen(false)} />}
      <ToastHost />
    </div>
  );
}
