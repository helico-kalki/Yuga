import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Music,
  Pause,
  Play,
  Plus,
  SkipBack,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getFile, putFile, type WorkspaceFile } from '../lib/storage';
import { download, slugify } from '../lib/utils';
import { toast } from '../lib/toast';
import { tr } from '../lib/i18n';
import { createTrack, createVidFile, normalizeVidDoc, vidExcerpt } from '../vid/model';
import type { VidClip, VidClipKind, VidDoc, VidMidiNote, VidWave } from '../vid/types';

type SaveState = 'saved' | 'saving' | 'dirty';
type DragState =
  | { kind: 'move'; id: string; startX: number; start: number }
  | { kind: 'trim'; id: string; startX: number; duration: number }
  | null;

const uid = () => `clip_${Math.random().toString(36).slice(2, 9)}`;
const PPS = 64;
const TRACK_H = 54;
const MIDI_LOW = 48;
const MIDI_HIGH = 72;
const ROW_H = 14;
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const noteName = (pitch: number) => `${NOTE_NAMES[pitch % 12]}${Math.floor(pitch / 12) - 1}`;
const midiFrequency = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12);
const snapNote = (value: number) => Math.round(value / 0.25) * 0.25;

/** Schedule every MIDI note that overlaps [from, ∞) on the given audio target. */
const scheduleMidi = (
  ctx: AudioContext,
  target: AudioNode,
  clips: VidClip[],
  from: number,
  at: number,
) => {
  const nodes: OscillatorNode[] = [];
  for (const clip of clips) {
    if (clip.kind !== 'midi') continue;
    for (const note of clip.notes ?? []) {
      const noteStart = clip.start + note.start;
      const noteEnd = Math.min(clip.start + clip.duration, noteStart + note.duration);
      if (noteEnd <= from || noteStart >= clip.start + clip.duration) continue;
      const begin = Math.max(noteStart, from);
      const length = noteEnd - begin;
      if (length <= 0) continue;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = clip.wave ?? 'triangle';
      osc.frequency.value = midiFrequency(note.pitch);
      const peak = Math.max(0.0005, note.velocity * clip.volume * 0.2);
      const when = Math.max(at, at + (begin - from));
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.exponentialRampToValueAtTime(peak, when + 0.015);
      gain.gain.setValueAtTime(peak, Math.max(when + 0.02, when + length - 0.04));
      gain.gain.exponentialRampToValueAtTime(0.0001, when + length);
      osc.connect(gain);
      gain.connect(target);
      osc.start(when);
      osc.stop(when + length + 0.03);
      nodes.push(osc);
    }
  }
  return nodes;
};
const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const mediaDuration = (src: string, kind: VidClipKind) =>
  new Promise<number>((resolve) => {
    if (kind === 'image') {
      resolve(5);
      return;
    }
    const el = document.createElement(kind === 'video' ? 'video' : 'audio');
    el.preload = 'metadata';
    el.onloadedmetadata = () => resolve(Number.isFinite(el.duration) ? el.duration : 5);
    el.onerror = () => resolve(5);
    el.src = src;
  });

