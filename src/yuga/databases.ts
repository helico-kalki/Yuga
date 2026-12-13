import {
  createFolder,
  deleteFolder,
  getPref,
  listFiles,
  listFolders,
  renameFolder,
  setPref,
  updateFileMeta,
  updateFolderMeta,
  type WorkspaceFile,
} from '../lib/storage';
import { uid } from '../lib/utils';
import { normalizeRecordIcon } from '../lib/recordIcons';

/**
 * The database app's own model. A database is what the rest of the suite calls
 * a folder; inside it live tables (the app's files) and each table holds
 * entries. Entries can be linked to any workspace file.
 */

export const DATABASES_KEY = 'yuga:databases';
export const DATABASES_CHANGED = 'yuga:databases-changed';

export type DbFieldType = 'text' | 'multiline' | 'image';
export type DbView = 'list' | 'table' | 'grid';

export interface DbField {
  id: string;
  name: string;
  type: DbFieldType;
  /** Image fields with this flag render as a round profile picture. */
  round?: boolean;
}

export interface DbEntry {
  id: string;
  name: string;
  icon?: string;
  color?: string;
  /** Field values for this entry; missing keys fall back to the defaults. */
  values: Record<string, string>;
  /** Workspace files connected (linked) to this entry. */
  fileIds: string[];
}

export interface DbDefaults {
  icon?: string;
  color?: string;
  values: Record<string, string>;
}

export interface DbTable {
  id: string;
  name: string;
  icon?: string;
  color?: string;
  template?: string;
  fields: DbField[];
  /** Values every new entry starts with. Entries may override each of them. */
  defaults: DbDefaults;
  entries: DbEntry[];
  /** Show this table's entries as sorting categories in Files. */
  sortInFiles: boolean;
  /** Show this table's entries as sorting categories in Tasks (kanban). */
  sortInTasks: boolean;
  view: DbView;
}

export interface YugaDatabase {
  id: string;
  name: string;
  icon?: string;
  color?: string;
  tables: DbTable[];
}

export const DB_COLORS = [
  '#4a7bd0',
  '#c9694a',
  '#3d8f6d',
  '#8a6bc0',
  '#c99b2e',
  '#c0507a',
  '#4a8fa8',
  '#7b8794',
  '#e2574c',
  '#5fbf7a',
];

export const DB_ICONS = [
  '',
  'tag',
  'user',
  'book-open',
  'target',
  'utensils',
  'pin',
  'star',
  'briefcase',
  'home',
  'heart',
  'phone',
  'mail',
  'shopping-cart',
  'library',
  'lightbulb',
  'dumbbell',
  'music',
  'camera',
  'check',
  'flame',
];

/* ------------------------------------------------------------------ */
/* templates                                                          */
/* ------------------------------------------------------------------ */

export interface TableTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  fields: Omit<DbField, 'id'>[];
  defaults: DbDefaults;
  entries: Omit<DbEntry, 'id' | 'fileIds'>[];
  sortInFiles?: boolean;
  sortInTasks?: boolean;
}

