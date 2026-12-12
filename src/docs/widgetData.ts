import { useEffect, useState } from 'react';
import {
  getPref,
  listFiles,
  listFolders,
  onFilesChanged,
  onFoldersChanged,
  type WorkspaceFile,
  type WorkspaceFolder,
} from '../lib/storage';
import { PINS_KEY, type YugaEvent, type YugaTask } from '../yuga/types';
import {
  appointmentFromFile,
  isAppointmentFile,
  isTaskFile,
  migrateYugaRecords,
  taskFromFile,
} from '../yuga/records';
import { MAILBOX_KEY, type Mailbox } from '../mail/types';
import {
  loadDatabases,
  onDatabasesChanged,
  type YugaDatabase,
} from '../yuga/databases';

export interface WorkspaceData {
  files: WorkspaceFile[];
  folders: WorkspaceFolder[];
  pins: string[];
  tasks: YugaTask[];
  events: Record<string, YugaEvent[]>;
  mailbox: Mailbox | null;
  databases: YugaDatabase[];
  loaded: boolean;
}

const EMPTY: WorkspaceData = {
  files: [],
  folders: [],
  pins: [],
  tasks: [],
  events: {},
  mailbox: null,
  databases: [],
  loaded: false,
};

let snapshot: WorkspaceData = EMPTY;
let loadPromise: Promise<void> | null = null;
const listeners = new Set<(data: WorkspaceData) => void>();

const emit = () => {
  for (const listener of listeners) listener(snapshot);
};

const load = () => {
  if (loadPromise) return loadPromise;
  loadPromise = migrateYugaRecords()
    .then(() =>
      Promise.all([
        listFiles(),
        listFolders(),
        getPref<string[]>(PINS_KEY, []),
        getPref<Mailbox | null>(MAILBOX_KEY, null),
        loadDatabases(),
      ]),
    )
    .then(([files, folders, pins, mailbox, databases]) => {
      const tasks: YugaTask[] = files.filter(isTaskFile).map(taskFromFile);
      const events: Record<string, YugaEvent[]> = {};
      for (const file of files.filter(isAppointmentFile)) {
        const event = appointmentFromFile(file);
        (events[event.date] ??= []).push(event);
      }
      snapshot = {
        files,
        folders: Array.isArray(folders) ? folders : [],
        pins: Array.isArray(pins) ? pins : [],
        tasks,
        events,
        mailbox: mailbox && Array.isArray(mailbox.messages) ? mailbox : null,
        databases: Array.isArray(databases) ? databases : [],
        loaded: true,
      };
      emit();
    })
    .catch(() => {
      snapshot = { ...snapshot, loaded: true };
      emit();
    })
    .finally(() => {
      loadPromise = null;
    });
  return loadPromise;
};

/** Force a reload after a widget changes a preference. */
export async function refreshWorkspaceData() {
  loadPromise = null;
  await load();
}

/**
 * One shared subscription for every canvas widget. It refreshes when files,
 * preferences or mail change, and when the window regains focus.
 */
export function useWorkspaceData(): WorkspaceData {
  const [data, setData] = useState(snapshot);

  useEffect(() => {
    listeners.add(setData);
    void load();
    const reload = () => {
      loadPromise = null;
      void load();
    };
    const offFiles = onFilesChanged(reload);
    const offFolders = onFoldersChanged(reload);
    const offDatabases = onDatabasesChanged(reload);
    const onPrefs = () => reload();
    window.addEventListener('yuga:prefs-changed', onPrefs);
    window.addEventListener('yuga:mail-changed', onPrefs);
    window.addEventListener('focus', onPrefs);
    return () => {
      listeners.delete(setData);
      offFiles();
      offFolders();
      offDatabases();
      window.removeEventListener('yuga:prefs-changed', onPrefs);
      window.removeEventListener('yuga:mail-changed', onPrefs);
      window.removeEventListener('focus', onPrefs);
    };
  }, []);

  return data;
}
