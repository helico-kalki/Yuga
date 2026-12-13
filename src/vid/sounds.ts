import { clipGain, clipGainPoints } from './model';
import type { VidClip, VidInstrument } from './types';

interface OscillatorSpec {
  type: OscillatorType;
  ratio: number;
  gain: number;
  detune?: number;
}

interface NoiseSpec {
  gain: number;
  filter: number;
}

export interface InstrumentPreset {
  id: VidInstrument;
  label: string;
  group: string;
  oscillators: OscillatorSpec[];
  /** Seconds. */
  attack: number;
  decay: number;
  /** 0 turns the preset into a decaying one-shot. */
  sustain: number;
  release: number;
  /** Low-pass cutoff at C4, scaled with the played pitch. */
  filter: number;
  filterQ?: number;
  vibrato?: { rate: number; depth: number };
  noise?: NoiseSpec;
  /** Headroom multiplier applied to the note velocity. */
  level: number;
}

const PRESETS: InstrumentPreset[] = [
  {
    id: 'piano',
    label: 'Konzertflügel',
    group: 'Tasten & Mallets',
    oscillators: [
      { type: 'triangle', ratio: 1, gain: 0.7 },
      { type: 'sine', ratio: 2, gain: 0.24 },
      { type: 'sine', ratio: 1, gain: 0.1, detune: 3 },
    ],
    attack: 0.004,
    decay: 1.4,
    sustain: 0,
    release: 0.2,
    filter: 5200,
    level: 0.85,
  },
  {
    id: 'electric-piano',
    label: 'E-Piano',
    group: 'Tasten & Mallets',
    oscillators: [
      { type: 'sine', ratio: 1, gain: 0.66 },
      { type: 'sine', ratio: 2, gain: 0.3, detune: 4 },
      { type: 'triangle', ratio: 3, gain: 0.05 },
    ],
    attack: 0.006,
    decay: 2.1,
    sustain: 0,
    release: 0.3,
    filter: 4300,
    level: 0.8,
  },
  {
    id: 'music-box',
    label: 'Spieluhr',
    group: 'Tasten & Mallets',
    oscillators: [
      { type: 'sine', ratio: 2, gain: 0.48 },
      { type: 'sine', ratio: 3, gain: 0.24 },
      { type: 'sine', ratio: 5, gain: 0.1 },
    ],
    attack: 0.002,
    decay: 0.8,
    sustain: 0,
    release: 0.16,
    filter: 9000,
    level: 0.65,
  },
  {
    id: 'marimba',
    label: 'Marimba',
    group: 'Tasten & Mallets',
    oscillators: [
      { type: 'sine', ratio: 1, gain: 0.62 },
      { type: 'sine', ratio: 4, gain: 0.24 },
    ],
    attack: 0.003,
    decay: 0.48,
    sustain: 0,
    release: 0.12,
    filter: 4600,
    level: 0.8,
  },
  {
    id: 'celesta',
    label: 'Celesta',
    group: 'Tasten & Mallets',
    oscillators: [
      { type: 'sine', ratio: 2, gain: 0.44 },
      { type: 'sine', ratio: 3, gain: 0.24 },
      { type: 'sine', ratio: 4, gain: 0.1 },
    ],
    attack: 0.004,
    decay: 1.25,
    sustain: 0,
    release: 0.24,
    filter: 7200,
    level: 0.65,
  },
  {
    id: 'harpsichord',
    label: 'Cembalo',
    group: 'Tasten & Mallets',
    oscillators: [
      { type: 'sawtooth', ratio: 1, gain: 0.38 },
      { type: 'square', ratio: 2, gain: 0.22 },
      { type: 'sawtooth', ratio: 1, gain: 0.3, detune: 5 },
    ],
    attack: 0.003,
    decay: 0.55,
    sustain: 0,
    release: 0.12,
    filter: 6800,
    level: 0.5,
  },
  {
    id: 'organ',
    label: 'Kirchenorgel',
    group: 'Orgel & Streicher',
    oscillators: [
      { type: 'sine', ratio: 1, gain: 0.48 },
      { type: 'sine', ratio: 2, gain: 0.24 },
      { type: 'sine', ratio: 0.5, gain: 0.2 },
      { type: 'sine', ratio: 3, gain: 0.08 },
    ],
    attack: 0.02,
    decay: 0.1,
    sustain: 0.76,
    release: 0.16,
    filter: 8000,
    level: 0.6,
  },
  {
    id: 'strings',
    label: 'Streicherensemble',
    group: 'Orgel & Streicher',
    oscillators: [
      { type: 'sawtooth', ratio: 1, gain: 0.34, detune: -7 },
      { type: 'sawtooth', ratio: 1, gain: 0.34, detune: 7 },
      { type: 'triangle', ratio: 0.5, gain: 0.15 },
    ],
    attack: 0.2,
    decay: 0.35,
    sustain: 0.66,
    release: 0.6,
    filter: 2500,
    vibrato: { rate: 5.2, depth: 5 },
    level: 0.45,
  },
  {
    id: 'solo-violin',
    label: 'Solo-Violine',
    group: 'Orgel & Streicher',
    oscillators: [
      { type: 'sawtooth', ratio: 1, gain: 0.5 },
      { type: 'triangle', ratio: 1, gain: 0.2, detune: 3 },
    ],
    attack: 0.12,
    decay: 0.2,
    sustain: 0.7,
    release: 0.35,
    filter: 3200,
    vibrato: { rate: 5.8, depth: 7 },
    level: 0.5,
  },
  {
    id: 'cello',
    label: 'Cello',
    group: 'Orgel & Streicher',
    oscillators: [
      { type: 'sawtooth', ratio: 1, gain: 0.45 },
      { type: 'triangle', ratio: 0.5, gain: 0.3 },
    ],
    attack: 0.1,
    decay: 0.25,
    sustain: 0.7,
    release: 0.4,
    filter: 1500,
    vibrato: { rate: 4.8, depth: 4 },
    level: 0.55,
  },
  {
    id: 'choir',
    label: 'Chor',
    group: 'Orgel & Streicher',
    oscillators: [
      { type: 'sine', ratio: 1, gain: 0.45 },
      { type: 'triangle', ratio: 2, gain: 0.2 },
      { type: 'sawtooth', ratio: 0.5, gain: 0.12 },
    ],
    attack: 0.35,
    decay: 0.3,
    sustain: 0.7,
    release: 0.9,
    filter: 1800,
    vibrato: { rate: 4.5, depth: 4 },
    level: 0.45,
  },
  {
    id: 'flute',
    label: 'Flöte',
    group: 'Bläser',
    oscillators: [
      { type: 'sine', ratio: 1, gain: 0.6 },
      { type: 'triangle', ratio: 2, gain: 0.12 },
    ],
    attack: 0.06,
    decay: 0.12,
    sustain: 0.75,
    release: 0.25,
    filter: 3200,
    vibrato: { rate: 5.5, depth: 6 },
    noise: { gain: 0.1, filter: 2400 },
    level: 0.55,
  },
  {
    id: 'clarinet',
    label: 'Klarinette',
    group: 'Bläser',
    oscillators: [
      { type: 'square', ratio: 1, gain: 0.4 },
      { type: 'sine', ratio: 2, gain: 0.18 },
      { type: 'sine', ratio: 3, gain: 0.08 },
    ],
    attack: 0.04,
    decay: 0.1,
    sustain: 0.75,
    release: 0.2,
    filter: 2200,
    level: 0.5,
  },
  {
    id: 'trumpet',
    label: 'Trompete',
    group: 'Bläser',
    oscillators: [
      { type: 'sawtooth', ratio: 1, gain: 0.5 },
      { type: 'square', ratio: 1, gain: 0.15, detune: 4 },
    ],
    attack: 0.04,
    decay: 0.12,
    sustain: 0.7,
    release: 0.2,
    filter: 3600,
    filterQ: 1.2,
    level: 0.5,
  },
  {
    id: 'brass',
    label: 'Blechbläser',
    group: 'Bläser',
    oscillators: [
      { type: 'sawtooth', ratio: 1, gain: 0.3, detune: -6 },
      { type: 'sawtooth', ratio: 1, gain: 0.3, detune: 6 },
      { type: 'triangle', ratio: 0.5, gain: 0.2 },
    ],
    attack: 0.09,
    decay: 0.16,
    sustain: 0.65,
    release: 0.3,
    filter: 2600,
    filterQ: 1.1,
    level: 0.45,
  },
  {
    id: 'sax',
    label: 'Saxophon',
    group: 'Bläser',
    oscillators: [
      { type: 'sawtooth', ratio: 1, gain: 0.5 },
      { type: 'square', ratio: 1, gain: 0.15, detune: 3 },
    ],
    attack: 0.05,
    decay: 0.1,
    sustain: 0.7,
    release: 0.22,
    filter: 2600,
    vibrato: { rate: 5, depth: 5 },
    noise: { gain: 0.03, filter: 2000 },
    level: 0.5,
  },
  {
    id: 'acoustic-bass',
    label: 'Kontrabass',
    group: 'Bass & Zupfen',
    oscillators: [
      { type: 'triangle', ratio: 1, gain: 0.6 },
      { type: 'sine', ratio: 0.5, gain: 0.35 },
    ],
    attack: 0.01,
    decay: 0.4,
    sustain: 0.55,
    release: 0.15,
    filter: 1100,
    level: 0.65,
  },
  {
    id: 'electric-bass',
    label: 'E-Bass',
    group: 'Bass & Zupfen',
    oscillators: [
      { type: 'square', ratio: 1, gain: 0.45 },
      { type: 'sine', ratio: 0.5, gain: 0.35 },
    ],
    attack: 0.008,
    decay: 0.3,
    sustain: 0.55,
    release: 0.12,
    filter: 1500,
    level: 0.6,
  },
  {
    id: 'guitar',
    label: 'Nylongitarre',
    group: 'Bass & Zupfen',
    oscillators: [
      { type: 'triangle', ratio: 1, gain: 0.5 },
      { type: 'sine', ratio: 2, gain: 0.2 },
      { type: 'sine', ratio: 3, gain: 0.05 },
    ],
    attack: 0.004,
    decay: 0.9,
    sustain: 0,
    release: 0.12,
    filter: 3800,
    level: 0.6,
  },
  {
    id: 'electric-guitar',
    label: 'E-Gitarre',
    group: 'Bass & Zupfen',
    oscillators: [
      { type: 'sawtooth', ratio: 1, gain: 0.35, detune: -3 },
      { type: 'square', ratio: 1, gain: 0.25, detune: 3 },
    ],
    attack: 0.004,
    decay: 0.7,
    sustain: 0.1,
    release: 0.2,
    filter: 3200,
    level: 0.5,
  },
  {
    id: 'harp',
    label: 'Harfe',
    group: 'Bass & Zupfen',
    oscillators: [
      { type: 'triangle', ratio: 1, gain: 0.45 },
      { type: 'sine', ratio: 2, gain: 0.25 },
    ],
    attack: 0.003,
    decay: 1.2,
    sustain: 0,
    release: 0.2,
    filter: 5000,
    level: 0.55,
  },
  {
    id: 'synth-lead',
    label: 'Synth Lead',
    group: 'Synth',
    oscillators: [
      { type: 'sawtooth', ratio: 1, gain: 0.4, detune: -5 },
      { type: 'square', ratio: 1, gain: 0.3, detune: 5 },
    ],
    attack: 0.02,
    decay: 0.1,
    sustain: 0.65,
    release: 0.15,
    filter: 3200,
    vibrato: { rate: 5.5, depth: 4 },
    level: 0.45,
  },
  {
    id: 'synth-pad',
    label: 'Synth Pad',
    group: 'Synth',
    oscillators: [
      { type: 'sawtooth', ratio: 1, gain: 0.3, detune: -9 },
      { type: 'sawtooth', ratio: 1, gain: 0.3, detune: 9 },
      { type: 'triangle', ratio: 0.5, gain: 0.18 },
    ],
    attack: 0.45,
    decay: 0.3,
    sustain: 0.7,
    release: 1.1,
    filter: 1800,
    vibrato: { rate: 3.5, depth: 3 },
    level: 0.4,
  },
  {
    id: 'synth-bass',
    label: 'Synth Bass',
    group: 'Synth',
    oscillators: [
      { type: 'square', ratio: 1, gain: 0.45 },
      { type: 'sine', ratio: 0.5, gain: 0.35 },
    ],
    attack: 0.008,
    decay: 0.22,
    sustain: 0.6,
    release: 0.1,
    filter: 1200,
    level: 0.6,
  },
  {
    id: 'synth-pluck',
    label: 'Synth Pluck',
    group: 'Synth',
    oscillators: [
      { type: 'square', ratio: 1, gain: 0.35 },
      { type: 'sawtooth', ratio: 2, gain: 0.2 },
    ],
    attack: 0.002,
    decay: 0.4,
    sustain: 0,
    release: 0.1,
    filter: 4800,
    level: 0.5,
  },
  {
    id: 'theremin',
    label: 'Theremin',
    group: 'Synth',
    oscillators: [
      { type: 'sine', ratio: 1, gain: 0.7 },
      { type: 'triangle', ratio: 2, gain: 0.05 },
    ],
    attack: 0.15,
    decay: 0.1,
    sustain: 0.8,
    release: 0.4,
    filter: 5000,
    vibrato: { rate: 6.2, depth: 12 },
    level: 0.5,
  },
  {
    id: 'sine',
    label: 'Sine',
    group: 'Basis',
    oscillators: [{ type: 'sine', ratio: 1, gain: 0.8 }],
    attack: 0.01,
    decay: 0.05,
    sustain: 0.8,
    release: 0.1,
    filter: 12000,
    level: 0.5,
  },
  {
    id: 'triangle',
    label: 'Triangle',
    group: 'Basis',
    oscillators: [{ type: 'triangle', ratio: 1, gain: 0.8 }],
    attack: 0.01,
    decay: 0.05,
    sustain: 0.8,
    release: 0.1,
    filter: 10000,
    level: 0.5,
  },
  {
    id: 'square',
    label: 'Square',
    group: 'Basis',
    oscillators: [{ type: 'square', ratio: 1, gain: 0.45 }],
    attack: 0.01,
    decay: 0.05,
    sustain: 0.8,
    release: 0.1,
    filter: 7000,
    level: 0.45,
  },
  {
    id: 'sawtooth',
    label: 'Saw',
    group: 'Basis',
    oscillators: [{ type: 'sawtooth', ratio: 1, gain: 0.4 }],
    attack: 0.01,
    decay: 0.05,
    sustain: 0.8,
    release: 0.1,
    filter: 6000,
    level: 0.4,
  },
];

