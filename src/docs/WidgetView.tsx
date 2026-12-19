import { createPortal } from 'react-dom';
import { tr } from '../lib/i18n';
import { getSettings } from '../lib/settings';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  Clock,
  Copy,
  Eraser,
  Highlighter,
  Loader2,
  Mail,
  Minus,
  MousePointer2,
  Pause,
  PenTool,
  Pin,
  Play,
  Plus,
  RotateCw,
  ScanLine,
  SlidersHorizontal,
  Spline,
  Square,
  SquareCheckBig,
  StickyNote,
  Trash2,
  Type,
} from 'lucide-react';
import { appById } from '../lib/apps';
import { isIconGlyph, iconGlyphId } from './GlyphPicker';
import { RecordIcon } from '../lib/recordIcons';
import { filePath } from '../lib/fileRoutes';
import { TileMap } from '../components/TileMap';
import { centerFromEmbed, geocode, type GeoPoint } from '../lib/geo';
import { copyText } from '../lib/clipboard';
import { evaluateQuiet, formatFraction, formatNumber, fractionParts } from '../math/engine';
import { Graph3DView } from './Graph3DView';
import { elementBounds, shapePath } from './geometry';
import { applyPadKey, MathKeypad } from './MathPad';
import { CalcStaticView, CalcVisualEditor } from './CalcVisual';
import {
  calcToExpression,
  isCalcOp,
  normalizeCalcTree,
  parsePlainExpression,
  symbolicCalcTree,
  type CalcSeq,
} from './calcTree';
import { fromLatex, toLatex } from './latex';
import { useDocStore } from './store';
import { paletteById, withAlpha } from '../lib/palettes';
import { ChessView } from './ChessView';
import { TunerView } from './TunerView';
import { WeatherView } from './WeatherView';
import { StockView } from './StockView';
import { MathTableView } from './MathTableView';
import { MediaSourceDialog } from './MediaSourceDialog';
import { scanFilePage } from './docScan';
import { toast } from '../lib/toast';
import { uid } from '../lib/utils';
import { PollView, QuizView } from './ChoiceWidgets';
import { useWorkspaceData } from './widgetData';
import {
  registerLiveNode,
  setLiveState,
  useLiveEntry,
  useLiveState,
  useLiveWindow,
  type LiveEntry,
} from './liveWidgets';
import {
  DEFAULT_INTERVAL_PLAN,
  defaultWidgetShadow,
  convertUnit,
  formatSolution,
  formatUnit,
  graphData,
  solveEquation,
  unitByKey,
  unitsOfGroup,
  WHEEL_COLORS,
  widgetMeta,
  widgetTitle,
} from './widgets';
import type { ImageElement, NotePoint, NoteStroke, ShapeKind, WidgetElement } from './types';

/* ------------------------------------------------------------------ */
/* tiny helpers                                                       */
/* ------------------------------------------------------------------ */

const two = (n: number) => String(n).padStart(2, '0');