export function VidPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [file, setFile] = useState<WorkspaceFile<VidDoc> | null>(null);
  const [doc, setDoc] = useState<VidDoc | null>(null);
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(Boolean(id));
  const [notFound, setNotFound] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [selected, setSelected] = useState<string | null>(null);
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [midiOpen, setMidiOpen] = useState<string | null>(null);
  const [activeTrack, setActiveTrack] = useState<string | null>(null);

  const mediaInput = useRef<HTMLInputElement>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const midiNodesRef = useRef<OscillatorNode[]>([]);
  const mediaRefs = useRef(new Map<string, HTMLMediaElement>());
  const drag = useRef<DragState>(null);
  const midiDrag = useRef<
    | { kind: 'move' | 'resize'; id: string; x: number; y: number; note: VidMidiNote }
    | null
  >(null);
  const playheadRef = useRef(0);
  const docRef = useRef<VidDoc | null>(null);
  const latestRef = useRef<{ file: WorkspaceFile<VidDoc> | null; doc: VidDoc | null; title: string }>({
    file: null,
    doc: null,
    title: '',
  });
  const dirtyRef = useRef(false);

  docRef.current = doc;
  playheadRef.current = playhead;
  latestRef.current = { file, doc, title };

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    getFile<VidDoc>(id).then((next) => {
      if (!next || next.app !== 'vid') {
        setNotFound(true);
        setLoading(false);
        return;
      }
      const data = normalizeVidDoc(next.data);
      setFile(next);
      setDoc(data);
      setTitle(next.name);
      setActiveTrack(data.tracks[0]?.id ?? null);
      setLoading(false);
    });
  }, [id]);

  /* Autosave the project after edits settle. */
  useEffect(() => {
    if (!doc || !file || !dirtyRef.current) return;
    setSaveState('saving');
    const timer = window.setTimeout(() => {
      const latest: WorkspaceFile<VidDoc> = {
        ...file,
        name: title || 'Video',
        data: doc,
        updatedAt: Date.now(),
        meta: { clips: doc.clips.length, excerpt: vidExcerpt(doc) },
      };
      putFile(latest).then(() => {
        setFile(latest);
        setSaveState('saved');
        dirtyRef.current = false;
        window.dispatchEvent(new CustomEvent('yuga:files-changed'));
      });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [doc, file, title]);

  useEffect(() => {
    const flush = () => {
      const current = latestRef.current;
      if (!current.file || !current.doc || !dirtyRef.current) return;
      void putFile({
        ...current.file,
        name: current.title || 'Video',
        data: current.doc,
        updatedAt: Date.now(),
        meta: { clips: current.doc.clips.length, excerpt: vidExcerpt(current.doc) },
      });
    };
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, []);

  const update = (changes: Partial<VidDoc>) => {
    dirtyRef.current = true;
    setSaveState('dirty');
    setDoc((current) => (current ? { ...current, ...changes } : current));
  };

  const patchClip = (clipId: string, changes: Partial<VidClip>) => {
    setDoc((current) =>
      current
        ? {
            ...current,
            clips: current.clips.map((clip) =>
              clip.id === clipId ? { ...clip, ...changes } : clip,
            ),
          }
        : current,
    );
    dirtyRef.current = true;
    setSaveState('dirty');
  };

  const trackIdForNewClip = activeTrack ?? doc?.tracks[0]?.id ?? null;
  const trackIndexFor = (clip: VidClip) =>
    Math.max(0, doc?.tracks.findIndex((track) => track.id === clip.trackId) ?? 0);
  const isMuted = (clip: VidClip) =>
    doc?.tracks.find((track) => track.id === clip.trackId)?.muted ?? false;

  const addTrack = () => {
    if (!doc) return;
    let number = doc.tracks.length + 1;
    while (doc.tracks.some((track) => track.name === `Track ${number}`)) number += 1;
    const track = createTrack(`Track ${number}`);
    update({ tracks: [...doc.tracks, track] });
    setActiveTrack(track.id);
  };

  const removeTrack = (trackId: string) => {
    if (!doc || doc.tracks.length <= 1) return;
    const tracks = doc.tracks.filter((track) => track.id !== trackId);
    const fallback = tracks[0].id;
    update({
      tracks,
      clips: doc.clips.map((clip) =>
        clip.trackId === trackId ? { ...clip, trackId: fallback } : clip,
      ),
    });
    if (activeTrack === trackId) setActiveTrack(fallback);
  };

  const renameTrack = (trackId: string, name: string) => {
    if (!doc) return;
    update({
      tracks: doc.tracks.map((track) =>
        track.id === trackId ? { ...track, name } : track,
      ),
    });
  };

  const toggleTrackMute = (trackId: string) => {
    if (!doc) return;
    if (playing) {
      setPlaying(false);
      stopMidi();
    }
    update({
      tracks: doc.tracks.map((track) =>
        track.id === trackId ? { ...track, muted: !track.muted } : track,
      ),
    });
  };

  const clipsEnd = Math.max(
    0,
    ...(doc?.clips.map((clip) => clip.start + clip.duration) ?? [0]),
  );
  const total = doc?.clips.length ? Math.max(2, clipsEnd + 0.5) : 10;

  const activeClip = doc?.clips.find(
    (clip) => playhead >= clip.start && playhead < clip.start + clip.duration,
  );

  const syncMedia = (time: number, shouldPlay: boolean) => {
    for (const clip of docRef.current?.clips ?? []) {
      const el = mediaRefs.current.get(clip.id);
      if (!el || clip.kind === 'image') continue;
      const inside = time >= clip.start && time < clip.start + clip.duration;
      if (inside) {
        const local = clamp(time - clip.start, 0, Math.max(0, clip.duration - 0.05));
        if (Math.abs(el.currentTime - local) > 0.25) el.currentTime = local;
        el.volume = isMuted(clip) ? 0 : clip.volume;
        if (shouldPlay) void el.play().catch(() => undefined);
        else el.pause();
      } else {
        el.pause();
      }
    }
  };

  const stopMidi = () => {
    for (const osc of midiNodesRef.current) {
      try {
        osc.stop();
      } catch {
        /* already stopped */
      }
    }
    midiNodesRef.current = [];
  };

  const startMidi = (from: number) => {
    if (!doc) return;
    if (!audioRef.current) audioRef.current = new AudioContext();
    const ctx = audioRef.current;
    void ctx.resume().catch(() => undefined);
    stopMidi();
    midiNodesRef.current = scheduleMidi(
      ctx,
      ctx.destination,
      doc.clips.filter((clip) => !isMuted(clip)),
      from,
      ctx.currentTime + 0.06,
    );
  };

  useEffect(() => {
    if (!playing) {
      syncMedia(playhead, false);
      return;
    }
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const next = playheadRef.current + (now - last) / 1000;
      last = now;
      if (next >= total) {
        setPlayhead(total);
        setPlaying(false);
        syncMedia(total, false);
        return;
      }
      playheadRef.current = next;
      setPlayhead(next);
      syncMedia(next, true);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, total]);

  useEffect(() => {
    if (!playing) {
      syncMedia(playhead, false);
      stopMidi();
    }
  }, [playhead, playing]);

  useEffect(() => () => {
    stopMidi();
    void audioRef.current?.close().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!midiOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMidiOpen(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [midiOpen]);

  const toggle = () => {
    if (playing) {
      setPlaying(false);
      stopMidi();
      return;
    }
    const from = playhead >= total - 0.05 ? 0 : playhead;
    if (from !== playhead) {
      playheadRef.current = 0;
      setPlayhead(0);
    }
    startMidi(from);
    setPlaying(true);
  };

  const addMedia = async (files: FileList | File[]) => {
    if (!doc) return;
    const list = Array.from(files);
    if (!list.length) return;
    const clips: VidClip[] = [];
    let cursor = playhead;
    for (const media of list) {
      const kind: VidClipKind = media.type.startsWith('video')
        ? 'video'
        : media.type.startsWith('audio')
          ? 'audio'
          : 'image';
      const src = await readAsDataUrl(media);
      const duration = await mediaDuration(src, kind);
      clips.push({
        id: uid(),
        kind,
        name: media.name.replace(/\.[^.]+$/, ''),
        src,
        trackId: trackIdForNewClip ?? undefined,
        start: cursor,
        duration,
        volume: 1,
      });
      cursor += duration;
    }
    update({ clips: [...doc.clips, ...clips] });
    if (clips[0]) setSelected(clips[0].id);
  };

  const addMidi = () => {
    if (!doc) return;
    setPlaying(false);
    stopMidi();
    const clip: VidClip = {
      id: uid(),
      kind: 'midi',
      name: tr('MIDI-Clip'),
      src: '',
      trackId: trackIdForNewClip ?? undefined,
      start: playhead,
      duration: 4,
      volume: 0.9,
      wave: 'triangle',
      notes: [
        { id: uid(), pitch: 60, start: 0, duration: 0.5, velocity: 0.8 },
        { id: uid(), pitch: 64, start: 0.75, duration: 0.5, velocity: 0.8 },
        { id: uid(), pitch: 67, start: 1.5, duration: 0.75, velocity: 0.8 },
      ],
    };
    update({ clips: [...doc.clips, clip] });
    setSelected(clip.id);
    setMidiOpen(clip.id);
  };

  const updateNotes = (clipId: string, notes: VidMidiNote[]) => {
    patchClip(clipId, { notes });
  };

  const removeClip = (clipId: string) => {
    if (!doc) return;
    mediaRefs.current.delete(clipId);
    if (midiOpen === clipId) setMidiOpen(null);
    if (playing) {
      setPlaying(false);
      stopMidi();
    }
    update({ clips: doc.clips.filter((clip) => clip.id !== clipId) });
    if (selected === clipId) setSelected(null);
  };

  /* ---------------------------------------------------------- *
   * Renderer: canvas frames + MediaRecorder, WebM out.
   * ---------------------------------------------------------- */
  const render = async () => {
    if (!doc || !doc.clips.length || rendering) return;
    if (typeof MediaRecorder === 'undefined') {
      toast(tr('Dieser Browser kann nicht rendern'), 'error');
      return;
    }
    setRendering(true);
    setPlaying(false);
    setProgress(0);
    const width = doc.width;
    const height = doc.height;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;

    const hasSound = doc.clips.some((clip) => clip.kind !== 'image');
    const audioCtx = hasSound ? new AudioContext() : null;
    const destination = audioCtx?.createMediaStreamDestination() ?? null;
    const media = new Map<string, HTMLMediaElement>();
    const images = new Map<string, HTMLImageElement>();
    const sources: AudioNode[] = [];

    for (const clip of [...doc.clips].sort((a, b) => trackIndexFor(b) - trackIndexFor(a))) {
      if (clip.kind === 'image') {
        const image = new Image();
        image.src = clip.src;
        images.set(clip.id, image);
        continue;
      }
      if (clip.kind === 'midi') continue;
      const el = document.createElement(clip.kind === 'video' ? 'video' : 'audio');
      el.src = clip.src;
      el.preload = 'auto';
      el.crossOrigin = 'anonymous';
      const muted = isMuted(clip);
      el.volume = clip.volume;
      el.muted = muted;
      el.load();
      media.set(clip.id, el);
      if (audioCtx && destination && !muted) {
        try {
          const source = audioCtx.createMediaElementSource(el);
          source.connect(destination);
          sources.push(source);
        } catch {
          /* a media element without audio simply contributes no track */
        }
      }
    }

    const stream = canvas.captureStream(30);
    if (destination) {
      for (const track of destination.stream.getAudioTracks()) stream.addTrack(track);
    }
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : 'video/webm';
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    const finished = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });
    recorder.start(250);
    void audioCtx?.resume().catch(() => undefined);
    const lead = audioCtx && destination ? 0.12 : 0;
    if (audioCtx && destination) {
      scheduleMidi(
        audioCtx,
        destination,
        doc.clips.filter((clip) => !isMuted(clip)),
        0,
        audioCtx.currentTime + lead,
      );
    }

    const started = performance.now() + lead * 1000;
    const draw = (time: number) => {
      const t = (time - started) / 1000;
      if (t >= total) return false;
      setProgress(Math.max(0, Math.min(1, t / total)));
      ctx.fillStyle = doc.background;
      ctx.fillRect(0, 0, width, height);
      for (const clip of [...doc.clips].sort((a, b) => trackIndexFor(b) - trackIndexFor(a))) {
        const inside = t >= clip.start && t < clip.start + clip.duration;
        const el = media.get(clip.id);
        if (el && clip.kind !== 'image') {
          const local = t - clip.start;
          if (inside) {
            if (el.currentTime < local - 0.15 || el.currentTime > local + 0.15) {
              el.currentTime = Math.max(0, local);
            }
            if (el.paused) void el.play().catch(() => undefined);
            el.volume = isMuted(clip) ? 0 : clip.volume;
          } else if (!el.paused) {
            el.pause();
          }
        }
        if (!inside) continue;
        if (clip.kind === 'video' && el instanceof HTMLVideoElement) {
          const scale = Math.min(width / el.videoWidth, height / el.videoHeight);
          const w = el.videoWidth * scale;
          const h = el.videoHeight * scale;
          if (w && h) ctx.drawImage(el, (width - w) / 2, (height - h) / 2, w, h);
        } else if (clip.kind === 'image') {
          const img = images.get(clip.id);
          if (img?.complete && img.naturalWidth) {
            const scale = Math.min(width / img.naturalWidth, height / img.naturalHeight);
            const w = img.naturalWidth * scale;
            const h = img.naturalHeight * scale;
            ctx.drawImage(img, (width - w) / 2, (height - h) / 2, w, h);
          }
        }
      }
      return true;
    };

    await new Promise<void>((resolve) => {
      const step = (now: number) => {
        if (draw(now)) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });

    recorder.stop();
    await finished;
    for (const el of media.values()) el.pause();
    if (audioCtx) await audioCtx.close().catch(() => undefined);
    setRendering(false);
    setProgress(1);
    download(slugify(title || 'video') + '.webm', new Blob(chunks, { type: 'video/webm' }), 'video/webm');
    toast(tr('Video gerendert'));
  };

  if (!id) {
    return (
      <main className="vid vid-empty">
        <span className="eyebrow">Vid</span>
        <h1>{tr('Video und Audio schneiden')}</h1>
        <p className="vid-muted">{tr('Clips auf eine Timeline legen, in der Vorschau prüfen und als WebM rendern.')}</p>
        <button
          className="btn primary"
          onClick={async () => {
            const created = await createVidFile();
            navigate(`/vid/${created.id}`);
          }}
        >
          <Plus size={14} /> {tr('Neues Video')}
        </button>
      </main>
    );
  }

  if (notFound) {
    return (
      <main className="vid vid-empty">
        <span className="eyebrow">Vid</span>
        <h1>{tr('Projekt nicht gefunden')}</h1>
        <button className="btn primary" onClick={() => navigate('/?app=vid')}>
          {tr('Zu Files')}
        </button>
      </main>
    );
  }

  if (loading || !doc) {
    return (
      <main className="vid vid-empty" aria-busy="true">
        <span className="eyebrow">Vid</span>
        <div className="page-loading-dots" aria-hidden>
          <i /> <i /> <i />
        </div>
      </main>
    );
  }

  const selectedClip = doc.clips.find((clip) => clip.id === selected) ?? null;
  const midiClip = doc.clips.find((clip) => clip.id === midiOpen && clip.kind === 'midi') ?? null;
  const midiRows = Array.from({ length: MIDI_HIGH - MIDI_LOW + 1 }, (_, index) => MIDI_HIGH - index);
  const status =
    saveState === 'saving'
      ? tr('speichert …')
      : saveState === 'dirty'
        ? tr('ungespeichert')
        : tr('gespeichert');

  return (
    <main className="vid">
      <div className="vid-head">
        <button className="iconbtn" onClick={() => navigate('/?app=vid')} title={tr('Files')}>
          <ArrowLeft size={16} />
        </button>
        <div className="vid-title-wrap">
          <span className="eyebrow">Vid · Timeline</span>
          <input
            className="vid-title"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              dirtyRef.current = true;
              setSaveState('dirty');
            }}
            placeholder={tr('Unbenanntes Video')}
          />
        </div>
        <span className={`vid-save mono ${saveState}`}>{status}</span>
        <div className="vid-head-actions">
          <button className="btn sm" onClick={() => mediaInput.current?.click()}>
            <Plus size={13} /> {tr('Medien')}
          </button>
          <button className="btn sm" onClick={addMidi} title={tr('MIDI-Clip anlegen')}>
            <Music size={13} /> MIDI
          </button>
          <button className="btn primary sm" onClick={() => void render()} disabled={!doc.clips.length || rendering}>
            {rendering ? <Loader2 className="spin" size={13} /> : <Download size={13} />}
            {rendering ? `${Math.round(progress * 100)} %` : 'WebM'}
          </button>
        </div>
      </div>

      <div className="vid-body">
        <div
          className="vid-preview"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            if (event.dataTransfer.files?.length) void addMedia(event.dataTransfer.files);
          }}
        >
          <div className="vid-stage" style={{ aspectRatio: `${doc.width} / ${doc.height}`, background: doc.background }}>
            {[...doc.clips]
              .sort((a, b) => trackIndexFor(b) - trackIndexFor(a))
              .map((clip) => {
              if (clip.kind === 'audio') {
                return (
                  <audio
                    key={clip.id}
                    ref={(node) => {
                      if (node) mediaRefs.current.set(clip.id, node);
                      else mediaRefs.current.delete(clip.id);
                    }}
                    src={clip.src}
                    preload="auto"
                  />
                );
              }
              const inside = playhead >= clip.start && playhead < clip.start + clip.duration;
              if (clip.kind === 'midi') {
                return (
                  <div key={clip.id} className={`vid-layer vid-midi-layer ${inside ? 'on' : ''}`}>
                    <Music size={28} />
                    <span>{clip.name}</span>
                    <span className="mono">{clip.notes?.length ?? 0} {tr('Noten')}</span>
                  </div>
                );
              }
              return (
                <div
                  key={clip.id}
                  className={`vid-layer ${inside ? 'on' : ''}`}
                  data-clip={clip.id}
                >
                  {clip.kind === 'video' ? (
                    <video
                      ref={(node) => {
                        if (node) mediaRefs.current.set(clip.id, node);
                        else mediaRefs.current.delete(clip.id);
                      }}
                      src={clip.src}
                      preload="auto"
                      playsInline
                      onLoadedMetadata={() => syncMedia(playheadRef.current, false)}
                    />
                  ) : (
                    <img src={clip.src} alt={clip.name} />
                  )}
                </div>
              );
            })}
            {!doc.clips.length && (
              <button className="vid-drop" onClick={() => mediaInput.current?.click()}>
                <Film size={22} />
                <span>{tr('Video, Audio oder Bild hinzufügen')}</span>
                <span className="mono">{tr('klicken oder hierher ziehen')}</span>
              </button>
            )}
            <div className="vid-playbar">
              <button className="iconbtn" onClick={() => { setPlayhead(0); setPlaying(false); }} title={tr('Zum Anfang')}>
                <SkipBack size={15} />
              </button>
              <button className="vid-play" onClick={toggle} title={playing ? tr('Pause') : tr('Abspielen')}>
                {playing ? <Pause size={16} /> : <Play size={16} />}
              </button>
              <span className="mono vid-time">
                {playhead.toFixed(2)} / {total.toFixed(2)} s
              </span>
            </div>
          </div>
          <div className="vid-preview-meta mono">
            <span>
              {doc.width} × {doc.height}
            </span>
            <span>{activeClip ? activeClip.name : tr('kein Clip')}</span>
          </div>
        </div>

        <aside className="vid-panel">
          <div className="vid-panel-head mono">{tr('Clip')}</div>
          {selectedClip ? (
            <>
              <input
                className="field"
                value={selectedClip.name}
                onChange={(event) => patchClip(selectedClip.id, { name: event.target.value })}
                aria-label={tr('Name')}
              />
              <div className="vid-row">
                <span>{tr('Typ')}</span>
                <span className="mono">
                  {selectedClip.kind === 'video' ? <Film size={12} /> : selectedClip.kind === 'audio' || selectedClip.kind === 'midi' ? <Music size={12} /> : <ImageIcon size={12} />}
                  {selectedClip.kind}
                </span>
              </div>
              <label className="vid-field">
                <span>{tr('Spur')}</span>
                <select
                  className="field"
                  value={selectedClip.trackId ?? doc.tracks[0]?.id ?? ''}
                  onChange={(event) => {
                    patchClip(selectedClip.id, { trackId: event.target.value });
                    setActiveTrack(event.target.value);
                  }}
                >
                  {doc.tracks.map((track, index) => (
                    <option key={track.id} value={track.id}>
                      {index + 1} · {track.name}
                    </option>
                  ))}
                </select>
              </label>
              {selectedClip.kind === 'midi' && (
                <>
                  <button className="btn sm" onClick={() => { setPlaying(false); stopMidi(); setMidiOpen(selectedClip.id); }}>
                    <Music size={12} /> {tr('MIDI bearbeiten')}
                  </button>
                  <label className="vid-field">
                    <span>{tr('Klang')}</span>
                    <select
                      className="field"
                      value={selectedClip.wave ?? 'triangle'}
                      onChange={(event) => patchClip(selectedClip.id, { wave: event.target.value as VidWave })}
                    >
                      <option value="sine">Sine</option>
                      <option value="triangle">Triangle</option>
                      <option value="square">Square</option>
                      <option value="sawtooth">Saw</option>
                    </select>
                  </label>
                </>
              )}
              <label className="vid-field">
                <span>{tr('Start')} (s)</span>
                <input
                  className="field"
                  type="number"
                  step={0.1}
                  min={0}
                  value={Number(selectedClip.start.toFixed(2))}
                  onChange={(event) =>
                    patchClip(selectedClip.id, { start: Math.max(0, Number(event.target.value) || 0) })
                  }
                />
              </label>
              <label className="vid-field">
                <span>{tr('Länge')} (s)</span>
                <input
                  className="field"
                  type="number"
                  step={0.1}
                  min={0.1}
                  value={Number(selectedClip.duration.toFixed(2))}
                  onChange={(event) =>
                    patchClip(selectedClip.id, { duration: Math.max(0.1, Number(event.target.value) || 0.1) })
                  }
                />
              </label>
              <label className="vid-field">
                <span>
                  <Volume2 size={12} /> {tr('Lautstärke')}
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={selectedClip.volume}
                  onChange={(event) => patchClip(selectedClip.id, { volume: Number(event.target.value) })}
                />
              </label>
              <button className="btn sm danger" onClick={() => removeClip(selectedClip.id)}>
                <Trash2 size={12} /> {tr('Clip löschen')}
              </button>
            </>
          ) : (
            <p className="vid-muted">{tr('Clip in der Timeline auswählen.')}</p>
          )}

          <div className="vid-panel-head mono" style={{ marginTop: 8 }}>
            {tr('Projekt')}
          </div>
          <label className="vid-field">
            <span>{tr('Breite')}</span>
            <input
              className="field"
              type="number"
              min={160}
              max={3840}
              value={doc.width}
              onChange={(event) => update({ width: clamp(Number(event.target.value) || 1280, 160, 3840) })}
            />
          </label>
          <label className="vid-field">
            <span>{tr('Höhe')}</span>
            <input
              className="field"
              type="number"
              min={90}
              max={2160}
              value={doc.height}
              onChange={(event) => update({ height: clamp(Number(event.target.value) || 720, 90, 2160) })}
            />
          </label>
          <label className="vid-field">
            <span>{tr('Hintergrund')}</span>
            <input
              type="color"
              value={doc.background}
              onChange={(event) => update({ background: event.target.value })}
            />
          </label>
        </aside>
      </div>

      <div className="vid-timeline">
        <div className="vid-timeline-head mono">
          <span>
            {tr('Timeline')} · {doc.tracks.length}{' '}
            {tr(doc.tracks.length === 1 ? 'Spur' : 'Spuren')}
          </span>
          <div className="vid-timeline-actions">
            <span>
              {doc.clips.length} {tr(doc.clips.length === 1 ? 'Clip' : 'Clips')}
            </span>
            <button className="btn sm" onClick={addTrack} title={tr('Spur hinzufügen')}>
              <Plus size={12} /> {tr('Track')}
            </button>
          </div>
        </div>
        <div className="vid-timeline-body">
          <div className="vid-track-heads">
            <div className="vid-track-head-spacer" />
            {doc.tracks.map((track, index) => (
              <div
                key={track.id}
                className={`vid-track-head ${activeTrack === track.id ? 'on' : ''} ${track.muted ? 'muted' : ''}`}
                style={{ height: TRACK_H }}
                onClick={() => setActiveTrack(track.id)}
              >
                <span className="mono vid-track-index">{index + 1}</span>
                <input
                  className="vid-track-name"
                  value={track.name}
                  aria-label={tr('Spurname')}
                  onFocus={() => setActiveTrack(track.id)}
                  onChange={(event) => renameTrack(track.id, event.target.value)}
                />
                <button
                  className={`iconbtn ${track.muted ? 'on' : ''}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    toggleTrackMute(track.id);
                  }}
                  title={tr(track.muted ? 'Spur laut schalten' : 'Spur stummschalten')}
                >
                  {track.muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                </button>
                <button
                  className="iconbtn"
                  disabled={doc.tracks.length <= 1}
                  onClick={(event) => {
                    event.stopPropagation();
                    removeTrack(track.id);
                  }}
                  title={tr('Spur löschen')}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
          <div className="vid-timeline-main">
            <div className="vid-ruler mono">
              {Array.from({ length: Math.ceil(total) + 1 }, (_, index) => (
                <span key={index} style={{ left: index * PPS }}>
                  {index}s
                </span>
              ))}
            </div>
            <div
              className="vid-tracks"
              style={{ height: doc.tracks.length * TRACK_H }}
              onPointerDown={(event) => {
                if ((event.target as HTMLElement).closest('[data-clip]')) return;
                const rect = event.currentTarget.getBoundingClientRect();
                const time = clamp((event.clientX - rect.left + event.currentTarget.scrollLeft) / PPS, 0, total);
                playheadRef.current = time;
                setPlayhead(time);
              }}
            >
              {doc.tracks.map((track, index) => (
                <div
                  key={track.id}
                  className={`vid-track-row ${activeTrack === track.id ? 'on' : ''}`}
                  style={{ top: index * TRACK_H, height: TRACK_H }}
                  title={track.name}
                />
              ))}
              {[...doc.clips]
                .sort((a, b) => trackIndexFor(a) - trackIndexFor(b))
                .map((clip) => {
                const trackIndex = trackIndexFor(clip);
                return (
                  <div
                    key={clip.id}
                    data-clip={clip.id}
                    className={`vid-clip ${clip.kind} ${selected === clip.id ? 'on' : ''} ${isMuted(clip) ? 'muted' : ''}`}
                    style={{
                      top: trackIndex * TRACK_H + 5,
                      left: clip.start * PPS,
                      width: Math.max(18, clip.duration * PPS),
                    }}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      setSelected(clip.id);
                      setActiveTrack(clip.trackId ?? null);
                      try {
                        event.currentTarget.setPointerCapture(event.pointerId);
                      } catch {
                        /* synthetic pointers have no capture target */
                      }
                      drag.current = {
                        kind: 'move',
                        id: clip.id,
                        startX: event.clientX,
                        start: clip.start,
                      };
                    }}
                    onPointerMove={(event) => {
                      const state = drag.current;
                      if (!state || state.kind !== 'move' || state.id !== clip.id) return;
                      const next = Math.max(0, state.start + (event.clientX - state.startX) / PPS);
                      patchClip(clip.id, { start: Number(next.toFixed(2)) });
                      const tracksEl = event.currentTarget.closest('.vid-tracks');
                      if (tracksEl instanceof HTMLElement) {
                        const rect = tracksEl.getBoundingClientRect();
                        const index = clamp(
                          Math.floor((event.clientY - rect.top) / TRACK_H),
                          0,
                          doc.tracks.length - 1,
                        );
                        const trackId = doc.tracks[index]?.id;
                        if (trackId && trackId !== clip.trackId) {
                          patchClip(clip.id, { trackId });
                          setActiveTrack(trackId);
                        }
                      }
                    }}
                    onPointerUp={() => {
                      drag.current = null;
                    }}
                  >
                    <span className="vid-clip-name">
                      {clip.kind === 'video' ? <Film size={11} /> : clip.kind === 'audio' || clip.kind === 'midi' ? <Music size={11} /> : <ImageIcon size={11} />}
                      {clip.name || clip.kind}
                    </span>
                    <span
                      className="vid-clip-trim"
                      onPointerDown={(event) => {
                        event.stopPropagation();
                        setSelected(clip.id);
                        try {
                          event.currentTarget.setPointerCapture(event.pointerId);
                        } catch {
                          /* synthetic pointers have no capture target */
                        }
                        drag.current = {
                          kind: 'trim',
                          id: clip.id,
                          startX: event.clientX,
                          duration: clip.duration,
                        };
                      }}
                      onPointerMove={(event) => {
                        const state = drag.current;
                        if (!state || state.kind !== 'trim' || state.id !== clip.id) return;
                        const next = Math.max(0.2, state.duration + (event.clientX - state.startX) / PPS);
                        patchClip(clip.id, { duration: Number(next.toFixed(2)) });
                      }}
                      onPointerUp={() => {
                        drag.current = null;
                      }}
                    />
                  </div>
                );
              })}
              <div className="vid-playhead" style={{ left: playhead * PPS }} />
            </div>
          </div>
        </div>
      </div>

      <input
        ref={mediaInput}
        type="file"
        accept="video/*,audio/*,image/*"
        multiple
        style={{ display: 'none' }}
        onChange={(event) => {
          if (event.target.files) void addMedia(event.target.files);
          event.target.value = '';
        }}
      />

      {midiClip && (
        <div className="vid-midi-scrim">
          <div className="vid-midi-modal" role="dialog" aria-label={tr('MIDI-Editor')}>
            <div className="vid-midi-head">
              <div className="vid-midi-title">
                <Music size={15} />
                <input
                  className="field"
                  value={midiClip.name}
                  onChange={(event) => patchClip(midiClip.id, { name: event.target.value })}
                  aria-label={tr('Name')}
                />
              </div>
              <label className="vid-midi-wave">
                {tr('Klang')}
                <select
                  className="field"
                  value={midiClip.wave ?? 'triangle'}
                  onChange={(event) => patchClip(midiClip.id, { wave: event.target.value as VidWave })}
                >
                  <option value="sine">Sine</option>
                  <option value="triangle">Triangle</option>
                  <option value="square">Square</option>
                  <option value="sawtooth">Saw</option>
                </select>
              </label>
              <button
                className="btn sm"
                onClick={() => updateNotes(midiClip.id, [])}
                disabled={!midiClip.notes?.length}
              >
                <Trash2 size={12} /> {tr('Noten löschen')}
              </button>
              <button className="iconbtn" onClick={() => setMidiOpen(null)} title={tr('Schließen')}>
                <X size={15} />
              </button>
            </div>

            <div className="vid-midi-body">
              <div className="vid-midi-keys" style={{ height: midiRows.length * ROW_H }}>
                {midiRows.map((pitch) => (
                  <span
                    key={pitch}
                    className={NOTE_NAMES[pitch % 12].includes('#') ? 'black' : ''}
                    style={{ height: ROW_H }}
                  >
                    {NOTE_NAMES[pitch % 12] === 'C' ? noteName(pitch) : NOTE_NAMES[pitch % 12]}
                  </span>
                ))}
              </div>
              <div
                className="vid-midi-grid"
                style={{
                  height: midiRows.length * ROW_H,
                  backgroundSize: `${(0.25 / midiClip.duration) * 100}% 100%, 100% ${ROW_H}px`,
                }}
                onPointerDown={(event) => {
                  if ((event.target as HTMLElement).closest('.vid-midi-note')) return;
                  const rect = event.currentTarget.getBoundingClientRect();
                  const x = event.clientX - rect.left;
                  const y = event.clientY - rect.top;
                  const pitch = clamp(MIDI_HIGH - Math.floor(y / ROW_H), MIDI_LOW, MIDI_HIGH - 1);
                  const start = clamp(
                    snapNote((x / rect.width) * midiClip.duration),
                    0,
                    Math.max(0, midiClip.duration - 0.25),
                  );
                  updateNotes(midiClip.id, [
                    ...(midiClip.notes ?? []),
                    { id: uid(), pitch, start, duration: 0.5, velocity: 0.8 },
                  ]);
                }}
              >
                {midiRows.map((pitch) => (
                  <span
                    key={pitch}
                    className={`vid-midi-row ${NOTE_NAMES[pitch % 12].includes('#') ? 'black' : ''}`}
                    style={{ top: (MIDI_HIGH - pitch) * ROW_H, height: ROW_H }}
                  />
                ))}
                {(midiClip.notes ?? []).map((note) => (
                  <div
                    key={note.id}
                    className="vid-midi-note"
                    style={{
                      left: `${(note.start / midiClip.duration) * 100}%`,
                      width: `${Math.max(1.5, (note.duration / midiClip.duration) * 100)}%`,
                      top: (MIDI_HIGH - note.pitch) * ROW_H + 1,
                      height: ROW_H - 2,
                    }}
                    title={`${noteName(note.pitch)} · ${note.start.toFixed(2)}s`}
                    onDoubleClick={() =>
                      updateNotes(midiClip.id, (midiClip.notes ?? []).filter((n) => n.id !== note.id))
                    }
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      try {
                        event.currentTarget.setPointerCapture(event.pointerId);
                      } catch {
                        /* synthetic pointers have no capture target */
                      }
                      midiDrag.current = {
                        kind: 'move',
                        id: note.id,
                        x: event.clientX,
                        y: event.clientY,
                        note: { ...note },
                      };
                    }}
                    onPointerMove={(event) => {
                      const state = midiDrag.current;
                      if (!state || state.kind !== 'move' || state.id !== note.id) return;
                      const grid = event.currentTarget.closest('.vid-midi-grid');
                      if (!(grid instanceof HTMLElement)) return;
                      const rect = grid.getBoundingClientRect();
                      const dx = ((event.clientX - state.x) / rect.width) * midiClip.duration;
                      const dy = Math.round((event.clientY - state.y) / ROW_H);
                      const start = clamp(
                        snapNote(state.note.start + dx),
                        0,
                        Math.max(0, midiClip.duration - state.note.duration),
                      );
                      const pitch = clamp(state.note.pitch - dy, MIDI_LOW, MIDI_HIGH - 1);
                      updateNotes(
                        midiClip.id,
                        (midiClip.notes ?? []).map((n) =>
                          n.id === note.id ? { ...n, start, pitch } : n,
                        ),
                      );
                    }}
                    onPointerUp={() => {
                      midiDrag.current = null;
                    }}
                  >
                    <span className="mono">{noteName(note.pitch)}</span>
                    <span
                      className="vid-midi-resize"
                      onPointerDown={(event) => {
                        event.stopPropagation();
                        try {
                          event.currentTarget.setPointerCapture(event.pointerId);
                        } catch {
                          /* synthetic pointers have no capture target */
                        }
                        midiDrag.current = {
                          kind: 'resize',
                          id: note.id,
                          x: event.clientX,
                          y: event.clientY,
                          note: { ...note },
                        };
                      }}
                      onPointerMove={(event) => {
                        const state = midiDrag.current;
                        if (!state || state.kind !== 'resize' || state.id !== note.id) return;
                        const grid = event.currentTarget.closest('.vid-midi-grid');
                        if (!(grid instanceof HTMLElement)) return;
                        const rect = grid.getBoundingClientRect();
                        const dx = ((event.clientX - state.x) / rect.width) * midiClip.duration;
                        const duration = clamp(
                          snapNote(state.note.duration + dx),
                          0.25,
                          midiClip.duration - state.note.start,
                        );
                        updateNotes(
                          midiClip.id,
                          (midiClip.notes ?? []).map((n) =>
                            n.id === note.id ? { ...n, duration } : n,
                          ),
                        );
                      }}
                      onPointerUp={() => {
                        midiDrag.current = null;
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="vid-midi-foot mono">
              {tr('Klick: Note hinzufügen · Ziehen: Tonhöhe/Position · Rechter Rand: Länge · Doppelklick: löschen')}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
