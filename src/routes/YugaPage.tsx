import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Database,
  FilePlus2,
  FolderOpen,
  LayoutDashboard,
  Mail,
  Pin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { appById } from '../lib/apps';
import { filePath } from '../lib/fileRoutes';
import { getPref, listFiles, setPref, type WorkspaceFile } from '../lib/storage';
import { formatDate, uid } from '../lib/utils';
import { toast } from '../lib/toast';
import {
  dateKey,
  dayLabel,
  EVENTS_KEY,
  MAIL_KEY,
  PINS_KEY,
  TASKS_KEY,
  type YugaDraft,
  type YugaEvent,
  type YugaTask,
} from '../yuga/types';

type Section = 'dashboard' | 'calendar' | 'tasks' | 'databases' | 'mail';

const SECTIONS: { id: Section; label: string; path: string; icon: React.ReactNode }[] = [
  { id: 'dashboard', label: 'Dashboard', path: '/yuga', icon: <LayoutDashboard /> },
  { id: 'calendar', label: 'Kalender', path: '/yuga/calendar', icon: <CalendarDays /> },
  { id: 'tasks', label: 'Tasks', path: '/yuga/tasks', icon: <CheckSquare /> },
  { id: 'databases', label: 'Datenbanken', path: '/yuga/databases', icon: <Database /> },
  { id: 'mail', label: 'E-Mail', path: '/yuga/mail', icon: <Mail /> },
];

function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(initial);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getPref<T>(key, initial).then((stored) => {
      if (cancelled) return;
      setValue(stored);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
    // `initial` is only a fallback; the key identifies the slot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const update = (next: T | ((current: T) => T)) => {
    setValue((current) => {
      const resolved = typeof next === 'function' ? (next as (c: T) => T)(current) : next;
      void setPref(key, resolved);
      return resolved;
    });
  };

  return [value, update, ready] as const;
}

export function YugaPage() {
  const { section } = useParams<{ section?: string }>();
  const navigate = useNavigate();
  const active = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];

  return (
    <main className="yuga-page">
      <header className="yuga-head">
        <div>
          <span className="eyebrow">Yuga · Workspace</span>
          <h1>
            {active.label}
            <span className="yuga-dot">.</span>
          </h1>
        </div>
        <button className="btn primary" onClick={() => navigate('/?new=1')}>
          <Plus size={13} /> Neue Datei
        </button>
      </header>

      <nav className="yuga-tabs" aria-label="Yuga-Bereiche">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            className={`yuga-tab ${active.id === s.id ? 'active' : ''}`}
            onClick={() => navigate(s.path)}
          >
            {s.icon}
            {s.label}
          </button>
        ))}
        <button className="yuga-tab" onClick={() => navigate('/')}>
          <FolderOpen /> Dateien
        </button>
      </nav>

      <div className="yuga-main">
        {active.id === 'dashboard' && <Dashboard onNavigate={navigate} />}
        {active.id === 'calendar' && <CalendarView />}
        {active.id === 'tasks' && <TasksView />}
        {active.id === 'databases' && <DatabasesView onNavigate={navigate} />}
        {active.id === 'mail' && <MailView />}
      </div>
    </main>
  );
}

