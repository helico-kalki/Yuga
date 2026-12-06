export type VidClipKind = 'video' | 'audio' | 'image' | 'midi';

export interface VidTrack {
  id: string;
  name: string;
  muted: boolean;
}
export type VidWave = 'sine' | 'triangle' | 'square' | 'sawtooth';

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
  /** MIDI clips only: notes and the synth waveform used to play them. */
  notes?: VidMidiNote[];
  wave?: VidWave;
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
