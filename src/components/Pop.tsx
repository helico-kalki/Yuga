import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function Pop({
  trigger,
  children,
  align = 'left',
  className = '',
  fixed = false,
}: {
  trigger: (open: boolean) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: 'left' | 'right';
  className?: string;
  /** Anchors to the viewport, so scroll containers cannot clip the popover. */
  fixed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ top: number; right: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    /* pointerdown also fires where a preventDefault()'d pointer would suppress
       the compatibility mousedown (selection rectangles, drags). */
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  /* Keep a fixed panel on screen: if it hangs below the viewport, slide it up
     by the overflow (measured, because panels differ in height). */
  useEffect(() => {
    if (!open || !fixed) return;
    const panel = panelRef.current;
    if (!panel) return;
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--ui');
    const parsed = Number.parseFloat(raw);
    const scale = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
    const overflow = panel.getBoundingClientRect().bottom - window.innerHeight + 12;
    if (overflow <= 0) return;
    setAnchor((current) =>
      current ? { ...current, top: Math.max(8, current.top - overflow / scale) } : current,
    );
  }, [open, fixed]);

  const toggle = () => {
    if (!open && fixed && ref.current) {
      const rect = ref.current.getBoundingClientRect();
      /* #root is scaled with zoom: var(--ui): viewport rects come back in that
         scaled space, while style offsets are laid out inside it. */
      const raw = getComputedStyle(document.documentElement).getPropertyValue('--ui');
      const parsed = Number.parseFloat(raw);
      const scale = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
      const viewportH = window.innerHeight / scale;
      /* Right edge follows the trigger; the panel grows to the left. */
      setAnchor({
        top: Math.min(rect.bottom / scale + 6, Math.max(8, viewportH - 320)),
        right: Math.max(8, (window.innerWidth - rect.right) / scale),
      });
    }
    setOpen((v) => !v);
  };

  const panel = open ? (
    <div
      ref={panelRef}
      className={`popover ${fixed ? 'fixed fb-pop-panel' : ''}`}
      style={fixed && anchor ? { top: anchor.top, right: anchor.right } : undefined}
    >
      {children(() => setOpen(false))}
    </div>
  ) : null;

  return (
    <div className={`fb-pop ${align === 'right' ? 'right' : ''} ${className}`} ref={ref}>
      <div onClick={toggle}>{trigger(open)}</div>
      {fixed && panel
        ? createPortal(panel, document.getElementById('root') ?? document.body)
        : panel}
    </div>
  );
}
