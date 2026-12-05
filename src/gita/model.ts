import type { JSONContent } from '@tiptap/react';
import { createFile, type WorkspaceFile } from '../lib/storage';
import { paletteById } from '../lib/palettes';
import { uid } from '../lib/utils';
import type { GitaDoc, GitaMode, NoteElement } from './types';

export const GITA_FONT = 'Inter';

export function emptyPage(): JSONContent {
  return {
    type: 'doc',
    content: [{ type: 'paragraph' }],
  };
}

export function createGitaDoc(mode: GitaMode): GitaDoc {
  const base: GitaDoc = {
    version: 1,
    mode,
    palette: 'paper',
    page: emptyPage(),
    elements: [],
    connections: [],
    view: { x: 0, y: 0, zoom: 1 },
    defaultFont: GITA_FONT,
    defaultFontSize: 17,
  };
  if (mode === 'canvas') {
    const p = paletteById('paper');
    const a: NoteElement = {
      id: uid('n_'),
      type: 'note',
      x: 120,
      y: 150,
      w: 330,
      h: 168,
      text: 'Ein Gedanke,\nder Platz bekommt.',
      fontSize: 38,
      fontFamily: 'Instrument Serif',
      color: p.ink,
      fill: p.surface,
      radius: 18,
      padding: 26,
      align: 'left',
      bold: false,
      italic: false,
      border: true,
    };
    const b: NoteElement = {
      id: uid('n_'),
      type: 'note',
      x: 530,
      y: 330,
      w: 250,
      h: 116,
      text: 'Doppelklick zum Schreiben. Ziehen zum Ordnen. Verbinden für Zusammenhang.',
      fontSize: 15,
      fontFamily: GITA_FONT,
      color: p.ink,
      fill: 'transparent',
      radius: 12,
      padding: 12,
      align: 'left',
      bold: false,
      italic: false,
      border: false,
    };
    base.elements = [
      a,
      b,
      {
        id: uid('l_'),
        type: 'line',
        x: a.x + a.w,
        y: a.y + a.h - 12,
        w: b.x + 20 - (a.x + a.w),
        h: b.y + 42 - (a.y + a.h - 12),
        color: p.accent,
        width: 1.6,
        dashed: false,
        startArrow: false,
        endArrow: true,
        curve: 0.4,
      },
      {
        id: uid('s_'),
        type: 'stroke',
        x: 108,
        y: 336,
        w: 132,
        h: 44,
        color: p.accent,
        size: 5,
        mode: 'pen',
        alpha: 1,
        points: [
          [0, 22],
          [18, 8],
          [34, 30],
          [56, 10],
          [78, 32],
          [100, 6],
          [126, 26],
        ],
      },
    ];
    base.connections = [];
  }
  return base;
}

export async function createGitaFile(
  mode: GitaMode,
  title = mode === 'page' ? 'Unbenannt' : 'Unbenannter Canvas',
): Promise<WorkspaceFile<GitaDoc>> {
  const data = createGitaDoc(mode);
  return createFile<GitaDoc>({
    app: 'gita',
    name: title,
    kind: mode === 'page' ? 'gita.page' : 'gita.canvas',
    data,
    meta: { excerpt: '', mode },
  });
}

export function textOfNode(node: JSONContent): string {
  if (!node) return '';
  if (node.type === 'text') return node.text ?? '';
  const children = (node.content ?? []).map(textOfNode).join(
    node.type === 'paragraph' || node.type === 'heading' ? '\n' : '',
  );
  return children;
}

export function docExcerpt(doc: GitaDoc, limit = 180): string {
  if (doc.mode === 'page') {
    const text = textOfNode(doc.page).replace(/\n+/g, ' ').trim();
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

export function pageWords(doc: GitaDoc): number {
  const text = textOfNode(doc.page).trim();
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
    default:
      return children.map((c) => pageToMarkdown(c, depth)).join('\n');
  }
}

export function docTitleFromFile(file: WorkspaceFile<GitaDoc>) {
  return file.name || 'Gita';
}