export const TABLE_TEMPLATES: TableTemplate[] = [
  {
    id: 'collections',
    name: 'File Collections',
    description: 'Collections for files. “Pinned” holds every pinned file.',
    icon: 'library',
    color: '#c99b2e',
    fields: [],
    defaults: { icon: 'tag', color: '#c99b2e', values: {} },
    entries: [{ name: 'Pinned', icon: 'pin', color: '#e2574c', values: {} }],
    sortInFiles: true,
  },
  {
    id: 'tags',
    name: 'Tag-Sammlung',
    description: 'Freie Tags mit Symbol und Farbe, ideal als Sortierkategorie.',
    icon: 'tag',
    color: '#8a6bc0',
    fields: [],
    defaults: { icon: 'tag', color: '#8a6bc0', values: {} },
    entries: [
      { name: 'Wichtig', icon: 'star', color: '#e2574c', values: {} },
      { name: 'Arbeit', icon: 'briefcase', color: '#4a7bd0', values: {} },
      { name: 'Privat', icon: 'home', color: '#3d8f6d', values: {} },
    ],
    sortInFiles: true,
    sortInTasks: true,
  },
  {
    id: 'contacts',
    name: 'Kontaktbuch',
    description: 'Kontakte mit rundem Profilbild, E-Mail und Telefonnummer.',
    icon: 'user',
    color: '#4a8fa8',
    fields: [
      { name: 'E-Mail', type: 'text' },
      { name: 'Telefon', type: 'text' },
      { name: 'Profilbild', type: 'image', round: true },
    ],
    defaults: { icon: 'user', color: '#4a8fa8', values: {} },
    entries: [
      { name: 'Beispielkontakt', icon: 'user', color: '#4a8fa8', values: { 'E-Mail': '', Telefon: '' } },
    ],
  },
  {
    id: 'dictionary',
    name: 'Wörterbuch',
    description: 'Begriff, Definition und Übersetzung als Einträge.',
    icon: 'book-open',
    color: '#c99b2e',
    fields: [
      { name: 'Definition', type: 'multiline' },
      { name: 'Übersetzung', type: 'text' },
    ],
    defaults: { icon: 'book-open', color: '#c99b2e', values: {} },
    entries: [],
  },
  {
    id: 'priorities',
    name: 'Task-Prioritäten',
    description: 'Prioritätsstufen für die Kanban-Ansicht der Aufgaben.',
    icon: 'target',
    color: '#c9694a',
    fields: [],
    defaults: { icon: 'target', color: '#c9694a', values: {} },
    entries: [
      { name: 'Hoch', icon: 'flame', color: '#e2574c', values: {} },
      { name: 'Mittel', icon: 'star', color: '#c99b2e', values: {} },
      { name: 'Niedrig', icon: 'leaf', color: '#5fbf7a', values: {} },
    ],
    sortInTasks: true,
  },
  {
    id: 'cookbook',
    name: 'Kochbuch',
    description: 'Rezepte mit Zutaten, Zubereitung und Bild.',
    icon: 'utensils',
    color: '#c0507a',
    fields: [
      { name: 'Zutaten', type: 'multiline' },
      { name: 'Zubereitung', type: 'multiline' },
      { name: 'Portionen', type: 'text' },
      { name: 'Bild', type: 'image' },
    ],
    defaults: { icon: 'utensils', color: '#c0507a', values: {} },
    entries: [],
  },
];

export const templateById = (id?: string) =>
  TABLE_TEMPLATES.find((template) => template.id === id);

/* ------------------------------------------------------------------ */
/* file collections and pins                                         */
/* ------------------------------------------------------------------ */

export const COLLECTIONS_TEMPLATE = 'collections';
export const PINNED_ENTRY_NAME = 'Pinned';
/** Older builds stored German labels; loading turns them into English once. */
const LEGACY_NAMES: Record<string, string> = {
  Angepinnt: 'Pinned',
  'Datei-Sammlungen': 'File Collections',
  Sammlungen: 'Collections',
};
const COLLECTIONS_SEEDED_KEY = 'yuga:db-collections';

/** The entry that holds the pinned files, if the table exists. */
export function pinnedEntry(databases: YugaDatabase[]) {
  for (const database of databases) {
    for (const table of database.tables) {
      if (table.template !== COLLECTIONS_TEMPLATE) continue;
      const entry = table.entries.find((item) => item.name === PINNED_ENTRY_NAME);
      if (entry) return { database, table, entry };
    }
  }
  return null;
}

/**
 * A table needs a database to live in, so the app brings its own: the first
 * start creates “Sammlungen” with the file-collections table. A deleted table
 * stays deleted; the flag below stops it from coming back.
 */
