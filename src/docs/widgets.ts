/**
 * Canvas widgets: small live cards on the infinite canvas.
 *
 * Every widget is one `widget` element with a `widget` discriminator and a
 * flat set of optional-ish fields. The factory fills all of them, so the
 * renderer never has to guard against missing values.
 */
import { evaluateQuiet } from '../math/engine';
import type { WidgetElement, WidgetKind } from './types';

/** Slice colours of the wheel widget, shared with its option chips. */
export const WHEEL_COLORS = [
  '#C94F3A',
  '#26796E',
  '#4A5FA8',
  '#A9761C',
  '#82466F',
  '#4A753D',
  '#A83C56',
  '#356E96',
];

export interface WidgetMeta {
  kind: WidgetKind;
  label: string;
  group: string;
  glyph: string;
  w: number;
  h: number;
  /** Kept for saved documents, no longer offered in the insert menu. */
  menu?: false;
}

/* `Inhalt` widgets share the Basics grid in the insert menu; only the
   remaining groups get their own section. */
export const WIDGET_GROUPS = ['Live', 'Rechnen', 'Yuga'] as const;

/** Widgets have no glow by default; the overlay can add one. */
export const WIDGET_DEFAULT_SHADOW_RADIUS = 0;

export function defaultWidgetShadow(): { color: string; radius: number } {
  return { color: 'transparent', radius: WIDGET_DEFAULT_SHADOW_RADIUS };
}

export const DEFAULT_INTERVAL_PLAN = [
  { label: 'Focus', seconds: 300 },
  { label: 'Break', seconds: 60 },
];

export const WIDGETS: WidgetMeta[] = [
  { kind: 'link', label: 'Link-Chip', group: 'Inhalt', glyph: '🔗', w: 300, h: 74 },
  { kind: 'file', label: 'Datei-Link', group: 'Inhalt', glyph: '📄', w: 300, h: 74 },
  { kind: 'filecard', label: 'File integration', group: 'Inhalt', glyph: '🗂', w: 320, h: 92 },
  { kind: 'site', label: 'Website', group: 'Inhalt', glyph: '🌐', w: 460, h: 300 },
  { kind: 'pdf', label: 'Datei-Ausdruck', group: 'Inhalt', glyph: '📑', w: 420, h: 520 },
  { kind: 'date', label: 'Datum / Termin', group: 'Inhalt', glyph: '📅', w: 260, h: 118, menu: false },
  { kind: 'contact', label: 'Kontakt', group: 'Inhalt', glyph: '👤', w: 300, h: 128, menu: false },
  { kind: 'place', label: 'Ort', group: 'Inhalt', glyph: '📍', w: 360, h: 260 },
  { kind: 'quote', label: 'Zitat', group: 'Inhalt', glyph: '❝', w: 340, h: 150 },
  { kind: 'task', label: 'Aufgabe', group: 'Inhalt', glyph: '☑', w: 300, h: 62, menu: false },
  { kind: 'symbol', label: 'Symbol & Emoji', group: 'Inhalt', glyph: '😀', w: 120, h: 120 },
  { kind: 'timer', label: 'Timer', group: 'Live', glyph: '⏲', w: 240, h: 148 },
  { kind: 'interval', label: 'Intervall-Timer', group: 'Live', glyph: '⏳', w: 300, h: 196 },
  { kind: 'stopwatch', label: 'Stoppuhr', group: 'Live', glyph: '⏱', w: 240, h: 148 },
  { kind: 'alarm', label: 'Wecker', group: 'Live', glyph: '⏰', w: 240, h: 138 },
  { kind: 'worldclock', label: 'Weltuhr', group: 'Live', glyph: '🌍', w: 260, h: 190 },
  { kind: 'metronome', label: 'Metronom', group: 'Live', glyph: '🎵', w: 230, h: 168 },
  { kind: 'tuner', label: 'Tuner', group: 'Live', glyph: '🎸', w: 260, h: 168 },
  { kind: 'weather', label: 'Wetter', group: 'Live', glyph: '🌤', w: 300, h: 210 },
  { kind: 'stock', label: 'Aktie', group: 'Live', glyph: '📈', w: 320, h: 214 },
  { kind: 'calculator', label: 'Taschenrechner', group: 'Rechnen', glyph: '🖩', w: 280, h: 294 },
  { kind: 'unit', label: 'Einheiten', group: 'Rechnen', glyph: '⇄', w: 300, h: 176 },
  { kind: 'equation', label: 'Gleichungslöser', group: 'Rechnen', glyph: '𝑥', w: 320, h: 150 },
  { kind: 'graph', label: 'Funktionsgraph', group: 'Rechnen', glyph: '📈', w: 340, h: 240 },
  { kind: 'graph3d', label: '3D-Graph', group: 'Rechnen', glyph: '🧊', w: 360, h: 300 },
  { kind: 'chart', label: 'Diagramm', group: 'Rechnen', glyph: '📊', w: 340, h: 240 },
  { kind: 'mathtable', label: 'Math table', group: 'Rechnen', glyph: '▦', w: 560, h: 360 },
  { kind: 'flashcard', label: 'Flashcard', group: 'Live', glyph: '🃏', w: 300, h: 180 },
  { kind: 'quiz', label: 'Quiz', group: 'Live', glyph: '❓', w: 340, h: 310 },
  { kind: 'poll', label: 'Umfrage', group: 'Live', glyph: '📊', w: 340, h: 320 },
  { kind: 'wheel', label: 'Glücksrad', group: 'Live', glyph: '🎯', w: 180, h: 180 },
  { kind: 'dice', label: 'Würfel', group: 'Live', glyph: '🎲', w: 118, h: 118 },
  { kind: 'coin', label: 'Münzwurf', group: 'Live', glyph: '🪙', w: 118, h: 118 },
  { kind: 'chess', label: 'Schach', group: 'Live', glyph: '♞', w: 380, h: 448 },
  { kind: 'audio', label: 'Audio', group: 'Inhalt', glyph: '▶', w: 360, h: 96 },
  { kind: 'video', label: 'Video', group: 'Inhalt', glyph: '🎬', w: 420, h: 250 },
  { kind: 'pinned', label: 'Pinned', group: 'Yuga', glyph: '📌', w: 340, h: 260 },
  { kind: 'recent', label: 'Zuletzt geöffnet', group: 'Yuga', glyph: '🕘', w: 340, h: 260 },
  { kind: 'tasks', label: 'Offene Tasks', group: 'Yuga', glyph: '☑', w: 340, h: 250 },
  { kind: 'mail', label: 'E-Mail', group: 'Yuga', glyph: '✉', w: 340, h: 240 },
  { kind: 'minimizable', label: 'Minimizable', group: 'Inhalt', glyph: '🗒', w: 320, h: 240 },
];

