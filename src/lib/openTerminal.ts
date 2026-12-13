/**
 * Opens the chat in its own desk tab with `fileId` as context. The caller's
 * tab stays exactly where it is.
 *
 * Every call carries a unique `session` ticket: the desk opens a new tab for a
 * new path, and the terminal starts a new chat session for each handover.
 */
let handoverTicket = 0;

export function openTerminalForFile(
  navigate: (path: string) => void,
  fileId: string | undefined | null,
) {
  if (!fileId) return;
  handoverTicket += 1;
  const ticket = `${Date.now().toString(36)}${handoverTicket}`;
  const path = `/terminal?file=${encodeURIComponent(fileId)}&session=${ticket}`;
  if (window.parent !== window) {
    window.parent.postMessage(
      { type: 'yuga:open-tab', path, title: 'Terminal' },
      window.location.origin,
    );
    return;
  }
  navigate(path);
}
