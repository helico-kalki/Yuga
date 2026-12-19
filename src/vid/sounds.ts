import { clipGain, clipGainPoints } from './model';
import { midiEffectsOf } from './effects';
import type { VidClip, VidInstrument, VidMidiEffects } from './types';
import {
  instrumentLabel,
  INSTRUMENT_BY_ID,
  INSTRUMENT_GROUPS,
  INSTRUMENT_PRESETS,
  type InstrumentPreset,
} from './soundLibrary';

export {
  instrumentLabel,
  INSTRUMENT_BY_ID,
  INSTRUMENT_GROUPS,
  INSTRUMENT_PRESETS,
};
export type { InstrumentPreset };

export function instrumentForClip(clip: VidClip): VidInstrument {
  return clip.sound ?? clip.wave ?? 'triangle';
}

const midiFrequency = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12);
const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const distortionCurve = (drive: number) => {
  const size = 512;
  const curve = new Float32Array(size);
  const amount = drive * 8;
  for (let index = 0; index < size; index += 1) {
    const x = (index / (size - 1)) * 2 - 1;
    curve[index] = Math.tanh(x * amount);
  }
  return curve;
};

const bitcrushCurve = (amount: number) => {
  const size = 512;
  const curve = new Float32Array(size);
  const steps = Math.max(2, Math.round(2 + Math.pow(1 - clamp(amount, 0, 1), 2) * 64));
  for (let index = 0; index < size; index += 1) {
    const x = (index / (size - 1)) * 2 - 1;
    curve[index] = Math.round(x * steps) / steps;
  }
  return curve;
};

const impulseBuffers = new WeakMap<BaseAudioContext, Map<number, AudioBuffer>>();
const reverbImpulse = (ctx: BaseAudioContext, seconds: number) => {
  const key = Math.round(clamp(seconds, 0.2, 8) * 10) / 10;
  let cache = impulseBuffers.get(ctx);
  if (!cache) {
    cache = new Map();
    impulseBuffers.set(ctx, cache);
  }
  const existing = cache.get(key);
  if (existing) return existing;
  const length = Math.max(1, Math.floor(ctx.sampleRate * key));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let index = 0; index < length; index += 1) {
      data[index] = (Math.random() * 2 - 1) * Math.pow(1 - index / length, 2.4);
    }
  }
  cache.set(key, buffer);
  return buffer;
};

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
const setOscPitch = (
  osc: OscillatorNode,
  frequency: number,
  ratio: number,
  preset: InstrumentPreset,
  when: number,
  glide?: { fromPitch: number; speed: number },
) => {
  const base = Math.max(10, frequency * ratio);
  if (glide && !preset.fixedPitch) {
    const from = Math.max(10, midiFrequency(glide.fromPitch) * ratio);
    osc.frequency.setValueAtTime(from, when);
    osc.frequency.exponentialRampToValueAtTime(
      base,
      when + 1 / Math.max(0.5, glide.speed),
    );
  } else if (preset.pitchDrop) {
    osc.frequency.setValueAtTime(
      Math.max(10, base * preset.pitchDrop.from),
      when,
    );
    osc.frequency.exponentialRampToValueAtTime(base, when + preset.pitchDrop.time);
  } else {
    osc.frequency.value = base;
  }
};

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
  glide?: { fromPitch: number; speed: number },
) => {
  const frequency = preset.fixedPitch ?? midiFrequency(pitch);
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
  if (preset.drive && preset.drive > 0) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = distortionCurve(preset.drive);
    shaper.oversample = '2x';
    filter.connect(shaper);
    shaper.connect(bus);
  } else {
    filter.connect(bus);
  }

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
      setOscPitch(osc, frequency, spec.ratio, preset, when, glide);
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
      setOscPitch(osc, frequency, spec.ratio, preset, when, glide);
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
    noiseFilter.type = preset.noise.type ?? 'bandpass';
    noiseFilter.frequency.value = preset.noise.filter;
    noiseFilter.Q.value = preset.noise.q ?? 0.8;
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

