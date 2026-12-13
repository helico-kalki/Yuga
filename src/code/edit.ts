import { getFile, putFile } from '../lib/storage';
import { normalizeCodeDoc, type CodeDoc } from './model';

export const FILE_EDITED_EVENT = 'yuga:file-edited';
const CHANNEL = 'yuga:file-edited';

/** The last fenced block in an answer is the file the model proposes. */
export function extractAnswerCode(text: string): string | null {
  const blocks = [...text.matchAll(/```[a-zA-Z0-9+#_-]*\n([\s\S]*?)```/g)];
  if (!blocks.length) return null;
  return blocks[blocks.length - 1][1].replace(/\n$/, '');
}

/**
 * Writes an AI answer into a code file. The editor reacts to the event, so a
 * side-by-side terminal updates the open buffer without a reload.
 */
export async function applyCodeEdit(fileId: string, content: string): Promise<boolean> {
  const file = await getFile<CodeDoc>(fileId);
  if (!file || file.app !== 'code') return false;
  const data: CodeDoc = { ...normalizeCodeDoc(file.data), content };
  await putFile({ ...file, data });
  const detail = { id: fileId, content };
  window.dispatchEvent(new CustomEvent(FILE_EDITED_EVENT, { detail }));
  try {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage(detail);
    channel.close();
  } catch {
    /* older browsers: the same-document event still reaches open editors */
  }
  return true;
}