const clock = (totalSeconds: number) => {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${two(Math.floor(s / 60))}:${two(s % 60)}`;
};

const stopwatchText = (ms: number) => {
  const total = Math.max(0, ms);
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const hundredths = Math.floor((total % 1000) / 10);
  return `${two(minutes)}:${two(seconds)}.${two(hundredths)}`;
};

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url.replace(/^https?:\/\//, '').split('/')[0];
  }
};

const writeWidget = (id: string, patch: Partial<WidgetElement>, record = false) =>
  useDocStore.getState().updateElement(id, patch, record);

const accentOf = (el: WidgetElement) => withAlpha(el.accent, el.accentAlpha ?? 1);
const fillOf = (el: WidgetElement) => withAlpha(el.fill, el.fillAlpha ?? 1);
const inkOf = (el: WidgetElement) => withAlpha(el.color, el.colorAlpha ?? 1);

/**
 * A piece of widget text that is edited in place: click it, type, press
 * Enter or click away. Used in the text app so a quote or a task can be
 * changed without opening the inspector.
 */
function EditableText({
  value,
  onCommit,
  placeholder,
  className,
}: {
  value: string;
  onCommit: (next: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (node && node.textContent !== value) node.textContent = value;
  }, [value]);
  return (
    <span
      ref={ref}
      className={`w-edit${className ? ` ${className}` : ''}`}
      contentEditable
      suppressContentEditableWarning
      spellCheck={false}
      role="textbox"
      aria-label={placeholder}
      data-widget-hit
      data-placeholder={placeholder}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (event.key === 'Escape') {
          if (ref.current) ref.current.textContent = value;
          event.currentTarget.blur();
        }
      }}
      onBlur={(event) => {
        const next = (event.currentTarget.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (next !== value) onCommit(next);
      }}
    />
  );
}

let audioCtx: AudioContext | null = null;

/** Short click/tone for metronome, timer and alarm. */
function beep(frequency = 660, duration = 90) {
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    audioCtx ??= new Ctor();
    const ctx = audioCtx;
    if (ctx.state === 'suspended') void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration / 1000);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration / 1000 + 0.02);
  } catch {
    /* audio is a bonus, never an error */
  }
}

/* ------------------------------------------------------------------ */
/* Place / OpenStreetMap                                              */
/* ------------------------------------------------------------------ */

const OSM_EMBED_URL = /openstreetmap\.org\/export\/embed\.html/i;

function PlaceView({ el }: { el: WidgetElement }) {
  /* Older documents only had the embed URL — keep their centre. */
  const fromUrl = useMemo(
    () => (OSM_EMBED_URL.test(el.url) ? centerFromEmbed(el.url) : null),
    [el.url],
  );
  const committed = (el.text || '').trim();
  const navigate = useNavigate();
  const [draft, setDraft] = useState(committed);
  const [point, setPoint] = useState<GeoPoint | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [reloadKey, setReloadKey] = useState(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => setDraft(committed), [committed]);

  useEffect(() => {
    let alive = true;
    if (!committed) {
      setPoint(null);
      setStatus('idle');
      return;
    }
    setStatus('loading');
    geocode(committed, attempt > 0).then((result) => {
      if (!alive) return;
      setPoint(result);
      setStatus(result ? 'ready' : 'error');
    });
    return () => {
      alive = false;
    };
  }, [committed, attempt]);

  const commit = () => {
    const next = draft.trim();
    if (next !== committed) writeWidget(el.id, { text: next });
  };

  const centre = point ?? fromUrl?.center ?? null;
  const zoom = el.mapZoom ?? fromUrl?.zoom ?? 15;
  const mapHref = centre
    ? `/map/view?lat=${centre.lat.toFixed(6)}&lon=${centre.lon.toFixed(6)}&zoom=${zoom}${
        committed ? `&q=${encodeURIComponent(committed)}` : ''
      }`
    : '/map/view';

  return (
    <div className="w-place" data-widget-hit>
      <div className="w-place-bar">
        <input
          className="w-place-input"
          value={draft}
          placeholder={tr('Adresse')}
          aria-label={tr('Adresse')}
          data-widget-hit
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commit();
              event.currentTarget.blur();
            }
          }}
        />
        <button
          className="w-place-btn"
          title={tr('Neu laden')}
          aria-label={tr('Neu laden')}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => {
            setReloadKey((value) => value + 1);
            setAttempt((value) => value + 1);
          }}
        >
          <RotateCw size={11} />
        </button>
        <a
          className="w-place-link"
          href={mapHref}
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
            event.preventDefault();
            navigate(mapHref);
          }}
        >
          MAP ↗
        </a>
      </div>
      <div className="w-place-map">
        {centre ? (
          <TileMap
            center={centre}
            zoom={zoom}
            pins={point ? [{ point }] : []}
            reloadKey={reloadKey}
          />
        ) : (
          <div className="w-place-state">
            {status === 'loading'
              ? tr('Karte wird geladen …')
              : status === 'error'
                ? tr('Adresse nicht gefunden')
                : tr('Adresse eingeben')}
          </div>
        )}
        {centre && status === 'loading' && (
          <div className="w-place-state">{tr('Adresse wird gesucht …')}</div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Live widgets                                                       */
/* ------------------------------------------------------------------ */

function TimerView({ el, passive = false }: { el: WidgetElement; passive?: boolean }) {
  const [left, setLeft] = useLiveState(`timer:${el.id}:left`, () => el.seconds);
  const [running, setRunning] = useLiveState(`timer:${el.id}:running`, () => false);
  const [flash, setFlash] = useState(false);
  useLiveEntry(el, running);
  useLiveWindow(
    el.id,
    running
      ? {
          kind: 'timer',
          label: widgetTitle(el),
          accent: el.accent,
          status: 'running',
          endsAt: Date.now() + left * 1000,
          totalMs: Math.max(1, el.seconds) * 1000,
        }
      : null,
  );
  /* The canvas may remount a widget; a running clock must survive that. */
  const seeded = useRef(el.seconds);

  useEffect(() => {
    if (seeded.current === el.seconds) return;
    seeded.current = el.seconds;
    setLeft(el.seconds);
    setRunning(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [el.seconds]);

  useEffect(() => {
    if (!running || passive) return;
    const timer = window.setInterval(() => {
      setLeft((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, passive]);

  useEffect(() => {
    if (left !== 0 || !running || passive) return;
    setRunning(false);
    setFlash(true);
    beep(880, 300);
    window.setTimeout(() => setFlash(false), 1200);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, running, passive]);

  const total = Math.max(1, el.seconds);
  const percent = ((total - left) / total) * 100;

  return (
    <div className={`w-live ${flash ? 'w-flash' : ''}`} data-widget-hit>
      <div className="w-clock">{clock(left)}</div>
      <div className="w-bar">
        <span style={{ width: `${percent}%`, background: accentOf(el) }} />
      </div>
      <div className="w-row">
        <button className="w-btn" onClick={() => setRunning((v) => !v)}>
          {running ? tr('Pause') : tr('Start')}
        </button>
        <button
          className="w-btn ghost"
          onClick={() => {
            setRunning(false);
            setLeft(el.seconds);
          }}
        >
          {tr('Zurück')}
        </button>
      </div>
    </div>
  );
}

type IntervalPhase = { label: string; seconds: number; round: number; rest: boolean };

function IntervalTimerView({ el, passive = false }: { el: WidgetElement; passive?: boolean }) {
  const source = (el.intervals?.length ? el.intervals : DEFAULT_INTERVAL_PLAN).filter(
    (step) => step && step.seconds > 0,
  );
  const plan = source.length ? source : DEFAULT_INTERVAL_PLAN;
  const rounds = Math.max(1, Math.min(99, el.rounds ?? 3));
  const rest = Math.max(0, Math.min(3600, el.restSeconds ?? 0));
  const signature = JSON.stringify([plan, rounds, rest]);
  const phases = useMemo(() => {
    const next: IntervalPhase[] = [];
    for (let round = 1; round <= rounds; round += 1) {
      for (const step of plan) {
        next.push({ label: step.label, seconds: step.seconds, round, rest: false });
      }
      if (round < rounds && rest > 0) {
        next.push({ label: 'Pause', seconds: rest, round, rest: true });
      }
    }
    return next;
  }, [signature]);

  const [phaseIndex, setPhaseIndex] = useLiveState(`interval:${el.id}:phase`, () => 0);
  const [left, setLeft] = useLiveState(`interval:${el.id}:left`, () => phases[0]?.seconds ?? 0);
  const [running, setRunning] = useLiveState(`interval:${el.id}:running`, () => false);
  const [flash, setFlash] = useState(false);
  useLiveEntry(el, running);
  const nowPhase = phases[phaseIndex] ?? phases[0];
  useLiveWindow(
    el.id,
    running
      ? {
          kind: 'interval',
          label: widgetTitle(el),
          accent: el.accent,
          status: 'running',
          endsAt: Date.now() + left * 1000,
          totalMs: Math.max(1, nowPhase?.seconds ?? 1) * 1000,
          sub: `${nowPhase?.rest ? tr('Pause') : nowPhase?.label ?? ''} · ${
            nowPhase?.round ?? 1
          }/${rounds}`,
        }
      : null,
  );
  const seeded = useRef(signature);

  useEffect(() => {
    if (seeded.current === signature) return;
    seeded.current = signature;
    setRunning(false);
    setPhaseIndex(0);
    setLeft(phases[0]?.seconds ?? 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  useEffect(() => {
    if (!running || passive) return;
    const timer = window.setInterval(() => {
      setLeft((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, passive]);

  useEffect(() => {
    if (!running || passive || left > 0) return;
    const next = phaseIndex + 1;
    if (next >= phases.length) {
      setRunning(false);
      setFlash(true);
      beep(1320, 320);
      const timer = window.setTimeout(() => setFlash(false), 1200);
      return () => window.clearTimeout(timer);
    }
    setPhaseIndex(next);
    setLeft(phases[next].seconds);
    beep(phases[next].rest ? 620 : 900, 70);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, running, phaseIndex, phases, passive]);

  const phase = phases[phaseIndex] ?? phases[0];
  const total = Math.max(1, phase?.seconds ?? 1);
  const percent = phase ? ((total - left) / total) * 100 : 0;

  const reset = () => {
    setRunning(false);
    setPhaseIndex(0);
    setLeft(phases[0]?.seconds ?? 0);
  };

  const skip = () => {
    const next = phaseIndex + 1;
    if (next >= phases.length) {
      setRunning(false);
      setLeft(0);
      return;
    }
    setPhaseIndex(next);
    setLeft(phases[next].seconds);
  };

  return (
    <div className={`w-live w-interval ${flash ? 'w-flash' : ''}`} data-widget-hit>
      <div className="w-interval-top">
        <span className="w-interval-phase truncate">
          {phase?.rest ? tr('Pause') : phase?.label}
        </span>
        <span className="w-muted mono">
          {tr('Runde')} {phase?.round ?? 1}/{rounds}
        </span>
      </div>
      <div className="w-clock">{clock(left)}</div>
      <div className="w-bar">
        <span style={{ width: `${percent}%`, background: accentOf(el) }} />
      </div>
      <div className="w-row">
        <button
          className="w-btn"
          onClick={() => {
            if (!running && left === 0) {
              setPhaseIndex(0);
              setLeft(phases[0]?.seconds ?? 0);
            }
            setRunning((value) => !value);
          }}
        >
          {running ? tr('Pause') : tr('Start')}
        </button>
        <button className="w-btn ghost" onClick={skip}>
          {tr('Überspringen')}
        </button>
        <button className="w-btn ghost" onClick={reset}>
          {tr('Zurück')}
        </button>
      </div>
      <div className="w-interval-foot mono">
        {phaseIndex + 1}/{phases.length}
      </div>
    </div>
  );
}

function StopwatchView({ el, passive = false }: { el: WidgetElement; passive?: boolean }) {
  const [elapsed, setElapsed] = useLiveState(`stopwatch:${el.id}:elapsed`, () => 0);
  const [running, setRunning] = useLiveState(`stopwatch:${el.id}:running`, () => false);
  const startedAt = useRef(0);
  useLiveEntry(el, running);
  useLiveWindow(
    el.id,
    running
      ? {
          kind: 'stopwatch',
          label: widgetTitle(el),
          accent: el.accent,
          status: 'running',
          /* Whole seconds keep the card steady; it counts on its own. */
          startedAt: Math.floor((Date.now() - elapsed) / 1000) * 1000,
        }
      : null,
  );

  useEffect(() => {
    if (!running || passive) return;
    startedAt.current = performance.now() - elapsed;
    const timer = window.setInterval(() => {
      setElapsed(performance.now() - startedAt.current);
    }, 50);
    return () => window.clearInterval(timer);
    // `elapsed` only seeds the start; it must not restart the interval.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, passive]);

  return (
    <div className="w-live" data-widget-hit>
      <div className="w-clock" style={{ color: accentOf(el) }}>
        {stopwatchText(elapsed)}
      </div>
      <div className="w-row">
        <button className="w-btn" onClick={() => setRunning((v) => !v)}>
          {running ? tr('Stopp') : tr('Start')}
        </button>
        <button
          className="w-btn ghost"
          onClick={() => {
            setRunning(false);
            setElapsed(0);
          }}
        >
          {tr('Null')}
        </button>
      </div>
      <span className="w-muted">{tr('Hundertstel')}</span>
    </div>
  );
}

function AlarmView({ el }: { el: WidgetElement }) {
  const [now, setNow] = useState(() => new Date());
  const [armed, setArmed] = useState(false);
  const [ringing, setRinging] = useState(false);
  useLiveWindow(
    el.id,
    ringing
      ? {
          kind: 'alarm',
          label: widgetTitle(el),
          accent: el.accent,
          status: 'ringing',
          text: el.time,
          sub: tr('Wecker klingelt'),
        }
      : null,
  );

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!armed || ringing) return;
    if (`${two(now.getHours())}:${two(now.getMinutes())}` !== el.time) return;
    setRinging(true);
    beep(980, 400);
  }, [now, armed, ringing, el.time]);

  return (
    <div className={`w-live ${ringing ? 'w-ring' : ''}`} data-widget-hit>
      <div className="w-clock">{el.time}</div>
      <div className="w-row">
        <button
          className={`w-btn ${armed ? 'on' : 'ghost'}`}
          onClick={() => {
            if (ringing) {
              setRinging(false);
              return;
            }
            setArmed((v) => !v);
          }}
        >
          {ringing ? tr('Stopp') : armed ? tr('Scharf') : tr('Aus')}
        </button>
        <span className="w-muted">{armed ? tr('klingelt') : tr('inaktiv')}</span>
      </div>
    </div>
  );
}

function WorldClockView({ el }: { el: WidgetElement }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="w-zones" data-widget-hit>
      {el.zones.map((zone) => {
        let time = '—';
        try {
          time = now.toLocaleTimeString('de-DE', {
            timeZone: zone,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          });
        } catch {
          time = '—';
        }
        return (
          <div className="w-zone" key={zone}>
            <span className="w-zone-city">{zone.split('/').pop()?.replace(/_/g, ' ')}</span>
            <span className="w-zone-time">{time}</span>
          </div>
        );
      })}
    </div>
  );
}

function MetronomeView({ el, passive = false }: { el: WidgetElement; passive?: boolean }) {
  const [on, setOn] = useLiveState(`metronome:${el.id}:on`, () => false);
  const [beat, setBeat] = useLiveState(`metronome:${el.id}:beat`, () => 0);
  useLiveEntry(el, on);
  const beats = Math.max(1, Math.min(16, el.beatsPerBar ?? 4));
  const unit = el.beatUnit ?? 4;
  const beatMs = 60000 / Math.max(20, Math.min(300, el.bpm));
  /* Compound meters (6/8, 9/8, 12/8) pulse in groups of three. */
  const compound = unit === 8 && beats > 3 && beats % 3 === 0;
  const dot = beats > 8 ? 9 : 11;
  useLiveWindow(
    el.id,
    on
      ? {
          kind: 'metronome',
          label: widgetTitle(el),
          accent: el.accent,
          status: 'running',
          /* The card keeps the pulse from these numbers, not from a timer. */
          startedAt: Date.now() - Math.max(0, beat - 1) * beatMs,
          bpm: el.bpm,
          beats,
          beat,
          meter: `${beats}/${unit}`,
        }
      : null,
  );

  useEffect(() => {
    if (!on || passive) return;
    const interval = 60000 / Math.max(20, Math.min(300, el.bpm));
    let count = 0;
    const tick = () => {
      const index = count % beats;
      setBeat(index + 1);
      const strong = index === 0;
      const grouped = compound && index % 3 === 0;
      beep(strong ? 1320 : grouped ? 1100 : 880, strong ? 55 : 38);
      count += 1;
    };
    tick();
    const timer = window.setInterval(tick, interval);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, el.bpm, beats, compound, passive]);

  return (
    <div className="w-live w-metro" data-widget-hit>
      <div className="w-metro-top">
        <div className="w-bpm">
          {el.bpm} <span className="w-muted">bpm</span>
        </div>
        <span className="w-meter mono">
          {beats}/{unit}
        </span>
      </div>
      <div className="w-beats" style={{ gap: beats > 8 ? 4 : 6 }}>
        {Array.from({ length: beats }, (_, index) => (
          <span
            key={index}
            className={`${on && beat === index + 1 ? 'on' : ''} ${
              index === 0 ? 'strong' : compound && index % 3 === 0 ? 'mid' : ''
            }`}
            style={{
              width: dot,
              height: dot,
              background: on && beat === index + 1 ? accentOf(el) : undefined,
            }}
          />
        ))}
      </div>
      <input
        className="w-slider"
        type="range"
        min={40}
        max={240}
        value={el.bpm}
        onChange={(event) => writeWidget(el.id, { bpm: Number(event.target.value) })}
        aria-label={tr('Tempo')}
      />
      <button className="w-btn" onClick={() => setOn((v) => !v)}>
        {on ? tr('Stopp') : tr('Start')}
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Math widgets                                                       */
/* ------------------------------------------------------------------ */

function MathTools({
  el,
  keypad,
  texOpen,
  onToggleTex,
}: {
  el: WidgetElement;
  keypad: boolean;
  texOpen: boolean;
  onToggleTex: () => void;
}) {
  return (
    <div className="w-math-tools" onPointerDown={(event) => event.stopPropagation()}>
      <button
        type="button"
        className={`w-math-tool ${keypad ? 'on' : ''}`}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => writeWidget(el.id, { keypad: !keypad })}
        title={tr('Zahlentasten')}
      >
        123
      </button>
      <button
        type="button"
        className={`w-math-tool ${texOpen ? 'on' : ''}`}
        onMouseDown={(event) => event.preventDefault()}
        onClick={onToggleTex}
        title={tr('LaTeX-Skript')}
      >
        TeX
      </button>
    </div>
  );
}

/** Draft text plus caret-aware insertion for the shared number pad. */
function useMathDraft(el: WidgetElement) {
  const [draft, setDraft] = useState(el.expression);
  const latest = useRef(el.expression);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const update = (value: string) => {
    latest.current = value;
    setDraft(value);
  };
  useEffect(() => {
    update(el.expression);
  }, [el.expression]);
  const insert = (key: string) => {
    // Read the latest text, not the render closure: two pad taps can arrive
    // before React re-renders this card.
    const next = applyPadKey(latest.current, key, inputRef.current);
    update(next.value);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(next.caret, next.caret);
    });
  };
  return { draft, setDraft: update, inputRef, insert };
}

const ANGLE_FUNCS = new Set(['asin', 'acos', 'atan']);
const SCALAR_FUNCS = new Set(['sin', 'cos', 'tan']);

const hasAngleValue = (seq: CalcSeq): boolean =>
  seq.some((item) => {
    if (isCalcOp(item)) return false;
    switch (item.kind) {
      case 'deg':
        return true;
      case 'func':
        if (ANGLE_FUNCS.has(item.name)) return true;
        if (SCALAR_FUNCS.has(item.name)) return false;
        return (
          (item.base ? hasAngleValue(item.base) : false) ||
          hasAngleValue(item.arg) ||
          (item.arg2 ? hasAngleValue(item.arg2) : false) ||
          (item.rest ? item.rest.some(hasAngleValue) : false)
        );
      case 'frac':
        return hasAngleValue(item.num) || hasAngleValue(item.den);
      case 'sqrt':
        return hasAngleValue(item.body) || (item.degree ? hasAngleValue(item.degree) : false);
      case 'power':
        return hasAngleValue(item.base) || hasAngleValue(item.exp);
      case 'paren':
      case 'fact':
        return hasAngleValue(item.body);
      default:
        return false;
    }
  });

const hasRandom = (seq: CalcSeq): boolean =>
  seq.some((item) => {
    if (isCalcOp(item)) return false;
    switch (item.kind) {
      case 'func':
        if (item.name === 'random') return true;
        return (
          (item.base ? hasRandom(item.base) : false) ||
          hasRandom(item.arg) ||
          (item.arg2 ? hasRandom(item.arg2) : false) ||
          (item.rest ? item.rest.some(hasRandom) : false)
        );
      case 'frac':
        return hasRandom(item.num) || hasRandom(item.den);
      case 'sqrt':
        return hasRandom(item.body) || (item.degree ? hasRandom(item.degree) : false);
      case 'power':
        return hasRandom(item.base) || hasRandom(item.exp);
      case 'paren':
      case 'fact':
        return hasRandom(item.body);
      default:
        return false;
    }
  });

const CALC_DECIMALS_DEFAULT = 10;
const CALC_DECIMALS_SLIDER_MAX = 10;
const CALC_DECIMALS_MAX = 100;

const clampDecimals = (value: number) =>
  Math.min(
    CALC_DECIMALS_MAX,
    Math.max(
      0,
      Math.round(Number.isFinite(value) ? value : CALC_DECIMALS_DEFAULT),
    ),
  );

/** The small editable number next to the calculator decimal slider. */
function CalcRangeVal({
  value,
  min,
  max,
  label,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  label: string;
  onChange: (value: number) => void;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const next = Number(text.replace(',', '.'));
    if (!Number.isFinite(next)) {
      setText(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, Math.round(next)));
    setText(String(clamped));
    if (clamped !== value) onChange(clamped);
  };
  return (
    <input
      className="val mono val-input"
      type="text"
      inputMode="numeric"
      value={text}
      aria-label={label}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          commit();
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          setText(String(value));
          event.currentTarget.blur();
        }
      }}
    />
  );
}

function CalculatorView({ el }: { el: WidgetElement }) {
  const loadTree = () =>
    normalizeCalcTree(el.calcTree ?? parsePlainExpression(el.expression));
  const [tree, setTree] = useState<CalcSeq>(loadTree);
  const [, setReloadKey] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState<{
    top: number;
    right: number;
  } | null>(null);
  useEffect(() => {
    setTree(loadTree());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [el.calcTree, el.expression]);
  useEffect(() => {
    if (!settingsOpen) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest?.('.calc-settings-menu, .calc-settings-btn')) {
        setSettingsOpen(null);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSettingsOpen(null);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [settingsOpen]);
  const expression = calcToExpression(tree);
  const output = el.calcOutput ?? 'decimal';
  const angle = el.calcAngle ?? 'rad';
  const decimals = clampDecimals(el.calcDecimals ?? CALC_DECIMALS_DEFAULT);
  const sliderDecimals = Math.min(CALC_DECIMALS_SLIDER_MAX, decimals);
  const result = evaluateQuiet(expression, {
    vars: {},
    degrees: angle === 'deg',
  });
  const fraction = output === 'fraction' && result !== null ? fractionParts(result) : null;
  const symbolic =
    output === 'fraction' && result !== null && !fraction
      ? symbolicCalcTree(result)
      : null;
  const angleResult = angle === 'deg' && result !== null && hasAngleValue(tree);
  const showReload = hasRandom(tree);
  const plainResultText =
    result === null
      ? ''
      : fraction
        ? fraction.den === 1
          ? formatNumber(fraction.num)
          : formatFraction(result)
        : symbolic
          ? calcToExpression(symbolic)
          : formatNumber(result, decimals);
  const resultText = angleResult && plainResultText ? `${plainResultText}°` : plainResultText;
  const applyTree = (next: CalcSeq) => {
    setTree(next);
    writeWidget(el.id, { calcTree: next, expression: calcToExpression(next) });
  };
  const toggleSettings = (event: MouseEvent<HTMLButtonElement>) => {
    if (settingsOpen) {
      setSettingsOpen(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--ui');
    const parsed = Number.parseFloat(raw);
    const scale = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
    const viewportH = window.innerHeight / scale;
    const menuH = 230;
    let top = rect.bottom / scale + 4;
    if (top + menuH > viewportH) top = Math.max(8, rect.top / scale - menuH - 4);
    setSettingsOpen({
      top,
      right: Math.max(8, (window.innerWidth - rect.right) / scale),
    });
  };

  const settingsTooltip = tr('Ausgabeformat');

  const resultRow = (
    <div className="w-calc-head">
      <div className="w-result mono w-calc-result">
        {result === null ? (
          '—'
        ) : fraction && fraction.den !== 1 ? (
          <span className="calc-frac calc-result-frac">
            <span className="calc-frac-part calc-frac-num">
              {formatNumber(fraction.num)}
            </span>
            <span className="calc-frac-bar" />
            <span className="calc-frac-part calc-frac-den">
              {formatNumber(fraction.den)}
            </span>
          </span>
        ) : fraction ? (
          formatNumber(fraction.num)
        ) : symbolic ? (
          <span className="calc-result-symbolic">
            <CalcStaticView tree={symbolic} />
          </span>
        ) : (
          formatNumber(result, decimals)
        )}
        {angleResult && <span className="calc-result-deg">°</span>}
      </div>
      {showReload && (
        <button
          type="button"
          className="calc-reload-btn"
          title={tr('Aktualisieren')}
          aria-label={tr('Aktualisieren')}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => setReloadKey((value) => value + 1)}
        >
          <RotateCw size={12} aria-hidden="true" />
        </button>
      )}
      <button
        type="button"
        className="calc-copy-btn"
        title={tr('Kopieren')}
        aria-label={tr('Kopieren')}
        disabled={!resultText}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => void copyText(resultText)}
      >
        <Copy size={12} aria-hidden="true" />
      </button>
      <button
        type="button"
        className={`calc-settings-btn${settingsOpen ? ' on' : ''}`}
        title={settingsTooltip}
        aria-label={tr('Ausgabeformat')}
        aria-haspopup="menu"
        aria-expanded={!!settingsOpen}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={toggleSettings}
      >
        <SlidersHorizontal size={13} aria-hidden="true" />
      </button>
    </div>
  );

  return (
    <div className="w-calc" data-widget-hit>
      <CalcVisualEditor tree={tree} onChange={applyTree} result={resultRow} />
      {settingsOpen &&
        createPortal(
          <div
            className="calc-more-menu calc-settings-menu"
            role="menu"
            style={{ top: settingsOpen.top, right: settingsOpen.right }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className="calc-settings-section">
              <div className="calc-settings-label">{tr('Ausgabe')}</div>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={output === 'decimal'}
                className={`calc-settings-option${output === 'decimal' ? ' on' : ''}`}
                onClick={() => writeWidget(el.id, { calcOutput: 'decimal' })}
              >
                <span className="calc-settings-glyph">1.5</span>
                <span className="calc-settings-text">{tr('Dezimal')}</span>
                {output === 'decimal' && <Check size={12} aria-hidden="true" />}
              </button>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={output === 'fraction'}
                className={`calc-settings-option${output === 'fraction' ? ' on' : ''}`}
                onClick={() => writeWidget(el.id, { calcOutput: 'fraction' })}
              >
                <span className="calc-settings-glyph">
                  <span className="calc-settings-frac" aria-hidden="true">
                    <span>x</span>
                    <span className="calc-settings-frac-bar" />
                    <span>y</span>
                  </span>
                </span>
                <span className="calc-settings-text">{tr('Bruch')}</span>
                {output === 'fraction' && <Check size={12} aria-hidden="true" />}
              </button>
            </div>
            <div className="calc-settings-section">
              <div className="calc-settings-label">{tr('Dezimalstellen')}</div>
              <div className="pen-range calc-settings-range">
                <input
                  type="range"
                  min={0}
                  max={CALC_DECIMALS_SLIDER_MAX}
                  step={1}
                  value={sliderDecimals}
                  aria-label={tr('Dezimalstellen')}
                  style={{
                    ['--pen-fill' as string]:
                      `${(sliderDecimals / CALC_DECIMALS_SLIDER_MAX) * 100}%`,
                  }}
                  onChange={(event) =>
                    writeWidget(el.id, { calcDecimals: Number(event.target.value) })
                  }
                />
                <CalcRangeVal
                  value={decimals}
                  min={0}
                  max={CALC_DECIMALS_MAX}
                  label={tr('Dezimalstellen')}
                  onChange={(value) => writeWidget(el.id, { calcDecimals: value })}
                />
              </div>
            </div>
            <div className="calc-settings-section">
              <div className="calc-settings-label">{tr('Winkel')}</div>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={angle === 'rad'}
                className={`calc-settings-option${angle === 'rad' ? ' on' : ''}`}
                onClick={() => writeWidget(el.id, { calcAngle: 'rad' })}
              >
                <span className="calc-settings-glyph">rad</span>
                <span className="calc-settings-text">{tr('Bogenmaß')}</span>
                {angle === 'rad' && <Check size={12} aria-hidden="true" />}
              </button>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={angle === 'deg'}
                className={`calc-settings-option${angle === 'deg' ? ' on' : ''}`}
                onClick={() => writeWidget(el.id, { calcAngle: 'deg' })}
              >
                <span className="calc-settings-glyph">°</span>
                <span className="calc-settings-text">{tr('Grad')}</span>
                {angle === 'deg' && <Check size={12} aria-hidden="true" />}
              </button>
            </div>
          </div>,
          document.getElementById('root') ?? document.body,
        )}
    </div>
  );
}

function UnitView({ el }: { el: WidgetElement }) {
  const options = unitsOfGroup(el.fromUnit);
  const converted = convertUnit(el.value, el.fromUnit, el.toUnit);
  return (
    <div className="w-conv" data-widget-hit>
      <div className="w-row">
        <input
          className="w-input mono"
          type="number"
          value={el.value}
          onChange={(event) => writeWidget(el.id, { value: Number(event.target.value) })}
          aria-label={tr('Wert')}
        />
        <select
          className="w-input"
          value={el.fromUnit}
          onChange={(event) => {
            const next = event.target.value;
            const sameGroup = unitsOfGroup(next).some((u) => u.key === el.toUnit);
            writeWidget(el.id, {
              fromUnit: next,
              toUnit: sameGroup ? el.toUnit : unitsOfGroup(next)[0].key,
            });
          }}
        >
          {Array.from(new Set(unitsOfGroup(el.fromUnit).map((u) => u.group))).map((group) => (
            <optgroup key={group} label={group}>
              {unitsOfGroup(el.fromUnit)
                .filter((u) => u.group === group)
                .map((u) => (
                  <option key={u.key} value={u.key}>
                    {u.label}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </div>
      <div className="w-conv-arrow">⇅</div>
      <div className="w-row">
        <div className="w-result mono">
          {converted === null ? '—' : formatUnit(converted)}
        </div>
        <select
          className="w-input"
          value={el.toUnit}
          onChange={(event) => writeWidget(el.id, { toUnit: event.target.value })}
        >
          {options.map((u) => (
            <option key={u.key} value={u.key}>
              {u.label}
            </option>
          ))}
        </select>
      </div>
      <span className="w-muted">{unitByKey(el.fromUnit)?.group}</span>
    </div>
  );
}

function EquationView({ el }: { el: WidgetElement }) {
  const { draft, setDraft, inputRef, insert } = useMathDraft(el);
  const [texOpen, setTexOpen] = useState(false);
  const keypad = el.keypad ?? true;
  const solved = solveEquation(fromLatex(draft));
  const commit = () => {
    if (draft !== el.expression) writeWidget(el.id, { expression: draft }, true);
  };

  return (
    <div className="w-eq" data-widget-hit>
      <MathTools
        el={el}
        keypad={keypad}
        texOpen={texOpen}
        onToggleTex={() => setTexOpen((open) => !open)}
      />
      <input
        ref={inputRef}
        className="w-input mono"
        value={draft}
        spellCheck={false}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
            event.currentTarget.blur();
          }
        }}
        aria-label={tr('Gleichung')}
      />
      <div className="w-eq-out mono">
        {solved.error ? (
          <span className="w-muted">{solved.error}</span>
        ) : (
          <>
            <span className="w-muted">x =</span>{' '}
            {solved.solutions.map((value) => formatSolution(value)).join('   x = ')}
          </>
        )}
      </div>
      {keypad && <MathKeypad onKey={insert} withX />}
      {texOpen && (
        <div className="w-latex mono" title={tr('LaTeX-Skript')}>
          {toLatex(draft) || '—'}
        </div>
      )}
    </div>
  );
}

function GraphView({ el }: { el: WidgetElement }) {
  const { draft, setDraft, inputRef, insert } = useMathDraft(el);
  const [texOpen, setTexOpen] = useState(false);
  const keypad = el.keypad ?? false;
  const width = Math.max(40, el.w);
  const plotHeight = Math.max(30, el.h - 54 - (texOpen ? 16 : 0));
  const data = useMemo(
    () => graphData(fromLatex(draft || el.expression), width, plotHeight),
    [draft, el.expression, width, plotHeight],
  );

  return (
    <div className="w-graph" data-widget-hit>
      <MathTools
        el={el}
        keypad={keypad}
        texOpen={texOpen}
        onToggleTex={() => setTexOpen((open) => !open)}
      />
      <svg viewBox={`0 0 ${width} ${plotHeight}`} width={width} height={plotHeight}>
        <line x1="0" y1={plotHeight / 2} x2={width} y2={plotHeight / 2} className="w-axis" />
        <line x1={width / 2} y1="0" x2={width / 2} y2={plotHeight} className="w-axis" />
        {data.segments.map((d, index) => (
          <path
            key={index}
            d={d}
            fill="none"
            stroke={accentOf(el)}
            strokeWidth="1.8"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
      </svg>
      <input
        ref={inputRef}
        className="w-input mono w-graph-term"
        value={draft}
        spellCheck={false}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          if (draft !== el.expression) writeWidget(el.id, { expression: draft }, true);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        aria-label={tr('Funktion')}
      />
      {data.error && <span className="w-muted">{data.error}</span>}
      {keypad && <MathKeypad onKey={insert} withX />}
      {texOpen && (
        <div className="w-latex mono" title={tr('LaTeX-Skript')}>
          {toLatex(draft) || '—'}
        </div>
      )}
    </div>
  );
}

function ChartView({ el }: { el: WidgetElement }) {
  const width = Math.max(40, el.w);
  const height = Math.max(30, el.h - 26);
  const values = el.values.length ? el.values : [0];
  const max = Math.max(...values.map((v) => Math.abs(v)), 1);
  const slot = width / values.length;
  const barW = Math.max(4, slot * 0.62);

  return (
    <div className="w-chart" data-widget-hit>
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height}>
        {values.map((value, index) => {
          const barH = (Math.abs(value) / max) * (height - 24);
          const x = index * slot + (slot - barW) / 2;
          const y = height - 18 - barH;
          return (
            <g key={index}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={3}
                fill={accentOf(el)}
                opacity={0.35 + 0.65 * (Math.abs(value) / max)}
              />
              {el.labels[index] && (
                <text x={index * slot + slot / 2} y={height - 5} className="w-chart-label">
                  {el.labels[index]}
                </text>
              )}
              <text x={index * slot + slot / 2} y={Math.max(10, y - 4)} className="w-chart-value">
                {formatSolution(value)}
              </text>
            </g>
          );
        })}
        <line x1="0" y1={height - 18} x2={width} y2={height - 18} className="w-axis" />
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Playful widgets                                                    */
/* ------------------------------------------------------------------ */

function FlashcardView({ el }: { el: WidgetElement }) {
  const [flipped, setFlipped] = useState(false);
  return (
    <div
      className="w-flashcard"
      data-widget-hit
      role="button"
      tabIndex={0}
      onClick={() => setFlipped((v) => !v)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          setFlipped((v) => !v);
        }
      }}
    >
      <span className={`w-flash-face ${flipped ? 'back' : ''}`}>
        <EditableText
          value={flipped ? el.back ?? '' : el.text}
          placeholder={flipped ? tr('Antwort') : tr('Frage')}
          onCommit={(next) =>
            writeWidget(el.id, flipped ? { back: next } : { text: next }, true)
          }
        />
      </span>
      <span className="w-muted">{flipped ? tr('Vorderseite zeigen') : tr('Antwort zeigen')}</span>
    </div>
  );
}

function WheelView({ el }: { el: WidgetElement }) {
  const options = el.options.length ? el.options : ['Ja', 'Nein'];
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const size = Math.max(48, Math.min(el.w - 20, el.h - 18));
  const radius = 44;
  const center = 50;
  const step = 360 / options.length;
  const gradientId = `wheel-shine-${el.id}`;
  const baseLabelSize = options.length <= 4 ? 5 : options.length <= 6 ? 4.2 : options.length <= 8 ? 3.6 : options.length <= 12 ? 3 : 2.5;
  const labelScale = Math.max(0.4, Math.min(2.6, (el.fontSize ?? 14) / 14));
  const labelSize = baseLabelSize * labelScale;
  const colors = options.map(
    (_, index) => el.optionColors?.[index] || WHEEL_COLORS[index % WHEEL_COLORS.length],
  );

  const spin = () => {
    if (spinning || options.length === 0) return;
    const index = Math.floor(Math.random() * options.length);
    /* Put the chosen slice centre at the top pointer, never on a boundary. */
    const desired = (((360 - (index + 0.5) * step) % 360) + 360) % 360;
    setSpinning(true);
    setAngle((current) => {
      const base = ((current % 360) + 360) % 360;
      const delta = 360 * 5 + (((desired - base) % 360) + 360) % 360;
      return current + delta;
    });
    window.setTimeout(() => {
      setSpinning(false);
      beep(1040, 160);
    }, 1900);
  };

  const arc = (from: number, to: number) => {
    const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;
    const x1 = center + Math.cos(rad(from)) * radius;
    const y1 = center + Math.sin(rad(from)) * radius;
    const x2 = center + Math.cos(rad(to)) * radius;
    const y2 = center + Math.sin(rad(to)) * radius;
    const large = to - from > 180 ? 1 : 0;
    return `M ${center} ${center} L ${x1} ${y1} A ${radius} ${radius} 0 ${large} 1 ${x2} ${y2} Z`;
  };

  const shortLabel = (value: string) =>
    value.length > 12 ? `${value.slice(0, 11)}…` : value;

  return (
    <div className="w-wheel" data-widget-hit>
      <div
        className="w-wheel-stage"
        style={{ width: size, height: size }}
        role="button"
        tabIndex={0}
        aria-label={tr('Drehen')}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          spin();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            spin();
          }
        }}
        title={tr('Drehen')}
      >
        <svg
          viewBox="0 0 100 100"
          width={size}
          height={size}
          style={{
            transform: `rotate(${angle}deg)`,
            transition: spinning ? 'transform 1.9s cubic-bezier(.15,.85,.15,1)' : undefined,
          }}
        >
          <defs>
            <radialGradient id={gradientId} cx="50%" cy="42%" r="62%">
              <stop offset="0%" stopColor="#fff" stopOpacity="0.22" />
              <stop offset="62%" stopColor="#fff" stopOpacity="0.04" />
              <stop offset="100%" stopColor="#000" stopOpacity="0.12" />
            </radialGradient>
          </defs>
          <circle cx={center} cy={center} r={radius + 2.2} fill="rgba(0,0,0,.18)" />
          {options.length === 1 ? (
            <circle cx={center} cy={center} r={radius} style={{ fill: colors[0] }} />
          ) : (
            options.map((_, index) => (
              <path
                key={index}
                d={arc(index * step, (index + 1) * step)}
                style={{ fill: `color-mix(in srgb, ${colors[index]} 88%, ${accentOf(el)})` }}
                stroke="rgba(255,255,255,.2)"
                strokeWidth="0.45"
              />
            ))
          )}
          <circle cx={center} cy={center} r={radius} fill={`url(#${gradientId})`} pointerEvents="none" />
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={accentOf(el)}
            strokeWidth="1.6"
          />
          {options.length <= 12 && options.map((option, index) => {
            if (options.length === 1) return null;
            const mid = (index + 0.5) * step;
            /* Flip labels that end up in the lower half on screen, so every
               label stays readable after the wheel stops. */
            const worldMid = (((mid + angle) % 360) + 360) % 360;
            const flip = worldMid > 90 && worldMid < 270;
            const labelY = center - radius * 0.62;
            return (
              <g key={`label-${index}`} transform={`rotate(${mid} ${center} ${center})`}>
                <text
                  x={center}
                  y={labelY}
                  textAnchor="middle"
                  dominantBaseline="central"
                  transform={flip ? `rotate(180 ${center} ${labelY})` : undefined}
                  fill="rgba(255,255,255,.95)"
                  fontSize={labelSize}
                  fontFamily="var(--sans, system-ui, sans-serif)"
                  fontWeight="600"
                  style={{ pointerEvents: 'none' }}
                >
                  {shortLabel(option)}
                </text>
              </g>
            );
          })}
          <circle cx={center} cy={center} r="8.2" fill={fillOf(el)} stroke={accentOf(el)} strokeWidth="1.4" />
          <circle cx={center} cy={center} r="2.4" fill={accentOf(el)} />
        </svg>
        <span className="w-wheel-pointer" />
      </div>
    </div>
  );
}