export const widgetMeta = (kind: WidgetKind) =>
  WIDGETS.find((item) => item.kind === kind) ?? WIDGETS[0];

export const isWidget = (el: unknown): el is WidgetElement =>
  !!el && (el as WidgetElement).type === 'widget';

/** Headline used in layer lists, scene panels and export. */
export function widgetTitle(el: WidgetElement): string {
  switch (el.widget) {
    case 'link':
    case 'file':
    case 'site':
    case 'pdf':
    case 'audio':
    case 'video':
      return el.title?.trim() || widgetMeta(el.widget).label;
    case 'date':
      return el.title?.trim() || 'Termin';
    case 'contact':
      return el.title?.trim() || 'Kontakt';
    case 'place':
      return el.text?.trim() || 'Ort';
    case 'weather':
      return el.text?.trim() || 'Wetter';
    case 'stock':
      return (el.text || '').trim() || 'Aktie';
    case 'quote':
      return el.text?.trim() || 'Zitat';
    case 'task':
      return el.text?.trim() || 'Aufgabe';
    case 'emoji':
    case 'symbol':
      return el.glyph && !el.glyph.startsWith('icon:')
        ? el.glyph
        : widgetMeta(el.widget).label;
    case 'calculator':
    case 'equation':
    case 'graph':
    case 'graph3d':
      return el.expression || widgetMeta(el.widget).label;
    case 'chart':
      return el.title?.trim() || 'Diagramm';
    case 'mathtable':
      return el.title?.trim() || 'Math table';
    case 'flashcard':
      return el.text?.trim() || 'Flashcard';
    case 'quiz':
    case 'poll':
      return el.text?.trim() || widgetMeta(el.widget).label;
    case 'wheel':
      return el.title?.trim() || 'Glücksrad';
    case 'pinned':
      return el.title?.trim() || 'Pinned';
    case 'recent':
      return el.title?.trim() || 'Zuletzt geöffnet';
    case 'tasks':
      return el.title?.trim() || 'Offene Tasks';
    case 'mail':
      return el.title?.trim() || 'E-Mail';
    case 'minimizable':
    case 'compromised':
      return el.title?.trim() || 'Note';
    default:
      return widgetMeta(el.widget).label;
  }
}

