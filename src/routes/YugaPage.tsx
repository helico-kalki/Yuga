import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Check,
  CheckSquare,
  Database,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { appById } from '../lib/apps';
import { filePath } from '../lib/fileRoutes';
import {
  listFiles,
  listFolders,
  trashFile,
  type WorkspaceFile,
  type WorkspaceFolder,
} from '../lib/storage';
import { formatDate, uid } from '../lib/utils';
import { ContextMenu } from '../components/ContextMenu';
import type { TaskData, YugaTask } from '../yuga/types';
import {
  createTask,
  isAppointmentFile,
  isTaskFile,
  loadTaskFiles,
  type TaskFile,
  migrateYugaRecords,
  saveTask,
  taskFromFile,
  trashTask,
} from '../yuga/records';
import { MailClient } from '../mail/MailClient';
import { GraphView } from '../yuga/GraphView';
import { CalendarApp } from '../yuga/CalendarApp';
import { tr } from '../lib/i18n';

type Section = 'graph' | 'calendar' | 'tasks' | 'databases' | 'mail';

const SECTION_IDS: Section[] = ['graph', 'calendar', 'tasks', 'databases', 'mail'];

export function YugaPage() {
  const { section } = useParams<{ section?: string }>();
  const navigate = useNavigate();
  const active = SECTION_IDS.includes(section as Section) ? (section as Section) : 'calendar';

  return (
    <main className={`yuga-page ${active === 'graph' ? 'is-graph' : ''}`}>
      <div className="yuga-main">
        {active === 'graph' && <GraphView />}
        {active === 'calendar' && <CalendarApp />}
        {active === 'tasks' && <TasksView />}
        {active === 'databases' && <DatabasesView onNavigate={navigate} />}
        {active === 'mail' && <MailClient />}
      </div>
    </main>
  );
}

const TASK_ICONS = ['', '📌', '⭐', '📞', '✉️', '🛒', '🏋️', '📚', '💡', '🏠', '💼', '❤️'];
const TASK_COLORS = [
  '#4a7bd0',
  '#c9694a',
  '#3d8f6d',
  '#8a6bc0',
  '#c99b2e',
  '#c0507a',
  '#4a8fa8',
  '#7b8794',
];

const dueLabel = (task: YugaTask) => {
  if (!task.dueDate) return '';
  const day = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: 'short' }).format(
    new Date(`${task.dueDate}T12:00:00`),
  );
  return task.dueTime ? `${day}, ${task.dueTime}` : day;
};

