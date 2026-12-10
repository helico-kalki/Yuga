import { createFile, type WorkspaceFile } from '../lib/storage';
import { languageForFile, languageById } from './languages';

export interface CodeDoc {
  version: 1;
  language: string;
  content: string;
}

export const DEFAULT_CODE_NAME = 'main.py';

export function createCodeDoc(name = DEFAULT_CODE_NAME): CodeDoc {
  return { version: 1, language: languageForFile(name).id, content: '' };
}

export async function createCodeFile(name = DEFAULT_CODE_NAME): Promise<WorkspaceFile<CodeDoc>> {
  return createFile<CodeDoc>({
    app: 'code',
    name,
    kind: 'code.file',
    data: createCodeDoc(name),
  });
}

/** Older or hand-imported records may miss fields; fill them in. */
export function normalizeCodeDoc(doc: Partial<CodeDoc> | null | undefined): CodeDoc {
  if (!doc) return createCodeDoc();
  return {
    version: 1,
    language: languageById(typeof doc.language === 'string' ? doc.language : undefined).id,
    content: typeof doc.content === 'string' ? doc.content : '',
  };
}

export const codeExcerpt = (doc: CodeDoc) => {
  const lines = doc.content ? doc.content.split('\n').length : 0;
  const language = languageById(doc.language).label;
  return `${language} · ${lines} ${lines === 1 ? 'line' : 'lines'}`;
};
