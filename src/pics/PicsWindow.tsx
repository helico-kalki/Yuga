import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Floating Pix dialog. Every dialog uses this wrapper so it can be dragged by
 * its header and floats above the editor without a blurred backdrop.
 */
const uiZoom = () => {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--ui');
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) && value > 0 ? value : 1;
};

export function PicsWindow({
  children,
  className,
  label,
  onClose,
  dismissOnOutside = true,
}: {
  children: ReactNode;
  className?: string;
  label: string;
  onClose: () => void;
  /** Clicking the empty area around the window closes it by default. */
  dismissOnOutside?: boolean;
}) {
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest('button, input, select, textarea, a')) return;
    if (!target.closest('.pics-modal-head')) return;
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const zoom = uiZoom();
    drag.current = { dx: event.clientX - box.left, dy: event.clientY - box.top };
    setPosition({ x: box.left / zoom, y: box.top / zoom });
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    const box = ref.current;
    if (!current || !box) return;
    const zoom = uiZoom();
    setPosition({
      x: Math.min(
        Math.max(8, (event.clientX - current.dx) / zoom),
        Math.max(8, window.innerWidth / zoom - box.offsetWidth - 8),
      ),
      y: Math.min(
        Math.max(8, (event.clientY - current.dy) / zoom),
        Math.max(8, window.innerHeight / zoom - 48),
      ),
    });
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div
      className="pics-modal-scrim pics-window-scrim"
      onMouseDown={dismissOnOutside ? onClose : undefined}
    >
      <div
        ref={ref}
        className={`pics-modal pics-window ${className ?? ''}`}
        role="dialog"
        aria-label={label}
        style={
          position
            ? { left: position.x, top: position.y, transform: 'none' }
            : undefined
        }
        onMouseDown={(event) => event.stopPropagation()}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {children}
      </div>
    </div>
  );
}
