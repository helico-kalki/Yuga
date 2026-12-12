import { useMemo, useRef } from 'react';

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
  } | null>(null);
  const suppressClick = useRef(false);

  return useMemo(
    () => ({
      onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
        if (event.pointerType !== 'mouse' || event.button !== 0) return;
        const target = event.target as HTMLElement;
        if (target.closest('[data-no-drag-scroll]')) return;
        if (target.closest('input, select, textarea, [role="slider"]')) return;
        drag.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          scrollLeft: event.currentTarget.scrollLeft,
          scrollTop: event.currentTarget.scrollTop,
          moved: false,
        };
      },
      onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
        const current = drag.current;
        if (!current || current.pointerId !== event.pointerId) return;
        const dx = event.clientX - current.startX;
        const dy = event.clientY - current.startY;
        if (!current.moved && Math.hypot(dx, dy) < 4) return;
        current.moved = true;
        event.preventDefault();
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch {
            /* synthetic pointers have no capture target */
          }
        }
        if (axis === 'x') event.currentTarget.scrollLeft = current.scrollLeft - dx;
        else event.currentTarget.scrollTop = current.scrollTop - dy;
      },
      onPointerUp: (event: React.PointerEvent<HTMLElement>) => {
        const current = drag.current;
        if (!current || current.pointerId !== event.pointerId) return;
        drag.current = null;
        if (current.moved) {
          suppressClick.current = true;
          window.setTimeout(() => {
            suppressClick.current = false;
          }, 0);
        }
      },
      onPointerCancel: (event: React.PointerEvent<HTMLElement>) => {
        if (drag.current?.pointerId === event.pointerId) drag.current = null;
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
