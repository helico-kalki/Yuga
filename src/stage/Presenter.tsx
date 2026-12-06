import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-react';
import type { StageDeck } from './types';
import { SLIDE_H, SLIDE_W } from './types';
import { tr } from '../lib/i18n';
import { SlideView } from './SlideView';

export function Presenter({
  deck,
  start,
  title,
  onClose,
}: {
  deck: StageDeck;
  start: number;
  title: string;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(start);
  const [scale, setScale] = useState(0.5);
  const areaRef = useRef<HTMLDivElement>(null);

  const total = deck.slides.length;
  const slide = deck.slides[index];

  const go = useCallback(
    (delta: number) => setIndex((i) => Math.min(total - 1, Math.max(0, i + delta))),
    [total],
  );

  useEffect(() => {
    const measure = () => {
      const node = areaRef.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      setScale(Math.min((rect.width - 64) / SLIDE_W, (rect.height - 40) / SLIDE_H));
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (areaRef.current) observer.observe(areaRef.current);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) {
        e.preventDefault();
        go(1);
      } else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) {
        e.preventDefault();
        go(-1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setIndex(total - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, onClose, total]);

  return (
    <div className="stage-present">
      <div
        className="present-area"
        ref={areaRef}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          go(e.clientX - rect.left < rect.width / 2 ? -1 : 1);
        }}
      >
        <div
          className="present-frame"
          style={{ width: SLIDE_W * scale, height: SLIDE_H * scale }}
        >
          <SlideView slide={slide} theme={deck.theme} width={SLIDE_W * scale} />
        </div>
      </div>

      <div className="present-bar" onClick={(e) => e.stopPropagation()}>
        <span className="present-brand">{title || 'Stage'}</span>
        <div className="present-controls">
          <button onClick={() => go(-1)} disabled={index === 0} title={tr('Zurück')}>
            <ChevronLeft />
          </button>
          <span className="present-count">
            {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
          </span>
          <button onClick={() => go(1)} disabled={index === total - 1} title="Weiter">
            <ChevronRight />
          </button>
        </div>
        <div className="present-actions">
          <button
            onClick={() => {
              const el = document.documentElement;
              if (document.fullscreenElement) void document.exitFullscreen();
              else void el.requestFullscreen?.().catch(() => undefined);
            }}
            title="Vollbild"
          >
            <Maximize2 />
          </button>
          <button onClick={onClose} title={tr('Präsentation beenden (Esc)')}>
            <X />
          </button>
        </div>
      </div>

      <div className="present-progress">
        {deck.slides.map((s, i) => (
          <button
            key={s.id}
            className={i <= index ? 'on' : ''}
            onClick={() => setIndex(i)}
            aria-label={`Folie ${i + 1}`}
          />
        ))}
      </div>
    </div>
  );
}