/** One-line summary for the layer list. */
export function widgetPreview(el: WidgetElement): string {
  const title = widgetTitle(el);
  return title.length > 28 ? `${title.slice(0, 27)}…` : title;
}

const localDate = () => {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
};

export function createWidget(
  kind: WidgetKind,
  at: { x: number; y: number },
  palette: { ink: string; accent: string; background: string; surface: string },
): WidgetElement {
  const meta = widgetMeta(kind);
  const shadow = defaultWidgetShadow();
  return {
    id: `wd_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`,
    type: 'widget',
    widget: kind,
    x: Math.round(at.x - meta.w / 2),
    y: Math.round(at.y - meta.h / 2),
    w: meta.w,
    h: meta.h,
    title:
      kind === 'site' ? 'Website' : kind === 'chart' ? 'Diagramm' : '',
    text:
      kind === 'quote'
        ? 'cogito ergo sum'
        : kind === 'task'
          ? 'Neue Aufgabe'
          : kind === 'flashcard'
            ? 'Frage'
            : kind === 'quiz'
              ? 'What is the capital of France?'
              : kind === 'poll'
                ? 'Where should we eat on Friday?'
                : kind === 'place'
                  ? 'Alexanderplatz, Berlin'
                  : kind === 'weather'
                    ? 'Berlin'
                    : kind === 'stock'
                      ? 'NET'
                      : '',
    url: kind === 'site' ? 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' : '',
    fileId: '',
    date: localDate(),
    time: kind === 'alarm' ? '07:00' : '09:00',
    author: kind === 'quote' ? 'René Descartes' : '',
    role: '',
    email: '',
    phone: '',
    done: false,
    glyph: kind === 'emoji' ? '✨' : kind === 'symbol' ? '😀' : '',
    glyphShape: 'none',
    zones: ['Europe/Berlin', 'Europe/London', 'America/New_York', 'Asia/Tokyo'],
    bpm: 100,
    beatsPerBar: 4,
    beatUnit: 4,
    intervals: kind === 'interval' ? DEFAULT_INTERVAL_PLAN.map((step) => ({ ...step })) : [],
    rounds: 3,
    restSeconds: 60,
    seconds: 300,
    expression:
      kind === 'calculator'
        ? '12 * 8'
        : kind === 'equation'
          ? 'x^2 - 5x + 6 = 0'
          : kind === 'graph'
            ? 'sin(x)'
            : kind === 'graph3d'
              ? 'sin(x) * cos(y)'
              : '',
    keypad: kind === 'equation',
    calcOutput: 'decimal',
    calcAngle: 'rad',
    calcDecimals: 10,
    value: ['pinned', 'recent', 'tasks', 'mail'].includes(kind) ? 4 : 1,
    stockRange: '1mo',
    cells: [],
    fromUnit: 'km',
    toUnit: 'mi',
    values: kind === 'chart' ? [3, 5, 2, 6, 4] : [],
    labels: kind === 'chart' ? ['Mo', 'Di', 'Mi', 'Do', 'Fr'] : [],
    back: kind === 'flashcard' ? 'Antwort' : '',
    options:
      kind === 'wheel'
        ? ['Ja', 'Nein', 'Vielleicht', 'Later']
        : kind === 'quiz'
          ? ['Paris', 'Berlin', 'Madrid', 'Rom']
          : kind === 'poll'
            ? ['Pizza', 'Sushi', 'Tacos', 'Salad']
            : [],
    optionColors: kind === 'wheel' ? WHEEL_COLORS.slice(0, 4) : [],
    shadowColor: shadow.color,
    shadowRadius: shadow.radius,
    src: '',
    chessMoves: [],
    noteStrokes: [],
    collapsed: false,
    quizCorrect: 0,
    quizChoice: -1,
    pollVotes: kind === 'poll' ? [0, 0, 0, 0] : [],
    pollChoice: -1,
    fill: palette.surface,
    color: palette.ink,
    accent: palette.accent,
    borderColor: palette.ink,
    radius: 12,
    fontSize: 14,
  };
}

/* ------------------------------------------------------------------ */
/* Units                                                              */
/* ------------------------------------------------------------------ */

