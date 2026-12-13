import { useEffect, useMemo, useRef, useState } from 'react';
import { evaluateQuiet } from '../math/engine';
import { tr } from '../lib/i18n';
import { useDocStore } from './store';
import { applyPadKey, MathKeypad } from './MathPad';
import { fromLatex, toLatex } from './latex';
import type { WidgetElement } from './types';

const patchWidget = (id: string, patch: Partial<WidgetElement>, record = false) =>
  useDocStore.getState().updateElement(id, patch, record);

const DOMAIN = 5;
const CELLS = 22;

type Grid = (number | null)[][];

function sampleSurface(expression: string): {
  grid: Grid;
  zMin: number;
  zMax: number;
  ok: boolean;
} {
  const grid: Grid = [];
  let zMin = Infinity;
  let zMax = -Infinity;
  const expressionText = fromLatex(expression);
  for (let i = 0; i <= CELLS; i += 1) {
    const row: (number | null)[] = [];
    const x = -DOMAIN + (2 * DOMAIN * i) / CELLS;
    for (let j = 0; j <= CELLS; j += 1) {
      const y = -DOMAIN + (2 * DOMAIN * j) / CELLS;
      const value = expressionText.trim() ? evaluateQuiet(expressionText, { vars: { x, y } }) : null;
      const usable = value !== null && Number.isFinite(value) && Math.abs(value) < 1e4 ? value : null;
      if (usable !== null) {
        zMin = Math.min(zMin, usable);
        zMax = Math.max(zMax, usable);
      }
      row.push(usable);
    }
    grid.push(row);
  }
  if (!Number.isFinite(zMin) || !Number.isFinite(zMax)) {
    return { grid, zMin: -1, zMax: 1, ok: false };
  }
  if (zMax - zMin < 1e-6) {
    zMin -= 1;
    zMax += 1;
  }
  return { grid, zMin, zMax, ok: true };
}

const parseRgb = (color: string): [number, number, number] => {
  const hex = color.replace('#', '');
  if (hex.length === 3) {
    return [
      parseInt(hex[0] + hex[0], 16),
      parseInt(hex[1] + hex[1], 16),
      parseInt(hex[2] + hex[2], 16),
    ];
  }
  if (hex.length >= 6) {
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }
  return [139, 157, 255];
};

