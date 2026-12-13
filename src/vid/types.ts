export type VidClipKind = 'video' | 'audio' | 'image' | 'midi';

export interface VidTrack {
  id: string;
  name: string;
  muted: boolean;
}
export type VidWave = 'sine' | 'triangle' | 'square' | 'sawtooth';
export type VidInstrument =
  | 'piano'
  | 'electric-piano'
  | 'music-box'
  | 'marimba'
  | 'celesta'
  | 'harpsichord'
  | 'organ'
  | 'strings'
  | 'solo-violin'
  | 'cello'
  | 'choir'
  | 'flute'
  | 'clarinet'
  | 'trumpet'
  | 'brass'
  | 'sax'
  | 'acoustic-bass'
  | 'electric-bass'
  | 'guitar'
  | 'electric-guitar'
  | 'harp'
  | 'synth-lead'
  | 'synth-pad'
  | 'synth-bass'
  | 'synth-pluck'
  | 'theremin'
  | VidWave;

export interface VidMidiNote {
  id: string;
  /** MIDI pitch, 60 = C4. */
  pitch: number;
  /** Seconds relative to the clip start. */
  start: number;
  duration: number;
  /** 0–1. */
  velocity: number;
}

export type VidKeyframeProperty =
  | 'opacity'
  | 'volume'
  | 'x'
  | 'y'
  | 'scale'
  | 'rotation';

export interface VidKeyframe {
  id: string;
  property: VidKeyframeProperty;
  /** Seconds from the clip start. */
  at: number;
  /** 0–1 for opacity/volume, percent for x/y, factor for scale, degrees for rotation. */
  value: number;
}

export interface VidClip {
  id: string;
  kind: VidClipKind;
  name: string;
  /** Data URL of the media file; stays local in the workspace. */
  src: string;
  /** Track this clip sits on; older projects are migrated to the first track. */
  trackId?: string;
  /** Timeline position in seconds. */
  start: number;
  /** Visible length in seconds. */
  duration: number;
  /** 0–1, applied during playback and rendering. */
  volume: number;
  /** 0–1 static layer opacity, used while no opacity keyframes exist. */
  opacity?: number;
  /** Image clips only: uniform scale applied in the preview and export. */
  scale?: number;
  /** Image clips only: horizontal offset in percent of the stage. */
  x?: number;
  /** Image clips only: vertical offset in percent of the stage. */
  y?: number;
  /** Image clips only: clockwise rotation in degrees. */
  rotation?: number;
  /** Property keyframes; they override the static volume/opacity values. */
  keyframes?: VidKeyframe[];
  /** Seconds of fade at the clip start; 0 disables it. */
  fadeIn?: number;
  /** Seconds of fade at the clip end; 0 disables it. */
  fadeOut?: number;
  /** MIDI clips only: notes and the instrument used to play them. */
  notes?: VidMidiNote[];
  /** Named synth preset; falls back to `wave` for older projects. */
  sound?: VidInstrument;
  /** Legacy waveform, kept so older projects still play. */
  wave?: VidWave;
  /** Image clips created from a Pix project or a Canvas document. */
  project?: { app: 'pics' | 'canvas'; fileId: string; updatedAt?: number };
}

export interface VidDoc {
  version: 1;
  width: number;
  height: number;
  background: string;
  tracks: VidTrack[];
  clips: VidClip[];
}

export const VID_DEFAULTS = {
  width: 1280,
  height: 720,
  background: '#000000',
} as const;
