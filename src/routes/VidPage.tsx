import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent,
} from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CopyPlus,
  Diamond,
  Download,
  Film,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  Music,
  Pause,
  Play,
  Plus,
  SkipBack,
  SkipForward,
  Terminal as TerminalIcon,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  getFile,
  listFiles,
  onFilesChanged,
  putFile,
  type WorkspaceFile,
} from '../lib/storage';
import { download, slugify } from '../lib/utils';
import { toast } from '../lib/toast';
import { tr } from '../lib/i18n';
import { openTerminalForFile } from '../lib/openTerminal';
import { useFileUpdated } from '../lib/aiActions';
import {
  clipAlpha,
  clipGain,
  clipValue,
  createTrack,
  createVidFile,
  KEYFRAME_RANGE,
  normalizeClip,
  normalizeVidDoc,
  vidExcerpt,
} from '../vid/model';
import { Notation } from '../vid/Notation';
import { SoundSelect } from '../vid/SoundSelect';
import { instrumentForClip, scheduleMidi } from '../vid/sounds';
import type { Doc } from '../docs/types';
import type { PicsDoc } from '../pics/types';
import type {
  VidClip,
  VidClipKind,
  VidDoc,
  VidKeyframe,
  VidKeyframeProperty,
  VidMidiNote,
} from '../vid/types';

type SaveState = 'saved' | 'saving' | 'dirty';
type VidContextMenu = {
  x: number;
  y: number;
  clipId: string | null;
  time: number;
  trackId?: string | null;
};
type DragState =
  | { kind: 'move'; id: string; startX: number; start: number }
  | { kind: 'trim'; id: string; startX: number; duration: number }
  | {
      kind: 'keyframe';
      id: string;
      keyframeId: string;
      startX: number;
      at: number;
    }
  | null;

const uid = () => `clip_${Math.random().toString(36).slice(2, 9)}`;
const PPS = 64;
const TRACK_H = 54;
const MIDI_LOW = 48;
const MIDI_HIGH = 72;
const ROW_H = 14;

const keyframeLabel = (property: VidKeyframeProperty) => {
  switch (property) {
    case 'opacity':
      return tr('Deckkraft');
    case 'volume':
      return tr('Lautstärke');
    case 'x':
      return tr('Position X');
    case 'y':
      return tr('Position Y');
    case 'scale':
      return tr('Skalierung');
    case 'rotation':
      return tr('Drehung');
  }
};

const keyframeValueText = (key: VidKeyframe) => {
  switch (key.property) {
    case 'rotation':
      return `${Math.round(key.value)}°`;
    case 'x':
    case 'y':
      return `${Math.round(key.value)}%`;
    default:
      return `${Math.round(key.value * 100)}%`;
  }
};

const keyframeInput = (key: VidKeyframe) => {
  const [min, max] = KEYFRAME_RANGE[key.property];
  const factor = key.property === 'scale' ? 100 : 1;
  return {
    min: min * factor,
    max: max * factor,
    step: key.property === 'opacity' || key.property === 'volume' ? 0.01 : 1,
    factor,
    value: Number((key.value * factor).toFixed(2)),
  };
};

const keyframePropertiesFor = (clip: VidClip): VidKeyframeProperty[] => {
  switch (clip.kind) {
    case 'image':
      return ['x', 'y', 'scale', 'rotation', 'opacity'];
    case 'video':
      return ['opacity', 'volume'];
    case 'midi':
      return ['opacity', 'volume'];
    case 'audio':
      return ['volume'];
    default:
      return ['opacity', 'volume'];
  }
};