export async function ensureCollectionsDatabase(): Promise<YugaDatabase> {
  const databases = await loadDatabases();
  const found = pinnedEntry(databases);
  if (found) return found.database;
  const seeded = await getPref<boolean>(COLLECTIONS_SEEDED_KEY, false);
  if (seeded && databases[0]) return databases[0];
  const database = await createDatabase('Collections', 'library', '#c99b2e');
  await setPref(COLLECTIONS_SEEDED_KEY, true);
  if (seeded) return database;
  const template = templateById(COLLECTIONS_TEMPLATE);
  const created = createTable(
    await loadDatabases(),
    database.id,
    template?.name ?? 'File Collections',
    template,
  );
  await saveDatabases(created.databases);
  return created.databases.find((item) => item.id === database.id) ?? database;
}

/** Pins are connections to the “Pinned” entry, so both always agree. */
export async function syncPinnedEntry(fileIds: string[]): Promise<void> {
  const databases = await loadDatabases();
  const found = pinnedEntry(databases);
  if (!found) return;
  const nextIds = Array.from(new Set(fileIds));
  const before = found.entry.fileIds;
  const add = nextIds.filter((id) => !before.includes(id));
  const remove = before.filter((id) => !nextIds.includes(id));
  if (!add.length && !remove.length) return;
  if (add.length) {
    await setEntryConnections(found.table.id, found.entry.id, add, true);
  }
  if (remove.length) {
    await setEntryConnections(found.table.id, found.entry.id, remove, false);
  }
}

/* ------------------------------------------------------------------ */
/* loading and saving                                                 */
/* ------------------------------------------------------------------ */

export async function loadDatabases(): Promise<YugaDatabase[]> {
  const stored = await getPref<YugaDatabase[]>(DATABASES_KEY, []);
  return Array.isArray(stored) ? stored.map(normalizeDatabase) : [];
}

export async function saveDatabases(databases: YugaDatabase[]): Promise<void> {
  await setPref(DATABASES_KEY, databases);
  await syncDatabaseFolders(databases);
  window.dispatchEvent(new CustomEvent(DATABASES_CHANGED));
}

/**
 * A database is shown in Files as a folder, the same way a calendar is.
 * The folder carries the database icon and colour and points back at it.
 */
export async function syncDatabaseFolders(databases: YugaDatabase[]): Promise<void> {
  const folders = await listFolders();
  const byDatabase = new Map(
    folders
      .filter((folder) => folder.kind === 'database' && folder.databaseId)
      .map((folder) => [folder.databaseId!, folder]),
  );
  for (const database of databases) {
    const folder = byDatabase.get(database.id);
    const icon = database.icon ?? 'database';
    if (!folder) {
      await createFolder(database.name, null, {
        kind: 'database',
        icon,
        iconColor: database.color,
        databaseId: database.id,
      });
      continue;
    }
    if (folder.name !== database.name) await renameFolder(folder.id, database.name);
    if ((folder.icon ?? 'database') !== icon || folder.iconColor !== database.color) {
      await updateFolderMeta(folder.id, { icon, iconColor: database.color });
    }
  }
  const known = new Set(databases.map((database) => database.id));
  for (const folder of byDatabase.values()) {
    if (!known.has(folder.databaseId!)) await deleteFolder(folder.id);
  }
}

/** Creates the missing folder for databases from older builds. */
export async function ensureDatabaseFolders(databases: YugaDatabase[]): Promise<void> {
  const folders = await listFolders();
  const linked = new Set(
    folders.filter((folder) => folder.kind === 'database').map((folder) => folder.databaseId),
  );
  if (databases.every((database) => linked.has(database.id))) return;
  await syncDatabaseFolders(databases);
}

export function onDatabasesChanged(callback: () => void): () => void {
  window.addEventListener(DATABASES_CHANGED, callback);
  return () => window.removeEventListener(DATABASES_CHANGED, callback);
}

/** Tolerate data from older builds while reading. */
const englishName = (name: string) => LEGACY_NAMES[name] ?? name;

