import type { JSONContent } from '@tiptap/react';
import { fontFamilyValue, fontStack } from '../lib/fonts';
import { dashArray, lineStyleOf } from '../lib/lineStyle';
import { paletteById, withAlpha } from '../lib/palettes';
import { escapeHtml } from '../lib/utils';
import { docPages } from './model';
import { sceneElements } from './scenes';
import {
  SHAPE_LABEL_SIZE,
  fitShapeLabelSize,
  shapeTextBox,
  wrapShapeLabel,
} from './shapeText';
import { DEFAULT_PAGE_SETUP, pageMetrics } from './types';
import {
  connectionGeometry,
  elementBounds,
  lineArrowDirections,
  lineGeometry,
  lineHead,
  lineHeadSize,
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
import type {
  CanvasScene,
  Doc,
  DocElement,
  LineElement,
  NoteElement,
  WidgetElement,
} from './types';
import { widgetTitle } from './widgets';

/* ------------------------------- HTML page ------------------------------- */

function inlineHtml(node: JSONContent): string {
  if (node.type === 'text') {
    let t = escapeHtml(node.text ?? '');
    for (const mark of node.marks ?? []) {
      switch (mark.type) {
        case 'bold':
          t = `<strong>${t}</strong>`;
          break;
        case 'italic':
          t = `<em>${t}</em>`;
          break;
        case 'strike':
          t = `<s>${t}</s>`;
          break;
        case 'underline':
          t = `<u>${t}</u>`;
          break;
        case 'code':
          t = `<code>${t}</code>`;
          break;
        case 'link':
          t = `<a href="${escapeHtml(String(mark.attrs?.href ?? ''))}">${t}</a>`;
          break;
        case 'highlight':
          t = `<mark style="background:${escapeHtml(String(mark.attrs?.color ?? '#ffe58a'))}">${t}</mark>`;
          break;
        case 'textStyle': {
          const styles: string[] = [];
          if (mark.attrs?.color) styles.push(`color:${escapeHtml(String(mark.attrs.color))}`);
          if (mark.attrs?.fontFamily)
            styles.push(
              `font-family:${escapeHtml(
                fontFamilyValue(String(mark.attrs.fontFamily).replace(/"/g, '')),
              )}`,
            );
          if (mark.attrs?.fontSize) styles.push(`font-size:${mark.attrs.fontSize}px`);
          if (styles.length) t = `<span style="${styles.join(';')}">${t}</span>`;
          break;
        }
      }
    }
    return t;
  }
  if (node.type === 'hardBreak') return '<br />';
  if (node.type === 'image') {
    return `<img src="${escapeHtml(String(node.attrs?.src ?? ''))}" alt="${escapeHtml(
      String(node.attrs?.alt ?? ''),
    )}" />`;
  }
  const inner = (node.content ?? []).map(inlineHtml).join('');
  if (node.type === 'paragraph') {
    const lh = node.attrs?.lineHeight ? ` style="line-height:${node.attrs.lineHeight}"` : '';
    return `<p${lh}>${inner || '<br />'}</p>`;
  }
  return inner;
}

function canvasBlockSvg(elements: DocElement[], height: number): string {
  const width = 720;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" style="display:block;width:100%;height:auto">${elements
    .map((el) => elementSvg(el))
    .join('')}</svg>`;
}

function blockHtml(node: JSONContent): string {
  const kids = node.content ?? [];
  switch (node.type) {
    case 'doc':
      return kids.map(blockHtml).join('\n');
    case 'heading': {
      const level = Number(node.attrs?.level ?? 1);
      const lh = node.attrs?.lineHeight ? ` style="line-height:${node.attrs.lineHeight}"` : '';
      return `<h${level}${lh}>${inlineHtml(node)}</h${level}>`;
    }
    case 'paragraph':
      return inlineHtml(node);
    case 'bulletList':
      return `<ul>${kids.map(blockHtml).join('')}</ul>`;
    case 'orderedList':
      return `<ol>${kids.map(blockHtml).join('')}</ol>`;
    case 'taskList':
      return `<ul data-type="taskList">${kids.map(blockHtml).join('')}</ul>`;
    case 'listItem':
      return `<li>${kids.map(blockHtml).join('')}</li>`;
    case 'taskItem': {
      const checked = node.attrs?.checked ? ' checked' : '';
      return `<li><input type="checkbox" disabled${checked} />${kids.map(blockHtml).join('')}</li>`;
    }
    case 'blockquote':
      return `<blockquote>${kids.map(blockHtml).join('')}</blockquote>`;
    case 'codeBlock': {
      const text = kids.map((c) => escapeHtml(c.text ?? '')).join('');
      return `<pre><code>${text}</code></pre>`;
    }
    case 'horizontalRule':
      return '<hr />';
    case 'image':
      return inlineHtml(node);
    case 'table':
      return `<table>${kids.map(blockHtml).join('')}</table>`;
    case 'tableRow':
      return `<tr>${kids.map(blockHtml).join('')}</tr>`;
    case 'tableHeader':
      return `<th>${kids.map(blockHtml).join('')}</th>`;
    case 'tableCell':
      return `<td>${kids.map(blockHtml).join('')}</td>`;
    case 'canvasBlock': {
      const elements = (node.attrs?.elements ?? []) as DocElement[];
      const height = Number(node.attrs?.height) || 320;
      return `<div style="margin:1.3em 0;border:1px solid #8884;border-radius:10px;overflow:hidden;background:rgba(128,128,128,.04)">${canvasBlockSvg(
        elements,
        height,
      )}</div>`;
    }
    default:
      return kids.map(blockHtml).join('');
  }
}

export function docTitle(doc: Doc, fallback: string) {
  return fallback || 'Doc';
}

export function pageHtml(doc: Doc, title: string): string {
  const p = paletteById(doc.palette);
  const metrics = pageMetrics(doc.pageSetup ?? DEFAULT_PAGE_SETUP);
  const pages = docPages(doc)
    .map((page) => `<section class="sheet">${blockHtml(page)}</section>`)
    .join('\n<div class="page-break"></div>\n');
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: ${p.dark ? 'dark' : 'light'}; }
  * { box-sizing: border-box; }
  body { margin: 0; background: ${p.background}; color: ${p.ink}; font-family: system-ui, sans-serif; }
  main { max-width: 720px; margin: 0 auto; padding: 72px 28px 120px; }
  h1, h2, h3 { font-family: 'Space Grotesk', system-ui, sans-serif; letter-spacing: -.035em; line-height: 1.1; margin: 1.5em 0 .5em; }
  h1 { font-size: 2.5em; margin-top: .2em; }
  h2 { font-size: 1.7em; }
  h3 { font-size: 1.3em; }
  p { line-height: 1.15; margin: .7em 0; font-size: 15px; }
  blockquote { border-left: 2px solid ${p.accent}; margin: 1.6em 0; padding-left: 18px; font-family: Georgia, serif; font-style: italic; font-size: 1.2em; opacity: .9; }
  code { font-family: ui-monospace, monospace; background: ${p.ink}12; padding: .12em .35em; border-radius: 4px; }
  pre { background: ${p.ink}; color: ${p.background}; padding: 20px; border-radius: 8px; overflow: auto; }
  pre code { background: none; padding: 0; color: inherit; }
  img { max-width: 100%; border-radius: 6px; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid ${p.ink}33; padding: 7px 10px; text-align: left; }
  th { background: ${p.ink}0d; }
  mark { padding: 0 .15em; border-radius: 2px; }
  ul[data-type="taskList"] { list-style: none; padding-left: 0; }
  ul[data-type="taskList"] li { display: flex; gap: 8px; align-items: baseline; }
  hr { border: none; border-top: 1px solid ${p.ink}22; margin: 2em 0; }
  .page-break { height: 0; }
  @media print {
    body { background: #fff; color: #111; }
    main { padding: 0; max-width: none; }
    .page-break { break-after: page; page-break-after: always; }
  }
  @page { size: ${metrics.width}px ${metrics.height}px; margin: 15mm; }
</style>
</head>
<body>
<main>
  ${pages}
</main>
</body>
</html>`;
}

