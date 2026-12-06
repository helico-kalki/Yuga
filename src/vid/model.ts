import { createFile, type WorkspaceFile } from '../lib/storage';
import { VID_DEFAULTS, type VidDoc, type VidTrack } from './types';

const trackId = () => `track_${Math.random().toString(36).slice(2, 9)}`;

export function createTrack(name = 'Track 1'): VidTrack {
  return { id: trackId(), name, muted: false };
}

export function createVidDoc(): VidDoc {
  return {
    version: 1,
    ...VID_DEFAULTS,
    tracks: [createTrack()],
    clips: [],
  };
}

/** Give projects from before multi-track editing a usable first track. */
export function normalizeVidDoc(doc: VidDoc): VidDoc {
  const tracks = doc.tracks?.length ? doc.tracks : [createTrack()];
  const clips = doc.clips.map((clip) =>
    clip.trackId && tracks.some((track) => track.id === clip.trackId)
      ? clip
      : { ...clip, trackId: tracks[0].id },
  );
  return { ...doc, tracks, clips };
}

export async function createVidFile(name = 'Video'): Promise<WorkspaceFile<VidDoc>> {
  return createFile<VidDoc>({
    app: 'vid',
    name,
    kind: 'vid.project',
    data: createVidDoc(),
    meta: { clips: 0 },
  });
}

export const vidExcerpt = (doc: VidDoc) =>
  `${doc.clips.length} clips · ${doc.tracks?.length ?? 1} tracks`;
