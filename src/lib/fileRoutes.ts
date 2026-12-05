import type { WorkspaceFile } from './storage';

/** The one place that maps a workspace file to its editor route. */
export function filePath(file: WorkspaceFile): string | null {
  switch (file.app) {
    case 'gita':
      return `/notes/${file.id}`;
    case 'stage':
      return `/stage/${file.id}`;
    case 'rama':
      return `/math/${file.id}`;
    case 'kalki':
      return `/pics/${file.id}`;
    case 'surya':
      return `/vector/${file.id}`;
    default:
      return null;
  }
}
