import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import { tr } from '../lib/i18n';
import { normalizeRecordIcon, RECORD_ICON_MAP, RecordIcon } from '../lib/recordIcons';
import { uid } from '../lib/utils';
import { ContextMenu } from '../components/ContextMenu';
import {
  createAppointment,
  ensureCalendarFolders,
  loadAppointmentFiles,
  loadCalendarFolders,
  migrateYugaRecords,
  removeCalendarFolder,
  saveAppointment,
  trashAppointment,
  createCalendarFolder,
  appointmentFromFile,
} from './records';
import {
  dateKey,
  parseDateKey,
  type RepeatRule,
  type YugaCalendar,
  type YugaEvent,
} from './types';

/* ------------------------------------------------------------------ */
/* constants                                                          */
/* ------------------------------------------------------------------ */

const CALENDAR_COLORS = [
  '#4a7bd0',
  '#c9694a',
  '#3d8f6d',
  '#8a6bc0',
  '#c99b2e',
  '#c0507a',
  '#4a8fa8',
  '#7b8794',
];

const EVENT_ICONS = [
  '',
  'pin',
  'star',
  'cake',
  'briefcase',
  'dumbbell',
  'plane',
  'utensils',
  'phone',
  'music',
  'heart',
  'graduation',
  'stethoscope',
];

const REPEATS: { value: RepeatRule; label: string }[] = [
  { value: 'none', label: 'Einmalig' },
  { value: 'daily', label: 'Täglich' },
  { value: 'weekly', label: 'Wöchentlich' },
  { value: 'monthly', label: 'Monatlich' },
  { value: 'yearly', label: 'Jährlich' },
];

const DEFAULT_CALENDARS: YugaCalendar[] = [
  { id: 'cal_personal', name: 'Persönlich', color: '#4a7bd0' },
  { id: 'cal_work', name: 'Arbeit', color: '#c9694a' },
];

const LOCAL_ZONE = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
})();

const BASE_ZONES: string[] = (() => {
  const supported = (
    Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
  ).supportedValuesOf?.('timeZone');
  if (Array.isArray(supported) && supported.length) return supported;
  return [
    'UTC',
    'Europe/Berlin',
    'Europe/London',
    'Europe/Paris',
    'America/New_York',
    'America/Chicago',
    'America/Los_Angeles',
    'America/Sao_Paulo',
    'Africa/Cairo',
    'Africa/Johannesburg',
    'Asia/Dubai',
    'Asia/Kolkata',
    'Asia/Shanghai',
    'Asia/Tokyo',
    'Australia/Sydney',
  ];
})();

const TIME_ZONES: string[] = BASE_ZONES.includes(LOCAL_ZONE)
  ? BASE_ZONES
  : [LOCAL_ZONE, ...BASE_ZONES];

/* ------------------------------------------------------------------ */
/* helpers                                                            */
/* ------------------------------------------------------------------ */

const pad = (n: number) => String(n).padStart(2, '0');

const zoneShort = (zone?: string) => {
  if (!zone) return '';
  try {
    return (
      new Intl.DateTimeFormat('de-DE', { timeZone: zone, timeZoneName: 'short' })
        .formatToParts(new Date())
        .find((part) => part.type === 'timeZoneName')?.value ?? zone
    );
  } catch {
    return zone;
  }
};

