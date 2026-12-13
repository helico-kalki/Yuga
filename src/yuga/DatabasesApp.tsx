import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  Database,
  FileText,
  Grid2x2,
  Image as ImageIcon,
  LayoutList,
  Link2,
  List,
  Plus,
  Search,
  Settings2,
  Table2,
  Tag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  listFiles,
  type WorkspaceFile,
} from '../lib/storage';
import { appById } from '../lib/apps';
import { normalizeRecordIcon, RECORD_ICON_MAP, RecordIcon } from '../lib/recordIcons';
import { filePath } from '../lib/fileRoutes';
import { tr } from '../lib/i18n';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  addEntry,
  categoryMetaKey,
  createDatabase,
  createTable,
  DB_COLORS,
  DB_ICONS,
  deleteDatabase,
  deleteTable,
  ensureCollectionsDatabase,
  ensureDatabaseFolders,
  entryValue,
  findTable,
  loadDatabases,
  onDatabasesChanged,
  patchEntry,
  patchTable,
  removeEntry,
  saveDatabases,
  setEntryConnections,
  TABLE_TEMPLATES,
  templateById,
  updateDatabase,
  type DbEntry,
  type DbField,
  type DbTable,
  type DbView,
  type TableTemplate,
  type YugaDatabase,
} from './databases';

/* ------------------------------------------------------------------ */
/* small pieces                                                       */
/* ------------------------------------------------------------------ */

export function DbChip({
  entry,
  small,
}: {
  entry?: DbEntry;
  small?: boolean;
}) {
  if (!entry) return null;
  return (
    <span
      className={`db-chip ${small ? 'sm' : ''}`}
      style={{
        color: entry.color ?? 'var(--fg)',
        borderColor: entry.color ? `${entry.color}66` : undefined,
        background: entry.color ? `${entry.color}1a` : undefined,
      }}
    >
      {entry.icon && (
        <span className="db-chip-icon">
          <RecordIcon icon={entry.icon} size={10} />
        </span>
      )}
      {entry.name}
    </span>
  );
}

function IconGrid({
  value,
  onChange,
}: {
  value?: string;
  onChange: (icon: string) => void;
}) {
  return (
    <div className="db-icon-grid">
      {DB_ICONS.map((icon) => (
        <button
          key={icon || 'none'}
          type="button"
          className={`db-icon-btn ${(normalizeRecordIcon(value) ?? '') === icon ? 'on' : ''}`}
          title={icon ? tr(RECORD_ICON_MAP[icon]?.label ?? icon) : tr('Ohne Symbol')}
          onClick={() => onChange(icon)}
        >
          {icon ? <RecordIcon icon={icon} size={14} /> : '–'}
        </button>
      ))}
    </div>
  );
}

function ColorGrid({
  value,
  onChange,
}: {
  value?: string;
  onChange: (color: string) => void;
}) {
  return (
    <div className="db-colors">
      <button
        type="button"
        className={`db-color none ${value ? '' : 'on'}`}
        title={tr('Ohne Farbe')}
        onClick={() => onChange('')}
      >
        <X size={10} />
      </button>
      {DB_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          className={`db-color ${value === color ? 'on' : ''}`}
          style={{ background: color }}
          title={color}
          onClick={() => onChange(color)}
        />
      ))}
    </div>
  );
}

