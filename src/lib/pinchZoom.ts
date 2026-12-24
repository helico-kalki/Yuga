/**
 * Two-finger pinch zoom for touchscreens. Editors own their single-pointer
 * gestures; this helper watches touch pointers on one element and reports the
 * continuous scale factor around the midpoint of the two fingers.
 */

export interface PinchFrame {
  /** Scale factor of this move relative to the previous frame. */
  scale: number;
  /** Total scale since the pinch began. */
  total: number;
  clientX: number;
  clientY: number;
  /** Drag of the midpoint since the previous frame, in client pixels. */
  dx: number;
  dy: number;
}

export interface PinchOptions {
  /** A second finger landed; cancel any running single-pointer gesture. */
  onStart?: () => void;
  onZoom: (frame: PinchFrame) => void;
  onEnd?: () => void;
  /** Return true to ignore a touch that started on controls or menus. */
  ignore?: (target: EventTarget | null) => boolean;
}

interface TrackedPoint {
  x: number;
  y: number;
}

export function attachPinchZoom(element: Element, options: PinchOptions): () => void {
  const points = new Map<number, TrackedPoint>();
  let active = false;
  let prevDistance = 0;
  let prevMid: TrackedPoint = { x: 0, y: 0 };
  let total = 1;
  let enabled = true;

  const reset = () => {
    if (active) options.onEnd?.();
    active = false;
    prevDistance = 0;
    total = 1;
  };

  const twoPoints = (): [TrackedPoint, TrackedPoint] | null => {
    if (points.size < 2) return null;
    const iterator = points.values();
    const first = iterator.next().value as TrackedPoint;
    const second = iterator.next().value as TrackedPoint;
    return [first, second];
  };

  const onDown = (event: PointerEvent) => {
    if (event.pointerType !== 'touch') return;
    if (options.ignore?.(event.target)) return;
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (points.size === 2 && !active) {
      const pair = twoPoints();
      if (!pair) return;
      const [a, b] = pair;
      prevDistance = Math.hypot(b.x - a.x, b.y - a.y);
      prevMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      total = 1;
      active = true;
      enabled = true;
      options.onStart?.();
    }
  };

  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== 'touch') return;
    if (!points.has(event.pointerId)) return;
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (!active || !enabled) return;
    const pair = twoPoints();
    if (!pair) return;
    const [a, b] = pair;
    const distance = Math.hypot(b.x - a.x, b.y - a.y);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (distance < 4 || prevDistance < 4) {
      prevDistance = distance;
      prevMid = mid;
      return;
    }
    const scale = distance / prevDistance;
    if (!Number.isFinite(scale) || scale <= 0) {
      prevDistance = distance;
      prevMid = mid;
      return;
    }
    const dx = mid.x - prevMid.x;
    const dy = mid.y - prevMid.y;
    total *= scale;
    prevDistance = distance;
    prevMid = mid;
    event.preventDefault();
    options.onZoom({ scale, total, clientX: mid.x, clientY: mid.y, dx, dy });
  };

  const onUp = (event: PointerEvent) => {
    if (event.pointerType !== 'touch') return;
    if (!points.delete(event.pointerId)) return;
    if (points.size < 2) reset();
  };

  const downListener = onDown as EventListener;
  const moveListener = onMove as EventListener;
  const upListener = onUp as EventListener;

  element.addEventListener('pointerdown', downListener, { capture: true });
  window.addEventListener('pointermove', moveListener, { capture: true, passive: false });
  window.addEventListener('pointerup', upListener, { capture: true });
  window.addEventListener('pointercancel', upListener, { capture: true });

  return () => {
    element.removeEventListener('pointerdown', downListener, { capture: true });
    window.removeEventListener('pointermove', moveListener, { capture: true });
    window.removeEventListener('pointerup', upListener, { capture: true });
    window.removeEventListener('pointercancel', upListener, { capture: true });
    reset();
  };
}
