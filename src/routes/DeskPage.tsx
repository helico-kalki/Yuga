import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Columns2,
  ExternalLink,
  Grid2X2,
  RefreshCw,
  Square,
} from 'lucide-react';
import { appById } from '../lib/apps';
import { listFiles, type WorkspaceFile } from '../lib/storage';
import type { DeskLayout } from '../lib/desk';

const CORE = [
  { label: 'Dateien', path: '/' },
  { label: 'Dashboard', path: '/yuga' },
  { label: 'Kalender', path: '/yuga/calendar' },
  { label: 'Tasks', path: '/yuga/tasks' },
  { label: 'Datenbanken', path: '/yuga/databases' },
  { label: 'E-Mail', path: '/yuga/mail' },
];

const DEFAULTS: Record<DeskLayout, string[]> = {
  1: ['/'],
  2: ['/', '/yuga'],
  4: ['/', '/yuga', '/yuga/tasks', '/yuga/databases'],
};

function withEmbed(path: string) {
  const [pathname, search = ''] = path.split('?');
  const params = new URLSearchParams(search);
  params.set('embed', '1');
  return `${pathname}?${params.toString()}`;
}

export function DeskPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [reloads, setReloads] = useState<Record<number, number>>({});

  const parsedLayout = Number(params.get('layout'));
  const layout: DeskLayout = parsedLayout === 1 || parsedLayout === 4 ? parsedLayout : 2;

  useEffect(() => {
    listFiles().then(setFiles);
    const onChange = () => listFiles().then(setFiles);
    window.addEventListener('yuga:files-changed', onChange);
    return () => window.removeEventListener('yuga:files-changed', onChange);
  }, []);

  const panePath = (index: number) => {
    const stored = params.get(`p${index}`);
    if (stored && stored.startsWith('/') && !stored.startsWith('/desk')) return stored;
    return DEFAULTS[layout][index] ?? '/';
  };

  const setPane = (index: number, path: string) => {
    const next = new URLSearchParams(params);
    next.set('layout', String(layout));
    for (let i = 0; i < layout; i++) next.set(`p${i}`, i === index ? path : panePath(i));
    setParams(next, { replace: true });
  };

  const setLayout = (nextLayout: DeskLayout) => {
    const next = new URLSearchParams(params);
    next.set('layout', String(nextLayout));
    for (let i = 0; i < nextLayout; i++) {
      if (!next.get(`p${i}`)) next.set(`p${i}`, DEFAULTS[nextLayout][i] ?? '/');
    }
    setParams(next, { replace: true });
  };

  const fileOptions = useMemo(
    () =>
      files.slice(0, 20).map((file) => ({
        label: `${appById(file.app)?.name ?? file.app} · ${file.name}`,
        path:
          file.app === 'gita'
            ? `/notes/${file.id}`
            : file.app === 'stage'
              ? `/stage/${file.id}`
              : file.app === 'rama'
                ? `/math/${file.id}`
                : file.app === 'kalki'
                  ? `/pics/${file.id}`
                  : file.app === 'surya'
                    ? `/vector/${file.id}`
                    : '/',
      })),
    [files],
  );

  const labelFor = (path: string) => {
    const file = files.find((item) => path.endsWith(item.id));
    if (file) return file.name;
    const clean = path.split('?')[0];
    const section = CORE.find((item) => item.path === clean);
    if (section) return section.label;
    const sectionPrefix = CORE.find(
      (item) => item.path !== '/' && clean.startsWith(item.path + '/'),
    );
    if (sectionPrefix) return sectionPrefix.label;
    const app = appById(clean.split('/')[1] ?? '');
    return app?.name ?? 'Datei';
  };

  return (
    <main className="desk">
      <header className="desk-head">
        <div>
          <span className="eyebrow">Fenster</span>
          <span className="desk-title">{layout === 1 ? 'Einzelansicht' : layout === 2 ? 'Split Screen' : 'Vierer-Aufteilung'}</span>
        </div>
        <div className="desk-head-actions">
          <button
            className={`btn ghost sm ${layout === 1 ? 'active' : ''}`}
            onClick={() => setLayout(1)}
            title="Eine Ansicht (Strg+Alt+1)"
          >
            <Square size={12} /> 1
          </button>
          <button
            className={`btn ghost sm ${layout === 2 ? 'active' : ''}`}
            onClick={() => setLayout(2)}
            title="Split Screen (Strg+Alt+2)"
          >
            <Columns2 size={12} /> 2
          </button>
          <button
            className={`btn ghost sm ${layout === 4 ? 'active' : ''}`}
            onClick={() => setLayout(4)}
            title="Vier Fenster (Strg+Alt+4)"
          >
            <Grid2X2 size={12} /> 4
          </button>
          <span className="desk-shortcut mono">Ctrl+Alt+1/2/4 · Ctrl+Alt+0</span>
        </div>
      </header>

      <div className={`desk-grid desk-grid-${layout}`}>
        {Array.from({ length: layout }, (_, index) => {
          const path = panePath(index);
          const options = [...CORE, ...fileOptions];
          if (!options.some((option) => option.path === path)) {
            options.unshift({ label: labelFor(path), path });
          }
          return (
            <section className="desk-pane" key={index}>
              <header className="desk-pane-head">
                <span className="desk-pane-index mono">{String(index + 1).padStart(2, '0')}</span>
                <select
                  className="desk-select"
                  value={path}
                  onChange={(event) => setPane(index, event.target.value)}
                  aria-label={`Fenster ${index + 1}`}
                >
                  {options.map((option) => (
                    <option key={option.path + option.label} value={option.path}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <button
                  className="iconbtn"
                  title="Neu laden"
                  onClick={() =>
                    setReloads((current) => ({ ...current, [index]: (current[index] ?? 0) + 1 }))
                  }
                >
                  <RefreshCw />
                </button>
                <button
                  className="iconbtn"
                  title="Voll öffnen"
                  onClick={() => navigate(path)}
                >
                  <ExternalLink />
                </button>
              </header>
              <iframe
                key={`${path}-${reloads[index] ?? 0}`}
                className="desk-frame"
                src={withEmbed(path)}
                title={`${labelFor(path)} in Fenster ${index + 1}`}
              />
            </section>
          );
        })}
      </div>
    </main>
  );
}
