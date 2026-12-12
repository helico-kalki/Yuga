import { tr } from '../lib/i18n';
import { getSettings } from '../lib/settings';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, Mail, Pin, RotateCw, SquareCheckBig } from 'lucide-react';
import { appById } from '../lib/apps';
import { isIconGlyph, iconGlyphId } from './GlyphPicker';
import { RecordIcon } from '../lib/recordIcons';
import { filePath } from '../lib/fileRoutes';
import { TileMap } from '../components/TileMap';
import { centerFromEmbed, geocode, type GeoPoint } from '../lib/geo';
import { evaluateQuiet, formatNumber } from '../math/engine';
import { Graph3DView } from './Graph3DView';
import { applyPadKey, MathKeypad } from './MathPad';
import { fromLatex, toLatex } from './latex';
import { useDocStore } from './store';
import { ChessView } from './ChessView';
import { TunerView } from './TunerView';
import { WeatherView } from './WeatherView';
import { StockView } from './StockView';
import { MathTableView } from './MathTableView';
import { MediaSourceDialog } from './MediaSourceDialog';
import { PollView, QuizView } from './ChoiceWidgets';
import { useWorkspaceData } from './widgetData';
import {
  DEFAULT_INTERVAL_PLAN,
  convertUnit,
  formatSolution,
  formatUnit,
  graphData,
  solveEquation,
  unitByKey,
  unitsOfGroup,
  widgetMeta,
} from './widgets';
import type { WidgetElement } from './types';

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

const patchWidget = (id: string, patch: Partial<WidgetElement>, record = false) =>
  useDocStore.getState().updateElement(id, patch, record);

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
    if (next !== committed) patchWidget(el.id, { text: next });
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

