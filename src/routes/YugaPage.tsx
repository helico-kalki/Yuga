import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Check,
  CheckSquare,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { ContextMenu } from '../components/ContextMenu';
import type { YugaTask } from '../yuga/types';
import {
  createTask,
  loadTaskFiles,
  migrateYugaRecords,
  saveTask,
  taskFromFile,
  trashTask,
} from '../yuga/records';
import { DatabasesApp, DbChip } from '../yuga/DatabasesApp';
import {
  categoryTables,
  loadDatabases,
  onDatabasesChanged,
  taskCategory,
  type DbTable,
  type YugaDatabase,
} from '../yuga/databases';
import { MailClient } from '../mail/MailClient';
import { GraphView } from '../yuga/GraphView';
import { CalendarApp } from '../yuga/CalendarApp';
import { normalizeRecordIcon, RECORD_ICON_MAP, RecordIcon } from '../lib/recordIcons';
import { tr } from '../lib/i18n';

type Section = 'graph' | 'calendar' | 'tasks' | 'databases' | 'mail';

const SECTION_IDS: Section[] = ['graph', 'calendar', 'tasks', 'databases', 'mail'];

export function YugaPage() {
  const { section } = useParams<{ section?: string }>();
  const navigate = useNavigate();
  const active = SECTION_IDS.includes(section as Section) ? (section as Section) : 'calendar';

  return (
    <main className={`yuga-page ${active === 'graph' ? 'is-graph' : ''}${active === 'mail' ? ' is-mail' : ''}`}>
      <div className="yuga-main">
        {active === 'graph' && <GraphView />}
        {active === 'calendar' && <CalendarApp />}
        {active === 'tasks' && <TasksView />}
        {active === 'databases' && <DatabasesApp onNavigate={navigate} />}
        {active === 'mail' && <MailClient />}
      </div>
    </main>
  );
}

