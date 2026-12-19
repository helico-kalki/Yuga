import type { VidClip, VidMidiEffects } from './types';

export const MIDI_EFFECT_DEFAULTS: VidMidiEffects = {
  master: { gain: 1, drive: 0 },
  distortion: { on: false, drive: 0.5, mix: 0.6 },
  bitcrush: { on: false, amount: 0.35, mix: 0.5 },
  sidechain: { on: false, rate: 4, depth: 0.5 },
  chorus: { on: false, rate: 0.6, depth: 0.4, mix: 0.35 },
  flanger: { on: false, rate: 0.25, depth: 0.5, feedback: 0.35, mix: 0.4 },
  reverb: { on: false, size: 2.4, mix: 0.28 },
  delay: { on: false, time: 0.25, feedback: 0.35, mix: 0.28 },
  autotune: { on: false, speed: 8, strength: 0.6 },
  filter: { on: false, type: 'lowpass', cutoff: 6000, resonance: 1 },
  compressor: {
    on: false,
    threshold: -18,
    ratio: 4,
    attack: 0.01,
    release: 0.2,
    makeup: 1,
  },
};

const EFFECT_KEYS = Object.keys(MIDI_EFFECT_DEFAULTS) as (keyof VidMidiEffects)[];

/** Merge stored effect values with the defaults, ignoring unknown keys. */
export function midiEffectsOf(clip: VidClip | null | undefined): VidMidiEffects {
  const stored = (clip?.effects ?? {}) as Partial<Record<keyof VidMidiEffects, unknown>>;
  const merged = {} as Record<keyof VidMidiEffects, unknown>;
  for (const key of EFFECT_KEYS) {
    const fallback = MIDI_EFFECT_DEFAULTS[key];
    const value = stored[key];
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      merged[key] = { ...(fallback as object), ...(value as object) };
    } else {
      merged[key] = { ...(fallback as object) };
    }
  }
  return merged as unknown as VidMidiEffects;
}

/** True when any non-master effect is enabled. */
export function hasActiveMidiEffects(clip: VidClip | null | undefined) {
  const fx = midiEffectsOf(clip);
  return (
    fx.distortion.on ||
    fx.bitcrush.on ||
    fx.sidechain.on ||
    fx.chorus.on ||
    fx.flanger.on ||
    fx.reverb.on ||
    fx.delay.on ||
    fx.autotune.on ||
    fx.filter.on ||
    fx.compressor.on ||
    fx.master.drive > 0
  );
}
