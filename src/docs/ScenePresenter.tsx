import { tr } from '../lib/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize, Minimize, X } from 'lucide-react';
import { dashArray, lineStyleOf } from '../lib/lineStyle';
import { paletteById } from '../lib/palettes';
import {
  connectionGeometry,
  elementBounds,
  lineArrowDirections,
  lineGeometry,
  lineRenderPath,
  shapePath,
  strokeOutline,
  strokePath,
  strokeWidths,
  vectorPointRadius,
} from './geometry';
import { LineHead } from './LineHead';
import { sceneElements, sceneSteps } from './scenes';
import { WidgetView } from './WidgetView';
import type { CanvasScene, Doc, DocElement } from './types';

const shift = (value: number, origin: number) => value - origin;

/** Clicks on widgets and links drive the element, not the presentation. */
const interactiveTarget = (target: EventTarget | null) =>
  target instanceof Element &&
  !!target.closest(
    '[data-widget-hit], button, input, select, textarea, a, [contenteditable="true"]',
  );

function NoteSceneView({ el, scene }: { el: Extract<DocElement, { type: 'note' }>; scene: CanvasScene }) {
  return (
    <div
      className="scene-note"
      style={{
        left: shift(el.x, scene.x),
        top: shift(el.y, scene.y),
        width: el.w,
        height: el.h,
        padding: el.padding,
        borderRadius: el.radius,
        background: el.fill === 'transparent' ? 'transparent' : el.fill,
        color: el.color,
        fontFamily: `"${el.fontFamily}", system-ui, sans-serif`,
        fontSize: el.fontSize,
        lineHeight: 1.32,
        fontWeight: el.bold ? 700 : 400,
        fontStyle: el.italic ? 'italic' : 'normal',
        textAlign: el.align,
        border: el.border ? `1px solid ${el.color}2e` : 'none',
        whiteSpace: 'pre-wrap',
      }}
    >
      {el.text}
    </div>
  );
}

