import { createFile, type WorkspaceFile } from '../lib/storage';
import {
  VID_DEFAULTS,
  type VidClip,
  type VidDoc,
  type VidKeyframeProperty,
  type VidScaleMode,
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
  if (clip.kind === 'image' || clip.kind === 'video' || clip.kind === 'text') {
    next.scale = clamp(clip.scale ?? 1, 0.1, 4);
    next.x = clamp(clip.x ?? 0, -100, 100);
    next.y = clamp(clip.y ?? 0, -100, 100);
    next.rotation = clamp(clip.rotation ?? 0, -180, 180);
  }
  if (clip.kind === 'video' || clip.kind === 'audio') {
    next.inPoint = Math.max(0, clip.inPoint ?? 0);
    next.speed = clamp(clip.speed ?? 1, 0.25, 4);
  } else {
    delete next.inPoint;
    delete next.speed;
  }
  if (clip.kind === 'video' || clip.kind === 'image') {
    next.brightness = clamp(clip.brightness ?? 1, 0.2, 3);
    next.contrast = clamp(clip.contrast ?? 1, 0.2, 3);
    next.saturation = clamp(clip.saturation ?? 1, 0, 3);
    next.hue = clamp(clip.hue ?? 0, -180, 180);
  } else {
    delete next.brightness;
    delete next.contrast;
    delete next.saturation;
    delete next.hue;
  }
  if (keyframes.length) next.keyframes = keyframes;
  else delete next.keyframes;
  return next;
}

export function createTrack(name = 'Track 1'): VidTrack {
  return { id: trackId(), name, muted: false, volume: 1, pan: 0, solo: false };
}

/** Tempo, time signature and grid helpers; missing fields fall back to 120 BPM 4/4. */
export const bpmOf = (doc: VidDoc) =>
  clamp(Number(doc.bpm) || 120, 20, 300);
export const beatsPerBarOf = (doc: VidDoc) =>
  clamp(Math.round(Number(doc.beatsPerBar) || 4), 1, 16);
export const beatUnitOf = (doc: VidDoc) => {
  const unit = Number(doc.beatUnit);
  return [2, 4, 8, 16].includes(unit) ? unit : 4;
};
/** One quarter note in seconds. */
export const quarterSeconds = (doc: VidDoc) => 60 / bpmOf(doc);
/** One beat of the time signature in seconds. */
export const beatSeconds = (doc: VidDoc) =>
  quarterSeconds(doc) * (4 / beatUnitOf(doc));
/** One bar in seconds. */
export const barSeconds = (doc: VidDoc) =>
  beatSeconds(doc) * beatsPerBarOf(doc);
/** One 16th note in seconds. */
export const stepSeconds = (doc: VidDoc) => quarterSeconds(doc) / 4;
/** Number of 16th steps in one bar. */
export const stepsPerBarOf = (doc: VidDoc) =>
  Math.max(1, Math.round(beatsPerBarOf(doc) * (16 / beatUnitOf(doc))));

export const DEFAULT_KEY = 'C';
export const KEYS = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;
const KEY_PITCH_CLASS: Record<string, number> = {
  C: 0,
  'C#': 1,
  D: 2,
  'D#': 3,
  E: 4,
  F: 5,
  'F#': 6,
  G: 7,
  'G#': 8,
  A: 9,
  'A#': 10,
  B: 11,
};
export const keyPitchClass = (doc: VidDoc) =>
  KEY_PITCH_CLASS[(doc.key ?? DEFAULT_KEY).toUpperCase()] ?? 0;

/** Pitch classes of the selected key and scale; empty when the scale is off. */
export function scalePitchClasses(doc: VidDoc): Set<number> {
  const mode: VidScaleMode = doc.scale ?? 'off';
  if (mode === 'off') return new Set();
  const steps = mode === 'minor' ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  const root = keyPitchClass(doc);
  return new Set(steps.map((step) => (root + step) % 12));
}

/** Track that decides whether a clip makes sound (mute and solo). */
export function trackAudible(doc: VidDoc, clip: VidClip) {
  const track = doc.tracks.find((item) => item.id === clip.trackId);
  if (!track) return true;
  const anySolo = doc.tracks.some((item) => item.solo);
  if (anySolo) return !!track.solo;
  return !track.muted;
}

/** Track gain multiplied onto the clip gain; 0 when the track is silent. */
export function trackGain(doc: VidDoc, clip: VidClip) {
  if (!trackAudible(doc, clip)) return 0;
  const track = doc.tracks.find((item) => item.id === clip.trackId);
  return clamp(track?.volume ?? 1, 0, 2);
}

export function trackPan(doc: VidDoc, clip: VidClip) {
  const track = doc.tracks.find((item) => item.id === clip.trackId);
  return clamp(track?.pan ?? 0, -1, 1);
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

export async function createVidFile(name = 'Track'): Promise<WorkspaceFile<VidDoc>> {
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
