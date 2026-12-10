import type { Extension } from '@codemirror/state';
import { StreamLanguage } from '@codemirror/language';

/**
 * The language packs the Code app ships with. Each pack is a lazy chunk:
 * only the syntax support for the languages actually opened is fetched.
 * Packs can be switched off in the Extensions panel, like disabling an
 * extension in a desktop editor.
 */
export interface CodeLanguage {
  id: string;
  label: string;
  pack: string;
  extensions: string[];
  /** Line comment prefix used by the toggle-comment command. */
  comment: string;
  load: () => Promise<Extension>;
}

const none = async (): Promise<Extension> => [];

const legacy = <T,>(
  loader: () => Promise<T>,
  pick: (mode: T) => Parameters<typeof StreamLanguage.define>[0],
) => () => loader().then((mode) => StreamLanguage.define(pick(mode)) as Extension);

export const CODE_LANGUAGES: CodeLanguage[] = [
  {
    id: 'python',
    label: 'Python',
    pack: 'Python',
    extensions: ['py', 'pyw', 'pyi'],
    comment: '#',
    load: () => import('@codemirror/lang-python').then((m) => m.python()),
  },
  {
    id: 'javascript',
    label: 'JavaScript',
    pack: 'JavaScript / TypeScript',
    extensions: ['js', 'mjs', 'cjs', 'jsx'],
    comment: '//',
    load: () => import('@codemirror/lang-javascript').then((m) => m.javascript({ jsx: true })),
  },
  {
    id: 'typescript',
    label: 'TypeScript',
    pack: 'JavaScript / TypeScript',
    extensions: ['ts', 'mts', 'cts', 'tsx'],
    comment: '//',
    load: () => import('@codemirror/lang-javascript').then((m) => m.javascript({ typescript: true, jsx: true })),
  },
  {
    id: 'dart',
    label: 'Dart',
    pack: 'Dart',
    extensions: ['dart'],
    comment: '//',
    load: legacy(() => import('@codemirror/legacy-modes/mode/clike'), (m) => m.dart),
  },
  {
    id: 'html',
    label: 'HTML',
    pack: 'HTML',
    extensions: ['html', 'htm', 'vue', 'svelte'],
    comment: '<!--',
    load: () => import('@codemirror/lang-html').then((m) => m.html()),
  },
  {
    id: 'css',
    label: 'CSS',
    pack: 'CSS',
    extensions: ['css', 'scss', 'less'],
    comment: '/*',
    load: () => import('@codemirror/lang-css').then((m) => m.css()),
  },
  {
    id: 'json',
    label: 'JSON',
    pack: 'JSON',
    extensions: ['json', 'jsonc', 'webmanifest'],
    comment: '//',
    load: () => import('@codemirror/lang-json').then((m) => m.json()),
  },
  {
    id: 'markdown',
    label: 'Markdown',
    pack: 'Markdown',
    extensions: ['md', 'markdown', 'mdx'],
    comment: '<!--',
    load: () => import('@codemirror/lang-markdown').then((m) => m.markdown()),
  },
  {
    id: 'yaml',
    label: 'YAML',
    pack: 'YAML',
    extensions: ['yml', 'yaml'],
    comment: '#',
    load: legacy(() => import('@codemirror/legacy-modes/mode/yaml'), (m) => m.yaml),
  },
  {
    id: 'shell',
    label: 'Shell',
    pack: 'Shell',
    extensions: ['sh', 'bash', 'zsh', 'fish'],
    comment: '#',
    load: legacy(() => import('@codemirror/legacy-modes/mode/shell'), (m) => m.shell),
  },
  {
    id: 'sql',
    label: 'SQL',
    pack: 'SQL',
    extensions: ['sql'],
    comment: '--',
    load: () => import('@codemirror/lang-sql').then((m) => m.sql()),
  },
  {
    id: 'go',
    label: 'Go',
    pack: 'Go',
    extensions: ['go'],
    comment: '//',
    load: () => import('@codemirror/lang-go').then((m) => m.go()),
  },
  {
    id: 'rust',
    label: 'Rust',
    pack: 'Rust',
    extensions: ['rs'],
    comment: '//',
    load: () => import('@codemirror/lang-rust').then((m) => m.rust()),
  },
  {
    id: 'java',
    label: 'Java',
    pack: 'Java',
    extensions: ['java'],
    comment: '//',
    load: () => import('@codemirror/lang-java').then((m) => m.java()),
  },
  {
    id: 'kotlin',
    label: 'Kotlin',
    pack: 'Kotlin',
    extensions: ['kt', 'kts'],
    comment: '//',
    load: legacy(() => import('@codemirror/legacy-modes/mode/clike'), (m) => m.kotlin),
  },
  {
    id: 'csharp',
    label: 'C#',
    pack: 'C#',
    extensions: ['cs'],
    comment: '//',
    load: legacy(() => import('@codemirror/legacy-modes/mode/clike'), (m) => m.csharp),
  },
  {
    id: 'cpp',
    label: 'C / C++',
    pack: 'C / C++',
    extensions: ['c', 'h', 'cpp', 'cc', 'hpp', 'cxx'],
    comment: '//',
    load: () => import('@codemirror/lang-cpp').then((m) => m.cpp()),
  },
  {
    id: 'php',
    label: 'PHP',
    pack: 'PHP',
    extensions: ['php'],
    comment: '//',
    load: () => import('@codemirror/lang-php').then((m) => m.php()),
  },
  {
    id: 'ruby',
    label: 'Ruby',
    pack: 'Ruby',
    extensions: ['rb'],
    comment: '#',
    load: legacy(() => import('@codemirror/legacy-modes/mode/ruby'), (m) => m.ruby),
  },
  {
    id: 'swift',
    label: 'Swift',
    pack: 'Swift',
    extensions: ['swift'],
    comment: '//',
    load: legacy(() => import('@codemirror/legacy-modes/mode/swift'), (m) => m.swift),
  },
  {
    id: 'xml',
    label: 'XML',
    pack: 'XML',
    extensions: ['xml', 'svg', 'plist'],
    comment: '<!--',
    load: () => import('@codemirror/lang-xml').then((m) => m.xml()),
  },
  {
    id: 'plaintext',
    label: 'Plain Text',
    pack: 'Plain Text',
    extensions: ['txt', 'log', 'env', 'gitignore'],
    comment: '',
    load: none,
  },
];

export const PLAIN_TEXT = CODE_LANGUAGES[CODE_LANGUAGES.length - 1];

export const languageById = (id: string | undefined) =>
  CODE_LANGUAGES.find((language) => language.id === id) ?? PLAIN_TEXT;

/** Extension of a file name, lower case, without the dot. */
export function fileExtension(name: string): string {
  const base = name.split('/').pop() ?? name;
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

export function languageForFile(name: string): CodeLanguage {
  const ext = fileExtension(name);
  if (!ext) return PLAIN_TEXT;
  return CODE_LANGUAGES.find((language) => language.extensions.includes(ext)) ?? PLAIN_TEXT;
}

/** One entry per pack, for the Extensions panel. */
export const LANGUAGE_PACKS = Array.from(
  CODE_LANGUAGES.reduce((packs, language) => {
    const existing = packs.get(language.pack);
    if (existing) existing.languages.push(language);
    else packs.set(language.pack, { name: language.pack, languages: [language] });
    return packs;
  }, new Map<string, { name: string; languages: CodeLanguage[] }>()),
).map(([, pack]) => pack);
