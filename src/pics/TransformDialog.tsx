import { useEffect, useMemo, useRef, useState } from 'react';
import { Grid2x2, Maximize2, RotateCcw, X } from 'lucide-react';
import { tr } from '../lib/i18n';
import { PicsWindow } from './PicsWindow';
import type { Point } from './ops';
import {
  perspectivePoints,
  transformCanvas,
  warpPoints,
  type TransformKind,
} from './transform';

type Drag =
  | { kind: 'point'; index: number }
  | {
      kind: 'edge';
      indices: [number, number];
      startMid: Point;
      startPoints: [Point, Point];
    }
  | null;

const clampPoint = (x: number, y: number): Point => ({
  x: Math.max(-0.5, Math.min(1.5, x)),
  y: Math.max(-0.5, Math.min(1.5, y)),
});

const bilerp = (a: Point, b: Point, c: Point, d: Point, u: number, v: number): Point => ({
  x:
    (1 - u) * (1 - v) * a.x +
    u * (1 - v) * b.x +
    u * v * d.x +
    (1 - u) * v * c.x,
  y:
    (1 - u) * (1 - v) * a.y +
    u * (1 - v) * b.y +
    u * v * d.y +
    (1 - u) * v * c.y,
});

export function TransformDialog({
  kind,
  source,
  label,
  onApply,
  onCancel,
}: {
  kind: TransformKind;
  source: HTMLCanvasElement;
  label: string;
  onApply: (result: HTMLCanvasElement) => void;
  onCancel: () => void;
}) {
  const [points, setPoints] = useState<Point[]>(() =>
    kind === 'perspective' ? perspectivePoints() : warpPoints(4),
  );
  const svgRef = useRef<SVGSVGElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<Drag>(null);

  const dims = useMemo(() => {
    const maxW = 360;
    const maxH = 300;
    const scale = Math.min(maxW / source.width, maxH / source.height);
    return {
      width: Math.max(1, Math.round(source.width * scale)),
      height: Math.max(1, Math.round(source.height * scale)),
    };
  }, [source.width, source.height]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const result = transformCanvas(source, kind, points, dims.width, dims.height);
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, dims.width, dims.height);
    ctx.drawImage(result, 0, 0);
  }, [source, kind, points, dims]);

  const pointer = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current!.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / rect.width,
      y: (event.clientY - rect.top) / rect.height,
    };
  };

  const startPointDrag = (
    event: React.PointerEvent<SVGElement>,
    index: number,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    dragRef.current = { kind: 'point', index };
    svgRef.current?.setPointerCapture(event.pointerId);
  };

  const startEdgeDrag = (
    event: React.PointerEvent<SVGElement>,
    indices: [number, number],
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const a = points[indices[0]];
    const b = points[indices[1]];
    dragRef.current = {
      kind: 'edge',
      indices,
      startMid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      startPoints: [a, b],
    };
    svgRef.current?.setPointerCapture(event.pointerId);
  };

  const moveDrag = (event: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const next = pointer(event);
    if (drag.kind === 'point') {
      const point = clampPoint(next.x, next.y);
      setPoints((current) =>
        current.map((item, index) => (index === drag.index ? point : item)),
      );
      return;
    }
    const dx = next.x - drag.startMid.x;
    const dy = next.y - drag.startMid.y;
    const moved: [Point, Point] = [
      clampPoint(drag.startPoints[0].x + dx, drag.startPoints[0].y + dy),
      clampPoint(drag.startPoints[1].x + dx, drag.startPoints[1].y + dy),
    ];
    setPoints((current) =>
      current.map((item, index) =>
        index === drag.indices[0]
          ? moved[0]
          : index === drag.indices[1]
            ? moved[1]
            : item,
      ),
    );
  };

  const endDrag = (event: React.PointerEvent<SVGSVGElement>) => {
    dragRef.current = null;
    if (svgRef.current?.hasPointerCapture(event.pointerId)) {
      svgRef.current.releasePointerCapture(event.pointerId);
    }
  };

  const position = (point: Point) => ({
    x: point.x * dims.width,
    y: point.y * dims.height,
  });

  const edges: [number, number][] =
    kind === 'perspective'
      ? [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 0],
        ]
      : [];

  const perspectiveGrid = useMemo(() => {
    if (kind !== 'perspective') return [];
    const [a, b, c, d] = points;
    const lines: { from: Point; to: Point }[] = [];
    for (const step of [0.25, 0.5, 0.75]) {
      lines.push({
        from: bilerp(a, b, c, d, step, 0),
        to: bilerp(a, b, c, d, step, 1),
      });
      lines.push({
        from: bilerp(a, b, c, d, 0, step),
        to: bilerp(a, b, c, d, 1, step),
      });
    }
    return lines;
  }, [kind, points]);

  const warpLines = useMemo(() => {
    if (kind !== 'warp') return [];
    const steps = Math.max(2, Math.round(Math.sqrt(points.length)));
    const lines: { from: Point; to: Point }[] = [];
    for (let row = 0; row < steps; row += 1) {
      for (let column = 0; column < steps - 1; column += 1) {
        lines.push({
          from: points[row * steps + column],
          to: points[row * steps + column + 1],
        });
      }
    }
    for (let column = 0; column < steps; column += 1) {
      for (let row = 0; row < steps - 1; row += 1) {
        lines.push({
          from: points[row * steps + column],
          to: points[(row + 1) * steps + column],
        });
      }
    }
    return lines;
  }, [kind, points]);

  const reset = () => {
    setPoints(kind === 'perspective' ? perspectivePoints() : warpPoints(4));
  };

  return (
    <PicsWindow
      className="pics-transform-modal"
      label={tr(label)}
      onClose={onCancel}
      dismissOnOutside={false}
    >
        <div className="pics-modal-head">
          <span className="pics-curves-title">
            {kind === 'perspective' ? <Maximize2 size={16} /> : <Grid2x2 size={16} />}
            {tr(label)}
          </span>
          <button className="pics-top" onClick={onCancel} title={tr('Schließen')}>
            <X size={14} />
          </button>
        </div>
        <div className="pics-modal-body pics-transform-body">
          <div className="pics-transform-stage" style={{ width: dims.width }}>
            <canvas ref={canvasRef} />
            <svg
              ref={svgRef}
              viewBox={`0 0 ${dims.width} ${dims.height}`}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              {perspectiveGrid.map((line, index) => {
                const from = position(line.from);
                const to = position(line.to);
                return (
                  <line
                    key={`p${index}`}
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    className="pics-transform-grid-line"
                  />
                );
              })}
              {warpLines.map((line, index) => {
                const from = position(line.from);
                const to = position(line.to);
                return (
                  <line
                    key={`w${index}`}
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    className="pics-transform-grid-line"
                  />
                );
              })}
              {kind === 'perspective' &&
                edges.map(([fromIndex, toIndex]) => {
                  const a = position(points[fromIndex]);
                  const b = position(points[toIndex]);
                  return (
                    <line
                      key={`e${fromIndex}`}
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      className="pics-transform-frame"
                    />
                  );
                })}
              {points.map((point, index) => {
                const at = position(point);
                return (
                  <rect
                    key={`h${index}`}
                    x={at.x - 5}
                    y={at.y - 5}
                    width={10}
                    height={10}
                    className="pics-transform-handle"
                    onPointerDown={(event) => startPointDrag(event, index)}
                  />
                );
              })}
              {edges.map((indices) => {
                const a = points[indices[0]];
                const b = points[indices[1]];
                const at = position({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
                return (
                  <rect
                    key={`m${indices[0]}`}
                    x={at.x - 4}
                    y={at.y - 4}
                    width={8}
                    height={8}
                    className="pics-transform-handle edge"
                    onPointerDown={(event) => startEdgeDrag(event, indices)}
                  />
                );
              })}
            </svg>
          </div>
          <span className="pics-hint">
            {tr(
              kind === 'perspective'
                ? 'Ecken und Kanten ziehen, um die Perspektive festzulegen.'
                : 'Rasterpunkte ziehen, um das Bild zu verzerren.',
            )}
          </span>
          <div className="pics-modal-actions">
            <button className="btn ghost sm" onClick={reset}>
              <RotateCcw size={13} /> {tr('zurücksetzen')}
            </button>
            <button
              className="btn primary sm"
              onClick={() => onApply(transformCanvas(source, kind, points, source.width, source.height))}
            >
              {tr('übernehmen')}
            </button>
          </div>
        </div>
    </PicsWindow>
  );
}
