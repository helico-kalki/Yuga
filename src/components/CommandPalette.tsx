import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Calculator,
  Columns2,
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
import { deskPath } from '../lib/desk';
import { createDocFile } from '../docs/model';
import { createStageFile } from '../stage/model';
import { createMathFile } from '../math/model';
import { createPicsFile } from '../pics/model';
import { createVectorFile } from '../vector/model';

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
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const openPath = useCallback(
    (path: string, title?: string) => {
      if (onDesk) {
        window.dispatchEvent(new CustomEvent('yuga:open-tab', { detail: { path, title } }));
      } else {
        navigate(path);
      }
    },
    [navigate, onDesk],
  );

  const openLayout = useCallback(
    (layout: 1 | 2 | 4) => {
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
        label: 'Neues Textdokument',
        group: 'Text',
        hint: 'T',
        icon: <FilePlus2 />,
        run: () => {
          void createDocFile('page').then((file) => openPath(`/text/${file.id}`, file.name));
        },
      },
      {
        id: 'new-canvas',
        label: 'Neuer Infinite Canvas',
        group: 'Canvas',
        icon: <PenLine />,
        run: () => {
          void createDocFile('canvas').then((file) => openPath(`/canvas/${file.id}`, file.name));
        },
      },
      {
        id: 'new-deck',
        label: 'Neues Deck',
        group: 'Stage',
        icon: <Presentation />,
        run: () => {
          void createStageFile().then((file) => openPath(`/stage/${file.id}`, file.name));
        },
      },
      {
        id: 'new-sheet',
        label: 'Neues Math-Sheet',
        group: 'Math',
        icon: <Calculator />,
        run: () => {
          void createMathFile().then((file) => openPath(`/math/${file.id}`, file.name));
        },
      },
      {
        id: 'new-image',
        label: 'Neues Bild',
        group: 'Pics',
        icon: <ImageIcon />,
        run: () => {
          void createPicsFile().then((file) => openPath(`/pics/${file.id}`, file.name));
        },
      },
      {
        id: 'new-vector',
        label: 'Neue Grafik',
        group: 'Vector',
        icon: <Shapes />,
        run: () => {
          void createVectorFile().then((file) => openPath(`/vector/${file.id}`, file.name));
        },
      },
      {
        id: 'math',
        label: 'Math-Rechner öffnen',
        group: 'Math',
        hint: 'beta',
        icon: <Calculator />,
        run: () => openPath('/math', 'Math'),
      },
      {
        id: 'files',
        label: 'Files öffnen',
        group: 'Suite',
        icon: <FolderOpen />,
        run: () => openPath('/', 'Dateien'),
      },
      {
        id: 'window-1',
        label: 'Fenster: Einzelansicht',
        group: 'Fenster',
        hint: 'Ctrl+Alt+1',
        icon: <Columns2 />,
        run: () => openLayout(1),
      },
      {
        id: 'window-2',
        label: 'Fenster: Split Screen',
        group: 'Fenster',
        hint: 'Ctrl+Alt+2',
        icon: <Columns2 />,
        run: () => openLayout(2),
      },
      {
        id: 'window-4',
        label: 'Fenster: Vierer-Aufteilung',
        group: 'Fenster',
        hint: 'Ctrl+Alt+4',
        icon: <Columns2 />,
        run: () => openLayout(4),
      },
      ...APPS.filter((a) => !['text', 'canvas', 'stage', 'files', 'math', 'pics', 'vector'].includes(a.id)).map<Command>((app) => ({
        id: 'app-' + app.id,
        label: `${app.name} öffnen`,
        group: 'Apps',
        hint: app.status === 'planned' ? 'geplant' : app.status === 'beta' ? 'beta' : '',
        icon: <Sparkles />,
        run: () => openPath(app.path, app.name),
      })),
    ];
    return list;
  }, [openPath, openLayout]);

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
            placeholder="Befehl, App oder Dokument suchen …"
          />
          <span className="kbd">ESC</span>
        </div>
        <div className="cmdk-list">
          {filtered.length === 0 && (
            <div style={{ padding: 22, color: 'var(--muted)', fontSize: 12 }}>
              Nichts gefunden. Versuche „neu“, „Text“, „Canvas“ oder „Files“.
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
          <span>↑↓ navigieren</span>
          <span>↵ öffnen</span>
          <span style={{ marginLeft: 'auto' }}>Yuga Command</span>
        </div>
      </div>
    </div>
  );
}
