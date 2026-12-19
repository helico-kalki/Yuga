import { beatUnitOf, beatsPerBarOf, bpmOf } from './model';
import type { VidClip, VidDoc, VidMidiNote } from './types';

const PPQ = 480;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

function variableLength(value: number): number[] {
  let n = Math.max(0, Math.round(value));
  const bytes = [n & 0x7f];
  n >>= 7;
  while (n > 0) {
    bytes.unshift((n & 0x7f) | 0x80);
    n >>= 7;
  }
  return bytes;
}

const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));

interface RawEvent {
  tick: number;
  order: number;
  bytes: number[];
}

/** Build a Standard MIDI File (format 1) from the MIDI clips of a project. */
export function buildMidiFile(doc: VidDoc, clips: VidClip[]): Blob {
  const bpm = bpmOf(doc);
  const mpq = Math.round(60_000_000 / bpm);
  const beatsPerBar = beatsPerBarOf(doc);
  const beatUnit = beatUnitOf(doc);
  const denominator = Math.max(0, Math.round(Math.log2(beatUnit)));
  const ticksPerSecond = (bpm / 60) * PPQ;

  const tracks: number[][] = [];

  /* Tempo and time signature track. */
  const meta: RawEvent[] = [];
  let tick = 0;
  let bytes: number[] = [];
  const pushMeta = (kind: number, data: number[]) => {
    bytes = [
      ...bytes,
      ...variableLength(tick),
      0xff,
      kind,
      ...variableLength(data.length),
      ...data,
    ];
    tick = 0;
  };
  pushMeta(
    0x51,
    [(mpq >> 16) & 0xff, (mpq >> 8) & 0xff, mpq & 0xff],
  );
  pushMeta(0x58, [beatsPerBar, denominator, 24, 8]);
  bytes = [...bytes, 0x00, 0xff, 0x2f, 0x00];
  tracks.push(bytes);

  for (const source of doc.tracks) {
    const events: RawEvent[] = [];
    for (const clip of clips) {
      if (clip.kind !== 'midi' || clip.trackId !== source.id) continue;
      for (const note of clip.notes ?? []) {
        const start = clamp(note.start, 0, clip.duration);
        const end = clamp(note.start + note.duration, start, clip.duration);
        const onTick = Math.round((clip.start + start) * ticksPerSecond);
        const offTick = Math.max(onTick + 1, Math.round((clip.start + end) * ticksPerSecond));
        const pitch = clamp(Math.round(note.pitch), 0, 127) & 0x7f;
        const velocity = clamp(Math.round(note.velocity * 127), 1, 127) & 0x7f;
        events.push({ tick: onTick, order: 2, bytes: [0x90, pitch, velocity] });
        events.push({ tick: offTick, order: 1, bytes: [0x80, pitch, 0] });
      }
    }
    events.sort((a, b) => a.tick - b.tick || a.order - b.order);
    const out: number[] = [...variableLength(0), 0xff, 0x03, ...variableLength(source.name.length), ...ascii(source.name)];
    let last = 0;
    for (const event of events) {
      out.push(...variableLength(event.tick - last), ...event.bytes);
      last = event.tick;
    }
    out.push(0x00, 0xff, 0x2f, 0x00);
    tracks.push(out);
  }

  const header = [
    ...ascii('MThd'),
    0x00,
    0x00,
    0x00,
    0x06,
    0x00,
    0x01,
    (tracks.length >> 8) & 0xff,
    tracks.length & 0xff,
    (PPQ >> 8) & 0xff,
    PPQ & 0xff,
  ];
  const chunks: Uint8Array[] = [new Uint8Array(header)];
  for (const track of tracks) {
    const length = track.length;
    chunks.push(
      new Uint8Array([
        ...ascii('MTrk'),
        (length >> 24) & 0xff,
        (length >> 16) & 0xff,
        (length >> 8) & 0xff,
        length & 0xff,
        ...track,
      ]),
    );
  }
  return new Blob(chunks as BlobPart[], { type: 'audio/midi' });
}

export interface ImportedMidiTrack {
  name: string;
  notes: VidMidiNote[];
  end: number;
}

export interface ImportedMidi {
  bpm: number;
  beatsPerBar: number;
  beatUnit: number;
  tracks: ImportedMidiTrack[];
}

const readVar = (data: Uint8Array, cursor: { at: number }) => {
  let value = 0;
  for (let i = 0; i < 4; i += 1) {
    const byte = data[cursor.at++];
    if (byte === undefined) return value;
    value = (value << 7) | (byte & 0x7f);
    if (!(byte & 0x80)) break;
  }
  return value;
};