/** Editable image value stored as a data URL. */
function ImageValue({
  value,
  round,
  onChange,
}: {
  value: string;
  round?: boolean;
  onChange: (value: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={`db-image-value ${round ? 'round' : ''}`}>
      {value ? (
        <img src={value} alt="" className={round ? 'round' : ''} />
      ) : (
        <span className="db-image-placeholder">
          {round ? <User size={16} /> : <ImageIcon size={16} />}
        </span>
      )}
      <div className="db-image-actions">
        <button type="button" className="btn ghost sm" onClick={() => input.current?.click()}>
          {tr('Bild wählen')}
        </button>
        {value && (
          <button type="button" className="btn ghost sm" onClick={() => onChange('')}>
            {tr('Entfernen')}
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => onChange(String(reader.result ?? ''));
          reader.readAsDataURL(file);
        }}
      />
    </div>
  );
}

function fileLabel(file: WorkspaceFile) {
  return `${file.name} · ${appById(file.app)?.name ?? file.app}`;
}

/* ------------------------------------------------------------------ */
/* app                                                                */
/* ------------------------------------------------------------------ */

export function DatabasesApp({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [databases, setDatabases] = useState<YugaDatabase[] | null>(null);
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [databaseId, setDatabaseId] = useState<string | null>(null);
  const [tableId, setTableId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [newDatabaseName, setNewDatabaseName] = useState<string | null>(null);
  const [templatePicker, setTemplatePicker] = useState(false);
  const [editorId, setEditorId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [newEntryName, setNewEntryName] = useState('');
  const [newFieldName, setNewFieldName] = useState('');
  const [newFieldType, setNewFieldType] = useState<DbField['type']>('text');
  const [pendingTableDelete, setPendingTableDelete] = useState<DbTable | null>(null);
  const [pendingDatabaseDelete, setPendingDatabaseDelete] = useState<YugaDatabase | null>(null);

  const load = async () => {
    /* A table needs a database, so the app keeps one ready. */
    await ensureCollectionsDatabase();
    const [nextDatabases, nextFiles] = await Promise.all([loadDatabases(), listFiles()]);
    setDatabases(nextDatabases);
    setFiles(nextFiles);
    void ensureDatabaseFolders(nextDatabases);
  };

  /** A table straight away: it goes into the collections database. */
  const startQuickTable = async () => {
    const target = await ensureCollectionsDatabase();
    setDatabases(await loadDatabases());
    setDatabaseId(target.id);
    setTableId(null);
    setQuery('');
    setTemplatePicker(true);
  };

  useEffect(() => {
    void load();
    const reload = () => void load();
    const off = onDatabasesChanged(reload);
    window.addEventListener('yuga:files-changed', reload);
    return () => {
      off();
      window.removeEventListener('yuga:files-changed', reload);
    };
  }, []);

  const database = databases?.find((item) => item.id === databaseId) ?? null;
  const found = tableId && databases ? findTable(databases, tableId) : null;
  const table = found?.table ?? null;
  const editorEntry =
    table && editorId ? table.entries.find((entry) => entry.id === editorId) ?? null : null;

  useEffect(() => {
    /* Leave a stale selection behind when its database/table disappears. */
    if (databases && databaseId && !databases.some((item) => item.id === databaseId)) {
      setDatabaseId(null);
      setTableId(null);
    }
  }, [databases, databaseId]);

  const commit = (next: YugaDatabase[]) => {
    setDatabases(next);
    void saveDatabases(next);
  };

  const patchDb = (patch: Partial<YugaDatabase>) => {
    if (!databases || !databaseId) return;
    commit(updateDatabase(databases, databaseId, patch));
  };

  const patchCurrentTable = (patch: Partial<DbTable>) => {
    if (!databases || !tableId) return;
    commit(patchTable(databases, tableId, patch));
  };

  const openTable = (id: string) => {
    setTableId(id);
    setSettingsOpen(false);
    setEditorId(null);
    setQuery('');
  };

  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (...values: (string | undefined)[]) => {
    if (!tokens.length) return true;
    const haystack = values.filter(Boolean).join(' ').toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  };

  /* ------------------------------- home ------------------------------- */

  if (!databases) {
    return (
      <section className="yuga-panel db-app">
        <p className="yuga-muted">{tr('Lädt …')}</p>
      </section>
    );
  }

  if (!database) {
    const shown = databases.filter((item) => matches(item.name));
    return (
      <section className="yuga-panel db-app">
        <div className="yuga-panel-head">
          <span className="yuga-panel-title">
            <Database size={13} /> {tr('Datenbanken')}
          </span>
          <div className="yuga-db-tools">
            <div className="search db-search">
              <Search size={13} />
              <input
                className="field"
                placeholder={tr('Datenbanken durchsuchen …')}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <button
              className="btn ghost sm"
              onClick={() => void startQuickTable()}
              title={tr('Tabelle anlegen, ohne vorher eine Datenbank zu bauen')}
            >
              <Plus size={12} /> {tr('Neue Tabelle')}
            </button>
            <button
              className="btn primary sm"
              onClick={() => setNewDatabaseName(newDatabaseName === null ? '' : null)}
            >
              <Plus size={12} /> {tr('Neue Datenbank')}
            </button>
          </div>
        </div>

        {newDatabaseName !== null && (
          <form
            className="db-create-row"
            onSubmit={(event) => {
              event.preventDefault();
              const name = newDatabaseName.trim();
              if (!name) return;
              void createDatabase(name).then((created) => {
                setNewDatabaseName(null);
                setDatabaseId(created.id);
                setTableId(null);
              });
            }}
          >
            <input
              className="field"
              autoFocus
              placeholder={tr('Name der Datenbank')}
              value={newDatabaseName}
              onChange={(event) => setNewDatabaseName(event.target.value)}
            />
            <button className="btn primary sm" type="submit" disabled={!newDatabaseName.trim()}>
              <Check size={12} /> {tr('Anlegen')}
            </button>
            <button className="btn ghost sm" type="button" onClick={() => setNewDatabaseName(null)}>
              {tr('Abbrechen')}
            </button>
          </form>
        )}

        {shown.length === 0 ? (
          <div className="db-empty">
            <Database size={26} />
            <p>{tr('Noch keine Datenbanken. Eine Datenbank ist ein Ordner für Tabellen.')}</p>
          </div>
        ) : (
          <div className="db-list">
            {shown.map((item) => (
              <div
                key={item.id}
                className="db-folder"
                role="button"
                tabIndex={0}
                onClick={() => {
                  setDatabaseId(item.id);
                  setTableId(null);
                  setQuery('');
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') setDatabaseId(item.id);
                }}
              >
                <span
                  className="db-folder-icon"
                  style={{
                    color: item.color ?? 'var(--accent)',
                    background: item.color ? `${item.color}1f` : undefined,
                  }}
                >
                  <RecordIcon icon={item.icon} fallback="database" size={16} />
                </span>
                <span className="db-folder-body">
                  <span className="db-folder-name">{item.name}</span>
                  <span className="db-folder-meta mono">
                    {item.tables.length}{' '}
                    {item.tables.length === 1 ? tr('Tabelle') : tr('Tabellen')}
                  </span>
                </span>
                <button
                  className="iconbtn"
                  title={tr('Datenbank löschen')}
                  onClick={(event) => {
                    event.stopPropagation();
                    setPendingDatabaseDelete(item);
                  }}
                >
                  <Trash2 />
                </button>
                <ChevronRight size={14} className="db-chevron" />
              </div>
            ))}
          </div>
        )}

        <ConfirmDialog
          open={pendingDatabaseDelete !== null}
          title={tr('Datenbank löschen')}
          message={tr('Die Datenbank und alle ihre Tabellen werden gelöscht.')}
          onCancel={() => setPendingDatabaseDelete(null)}
          onConfirm={() => {
            if (!pendingDatabaseDelete) return;
            commit(deleteDatabase(databases, pendingDatabaseDelete.id));
            setPendingDatabaseDelete(null);
          }}
        />
      </section>
    );
  }

  /* --------------------------- table list ---------------------------- */

  if (!table) {
    const shown = database.tables.filter((item) => matches(item.name));
    return (
      <section className="yuga-panel db-app">
        <div className="yuga-panel-head">
          <button className="iconbtn" title={tr('Zurück')} onClick={() => setDatabaseId(null)}>
            <ArrowLeft />
          </button>
          <span className="yuga-panel-title">
            <span className="db-title-icon">
              <RecordIcon icon={database.icon} fallback="database" size={15} />
            </span>
            {database.name}
          </span>
          <div className="yuga-db-tools">
            <div className="search db-search">
              <Search size={13} />
              <input
                className="field"
                placeholder={tr('Tabellen durchsuchen …')}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <button className="btn primary sm" onClick={() => setTemplatePicker(true)}>
              <Plus size={12} /> {tr('Neue Tabelle')}
            </button>
          </div>
        </div>

        {shown.length === 0 ? (
          <div className="db-empty">
            <FileText size={24} />
            <p>{tr('Diese Datenbank hat noch keine Tabellen.')}</p>
          </div>
        ) : (
          <div className="db-tables">
            {shown.map((item) => (
              <div
                key={item.id}
                className="db-table-card"
                role="button"
                tabIndex={0}
                onClick={() => openTable(item.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') openTable(item.id);
                }}
              >
                <span
                  className="db-table-icon"
                  style={{
                    color: item.color ?? 'var(--accent)',
                    background: item.color ? `${item.color}1f` : undefined,
                  }}
                >
                  <RecordIcon icon={item.icon} fallback="file-text" size={15} />
                </span>
                <span className="db-table-card-body">
                  <span className="db-table-card-name">{item.name}</span>
                  <span className="db-table-card-meta mono">
                    {item.entries.length}{' '}
                    {item.entries.length === 1 ? tr('Eintrag') : tr('Einträge')}
                  </span>
                  <span className="db-table-card-flags">
                    {item.sortInFiles && (
                      <span className="db-flag">
                        <Tag size={9} /> {tr('Dateien')}
                      </span>
                    )}
                    {item.sortInTasks && (
                      <span className="db-flag">
                        <Tag size={9} /> {tr('Aufgaben')}
                      </span>
                    )}
                    {item.template && (
                      <span className="db-flag muted">
                        {templateById(item.template)?.name ?? item.template}
                      </span>
                    )}
                  </span>
                </span>
                <button
                  className="iconbtn"
                  title={tr('Tabelle löschen')}
                  onClick={(event) => {
                    event.stopPropagation();
                    setPendingTableDelete(item);
                  }}
                >
                  <Trash2 />
                </button>
                <ChevronRight size={14} className="db-chevron" />
              </div>
            ))}
          </div>
        )}

        {templatePicker && (
          <TemplatePicker
            onClose={() => setTemplatePicker(false)}
            onPick={(template) => {
              const created = createTable(databases, database.id, template?.name ?? 'Tabelle', template);
              commit(created.databases);
              setTemplatePicker(false);
              openTable(created.table.id);
            }}
          />
        )}

        <ConfirmDialog
          open={pendingTableDelete !== null}
          title={tr('Tabelle löschen')}
          message={tr('Die Tabelle und alle ihre Einträge werden gelöscht.')}
          onCancel={() => setPendingTableDelete(null)}
          onConfirm={() => {
            if (!pendingTableDelete) return;
            commit(deleteTable(databases, pendingTableDelete.id));
            setPendingTableDelete(null);
          }}
        />
      </section>
    );
  }

  /* ----------------------------- table ------------------------------- */

  const entries = table.entries.filter((entry) =>
    matches(entry.name, ...Object.values(entry.values)),
  );

  const add = () => {
    const name = newEntryName.trim();
    const next = addEntry(databases, table.id, name || 'Neuer Eintrag');
    commit(next);
    setNewEntryName('');
  };

  const linkedFiles = (entry: DbEntry) =>
    entry.fileIds
      .map((id) => files.find((file) => file.id === id))
      .filter((file): file is WorkspaceFile => Boolean(file));

  return (
    <section className="yuga-panel db-app">
      <div className="yuga-panel-head db-table-head">
        <button className="iconbtn" title={tr('Zurück')} onClick={() => setTableId(null)}>
          <ArrowLeft />
        </button>
        <span
          className="db-table-icon sm"
          style={{
            color: table.color ?? 'var(--accent)',
            background: table.color ? `${table.color}1f` : undefined,
          }}
        >
          <RecordIcon icon={table.icon} fallback="file-text" size={14} />
        </span>
        <input
          className="db-title-input"
          value={table.name}
          aria-label={tr('Tabellenname')}
          onChange={(event) => patchCurrentTable({ name: event.target.value })}
        />
        <div className="yuga-db-tools">
          <div className="search db-search">
            <Search size={13} />
            <input
              className="field"
              placeholder={tr('Einträge durchsuchen …')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="db-view-switch">
            {(
              [
                ['list', List, 'Liste'],
                ['table', Table2, 'Tabelle'],
                ['grid', Grid2x2, 'Raster'],
              ] as [DbView, typeof List, string][]
            ).map(([id, Icon, label]) => (
              <button
                key={id}
                className={`iconbtn ${table.view === id ? 'active' : ''}`}
                title={tr(label)}
                aria-label={tr(label)}
                onClick={() => patchCurrentTable({ view: id })}
              >
                <Icon />
              </button>
            ))}
          </div>
          <button
            className={`btn ghost sm ${table.sortInFiles ? 'on' : ''}`}
            title={tr('Einträge als Sortierkategorie in Dateien anzeigen')}
            onClick={() => patchCurrentTable({ sortInFiles: !table.sortInFiles })}
          >
            <Tag size={11} /> {tr('Dateien')}
          </button>
          <button
            className={`btn ghost sm ${table.sortInTasks ? 'on' : ''}`}
            title={tr('Einträge als Sortierkategorie in Aufgaben anzeigen')}
            onClick={() => patchCurrentTable({ sortInTasks: !table.sortInTasks })}
          >
            <Tag size={11} /> {tr('Aufgaben')}
          </button>
          <button
            className={`iconbtn ${settingsOpen ? 'active' : ''}`}
            title={tr('Vorgaben und Felder')}
            onClick={() => setSettingsOpen((open) => !open)}
          >
            <Settings2 />
          </button>
        </div>
      </div>

      {settingsOpen && (
        <div className="db-settings">
          <div className="db-settings-block">
            <span className="db-label">{tr('Standard-Symbol')}</span>
            <IconGrid
              value={table.defaults.icon}
              onChange={(icon) => patchCurrentTable({ defaults: { ...table.defaults, icon } })}
            />
          </div>
          <div className="db-settings-block">
            <span className="db-label">{tr('Standard-Farbe')}</span>
            <ColorGrid
              value={table.defaults.color}
              onChange={(color) => patchCurrentTable({ defaults: { ...table.defaults, color } })}
            />
          </div>
          <div className="db-settings-block">
            <span className="db-label">{tr('Standard-Werte')}</span>
            {table.fields.length === 0 && (
              <p className="yuga-muted">{tr('Diese Tabelle hat noch keine Felder.')}</p>
            )}
            {table.fields.map((field) => (
              <div key={field.id} className="db-default-field">
                <span>{field.name}</span>
                <input
                  className="field"
                  value={table.defaults.values[field.name] ?? ''}
                  placeholder={tr('Standardwert')}
                  onChange={(event) =>
                    patchCurrentTable({
                      defaults: {
                        ...table.defaults,
                        values: {
                          ...table.defaults.values,
                          [field.name]: event.target.value,
                        },
                      },
                    })
                  }
                />
                <button
                  className="iconbtn"
                  title={tr('Feld löschen')}
                  onClick={() =>
                    patchCurrentTable({
                      fields: table.fields.filter((item) => item.id !== field.id),
                    })
                  }
                >
                  <Trash2 size={11} />
                </button>
              </div>
            ))}
            <form
              className="db-default-field"
              onSubmit={(event) => {
                event.preventDefault();
                const name = newFieldName.trim();
                if (!name) return;
                patchCurrentTable({
                  fields: [
                    ...table.fields,
                    { id: `fld_${Date.now().toString(36)}`, name, type: newFieldType },
                  ],
                });
                setNewFieldName('');
              }}
            >
              <input
                className="field"
                placeholder={tr('Neues Feld')}
                value={newFieldName}
                onChange={(event) => setNewFieldName(event.target.value)}
              />
              <select
                className="field"
                value={newFieldType}
                onChange={(event) => setNewFieldType(event.target.value as DbField['type'])}
              >
                <option value="text">{tr('Text')}</option>
                <option value="multiline">{tr('Mehrzeilig')}</option>
                <option value="image">{tr('Bild')}</option>
              </select>
              <button className="btn ghost sm" type="submit" disabled={!newFieldName.trim()}>
                <Plus size={11} />
              </button>
            </form>
          </div>
        </div>
      )}

      <div className="db-entry-add">
        <input
          className="field"
          placeholder={tr('Neuer Eintrag …')}
          value={newEntryName}
          onChange={(event) => setNewEntryName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') add();
          }}
        />
        <button className="btn primary sm" onClick={add}>
          <Plus size={12} /> {tr('Eintrag')}
        </button>
      </div>

      {entries.length === 0 ? (
        <div className="db-empty">
          <Tag size={22} />
          <p>{tr('Noch keine Einträge in dieser Tabelle.')}</p>
        </div>
      ) : table.view === 'table' ? (
        <div className="yuga-table-wrap">
          <table className="yuga-table db-table">
            <thead>
              <tr>
                <th>{tr('Eintrag')}</th>
                {table.fields.map((field) => (
                  <th key={field.id}>{field.name}</th>
                ))}
                <th>{tr('Verbindungen')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} onClick={() => setEditorId(entry.id)}>
                  <td className="yuga-td-name">
                    <span
                      className="db-entry-icon"
                      style={{
                        color: entry.color ?? 'var(--fg)',
                        background: entry.color ? `${entry.color}1f` : undefined,
                      }}
                    >
                      {entry.icon ? (
                        <RecordIcon icon={entry.icon} size={12} />
                      ) : (
                        '•'
                      )}
                    </span>
                    {entry.name}
                  </td>
                  {table.fields.map((field) => (
                    <td key={field.id} className="db-cell">
                      {field.type === 'image' ? (
                        entryValue(table, entry, field) ? (
                          <img
                            className={`db-cell-image ${field.round ? 'round' : ''}`}
                            src={entryValue(table, entry, field)}
                            alt=""
                          />
                        ) : (
                          <span className="yuga-muted">—</span>
                        )
                      ) : (
                        entryValue(table, entry, field) || <span className="yuga-muted">—</span>
                      )}
                    </td>
                  ))}
                  <td>
                    <span className="db-connection-count">
                      <Link2 size={10} /> {entry.fileIds.length}
                    </span>
                  </td>
                  <td>
                    <button
                      className="iconbtn"
                      title={tr('Eintrag löschen')}
                      onClick={(event) => {
                        event.stopPropagation();
                        commit(removeEntry(databases, table.id, entry.id));
                      }}
                    >
                      <Trash2 />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : table.view === 'grid' ? (
        <div className="db-grid">
          {entries.map((entry) => {
            const links = linkedFiles(entry);
            return (
              <div
                key={entry.id}
                className="db-card"
                role="button"
                tabIndex={0}
                onClick={() => setEditorId(entry.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') setEditorId(entry.id);
                }}
              >
                <span
                  className="db-card-icon"
                  style={{
                    color: entry.color ?? 'var(--fg)',
                    background: entry.color ? `${entry.color}1f` : undefined,
                  }}
                >
                  {entry.icon ? (
                    <RecordIcon icon={entry.icon} size={12} />
                  ) : (
                    '•'
                  )}
                </span>
                <span className="db-card-name">{entry.name}</span>
                {table.fields.slice(0, 3).map((field) => {
                  const value = entryValue(table, entry, field);
                  if (!value) return null;
                  return (
                    <span key={field.id} className="db-card-field">
                      <span className="db-card-field-name">{field.name}</span>
                      {field.type === 'image' ? (
                        <img
                          className={`db-card-image ${field.round ? 'round' : ''}`}
                          src={value}
                          alt=""
                        />
                      ) : (
                        <span className="truncate">{value}</span>
                      )}
                    </span>
                  );
                })}
                {links.length > 0 && (
                  <span className="db-card-links">
                    <Link2 size={10} /> {links.length}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="db-entry-list">
          {entries.map((entry) => {
            const links = linkedFiles(entry);
            return (
              <div
                key={entry.id}
                className="db-entry"
                role="button"
                tabIndex={0}
                onClick={() => setEditorId(entry.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') setEditorId(entry.id);
                }}
              >
                <span
                  className="db-entry-icon"
                  style={{
                    color: entry.color ?? 'var(--fg)',
                    background: entry.color ? `${entry.color}1f` : undefined,
                  }}
                >
                  {entry.icon ? (
                    <RecordIcon icon={entry.icon} size={12} />
                  ) : (
                    '•'
                  )}
                </span>
                <span className="db-entry-name">{entry.name}</span>
                {table.fields.map((field) => {
                  const value = entryValue(table, entry, field);
                  if (!value || field.type === 'image') return null;
                  return (
                    <span key={field.id} className="db-entry-value truncate">
                      {value}
                    </span>
                  );
                })}
                {links.length > 0 && (
                  <span className="db-entry-links">
                    <Link2 size={10} /> {links.length}
                  </span>
                )}
                <ChevronRight size={13} className="db-chevron" />
              </div>
            );
          })}
        </div>
      )}

      {editorEntry && (
        <EntryEditor
          table={table}
          entry={editorEntry}
          files={files}
          onNavigate={onNavigate}
          onClose={() => setEditorId(null)}
          onPatch={(patch) => {
            commit(patchEntry(databases, table.id, editorEntry.id, patch));
          }}
          onConnections={async (fileIds, linked) => {
            const next = await setEntryConnections(table.id, editorEntry.id, fileIds, linked);
            setDatabases(next);
          }}
          onDelete={() => {
            commit(removeEntry(databases, table.id, editorEntry.id));
            setEditorId(null);
          }}
        />
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* template picker                                                    */
/* ------------------------------------------------------------------ */

function TemplatePicker({
  onClose,
  onPick,
}: {
  onClose: () => void;
  onPick: (template?: TableTemplate) => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="db-modal-backdrop" onClick={onClose}>
      <div className="db-modal" onClick={(event) => event.stopPropagation()}>
        <div className="db-modal-head">
          <span>
            <Table2 size={13} /> {tr('Neue Tabelle')}
          </span>
          <button className="iconbtn" onClick={onClose} title={tr('Schließen')}>
            <X />
          </button>
        </div>
        <p className="yuga-muted db-modal-note">
          {tr('Wähle eine Vorlage oder starte mit einer leeren Tabelle.')}
        </p>
        <div className="db-template-grid">
          <button className="db-template blank" onClick={() => onPick(undefined)}>
            <span className="db-template-icon">
              <RecordIcon icon="file-text" size={18} />
            </span>
            <span className="db-template-name">{tr('Leere Tabelle')}</span>
            <span className="db-template-desc">
              {tr('Eigene Felder und Einträge von Grund auf.')}
            </span>
          </button>
          {TABLE_TEMPLATES.map((template) => (
            <button
              key={template.id}
              className="db-template"
              onClick={() => onPick(template)}
            >
              <span
                className="db-template-icon"
                style={{
                  color: template.color,
                  background: `${template.color}1f`,
                }}
              >
                <RecordIcon icon={template.icon} fallback="file-text" size={18} />
              </span>
              <span className="db-template-name">{tr(template.name)}</span>
              <span className="db-template-desc">{tr(template.description)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* entry editor                                                       */
/* ------------------------------------------------------------------ */

function EntryEditor({
  table,
  entry,
  files,
  onClose,
  onPatch,
  onConnections,
  onDelete,
  onNavigate,
}: {
  table: DbTable;
  entry: DbEntry;
  files: WorkspaceFile[];
  onClose: () => void;
  onPatch: (patch: Partial<DbEntry>) => void;
  onConnections: (fileIds: string[], linked: boolean) => Promise<void>;
  onDelete: () => void;
  onNavigate: (path: string) => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const available = useMemo(
    () => files.filter((file) => !entry.fileIds.includes(file.id)),
    [files, entry.fileIds],
  );

  const linked = entry.fileIds
    .map((id) => files.find((file) => file.id === id))
    .filter((file): file is WorkspaceFile => Boolean(file));

  return (
    <div className="db-modal-backdrop" onClick={onClose}>
      <div className="db-modal db-entry-modal" onClick={(event) => event.stopPropagation()}>
        <div className="db-modal-head">
          <span>
            <Tag size={13} /> {tr('Eintrag')}
          </span>
          <button className="iconbtn" onClick={onClose} title={tr('Schließen')}>
            <X />
          </button>
        </div>

        <div className="db-entry-editor">
          <div className="db-editor-main">
            <label className="db-editor-field">
              <span>{tr('Name')}</span>
              <input
                className="field"
                value={entry.name}
                onChange={(event) => onPatch({ name: event.target.value })}
              />
            </label>

            <div className="db-editor-field">
              <span>{tr('Symbol')}</span>
              <IconGrid value={entry.icon} onChange={(icon) => onPatch({ icon })} />
            </div>

            <div className="db-editor-field">
              <span>{tr('Farbe')}</span>
              <ColorGrid
                value={entry.color}
                onChange={(color) => onPatch({ color: color || undefined })}
              />
            </div>

            {table.fields.map((field) => (
              <label key={field.id} className="db-editor-field">
                <span>{field.name}</span>
                {field.type === 'image' ? (
                  <ImageValue
                    value={entry.values[field.name] ?? table.defaults.values[field.name] ?? ''}
                    round={field.round}
                    onChange={(value) =>
                      onPatch({ values: { ...entry.values, [field.name]: value } })
                    }
                  />
                ) : field.type === 'multiline' ? (
                  <textarea
                    className="field"
                    rows={3}
                    value={entry.values[field.name] ?? table.defaults.values[field.name] ?? ''}
                    onChange={(event) =>
                      onPatch({ values: { ...entry.values, [field.name]: event.target.value } })
                    }
                  />
                ) : (
                  <input
                    className="field"
                    value={entry.values[field.name] ?? table.defaults.values[field.name] ?? ''}
                    onChange={(event) =>
                      onPatch({ values: { ...entry.values, [field.name]: event.target.value } })
                    }
                  />
                )}
              </label>
            ))}
          </div>

          <div className="db-editor-links">
            <div className="db-editor-links-head">
              <span>
                <Link2 size={12} /> {tr('Verbindungen')}
              </span>
              <span className="mono">{linked.length}</span>
            </div>
            {linked.length === 0 && (
              <p className="yuga-muted">{tr('Noch keine Dateien verbunden.')}</p>
            )}
            <div className="db-link-list">
              {linked.map((file) => (
                <div key={file.id} className="db-link">
                  <button
                    className="db-link-open"
                    onClick={() => {
                      const path = filePath(file);
                      if (path) onNavigate(path);
                    }}
                    title={tr('Öffnen')}
                  >
                    <span className="db-link-app">{appById(file.app)?.name ?? file.app}</span>
                    <span className="db-link-name truncate">{file.name}</span>
                  </button>
                  <button
                    className="iconbtn"
                    title={tr('Verbindung lösen')}
                    onClick={() => void onConnections([file.id], false)}
                  >
                    <X size={11} />
                  </button>
                </div>
              ))}
            </div>
            {available.length > 0 && (
              <select
                className="field"
                value=""
                onChange={(event) => {
                  const id = event.target.value;
                  if (id) void onConnections([id], true);
                }}
              >
                <option value="">{tr('Datei verbinden …')}</option>
                {available.map((file) => (
                  <option key={file.id} value={file.id}>
                    {fileLabel(file)}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="db-modal-actions">
          <button className="btn ghost sm" onClick={onDelete}>
            <Trash2 size={12} /> {tr('Eintrag löschen')}
          </button>
          <span className="spacer" />
          <button className="btn primary sm" onClick={onClose}>
            <Check size={12} /> {tr('Fertig')}
          </button>
        </div>
      </div>
    </div>
  );
}

/* Re-exported for the library's connection picker. */
export { categoryMetaKey };
export type { YugaDatabase, DbTable, DbEntry };