const DICE_PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function DiceView({ el }: { el: WidgetElement }) {
  const [face, setFace] = useState(5);
  const [rolling, setRolling] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => () => {
    if (timer.current !== null) window.clearInterval(timer.current);
  }, []);

  const roll = () => {
    if (rolling) return;
    setRolling(true);
    let ticks = 0;
    timer.current = window.setInterval(() => {
      setFace(1 + Math.floor(Math.random() * 6));
      ticks += 1;
      if (ticks >= 9) {
        if (timer.current !== null) window.clearInterval(timer.current);
        timer.current = null;
        setRolling(false);
        beep(880, 70);
      }
    }, 70);
  };

  return (
    <div className={`w-dice ${rolling ? 'rolling' : ''}`} data-widget-hit>
      <div
        className="w-dice-face"
        style={{ borderColor: accentOf(el), color: accentOf(el) }}
        role="button"
        tabIndex={0}
        aria-label={tr('Würfeln')}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          roll();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            roll();
          }
        }}
      >
        {Array.from({ length: 9 }, (_, index) => (
          <span key={index} className={DICE_PIPS[face]?.includes(index) ? 'on' : ''} />
        ))}
      </div>
    </div>
  );
}

/** The Yuga mark drawn with the coin ink, without its square app tile. */
function YugaMark({ size = 44 }: { size?: number }) {
  const petals = [0, 45, 90, 135, 180, 225, 270, 315];
  return (
    <svg
      className="w-coin-yuga"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="32" cy="32" r="13.5" fill="none" stroke="currentColor" strokeWidth="4" />
      <g fill="currentColor" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round">
        {petals.map((deg) => (
          <path
            key={deg}
            d="M31.21 14.52 L27.66 3.33 Q32 1.2 36.34 3.33 L32.79 14.52 Z"
            transform={`rotate(${deg} 32 32)`}
          />
        ))}
      </g>
    </svg>
  );
}

