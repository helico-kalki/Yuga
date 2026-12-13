/**
 * Imports files that were not made by Yuga: pixel images go to Pix, videos to
 * Trax and DOCX/ODT/PDF documents to Dox. Everything stays local.
 */

import { createDoc, emptyPage } from '../docs/model';
import type { Doc } from '../docs/types';
import { createPicsDoc } from '../pics/model';
import type { PicsDoc } from '../pics/types';
import { createVidDoc } from '../vid/model';
import type { VidDoc } from '../vid/types';

export type ImportKind = 'json' | 'image' | 'video' | 'docx' | 'odt' | 'pdf' | 'unsupported';

const IMAGE_TYPES = /\.(png|jpe?g|gif|webp|bmp|avif|ico)$/i;
const VIDEO_TYPES = /\.(mp4|webm|mov|m4v|avi|mkv|ogv|mpg|mpeg)$/i;

export function importKindOf(file: File): ImportKind {
  const name = file.name.toLowerCase();
  if (name.endsWith('.json') || file.type === 'application/json') return 'json';
  if (IMAGE_TYPES.test(name) || file.type.startsWith('image/')) return 'image';
  if (VIDEO_TYPES.test(name) || file.type.startsWith('video/')) return 'video';
  if (name.endsWith('.docx')) return 'docx';
  if (name.endsWith('.odt')) return 'odt';
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return 'pdf';
  return 'unsupported';
}

const baseName = (name: string) => name.replace(/\.[^.]+$/, '') || 'Import';

/* ------------------------------------------------------------------ */
/* Images → Pix                                                       */
/* ------------------------------------------------------------------ */

const readDataUrl = (file: File | Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const imageSize = (src: string) =>
  new Promise<{ width: number; height: number }>((resolve) => {
    const image = new Image();
    image.onload = () =>
      resolve({ width: image.naturalWidth || 1, height: image.naturalHeight || 1 });
    image.onerror = () => resolve({ width: 1, height: 1 });
    image.src = src;
  });

export async function imageToPics(file: File) {
  const src = await readDataUrl(file);
  const size = await imageSize(src);
  const data: PicsDoc = {
    ...createPicsDoc(),
    src,
    width: size.width,
    height: size.height,
  };
  return { name: baseName(file.name), data };
}

/* ------------------------------------------------------------------ */
/* Video → Trax                                                       */
/* ------------------------------------------------------------------ */

const videoDuration = (src: string) =>
  new Promise<number>((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    const done = (value: number) => resolve(Number.isFinite(value) && value > 0 ? value : 5);
    video.onloadedmetadata = () => done(video.duration);
    video.onerror = () => done(5);
    video.src = src;
  });

export async function videoToVid(file: File) {
  const src = await readDataUrl(file);
  const duration = await videoDuration(src);
  const data: VidDoc = createVidDoc();
  data.width = 1280;
  data.height = 720;
  data.clips = [
    {
      id: `clip_${Math.random().toString(36).slice(2, 9)}`,
      kind: 'video',
      name: file.name,
      src,
      trackId: data.tracks[0].id,
      start: 0,
      duration: Math.max(0.5, duration),
      volume: 1,
      opacity: 1,
      fadeIn: 0,
      fadeOut: 0,
    },
  ];
  return { name: baseName(file.name), data };
}

/* ------------------------------------------------------------------ */
/* ZIP readers for DOCX and ODT                                       */
/* ------------------------------------------------------------------ */

/** Reads one entry from a ZIP buffer; `deflate-raw` covers Office files. */
async function readZipEntry(buffer: ArrayBuffer, entryName: string) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  /* Find the end-of-central-directory record (scan backwards). */
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 66000); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Not a ZIP file');
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  for (let index = 0; index < count; index += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = new TextDecoder().decode(
      bytes.subarray(offset + 46, offset + 46 + nameLength),
    );
    if (name === entryName) {
      const localName = view.getUint16(localOffset + 26, true);
      const localExtra = view.getUint16(localOffset + 28, true);
      const start = localOffset + 30 + localName + localExtra;
      const data = bytes.subarray(start, start + compressedSize);
      if (method === 0) return new TextDecoder().decode(data);
      if (method !== 8) throw new Error('Unsupported ZIP compression');
      const stream = new DecompressionStream('deflate-raw');
      const writer = stream.writable.getWriter();
      void writer.write(data);
      void writer.close();
      return await new Response(stream.readable).text();
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error(`Missing ${entryName}`);
}

const XML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

const decodeXml = (text: string) =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (whole, name: string) => XML_ENTITIES[name] ?? whole);

/** Splits XML paragraphs into plain text, one entry per paragraph. */
function paragraphsFromXml(xml: string, paragraphTag: string) {
  const paragraphs = [...xml.matchAll(new RegExp(`<${paragraphTag}[\\s>][\\s\\S]*?</${paragraphTag}>`, 'g'))];
  return paragraphs
    .map((match) =>
      decodeXml(
        [...match[0].matchAll(/<(?:w:t|text:span|text:p|text:h)[^>]*>([\s\S]*?)<\/(?:w:t|text:span|text:p|text:h)>/g)]
          .map((piece) => piece[1])
          .join('')
          .replace(/<[^>]+>/g, ''),
      ).trim(),
    )
    .filter((line, index, all) => line || (index > 0 && all[index - 1]));
}

const paragraphToNode = (text: string) => ({
  type: 'paragraph',
  ...(text ? { content: [{ type: 'text', text }] } : {}),
});

const linesToPage = (lines: string[]) => ({
  type: 'doc',
  content: lines.length ? lines.map(paragraphToNode) : [paragraphToNode('')],
});

function buildDoc(pages: string[][], title: string): Doc {
  const doc = createDoc('page');
  const jsonPages = (pages.length ? pages : [['']]).map(linesToPage);
  doc.pages = jsonPages;
  doc.page = jsonPages[0] ?? emptyPage();
  doc.elements = [];
  doc.connections = [];
  void title;
  return doc;
}

export async function docxToDoc(file: File) {
  const xml = await readZipEntry(await file.arrayBuffer(), 'word/document.xml');
  const paragraphs = paragraphsFromXml(xml, 'w:p');
  return { name: baseName(file.name), data: buildDoc([paragraphs], file.name) };
}

export async function odtToDoc(file: File) {
  const xml = await readZipEntry(await file.arrayBuffer(), 'content.xml');
  const paragraphs = paragraphsFromXml(xml, 'text:p');
  return { name: baseName(file.name), data: buildDoc([paragraphs], file.name) };
}

/* ------------------------------------------------------------------ */
/* PDF → Dox (text per page)                                          */
/* ------------------------------------------------------------------ */

export async function pdfToDoc(file: File) {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const pdf = await task.promise;
  const pages: string[][] = [];
  try {
    for (let index = 1; index <= pdf.numPages; index += 1) {
      const page = await pdf.getPage(index);
      const content = await page.getTextContent();
      const lines: string[] = [];
      let current = '';
      for (const item of content.items) {
        if (!('str' in item)) continue;
        current += item.str;
        if (item.hasEOL) {
          if (current.trim()) lines.push(current.trim());
          current = '';
        } else {
          current += ' ';
        }
      }
      if (current.trim()) lines.push(current.trim());
      pages.push(lines);
    }
  } finally {
    await task.destroy();
  }
  return { name: baseName(file.name), data: buildDoc(pages, file.name) };
}
