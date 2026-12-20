import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  LASER_CAPPED_LENGTH,
  collabColor,
  collabFileId,
  publishCaret,
  publishCursor,
  publishLeave,
  publishSelection,
  subscribeCollab,
  type CollabRect,
} from '../lib/collab';

type PeerCursor = { x: number; y: number; at: number };

/** Layout viewport size without scrollbars; fixed percentages use the same box. */
const viewportSize = () => ({
  w: Math.max(1, document.documentElement.clientWidth || window.innerWidth),
  h: Math.max(1, document.documentElement.clientHeight || window.innerHeight),
});
type LaserMode = 'infinite' | 'capped' | 'point';
type LaserStroke = { id: number; points: { x: number; y: number }[] };
type PeerLaser = {
  strokes: LaserStroke[];
  at: number;
  mode: LaserMode;
  fading: boolean;
};

const colorFor = collabColor;

/** Cap normalized points by their projected screen length. */
const capLaserPoints = (points: { x: number; y: number }[]) => {
  const { w: width, h: height } = viewportSize();
  let length = 0;
  for (let index = points.length - 1; index > 0; index -= 1) {
    length += Math.hypot(
      (points[index].x - points[index - 1].x) * width,
      (points[index].y - points[index - 1].y) * height,
    );
    if (length > LASER_CAPPED_LENGTH) return points.slice(index);
  }
  return points;
};

