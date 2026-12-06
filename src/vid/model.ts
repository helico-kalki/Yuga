import { createFile, type WorkspaceFile } from '../lib/storage';
import {
  VID_DEFAULTS,
  type VidClip,
  type VidDoc,
  type VidKeyframeProperty,
  type VidTrack,
} from './types';

const trackId = () => `track_${Math.random().toString(36).slice(2, 9)}`;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * Fade envelope at a timeline time. Overlapping fades simply take the lower of
 * both ramps; outside the clip the value is 0.
 */
export function clipFade(clip: VidClip, time: number) {
  const local = time - clip.start;
  if (local < 0 || local > clip.duration) return 0;
  const fadeIn = clamp(clip.fadeIn ?? 0, 0, clip.duration);
  const fadeOut = clamp(clip.fadeOut ?? 0, 0, clip.duration);
  let value = 1;
  if (fadeIn > 0 && local < fadeIn) value = Math.min(value, local / fadeIn);
  if (fadeOut > 0 && local > clip.duration - fadeOut) {
    value = Math.min(value, (clip.duration - local) / fadeOut);
  }
  return clamp(value, 0, 1);
}

const keyframesFor = (clip: VidClip, property: VidKeyframeProperty) =>
  (clip.keyframes ?? [])
    .filter((key) => key.property === property)
    .sort((a, b) => a.at - b.at);

/** Allowed value range for every animatable clip property. */
export const KEYFRAME_RANGE: Record<VidKeyframeProperty, [number, number]> = {
  opacity: [0, 1],
  volume: [0, 1],
  x: [-100, 100],
  y: [-100, 100],
  scale: [0.1, 4],
  rotation: [-180, 180],
};

/** Static value used when a property has no keyframes. */
export function clipPropertyValue(clip: VidClip, property: VidKeyframeProperty) {
  switch (property) {
    case 'volume':
      return clamp(clip.volume, 0, 1);
    case 'opacity':
      return clamp(clip.opacity ?? 1, 0, 1);
    case 'x':
      return clamp(clip.x ?? 0, -100, 100);
    case 'y':
      return clamp(clip.y ?? 0, -100, 100);
    case 'scale':
      return clamp(clip.scale ?? 1, 0.1, 4);
    case 'rotation':
      return clamp(clip.rotation ?? 0, -180, 180);
  }
}

/**
 * Value of a keyframed property at a timeline time. Without keyframes the
 * static clip value is used; outside the keys the first/last value is held.
 */
export function clipValue(
  clip: VidClip,
  property: VidKeyframeProperty,
  time: number,
) {
  const [min, max] = KEYFRAME_RANGE[property];
  const local = clamp(time - clip.start, 0, clip.duration);
  const keys = keyframesFor(clip, property);
  if (!keys.length) return clipPropertyValue(clip, property);
  if (local <= keys[0].at) return clamp(keys[0].value, min, max);
  const last = keys[keys.length - 1];
  if (local >= last.at) return clamp(last.value, min, max);
  for (let index = 1; index < keys.length; index += 1) {
    const a = keys[index - 1];
    const b = keys[index];
    if (local <= b.at) {
      const span = b.at - a.at;
      const t = span > 0 ? (local - a.at) / span : 1;
      return clamp(a.value + (b.value - a.value) * t, min, max);
    }
  }
  return clamp(last.value, min, max);
}

/** Layer opacity: keyframed/static opacity times the fade ramps. */
export const clipAlpha = (clip: VidClip, time: number) =>
  clamp(clipValue(clip, 'opacity', time) * clipFade(clip, time), 0, 1);

/** Audio gain: keyframed/static volume times the fade ramps. */
export const clipGain = (clip: VidClip, time: number) =>
  clamp(clipValue(clip, 'volume', time) * clipFade(clip, time), 0, 1);

/** Breakpoints of the gain envelope, used for Web Audio automation. */
export function clipGainPoints(clip: VidClip) {
  const times = new Set<number>([0, clip.duration]);
  const fadeIn = clamp(clip.fadeIn ?? 0, 0, clip.duration);
  const fadeOut = clamp(clip.fadeOut ?? 0, 0, clip.duration);
  if (fadeIn > 0) times.add(fadeIn);
  if (fadeOut > 0) times.add(clip.duration - fadeOut);
  for (const key of clip.keyframes ?? []) {
    if (key.property === 'volume') times.add(clamp(key.at, 0, clip.duration));
  }
  return [...times]
    .sort((a, b) => a - b)
    .map((at) => ({ at, value: clipGain(clip, clip.start + at) }));
}

/** Clamp fades/keyframes after duration edits and sort the keyframes. */
export function normalizeClip(clip: VidClip): VidClip {
  const duration = Math.max(0.1, clip.duration);
  let fadeIn = clamp(clip.fadeIn ?? 0, 0, duration);
  let fadeOut = clamp(clip.fadeOut ?? 0, 0, duration);
  /* After trimming, keep both ramps from swallowing the whole clip. */
  if (fadeIn + fadeOut > duration) {
    const scale = duration / (fadeIn + fadeOut);
    fadeIn *= scale;
    fadeOut *= scale;
  }
  const keyframes = (clip.keyframes ?? [])
    .map((key) => {
      const [min, max] = KEYFRAME_RANGE[key.property] ?? [0, 1];
      return {
        ...key,
        at: clamp(key.at, 0, duration),
        value: clamp(key.value, min, max),
      };
    })
    .sort((a, b) => a.at - b.at);
  const next: VidClip = {
    ...clip,
    duration,
    fadeIn,
    fadeOut,
    opacity: clamp(clip.opacity ?? 1, 0, 1),
  };
  if (clip.kind === 'image') {
    next.scale = clamp(clip.scale ?? 1, 0.1, 4);
    next.x = clamp(clip.x ?? 0, -100, 100);
    next.y = clamp(clip.y ?? 0, -100, 100);
    next.rotation = clamp(clip.rotation ?? 0, -180, 180);
  }
  if (keyframes.length) next.keyframes = keyframes;
  else delete next.keyframes;
  return next;
}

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
  const clips = doc.clips.map((clip) => {
    const withTrack =
      clip.trackId && tracks.some((track) => track.id === clip.trackId)
        ? clip
        : { ...clip, trackId: tracks[0].id };
    return normalizeClip(withTrack);
  });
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