function CoinView({ el }: { el: WidgetElement }) {
  const [side, setSide] = useState<'heads' | 'tails'>('heads');
  const [flipping, setFlipping] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  const flip = () => {
    if (flipping) return;
    setFlipping(true);
    timer.current = window.setTimeout(() => {
      setSide(Math.random() < 0.5 ? 'heads' : 'tails');
      setFlipping(false);
      beep(760, 90);
    }, 900);
  };

  return (
    <div className="w-coin" data-widget-hit>
      <div
        className={`w-coin-disc ${flipping ? 'flipping' : ''}`}
        style={{ borderColor: accentOf(el), color: accentOf(el) }}
        role="button"
        tabIndex={0}
        aria-label={tr('Werfen')}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          flip();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            flip();
          }
        }}
      >
        {side === 'heads' ? <YugaMark /> : <span className="w-coin-tail">1</span>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Media widgets                                                      */
/* ------------------------------------------------------------------ */

function MediaPlaceholder({
  label,
  kind,
  onPick,
}: {
  label: string;
  kind?: 'audio' | 'video';
  onPick?: (src: string, name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!kind || !onPick) return <div className="w-media-empty">{label}</div>;
  return (
    <>
      <button className="w-media-empty w-media-pick" onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && (
        <MediaSourceDialog
          kind={kind}
          floating
          onClose={() => setOpen(false)}
          onPick={(src, name) => {
            onPick(src, name);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

function WorkspaceCard({
  title,
  icon,
  badge,
  children,
}: {
  title: string;
  icon: ReactNode;
  badge?: string | number;
  children: ReactNode;
}) {
  return (
    <div className="w-workspace" data-widget-hit>
      <div className="w-workspace-head">
        <span className="w-workspace-icon">{icon}</span>
        <span className="w-workspace-title">{title}</span>
        {badge !== undefined && <span className="w-workspace-count mono">{badge}</span>}
      </div>
      <div className="w-workspace-list">{children}</div>
    </div>
  );
}

const workspaceLimit = (el: WidgetElement) =>
  Math.max(1, Math.min(8, Math.round(Number(el.value) || 4)));

function PinnedWidget({ el }: { el: WidgetElement }) {
  const data = useWorkspaceData();
  const navigate = useNavigate();
  /* Every pinned file shows, whatever the old value field says. */
  const pinned = data.pins.flatMap((id) => {
    const file = data.files.find((row) => row.id === id);
    return file ? [file] : [];
  });

  return (
    <WorkspaceCard
      title={tr('Angepinnt')}
      icon={<Pin size={12} />}
      badge={pinned.length || undefined}
    >
      {!data.loaded ? (
        <span className="w-workspace-empty">{tr('Lädt …')}</span>
      ) : pinned.length === 0 ? (
        <span className="w-workspace-empty">
          {tr('Noch nichts angepinnt.')}
        </span>
      ) : (
        pinned.map((file) => {
          const app = appById(file.app);
          const path = filePath(file);
          return (
            <button
              key={file.id}
              className="w-workspace-row"
              onClick={() => path && navigate(path)}
              disabled={!path}
            >
              <span className="w-workspace-dot" style={{ background: app?.accent }} />
              <span className="w-workspace-name">{file.name}</span>
              <span className="w-workspace-meta">{app?.name}</span>
            </button>
          );
        })
      )}
    </WorkspaceCard>
  );
}

function RecentWidget({ el }: { el: WidgetElement }) {
  const data = useWorkspaceData();
  const navigate = useNavigate();
  const files = data.files.slice(0, workspaceLimit(el));

  return (
    <WorkspaceCard
      title={el.title?.trim() || tr('Zuletzt geöffnet')}
      icon={<Clock size={12} />}
      badge={files.length || undefined}
    >
      {!data.loaded ? (
        <span className="w-workspace-empty">{tr('Lädt …')}</span>
      ) : files.length === 0 ? (
        <span className="w-workspace-empty">{tr('Noch keine Dateien.')}</span>
      ) : (
        files.map((file) => {
          const app = appById(file.app);
          const path = filePath(file);
          return (
            <button
              key={file.id}
              className="w-workspace-row"
              onClick={() => path && navigate(path)}
              disabled={!path}
            >
              <span className="w-workspace-dot" style={{ background: app?.accent }} />
              <span className="w-workspace-name">{file.name}</span>
              <span className="w-workspace-meta">{app?.name}</span>
            </button>
          );
        })
      )}
    </WorkspaceCard>
  );
}

function TasksWidget({ el }: { el: WidgetElement }) {
  const data = useWorkspaceData();
  const navigate = useNavigate();
  const open = data.tasks.filter((task) => !task.done);
  const shown = open.slice(0, workspaceLimit(el));

  return (
    <WorkspaceCard
      title={el.title?.trim() || tr('Offene Tasks')}
      icon={<SquareCheckBig size={12} />}
      badge={open.length || undefined}
    >
      {!data.loaded ? (
        <span className="w-workspace-empty">{tr('Lädt …')}</span>
      ) : shown.length === 0 ? (
        <span className="w-workspace-empty">{tr('Alles erledigt.')}</span>
      ) : (
        shown.map((task) => (
          <button
            key={task.id}
            className="w-workspace-row"
            onClick={() => navigate('/yuga/tasks')}
          >
            <span className="w-workspace-check" />
            <span className="w-workspace-name">{task.title}</span>
          </button>
        ))
      )}
    </WorkspaceCard>
  );
}

function MailWidget({ el }: { el: WidgetElement }) {
  const data = useWorkspaceData();
  const navigate = useNavigate();
  const inbox = (data.mailbox?.messages ?? [])
    .filter((message) => message.folder === 'inbox')
    .sort((a, b) => b.date - a.date);
  const unread = inbox.filter((message) => !message.read);
  const shown = (unread.length ? unread : inbox).slice(0, workspaceLimit(el));

  return (
    <WorkspaceCard
      title={el.title?.trim() || tr('E-Mail')}
      icon={<Mail size={12} />}
      badge={unread.length || undefined}
    >
      {!data.loaded ? (
        <span className="w-workspace-empty">{tr('Lädt …')}</span>
      ) : shown.length === 0 ? (
        <span className="w-workspace-empty">{tr('Keine Nachrichten.')}</span>
      ) : (
        shown.map((message) => (
          <button
            key={message.id}
            className="w-workspace-row w-workspace-mail"
            onClick={() => navigate('/yuga/mail')}
          >
            <span
              className="w-workspace-dot"
              style={{ background: message.read ? 'currentColor' : 'var(--w-accent)' }}
            />
            <span className="w-workspace-mail-main">
              <span className="w-workspace-name">{message.subject || tr('Neue Nachricht')}</span>
              <span className="w-workspace-sub">{message.from.name || message.from.address}</span>
            </span>
          </button>
        ))
      )}
    </WorkspaceCard>
  );
}

/* ------------------------------------------------------------------ */
/* Minimizable note                                                   */
/* ------------------------------------------------------------------ */

/**
 * `Minimizable`: a note that lives on the infinite canvas.
 *
 * On the canvas the note draws with the canvas tools: the tool in the toolbar
 * of the editor decides what a pointer inside the note does. In Dox the note
 * brings the same tools itself, because the page has no drawing toolbar.
 *
 * The pen, marker, vector, text and shape tools all work in the note; typed
 * text is a normal item, just like a stroke.
 */
type NoteTool = 'select' | 'pen' | 'marker' | 'eraser' | 'vector' | 'text' | 'shape';

const NOTE_TOOLS: { id: NoteTool; label: string; icon: ReactNode }[] = [
  { id: 'select', label: 'Auswahl', icon: <MousePointer2 size={12} /> },
  { id: 'pen', label: 'Stift', icon: <PenTool size={12} /> },
  { id: 'marker', label: 'Marker', icon: <Highlighter size={12} /> },
  { id: 'eraser', label: 'Radierer', icon: <Eraser size={12} /> },
  { id: 'vector', label: 'Vektor / Linie', icon: <Spline size={12} /> },
  { id: 'text', label: 'Text', icon: <Type size={12} /> },
  { id: 'shape', label: 'Form', icon: <Square size={12} /> },
];

/** Edge of the small icon a folded note keeps on the canvas. */
const NOTE_FOLDED = 32;

/** The box a shape item covers. */
function noteShapeBox(stroke: NoteStroke) {
  const xs = stroke.points.map((point) => point.x);
  const ys = stroke.points.map((point) => point.y);
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    w: Math.abs(Math.max(...xs) - Math.min(...xs)),
    h: Math.abs(Math.max(...ys) - Math.min(...ys)),
  };
}

const noteShapeKind = (stroke: NoteStroke): ShapeKind =>
  stroke.shape ??
  (stroke.tool === 'ellipse' ? 'ellipse' : stroke.tool === 'rect' ? 'rect' : 'rect');

function NoteStrokeView({ stroke }: { stroke: NoteStroke }) {
  const shape = stroke.tool === 'shape' || stroke.tool === 'rect' || stroke.tool === 'ellipse';
  const common = {
    fill: 'none',
    stroke: stroke.color,
    strokeWidth: stroke.width,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    vectorEffect: 'non-scaling-stroke' as const,
  };
  if (shape) {
    const box = noteShapeBox(stroke);
    const filled = stroke.fill && stroke.fill !== 'transparent' ? stroke.fill : 'none';
    return (
      <path
        d={shapePath(noteShapeKind(stroke), box.w * 100, box.h * 100, 0, 5)}
        transform={`translate(${box.x * 100} ${box.y * 100})`}
        {...common}
        fill={filled}
        strokeDasharray={stroke.dashed ? '5 3' : undefined}
      />
    );
  }
  const points = stroke.points.map((point) => `${point.x * 100},${point.y * 100}`).join(' ');
  return (
    <polyline
      points={points}
      {...common}
      strokeOpacity={stroke.opacity ?? 1}
      strokeWidth={stroke.tool === 'marker' ? stroke.width * 3 : stroke.width}
    />
  );
}

/** Pointer distance that still counts as a hit, in 0..1 of the note. */
const NOTE_HIT = 0.035;

function MinimizableNote({
  el,
  passive,
  onPatch,
}: {
  el: WidgetElement;
  passive?: boolean;
  onPatch?: (patch: Partial<WidgetElement>) => void;
}) {
  /* In Dox the page owns the element, so its patch handler writes the note. */
  const patchNote = (id: string, patch: Partial<WidgetElement>, record = false) => {
    if (onPatch) onPatch(patch);
    else writeWidget(id, patch, record);
  };
  const mode = useDocStore((state) => state.doc?.mode ?? 'page');
  const canvasTool = useDocStore((state) => state.tool);
  const style = useDocStore((state) => state.style);
  const [pickedTool, setPickedTool] = useState<NoteTool>('pen');
  const [draft, setDraft] = useState<NoteStroke | null>(null);
  const [removed, setRemoved] = useState<number[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [vector, setVector] = useState<NotePoint[] | null>(null);
  const [textAt, setTextAt] = useState<{ x: number; y: number; value: string } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const padRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  /* The note is a pane of its own: middle button pans, the wheel zooms. */
  const [view, setView] = useState({ zoom: 1, tx: 0, ty: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const panRef = useRef<{ sx: number; sy: number; tx: number; ty: number } | null>(null);
  const [panning, setPanning] = useState(false);
  /* A move of a selected item, in 0..1 of the note. */
  const moveRef = useRef<{ index: number; last: NotePoint; points: NotePoint[] } | null>(null);
  const erasing = useRef(false);
  /* Item under the pointer while the select tool drags it. */
  const [moving, setMoving] = useState<number | null>(null);
  const strokes = el.noteStrokes ?? [];
  /* The browser moves the focus when the click ends; take it back for typing. */
  useEffect(() => {
    if (!textAt) return;
    const frame = requestAnimationFrame(() => {
      const node = textRef.current;
      if (!node || document.activeElement === node) return;
      node.focus();
      node.setSelectionRange(node.value.length, node.value.length);
    });
    return () => cancelAnimationFrame(frame);
  }, [textAt]);
  /* A click outside the field closes it: the browser's blur is not reliable here. */
  useEffect(() => {
    if (!textAt) return;
    const away = (event: PointerEvent) => {
      const node = textRef.current;
      if (node && event.target instanceof Node && node.contains(event.target)) return;
      commitText(textAt.value);
    };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  });
  const folded = el.collapsed === true;
  const openSize = el.openSize ?? { w: 320, h: 240 };

  /* On the canvas the tool of the editor rules; Dox uses the note's own bar. */
  const tool: NoteTool =
    mode === 'canvas'
      ? NOTE_TOOLS.some((item) => item.id === canvasTool)
        ? (canvasTool as NoteTool)
        : 'select'
      : pickedTool;

  /** Where the pointer sits in the note space (0..1 per side before zoom). */
  const spotOf = (event: { clientX: number; clientY: number }): NotePoint => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box || !box.width || !box.height) return { x: 0, y: 0 };
    const sx = (event.clientX - box.left) / box.width;
    const sy = (event.clientY - box.top) / box.height;
    const current = viewRef.current;
    return { x: (sx - current.tx) / current.zoom, y: (sy - current.ty) / current.zoom };
  };

  /* Wheel zoom keeps the point under the pointer in place. */
  useEffect(() => {
    const node = padRef.current;
    if (!node || passive) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.deltaY) return;
      event.preventDefault();
      event.stopPropagation();
      const box = node.getBoundingClientRect();
      const sx = (event.clientX - box.left) / Math.max(1, box.width);
      const sy = (event.clientY - box.top) / Math.max(1, box.height);
      setView((current) => {
        const zoom = Math.min(6, Math.max(0.35, current.zoom * Math.exp(-event.deltaY * 0.0016)));
        return {
          zoom,
          tx: sx - ((sx - current.tx) / current.zoom) * zoom,
          ty: sy - ((sy - current.ty) / current.zoom) * zoom,
        };
      });
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [passive]);

  const textWidth = (item: NoteStroke) => {
    const width = (item.text?.length ?? 0) * (item.size ?? 16) * 0.55;
    return width / Math.max(1, el.w);
  };

  const hitItem = (spot: NotePoint): number | null => {
    for (let index = strokes.length - 1; index >= 0; index -= 1) {
      const item = strokes[index];
      if (item.tool === 'text') {
        const height = (item.size ?? 16) / Math.max(1, el.h);
        const x = item.points[0]?.x ?? 0;
        const y = item.points[0]?.y ?? 0;
        if (
          spot.x >= x - 0.01 &&
          spot.x <= x + textWidth(item) + 0.02 &&
          spot.y >= y - 0.01 &&
          spot.y <= y + height + 0.02
        ) {
          return index;
        }
        continue;
      }
      if (item.tool === 'shape' || item.tool === 'rect' || item.tool === 'ellipse') {
        const box = noteShapeBox(item);
        if (
          spot.x >= box.x - 0.02 &&
          spot.x <= box.x + box.w + 0.02 &&
          spot.y >= box.y - 0.02 &&
          spot.y <= box.y + box.h + 0.02
        ) {
          return index;
        }
        continue;
      }
      const reach = NOTE_HIT / Math.max(0.35, viewRef.current.zoom);
      if (item.points.some((point) => Math.hypot(point.x - spot.x, point.y - spot.y) < reach)) {
        return index;
      }
    }
    return null;
  };

  const eraseAt = (spot: NotePoint) => {
    const hit: number[] = [];
    strokes.forEach((_item, index) => {
      if (removed.includes(index) || hit.includes(index)) return;
      if (hitItem(spot) === index) hit.push(index);
    });
    if (hit.length) setRemoved((current) => [...current, ...hit]);
  };

  /** A fresh item for the active tool, with the colours of the editor. */
  const newItem = (tool: NoteTool, spot: NotePoint): NoteStroke => {
    if (tool === 'marker') {
      return {
        tool: 'marker',
        color: style.markerColor,
        width: Math.max(1, style.markerSize * 1.6),
        opacity: style.markerAlpha,
        points: [spot],
      };
    }
    if (tool === 'shape') {
      return {
        tool: 'shape',
        shape: style.shape,
        color: style.stroke,
        width: Math.max(1, style.strokeWidth),
        fill: style.fill,
        dashed: style.dashed,
        points: [spot, spot],
      };
    }
    if (tool === 'vector') {
      return { tool: 'vector', color: style.penColor, width: Math.max(1, style.penSize), points: [spot] };
    }
    return {
      tool: 'pen',
      color: style.penColor,
      width: Math.max(1, style.penSize),
      opacity: style.penAlpha,
      points: [spot],
    };
  };

  const finishVector = () => {
    if (!vector) return;
    if (vector.length > 1) {
      patchNote(
        el.id,
        {
          noteStrokes: [
            ...strokes,
            { tool: 'vector', color: style.penColor, width: Math.max(1, style.penSize), points: vector },
          ],
        },
        true,
      );
    }
    setVector(null);
  };

  const down = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (passive) return;
    event.stopPropagation();
    /* Middle button pans the note; nothing else starts. */
    if (event.button === 1) {
      event.preventDefault();
      const box = svgRef.current?.getBoundingClientRect();
      if (!box) return;
      panRef.current = {
        sx: (event.clientX - box.left) / box.width,
        sy: (event.clientY - box.top) / box.height,
        tx: viewRef.current.tx,
        ty: viewRef.current.ty,
      };
      setPanning(true);
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        /* a stale pointer cannot be captured */
      }
      return;
    }
    /* The text editor must keep the focus: the pad would steal it on mousedown. */
    if (tool !== 'text') padRef.current?.focus();
    const spot = spotOf(event);

    if (tool === 'text') {
      setTextAt({ x: spot.x, y: spot.y, value: '' });
      return;
    }

    if (tool === 'vector') {
      if (event.detail > 1) {
        finishVector();
        return;
      }
      setVector((points) => (points ? [...points, spot] : [spot]));
      return;
    }

    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* a stale pointer cannot be captured */
    }

    if (tool === 'select') {
      const hit = hitItem(spot);
      setSelected(hit);
      moveRef.current =
        hit === null
          ? null
          : { index: hit, last: spot, points: strokes[hit].points.map((point) => ({ ...point })) };
      setMoving(hit);
      return;
    }

    if (tool === 'eraser') {
      erasing.current = true;
      setSelected(null);
      eraseAt(spot);
      return;
    }

    setSelected(null);
    setDraft(newItem(tool, spot));
  };

  const move = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (passive) return;
    const grip = panRef.current;
    if (grip) {
      const box = svgRef.current?.getBoundingClientRect();
      if (!box) return;
      const sx = (event.clientX - box.left) / box.width;
      const sy = (event.clientY - box.top) / box.height;
      setView((current) => ({
        ...current,
        tx: grip.tx + (sx - grip.sx),
        ty: grip.ty + (sy - grip.sy),
      }));
      return;
    }
    const spot = spotOf(event);

    if (moveRef.current) {
      const grip = moveRef.current;
      const dx = spot.x - grip.last.x;
      const dy = spot.y - grip.last.y;
      const moved = grip.points.map((point) => ({
        x: Math.min(1, Math.max(0, point.x + dx)),
        y: Math.min(1, Math.max(0, point.y + dy)),
      }));
      grip.last = spot;
      grip.points = moved;
      setDraft({ ...strokes[grip.index], points: moved });
      return;
    }

    if (erasing.current) {
      eraseAt(spot);
      return;
    }

    if (!draft) return;
    setDraft((current) => {
      if (!current) return current;
      if (current.tool === 'shape' || current.tool === 'rect' || current.tool === 'ellipse') {
        return { ...current, points: [current.points[0], spot] };
      }
      return { ...current, points: [...current.points, spot] };
    });
  };

  const up = () => {
    if (panRef.current) {
      panRef.current = null;
      setPanning(false);
      return;
    }
    if (moveRef.current) {
      const grip = moveRef.current;
      const item = strokes[grip.index];
      moveRef.current = null;
      setDraft(null);
      setMoving(null);
      if (JSON.stringify(item.points) !== JSON.stringify(grip.points)) {
        patchNote(
          el.id,
          {
            noteStrokes: strokes.map((entry, index) =>
              index === grip.index ? { ...entry, points: grip.points } : entry,
            ),
          },
          true,
        );
      }
      return;
    }

    if (erasing.current) {
      erasing.current = false;
      if (removed.length) {
        patchNote(
          el.id,
          { noteStrokes: strokes.filter((_stroke, index) => !removed.includes(index)) },
          true,
        );
        setRemoved([]);
        setSelected(null);
      }
      return;
    }

    if (draft) {
      const tooSmall =
        draft.tool === 'shape' &&
        Math.abs(draft.points[1].x - draft.points[0].x) < 0.02 &&
        Math.abs(draft.points[1].y - draft.points[0].y) < 0.02;
      if (!tooSmall) patchNote(el.id, { noteStrokes: [...strokes, draft] }, true);
      setDraft(null);
    }
  };

  const commitText = (value: string) => {
    const clean = value.trim();
    if (clean && textAt) {
      patchNote(
        el.id,
        {
          noteStrokes: [
            ...strokes,
            {
              tool: 'text',
              color: style.textColor,
              width: 1,
              points: [{ x: textAt.x, y: textAt.y }],
              text: clean,
              size: Math.max(10, Math.round(style.fontSize * 0.85)),
            },
          ],
        },
        true,
      );
    }
    setTextAt(null);
  };

  const removeSelected = () => {
    if (selected === null) return;
    patchNote(
      el.id,
      { noteStrokes: strokes.filter((_stroke, index) => index !== selected) },
      true,
    );
    setSelected(null);
  };

  if (folded) {
    return (
      <button
        type="button"
        className="w-note-fold"
        data-widget-hit
        title={tr('Notiz öffnen')}
        aria-label={tr('Notiz öffnen')}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() =>
          patchNote(el.id, { collapsed: false, w: openSize.w, h: openSize.h }, true)
        }
      >
        <StickyNote size={13} />
        {strokes.length > 0 && <span className="w-note-dot" aria-hidden="true" />}
      </button>
    );
  }

  return (
    <div className="w-note" data-widget-hit onPointerDown={(event) => event.stopPropagation()}>
      {mode === 'canvas' ? null : (
        <div className="w-note-tools">
          {NOTE_TOOLS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`w-note-tool${pickedTool === item.id ? ' on' : ''}`}
              title={tr(item.label)}
              aria-label={tr(item.label)}
              aria-pressed={pickedTool === item.id}
              onClick={() => {
                setPickedTool(item.id);
                setVector(null);
                setTextAt(null);
              }}
            >
              {item.icon}
            </button>
          ))}
          <button
            type="button"
            className="w-note-tool w-note-clear"
            title={tr('Notiz leeren')}
            aria-label={tr('Notiz leeren')}
            disabled={!strokes.length}
            onClick={() => patchNote(el.id, { noteStrokes: [] }, true)}
          >
            <Trash2 size={12} />
          </button>
          <button
            type="button"
            className="w-note-btn"
            title={tr('Minimieren')}
            aria-label={tr('Minimieren')}
            onClick={() =>
              patchNote(
                el.id,
                {
                  collapsed: true,
                  openSize: { w: el.w, h: el.h },
                  w: NOTE_FOLDED,
                  h: NOTE_FOLDED,
                },
                true,
              )
            }
          >
            <Minus size={12} />
          </button>
        </div>
      )}
      <div
        ref={padRef}
        className="w-note-pad-wrap"
        tabIndex={-1}
        onKeyDown={(event) => {
          /* Keys typed in the note belong to the note, not to the canvas. */
          event.stopPropagation();
          if (event.key === 'Delete' || event.key === 'Backspace') {
            event.preventDefault();
            removeSelected();
          }
          if (event.key === 'Enter' && vector) {
            event.preventDefault();
            finishVector();
          }
          if (event.key === 'Escape') setVector(null);
        }}
      >
        <svg
          ref={svgRef}
          className={`w-note-pad note-${tool}${panning ? ' is-panning' : ''}`}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        >
          <defs>
            <pattern
              id={`w-note-grid-${el.id}`}
              width="10"
              height="10"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="0.02" cy="0.02" r="0.55" fill="currentColor" opacity="0.18" />
            </pattern>
          </defs>
          <g transform={`translate(${view.tx * 100} ${view.ty * 100}) scale(${view.zoom})`}>
            <rect
              className="w-note-grid"
              x={-2000}
              y={-2000}
              width={4000}
              height={4000}
              fill={`url(#w-note-grid-${el.id})`}
            />
            {strokes.map((stroke, index) =>
              removed.includes(index) || index === moving || stroke.tool === 'text' ? null : (
                <NoteStrokeView key={index} stroke={stroke} />
              ),
            )}
            {selected !== null && strokes[selected] && strokes[selected].tool !== 'text' ? (
              <rect
                className="w-note-selected"
                {...(() => {
                  const box = noteShapeBox(strokes[selected]);
                  const pad = 0.01;
                  return {
                    x: (box.x - pad) * 100,
                    y: (box.y - pad) * 100,
                    width: (box.w + pad * 2) * 100,
                    height: (box.h + pad * 2) * 100,
                  };
                })()}
              />
            ) : null}
            {draft && <NoteStrokeView stroke={draft} />}
            {vector && vector.length > 0 && (
              <polyline
                points={vector.map((point) => `${point.x * 100},${point.y * 100}`).join(' ')}
                fill="none"
                stroke={style.penColor}
                strokeWidth={Math.max(1, style.penSize)}
                strokeDasharray="4 3"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </g>
        </svg>
        {strokes.map((stroke, index) =>
          stroke.tool === 'text' && !removed.includes(index) ? (
            <span
              key={`text-${index}`}
              className={`w-note-text${selected === index ? ' is-selected' : ''}`}
              style={{
                left: `${((stroke.points[0]?.x ?? 0) * view.zoom + view.tx) * 100}%`,
                top: `${((stroke.points[0]?.y ?? 0) * view.zoom + view.ty) * 100}%`,
                color: stroke.color,
                fontSize: (stroke.size ?? 16) * view.zoom,
              }}
            >
              {stroke.text}
            </span>
          ) : null,
        )}
        {textAt && (
          <textarea
            className="w-note-input"
            style={{
              left: `${(textAt.x * view.zoom + view.tx) * 100}%`,
              top: `${(textAt.y * view.zoom + view.ty) * 100}%`,
              fontSize: Math.max(10, Math.round(style.fontSize * 0.85 * view.zoom)),
            }}
            autoFocus
            value={textAt.value}
            ref={textRef}
            onChange={(event) => setTextAt({ ...textAt, value: event.target.value })}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Enter') {
                event.preventDefault();
                commitText(textAt.value);
              }
              if (event.key === 'Escape') setTextAt(null);
            }}
          />
        )}
        {mode === 'canvas' ? (
          <>
          <button
            type="button"
            className="w-note-mini w-note-mini-clear"
            title={tr('Notiz leeren')}
            aria-label={tr('Notiz leeren')}
            disabled={!strokes.length}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => patchNote(el.id, { noteStrokes: [] }, true)}
          >
            <Trash2 size={11} />
          </button>
          <button
            type="button"
            className="w-note-mini"
            title={tr('Minimieren')}
            aria-label={tr('Minimieren')}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() =>
              patchNote(
                el.id,
                {
                  collapsed: true,
                  openSize: { w: el.w, h: el.h },
                  w: NOTE_FOLDED,
                  h: NOTE_FOLDED,
                },
                true,
              )
            }
          >
            <Minus size={11} />
          </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
