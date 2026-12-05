export interface YugaTask {
  id: string;
  title: string;
  done: boolean;
  createdAt: number;
}

export interface YugaEvent {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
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
