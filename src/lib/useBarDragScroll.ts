import { useEffect, useMemo, useRef } from 'react';

type Axis = 'x' | 'y';

/**
 * Mouse drag-to-scroll for floating toolbars. Touch and pen already pan an
 * overflow container natively; this gives the mouse the same gesture without
 * swallowing normal clicks on the bar's buttons.
 */
export function useBarDragScroll(axis: Axis) {
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
    moved: boolean;
    axis: Axis;
  } | null>(null);
  const cleanup = useRef<(() => void) | null>(null);
  const suppressClick = useRef(false);

  useEffect(
    () => () => {
      cleanup.current?.();
      cleanup.current = null;
    },
    [],
  );

  return useMemo(
    () => ({
      onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
        if (event.pointerType !== 'mouse' || event.button !== 0) return;
        const target = event.target as HTMLElement;
        if (target.closest('[data-no-drag-scroll]')) return;
        if (target.closest('input, select, textarea, [role="slider"]')) return;
        const node = event.currentTarget;
        /* Mobile CSS forces every action bar into one horizontal row. Follow
           the axis that can really scroll, not only the remembered dock. */
        const canScrollX = node.scrollWidth > node.clientWidth + 1;
        const canScrollY = node.scrollHeight > node.clientHeight + 1;
        const scrollAxis: Axis =
          canScrollX && !canScrollY ? 'x' : canScrollY && !canScrollX ? 'y' : axis;
        const current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          scrollLeft: node.scrollLeft,
          scrollTop: node.scrollTop,
          moved: false,
          axis: scrollAxis,
        };
        drag.current = current;
        cleanup.current?.();

        const finish = () => {
          if (drag.current !== current) return;
          drag.current = null;
          cleanup.current?.();
          cleanup.current = null;
          if (current.moved) {
            suppressClick.current = true;
            window.setTimeout(() => {
              suppressClick.current = false;
            }, 0);
          }
        };
        const onMove = (move: PointerEvent) => {
          if (drag.current !== current || move.pointerId !== current.pointerId) return;
          const dx = move.clientX - current.startX;
          const dy = move.clientY - current.startY;
          if (!current.moved && Math.hypot(dx, dy) < 4) return;
          current.moved = true;
          move.preventDefault();
          if (!node.hasPointerCapture(move.pointerId)) {
            try {
              node.setPointerCapture(move.pointerId);
            } catch {
              /* synthetic pointers have no capture target */
            }
          }
          if (current.axis === 'x') node.scrollLeft = current.scrollLeft - dx;
          else node.scrollTop = current.scrollTop - dy;
        };
        const onUp = (up: PointerEvent) => {
          if (up.pointerId !== current.pointerId) return;
          finish();
        };
        window.addEventListener('pointermove', onMove, { passive: false });
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
        cleanup.current = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
        };
      },
      onClickCapture: (event: React.MouseEvent<HTMLElement>) => {
        if (!suppressClick.current) return;
        event.preventDefault();
        event.stopPropagation();
      },
    }),
    [axis],
  );
}