/* ------------------------------- Canvas SVG ------------------------------ */

function wrapText(text: string, width: number, fontSize: number): string[] {
  const max = Math.max(4, Math.floor(width / (fontSize * 0.54)));
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (!paragraph) {
      out.push('');
      continue;
    }
    let line = '';
    for (const word of paragraph.split(' ')) {
      const next = line ? line + ' ' + word : word;
      if (next.length > max && line) {
        out.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

function noteSvg(el: NoteElement): string {
  const parts: string[] = [];
  const r = el.radius;
  const padX = Math.max(0, el.paddingX ?? el.padding);
  const padY = Math.max(0, el.paddingY ?? el.padding);
  const shadowRadius = Math.max(0, el.shadowRadius ?? 0);
  const hasShadow =
    shadowRadius > 0 && !!el.shadowColor && el.shadowColor !== 'transparent';
  if (hasShadow) {
    const blur = shadowRadius;
    const margin = blur * 3;
    parts.push(
      `<defs><filter id="note-shadow-${el.id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${blur / 2}" /></filter><mask id="note-shadow-mask-${el.id}" maskUnits="userSpaceOnUse" x="${el.x - margin}" y="${el.y - margin}" width="${el.w + margin * 2}" height="${el.h + margin * 2}"><rect x="${el.x - margin}" y="${el.y - margin}" width="${el.w + margin * 2}" height="${el.h + margin * 2}" fill="white" /><rect x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" rx="${r}" fill="black" /></mask></defs><g mask="url(#note-shadow-mask-${el.id})"><rect x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" rx="${r}" fill="${withAlpha(el.shadowColor ?? 'transparent', el.shadowAlpha ?? 1)}" filter="url(#note-shadow-${el.id})" /></g>`,
    );
  }
  if (el.fill !== 'transparent')
    parts.push(
      `<rect x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" rx="${r}" fill="${withAlpha(el.fill, el.fillAlpha)}" />`,
    );
  const borderW = Math.max(0, el.strokeWidth ?? 1.5);
  if (lineStyleOf(el) === 'none') {
    /* Explicitly borderless. */
  } else if (el.stroke && el.stroke !== 'transparent' && borderW > 0) {
    const dash = dashArray(el.lineStyle, borderW);
    parts.push(
      `<rect x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" rx="${r}" fill="none" stroke="${withAlpha(el.stroke, el.strokeAlpha ?? 1)}" stroke-width="${borderW}"${dash ? ` stroke-dasharray="${dash}"` : ''} />`,
    );
  } else if (el.border) {
    parts.push(
      `<rect x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" rx="${r}" fill="none" stroke="${el.color}" stroke-opacity=".18" />`,
    );
  }
  const lines = wrapText(
    el.text || 'Type here …',
    el.w - padX * 2,
    el.fontSize,
  );
  const lineHeight = el.fontSize * 1.32;
  const weight = el.bold ? 700 : 400;
  const style = el.italic ? 'italic' : 'normal';
  const anchor = el.align === 'center' ? 'middle' : el.align === 'right' ? 'end' : 'start';
  const tx =
    el.align === 'center'
      ? el.x + el.w / 2
      : el.align === 'right'
        ? el.x + el.w - padX
        : el.x + padX;
  const tspans = lines
    .map(
      (line, i) =>
        `<tspan x="${tx}" dy="${i === 0 ? 0 : lineHeight}">${escapeHtml(line) || ' '}</tspan>`,
    )
    .join('');
  parts.push(
    `<text x="${tx}" y="${el.y + padY + el.fontSize * 0.95}" fill="${withAlpha(el.color, el.colorAlpha)}" font-family="${fontStack(el.fontFamily).replace(/"/g, "'")}" font-size="${el.fontSize}" font-weight="${weight}" font-style="${style}" text-anchor="${anchor}">${tspans}</text>`,
  );
  return parts.join('');
}

function lineHeadSvg(el: LineElement, x: number, y: number, angle: number): string {
  const head = lineHead(
    x,
    y,
    angle,
    lineHeadSize(el.width),
    el.headKind ?? 'triangle',
    el.width,
  );
  return `<path d="${head.d}" fill="${head.fill ? el.color : 'none'}"${
    head.fill
      ? ''
      : ` stroke="${el.color}" stroke-width="${head.strokeWidth}"`
  } stroke-linecap="${head.linecap}" stroke-linejoin="round" />`;
}

function elementSvg(el: DocElement, ink?: string): string {
  switch (el.type) {
    case 'note':
      return noteSvg(el);
    case 'shape': {
      const d = shapePath(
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
      );
      const dash = dashArray(lineStyleOf(el), el.strokeWidth) ?? 'none';
      const clipId = `shape-label-${el.id}`;
      let label = '';
      if (el.text) {
        const box = shapeTextBox(el.shape, el.w, el.h, el.sides, el.starRatio, el.gearRatio);
        const size = fitShapeLabelSize(
          el.text,
          box.width - 8,
          box.height - 4,
          el.fontSize ?? SHAPE_LABEL_SIZE,
        );
        const lines = wrapShapeLabel(el.text, box.width - 8, size);
        const lineHeight = size * 1.25;
        const top = box.y + (box.height - lines.length * lineHeight) / 2;
        const tspans = lines
          .map(
            (line, index) =>
              `<tspan x="${box.x + box.width / 2}" y="${top + size * 0.95 + index * lineHeight}">${escapeHtml(line) || ' '}</tspan>`,
          )
          .join('');
        label = `<g clip-path="url(#${clipId})"><text text-anchor="middle" fill="${el.color ?? el.stroke}" font-family="${fontStack(el.fontFamily ?? 'Geist').replace(/"/g, "'")}" font-size="${size}" font-weight="400">${tspans}</text></g>`;
      }
      const shadowRadius = Math.max(0, el.shadowRadius ?? 0);
      const hasShadow =
        shadowRadius > 0 && !!el.shadowColor && el.shadowColor !== 'transparent';
      const shadowDef = hasShadow
        ? `<filter id="shape-shadow-${el.id}" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="${shadowRadius / 2}" /></filter>`
        : '';
      const shapeAttrs = `d="${d}" fill="${el.fill === 'transparent' ? 'none' : withAlpha(el.fill, el.fillAlpha)}" stroke="${el.stroke === 'transparent' || lineStyleOf(el) === 'none' ? 'none' : withAlpha(el.stroke, el.strokeAlpha)}" stroke-width="${el.strokeWidth}" stroke-dasharray="${dash}" stroke-linejoin="round"`;
      const shadowAlpha = el.shadowAlpha ?? 1;
      const shadowFill = el.fill === 'transparent' ? 'none' : withAlpha(el.shadowColor ?? 'transparent', shadowAlpha);
      const shadowStroke =
        el.stroke === 'transparent' || lineStyleOf(el) === 'none'
          ? 'none'
          : withAlpha(el.shadowColor ?? 'transparent', shadowAlpha);
      const shadow = hasShadow
        ? `<path d="${d}" fill="${shadowFill}" stroke="${shadowStroke}" stroke-width="${el.strokeWidth}" stroke-dasharray="${dash}" stroke-linejoin="round" filter="url(#shape-shadow-${el.id})" />`
        : '';
      const detail = shapeDetailPath(el.shape, el.w, el.h, el.sides);
      const detailPath = detail
        ? `<path d="${detail}" fill="none" stroke="${el.stroke === 'transparent' || lineStyleOf(el) === 'none' ? 'none' : withAlpha(el.stroke, el.strokeAlpha)}" stroke-width="${el.strokeWidth}" stroke-dasharray="${dash}" stroke-linejoin="round" stroke-linecap="round" />`
        : '';
      const shadePaths =
        el.fill === 'transparent'
          ? ''
          : shapeShadePaths(el.shape, el.w, el.h, el.sides)
              .map((shade) => `<path d="${shade.d}" fill="${shade.fill}" stroke="none" />`)
              .join('');
      const flip = shapeFlipTransform(el.flipX, el.flipY, el.w, el.h);
      const shapeBody = `${shadow}<path ${shapeAttrs} />${shadePaths}${detailPath}`;
      const flipped = flip ? `<g transform="${flip}">${shapeBody}</g>` : shapeBody;
      const outer = `translate(${el.x} ${el.y})${
        el.rotation ? ` rotate(${el.rotation} ${el.w / 2} ${el.h / 2})` : ''
      }`;
      return `<g transform="${outer}"><defs>${shadowDef}<clipPath id="${clipId}"><path d="${d}"${flip ? ` transform="${flip}"` : ''} /></clipPath></defs>${flipped}${label}</g>`;
    }
    case 'stroke': {
      const pts = el.points.map(([x, y]) => [x + el.x, y + el.y] as [number, number]);
      if (lineStyleOf(el) !== 'solid') {
        return `<path d="${strokePath(pts)}" fill="none" stroke="${el.color}" stroke-opacity="${el.alpha}" stroke-width="${el.size}" stroke-dasharray="${dashArray(lineStyleOf(el), el.size)}" stroke-linecap="round" stroke-linejoin="round" />`;
      }
      return `<path d="${strokeOutline(pts, strokeWidths(el.size, pts.length, el.pressures))}" fill="${el.color}" fill-opacity="${el.alpha}" />`;
    }
    case 'line': {
      if (el.vectorPoint) {
        return `<circle cx="${el.x}" cy="${el.y}" r="${vectorPointRadius(el)}" fill="${el.color}" fill-opacity="${el.colorAlpha ?? 1}" />`;
      }
      const g = lineGeometry(el);
      const arrows = lineArrowDirections(el);
      const fill = el.closed && el.fill && el.fill !== 'transparent' ? el.fill : 'none';
      const dash = dashArray(lineStyleOf(el), el.width);
      let out = `<path d="${lineRenderPath(el)}" fill="${fill}" stroke="${el.color}" stroke-width="${el.width}" ${dash ? `stroke-dasharray="${dash}"` : ''} stroke-linecap="round" stroke-linejoin="round" />`;
      if (el.endArrow) out += lineHeadSvg(el, g.x2, g.y2, arrows.end);
      if (el.startArrow) out += lineHeadSvg(el, g.x1, g.y1, arrows.start);
      const opacity =
        el.colorAlpha !== undefined && el.colorAlpha < 1 ? ` opacity="${el.colorAlpha}"` : '';
      const shadowRadius = Math.max(0, el.shadowRadius ?? 0);
      const hasShadow =
        shadowRadius > 0 && !!el.shadowColor && el.shadowColor !== 'transparent';
      const shadowDef = hasShadow
        ? `<defs><filter id="line-shadow-${el.id}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="0" stdDeviation="${shadowRadius / 2}" flood-color="${withAlpha(el.shadowColor ?? 'transparent', el.shadowAlpha ?? 1)}" /></filter></defs>`
        : '';
      const shadowAttr = hasShadow ? ` filter="url(#line-shadow-${el.id})"` : '';
      return `${shadowDef}<g${opacity}${shadowAttr}>${out}</g>`;
    }
    case 'image':
      return `<image href="${el.src}" x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" preserveAspectRatio="xMidYMid slice" />`;
    case 'table': {
      const cellW = el.w / Math.max(1, el.rows[0]?.length ?? 1);
      const cellH = el.h / Math.max(1, el.rows.length);
      const parts = [
        `<rect x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" rx="${el.radius ?? 8}" fill="${el.fill}" />`,
      ];
      el.rows.forEach((row, ri) =>
        row.forEach((cell, ci) => {
          parts.push(
            `<rect x="${el.x + ci * cellW}" y="${el.y + ri * cellH}" width="${cellW}" height="${cellH}" fill="${ri === 0 && el.header ? el.fill : 'none'}" stroke="${el.stroke}" stroke-opacity=".4" />`,
          );
          parts.push(
            `<text x="${el.x + ci * cellW + 8}" y="${el.y + ri * cellH + 17}" fill="${el.color}" font-family="system-ui, sans-serif" font-size="${el.fontSize}" font-weight="${ri === 0 && el.header ? 600 : 400}">${escapeHtml(cell)}</text>`,
          );
        }),
      );
      return parts.join('');
    }
    case 'widget': {
      const widget = el as WidgetElement;
      const title = widgetTitle(widget);
      const lines = wrapText(title, widget.w - 28, widget.fontSize + 2);
      const tspans = lines
        .map(
          (line, i) =>
            `<tspan x="${widget.x + 14}" y="${widget.y + 24 + i * (widget.fontSize + 4)}">${escapeHtml(line) || ' '}</tspan>`,
        )
        .join('');
      const borderColor = widget.borderColor ?? ink ?? widget.color;
      const borderAlpha =
        widget.borderAlpha ??
        (widget.lineStyle === 'dashed' || widget.lineStyle === 'dotted' ? 0.32 : 0.16);
      const borderWidth = Math.max(0, widget.borderWidth ?? 1);
      const border =
        widget.lineStyle === 'none' || borderWidth <= 0
          ? 'none'
          : withAlpha(borderColor, borderAlpha);
      const shadowRadius = Math.max(0, widget.shadowRadius ?? 0);
      const hasShadow =
        shadowRadius > 0 && !!widget.shadowColor && widget.shadowColor !== 'transparent';
      const shadow = hasShadow
        ? `<defs><filter id="widget-shadow-${widget.id}" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="${shadowRadius / 2}" /></filter></defs><rect x="${widget.x}" y="${widget.y}" width="${widget.w}" height="${widget.h}" rx="${widget.radius}" fill="${withAlpha(widget.shadowColor ?? 'transparent', widget.shadowAlpha ?? 1)}" filter="url(#widget-shadow-${widget.id})" />`
        : '';
      return `<g>${shadow}<rect x="${widget.x}" y="${widget.y}" width="${widget.w}" height="${widget.h}" rx="${widget.radius}" fill="${withAlpha(widget.fill, widget.fillAlpha ?? 1)}" stroke="${border}" stroke-width="${borderWidth}" /><text fill="${withAlpha(widget.color, widget.colorAlpha ?? 1)}" font-family="system-ui, sans-serif" font-size="${widget.fontSize + 2}" font-weight="600">${tspans}</text></g>`;
    }
    case 'code': {
      const lines = (el.code || '').split('\n');
      return `<g><rect x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" rx="${el.radius ?? 10}" fill="${el.fill}" /><text fill="${el.color}" font-family="JetBrains Mono, monospace" font-size="${el.fontSize}">${lines
        .map(
          (l, i) =>
            `<tspan x="${el.x + 16}" y="${el.y + 24 + i * el.fontSize * 1.55}">${escapeHtml(l) || ' '}</tspan>`,
        )
        .join('')}</text></g>`;
    }
    default:
      return '';
  }
}

export function canvasSvg(doc: Doc): { svg: string; width: number; height: number } {
  const p = paletteById(doc.palette);
  const pad = 80;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of doc.elements) {
    const b = elementBounds(el);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  if (!doc.elements.length) {
    minX = 0;
    minY = 0;
    maxX = 960;
    maxY = 640;
  }
  const x = minX - pad;
  const y = minY - pad;
  const width = Math.max(320, maxX - minX + pad * 2);
  const height = Math.max(220, maxY - minY + pad * 2);

  const byId = new Map(doc.elements.map((e) => [e.id, e]));
  const connections = doc.connections
    .map((c) => {
      const a = byId.get(c.from);
      const b = byId.get(c.to);
      if (!a || !b) return '';
      const g = connectionGeometry(
        elementBounds(a),
        elementBounds(b),
        c.fromAnchor,
        c.toAnchor,
      );
      return `<path d="${g.d}" fill="none" stroke="${p.muted}" stroke-opacity=".55" stroke-width="1.4" stroke-dasharray="5 5" /><circle cx="${g.ax}" cy="${g.ay}" r="3" fill="${p.accent}" /><circle cx="${g.bx}" cy="${g.by}" r="3" fill="${p.accent}" />`;
    })
    .join('');

  const body = doc.elements.map((el) => elementSvg(el, p.ink)).join('\n');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<rect width="${width}" height="${height}" fill="${p.background}" />
<g transform="translate(${-x} ${-y})">
${connections}
${body}
</g>
</svg>`;
  return { svg, width, height };
}

export function sceneSvg(doc: Doc, scene: CanvasScene): string {
  const p = paletteById(doc.palette);
  const elements = sceneElements(doc, scene);
  const ids = new Set(elements.map((el) => el.id));
  const byId = new Map(elements.map((el) => [el.id, el]));
  const connections = doc.connections
    .filter((connection) => ids.has(connection.from) && ids.has(connection.to))
    .map((connection) => {
      const a = byId.get(connection.from);
      const b = byId.get(connection.to);
      if (!a || !b) return '';
      const g = connectionGeometry(
        elementBounds(a),
        elementBounds(b),
        connection.fromAnchor,
        connection.toAnchor,
      );
      return `<path d="${g.d}" fill="none" stroke="${p.muted}" stroke-opacity=".55" stroke-width="1.4" stroke-dasharray="5 5" /><circle cx="${g.ax}" cy="${g.ay}" r="3" fill="${p.accent}" /><circle cx="${g.bx}" cy="${g.by}" r="3" fill="${p.accent}" />`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${scene.w}" height="${scene.h}" viewBox="${scene.x} ${scene.y} ${scene.w} ${scene.h}">
<defs><clipPath id="scene-clip"><rect x="${scene.x}" y="${scene.y}" width="${scene.w}" height="${scene.h}" /></clipPath></defs>
<rect x="${scene.x}" y="${scene.y}" width="${scene.w}" height="${scene.h}" fill="${scene.background}" />
<g clip-path="url(#scene-clip)">
${connections}
${elements.map((el) => elementSvg(el, p.ink)).join('\n')}
</g>
</svg>`;
}

export async function svgToPng(svg: string, width: number, height: number): Promise<Blob> {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'sync';
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);
    return await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b!), 'image/png'),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function svgToJpeg(
  svg: string,
  width: number,
  height: number,
  quality = 0.92,
): Promise<Blob> {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'sync';
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);
    return await new Promise((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('JPG export failed'))),
        'image/jpeg',
        quality,
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** One-page PDF with the rendered canvas as a JPEG image. */
export async function svgToPdf(svg: string, width: number, height: number): Promise<Blob> {
  const jpeg = await svgToJpeg(svg, width, height);
  const bytes = new Uint8Array(await jpeg.arrayBuffer());
  const encoder = new TextEncoder();
  const pageW = Math.max(1, Math.round(width));
  const pageH = Math.max(1, Math.round(height));
  const imgW = Math.max(1, Math.round(width * 2));
  const imgH = Math.max(1, Math.round(height * 2));
  const chunks: BlobPart[] = [];
  const offsets: number[] = [];
  let length = 0;
  const put = (data: string | Uint8Array) => {
    const chunk = typeof data === 'string' ? encoder.encode(data) : data;
    chunks.push(chunk as unknown as BlobPart);
    length += chunk.length;
  };
  const startObject = () => offsets.push(length);

  put('%PDF-1.4\n');
  startObject();
  put('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  startObject();
  put('2 0 obj\n<< /Type /Pages /Count 1 /Kids [3 0 R] >>\nendobj\n');
  startObject();
  put(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
  );
  startObject();
  put(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`,
  );
  put(bytes);
  put('\nendstream\nendobj\n');
  const content = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
  startObject();
  put(
    `5 0 obj\n<< /Length ${content.length} >>\nstream\n${content}endstream\nendobj\n`,
  );
  const xrefOffset = length;
  put(`xref\n0 6\n0000000000 65535 f \n`);
  offsets.forEach((offset) => {
    put(`${String(offset).padStart(10, '0')} 00000 n \n`);
  });
  put(
    `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`,
  );
  return new Blob(chunks, { type: 'application/pdf' });
}

export function printHtml(html: string) {
  const w = window.open('', '_blank', 'width=900,height=1000');
  if (!w) return false;
  w.document.write(html);
  w.document.close();
  setTimeout(() => {
    w.focus();
    w.print();
  }, 350);
  return true;
}

export function pageJson(doc: Doc) {
  const app = doc.mode === 'canvas' ? 'canvas' : 'text';
  return JSON.stringify({ app, version: 1, document: doc }, null, 2);
}