function normalizeDatabase(database: YugaDatabase): YugaDatabase {
  return {
    ...database,
    name: englishName(database.name),
    icon: normalizeRecordIcon(database.icon),
    tables: (database.tables ?? []).map((table) => ({
      ...table,
      name: englishName(table.name),
      icon: normalizeRecordIcon(table.icon),
      fields: table.fields ?? [],
      defaults: {
        ...table.defaults,
        icon: normalizeRecordIcon(table.defaults?.icon),
        values: table.defaults?.values ?? {},
      },
      entries: (table.entries ?? []).map((entry) => ({
        ...entry,
        name: englishName(entry.name),
        icon: normalizeRecordIcon(entry.icon),
        values: entry.values ?? {},
        fileIds: entry.fileIds ?? [],
      })),
      sortInFiles: Boolean(table.sortInFiles),
      sortInTasks: Boolean(table.sortInTasks),
      view: table.view ?? 'list',
    })),
  };
}

export async function createDatabase(name: string, icon = 'database', color = '#8a6bc0') {
  const databases = await loadDatabases();
  const database: YugaDatabase = {
    id: uid('db_'),
    name: name.trim() || 'Datenbank',
    icon,
    color,
    tables: [],
  };
  await saveDatabases([...databases, database]);
  return database;
}

export function updateDatabase(
  databases: YugaDatabase[],
  databaseId: string,
  patch: Partial<YugaDatabase>,
): YugaDatabase[] {
  return databases.map((database) =>
    database.id === databaseId ? { ...database, ...patch } : database,
  );
}

export function deleteDatabase(databases: YugaDatabase[], databaseId: string) {
  return databases.filter((database) => database.id !== databaseId);
}

/* ------------------------------------------------------------------ */
/* tables and entries                                                 */
/* ------------------------------------------------------------------ */

export function createTable(
  databases: YugaDatabase[],
  databaseId: string,
  name: string,
  template?: TableTemplate,
): { databases: YugaDatabase[]; table: DbTable } {
  const table: DbTable = {
    id: uid('tbl_'),
    name: name.trim() || template?.name || 'Tabelle',
    icon: template?.icon,
    color: template?.color,
    template: template?.id,
    fields: (template?.fields ?? []).map((field) => ({ ...field, id: uid('fld_') })),
    defaults: {
      icon: template?.defaults.icon,
      color: template?.defaults.color,
      values: { ...(template?.defaults.values ?? {}) },
    },
    entries: (template?.entries ?? []).map((entry) => ({
      ...entry,
      id: uid('ent_'),
      values: { ...entry.values },
      fileIds: [],
    })),
    sortInFiles: Boolean(template?.sortInFiles),
    sortInTasks: Boolean(template?.sortInTasks),
    view: 'list',
  };
  return {
    databases: databases.map((database) =>
      database.id === databaseId
        ? { ...database, tables: [...database.tables, table] }
        : database,
    ),
    table,
  };
}

export function patchTable(
  databases: YugaDatabase[],
  tableId: string,
  patch: Partial<DbTable>,
): YugaDatabase[] {
  return databases.map((database) => ({
    ...database,
    tables: database.tables.map((table) =>
      table.id === tableId ? { ...table, ...patch } : table,
    ),
  }));
}

export function deleteTable(databases: YugaDatabase[], tableId: string): YugaDatabase[] {
  return databases.map((database) => ({
    ...database,
    tables: database.tables.filter((table) => table.id !== tableId),
  }));
}

export function findTable(
  databases: YugaDatabase[],
  tableId: string,
): { database: YugaDatabase; table: DbTable } | null {
  for (const database of databases) {
    const table = database.tables.find((item) => item.id === tableId);
    if (table) return { database, table };
  }
  return null;
}

/** New entry, seeded from the table defaults. */
export function addEntry(databases: YugaDatabase[], tableId: string, name: string) {
  const found = findTable(databases, tableId);
  if (!found) return databases;
  const { table } = found;
  const entry: DbEntry = {
    id: uid('ent_'),
    name: name.trim() || 'Neuer Eintrag',
    icon: table.defaults.icon,
    color: table.defaults.color,
    values: { ...table.defaults.values },
    fileIds: [],
  };
  return patchTable(databases, tableId, { entries: [...table.entries, entry] });
}