function SceneElement({ el, scene }: { el: DocElement; scene: CanvasScene }) {
  if (el.type === 'note') return <NoteSceneView el={el} scene={scene} />;
  if (el.type === 'widget')
    return <WidgetView el={el} offset={{ x: scene.x, y: scene.y }} />;
  if (el.type === 'shape') {
    return (
      <div
        className="scene-el"
        style={{
          left: shift(el.x, scene.x),
          top: shift(el.y, scene.y),
          width: el.w,
          height: el.h,
        }}
      >
        <svg width="100%" height="100%" viewBox={`0 0 ${el.w} ${el.h}`}>
          <path
            d={shapePath(
              el.shape,
              el.w,
              el.h,
              el.radius,
              el.sides,
              el.starRatio,
              el.cornerRadii,
            )}
            fill={el.fill === 'transparent' ? 'none' : el.fill}
            stroke={el.stroke}
            strokeWidth={el.strokeWidth}
            strokeDasharray={dashArray(lineStyleOf(el), el.strokeWidth)}
            strokeLinejoin="round"
          />
        </svg>
      </div>
    );
  }
  if (el.type === 'image') {
    return (
      <div
        className={`scene-el ${el.underlay ? 'underlay' : ''}`}
        style={{
          left: shift(el.x, scene.x),
          top: shift(el.y, scene.y),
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
  if (el.type === 'table') {
    return (
      <div
        className="scene-table"
        style={{
          left: shift(el.x, scene.x),
          top: shift(el.y, scene.y),
          width: el.w,
          height: el.h,
          color: el.color,
          fontSize: el.fontSize,
          background: el.fill,
          borderRadius: el.radius ?? 8,
          overflow: 'hidden',
        }}
      >
        <table>
          <tbody>
            {el.rows.map((row, ri) => (
              <tr key={ri}>
                {row.map((cell, ci) => {
                  const Cell = el.header && ri === 0 ? 'th' : 'td';
                  return (
                    <Cell key={ci} style={{ borderColor: `${el.stroke}55` }}>
                      {cell}
                    </Cell>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (el.type === 'code') {
    return (
      <div
        className="scene-code"
        style={{
          left: shift(el.x, scene.x),
          top: shift(el.y, scene.y),
          width: el.w,
          height: el.h,
          background: el.fill,
          color: el.color,
          fontSize: el.fontSize,
          borderRadius: el.radius ?? 10,
          overflow: 'hidden',
        }}
      >
        <span>{el.language?.trim() || 'Code'}</span>
        <pre>{el.code}</pre>
      </div>
    );
  }
  return null;
}

export function ScenePresenter({
  doc,
  startScene,
  onClose,
}: {
  doc: Doc;
  startScene?: string | null;
  onClose: () => void;
}) {
  const scenes = (doc.scenes ?? []).filter((item) => !item.excluded);
  const initial = Math.max(
    0,
    scenes.findIndex((scene) => scene.id === startScene),
  );
  const [index, setIndex] = useState(initial);
  const [revealed, setRevealed] = useState(0);
  const [scale, setScale] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const p = paletteById(doc.palette);
  const scene = scenes[index];

  const steps = useMemo(
    () => (scene ? sceneSteps(doc, scene) : []),
    [doc, scene],
  );
  const elements = useMemo(
    () => (scene ? sceneElements(doc, scene) : []),
    [doc, scene],
  );
  const sequence = useMemo(() => steps.flat(), [steps]);
  const visible = useMemo(() => {
    if (!scene) return new Set<string>();
    const sequenced = new Set(sequence);
    const shown = new Set(elements.filter((el) => !sequenced.has(el.id)).map((el) => el.id));
    steps.slice(0, revealed).flat().forEach((id) => shown.add(id));
    return shown;
  }, [elements, scene, sequence, steps, revealed]);

  /* The presenter lives outside the zoomed app root, so these are real screen
     pixels: fit any scene aspect entirely inside the stage. */
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !scene) return;
    const fit = () => {
      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      setScale(Math.min(rect.width / scene.w, rect.height / scene.h));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(stage);
    window.addEventListener('resize', fit);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [scene]);

  const enterFullscreen = () => {
    try {
      void rootRef.current?.requestFullscreen?.()?.catch(() => {});
    } catch {
      /* fullscreen is not available here, the stage still works */
    }
  };

  /* Fullscreen belongs to the presentation and ends with it. */
  useEffect(() => {
    const root = rootRef.current;
    const onChange = () => setFullscreen(document.fullscreenElement === root);
    document.addEventListener('fullscreenchange', onChange);
    enterFullscreen();
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      if (document.fullscreenElement === root) void document.exitFullscreen().catch(() => {});
    };
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else enterFullscreen();
  };

  const next = () => {
    if (revealed < steps.length) {
      setRevealed((value) => value + 1);
      return;
    }
    if (index < scenes.length - 1) {
      setIndex(index + 1);
      setRevealed(0);
    }
  };

  const previous = () => {
    if (revealed > 0) {
      setRevealed((value) => value - 1);
      return;
    }
    if (index > 0) {
      setIndex(index - 1);
      setRevealed(sceneSteps(doc, scenes[index - 1]).length);
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      const target = event.target instanceof Element ? event.target : null;
      const typing = !!target?.closest('input, select, textarea, [contenteditable="true"]');
      if (typing) return;
      const control = !!target?.closest('button, a');
      if (control && (event.key === ' ' || event.key === 'Enter')) return;
      if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        toggleFullscreen();
      } else if (
        event.key === 'ArrowRight' ||
        event.key === 'ArrowDown' ||
        event.key === ' ' ||
        event.key === 'PageDown' ||
        event.key === 'Enter'
      ) {
        event.preventDefault();
        next();
      } else if (
        event.key === 'ArrowLeft' ||
        event.key === 'ArrowUp' ||
        event.key === 'PageUp'
      ) {
        event.preventDefault();
        previous();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!scene) return null;

  return createPortal(
    <div
      className="scene-present"
      ref={rootRef}
      onClick={(event) => {
        if (!interactiveTarget(event.target)) next();
      }}
    >
      <div className="scene-present-stage" ref={stageRef}>
        <div
          className="scene-present-frame"
          style={
            scale > 0
              ? { width: scene.w * scale, height: scene.h * scale }
              : { visibility: 'hidden' }
          }
        >
          <div
            key={scene.id}
            className={`scene-shell transition-${scene.transition}`}
            style={{
              width: scene.w,
              height: scene.h,
              background: scene.background,
              transform: `scale(${scale})`,
              ['--scene-scale' as string]: scale,
              ['--doc-bg' as string]: p.background,
              ['--doc-surface' as string]: p.surface,
              ['--doc-ink' as string]: p.ink,
              ['--doc-muted' as string]: p.muted,
              ['--doc-accent' as string]: p.accent,
            }}
          >
            <svg className="scene-ink" width={scene.w} height={scene.h}>
              {doc.connections.map((connection) => {
                if (!visible.has(connection.from) || !visible.has(connection.to)) return null;
                const a = doc.elements.find((el) => el.id === connection.from);
                const b = doc.elements.find((el) => el.id === connection.to);
                if (!a || !b) return null;
                const g = connectionGeometry(
                  elementBounds(a),
                  elementBounds(b),
                  connection.fromAnchor,
                  connection.toAnchor,
                );
                return (
                  <path
                    key={connection.id}
                    d={g.d}
                    transform={`translate(${-scene.x} ${-scene.y})`}
                    fill="none"
                    stroke={p.muted}
                    strokeOpacity="0.65"
                    strokeWidth="1.4"
                    strokeDasharray="5 5"
                  />
                );
              })}
              {elements.map((el) => {
                if (!visible.has(el.id)) return null;
                if (el.type === 'stroke') {
                  const pts = el.points.map(
                    ([x, y]) => [x + el.x - scene.x, y + el.y - scene.y] as [number, number],
                  );
                  const flatMarker = el.mode === 'marker' && el.tip === 'rect';
                  return lineStyleOf(el) === 'solid' && !flatMarker ? (
                    <path
                      key={el.id}
                      d={strokeOutline(pts, strokeWidths(el.size, pts.length, el.pressures))}
                      fill={el.color}
                      fillOpacity={el.alpha}
                    />
                  ) : (
                    <path
                      key={el.id}
                      d={strokePath(pts)}
                      fill="none"
                      stroke={el.color}
                      strokeOpacity={el.alpha}
                      strokeWidth={el.size}
                      strokeDasharray={dashArray(lineStyleOf(el), el.size)}
                      strokeLinecap={flatMarker ? 'square' : 'round'}
                      strokeLinejoin={flatMarker ? 'miter' : 'round'}
                    />
                  );
                }
                if (el.type === 'line') {
                  if (el.vectorPoint) {
                    return (
                      <circle
                        key={el.id}
                        cx={el.x - scene.x}
                        cy={el.y - scene.y}
                        r={vectorPointRadius(el)}
                        fill={el.color}
                      />
                    );
                  }
                  const g = lineGeometry(el);
                  const arrows = lineArrowDirections(el);
                  return (
                    <g key={el.id} transform={`translate(${-scene.x} ${-scene.y})`}>
                      <path
                        d={lineRenderPath(el)}
                        fill={
                          el.closed && el.fill && el.fill !== 'transparent' ? el.fill : 'none'
                        }
                        stroke={el.color}
                        strokeWidth={el.width}
                        strokeDasharray={dashArray(lineStyleOf(el), el.width)}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {el.endArrow && (
                        <LineHead
                          x={g.x2}
                          y={g.y2}
                          angle={arrows.end}
                          width={el.width}
                          kind={el.headKind}
                          color={el.color}
                        />
                      )}
                      {el.startArrow && (
                        <LineHead
                          x={g.x1}
                          y={g.y1}
                          angle={arrows.start}
                          width={el.width}
                          kind={el.headKind}
                          color={el.color}
                        />
                      )}
                    </g>
                  );
                }
                return null;
              })}
            </svg>
            {elements.map((el) => {
              if (!visible.has(el.id)) return null;
              if (el.type === 'stroke' || el.type === 'line') return null;
              return <SceneElement key={el.id} el={el} scene={scene} />;
            })}
          </div>
        </div>
      </div>

      <div className="scene-present-chrome" onClick={(event) => event.stopPropagation()}>
        <span className="scene-present-count">
          {String(index + 1).padStart(2, '0')}/{String(scenes.length).padStart(2, '0')}
          {steps.length > 0 && ` · ${revealed}/${steps.length}`}
        </span>
        <button
          className="scene-present-btn"
          title={fullscreen ? 'Vollbild verlassen (F)' : 'Vollbild (F)'}
          onClick={toggleFullscreen}
        >
          {fullscreen ? <Minimize size={13} /> : <Maximize size={13} />}
        </button>
        <button
          className="scene-present-btn"
          title={tr('Präsentation beenden (Esc)')}
          onClick={onClose}
        >
          <X size={14} />
        </button>
      </div>
    </div>,
    document.body,
  );
}
