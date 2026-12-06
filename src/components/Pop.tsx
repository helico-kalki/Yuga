import { useEffect, useRef, useState, type ReactNode } from 'react';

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

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = () => {
    if (!open && fixed && ref.current) {
      const rect = ref.current.getBoundingClientRect();
      /* Right edge follows the trigger; the panel grows to the left. */
      setAnchor({
        top: Math.min(rect.bottom + 6, window.innerHeight - 320),
        right: Math.max(8, window.innerWidth - rect.right),
      });
    }
    setOpen((v) => !v);
  };

  return (
    <div className={`fb-pop ${align === 'right' ? 'right' : ''} ${className}`} ref={ref}>
      <div onClick={toggle}>{trigger(open)}</div>
      {open && (
        <div
          className={`popover ${fixed ? 'fixed' : ''}`}
          style={fixed && anchor ? { top: anchor.top, right: anchor.right } : undefined}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