const startMinutes = (event: YugaEvent) => {
  if (!event.start) return Number.POSITIVE_INFINITY;
  const [h, m] = event.start.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

const timeLabel = (event: YugaEvent) => {
  if (!event.start) return tr('ganztägig');
  const [h, m] = event.start.split(':').map(Number);
  const from = (h || 0) * 60 + (m || 0);
  const to = from + Math.max(0, event.duration ?? 60);
  return `${pad(Math.floor(from / 60) % 24)}:${pad(from % 60)} – ${pad(Math.floor(to / 60) % 24)}:${pad(to % 60)}`;
};

const weekStart = (date: Date) => {
  const copy = new Date(date);
  const diff = (copy.getDay() + 6) % 7;
  copy.setDate(copy.getDate() - diff);
  copy.setHours(0, 0, 0, 0);
  return copy;
};

const monthCells = (cursor: Date) => {
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const list: (Date | null)[] = Array.from({ length: firstWeekday }, () => null);
  for (let day = 1; day <= count; day++) list.push(new Date(year, month, day));
  while (list.length % 7 !== 0) list.push(null);
  return list;
};

/** Does an event (including its repetition) land on this day? */
const occursOn = (event: YugaEvent, key: string) => {
  if (!event.repeat || event.repeat === 'none') return event.date === key;
  if (key < event.date) return false;
  const start = parseDateKey(event.date);
  const day = parseDateKey(key);
  switch (event.repeat) {
    case 'daily':
      return true;
    case 'weekly':
      return start.getDay() === day.getDay();
    case 'monthly':
      return start.getDate() === day.getDate();
    case 'yearly':
      return start.getDate() === day.getDate() && start.getMonth() === day.getMonth();
    default:
      return false;
  }
};

/* ------------------------------------------------------------------ */
/* event row                                                          */
/* ------------------------------------------------------------------ */

function EventItem({
  event,
  color,
  onOpen,
  onMenu,
  showCalendar,
  calendarName,
}: {
  event: YugaEvent;
  color: string;
  onOpen: () => void;
  onMenu?: (position: { x: number; y: number }) => void;
  showCalendar?: boolean;
  calendarName?: string;
}) {
  return (
    <button
      className="yuga-event-item"
      onClick={onOpen}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onMenu?.({ x: event.clientX, y: event.clientY });
      }}
    >
      <span className="yuga-event-color" style={{ background: color }} />
      <span className="yuga-event-time mono">{timeLabel(event)}</span>
      <span className="yuga-event-main">
        <span className="yuga-event-title truncate">
          {event.icon && (
            <span className="yuga-event-icon">
              <RecordIcon icon={event.icon} size={11} />
            </span>
          )}
          {event.title}
        </span>
        <span className="yuga-event-meta">
          {event.duration ? `${event.duration} min` : tr('ohne Dauer')}
          {event.timezone ? ` · ${zoneShort(event.timezone)}` : ''}
          {showCalendar && calendarName ? ` · ${calendarName}` : ''}
          {event.repeat && event.repeat !== 'none'
            ? ` · ${REPEATS.find((item) => item.value === event.repeat)?.label ?? ''}`
            : ''}
        </span>
        {event.notes?.trim() && <span className="yuga-event-notes truncate">{event.notes}</span>}
      </span>
      {event.repeat && event.repeat !== 'none' && <Repeat size={11} className="yuga-event-repeat" />}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* appointment editor                                                 */
/* ------------------------------------------------------------------ */

function EventEditor({
  draft,
  calendars,
  onChange,
  onSave,
  onDelete,
  onClose,
}: {
  draft: YugaEvent;
  calendars: YugaCalendar[];
  onChange: (patch: Partial<YugaEvent>) => void;
  onSave: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  return (
    <div className="yuga-event-editor">
      <div className="yuga-panel-head">
        <span className="yuga-panel-title">
          {tr('Termin')}
          <Bell size={12} style={{ marginLeft: 6, opacity: 0.6 }} />
        </span>
        <button className="iconbtn" title={tr('Schließen')} onClick={onClose}>
          <X size={13} />
        </button>
      </div>

      <div className="yuga-editor">
        <div className="yuga-editor-field">
          <span>{tr('Titel')}</span>
          <input
            className="field"
            value={draft.title}
            autoFocus
            placeholder={tr('Termin …')}
            onChange={(event) => onChange({ title: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onSave();
              if (event.key === 'Escape') onClose();
            }}
          />
        </div>

        <div className="yuga-editor-field">
          <span>{tr('Kalender')}</span>
          <select
            className="field"
            value={draft.calendarId ?? calendars[0]?.id ?? ''}
            onChange={(event) => onChange({ calendarId: event.target.value })}
          >
            {calendars.map((calendar) => (
              <option key={calendar.id} value={calendar.id}>
                {calendar.name}
              </option>
            ))}
          </select>
        </div>

        <div className="yuga-editor-row">
          <div className="yuga-editor-field">
            <span>{tr('Datum')}</span>
            <input
              className="field"
              type="date"
              value={draft.date}
              onChange={(event) => onChange({ date: event.target.value })}
            />
          </div>
          <div className="yuga-editor-field">
            <span>{tr('Beginn')}</span>
            <input
              className="field"
              type="time"
              value={draft.start ?? '09:00'}
              onChange={(event) => onChange({ start: event.target.value })}
            />
          </div>
        </div>

        <div className="yuga-editor-row">
          <div className="yuga-editor-field">
            <span>{tr('Dauer (Min.)')}</span>
            <input
              className="field"
              type="number"
              min={0}
              step={15}
              value={draft.duration ?? 60}
              onChange={(event) => onChange({ duration: Number(event.target.value) || 0 })}
            />
          </div>
          <div className="yuga-editor-field">
            <span>{tr('Zeitzone')}</span>
            <select
              className="field"
              value={draft.timezone ?? LOCAL_ZONE}
              onChange={(event) => onChange({ timezone: event.target.value })}
            >
              {TIME_ZONES.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="yuga-editor-field">
          <span>{tr('Wiederholung')}</span>
          <select
            className="field"
            value={draft.repeat ?? 'none'}
            onChange={(event) => onChange({ repeat: event.target.value as RepeatRule })}
          >
            {REPEATS.map((item) => (
              <option key={item.value} value={item.value}>
                {tr(item.label)}
              </option>
            ))}
          </select>
        </div>

        <div className="yuga-editor-field">
          <span>{tr('Symbol')}</span>
          <div className="yuga-icon-grid">
            {EVENT_ICONS.map((icon) => (
              <button
                key={icon || 'none'}
                className={`yuga-icon-btn ${(draft.icon ?? '') === icon ? 'on' : ''}`}
                title={icon ? tr(RECORD_ICON_MAP[icon]?.label ?? icon) : tr('Ohne Symbol')}
                onClick={() => onChange({ icon })}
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
              title={tr('Kalenderfarbe')}
              onClick={() => onChange({ color: undefined })}
            >
              <CalendarDays size={11} />
            </button>
            {CALENDAR_COLORS.map((color) => (
              <button
                key={color}
                className={`yuga-swatch ${draft.color === color ? 'on' : ''}`}
                style={{ background: color }}
                title={color}
                onClick={() => onChange({ color })}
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
            placeholder={tr('Notizen zum Termin …')}
            onChange={(event) => onChange({ notes: event.target.value })}
          />
        </div>

        <div className="yuga-editor-actions">
          <button className="btn ghost sm" onClick={onDelete} title={tr('Termin löschen')}>
            <Trash2 size={12} />
          </button>
          <span className="spacer" />
          <button className="btn sm" onClick={onClose}>
            {tr('Abbrechen')}
          </button>
          <button className="btn primary sm" onClick={onSave} disabled={!draft.title.trim()}>
            <Check size={12} /> {tr('Speichern')}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* calendar app                                                       */
/* ------------------------------------------------------------------ */

type View = 'agenda' | 'day' | 'week' | 'month';

export function CalendarApp() {
  const [events, setEvents] = useState<YugaEvent[]>([]);
  const [storedCalendars, setCalendars] = useState<YugaCalendar[]>([]);
  const [ready, setReady] = useState(false);
  const today = new Date();
  const [view, setView] = useState<View>('month');
  const [cursor, setCursor] = useState(new Date(today.getFullYear(), today.getMonth(), today.getDate()));
  const [selected, setSelected] = useState(dateKey(today));
  const [draft, setDraft] = useState<YugaEvent | null>(null);
  const [quick, setQuick] = useState('');
  const [hidden, setHidden] = useState<string[]>([]);
  const [newCalendar, setNewCalendar] = useState<{ name: string; color: string } | null>(null);
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    event?: YugaEvent;
    date?: string;
  } | null>(null);

  /* Appointments are files, calendars are folders: load both and stay live. */
  useEffect(() => {
    let alive = true;
    const reload = async () => {
      await migrateYugaRecords();
      const [files, folders] = await Promise.all([
        loadAppointmentFiles(),
        ensureCalendarFolders(),
      ]);
      if (!alive) return;
      setEvents(files.map(appointmentFromFile));
      setCalendars(
        folders.map((folder) => ({
          id: folder.id,
          name: folder.name,
          color: folder.iconColor ?? '#4a7bd0',
        })),
      );
      setReady(true);
    };
    void reload();
    const onChange = () => void reload();
    window.addEventListener('yuga:files-changed', onChange);
    window.addEventListener('yuga:folders-changed', onChange);
    return () => {
      alive = false;
      window.removeEventListener('yuga:files-changed', onChange);
      window.removeEventListener('yuga:folders-changed', onChange);
    };
  }, []);

  const calendars = storedCalendars.length ? storedCalendars : DEFAULT_CALENDARS;
  const fallbackCalendar = calendars[0];

  const allEvents = useMemo(() => events, [events]);
  const calendarOf = (event: YugaEvent) =>
    calendars.find((item) => item.id === event.calendarId) ?? fallbackCalendar;
  const colorOf = (event: YugaEvent) => event.color || calendarOf(event)?.color || 'var(--accent)';
  const visible = (event: YugaEvent) => {
    const id = event.calendarId ?? fallbackCalendar?.id;
    return !hidden.includes(id ?? '');
  };

  const eventsOn = (key: string) =>
    allEvents.filter((event) => visible(event) && occursOn(event, key)).sort(
      (a, b) => startMinutes(a) - startMinutes(b),
    );

  const dayEvents = eventsOn(selected);

  const openNew = (date = selected) =>
    setDraft({
      id: uid('ev_'),
      date,
      title: '',
      calendarId: fallbackCalendar?.id,
      start: '09:00',
      duration: 60,
      timezone: LOCAL_ZONE,
      repeat: 'none',
      notes: '',
      icon: '',
    });

  const openEvent = (event: YugaEvent) =>
    setDraft({ ...event, icon: normalizeRecordIcon(event.icon) });

  const saveDraft = () => {
    if (!draft || !draft.title.trim()) return;
    const cleaned: YugaEvent = { ...draft, title: draft.title.trim() };
    setDraft(null);
    void saveAppointment(cleaned);
  };

  const removeDraft = () => {
    if (!draft) return;
    setDraft(null);
    void trashAppointment(draft.id);
  };

  const quickAdd = () => {
    const title = quick.trim();
    if (!title) return;
    const event: YugaEvent = {
      id: uid('ev_'),
      date: selected,
      title,
      calendarId: fallbackCalendar?.id,
      start: '09:00',
      duration: 60,
      timezone: LOCAL_ZONE,
      repeat: 'none',
    };
    setQuick('');
    void createAppointment(event);
  };

  const addCalendar = () => {
    if (!newCalendar || !newCalendar.name.trim()) return;
    const name = newCalendar.name.trim();
    const color = newCalendar.color;
    setNewCalendar(null);
    void createCalendarFolder(name, color);
  };

  const duplicateEvent = (event: YugaEvent) => {
    void createAppointment({
      ...event,
      id: uid('ev_'),
      title: `${event.title} (${tr('Kopie')})`,
    });
  };

  const removeCalendar = (id: string) => {
    if (calendars.length <= 1) return;
    const fallback = calendars.find((calendar) => calendar.id !== id);
    if (!fallback) return;
    void removeCalendarFolder(id, fallback.id);
    setHidden((current) => current.filter((item) => item !== id));
  };

  const shift = (direction: number) => {
    const date = new Date(cursor);
    if (view === 'month') date.setMonth(date.getMonth() + direction);
    else if (view === 'week') date.setDate(date.getDate() + 7 * direction);
    else date.setDate(date.getDate() + direction);
    setCursor(date);
    if (view !== 'month') setSelected(dateKey(date));
  };

  const goToday = () => {
    const now = new Date();
    setCursor(now);
    setSelected(dateKey(now));
  };

  const monthLabel = new Intl.DateTimeFormat('de-DE', {
    month: 'long',
    year: 'numeric',
  }).format(cursor);

  const dayLabelLong = new Intl.DateTimeFormat('de-DE', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const start = weekStart(view === 'week' ? cursor : parseDateKey(selected));
  const weekDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
  const weekEnd = weekDays[6];
  const weekLabel = `${new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: 'short' }).format(
    start,
  )} – ${new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(weekEnd)}`;

  /* Agenda: the next 60 days, grouped by day. */
  const agendaDays = useMemo(() => {
    const groups: { key: string; date: Date; events: YugaEvent[] }[] = [];
    for (let offset = 0; offset < 60; offset++) {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
      const key = dateKey(date);
      const list = eventsOn(key);
      if (list.length) groups.push({ key, date, events: list });
    }
    return groups;
    // Recompute whenever the events or the visibility change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, hidden, storedCalendars]);

  const title = view === 'month' ? monthLabel : view === 'week' ? weekLabel : dayLabelLong.format(cursor);

  return (
    <div className="yuga-calendar-app">
      <div className="yuga-cal-toolbar">
        <div className="yuga-tabs">
          {(
            [
              ['agenda', 'Termine'],
              ['day', 'Tag'],
              ['week', 'Woche'],
              ['month', 'Monat'],
            ] as [View, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              className={`yuga-tab ${view === id ? 'on' : ''}`}
              onClick={() => {
                setView(id);
                if (id === 'agenda') return;
                setCursor(parseDateKey(selected));
              }}
            >
              {tr(label)}
            </button>
          ))}
        </div>

        {view !== 'agenda' && (
          <div className="yuga-cal-nav">
            <button className="iconbtn" title={tr('Zurück')} onClick={() => shift(-1)}>
              <ChevronLeft size={15} />
            </button>
            <span className="yuga-cal-label">{title}</span>
            <button className="iconbtn" title={tr('Weiter')} onClick={() => shift(1)}>
              <ChevronRight size={15} />
            </button>
            <button className="btn ghost sm" onClick={goToday}>
              {tr('Heute')}
            </button>
          </div>
        )}

        <span className="spacer" />
        <button className="btn primary sm" onClick={() => openNew()}>
          <Plus size={12} /> {tr('Termin')}
        </button>
      </div>

      <div className="yuga-cal-chips">
        {calendars.map((calendar) => {
          const off = hidden.includes(calendar.id);
          return (
            <span key={calendar.id} className={`yuga-cal-chip ${off ? 'off' : ''}`}>
              <button
                className="yuga-cal-chip-main"
                title={off ? tr('Einblenden') : tr('Ausblenden')}
                onClick={() =>
                  setHidden((current) =>
                    current.includes(calendar.id)
                      ? current.filter((id) => id !== calendar.id)
                      : [...current, calendar.id],
                  )
                }
              >
                <span className="yuga-cal-dot" style={{ background: calendar.color }} />
                {calendar.name}
                {off ? <EyeOff size={10} /> : <Eye size={10} />}
              </button>
              {calendars.length > 1 && (
                <button
                  className="yuga-cal-chip-x"
                  title={tr('Kalender entfernen')}
                  onClick={() => removeCalendar(calendar.id)}
                >
                  <X size={9} />
                </button>
              )}
            </span>
          );
        })}
        {newCalendar ? (
          <span className="yuga-cal-new">
            <input
              className="field"
              autoFocus
              placeholder={tr('Name')}
              value={newCalendar.name}
              onChange={(event) => setNewCalendar({ ...newCalendar, name: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === 'Enter') addCalendar();
                if (event.key === 'Escape') setNewCalendar(null);
              }}
            />
            {CALENDAR_COLORS.map((color) => (
              <button
                key={color}
                className={`yuga-swatch sm ${newCalendar.color === color ? 'on' : ''}`}
                style={{ background: color }}
                onClick={() => setNewCalendar({ ...newCalendar, color })}
              />
            ))}
            <button className="iconbtn" title={tr('Hinzufügen')} onClick={addCalendar}>
              <Check size={12} />
            </button>
            <button className="iconbtn" title={tr('Abbrechen')} onClick={() => setNewCalendar(null)}>
              <X size={12} />
            </button>
          </span>
        ) : (
          <button
            className="yuga-cal-add"
            onClick={() => setNewCalendar({ name: '', color: CALENDAR_COLORS[0] })}
          >
            <Plus size={11} /> {tr('Kalender')}
          </button>
        )}
      </div>

      <div className="yuga-cal-body">
        <section className="yuga-panel yuga-cal-main">
          {view === 'month' && (
            <>
              <div className="yuga-weekdays mono">
                {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((day) => (
                  <span key={day}>{day}</span>
                ))}
              </div>
              <div className="yuga-month-grid">
                {monthCells(cursor).map((date, index) => {
                  if (!date) return <span key={`empty-${index}`} className="yuga-day empty" />;
                  const key = dateKey(date);
                  const list = eventsOn(key);
                  const isToday = key === dateKey(new Date());
                  return (
                    <button
                      key={key}
                      className={`yuga-day ${key === selected ? 'selected' : ''} ${isToday ? 'today' : ''}`}
                      onClick={() => {
                        setSelected(key);
                        setCursor(date);
                      }}
                      onDoubleClick={() => openNew(key)}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        setMenu({ x: event.clientX, y: event.clientY, date: key });
                      }}
                    >
                      <span className="yuga-day-number">{date.getDate()}</span>
                      <span className="yuga-day-events">
                        {list.slice(0, 2).map((event) => (
                          <span
                            key={event.id}
                            className="yuga-day-chip"
                            style={{ borderColor: colorOf(event) }}
                          >
                            {event.start ? `${event.start} ` : ''}
                            {event.icon && <RecordIcon icon={event.icon} size={10} />}{' '}
                            {event.title}
                          </span>
                        ))}
                        {list.length > 2 && (
                          <span className="yuga-day-more mono">+{list.length - 2}</span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {view === 'week' && (
            <div className="yuga-week-view">
              {weekDays.map((date) => {
                const key = dateKey(date);
                const list = eventsOn(key);
                return (
                  <div
                    key={key}
                    className={`yuga-week-col ${key === selected ? 'selected' : ''}`}
                    onClick={() => setSelected(key)}
                  >
                    <div className="yuga-week-head">
                      <span className="mono">
                        {new Intl.DateTimeFormat('de-DE', { weekday: 'short' }).format(date)}
                      </span>
                      <span className={key === dateKey(new Date()) ? 'today' : ''}>
                        {date.getDate()}
                      </span>
                    </div>
                    <div className="yuga-week-list">
                      {list.map((event) => (
                        <EventItem
                          key={event.id}
                          event={event}
                          color={colorOf(event)}
                          onOpen={() => openEvent(event)}
                          onMenu={(position) =>
                            setMenu({ ...position, event })
                          }
                          showCalendar
                          calendarName={calendarOf(event)?.name}
                        />
                      ))}
                      {!list.length && <span className="yuga-week-empty">—</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {view === 'day' && (
            <div className="yuga-day-view">
              <div className="yuga-day-view-head">
                <span className="yuga-cal-label">{dayLabelLong.format(parseDateKey(selected))}</span>
              </div>
              {dayEvents.length ? (
                dayEvents.map((event) => (
                  <EventItem
                    key={event.id}
                    event={event}
                    color={colorOf(event)}
                    onOpen={() => openEvent(event)}
                          onMenu={(position) =>
                            setMenu({ ...position, event })
                          }
                    showCalendar
                    calendarName={calendarOf(event)?.name}
                  />
                ))
              ) : (
                <p className="yuga-muted">{tr('Keine Termine an diesem Tag.')}</p>
              )}
            </div>
          )}

          {view === 'agenda' && (
            <div className="yuga-agenda">
              <div className="yuga-panel-head">
                <span className="yuga-panel-title">{tr('Nächste Termine')}</span>
                <span className="yuga-muted mono">60 {tr('Tage')}</span>
              </div>
              {ready && !agendaDays.length && (
                <p className="yuga-muted">{tr('Keine kommenden Termine.')}</p>
              )}
              {agendaDays.map((group) => (
                <div className="yuga-agenda-group" key={group.key}>
                  <div className="yuga-agenda-date mono">
                    {new Intl.DateTimeFormat('de-DE', {
                      weekday: 'short',
                      day: '2-digit',
                      month: 'short',
                    }).format(group.date)}
                    {group.key === dateKey(today) && <span className="yuga-agenda-today">{tr('heute')}</span>}
                  </div>
                  <div className="yuga-agenda-items">
                    {group.events.map((event) => (
                      <EventItem
                        key={event.id}
                        event={event}
                        color={colorOf(event)}
                        onOpen={() => openEvent(event)}
                          onMenu={(position) =>
                            setMenu({ ...position, event })
                          }
                        showCalendar
                        calendarName={calendarOf(event)?.name}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <aside className="yuga-cal-side">
          {draft ? (
            <EventEditor
              draft={draft}
              calendars={calendars}
              onChange={(patch) => setDraft((current) => (current ? { ...current, ...patch } : current))}
              onSave={saveDraft}
              onDelete={removeDraft}
              onClose={() => setDraft(null)}
            />
          ) : (
            <section className="yuga-panel yuga-day-panel">
              <div className="yuga-panel-head">
                <span className="yuga-panel-title">{dayLabelLong.format(parseDateKey(selected))}</span>
                <button className="iconbtn" title={tr('Termin hinzufügen')} onClick={() => openNew()}>
                  <Plus size={13} />
                </button>
              </div>
              <div className="yuga-event-form">
                <input
                  className="field"
                  placeholder={tr('Termin hinzufügen …')}
                  value={quick}
                  onChange={(event) => setQuick(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') quickAdd();
                  }}
                />
                <button className="btn primary sm" onClick={quickAdd} disabled={!quick.trim()}>
                  <Plus size={12} />
                </button>
              </div>
              {dayEvents.length === 0 ? (
                <p className="yuga-muted">{tr('Keine Termine an diesem Tag.')}</p>
              ) : (
                <div className="yuga-event-list">
                  {dayEvents.map((event) => (
                    <div
                      className="yuga-event-row"
                      key={event.id}
                      onContextMenu={(pointer) => {
                        pointer.preventDefault();
                        setMenu({ x: pointer.clientX, y: pointer.clientY, event });
                      }}
                    >
                      <span
                        className="yuga-event-dot"
                        style={{ background: colorOf(event) }}
                      />
                      <span className="truncate">
                        {event.icon && <RecordIcon icon={event.icon} size={11} />}{' '}
                        {event.title}
                      </span>
                      <span className="yuga-event-row-time mono">{event.start ?? ''}</span>
                      <button
                        className="iconbtn"
                        title={tr('Termin bearbeiten')}
                        onClick={() => openEvent(event)}
                      >
                        <Clock size={11} />
                      </button>
                      <button
                        className="iconbtn"
                        title={tr('Termin löschen')}
                        onClick={() => {
                          setEvents((current) => current.filter((item) => item.id !== event.id));
                          void trashAppointment(event.id);
                        }}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </aside>
      </div>

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={
            menu.event
              ? [
                  {
                    id: 'edit',
                    label: tr('Bearbeiten'),
                    icon: <Pencil size={12} />,
                    onSelect: () => openEvent(menu.event!),
                  },
                  {
                    id: 'duplicate',
                    label: tr('Duplizieren'),
                    icon: <Copy size={12} />,
                    onSelect: () => duplicateEvent(menu.event!),
                  },
                  {
                    id: 'delete',
                    label: tr('Löschen'),
                    icon: <Trash2 size={12} />,
                    danger: true,
                    onSelect: () => {
                      setEvents((current) =>
                        current.filter((item) => item.id !== menu.event!.id),
                      );
                      void trashAppointment(menu.event!.id);
                    },
                  },
                ]
              : [
                  {
                    id: 'new',
                    label: tr('Neuer Termin'),
                    icon: <Plus size={12} />,
                    onSelect: () => openNew(menu.date ?? selected),
                  },
                  {
                    id: 'today',
                    label: tr('Heute'),
                    icon: <CalendarDays size={12} />,
                    onSelect: goToday,
                  },
                ]
          }
        />
      )}
    </div>
  );
}
