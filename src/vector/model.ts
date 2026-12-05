import { createFile, type WorkspaceFile } from '../lib/storage';
import { VECTOR_H, VECTOR_W, type VectorDoc } from './types';

export function createVectorDoc(): VectorDoc {
  return {
    version: 1,
    width: VECTOR_W,
    height: VECTOR_H,
    background: '#0d0d0d',
    shapes: [],
  };
}

export async function createVectorFile(
  name = 'Grafik',
): Promise<WorkspaceFile<VectorDoc>> {
  return createFile<VectorDoc>({
    app: 'vector',
    name,
    kind: 'vector.drawing',
    data: createVectorDoc(),
    meta: { shapes: 0 },
  });
}

export const vectorExcerpt = (doc: VectorDoc) => `${doc.shapes.length} Objekte`;

export function vectorSvg(doc: VectorDoc, title = 'Vector'): string {
  const body = doc.shapes
    .map((shape) => {
      if (shape.kind === 'rect') {
        return `<rect x="${shape.x}" y="${shape.y}" width="${shape.w}" height="${shape.h}" rx="${shape.radius}" fill="${shape.fill}" stroke="${shape.stroke}" stroke-width="${shape.strokeWidth}" />`;
      }
      if (shape.kind === 'ellipse') {
        return `<ellipse cx="${shape.x + shape.w / 2}" cy="${shape.y + shape.h / 2}" rx="${shape.w / 2}" ry="${shape.h / 2}" fill="${shape.fill}" stroke="${shape.stroke}" stroke-width="${shape.strokeWidth}" />`;
      }
      if (shape.kind === 'line') {
        return `<line x1="${shape.x1}" y1="${shape.y1}" x2="${shape.x2}" y2="${shape.y2}" stroke="${shape.stroke}" stroke-width="${shape.strokeWidth}" stroke-linecap="round" />`;
      }
      return `<text x="${shape.x}" y="${shape.y}" fill="${shape.fill}" font-family="${shape.fontFamily}, system-ui, sans-serif" font-size="${shape.fontSize}" dominant-baseline="hanging">${escapeXml(shape.text)}</text>`;
    })
    .join('\n  ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${doc.width}" height="${doc.height}" viewBox="0 0 ${doc.width} ${doc.height}">
  <title>${escapeXml(title)}</title>
  <rect width="100%" height="100%" fill="${doc.background}" />
  ${body}
</svg>
`;
}

const escapeXml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
