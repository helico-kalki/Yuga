import { paletteById } from '../lib/palettes';
import { escapeHtml } from '../lib/utils';
import {
  arrowHead,
  lineControls,
  linePath,
  shapePath,
  strokePath,
} from '../gita/geometry';
import type { GitaElement, NoteElement } from '../gita/types';
import { SLIDE_H, SLIDE_W, type StageDeck, type StageSlide } from './types';

const px = (n: number) => `${Math.round(n * 100) / 100}px`;

function noteHtml(el: NoteElement): string {
  const border = el.border ? `border:1px solid ${el.color}2e;` : '';
  const fill = el.fill === 'transparent' ? 'transparent' : el.fill;
  return `<div style="position:absolute;left:${px(el.x)};top:${px(el.y)};width:${px(
    el.w,
  )};height:${px(el.h)};padding:${px(el.padding)};border-radius:${px(el.radius)};background:${fill};color:${
    el.color
  };font-family:'${el.fontFamily}',Inter,sans-serif;font-size:${px(el.fontSize)};line-height:1.22;font-weight:${
    el.bold ? 700 : 400
  };font-style:${el.italic ? 'italic' : 'normal'};text-align:${
    el.align
  };white-space:pre-wrap;word-break:break-word;overflow:hidden;${border}">${escapeHtml(el.text)}</div>`;
}

function elementHtml(el: GitaElement): string {
  switch (el.type) {
    case 'note':
      return noteHtml(el);
    case 'shape': {
      const stroke =
        el.stroke === 'transparent' || el.stroke === 'none'
          ? 'none'
          : el.stroke;
      return `<svg style="position:absolute;left:${px(el.x)};top:${px(el.y)};width:${px(
        el.w,
      )};height:${px(el.h)};overflow:visible" viewBox="0 0 ${el.w} ${el.h}"><path d="${shapePath(
        el.shape,
        el.w,
        el.h,
        el.radius,
        el.sides,
      )}" fill="${el.fill === 'transparent' ? 'none' : el.fill}" stroke="${stroke}" stroke-width="${
        el.strokeWidth
      }" ${el.dashed ? 'stroke-dasharray="7 6"' : ''} stroke-linejoin="round" /></svg>`;
    }
    case 'stroke': {
      const pts = el.points.map(([x, y]) => [x + el.x, y + el.y] as [number, number]);
      return `<svg style="position:absolute;left:0;top:0;width:${SLIDE_W}px;height:${SLIDE_H}px"><path d="${strokePath(
        pts,
      )}" fill="none" stroke="${el.color}" stroke-opacity="${el.alpha}" stroke-width="${
        el.size
      }" stroke-linecap="round" stroke-linejoin="round" /></svg>`;
    }
    case 'line': {
      const { x1, y1, x2, y2, cx, cy } = lineControls(el);
      const endAngle = Math.atan2(y2 - cy, x2 - cx);
      const startAngle = Math.atan2(cy - y1, cx - x1);
      const arrows =
        (el.endArrow
          ? `<path d="${arrowHead(x2, y2, endAngle, 8 + el.width * 1.4)}" fill="${el.color}" />`
          : '') +
        (el.startArrow
          ? `<path d="${arrowHead(x1, y1, startAngle, 8 + el.width * 1.4)}" fill="${el.color}" />`
          : '');
      return `<svg style="position:absolute;left:0;top:0;width:${SLIDE_W}px;height:${SLIDE_H}px"><path d="${linePath(
        el,
      )}" fill="none" stroke="${el.color}" stroke-width="${el.width}" ${
        el.dashed ? 'stroke-dasharray="7 6"' : ''
      } stroke-linecap="round" />${arrows}</svg>`;
    }
    case 'image':
      return `<img src="${el.src}" alt="" style="position:absolute;left:${px(el.x)};top:${px(
        el.y,
      )};width:${px(el.w)};height:${px(el.h)};border-radius:${px(
        el.radius,
      )};object-fit:cover" />`;
    case 'table': {
      const border = `${el.stroke}55`;
      const rows = el.rows
        .map(
          (row, ri) =>
            `<tr>${row
              .map((cell) =>
                el.header && ri === 0
                  ? `<th style="border:1px solid ${border};padding:6px 9px;text-align:left;background:${el.stroke}14">${escapeHtml(
                      cell,
                    )}</th>`
                  : `<td style="border:1px solid ${border};padding:6px 9px">${escapeHtml(cell)}</td>`,
              )
              .join('')}</tr>`,
        )
        .join('');
      return `<div style="position:absolute;left:${px(el.x)};top:${px(el.y)};width:${px(
        el.w,
      )};height:${px(el.h)};color:${el.color};font-size:${px(
        el.fontSize,
      )};background:${el.fill};overflow:hidden"><table style="width:100%;height:100%;border-collapse:collapse">${rows}</table></div>`;
    }
    case 'code':
      return `<pre style="position:absolute;left:${px(el.x)};top:${px(el.y)};width:${px(
        el.w,
      )};height:${px(el.h)};margin:0;padding:18px;box-sizing:border-box;background:${
        el.fill
      };color:${el.color};font:${px(el.fontSize)}/1.55 'JetBrains Mono',monospace;overflow:hidden">${escapeHtml(
        el.code,
      )}</pre>`;
    default:
      return '';
  }
}

function slideHtml(slide: StageSlide, deck: StageDeck, index: number): string {
  const p = paletteById(deck.theme);
  const background = slide.background ?? p.background;
  const ink = p.ink;
  return `<section class="slide" style="background:${background};color:${ink}">
  <div class="frame">${slide.elements.map(elementHtml).join('\n')}</div>
  <div class="num">${String(index + 1).padStart(2, '0')}</div>
</section>`;
}

export function deckHtml(deck: StageDeck, title: string): string {
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title || 'Stage')}</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@300..800&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@300..600&family=Manrope:wght@300..800&family=Newsreader:ital,opsz,wght@0,6..72,300..800;1,6..72,300..800&family=Space+Grotesk:wght@300..700&family=Space+Mono:ital,wght@0,400;0,700;1,400&display=swap" />
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #0c0c0e; font-family: Inter, system-ui, sans-serif; }
  .slide { position: relative; width: ${SLIDE_W}px; height: ${SLIDE_H}px; overflow: hidden; page-break-after: always; break-after: page; }
  .slide:last-child { page-break-after: auto; break-after: auto; }
  .frame { position: absolute; inset: 0; }
  .num { position: absolute; right: 26px; bottom: 20px; font: 11px/1 'JetBrains Mono', monospace; letter-spacing: .12em; opacity: .35; }
  .slide-view { width: ${SLIDE_W}px; height: ${SLIDE_H}px; }
  .slide img { max-width: none; }
  @media screen {
    body { display: flex; flex-direction: column; align-items: center; gap: 24px; padding: 28px 0 60px; }
    .slide { zoom: .55; box-shadow: 0 24px 80px rgba(0,0,0,.5); }
  }
  @page { size: 13.333in 7.5in; margin: 0; }
  @media print {
    body { background: #fff; }
    .slide { zoom: 1; width: 13.333in; height: 7.5in; }
    .num { display: none; }
  }
</style>
</head>
<body>
${deck.slides.map((slide, i) => slideHtml(slide, deck, i)).join('\n')}
</body>
</html>`;
}

export function deckJson(deck: StageDeck, title: string): string {
  return JSON.stringify(
    { app: 'stage', version: 1, name: title, deck },
    null,
    2,
  );
}
