import { createFile, type WorkspaceFile } from '../lib/storage';
import { PICS_DEFAULTS, type PicsDoc } from './types';

export function createPicsDoc(): PicsDoc {
  return {
    version: 1,
    src: '',
    width: 0,
    height: 0,
    rotate: 0,
    flipX: false,
    flipY: false,
    ...PICS_DEFAULTS,
  };
}

export async function createPicsFile(name = 'Bild'): Promise<WorkspaceFile<PicsDoc>> {
  return createFile<PicsDoc>({
    app: 'kalki',
    name,
    kind: 'pics.image',
    data: createPicsDoc(),
    meta: { hasImage: false },
  });
}

export const picsExcerpt = (doc: PicsDoc) =>
  doc.src ? `${doc.width} × ${doc.height}` : 'Noch kein Bild';
