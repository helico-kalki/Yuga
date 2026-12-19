import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { tr } from '../lib/i18n';
import type { VidMidiNote } from './types';

/**
 * Notation view for MIDI clips. It reads and writes the same note objects as
 * the piano roll: 120 BPM, 4/4, one beat = 0.5 s.
 */
const BEAT = 0.5;
/** Vertical distance between two staff steps (a line and the space above it). */
const STEP = 4;
const LEFT = 96;
const RIGHT = 36;
const HEIGHT = 280;
const MIN_WIDTH = 980;
const TREBLE_TOP = 60;
const BASS_TOP = 172;
const MIDI_LOW = 48;
const MIDI_HIGH = 72;
const INK = '#241d14';
const ACCENT = '#b4472a';

const NATURAL_PC = [0, 2, 4, 5, 7, 9, 11];
const PC_LETTER = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const DURATIONS = [
  { value: 2, label: 'Ganze', dotted: false },
  { value: 1.5, label: 'Halbe', dotted: true },
  { value: 1, label: 'Halbe', dotted: false },
  { value: 0.75, label: 'Viertel', dotted: true },
  { value: 0.5, label: 'Viertel', dotted: false },
  { value: 0.375, label: 'Achtel', dotted: true },
  { value: 0.25, label: 'Achtel', dotted: false },
  { value: 0.125, label: 'Sechzehntel', dotted: false },
] as const;

const NOTATED = [
  { seconds: 2, open: true, stem: false, flags: 0, dots: 0 },
  { seconds: 1.5, open: true, stem: true, flags: 0, dots: 1 },
  { seconds: 1, open: true, stem: true, flags: 0, dots: 0 },
  { seconds: 0.75, open: false, stem: true, flags: 0, dots: 1 },
  { seconds: 0.5, open: false, stem: true, flags: 0, dots: 0 },
  { seconds: 0.375, open: false, stem: true, flags: 1, dots: 1 },
  { seconds: 0.25, open: false, stem: true, flags: 1, dots: 0 },
  { seconds: 0.125, open: false, stem: true, flags: 2, dots: 0 },
];

type NotatedValue = (typeof NOTATED)[number];

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const snapNote = (value: number) => Math.round(value / 0.25) * 0.25;
const noteId = () => `note_${Math.random().toString(36).slice(2, 9)}`;

const noteName = (pitch: number) =>
  `${NOTE_NAMES[((pitch % 12) + 12) % 12]}${Math.floor(pitch / 12) - 1}`;

const pitchInfo = (pitch: number) => {
  const pc = ((pitch % 12) + 12) % 12;
  const letter = PC_LETTER[pc];
  return {
    step: (Math.floor(pitch / 12) - 1) * 7 + letter,
    accidental: pc - NATURAL_PC[letter],
  };
};

const pitchFromStep = (step: number, accidental: number) => {
  const octave = Math.floor(step / 7);
  const letter = ((step % 7) + 7) % 7;
  return (octave + 1) * 12 + NATURAL_PC[letter] + accidental;
};

interface StaffInfo {
  key: 'treble' | 'bass';
  top: number;
  topStep: number;
  bottomStep: number;
  middleStep: number;
}

const staffFor = (pitch: number): StaffInfo =>
  pitch >= 60
    ? { key: 'treble', top: TREBLE_TOP, topStep: 38, bottomStep: 30, middleStep: 34 }
    : { key: 'bass', top: BASS_TOP, topStep: 26, bottomStep: 18, middleStep: 22 };

const notatedFor = (duration: number): NotatedValue =>
  NOTATED.reduce((best, entry) =>
    Math.abs(entry.seconds - duration) < Math.abs(best.seconds - duration) ? entry : best,
  );

interface NoteLayout {
  note: VidMidiNote;
  info: ReturnType<typeof pitchInfo>;
  staff: StaffInfo;
  x: number;
  y: number;
  offsetX: number;
  value: NotatedValue;
}

interface ChordLayout {
  key: string;
  start: number;
  end: number;
  staff: StaffInfo;
  x: number;
  notes: NoteLayout[];
  topY: number;
  bottomY: number;
  stem: boolean;
  stemDown: boolean;
  stemX: number;
  stemEnd: number;
  flags: number;
  beamed: boolean;
}

interface BeamLayout {
  key: string;
  chords: ChordLayout[];
  stemDown: boolean;
  beamY: number;
  flags: number;
}

interface RestLayout {
  key: string;
  x: number;
  y: number;
  kind: 'whole' | 'quarter';
}