function TasksView() {
  const [tasks, setTasks] = useState<YugaTask[]>([]);
  const [title, setTitle] = useState('');
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<YugaTask | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; task: YugaTask } | null>(null);

  useEffect(() => {
    let alive = true;
    const reload = async () => {
      await migrateYugaRecords();
      const files = await loadTaskFiles();
      if (!alive) return;
      setTasks(files.map(taskFromFile));
    };
    void reload();
    const onChange = () => void reload();
    window.addEventListener('yuga:files-changed', onChange);
    return () => {
      alive = false;
      window.removeEventListener('yuga:files-changed', onChange);
    };
  }, []);

  const shown = filter === 'open' ? tasks.filter((task) => !task.done) : tasks;
  const open = tasks.filter((task) => !task.done).length;

  const addTask = () => {
    const text = title.trim();
    if (!text) return;
    setTitle('');
    void createTask(text);
  };

  const toggle = (task: YugaTask) => void saveTask({ ...task, done: !task.done });

  const openEditor = (task: YugaTask) => {
    setEditingId(task.id);
    setDraft({ ...task });
  };

  const patchDraft = (patch: Partial<YugaTask>) =>
    setDraft((current) => (current ? { ...current, ...patch } : current));

  const saveEditor = () => {
    if (!draft) return;
    const cleaned = { ...draft, title: draft.title.trim() || tr('Aufgabe') };
    setEditingId(null);
    setDraft(null);
    void saveTask(cleaned);
  };

  const removeTask = (id: string) => {
    setTasks((current) => current.filter((task) => task.id !== id));
    if (editingId === id) {
      setEditingId(null);
      setDraft(null);
    }
    void trashTask(id);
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
          <Plus size={13} /> {tr('Hinzufügen')}
        </button>
      </div>
      {shown.length === 0 ? (
        <p className="yuga-muted">
          {tasks.length === 0 ? tr('Noch keine Aufgaben.') : tr('Nichts offen.')}
        </p>
      ) : (
        <div className="yuga-task-list">
          {shown.map((task) => (
            <div key={task.id}>
              <div
                className={`yuga-task ${task.done ? 'done' : ''}`}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setMenu({ x: event.clientX, y: event.clientY, task });
                }}
              >
                <button
                  className={`yuga-check-btn ${task.done ? 'checked' : ''}`}
                  style={{
                    borderColor: task.color,
                    background: task.done ? task.color : 'transparent',
                  }}
                  onClick={() => toggle(task)}
                  aria-label={task.done ? 'Als offen markieren' : 'Als erledigt markieren'}
                >
                  {task.done && <Check />}
                </button>
                {task.icon && <span className="yuga-task-icon">{task.icon}</span>}
                <button className="yuga-task-title" onClick={() => openEditor(task)}>
                  {task.title}
                </button>
                {dueLabel(task) && (
                  <span className="yuga-task-due mono" style={{ color: task.color || undefined }}>
                    {dueLabel(task)}
                  </span>
                )}
                {task.notes?.trim() && (
                  <span className="yuga-task-note truncate" title={task.notes}>
                    {task.notes}
                  </span>
                )}
                <button
                  className="iconbtn"
                  title={tr('Aufgabe bearbeiten')}
                  onClick={() => openEditor(task)}
                >
                  <Pencil size={11} />
                </button>
                <button
                  className="iconbtn"
                  title={tr('Aufgabe löschen')}
                  onClick={() => removeTask(task.id)}
                >
                  <Trash2 />
                </button>
              </div>
              {editingId === task.id && draft && (
                <div className="yuga-task-editor">
                  <div className="yuga-editor-field">
                    <span>{tr('Titel')}</span>
                    <input
                      className="field"
                      autoFocus
                      value={draft.title}
                      onChange={(event) => patchDraft({ title: event.target.value })}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') saveEditor();
                        if (event.key === 'Escape') {
                          setEditingId(null);
                          setDraft(null);
                        }
                      }}
                    />
                  </div>
                  <div className="yuga-editor-row">
                    <div className="yuga-editor-field">
                      <span>{tr('Fällig am')}</span>
                      <input
                        className="field"
                        type="date"
                        value={draft.dueDate ?? ''}
                        onChange={(event) => patchDraft({ dueDate: event.target.value })}
                      />
                    </div>
                    <div className="yuga-editor-field">
                      <span>{tr('Uhrzeit')}</span>
                      <input
                        className="field"
                        type="time"
                        value={draft.dueTime ?? ''}
                        onChange={(event) => patchDraft({ dueTime: event.target.value })}
                      />
                    </div>
                  </div>
                  <div className="yuga-editor-field">
                    <span>{tr('Symbol')}</span>
                    <div className="yuga-icon-grid">
                      {TASK_ICONS.map((icon) => (
                        <button
                          key={icon || 'none'}
                          className={`yuga-icon-btn ${(draft.icon ?? '') === icon ? 'on' : ''}`}
                          title={icon || tr('Ohne Symbol')}
                          onClick={() => patchDraft({ icon })}
                        >
                          {icon || '–'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="yuga-editor-field">
                    <span>{tr('Farbe')}</span>
                    <div className="yuga-swatches">
                      <button
                        className={`yuga-swatch ${draft.color ? '' : 'on'}`}
                        title={tr('Ohne Farbe')}
                        onClick={() => patchDraft({ color: undefined })}
                      >
                        <X size={10} />
                      </button>
                      {TASK_COLORS.map((color) => (
                        <button
                          key={color}
                          className={`yuga-swatch ${draft.color === color ? 'on' : ''}`}
                          style={{ background: color }}
                          onClick={() => patchDraft({ color })}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="yuga-editor-field">
                    <span>{tr('Notizen')}</span>
                    <textarea
                      className="field"
                      rows={3}
                      value={draft.notes ?? ''}
                      placeholder={tr('Notizen zur Aufgabe …')}
                      onChange={(event) => patchDraft({ notes: event.target.value })}
                    />
                  </div>
                  <div className="yuga-editor-actions">
                    <button
                      className="btn ghost sm"
                      title={tr('Aufgabe löschen')}
                      onClick={() => removeTask(task.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                    <span className="spacer" />
                    <button
                      className="btn sm"
                      onClick={() => {
                        setEditingId(null);
                        setDraft(null);
                      }}
                    >
                      {tr('Abbrechen')}
                    </button>
                    <button
                      className="btn primary sm"
                      onClick={saveEditor}
                      disabled={!draft.title.trim()}
                    >
                      <Check size={12} /> {tr('Speichern')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            {
              id: 'edit',
              label: tr('Bearbeiten'),
              icon: <Pencil size={12} />,
              onSelect: () => openEditor(menu.task),
            },
            {
              id: 'toggle',
              label: menu.task.done ? tr('Als offen markieren') : tr('Erledigt'),
              icon: <Check size={12} />,
              onSelect: () => toggle(menu.task),
            },
            {
              id: 'duplicate',
              label: tr('Duplizieren'),
              icon: <Plus size={12} />,
              onSelect: () => {
                void createTask(`${menu.task.title} (${tr('Kopie')})`);
              },
            },
            {
              id: 'delete',
              label: tr('Löschen'),
              icon: <Trash2 size={12} />,
              danger: true,
              onSelect: () => removeTask(menu.task.id),
            },
          ]}
        />
      )}
    </section>
  );
}

type DbTab = 'tasks' | 'appointments' | 'docs' | 'calendars';

function DatabasesView({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [files, setFiles] = useState<WorkspaceFile[] | null>(null);
  const [folders, setFolders] = useState<WorkspaceFolder[]>([]);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<DbTab>('tasks');
  const [sort, setSort] = useState<'name' | 'updated'>('updated');
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    file?: WorkspaceFile;
    folder?: WorkspaceFolder;
  } | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const [nextFiles, nextFolders] = await Promise.all([listFiles(), listFolders()]);
      if (!alive) return;
      setFiles(nextFiles);
      setFolders(nextFolders);
    };
    void load();
    const onChange = () => void load();
    window.addEventListener('yuga:files-changed', onChange);
    window.addEventListener('yuga:folders-changed', onChange);
    return () => {
      alive = false;
      window.removeEventListener('yuga:files-changed', onChange);
      window.removeEventListener('yuga:folders-changed', onChange);
    };
  }, []);

  const all = files ?? [];
  const tasks = all.filter(isTaskFile);
  const appointments = all.filter(isAppointmentFile);
  const docs = all.filter((file) => file.app === 'text' || file.app === 'canvas');
  const calendars = folders.filter((folder) => folder.kind === 'calendar');

  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (...values: (string | undefined)[]) => {
    if (!tokens.length) return true;
    const haystack = values.filter(Boolean).join(' ').toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  };

  const calendarName = (id?: string | null) =>
    calendars.find((folder) => folder.id === id)?.name ?? '—';
  const bySort = <T extends { name: string; updatedAt: number }>(rows: T[]) =>
    [...rows].sort((a, b) =>
      sort === 'name' ? a.name.localeCompare(b.name, 'de') : b.updatedAt - a.updatedAt,
    );

  const shownTasks = bySort(
    tasks.filter((file) =>
      matches(file.name, file.data.notes, file.data.dueDate, file.data.dueTime),
    ),
  );
  const shownAppointments = bySort(
    appointments.filter((file) =>
      matches(
        file.name,
        file.data.notes,
        file.data.date,
        file.data.start,
        calendarName(file.folderId),
      ),
    ),
  );
  const shownDocs = bySort(
    docs.filter((file) => matches(file.name, file.kind, appById(file.app)?.name)),
  );
  const shownCalendars = [...calendars].sort((a, b) =>
    sort === 'name'
      ? a.name.localeCompare(b.name, 'de')
      : b.updatedAt - a.updatedAt,
  );

  const countFor = (id: DbTab) =>
    id === 'tasks'
      ? tasks.length
      : id === 'appointments'
        ? appointments.length
        : id === 'docs'
          ? docs.length
          : calendars.length;

  const openFile = (file: WorkspaceFile) => {
    const path = filePath(file);
    if (path) onNavigate(path);
  };

  return (
    <section className="yuga-panel yuga-databases">
      <div className="yuga-panel-head">
        <span className="yuga-panel-title">
          <Database size={13} /> {tr('Datenbank')}
        </span>
        <div className="yuga-db-tools">
          <button
            className={`btn ghost sm ${sort === 'updated' ? 'on' : ''}`}
            onClick={() => setSort('updated')}
          >
            {tr('Zuletzt bearbeitet')}
          </button>
          <button
            className={`btn ghost sm ${sort === 'name' ? 'on' : ''}`}
            onClick={() => setSort('name')}
          >
            {tr('Name A–Z')}
          </button>
          <div className="search" style={{ position: 'relative', width: 220 }}>
            <Search
              size={13}
              style={{ position: 'absolute', left: 9, top: 9, color: 'var(--muted)' }}
            />
            <input
              className="field"
              style={{ paddingLeft: 28 }}
              placeholder={tr('Datensätze durchsuchen …')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="yuga-db-tabs">
        {(
          [
            ['tasks', 'Aufgaben'],
            ['appointments', 'Termine'],
            ['docs', 'Dokumente'],
            ['calendars', 'Kalender'],
          ] as [DbTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            className={`yuga-db-tab ${tab === id ? 'active' : ''}`}
            onClick={() => setTab(id)}
          >
            {tr(label)}
            <span className="mono">{countFor(id)}</span>
          </button>
        ))}
      </div>

      {files === null ? (
        <p className="yuga-muted">{tr('Lädt …')}</p>
      ) : (
        <div className="yuga-table-wrap">
          <table className="yuga-table">
            {tab === 'tasks' && (
              <>
                <thead>
                  <tr>
                    <th />
                    <th>{tr('Aufgabe')}</th>
                    <th>{tr('Fällig')}</th>
                    <th>{tr('Notizen')}</th>
                    <th>{tr('Aktualisiert')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {shownTasks.map((file) => (
                    <tr
                      key={file.id}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        setMenu({ x: event.clientX, y: event.clientY, file });
                      }}
                    >
                      <td>
                        <button
                          className={`yuga-check-btn ${file.data.done ? 'checked' : ''}`}
                          aria-label={stepDone(file)}
                          onClick={() => {
                            const task = taskFromFile(file);
                            void saveTask({ ...task, done: !task.done });
                          }}
                        >
                          {file.data.done && <Check size={9} />}
                        </button>
                      </td>
                      <td className="yuga-td-name">
                        {file.data.icon ? `${file.data.icon} ` : ''}
                        {file.name}
                      </td>
                      <td className="mono">
                        {file.data.dueDate
                          ? `${file.data.dueDate}${file.data.dueTime ? ` ${file.data.dueTime}` : ''}`
                          : '—'}
                      </td>
                      <td className="truncate">{file.data.notes || '—'}</td>
                      <td className="mono">{formatDate(file.updatedAt)}</td>
                      <td>
                        <button
                          className="iconbtn"
                          title={tr('Öffnen')}
                          onClick={() => onNavigate('/yuga/tasks')}
                        >
                          <ArrowUpRight />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!shownTasks.length && (
                    <tr>
                      <td colSpan={6} className="yuga-muted">
                        {tr('Keine Aufgaben.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </>
            )}

            {tab === 'appointments' && (
              <>
                <thead>
                  <tr>
                    <th>{tr('Datum')}</th>
                    <th>{tr('Zeit')}</th>
                    <th>{tr('Termin')}</th>
                    <th>{tr('Kalender')}</th>
                    <th>{tr('Aktualisiert')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {shownAppointments.map((file) => (
                    <tr
                      key={file.id}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        setMenu({ x: event.clientX, y: event.clientY, file });
                      }}
                    >
                      <td className="mono">{file.data.date}</td>
                      <td className="mono">
                        {file.data.start
                          ? `${file.data.start}${file.data.duration ? ` · ${file.data.duration} min` : ''}`
                          : tr('ganztägig')}
                      </td>
                      <td className="yuga-td-name">
                        {file.data.icon ? `${file.data.icon} ` : ''}
                        {file.name}
                      </td>
                      <td>
                        <span
                          className="dot"
                          style={{
                            background:
                              calendars.find((folder) => folder.id === file.folderId)?.iconColor ||
                              'var(--accent)',
                          }}
                        />
                        {calendarName(file.folderId)}
                      </td>
                      <td className="mono">{formatDate(file.updatedAt)}</td>
                      <td>
                        <button
                          className="iconbtn"
                          title={tr('Öffnen')}
                          onClick={() => onNavigate('/yuga/calendar')}
                        >
                          <ArrowUpRight />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!shownAppointments.length && (
                    <tr>
                      <td colSpan={6} className="yuga-muted">
                        {tr('Keine Termine.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </>
            )}

            {tab === 'docs' && (
              <>
                <thead>
                  <tr>
                    <th>{tr('Name')}</th>
                    <th>App</th>
                    <th>{tr('Aktualisiert')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {shownDocs.map((file) => (
                    <tr
                      key={file.id}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        setMenu({ x: event.clientX, y: event.clientY, file });
                      }}
                    >
                      <td className="yuga-td-name">{file.name}</td>
                      <td>{appById(file.app)?.name ?? file.app}</td>
                      <td className="mono">{formatDate(file.updatedAt)}</td>
                      <td>
                        <button
                          className="iconbtn"
                          title={tr('Öffnen')}
                          onClick={() => openFile(file)}
                        >
                          <ArrowUpRight />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!shownDocs.length && (
                    <tr>
                      <td colSpan={4} className="yuga-muted">
                        {tr('Keine Dokumente.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </>
            )}

            {tab === 'calendars' && (
              <>
                <thead>
                  <tr>
                    <th>{tr('Kalender')}</th>
                    <th>{tr('Termine')}</th>
                    <th>{tr('Aktualisiert')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {shownCalendars.map((folder) => {
                    const count = appointments.filter(
                      (file) => file.folderId === folder.id,
                    ).length;
                    return (
                      <tr
                        key={folder.id}
                        onContextMenu={(event) => {
                          event.preventDefault();
                          setMenu({ x: event.clientX, y: event.clientY, folder });
                        }}
                      >
                        <td className="yuga-td-name">
                          <span
                            className="dot"
                            style={{ background: folder.iconColor || 'var(--accent)' }}
                          />
                          {folder.name}
                        </td>
                        <td className="mono">{count}</td>
                        <td className="mono">{formatDate(folder.updatedAt)}</td>
                        <td>
                          <button
                            className="iconbtn"
                            title={tr('Öffnen')}
                            onClick={() => onNavigate('/yuga/calendar')}
                          >
                            <ArrowUpRight />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {!shownCalendars.length && (
                    <tr>
                      <td colSpan={4} className="yuga-muted">
                        {tr('Keine Kalender.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </>
            )}
          </table>
        </div>
      )}

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            {
              id: 'open',
              label: tr('Öffnen'),
              icon: <ArrowUpRight size={12} />,
              onSelect: () => {
                if (menu.folder) {
                  onNavigate('/yuga/calendar');
                  return;
                }
                if (!menu.file) return;
                if (menu.file.app === 'yuga') {
                  onNavigate(menu.file.kind === 'task' ? '/yuga/tasks' : '/yuga/calendar');
                } else {
                  openFile(menu.file);
                }
              },
            },
            ...(menu.file?.kind === 'task'
              ? [
                  {
                    id: 'toggle',
                    label: (menu.file as TaskFile).data.done
                      ? tr('Als offen markieren')
                      : tr('Erledigt'),
                    icon: <Check size={12} />,
                    onSelect: () => {
                      const file = menu.file as TaskFile;
                      void saveTask({
                        ...taskFromFile(file),
                        done: !file.data.done,
                      });
                    },
                  },
                ]
              : []),
            ...(menu.file
              ? [
                  {
                    id: 'delete',
                    label: tr('Löschen'),
                    icon: <Trash2 size={12} />,
                    danger: true,
                    onSelect: () => {
                      if (menu.file) void trashFile(menu.file.id);
                    },
                  },
                ]
              : []),
          ]}
        />
      )}
    </section>
  );
}

const stepDone = (file: WorkspaceFile<TaskData>) =>
  file.data.done ? 'Als offen markieren' : 'Als erledigt markieren';

