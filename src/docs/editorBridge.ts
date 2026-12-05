import type { Editor } from '@tiptap/react';

let current: Editor | null = null;

export function setPageEditor(editor: Editor | null) {
  current = editor;
}

export function getPageEditor() {
  return current;
}
