import { useEffect, useRef, useState } from 'react';
import { paletteById } from '../lib/palettes';
import {
  arrowHead,
  lineControls,
  linePath,
  shapePath,
  strokePath,
} from '../docs/geometry';
import type {
  CodeElement,
  DocElement,
  ImageElement,
  LineElement,
  NoteElement,
  ShapeElement,
  TableElement,
} from '../docs/types';
import { tr } from '../lib/i18n';
import { SLIDE_H, SLIDE_W, type StageSlide } from './types';

interface SlideViewProps {
  slide: StageSlide;
  theme: string;
  width: number;
  editingId?: string | null;
  interactive?: boolean;
  onElementPointerDown?: (event: React.PointerEvent, el: DocElement) => void;
  onNoteCommit?: (id: string, text: string, height: number) => void;
  onNoteStartEdit?: (id: string) => void;
  emptyHint?: boolean;
}

export function SlideView({
  slide,
  theme,
  width,
  editingId = null,
  interactive = false,
  onElementPointerDown,
  onNoteCommit,
  onNoteStartEdit,
  emptyHint = false,
}: SlideViewProps) {
  const p = paletteById(theme);
  const scale = width / SLIDE_W;
  const height = SLIDE_H * scale;
  const background = slide.background ?? p.background;
  const wrapProps = (el: DocElement) =>
    interactive
      ? {
          'data-el-id': el.id,
          onPointerDown: (event: React.PointerEvent) =>
            onElementPointerDown?.(event, el),
        }
      : {};

  return (
    <div
      className="slide-view"
      style={{ width, height, background, color: p.ink, overflow: 'hidden' }}
    >
      <div
        className="slide-scaled"
        style={{
          width: SLIDE_W,
          height: SLIDE_H,
          transform: `scale(${scale})`,
          transformOrigin: '0 0',
        }}
      >
        <svg
          className="slide-ink"
          width={SLIDE_W}
          height={SLIDE_H}
          viewBox={`0 0 ${SLIDE_W} ${SLIDE_H}`}
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'visible' }}
        >
          {slide.elements.map((el) => {
            if (el.type === 'stroke') {
              const pts = el.points.map(
                ([x, y]) => [x + el.x, y + el.y] as [number, number],
              );
              return (
                <path
                  key={el.id}
                  d={strokePath(pts)}
                  fill="none"
                  stroke={el.color}
                  strokeOpacity={el.alpha}
                  strokeWidth={el.size}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            }
            if (el.type === 'line') {
              const { x1, y1, x2, y2, cx, cy } = lineControls(el);
              const endAngle = Math.atan2(y2 - cy, x2 - cx);
              const startAngle = Math.atan2(cy - y1, cx - x1);
              return (
                <g key={el.id}>
                  <path
                    d={linePath(el)}
                    fill="none"
                    stroke={el.color}
                    strokeWidth={el.width}
                    strokeDasharray={el.dashed ? '7 6' : undefined}
                    strokeLinecap="round"
                  />
                  {el.endArrow && (
                    <path
                      d={arrowHead(x2, y2, endAngle, 8 + el.width * 1.4)}
                      fill={el.color}
                    />
                  )}
                  {el.startArrow && (
                    <path
                      d={arrowHead(x1, y1, startAngle, 8 + el.width * 1.4)}
                      fill={el.color}
                    />
                  )}
                </g>
              );
            }
            return null;
          })}
        </svg>

        {slide.elements.map((el) => {
          if (el.type === 'shape') return <ShapeView key={el.id} el={el} wrapProps={wrapProps(el)} />;
          if (el.type === 'note')
            return (
              <NoteBlock
                key={el.id}
                el={el}
                editing={editingId === el.id}
                interactive={interactive}
                onCommit={onNoteCommit}
                onStartEdit={onNoteStartEdit}
                wrapProps={wrapProps(el)}
              />
            );
          if (el.type === 'image') return <ImageView key={el.id} el={el} wrapProps={wrapProps(el)} />;
          if (el.type === 'table') return <TableView key={el.id} el={el} wrapProps={wrapProps(el)} />;
          if (el.type === 'code') return <CodeView key={el.id} el={el} wrapProps={wrapProps(el)} />;
          return null;
        })}

        {emptyHint && slide.elements.length === 0 && (
          <div className="slide-empty" style={{ color: p.muted }}>
            <span>Leere Folie</span>
            <span>{tr('Text, Form oder Linie wählen und klicken')}</span>
          </div>
        )}
      </div>
    </div>
  );
}

type WrapProps = {
  'data-el-id'?: string;
  onPointerDown?: (event: React.PointerEvent) => void;
};