export function Graph3DView({ el }: { el: WidgetElement }) {
  const [draft, setDraft] = useState(el.expression);
  const [yaw, setYaw] = useState(0.72);
  const [pitch, setPitch] = useState(0.55);
  const [texOpen, setTexOpen] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const latest = useRef(el.expression);
  const drag = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);
  const keypad = el.keypad ?? false;

  const update = (value: string) => {
    latest.current = value;
    setDraft(value);
  };
  useEffect(() => {
    latest.current = el.expression;
    setDraft(el.expression);
  }, [el.expression]);

  const surface = useMemo(() => sampleSurface(draft), [draft]);
  const width = Math.max(60, el.w - 12);
  const height = Math.max(60, el.h - 64 - (texOpen ? 16 : 0));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    if (!surface.ok) {
      ctx.fillStyle = getComputedStyle(canvas).getPropertyValue('--muted').trim() || '#8b8478';
      ctx.font = '11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(tr('Kein Ergebnis'), width / 2, height / 2);
      return;
    }

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const project = (x: number, y: number, z: number) => {
      const h = x * cosY - y * sinY;
      const d = x * sinY + y * cosY;
      return {
        x: h,
        y: -(d * sinP + z * cosP),
        depth: d * cosP - z * sinP,
      };
    };

    // Fit the rotated points into the card.
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const include = (point: { x: number; y: number }) => {
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
    };
    for (let i = 0; i <= CELLS; i += 1) {
      for (let j = 0; j <= CELLS; j += 1) {
        const z = surface.grid[i][j];
        if (z === null) continue;
        include(project(-DOMAIN + (2 * DOMAIN * i) / CELLS, -DOMAIN + (2 * DOMAIN * j) / CELLS, z));
      }
    }
    for (const x of [-DOMAIN, DOMAIN]) {
      for (const y of [-DOMAIN, DOMAIN]) {
        include(project(x, y, 0));
        include(project(x, y, surface.zMax));
      }
    }
    const pad = 14;
    const scale = Math.min(
      (width - pad * 2) / Math.max(1, maxX - minX),
      (height - pad * 2) / Math.max(1, maxY - minY),
    );
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const screen = (point: { x: number; y: number }) => ({
      x: width / 2 + (point.x - centerX) * scale,
      y: height / 2 + (point.y - centerY) * scale,
    });

    const dim = getComputedStyle(canvas).getPropertyValue('--dim').trim() || '#8a8f99';

    // Base box at z = 0 and the vertical z axis.
    ctx.strokeStyle = dim;
    ctx.globalAlpha = 0.32;
    ctx.lineWidth = 1;
    const boxCorners = [
      [-DOMAIN, -DOMAIN],
      [DOMAIN, -DOMAIN],
      [DOMAIN, DOMAIN],
      [-DOMAIN, DOMAIN],
    ];
    ctx.beginPath();
    for (const [x, y] of boxCorners) {
      const p = screen(project(x, y, 0));
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.stroke();
    const zTop = screen(project(-DOMAIN, -DOMAIN, surface.zMax));
    const zBottom = screen(project(-DOMAIN, -DOMAIN, 0));
    ctx.beginPath();
    ctx.moveTo(zBottom.x, zBottom.y);
    ctx.lineTo(zTop.x, zTop.y);
    ctx.stroke();
    ctx.globalAlpha = 1;

    const [r, g, b] = parseRgb(el.accent || '#8B9DFF');
    const range = surface.zMax - surface.zMin || 1;
    const faces: {
      points: { x: number; y: number }[];
      depth: number;
      shade: number;
    }[] = [];
    for (let i = 0; i < CELLS; i += 1) {
      for (let j = 0; j < CELLS; j += 1) {
        const values = [
          surface.grid[i][j],
          surface.grid[i + 1][j],
          surface.grid[i + 1][j + 1],
          surface.grid[i][j + 1],
        ];
        if (values.some((value) => value === null)) continue;
        const heights = values as number[];
        const x0 = -DOMAIN + (2 * DOMAIN * i) / CELLS;
        const x1 = -DOMAIN + (2 * DOMAIN * (i + 1)) / CELLS;
        const y0 = -DOMAIN + (2 * DOMAIN * j) / CELLS;
        const y1 = -DOMAIN + (2 * DOMAIN * (j + 1)) / CELLS;
        const corners = [
          project(x0, y0, values[0] as number),
          project(x1, y0, values[1] as number),
          project(x1, y1, values[2] as number),
          project(x0, y1, values[3] as number),
        ];
        const averageZ = heights.reduce((sum, value) => sum + value, 0) / 4;
        faces.push({
          points: corners.map(screen),
          depth: corners.reduce((sum, corner) => sum + corner.depth, 0) / 4,
          shade: Math.max(0, Math.min(1, (averageZ - surface.zMin) / range)),
        });
      }
    }
    faces.sort((left, right) => right.depth - left.depth);
    for (const face of faces) {
      const tone = 0.45 + face.shade * 0.65;
      ctx.fillStyle = `rgb(${Math.round(r * tone)}, ${Math.round(g * tone)}, ${Math.round(b * tone)})`;
      ctx.beginPath();
      ctx.moveTo(face.points[0].x, face.points[0].y);
      for (let i = 1; i < face.points.length; i += 1)
        ctx.lineTo(face.points[i].x, face.points[i].y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.10)';
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }

    ctx.fillStyle = dim;
    ctx.font = '8px monospace';
    ctx.textAlign = 'left';
    for (const [label, x, y] of [
      ['x', DOMAIN + 0.4, -DOMAIN],
      ['y', -DOMAIN, DOMAIN + 0.4],
    ] as [string, number, number][]) {
      const p = screen(project(x, y, 0));
      ctx.fillText(label, p.x + 3, p.y + 3);
    }
    ctx.fillText('z', zTop.x + 4, zTop.y);
  }, [surface, yaw, pitch, width, height, el.accent, texOpen]);

  const commit = () => {
    if (draft !== el.expression) patchWidget(el.id, { expression: draft }, true);
  };

  const insert = (key: string) => {
    const next = applyPadKey(latest.current, key, inputRef.current);
    update(next.value);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(next.caret, next.caret);
    });
  };

  return (
    <div
      className="w-graph3d"
      data-widget-hit
      style={{ width: el.w, height: el.h }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="w-math-tools">
        <button
          type="button"
          className={`w-math-tool ${keypad ? 'on' : ''}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => patchWidget(el.id, { keypad: !keypad })}
          title={tr('Zahlentasten')}
        >
          123
        </button>
        <button
          type="button"
          className={`w-math-tool ${texOpen ? 'on' : ''}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setTexOpen((open) => !open)}
          title={tr('LaTeX-Skript')}
        >
          TeX
        </button>
      </div>
      <canvas
        ref={canvasRef}
        className="w-graph3d-canvas"
        style={{ width: '100%', height }}
        onPointerDown={(event) => {
          drag.current = { x: event.clientX, y: event.clientY, yaw, pitch };
          event.currentTarget.setPointerCapture?.(event.pointerId);
        }}
        onPointerMove={(event) => {
          const state = drag.current;
          if (!state) return;
          setYaw(state.yaw - (event.clientX - state.x) * 0.01);
          setPitch(
            Math.max(-1.4, Math.min(1.4, state.pitch + (event.clientY - state.y) * 0.01)),
          );
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        aria-label={tr('3D-Graph')}
      />
      <input
        ref={inputRef}
        className="w-input mono w-graph-term"
        value={draft}
        spellCheck={false}
        onChange={(event) => update(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
            event.currentTarget.blur();
          }
        }}
        aria-label={tr('Funktion f(x, y)')}
      />
      {keypad && <MathKeypad onKey={insert} withX />}
      {texOpen && (
        <div className="w-latex mono" title={tr('LaTeX-Skript')}>
          {toLatex(draft) || '—'}
        </div>
      )}
    </div>
  );
}
