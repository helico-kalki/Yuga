import type { JSONContent } from '@tiptap/react';
import { createFile, type WorkspaceFile } from '../lib/storage';
import { DEFAULT_PAGE_SETUP, type Doc, type DocMode, type NoteElement } from './types';

export const DOC_FONT = 'Geist';

export function emptyPage(): JSONContent {
  return {
    type: 'doc',
    content: [{ type: 'paragraph' }],
  };
}

export function createDoc(mode: DocMode, palette = 'mono'): Doc {
  const base: Doc = {
    version: 1,
    mode,
    palette,
    page: emptyPage(),
    elements: [],
    connections: [],
    view: { x: 0, y: 0, zoom: 1 },
    defaultFont: DOC_FONT,
    defaultFontSize: 17,
  };
  if (mode === 'page') {
    base.pages = [base.page];
    base.pageSetup = { ...DEFAULT_PAGE_SETUP };
  }
  return base;
}

/** Sheets of a text document; old docs without `pages` get their one page. */
export function docPages(doc: Doc): JSONContent[] {
  if (doc.pages && doc.pages.length) return doc.pages;
  return [doc.page];
}

export async function createDocFile(
  mode: DocMode,
  title = mode === 'page' ? 'Doc' : 'Canvas',
  palette = 'mono',
): Promise<WorkspaceFile<Doc>> {
  const data = createDoc(mode, palette);
  return createFile<Doc>({
    app: mode === 'page' ? 'text' : 'canvas',
    name: title,
    kind: mode === 'page' ? 'text.page' : 'canvas.doc',
    data,
    meta: { excerpt: '', mode },
  });
}

export function textOfNode(node: JSONContent): string {
  if (!node) return '';
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'canvasBlock') {
    const elements = (node.attrs?.elements ?? []) as { type?: string; text?: string }[];
    return elements
      .filter((element) => element.type === 'note' && element.text)
      .map((element) => element.text)
      .join('\n');
  }
  const children = (node.content ?? []).map(textOfNode).join(
    node.type === 'paragraph' || node.type === 'heading' ? '\n' : '',
  );
  return children;
}

export function docExcerpt(doc: Doc, limit = 180): string {
  if (doc.mode === 'page') {
    const text = docPages(doc)
      .map((page) => textOfNode(page))
      .join('\n')
      .replace(/\n+/g, ' ')
      .trim();
    return text.slice(0, limit);
  }
  return doc.elements
    .filter((e): e is NoteElement => e.type === 'note')
    .map((e) => e.text)
    .join(' · ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit);
}

export function pageWords(doc: Doc): number {
  const text = docPages(doc).map((page) => textOfNode(page)).join(' ').trim();
  if (!text) return 0;
  return text.split(/\s+/).length;
}

/* ------------------------------------------------------------------ */
/* Markdown export                                                    */
/* ------------------------------------------------------------------ */

export function pageToMarkdown(node: JSONContent, depth = 0): string {
  if (!node) return '';
  const inline = (n: JSONContent): string => {
    if (n.type === 'text') {
      let t = n.text ?? '';
      const marks = n.marks ?? [];
      for (const m of marks) {
        if (m.type === 'bold') t = `**${t}**`;
        else if (m.type === 'italic') t = `*${t}*`;
        else if (m.type === 'strike') t = `~~${t}~~`;
        else if (m.type === 'code') t = '`' + t + '`';
        else if (m.type === 'link') t = `[${t}](${m.attrs?.href ?? ''})`;
        else if (m.type === 'underline') t = `<u>${t}</u>`;
      }
      return t;
    }
    return (n.content ?? []).map(inline).join('');
  };

  const children = node.content ?? [];
  switch (node.type) {
    case 'doc':
      return children.map((c) => pageToMarkdown(c, depth)).join('\n\n');
    case 'heading': {
      const level = Number(node.attrs?.level ?? 1);
      return `${'#'.repeat(level)} ${inline(node)}`;
    }
    case 'paragraph':
      return inline(node);
    case 'bulletList':
      return children.map((c) => pageToMarkdown(c, depth + 1)).join('\n');
    case 'orderedList':
      return children
        .map((c, i) => `${i + 1}. ${pageToMarkdown(c, depth + 1).replace(/^- /, '')}`)
        .join('\n');
    case 'listItem':
      return `${'  '.repeat(Math.max(0, depth - 1))}- ${children
        .map((c) => pageToMarkdown(c, depth))
        .join('\n')}`;
    case 'blockquote':
      return children
        .map((c) => pageToMarkdown(c, depth).replace(/^/gm, '> '))
        .join('\n');
    case 'codeBlock':
      return '```' + (node.attrs?.language ?? '') + '\n' + inline(node) + '\n```';
    case 'horizontalRule':
      return '---';
    case 'image':
      return `![${node.attrs?.alt ?? ''}](${node.attrs?.src ?? ''})`;
    case 'table': {
      const rows = children.map((row) =>
        (row.content ?? []).map((cell) => inline(cell)).join(' | '),
      );
      if (!rows.length) return '';
      return [rows[0], rows[0].replace(/[^|]/g, '-'), ...rows.slice(1)].join('\n');
    }
    case 'canvasBlock': {
      const elements = (node.attrs?.elements ?? []) as { type?: string; text?: string }[];
      const notes = elements
        .filter((element) => element.type === 'note' && element.text)
        .map((element) => `> ${element.text}`);
      return notes.length ? notes.join('\n') : '<!-- Canvas -->';
    }
    default:
      return children.map((c) => pageToMarkdown(c, depth)).join('\n');
  }
}

export function docTitleFromFile(file: WorkspaceFile<Doc>) {
  return file.name || 'Dokument';
}
