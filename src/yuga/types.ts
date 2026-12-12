export interface YugaTask {
  id: string;
  title: string;
  done: boolean;
  createdAt: number;
  icon?: string;
  color?: string;
  notes?: string;
  dueDate?: string;
  dueTime?: string;
  /** Sorting-category entry per database table, tableId → entryId. */
  cats?: Record<string, string>;
}

export type RepeatRule = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface YugaCalendar {
  id: string;
  name: string;
  color: string;
}

/** The `data` payload of a record file in the workspace library. */
export interface TaskData {
  done: boolean;
  createdAt: number;
  icon?: string;
  color?: string;
  notes?: string;
  dueDate?: string;
  dueTime?: string;
  cats?: Record<string, string>;
}

export interface AppointmentData {
  date: string;
  start?: string;
  duration?: number;
  timezone?: string;
  notes?: string;
  repeat?: RepeatRule;
  icon?: string;
  color?: string;
}

export interface YugaEvent {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  /** Calendar this appointment belongs to; older events have none. */
  calendarId?: string;
  /** Start time as wall time in `timezone`, HH:MM. */
  start?: string;
  /** Length in minutes. */
  duration?: number;
  timezone?: string;
  notes?: string;
  repeat?: RepeatRule;
  /** Emoji or glyph shown next to the title. */
  icon?: string;
  /** Overrides the calendar colour for this appointment. */
  color?: string;
}

export interface YugaDraft {
  id: string;
  to: string;
  subject: string;
  body: string;
  createdAt: number;
}

export const TASKS_KEY = 'yuga:tasks';
export const EVENTS_KEY = 'yuga:calendar';
export const CALENDARS_KEY = 'yuga:calendars';
export const RECORDS_MIGRATED_KEY = 'yuga:records-migrated';
export const MAIL_KEY = 'yuga:mail';
export const PINS_KEY = 'yuga:pins';

export const dateKey = (date: Date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const parseDateKey = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
};

export const dayLabel = (date: Date) =>
  new Intl.DateTimeFormat('de-DE', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  }).format(date);
