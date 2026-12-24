import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  CalendarDays,
  CheckSquare,
  ChevronDown,
  Copy,
  Database,
  ExternalLink,
  FolderOpen,
  Mail,
  Maximize2,
  Network,
  PanelBottom,
  PanelLeft,
  PanelRight,
  PanelTop,
  Pin,
  PinOff,
  Plus,
  Settings,
  Square,
  SquareTerminal,
  X,
  type LucideIcon,
} from 'lucide-react';
import { appById } from '../lib/apps';
import { getPref, listFiles, setPref, type WorkspaceFile } from '../lib/storage';
import { FileGlyph } from '../lib/fileIcons';
import { filePath } from '../lib/fileRoutes';
import { uid } from '../lib/utils';
import type { DeskLayout } from '../lib/desk';
import { matchesShortcut, useSettings } from '../lib/settings';
import {
  forgetClosedTab,
  getClosedTabs,
  rememberClosedTab,
} from '../lib/tabHistory';
import { tr, useI18n, type MessageKey } from '../lib/i18n';
import { syncPinnedEntry } from '../yuga/databases';
import { ContextMenu } from '../components/ContextMenu';
import { DOCK_ITEMS, DOCK_LABEL_KEYS } from '../components/Dock';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type SnapZone =
  | 'full'
  | 'left'
  | 'right'
  | 'top'
  | 'bottom'
  | 'tl'
  | 'tr'
  | 'bl'
  | 'br';
type ResizeHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

/** A draggable edge shared by two adjacent windows. */
interface DeskSplitter {
  id: string;
  axis: 'x' | 'y';
  /** Percentage position of the shared edge. */
  at: number;
  /** Extent of the divider along the shared edge, in percent. */
  from: number;
  to: number;
  firstId: string;
  secondId: string;
}

interface SplitDrag {
  pointerId: number;
  axis: 'x' | 'y';
  startX: number;
  startY: number;
  width: number;
  height: number;
  startAt: number;
  min: number;
  max: number;
  firstId: string;
  secondId: string;
  first: Rect;
  second: Rect;
}

const RESIZE_HANDLES: ResizeHandle[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

const FILE_DRAG_TYPES = ['application/x-yuga-files', 'application/x-yuga-file'];

const isFileDrag = (dataTransfer: DataTransfer | null) =>
  !!dataTransfer &&
  Array.from(dataTransfer.types).some((type) => FILE_DRAG_TYPES.includes(type));

const draggedFileIds = (dataTransfer: DataTransfer): string[] => {
  const raw = dataTransfer.getData('application/x-yuga-files');
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed))
        return parsed.filter((id): id is string => typeof id === 'string');
    } catch {
      /* malformed payload: fall back to the single id below */
    }
  }
  const single =
    dataTransfer.getData('application/x-yuga-file') ||
    dataTransfer.getData('text/plain');
  return single ? [single] : [];
};

interface Tab {
  id: string;
  path: string;
  /** Current in-frame route for labels; the iframe source stays at `path`. */
  displayPath?: string;
  title?: string;
}

interface DeskWindow {
  id: string;
  tabs: Tab[];
  active: string;
  rect: Rect;
  z: number;
}

const FULL: Rect = { x: 0, y: 0, w: 100, h: 100 };
const ZONES: Record<Exclude<SnapZone, 'full'>, Rect> = {
  left: { x: 0, y: 0, w: 50, h: 100 },
  right: { x: 50, y: 0, w: 50, h: 100 },
  top: { x: 0, y: 0, w: 100, h: 50 },
  bottom: { x: 0, y: 50, w: 100, h: 50 },
  tl: { x: 0, y: 0, w: 50, h: 50 },
  tr: { x: 50, y: 0, w: 50, h: 50 },
  bl: { x: 0, y: 50, w: 50, h: 50 },
  br: { x: 50, y: 50, w: 50, h: 50 },
};

const COMPLEMENT: Record<Exclude<SnapZone, 'full'>, Rect> = {
  left: ZONES.right,
  right: ZONES.left,
  top: ZONES.bottom,
  bottom: ZONES.top,
  tl: ZONES.right,
  tr: ZONES.left,
  bl: ZONES.right,
  br: ZONES.left,
};

const CORE: { label: string; path: string; key: MessageKey; icon: LucideIcon }[] = [
  { label: 'Dateien', path: '/', key: 'nav.files', icon: FolderOpen },
  { label: 'Graph', path: '/yuga/graph', key: 'nav.graph', icon: Network },
  { label: 'Kalender', path: '/yuga/calendar', key: 'nav.calendar', icon: CalendarDays },
  { label: 'Tasks', path: '/yuga/tasks', key: 'nav.tasks', icon: CheckSquare },
  { label: 'Datenbanken', path: '/yuga/databases', key: 'nav.databases', icon: Database },
  { label: 'E-Mail', path: '/yuga/mail', key: 'nav.mail', icon: Mail },
  { label: 'Terminal', path: '/terminal', key: 'nav.terminal', icon: SquareTerminal },
  { label: 'Einstellungen', path: '/settings', key: 'nav.settings', icon: Settings },
];

/** Layouts are column counts: 1 full, 2 halves, 3 and 4 equal columns. */
const columns = (count: number): Rect[] =>
  Array.from({ length: count }, (_, index) => ({
    x: (100 / count) * index,
    y: 0,
    w: 100 / count,
    h: 100,
  }));

const LAYOUT_RECTS: Record<DeskLayout, Rect[]> = {
  1: [FULL],
  2: columns(2),
  3: columns(3),
  4: columns(4),
};

function withEmbed(path: string) {
  const [pathname, search = ''] = path.split('?');
  const params = new URLSearchParams(search);
  params.set('embed', '1');
  return `${pathname}?${params.toString()}`;
}

function makeTab(path: string): Tab {
  return { id: uid('tab_'), path };
}

function makeWindow(path: string, rect: Rect, z: number): DeskWindow {
  const tab = makeTab(path);
  return { id: uid('win_'), tabs: [tab], active: tab.id, rect, z };
}

function overlaps(a: Rect, b: Rect) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

/** True when the windows do not overlap, e.g. one full window, a top/bottom
 *  split or a single window parked in one half. The mobile layout places these
 *  where their rects say instead of scrolling them as a stack. */
function tilesViewport(rects: Rect[]): boolean {
  if (rects.length === 0) return false;
  const eps = 0.5;
  for (let i = 0; i < rects.length; i += 1) {
    const a = rects[i];
    if (a.x < -eps || a.y < -eps || a.x + a.w > 100 + eps || a.y + a.h > 100 + eps) {
      return false;
    }
    for (let j = i + 1; j < rects.length; j += 1) {
      const b = rects[j];
      const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (overlapX > eps && overlapY > eps) return false;
    }
  }
  return true;
}

/** Which of the three mobile placements a window rect matches, if any. */
function rectZone(rect: Rect): 'top' | 'bottom' | 'full' | null {
  const same = (a: Rect, b: Rect) =>
    Math.abs(a.x - b.x) < 0.5 &&
    Math.abs(a.y - b.y) < 0.5 &&
    Math.abs(a.w - b.w) < 0.5 &&
    Math.abs(a.h - b.h) < 0.5;
  if (same(rect, FULL)) return 'full';
  if (same(rect, ZONES.top)) return 'top';
  if (same(rect, ZONES.bottom)) return 'bottom';
  return null;
}

function initialWindows(params: URLSearchParams): DeskWindow[] {
  const raw = Number(params.get('layout'));
  const layout: DeskLayout = raw === 2 || raw === 3 || raw === 4 ? raw : 1;
  return LAYOUT_RECTS[layout].map((rect, index) =>
    makeWindow(params.get(`p${index}`) || CORE[index]?.path || '/', rect, index + 1),
  );
}

/* The desk remembers its windows and tabs across sessions. A plain start
   (one full Files pane, as the shell redirects `/` to) restores the saved
   desk; an explicit layout URL (shortcut, deep link) opens what it names. */
const DESK_STATE_KEY = 'yuga:desk:state:v1';

function isDefaultDeskQuery(params: URLSearchParams) {
  const raw = params.get('layout');
  if (raw && raw !== '1') return false;
  if ((params.get('p0') || '/') !== '/') return false;
  return !params.get('p1') && !params.get('p2') && !params.get('p3');
}

