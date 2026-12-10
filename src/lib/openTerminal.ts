/**
 * Opens the chat in its own desk tab with `fileId` as context. The caller's
 * tab stays exactly where it is.
 */
export function openTerminalForFile(
  navigate: (path: string) => void,
  fileId: string | undefined | null,
) {
  if (!fileId) return;
  const path = `/terminal?file=${encodeURIComponent(fileId)}`;
  if (window.parent !== window) {
    window.parent.postMessage(
      { type: 'yuga:open-tab', path, title: 'Terminal' },
      window.location.origin,
    );
    return;
  }
  navigate(path);
}