export const INSTRUMENT_PRESETS = PRESETS;

export const INSTRUMENT_GROUPS = [
  'Tasten & Mallets',
  'Orgel & Streicher',
  'Bläser',
  'Bass & Zupfen',
  'Synth',
  'Basis',
].map((group) => ({
  label: group,
  sounds: PRESETS.filter((preset) => preset.group === group).map(({ id, label }) => ({
    id,
    label,
  })),
}));

export const INSTRUMENT_BY_ID = Object.fromEntries(
  PRESETS.map((preset) => [preset.id, preset]),
) as Record<VidInstrument, InstrumentPreset>;

/** Older clips only stored a waveform. */
export function instrumentForClip(clip: VidClip): VidInstrument {
  return clip.sound ?? clip.wave ?? 'triangle';
}

const midiFrequency = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12);
const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();
const noiseBuffer = (ctx: BaseAudioContext) => {
  let buffer = noiseBuffers.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
    noiseBuffers.set(ctx, buffer);
  }
  return buffer;
};

/**
 * Schedule one instrument voice. Returns every scheduled source so playback can
 * stop them; gain and filter nodes are released by their envelopes.
 */
const scheduleVoice = (
  ctx: BaseAudioContext,
  bus: AudioNode,
  preset: InstrumentPreset,
  pitch: number,
  velocity: number,
  volume: number,
  when: number,
  length: number,
  sources: AudioScheduledSourceNode[],
) => {
  const frequency = midiFrequency(pitch);
  const end = when + length;
  const peak = Math.max(0.0008, velocity * volume * preset.level * 0.25);
  const attackEnd = when + Math.min(preset.attack, Math.max(0.004, length * 0.4));
  const amp = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = preset.filterQ ?? 0.55;
  filter.frequency.value = Math.min(
    16000,
    preset.filter * Math.pow(frequency / 261.63, 0.25),
  );
  amp.connect(filter);
  filter.connect(bus);

  let stopAt = end + 0.08;
  amp.gain.setValueAtTime(0.0001, when);
  amp.gain.exponentialRampToValueAtTime(peak, attackEnd);

  if (preset.sustain > 0) {
    const decayEnd = Math.min(attackEnd + preset.decay, end);
    const sustainLevel = Math.max(0.0008, peak * preset.sustain);
    if (decayEnd > attackEnd + 0.001) {
      amp.gain.exponentialRampToValueAtTime(sustainLevel, decayEnd);
    }
    if (end > decayEnd + 0.001) amp.gain.setValueAtTime(sustainLevel, end);
    const releaseEnd = end + Math.max(0.05, preset.release);
    amp.gain.exponentialRampToValueAtTime(0.0001, releaseEnd);
    stopAt = releaseEnd + 0.05;
  } else {
    const decayEnd = Math.min(attackEnd + preset.decay, end);
    if (decayEnd > attackEnd + 0.001) {
      amp.gain.exponentialRampToValueAtTime(0.0001, decayEnd);
    }
    stopAt = Math.max(end, decayEnd) + 0.08;
  }

  let lfo: OscillatorNode | null = null;
  if (preset.vibrato) {
    lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = preset.vibrato.rate;
    depth.gain.value = preset.vibrato.depth;
    lfo.connect(depth);
    lfo.start(when);
    lfo.stop(stopAt);
    sources.push(lfo);
    for (const spec of preset.oscillators) {
      const osc = ctx.createOscillator();
      osc.type = spec.type;
      osc.frequency.value = frequency * spec.ratio;
      osc.detune.value = spec.detune ?? 0;
      depth.connect(osc.detune);
      const gain = ctx.createGain();
      gain.gain.value = spec.gain;
      osc.connect(gain);
      gain.connect(amp);
      osc.start(when);
      osc.stop(stopAt);
      sources.push(osc);
    }
  } else {
    for (const spec of preset.oscillators) {
      const osc = ctx.createOscillator();
      osc.type = spec.type;
      osc.frequency.value = frequency * spec.ratio;
      osc.detune.value = spec.detune ?? 0;
      const gain = ctx.createGain();
      gain.gain.value = spec.gain;
      osc.connect(gain);
      gain.connect(amp);
      osc.start(when);
      osc.stop(stopAt);
      sources.push(osc);
    }
  }

  if (preset.noise) {
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer(ctx);
    noise.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = preset.noise.filter;
    noiseFilter.Q.value = 0.8;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = preset.noise.gain;
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(amp);
    noise.start(when);
    noise.stop(stopAt);
    sources.push(noise);
  }
};

