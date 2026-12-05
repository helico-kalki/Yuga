import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  CheckSquare,
  Database,
  FilePlus2,
  FolderOpen,
  LayoutDashboard,
  Mail,
} from 'lucide-react';

/** Pages that should keep the dock visible while they are the active tab. */
const WORKSPACE_PATHS = new Set([
  '/',
  '/files',
  '/yuga',
  '/yuga/calendar',
  '/yuga/tasks',
  '/yuga/databases',
  '/yuga/mail',
]);

const ITEMS = [
  { id: 'dashboard', label: 'Dashboard', path: '/yuga', icon: LayoutDashboard },
  { id: 'files', label: 'Dateien', path: '/', icon: FolderOpen },
  { id: 'calendar', label: 'Kalender', path: '/yuga/calendar', icon: CalendarDays },
  { id: 'tasks', label: 'Tasks', path: '/yuga/tasks', icon: CheckSquare },
  { id: 'databases', label: 'Datenbanken', path: '/yuga/databases', icon: Database },
  { id: 'mail', label: 'E-Mail', path: '/yuga/mail', icon: Mail },
] as const;

/**
 * Bottom dock. It stays out of the way, appears when the pointer approaches
 * the bottom edge, and can be toggled with Ctrl/Cmd+Shift+Space.
 */
export function Dock() {
  const navigate = useNavigate();
  const location = useLocation();
  const onDesk = location.pathname === '/desk';
  const [open, setOpen] = useState(false);
  const [deskPath, setDeskPath] = useState(
    () => (typeof document !== 'undefined' && document.documentElement.dataset.deskPath) || '',
  );
  const hoverRef = useRef(false);
  const hideTimer = useRef<number | null>(null);
  const pinned = onDesk && WORKSPACE_PATHS.has(deskPath);
  const pinnedRef = useRef(pinned);
  pinnedRef.current = pinned;

  const reveal = () => {
    if (hideTimer.current !== null) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
    setOpen(true);
  };

  const scheduleHide = (delay = 420) => {
    if (hoverRef.current || pinnedRef.current) return;
    if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (!hoverRef.current) setOpen(false);
    }, delay);
  };

  useEffect(() => {
    const onActive = (event: Event) => {
      const detail = (event as CustomEvent<{ path?: string }>).detail;
      if (typeof detail?.path === 'string') setDeskPath(detail.path);
    };
    window.addEventListener('yuga:desk-active', onActive);
    const initial = document.documentElement.dataset.deskPath;
    if (initial) setDeskPath(initial);
    return () => window.removeEventListener('yuga:desk-active', onActive);
  }, []);

  /* Workspace pages keep the dock open; document tabs fall back to auto-hide. */
  useEffect(() => {
    if (hideTimer.current !== null) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
    if (pinned) {
      setOpen(true);
      return;
    }
    scheduleHide(650);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinned, deskPath]);

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const fromBottom = window.innerHeight - event.clientY;
      if (fromBottom < 56) reveal();
      else if (fromBottom > 190) scheduleHide(260);
    };
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.code === 'Space') {
        event.preventDefault();
        setOpen((current) => !current);
      } else if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('keydown', onKey);
      if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
    };
  }, []);

  const openPath = (path: string, title: string) => {
    setOpen(false);
    if (onDesk) {
      window.dispatchEvent(new CustomEvent('yuga:open-tab', { detail: { path, title } }));
      return;
    }
    navigate(path);
  };

  const isActive = (path: string) => {
    if (path === '/') return location.pathname === '/' || location.pathname === '/files';
    if (path === '/yuga') return location.pathname === '/yuga';
    return location.pathname === path || location.pathname.startsWith(path + '/');
  };

  return (
    <>
      <button
        className={`dock-peek ${open ? 'hidden' : ''}`}
        onClick={() => setOpen(true)}
        aria-label="Taskleiste öffnen"
        title="Taskleiste (Strg+Shift+Leertaste)"
      />
      <div
        className={`dock ${open ? 'open' : ''}`}
        onPointerEnter={() => {
          hoverRef.current = true;
          reveal();
        }}
        onPointerLeave={() => {
          hoverRef.current = false;
          scheduleHide();
        }}
      >
        {ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              className={`dock-item ${isActive(item.path) ? 'active' : ''}`}
              onClick={() => openPath(item.path, item.label)}
              title={item.label}
            >
              <Icon />
              <span>{item.label}</span>
            </button>
          );
        })}
        <span className="dock-sep" />
        <button
          className="dock-item dock-new"
          onClick={() => {
            if (onDesk) openPath(`/?new=${Date.now()}`, 'Neue Datei');
            else {
              setOpen(false);
              if (location.pathname === '/') {
                window.dispatchEvent(new CustomEvent('yuga:new-file'));
              } else {
                navigate('/?new=1');
              }
            }
          }}
          title="Neue Datei"
        >
          <FilePlus2 />
          <span>Neue Datei</span>
        </button>
      </div>
    </>
  );
}
