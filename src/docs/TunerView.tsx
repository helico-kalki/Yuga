/**
 * Tuner widget: microphone → autocorrelation pitch detection → note + cents.
 *
 * The analysis runs on a 1024-sample window roughly ten times a second, which
 * is plenty for a needle and cheap enough to keep the canvas smooth.
 */
import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
import { tr } from '../lib/i18n';

const NOTES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

export const detectPitch = (buffer: Float32Array, sampleRate: number): number => {
  const size = buffer.length;
  let rms = 0;
  for (let i = 0; i < size; i++) rms += buffer[i] * buffer[i];
  rms = Math.sqrt(rms / size);
  if (rms < 0.008) return -1;

  let start = 0;
  let end = size - 1;
  const threshold = 0.2;
  for (let i = 0; i < size / 2; i++) {
    if (Math.abs(buffer[i]) < threshold) {
      start = i;
      break;
    }
  }
  for (let i = 1; i < size / 2; i++) {
    if (Math.abs(buffer[size - i]) < threshold) {
      end = size - i;
      break;
    }
  }
  const slice = buffer.slice(start, end);
  const n = slice.length;
  if (n < 32) return -1;
  const correlation = new Float32Array(n);
  for (let lag = 0; lag < n; lag++) {
    let sum = 0;
    for (let i = 0; i < n - lag; i++) sum += slice[i] * slice[i + lag];
    correlation[lag] = sum;
  }
  let offset = 0;
  while (offset < n - 1 && correlation[offset] > correlation[offset + 1]) offset++;
  let best = -1;
  let bestLag = -1;
  for (let i = offset; i < n; i++) {
    if (correlation[i] > best) {
      best = correlation[i];
      bestLag = i;
    }
  }
  if (bestLag <= 0) return -1;
  const before = correlation[bestLag - 1] ?? 0;
  const after = correlation[bestLag + 1] ?? 0;
  const a = (before + after - 2 * best) / 2;
  const b = (after - before) / 2;
  const refined = a ? bestLag - b / (2 * a) : bestLag;
  if (refined <= 0) return -1;
  const frequency = sampleRate / refined;
  return frequency > 40 && frequency < 2000 ? frequency : -1;
};

export function TunerView() {
  const [live, setLive] = useState(false);
  const [frequency, setFrequency] = useState(0);
  const [error, setError] = useState('');
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const frameRef = useRef(0);

  const stop = () => {
    cancelAnimationFrame(frameRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    void ctxRef.current?.close().catch(() => undefined);
    ctxRef.current = null;
    setLive(false);
    setFrequency(0);
  };

  useEffect(() => stop, []);

  const start = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      streamRef.current = stream;
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctor();
      ctxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      const buffer = new Float32Array(analyser.fftSize);
      let last = 0;
      const tick = (time: number) => {
        frameRef.current = requestAnimationFrame(tick);
        if (time - last < 90) return;
        last = time;
        analyser.getFloatTimeDomainData(buffer);
        const detected = detectPitch(buffer, ctx.sampleRate);
        if (detected > 0) setFrequency(detected);
      };
      frameRef.current = requestAnimationFrame(tick);
      setLive(true);
    } catch {
      setError(tr('Kein Zugriff auf das Mikrofon'));
    }
  };

  const midi = frequency > 0 ? 69 + 12 * Math.log2(frequency / 440) : null;
  const rounded = midi === null ? null : Math.round(midi);
  const cents = midi === null ? 0 : Math.round((midi - rounded!) * 100);
  const note = rounded === null ? '–' : NOTES[((rounded % 12) + 12) % 12];
  const octave = rounded === null ? '' : Math.floor(rounded / 12) - 1;
  const inTune = Math.abs(cents) <= 3;

  return (
    <div className="w-tuner" data-widget-hit>
      <div className="w-tuner-head">
        <span className="w-tuner-note">
          {note}
          <small>{octave}</small>
        </span>
        <span className="w-tuner-freq mono">
          {frequency > 0 ? `${frequency.toFixed(1)} Hz` : '— Hz'}
        </span>
        <button
          className={`w-tuner-btn${live ? ' on' : ''}`}
          onClick={() => (live ? stop() : void start())}
          title={live ? tr('Stoppen') : tr('Mikrofon starten')}
        >
          {live ? <MicOff size={13} /> : <Mic size={13} />}
        </button>
      </div>
      <div className="w-tuner-meter">
        <div className="w-tuner-scale">
          <span>-50</span>
          <span>0</span>
          <span>+50</span>
        </div>
        <div className="w-tuner-track">
          <div className="w-tuner-center" />
          <div
            className={`w-tuner-needle${inTune ? ' in-tune' : ''}`}
            style={{ left: `${50 + Math.max(-50, Math.min(50, cents))}%` }}
          />
        </div>
        <div className="w-tuner-cents mono">
          {frequency > 0 ? `${cents > 0 ? '+' : ''}${cents} ct` : tr('Stille')}
        </div>
      </div>
      {error && <p className="w-tuner-error">{error}</p>}
    </div>
  );
}
