import { appById } from './apps';
import { translate } from './i18n';
import { getSettings } from './settings';
import type { WorkspaceFolder } from './storage';

type TypeLook = { app: string; kind?: string };

/** A type name that says what a file is, not which app happens to store it. */
export function fileTypeName(file: TypeLook): string {
  const language = getSettings().language;
  if (file.app === 'yuga') {
    if (file.kind === 'appointment') return translate(language, 'files.event');
    if (file.kind === 'task') return translate(language, 'files.task');
    if (file.kind === 'dbtable') return translate(language, 'files.dbTable');
    if (file.kind === 'dbentry') return translate(language, 'files.dbEntry');
  }
  return appById(file.app)?.name ?? file.app;
}

/** Folders can stand for a calendar or a database, so the type says which. */
export function folderTypeName(folder: Pick<WorkspaceFolder, 'kind'>): string {
  const language = getSettings().language;
  if (folder.kind === 'calendar') return translate(language, 'files.calendar');
  if (folder.kind === 'database') return translate(language, 'files.database');
  return translate(language, 'files.folder');
}