/* ------------------------------------------------------------------ */
/* Audio and video                                                    */
/* ------------------------------------------------------------------ */

export type MediaInfo = {
  playing: boolean;
  time: number;
  duration: number;
  title: string;
  kind: 'audio' | 'video';
};

const MEDIA_DEFAULT: MediaInfo = { playing: false, time: 0, duration: 0, title: '', kind: 'audio' };
export { MEDIA_DEFAULT };

function MediaWidget({ el, kind }: { el: WidgetElement; kind: 'audio' | 'video' }) {
  const media = useRef<HTMLMediaElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [info] = useLiveState<MediaInfo>(`media:${el.id}`, () => MEDIA_DEFAULT);
  const [progress, setProgress] = useState({ time: 0, duration: 0 });
  const [broken, setBroken] = useState(false);
  /* Epoch ms when the medium was at 0. It only moves on a real seek or a
     stall, never on a small clock sample. A card that counts from a value
     that new samples keep changing would step backwards. */
  const startRef = useRef<number | null>(null);
  useLiveEntry(el, playing);
  useLiveWindow(
    el.id,
    playing
      ? {
          kind,
          label: el.title?.trim() || widgetMeta(el.widget).label,
          accent: el.accent,
          status: 'running',
          startedAt: Math.round(
            startRef.current ?? Date.now() - info.time * 1000,
          ),
          duration: info.duration,
          media: kind,
          sub: el.title?.trim() || '',
        }
      : null,
    kind === 'video' ? el.src : undefined,
  );

  useEffect(() => {
    const node = media.current;
    if (!node) return;
    let last = 0;
    const sync = () => {
      const dur = Number.isFinite(node.duration) ? node.duration : 0;
      const now = Date.now();
      if (node.paused || node.ended) {
        startRef.current = null;
      } else {
        const playTime = node.currentTime * 1000;
        const anchor = startRef.current;
        /* A jump of more than 3/4 second is a seek, a stall or a new track. */
        if (anchor === null || Math.abs(now - anchor - playTime) > 750) {
          startRef.current = now - playTime;
        }
      }
      setProgress({ time: node.currentTime, duration: dur });
      setLiveState<MediaInfo>(`media:${el.id}`, {
        playing: !node.paused && !node.ended,
        time: node.currentTime,
        duration: dur,
        title: el.title ?? '',
        kind,
      });
    };
    const onPlay = () => {
      setPlaying(true);
      sync();
    };
    const onStop = () => {
      setPlaying(false);
      sync();
    };
    const onTime = () => {
      const now = performance.now();
      if (now - last < 250) return;
      last = now;
      sync();
    };
    node.addEventListener('play', onPlay);
    node.addEventListener('pause', onStop);
    node.addEventListener('ended', onStop);
    node.addEventListener('timeupdate', onTime);
    node.addEventListener('seeked', sync);
    node.addEventListener('durationchange', sync);
    sync();
    return () => {
      node.removeEventListener('play', onPlay);
      node.removeEventListener('pause', onStop);
      node.removeEventListener('ended', onStop);
      node.removeEventListener('timeupdate', onTime);
      node.removeEventListener('seeked', sync);
      node.removeEventListener('durationchange', sync);
    };
  }, [el.id, el.title, kind]);

  if (kind === 'audio') {
    const total = progress.duration;
    const percent = total > 0 ? Math.min(100, (progress.time / total) * 100) : 0;
    const toggle = () => {
      const node = media.current;
      if (!node) return;
      if (node.paused) void node.play().catch(() => setBroken(true));
      else node.pause();
    };
    const seek = (event: MouseEvent<HTMLDivElement>) => {
      const node = media.current;
      if (!node || !Number.isFinite(node.duration) || node.duration <= 0) return;
      const box = event.currentTarget.getBoundingClientRect();
      if (!box.width) return;
      const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
      node.currentTime = ratio * node.duration;
      setProgress({ time: node.currentTime, duration: node.duration });
    };
    return (
      <div className="w-player" data-widget-hit>
        <audio
          className="w-player-src"
          src={el.src}
          preload="metadata"
          onError={() => setBroken(true)}
          onLoadedMetadata={() => setBroken(false)}
          ref={(node) => {
            media.current = node;
          }}
        />
        <button
          type="button"
          className="w-player-play"
          onClick={toggle}
          disabled={broken || !el.src}
          aria-label={playing ? tr('Pause') : tr('Abspielen')}
          style={{ color: accentOf(el), borderColor: `color-mix(in srgb, ${accentOf(el)} 55%, transparent)` }}
        >
          {playing ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <div className="w-player-main">
          <span className="w-player-title truncate">
            {el.title?.trim() || tr('Audio')}
          </span>
          <div
            className="w-player-seek"
            onClick={seek}
            role="slider"
            aria-label={tr('Spulen')}
            aria-valuemin={0}
            aria-valuemax={Math.round(total)}
            aria-valuenow={Math.round(progress.time)}
            tabIndex={0}
          >
            <span className="w-player-bar">
              <span style={{ width: `${percent}%`, background: accentOf(el) }} />
            </span>
          </div>
          <span className="w-player-time mono">
            {broken || !el.src
              ? tr('Keine Quelle')
              : `${clock(progress.time)} / ${total ? clock(total) : '--:--'}`}
          </span>
        </div>
      </div>
    );
  }
  return (
    <video
      className="w-video"
      src={el.src}
      controls
      data-widget-hit
      ref={(node) => {
        media.current = node;
      }}
    />
  );
}

function PdfWidget({ el }: { el: WidgetElement }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  const scanFiles = async (files: FileList) => {
    setBusy(true);
    try {
      const maxWidth = Math.min(560, Math.max(240, el.w || 420));
      const images: ImageElement[] = [];
      let y = el.y;
      for (const file of Array.from(files)) {
        const page = await scanFilePage(file);
        const width = maxWidth;
        const height = Math.round(width * (page.height / Math.max(1, page.width)));
        images.push({
          id: uid('i_'),
          type: 'image',
          x: el.x,
          y,
          w: width,
          h: height,
          src: page.src,
          radius: 8,
          underlay: true,
        });
        y += height + 16;
      }
      if (!images.length) return;
      useDocStore.getState().addElements(images, [el.id], 'back');
      toast(tr('Dokument gescannt'));
    } catch {
      toast(tr('Scan fehlgeschlagen'), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (el.src) {
    return <embed className="w-pdf" src={el.src} type="application/pdf" data-widget-hit />;
  }

  return (
    <div className="w-pdf-empty" data-widget-hit>
      <span>{tr('PDF im Inspector importieren oder Dokument scannen')}</span>
      <button
        className="btn sm"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
      >
        {busy ? <Loader2 className="spin" size={12} /> : <ScanLine size={12} />}
        {busy ? tr('Scan wird verarbeitet …') : tr('Dokument scannen')}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        disabled={busy}
        style={{ display: 'none' }}
        onChange={(event) => {
          const files = event.target.files;
          event.target.value = '';
          if (files?.length) void scanFiles(files);
        }}
      />
    </div>
  );
}

function WidgetBody({
  el,
  onPatch,
  passive = false,
}: {
  el: WidgetElement;
  onPatch?: (patch: Partial<WidgetElement>) => void;
  passive?: boolean;
}) {
  const meta = widgetMeta(el.widget);

  switch (el.widget) {
    case 'link':
      return (
        <a className="w-link" href={el.url} target="_blank" rel="noreferrer" data-widget-hit>
          <span className="w-link-icon">🔗</span>
          <span className="w-link-main">
            <span className="w-link-title">
            <EditableText
              value={el.title}
              placeholder={hostOf(el.url) || 'Link'}
              onCommit={(next) => writeWidget(el.id, { title: next }, true)}
            />
          </span>
            <span className="w-muted truncate">{hostOf(el.url) || tr('ohne Adresse')}</span>
          </span>
          <span className="w-link-arrow">↗</span>
        </a>
      );
    case 'file':
      return (
        <a className="w-link" href={el.url || undefined} data-widget-hit>
          <span className="w-link-icon">📄</span>
          <span className="w-link-main">
            <span className="w-link-title">
            <EditableText
              value={el.title}
              placeholder={tr('Datei wählen')}
              onCommit={(next) => writeWidget(el.id, { title: next }, true)}
            />
          </span>
            <span className="w-muted truncate">{el.url ? tr('im Workspace öffnen') : tr('noch nicht verknüpft')}</span>
          </span>
          <span className="w-link-arrow">→</span>
        </a>
      );
    case 'filecard': {
      const target = el.url || '';
      const ext =
        target.split(/[?#]/)[0].match(/\.([a-z0-9]{1,5})$/i)?.[1]?.toUpperCase() ?? '';
      return (
        <a className="w-filecard" href={target || undefined} data-widget-hit>
          <span className="w-filecard-icon">🗂</span>
          <span className="w-filecard-main">
            <span className="w-filecard-title">
              <EditableText
                value={el.title}
                placeholder={tr('Datei wählen')}
                onCommit={(next) => writeWidget(el.id, { title: next }, true)}
              />
            </span>
            <span className="w-filecard-meta">
              <span className="w-filecard-tag">{ext || tr('Yuga-Datei')}</span>
              <span className="w-muted truncate">
                {target ? tr('im Workspace öffnen') : tr('noch nicht verknüpft')}
              </span>
            </span>
          </span>
          <span className="w-link-arrow">→</span>
        </a>
      );
    }
    case 'date': {
      const language = getSettings().language;
      const when = new Date(`${el.date}T${el.time || '00:00'}`);
      const valid = !Number.isNaN(when.getTime());
      const days = valid
        ? Math.round(
            (new Date(when.getFullYear(), when.getMonth(), when.getDate()).getTime() -
              new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()).getTime()) /
              86400000,
          )
        : 0;
      return (
        <div className="w-date" data-widget-hit>
          <span className="w-date-day">{valid ? String(when.getDate()).padStart(2, '0') : '--'}</span>
          <span className="w-date-main">
            <span className="w-date-title">
              <EditableText
                value={el.title}
                placeholder={tr('Termin')}
                onCommit={(next) => writeWidget(el.id, { title: next }, true)}
              />
            </span>
            <span className="w-muted">
              {valid
                ? `${when.toLocaleDateString(language === 'de' ? 'de-DE' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${el.time ? ` · ${el.time}` : ''}`
                : tr('kein Datum')}
            </span>
            <span className="w-date-chip">
              {days === 0
                ? tr('heute')
                : days === 1
                  ? tr('morgen')
                  : days === -1
                    ? tr('gestern')
                    : days > 0
                      ? tr('in {n} Tagen').replace('{n}', String(days))
                      : tr('vor {n} Tagen').replace('{n}', String(Math.abs(days)))}
            </span>
          </span>
        </div>
      );
    }
    case 'contact': {
      const initials = (el.title || '?')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join('');
      return (
        <div className="w-contact" data-widget-hit>
          <span className="w-avatar" style={{ background: accentOf(el) }}>
            {initials || '?'}
          </span>
          <span className="w-contact-main">
            <span className="w-contact-name">
              <EditableText
                value={el.title}
                placeholder={tr('Name')}
                onCommit={(next) => writeWidget(el.id, { title: next }, true)}
              />
            </span>
            <span className="w-muted">
              <EditableText
                value={el.role ?? ''}
                placeholder={tr('Rolle')}
                onCommit={(next) => writeWidget(el.id, { role: next }, true)}
              />
            </span>
            <span className="w-contact-links">
              {el.email && <a href={`mailto:${el.email}`}>{el.email}</a>}
              {el.phone && <a href={`tel:${el.phone}`}>{el.phone}</a>}
            </span>
          </span>
        </div>
      );
    }
    case 'place':
      return <PlaceView el={el} />;
    case 'quote':
      return (
        <div className="w-quote" data-widget-hit>
          <span className="w-quote-mark">❝</span>
          <span className="w-quote-text">
            <EditableText
              value={el.text}
              placeholder={tr('Zitat')}
              onCommit={(next) => writeWidget(el.id, { text: next }, true)}
            />
          </span>
          <span className="w-quote-author">
            —{' '}
            <EditableText
              value={el.author ?? ''}
              placeholder={tr('Autor')}
              onCommit={(next) => writeWidget(el.id, { author: next }, true)}
            />
          </span>
        </div>
      );
    case 'task':
      return (
        <div className="w-task" data-widget-hit>
          <button
            className={`w-check ${el.done ? 'on' : ''}`}
            style={{ borderColor: accentOf(el), background: el.done ? accentOf(el) : 'transparent' }}
            onClick={() => writeWidget(el.id, { done: !el.done }, true)}
            aria-label={el.done ? 'Als offen markieren' : 'Als erledigt markieren'}
          >
            {el.done ? '✓' : ''}
          </button>
          <span className={`w-task-text ${el.done ? 'done' : ''}`}>
            <EditableText
              value={el.text}
              placeholder={tr('Aufgabe')}
              onCommit={(next) => writeWidget(el.id, { text: next }, true)}
            />
          </span>
        </div>
      );
    case 'emoji':
    case 'symbol':
      return (
        <div
          className="w-glyph"
          data-widget-hit
          style={{ fontSize: Math.min(el.w, el.h) * 0.52, color: el.widget === 'symbol' ? inkOf(el) : undefined }}
        >
          {el.glyphShape && el.glyphShape !== 'none' && (
            <span
              className={`w-glyph-shape ${el.glyphShape}`}
              style={{
                background: fillOf(el),
                borderRadius: el.glyphShape === 'rounded' ? el.radius : undefined,
              }}
            />
          )}
          <span className="w-glyph-char">
            {isIconGlyph(el.glyph) ? (
              <RecordIcon
                icon={iconGlyphId(el.glyph)}
                size={Math.min(el.w, el.h) * 0.52}
              />
            ) : (
              el.glyph || meta.glyph
            )}
          </span>
        </div>
      );
    case 'timer':
      return <TimerView el={el} passive={passive} />;
    case 'interval':
      return <IntervalTimerView el={el} passive={passive} />;
    case 'stopwatch':
      return <StopwatchView el={el} passive={passive} />;
    case 'alarm':
      return <AlarmView el={el} />;
    case 'worldclock':
      return <WorldClockView el={el} />;
    case 'metronome':
      return <MetronomeView el={el} passive={passive} />;
    case 'calculator':
      return <CalculatorView el={el} />;
    case 'unit':
      return <UnitView el={el} />;
    case 'equation':
      return <EquationView el={el} />;
    case 'graph':
      return <GraphView el={el} />;
    case 'graph3d':
      return <Graph3DView el={el} />;
    case 'chart':
      return <ChartView el={el} />;
    case 'flashcard':
      return <FlashcardView el={el} />;
    case 'quiz':
      return <QuizView el={el} onPatch={onPatch} />;
    case 'poll':
      return <PollView el={el} onPatch={onPatch} />;
    case 'wheel':
      return <WheelView el={el} />;
    case 'dice':
      return <DiceView el={el} />;
    case 'coin':
      return <CoinView el={el} />;
    case 'chess':
      return <ChessView el={el} onPatch={onPatch} />;
    case 'weather':
      return <WeatherView el={el} />;
    case 'stock':
      return <StockView el={el} />;
    case 'mathtable':
      return <MathTableView el={el} onPatch={onPatch} />;
    case 'tuner':
      return <TunerView />;
    case 'audio':
      return el.src ? (
        <MediaWidget el={el} kind="audio" />
      ) : (
        <MediaPlaceholder
          label={tr('Audio-Datei wählen oder aufnehmen')}
          kind="audio"
          onPick={(src, name) => onPatch?.({ src, title: name })}
        />
      );
    case 'video':
      return el.src ? (
        <MediaWidget el={el} kind="video" />
      ) : (
        <MediaPlaceholder
          label={tr('Video-Datei wählen oder aufnehmen')}
          kind="video"
          onPick={(src, name) => onPatch?.({ src, title: name })}
        />
      );
    case 'pdf':
      return <PdfWidget el={el} />;
    case 'site':
      return el.src || el.url ? (
        <iframe
          className="w-site"
          src={el.src || el.url}
          title={el.title || 'Website'}
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          loading="lazy"
          data-widget-hit
        />
      ) : (
        <MediaPlaceholder label={tr('Adresse im Inspector eintragen')} />
      );
    case 'pinned':
      return <PinnedWidget el={el} />;
    case 'recent':
      return <RecentWidget el={el} />;
    case 'tasks':
      return <TasksWidget el={el} />;
    case 'mail':
      return <MailWidget el={el} />;
    case 'minimizable':
    case 'compromised':
      return <MinimizableNote el={el} passive={passive} onPatch={onPatch} />;
    default:
      return <MediaPlaceholder label={meta.label} />;
  }
}

export function WidgetView({
  el,
  offset,
  interactive = true,
  passive = false,
  onPatch,
}: {
  el: WidgetElement;
  offset?: { x: number; y: number };
  interactive?: boolean;
  passive?: boolean;
  onPatch?: (patch: Partial<WidgetElement>) => void;
}) {
  const ox = offset?.x ?? 0;
  const oy = offset?.y ?? 0;
  const hostRef = useRef<HTMLDivElement>(null);
  const defaultShadow = defaultWidgetShadow();
  const paletteInk = paletteById(useDocStore((state) => state.doc?.palette ?? 'mono')).ink;
  const shadowColor = el.shadowColor ?? defaultShadow.color;
  const shadowRadius = el.shadowRadius ?? defaultShadow.radius;
  const borderColor = el.borderColor ?? paletteInk;
  const borderAlpha =
    el.borderAlpha ??
    (el.lineStyle === 'dashed' || el.lineStyle === 'dotted' ? 0.32 : 0.16);
  const borderWidth = Math.max(0, el.borderWidth ?? 1);
  const fillPaint = fillOf(el);
  const inkPaint = inkOf(el);
  const accentPaint = accentOf(el);
  const shadowPaint = withAlpha(shadowColor, el.shadowAlpha ?? 1);
  /* Emoji and symbols are bare glyphs, not cards. */
  const plain = el.widget === 'emoji' || el.widget === 'symbol';

  useEffect(() => {
    if (passive) return;
    registerLiveNode(el.id, hostRef.current);
    return () => registerLiveNode(el.id, null);
  }, [el.id, passive]);

  return (
    <div
      ref={hostRef}
      className={`el widget widget-${el.widget}${plain ? ' widget-plain' : ''}`}
      data-el-id={el.id}
      data-widget-static={interactive ? undefined : true}
      style={{
        left: el.x - ox,
        top: el.y - oy,
        width: el.w,
        height: el.h,
        borderRadius: el.radius,
        borderStyle:
          el.lineStyle === 'none'
            ? 'none'
            : el.lineStyle === 'dashed'
              ? 'dashed'
              : el.lineStyle === 'dotted'
                ? 'dotted'
                : undefined,
        borderColor: plain
          ? undefined
          : `color-mix(in srgb, ${borderColor} ${Math.round(borderAlpha * 100)}%, transparent)`,
        borderWidth: plain ? undefined : borderWidth,
        background: plain ? 'transparent' : fillPaint,
        boxShadow: plain
          ? undefined
          : shadowRadius > 0 && shadowColor !== 'transparent'
            ? `0 0 ${shadowRadius}px ${shadowPaint}`
            : 'none',
        color: inkPaint,
        fontSize: el.fontSize,
        ['--w-accent' as string]: accentPaint,
        ['--w-fill' as string]: fillPaint,
        ['--w-ink' as string]: inkPaint,
      }}
    >
      <WidgetBody el={el} onPatch={onPatch} passive={passive} />
    </div>
  );
}
