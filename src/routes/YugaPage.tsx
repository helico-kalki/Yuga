import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Database,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { appById } from '../lib/apps';
import { filePath } from '../lib/fileRoutes';
import { getPref, listFiles, setPref, type WorkspaceFile } from '../lib/storage';
import { formatDate, uid } from '../lib/utils';
import {
  dateKey,
  dayLabel,
  EVENTS_KEY,
  TASKS_KEY,
  type YugaEvent,
  type YugaTask,
} from '../yuga/types';
import { MailClient } from '../mail/MailClient';
import { GraphView } from '../yuga/GraphView';
import { tr } from '../lib/i18n';

type Section = 'graph' | 'calendar' | 'tasks' | 'databases' | 'mail';

const SECTION_IDS: Section[] = ['graph', 'calendar', 'tasks', 'databases', 'mail'];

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
  const active = SECTION_IDS.includes(section as Section) ? (section as Section) : 'calendar';

  return (
    <main className={`yuga-page ${active === 'graph' ? 'is-graph' : ''}`}>
      <div className="yuga-main">
        {active === 'graph' && <GraphView />}
        {active === 'calendar' && <CalendarView />}
        {active === 'tasks' && <TasksView />}
        {active === 'databases' && <DatabasesView onNavigate={navigate} />}
        {active === 'mail' && <MailClient />}
      </div>
    </main>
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
            title={tr('Nächster Monat')}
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
            {tr('Heute')}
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
            placeholder={tr('Termin hinzufügen …')}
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
          <p className="yuga-muted">{tr('Keine Termine an diesem Tag.')}</p>
        ) : (
          <div className="yuga-event-list">
            {selectedEvents.map((event) => (
              <div key={event.id} className="yuga-event-row">
                <span className="yuga-event-dot" />
                <span className="truncate">{event.title}</span>
                <button
                  className="iconbtn"
                  title={tr('Termin löschen')}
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
            {tr('Alle')}
          </button>
        </div>
      </div>
      <div className="yuga-task-add">
        <input
          className="field"
          placeholder={tr('Neue Aufgabe …')}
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
          {tasks.length === 0 ? tr('Noch keine Aufgaben.') : tr('Nichts offen.')}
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
                title={tr('Aufgabe löschen')}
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
            placeholder={tr('Datensätze filtern …')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      {files === null ? (
        <p className="yuga-muted">{tr('Lädt …')}</p>
      ) : (
        <div className="yuga-table-wrap">
          <table className="yuga-table">
            <thead>
              <tr>
                <th>{tr('Name')}</th>
                <th>App</th>
                <th>{tr('Typ')}</th>
                <th>{tr('Größe')}</th>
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
                        title={tr('Öffnen')}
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
                    {tr('Keine Datensätze.')}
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
