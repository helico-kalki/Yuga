import { tr } from '../lib/i18n';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Maximize, Minimize, X } from 'lucide-react';
import { fontStack } from '../lib/fonts';
import { dashArray, lineStyleOf } from '../lib/lineStyle';
import { paletteById, withAlpha } from '../lib/palettes';
import {
  connectionGeometry,
  elementBounds,
  lineArrowDirections,
  lineGeometry,
  lineRenderPath,
  shapeDetailPath,
  shapeFlipTransform,
  shapePath,
  shapeShadePaths,
  strokeOutline,
  strokePath,
  strokeWidths,
  vectorPointRadius,
} from './geometry';
import { LineHead } from './LineHead';
import { SHAPE_LABEL_SIZE, fitShapeLabelSize, shapeTextBox } from './shapeText';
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
        background: el.fill === 'transparent' ? 'transparent' : withAlpha(el.fill, el.fillAlpha),
        color: withAlpha(el.color, el.colorAlpha),
        fontFamily: fontStack(el.fontFamily),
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
    const box = shapeTextBox(el.shape, el.w, el.h, el.sides, el.starRatio, el.gearRatio);
    const labelSize = fitShapeLabelSize(
      el.text ?? '',
      box.width - 8,
      box.height - 4,
      el.fontSize ?? SHAPE_LABEL_SIZE,
    );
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
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
            transformOrigin: 'center',
          }}
        >
        <svg width="100%" height="100%" viewBox={`0 0 ${el.w} ${el.h}`}>
          <g transform={shapeFlipTransform(el.flipX, el.flipY, el.w, el.h)}>
          <path
            d={shapePath(
              el.shape,
              el.w,
              el.h,
              el.radius,
              el.sides,
              el.starRatio,
              el.cornerRadii,
              el.arrowRatio,
              el.moonPhase,
              el.flagAmplitude,
              el.speechTail,
              el.thoughtBubbles,
              el.gearRatio,
            )}
            fill={el.fill === 'transparent' ? 'none' : withAlpha(el.fill, el.fillAlpha)}
            stroke={el.stroke === 'transparent' ? 'none' : withAlpha(el.stroke, el.strokeAlpha)}
            strokeWidth={el.strokeWidth}
            strokeDasharray={dashArray(lineStyleOf(el), el.strokeWidth)}
            strokeLinejoin="round"
          />
          {el.fill !== 'transparent' &&
            shapeShadePaths(el.shape, el.w, el.h, el.sides).map((shade, index) => (
              <path key={`shade-${index}`} d={shade.d} fill={shade.fill} stroke="none" />
            ))}
          {shapeDetailPath(el.shape, el.w, el.h, el.sides) && (
            <path
              d={shapeDetailPath(el.shape, el.w, el.h, el.sides) ?? undefined}
              fill="none"
              stroke={el.stroke === 'transparent' ? 'none' : withAlpha(el.stroke, el.strokeAlpha)}
              strokeWidth={el.strokeWidth}
              strokeDasharray={dashArray(lineStyleOf(el), el.strokeWidth)}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
          </g>
        </svg>
        {el.text ? (
          <div
            className="scene-shape-label"
            style={{
              left: box.x,
              top: box.y,
              width: box.width,
              height: box.height,
              color:
                el.color ??
                (el.stroke && el.stroke !== 'transparent' ? el.stroke : '#1B1712'),
              fontFamily: fontStack(el.fontFamily ?? 'Geist'),
              fontSize: labelSize,
            }}
          >
            {el.text}
          </div>
        ) : null}
        </div>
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

function SceneShellContent({
  doc,
  scene,
  visible,
  p,
}: {
  doc: Doc;
  scene: CanvasScene;
  visible: Set<string>;
  p: ReturnType<typeof paletteById>;
}) {
  const elements = sceneElements(doc, scene);
  return (
    <>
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
                        fillOpacity={el.colorAlpha ?? 1}
                      />
                    );
                  }
                  const g = lineGeometry(el);
                  const arrows = lineArrowDirections(el);
                  return (
                    <g
                      key={el.id}
                      transform={`translate(${-scene.x} ${-scene.y})`}
                      opacity={el.colorAlpha ?? 1}
                      style={{
                        filter:
                          el.shadowColor &&
                          el.shadowColor !== 'transparent' &&
                          (el.shadowRadius ?? 0) > 0
                            ? `drop-shadow(0 0 ${el.shadowRadius}px ${withAlpha(el.shadowColor, el.shadowAlpha ?? 1)})`
                            : undefined,
                      }}
                    >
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
              const anim = el.anim ?? 'none';
              return (
                <div
                  key={el.id}
                  className={`scene-anim anim-${anim}`}
                  style={
                    anim === 'none'
                      ? undefined
                      : { animationDuration: `${el.animDuration ?? 450}ms` }
                  }
                >
                  <SceneElement el={el} scene={scene} />
                </div>
              );
            })}
    </>
  );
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
  /* Forward and backward travel play the transition in the matching direction. */
  const [direction, setDirection] = useState<1 | -1>(1);
  const [revealed, setRevealed] = useState(0);
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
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
      setStageSize({ w: rect.width, h: rect.height });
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
      setDirection(1);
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
      setDirection(-1);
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

  /*
   * The scenes sit in one canvas world. The camera view of a scene maps its
   * centre to the stage centre, so the Travel transition can pan from the
   * previous scene to this one over the canvas.
   */
  const centreX = stageSize.w / 2;
  const centreY = stageSize.h / 2;
  const viewOf = (target: CanvasScene) => {
    const k = Math.min(stageSize.w / target.w, stageSize.h / target.h) || 0;
    return {
      k,
      x: centreX - (target.x + target.w / 2) * k,
      y: centreY - (target.y + target.h / 2) * k,
      transform: `translate(${centreX - (target.x + target.w / 2) * k}px, ${
        centreY - (target.y + target.h / 2) * k
      }px) scale(${k})`,
    };
  };
  const targetView = viewOf(scene);
  /*
   * Going back reverses the transition: the scene we leave owns the move and
   * the camera travels from it to the scene we enter.
   */
  const leaving = direction < 0 ? scenes[index + 1] : index > 0 ? scenes[index - 1] : null;
  const transition = direction < 0 ? (leaving?.transition ?? scene.transition) : scene.transition;
  const travel = transition === 'move' && !!leaving;
  const other = travel ? leaving : null;
  const otherVisible = useMemo(
    () => new Set(other ? sceneElements(doc, other).map((el) => el.id) : []),
    [doc, other],
  );
  const worldClass = travel ? 'transition-move' : transition === 'fade' ? 'transition-fade' : '';
  /* Canvas elements between the two scenes stay visible during the travel. */
  const between = useMemo(() => {
    if (!travel || !leaving) return null;
    const x = Math.min(leaving.x, scene.x);
    const y = Math.min(leaving.y, scene.y);
    return {
      x,
      y,
      w: Math.max(leaving.x + leaving.w, scene.x + scene.w) - x,
      h: Math.max(leaving.y + leaving.h, scene.y + scene.h) - y,
    };
  }, [travel, leaving, scene]);
  const betweenScene = useMemo<CanvasScene | null>(
    () =>
      between
        ? {
            id: 'between',
            x: between.x,
            y: between.y,
            w: between.w,
            h: between.h,
            background: 'transparent',
            transition: 'jump',
            sequence: [],
          }
        : null,
    [between],
  );
  const betweenVisible = useMemo(
    () => new Set(betweenScene ? sceneElements(doc, betweenScene).map((el) => el.id) : []),
    [doc, betweenScene],
  );
  let worldStyle: CSSProperties = { transform: targetView.transform };
  if (travel && leaving) {
    /* Pure travel: the camera keeps its zoom and only slides to the other scene. */
    const fromView = viewOf(leaving);
    worldStyle = {
      ['--move-from' as string]: fromView.transform,
      ['--move-to' as string]: targetView.transform,
    };
  }
  const shellBox = (target: CanvasScene) => ({
    left: target.x,
    top: target.y,
    width: target.w,
    height: target.h,
    background: target.background,
    ['--doc-bg' as string]: p.background,
    ['--doc-surface' as string]: p.surface,
    ['--doc-ink' as string]: p.ink,
    ['--doc-muted' as string]: p.muted,
    ['--doc-accent' as string]: p.accent,
  });

  return createPortal(
    <div
      className="scene-present"
      ref={rootRef}
      onClick={(event) => {
        if (!interactiveTarget(event.target)) next();
      }}
    >
      <div className="scene-present-stage" ref={stageRef}>
        {stageSize.w > 0 && (
          <div key={scene.id} className={`scene-world ${worldClass}`} style={worldStyle}>
            {betweenScene && (
              <div
                className="scene-world-canvas"
                style={{
                  left: betweenScene.x,
                  top: betweenScene.y,
                  width: betweenScene.w,
                  height: betweenScene.h,
                }}
              >
                <SceneShellContent
                  doc={doc}
                  scene={betweenScene}
                  visible={betweenVisible}
                  p={p}
                />
              </div>
            )}
            {other && direction > 0 && (
              <div className="scene-shell is-past" style={shellBox(other)}>
                <SceneShellContent doc={doc} scene={other} visible={otherVisible} p={p} />
              </div>
            )}
            <div className="scene-shell" style={shellBox(scene)}>
              <SceneShellContent doc={doc} scene={scene} visible={visible} p={p} />
            </div>
            {other && direction < 0 && (
              <div className="scene-shell is-past" style={shellBox(other)}>
                <SceneShellContent doc={doc} scene={other} visible={otherVisible} p={p} />
              </div>
            )}
          </div>
        )}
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
