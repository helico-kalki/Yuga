import {
  createFile,
  createFolder,
  deleteFolder,
  getPref,
  listFiles,
  listFolders,
  putFile,
  renameFolder,
  setPref,
  trashFile,
  updateFolderMeta,
  type WorkspaceFile,
  type WorkspaceFolder,
} from '../lib/storage';
import { normalizeRecordIcon } from '../lib/recordIcons';
import { uid } from '../lib/utils';
import {
  CALENDARS_KEY,
  EVENTS_KEY,
  RECORDS_MIGRATED_KEY,
  TASKS_KEY,
  type AppointmentData,
  type TaskData,
  type YugaCalendar,
  type YugaEvent,
  type YugaTask,
} from './types';

export type TaskFile = WorkspaceFile<TaskData> & { app: 'yuga'; kind: 'task' };
export type AppointmentFile = WorkspaceFile<AppointmentData> & {
  app: 'yuga';
  kind: 'appointment';
};

const isRecordFile = (file: WorkspaceFile): file is WorkspaceFile =>
  file.app === 'yuga' && (file.kind === 'task' || file.kind === 'appointment');

export const isTaskFile = (file: WorkspaceFile): file is TaskFile =>
  isRecordFile(file) && file.kind === 'task';

export const isAppointmentFile = (file: WorkspaceFile): file is AppointmentFile =>
  isRecordFile(file) && file.kind === 'appointment';

/* ------------------------------------------------------------------ */
/* loading                                                            */
/* ------------------------------------------------------------------ */