function Dashboard({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [files, setFiles] = useState<WorkspaceFile[] | null>(null);
  const [pins, setPins] = useState<string[]>([]);
  const [tasks] = useStored<YugaTask[]>(TASKS_KEY, []);
  const [events] = useStored<Record<string, YugaEvent[]>>(EVENTS_KEY, {});
  const [drafts] = useStored<YugaDraft[]>(MAIL_KEY, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const [rows, storedPins] = await Promise.all([
        listFiles(),
        getPref<string[]>(PINS_KEY, []),
      ]);
      if (cancelled) return;
      setFiles(rows);
      setPins(storedPins);
    };
    void load();
    const onChange = () => void load();
    window.addEventListener('yuga:files-changed', onChange);
    window.addEventListener('yuga:pins-changed', onChange);
    return () => {
      cancelled = true;
      window.removeEventListener('yuga:files-changed', onChange);
      window.removeEventListener('yuga:pins-changed', onChange);
    };
  }, []);

  const pinned = useMemo(
    () => (files ?? []).filter((file) => pins.includes(file.id)),
    [files, pins],
  );
  const recent = (files ?? []).slice(0, 6);
  const openTasks = tasks.filter((task) => !task.done);
  const today = events[dateKey(new Date())] ?? [];

  return (
    <div className="yuga-dashboard">
      <section className="yuga-panel yuga-panel-wide">
        <div className="yuga-panel-head">
          <span className="yuga-panel-title">
            <Pin size={13} /> Angepinnt
          </span>
          <button className="btn ghost sm" onClick={() => onNavigate('/')}>
            Alle Dateien <ArrowUpRight size={11} />
          </button>
        </div>
        {pinned.length === 0 ? (
          <div className="yuga-empty">
            <Pin size={18} />
            <p>Noch nichts angepinnt. In Dateien auf das Pin-Symbol klicken.</p>
            <button className="btn sm" onClick={() => onNavigate('/')}>
              Dateien öffnen
            </button>
          </div>
        ) : (
          <div className="yuga-pin-grid">
            {pinned.map((file) => {
              const path = filePath(file);
              const app = appById(file.app);
              return (
                <button
                  key={file.id}
                  className="yuga-pin"
                  onClick={() => path && onNavigate(path)}
                  style={{ ['--app-accent' as string]: app?.accent }}
                >
                  <span className="yuga-pin-app">{app?.name}</span>
                  <span className="yuga-pin-name">{file.name}</span>
                  <span className="yuga-pin-meta mono">{formatDate(file.updatedAt)}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="yuga-panel">
        <div className="yuga-panel-head">
          <span className="yuga-panel-title">
            <FolderOpen size={13} /> Zuletzt geöffnet
          </span>
        </div>
        {files === null ? (
          <p className="yuga-muted">Lädt …</p>
        ) : recent.length === 0 ? (
          <p className="yuga-muted">Noch keine Dateien. Leg oben eine an.</p>
        ) : (
          <div className="yuga-mini-list">
            {recent.map((file) => {
              const path = filePath(file);
              const app = appById(file.app);
              return (
                <button key={file.id} onClick={() => path && onNavigate(path)}>
                  <span className="dot" style={{ background: app?.accent }} />
                  <span className="truncate">{file.name}</span>
                  <span className="yuga-mini-meta mono">{app?.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="yuga-panel">
        <div className="yuga-panel-head">
          <span className="yuga-panel-title">
            <CheckSquare size={13} /> Offene Tasks
          </span>
          <button className="btn ghost sm" onClick={() => onNavigate('/yuga/tasks')}>
            Alle
          </button>
        </div>
        {openTasks.length === 0 ? (
          <p className="yuga-muted">Alles erledigt.</p>
        ) : (
          <div className="yuga-mini-list">
            {openTasks.slice(0, 4).map((task) => (
              <button key={task.id} onClick={() => onNavigate('/yuga/tasks')}>
                <span className="yuga-check" />
                <span className="truncate">{task.title}</span>
              </button>
            ))}
            {openTasks.length > 4 && (
              <p className="yuga-muted" style={{ marginTop: 8 }}>
                +{openTasks.length - 4} weitere
              </p>
            )}
          </div>
        )}
      </section>

      <section className="yuga-panel">
        <div className="yuga-panel-head">
          <span className="yuga-panel-title">
            <CalendarDays size={13} /> Heute
          </span>
          <button className="btn ghost sm" onClick={() => onNavigate('/yuga/calendar')}>
            Kalender
          </button>
        </div>
        {today.length === 0 ? (
          <p className="yuga-muted">Keine Termine für heute.</p>
        ) : (
          <div className="yuga-mini-list">
            {today.map((event) => (
              <div key={event.id} className="yuga-event-row">
                <span className="yuga-event-dot" />
                <span className="truncate">{event.title}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="yuga-panel">
        <div className="yuga-panel-head">
          <span className="yuga-panel-title">
            <Mail size={13} /> E-Mail
          </span>
          <button className="btn ghost sm" onClick={() => onNavigate('/yuga/mail')}>
            Öffnen
          </button>
        </div>
        <p className="yuga-muted">
          {drafts.length === 0
            ? 'Keine Entwürfe.'
            : `${drafts.length} lokale${drafts.length === 1 ? 'r' : ''} Entwurf${drafts.length === 1 ? '' : 'e'}.`}
        </p>
      </section>
    </div>
  );
}

function CalendarView() {
  const [events, setEvents] = useStored<Record<string, YugaEvent[]>>(EVENTS_KEY, {});
  const today = new Date();
  const [cursor, setCursor] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selected, setSelected] = useState(dateKey(today));
  const [title, setTitle] = useState('');

  const cells = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
    const count = new Date(year, month + 1, 0).getDate();
    const list: (Date | null)[] = Array.from({ length: firstWeekday }, () => null);
    for (let day = 1; day <= count; day++) list.push(new Date(year, month, day));
    while (list.length % 7 !== 0) list.push(null);
    return list;
  }, [cursor]);

  const monthLabel = new Intl.DateTimeFormat('de-DE', {
    month: 'long',
    year: 'numeric',
  }).format(cursor);
  const selectedEvents = events[selected] ?? [];

  const addEvent = () => {
    const text = title.trim();
    if (!text) return;
    const event: YugaEvent = { id: uid('ev_'), date: selected, title: text };
    setEvents((current) => ({
      ...current,
      [selected]: [...(current[selected] ?? []), event],
    }));
    setTitle('');
  };

  const removeEvent = (id: string) =>
    setEvents((current) => ({
      ...current,
      [selected]: (current[selected] ?? []).filter((event) => event.id !== id),
    }));

  return (
    <div className="yuga-calendar">
      <section className="yuga-panel yuga-calendar-grid">
        <div className="yuga-panel-head">
          <button
            className="iconbtn"
            title="Vorheriger Monat"
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
          >
            <ChevronLeft />
          </button>
          <span className="yuga-month">{monthLabel}</span>
          <button
            className="iconbtn"
            title="Nächster Monat"
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
          >
            <ChevronRight />
          </button>
          <span className="spacer" />
          <button
            className="btn ghost sm"
            onClick={() => {
              const now = new Date();
              setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
              setSelected(dateKey(now));
            }}
          >
            Heute
          </button>
        </div>
        <div className="yuga-weekdays mono">
          {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div className="yuga-month-grid">
          {cells.map((date, index) => {
            if (!date) return <span key={`empty-${index}`} className="yuga-day empty" />;
            const key = dateKey(date);
            const count = (events[key] ?? []).length;
            const isToday = key === dateKey(new Date());
            return (
              <button
                key={key}
                className={`yuga-day ${key === selected ? 'selected' : ''} ${isToday ? 'today' : ''}`}
                onClick={() => setSelected(key)}
              >
                <span>{date.getDate()}</span>
                {count > 0 && <span className="yuga-day-count mono">{count}</span>}
              </button>
            );
          })}
        </div>
      </section>

      <section className="yuga-panel yuga-day-panel">
        <div className="yuga-panel-head">
          <span className="yuga-panel-title">{dayLabel(new Date(`${selected}T12:00:00`))}</span>
        </div>
        <div className="yuga-event-form">
          <input
            className="field"
            placeholder="Termin hinzufügen …"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addEvent();
            }}
          />
          <button className="btn primary sm" onClick={addEvent} disabled={!title.trim()}>
            <Plus size={12} />
          </button>
        </div>
        {selectedEvents.length === 0 ? (
          <p className="yuga-muted">Keine Termine an diesem Tag.</p>
        ) : (
          <div className="yuga-event-list">
            {selectedEvents.map((event) => (
              <div key={event.id} className="yuga-event-row">
                <span className="yuga-event-dot" />
                <span className="truncate">{event.title}</span>
                <button
                  className="iconbtn"
                  title="Termin löschen"
                  onClick={() => removeEvent(event.id)}
                >
                  <X />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function TasksView() {
  const [tasks, setTasks] = useStored<YugaTask[]>(TASKS_KEY, []);
  const [title, setTitle] = useState('');
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const shown = filter === 'open' ? tasks.filter((task) => !task.done) : tasks;
  const open = tasks.filter((task) => !task.done).length;

  const addTask = () => {
    const text = title.trim();
    if (!text) return;
    setTasks((current) => [
      { id: uid('t_'), title: text, done: false, createdAt: Date.now() },
      ...current,
    ]);
    setTitle('');
  };

  return (
    <section className="yuga-panel yuga-tasks">
      <div className="yuga-panel-head">
        <span className="yuga-panel-title">
          <CheckSquare size={13} /> {open} offen
        </span>
        <div className="yuga-segment">
          <button className={filter === 'open' ? 'active' : ''} onClick={() => setFilter('open')}>
            Offen
          </button>
          <button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>
            Alle
          </button>
        </div>
      </div>
      <div className="yuga-task-add">
        <input
          className="field"
          placeholder="Neue Aufgabe …"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') addTask();
          }}
        />
        <button className="btn primary" onClick={addTask} disabled={!title.trim()}>
          <Plus size={13} /> Hinzufügen
        </button>
      </div>
      {shown.length === 0 ? (
        <p className="yuga-muted">
          {tasks.length === 0 ? 'Noch keine Aufgaben.' : 'Nichts offen.'}
        </p>
      ) : (
        <div className="yuga-task-list">
          {shown.map((task) => (
            <div key={task.id} className={`yuga-task ${task.done ? 'done' : ''}`}>
              <button
                className={`yuga-check-btn ${task.done ? 'checked' : ''}`}
                onClick={() =>
                  setTasks((current) =>
                    current.map((item) =>
                      item.id === task.id ? { ...item, done: !item.done } : item,
                    ),
                  )
                }
                aria-label={task.done ? 'Als offen markieren' : 'Als erledigt markieren'}
              >
                {task.done && <Check />}
              </button>
              <span className="yuga-task-title">{task.title}</span>
              <button
                className="iconbtn"
                title="Aufgabe löschen"
                onClick={() => setTasks((current) => current.filter((i) => i.id !== task.id))}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function DatabasesView({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [files, setFiles] = useState<WorkspaceFile[] | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const load = () => listFiles().then(setFiles);
    void load();
    window.addEventListener('yuga:files-changed', load);
    return () => window.removeEventListener('yuga:files-changed', load);
  }, []);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (files ?? []).filter(
      (file) =>
        !q ||
        file.name.toLowerCase().includes(q) ||
        file.app.includes(q) ||
        file.kind.includes(q),
    );
  }, [files, query]);

  return (
    <section className="yuga-panel yuga-databases">
      <div className="yuga-panel-head">
        <span className="yuga-panel-title">
          <Database size={13} /> Workspace-Datenbank
        </span>
        <div className="search" style={{ position: 'relative', width: 240 }}>
          <Search
            size={13}
            style={{ position: 'absolute', left: 9, top: 9, color: 'var(--muted)' }}
          />
          <input
            className="field"
            style={{ paddingLeft: 28 }}
            placeholder="Datensätze filtern …"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      {files === null ? (
        <p className="yuga-muted">Lädt …</p>
      ) : (
        <div className="yuga-table-wrap">
          <table className="yuga-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>App</th>
                <th>Typ</th>
                <th>Größe</th>
                <th>Aktualisiert</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((file) => {
                const app = appById(file.app);
                return (
                  <tr key={file.id}>
                    <td className="yuga-td-name">{file.name}</td>
                    <td>
                      <span className="dot" style={{ background: app?.accent }} /> {app?.name}
                    </td>
                    <td className="mono">{file.kind}</td>
                    <td className="mono">{(JSON.stringify(file.data).length / 1024).toFixed(1)} KB</td>
                    <td className="mono">{formatDate(file.updatedAt)}</td>
                    <td>
                      <button
                        className="iconbtn"
                        title="Öffnen"
                        onClick={() => {
                          const path = filePath(file);
                          if (path) onNavigate(path);
                        }}
                      >
                        <ArrowUpRight />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="yuga-muted">
                    Keine Datensätze.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function MailView() {
  const [drafts, setDrafts] = useStored<YugaDraft[]>(MAIL_KEY, []);
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');

  const saveDraft = () => {
    if (!to.trim() && !subject.trim() && !body.trim()) {
      toast('Entwurf ist leer', 'error');
      return;
    }
    setDrafts((current) => [
      {
        id: uid('m_'),
        to: to.trim(),
        subject: subject.trim() || 'Ohne Betreff',
        body: body.trim(),
        createdAt: Date.now(),
      },
      ...current,
    ]);
    setTo('');
    setSubject('');
    setBody('');
    toast('Entwurf gespeichert');
  };

  return (
    <div className="yuga-mail">
      <section className="yuga-panel">
        <div className="yuga-panel-head">
          <span className="yuga-panel-title">
            <Mail size={13} /> Neuer Entwurf
          </span>
          <span className="yuga-muted mono">lokal</span>
        </div>
        <div className="yuga-mail-form">
          <input
            className="field"
            placeholder="An"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
          <input
            className="field"
            placeholder="Betreff"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
          <textarea
            className="field"
            rows={8}
            placeholder="Nachricht …"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <div className="yuga-mail-actions">
            <span className="yuga-muted">
              E-Mail bleibt lokal. Es gibt noch keinen Versand.
            </span>
            <button className="btn primary sm" onClick={saveDraft}>
              Entwurf speichern
            </button>
          </div>
        </div>
      </section>
      <section className="yuga-panel">
        <div className="yuga-panel-head">
          <span className="yuga-panel-title">Entwürfe</span>
          <span className="yuga-muted mono">{drafts.length}</span>
        </div>
        {drafts.length === 0 ? (
          <p className="yuga-muted">Noch keine Entwürfe.</p>
        ) : (
          <div className="yuga-drafts">
            {drafts.map((draft) => (
              <div key={draft.id} className="yuga-draft">
                <div className="yuga-draft-main">
                  <span className="yuga-draft-subject truncate">{draft.subject}</span>
                  <span className="yuga-muted mono">
                    {draft.to || 'niemand'} · {formatDate(draft.createdAt)}
                  </span>
                  <p>{draft.body || 'Kein Text.'}</p>
                </div>
                <button
                  className="iconbtn"
                  title="Entwurf löschen"
                  onClick={() => setDrafts((current) => current.filter((d) => d.id !== draft.id))}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
