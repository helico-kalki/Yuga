import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Calculator,
  Columns2,
  Columns3,
  Columns4,
  FilePlus2,
  FolderOpen,
  Image as ImageIcon,
  PenLine,
  Presentation,
  Search,
  Shapes,
  Sparkles,
} from 'lucide-react';
import { APPS } from '../lib/apps';
import { deskPath, type DeskLayout } from '../lib/desk';
import { createDocFile } from '../docs/model';
import { createStageFile } from '../stage/model';
import { createMathFile } from '../math/model';
import { createPicsFile } from '../pics/model';
import { createVectorFile } from '../vector/model';
import { preloadRoute } from '../lib/lazyRoutes';
import { useI18n } from '../lib/i18n';

interface Command {
  id: string;
  label: string;
  group: string;
  hint?: string;
  icon: React.ReactNode;
  run: () => void;
}

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const onDesk = location.pathname === '/desk';
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const openPath = useCallback(
    (path: string, title?: string) => {
      preloadRoute(path);
      if (onDesk) {
        window.dispatchEvent(new CustomEvent('yuga:open-tab', { detail: { path, title } }));
      } else {
        navigate(path);
      }
    },
    [navigate, onDesk],
  );

  const openLayout = useCallback(
    (layout: DeskLayout) => {
      if (onDesk) {
        window.dispatchEvent(new CustomEvent('yuga:desk-layout', { detail: { layout } }));
      } else {
        navigate(deskPath(layout, window.location.pathname + window.location.search));
      }
    },
    [navigate, onDesk],
  );

  const commands = useMemo<Command[]>(() => {
    const list: Command[] = [
      {
        id: 'new-page',
        label: t('palette.newPage'),
        group: 'Text',
        hint: 'T',
        icon: <FilePlus2 />,
        run: () => {
          void createDocFile('page').then((file) => openPath(`/text/${file.id}`, file.name));
        },
      },
      {
        id: 'new-canvas',
        label: t('palette.newCanvas'),
        group: 'Canvas',
        icon: <PenLine />,
        run: () => {
          void createDocFile('canvas').then((file) => openPath(`/canvas/${file.id}`, file.name));
        },
      },
      {
        id: 'new-deck',
        label: t('palette.newDeck'),
        group: 'Stage',
        icon: <Presentation />,
        run: () => {
          void createStageFile().then((file) => openPath(`/stage/${file.id}`, file.name));
        },
      },
      {
        id: 'new-sheet',
        label: t('palette.newSheet'),
        group: 'Math',
        icon: <Calculator />,
        run: () => {
          void createMathFile().then((file) => openPath(`/math/${file.id}`, file.name));
        },
      },
      {
        id: 'new-image',
        label: t('palette.newImage'),
        group: 'Pics',
        icon: <ImageIcon />,
        run: () => {
          void createPicsFile().then((file) => openPath(`/pics/${file.id}`, file.name));
        },
      },
      {
        id: 'new-vector',
        label: t('palette.newVector'),
        group: 'Vector',
        icon: <Shapes />,
        run: () => {
          void createVectorFile().then((file) => openPath(`/vector/${file.id}`, file.name));
        },
      },
      {
        id: 'math',
        label: t('palette.openMath'),
        group: 'Math',
        hint: 'beta',
        icon: <Calculator />,
        run: () => openPath('/math', 'Math'),
      },
      {
        id: 'files',
        label: t('palette.openFiles'),
        group: 'Suite',
        icon: <FolderOpen />,
        run: () => openPath('/', t('nav.files')),
      },
      {
        id: 'window-1',
        label: t('palette.window1'),
        group: t('palette.groupWindows'),
        hint: 'Ctrl+Alt+1',
        icon: <Columns2 />,
        run: () => openLayout(1),
      },
      {
        id: 'window-2',
        label: t('palette.window2'),
        group: t('palette.groupWindows'),
        hint: 'Ctrl+Alt+2',
        icon: <Columns2 />,
        run: () => openLayout(2),
      },
      {
        id: 'window-3',
        label: t('palette.window3'),
        group: t('palette.groupWindows'),
        hint: 'Ctrl+Alt+3',
        icon: <Columns3 />,
        run: () => openLayout(3),
      },
      {
        id: 'window-4',
        label: t('palette.window4'),
        group: t('palette.groupWindows'),
        hint: 'Ctrl+Alt+4',
        icon: <Columns4 />,
        run: () => openLayout(4),
      },
      ...APPS.filter((a) => !['text', 'canvas', 'stage', 'files', 'math', 'pics', 'vid', 'vector'].includes(a.id)).map<Command>((app) => ({
        id: 'app-' + app.id,
        label: t('palette.openApp', { name: app.name }),
        group: 'Apps',
        hint:
          app.status === 'planned'
            ? t('palette.planned')
            : app.status === 'beta'
              ? 'beta'
              : '',
        icon: <Sparkles />,
        run: () => openPath(app.path, app.name),
      })),
    ];
    return list;
  }, [openPath, openLayout, t]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((c) =>
      (c.label + ' ' + c.group).toLowerCase().includes(q),
    );
  }, [commands, query]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  const run = (cmd?: Command) => {
    if (!cmd) return;
    cmd.run();
    onClose();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndex((i) => Math.min(filtered.length - 1, i + 1));
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndex((i) => Math.max(0, i - 1));
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      run(filtered[index]);
    }
  };

  const groups = [...new Set(filtered.map((c) => c.group))];

  return (
    <div className="cmdk-scrim" onMouseDown={onClose}>
      <div className="cmdk" onMouseDown={(e) => e.stopPropagation()}>
        <div className="cmdk-input">
          <Search size={16} className="muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKey}
            placeholder={t('palette.placeholder')}
          />
          <span className="kbd">ESC</span>
        </div>
        <div className="cmdk-list">
          {filtered.length === 0 && (
            <div style={{ padding: 22, color: 'var(--muted)', fontSize: 12 }}>
              {t('palette.emptyDetail')}
            </div>
          )}
          {groups.map((group) => (
            <div key={group}>
              <div className="cmdk-group">{group}</div>
              {filtered
                .filter((c) => c.group === group)
                .map((cmd) => {
                  const i = filtered.indexOf(cmd);
                  return (
                    <button
                      key={cmd.id}
                      className={`cmdk-item ${i === index ? 'active' : ''}`}
                      onMouseEnter={() => setIndex(i)}
                      onClick={() => run(cmd)}
                    >
                      {cmd.icon}
                      <span className="grow">{cmd.label}</span>
                      {cmd.hint && (
                        <span className="mono" style={{ fontSize: 9, opacity: 0.55 }}>
                          {cmd.hint}
                        </span>
                      )}
                      <ArrowRight size={12} style={{ opacity: 0.3 }} />
                    </button>
                  );
                })}
            </div>
          ))}
        </div>
        <div className="cmdk-foot">
          <span>↑↓ {t('palette.navigate')}</span>
          <span>↵ {t('palette.open')}</span>
          <span style={{ marginLeft: 'auto' }}>Yuga Command</span>
        </div>
      </div>
    </div>
  );
}
