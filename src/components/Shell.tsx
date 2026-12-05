import { useEffect, useState } from 'react';
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { Columns2, Command, Github } from 'lucide-react';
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
  const embedded = search.get('embed') === '1';

  const appId = location.pathname.split('/')[1] || 'vac';
  const app = appById(appId);

  useEffect(() => {
    document.documentElement.classList.toggle('embed', embedded);
    return () => document.documentElement.classList.remove('embed');
  }, [embedded]);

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
        openDesk(Number(e.key) as DeskLayout);
      } else if (e.key === '0') {
        e.preventDefault();
        if (location.pathname === '/desk') {
          const first = new URLSearchParams(location.search).get('p0') || '/';
          navigate(first);
        } else {
          navigate('/');
        }
      }
    };

    const onWindowCommand = (event: Event) => {
      const detail = (event as CustomEvent<{ layout?: DeskLayout; path?: string }>).detail;
      if (!detail?.layout) return;
      openDesk(detail.layout, detail.path);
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
      {!embedded && (
        <header className="topbar">
          <Link to="/" className="brand">
            <span className="brand-mark" />
            Yuga
          </Link>
          {app && (
            <>
              <span className="muted" style={{ opacity: 0.4 }}>
                /
              </span>
              <NavLink to={app.path} className="app-switch">
                <span className="dot" />
                {app.name}
              </NavLink>
            </>
          )}
          <div className="spacer" />
          <button
            className="iconbtn"
            onClick={() => navigate(deskPath(2, location.pathname + location.search))}
            title="Fenster · Split Screen (Strg+Alt+2)"
          >
            <Columns2 />
          </button>
          <button
            className="btn ghost sm"
            onClick={() => setCmdkOpen(true)}
            title="Befehlspalette"
          >
            <Command size={13} />
            <span className="mono" style={{ fontSize: 10, letterSpacing: '0.06em' }}>
              K
            </span>
          </button>
          <a
            className="iconbtn"
            href="https://github.com"
            target="_blank"
            rel="noreferrer"
            title="Quellcode"
          >
            <Github />
          </a>
        </header>
      )}

      <Outlet />

      {!embedded && <Dock />}

      {!embedded && cmdkOpen && <CommandPalette onClose={() => setCmdkOpen(false)} />}
      <ToastHost />
    </div>
  );
}