function TimerView({ el }: { el: WidgetElement }) {
  const [left, setLeft] = useState(el.seconds);
  const [running, setRunning] = useState(false);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    setLeft(el.seconds);
    setRunning(false);
  }, [el.seconds]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setLeft((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  useEffect(() => {
    if (left !== 0 || !running) return;
    setRunning(false);
    setFlash(true);
    beep(880, 300);
    window.setTimeout(() => setFlash(false), 1200);
  }, [left, running]);

  const total = Math.max(1, el.seconds);
  const percent = ((total - left) / total) * 100;

  return (
    <div className={`w-live ${flash ? 'w-flash' : ''}`} data-widget-hit>
      <div className="w-clock">{clock(left)}</div>
      <div className="w-bar">
        <span style={{ width: `${percent}%`, background: el.accent }} />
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

function IntervalTimerView({ el }: { el: WidgetElement }) {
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

  const [phaseIndex, setPhaseIndex] = useState(0);
  const [left, setLeft] = useState(phases[0]?.seconds ?? 0);
  const [running, setRunning] = useState(false);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    setRunning(false);
    setPhaseIndex(0);
    setLeft(phases[0]?.seconds ?? 0);
  }, [phases]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setLeft((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  useEffect(() => {
    if (!running || left > 0) return;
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
  }, [left, running, phaseIndex, phases]);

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
        <span style={{ width: `${percent}%`, background: el.accent }} />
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

function StopwatchView({ el }: { el: WidgetElement }) {
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const startedAt = useRef(0);

  useEffect(() => {
    if (!running) return;
    startedAt.current = performance.now() - elapsed;
    const timer = window.setInterval(() => {
      setElapsed(performance.now() - startedAt.current);
    }, 50);
    return () => window.clearInterval(timer);
    // `elapsed` only seeds the start; it must not restart the interval.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  return (
    <div className="w-live" data-widget-hit>
      <div className="w-clock" style={{ color: el.accent }}>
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

function MetronomeView({ el }: { el: WidgetElement }) {
  const [on, setOn] = useState(false);
  const [beat, setBeat] = useState(0);
  const beats = Math.max(1, Math.min(16, el.beatsPerBar ?? 4));
  const unit = el.beatUnit ?? 4;
  /* Compound meters (6/8, 9/8, 12/8) pulse in groups of three. */
  const compound = unit === 8 && beats > 3 && beats % 3 === 0;
  const dot = beats > 8 ? 9 : 11;

  useEffect(() => {
    if (!on) return;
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
  }, [on, el.bpm, beats, compound]);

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
              background: on && beat === index + 1 ? el.accent : undefined,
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
        onChange={(event) => patchWidget(el.id, { bpm: Number(event.target.value) })}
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
        onClick={() => patchWidget(el.id, { keypad: !keypad })}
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

function CalculatorView({ el }: { el: WidgetElement }) {
  const { draft, setDraft, inputRef, insert } = useMathDraft(el);
  const [texOpen, setTexOpen] = useState(false);
  const keypad = el.keypad ?? true;
  const result = evaluateQuiet(fromLatex(draft), { vars: {} });
  const commit = () => {
    if (draft !== el.expression) patchWidget(el.id, { expression: draft }, true);
  };

  return (
    <div className="w-calc" data-widget-hit>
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
        aria-label={tr('Ausdruck')}
      />
      <div className="w-result mono">{result === null ? '—' : formatNumber(result)}</div>
      {keypad && <MathKeypad onKey={insert} withX={false} />}
      {texOpen && (
        <div className="w-latex mono" title={tr('LaTeX-Skript')}>
          {toLatex(draft) || '—'}
        </div>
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
          onChange={(event) => patchWidget(el.id, { value: Number(event.target.value) })}
          aria-label={tr('Wert')}
        />
        <select
          className="w-input"
          value={el.fromUnit}
          onChange={(event) => {
            const next = event.target.value;
            const sameGroup = unitsOfGroup(next).some((u) => u.key === el.toUnit);
            patchWidget(el.id, {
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
          onChange={(event) => patchWidget(el.id, { toUnit: event.target.value })}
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
    if (draft !== el.expression) patchWidget(el.id, { expression: draft }, true);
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
            stroke={el.accent}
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
          if (draft !== el.expression) patchWidget(el.id, { expression: draft }, true);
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
                fill={el.accent}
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
            patchWidget(el.id, flipped ? { back: next } : { text: next }, true)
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
  const [result, setResult] = useState('');
  const size = Math.max(48, Math.min(el.w - 20, el.h - 54));
  const radius = 44;
  const center = 50;
  const step = 360 / options.length;
  const gradientId = `wheel-shine-${el.id}`;
  const labelSize = options.length <= 4 ? 5 : options.length <= 6 ? 4.2 : options.length <= 8 ? 3.6 : options.length <= 12 ? 3 : 2.5;
  const colors = [
    '#C94F3A',
    '#26796E',
    '#4A5FA8',
    '#A9761C',
    '#82466F',
    '#4A753D',
    '#A83C56',
    '#356E96',
  ];

  const spin = () => {
    if (spinning) return;
    const index = Math.floor(Math.random() * options.length);
    const target = 360 * 5 + (360 - (index + 0.5) * step);
    setResult('');
    setSpinning(true);
    setAngle((current) => current + target);
    window.setTimeout(() => {
      setSpinning(false);
      setResult(options[index]);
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
        onClick={spin}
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
                style={{ fill: `color-mix(in srgb, ${colors[index % colors.length]} 88%, ${el.accent})` }}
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
            stroke={el.accent}
            strokeWidth="1.6"
          />
          {options.length <= 12 && options.map((option, index) => {
            if (options.length === 1) return null;
            const mid = (index + 0.5) * step;
            const flip = mid > 90 && mid < 270;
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
                  fontFamily="var(--font, system-ui, sans-serif)"
                  fontWeight="600"
                  style={{ pointerEvents: 'none' }}
                >
                  {shortLabel(option)}
                </text>
              </g>
            );
          })}
          <circle cx={center} cy={center} r="8.2" fill={el.fill} stroke={el.accent} strokeWidth="1.4" />
          <circle cx={center} cy={center} r="2.4" fill={el.accent} />
        </svg>
        <span className="w-wheel-pointer" />
      </div>
      <div className="w-wheel-footer">
        <button className="w-btn w-wheel-spin" onClick={spin} disabled={spinning}>
          {spinning ? '…' : tr('Drehen')}
        </button>
        {result && !spinning && (
          <span key={result} className="w-wheel-result" title={result}>
            {result}
          </span>
        )}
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
      <div className="w-dice-face" style={{ borderColor: el.accent, color: el.accent }}>
        {Array.from({ length: 9 }, (_, index) => (
          <span key={index} className={DICE_PIPS[face]?.includes(index) ? 'on' : ''} />
        ))}
      </div>
      <div className="w-row">
        <button className="w-btn" onClick={roll} disabled={rolling}>
          {rolling ? '…' : tr('Würfeln')}
        </button>
        <span className="w-result">{face}</span>
      </div>
    </div>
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
        style={{ borderColor: el.accent, color: el.accent }}
      >
        {side === 'heads' ? tr('Kopf') : tr('Zahl')}
      </div>
      <div className="w-row">
        <button className="w-btn" onClick={flip} disabled={flipping}>
          {flipping ? '…' : tr('Werfen')}
        </button>
        <span className="w-muted">50 / 50</span>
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
  const pinned = data.pins
    .flatMap((id) => {
      const file = data.files.find((row) => row.id === id);
      return file ? [file] : [];
    })
    .slice(0, workspaceLimit(el));

  return (
    <WorkspaceCard
      title={el.title?.trim() || tr('Angepinnt')}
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

function WidgetBody({
  el,
  onPatch,
}: {
  el: WidgetElement;
  onPatch?: (patch: Partial<WidgetElement>) => void;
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
              onCommit={(next) => patchWidget(el.id, { title: next }, true)}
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
              onCommit={(next) => patchWidget(el.id, { title: next }, true)}
            />
          </span>
            <span className="w-muted truncate">{el.url ? tr('im Workspace öffnen') : tr('noch nicht verknüpft')}</span>
          </span>
          <span className="w-link-arrow">→</span>
        </a>
      );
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
                onCommit={(next) => patchWidget(el.id, { title: next }, true)}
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
          <span className="w-avatar" style={{ background: el.accent }}>
            {initials || '?'}
          </span>
          <span className="w-contact-main">
            <span className="w-contact-name">
              <EditableText
                value={el.title}
                placeholder={tr('Name')}
                onCommit={(next) => patchWidget(el.id, { title: next }, true)}
              />
            </span>
            <span className="w-muted">
              <EditableText
                value={el.role ?? ''}
                placeholder={tr('Rolle')}
                onCommit={(next) => patchWidget(el.id, { role: next }, true)}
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
              onCommit={(next) => patchWidget(el.id, { text: next }, true)}
            />
          </span>
          <span className="w-quote-author">
            —{' '}
            <EditableText
              value={el.author ?? ''}
              placeholder={tr('Autor')}
              onCommit={(next) => patchWidget(el.id, { author: next }, true)}
            />
          </span>
        </div>
      );
    case 'task':
      return (
        <div className="w-task" data-widget-hit>
          <button
            className={`w-check ${el.done ? 'on' : ''}`}
            style={{ borderColor: el.accent, background: el.done ? el.accent : 'transparent' }}
            onClick={() => patchWidget(el.id, { done: !el.done }, true)}
            aria-label={el.done ? 'Als offen markieren' : 'Als erledigt markieren'}
          >
            {el.done ? '✓' : ''}
          </button>
          <span className={`w-task-text ${el.done ? 'done' : ''}`}>
            <EditableText
              value={el.text}
              placeholder={tr('Aufgabe')}
              onCommit={(next) => patchWidget(el.id, { text: next }, true)}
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
          style={{ fontSize: Math.min(el.w, el.h) * 0.52, color: el.widget === 'symbol' ? el.color : undefined }}
        >
          {el.glyphShape && el.glyphShape !== 'none' && (
            <span
              className={`w-glyph-shape ${el.glyphShape}`}
              style={{
                background: el.fill,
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
      return <TimerView el={el} />;
    case 'interval':
      return <IntervalTimerView el={el} />;
    case 'stopwatch':
      return <StopwatchView el={el} />;
    case 'alarm':
      return <AlarmView el={el} />;
    case 'worldclock':
      return <WorldClockView el={el} />;
    case 'metronome':
      return <MetronomeView el={el} />;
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
        <audio className="w-audio" src={el.src} controls data-widget-hit />
      ) : (
        <MediaPlaceholder
          label={tr('Audio-Datei wählen oder aufnehmen')}
          kind="audio"
          onPick={(src, name) => onPatch?.({ src, title: name })}
        />
      );
    case 'video':
      return el.src ? (
        <video className="w-video" src={el.src} controls data-widget-hit />
      ) : (
        <MediaPlaceholder
          label={tr('Video-Datei wählen oder aufnehmen')}
          kind="video"
          onPick={(src, name) => onPatch?.({ src, title: name })}
        />
      );
    case 'pdf':
      return el.src ? (
        <embed className="w-pdf" src={el.src} type="application/pdf" data-widget-hit />
      ) : (
        <MediaPlaceholder label={tr('PDF im Inspector importieren')} />
      );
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
    default:
      return <MediaPlaceholder label={meta.label} />;
  }
}

export function WidgetView({
  el,
  offset,
  interactive = true,
  onPatch,
}: {
  el: WidgetElement;
  offset?: { x: number; y: number };
  interactive?: boolean;
  onPatch?: (patch: Partial<WidgetElement>) => void;
}) {
  const ox = offset?.x ?? 0;
  const oy = offset?.y ?? 0;
  /* Emoji and symbols are bare glyphs, not cards. */
  const plain = el.widget === 'emoji' || el.widget === 'symbol';
  return (
    <div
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
          el.lineStyle === 'dashed' ? 'dashed' : el.lineStyle === 'dotted' ? 'dotted' : undefined,
        borderColor:
          plain || el.lineStyle === undefined || el.lineStyle === 'solid'
            ? undefined
            : `color-mix(in srgb, ${el.color} 32%, transparent)`,
        background: plain ? 'transparent' : el.fill,
        color: el.color,
        fontSize: el.fontSize,
        ['--w-accent' as string]: el.accent,
        ['--w-fill' as string]: el.fill,
        ['--w-ink' as string]: el.color,
      }}
    >
      <WidgetBody el={el} onPatch={onPatch} />
    </div>
  );
}