const TASK_ICONS = [
  '',
  'pin',
  'star',
  'phone',
  'mail',
  'shopping-cart',
  'dumbbell',
  'library',
  'lightbulb',
  'home',
  'briefcase',
  'heart',
];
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
  const [view, setView] = useState<'list' | 'board'>('list');
  const [databases, setDatabases] = useState<YugaDatabase[]>([]);
  const [catTableId, setCatTableId] = useState('');
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dropColumn, setDropColumn] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const reload = async () => {
      await migrateYugaRecords();
      const files = await loadTaskFiles();
      const nextDatabases = await loadDatabases();
      if (!alive) return;
      setTasks(files.map(taskFromFile));
      setDatabases(nextDatabases);
    };
    void reload();
    const onChange = () => void reload();
    const offDatabases = onDatabasesChanged(onChange);
    window.addEventListener('yuga:files-changed', onChange);
    return () => {
      alive = false;
      offDatabases();
      window.removeEventListener('yuga:files-changed', onChange);
    };
  }, []);

  const shown = filter === 'open' ? tasks.filter((task) => !task.done) : tasks;
  const open = tasks.filter((task) => !task.done).length;
  const catTables = categoryTables(databases, 'tasks');
  const catTable: DbTable | null =
    catTables.find((item) => item.table.id === catTableId)?.table ??
    catTables[0]?.table ??
    null;

  const setTaskCategory = (task: YugaTask, table: DbTable, entryId: string | null) => {
    const cats = { ...(task.cats ?? {}) };
    if (entryId) cats[table.id] = entryId;
    else delete cats[table.id];
    void saveTask({ ...task, cats });
  };

  const boardColumns: { id: string | null; entry?: DbTable['entries'][number] }[] =
    catTable
      ? [
          ...catTable.entries.map((entry) => ({ id: entry.id as string | null, entry })),
          { id: null },
        ]
      : [];

  const onDropTask = (targetEntryId: string | null) => {
    if (!catTable || !dragTaskId) return;
    const task = tasks.find((item) => item.id === dragTaskId);
    setDragTaskId(null);
    setDropColumn(null);
    if (task) setTaskCategory(task, catTable, targetEntryId);
  };

  const addTask = () => {
    const text = title.trim();
    if (!text) return;
    setTitle('');
    void createTask(text);
  };

  const toggle = (task: YugaTask) => void saveTask({ ...task, done: !task.done });

  const openEditor = (task: YugaTask) => {
    setEditingId(task.id);
    setDraft({ ...task, icon: normalizeRecordIcon(task.icon) });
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
        <div className="yuga-segment">
          <button
            className={view === 'list' ? 'active' : ''}
            onClick={() => setView('list')}
            title={tr('Liste')}
          >
            <List size={11} />
          </button>
          <button
            className={view === 'board' ? 'active' : ''}
            onClick={() => setView('board')}
            title={tr('Kanban')}
          >
            <LayoutGrid size={11} />
          </button>
        </div>
        {view === 'board' && catTables.length > 1 && (
          <select
            className="field db-kanban-select"
            value={catTable?.id ?? ''}
            onChange={(event) => setCatTableId(event.target.value)}
            title={tr('Sortierkategorie')}
          >
            {catTables.map(({ table }) => (
              <option key={table.id} value={table.id}>
                {table.name}
              </option>
            ))}
          </select>
        )}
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
      {view === 'board' ? (
        !catTable ? (
          <p className="yuga-muted">
            {tr(
              'Aktiviere in einer Datenbank-Tabelle „Aufgaben“, um ihre Einträge als Kanban-Spalten zu nutzen.',
            )}
          </p>
        ) : (
          <div className="db-kanban">
            {boardColumns.map((column) => {
              const columnTasks = shown.filter(
                (task) => (taskCategory(task.cats, catTable)?.id ?? null) === column.id,
              );
              const columnKey = column.id ?? 'none';
              return (
                <div
                  key={columnKey}
                  className={`db-kanban-col ${dropColumn === columnKey ? 'over' : ''}`}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDropColumn(columnKey);
                  }}
                  onDragLeave={() => setDropColumn(null)}
                  onDrop={(event) => {
                    event.preventDefault();
                    onDropTask(column.id);
                  }}
                >
                  <div className="db-kanban-col-head">
                    {column.entry ? (
                      <DbChip entry={column.entry} small />
                    ) : (
                      <span className="db-kanban-none">{tr('Ohne Kategorie')}</span>
                    )}
                    <span className="mono">{columnTasks.length}</span>
                  </div>
                  {columnTasks.map((task) => (
                    <div
                      key={task.id}
                      className={`db-kanban-card ${task.done ? 'done' : ''} ${
                        dragTaskId === task.id ? 'dragging' : ''
                      }`}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData('text/plain', task.id);
                        event.dataTransfer.effectAllowed = 'move';
                        setDragTaskId(task.id);
                      }}
                      onDragEnd={() => {
                        setDragTaskId(null);
                        setDropColumn(null);
                      }}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        setMenu({ x: event.clientX, y: event.clientY, task });
                      }}
                    >
                      <div className="db-kanban-card-top">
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
                        {task.icon && (
                          <span className="yuga-task-icon">
                            <RecordIcon icon={task.icon} size={12} />
                          </span>
                        )}
                        <button
                          className="db-kanban-card-title"
                          onClick={() => openEditor(task)}
                        >
                          {task.title}
                        </button>
                      </div>
                      {dueLabel(task) && (
                        <span
                          className="yuga-task-due mono"
                          style={{ color: task.color || undefined }}
                        >
                          {dueLabel(task)}
                        </span>
                      )}
                      {task.notes?.trim() && (
                        <span className="db-kanban-note truncate">{task.notes}</span>
                      )}
                    </div>
                  ))}
                  {columnTasks.length === 0 && (
                    <p className="db-kanban-empty">{tr('Leer')}</p>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : shown.length === 0 ? (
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
                {task.icon && (
                  <span className="yuga-task-icon">
                    <RecordIcon icon={task.icon} size={12} />
                  </span>
                )}
                <button className="yuga-task-title" onClick={() => openEditor(task)}>
                  {task.title}
                </button>
                {dueLabel(task) && (
                  <span className="yuga-task-due mono" style={{ color: task.color || undefined }}>
                    {dueLabel(task)}
                  </span>
                )}
                {catTables.map(({ table: categoryTable }) => (
                  <DbChip
                    key={categoryTable.id}
                    entry={taskCategory(task.cats, categoryTable)}
                    small
                  />
                ))}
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
                          title={icon ? tr(RECORD_ICON_MAP[icon]?.label ?? icon) : tr('Ohne Symbol')}
                          onClick={() => patchDraft({ icon })}
                        >
                          {icon ? <RecordIcon icon={icon} size={14} /> : '–'}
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

