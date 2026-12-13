/** Clipboard helpers that also work when the async API is unavailable. */
export async function copyText(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const node = document.createElement('textarea');
    node.value = text;
    node.setAttribute('readonly', '');
    node.style.position = 'fixed';
    node.style.opacity = '0';
    document.body.appendChild(node);
    node.select();
    const ok = document.execCommand('copy');
    node.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Null means the browser refused or the clipboard was unreadable. */
export async function readClipboard(): Promise<string | null> {
  try {
    return await navigator.clipboard.readText();
  } catch {
    /* Some browsers only offer the item based read method. */
  }
  try {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      if (item.types.includes('text/plain')) {
        return await (await item.getType('text/plain')).text();
      }
    }
  } catch {
    /* blocked by permissions */
  }
  return null;
}

/** Text currently selected on the page, if any. */
export function selectedText(): string {
  return window.getSelection()?.toString() ?? '';
}
