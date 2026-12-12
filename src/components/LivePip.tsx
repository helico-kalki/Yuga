import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { tr } from '../lib/i18n';
import {
  hideLiveWindow,
  isEntryVisible,
  liveEntries,
  liveWindowHidden,
  liveWindowPos,
  liveWindows,
  setLiveWindowPos,
  subscribeLive,
  type LiveWindow,
} from '../docs/liveWidgets';
import type { WidgetKind } from '../docs/types';

const two = (n: number) => String(n).padStart(2, '0');

const clock = (seconds: number) => {
  const total = Math.max(0, Math.round(seconds));
  return `${two(Math.floor(total / 60))}:${two(total % 60)}`;
};

const stopwatchText = (ms: number) => {
  const total = Math.max(0, ms);
  return `${two(Math.floor(total / 60000))}:${two(Math.floor((total % 60000) / 1000))}.${two(
    Math.floor((total % 1000) / 10),
  )}`;
};

const KIND_LABEL: Partial<Record<WidgetKind, string>> = {
  timer: 'Timer',
  stopwatch: 'Stoppuhr',
  interval: 'Intervall',
  metronome: 'Metronom',
  audio: 'Audio',
  video: 'Video',
  alarm: 'Wecker',
};

function clockParts(w: LiveWindow, now: number) {
  switch (w.kind) {
    case 'timer':
    case 'interval': {
      const left = w.endsAt ? Math.max(0, (w.endsAt - now) / 1000) : 0;
      const total = (w.totalMs ?? 0) / 1000;
      return {
        main: clock(left),
        extra: '',
        percent: total > 0 ? Math.min(100, 100 - (left / total) * 100) : 0,
      };
    }
    case 'stopwatch':
      return {
        main: stopwatchText(w.startedAt ? now - w.startedAt : 0),
        extra: '',
        percent: 0,
      };
    case 'audio':
    case 'video': {
      const time = w.startedAt ? Math.max(0, (now - w.startedAt) / 1000) : 0;
      const total = w.duration ?? 0;
      return {
        main: clock(time),
        extra: total ? ` / ${clock(total)}` : '',
        percent: total ? Math.min(100, (time / total) * 100) : 0,
      };
    }
    case 'alarm':
      return { main: w.text ?? '--:--', extra: '', percent: 0 };
    case 'metronome':
      return { main: String(w.bpm ?? 0), extra: ' bpm', percent: 0 };
    default:
      return { main: w.text ?? '', extra: '', percent: 0 };
  }
}

/**
 * The picture of a running video. The card keeps its own copy of the medium
 * and follows the clock, so the play head stays in step with the widget.
 */
function VideoPreview({ win, now }: { win: LiveWindow; now: number }) {
  const ref = useRef<HTMLVideoElement>(null);

  /* A muted medium may start on its own; the card needs no click. */
  useEffect(() => {
    void ref.current?.play().catch(() => undefined);
  }, [win.src]);

  useEffect(() => {
    const node = ref.current;
    if (!node || !win.src) return;
    const target = win.startedAt ? Math.max(0, (now - win.startedAt) / 1000) : 0;
    if (!Number.isFinite(node.currentTime)) return;
    if (Math.abs(node.currentTime - target) > 0.8) {
      try {
        node.currentTime = Math.min(target, node.duration || target);
      } catch {
        /* a medium that is not ready yet keeps its old spot */
      }
    }
  }, [now, win.src, win.startedAt]);

  if (!win.src) return null;
  return (
    <video
      ref={ref}
      className="lw-video"
      src={win.src}
      muted
      playsInline
      preload="auto"
      aria-hidden="true"
    />
  );
}

/** Which dot of the bar is on, taken from the time since the start. */
function beatAt(w: LiveWindow, now: number) {
  const beats = Math.max(1, w.beats ?? 4);
  if (!w.startedAt || !w.bpm) return w.beat ?? 0;
  const step = 60000 / Math.max(20, Math.min(300, w.bpm));
  return ((Math.floor((now - w.startedAt) / step) % beats) + beats) % beats + 1;
}