function ShapeView({ el, wrapProps }: { el: ShapeElement; wrapProps: WrapProps }) {
  return (
    <div
      className="slide-el slide-shape"
      {...wrapProps}
      style={{ left: el.x, top: el.y, width: el.w, height: el.h }}
    >
      <svg width="100%" height="100%" viewBox={`0 0 ${el.w} ${el.h}`} style={{ overflow: 'visible' }}>
        <path
          d={shapePath(el.shape, el.w, el.h, el.radius, el.sides)}
          fill={el.fill === 'transparent' ? 'none' : el.fill}
          stroke={el.stroke === 'transparent' || el.stroke === 'none' ? 'none' : el.stroke}
          strokeWidth={el.strokeWidth}
          strokeDasharray={el.dashed ? '7 6' : undefined}
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

function ImageView({ el, wrapProps }: { el: ImageElement; wrapProps: WrapProps }) {
  return (
    <div
      className="slide-el slide-image"
      {...wrapProps}
      style={{
        left: el.x,
        top: el.y,
        width: el.w,
        height: el.h,
        borderRadius: el.radius,
        overflow: 'hidden',
      }}
    >
      <img src={el.src} alt="" draggable={false} />
    </div>
  );
}

function TableView({ el, wrapProps }: { el: TableElement; wrapProps: WrapProps }) {
  return (
    <div
      className="slide-el slide-table"
      {...wrapProps}
      style={{
        left: el.x,
        top: el.y,
        width: el.w,
        height: el.h,
        color: el.color,
        fontSize: el.fontSize,
        background: el.fill === 'transparent' ? 'transparent' : el.fill,
      }}
    >
      <table>
        <tbody>
          {el.rows.map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) =>
                el.header && ri === 0 ? (
                  <th key={ci} style={{ borderColor: `${el.stroke}55` }}>
                    {cell}
                  </th>
                ) : (
                  <td key={ci} style={{ borderColor: `${el.stroke}55` }}>
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CodeView({ el, wrapProps }: { el: CodeElement; wrapProps: WrapProps }) {
  return (
    <div
      className="slide-el slide-code"
      {...wrapProps}
      style={{
        left: el.x,
        top: el.y,
        width: el.w,
        height: el.h,
        background: el.fill,
        color: el.color,
        fontSize: el.fontSize,
      }}
    >
      {el.code}
    </div>
  );
}

function NoteBlock({
  el,
  editing,
  interactive,
  wrapProps,
  onCommit,
  onStartEdit,
}: {
  el: NoteElement;
  editing: boolean;
  interactive: boolean;
  wrapProps: WrapProps;
  onCommit?: (id: string, text: string, height: number) => void;
  onStartEdit?: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node || !editing) return;
    node.textContent = el.text;
    const focus = () => {
      const current = ref.current;
      if (!current) return;
      current.focus();
      const range = document.createRange();
      range.selectNodeContents(current);
      range.collapse(false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    };
    focus();
    const raf = requestAnimationFrame(focus);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  return (
    <div
      ref={ref}
      className={`slide-el slide-note ${editing ? 'editing' : ''}`}
      {...wrapProps}
      contentEditable={editing}
      suppressContentEditableWarning
      spellCheck={false}
      onPointerDown={(event) => {
        wrapProps.onPointerDown?.(event);
        if (interactive && !editing && event.detail === 2) onStartEdit?.(el.id);
      }}
      onDoubleClick={() => interactive && !editing && onStartEdit?.(el.id)}
      onBlur={(event) => {
        if (!editing) return;
        onCommit?.(
          el.id,
          event.currentTarget.innerText,
          event.currentTarget.scrollHeight + 4,
        );
      }}
      onKeyDown={(event) => {
        if (!editing) return;
        if (event.key === 'Escape' || (event.key === 'Enter' && (event.metaKey || event.ctrlKey))) {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
      style={{
        left: el.x,
        top: el.y,
        width: el.w,
        minHeight: el.h,
        height: editing ? 'auto' : el.h,
        padding: el.padding,
        borderRadius: el.radius,
        background: el.fill === 'transparent' ? 'transparent' : el.fill,
        color: el.color,
        fontFamily: `"${el.fontFamily}", Inter, sans-serif`,
        fontSize: el.fontSize,
        lineHeight: 1.22,
        fontWeight: el.bold ? 700 : 400,
        fontStyle: el.italic ? 'italic' : 'normal',
        textAlign: el.align,
        border: el.border ? `1px solid ${el.color}2e` : 'none',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        overflow: editing ? 'visible' : 'hidden',
        zIndex: editing ? 40 : undefined,
        cursor: interactive ? (editing ? 'text' : 'default') : 'default',
        userSelect: editing ? 'text' : undefined,
      }}
    >
      {editing ? null : el.text}
    </div>
  );
}

/** Slide that measures itself; used by thumbnails and library cards. */
export function ResponsiveSlide({
  slide,
  theme,
  editingId,
  interactive,
  onElementPointerDown,
  onNoteCommit,
  onNoteStartEdit,
  emptyHint,
}: Omit<SlideViewProps, 'width'>) {
  const holder = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const node = holder.current;
    if (!node) return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width ?? 0;
      setWidth(Math.round(next));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={holder} className="slide-responsive">
      {width > 0 && (
        <SlideView
          slide={slide}
          theme={theme}
          width={width}
          editingId={editingId}
          interactive={interactive}
          onElementPointerDown={onElementPointerDown}
          onNoteCommit={onNoteCommit}
          onNoteStartEdit={onNoteStartEdit}
          emptyHint={emptyHint}
        />
      )}
    </div>
  );
}
