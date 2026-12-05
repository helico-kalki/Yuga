import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ExternalLink,
  Maximize2,
  PanelLeft,
  PanelRight,
  Plus,
  RefreshCw,
  Square,
  X,
} from 'lucide-react';
import { appById } from '../lib/apps';
import { listFiles, type WorkspaceFile } from '../lib/storage';
import { uid } from '../lib/utils';
import type { DeskLayout } from '../lib/desk';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type SnapZone = 'full' | 'left' | 'right' | 'tl' | 'tr' | 'bl' | 'br';

interface Tab {
  id: string;
  path: string;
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
  tl: { x: 0, y: 0, w: 50, h: 50 },
  tr: { x: 50, y: 0, w: 50, h: 50 },
  bl: { x: 0, y: 50, w: 50, h: 50 },
  br: { x: 50, y: 50, w: 50, h: 50 },
};

const COMPLEMENT: Record<Exclude<SnapZone, 'full'>, Rect> = {
  left: ZONES.right,
  right: ZONES.left,
  tl: ZONES.right,
  tr: ZONES.left,
  bl: ZONES.right,
  br: ZONES.left,
};

const CORE = [
  { label: 'Dateien', path: '/' },
  { label: 'Dashboard', path: '/yuga' },
  { label: 'Kalender', path: '/yuga/calendar' },
  { label: 'Tasks', path: '/yuga/tasks' },
  { label: 'Datenbanken', path: '/yuga/databases' },
  { label: 'E-Mail', path: '/yuga/mail' },
];

