import type { WorkspaceFile } from './storage';

/** The one place that maps a workspace file to its editor route. */
export function filePath(file: WorkspaceFile): string | null {
  switch (file.app) {
    case 'text':
      return `/text/${file.id}`;
    case 'canvas':
      return `/canvas/${file.id}`;
    case 'stage':
      return `/stage/${file.id}`;
    case 'math':
      return `/math/${file.id}`;
    case 'vid':
      return `/vid/${file.id}`;
    case 'pics':
      return `/pix/${file.id}`;
    case 'vector':
      return `/vector/${file.id}`;
    default:
      return null;
  }
}