/** Schedule every MIDI note that overlaps [from, ∞) on the given audio target. */
export const scheduleMidi = (
  ctx: BaseAudioContext,
  target: AudioNode,
  clips: VidClip[],
  from: number,
  at: number,
) => {
  const sources: AudioScheduledSourceNode[] = [];
  const bus = ctx.createDynamicsCompressor();
  bus.threshold.value = -18;
  bus.knee.value = 18;
  bus.ratio.value = 3;
  bus.attack.value = 0.003;
  bus.release.value = 0.25;
  bus.connect(target);

  for (const clip of clips) {
    if (clip.kind !== 'midi') continue;
    const preset = INSTRUMENT_BY_ID[instrumentForClip(clip)] ?? INSTRUMENT_BY_ID.triangle;
    /* One gain node per clip carries fades and volume keyframes. */
    const clipBus = ctx.createGain();
    clipBus.connect(bus);
    const gain = clipBus.gain;
    const audioStart = at + (clip.start - from);
    const local = clamp(from - clip.start, 0, clip.duration);
    const now = Math.max(ctx.currentTime, at);
    gain.setValueAtTime(clipGain(clip, clip.start + local), now);
    for (const point of clipGainPoints(clip)) {
      if (point.at <= local + 0.001) continue;
      gain.linearRampToValueAtTime(
        point.value,
        Math.max(now, audioStart + point.at),
      );
    }
    for (const note of clip.notes ?? []) {
      const noteStart = clip.start + note.start;
      const clipStop = clip.start + clip.duration;
      const noteEnd = Math.min(clipStop, noteStart + note.duration);
      if (noteEnd <= from || noteStart >= clipStop) continue;
      const begin = Math.max(noteStart, from);
      const length = noteEnd - begin;
      if (length <= 0.01) continue;
      const when = Math.max(at, at + (begin - from));
      scheduleVoice(
        ctx,
        clipBus,
        preset,
        note.pitch,
        clamp(note.velocity, 0, 1),
        clamp(clip.volume, 0, 1),
        when,
        length,
        sources,
      );
    }
  }
  return sources;
};
