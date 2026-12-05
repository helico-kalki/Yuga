import { useMemo, useState } from 'react';
import { evaluateQuiet, formatNumber, niceStep, sampleFunction } from './engine';
import type { RamaFunction, RamaView } from './types';

const W = 880;
const H = 560;

export function RamaPlot({
  functions,
  view,
  degrees,
  vars,
}: {
  functions: RamaFunction[];
  view: RamaView;
  degrees: boolean;
  vars: Record<string, number>;
}) {
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);

  const { sx, sy } = useMemo(() => {
    const spanX = view.xmax - view.xmin || 1;
    const spanY = view.ymax - view.ymin || 1;
    return {
      sx: (x: number) => ((x - view.xmin) / spanX) * W,
      sy: (y: number) => H - ((y - view.ymin) / spanY) * H,
    };
  }, [view]);

  const curves = useMemo(
    () =>
      functions
        .filter((f) => f.visible && f.expression.trim())
        .map((f) => ({
          id: f.id,
          color: f.color,
          segments: sampleFunction(f.expression, view, vars, degrees).map((seg) =>
            seg.points
              .map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.x).toFixed(2)} ${sy(p.y).toFixed(2)}`)
              .join(' '),
          ),
        })),
    [functions, view, vars, degrees, sx, sy],
  );

  const stepX = niceStep(view.xmax - view.xmin, 9);
  const stepY = niceStep(view.ymax - view.ymin, 7);

  const xTicks: number[] = [];
  for (let x = Math.ceil(view.xmin / stepX) * stepX; x <= view.xmax; x += stepX) {
    xTicks.push(Math.round(x * 1e9) / 1e9);
  }
  const yTicks: number[] = [];
  for (let y = Math.ceil(view.ymin / stepY) * stepY; y <= view.ymax; y += stepY) {
    yTicks.push(Math.round(y * 1e9) / 1e9);
  }

  const axisX = sy(0);
  const axisY = sx(0);
  const axisXVisible = axisX >= 0 && axisX <= H;
  const axisYVisible = axisY >= 0 && axisY <= W;

  const hoverData = hover
    ? {
        x: view.xmin + (hover.x / W) * (view.xmax - view.xmin),
        y: view.ymax - (hover.y / H) * (view.ymax - view.ymin),
      }
    : null;

  return (
    <div className="rama-plot-canvas">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="Funktionsgraph"
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setHover({
            x: ((e.clientX - rect.left) / rect.width) * W,
            y: ((e.clientY - rect.top) / rect.height) * H,
          });
        }}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <clipPath id="rama-plot-clip">
            <rect x="0" y="0" width={W} height={H} />
          </clipPath>
        </defs>

        <g className="rama-grid">
          {xTicks.map((x) => (
            <line key={`gx${x}`} x1={sx(x)} x2={sx(x)} y1={0} y2={H} />
          ))}
          {yTicks.map((y) => (
            <line key={`gy${y}`} x1={0} x2={W} y1={sy(y)} y2={sy(y)} />
          ))}
        </g>

        {axisXVisible && (
          <line className="rama-axis" x1={0} x2={W} y1={axisX} y2={axisX} />
        )}
        {axisYVisible && (
          <line className="rama-axis" x1={axisY} x2={axisY} y1={0} y2={H} />
        )}

        <g className="rama-ticks">
          {xTicks.map((x) =>
            Math.abs(x) < stepX / 1000 ? null : (
              <text key={`tx${x}`} x={sx(x)} y={Math.min(H - 6, Math.max(12, axisX + 14))} textAnchor="middle">
                {formatNumber(x)}
              </text>
            ),
          )}
          {yTicks.map((y) =>
            Math.abs(y) < stepY / 1000 ? null : (
              <text
                key={`ty${y}`}
                x={Math.min(W - 45, Math.max(4, axisY + 6))}
                y={sy(y) - 4}
                textAnchor={axisYVisible ? 'start' : 'middle'}
              >
                {formatNumber(y)}
              </text>
            ),
          )}
        </g>

        <g clipPath="url(#rama-plot-clip)">
          {curves.map((curve) =>
            curve.segments.map((d, i) => (
              <path
                key={`${curve.id}-${i}`}
                d={d}
                fill="none"
                stroke={curve.color}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            )),
          )}
        </g>

        {hover && (
          <g className="rama-crosshair">
            <line x1={hover.x} x2={hover.x} y1={0} y2={H} />
            <line x1={0} x2={W} y1={hover.y} y2={hover.y} />
            <circle cx={hover.x} cy={hover.y} r="3.5" />
          </g>
        )}
      </svg>

      {hoverData && (
        <div className="rama-plot-readout mono">
          <span>x {formatNumber(hoverData.x)}</span>
          <span>y {formatNumber(hoverData.y)}</span>
          {functions
            .filter((f) => f.visible && f.expression.trim())
            .slice(0, 4)
            .map((f) => {
              const value = evaluateQuiet(f.expression, {
                vars: { ...vars, x: hoverData.x },
                degrees,
              });
              if (value === null) return null;
              return (
                <span key={f.id} style={{ color: f.color }}>
                  f(x) {formatNumber(value)}
                </span>
              );
            })}
        </div>
      )}
    </div>
  );
}
