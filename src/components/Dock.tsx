import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  CheckSquare,
  ChevronDown,
  Database,
  FolderOpen,
  Mail,
  Network,
  Settings,
  SquareTerminal,
} from 'lucide-react';
import { matchesShortcut, useSettings } from '../lib/settings';
import { useI18n, type MessageKey } from '../lib/i18n';

/** Pages that should keep the dock visible while they are the active tab. */
const WORKSPACE_PATHS = new Set([
  '/',
  '/files',
  '/yuga',
  '/yuga/graph',
  '/yuga/calendar',
  '/yuga/tasks',
  '/yuga/databases',
  '/yuga/mail',
  '/settings',
]);

export const DOCK_LABEL_KEYS: Record<string, MessageKey> = {
  graph: 'nav.graph',
  files: 'nav.files',
  calendar: 'nav.calendar',
  tasks: 'nav.tasks',
  databases: 'nav.databases',
  mail: 'nav.mail',
  terminal: 'nav.terminal',
  settings: 'nav.settings',
};

export const DOCK_ITEMS = [
  { id: 'files', label: 'Dateien', path: '/', icon: FolderOpen },
  { id: 'calendar', label: 'Kalender', path: '/yuga/calendar', icon: CalendarDays },
  { id: 'tasks', label: 'Tasks', path: '/yuga/tasks', icon: CheckSquare },
  { id: 'databases', label: 'Datenbanken', path: '/yuga/databases', icon: Database },
  { id: 'mail', label: 'E-Mail', path: '/yuga/mail', icon: Mail },
  { id: 'terminal', label: 'Terminal', path: '/terminal', icon: SquareTerminal },
  { id: 'graph', label: 'Graph', path: '/yuga/graph', icon: Network },
  { id: 'settings', label: 'Einstellungen', path: '/settings', icon: Settings },
] as const;

/**
 * Bottom dock. It stays out of the way, appears when the pointer approaches
 * the bottom edge, and can be toggled with Ctrl/Cmd+Shift+Space.
 */
export function Dock() {
  const navigate = useNavigate();
  const location = useLocation();
  const { shortcuts } = useSettings();
  const { t } = useI18n();
  const onDesk = location.pathname === '/desk';
  const [open, setOpen] = useState(false);
  /* Hidden by its button: no auto-reveal until the pointer leaves the edge. */
  const [dismissed, setDismissed] = useState(false);
  const [deskPath, setDeskPath] = useState(
    () => (typeof document !== 'undefined' && document.documentElement.dataset.deskPath) || '',
  );
  const hoverRef = useRef(false);
  /* The window pointer listener is mounted once, so read the flag via ref. */
  const dismissedRef = useRef(false);
  dismissedRef.current = dismissed;
  const hideTimer = useRef<number | null>(null);
  const pinned = onDesk && WORKSPACE_PATHS.has(deskPath);
  const pinnedRef = useRef(pinned);
  pinnedRef.current = pinned;

  const reveal = () => {
    if (dismissedRef.current) return;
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
    if (pinned && !dismissed) {
      setOpen(true);
      return;
    }
    if (dismissed) return;
    scheduleHide(650);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinned, deskPath, dismissed]);

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const fromBottom = window.innerHeight - event.clientY;
      if (fromBottom < 14) reveal();
      else if (fromBottom > 190) scheduleHide(260);
    };
    const onKey = (event: KeyboardEvent) => {
      if (matchesShortcut(event, shortcuts.taskbar)) {
        event.preventDefault();
        setDismissed(false);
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
  }, [shortcuts.taskbar]);

  const openPath = (path: string, title: string) => {
    setOpen(false);
    if (onDesk) {
      /* Taskbar clicks always open a new tab, also for pages that are already
         open in another tab. */
      window.dispatchEvent(
        new CustomEvent('yuga:open-tab', { detail: { path, title, newTab: true } }),
      );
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
        onClick={() => {
          setDismissed(false);
          setOpen(true);
        }}
        aria-label={t('dock.open')}
        title={t('dock.title')}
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
        {DOCK_ITEMS.map((item) => {
          const Icon = item.icon;
          const label = t(DOCK_LABEL_KEYS[item.id]);
          return (
            <button
              key={item.id}
              className={`dock-item ${isActive(item.path) ? 'active' : ''}`}
              onClick={() => openPath(item.path, label)}
              title={label}
            >
              <Icon />
            </button>
          );
        })}
        <button
          className="dock-hide"
          onClick={() => {
            setDismissed(true);
            setOpen(false);
          }}
          title={t('dock.hide')}
          aria-label={t('dock.hide')}
        >
          <ChevronDown />
        </button>
      </div>
    </>
  );
}