export interface UnitDef {
  key: string;
  label: string;
  group: string;
  factor: number;
  offset: number;
}

export const UNITS: UnitDef[] = [
  { key: 'm', label: 'Meter', group: 'Länge', factor: 1, offset: 0 },
  { key: 'km', label: 'Kilometer', group: 'Länge', factor: 1000, offset: 0 },
  { key: 'cm', label: 'Zentimeter', group: 'Länge', factor: 0.01, offset: 0 },
  { key: 'mm', label: 'Millimeter', group: 'Länge', factor: 0.001, offset: 0 },
  { key: 'mi', label: 'Meile', group: 'Länge', factor: 1609.344, offset: 0 },
  { key: 'yd', label: 'Yard', group: 'Länge', factor: 0.9144, offset: 0 },
  { key: 'ft', label: 'Fuß', group: 'Länge', factor: 0.3048, offset: 0 },
  { key: 'in', label: 'Zoll', group: 'Länge', factor: 0.0254, offset: 0 },
  { key: 'kg', label: 'Kilogramm', group: 'Masse', factor: 1, offset: 0 },
  { key: 'g', label: 'Gramm', group: 'Masse', factor: 0.001, offset: 0 },
  { key: 't', label: 'Tonne', group: 'Masse', factor: 1000, offset: 0 },
  { key: 'lb', label: 'Pfund', group: 'Masse', factor: 0.45359237, offset: 0 },
  { key: 'oz', label: 'Unze', group: 'Masse', factor: 0.028349523125, offset: 0 },
  { key: 'c', label: 'Celsius', group: 'Temperatur', factor: 1, offset: 273.15 },
  { key: 'f', label: 'Fahrenheit', group: 'Temperatur', factor: 5 / 9, offset: 459.67 },
  { key: 'k', label: 'Kelvin', group: 'Temperatur', factor: 1, offset: 0 },
  { key: 's', label: 'Sekunde', group: 'Zeit', factor: 1, offset: 0 },
  { key: 'min', label: 'Minute', group: 'Zeit', factor: 60, offset: 0 },
  { key: 'h', label: 'Stunde', group: 'Zeit', factor: 3600, offset: 0 },
  { key: 'd', label: 'Tag', group: 'Zeit', factor: 86400, offset: 0 },
  { key: 'b', label: 'Byte', group: 'Daten', factor: 1, offset: 0 },
  { key: 'kb', label: 'Kilobyte', group: 'Daten', factor: 1024, offset: 0 },
  { key: 'mb', label: 'Megabyte', group: 'Daten', factor: 1024 ** 2, offset: 0 },
  { key: 'gb', label: 'Gigabyte', group: 'Daten', factor: 1024 ** 3, offset: 0 },
];

export const unitByKey = (key: string) => UNITS.find((u) => u.key === key);

export function convertUnit(value: number, from: string, to: string): number | null {
  const a = unitByKey(from);
  const b = unitByKey(to);
  if (!a || !b || a.group !== b.group) return null;
  const base = (value + a.offset) * a.factor;
  return base / b.factor - b.offset;
}

/** Only units of the group the current `from` unit belongs to. */
export const unitsOfGroup = (fromKey: string) => {
  const group = unitByKey(fromKey)?.group;
  return UNITS.filter((u) => u.group === group);
};

export const formatUnit = (value: number) =>
  new Intl.NumberFormat('de-DE', { maximumFractionDigits: 6 }).format(value);

/* ------------------------------------------------------------------ */
/* Equations                                                          */
/* ------------------------------------------------------------------ */

export interface EquationResult {
  solutions: number[];
  error?: string;
  degree: number;
}

/**
 * Solve polynomial equations up to degree 2 by sampling f(x) = lhs - rhs at
 * three points and reading the coefficients back. The maths engine does the
 * parsing, so `sin(x)`, `sqrt` and friends are accepted (and reported as
 * unsolvable rather than returning nonsense).
 */