function RunningWindow({
  win,
  now,
  index,
  onOpen,
}: {
  win: LiveWindow;
  now: number;
  index: number;
  onOpen: (win: LiveWindow) => void;
}) {
  const [pos, setPos] = useState(() => {
    const saved = liveWindowPos(win.id);
    if (!saved) return null;
    /* A smaller frame must still show the whole card. */
    return {
      x: Math.min(Math.max(4, saved.x), Math.max(4, window.innerWidth - 200)),
      y: Math.min(Math.max(4, saved.y), Math.max(4, window.innerHeight - 120)),
    };
  });
  const posRef = useRef(pos);
  posRef.current = pos;
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  /* Freeze the first spot, so a card keeps its place when other cards come
     and go. A window that only ever moves on its own is hard to click. */
  useEffect(() => {
    if (posRef.current) return;
    const card = cardRef.current;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const spot = {
      x: Math.min(Math.max(4, Math.round(rect.left)), Math.max(4, window.innerWidth - 200)),
      y: Math.min(Math.max(4, Math.round(rect.top)), Math.max(4, window.innerHeight - 120)),
    };
    setLiveWindowPos(win.id, spot);
    setPos(spot);
  }, [win.id]);
  const parts = clockParts(win, now);
  const ringing = win.status === 'ringing';
  const label = KIND_LABEL[win.kind] ?? win.kind;

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    /* The name and the hide button must stay clickable: a captured pointer
       would send the click to the head instead of the button. */
    if ((event.target as HTMLElement).closest('button')) return;
    const card = event.currentTarget.parentElement;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    drag.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top };
    setPos({ x: rect.left, y: rect.top });
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* a stale pointer cannot be captured */
    }
  };

  const moveDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const grab = drag.current;
    const card = event.currentTarget.parentElement;
    if (!grab || !card) return;
    const x = Math.min(
      Math.max(4, event.clientX - grab.dx),
      Math.max(4, window.innerWidth - card.offsetWidth - 4),
    );
    const y = Math.min(
      Math.max(4, event.clientY - grab.dy),
      Math.max(4, window.innerHeight - card.offsetHeight - 4),
    );
    setPos({ x, y });
  };

  const endDrag = () => {
    if (drag.current && posRef.current) setLiveWindowPos(win.id, posRef.current);
    drag.current = null;
  };

  return (
    <div
      ref={cardRef}
      className={`lw ${ringing ? 'is-ringing' : ''}`}
      data-kind={win.kind}
      style={{
        ...(pos ? { left: pos.x, top: pos.y } : { right: 16, bottom: 16 + index * 112 }),
        ['--lw-accent' as string]: win.accent,
      }}
    >
      <div
        className="lw-head"
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        title={tr('Ziehen')}
      >
        <span className="lw-tag">{tr(label)}</span>
        <button
          type="button"
          className="lw-name"
          onClick={() => onOpen(win)}
          title={tr('Zum Widget')}
        >
          {win.label}
        </button>
        <button
          type="button"
          className="lw-hide"
          onClick={() => hideLiveWindow(win.id)}
          title={tr('Ausblenden')}
          aria-label={tr('Ausblenden')}
        >
          ×
        </button>
      </div>

      <div className="lw-body">
        {win.kind === 'metronome' ? (
          <span className="lw-beats">
            {Array.from({ length: Math.max(1, win.beats ?? 4) }, (_, i) => (
              <span key={i} className={beatAt(win, now) === i + 1 ? 'on' : ''} />
            ))}
          </span>
        ) : null}
        {win.kind === 'video' ? <VideoPreview win={win} now={now} /> : null}
        <span className={`lw-clock mono ${win.kind === 'stopwatch' ? 'is-small' : ''}`}>
          {parts.main}
          {parts.extra ? <span className="lw-extra mono">{parts.extra}</span> : null}
        </span>
        {win.sub ? (
          <span className="lw-sub truncate">{win.sub}</span>
        ) : win.meter ? (
          <span className="lw-sub mono">{win.meter}</span>
        ) : null}
      </div>

      <span className="lw-track" aria-hidden="true">
        <span
          style={{
            width: `${win.kind === 'metronome' ? 100 : parts.percent}%`,
            background: win.accent,
          }}
        />
      </span>
    </div>
  );
}

/**
 * One small floating window per running widget.
 *
 * The window is not the widget itself, only a small view of its time. It
 * stays on screen when the widget is out of sight and on every other page,
 * because the windows live in a shared store and read the clock from it.
 */
export function LivePip() {
  const [, force] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const navigate = useNavigate();

  useEffect(() => {
    const bump = () => {
      setNow(Date.now());
      force((value) => value + 1);
    };
    const unsubscribe = subscribeLive(bump);
    const timer = window.setInterval(bump, 400);
    window.addEventListener('scroll', bump, true);
    window.addEventListener('resize', bump);
    document.addEventListener('visibilitychange', bump);
    return () => {
      unsubscribe();
      window.clearInterval(timer);
      window.removeEventListener('scroll', bump, true);
      window.removeEventListener('resize', bump);
      document.removeEventListener('visibilitychange', bump);
    };
  }, []);

  const visibleHere = new Set(
    liveEntries()
      .filter((entry) => isEntryVisible(entry))
      .map((entry) => entry.id),
  );

  const shown = liveWindows().filter((win) => {
    if (liveWindowHidden(win.id)) return false;
    /* An alarm rings on screen, whatever the widget does. */
    if (win.status === 'ringing') return true;
    if (document.hidden) return true;
    return !visibleHere.has(win.id);
  });

  if (!shown.length) return null;

  const open = (win: LiveWindow) => {
    if (!win.path) return;
    /* Inside a desk tab the desk owns the tabs: ask it for the tab that holds
       the widget instead of replacing the page the user is on. */
    if (window.self !== window.top) {
      try {
        window.parent.postMessage(
          { type: 'yuga:open-tab', path: `${win.path}?el=${encodeURIComponent(win.id)}` },
          window.location.origin,
        );
        return;
      } catch {
        /* a host that blocks messages still gets the local jump below */
      }
    }
    if (window.location.pathname === win.path) {
      window.dispatchEvent(new CustomEvent('yuga:focus-widget', { detail: { id: win.id } }));
      return;
    }
    navigate(`${win.path}?el=${encodeURIComponent(win.id)}`);
  };

  return (
    <div className="lw-layer">
      {shown.map((win, index) => (
        <RunningWindow key={win.id} win={win} now={now} index={index} onOpen={open} />
      ))}
    </div>
  );
}
