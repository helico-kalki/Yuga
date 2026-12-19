export type VidClipKind = 'video' | 'audio' | 'image' | 'midi' | 'text';

export interface VidTrack {
  id: string;
  name: string;
  muted: boolean;
  /** Linear gain, 0–2; missing means 1. */
  volume?: number;
  /** Stereo pan, -1 (left) to 1 (right); missing means 0. */
  pan?: number;
  solo?: boolean;
}
export type VidWave = 'sine' | 'triangle' | 'square' | 'sawtooth';
/** Sound library id; unknown ids fall back to the triangle preset. */
export type VidInstrument = string;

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

export type VidMidiFilterType = 'lowpass' | 'highpass' | 'bandpass';

export interface VidMidiEffects {
  master: { gain: number; drive: number };
  distortion: { on: boolean; drive: number; mix: number };
  bitcrush: { on: boolean; amount: number; mix: number };
  sidechain: { on: boolean; rate: number; depth: number };
  chorus: { on: boolean; rate: number; depth: number; mix: number };
  flanger: { on: boolean; rate: number; depth: number; feedback: number; mix: number };
  reverb: { on: boolean; size: number; mix: number };
  delay: { on: boolean; time: number; feedback: number; mix: number };
  autotune: { on: boolean; speed: number; strength: number };
  filter: { on: boolean; type: VidMidiFilterType; cutoff: number; resonance: number };
  compressor: {
    on: boolean;
    threshold: number;
    ratio: number;
    attack: number;
    release: number;
    makeup: number;
  };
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
  /** Trim offset (in-point) into the source media in seconds. */
  inPoint?: number;
  /** Playback speed for video and audio clips; missing means 1. */
  speed?: number;
  /** Fit of image and video inside the stage; missing means contain. */
  fit?: 'contain' | 'cover';
  /** Colour grading for image and video; missing values mean neutral. */
  brightness?: number;
  contrast?: number;
  saturation?: number;
  hue?: number;
  /** Text clips only: the shown title. */
  text?: string;
  fontSize?: number;
  color?: string;
  /** Text clip background colour; 'transparent' disables the box. */
  background?: string;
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
  /** MIDI clips only: clip effect chain, missing values use the defaults. */
  effects?: Partial<VidMidiEffects>;
  /** Legacy waveform, kept so older projects still play. */
  wave?: VidWave;
  /** Image clips created from a Pix project or a Canvas document. */
  project?: { app: 'pics' | 'canvas'; fileId: string; updatedAt?: number };
}

export interface VidFavorites {
  /** Sound-library kit names in English, in favorite order. */
  kits?: string[];
  /** MIDI effect ids, in favorite order. */
  effects?: string[];
}

export interface VidLoop {
  start: number;
  end: number;
  on: boolean;
}

export type VidScaleMode = 'off' | 'major' | 'minor';

export interface VidDoc {
  version: 1;
  width: number;
  height: number;
  background: string;
  tracks: VidTrack[];
  clips: VidClip[];
  /** Audio-only view: the video preview is collapsed to a slim transport bar. */
  previewMinimized?: boolean;
  /** Pinned kits in the sound library and pinned effects in the MIDI effect dialog. */
  favorites?: VidFavorites;
  /** Tempo in beats per minute; missing means 120. */
  bpm?: number;
  /** Time signature numerator; missing means 4. */
  beatsPerBar?: number;
  /** Time signature denominator; missing means 4. */
  beatUnit?: number;
  /** Click track during playback. */
  metronome?: boolean;
  /** One bar of clicks before playback starts. */
  countIn?: boolean;
  /** Repeat region on the timeline. */
  loop?: VidLoop;
  /** Swing amount for MIDI notes on off-16ths, 0–0.6. */
  swing?: number;
  /** Key root for scale highlight and chords, e.g. C. */
  key?: string;
  /** Scale highlight in the piano roll. */
  scale?: VidScaleMode;
}

export const VID_DEFAULTS = {
  width: 1280,
  height: 720,
  background: '#000000',
} as const;