function loadSavedWindows(): DeskWindow[] | null {
  try {
    const raw = localStorage.getItem(DESK_STATE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as { windows?: unknown };
    if (!Array.isArray(data.windows)) return null;
    const isNum = (value: unknown): value is number =>
      typeof value === 'number' && Number.isFinite(value);
    const ids = new Set<string>();
    const windows: DeskWindow[] = [];
    for (const item of data.windows as Record<string, unknown>[]) {
      if (!item || typeof item.id !== 'string' || ids.has(item.id)) continue;
      if (!Array.isArray(item.tabs)) continue;
      const r = item.rect as Record<string, unknown> | undefined;
      if (!r || !isNum(r.x) || !isNum(r.y) || !isNum(r.w) || !isNum(r.h)) continue;
      if (r.w <= 0 || r.h <= 0) continue;
      const tabs: Tab[] = [];
      const tabIds = new Set<string>();
      for (const entry of item.tabs as Record<string, unknown>[]) {
        if (!entry || typeof entry.id !== 'string' || tabIds.has(entry.id)) continue;
        if (typeof entry.path !== 'string' || !entry.path.startsWith('/')) continue;
        tabIds.add(entry.id);
        const tab: Tab = { id: entry.id, path: entry.path };
        if (typeof entry.displayPath === 'string' && entry.displayPath.startsWith('/')) {
          tab.displayPath = entry.displayPath;
        }
        if (typeof entry.title === 'string') tab.title = entry.title;
        tabs.push(tab);
      }
      if (tabs.length === 0) continue;
      ids.add(item.id);
      windows.push({
        id: item.id,
        tabs,
        active: tabs.some((tab) => tab.id === item.active)
          ? (item.active as string)
          : tabs[0].id,
        rect: { x: r.x, y: r.y, w: r.w, h: r.h },
        z: isNum(item.z) ? item.z : windows.length + 1,
      });
    }
    return windows.length > 0 ? windows : null;
  } catch {
    return null;
  }
}

function initialDeskWindows(params: URLSearchParams): DeskWindow[] {
  if (isDefaultDeskQuery(params)) {
    const saved = loadSavedWindows();
    if (saved) return saved;
  }
  return initialWindows(params);
}

function saveDeskWindows(windows: DeskWindow[]) {
  try {
    const data = {
      windows: windows.map((win) => ({
        id: win.id,
        active: win.active,
        rect: win.rect,
        z: win.z,
        tabs: win.tabs.map((tab) => ({
          id: tab.id,
          path: tab.path,
          displayPath: tab.displayPath,
          title: tab.title,
        })),
      })),
    };
    localStorage.setItem(DESK_STATE_KEY, JSON.stringify(data));
  } catch {
    /* storage blocked or full: the desk still works for this session */
  }
}

export function DeskPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const { shortcuts } = useSettings();
  const [params] = useSearchParams();
  const [windows, setWindows] = useState<DeskWindow[]>(() => initialDeskWindows(params));
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [pins, setPins] = useState<string[]>([]);
  const [drag, setDrag] = useState<{ windowId: string; tabId: string } | null>(null);
  const [snapHover, setSnapHover] = useState<SnapZone | null>(null);
  const [dropWindowId, setDropWindowId] = useState<string | null>(null);
  const [fileDragSource, setFileDragSource] = useState<{
    windowId: string;
    tabId: string;
  } | null>(null);
  const frameRefs = useRef(new Map<string, HTMLIFrameElement>());
  const fileTabTimer = useRef<number | null>(null);
  const fileTabTarget = useRef<string | null>(null);
  const [bookmarkMenu, setBookmarkMenu] = useState<{
    x: number;
    y: number;
    windowId: string;
    file: WorkspaceFile;
  } | null>(null);
  const [tabMenu, setTabMenu] = useState<{
    x: number;
    y: number;
    windowId: string;
    tabId: string;
  } | null>(null);
  const [dockDialog, setDockDialog] = useState(false);
  /* Mobile: Chrome-style tab page. */
  const [tabPage, setTabPage] = useState<string | null>(null);
  const [move, setMove] = useState<{
    windowId: string;
    pointerId: number;
    startX: number;
    startY: number;
    rect: Rect;
    width: number;
    height: number;
  } | null>(null);
  const [resize, setResize] = useState<{
    windowId: string;
    pointerId: number;
    handle: ResizeHandle;
    startX: number;
    startY: number;
    rect: Rect;
    width: number;
    height: number;
  } | null>(null);
  const [splitDrag, setSplitDrag] = useState<SplitDrag | null>(null);
  const zRef = useRef(Math.max(10, ...windows.map((win) => win.z)));
  const queryKey = params.toString();
  const lastQuery = useRef(queryKey);
  /* Most-recently-used tabs across all windows, newest first. */
  const tabMru = useRef<{ windowId: string; tabId: string }[]>([]);
  const activeTabs = useRef(new Map<string, string>());

  const openInWindow = useCallback((windowId: string, path: string, title?: string) => {
    zRef.current += 1;
    const z = zRef.current;
    setWindows((current) =>
      current.map((win) => {
        if (win.id !== windowId) return win;
        const existing = win.tabs.find((tab) => (tab.displayPath ?? tab.path) === path);
        if (existing) return { ...win, active: existing.id, z };
        const tab: Tab = { ...makeTab(path), title };
        return { ...win, tabs: [...win.tabs, tab], active: tab.id, z };
      }),
    );
  }, []);

  const openPath = useCallback((path: string, title?: string, newTab = false) => {
    setWindows((current) => {
      /* A jump from a running window arrives as `?el=<id>`; it belongs to
         the tab that already shows this page, so reload that tab instead of
         opening a second copy of the same document. */
      const samePage = (tabPath: string, next: string) =>
        tabPath === next ||
        (next.includes('el=') && tabPath.split('?')[0] === next.split('?')[0]);
      if (!newTab) {
        for (const win of current) {
          const existing = win.tabs.find((tab) => samePage(tab.displayPath ?? tab.path, path));
          if (existing) {
            zRef.current += 1;
            const z = zRef.current;
            return current.map((item) =>
              item.id === win.id
                ? {
                    ...item,
                    active: existing.id,
                    z,
                    tabs: item.tabs.map((tab) =>
                      tab.id === existing.id && tab.path !== path
                        ? { ...tab, path, displayPath: path, title }
                        : tab,
                    ),
                  }
                : item,
            );
          }
        }
      }
      if (current.length === 0) {
        zRef.current += 1;
        const next = makeWindow(path, FULL, zRef.current);
        if (title) next.tabs[0].title = title;
        return [next];
      }
      const top = current.reduce((a, b) => (a.z > b.z ? a : b));
      const tab: Tab = { ...makeTab(path), title };
      return current.map((win) =>
        win.id === top.id
          ? { ...win, tabs: [...win.tabs, tab], active: tab.id }
          : win,
      );
    });
  }, []);

  const applyLayout = useCallback((layout: DeskLayout) => {
    const rects = LAYOUT_RECTS[layout];
    setWindows((current) => {
      let groups = [...current].sort((a, b) => a.z - b.z);
      if (groups.length === 0) {
        return rects.map((rect, index) => {
          zRef.current += 1;
          const path = CORE[index]?.path ?? '/';
          return makeWindow(path, rect, zRef.current);
        });
      }
      const usedPaths = new Set(
        groups.flatMap((win) => win.tabs.map((tab) => tab.displayPath ?? tab.path)),
      );
      while (groups.length < rects.length) {
        const index = groups.length;
        const path = CORE.find((item) => !usedPaths.has(item.path))?.path ?? '/';
        usedPaths.add(path);
        groups.push(makeWindow(path, rects[index], 0));
      }
      if (groups.length > rects.length) {
        const kept = groups.slice(0, rects.length - 1);
        const rest = groups.slice(rects.length - 1);
        const primary = rest[0];
        const tabs = rest.flatMap((win) => win.tabs);
        kept.push({ ...primary, tabs, active: primary.active });
        groups = kept;
      }
      return groups.map((win, index) => ({ ...win, rect: rects[index], z: index + 1 }));
    });
    setDrag(null);
    setSnapHover(null);
  }, []);

  useEffect(() => {
    const onOpenTab = (event: Event) => {
      const detail = (
        event as CustomEvent<{ path?: string; title?: string; newTab?: boolean }>
      ).detail;
      if (detail?.path) openPath(detail.path, detail.title, detail.newTab === true);
    };
    const onLayout = (event: Event) => {
      const detail = (event as CustomEvent<{ layout?: DeskLayout }>).detail;
      if (detail?.layout) applyLayout(detail.layout);
    };
    const onTabRoute = (
      event: MessageEvent<{
        type?: string;
        path?: string;
        title?: string;
        newTab?: boolean;
      }>,
    ) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === 'yuga:open-tab') {
        if (typeof event.data.path === 'string')
          openPath(event.data.path, event.data.title, event.data.newTab === true);
        return;
      }
      if (event.data?.type === 'yuga:files-changed') {
        void listFiles().then(setFiles);
        return;
      }
      if (event.data?.type === 'yuga:pins-changed') {
        void getPref<string[]>('yuga:pins', []).then(setPins);
        return;
      }
      if (event.data?.type !== 'yuga:tab-route' || typeof event.data.path !== 'string') return;
      const frame = [...document.querySelectorAll<HTMLIFrameElement>('.desk-frame')].find(
        (item) => item.contentWindow === event.source,
      );
      const windowId = frame?.closest<HTMLElement>('[data-window-id]')?.dataset.windowId;
      if (!windowId) return;
      const path = event.data.path;
      setWindows((current) =>
        current.map((win) =>
          win.id === windowId
            ? {
                ...win,
                tabs: win.tabs.map((tab) =>
                  tab.id === win.active ? { ...tab, displayPath: path, title: undefined } : tab,
                ),
              }
            : win,
        ),
      );
    };
    window.addEventListener('yuga:open-tab', onOpenTab);
    window.addEventListener('yuga:desk-layout', onLayout);
    window.addEventListener('message', onTabRoute);
    return () => {
      window.removeEventListener('yuga:open-tab', onOpenTab);
      window.removeEventListener('yuga:desk-layout', onLayout);
      window.removeEventListener('message', onTabRoute);
    };
  }, [openPath, applyLayout]);

  useEffect(() => {
    // The first render already restored the saved desk or the URL's windows.
    if (queryKey === lastQuery.current) return;
    lastQuery.current = queryKey;
    setWindows(initialWindows(params));
    setDrag(null);
    setSnapHover(null);
    // Only an explicit window URL (shortcut / deep link) resets the desk.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey]);

  /* Keep the open files and tabs for the next session. */
  useEffect(() => {
    saveDeskWindows(windows);
  }, [windows]);

  /* Esc closes the placement card, whether it came from a drag or the tab menu. */
  useEffect(() => {
    if (!drag) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setDrag(null);
      setSnapHover(null);
      setDropWindowId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drag]);

  useEffect(() => {
    if (!dockDialog) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDockDialog(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dockDialog]);

  /* Remember which tab was active before the current one, across windows. */
  useEffect(() => {
    for (const win of windows) {
      if (activeTabs.current.get(win.id) === win.active) continue;
      const next = tabMru.current.filter(
        (entry) => !(entry.windowId === win.id && entry.tabId === win.active),
      );
      next.unshift({ windowId: win.id, tabId: win.active });
      tabMru.current = next.slice(0, 60);
    }
    tabMru.current = tabMru.current.filter((entry) => {
      const win = windows.find((item) => item.id === entry.windowId);
      return Boolean(win?.tabs.some((tab) => tab.id === entry.tabId));
    });
    const alive = new Set(windows.map((win) => win.id));
    for (const id of activeTabs.current.keys()) {
      if (!alive.has(id)) activeTabs.current.delete(id);
    }
    for (const win of windows) activeTabs.current.set(win.id, win.active);
  }, [windows]);

  useEffect(() => {
    listFiles().then(setFiles);
    const onChange = () => listFiles().then(setFiles);
    window.addEventListener('yuga:files-changed', onChange);
    return () => window.removeEventListener('yuga:files-changed', onChange);
  }, []);

  useEffect(() => {
    const loadPins = () => getPref<string[]>('yuga:pins', []).then(setPins);
    void loadPins();
    window.addEventListener('yuga:pins-changed', loadPins);
    return () => window.removeEventListener('yuga:pins-changed', loadPins);
  }, []);

  /* Tell the shell which page the topmost window shows, so the dock can stay
     visible on the workspace pages (Files, Graph, Kalender, …). */
  useEffect(() => {
    const top = windows.reduce<DeskWindow | null>(
      (best, win) => (!best || win.z > best.z ? win : best),
      null,
    );
    const tab = top ? (top.tabs.find((item) => item.id === top.active) ?? top.tabs[0]) : null;
    const path = (tab?.displayPath ?? tab?.path ?? '/').split('?')[0];
    document.documentElement.dataset.deskPath = path;
    window.dispatchEvent(
      new CustomEvent('yuga:desk-active', { detail: { path } }),
    );
  }, [windows]);

  const fileForPath = (path: string) => {
    const clean = path.split('?')[0];
    return files.find((item) => clean.endsWith(item.id));
  };

  /** Icon of a core workspace page, for the otherwise icon-less tabs. */
  const coreIconFor = (path: string): LucideIcon | null => {
    const clean = path.split('?')[0];
    const core = CORE.find((item) => item.path === clean);
    if (core) return core.icon;
    const prefix = CORE.find(
      (item) => item.path !== '/' && clean.startsWith(item.path + '/'),
    );
    return prefix?.icon ?? null;
  };

  const labelFor = (path: string, stored?: string) => {
    const clean = path.split('?')[0];
    const file = fileForPath(path);
    if (file) return file.name;
    const core = CORE.find((item) => item.path === clean);
    if (core) return t(core.key);
    const corePrefix = CORE.find(
      (item) => item.path !== '/' && clean.startsWith(item.path + '/'),
    );
    if (corePrefix) return t(corePrefix.key);
    if (stored) return stored;
    return appById(clean.split('/')[1] ?? '')?.name ?? 'Datei';
  };

  const pinnedFiles = pins
    .map((id) => files.find((file) => file.id === id))
    .filter((file): file is WorkspaceFile => Boolean(file && filePath(file)));

  const savePins = (next: string[]) => {
    setPins(next);
    void syncPinnedEntry(next);
    void setPref('yuga:pins', next).then(() =>
      window.dispatchEvent(new CustomEvent('yuga:pins-changed')),
    );
  };

  const pinFile = (id: string) => {
    if (pins.includes(id)) return;
    savePins([...pins, id]);
  };

  const unpinFile = (id: string) => {
    savePins(pins.filter((pin) => pin !== id));
  };

  const focusWindow = (id: string) => {
    setWindows((current) => {
      const active = current.find((win) => win.id === id);
      if (!active) return current;
      /* Re-number instead of incrementing forever, so windows can never climb
         above the taskbar/dock or the splitter layer. */
      const next = [
        ...current.filter((win) => win.id !== id).sort((a, b) => a.z - b.z),
        active,
      ].map((win, index) => ({ ...win, z: 10 + index }));
      zRef.current = 9 + next.length;
      return next;
    });
  };

  const activateTab = useCallback((windowId: string, tabId: string) => {
    setWindows((current) =>
      current.map((win) =>
        win.id === windowId ? { ...win, active: tabId } : win,
      ),
    );
  }, []);

  const clearFileTabTimer = () => {
    if (fileTabTimer.current !== null) window.clearTimeout(fileTabTimer.current);
    fileTabTimer.current = null;
    fileTabTarget.current = null;
  };

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if ((event.data as { type?: string } | null)?.type !== 'yuga:file-drag-end') return;
      setFileDragSource(null);
      clearFileTabTimer();
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      clearFileTabTimer();
    };
  }, []);

  const startMove = (event: React.PointerEvent<HTMLElement>, win: DeskWindow) => {
    if (event.button !== 0) return;
    if (
      (event.target as HTMLElement).closest(
        '.desk-tab, .desk-tab-add, .desk-tab-adds, .desk-window-actions, .desk-tab-menu, .desk-mobile-bar',
      )
    ) {
      return;
    }
    const workspace = event.currentTarget.closest('.desk-workspace') as HTMLElement | null;
    if (!workspace) return;
    const box = workspace.getBoundingClientRect();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* synthetic pointers have no capture target */
    }
    setMove({
      windowId: win.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      rect: win.rect,
      width: box.width,
      height: box.height,
    });
    focusWindow(win.id);
  };

  const dragMove = (event: React.PointerEvent<HTMLElement>) => {
    if (!move || event.pointerId !== move.pointerId || move.width === 0 || move.height === 0) {
      return;
    }
    const dx = ((event.clientX - move.startX) / move.width) * 100;
    const dy = ((event.clientY - move.startY) / move.height) * 100;
    const x = Math.max(0, Math.min(100 - move.rect.w, move.rect.x + dx));
    const y = Math.max(0, Math.min(100 - move.rect.h, move.rect.y + dy));
    setWindows((current) =>
      current.map((win) =>
        win.id === move.windowId ? { ...win, rect: { ...win.rect, x, y } } : win,
      ),
    );
  };

  const endMove = (event?: React.PointerEvent<HTMLElement>) => {
    if (event && move && event.pointerId !== move.pointerId) return;
    setMove(null);
  };

  const startResize = (
    event: React.PointerEvent<HTMLElement>,
    win: DeskWindow,
    handle: ResizeHandle,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const workspace = event.currentTarget.closest('.desk-workspace') as HTMLElement | null;
    if (!workspace) return;
    const box = workspace.getBoundingClientRect();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* synthetic pointers have no capture target */
    }
    setResize({
      windowId: win.id,
      pointerId: event.pointerId,
      handle,
      startX: event.clientX,
      startY: event.clientY,
      rect: win.rect,
      width: box.width,
      height: box.height,
    });
    focusWindow(win.id);
  };

  useEffect(() => {
    if (!resize) return;
    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== resize.pointerId || resize.width === 0 || resize.height === 0) return;
      const dx = ((event.clientX - resize.startX) / resize.width) * 100;
      const dy = ((event.clientY - resize.startY) / resize.height) * 100;
      const minW = (220 / resize.width) * 100;
      const minH = (120 / resize.height) * 100;
      let { x, y, w, h } = resize.rect;
      const right = x + w;
      const bottom = y + h;

      if (resize.handle.includes('e')) {
        w = Math.max(minW, Math.min(100 - x, w + dx));
      }
      if (resize.handle.includes('s')) {
        h = Math.max(minH, Math.min(100 - y, h + dy));
      }
      if (resize.handle.includes('w')) {
        x = Math.min(Math.max(0, x + dx), right - minW);
        w = right - x;
      }
      if (resize.handle.includes('n')) {
        y = Math.min(Math.max(0, y + dy), bottom - minH);
        h = bottom - y;
      }

      setWindows((current) =>
        current.map((win) =>
          win.id === resize.windowId ? { ...win, rect: { x, y, w, h } } : win,
        ),
      );
    };
    const onEnd = (event: PointerEvent) => {
      if (event.pointerId === resize.pointerId) setResize(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };
  }, [resize]);

  useEffect(() => {
    if (!splitDrag) return;
    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== splitDrag.pointerId) return;
      if (splitDrag.width === 0 || splitDrag.height === 0) return;
      const delta =
        splitDrag.axis === 'x'
          ? ((event.clientX - splitDrag.startX) / splitDrag.width) * 100
          : ((event.clientY - splitDrag.startY) / splitDrag.height) * 100;
      const at = Math.min(splitDrag.max, Math.max(splitDrag.min, splitDrag.startAt + delta));
      setWindows((current) =>
        current.map((win) => {
          if (win.id === splitDrag.firstId) {
            return splitDrag.axis === 'x'
              ? { ...win, rect: { ...win.rect, w: at - splitDrag.first.x } }
              : { ...win, rect: { ...win.rect, h: at - splitDrag.first.y } };
          }
          if (win.id === splitDrag.secondId) {
            return splitDrag.axis === 'x'
              ? {
                  ...win,
                  rect: {
                    ...win.rect,
                    x: at,
                    w: splitDrag.second.x + splitDrag.second.w - at,
                  },
                }
              : {
                  ...win,
                  rect: {
                    ...win.rect,
                    y: at,
                    h: splitDrag.second.y + splitDrag.second.h - at,
                  },
                };
          }
          return win;
        }),
      );
    };
    const onEnd = (event: PointerEvent) => {
      if (event.pointerId === splitDrag.pointerId) setSplitDrag(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };
  }, [splitDrag]);

  const addTab = (windowId: string, path: string, title?: string) => {
    const tab: Tab = { ...makeTab(path), title };
    setWindows((current) =>
      current.map((win) =>
        win.id === windowId
          ? { ...win, tabs: [...win.tabs, tab], active: tab.id }
          : win,
      ),
    );
    focusWindow(windowId);
  };

  const closeTab = (windowId: string, tabId: string) => {
    const closed = windows.find((item) => item.id === windowId)?.tabs.find(
      (tab) => tab.id === tabId,
    );
    if (closed) {
      const path = closed.displayPath ?? closed.path;
      void rememberClosedTab(path, closed.title ?? labelFor(path));
    }
    setWindows((current) => {
      const win = current.find((item) => item.id === windowId);
      if (!win) return current;
      const index = win.tabs.findIndex((tab) => tab.id === tabId);
      const tabs = win.tabs.filter((tab) => tab.id !== tabId);
      if (tabs.length === 0) {
        const rest = current.filter((item) => item.id !== windowId);
        return rest.length ? rest : [makeWindow('/', FULL, ++zRef.current)];
      }
      const active =
        win.active === tabId ? tabs[Math.max(0, Math.min(index - 1, tabs.length - 1))].id : win.active;
      return current.map((item) => (item.id === windowId ? { ...item, tabs, active } : item));
    });
  };

  const closeOtherTabs = (windowId: string, tabId: string) => {
    const win = windows.find((item) => item.id === windowId);
    const keep = win?.tabs.find((tab) => tab.id === tabId);
    if (!win || !keep) return;
    for (const tab of win.tabs) {
      if (tab.id === tabId) continue;
      const path = tab.displayPath ?? tab.path;
      void rememberClosedTab(path, tab.title ?? labelFor(path));
    }
    setWindows((current) =>
      current.map((item) =>
        item.id === windowId ? { ...item, tabs: [keep], active: keep.id } : item,
      ),
    );
  };

  const closeTabsToRight = (windowId: string, tabId: string) => {
    const win = windows.find((item) => item.id === windowId);
    if (!win) return;
    const index = win.tabs.findIndex((tab) => tab.id === tabId);
    if (index < 0) return;
    const closing = win.tabs.slice(index + 1);
    for (const tab of closing) {
      const path = tab.displayPath ?? tab.path;
      void rememberClosedTab(path, tab.title ?? labelFor(path));
    }
    setWindows((current) =>
      current.map((item) => {
        if (item.id !== windowId) return item;
        const active = closing.some((tab) => tab.id === item.active) ? tabId : item.active;
        return { ...item, tabs: item.tabs.slice(0, index + 1), active };
      }),
    );
  };

  const closeWindow = (windowId: string) => {
    const closed = windows.find((item) => item.id === windowId);
    for (const tab of closed?.tabs ?? []) {
      const path = tab.displayPath ?? tab.path;
      void rememberClosedTab(path, tab.title ?? labelFor(path));
    }
    setWindows((current) => {
      const rest = current.filter((win) => win.id !== windowId);
      return rest.length ? rest : [makeWindow('/', FULL, ++zRef.current)];
    });
  };

  /** Jump back to the tab that was active before the current one. */
  const switchToLastTab = useCallback(() => {
    const z = ++zRef.current;
    setWindows((current) => {
      const target = tabMru.current.find((entry) => {
        const win = current.find((item) => item.id === entry.windowId);
        return Boolean(
          win && win.active !== entry.tabId && win.tabs.some((tab) => tab.id === entry.tabId),
        );
      });
      if (!target) return current;
      return current.map((win) =>
        win.id === target.windowId ? { ...win, active: target.tabId, z } : win,
      );
    });
  }, []);

  const reopenLastClosed = useCallback(async () => {
    const [entry] = await getClosedTabs();
    if (!entry) return;
    await forgetClosedTab(entry.path);
    openPath(entry.path, entry.title);
  }, [openPath]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (matchesShortcut(event, shortcuts.taskbar)) {
        event.preventDefault();
        setDockDialog((open) => !open);
        return;
      }
      if (matchesShortcut(event, shortcuts.tabReopen)) {
        event.preventDefault();
        void reopenLastClosed();
        return;
      }
      if (matchesShortcut(event, shortcuts.tabLast)) {
        event.preventDefault();
        switchToLastTab();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shortcuts.taskbar, shortcuts.tabLast, shortcuts.tabReopen, reopenLastClosed, switchToLastTab]);

  const placeTabAt = (windowId: string, tabId: string, zone: SnapZone) => {
    const z = ++zRef.current;
    const targetRect = zone === 'full' ? FULL : ZONES[zone];
    const complement = zone === 'full' ? FULL : COMPLEMENT[zone];
    setWindows((current) => {
      const source = current.find((win) => win.id === windowId);
      const tab = source?.tabs.find((item) => item.id === tabId);
      if (!source || !tab) return current;

      const remaining = source.tabs.filter((item) => item.id !== tabId);
      let next = current;
      if (remaining.length === 0) {
        next = current.filter((win) => win.id !== source.id);
      } else {
        const active =
          source.active === tab.id ? remaining[0].id : source.active;
        next = current.map((win) =>
          win.id === source.id
            ? {
                ...win,
                tabs: remaining,
                active,
                rect:
                  zone !== 'full' && overlaps(win.rect, targetRect)
                    ? complement
                    : win.rect,
              }
            : win,
        );
      }

      return [
        ...next,
        {
          id: uid('win_'),
          tabs: [tab],
          active: tab.id,
          rect: targetRect,
          z,
        },
      ];
    });
    setDrag(null);
    setSnapHover(null);
    setDropWindowId(null);
  };

  const placeTab = (zone: SnapZone) => {
    if (!drag) return;
    placeTabAt(drag.windowId, drag.tabId, zone);
  };

  /* Mobile tab page: put the active tab in the top half, the bottom half or
     fullscreen. A tab that leaves a window with other tabs goes into its own
     window; the rest of the window takes the other half. */
  const placeTabPage = (
    windowId: string,
    tabId: string,
    zone: 'top' | 'bottom' | 'full',
  ) => {
    const z = ++zRef.current;
    const sourceNow = windows.find((win) => win.id === windowId);
    const restNow = sourceNow?.tabs.filter((tab) => tab.id !== tabId).length ?? 0;
    const created = uid('win_');
    const splits = zone !== 'full' && restNow > 0;
    const placedId = splits ? created : windowId;
    setWindows((current) => {
      const source = current.find((win) => win.id === windowId);
      const tab = source?.tabs.find((item) => item.id === tabId);
      if (!source || !tab) return current;
      const target = zone === 'full' ? FULL : ZONES[zone];
      const complement = zone === 'full' ? null : COMPLEMENT[zone];
      const rest = source.tabs.filter((item) => item.id !== tabId);
      if (!splits) {
        return current.map((win) => {
          if (win.id === source.id) return { ...win, rect: target, z };
          if (complement && overlaps(win.rect, target)) return { ...win, rect: complement };
          return win;
        });
      }
      return [
        ...current.map((win) => {
          if (win.id === source.id) {
            return {
              ...win,
              tabs: rest,
              active: source.active === tabId ? rest[0].id : source.active,
              rect: complement ?? win.rect,
            };
          }
          if (complement && overlaps(win.rect, target)) return { ...win, rect: complement };
          return win;
        }),
        { id: created, tabs: [tab], active: tab.id, rect: target, z },
      ];
    });
    setTabPage(null);
    /* Stack mode: the placed window may sit further down the scroll. */
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        document
          .querySelector<HTMLElement>(`.desk-window[data-window-id="${placedId}"]`)
          ?.scrollIntoView({ block: 'nearest' });
      });
    });
  };

  const moveTabToWindow = (targetWindowId: string) => {
    if (!drag || drag.windowId === targetWindowId) {
      setDrag(null);
      setDropWindowId(null);
      return;
    }
    const z = ++zRef.current;
    setWindows((current) => {
      const source = current.find((win) => win.id === drag.windowId);
      const target = current.find((win) => win.id === targetWindowId);
      const tab = source?.tabs.find((item) => item.id === drag.tabId);
      if (!source || !target || !tab) return current;

      const index = source.tabs.findIndex((item) => item.id === tab.id);
      const remaining = source.tabs.filter((item) => item.id !== tab.id);
      const sourceActive =
        source.active === tab.id && remaining.length > 0
          ? remaining[Math.min(index, remaining.length - 1)].id
          : source.active;

      return current.flatMap((win) => {
        if (win.id === source.id) {
          return remaining.length === 0
            ? []
            : [{ ...win, tabs: remaining, active: sourceActive }];
        }
        if (win.id === target.id) {
          return [{ ...win, tabs: [...win.tabs, tab], active: tab.id, z }];
        }
        return [win];
      });
    });
    setDrag(null);
    setDropWindowId(null);
    setSnapHover(null);
  };

  /** Dropping a dragged tab on a sibling reorders the tab strip. */
  const reorderTab = (windowId: string, targetTabId: string) => {
    if (!drag || drag.windowId !== windowId || drag.tabId === targetTabId) return;
    setWindows((current) =>
      current.map((win) => {
        if (win.id !== windowId) return win;
        const from = win.tabs.findIndex((tab) => tab.id === drag.tabId);
        const to = win.tabs.findIndex((tab) => tab.id === targetTabId);
        if (from < 0 || to < 0 || from === to) return win;
        const tabs = [...win.tabs];
        const [moved] = tabs.splice(from, 1);
        tabs.splice(to, 0, moved);
        return { ...win, tabs };
      }),
    );
    setDrag(null);
    setSnapHover(null);
    setDropWindowId(null);
  };

  /* Two windows that share a full edge get one draggable divider. */
  const splitters = useMemo(() => {
    const result: DeskSplitter[] = [];
    const tolerance = 0.8;
    for (let index = 0; index < windows.length; index += 1) {
      for (let next = index + 1; next < windows.length; next += 1) {
        const a = windows[index];
        const b = windows[next];
        const overlapX = Math.min(a.rect.x + a.rect.w, b.rect.x + b.rect.w) - Math.max(a.rect.x, b.rect.x);
        const overlapY = Math.min(a.rect.y + a.rect.h, b.rect.y + b.rect.h) - Math.max(a.rect.y, b.rect.y);
        if (Math.abs(a.rect.x + a.rect.w - b.rect.x) <= tolerance && overlapY > 4) {
          result.push({
            id: `x:${a.id}:${b.id}`,
            axis: 'x',
            at: a.rect.x + a.rect.w,
            from: Math.max(a.rect.y, b.rect.y),
            to: Math.min(a.rect.y + a.rect.h, b.rect.y + b.rect.h),
            firstId: a.id,
            secondId: b.id,
          });
        } else if (Math.abs(b.rect.x + b.rect.w - a.rect.x) <= tolerance && overlapY > 4) {
          result.push({
            id: `x:${b.id}:${a.id}`,
            axis: 'x',
            at: b.rect.x + b.rect.w,
            from: Math.max(a.rect.y, b.rect.y),
            to: Math.min(a.rect.y + a.rect.h, b.rect.y + b.rect.h),
            firstId: b.id,
            secondId: a.id,
          });
        }
        if (Math.abs(a.rect.y + a.rect.h - b.rect.y) <= tolerance && overlapX > 4) {
          result.push({
            id: `y:${a.id}:${b.id}`,
            axis: 'y',
            at: a.rect.y + a.rect.h,
            from: Math.max(a.rect.x, b.rect.x),
            to: Math.min(a.rect.x + a.rect.w, b.rect.x + b.rect.w),
            firstId: a.id,
            secondId: b.id,
          });
        } else if (Math.abs(b.rect.y + b.rect.h - a.rect.y) <= tolerance && overlapX > 4) {
          result.push({
            id: `y:${b.id}:${a.id}`,
            axis: 'y',
            at: b.rect.y + b.rect.h,
            from: Math.max(a.rect.x, b.rect.x),
            to: Math.min(a.rect.x + a.rect.w, b.rect.x + b.rect.w),
            firstId: b.id,
            secondId: a.id,
          });
        }
      }
    }
    return result;
  }, [windows]);

  const startSplit = (
    event: React.PointerEvent<HTMLDivElement>,
    splitter: DeskSplitter,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const workspace = event.currentTarget.closest('.desk-workspace') as HTMLElement | null;
    if (!workspace) return;
    const first = windows.find((win) => win.id === splitter.firstId);
    const second = windows.find((win) => win.id === splitter.secondId);
    if (!first || !second) return;
    const box = workspace.getBoundingClientRect();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* synthetic pointers have no capture target */
    }
    const minW = (220 / Math.max(1, box.width)) * 100;
    const minH = (120 / Math.max(1, box.height)) * 100;
    setSplitDrag({
      pointerId: event.pointerId,
      axis: splitter.axis,
      startX: event.clientX,
      startY: event.clientY,
      width: box.width,
      height: box.height,
      startAt: splitter.at,
      min:
        splitter.axis === 'x'
          ? first.rect.x + minW
          : first.rect.y + minH,
      max:
        splitter.axis === 'x'
          ? second.rect.x + second.rect.w - minW
          : second.rect.y + second.rect.h - minH,
      firstId: first.id,
      secondId: second.id,
      first: { ...first.rect },
      second: { ...second.rect },
    });
  };

  const tiled = useMemo(() => tilesViewport(windows.map((win) => win.rect)), [windows]);

  const tabPageWindow = tabPage
    ? windows.find((win) => win.id === tabPage) ?? null
    : null;
  const tabPageClose = (windowId: string, tabId: string) => {
    const win = windows.find((item) => item.id === windowId);
    closeTab(windowId, tabId);
    /* When the page's own window disappears, keep the page on the next window. */
    if (win && win.tabs.length <= 1 && windowId === tabPage) {
      const next = [...windows].reverse().find((item) => item.id !== windowId);
      setTabPage(next ? next.id : null);
    }
  };
  const menuWindow = tabMenu
    ? windows.find((win) => win.id === tabMenu.windowId) ?? null
    : null;
  const menuTab = menuWindow?.tabs.find((tab) => tab.id === tabMenu?.tabId) ?? null;
  const menuTabFile = menuTab ? fileForPath(menuTab.path) : null;
  const menuTabIndex = menuWindow && menuTab ? menuWindow.tabs.indexOf(menuTab) : -1;

  return (
    <main className="desk">
      <div className={`desk-workspace ${tiled ? 'desk-workspace-tiled' : ''}`}>
        {windows.map((win) => {
          const activeTab = win.tabs.find((tab) => tab.id === win.active) ?? win.tabs[0];
          if (!activeTab) return null;
          const isFull =
            win.rect.x === 0 && win.rect.y === 0 && win.rect.w === 100 && win.rect.h === 100;
          const canDrop = drag !== null && drag.windowId !== win.id;
          return (
            <section
              className={`desk-window ${isFull ? 'desk-window-full' : ''} ${
                dropWindowId === win.id && canDrop ? 'desk-window-drop' : ''
              }`}
              key={win.id}
              data-window-id={win.id}
              style={
                {
                  left: `${win.rect.x}%`,
                  top: `${win.rect.y}%`,
                  width: `${win.rect.w}%`,
                  height: `${win.rect.h}%`,
                  zIndex: win.z,
                  '--win-x': `${win.rect.x}%`,
                  '--win-y': `${win.rect.y}%`,
                  '--win-w': `${win.rect.w}%`,
                  '--win-h': `${win.rect.h}%`,
                } as CSSProperties
              }
              onPointerDown={() => focusWindow(win.id)}
              onDragOver={(event) => {
                if (!drag || drag.windowId === win.id) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                if (dropWindowId !== win.id) setDropWindowId(win.id);
              }}
              onDragLeave={(event) => {
                if (event.currentTarget.contains(event.relatedTarget as Node)) return;
                if (dropWindowId === win.id) setDropWindowId(null);
              }}
              onDrop={(event) => {
                event.preventDefault();
                event.stopPropagation();
                moveTabToWindow(win.id);
              }}
            >
              <header
                className="desk-window-bar"
                onPointerDown={(event) => startMove(event, win)}
                onPointerMove={dragMove}
                onPointerUp={endMove}
                onPointerCancel={endMove}
              >
                <div className="desk-tabs">
                  {win.tabs.map((tab) => {
                    const tabFile = fileForPath(tab.displayPath ?? tab.path);
                    const CoreIcon = tabFile
                      ? null
                      : coreIconFor(tab.displayPath ?? tab.path);
                    return (
                    <button
                      key={tab.id}
                      className={`desk-tab ${tab.id === win.active ? 'active' : ''}`}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/plain', tab.id);
                        setDrag({ windowId: win.id, tabId: tab.id });
                        setDropWindowId(null);
                      }}
                      onDragEnd={() => {
                        setDrag(null);
                        setSnapHover(null);
                        setDropWindowId(null);
                        setFileDragSource(null);
                        clearFileTabTimer();
                      }}
                      onDragLeave={(event) => {
                        if (fileTabTarget.current !== tab.id) return;
                        if (event.currentTarget.contains(event.relatedTarget as Node)) return;
                        clearFileTabTimer();
                      }}
                      onDragOver={(event) => {
                        if (isFileDrag(event.dataTransfer)) {
                          event.preventDefault();
                          event.stopPropagation();
                          event.dataTransfer.dropEffect = 'move';
                          setFileDragSource(
                            (current) => current ?? { windowId: win.id, tabId: win.active },
                          );
                          if (tab.id === win.active) {
                            if (fileTabTarget.current === tab.id) clearFileTabTimer();
                            return;
                          }
                          if (fileTabTarget.current === tab.id) return;
                          clearFileTabTimer();
                          fileTabTarget.current = tab.id;
                          fileTabTimer.current = window.setTimeout(() => {
                            fileTabTimer.current = null;
                            fileTabTarget.current = null;
                            activateTab(win.id, tab.id);
                          }, 420);
                          return;
                        }
                        if (!drag) return;
                        event.preventDefault();
                        event.stopPropagation();
                        event.dataTransfer.dropEffect = 'move';
                      }}
                      onDrop={(event) => {
                        if (isFileDrag(event.dataTransfer)) {
                          event.preventDefault();
                          event.stopPropagation();
                          const ids = draggedFileIds(event.dataTransfer);
                          clearFileTabTimer();
                          setFileDragSource(null);
                          focusWindow(win.id);
                          activateTab(win.id, tab.id);
                          if (ids.length) {
                            frameRefs.current
                              .get(tab.id)
                              ?.contentWindow?.postMessage(
                                { type: 'yuga:files-drop', ids },
                                window.location.origin,
                              );
                          }
                          return;
                        }
                        if (!drag) return;
                        event.preventDefault();
                        event.stopPropagation();
                        if (drag.windowId === win.id) reorderTab(win.id, tab.id);
                        else moveTabToWindow(win.id);
                      }}
                      onClick={() => {
                        focusWindow(win.id);
                        activateTab(win.id, tab.id);
                      }}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        setTabMenu({
                          x: event.clientX,
                          y: event.clientY,
                          windowId: win.id,
                          tabId: tab.id,
                        });
                      }}
                    >
                      {tabFile ? (
                        <span className="desk-tab-icon">
                          <FileGlyph file={tabFile} size={12} />
                        </span>
                      ) : CoreIcon ? (
                        <span className="desk-tab-icon desk-tab-icon-core">
                          <CoreIcon size={12} />
                        </span>
                      ) : null}
                      <span className="desk-tab-label">
                        {labelFor(tab.displayPath ?? tab.path, tab.title)}
                      </span>
                      <span
                        className="desk-tab-close"
                        role="button"
                        tabIndex={-1}
                        title={tr('Tab schließen')}
                        draggable={false}
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={(event) => {
                          event.stopPropagation();
                          closeTab(win.id, tab.id);
                        }}
                      >
                        <X />
                      </span>
                    </button>
                    );
                  })}
                  <div className="desk-tab-adds">
                    <button
                      className="desk-tab-add"
                      title="New tab · Files"
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation();
                        addTab(win.id, '/', 'Files');
                      }}
                    >
                      <Plus />
                    </button>
                    <button
                      className="desk-tab-add desk-tab-taskbar"
                      title={t('dock.title')}
                      aria-label={t('dock.open')}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation();
                        setDockDialog(true);
                      }}
                    >
                      <ChevronDown />
                    </button>
                  </div>
                </div>
                <div className="desk-window-actions">
                  <button
                    className="iconbtn"
                    title={tr('Fenster füllen')}
                    onClick={() => {
                      setWindows((current) =>
                        current.map((item) =>
                          item.id === win.id ? { ...item, rect: FULL } : item,
                        ),
                      );
                    }}
                  >
                    <Maximize2 />
                  </button>
                  <button className="iconbtn" title={tr('Fenster schließen')} onClick={() => closeWindow(win.id)}>
                    <X />
                  </button>
                </div>

                {/* Phones and tablets: the top bar shows the tab count and
                    the window actions directly, without a window menu. */}
                <div className="desk-mobile-bar">
                  <div className="desk-mobile-tabs">
                    <button
                      className="desk-mobile-tabbtn"
                      title={`${tr('Tabs')} (${win.tabs.length})`}
                      aria-label={tr('Tabs anzeigen')}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation();
                        focusWindow(win.id);
                        setTabPage(win.id);
                      }}
                    >
                      {win.tabs.length}
                    </button>
                    <button
                      className="desk-mobile-action"
                      title={tr('Neuer Tab')}
                      aria-label={tr('Neuer Tab')}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation();
                        addTab(win.id, '/', 'Files');
                      }}
                    >
                      <Plus />
                    </button>
                  </div>
                  <div className="desk-mobile-actions">
                    <button
                      className="desk-mobile-action"
                      title={t('dock.menu')}
                      aria-label={t('dock.open')}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation();
                        setDockDialog(true);
                      }}
                    >
                      <ChevronDown />
                    </button>
                    <button
                      className="desk-mobile-action"
                      title={tr('Fenster füllen')}
                      aria-label={tr('Fenster füllen')}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation();
                        setWindows((current) =>
                          current.map((item) =>
                            item.id === win.id ? { ...item, rect: FULL } : item,
                          ),
                        );
                      }}
                    >
                      <Maximize2 />
                    </button>
                    <button
                      className="desk-mobile-action"
                      title={tr('Fenster schließen')}
                      aria-label={tr('Fenster schließen')}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation();
                        closeWindow(win.id);
                      }}
                    >
                      <X />
                    </button>
                  </div>
                </div>
              </header>

              {pinnedFiles.length > 0 && (
                <div className="desk-bookmarks" aria-label={tr('Angepinnt')}>
                  {pinnedFiles.map((file) => {
                    const path = filePath(file);
                    if (!path) return null;
                    return (
                      <button
                        key={file.id}
                        className="desk-bookmark"
                        title={file.name}
                        onClick={() => openInWindow(win.id, path, file.name)}
                        onContextMenu={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          setBookmarkMenu({
                            x: event.clientX,
                            y: event.clientY,
                            windowId: win.id,
                            file,
                          });
                        }}
                      >
                        <FileGlyph file={file} size={11} />
                        <span>{file.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {drag && (
                <div
                  className="desk-drop-shield"
                  aria-hidden
                  onDragOver={(event) => {
                    if (drag.windowId === win.id) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    setDropWindowId(win.id);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    moveTabToWindow(win.id);
                  }}
                />
              )}

              {/* Every tab keeps its frame alive: switching tabs shows the same
                  document instead of reloading it, so state and scroll stay. */}
              <div className="desk-frames">
                {win.tabs.map((tab) => (
                  <iframe
                    key={tab.id}
                    ref={(node) => {
                      if (node) frameRefs.current.set(tab.id, node);
                      else frameRefs.current.delete(tab.id);
                    }}
                    className={`desk-frame ${tab.id === win.active ? 'is-active' : ''} ${
                      fileDragSource?.windowId === win.id &&
                      fileDragSource.tabId === tab.id
                        ? 'is-file-drag-source'
                        : ''
                    }`}
                    src={withEmbed(tab.path)}
                    title={labelFor(tab.displayPath ?? tab.path, tab.title)}
                    /* Fullscreen for scenes, clipboard for the code editor. */
                    allow="fullscreen; clipboard-read; clipboard-write"
                    allowFullScreen
                    tabIndex={tab.id === win.active ? 0 : -1}
                    aria-hidden={tab.id === win.active ? undefined : true}
                  />
                ))}
              </div>

              {RESIZE_HANDLES.map((handle) => (
                <span
                  key={handle}
                  className={`desk-resize-handle desk-resize-${handle}`}
                  data-resize={handle}
                  aria-hidden
                  onPointerDown={(event) => startResize(event, win, handle)}
                />
              ))}
            </section>
          );
        })}

        {splitters.map((splitter) => (
          <div
            key={splitter.id}
            className={`desk-splitter desk-splitter-${splitter.axis}`}
            role="separator"
            aria-orientation={splitter.axis === 'x' ? 'vertical' : 'horizontal'}
            aria-label={tr('Fenster teilen')}
            style={
              splitter.axis === 'x'
                ? {
                    left: `${splitter.at}%`,
                    top: `${splitter.from}%`,
                    height: `${splitter.to - splitter.from}%`,
                  }
                : {
                    top: `${splitter.at}%`,
                    left: `${splitter.from}%`,
                    width: `${splitter.to - splitter.from}%`,
                  }
            }
            onPointerDown={(event) => startSplit(event, splitter)}
          />
        ))}

        {drag && (
          <div
            className="desk-snap"
            onClick={(event) => {
              if (event.target !== event.currentTarget) return;
              setDrag(null);
              setSnapHover(null);
              setDropWindowId(null);
            }}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
            }}
            onDrop={(event) => event.preventDefault()}
          >
            {snapHover && (
              <div
                className="desk-snap-preview"
                style={{
                  left: `calc(${snapHover === 'full' ? 0 : ZONES[snapHover].x}% + 4px)`,
                  top: `calc(${snapHover === 'full' ? 0 : ZONES[snapHover].y}% + 4px)`,
                  width: `calc(${snapHover === 'full' ? 100 : ZONES[snapHover].w}% - 8px)`,
                  height: `calc(${snapHover === 'full' ? 100 : ZONES[snapHover].h}% - 8px)`,
                }}
              />
            )}
            <div className="desk-snap-card">
              <div className="desk-snap-title">
                <span className="eyebrow">{tr('Fenster platzieren')}</span>
                <p>{tr('Wähle, wo das neue Fenster liegen soll.')}</p>
              </div>
              <div className="desk-snap-quick">
                <SnapChoice
                  zone="full"
                  label="Ganz"
                  active={snapHover === 'full'}
                  onHover={setSnapHover}
                  onDrop={placeTab}
                  icon={<Square />}
                />
                <SnapChoice
                  zone="left"
                  label="Links"
                  className="desk-snap-desktop"
                  active={snapHover === 'left'}
                  onHover={setSnapHover}
                  onDrop={placeTab}
                  icon={<PanelLeft />}
                />
                <SnapChoice
                  zone="right"
                  label="Rechts"
                  className="desk-snap-desktop"
                  active={snapHover === 'right'}
                  onHover={setSnapHover}
                  onDrop={placeTab}
                  icon={<PanelRight />}
                />
                <SnapChoice
                  zone="top"
                  label="Oben"
                  className="desk-snap-mobile"
                  active={snapHover === 'top'}
                  onHover={setSnapHover}
                  onDrop={placeTab}
                  icon={<PanelTop />}
                />
                <SnapChoice
                  zone="bottom"
                  label="Unten"
                  className="desk-snap-mobile"
                  active={snapHover === 'bottom'}
                  onHover={setSnapHover}
                  onDrop={placeTab}
                  icon={<PanelBottom />}
                />
              </div>
              <div className="desk-snap-grid desk-snap-desktop">
                {(
                  [
                    ['tl', 'Links oben'],
                    ['tr', 'Rechts oben'],
                    ['bl', 'Links unten'],
                    ['br', 'Rechts unten'],
                  ] as [Exclude<SnapZone, 'full' | 'left' | 'right' | 'top' | 'bottom'>, string][]
                ).map(([zone, label]) => (
                  <SnapChoice
                    key={zone}
                    zone={zone}
                    label={label}
                    active={snapHover === zone}
                    onHover={setSnapHover}
                    onDrop={placeTab}
                    icon={<GridCell />}
                  />
                ))}
              </div>
              <p className="desk-snap-hint mono">{tr('Esc oder außerhalb loslassen bricht ab')}</p>
            </div>
          </div>
        )}
      </div>
      {tabPageWindow &&
        (() => {
          const activeTab =
            tabPageWindow.tabs.find((tab) => tab.id === tabPageWindow.active) ??
            tabPageWindow.tabs[0];
          const placeMode = rectZone(tabPageWindow.rect);
          return (
            <div className="desk-tabpage" role="dialog" aria-modal="true" aria-label={tr('Tabs')}>
              <div className="desk-tabpage-head">
                <span className="desk-tabpage-title">{tr('Tabs')}</span>
                <button
                  className="iconbtn"
                  title={tr('Schließen')}
                  aria-label={tr('Schließen')}
                  onClick={() => setTabPage(null)}
                >
                  <X size={16} />
                </button>
              </div>
              <div className="desk-tabpage-groups">
                {[...windows].reverse().map((win, index) => {
                  const current = win.id === tabPageWindow.id;
                  return (
                    <div
                      key={win.id}
                      className={`desk-tabpage-group ${current ? 'current' : ''}`}
                      data-window-group={win.id}
                    >
                      <div className="desk-tabpage-group-head">
                        <span className="eyebrow">
                          {tr('Fenster')} {index + 1}
                        </span>
                        {current && (
                          <span className="desk-tabpage-group-mark">{tr('Aktiv')}</span>
                        )}
                      </div>
                      <div className="desk-tabpage-group-tabs">
                        {win.tabs.map((tab) => {
                          const path = tab.displayPath ?? tab.path;
                          const tabFile = fileForPath(path);
                          const CoreIcon = tabFile ? null : coreIconFor(path);
                          return (
                            <div
                              key={tab.id}
                              className={`desk-tabpage-card ${
                                tab.id === win.active ? 'active' : ''
                              }`}
                            >
                              <button
                                className="desk-tabpage-open"
                                onClick={() => {
                                  focusWindow(win.id);
                                  activateTab(win.id, tab.id);
                                  setTabPage(null);
                                }}
                              >
                                <span className="desk-tabpage-icon">
                                  {tabFile ? (
                                    <FileGlyph file={tabFile} size={15} />
                                  ) : CoreIcon ? (
                                    <CoreIcon size={15} />
                                  ) : null}
                                </span>
                                <span className="desk-tabpage-label">
                                  {labelFor(path, tab.title)}
                                </span>
                              </button>
                              <button
                                className="desk-tabpage-close"
                                title={tr('Tab schließen')}
                                aria-label={tr('Tab schließen')}
                                onClick={() => tabPageClose(win.id, tab.id)}
                              >
                                <X size={13} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
              {pinnedFiles.length > 0 && (
                <div className="desk-tabpage-pins" role="group" aria-label={tr('Angepinnt')}>
                  <span className="eyebrow">{tr('Angepinnt')}</span>
                  <div className="desk-tabpage-pins-grid">
                    {pinnedFiles.map((file) => {
                      const path = filePath(file);
                      if (!path) return null;
                      return (
                        <div key={file.id} className="desk-tabpage-card">
                          <button
                            className="desk-tabpage-open"
                            onClick={() => {
                              focusWindow(tabPageWindow.id);
                              openInWindow(tabPageWindow.id, path, file.name);
                              setTabPage(null);
                            }}
                          >
                            <span className="desk-tabpage-icon">
                              <FileGlyph file={file} size={15} />
                            </span>
                            <span className="desk-tabpage-label">{file.name}</span>
                          </button>
                          <button
                            className="desk-tabpage-close"
                            title={tr('Anheftung lösen')}
                            aria-label={tr('Anheftung lösen')}
                            onClick={() => unpinFile(file.id)}
                          >
                            <PinOff size={13} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="desk-tabpage-place" role="group" aria-label={tr('Platzierung')}>
                <div className="desk-tabpage-place-head">
                  <span className="eyebrow">{tr('Platzierung')}</span>
                  <span className="desk-tabpage-place-name">
                    {labelFor(activeTab.displayPath ?? activeTab.path, activeTab.title)}
                  </span>
                </div>
                <div className="desk-tabpage-place-opts">
                  <button
                    className={`desk-tabpage-place-btn ${placeMode === 'top' ? 'active' : ''}`}
                    aria-pressed={placeMode === 'top'}
                    onClick={() => placeTabPage(tabPageWindow.id, activeTab.id, 'top')}
                  >
                    <PanelTop />
                    <span>{tr('Oben')}</span>
                  </button>
                  <button
                    className={`desk-tabpage-place-btn ${placeMode === 'bottom' ? 'active' : ''}`}
                    aria-pressed={placeMode === 'bottom'}
                    onClick={() => placeTabPage(tabPageWindow.id, activeTab.id, 'bottom')}
                  >
                    <PanelBottom />
                    <span>{tr('Unten')}</span>
                  </button>
                  <button
                    className={`desk-tabpage-place-btn ${placeMode === 'full' ? 'active' : ''}`}
                    aria-pressed={placeMode === 'full'}
                    onClick={() => placeTabPage(tabPageWindow.id, activeTab.id, 'full')}
                  >
                    <Square />
                    <span>{tr('Vollbild')}</span>
                  </button>
                </div>
              </div>
              <div className="desk-tabpage-foot">
                <button
                  className="btn primary"
                  onClick={() => {
                    addTab(tabPageWindow.id, '/', 'Files');
                    setTabPage(null);
                  }}
                >
                  <Plus size={14} /> {tr('Neuer Tab')}
                </button>
              </div>
            </div>
          );
        })()}
      {bookmarkMenu && (
        <ContextMenu
          x={bookmarkMenu.x}
          y={bookmarkMenu.y}
          onClose={() => setBookmarkMenu(null)}
          items={[
            {
              id: 'open',
              label: tr('Öffnen'),
              icon: <ExternalLink size={12} />,
              onSelect: () => {
                const path = filePath(bookmarkMenu.file);
                if (path) openInWindow(bookmarkMenu.windowId, path, bookmarkMenu.file.name);
              },
            },
            {
              id: 'unpin',
              label: tr('Anheftung lösen'),
              icon: <PinOff size={12} />,
              onSelect: () => unpinFile(bookmarkMenu.file.id),
            },
          ]}
        />
      )}
      {tabMenu && menuWindow && menuTab && (
        <ContextMenu
          x={tabMenu.x}
          y={tabMenu.y}
          onClose={() => setTabMenu(null)}
          items={[
            ...(menuTabFile
              ? [
                  {
                    id: 'pin',
                    label: pins.includes(menuTabFile.id)
                      ? tr('Anheftung lösen')
                      : tr('Anheften'),
                    icon: pins.includes(menuTabFile.id) ? (
                      <PinOff size={12} />
                    ) : (
                      <Pin size={12} />
                    ),
                    onSelect: () =>
                      pins.includes(menuTabFile.id)
                        ? unpinFile(menuTabFile.id)
                        : pinFile(menuTabFile.id),
                  },
                ]
              : []),
            {
              id: 'place-full',
              label: tr('Ganzes Fenster'),
              icon: <Square size={12} />,
              onSelect: () => placeTabAt(menuWindow.id, menuTab.id, 'full'),
            },
            {
              id: 'place-left',
              label: tr('Linke Hälfte'),
              icon: <PanelLeft size={12} />,
              onSelect: () => placeTabAt(menuWindow.id, menuTab.id, 'left'),
            },
            {
              id: 'place-right',
              label: tr('Rechte Hälfte'),
              icon: <PanelRight size={12} />,
              onSelect: () => placeTabAt(menuWindow.id, menuTab.id, 'right'),
            },
            {
              id: 'place-tl',
              label: tr('Links oben'),
              icon: <PanelLeft size={12} />,
              onSelect: () => placeTabAt(menuWindow.id, menuTab.id, 'tl'),
            },
            {
              id: 'place-tr',
              label: tr('Rechts oben'),
              icon: <PanelRight size={12} />,
              onSelect: () => placeTabAt(menuWindow.id, menuTab.id, 'tr'),
            },
            {
              id: 'place-bl',
              label: tr('Links unten'),
              icon: <PanelLeft size={12} />,
              onSelect: () => placeTabAt(menuWindow.id, menuTab.id, 'bl'),
            },
            {
              id: 'place-br',
              label: tr('Rechts unten'),
              icon: <PanelRight size={12} />,
              onSelect: () => placeTabAt(menuWindow.id, menuTab.id, 'br'),
            },
            {
              id: 'duplicate',
              label: tr('Tab duplizieren'),
              icon: <Copy size={12} />,
              onSelect: () =>
                addTab(
                  menuWindow.id,
                  menuTab.displayPath ?? menuTab.path,
                  menuTab.title,
                ),
            },
            {
              id: 'close',
              label: tr('Tab schließen'),
              icon: <X size={12} />,
              danger: true,
              onSelect: () => closeTab(menuWindow.id, menuTab.id),
            },
            {
              id: 'close-others',
              label: tr('Andere Tabs schließen'),
              icon: <X size={12} />,
              disabled: menuWindow.tabs.length < 2,
              onSelect: () => closeOtherTabs(menuWindow.id, menuTab.id),
            },
            {
              id: 'close-right',
              label: tr('Tabs rechts schließen'),
              icon: <PanelRight size={12} />,
              disabled: menuTabIndex >= menuWindow.tabs.length - 1,
              onSelect: () => closeTabsToRight(menuWindow.id, menuTab.id),
            },
          ]}
        />
      )}
      {dockDialog && (
        <div
          className="scrim mobile-dock-scrim"
          onPointerDown={() => setDockDialog(false)}
        >
          <div
            className="modal mobile-dock-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={t('dock.menu')}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className="modal-head">
              <div className="modal-title">{t('dock.menu')}</div>
              <button
                className="iconbtn"
                title={tr('Schließen')}
                aria-label={tr('Schließen')}
                onClick={() => setDockDialog(false)}
              >
                <X size={15} />
              </button>
            </div>
            <div className="mobile-dock-grid">
              {DOCK_ITEMS.map((item) => {
                const Icon = item.icon;
                const label = t(DOCK_LABEL_KEYS[item.id]);
                return (
                  <button
                    key={item.id}
                    className="mobile-dock-item"
                    onClick={() => {
                      setDockDialog(false);
                      openPath(item.path, label, true);
                    }}
                  >
                    <Icon />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function SnapChoice({
  zone,
  label,
  active,
  onHover,
  onDrop,
  icon,
  className,
}: {
  zone: SnapZone;
  label: string;
  active: boolean;
  onHover: (zone: SnapZone) => void;
  onDrop: (zone: SnapZone) => void;
  icon: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      className={`desk-snap-choice ${active ? 'active' : ''} ${className ?? ''}`}
      data-snap={zone}
      onDragEnter={(event) => {
        event.preventDefault();
        onHover(zone);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        onHover(zone);
      }}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onDrop(zone);
      }}
      onClick={() => onDrop(zone)}
    >
      <span className="desk-snap-icon">{icon}</span>
      <span>{tr(label)}</span>
    </button>
  );
}

function GridCell() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="3.5" y="3.5" width="7" height="7" rx="1" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1" />
    </svg>
  );
}