const textOf = (data: Uint8Array, from: number, length: number) =>
  new TextDecoder().decode(data.slice(from, from + length));

/** Parse a Standard MIDI File into notes per track. Tempo is read from the file. */
export function parseMidiFile(buffer: ArrayBuffer): ImportedMidi {
  const data = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let at = 0;
  const asciiAt = (index: number, length: number) =>
    textOf(data, index, length);
  if (asciiAt(0, 4) !== 'MThd') throw new Error('Not a MIDI file');
  const headerLength = view.getUint32(4);
  const format = view.getUint16(8);
  const trackCount = view.getUint16(10);
  const division = view.getUint16(12);
  if (division & 0x8000) throw new Error('SMPTE timing is not supported');
  at = 8 + headerLength;

  let bpm = 120;
  let beatsPerBar = 4;
  let beatUnit = 4;
  const rawTracks: { name: string; notes: { pitch: number; on: number; off: number; velocity: number }[] }[] = [];

  for (let t = 0; t < trackCount; t += 1) {
    while (at + 8 <= data.length && asciiAt(at, 4) !== 'MTrk') at += 1;
    if (at + 8 > data.length) break;
    const length = view.getUint32(at + 4);
    const start = at + 8;
    const end = start + length;
    const cursor = { at: start };
    let tick = 0;
    let running = 0;
    let name = `Track ${t + 1}`;
    const active = new Map<number, { tick: number; velocity: number }[]>();
    const notes: { pitch: number; on: number; off: number; velocity: number }[] = [];
    while (cursor.at < end) {
      tick += readVar(data, cursor);
      let status = data[cursor.at++];
      if (status === undefined) break;
      if (status < 0x80) {
        cursor.at -= 1;
        status = running;
      }
      if (status >= 0x80 && status < 0xf0) running = status;
      if (status === 0xff) {
        const kind = data[cursor.at++];
        const size = readVar(data, cursor);
        if (kind === 0x03) name = textOf(data, cursor.at, size) || name;
        if (kind === 0x51 && size === 3) {
          const mpq = (data[cursor.at] << 16) | (data[cursor.at + 1] << 8) | data[cursor.at + 2];
          if (mpq > 0) bpm = 60_000_000 / mpq;
        }
        if (kind === 0x58 && size >= 2) {
          beatsPerBar = Math.max(1, data[cursor.at]);
          beatUnit = Math.pow(2, data[cursor.at + 1] || 2);
        }
        cursor.at += size;
        if (kind === 0x2f) break;
        continue;
      }
      if (status === 0xf0 || status === 0xf7) {
        const size = readVar(data, cursor);
        cursor.at += size;
        continue;
      }
      const kind = status & 0xf0;
      const channel = status & 0x0f;
      const first = data[cursor.at++] ?? 0;
      let second = 0;
      const twoData = kind !== 0xc0 && kind !== 0xd0;
      if (twoData) second = data[cursor.at++] ?? 0;
      if (kind === 0x90 && second > 0) {
        const list = active.get(first) ?? [];
        list.push({ tick, velocity: second });
        active.set(first, list);
      } else if (kind === 0x80 || (kind === 0x90 && second === 0)) {
        const list = active.get(first);
        const entry = list?.shift();
        if (entry) {
          notes.push({
            pitch: first,
            on: entry.tick,
            off: Math.max(entry.tick + 1, tick),
            velocity: entry.velocity / 127,
          });
        }
      } else if (kind === 0xa0) {
        cursor.at += 1;
      }
      void channel;
    }
    rawTracks.push({ name, notes });
    at = end;
  }

  const secondsPerTick = 60 / bpm / division;
  void format;
  return {
    bpm: clamp(bpm, 20, 300),
    beatsPerBar: clamp(beatsPerBar, 1, 16),
    beatUnit: [2, 4, 8, 16].includes(beatUnit) ? beatUnit : 4,
    tracks: rawTracks
      .filter((track) => track.notes.length > 0)
      .map((track) => {
        const notes: VidMidiNote[] = track.notes.map((note, index) => ({
          id: `note_${Date.now().toString(36)}_${index}`,
          pitch: clamp(note.pitch, 0, 127),
          start: note.on * secondsPerTick,
          duration: Math.max(0.05, (note.off - note.on) * secondsPerTick),
          velocity: clamp(note.velocity, 0.05, 1),
        }));
        const end = Math.max(0, ...notes.map((note) => note.start + note.duration));
        return { name: track.name, notes, end };
      }),
  };
}