export function patchEntry(
  databases: YugaDatabase[],
  tableId: string,
  entryId: string,
  patch: Partial<DbEntry>,
): YugaDatabase[] {
  const found = findTable(databases, tableId);
  if (!found) return databases;
  return patchTable(databases, tableId, {
    entries: found.table.entries.map((entry) =>
      entry.id === entryId ? { ...entry, ...patch } : entry,
    ),
  });
}

export function removeEntry(
  databases: YugaDatabase[],
  tableId: string,
  entryId: string,
): YugaDatabase[] {
  const found = findTable(databases, tableId);
  if (!found) return databases;
  return patchTable(databases, tableId, {
    entries: found.table.entries.filter((entry) => entry.id !== entryId),
  });
}

/** Field value with the table default as fallback. */
export function entryValue(table: DbTable, entry: DbEntry, field: DbField): string {
  const own = entry.values[field.name];
  if (own !== undefined && own !== '') return own;
  return table.defaults.values[field.name] ?? '';
}

/* ------------------------------------------------------------------ */
/* sorting categories                                                 */
/* ------------------------------------------------------------------ */

export type CategoryZone = 'files' | 'tasks';

export interface CategoryTable {
  database: YugaDatabase;
  table: DbTable;
}

export function categoryTables(
  databases: YugaDatabase[],
  zone: CategoryZone,
): CategoryTable[] {
  const result: CategoryTable[] = [];
  for (const database of databases) {
    for (const table of database.tables) {
      if (zone === 'files' ? table.sortInFiles : table.sortInTasks) {
        result.push({ database, table });
      }
    }
  }
  return result;
}

export const categoryMetaKey = (tableId: string) => `cat:${tableId}`;

/** The entry id a file is sorted under for a category table. */
export function fileCategory(
  file: WorkspaceFile,
  table: DbTable,
): DbEntry | undefined {
  const entryId = file.meta?.[categoryMetaKey(table.id)];
  if (typeof entryId !== 'string') return undefined;
  return table.entries.find((entry) => entry.id === entryId);
}

export function taskCategory(
  cats: Record<string, string> | undefined,
  table: DbTable,
): DbEntry | undefined {
  const entryId = cats?.[table.id];
  if (!entryId) return undefined;
  return table.entries.find((entry) => entry.id === entryId);
}

/* ------------------------------------------------------------------ */
/* connecting files                                                   */
/* ------------------------------------------------------------------ */

/**
 * Link or unlink workspace files on one entry. Files sorted by a category
 * table also receive that entry as their category chip in the library.
 */
export async function setEntryConnections(
  tableId: string,
  entryId: string,
  fileIds: string[],
  linked: boolean,
): Promise<YugaDatabase[]> {
  const databases = await loadDatabases();
  const found = findTable(databases, tableId);
  if (!found) return databases;
  const { table } = found;
  const entry = table.entries.find((item) => item.id === entryId);
  if (!entry) return databases;
  const nextIds = linked
    ? Array.from(new Set([...entry.fileIds, ...fileIds]))
    : entry.fileIds.filter((id) => !fileIds.includes(id));
  const next = patchEntry(databases, tableId, entryId, { fileIds: nextIds });
  await saveDatabases(next);

  const files = await listFiles();
  for (const id of fileIds) {
    const file = files.find((item) => item.id === id);
    if (!file) continue;
    if (table.sortInFiles) {
      const current = file.meta?.[categoryMetaKey(tableId)];
      if (linked) {
        await updateFileMeta(id, { [categoryMetaKey(tableId)]: entryId });
      } else if (current === entryId) {
        await updateFileMeta(id, { [categoryMetaKey(tableId)]: null });
      }
    }
  }
  return next;
}

/** Connect every selected file to an entry in one go. */
export async function connectFilesToEntry(
  tableId: string,
  entryId: string,
  fileIds: string[],
): Promise<YugaDatabase[]> {
  return setEntryConnections(tableId, entryId, fileIds, true);
}