const LAYOUT_RECTS: Record<DeskLayout, Rect[]> = {
  1: [FULL],
  2: [ZONES.left, ZONES.right],
  4: [ZONES.tl, ZONES.tr, ZONES.bl, ZONES.br],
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

function initialWindows(params: URLSearchParams): DeskWindow[] {
  const raw = Number(params.get('layout'));
  const layout: DeskLayout = raw === 2 || raw === 4 ? raw : 1;
  if (!params.get('p0')) return [makeWindow('/', FULL, 1)];
  return LAYOUT_RECTS[layout].map((rect, index) =>
    makeWindow(params.get(`p${index}`) || '/', rect, index + 1),
  );
}

export function DeskPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [windows, setWindows] = useState<DeskWindow[]>(() => initialWindows(params));
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [drag, setDrag] = useState<{ windowId: string; tabId: string } | null>(null);
  const [snapHover, setSnapHover] = useState<SnapZone | null>(null);
  const [reloads, setReloads] = useState<Record<string, number>>({});
  const [menuWindow, setMenuWindow] = useState<string | null>(null);
  const zRef = useRef(10);
  const queryKey = params.toString();

  useEffect(() => {
    setWindows(initialWindows(params));
    setDrag(null);
    setSnapHover(null);
    // Only an explicit window URL (shortcut / deep link) resets the desk.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey]);

  useEffect(() => {
    listFiles().then(setFiles);
    const onChange = () => listFiles().then(setFiles);
    window.addEventListener('yuga:files-changed', onChange);
    return () => window.removeEventListener('yuga:files-changed', onChange);
  }, []);

  useEffect(() => {
    if (!menuWindow) return;
    const close = () => setMenuWindow(null);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [menuWindow]);

  const fileOptions = useMemo(
    () =>
      files.slice(0, 12).map((file) => {
        const base =
          file.app === 'text'
            ? `/text/${file.id}`
            : file.app === 'canvas'
              ? `/canvas/${file.id}`
              : file.app === 'stage'
              ? `/stage/${file.id}`
              : file.app === 'math'
                ? `/math/${file.id}`
                : file.app === 'pics'
                  ? `/pics/${file.id}`
                  : file.app === 'vector'
                    ? `/vector/${file.id}`
                    : '/';
        return {
          label: `${appById(file.app)?.name ?? file.app} · ${file.name}`,
          path: base,
          title: file.name,
        };
      }),
    [files],
  );

  const labelFor = (path: string, stored?: string) => {
    if (stored) return stored;
    const clean = path.split('?')[0];
    const file = files.find((item) => clean.endsWith(item.id));
    if (file) return file.name;
    const core = CORE.find((item) => item.path === clean);
    if (core) return core.label;
    const corePrefix = CORE.find(
      (item) => item.path !== '/' && clean.startsWith(item.path + '/'),
    );
    if (corePrefix) return corePrefix.label;
    return appById(clean.split('/')[1] ?? '')?.name ?? 'Datei';
  };

  const focusWindow = (id: string) => {
    zRef.current += 1;
    const z = zRef.current;
    setWindows((current) => current.map((win) => (win.id === id ? { ...win, z } : win)));
  };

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
    setMenuWindow(null);
  };

  const closeTab = (windowId: string, tabId: string) => {
    setWindows((current) => {
      const win = current.find((item) => item.id === windowId);
      if (!win) return current;
      const index = win.tabs.findIndex((tab) => tab.id === tabId);
      const tabs = win.tabs.filter((tab) => tab.id !== tabId);
      if (tabs.length === 0) return current.filter((item) => item.id !== windowId);
      const active =
        win.active === tabId ? tabs[Math.max(0, Math.min(index - 1, tabs.length - 1))].id : win.active;
      return current.map((item) => (item.id === windowId ? { ...item, tabs, active } : item));
    });
  };

  const closeWindow = (windowId: string) => {
    setWindows((current) => current.filter((win) => win.id !== windowId));
  };

  const newWindow = (path = '/', rect: Rect = FULL) => {
    zRef.current += 1;
    const next = makeWindow(path, rect, zRef.current);
    setWindows((current) => [...current, next]);
    setMenuWindow(null);
  };

  const placeTab = (zone: SnapZone) => {
    if (!drag) return;
    const z = ++zRef.current;
    const targetRect = zone === 'full' ? FULL : ZONES[zone];
    const complement = zone === 'full' ? FULL : COMPLEMENT[zone];
    setWindows((current) => {
      const source = current.find((win) => win.id === drag.windowId);
      const tab = source?.tabs.find((item) => item.id === drag.tabId);
      if (!source || !tab) return current;

      const remaining = source.tabs.filter((item) => item.id !== drag.tabId);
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
  };

  const reloadTab = (tabId: string) => {
    setReloads((current) => ({ ...current, [tabId]: (current[tabId] ?? 0) + 1 }));
  };

  const tabCount = windows.reduce((sum, win) => sum + win.tabs.length, 0);

  return (
    <main className="desk">
      <header className="desk-head">
        <div className="desk-head-main">
          <span className="eyebrow">Fenster</span>
          <span className="desk-title">
            {windows.length} {windows.length === 1 ? 'Fenster' : 'Fenster'} · {tabCount}{' '}
            {tabCount === 1 ? 'Tab' : 'Tabs'}
          </span>
        </div>
        <div className="desk-head-actions">
          <span className="desk-hint mono">Tab aus der Leiste ziehen → platzieren</span>
          <button className="btn ghost sm" onClick={() => newWindow('/')}>
            <Plus size={12} /> Neues Fenster
          </button>
        </div>
      </header>

      <div className="desk-workspace">
        {windows.map((win) => {
          const activeTab = win.tabs.find((tab) => tab.id === win.active) ?? win.tabs[0];
          if (!activeTab) return null;
          return (
            <section
              className="desk-window"
              key={win.id}
              style={{
                left: `calc(${win.rect.x}% + 4px)`,
                top: `calc(${win.rect.y}% + 4px)`,
                width: `calc(${win.rect.w}% - 8px)`,
                height: `calc(${win.rect.h}% - 8px)`,
                zIndex: win.z,
              }}
              onPointerDown={() => focusWindow(win.id)}
            >
              <header className="desk-window-bar">
                <div className="desk-tabs">
                  {win.tabs.map((tab) => (
                    <button
                      key={tab.id}
                      className={`desk-tab ${tab.id === win.active ? 'active' : ''}`}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/plain', tab.id);
                        setDrag({ windowId: win.id, tabId: tab.id });
                        setMenuWindow(null);
                      }}
                      onDragEnd={() => {
                        setDrag(null);
                        setSnapHover(null);
                      }}
                      onClick={() => {
                        focusWindow(win.id);
                        setWindows((current) =>
                          current.map((item) =>
                            item.id === win.id ? { ...item, active: tab.id } : item,
                          ),
                        );
                      }}
                    >
                      <span className="desk-tab-label">{labelFor(tab.path, tab.title)}</span>
                      <span
                        className="desk-tab-close"
                        role="button"
                        tabIndex={-1}
                        title="Tab schließen"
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
                  ))}
                  <button
                    className="desk-tab-add"
                    title="Tab öffnen"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      setMenuWindow((current) => (current === win.id ? null : win.id));
                      focusWindow(win.id);
                    }}
                  >
                    <Plus />
                  </button>
                </div>
                <div className="desk-window-actions">
                  <button
                    className="iconbtn"
                    title="Tab neu laden"
                    onClick={() => reloadTab(activeTab.id)}
                  >
                    <RefreshCw />
                  </button>
                  <button
                    className="iconbtn"
                    title="Fenster füllen"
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
                  <button className="iconbtn" title="Fenster schließen" onClick={() => closeWindow(win.id)}>
                    <X />
                  </button>
                </div>

                {menuWindow === win.id && (
                  <div
                    className="desk-tab-menu"
                    onPointerDown={(event) => event.stopPropagation()}
                  >
                    <div className="desk-tab-menu-head mono">Tab öffnen</div>
                    {CORE.map((item) => (
                      <button
                        key={item.path}
                        className="menu-item"
                        onClick={() => addTab(win.id, item.path, item.label)}
                      >
                        {item.label}
                      </button>
                    ))}
                    {fileOptions.length > 0 && <div className="menu-sep" />}
                    {fileOptions.map((item) => (
                      <button
                        key={item.path + item.label}
                        className="menu-item"
                        onClick={() => addTab(win.id, item.path, item.title)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}
              </header>

              <iframe
                key={`${activeTab.id}-${reloads[activeTab.id] ?? 0}`}
                className="desk-frame"
                src={withEmbed(activeTab.path)}
                title={labelFor(activeTab.path, activeTab.title)}
              />
            </section>
          );
        })}

        {windows.length === 0 && (
          <div className="desk-empty">
            <span className="eyebrow">Fenster</span>
            <h2>Keine Fenster offen</h2>
            <p>Öffne eine Datei oder ein Werkzeug als neues Fenster.</p>
            <button className="btn primary" onClick={() => newWindow('/')}>
              <Plus size={13} /> Dateien öffnen
            </button>
          </div>
        )}

        {drag && (
          <div
            className="desk-snap"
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
                <span className="eyebrow">Fenster platzieren</span>
                <p>Wähle, wo das neue Fenster liegen soll.</p>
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
                  active={snapHover === 'left'}
                  onHover={setSnapHover}
                  onDrop={placeTab}
                  icon={<PanelLeft />}
                />
                <SnapChoice
                  zone="right"
                  label="Rechts"
                  active={snapHover === 'right'}
                  onHover={setSnapHover}
                  onDrop={placeTab}
                  icon={<PanelRight />}
                />
              </div>
              <div className="desk-snap-grid">
                {(
                  [
                    ['tl', 'Links oben'],
                    ['tr', 'Rechts oben'],
                    ['bl', 'Links unten'],
                    ['br', 'Rechts unten'],
                  ] as [Exclude<SnapZone, 'full' | 'left' | 'right'>, string][]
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
              <p className="desk-snap-hint mono">Esc oder außerhalb loslassen bricht ab</p>
            </div>
          </div>
        )}
      </div>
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
}: {
  zone: SnapZone;
  label: string;
  active: boolean;
  onHover: (zone: SnapZone) => void;
  onDrop: (zone: SnapZone) => void;
  icon: React.ReactNode;
}) {
  return (
    <button
      className={`desk-snap-choice ${active ? 'active' : ''}`}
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
      <span>{label}</span>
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
