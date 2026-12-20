import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Action bars that sit fixed on the bottom edge on phones and tablets. */
const TUCKED_BAR_SELECTOR =
  '.format-bar, .tool-rail, .form-overlay-bar, .pics-tools, .map-actions, .files-selection-bar';

function isMobileLayout() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(max-width: 700px), (hover: none) and (pointer: coarse)').matches
  );
}

function uiScale() {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--ui');
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

interface PopAnchor {
  left: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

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
  const [anchor, setAnchor] = useState<PopAnchor | null>(null);
  const [anchored, setAnchored] = useState(fixed);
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

  /* Place a viewport-anchored panel above the trigger when it sits low on the
     screen (for example a tucked mobile bar), below it otherwise, and clamp
     both edges so no part of the menu can leave the viewport. Above panels
     anchor by their bottom edge, so late font loading cannot push them over
     the bar or below the screen. */
  useLayoutEffect(() => {
    if (!open || !anchored) return;
    const place = () => {
      const triggerEl = ref.current;
      const panel = panelRef.current;
      if (!triggerEl || !panel) return;
      const scale = uiScale();
      const vw = window.innerWidth / scale;
      const vh = (window.visualViewport?.height ?? window.innerHeight) / scale;
      const tr = triggerEl.getBoundingClientRect();
      const triggerLeft = tr.left / scale;
      const triggerRight = tr.right / scale;
      const triggerTop = tr.top / scale;
      const triggerBottom = tr.bottom / scale;
      const margin = 8;
      const gap = 6;

      const spaceAbove = Math.max(0, triggerTop - gap - margin);
      const spaceBelow = Math.max(0, vh - triggerBottom - gap - margin);
      const panelWidth = Math.min(panel.offsetWidth || 190, Math.max(120, vw - margin * 2));
      const panelHeight = panel.scrollHeight || Math.round(panel.getBoundingClientRect().height / scale);

      let above = spaceAbove >= spaceBelow;
      if (above && panelHeight > spaceAbove && panelHeight <= spaceBelow) above = false;
      if (!above && panelHeight > spaceBelow && panelHeight <= spaceAbove) above = true;

      const available = Math.max(80, above ? spaceAbove : spaceBelow);
      const maxHeight = Math.min(vh - margin * 2, available);
      let left = align === 'right' ? triggerRight - panelWidth : triggerLeft;
      left = Math.min(Math.max(margin, left), Math.max(margin, vw - panelWidth - margin));

      setAnchor((current) => {
        const next: PopAnchor = above
          ? { left, bottom: vh - triggerTop + gap, maxHeight }
          : { left, top: triggerBottom + gap, maxHeight };
        if (
          current &&
          Math.abs(current.left - next.left) < 0.5 &&
          Math.abs(current.maxHeight - next.maxHeight) < 0.5 &&
          current.top === next.top &&
          (current.bottom === undefined || next.bottom === undefined
            ? current.bottom === next.bottom
            : Math.abs(current.bottom - next.bottom) < 0.5)
        ) {
          return current;
        }
        return next;
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    window.visualViewport?.addEventListener('resize', place);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      window.visualViewport?.removeEventListener('resize', place);
    };
  }, [open, anchored, align]);

  const toggle = () => {
    if (!open) {
      const shouldAnchor =
        fixed || (isMobileLayout() && !!ref.current?.closest(TUCKED_BAR_SELECTOR));
      setAnchored(shouldAnchor);
      if (shouldAnchor && ref.current) {
        const rect = ref.current.getBoundingClientRect();
        const scale = uiScale();
        const vh = (window.visualViewport?.height ?? window.innerHeight) / scale;
        setAnchor({
          left: Math.max(8, align === 'right' ? rect.right / scale - 190 : rect.left / scale),
          top: Math.max(8, Math.min(rect.top / scale - 6, vh - 80)),
          maxHeight: Math.max(80, vh - 16),
        });
      }
    }
    setOpen((v) => !v);
  };

  const panel =
    open ? (
      <div
        ref={panelRef}
        className={`popover ${anchored ? 'fixed fb-pop-panel' : ''}`}
        style={
          anchored && anchor
            ? {
                left: anchor.left,
                top: anchor.top ?? 'auto',
                bottom: anchor.bottom ?? 'auto',
                right: 'auto',
                maxHeight: anchor.maxHeight,
              }
            : undefined
        }
      >
        {children(() => setOpen(false))}
      </div>
    ) : null;

  return (
    <div className={`fb-pop ${align === 'right' ? 'right' : ''} ${className}`} ref={ref}>
      <div onClick={toggle}>{trigger(open)}</div>
      {anchored && panel
        ? createPortal(panel, document.getElementById('root') ?? document.body)
        : panel}
    </div>
  );
}