interface DragState {
  id: string;
  startX: number;
  startY: number;
  note: VidMidiNote;
  step: number;
  accidental: number;
}

interface NotationProps {
  notes: VidMidiNote[];
  duration: number;
  onChange: (notes: VidMidiNote[]) => void;
  bpm?: number;
  beatsPerBar?: number;
  beatUnit?: number;
}

export function Notation({
  notes,
  duration,
  onChange,
  bpm = 120,
  beatsPerBar = 4,
  beatUnit = 4,
}: NotationProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newDuration, setNewDuration] = useState(0.5);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<DragState | null>(null);

  const beat = (60 / Math.max(20, bpm)) * (4 / Math.max(1, beatUnit));
  const barBeats = Math.max(1, Math.round(beatsPerBar));
  const beats = Math.max(barBeats, Math.ceil(duration / beat / barBeats) * barBeats);
  const width = Math.max(MIN_WIDTH, LEFT + RIGHT + beats * 52);
  const beatW = (width - LEFT - RIGHT) / beats;
  const measures = beats / barBeats;
  const selected = notes.find((note) => note.id === selectedId) ?? null;
  const activeDuration = selected?.duration ?? newDuration;

  const pointFromEvent = (event: ReactPointerEvent<Element>) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * width,
      y: ((event.clientY - rect.top) / rect.height) * HEIGHT,
    };
  };

  /* Build noteheads, then fold simultaneous notes on each staff into chords. */
  const noteLayouts: NoteLayout[] = notes.map((note) => {
    const info = pitchInfo(note.pitch);
    const staff = staffFor(note.pitch);
    return {
      note,
      info,
      staff,
      x: LEFT + (note.start / beat) * beatW,
      y: staff.top + (staff.topStep - info.step) * STEP,
      offsetX: 0,
      value: notatedFor(note.duration),
    };
  });

  const chordMap = new Map<string, ChordLayout>();
  for (const layout of noteLayouts) {
    const key = `${layout.staff.key}:${layout.note.start.toFixed(3)}`;
    let chord = chordMap.get(key);
    if (!chord) {
      chord = {
        key,
        start: layout.note.start,
        end: layout.note.start + layout.note.duration,
        staff: layout.staff,
        x: layout.x,
        notes: [],
        topY: layout.y,
        bottomY: layout.y,
        stem: false,
        stemDown: false,
        stemX: layout.x,
        stemEnd: layout.y,
        flags: 0,
        beamed: false,
      };
      chordMap.set(key, chord);
    }
    chord.notes.push(layout);
    chord.end = Math.max(chord.end, layout.note.start + layout.note.duration);
  }

  const chords = [...chordMap.values()];
  for (const chord of chords) {
    chord.notes.sort((a, b) => a.info.step - b.info.step);
    let offset = 0;
    for (let index = 1; index < chord.notes.length; index += 1) {
      if (Math.abs(chord.notes[index].info.step - chord.notes[index - 1].info.step) <= 1) {
        offset = offset === 0 ? 9 : 0;
      } else {
        offset = 0;
      }
      chord.notes[index].offsetX = offset;
    }
    chord.topY = Math.min(...chord.notes.map((note) => note.y));
    chord.bottomY = Math.max(...chord.notes.map((note) => note.y));
    chord.stem = chord.notes.some((note) => note.value.stem);
    chord.flags = Math.max(...chord.notes.map((note) => note.value.flags));
    const averageStep =
      chord.notes.reduce((sum, note) => sum + note.info.step, 0) / chord.notes.length;
    chord.stemDown = averageStep >= chord.staff.middleStep;
    chord.stemX = chord.x + (chord.stemDown ? -5.5 : 5.5);
    chord.stemEnd = chord.stemDown ? chord.bottomY + 27 : chord.topY - 27;
  }

  /* Beam runs of flagged notes inside one measure. */
  const beams: BeamLayout[] = [];
  for (const staffKey of ['treble', 'bass'] as const) {
    const staffChords = chords
      .filter((chord) => chord.staff.key === staffKey)
      .sort((a, b) => a.start - b.start);
    let run: ChordLayout[] = [];
    const flush = () => {
      if (run.length < 2) {
        run = [];
        return;
      }
      const averageStep =
        run.reduce(
          (sum, chord) =>
            sum + chord.notes.reduce((inner, note) => inner + note.info.step, 0) / chord.notes.length,
          0,
        ) / run.length;
      const stemDown = averageStep >= (staffKey === 'treble' ? 34 : 22);
      const beamY = stemDown
        ? Math.max(...run.map((chord) => chord.bottomY)) + 27
        : Math.min(...run.map((chord) => chord.topY)) - 27;
      const flags = Math.max(...run.map((chord) => chord.flags));
      for (const chord of run) {
        chord.beamed = true;
        chord.stemDown = stemDown;
        chord.stemX = chord.x + (stemDown ? -5.5 : 5.5);
        chord.stemEnd = beamY;
      }
      beams.push({
        key: `beam-${staffKey}-${run[0].start.toFixed(2)}`,
        chords: [...run],
        stemDown,
        beamY,
        flags,
      });
      run = [];
    };
    for (const chord of staffChords) {
      if (chord.flags === 0) {
        flush();
        continue;
      }
      if (run.length) {
        const previous = run[run.length - 1];
        const sameMeasure =
          Math.floor(previous.start / (barBeats * beat)) ===
          Math.floor(chord.start / (barBeats * beat));
        if (!sameMeasure || chord.start - previous.start > 0.4) flush();
      }
      run.push(chord);
    }
    flush();
  }

  /* Rests for empty measures and empty beats, per staff. */
  const rests: RestLayout[] = [];
  for (const staffKey of ['treble', 'bass'] as const) {
    const staff = staffFor(staffKey === 'treble' ? 60 : 48);
    const staffChords = chords.filter((chord) => chord.staff.key === staffKey);
    for (let measure = 0; measure < measures; measure += 1) {
      const measureStart = measure * barBeats * beat;
      const measureEnd = measureStart + barBeats * beat;
      const inMeasure = staffChords.filter(
        (chord) => chord.start < measureEnd - 0.001 && chord.end > measureStart + 0.001,
      );
      if (!inMeasure.length) {
        rests.push({
          key: `whole-${staffKey}-${measure}`,
          x: LEFT + (measure * barBeats + barBeats / 2) * beatW,
          y: staff.top + 25,
          kind: 'whole',
        });
        continue;
      }
      for (let beatIndex = 0; beatIndex < barBeats; beatIndex += 1) {
        const beatStart = measureStart + beatIndex * beat;
        const beatEnd = beatStart + beat;
        const covered = inMeasure.some(
          (chord) => chord.start < beatEnd - 0.001 && chord.end > beatStart + 0.001,
        );
        if (!covered) {
          rests.push({
            key: `quarter-${staffKey}-${measure}-${beatIndex}`,
            x: LEFT + (measure * barBeats + beatIndex + 0.5) * beatW,
            y: staff.top + 16,
            kind: 'quarter',
          });
        }
      }
    }
  }

  const addNote = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (
      (event.target as Element).closest(
        '[data-note-id], .vid-score-chord, .vid-score-beam-group, .vid-score-rest, .vid-score-clef, .vid-score-time, .vid-score-tempo, .vid-score-measure',
      )
    ) {
      return;
    }
    const { x, y } = pointFromEvent(event);
    if (y < 36 || y > 232) return;
    const staff = y < 146 ? staffFor(60) : staffFor(48);
    const step = Math.round(staff.topStep - (y - staff.top) / STEP);
    const pitch = pitchFromStep(step, 0);
    if (pitch < MIDI_LOW || pitch > MIDI_HIGH) return;
    const start = clamp(snapNote(((x - LEFT) / beatW) * beat), 0, Math.max(0, duration - 0.125));
    const length = Math.min(newDuration, duration - start);
    if (length < 0.125) return;
    const note: VidMidiNote = {
      id: noteId(),
      pitch,
      start,
      duration: length,
      velocity: 0.8,
    };
    onChange([...notes, note]);
    setSelectedId(note.id);
  };

  const startDrag = (event: ReactPointerEvent<SVGGElement>, note: VidMidiNote) => {
    event.stopPropagation();
    setSelectedId(note.id);
    const { x, y } = pointFromEvent(event);
    const info = pitchInfo(note.pitch);
    drag.current = {
      id: note.id,
      startX: x,
      startY: y,
      note: { ...note },
      step: info.step,
      accidental: info.accidental,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* synthetic pointers have no capture target */
    }
  };

  const moveDrag = (event: ReactPointerEvent<SVGGElement>, id: string) => {
    const state = drag.current;
    if (!state || state.id !== id) return;
    const { x, y } = pointFromEvent(event);
    const start = clamp(
      snapNote(state.note.start + ((x - state.startX) / beatW) * beat),
      0,
      Math.max(0, duration - state.note.duration),
    );
    const step = state.step - Math.round((y - state.startY) / STEP);
    const pitch = clamp(pitchFromStep(step, state.accidental), MIDI_LOW, MIDI_HIGH);
    onChange(
      notes.map((note) => (note.id === id ? { ...note, start, pitch } : note)),
    );
  };

  const endDrag = () => {
    drag.current = null;
  };

  const removeNote = (id: string) => {
    drag.current = null;
    setSelectedId(null);
    onChange(notes.filter((note) => note.id !== id));
  };

  const applyDuration = (value: number) => {
    if (!selected) {
      setNewDuration(value);
      return;
    }
    const maxLength = duration - selected.start;
    onChange(
      notes.map((note) =>
        note.id === selected.id
          ? { ...note, duration: Math.max(0.125, Math.min(value, maxLength)) }
          : note,
      ),
    );
  };

  return (
    <div className="vid-score">
      <div className="vid-score-bar">
        <span className="vid-score-caption">
          {tr('Notation')} · {bpm} BPM · {beatsPerBar}/{beatUnit}
        </span>
        <span className="vid-score-label">{tr('Dauer')}</span>
        <div className="vid-score-values" role="group" aria-label={tr('Notenwerte')}>
          {DURATIONS.map((entry) => (
            <button
              key={entry.value}
              data-duration={entry.value}
              className={Math.abs(activeDuration - entry.value) < 0.01 ? 'on' : ''}
              onClick={() => applyDuration(entry.value)}
              title={`${tr(entry.label)}${entry.dotted ? ' ·' : ''}`}
            >
              {tr(entry.label)}
              {entry.dotted ? ' ·' : ''}
            </button>
          ))}
        </div>
      </div>
      <svg
        ref={svgRef}
        className="vid-score-svg"
        viewBox={`0 0 ${width} ${HEIGHT}`}
        style={{ minWidth: width }}
        role="img"
        aria-label={tr('Notenschrift')}
        onPointerDown={addNote}
      >
        {[0, 1, 2, 3, 4].map((line) => (
          <line
            key={`treble-${line}`}
            x1={32}
            x2={width - RIGHT}
            y1={TREBLE_TOP + line * 8}
            y2={TREBLE_TOP + line * 8}
            className="vid-score-staff-line"
          />
        ))}
        {[0, 1, 2, 3, 4].map((line) => (
          <line
            key={`bass-${line}`}
            x1={32}
            x2={width - RIGHT}
            y1={BASS_TOP + line * 8}
            y2={BASS_TOP + line * 8}
            className="vid-score-staff-line"
          />
        ))}

        <text
          x={48}
          y={TREBLE_TOP + 34}
          className="vid-score-clef"
          fontSize={44}
          textAnchor="middle"
        >
          𝄞
        </text>
        <text
          x={48}
          y={BASS_TOP + 28}
          className="vid-score-clef"
          fontSize={38}
          textAnchor="middle"
        >
          𝄢
        </text>

        <text x={80} y={TREBLE_TOP + 18} className="vid-score-time" textAnchor="middle">
          {beatsPerBar}
        </text>
        <text x={80} y={TREBLE_TOP + 38} className="vid-score-time" textAnchor="middle">
          {beatUnit}
        </text>
        <text x={80} y={BASS_TOP + 18} className="vid-score-time" textAnchor="middle">
          {beatsPerBar}
        </text>
        <text x={80} y={BASS_TOP + 38} className="vid-score-time" textAnchor="middle">
          {beatUnit}
        </text>

        <text x={LEFT} y={34} className="vid-score-tempo">
          ♩ = {bpm}
        </text>
        {Array.from({ length: measures }, (_, measure) => (
          <text
            key={`measure-${measure}`}
            x={LEFT + measure * barBeats * beatW + 4}
            y={48}
            className="vid-score-measure"
          >
            {measure + 1}
          </text>
        ))}

        {Array.from({ length: Math.max(0, measures - 1) }, (_, index) => {
          const measure = index + 1;
          const x = LEFT + measure * barBeats * beatW;
          return (
            <line
              key={`bar-${measure}`}
              x1={x}
              x2={x}
              y1={TREBLE_TOP}
              y2={BASS_TOP + 32}
              className="vid-score-barline"
            />
          );
        })}
        <line
          x1={width - RIGHT}
          x2={width - RIGHT}
          y1={TREBLE_TOP}
          y2={BASS_TOP + 32}
          className="vid-score-barline"
        />
        <line
          x1={width - RIGHT - 4}
          x2={width - RIGHT - 4}
          y1={TREBLE_TOP}
          y2={BASS_TOP + 32}
          className="vid-score-barline thick"
        />

        {rests.map((rest) =>
          rest.kind === 'whole' ? (
            <rect
              key={rest.key}
              x={rest.x - 7}
              y={rest.y}
              width={14}
              height={4}
              rx={1}
              className="vid-score-rest"
            />
          ) : (
            <path
              key={rest.key}
              d={`M ${rest.x + 1} ${rest.y - 8} L ${rest.x - 3} ${rest.y - 4} L ${rest.x + 1} ${rest.y} L ${rest.x - 3} ${rest.y + 4} L ${rest.x + 2} ${rest.y + 9}`}
              className="vid-score-rest quarter"
            />
          ),
        )}

        {chords.map((chord) => (
          <g key={chord.key} className="vid-score-chord">
            {chord.stem && (
              <line
                x1={chord.stemX}
                x2={chord.stemX}
                y1={chord.stemDown ? chord.topY : chord.bottomY}
                y2={chord.stemEnd}
                className="vid-score-stem"
              />
            )}
            {chord.stem &&
              !chord.beamed &&
              chord.flags > 0 &&
              Array.from({ length: chord.flags }, (_, flag) => {
                const fy = chord.stemEnd + (chord.stemDown ? flag * 6 : -flag * 6);
                return (
                  <path
                    key={`flag-${flag}`}
                    d={
                      chord.stemDown
                        ? `M ${chord.stemX} ${fy} C ${chord.stemX - 9} ${fy - 3} ${chord.stemX - 11} ${fy - 10} ${chord.stemX - 4} ${fy - 13}`
                        : `M ${chord.stemX} ${fy} C ${chord.stemX + 9} ${fy + 3} ${chord.stemX + 11} ${fy + 10} ${chord.stemX + 4} ${fy + 13}`
                    }
                    className="vid-score-flag"
                  />
                );
              })}

            {chord.notes.map(({ note, info, staff, y, offsetX, value }) => {
              const x = chord.x + offsetX;
              const ledger: number[] = [];
              if (info.step < staff.bottomStep) {
                for (let step = staff.bottomStep - 2; step >= info.step; step -= 2) ledger.push(step);
              }
              if (info.step > staff.topStep) {
                for (let step = staff.topStep + 2; step <= info.step; step += 2) ledger.push(step);
              }
              const isSelected = selectedId === note.id;
              return (
                <g
                  key={note.id}
                  data-note-id={note.id}
                  className="vid-score-note"
                  onPointerDown={(event) => startDrag(event, note)}
                  onPointerMove={(event) => moveDrag(event, note.id)}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  onDoubleClick={(event) => {
                    event.stopPropagation();
                    removeNote(note.id);
                  }}
                >
                  <title>{`${noteName(note.pitch)} · ${note.start.toFixed(2)} s`}</title>
                  <rect x={x - 10} y={y - 12} width={24} height={24} fill="transparent" />
                  {ledger.map((step) => {
                    const ly = staff.top + (staff.topStep - step) * STEP;
                    return (
                      <line
                        key={`ledger-${step}`}
                        x1={x - 9}
                        x2={x + 9}
                        y1={ly}
                        y2={ly}
                        className="vid-score-ledger"
                      />
                    );
                  })}
                  {info.accidental > 0 && (
                    <text x={x - 17} y={y + 4} className="vid-score-accidental" textAnchor="middle">
                      ♯
                    </text>
                  )}
                  {isSelected && (
                    <ellipse
                      cx={x}
                      cy={y}
                      rx={10}
                      ry={8}
                      fill="none"
                      stroke={ACCENT}
                      strokeWidth={1.4}
                      opacity={0.9}
                    />
                  )}
                  <ellipse
                    cx={x}
                    cy={y}
                    rx={5.7}
                    ry={4}
                    transform={`rotate(-18 ${x} ${y})`}
                    fill={value.open ? 'none' : INK}
                    stroke={INK}
                    strokeWidth={1.4}
                  />
                  {value.dots > 0 && <circle cx={x + 10} cy={y} r={1.8} fill={INK} />}
                </g>
              );
            })}
          </g>
        ))}

        {beams.map((beam) => {
          const first = beam.chords[0];
          const last = beam.chords[beam.chords.length - 1];
          return (
            <g key={beam.key} className="vid-score-beam-group">
              <line
                x1={first.stemX - 1}
                x2={last.stemX + 1}
                y1={beam.beamY}
                y2={beam.beamY}
                className="vid-score-beam"
              />
              {beam.flags > 1 && (
                <line
                  x1={first.stemX - 1}
                  x2={last.stemX + 1}
                  y1={beam.beamY + (beam.stemDown ? -6 : 6)}
                  y2={beam.beamY + (beam.stemDown ? -6 : 6)}
                  className="vid-score-beam"
                />
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