const imageTransform = (clip: VidClip, time: number) =>
  `translate(${clipValue(clip, 'x', time)}%, ${clipValue(clip, 'y', time)}%) rotate(${clipValue(
    clip,
    'rotation',
    time,
  )}deg) scale(${clipValue(clip, 'scale', time)})`;
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const noteName = (pitch: number) => `${NOTE_NAMES[pitch % 12]}${Math.floor(pitch / 12) - 1}`;
const snapNote = (value: number) => Math.round(value / 0.25) * 0.25;
const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** Common 16:9 export sizes, from tiny previews to UHD. */
const RESOLUTION_PRESETS = [
  { id: '144p', label: '144p', width: 256, height: 144 },
  { id: '240p', label: '240p', width: 426, height: 240 },
  { id: '360p', label: '360p', width: 640, height: 360 },
  { id: '480p', label: '480p', width: 854, height: 480 },
  { id: '720p', label: '720p', width: 1280, height: 720 },
  { id: '1080p', label: '1080p', width: 1920, height: 1080 },
  { id: '1440p', label: '1440p', width: 2560, height: 1440 },
  { id: '4k', label: '4K', width: 3840, height: 2160 },
] as const;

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
  const [midiView, setMidiView] = useState<'roll' | 'score'>('roll');
  const [activeTrack, setActiveTrack] = useState<string | null>(null);
  const [selectedKeyframe, setSelectedKeyframe] = useState<string | null>(null);
  const [imageSizes, setImageSizes] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const [contextMenu, setContextMenu] = useState<VidContextMenu | null>(null);
  const [projectOpen, setProjectOpen] = useState(false);
  const [projectFiles, setProjectFiles] = useState<WorkspaceFile[]>([]);
  const [projectLoading, setProjectLoading] = useState(false);
  const [projectBusy, setProjectBusy] = useState<string | null>(null);
  const [stageSize, setStageSize] = useState<{ width: number; height: number } | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    trackId: string | null;
    time: number;
  } | null>(null);

  const mediaInput = useRef<HTMLInputElement>(null);
  const mediaPlacement = useRef<{
    start?: number;
    trackId?: string | null;
  } | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const midiNodesRef = useRef<AudioScheduledSourceNode[]>([]);
  const mediaRefs = useRef(new Map<string, HTMLMediaElement>());
  const drag = useRef<DragState>(null);
  const scaleDrag = useRef<{
    id: string;
    scale: number;
    cx: number;
    cy: number;
    distance: number;
  } | null>(null);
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
  const projectSyncBusy = useRef(false);

  docRef.current = doc;
  playheadRef.current = playhead;
  latestRef.current = { file, doc, title };

  /* The chat can rename the project from its own tab. */
  useFileUpdated(file?.id, (update) => {
    if (update.name) setTitle(update.name);
  });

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
      void syncProjectClips(data);
    });
  }, [id]);

  /* Pix/Canvas files announce their saves; Trax remaps linked clips. */
  useEffect(() => {
    let timer = 0;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void syncProjectClips(), 250);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') schedule();
    };
    const stopListening = onFilesChanged(schedule);
    window.addEventListener('focus', schedule);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(timer);
      stopListening();
      window.removeEventListener('focus', schedule);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  /* Size the stage to the preview area without distorting the project aspect. */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !doc) return;
    const fitStage = () => {
      const availableWidth = canvas.clientWidth;
      const availableHeight = canvas.clientHeight;
      if (!availableWidth || !availableHeight) return;
      const ratio = doc.width / doc.height;
      let width = Math.min(availableWidth, 1000);
      let height = width / ratio;
      if (height > availableHeight) {
        height = availableHeight;
        width = height * ratio;
      }
      setStageSize((current) =>
        current &&
        Math.abs(current.width - width) < 0.5 &&
        Math.abs(current.height - height) < 0.5
          ? current
          : { width, height },
      );
    };
    fitStage();
    const observer = new ResizeObserver(fitStage);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [doc?.width, doc?.height]);

  /* Autosave the project after edits settle. */
  useEffect(() => {
    if (!doc || !file || !dirtyRef.current) return;
    setSaveState('saving');
    const timer = window.setTimeout(() => {
      const latest: WorkspaceFile<VidDoc> = {
        ...file,
        name: title || 'Track',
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
        name: current.title || 'Track',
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

  const openTerminalForTrack = async () => {
    const current = latestRef.current;
    if (!current.file || !current.doc) return;
    await putFile({
      ...current.file,
      name: current.title || 'Track',
      data: current.doc,
      updatedAt: Date.now(),
      meta: { clips: current.doc.clips.length, excerpt: vidExcerpt(current.doc) },
    });
    openTerminalForFile(navigate, current.file.id);
  };

  const update = (changes: Partial<VidDoc>) => {
    dirtyRef.current = true;
    setSaveState('dirty');
    setDoc((current) => (current ? { ...current, ...changes } : current));
  };

  /** Re-render project clips when their Pix or Canvas source has changed. */
  const syncProjectClips = async (sourceDoc?: VidDoc | null) => {
    const current = sourceDoc ?? docRef.current;
    if (!current || projectSyncBusy.current) return;
    const linked = current.clips.filter((clip) => clip.project);
    if (!linked.length) return;
    projectSyncBusy.current = true;
    try {
      const media = await import('../vid/projectMedia');
      const updates = new Map<
        string,
        { src: string; project: NonNullable<VidClip['project']> }
      >();
      for (const clip of linked) {
        const ref = clip.project!;
        const file = await getFile(ref.fileId);
        if (!file || file.app !== ref.app) continue;
        if (!clip.src || ref.updatedAt !== file.updatedAt) {
          try {
            const src =
              ref.app === 'pics'
                ? await media.renderPicsProject(file.data as PicsDoc)
                : await media.renderCanvasProject(file.data as Doc);
            if (src) {
              updates.set(clip.id, {
                src,
                project: { ...ref, updatedAt: file.updatedAt },
              });
            }
          } catch {
            /* keep the last good render if a source cannot be drawn */
          }
        }
      }
      if (!updates.size) return;
      setDoc((latest) =>
        latest
          ? {
              ...latest,
              clips: latest.clips.map((clip) => {
                const next = updates.get(clip.id);
                return next ? { ...clip, ...next } : clip;
              }),
            }
          : latest,
      );
      dirtyRef.current = true;
      setSaveState('dirty');
    } finally {
      projectSyncBusy.current = false;
    }
  };

  const patchClip = (clipId: string, changes: Partial<VidClip>) => {
    setDoc((current) =>
      current
        ? {
            ...current,
            clips: current.clips.map((clip) =>
              clip.id === clipId ? normalizeClip({ ...clip, ...changes }) : clip,
            ),
          }
        : current,
    );
    dirtyRef.current = true;
    setSaveState('dirty');
  };

  const addAllKeyframes = (clip: VidClip) => {
    const at = Number(clamp(playhead - clip.start, 0, clip.duration).toFixed(2));
    const existing = clip.keyframes ?? [];
    const missing = keyframePropertiesFor(clip).filter(
      (property) =>
        !existing.some(
          (key) => key.property === property && Math.abs(key.at - at) < 0.005,
        ),
    );
    if (!missing.length) {
      const match = existing.find(
        (key) => Math.abs(key.at - at) < 0.005,
      );
      if (match) setSelectedKeyframe(match.id);
      return;
    }
    const keyframes: VidKeyframe[] = [
      ...existing,
      ...missing.map((property) => ({
        id: uid(),
        property,
        at,
        value: clipValue(clip, property, playhead),
      })),
    ];
    patchClip(clip.id, { keyframes });
    setSelectedKeyframe(keyframes[keyframes.length - missing.length].id);
  };

  const addKeyframe = (clip: VidClip, property: VidKeyframeProperty) => {
    const keyframe: VidKeyframe = {
      id: uid(),
      property,
      at: Number(clamp(playhead - clip.start, 0, clip.duration).toFixed(2)),
      value: clipValue(clip, property, playhead),
    };
    patchClip(clip.id, { keyframes: [...(clip.keyframes ?? []), keyframe] });
    setSelectedKeyframe(keyframe.id);
  };

  /** Diamond button that sets a keyframe for one property at the playhead. */
  const keyframeAdder = (clip: VidClip, property: VidKeyframeProperty) => (
    <button
      type="button"
      className="vid-key-set"
      title={tr('Keyframe setzen')}
      aria-label={`${tr('Keyframe setzen')} · ${keyframeLabel(property)}`}
      onClick={(event) => {
        event.preventDefault();
        addKeyframe(clip, property);
      }}
    >
      <Diamond size={11} />
    </button>
  );

  const updateKeyframe = (
    clip: VidClip,
    keyframeId: string,
    changes: Partial<VidKeyframe>,
  ) => {
    patchClip(clip.id, {
      keyframes: (clip.keyframes ?? []).map((key) =>
        key.id === keyframeId ? { ...key, ...changes } : key,
      ),
    });
  };

  const removeKeyframe = (clip: VidClip, keyframeId: string) => {
    patchClip(clip.id, {
      keyframes: (clip.keyframes ?? []).filter((key) => key.id !== keyframeId),
    });
    setSelectedKeyframe((current) => (current === keyframeId ? null : current));
  };

  const beginScale = (event: PointerEvent<HTMLElement>, clip: VidClip) => {
    event.preventDefault();
    event.stopPropagation();
    setSelected(clip.id);
    const stage = event.currentTarget.closest('.vid-stage');
    if (!(stage instanceof HTMLElement)) return;
    const rect = stage.getBoundingClientRect();
    const cx =
      rect.left +
      rect.width / 2 +
      (clipValue(clip, 'x', playheadRef.current) / 100) * rect.width;
    const cy =
      rect.top +
      rect.height / 2 +
      (clipValue(clip, 'y', playheadRef.current) / 100) * rect.height;
    scaleDrag.current = {
      id: clip.id,
      scale: clip.scale ?? 1,
      cx,
      cy,
      distance: Math.max(1, Math.hypot(event.clientX - cx, event.clientY - cy)),
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* synthetic pointers have no capture target */
    }
  };

  const moveScale = (event: PointerEvent<HTMLElement>) => {
    const state = scaleDrag.current;
    if (!state) return;
    const distance = Math.hypot(event.clientX - state.cx, event.clientY - state.cy);
    const scale = clamp(state.scale * (distance / state.distance), 0.1, 4);
    patchClip(state.id, { scale: Number(scale.toFixed(2)) });
  };

  const endScale = () => {
    scaleDrag.current = null;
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
        el.volume = isMuted(clip) ? 0 : clipGain(clip, time);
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

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
    };
  }, [contextMenu]);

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

  const addMedia = async (
    files: FileList | File[],
    placement?: { start?: number; trackId?: string | null },
  ) => {
    if (!doc) return;
    const list = Array.from(files);
    if (!list.length) return;
    const clips: VidClip[] = [];
    let cursor = Math.max(0, placement?.start ?? playhead);
    const trackId = placement?.trackId ?? trackIdForNewClip;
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
        trackId: trackId ?? undefined,
        start: cursor,
        duration,
        volume: 1,
        opacity: 1,
      });
      cursor += duration;
    }
    update({ clips: [...doc.clips, ...clips] });
    if (placement?.trackId) setActiveTrack(placement.trackId);
    if (clips[0]) setSelected(clips[0].id);
  };

  const openProjects = async () => {
    setProjectOpen(true);
    setProjectLoading(true);
    try {
      const [pics, canvases] = await Promise.all([
        listFiles('pics'),
        listFiles('canvas'),
      ]);
      setProjectFiles(
        [...canvases, ...pics].sort((a, b) => b.updatedAt - a.updatedAt),
      );
    } finally {
      setProjectLoading(false);
    }
  };

  const addProjectClip = async (file: WorkspaceFile) => {
    if (!doc) return;
    setProjectBusy(file.id);
    try {
      const media = await import('../vid/projectMedia');
      const src =
        file.app === 'pics'
          ? await media.renderPicsProject(file.data as PicsDoc)
          : await media.renderCanvasProject(file.data as Doc);
      if (!src) {
        toast(tr('Projekt hat noch kein Bild'), 'error');
        return;
      }
      const clip: VidClip = {
        id: uid(),
        kind: 'image',
        name: file.name,
        src,
        trackId: trackIdForNewClip ?? undefined,
        start: Math.max(0, playhead),
        duration: 5,
        volume: 1,
        opacity: 1,
        project: {
          app: file.app as 'pics' | 'canvas',
          fileId: file.id,
          updatedAt: file.updatedAt,
        },
      };
      update({ clips: [...doc.clips, clip] });
      setSelected(clip.id);
      setProjectOpen(false);
    } catch {
      toast(tr('Projekt konnte nicht geladen werden'), 'error');
    } finally {
      setProjectBusy(null);
    }
  };

  const dragHasFiles = (event: DragEvent<HTMLElement>) =>
    Array.from(event.dataTransfer.types).includes('Files');

  const dropPoint = (event: DragEvent<HTMLDivElement>) => {
    if (!doc) return null;
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    const time = clamp(
      (event.clientX - rect.left + el.scrollLeft) / PPS,
      0,
      total,
    );
    const index = clamp(
      Math.floor((event.clientY - rect.top) / TRACK_H),
      0,
      Math.max(0, doc.tracks.length - 1),
    );
    return { time, trackId: doc.tracks[index]?.id ?? null };
  };

  const addMidi = (at = playhead) => {
    if (!doc) return;
    setPlaying(false);
    stopMidi();
    const clip: VidClip = {
      id: uid(),
      kind: 'midi',
      name: tr('MIDI-Clip'),
      src: '',
      trackId: trackIdForNewClip ?? undefined,
      start: Math.max(0, at),
      duration: 4,
      volume: 0.9,
      sound: 'piano',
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

  const duplicateClip = (clip: VidClip) => {
    if (!doc) return;
    const copy: VidClip = {
      ...clip,
      id: uid(),
      start: Math.max(0, clip.start + clip.duration),
      keyframes: clip.keyframes?.map((key) => ({ ...key, id: uid() })),
      notes: clip.notes?.map((note) => ({ ...note, id: uid() })),
      project: clip.project ? { ...clip.project } : undefined,
    };
    update({ clips: [...doc.clips, copy] });
    setSelected(copy.id);
    setContextMenu(null);
  };

  const seekTo = (time: number) => {
    const next = Math.max(0, time);
    playheadRef.current = next;
    setPlayhead(next);
  };

  const insertMediaAt = (time: number, trackId?: string | null) => {
    mediaPlacement.current = { start: Math.max(0, time), trackId };
    mediaInput.current?.click();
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
        const alpha = clipAlpha(clip, t);
        const el = media.get(clip.id);
        if (el && clip.kind !== 'image') {
          const local = t - clip.start;
          if (inside) {
            if (el.currentTime < local - 0.15 || el.currentTime > local + 0.15) {
              el.currentTime = Math.max(0, local);
            }
            if (el.paused) void el.play().catch(() => undefined);
            el.volume = isMuted(clip) ? 0 : clipGain(clip, t);
          } else if (!el.paused) {
            el.pause();
          }
        }
        if (!inside) continue;
        ctx.globalAlpha = alpha;
        if (clip.kind === 'video' && el instanceof HTMLVideoElement) {
          const scale = Math.min(width / el.videoWidth, height / el.videoHeight);
          const w = el.videoWidth * scale;
          const h = el.videoHeight * scale;
          if (w && h) ctx.drawImage(el, (width - w) / 2, (height - h) / 2, w, h);
        } else if (clip.kind === 'image') {
          const img = images.get(clip.id);
          if (img?.complete && img.naturalWidth) {
            const fit = Math.min(width / img.naturalWidth, height / img.naturalHeight);
            const scale = clipValue(clip, 'scale', t);
            const w = img.naturalWidth * fit * scale;
            const h = img.naturalHeight * fit * scale;
            const x = (clipValue(clip, 'x', t) / 100) * width;
            const y = (clipValue(clip, 'y', t) / 100) * height;
            ctx.save();
            ctx.translate(width / 2 + x, height / 2 + y);
            ctx.rotate((clipValue(clip, 'rotation', t) * Math.PI) / 180);
            ctx.drawImage(img, -w / 2, -h / 2, w, h);
            ctx.restore();
          }
        }
        ctx.globalAlpha = 1;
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
        <span className="eyebrow">Trax</span>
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
        <span className="eyebrow">Trax</span>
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
        <span className="eyebrow">Trax</span>
        <div className="page-loading-dots" aria-hidden>
          <i /> <i /> <i />
        </div>
      </main>
    );
  }

  const selectedClip = doc.clips.find((clip) => clip.id === selected) ?? null;
  const contextClip = contextMenu?.clipId
    ? doc.clips.find((clip) => clip.id === contextMenu.clipId) ?? null
    : null;
  const selectedKey =
    selectedClip?.keyframes?.find((key) => key.id === selectedKeyframe) ?? null;
  const selectedKeyInput = selectedKey ? keyframeInput(selectedKey) : null;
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
          <span className="eyebrow">Trax · Timeline</span>
          <input
            className="vid-title"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              dirtyRef.current = true;
              setSaveState('dirty');
            }}
            placeholder={tr('Track')}
          />
        </div>
        <span className={`vid-save mono ${saveState}`}>{status}</span>
        <div className="vid-head-actions">
          <button
            className="btn sm"
            onClick={() => void openTerminalForTrack()}
            disabled={!file}
            title={tr('Chat mit diesem Projekt als Kontext')}
          >
            <TerminalIcon size={13} /> Terminal
          </button>
          <button className="btn sm" onClick={() => mediaInput.current?.click()}>
            <Plus size={13} /> {tr('Medien')}
          </button>
          <button
            className="btn sm"
            onClick={() => void openProjects()}
            title={tr('Pix-Projekt oder Canvas einfügen')}
          >
            <LayoutGrid size={13} /> {tr('Projekte')}
          </button>
          <button className="btn sm" onClick={() => addMidi()} title={tr('MIDI-Clip anlegen')}>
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
          <div className="vid-canvas" ref={canvasRef}>
          <div
            className="vid-stage"
            style={{
              width: stageSize?.width,
              height: stageSize?.height,
              aspectRatio: `${doc.width} / ${doc.height}`,
              background: doc.background,
            }}
          >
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
              const alpha = inside ? clipAlpha(clip, playhead) : 0;
              if (clip.kind === 'midi') {
                return (
                  <div
                    key={clip.id}
                    className={`vid-layer vid-midi-layer ${inside ? 'on' : ''}`}
                    style={inside ? { opacity: alpha } : undefined}
                  >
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
                  style={
                    inside
                      ? {
                          opacity: alpha,
                          pointerEvents: clip.kind === 'image' ? 'auto' : undefined,
                        }
                      : undefined
                  }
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
                    <img
                      src={clip.src}
                      alt={clip.name}
                      style={{ transform: imageTransform(clip, playhead) }}
                      onPointerDown={() => setSelected(clip.id)}
                      onLoad={(event) => {
                        const image = event.currentTarget;
                        setImageSizes((current) => {
                          const prev = current[clip.id];
                          if (
                            prev?.width === image.naturalWidth &&
                            prev?.height === image.naturalHeight
                          ) {
                            return current;
                          }
                          return {
                            ...current,
                            [clip.id]: {
                              width: image.naturalWidth,
                              height: image.naturalHeight,
                            },
                          };
                        });
                      }}
                    />
                  )}
                </div>
              );
            })}
            {selectedClip?.kind === 'image' &&
              (() => {
                const natural = imageSizes[selectedClip.id];
                const inside =
                  playhead >= selectedClip.start &&
                  playhead < selectedClip.start + selectedClip.duration;
                if (!natural || !inside) return null;
                const stageAspect = doc.width / doc.height;
                const imageAspect = natural.width / natural.height;
                const width =
                  imageAspect > stageAspect ? 100 : (imageAspect / stageAspect) * 100;
                const height =
                  imageAspect > stageAspect ? (stageAspect / imageAspect) * 100 : 100;
                const left = (100 - width) / 2;
                const top = (100 - height) / 2;
                const scale = clipValue(selectedClip, 'scale', playhead);
                const x = clipValue(selectedClip, 'x', playhead);
                const y = clipValue(selectedClip, 'y', playhead);
                const rotation = clipValue(selectedClip, 'rotation', playhead);
                const corners = [
                  { key: 'nw', x: left, y: top },
                  { key: 'ne', x: left + width, y: top },
                  { key: 'sw', x: left, y: top + height },
                  { key: 'se', x: left + width, y: top + height },
                ];
                return (
                  <div
                    className="vid-scaler"
                    role="group"
                    aria-label={tr('Bild skalieren')}
                  >
                    <span
                      className="vid-scaler-frame"
                      style={{
                        transform: `translate(${x}%, ${y}%) rotate(${rotation}deg) scale(${scale})`,
                      }}
                    >
                      <span
                        className="vid-scaler-box"
                        style={{
                          left: `${left}%`,
                          top: `${top}%`,
                          width: `${width}%`,
                          height: `${height}%`,
                        }}
                      />
                      {corners.map((corner) => (
                        <span
                          key={corner.key}
                          className={`vid-scale-handle ${corner.key}`}
                          title={tr('Bild skalieren')}
                          style={{
                            left: `${corner.x}%`,
                            top: `${corner.y}%`,
                            transform: `scale(${1 / scale}) translate(-50%, -50%)`,
                          }}
                          onPointerDown={(event) => beginScale(event, selectedClip)}
                          onPointerMove={moveScale}
                          onPointerUp={endScale}
                          onPointerCancel={endScale}
                        />
                      ))}
                    </span>
                    <span className="vid-scale-value mono">
                      {Math.round(scale * 100)} %
                    </span>
                  </div>
                );
              })()}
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
                    <SoundSelect
                      value={instrumentForClip(selectedClip)}
                      onChange={(sound) => patchClip(selectedClip.id, { sound })}
                    />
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
              {selectedClip.kind === 'image' && (
                <>
                  <div className="vid-panel-head mono" style={{ marginTop: 4 }}>
                    {tr('Geometrie')}
                  </div>
                  <div className="vid-fade-fields">
                    <label className="vid-field">
                      <span>
                        X (%)
                        {keyframeAdder(selectedClip, 'x')}
                      </span>
                      <input
                        className="field"
                        type="number"
                        min={-100}
                        max={100}
                        step={1}
                        value={Number((selectedClip.x ?? 0).toFixed(1))}
                        onChange={(event) =>
                          patchClip(selectedClip.id, { x: Number(event.target.value) || 0 })
                        }
                      />
                    </label>
                    <label className="vid-field">
                      <span>
                        Y (%)
                        {keyframeAdder(selectedClip, 'y')}
                      </span>
                      <input
                        className="field"
                        type="number"
                        min={-100}
                        max={100}
                        step={1}
                        value={Number((selectedClip.y ?? 0).toFixed(1))}
                        onChange={(event) =>
                          patchClip(selectedClip.id, { y: Number(event.target.value) || 0 })
                        }
                      />
                    </label>
                  </div>
                  <label className="vid-field">
                    <span>
                      {tr('Skalierung')} (%)
                      {keyframeAdder(selectedClip, 'scale')}
                    </span>
                    <input
                      className="field"
                      type="number"
                      min={10}
                      max={400}
                      step={1}
                      value={Math.round((selectedClip.scale ?? 1) * 100)}
                      onChange={(event) =>
                        patchClip(selectedClip.id, {
                          scale: (Number(event.target.value) || 100) / 100,
                        })
                      }
                    />
                  </label>
                  <label className="vid-field">
                    <span>
                      {tr('Drehung')} (°)
                      {keyframeAdder(selectedClip, 'rotation')}
                    </span>
                    <input
                      className="field"
                      type="number"
                      min={-180}
                      max={180}
                      step={1}
                      value={Math.round(selectedClip.rotation ?? 0)}
                      onChange={(event) =>
                        patchClip(selectedClip.id, { rotation: Number(event.target.value) || 0 })
                      }
                    />
                  </label>
                </>
              )}
              <label className="vid-field">
                <span>
                  <Volume2 size={12} /> {tr('Lautstärke')}
                  {keyframeAdder(selectedClip, 'volume')}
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
              <label className="vid-field">
                <span>
                  {tr('Deckkraft')}
                  {keyframeAdder(selectedClip, 'opacity')}
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={selectedClip.opacity ?? 1}
                  onChange={(event) =>
                    patchClip(selectedClip.id, { opacity: Number(event.target.value) })
                  }
                />
              </label>
              <div className="vid-fade-fields">
                <label className="vid-field">
                  <span>{tr('Einblenden (s)')}</span>
                  <input
                    className="field"
                    type="number"
                    min={0}
                    max={Math.max(
                      0,
                      selectedClip.duration - (selectedClip.fadeOut ?? 0),
                    )}
                    step={0.1}
                    value={Number((selectedClip.fadeIn ?? 0).toFixed(2))}
                    onChange={(event) =>
                      patchClip(selectedClip.id, {
                        fadeIn: clamp(
                          Number(event.target.value) || 0,
                          0,
                          Math.max(
                            0,
                            selectedClip.duration - (selectedClip.fadeOut ?? 0),
                          ),
                        ),
                      })
                    }
                  />
                </label>
                <label className="vid-field">
                  <span>{tr('Ausblenden (s)')}</span>
                  <input
                    className="field"
                    type="number"
                    min={0}
                    max={Math.max(
                      0,
                      selectedClip.duration - (selectedClip.fadeIn ?? 0),
                    )}
                    step={0.1}
                    value={Number((selectedClip.fadeOut ?? 0).toFixed(2))}
                    onChange={(event) =>
                      patchClip(selectedClip.id, {
                        fadeOut: clamp(
                          Number(event.target.value) || 0,
                          0,
                          Math.max(
                            0,
                            selectedClip.duration - (selectedClip.fadeIn ?? 0),
                          ),
                        ),
                      })
                    }
                  />
                </label>
              </div>
              <div className="vid-key-all">
                <button
                  className="btn sm"
                  onClick={() => addAllKeyframes(selectedClip)}
                  title={tr('Keyframe für alle Attribute setzen')}
                >
                  <Diamond size={11} /> {tr('Alle Attribute')}
                </button>
                <span className="mono">
                  {Number(
                    clamp(
                      playhead - selectedClip.start,
                      0,
                      selectedClip.duration,
                    ).toFixed(2),
                  )}
                  s
                </span>
              </div>
              {(selectedClip.keyframes ?? []).length ? (
                <>
                  <div className="vid-panel-head mono" style={{ marginTop: 4 }}>
                    {tr('Keyframes')}
                  </div>
                  <div className="vid-key-list">
                    {(selectedClip.keyframes ?? []).map((key) => (
                      <button
                        key={key.id}
                        className={`vid-key-chip ${key.property} ${selectedKeyframe === key.id ? 'on' : ''}`}
                        onClick={() => setSelectedKeyframe(key.id)}
                      >
                        <span className="mono">{key.at.toFixed(2)}s</span>
                        <span>
                          {keyframeLabel(key.property)}
                        </span>
                        <span className="mono">{keyframeValueText(key)}</span>
                      </button>
                    ))}
                  </div>
                  {selectedKey && selectedKeyInput && (
                    <div className="vid-key-edit">
                      <div className="vid-fade-fields">
                        <label className="vid-field">
                          <span>{tr('Zeit (s)')}</span>
                          <input
                            className="field"
                            type="number"
                            min={0}
                            max={selectedClip.duration}
                            step={0.05}
                            value={Number(selectedKey.at.toFixed(2))}
                            onChange={(event) =>
                              updateKeyframe(selectedClip, selectedKey.id, {
                                at: Number(event.target.value) || 0,
                              })
                            }
                          />
                        </label>
                        <label className="vid-field">
                          <span>{tr('Wert')}</span>
                          <input
                            className="field"
                            type="number"
                            min={selectedKeyInput.min}
                            max={selectedKeyInput.max}
                            step={selectedKeyInput.step}
                            value={selectedKeyInput.value}
                            onChange={(event) =>
                              updateKeyframe(selectedClip, selectedKey.id, {
                                value: clamp(
                                  (Number(event.target.value) || 0) / selectedKeyInput.factor,
                                  KEYFRAME_RANGE[selectedKey.property][0],
                                  KEYFRAME_RANGE[selectedKey.property][1],
                                ),
                              })
                            }
                          />
                        </label>
                      </div>
                      <button
                        className="btn sm danger"
                        onClick={() => removeKeyframe(selectedClip, selectedKey.id)}
                      >
                        <Trash2 size={12} /> {tr('Keyframe löschen')}
                      </button>
                    </div>
                  )}
                </>
              ) : null}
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
            <span>{tr('Auflösung')}</span>
            <select
              className="field"
              value={
                RESOLUTION_PRESETS.find(
                  (preset) => preset.width === doc.width && preset.height === doc.height,
                )?.id ?? 'custom'
              }
              onChange={(event) => {
                const preset = RESOLUTION_PRESETS.find((item) => item.id === event.target.value);
                if (preset) update({ width: preset.width, height: preset.height });
              }}
            >
              {RESOLUTION_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label} · {preset.width} × {preset.height}
                </option>
              ))}
              <option value="custom">{tr('Benutzerdefiniert')}</option>
            </select>
          </label>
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
              onDragOver={(event) => {
                if (!dragHasFiles(event)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'copy';
                const point = dropPoint(event);
                if (point) setDropTarget(point);
              }}
              onDragLeave={(event) => {
                if (event.currentTarget.contains(event.relatedTarget as Node)) return;
                setDropTarget(null);
              }}
              onDrop={(event) => {
                if (!dragHasFiles(event)) return;
                event.preventDefault();
                const point = dropPoint(event);
                setDropTarget(null);
                if (event.dataTransfer.files.length) {
                  void addMedia(event.dataTransfer.files, {
                    start: point ? Number(point.time.toFixed(2)) : undefined,
                    trackId: point?.trackId,
                  });
                }
              }}
              onContextMenu={(event) => {
                if ((event.target as HTMLElement).closest('[data-clip]')) return;
                event.preventDefault();
                const rect = event.currentTarget.getBoundingClientRect();
                const time = clamp(
                  (event.clientX - rect.left + event.currentTarget.scrollLeft) / PPS,
                  0,
                  total,
                );
                const index = clamp(
                  Math.floor((event.clientY - rect.top) / TRACK_H),
                  0,
                  Math.max(0, doc.tracks.length - 1),
                );
                setContextMenu({
                  x: event.clientX,
                  y: event.clientY,
                  clipId: null,
                  time: Number(time.toFixed(2)),
                  trackId: doc.tracks[index]?.id ?? null,
                });
              }}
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
                  className={`vid-track-row ${activeTrack === track.id ? 'on' : ''} ${dropTarget?.trackId === track.id ? 'drop' : ''}`}
                  style={{ top: index * TRACK_H, height: TRACK_H }}
                  title={track.name}
                />
              ))}
              {[...doc.clips]
                .sort((a, b) => trackIndexFor(a) - trackIndexFor(b))
                .map((clip) => {
                const trackIndex = trackIndexFor(clip);
                const clipWidth = Math.max(18, clip.duration * PPS);
                const fadeIn = clamp(clip.fadeIn ?? 0, 0, clip.duration);
                const fadeOut = clamp(clip.fadeOut ?? 0, 0, clip.duration);
                const inPx = Math.min(clipWidth, fadeIn * PPS);
                const outPx = Math.min(clipWidth, fadeOut * PPS);
                const isSelected = selected === clip.id;
                return (
                  <div
                    key={clip.id}
                    data-clip={clip.id}
                    className={`vid-clip ${clip.kind} ${isSelected ? 'on' : ''} ${isMuted(clip) ? 'muted' : ''}`}
                    style={{
                      top: trackIndex * TRACK_H + 5,
                      left: clip.start * PPS,
                      width: clipWidth,
                    }}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setSelected(clip.id);
                      setActiveTrack(clip.trackId ?? null);
                      setContextMenu({
                        x: event.clientX,
                        y: event.clientY,
                        clipId: clip.id,
                        time: clip.start,
                      });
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
                      {clip.kind === 'video' ? (
                        <Film size={11} />
                      ) : clip.kind === 'audio' || clip.kind === 'midi' ? (
                        <Music size={11} />
                      ) : clip.project ? (
                        <LayoutGrid size={11} />
                      ) : (
                        <ImageIcon size={11} />
                      )}
                      {clip.name || clip.kind}
                    </span>
                    {(inPx > 0.5 || outPx > 0.5) && (
                      <svg
                        className="vid-clip-fades"
                        viewBox={`0 0 ${clipWidth} 44`}
                        preserveAspectRatio="none"
                        aria-hidden="true"
                      >
                        {inPx > 0.5 && (
                          <path d={`M 0 0 L ${inPx} 0 L 0 44 Z`} />
                        )}
                        {outPx > 0.5 && (
                          <path
                            d={`M ${clipWidth} 0 L ${clipWidth - outPx} 0 L ${clipWidth} 44 Z`}
                          />
                        )}
                      </svg>
                    )}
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
                    {(clip.keyframes ?? []).map((key) => (
                      <span
                        key={key.id}
                        className={`vid-keyframe ${key.property} ${selectedKeyframe === key.id ? 'on' : ''}`}
                        style={{
                          left: Math.max(3, Math.min(clipWidth - 3, key.at * PPS)),
                        }}
                        title={`${keyframeLabel(key.property)} · ${key.at.toFixed(
                          2,
                        )}s · ${keyframeValueText(key)}`}
                        onPointerDown={(event) => {
                          event.stopPropagation();
                          setSelected(clip.id);
                          setSelectedKeyframe(key.id);
                          try {
                            event.currentTarget.setPointerCapture(event.pointerId);
                          } catch {
                            /* synthetic pointers have no capture target */
                          }
                          drag.current = {
                            kind: 'keyframe',
                            id: clip.id,
                            keyframeId: key.id,
                            startX: event.clientX,
                            at: key.at,
                          };
                        }}
                        onPointerMove={(event) => {
                          const state = drag.current;
                          if (
                            !state ||
                            state.kind !== 'keyframe' ||
                            state.keyframeId !== key.id
                          )
                            return;
                          const at = clamp(
                            state.at + (event.clientX - state.startX) / PPS,
                            0,
                            clip.duration,
                          );
                          updateKeyframe(clip, key.id, {
                            at: Number(at.toFixed(2)),
                          });
                        }}
                        onPointerUp={() => {
                          drag.current = null;
                        }}
                        onDoubleClick={(event) => {
                          event.stopPropagation();
                          removeKeyframe(clip, key.id);
                        }}
                      />
                    ))}
                  </div>
                );
              })}
              {dropTarget && (
                <div
                  className="vid-drop-target"
                  style={{
                    left: dropTarget.time * PPS,
                    top:
                      Math.max(
                        0,
                        doc.tracks.findIndex(
                          (track) => track.id === dropTarget.trackId,
                        ),
                      ) * TRACK_H,
                  }}
                />
              )}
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
          if (event.target.files) {
            void addMedia(event.target.files, mediaPlacement.current ?? undefined);
          }
          mediaPlacement.current = null;
          event.target.value = '';
        }}
      />

      {contextMenu && (
        <div
          className="popover vid-context-menu"
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 220),
            top: Math.min(contextMenu.y, window.innerHeight - 270),
          }}
          role="menu"
          onPointerDown={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
        >
          <div className="vid-context-title mono">
            {contextClip
              ? contextClip.name || contextClip.kind
              : `${tr('Timeline')} · ${contextMenu.time.toFixed(2)}s`}
          </div>
          {contextClip ? (
            <>
              <button
                className="menu-item"
                onClick={() => duplicateClip(contextClip)}
                role="menuitem"
              >
                <CopyPlus /> {tr('Duplizieren')}
              </button>
              {contextClip.kind === 'midi' && (
                <button
                  className="menu-item"
                  onClick={() => {
                    setSelected(contextClip.id);
                    setPlaying(false);
                    stopMidi();
                    setMidiOpen(contextClip.id);
                    setContextMenu(null);
                  }}
                  role="menuitem"
                >
                  <Music /> {tr('MIDI bearbeiten')}
                </button>
              )}
              <button
                className="menu-item"
                onClick={() => {
                  seekTo(contextClip.start);
                  setContextMenu(null);
                }}
                role="menuitem"
              >
                <SkipBack /> {tr('Zum Clip-Anfang')}
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  patchClip(contextClip.id, { start: Math.max(0, playhead) });
                  setContextMenu(null);
                }}
                role="menuitem"
              >
                <SkipForward /> {tr('Start am Abspielkopf')}
              </button>
              <div className="menu-sep" />
              <button
                className="menu-item danger"
                onClick={() => {
                  removeClip(contextClip.id);
                  setContextMenu(null);
                }}
                role="menuitem"
              >
                <Trash2 /> {tr('Löschen')}
              </button>
            </>
          ) : (
            <>
              <button
                className="menu-item"
                onClick={() => {
                  insertMediaAt(contextMenu.time, contextMenu.trackId);
                  setContextMenu(null);
                }}
                role="menuitem"
              >
                <Plus /> {tr('Medien hinzufügen')}
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  setActiveTrack(contextMenu.trackId ?? null);
                  addMidi(contextMenu.time);
                  setContextMenu(null);
                }}
                role="menuitem"
              >
                <Music /> {tr('MIDI-Clip')}
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  seekTo(contextMenu.time);
                  setContextMenu(null);
                  void openProjects();
                }}
                role="menuitem"
              >
                <LayoutGrid /> {tr('Pix / Canvas einfügen')}
              </button>
              <div className="menu-sep" />
              <button
                className="menu-item"
                onClick={() => {
                  addTrack();
                  setContextMenu(null);
                }}
                role="menuitem"
              >
                <Plus /> {tr('Neue Spur')}
              </button>
            </>
          )}
        </div>
      )}

      {projectOpen && (
        <div
          className="vid-project-scrim"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget && !projectBusy) {
              setProjectOpen(false);
            }
          }}
        >
          <div
            className="vid-project-modal"
            role="dialog"
            aria-label={tr('Pix & Canvas einfügen')}
          >
            <div className="vid-project-head">
              <span>
                <LayoutGrid size={15} /> {tr('Pix & Canvas einfügen')}
              </span>
              <button
                className="iconbtn"
                onClick={() => setProjectOpen(false)}
                title={tr('Schließen')}
              >
                <X size={15} />
              </button>
            </div>
            <p className="vid-project-hint">
              {tr(
                'Das Projekt wird als Bild-Clip eingefügt und kann danach mit Keyframes animiert werden.',
              )}
            </p>
            <div className="vid-project-list">
              {projectLoading && (
                <div className="vid-project-empty">
                  <Loader2 className="spin" size={15} /> {tr('Projekte werden geladen')}
                </div>
              )}
              {!projectLoading &&
                projectFiles.map((file) => {
                  const empty =
                    file.app === 'pics' && !(file.data as PicsDoc).src;
                  const busy = projectBusy === file.id;
                  return (
                    <button
                      key={file.id}
                      className="vid-project-item"
                      onClick={() => void addProjectClip(file)}
                      disabled={empty || !!projectBusy}
                    >
                      <span className={`vid-project-icon ${file.app}`}>
                        {file.app === 'pics' ? (
                          <ImageIcon size={15} />
                        ) : (
                          <LayoutGrid size={15} />
                        )}
                      </span>
                      <span className="vid-project-main">
                        <span className="vid-project-name">{file.name}</span>
                        <span className="vid-project-meta mono">
                          {file.app === 'pics' ? 'Pix' : 'Canvas'} ·{' '}
                          {new Date(file.updatedAt).toLocaleDateString('de-DE')}
                          {empty ? ` · ${tr('kein Bild')}` : ''}
                        </span>
                      </span>
                      {busy && <Loader2 className="spin" size={14} />}
                    </button>
                  );
                })}
              {!projectLoading && !projectFiles.length && (
                <div className="vid-project-empty">
                  {tr('Keine Pix-Projekte oder Canvas-Dokumente gefunden')}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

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
              <div className="vid-midi-view" role="group" aria-label={tr('Ansicht')}>
                <button
                  data-view="roll"
                  className={midiView === 'roll' ? 'on' : ''}
                  onClick={() => setMidiView('roll')}
                >
                  {tr('Klavierrolle')}
                </button>
                <button
                  data-view="score"
                  className={midiView === 'score' ? 'on' : ''}
                  onClick={() => setMidiView('score')}
                >
                  {tr('Notation')}
                </button>
              </div>
              <label className="vid-midi-wave">
                {tr('Klang')}
                <SoundSelect
                  value={instrumentForClip(midiClip)}
                  onChange={(sound) => patchClip(midiClip.id, { sound })}
                />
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
              {midiView === 'roll' ? (
                <>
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
                </>
              ) : (
                <Notation
                  notes={midiClip.notes ?? []}
                  duration={midiClip.duration}
                  onChange={(notes) => updateNotes(midiClip.id, notes)}
                />
              )}
            </div>

            <div className="vid-midi-foot mono">
              {midiView === 'roll'
                ? tr('Klick: Note hinzufügen · Ziehen: Tonhöhe/Position · Rechter Rand: Länge · Doppelklick: löschen')
                : tr('Klick: Note hinzufügen · Ziehen: Tonhöhe/Position · Doppelklick: löschen · Dauer unten wählen')}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
