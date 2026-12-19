import { tr } from '../lib/i18n';
import type { VidMidiNote } from './types';

/**
 * Step-lane view for MIDI clips. It ignores pitch and shows one row of
 * toggle buttons per bar in 16th steps: a button is on when a note starts at
 * that step. It reads and writes the same notes as the piano roll.
 */
const noteId = () => `note_${Math.random().toString(36).slice(2, 9)}`;

interface RhythmLaneProps {
  notes: VidMidiNote[];
  duration: number;
  onChange: (notes: VidMidiNote[]) => void;
  bpm?: number;
  beatsPerBar?: number;
  beatUnit?: number;
}

export function RhythmLane({
  notes,
  duration,
  onChange,
  bpm = 120,
  beatsPerBar = 4,
  beatUnit = 4,
}: RhythmLaneProps) {
  const step = 15 / Math.max(20, bpm);
  const stepsPerBar = Math.max(
    1,
    Math.round(Math.max(1, beatsPerBar) * (16 / Math.max(1, beatUnit))),
  );
  const safeDuration = Math.max(step, duration);
  const totalSteps = Math.max(1, Math.ceil(safeDuration / step - 1e-6));
  const bars = Math.ceil(totalSteps / stepsPerBar);

  const stepOf = (start: number) => Math.round(start / step);
  const hasStep = (index: number) => notes.some((note) => stepOf(note.start) === index);

  const toggleStep = (index: number) => {
    if (hasStep(index)) {
      onChange(notes.filter((note) => stepOf(note.start) !== index));
      return;
    }
    const start = index * step;
    if (start >= safeDuration - 1e-6) return;
    const note: VidMidiNote = {
      id: noteId(),
      pitch: 60,
      start,
      duration: Math.min(step, safeDuration - start),
      velocity: 0.8,
    };
    onChange([...notes, note]);
  };

  return (
    <div className="vid-rhythm">
      <div className="vid-rhythm-head">
        <span className="vid-rhythm-caption">
          {tr('Rhythmusspur')} · {bpm} BPM · {beatsPerBar}/{beatUnit}
        </span>
        <span className="vid-rhythm-legend mono">
          {tr('16tel-Schritte')} · {notes.length} {tr('Noten')}
        </span>
      </div>

      <div className="vid-rhythm-scroll">
        <div className="vid-rhythm-bars">
          {Array.from({ length: bars }, (_, bar) => (
            <div key={bar} className={`vid-rhythm-bar-block ${bar % 2 ? 'alt' : ''}`}>
              <span className="vid-rhythm-bar-label mono">
                <b>{bar + 1}</b>
                {tr('Takt')}
              </span>
              <div
                className="vid-rhythm-steps"
                style={{ gridTemplateColumns: `repeat(${stepsPerBar}, minmax(0, 1fr))` }}
                role="group"
                aria-label={`${tr('Takt')} ${bar + 1}`}
              >
                {Array.from({ length: stepsPerBar }, (_, position) => {
                  const index = bar * stepsPerBar + position;
                  const beyond = index >= totalSteps;
                  const on = !beyond && hasStep(index);
                  return (
                    <button
                      key={position}
                      type="button"
                      className={`vid-rhythm-step ${on ? 'on' : ''} ${
                        position % 4 === 0 && position > 0 ? 'beat' : ''
                      }`}
                      disabled={beyond}
                      aria-pressed={on}
                      aria-label={`${tr('Takt')} ${bar + 1}, ${tr('Schritt')} ${position + 1}`}
                      title={`${(index * step).toFixed(3)} s`}
                      onClick={() => toggleStep(index)}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