export async function loadTaskFiles(): Promise<TaskFile[]> {
  const files = (await listFiles('yuga')).filter(isTaskFile);
  return files.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

export async function loadAppointmentFiles(): Promise<AppointmentFile[]> {
  const files = (await listFiles('yuga')).filter(isAppointmentFile);
  return files.sort((a, b) => a.data.date.localeCompare(b.data.date));
}

export const taskFromFile = (file: TaskFile): YugaTask => ({
  id: file.id,
  title: file.name,
  done: Boolean(file.data.done),
  createdAt: file.data.createdAt ?? file.createdAt,
  icon: normalizeRecordIcon(file.data.icon),
  color: file.data.color,
  notes: file.data.notes,
  dueDate: file.data.dueDate,
  dueTime: file.data.dueTime,
  cats: file.data.cats,
});

export const appointmentFromFile = (file: AppointmentFile): YugaEvent => ({
  id: file.id,
  date: file.data.date,
  title: file.name,
  calendarId: file.folderId ?? undefined,
  start: file.data.start,
  duration: file.data.duration,
  timezone: file.data.timezone,
  notes: file.data.notes,
  repeat: file.data.repeat,
  icon: normalizeRecordIcon(file.data.icon),
  color: file.data.color,
});

/* ------------------------------------------------------------------ */
/* saving                                                             */
/* ------------------------------------------------------------------ */

const appointmentData = (event: YugaEvent): AppointmentData => ({
  date: event.date,
  start: event.start,
  duration: event.duration,
  timezone: event.timezone,
  notes: event.notes,
  repeat: event.repeat,
  icon: event.icon,
  color: event.color,
});

const taskData = (task: YugaTask): TaskData => ({
  done: task.done,
  createdAt: task.createdAt,
  icon: task.icon,
  color: task.color,
  notes: task.notes,
  dueDate: task.dueDate,
  dueTime: task.dueTime,
  cats: task.cats,
});

export async function saveTask(task: YugaTask): Promise<void> {
  await putFile<TaskData>({
    id: task.id,
    app: 'yuga',
    kind: 'task',
    name: task.title,
    folderId: null,
    createdAt: task.createdAt,
    updatedAt: Date.now(),
    data: taskData(task),
  });
}

export async function createTask(title: string): Promise<YugaTask> {
  const createdAt = Date.now();
  const id = uid('task_');
  const file = await createFile<TaskData>({
    id,
    app: 'yuga',
    kind: 'task',
    name: title,
    folderId: null,
    data: { done: false, createdAt },
  });
  return taskFromFile(file as TaskFile);
}

export async function saveAppointment(event: YugaEvent): Promise<void> {
  const now = Date.now();
  await putFile<AppointmentData>({
    id: event.id,
    app: 'yuga',
    kind: 'appointment',
    name: event.title,
    folderId: event.calendarId ?? null,
    createdAt: now,
    updatedAt: now,
    data: appointmentData(event),
  });
}

export async function createAppointment(event: YugaEvent): Promise<void> {
  await createFile<AppointmentData>({
    id: event.id,
    app: 'yuga',
    kind: 'appointment',
    name: event.title,
    folderId: event.calendarId ?? null,
    data: appointmentData(event),
  });
}

export const trashTask = (id: string) => trashFile(id);
export const trashAppointment = (id: string) => trashFile(id);

/* ------------------------------------------------------------------ */
/* calendars (folders)                                                */
/* ------------------------------------------------------------------ */

export async function loadCalendarFolders(): Promise<WorkspaceFolder[]> {
  const folders = await listFolders();
  return folders.filter((folder) => folder.kind === 'calendar');
}

/** Calendars are folders; a fresh workspace starts with two of them. */
export async function ensureCalendarFolders(): Promise<WorkspaceFolder[]> {
  let folders = await loadCalendarFolders();
  if (!folders.length) {
    for (const calendar of DEFAULT_CALENDARS) {
      await createCalendarFolder(calendar.name, calendar.color);
    }
    folders = await loadCalendarFolders();
  }
  return folders;
}

export async function createCalendarFolder(
  name: string,
  color: string,
): Promise<WorkspaceFolder> {
  return createFolder(name, null, { kind: 'calendar', iconColor: color });
}

export async function updateCalendarFolder(
  id: string,
  patch: { name?: string; color?: string },
): Promise<void> {
  if (patch.color !== undefined) await updateFolderMeta(id, { iconColor: patch.color });
  if (patch.name !== undefined) await renameFolder(id, patch.name);
}

/** Move the appointments of a removed calendar to the first remaining one. */
export async function removeCalendarFolder(id: string, fallbackId: string): Promise<void> {
  const files = (await loadAppointmentFiles()).filter((file) => file.folderId === id);
  for (const file of files) {
    await putFile({ ...file, folderId: fallbackId });
  }
  await deleteFolder(id);
}

/* ------------------------------------------------------------------ */
/* migration from the old preference stores                           */
/* ------------------------------------------------------------------ */

const DEFAULT_CALENDARS: YugaCalendar[] = [
  { id: 'cal_personal', name: 'Persönlich', color: '#4a7bd0' },
  { id: 'cal_work', name: 'Arbeit', color: '#c9694a' },
];

let migration: Promise<void> | null = null;

/**
 * The first version kept tasks and appointments in two preference blobs.
 * Move them into record files (and calendars into folders) exactly once.
 */
export function migrateYugaRecords(): Promise<void> {
  migration ??= (async () => {
    if (await getPref<boolean>(RECORDS_MIGRATED_KEY, false)) return;
    const [tasks, events, calendars] = await Promise.all([
      getPref<YugaTask[]>(TASKS_KEY, []),
      getPref<Record<string, YugaEvent[]>>(EVENTS_KEY, {}),
      getPref<YugaCalendar[]>(CALENDARS_KEY, []),
    ]);

    const wanted = calendars.length ? calendars : DEFAULT_CALENDARS;
    const folders = await loadCalendarFolders();
    const byName = new Map(folders.map((folder) => [folder.name, folder]));
    const mapping = new Map<string, string>();
    for (const calendar of wanted) {
      let folder = byName.get(calendar.name);
      if (!folder) folder = await createCalendarFolder(calendar.name, calendar.color);
      mapping.set(calendar.id, folder.id);
    }
    const fallback = [...mapping.values()][0];

    for (const task of tasks) {
      await putFile<TaskData>({
        id: task.id,
        app: 'yuga',
        kind: 'task',
        name: task.title,
        folderId: null,
        createdAt: task.createdAt ?? Date.now(),
        updatedAt: Date.now(),
        data: {
          done: Boolean(task.done),
          createdAt: task.createdAt ?? Date.now(),
          icon: task.icon,
          color: task.color,
          notes: task.notes,
          dueDate: task.dueDate,
          dueTime: task.dueTime,
        },
      });
    }

    for (const list of Object.values(events)) {
      for (const event of list) {
        await putFile<AppointmentData>({
          id: event.id,
          app: 'yuga',
          kind: 'appointment',
          name: event.title,
          folderId: event.calendarId ? mapping.get(event.calendarId) ?? fallback : fallback,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          data: appointmentData(event),
        });
      }
    }

    await setPref(RECORDS_MIGRATED_KEY, true);
  })();
  return migration;
}