/** Builds the per-clip effect chain and returns its output node. */
const buildEffectsChain = (
  ctx: BaseAudioContext,
  source: AudioNode,
  fx: VidMidiEffects,
  sources: AudioScheduledSourceNode[],
  startAt: number,
  stopAt: number,
) => {
  let node = source;
  const start = Math.max(ctx.currentTime, startAt);
  const stop = Math.max(start + 0.1, stopAt);

  const mix = (wet: AudioNode, amount: number) => {
    const m = clamp(amount, 0, 1);
    if (m <= 0.001) return;
    const out = ctx.createGain();
    const dry = ctx.createGain();
    dry.gain.value = 1 - m;
    const wetGain = ctx.createGain();
    wetGain.gain.value = m;
    node.connect(dry);
    dry.connect(out);
    node.connect(wet);
    wet.connect(wetGain);
    wetGain.connect(out);
    node = out;
  };

  if (fx.bitcrush.on && fx.bitcrush.amount > 0) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = bitcrushCurve(fx.bitcrush.amount);
    mix(shaper, fx.bitcrush.mix);
  }

  if (fx.distortion.on && fx.distortion.drive > 0) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = distortionCurve(0.4 + clamp(fx.distortion.drive, 0, 1) * 10);
    shaper.oversample = '2x';
    mix(shaper, fx.distortion.mix);
  }

  if (fx.filter.on) {
    const filter = ctx.createBiquadFilter();
    filter.type = fx.filter.type;
    filter.frequency.value = clamp(fx.filter.cutoff, 40, 16000);
    filter.Q.value = clamp(fx.filter.resonance, 0.1, 20);
    node.connect(filter);
    node = filter;
  }

  if (fx.chorus.on && fx.chorus.mix > 0) {
    const delay = ctx.createDelay(0.1);
    delay.delayTime.value = 0.02;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = clamp(fx.chorus.rate, 0.05, 8);
    const depth = ctx.createGain();
    depth.gain.value = clamp(fx.chorus.depth, 0, 1) * 0.008;
    lfo.connect(depth);
    depth.connect(delay.delayTime);
    lfo.start(start);
    lfo.stop(stop);
    sources.push(lfo);
    mix(delay, fx.chorus.mix);
  }

  if (fx.flanger.on && fx.flanger.mix > 0) {
    const delay = ctx.createDelay(0.05);
    delay.delayTime.value = 0.004;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = clamp(fx.flanger.rate, 0.05, 6);
    const depth = ctx.createGain();
    depth.gain.value = clamp(fx.flanger.depth, 0, 1) * 0.0035;
    lfo.connect(depth);
    depth.connect(delay.delayTime);
    lfo.start(start);
    lfo.stop(stop);
    sources.push(lfo);
    const feedback = ctx.createGain();
    feedback.gain.value = clamp(fx.flanger.feedback, 0, 0.9);
    delay.connect(feedback);
    feedback.connect(delay);
    mix(delay, fx.flanger.mix);
  }

  if (fx.delay.on && fx.delay.mix > 0) {
    const delay = ctx.createDelay(2);
    delay.delayTime.value = clamp(fx.delay.time, 0.01, 1.5);
    const feedback = ctx.createGain();
    feedback.gain.value = clamp(fx.delay.feedback, 0, 0.92);
    delay.connect(feedback);
    feedback.connect(delay);
    mix(delay, fx.delay.mix);
  }

  if (fx.reverb.on && fx.reverb.mix > 0) {
    const convolver = ctx.createConvolver();
    convolver.buffer = reverbImpulse(ctx, fx.reverb.size);
    mix(convolver, fx.reverb.mix);
  }

  if (fx.compressor.on) {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = clamp(fx.compressor.threshold, -60, 0);
    comp.ratio.value = clamp(fx.compressor.ratio, 1, 20);
    comp.attack.value = clamp(fx.compressor.attack, 0.001, 0.5);
    comp.release.value = clamp(fx.compressor.release, 0.01, 1);
    node.connect(comp);
    node = comp;
    if (Math.abs(fx.compressor.makeup - 1) > 0.001) {
      const makeup = ctx.createGain();
      makeup.gain.value = clamp(fx.compressor.makeup, 0, 3);
      node.connect(makeup);
      node = makeup;
    }
  }

  if (fx.sidechain.on && fx.sidechain.depth > 0) {
    const duck = ctx.createGain();
    const depth = clamp(fx.sidechain.depth, 0, 1);
    duck.gain.value = 1 - depth / 2;
    const lfo = ctx.createOscillator();
    lfo.type = 'sawtooth';
    lfo.frequency.value = clamp(fx.sidechain.rate, 1, 16);
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = depth / 2;
    lfo.connect(lfoGain);
    lfoGain.connect(duck.gain);
    lfo.start(start);
    lfo.stop(stop);
    sources.push(lfo);
    node.connect(duck);
    node = duck;
  }

  const master = ctx.createGain();
  master.gain.value = clamp(fx.master.gain, 0, 2.5);
  if (fx.master.drive > 0) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = distortionCurve(0.4 + clamp(fx.master.drive, 0, 1) * 8);
    shaper.oversample = '2x';
    node.connect(shaper);
    shaper.connect(master);
  } else {
    node.connect(master);
  }
  return master;
};

