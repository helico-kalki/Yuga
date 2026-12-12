import { useEffect, useRef } from 'react';
import type { EditorView } from '@codemirror/view';

/** Reference font size of the preview text; the box scales it down to fit. */
const PRE_FONT = 12;
const PRE_LINE = PRE_FONT * 1.65;

/**
 * Side overview of the whole file: the text is drawn small, and a box shows
 * the part that the editor currently shows. Click or drag to move.
 */
export function Minimap({ view, content }: { view: EditorView | null; content: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLPreElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  /* The preview text follows the document without remounting the box. */
  useEffect(() => {
    const pre = textRef.current;
    if (pre) pre.textContent = content;
  }, [content]);

  useEffect(() => {
    if (!view) return;
    const box = boxRef.current;
    const pre = textRef.current;
    const frame = frameRef.current;
    if (!box || !pre || !frame) return;

    const scroller = view.scrollDOM;
    let top = 0;
    let drawn = 0;
    let scale = 0.12;

    const sync = () => {
      const boxH = box.clientHeight;
      const docH = Math.max(pre.scrollHeight, PRE_LINE);
      scale = Math.min(0.12, boxH / docH);
      drawn = docH * scale;
      top = Math.max(0, (boxH - drawn) / 2);
      pre.style.top = `${top}px`;
      pre.style.transform = `scale(${scale})`;
      const total = Math.max(scroller.scrollHeight, 1);
      const height = Math.max(8, (scroller.clientHeight / total) * drawn);
      const y = top + (scroller.scrollTop / total) * drawn;
      frame.style.height = `${height}px`;
      frame.style.top = `${Math.min(y, top + drawn - height)}px`;
    };

    const scrollTo = (clientY: number) => {
      const rect = box.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (clientY - rect.top - top) / Math.max(drawn, 1)));
      const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      scroller.scrollTop = Math.max(0, ratio * scroller.scrollHeight - scroller.clientHeight / 2);
      if (scroller.scrollTop > max) scroller.scrollTop = max;
    };

    let dragging = false;
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      event.preventDefault();
      dragging = true;
      box.setPointerCapture(event.pointerId);
      scrollTo(event.clientY);
    };
    const onMove = (event: PointerEvent) => {
      if (dragging) scrollTo(event.clientY);
    };
    const onUp = (event: PointerEvent) => {
      dragging = false;
      if (box.hasPointerCapture(event.pointerId)) box.releasePointerCapture(event.pointerId);
    };

    const observer = new ResizeObserver(sync);
    observer.observe(box);
    observer.observe(scroller);
    observer.observe(view.contentDOM);
    scroller.addEventListener('scroll', sync, { passive: true });
    box.addEventListener('pointerdown', onDown);
    box.addEventListener('pointermove', onMove);
    box.addEventListener('pointerup', onUp);
    box.addEventListener('pointercancel', onUp);
    sync();

    return () => {
      observer.disconnect();
      scroller.removeEventListener('scroll', sync);
      box.removeEventListener('pointerdown', onDown);
      box.removeEventListener('pointermove', onMove);
      box.removeEventListener('pointerup', onUp);
      box.removeEventListener('pointercancel', onUp);
    };
  }, [view, content]);

  return (
    <div className="code-minimap" ref={boxRef} aria-hidden="true">
      <pre ref={textRef} />
      <div className="code-minimap-view" ref={frameRef} />
    </div>
  );
}