export function solveEquation(input: string): EquationResult {
  const cleaned = input.trim();
  if (!cleaned) return { solutions: [], degree: 0, error: 'No equation' };
  const parts = cleaned.split('=');
  if (parts.length > 2) return { solutions: [], degree: 0, error: 'Too many equals signs' };
  const expr = parts.length === 2 ? `(${parts[0]}) - (${parts[1]})` : `(${parts[0]})`;
  const f = (x: number) => evaluateQuiet(expr, { vars: { x } });
  const f0 = f(0);
  const f1 = f(1);
  const f2 = f(2);
  if (f0 === null || f1 === null || f2 === null) {
    return { solutions: [], degree: 0, error: 'Expression cannot be read' };
  }
  const a = (f2 - 2 * f1 + f0) / 2;
  const b = f1 - f0 - a;
  const c = f0;
  const small = (v: number) => Math.abs(v) < 1e-9;

  if (small(a)) {
    if (small(b)) {
      return {
        solutions: [],
        degree: 0,
        error: small(c) ? 'Always true (infinitely many solutions)' : 'No solution',
      };
    }
    return { solutions: [-c / b], degree: 1 };
  }

  const disc = b * b - 4 * a * c;
  if (disc < -1e-9) return { solutions: [], degree: 2, error: 'No real solution' };
  const root = Math.sqrt(Math.max(0, disc));
  const solutions = [(-b + root) / (2 * a), (-b - root) / (2 * a)]
    .sort((l, r) => l - r)
    .map((v) => Number(v.toPrecision(10)));
  if (solutions.length === 2 && Math.abs(solutions[0] - solutions[1]) < 1e-9) {
    return { solutions: [solutions[0]], degree: 2 };
  }
  return { solutions, degree: 2 };
}

export const formatSolution = (value: number) =>
  new Intl.NumberFormat('de-DE', { maximumFractionDigits: 6 }).format(value);

/* ------------------------------------------------------------------ */
/* Graph & chart helpers                                              */
/* ------------------------------------------------------------------ */

export interface GraphData {
  segments: string[];
  yMin: number;
  yMax: number;
  error?: string;
}

/** Sample a function into SVG path segments for a `w × h` box. */
export function graphData(expression: string, w: number, h: number, samples = 240): GraphData {
  if (!expression.trim()) return { segments: [], yMin: -1, yMax: 1, error: 'No expression' };
  const xMin = -10;
  const xMax = 10;
  const points: { x: number; y: number }[] = [];
  let valid = false;
  for (let i = 0; i <= samples; i++) {
    const x = xMin + ((xMax - xMin) * i) / samples;
    const y = evaluateQuiet(expression, { vars: { x } });
    if (y !== null) valid = true;
    points.push({ x, y: y === null ? Number.NaN : y });
  }
  if (!valid) return { segments: [], yMin: -1, yMax: 1, error: 'Kein Ergebnis' };
  let yMin = Infinity;
  let yMax = -Infinity;
  for (const p of points) {
    if (!Number.isFinite(p.y)) continue;
    if (Math.abs(p.y) > 1e6) continue;
    yMin = Math.min(yMin, p.y);
    yMax = Math.max(yMax, p.y);
  }
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
    return { segments: [], yMin: -1, yMax: 1, error: 'Range too large' };
  }
  if (yMax - yMin < 1e-6) {
    yMin -= 1;
    yMax += 1;
  }
  const padY = (yMax - yMin) * 0.08;
  yMin -= padY;
  yMax += padY;
  const sx = (x: number) => ((x - xMin) / (xMax - xMin)) * w;
  const sy = (y: number) => h - ((y - yMin) / (yMax - yMin)) * h;

  const segments: string[] = [];
  let current: string[] = [];
  let previous: number | null = null;
  for (const p of points) {
    if (!Number.isFinite(p.y) || Math.abs(p.y) > 1e6) {
      if (current.length) segments.push(current.join(' '));
      current = [];
      previous = null;
      continue;
    }
    // Break on a jump larger than the visible height (asymptote).
    if (previous !== null && Math.abs(p.y - previous) > (yMax - yMin) * 3) {
      if (current.length) segments.push(current.join(' '));
      current = [];
    }
    const cmd = current.length ? 'L' : 'M';
    current.push(`${cmd} ${sx(p.x).toFixed(2)} ${sy(p.y).toFixed(2)}`);
    previous = p.y;
  }
  if (current.length) segments.push(current.join(' '));
  return { segments, yMin, yMax };
}

export function parseSeries(text: string): number[] {
  return text
    .split(/[\s,;]+/)
    .map((part) => part.replace(',', '.'))
    .map((part) => Number(part))
    .filter((n) => Number.isFinite(n));
}

export const seriesText = (values: number[]) => values.join(', ');
export const labelsText = (labels: string[]) => labels.join(', ');