/** Schedule every MIDI note that overlaps [from, ∞) on the given audio target. */
export const scheduleMidi = (
  ctx: BaseAudioContext,
  target: AudioNode,
  clips: VidClip[],
  from: number,
  at: number,
  options?: {
    /** Extra gain per clip, e.g. the track volume. */
    gain?: (clip: VidClip) => number;
    /** Stereo pan per clip, -1–1. */
    pan?: (clip: VidClip) => number;
    /** Swing amount 0–0.6 for notes on off-16th steps. */
    swing?: number;
    /** Length of one 16th step in seconds. */
    step?: number;
  },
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
    const fx = midiEffectsOf(clip);
    /* One gain node per clip carries fades and volume keyframes. */
    const clipBus = ctx.createGain();
    const gain = clipBus.gain;
    const extraGain = options?.gain ? Math.max(0, options.gain(clip)) : 1;
    const audioStart = at + (clip.start - from);
    const local = clamp(from - clip.start, 0, clip.duration);
    const now = Math.max(ctx.currentTime, at);
    gain.setValueAtTime(clipGain(clip, clip.start + local) * extraGain, now);
    for (const point of clipGainPoints(clip)) {
      if (point.at <= local + 0.001) continue;
      gain.linearRampToValueAtTime(
        point.value * extraGain,
        Math.max(now, audioStart + point.at),
      );
    }
    const chainStart = Math.max(now, audioStart);
    const chainStop = Math.max(
      chainStart + 0.2,
      at + (clip.start + clip.duration - from) + 0.4,
    );
    const chainOut = buildEffectsChain(
      ctx,
      clipBus,
      fx,
      sources,
      chainStart,
      chainStop,
    );
    const panner = ctx.createStereoPanner();
    panner.pan.value = options?.pan ? clamp(options.pan(clip), -1, 1) : 0;
    chainOut.connect(panner);
    panner.connect(bus);

    const ordered = [...(clip.notes ?? [])].sort((a, b) => a.start - b.start);
    const swing = clamp(options?.swing ?? 0, 0, 0.6);
    const step = options?.step && options.step > 0 ? options.step : 0.125;
    let lastPitch: number | null = null;
    for (const note of ordered) {
      const previousPitch = lastPitch;
      lastPitch = note.pitch;
      const swung =
        swing > 0 && Math.round(note.start / step) % 2 !== 0
          ? swing * step
          : 0;
      const noteStart = clip.start + note.start + swung;
      const clipStop = clip.start + clip.duration;
      const noteEnd = Math.min(clipStop, noteStart + note.duration);
      if (noteEnd <= from || noteStart >= clipStop) continue;
      const begin = Math.max(noteStart, from);
      const length = noteEnd - begin;
      if (length <= 0.01) continue;
      const when = Math.max(at, at + (begin - from));
      const glide = fx.autotune.on
        ? {
            fromPitch:
              note.pitch +
              ((previousPitch ?? note.pitch + 0.5) - note.pitch) *
                clamp(fx.autotune.strength, 0, 1),
            speed: clamp(fx.autotune.speed, 1, 40),
          }
        : undefined;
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
        glide,
      );
    }
  }
  return sources;
};

let previewContext: AudioContext | null = null;
let previewSources: AudioScheduledSourceNode[] = [];

export function stopSoundPreview() {
  for (const source of previewSources) {
    try {
      source.stop();
    } catch {
      /* already stopped */
    }
  }
  previewSources = [];
}

/** Play a short sample of a library sound without touching the timeline. */
export function previewSound(id: string) {
  const preset = INSTRUMENT_BY_ID[id] ?? INSTRUMENT_BY_ID.triangle;
  if (typeof AudioContext === 'undefined') return;
  if (!previewContext) previewContext = new AudioContext();
  const ctx = previewContext;
  void ctx.resume().catch(() => undefined);
  stopSoundPreview();
  const sources: AudioScheduledSourceNode[] = [];
  const when = ctx.currentTime + 0.04;
  const pitch = preset.fixedPitch
    ? 60
    : preset.group === 'Bass' || preset.group === '808'
      ? 36
      : preset.group.endsWith('Kits')
        ? 48
        : 60;
  const length =
    preset.sustain > 0
      ? 0.4
      : Math.min(0.9, Math.max(0.18, preset.decay + 0.1));
  const out = ctx.createGain();
  out.gain.value = 0.9;
  out.connect(ctx.destination);
  scheduleVoice(ctx, out, preset, pitch, 1, 1, when, length, sources);
  previewSources = sources;
}
