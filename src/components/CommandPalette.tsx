import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  FilePlus2,
  FolderOpen,
  LayoutDashboard,
  PenLine,
  Presentation,
  Search,
  Sparkles,
} from 'lucide-react';
import { APPS } from '../lib/apps';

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
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const commands = useMemo<Command[]>(() => {
    const list: Command[] = [
      {
        id: 'new-page',
        label: 'Neues Textdokument',
        group: 'Gita',
        hint: 'G',
        icon: <FilePlus2 />,
        run: () => navigate('/gita?new=page'),
      },
      {
        id: 'new-canvas',
        label: 'Neuer Infinite Canvas',
        group: 'Gita',
        icon: <PenLine />,
        run: () => navigate('/gita?new=canvas'),
      },
      {
        id: 'library',
        label: 'Dokumentenbibliothek',
        group: 'Gita',
        icon: <FolderOpen />,
        run: () => navigate('/gita'),
      },
      {
        id: 'new-deck',
        label: 'Neues Deck',
        group: 'Stage',
        icon: <Presentation />,
        run: () => navigate('/stage?new=1'),
      },
      {
        id: 'decks',
        label: 'Deck-Bibliothek',
        group: 'Stage',
        icon: <FolderOpen />,
        run: () => navigate('/stage'),
      },
      {
        id: 'vac',
        label: 'Dateien öffnen (Vāc)',
        group: 'Suite',
        icon: <FolderOpen />,
        run: () => navigate('/vac'),
      },
      {
        id: 'home',
        label: 'Yuga Startseite',
        group: 'Suite',
        icon: <LayoutDashboard />,
        run: () => navigate('/'),
      },
      ...APPS.filter((a) => a.id !== 'gita').map<Command>((app) => ({
        id: 'app-' + app.id,
        label: `${app.name} öffnen`,
        group: 'Apps',
        hint: app.status === 'planned' ? 'geplant' : app.status === 'beta' ? 'beta' : '',
        icon: <Sparkles />,
        run: () => navigate(app.path),
      })),
    ];
    return list;
  }, [navigate]);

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
              Nichts gefunden. Versuche „neu“, „Gita“ oder „Dateien“.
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