/** Same smoothed trail used by the local Canvas laser. */
const laserPath = (points: { x: number; y: number }[]) => {
  if (points.length < 2) return '';
  const [first] = points;
  let d = `M ${first.x * 1000} ${first.y * 1000}`;
  for (let index = 1; index < points.length - 1; index += 1) {
    const point = points[index];
    const next = points[index + 1];
    const midX = ((point.x + next.x) / 2) * 1000;
    const midY = ((point.y + next.y) / 2) * 1000;
    d += ` Q ${point.x * 1000} ${point.y * 1000} ${midX} ${midY}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x * 1000} ${last.y * 1000}`;
  return d;
};

/** Shows the pointer of other tabs editing the same file. */
export function CollabCursors() {
  const location = useLocation();
  const fileId = collabFileId(location.pathname);
  const [peers, setPeers] = useState<Record<string, PeerCursor>>({});
  const [selections, setSelections] = useState<Record<string, CollabRect[]>>({});
  const [carets, setCarets] = useState<Record<string, CollabRect>>({});
  const [lasers, setLasers] = useState<Record<string, PeerLaser>>({});

  useEffect(() => {
    setPeers({});
    setSelections({});
    setCarets({});
    setLasers({});
    if (!fileId) return;
    let lastSent = 0;
    const onMove = (event: PointerEvent) => {
      const now = performance.now();
      if (now - lastSent < 45) return;
      lastSent = now;
      /* The canvas publishes document coordinates itself so its cursor
         stays exact on every screen size. */
      if ((event.target as Element | null)?.closest?.('[data-collab-surface="canvas"]')) {
        return;
      }
      const { w, h } = viewportSize();
      publishCursor(fileId, event.clientX / w, event.clientY / h);
    };
    const leave = () => publishLeave(fileId);
    let selectionTimer = 0;
    const publishLocalSelection = () => {
      const selection = window.getSelection();
      const rects: CollabRect[] = [];
      let caret: CollabRect | null = null;
      const { w, h } = viewportSize();
      if (selection && selection.rangeCount > 0) {
        const range = selection.getRangeAt(0);
        if (!selection.isCollapsed) {
          for (const rect of Array.from(range.getClientRects())) {
            if (rect.width < 1 || rect.height < 1) continue;
            rects.push({
              x: rect.left / w,
              y: rect.top / h,
              w: rect.width / w,
              h: rect.height / h,
            });
          }
        } else {
          let rect = range.getClientRects()[0] ?? range.getBoundingClientRect();
          if (!rect.height && range.startContainer.nodeType === Node.TEXT_NODE) {
            const text = range.startContainer as Text;
            const at = Math.min(range.startOffset, Math.max(0, text.length - 1));
            const probe = document.createRange();
            probe.setStart(text, at);
            probe.setEnd(text, Math.min(text.length, at + 1));
            rect = probe.getBoundingClientRect();
          }
          if (rect.height > 0) {
            caret = {
              x: rect.left / w,
              y: rect.top / h,
              w: 0,
              h: rect.height / h,
            };
          }
        }
      }
      publishSelection(fileId, rects);
      publishCaret(fileId, caret);
    };
    const scheduleSelection = () => {
      window.clearTimeout(selectionTimer);
      selectionTimer = window.setTimeout(publishLocalSelection, 70);
    };
    const unsubscribe = subscribeCollab(fileId, (message) => {
      if (message.type === 'cursor') {
        if (message.space === 'canvas') {
          /* Drawn by the canvas editor in document coordinates. */
          setPeers((current) => {
            if (!(message.sender in current)) return current;
            const next = { ...current };
            delete next[message.sender];
            return next;
          });
        } else {
          setPeers((current) => ({
            ...current,
            [message.sender]: { x: message.x, y: message.y, at: Date.now() },
          }));
        }
      } else if (message.type === 'selection') {
        setSelections((current) => ({ ...current, [message.sender]: message.rects }));
      } else if (message.type === 'caret') {
        setCarets((current) => {
          const next = { ...current };
          if (message.rect) next[message.sender] = message.rect;
          else delete next[message.sender];
          return next;
        });
      } else if (message.type === 'laser') {
        const mode = message.mode ?? 'capped';
        const strokeId = message.strokeId ?? 0;
        setLasers((current) => {
          const previous = current[message.sender];
          const point = { x: message.x, y: message.y };
          let strokes: LaserStroke[];
          if (mode === 'point') {
            strokes = [{ id: strokeId, points: [point] }];
          } else {
            const existing = previous?.strokes ?? [];
            const index = existing.findIndex((stroke) => stroke.id === strokeId);
            if (index >= 0) {
              const next = [...existing[index].points, point];
              const points = mode === 'capped' ? capLaserPoints(next) : next;
              strokes = existing.map((stroke, at) =>
                at === index ? { ...stroke, points } : stroke,
              );
            } else {
              strokes = [...existing, { id: strokeId, points: [point] }];
            }
          }
          return {
            ...current,
            [message.sender]: {
              strokes,
              at: Date.now(),
              mode,
              fading: false,
            },
          };
        });
      } else if (message.type === 'laser-end') {
        setLasers((current) => {
          const laser = current[message.sender];
          if (!laser || laser.fading) return current;
          return {
            ...current,
            [message.sender]: { ...laser, fading: true },
          };
        });
      } else if (message.type === 'laser-clear') {
        setLasers((current) => {
          if (!(message.sender in current)) return current;
          const next = { ...current };
          delete next[message.sender];
          return next;
        });
      } else if (message.type === 'leave') {
        setPeers((current) => {
          if (!(message.sender in current)) return current;
          const next = { ...current };
          delete next[message.sender];
          return next;
        });
        setSelections((current) => {
          if (!(message.sender in current)) return current;
          const next = { ...current };
          delete next[message.sender];
          return next;
        });
        setCarets((current) => {
          if (!(message.sender in current)) return current;
          const next = { ...current };
          delete next[message.sender];
          return next;
        });
        setLasers((current) => {
          if (!(message.sender in current)) return current;
          const next = { ...current };
          delete next[message.sender];
          return next;
        });
      }
    });
    const prune = window.setInterval(() => {
      const now = Date.now();
      setPeers((current) => {
        let changed = false;
        const next = { ...current };
        for (const [id, cursor] of Object.entries(next)) {
          if (now - cursor.at > 6000) {
            delete next[id];
            changed = true;
          }
        }
        return changed ? next : current;
      });
      setLasers((current) => {
        let changed = false;
        const next = { ...current };
        for (const [id, laser] of Object.entries(next)) {
          if (now - laser.at > 2200) {
            delete next[id];
            changed = true;
          }
        }
        return changed ? next : current;
      });
    }, 2000);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', leave);
    document.addEventListener('selectionchange', scheduleSelection);
    window.addEventListener('scroll', scheduleSelection, true);
    window.addEventListener('resize', scheduleSelection);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', leave);
      document.removeEventListener('selectionchange', scheduleSelection);
      window.removeEventListener('scroll', scheduleSelection, true);
      window.removeEventListener('resize', scheduleSelection);
      window.clearTimeout(selectionTimer);
      window.clearInterval(prune);
      publishLeave(fileId);
      unsubscribe();
    };
  }, [fileId]);

  if (!fileId) return null;

  return (
    <>
      {Object.entries(lasers).map(([id, laser]) => {
        const tipStroke = laser.strokes[laser.strokes.length - 1];
        if (!tipStroke || tipStroke.points.length === 0) return null;
        return (
          <svg
            key={`laser-${id}`}
            className={`collab-laser ${laser.fading ? 'fading' : ''}`}
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            aria-hidden
          >
            {laser.mode !== 'point' &&
              laser.strokes.map((stroke) =>
                stroke.points.length > 1 ? (
                  <g key={stroke.id}>
                    <path
                      className="collab-laser-glow"
                      d={laserPath(stroke.points)}
                      style={{
                        stroke: colorFor(id),
                        filter: `drop-shadow(0 0 6px ${colorFor(id)})`,
                      }}
                    />
                    <path
                      className="collab-laser-core"
                      d={laserPath(stroke.points)}
                    />
                  </g>
                ) : null,
              )}
          </svg>
        );
      })}
      {Object.entries(lasers).map(([id, laser]) => {
        const lastStroke = laser.strokes[laser.strokes.length - 1];
        if (!lastStroke || lastStroke.points.length === 0) return null;
        const last = lastStroke.points[lastStroke.points.length - 1];
        const color = colorFor(id);
        return (
          <div
            key={`laser-dot-${id}`}
            className="collab-laser-dot"
            style={{
              left: `${last.x * 100}%`,
              top: `${last.y * 100}%`,
              borderColor: color,
              boxShadow: `0 0 6px ${color}`,
            }}
            aria-hidden
          />
        );
      })}
      {Object.entries(carets).map(([id, caret]) => (
        <div
          key={`caret-${id}`}
          className="collab-caret"
          style={{
            left: `${caret.x * 100}%`,
            top: `${caret.y * 100}%`,
            height: `${caret.h * 100}%`,
            background: colorFor(id),
          }}
          aria-hidden
        />
      ))}
      {Object.entries(selections).map(([id, rects]) =>
        rects.map((rect, index) => (
          <div
            key={`${id}-${index}`}
            className="collab-selection"
            style={{
              left: `${rect.x * 100}%`,
              top: `${rect.y * 100}%`,
              width: `${rect.w * 100}%`,
              height: `${rect.h * 100}%`,
              background: colorFor(id),
            }}
            aria-hidden
          />
        )),
      )}
      {Object.entries(peers).map(([id, cursor]) => {
        const color = colorFor(id);
        return (
          <div
            key={id}
            className="collab-cursor"
            style={{ left: `${cursor.x * 100}%`, top: `${cursor.y * 100}%`, color }}
            aria-hidden
          >
            <svg viewBox="0 0 24 24" width="18" height="18">
              <path
                d="M4 2.2 20.2 12l-7.4 1.9L9.5 21 4 2.2Z"
                fill="currentColor"
                stroke="rgba(0,0,0,0.55)"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            </svg>
            <span className="collab-cursor-label" style={{ background: color }}>
              Peer {id.slice(0, 4)}
            </span>
          </div>
        );
      })}
    </>
  );
}
