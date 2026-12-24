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
  Magnet,
  Maximize2,
  Mic,
  Minimize2,
  Music,
  Pause,
  Pencil,
  Play,
  Plus,
  Redo2,
  Scissors,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Square,
  Terminal as TerminalIcon,
  Trash2,
  Type,
  Undo2,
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
import { RenameDialog } from '../components/RenameDialog';
import { MobileBarMenu } from '../components/MobileBarMenu';
import { openTerminalForFile } from '../lib/openTerminal';
import { useFileUpdated } from '../lib/aiActions';
import {
  barSeconds,
  beatSeconds,
  beatsPerBarOf,
  beatUnitOf,
  bpmOf,
  clipAlpha,
  clipGain,
  clipValue,
  createTrack,
  createVidFile,
  KEYS,
  KEYFRAME_RANGE,
  keyPitchClass,
  normalizeClip,
  normalizeVidDoc,
  quarterSeconds,
  scalePitchClasses,
  stepSeconds,
  trackAudible,
  trackGain,
  trackPan,
  vidExcerpt,
} from '../vid/model';
import { buildMidiFile, parseMidiFile } from '../vid/midiFile';
import { encodeWav } from '../vid/wav';
import { MidiEffectsDialog } from '../vid/MidiEffectsDialog';
import { Notation } from '../vid/Notation';
import { RhythmLane } from '../vid/RhythmLane';
import { SoundSelect } from '../vid/SoundSelect';
import { hasActiveMidiEffects, midiEffectsOf } from '../vid/effects';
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
  VidScaleMode,
} from '../vid/types';

type SaveState = 'saved' | 'saving' | 'dirty';
type VidContextMenu = {
  x: number;
  y: number;
  clipId: string | null;
  time: number;
  trackId?: string | null;
};
interface MediaAudioNode {
  source: MediaElementAudioSourceNode;
  gain: GainNode;
  panner: StereoPannerNode;
}

type DragState =
  | {
      kind: 'move';
      id: string;
      startX: number;
      start: number;
      others?: { id: string; start: number }[];
    }
  | { kind: 'trim'; id: string; startX: number; duration: number; start: number }
  | {
      kind: 'trimLeft';
      id: string;
      startX: number;
      start: number;
      duration: number;
      inPoint: number;
      speed: number;
    }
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
      return ['x', 'y', 'scale', 'rotation', 'opacity', 'volume'];
    case 'text':
      return ['x', 'y', 'scale', 'rotation', 'opacity'];
    case 'midi':
      return ['opacity', 'volume'];
    case 'audio':
      return ['volume'];
    default:
      return ['opacity', 'volume'];
  }
};

/** CSS/Canvas colour filter for image and video clips. */
const colorFilter = (clip: VidClip) =>
  `brightness(${clip.brightness ?? 1}) contrast(${clip.contrast ?? 1}) saturate(${clip.saturation ?? 1}) hue-rotate(${clip.hue ?? 0}deg)`;

const imageTransform = (clip: VidClip, time: number) =>
  `translate(${clipValue(clip, 'x', time)}%, ${clipValue(clip, 'y', time)}%) rotate(${clipValue(
    clip,
    'rotation',
    time,
  )}deg) scale(${clipValue(clip, 'scale', time)})`;
/** Source time inside a trimmed and sped-up media clip. */
const clipSourceTime = (clip: VidClip, local: number) =>
  (clip.inPoint ?? 0) + local * (clip.speed ?? 1);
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
  const [renaming, setRenaming] = useState(false);
  const [loading, setLoading] = useState(Boolean(id));
  const [notFound, setNotFound] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [selected, setSelected] = useState<string | null>(null);
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [midiOpen, setMidiOpen] = useState<string | null>(null);
  const [effectsClip, setEffectsClip] = useState<string | null>(null);
  const [midiAudition, setMidiAudition] = useState(false);
  const [midiView, setMidiView] = useState<'roll' | 'score' | 'rhythm'>('roll');
  const [midiSelection, setMidiSelection] = useState<string[]>([]);
  const [midiVelocity, setMidiVelocity] = useState(0.8);
  const [midiInsertAt, setMidiInsertAt] = useState(0);
  const [clipboardReady, setClipboardReady] = useState(false);
  const [quantizeGrid, setQuantizeGrid] = useState<'quarter' | 'eighth' | 'sixteenth'>('sixteenth');
  const [recording, setRecording] = useState(false);
  const [countingIn, setCountingIn] = useState(false);
  const [exportingAudio, setExportingAudio] = useState(false);
  const [historyTick, setHistoryTick] = useState(0);
  const [snapTimeline, setSnapTimeline] = useState(true);
  const [multiSelected, setMultiSelected] = useState<string[]>([]);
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
  const midiInput = useRef<HTMLInputElement>(null);
  const historyRef = useRef<{ past: VidDoc[]; future: VidDoc[]; lastAt: number }>({
    past: [],
    future: [],
    lastAt: 0,
  });
  const recordingRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef(0);
  const midiClipboardRef = useRef<VidMidiNote[]>([]);
  const clipClipboardRef = useRef<VidClip[]>([]);
  const selectedRef = useRef<string | null>(null);
  const midiOpenRef = useRef<string | null>(null);
  const multiSelectedRef = useRef<string[]>([]);
  const midiSelectionRef = useRef<string[]>([]);
  const midiInsertAtRef = useRef(0);
  const midiVelocityRef = useRef(0.8);
  const countTimerRef = useRef<number | undefined>(undefined);
  const mediaAudioRef = useRef(new Map<string, MediaAudioNode>());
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
  const midiAuditionTimer = useRef<number | undefined>(undefined);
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
  midiSelectionRef.current = midiSelection;
  midiInsertAtRef.current = midiInsertAt;
  midiVelocityRef.current = midiVelocity;
  selectedRef.current = selected;
  midiOpenRef.current = midiOpen;
  multiSelectedRef.current = multiSelected;

  /* The chat can rename or edit the project from its own tab. */
  useFileUpdated(file?.id, (update) => {
    if (update.name) setTitle(update.name);
    const data = update.data as Partial<VidDoc> | undefined;
    if (!data) return;
    setDoc((current) => {
      if (!current) return current;
      const next = normalizeVidDoc({ ...current, ...data });
      docRef.current = next;
      return next;
    });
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

  /** Push the current document to the undo stack, coalescing quick edits. */
  const remember = (current: VidDoc) => {
    const history = historyRef.current;
    const now = performance.now();
    if (now - history.lastAt < 450 && history.past.length) {
      history.lastAt = now;
      return;
    }
    history.past.push(current);
    if (history.past.length > 80) history.past.shift();
    history.future = [];
    history.lastAt = now;
    setHistoryTick((tick) => tick + 1);
  };

  const markDirty = () => {
    dirtyRef.current = true;
    setSaveState('dirty');
  };

  /** Apply a document change, remember the old state and mark the file dirty. */
  const commit = (updater: (current: VidDoc) => VidDoc) => {
    const current = docRef.current;
    if (!current) return;
    const next = updater(current);
    if (next === current) return;
    remember(current);
    docRef.current = next;
    markDirty();
    setDoc(next);
  };

  const update = (changes: Partial<VidDoc>) => {
    commit((current) => ({ ...current, ...changes }));
  };

  const undo = () => {
    const history = historyRef.current;
    const current = docRef.current;
    if (!current || !history.past.length) return;
    const previous = history.past.pop() as VidDoc;
    history.future.push(current);
    history.lastAt = 0;
    docRef.current = previous;
    setDoc(previous);
    markDirty();
    setHistoryTick((tick) => tick + 1);
  };

  const redo = () => {
    const history = historyRef.current;
    const current = docRef.current;
    if (!current || !history.future.length) return;
    const next = history.future.pop() as VidDoc;
    history.past.push(current);
    history.lastAt = 0;
    docRef.current = next;
    setDoc(next);
    markDirty();
    setHistoryTick((tick) => tick + 1);
  };

  const toggleFavorite = (kind: 'kits' | 'effects', name: string) => {
    if (!doc) return;
    const current = doc.favorites?.[kind] ?? [];
    const next = current.includes(name)
      ? current.filter((entry) => entry !== name)
      : [...current, name];
    update({ favorites: { ...doc.favorites, [kind]: next } });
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
    commit((current) => ({
      ...current,
      clips: current.clips.map((clip) =>
        clip.id === clipId ? normalizeClip({ ...clip, ...changes }) : clip,
      ),
    }));
  };

  const updateClipNotes = (
    clipId: string,
    updater: (notes: VidMidiNote[]) => VidMidiNote[],
  ) => {
    commit((current) => {
      const clip = current.clips.find((item) => item.id === clipId);
      if (!clip || clip.kind !== 'midi') return current;
      const notes = updater(clip.notes ?? []);
      if (notes === (clip.notes ?? [])) return current;
      return {
        ...current,
        clips: current.clips.map((item) =>
          item.id === clipId ? normalizeClip({ ...item, notes }) : item,
        ),
      };
    });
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
    doc ? !trackAudible(doc, clip) : false;

  const toggleTrackSolo = (trackId: string) => {
    if (!doc) return;
    if (playing) {
      setPlaying(false);
      stopMidi();
    }
    update({
      tracks: doc.tracks.map((track) =>
        track.id === trackId ? { ...track, solo: !track.solo } : track,
      ),
    });
  };

  /** Change tempo and keep MIDI notes on the same beats. */
  const changeTempo = (nextBpm: number) => {
    const current = docRef.current;
    if (!current) return;
    const bpm = clamp(nextBpm, 20, 300);
    const oldBpm = bpmOf(current);
    if (Math.abs(bpm - oldBpm) < 0.01) return;
    const ratio = oldBpm / bpm;
    commit((data) => ({
      ...data,
      bpm,
      ...(data.loop
        ? {
            loop: {
              ...data.loop,
              start: data.loop.start * ratio,
              end: data.loop.end * ratio,
            },
          }
        : {}),
      clips: data.clips.map((clip) =>
        clip.kind === 'midi'
          ? normalizeClip({
              ...clip,
              start: clip.start * ratio,
              duration: clip.duration * ratio,
              notes: clip.notes?.map((note) => ({
                ...note,
                start: note.start * ratio,
                duration: note.duration * ratio,
              })),
            })
          : clip,
      ),
    }));
  };

  const updateTrackMix = (
    trackId: string,
    changes: { volume?: number; pan?: number },
  ) => {
    if (!doc) return;
    update({
      tracks: doc.tracks.map((track) =>
        track.id === trackId ? { ...track, ...changes } : track,
      ),
    });
  };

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

  /** Snap a timeline time to clip edges, the playhead and zero. */
  const snapTime = (value: number, ignoreId?: string) => {
    const current = docRef.current;
    if (!current) return Math.max(0, value);
    const distance = 9 / PPS;
    const targets = [0, playheadRef.current];
    for (const clip of current.clips) {
      if (clip.id === ignoreId) continue;
      targets.push(clip.start, clip.start + clip.duration);
    }
    let best = value;
    let bestDistance = distance;
    for (const target of targets) {
      const diff = Math.abs(target - value);
      if (diff < bestDistance) {
        best = target;
        bestDistance = diff;
      }
    }
    return Math.max(0, best);
  };

  /** Route one media element through gain and pan nodes for live track mixing. */
  const ensureMediaAudio = (clipId: string, el: HTMLMediaElement) => {
    const existing = mediaAudioRef.current.get(clipId);
    if (existing) return existing;
    if (!audioRef.current) audioRef.current = new AudioContext();
    const ctx = audioRef.current;
    try {
      const source = ctx.createMediaElementSource(el);
      const gain = ctx.createGain();
      const panner = ctx.createStereoPanner();
      source.connect(gain);
      gain.connect(panner);
      panner.connect(ctx.destination);
      const node = { source, gain, panner };
      mediaAudioRef.current.set(clipId, node);
      return node;
    } catch {
      return null;
    }
  };

  const syncMedia = (time: number, shouldPlay: boolean) => {
    const current = docRef.current;
    for (const clip of current?.clips ?? []) {
      const el = mediaRefs.current.get(clip.id);
      if (!el || clip.kind === 'image') continue;
      const inside = time >= clip.start && time < clip.start + clip.duration;
      if (inside) {
        const local = clamp(time - clip.start, 0, Math.max(0, clip.duration - 0.05));
        const sourceTime = clipSourceTime(clip, local);
        if (Math.abs(el.currentTime - sourceTime) > 0.25) el.currentTime = sourceTime;
        if (el.playbackRate !== (clip.speed ?? 1)) el.playbackRate = clip.speed ?? 1;
        const gainValue = current
          ? clipGain(clip, time) * trackGain(current, clip)
          : clipGain(clip, time);
        const node = audioRef.current ? ensureMediaAudio(clip.id, el) : null;
        if (node && current) {
          el.volume = 1;
          el.muted = false;
          node.gain.gain.value = gainValue;
          node.panner.pan.value = trackPan(current, clip);
        } else {
          el.volume = clamp(gainValue, 0, 1);
        }
        if (shouldPlay) void el.play().catch(() => undefined);
        else el.pause();
      } else {
        el.pause();
      }
    }
  };

  const stopMidi = () => {
    if (midiAuditionTimer.current) {
      window.clearTimeout(midiAuditionTimer.current);
      midiAuditionTimer.current = undefined;
    }
    for (const osc of midiNodesRef.current) {
      try {
        osc.stop();
      } catch {
        /* already stopped */
      }
    }
    midiNodesRef.current = [];
    setMidiAudition(false);
  };

  const toggleMidiAudition = (clip: VidClip) => {
    if (midiAudition) {
      stopMidi();
      return;
    }
    setPlaying(false);
    stopMidi();
    if (!audioRef.current) audioRef.current = new AudioContext();
    const ctx = audioRef.current;
    void ctx.resume().catch(() => undefined);
    const sources = scheduleMidi(
      ctx,
      ctx.destination,
      [clip],
      clip.start,
      ctx.currentTime + 0.05,
      doc
        ? {
            gain: (item) => trackGain(doc, item),
            pan: (item) => trackPan(doc, item),
            swing: doc.swing ?? 0,
            step: stepSeconds(doc),
          }
        : undefined,
    );
    midiNodesRef.current = sources;
    setMidiAudition(true);
    midiAuditionTimer.current = window.setTimeout(() => {
      if (midiNodesRef.current === sources) {
        midiNodesRef.current = [];
        setMidiAudition(false);
      }
      midiAuditionTimer.current = undefined;
    }, (clip.duration + 0.5) * 1000);
  };

  const clickAt = (ctx: AudioContext, when: number, accent: boolean) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = accent ? 1400 : 900;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(accent ? 0.16 : 0.1, when + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.07);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(when);
    osc.stop(when + 0.09);
    midiNodesRef.current.push(osc);
  };

  const scheduleClicks = (from: number, to: number, at: number) => {
    const current = docRef.current;
    if (!current?.metronome || !audioRef.current || to <= from) return;
    const beat = beatSeconds(current);
    const barBeats = beatsPerBarOf(current);
    const ctx = audioRef.current;
    const first = Math.ceil((from - 1e-3) / beat);
    for (let index = Math.max(0, first); index * beat < to - 1e-3; index += 1) {
      const when = at + index * beat - from;
      if (when < ctx.currentTime) continue;
      clickAt(ctx, when, index % barBeats === 0);
    }
  };

  const startMidi = (from: number, at?: number) => {
    const current = docRef.current ?? doc;
    if (!current) return;
    if (!audioRef.current) audioRef.current = new AudioContext();
    const ctx = audioRef.current;
    void ctx.resume().catch(() => undefined);
    stopMidi();
    midiNodesRef.current = scheduleMidi(
      ctx,
      ctx.destination,
      current.clips.filter((clip) => trackGain(current, clip) > 0),
      from,
      at ?? ctx.currentTime + 0.06,
      {
        gain: (clip) => trackGain(current, clip),
        pan: (clip) => trackPan(current, clip),
        swing: current.swing ?? 0,
        step: stepSeconds(current),
      },
    );
  };

  const loopRange = (source: VidDoc | null) => {
    const loop = source?.loop;
    if (!source || !loop || !loop.on) return null;
    const end = Math.min(Math.max(loop.end, loop.start + 0.1), total);
    if (end <= loop.start + 0.05) return null;
    return { start: Math.max(0, loop.start), end };
  };

  const beginPlayback = (from: number) => {
    const current = docRef.current;
    if (!current) return;
    if (!audioRef.current) audioRef.current = new AudioContext();
    const ctx = audioRef.current;
    void ctx.resume().catch(() => undefined);
    stopMidi();
    const at = ctx.currentTime + 0.06;
    startMidi(from, at);
    const loop = loopRange(current);
    scheduleClicks(from, loop ? loop.end : total, at);
    syncMedia(from, true);
    setPlaying(true);
  };

  const stopCountIn = () => {
    if (countTimerRef.current) {
      window.clearTimeout(countTimerRef.current);
      countTimerRef.current = undefined;
    }
    setCountingIn(false);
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
      const current = docRef.current;
      const loop = loopRange(current);
      if (loop && next >= loop.end) {
        playheadRef.current = loop.start;
        setPlayhead(loop.start);
        if (audioRef.current) {
          const ctx = audioRef.current;
          void ctx.resume().catch(() => undefined);
          const at = ctx.currentTime + 0.05;
          startMidi(loop.start, at);
          scheduleClicks(loop.start, loop.end, at);
        }
        syncMedia(loop.start, true);
        raf = requestAnimationFrame(tick);
        return;
      }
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
      if (event.key === 'Escape') {
        if (effectsClip) return;
        stopMidi();
        setMidiOpen(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [midiOpen, effectsClip]);

  /* Undo and redo shortcuts outside of text fields. */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (mod) {
        if (key === 'z') {
          event.preventDefault();
          if (event.shiftKey) redo();
          else undo();
          return;
        }
        if (key === 'y') {
          event.preventDefault();
          redo();
          return;
        }
        if (midiOpenRef.current) return;
        if (key === 'c') {
          event.preventDefault();
          copySelectedClip();
        } else if (key === 'v') {
          event.preventDefault();
          pasteClip();
        } else if (key === 's') {
          const current = docRef.current;
          const clip = current?.clips.find((item) => item.id === selectedRef.current);
          if (clip) {
            event.preventDefault();
            splitClipAtPlayhead(clip);
          }
        }
        return;
      }
      if (midiOpenRef.current) return;
      if (key === 's') {
        const current = docRef.current;
        const clip = current?.clips.find((item) => item.id === selectedRef.current);
        if (clip) {
          event.preventDefault();
          splitClipAtPlayhead(clip);
        }
      }
    };
    const onDelete = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (midiOpenRef.current) return;
      const current = docRef.current;
      if (!current) return;
      const ids = [selectedRef.current, ...multiSelectedRef.current].filter(
        (id): id is string => !!id && current.clips.some((clip) => clip.id === id),
      );
      if (ids.length) {
        event.preventDefault();
        removeClips([...new Set(ids)]);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keydown', onDelete);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keydown', onDelete);
    };
  }, []);

  /* Note editing shortcuts while the MIDI editor is open. */
  useEffect(() => {
    if (!midiOpen) return;
    const selectedIds = () => midiSelectionRef.current;
    const copySelection = () => {
      const clip = docRef.current?.clips.find((item) => item.id === midiOpen);
      if (!clip) return;
      const ids = new Set(selectedIds());
      const picked = (clip.notes ?? []).filter((note) => ids.has(note.id));
      if (picked.length) {
        midiClipboardRef.current = picked.map((note) => ({ ...note }));
        setClipboardReady(true);
      }
    };
    const deleteSelection = () => {
      const ids = new Set(selectedIds());
      if (!ids.size) return;
      updateClipNotes(midiOpen, (notes) => notes.filter((note) => !ids.has(note.id)));
      setMidiSelection([]);
    };
    const pasteClipboard = () => {
      const clip = docRef.current?.clips.find((item) => item.id === midiOpen);
      const copied = midiClipboardRef.current;
      if (!clip || !copied.length) return;
      const base = Math.min(...copied.map((note) => note.start));
      const at = midiInsertAtRef.current;
      const grid = stepSeconds(docRef.current as VidDoc);
      const added = copied.map((note, index) => ({
        ...note,
        id: `note_${Math.random().toString(36).slice(2, 9)}_${index}`,
        start: clamp(at + (note.start - base), 0, Math.max(0, clip.duration - note.duration)),
      }));
      void grid;
      updateClipNotes(midiOpen, (notes) => [...notes, ...added]);
      setMidiSelection(added.map((note) => note.id));
    };
    const nudge = (event: KeyboardEvent) => {
      const clip = docRef.current?.clips.find((item) => item.id === midiOpen);
      const ids = new Set(selectedIds());
      if (!clip || !ids.size) return;
      const current = docRef.current as VidDoc;
      const grid = stepSeconds(current);
      const dx =
        event.key === 'ArrowLeft' ? -grid : event.key === 'ArrowRight' ? grid : 0;
      const dy =
        event.key === 'ArrowDown' ? -1 : event.key === 'ArrowUp' ? 1 : 0;
      if (!dx && !dy) return;
      event.preventDefault();
      updateClipNotes(midiOpen, (notes) =>
        notes.map((note) =>
          ids.has(note.id)
            ? {
                ...note,
                start: clamp(
                  Math.round((note.start + dx) / grid) * grid,
                  0,
                  Math.max(0, clip.duration - note.duration),
                ),
                pitch: clamp(note.pitch + dy, 0, 127),
              }
            : note,
        ),
      );
    };
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (mod && key === 'a') {
        const clip = docRef.current?.clips.find((item) => item.id === midiOpen);
        event.preventDefault();
        setMidiSelection((clip?.notes ?? []).map((note) => note.id));
      } else if (mod && key === 'c') {
        event.preventDefault();
        copySelection();
      } else if (mod && key === 'v') {
        event.preventDefault();
        pasteClipboard();
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        deleteSelection();
      } else if (event.key.startsWith('Arrow')) {
        nudge(event);
      }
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
    if (playing || countingIn) {
      stopCountIn();
      setPlaying(false);
      stopMidi();
      return;
    }
    const from = playhead >= total - 0.05 ? 0 : playhead;
    if (from !== playhead) {
      playheadRef.current = 0;
      setPlayhead(0);
    }
    const current = docRef.current;
    if (current?.countIn) {
      if (!audioRef.current) audioRef.current = new AudioContext();
      const ctx = audioRef.current;
      void ctx.resume().catch(() => undefined);
      const beat = beatSeconds(current);
      const barBeats = beatsPerBarOf(current);
      const at = ctx.currentTime + 0.08;
      for (let index = 0; index < barBeats; index += 1) {
        clickAt(ctx, at + index * beat, index === 0);
      }
      setCountingIn(true);
      countTimerRef.current = window.setTimeout(() => {
        countTimerRef.current = undefined;
        setCountingIn(false);
        beginPlayback(from);
      }, Math.round(barSeconds(current) * 1000));
      return;
    }
    beginPlayback(from);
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

  const addText = (at = playhead) => {
    if (!doc) return;
    const clip: VidClip = {
      id: uid(),
      kind: 'text',
      name: tr('Titel'),
      text: tr('Titel'),
      src: '',
      trackId: trackIdForNewClip ?? undefined,
      start: Math.max(0, at),
      duration: 3,
      volume: 1,
      opacity: 1,
      fontSize: Math.round(doc.height / 9),
      color: '#ffffff',
      background: 'transparent',
      x: 0,
      y: 0,
      scale: 1,
      rotation: 0,
    };
    update({ clips: [...doc.clips, clip] });
    setSelected(clip.id);
  };

  const splitClipAtPlayhead = (clip: VidClip) => {
    if (!doc) return;
    if (
      playhead <= clip.start + 0.05 ||
      playhead >= clip.start + clip.duration - 0.05
    ) {
      toast(tr('Abspielkopf muss im Clip liegen'), 'error');
      return;
    }
    const offset = playhead - clip.start;
    const speed = clip.speed ?? 1;
    const timed = clip.kind === 'video' || clip.kind === 'audio';
    const leftNotes =
      clip.kind === 'midi'
        ? (clip.notes ?? [])
            .filter((note) => note.start < offset)
            .map((note) => ({
              ...note,
              duration: Math.min(note.duration, offset - note.start),
            }))
            .filter((note) => note.duration > 0.01)
        : clip.notes;
    const rightNotes =
      clip.kind === 'midi'
        ? (clip.notes ?? [])
            .filter((note) => note.start + note.duration > offset + 0.001)
            .map((note) =>
              note.start >= offset
                ? { ...note, id: `note_${Math.random().toString(36).slice(2, 9)}`, start: note.start - offset }
                : {
                    ...note,
                    id: `note_${Math.random().toString(36).slice(2, 9)}`,
                    start: 0,
                    duration: note.start + note.duration - offset,
                  },
            )
        : clip.notes;
    const left: VidClip = normalizeClip({
      ...clip,
      duration: offset,
      fadeOut: 0,
      notes: leftNotes,
      keyframes: (clip.keyframes ?? []).filter((key) => key.at <= offset),
    });
    const right: VidClip = normalizeClip({
      ...clip,
      id: uid(),
      start: playhead,
      duration: clip.duration - offset,
      fadeIn: 0,
      inPoint: timed ? (clip.inPoint ?? 0) + offset * speed : undefined,
      notes: rightNotes,
      keyframes: (clip.keyframes ?? [])
        .filter((key) => key.at >= offset)
        .map((key) => ({
          ...key,
          id: uid(),
          at: key.at - offset,
        })),
    });
    update({
      clips: doc.clips.flatMap((item) =>
        item.id === clip.id ? [left, right] : [item],
      ),
    });
    setSelected(right.id);
  };

  const crossfadeWithNext = (clip: VidClip) => {
    if (!doc) return;
    const end = clip.start + clip.duration;
    const next = doc.clips
      .filter(
        (item) =>
          item.id !== clip.id &&
          item.trackId === clip.trackId &&
          item.start >= clip.start + 0.01 &&
          Math.abs(item.start - end) < 0.75,
      )
      .sort((a, b) => a.start - b.start)[0];
    if (!next) {
      toast(tr('Kein anschließender Clip auf der Spur'), 'error');
      return;
    }
    const overlap = Math.min(0.6, clip.duration / 2, next.duration / 2);
    update({
      clips: doc.clips.map((item) =>
        item.id === clip.id
          ? normalizeClip({ ...clip, fadeOut: overlap })
          : item.id === next.id
            ? normalizeClip({ ...next, start: end - overlap, fadeIn: overlap })
            : item,
      ),
    });
    toast(tr('Überblendung gesetzt'));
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
      notes: [],
    };
    update({ clips: [...doc.clips, clip] });
    setSelected(clip.id);
    setMidiSelection([]);
    setMidiInsertAt(0);
    setMidiOpen(clip.id);
  };

  const updateNotes = (clipId: string, notes: VidMidiNote[]) => {
    updateClipNotes(clipId, () => notes);
  };

  const copyMidiSelection = (clip: VidClip) => {
    const ids = new Set(midiSelection);
    const picked = (clip.notes ?? []).filter((note) => ids.has(note.id));
    if (picked.length) {
      midiClipboardRef.current = picked.map((note) => ({ ...note }));
      setClipboardReady(true);
    }
  };

  const pasteMidiClipboard = (clip: VidClip) => {
    const copied = midiClipboardRef.current;
    if (!copied.length || !doc) return;
    const base = Math.min(...copied.map((note) => note.start));
    const grid = stepSeconds(doc);
    const added = copied.map((note, index) => ({
      ...note,
      id: `note_${Math.random().toString(36).slice(2, 9)}_${index}`,
      start: clamp(
        Math.round((midiInsertAt + (note.start - base)) / grid) * grid,
        0,
        Math.max(0, clip.duration - note.duration),
      ),
    }));
    updateClipNotes(clip.id, (notes) => [...notes, ...added]);
    setMidiSelection(added.map((note) => note.id));
  };

  const deleteMidiSelection = (clip: VidClip) => {
    const ids = new Set(midiSelection);
    if (!ids.size) return;
    updateClipNotes(clip.id, (notes) => notes.filter((note) => !ids.has(note.id)));
    setMidiSelection([]);
  };

  const quantizeMidi = (clip: VidClip) => {
    if (!doc) return;
    const quarter = quarterSeconds(doc);
    const grid =
      quantizeGrid === 'quarter'
        ? quarter
        : quantizeGrid === 'eighth'
          ? quarter / 2
          : quarter / 4;
    const ids = new Set(midiSelection);
    updateClipNotes(clip.id, (notes) =>
      notes.map((note) => {
        if (ids.size && !ids.has(note.id)) return note;
        const start = clamp(
          Math.round(note.start / grid) * grid,
          0,
          Math.max(0, clip.duration - note.duration),
        );
        const duration = clamp(
          Math.max(grid, Math.round(note.duration / grid) * grid),
          grid,
          Math.max(grid, clip.duration - start),
        );
        return { ...note, start, duration };
      }),
    );
  };

  const insertChord = (clip: VidClip, type: 'major' | 'minor') => {
    if (!doc) return;
    const root = keyPitchClass(doc) + 60;
    const steps = type === 'major' ? [0, 4, 7] : [0, 3, 7];
    const grid = stepSeconds(doc);
    const start = clamp(
      Math.round(midiInsertAt / grid) * grid,
      0,
      Math.max(0, clip.duration - grid * 2),
    );
    const added = steps.map((step, index) => ({
      id: `note_${Math.random().toString(36).slice(2, 9)}_${index}`,
      pitch: clamp(root + step, 0, 127),
      start,
      duration: Math.min(grid * 4, clip.duration - start),
      velocity: midiVelocity,
    }));
    updateClipNotes(clip.id, (notes) => [...notes, ...added]);
    setMidiSelection(added.map((note) => note.id));
  };

  const removeClips = (ids: string[]) => {
    const current = docRef.current;
    if (!current || !ids.length) return;
    const idSet = new Set(ids);
    for (const clipId of ids) {
      const audioNode = mediaAudioRef.current.get(clipId);
      if (audioNode) {
        try {
          audioNode.source.disconnect();
          audioNode.gain.disconnect();
          audioNode.panner.disconnect();
        } catch {
          /* already disconnected */
        }
        mediaAudioRef.current.delete(clipId);
      }
      mediaRefs.current.delete(clipId);
    }
    if (midiOpen && idSet.has(midiOpen)) setMidiOpen(null);
    if (effectsClip && idSet.has(effectsClip)) setEffectsClip(null);
    if (playing || midiAudition) {
      setPlaying(false);
      stopMidi();
    }
    commit((data) => ({
      ...data,
      clips: data.clips.filter((clip) => !idSet.has(clip.id)),
    }));
    if (selected && idSet.has(selected)) setSelected(null);
    setMultiSelected((list) => list.filter((id) => !idSet.has(id)));
  };

  const removeClip = (clipId: string) => removeClips([clipId]);

  const rippleDelete = (clip: VidClip) => {
    const current = docRef.current;
    if (!current) return;
    removeClips([clip.id]);
    commit((data) => ({
      ...data,
      clips: data.clips.map((item) =>
        item.id !== clip.id &&
        item.trackId === clip.trackId &&
        item.start >= clip.start + clip.duration - 0.001
          ? { ...item, start: Math.max(0, item.start - clip.duration) }
          : item,
      ),
    }));
  };

  const extractAudioFromVideo = (clip: VidClip) => {
    const current = docRef.current;
    if (!current || clip.kind !== 'video') return;
    let target = current.tracks.find((track) => track.id !== clip.trackId);
    const tracks = [...current.tracks];
    if (!target) {
      target = createTrack('Audio');
      tracks.push(target);
    }
    const audioClip: VidClip = {
      ...clip,
      id: uid(),
      kind: 'audio',
      name: `${clip.name} (${tr('Audio')})`,
      trackId: target.id,
      volume: clip.volume,
      opacity: 1,
      x: undefined,
      y: undefined,
      scale: undefined,
      rotation: undefined,
      keyframes: clip.keyframes
        ?.filter((key) => key.property === 'volume')
        .map((key) => ({ ...key, id: uid() })),
      notes: undefined,
      effects: undefined,
      project: undefined,
      brightness: undefined,
      contrast: undefined,
      saturation: undefined,
      hue: undefined,
      fit: undefined,
    };
    commit((data) => ({
      ...data,
      tracks,
      clips: [
        ...data.clips.map((item) =>
          item.id === clip.id ? normalizeClip({ ...item, volume: 0 }) : item,
        ),
        normalizeClip(audioClip),
      ],
    }));
    setActiveTrack(target.id);
    setSelected(audioClip.id);
    setMultiSelected([]);
  };

  const cloneClip = (clip: VidClip, startAt: number): VidClip => ({
    ...clip,
    id: uid(),
    start: startAt,
    keyframes: clip.keyframes?.map((key) => ({ ...key, id: uid() })),
    notes: clip.notes?.map((note) => ({ ...note, id: uid() })),
    project: clip.project ? { ...clip.project } : undefined,
  });

  const duplicateClip = (clip: VidClip, startAt?: number) => {
    if (!doc) return;
    const copy = cloneClip(clip, startAt ?? Math.max(0, clip.start + clip.duration));
    update({ clips: [...doc.clips, copy] });
    setSelected(copy.id);
    setMultiSelected([]);
    setContextMenu(null);
    return copy;
  };

  const copySelectedClip = () => {
    const current = docRef.current;
    if (!current) return;
    const ids = new Set(
      [selectedRef.current, ...multiSelectedRef.current].filter(
        (id): id is string => !!id,
      ),
    );
    const clips = current.clips.filter((clip) => ids.has(clip.id));
    if (!clips.length) return;
    clipClipboardRef.current = clips.map((clip) => ({
      ...clip,
      keyframes: clip.keyframes?.map((key) => ({ ...key })),
      notes: clip.notes?.map((note) => ({ ...note })),
      project: clip.project ? { ...clip.project } : undefined,
    }));
  };

  const pasteClip = () => {
    const copied = clipClipboardRef.current;
    if (!copied.length) return;
    const base = Math.min(...copied.map((clip) => clip.start));
    const at = Math.max(0, playheadRef.current);
    const pasted = copied.map((clip) =>
      cloneClip(clip, Math.max(0, at + (clip.start - base))),
    );
    commit((current) => ({ ...current, clips: [...current.clips, ...pasted] }));
    if (pasted[0]) {
      setSelected(pasted[0].id);
      setMultiSelected(pasted.slice(1).map((clip) => clip.id));
    }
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
   * Microphone recording, WAV export and MIDI files.
   * ---------------------------------------------------------- */
  const recordStartMsRef = useRef(0);

  const startRecording = async () => {
    if (!doc || recording) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast(tr('Mikrofon nicht verfügbar'), 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordChunksRef.current = [];
      recordStartRef.current = Math.max(0, playheadRef.current);
      recordStartMsRef.current = performance.now();
      recorder.ondataavailable = (event) => {
        if (event.data.size) recordChunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        const chunks = recordChunksRef.current;
        recordChunksRef.current = [];
        recordStreamRef.current?.getTracks().forEach((track) => track.stop());
        recordStreamRef.current = null;
        recordingRef.current = null;
        setRecording(false);
        const elapsed = Math.max(0.2, (performance.now() - recordStartMsRef.current) / 1000);
        if (!chunks.length) return;
        const current = docRef.current;
        if (!current) return;
        const type = recorder.mimeType || 'audio/webm';
        const src = await readAsDataUrl(
          new File(chunks, 'recording.webm', { type }),
        );
        const clip: VidClip = {
          id: uid(),
          kind: 'audio',
          name: tr('Aufnahme'),
          src,
          trackId: activeTrack ?? current.tracks[0]?.id ?? undefined,
          start: recordStartRef.current,
          duration: elapsed,
          volume: 1,
          opacity: 1,
        };
        update({ clips: [...current.clips, clip] });
        setSelected(clip.id);
      };
      recordStreamRef.current = stream;
      recordingRef.current = recorder;
      recorder.start(250);
      setRecording(true);
    } catch {
      toast(tr('Mikrofon nicht verfügbar'), 'error');
    }
  };

  const stopRecording = () => {
    recordingRef.current?.stop();
  };

  const exportWav = async () => {
    if (!doc || !doc.clips.length || exportingAudio) return;
    if (typeof AudioContext === 'undefined') {
      toast(tr('Dieser Browser kann nicht exportieren'), 'error');
      return;
    }
    setExportingAudio(true);
    setPlaying(false);
    stopMidi();
    const ctx = new AudioContext();
    await ctx.resume().catch(() => undefined);
    const master = ctx.createGain();
    master.gain.value = 1;
    const processor = ctx.createScriptProcessor(4096, 2, 1);
    const chunks: Float32Array[] = [];
    processor.onaudioprocess = (event) => {
      const left = event.inputBuffer.getChannelData(0);
      const right =
        event.inputBuffer.numberOfChannels > 1 ? event.inputBuffer.getChannelData(1) : left;
      const mix = new Float32Array(left.length);
      for (let i = 0; i < left.length; i += 1) mix[i] = (left[i] + right[i]) * 0.5;
      chunks.push(mix);
    };
    master.connect(processor);
    processor.connect(ctx.destination);
    const lead = 0.12;
    const startedAt = ctx.currentTime + lead;
    scheduleMidi(
      ctx,
      master,
      doc.clips.filter((clip) => trackGain(doc, clip) > 0),
      0,
      startedAt,
      {
        gain: (clip) => trackGain(doc, clip),
        pan: (clip) => trackPan(doc, clip),
        swing: doc.swing ?? 0,
        step: stepSeconds(doc),
      },
    );
    const media: { clipId: string; el: HTMLMediaElement; gain: GainNode }[] = [];
    for (const clip of doc.clips) {
      if (clip.kind === 'image' || clip.kind === 'midi' || clip.kind === 'text') continue;
      const el = document.createElement(clip.kind === 'video' ? 'video' : 'audio');
      el.src = clip.src;
      el.preload = 'auto';
      el.load();
      try {
        const source = ctx.createMediaElementSource(el);
        const gain = ctx.createGain();
        const panner = ctx.createStereoPanner();
        source.connect(gain);
        gain.connect(panner);
        panner.connect(master);
        panner.pan.value = trackPan(doc, clip);
        media.push({ clipId: clip.id, el, gain });
      } catch {
        /* media element without audio */
      }
    }
    const duration = Math.max(0.5, total);
    const started = performance.now() + lead * 1000;
    setProgress(0);
    await new Promise<void>((resolve) => {
      const tick = (now: number) => {
        const t = (now - started) / 1000;
        setProgress(clamp(t / duration, 0, 1));
        for (const clip of doc.clips) {
          if (clip.kind === 'image' || clip.kind === 'midi' || clip.kind === 'text') continue;
          const entry = media.find((item) => item.clipId === clip.id);
          if (!entry) continue;
          const inside = t >= clip.start && t < clip.start + clip.duration;
          if (inside) {
            const local = t - clip.start;
            const sourceTime = clipSourceTime(clip, Math.max(0, local));
            if (entry.el.currentTime < sourceTime - 0.15 || entry.el.currentTime > sourceTime + 0.15) {
              entry.el.currentTime = Math.max(0, sourceTime);
            }
            if (entry.el.paused) void entry.el.play().catch(() => undefined);
            entry.el.playbackRate = clip.speed ?? 1;
            entry.gain.gain.value = clipGain(clip, t) * trackGain(doc, clip);
          } else if (!entry.el.paused) {
            entry.el.pause();
          }
        }
        if (t < duration) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    processor.onaudioprocess = null;
    for (const entry of media) entry.el.pause();
    await ctx.close().catch(() => undefined);
    setExportingAudio(false);
    setProgress(1);
    const wav = encodeWav(chunks, ctx.sampleRate);
    download(slugify(title || 'track') + '.wav', wav, 'audio/wav');
    toast(tr('Audio exportiert'));
  };

  const exportMidi = () => {
    if (!doc) return;
    const midiClips = doc.clips.filter(
      (clip) => clip.kind === 'midi' && (clip.notes?.length ?? 0) > 0,
    );
    if (!midiClips.length) {
      toast(tr('Keine MIDI-Noten'), 'error');
      return;
    }
    download(slugify(title || 'track') + '.mid', buildMidiFile(doc, midiClips), 'audio/midi');
    toast(tr('MIDI exportiert'));
  };

  const importMidiFile = async (file: File) => {
    if (!doc) return;
    try {
      const parsed = parseMidiFile(await file.arrayBuffer());
      if (!parsed.tracks.length) {
        toast(tr('Keine Noten in der MIDI-Datei'), 'error');
        return;
      }
      const tracks = [...doc.tracks];
      const clips = [...doc.clips];
      const at = Math.max(0, playheadRef.current);
      const added: VidClip[] = [];
      parsed.tracks.forEach((parsedTrack, index) => {
        const track = tracks[index] ?? createTrack(`MIDI ${index + 1}`);
        if (!tracks[index]) tracks.push(track);
        const duration = Math.max(1, Math.ceil(parsedTrack.end * 8) / 8);
        const clip: VidClip = {
          id: uid(),
          kind: 'midi',
          name: parsedTrack.name,
          src: '',
          trackId: track.id,
          start: at,
          duration,
          volume: 0.9,
          sound: 'piano',
          notes: parsedTrack.notes,
        };
        added.push(clip);
        clips.push(clip);
      });
      update({
        tracks,
        clips,
        bpm: parsed.bpm,
        beatsPerBar: parsed.beatsPerBar,
        beatUnit: parsed.beatUnit,
      });
      if (added[0]) setSelected(added[0].id);
      toast(tr('MIDI importiert'));
    } catch {
      toast(tr('MIDI-Datei konnte nicht gelesen werden'), 'error');
    }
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
      if (clip.kind === 'image' || clip.kind === 'text') {
        if (clip.kind === 'image') {
          const image = new Image();
          image.src = clip.src;
          images.set(clip.id, image);
        }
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
          const panner = audioCtx.createStereoPanner();
          panner.pan.value = trackPan(doc, clip);
          source.connect(panner);
          panner.connect(destination);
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
        doc.clips.filter((clip) => trackGain(doc, clip) > 0),
        0,
        audioCtx.currentTime + lead,
        {
          gain: (clip) => trackGain(doc, clip),
          pan: (clip) => trackPan(doc, clip),
          swing: doc.swing ?? 0,
          step: stepSeconds(doc),
        },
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
        if (el && (clip.kind === 'video' || clip.kind === 'audio')) {
          const local = t - clip.start;
          if (inside) {
            const sourceTime = clipSourceTime(clip, Math.max(0, local));
            if (el.currentTime < sourceTime - 0.15 || el.currentTime > sourceTime + 0.15) {
              el.currentTime = Math.max(0, sourceTime);
            }
            if (el.paused) void el.play().catch(() => undefined);
            el.playbackRate = clip.speed ?? 1;
            el.volume = clamp(clipGain(clip, t) * trackGain(doc, clip), 0, 1);
          } else if (!el.paused) {
            el.pause();
          }
        }
        if (!inside) continue;
        ctx.globalAlpha = alpha;
        if (clip.kind === 'video' && el instanceof HTMLVideoElement) {
          const fitScale =
            clip.fit === 'cover'
              ? Math.max(width / el.videoWidth, height / el.videoHeight)
              : Math.min(width / el.videoWidth, height / el.videoHeight);
          const scale = clipValue(clip, 'scale', t);
          const w = el.videoWidth * fitScale * scale;
          const h = el.videoHeight * fitScale * scale;
          const x = (clipValue(clip, 'x', t) / 100) * width;
          const y = (clipValue(clip, 'y', t) / 100) * height;
          if (w && h) {
            ctx.save();
            ctx.filter = colorFilter(clip);
            ctx.translate(width / 2 + x, height / 2 + y);
            ctx.rotate((clipValue(clip, 'rotation', t) * Math.PI) / 180);
            ctx.drawImage(el, -w / 2, -h / 2, w, h);
            ctx.restore();
          }
        } else if (clip.kind === 'image') {
          const img = images.get(clip.id);
          if (img?.complete && img.naturalWidth) {
            const fit =
              clip.fit === 'cover'
                ? Math.max(width / img.naturalWidth, height / img.naturalHeight)
                : Math.min(width / img.naturalWidth, height / img.naturalHeight);
            const scale = clipValue(clip, 'scale', t);
            const w = img.naturalWidth * fit * scale;
            const h = img.naturalHeight * fit * scale;
            const x = (clipValue(clip, 'x', t) / 100) * width;
            const y = (clipValue(clip, 'y', t) / 100) * height;
            ctx.save();
            ctx.filter = colorFilter(clip);
            ctx.translate(width / 2 + x, height / 2 + y);
            ctx.rotate((clipValue(clip, 'rotation', t) * Math.PI) / 180);
            ctx.drawImage(img, -w / 2, -h / 2, w, h);
            ctx.restore();
          }
        } else if (clip.kind === 'text') {
          const fontSize = Math.max(8, clip.fontSize ?? 64);
          const lines = (clip.text ?? clip.name ?? '').split('\n');
          const scale = clipValue(clip, 'scale', t);
          const x = (clipValue(clip, 'x', t) / 100) * width;
          const y = (clipValue(clip, 'y', t) / 100) * height;
          ctx.save();
          ctx.filter = colorFilter(clip);
          ctx.translate(width / 2 + x, height / 2 + y);
          ctx.rotate((clipValue(clip, 'rotation', t) * Math.PI) / 180);
          ctx.scale(scale, scale);
          ctx.font = `700 ${fontSize}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const lineHeight = fontSize * 1.2;
          const boxWidth = Math.max(...lines.map((line) => ctx.measureText(line || ' ').width)) + fontSize * 0.8;
          const boxHeight = lineHeight * lines.length + fontSize * 0.4;
          if (clip.background && clip.background !== 'transparent') {
            ctx.fillStyle = clip.background;
            ctx.fillRect(-boxWidth / 2, -boxHeight / 2, boxWidth, boxHeight);
          }
          ctx.fillStyle = clip.color || '#ffffff';
          lines.forEach((line, index) => {
            ctx.fillText(
              line,
              0,
              (index - (lines.length - 1) / 2) * lineHeight,
            );
          });
          ctx.restore();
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
  const midiGrid = stepSeconds(doc);
  const scalePitches = scalePitchClasses(doc);
  const selectedNoteSet = new Set(midiSelection);
  const effectsTarget =
    doc.clips.find((clip) => clip.id === effectsClip && clip.kind === 'midi') ?? null;
  const midiRows = Array.from({ length: MIDI_HIGH - MIDI_LOW + 1 }, (_, index) => MIDI_HIGH - index);
  const status =
    saveState === 'saving'
      ? tr('speichert …')
      : saveState === 'dirty'
        ? tr('ungespeichert')
        : tr('gespeichert');
  const playbar = (
    <div className="vid-playbar">
      <button
        className="iconbtn"
        onClick={() => {
          setPlayhead(0);
          setPlaying(false);
        }}
        title={tr('Zum Anfang')}
      >
        <SkipBack size={15} />
      </button>
      <button
        className="vid-play"
        onClick={toggle}
        title={playing || countingIn ? tr('Pause') : tr('Abspielen')}
      >
        {playing || countingIn ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <span className="mono vid-time">
        {playhead.toFixed(2)} / {total.toFixed(2)} s
      </span>
    </div>
  );

  return (
    <main className={`vid ${doc.previewMinimized ? 'preview-min' : ''}`}>
      <div className="vid-head">
        <button className="iconbtn" onClick={() => navigate('/?app=vid')} title={tr('Files')}>
          <ArrowLeft size={16} />
        </button>
        <div className="vid-title-wrap">
          <span className="eyebrow">Trax · Timeline</span>
          <button
            type="button"
            className="vid-title title-btn"
            title={tr('Umbenennen')}
            onClick={() => setRenaming(true)}
          >
            {title || tr('Track')}
          </button>
        </div>
        <span className={`vid-save mono ${saveState}`}>{status}</span>
        <div className="vid-history bar-desktop">
          <button
            type="button"
            className="iconbtn"
            onClick={undo}
            disabled={!historyRef.current.past.length}
            title={`${tr('Rückgängig')} (Ctrl+Z)`}
            aria-label={tr('Rückgängig')}
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            className="iconbtn"
            onClick={redo}
            disabled={!historyRef.current.future.length}
            title={`${tr('Wiederholen')} (Ctrl+Shift+Z)`}
            aria-label={tr('Wiederholen')}
          >
            <Redo2 size={14} />
          </button>
        </div>
        <div className="vid-head-actions bar-desktop">
          <button
            type="button"
            className={`btn sm ${recording ? 'primary' : ''}`}
            onClick={() => (recording ? stopRecording() : void startRecording())}
            title={recording ? tr('Aufnahme stoppen') : tr('Audio aufnehmen')}
          >
            {recording ? <Square size={12} /> : <Mic size={13} />}
            {recording ? tr('Stopp') : tr('Aufnehmen')}
          </button>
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
          <button className="btn sm" onClick={() => addText()} title={tr('Text hinzufügen')}>
            <Type size={13} /> {tr('Text')}
          </button>
          <button className="btn primary sm" onClick={() => void render()} disabled={!doc.clips.length || rendering}>
            {rendering ? <Loader2 className="spin" size={13} /> : <Download size={13} />}
            {rendering ? `${Math.round(progress * 100)} %` : 'WebM'}
          </button>
        </div>
        <MobileBarMenu
          items={[
            {
              id: 'rename',
              label: tr('Umbenennen'),
              icon: <Pencil size={12} />,
              onSelect: () => setRenaming(true),
            },
            {
              id: 'undo',
              label: `${tr('Rückgängig')} (Ctrl+Z)`,
              icon: <Undo2 size={12} />,
              disabled: !historyRef.current.past.length,
              onSelect: undo,
            },
            {
              id: 'redo',
              label: `${tr('Wiederholen')} (Ctrl+Shift+Z)`,
              icon: <Redo2 size={12} />,
              disabled: !historyRef.current.future.length,
              onSelect: redo,
            },
            {
              id: 'record',
              label: recording ? tr('Aufnahme stoppen') : tr('Audio aufnehmen'),
              icon: recording ? <Square size={12} /> : <Mic size={12} />,
              onSelect: () => (recording ? stopRecording() : void startRecording()),
            },
            {
              id: 'chat',
              label: tr('Chat mit diesem Projekt als Kontext'),
              icon: <TerminalIcon size={12} />,
              disabled: !file,
              onSelect: () => void openTerminalForTrack(),
            },
            {
              id: 'media',
              label: tr('Medien'),
              icon: <Plus size={12} />,
              onSelect: () => mediaInput.current?.click(),
            },
            {
              id: 'projects',
              label: tr('Projekte'),
              icon: <LayoutGrid size={12} />,
              onSelect: () => void openProjects(),
            },
            {
              id: 'midi',
              label: 'MIDI',
              icon: <Music size={12} />,
              onSelect: () => addMidi(),
            },
            {
              id: 'text',
              label: tr('Text'),
              icon: <Type size={12} />,
              onSelect: () => addText(),
            },
            {
              id: 'render',
              label: 'WebM',
              icon: <Download size={12} />,
              disabled: !doc.clips.length || rendering,
              onSelect: () => void render(),
            },
          ]}
        />
      </div>

      <div className="vid-body">
        <div
          className={`vid-preview ${doc.previewMinimized ? 'min' : ''}`}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            if (event.dataTransfer.files?.length) void addMedia(event.dataTransfer.files);
          }}
        >
          {!doc.previewMinimized && (
            <button
              type="button"
              className="iconbtn vid-preview-toggle"
              onClick={() => update({ previewMinimized: true })}
              title={tr('Clip-Bereich minimieren')}
              aria-label={tr('Clip-Bereich minimieren')}
            >
              <Minimize2 size={14} />
            </button>
          )}
          {doc.previewMinimized && (
            <div className="vid-mini-bar">
              {playbar}
              <span className="mono vid-mini-length">
                {tr('Länge')} {total.toFixed(2)} s
              </span>
              <button
                type="button"
                className="iconbtn"
                onClick={() => update({ previewMinimized: false })}
                title={tr('Clip-Bereich erweitern')}
                aria-label={tr('Clip-Bereich erweitern')}
              >
                <Maximize2 size={14} />
              </button>
            </div>
          )}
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
              if (clip.kind === 'text') {
                const fontPx =
                  (clip.fontSize ?? 64) * ((stageSize?.width ?? doc.width) / doc.width);
                const hasBackground = !!clip.background && clip.background !== 'transparent';
                return (
                  <div
                    key={clip.id}
                    className={`vid-layer vid-text-layer ${inside ? 'on' : ''}`}
                    style={inside ? { opacity: alpha } : undefined}
                    onPointerDown={() => setSelected(clip.id)}
                  >
                    <div
                      className="vid-text-card"
                      style={{
                        transform: imageTransform(clip, playhead),
                        color: clip.color || '#ffffff',
                        background: hasBackground ? clip.background : 'transparent',
                        fontSize: `${fontPx}px`,
                        padding: hasBackground ? '0.18em 0.4em' : 0,
                      }}
                    >
                      {clip.text ?? clip.name}
                    </div>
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
                      style={{
                        transform: imageTransform(clip, playhead),
                        objectFit: clip.fit === 'cover' ? 'cover' : 'contain',
                        filter: colorFilter(clip),
                      }}
                      onPointerDown={() => setSelected(clip.id)}
                      onLoadedMetadata={() => syncMedia(playheadRef.current, false)}
                    />
                  ) : (
                    <img
                      src={clip.src}
                      alt={clip.name}
                      style={{
                        transform: imageTransform(clip, playhead),
                        objectFit: clip.fit === 'cover' ? 'cover' : 'contain',
                        filter: colorFilter(clip),
                      }}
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
            {playbar}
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
                  {selectedClip.kind === 'video' ? <Film size={12} /> : selectedClip.kind === 'text' ? <Type size={12} /> : selectedClip.kind === 'audio' || selectedClip.kind === 'midi' ? <Music size={12} /> : <ImageIcon size={12} />}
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
              <div className="vid-edit-actions">
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => splitClipAtPlayhead(selectedClip)}
                  title={`${tr('Teilen')} (S)`}
                >
                  <Scissors size={12} /> {tr('Teilen')}
                </button>
                {selectedClip.kind !== 'midi' && (
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => crossfadeWithNext(selectedClip)}
                    title={tr('Mit dem nächsten Clip überblenden')}
                  >
                    {tr('Überblenden')}
                  </button>
                )}
                {selectedClip.kind === 'video' && (
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => extractAudioFromVideo(selectedClip)}
                    title={tr('Audio dieses Videos als eigenen Clip trennen')}
                  >
                    <Music size={12} /> {tr('Audio trennen')}
                  </button>
                )}
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => rippleDelete(selectedClip)}
                  title={tr('Clip löschen und spätere Clips nachrücken')}
                >
                  <Trash2 size={12} /> {tr('Ripple löschen')}
                </button>
              </div>
              {selectedClip.kind === 'midi' && (
                <>
                  <button className="btn sm" onClick={() => { setPlaying(false); stopMidi(); setMidiSelection([]); setMidiInsertAt(0); setMidiOpen(selectedClip.id); }}>
                    <Music size={12} /> {tr('MIDI bearbeiten')}
                  </button>
                  <button className="btn sm" onClick={() => setEffectsClip(selectedClip.id)}>
                    <SlidersHorizontal size={12} /> {tr('Effekte')}
                    {hasActiveMidiEffects(selectedClip) ? ' •' : ''}
                  </button>
                  <label className="vid-field">
                    <span>{tr('Klang')}</span>
                    <SoundSelect
                      value={instrumentForClip(selectedClip)}
                      onChange={(sound) => patchClip(selectedClip.id, { sound })}
                      favoriteKits={doc.favorites?.kits}
                      onToggleKitFavorite={(kit) => toggleFavorite('kits', kit)}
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
              {selectedClip.kind === 'text' && (
                <>
                  <label className="vid-field">
                    <span>{tr('Text')}</span>
                    <textarea
                      className="field"
                      rows={2}
                      value={selectedClip.text ?? ''}
                      onChange={(event) =>
                        patchClip(selectedClip.id, { text: event.target.value })
                      }
                    />
                  </label>
                  <div className="vid-fade-fields">
                    <label className="vid-field">
                      <span>{tr('Schriftgröße')}</span>
                      <input
                        className="field"
                        type="number"
                        min={8}
                        max={400}
                        value={Math.round(selectedClip.fontSize ?? 64)}
                        onChange={(event) =>
                          patchClip(selectedClip.id, {
                            fontSize: clamp(Number(event.target.value) || 64, 8, 400),
                          })
                        }
                      />
                    </label>
                    <label className="vid-field">
                      <span>{tr('Farbe')}</span>
                      <input
                        type="color"
                        value={selectedClip.color || '#ffffff'}
                        onChange={(event) =>
                          patchClip(selectedClip.id, { color: event.target.value })
                        }
                      />
                    </label>
                  </div>
                  <label className="vid-check">
                    <input
                      type="checkbox"
                      checked={
                        !!selectedClip.background &&
                        selectedClip.background !== 'transparent'
                      }
                      onChange={(event) =>
                        patchClip(selectedClip.id, {
                          background: event.target.checked ? '#000000' : 'transparent',
                        })
                      }
                    />
                    <span>{tr('Hintergrund')}</span>
                  </label>
                  {selectedClip.background && selectedClip.background !== 'transparent' && (
                    <label className="vid-field">
                      <span>{tr('Hintergrundfarbe')}</span>
                      <input
                        type="color"
                        value={selectedClip.background}
                        onChange={(event) =>
                          patchClip(selectedClip.id, { background: event.target.value })
                        }
                      />
                    </label>
                  )}
                </>
              )}
              {(selectedClip.kind === 'image' ||
                selectedClip.kind === 'video' ||
                selectedClip.kind === 'text') && (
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
                  {(selectedClip.kind === 'image' || selectedClip.kind === 'video') && (
                    <label className="vid-field">
                      <span>{tr('Bildfüllung')}</span>
                      <select
                        className="field"
                        value={selectedClip.fit ?? 'contain'}
                        onChange={(event) =>
                          patchClip(selectedClip.id, {
                            fit: event.target.value as 'contain' | 'cover',
                          })
                        }
                      >
                        <option value="contain">{tr('Einpassen')}</option>
                        <option value="cover">{tr('Füllen')}</option>
                      </select>
                    </label>
                  )}
                </>
              )}
              {(selectedClip.kind === 'video' || selectedClip.kind === 'audio') && (
                <label className="vid-field">
                  <span>{tr('Geschwindigkeit')} (×)</span>
                  <input
                    type="range"
                    min={0.25}
                    max={4}
                    step={0.05}
                    value={selectedClip.speed ?? 1}
                    onChange={(event) =>
                      patchClip(selectedClip.id, { speed: Number(event.target.value) })
                    }
                  />
                  <span className="mono">{(selectedClip.speed ?? 1).toFixed(2)}×</span>
                </label>
              )}
              {(selectedClip.kind === 'image' || selectedClip.kind === 'video') && (
                <>
                  <div className="vid-panel-head mono" style={{ marginTop: 4 }}>
                    {tr('Farbe')}
                  </div>
                  <label className="vid-field">
                    <span>{tr('Helligkeit')}</span>
                    <input
                      type="range"
                      min={0.2}
                      max={3}
                      step={0.01}
                      value={selectedClip.brightness ?? 1}
                      onChange={(event) =>
                        patchClip(selectedClip.id, { brightness: Number(event.target.value) })
                      }
                    />
                    <span className="mono">
                      {Math.round((selectedClip.brightness ?? 1) * 100)} %
                    </span>
                  </label>
                  <label className="vid-field">
                    <span>{tr('Kontrast')}</span>
                    <input
                      type="range"
                      min={0.2}
                      max={3}
                      step={0.01}
                      value={selectedClip.contrast ?? 1}
                      onChange={(event) =>
                        patchClip(selectedClip.id, { contrast: Number(event.target.value) })
                      }
                    />
                    <span className="mono">
                      {Math.round((selectedClip.contrast ?? 1) * 100)} %
                    </span>
                  </label>
                  <label className="vid-field">
                    <span>{tr('Sättigung')}</span>
                    <input
                      type="range"
                      min={0}
                      max={3}
                      step={0.01}
                      value={selectedClip.saturation ?? 1}
                      onChange={(event) =>
                        patchClip(selectedClip.id, { saturation: Number(event.target.value) })
                      }
                    />
                    <span className="mono">
                      {Math.round((selectedClip.saturation ?? 1) * 100)} %
                    </span>
                  </label>
                  <label className="vid-field">
                    <span>{tr('Farbton')}</span>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={1}
                      value={selectedClip.hue ?? 0}
                      onChange={(event) =>
                        patchClip(selectedClip.id, { hue: Number(event.target.value) })
                      }
                    />
                    <span className="mono">{Math.round(selectedClip.hue ?? 0)}°</span>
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
          <label className="vid-field">
            <span>{tr('Tempo (BPM)')}</span>
            <input
              className="field"
              type="number"
              min={20}
              max={300}
              value={bpmOf(doc)}
              onChange={(event) =>
                changeTempo(Number(event.target.value) || 120)
              }
            />
          </label>
          <label className="vid-field">
            <span>{tr('Taktart')}</span>
            <select
              className="field"
              value={`${beatsPerBarOf(doc)}/${beatUnitOf(doc)}`}
              onChange={(event) => {
                const [beats, unit] = event.target.value.split('/').map(Number);
                update({ beatsPerBar: beats, beatUnit: unit });
              }}
            >
              {['4/4', '3/4', '2/4', '6/8', '5/4', '7/8', '12/8'].map((sig) => (
                <option key={sig} value={sig}>
                  {sig}
                </option>
              ))}
            </select>
          </label>
          <label className="vid-check">
            <input
              type="checkbox"
              checked={!!doc.metronome}
              onChange={(event) => update({ metronome: event.target.checked })}
            />
            <span>{tr('Metronom')}</span>
          </label>
          <label className="vid-check">
            <input
              type="checkbox"
              checked={!!doc.countIn}
              onChange={(event) => update({ countIn: event.target.checked })}
            />
            <span>{tr('Einzählen')}</span>
          </label>
          <label className="vid-check">
            <input
              type="checkbox"
              checked={!!doc.loop?.on}
              onChange={(event) => {
                const current = doc.loop ?? {
                  start: 0,
                  end: Math.max(1, Math.min(total, 4)),
                  on: false,
                };
                update({ loop: { ...current, on: event.target.checked } });
              }}
            />
            <span>{tr('Loop')}</span>
          </label>
          <div className="vid-loop-fields">
            <label className="vid-field">
              <span>{tr('Loop-Start')}</span>
              <input
                className="field"
                type="number"
                min={0}
                step={0.1}
                value={doc.loop?.start ?? 0}
                onChange={(event) => {
                  const start = Math.max(0, Number(event.target.value) || 0);
                  const current = doc.loop ?? { start: 0, end: total, on: false };
                  update({ loop: { ...current, start } });
                }}
              />
            </label>
            <label className="vid-field">
              <span>{tr('Loop-Ende')}</span>
              <input
                className="field"
                type="number"
                min={0.1}
                step={0.1}
                value={doc.loop?.end ?? Math.min(total, 4)}
                onChange={(event) => {
                  const end = Math.max(0.1, Number(event.target.value) || 0.1);
                  const current = doc.loop ?? { start: 0, end: total, on: false };
                  update({ loop: { ...current, end } });
                }}
              />
            </label>
          </div>
          <div className="vid-export-row">
            <button
              type="button"
              className="btn sm"
              onClick={() => void exportWav()}
              disabled={!doc.clips.length || exportingAudio}
            >
              {exportingAudio ? <Loader2 className="spin" size={12} /> : <Download size={12} />}
              {exportingAudio ? `${Math.round(progress * 100)} %` : 'Audio (WAV)'}
            </button>
            <button
              type="button"
              className="btn sm"
              onClick={exportMidi}
              disabled={!doc.clips.some((clip) => clip.kind === 'midi')}
            >
              <Download size={12} /> MIDI
            </button>
            <button
              type="button"
              className="btn sm"
              onClick={() => midiInput.current?.click()}
            >
              <Plus size={12} /> {tr('MIDI laden')}
            </button>
          </div>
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
            <button
              type="button"
              className={`btn sm ${snapTimeline ? 'primary' : ''}`}
              onClick={() => setSnapTimeline((value) => !value)}
              title={tr('An Clip-Kanten und Abspielkopf einrasten')}
              aria-pressed={snapTimeline}
            >
              <Magnet size={12} /> {tr('Einrasten')}
            </button>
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
                className={`vid-track-head ${activeTrack === track.id ? 'on' : ''} ${!trackAudible(doc, { trackId: track.id } as VidClip) ? 'muted' : ''}`}
                style={{ height: TRACK_H }}
                onClick={() => setActiveTrack(track.id)}
              >
                <div className="vid-track-top">
                  <span className="mono vid-track-index">{index + 1}</span>
                  <input
                    className="vid-track-name"
                    value={track.name}
                    aria-label={tr('Spurname')}
                    onFocus={() => setActiveTrack(track.id)}
                    onChange={(event) => renameTrack(track.id, event.target.value)}
                  />
                  <button
                    type="button"
                    className={`iconbtn vid-track-solo ${track.solo ? 'on' : ''}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      toggleTrackSolo(track.id);
                    }}
                    title={tr(track.solo ? 'Solo aus' : 'Solo')}
                    aria-pressed={!!track.solo}
                  >
                    <span className="mono">S</span>
                  </button>
                  <button
                    type="button"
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
                    type="button"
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
                <div className="vid-track-mix">
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.01}
                    value={track.volume ?? 1}
                    title={`${tr('Lautstärke')} ${Math.round((track.volume ?? 1) * 100)} %`}
                    aria-label={`${tr('Lautstärke')}: ${track.name}`}
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) =>
                      updateTrackMix(track.id, { volume: Number(event.target.value) })
                    }
                  />
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.05}
                    value={track.pan ?? 0}
                    title={`${tr('Panorama')} ${Math.round((track.pan ?? 0) * 100)}`}
                    aria-label={`${tr('Panorama')}: ${track.name}`}
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) =>
                      updateTrackMix(track.id, { pan: Number(event.target.value) })
                    }
                  />
                </div>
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
                const isMulti = multiSelected.includes(clip.id);
                return (
                  <div
                    key={clip.id}
                    data-clip={clip.id}
                    className={`vid-clip ${clip.kind} ${isSelected || isMulti ? 'on' : ''} ${isMulti ? 'multi' : ''} ${isMuted(clip) ? 'muted' : ''}`}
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
                      if (event.shiftKey || event.ctrlKey || event.metaKey) {
                        setMultiSelected((current) =>
                          current.includes(clip.id)
                            ? current.filter((id) => id !== clip.id)
                            : [...current, clip.id],
                        );
                        return;
                      }
                      const groupIds =
                        selected === clip.id
                          ? [clip.id, ...multiSelected]
                          : multiSelected.includes(clip.id)
                            ? [clip.id, ...(selected ? [selected] : []), ...multiSelected]
                            : [clip.id];
                      const others = [...new Set(groupIds)]
                        .filter((id) => id !== clip.id)
                        .map((id) => {
                          const other = doc.clips.find((item) => item.id === id);
                          return other ? { id, start: other.start } : null;
                        })
                        .filter((item): item is { id: string; start: number } => !!item);
                      setSelected(clip.id);
                      setMultiSelected([]);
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
                        ...(others.length ? { others } : {}),
                      };
                    }}
                    onPointerMove={(event) => {
                      const state = drag.current;
                      if (!state || state.kind !== 'move' || state.id !== clip.id) return;
                      const raw = Math.max(0, state.start + (event.clientX - state.startX) / PPS);
                      let next = raw;
                      if (snapTimeline) {
                        const snappedStart = snapTime(raw, clip.id);
                        const snappedEnd = snapTime(raw + clip.duration, clip.id) - clip.duration;
                        next =
                          Math.abs(snappedStart - raw) <= Math.abs(snappedEnd - raw)
                            ? snappedStart
                            : snappedEnd;
                        next = Math.max(0, next);
                      }
                      patchClip(clip.id, { start: Number(next.toFixed(2)) });
                      const delta = next - state.start;
                      for (const other of state.others ?? []) {
                        patchClip(other.id, {
                          start: Number(Math.max(0, other.start + delta).toFixed(2)),
                        });
                      }
                      if (!state.others?.length) {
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
                      }
                    }}
                    onPointerUp={() => {
                      drag.current = null;
                    }}
                  >
                    <span className="vid-clip-name">
                      {clip.kind === 'video' ? (
                        <Film size={11} />
                      ) : clip.kind === 'text' ? (
                        <Type size={11} />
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
                      className="vid-clip-trim left"
                      title={tr('Anfang kürzen')}
                      onPointerDown={(event) => {
                        event.stopPropagation();
                        setSelected(clip.id);
                        try {
                          event.currentTarget.setPointerCapture(event.pointerId);
                        } catch {
                          /* synthetic pointers have no capture target */
                        }
                        drag.current = {
                          kind: 'trimLeft',
                          id: clip.id,
                          startX: event.clientX,
                          start: clip.start,
                          duration: clip.duration,
                          inPoint: clip.inPoint ?? 0,
                          speed: clip.speed ?? 1,
                        };
                      }}
                      onPointerMove={(event) => {
                        const state = drag.current;
                        if (!state || state.kind !== 'trimLeft' || state.id !== clip.id) return;
                        const delta = (event.clientX - state.startX) / PPS;
                        const timed = clip.kind === 'video' || clip.kind === 'audio';
                        const minStart = timed
                          ? Math.max(0, state.start - state.inPoint / Math.max(0.01, state.speed))
                          : 0;
                        const maxStart = state.start + state.duration - 0.2;
                        let nextStart = clamp(state.start + delta, minStart, maxStart);
                        if (snapTimeline) {
                          nextStart = clamp(snapTime(nextStart, clip.id), minStart, maxStart);
                        }
                        const moved = nextStart - state.start;
                        const duration = Math.max(0.1, state.duration - moved);
                        const inPoint = Math.max(0, state.inPoint + moved * state.speed);
                        patchClip(clip.id, {
                          start: Number(nextStart.toFixed(3)),
                          duration: Number(duration.toFixed(3)),
                          ...(timed ? { inPoint: Number(inPoint.toFixed(3)) } : {}),
                        });
                      }}
                      onPointerUp={() => {
                        drag.current = null;
                      }}
                    />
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
                          start: clip.start,
                          duration: clip.duration,
                        };
                      }}
                      onPointerMove={(event) => {
                        const state = drag.current;
                        if (!state || state.kind !== 'trim' || state.id !== clip.id) return;
                        const raw = Math.max(0.2, state.duration + (event.clientX - state.startX) / PPS);
                        let next = raw;
                        if (snapTimeline) {
                          next = Math.max(0.2, snapTime(state.start + raw, clip.id) - state.start);
                        }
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
              {doc.loop && doc.loop.end > doc.loop.start && (
                <div
                  className={`vid-loop-region ${doc.loop.on ? 'on' : ''}`}
                  style={{
                    left: Math.max(0, doc.loop.start) * PPS,
                    width: Math.max(4, (doc.loop.end - doc.loop.start) * PPS),
                  }}
                  title={tr('Loop')}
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
      <input
        ref={midiInput}
        type="file"
        accept=".mid,.midi,audio/midi"
        style={{ display: 'none' }}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void importMidiFile(file);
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
                onClick={() => {
                  splitClipAtPlayhead(contextClip);
                  setContextMenu(null);
                }}
                role="menuitem"
              >
                <Scissors /> {tr('Teilen')}
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  setSelected(contextClip.id);
                  copySelectedClip();
                  setContextMenu(null);
                }}
                role="menuitem"
              >
                <CopyPlus /> {tr('Kopieren')}
              </button>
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
                    setMidiSelection([]);
                    setMidiInsertAt(0);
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
                  setActiveTrack(contextMenu.trackId ?? null);
                  addText(contextMenu.time);
                  setContextMenu(null);
                }}
                role="menuitem"
              >
                <Type /> {tr('Text')}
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
                <button
                  data-view="rhythm"
                  className={midiView === 'rhythm' ? 'on' : ''}
                  onClick={() => setMidiView('rhythm')}
                >
                  {tr('Rhythmusspur')}
                </button>
              </div>
              <label className="vid-midi-wave">
                {tr('Klang')}
                <SoundSelect
                  value={instrumentForClip(midiClip)}
                  onChange={(sound) => patchClip(midiClip.id, { sound })}
                  favoriteKits={doc.favorites?.kits}
                  onToggleKitFavorite={(kit) => toggleFavorite('kits', kit)}
                />
              </label>
              <button
                className={`btn sm ${midiAudition ? 'primary' : ''}`}
                onClick={() => toggleMidiAudition(midiClip)}
                title={midiAudition ? tr('Pause') : tr('Abspielen')}
              >
                {midiAudition ? <Pause size={12} /> : <Play size={12} />}
                {midiAudition ? tr('Pause') : tr('Abspielen')}
              </button>
              <button
                className="btn sm"
                onClick={() => setEffectsClip(midiClip.id)}
                title={tr('MIDI-Effekte')}
              >
                <SlidersHorizontal size={12} /> {tr('Effekte')}
                {hasActiveMidiEffects(midiClip) ? ' •' : ''}
              </button>
              <button
                className="btn sm"
                onClick={() => updateNotes(midiClip.id, [])}
                disabled={!midiClip.notes?.length}
              >
                <Trash2 size={12} /> {tr('Noten löschen')}
              </button>
              <button
                className="iconbtn"
                onClick={() => {
                  stopMidi();
                  setMidiOpen(null);
                }}
                title={tr('Schließen')}
              >
                <X size={15} />
              </button>
            </div>

            <div className="vid-midi-tools">
              <label className="vid-midi-tool">
                <span>{tr('Anschlagstärke')}</span>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.01}
                  value={midiVelocity}
                  aria-label={tr('Anschlagstärke')}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    setMidiVelocity(value);
                    const ids = new Set(midiSelection);
                    if (ids.size) {
                      updateClipNotes(midiClip.id, (notes) =>
                        notes.map((note) =>
                          ids.has(note.id) ? { ...note, velocity: value } : note,
                        ),
                      );
                    }
                  }}
                />
                <span className="mono">{Math.round(midiVelocity * 100)} %</span>
              </label>
              <span className="vid-midi-tool-sep" />
              <label className="vid-midi-tool">
                <span>{tr('Raster')}</span>
                <select
                  className="field"
                  value={quantizeGrid}
                  aria-label={tr('Raster')}
                  onChange={(event) =>
                    setQuantizeGrid(
                      event.target.value as 'quarter' | 'eighth' | 'sixteenth',
                    )
                  }
                >
                  <option value="quarter">{tr('Viertel')}</option>
                  <option value="eighth">{tr('Achtel')}</option>
                  <option value="sixteenth">{tr('Sechzehntel')}</option>
                </select>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => quantizeMidi(midiClip)}
                  title={tr('Noten auf das Raster ziehen')}
                >
                  {tr('Quantisieren')}
                </button>
              </label>
              <label className="vid-midi-tool">
                <span>{tr('Swing')}</span>
                <input
                  type="range"
                  min={0}
                  max={0.6}
                  step={0.01}
                  value={doc.swing ?? 0}
                  aria-label={tr('Swing')}
                  onChange={(event) => update({ swing: Number(event.target.value) })}
                />
                <span className="mono">{Math.round((doc.swing ?? 0) * 100)} %</span>
              </label>
              <span className="vid-midi-tool-sep" />
              <div className="vid-midi-tool-group">
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => copyMidiSelection(midiClip)}
                  disabled={!midiSelection.length}
                  title={`${tr('Kopieren')} (Ctrl+C)`}
                >
                  {tr('Kopieren')}
                </button>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => pasteMidiClipboard(midiClip)}
                  disabled={!clipboardReady}
                  title={`${tr('Einfügen')} (Ctrl+V)`}
                >
                  {tr('Einfügen')}
                </button>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => deleteMidiSelection(midiClip)}
                  disabled={!midiSelection.length}
                  title={`${tr('Auswahl löschen')} (Entf)`}
                >
                  {tr('Auswahl löschen')}
                </button>
              </div>
              <span className="vid-midi-tool-sep" />
              <label className="vid-midi-tool">
                <span>{tr('Tonart')}</span>
                <select
                  className="field"
                  value={doc.key ?? 'C'}
                  aria-label={tr('Tonart')}
                  onChange={(event) => update({ key: event.target.value })}
                >
                  {KEYS.map((key) => (
                    <option key={key} value={key}>
                      {key}
                    </option>
                  ))}
                </select>
                <select
                  className="field"
                  value={doc.scale ?? 'off'}
                  aria-label={tr('Skala')}
                  onChange={(event) =>
                    update({ scale: event.target.value as VidScaleMode })
                  }
                >
                  <option value="off">{tr('Aus')}</option>
                  <option value="major">{tr('Dur')}</option>
                  <option value="minor">{tr('Moll')}</option>
                </select>
              </label>
              <div className="vid-midi-tool-group">
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => insertChord(midiClip, 'major')}
                  title={tr('Dur-Akkord einfügen')}
                >
                  + {tr('Dur-Akkord')}
                </button>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => insertChord(midiClip, 'minor')}
                  title={tr('Moll-Akkord einfügen')}
                >
                  + {tr('Moll-Akkord')}
                </button>
              </div>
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
                  backgroundSize: `${(midiGrid / midiClip.duration) * 100}% 100%, 100% ${ROW_H}px`,
                }}
                onPointerDown={(event) => {
                  if ((event.target as HTMLElement).closest('.vid-midi-note')) return;
                  const rect = event.currentTarget.getBoundingClientRect();
                  const x = event.clientX - rect.left;
                  const y = event.clientY - rect.top;
                  const pitch = clamp(MIDI_HIGH - Math.floor(y / ROW_H), MIDI_LOW, MIDI_HIGH - 1);
                  const start = clamp(
                    Math.round((x / rect.width) * midiClip.duration / midiGrid) * midiGrid,
                    0,
                    Math.max(0, midiClip.duration - 0.25),
                  );
                  setMidiInsertAt(start);
                  updateClipNotes(midiClip.id, (notes) => [
                    ...notes,
                    { id: uid(), pitch, start, duration: 0.5, velocity: midiVelocity },
                  ]);
                }}
              >
                {midiRows.map((pitch) => (
                  <span
                    key={pitch}
                    className={`vid-midi-row ${NOTE_NAMES[pitch % 12].includes('#') ? 'black' : ''} ${
                      scalePitches.size ? (scalePitches.has(pitch % 12) ? 'in-scale' : 'out-scale') : ''
                    }`}
                    style={{ top: (MIDI_HIGH - pitch) * ROW_H, height: ROW_H }}
                  />
                ))}
                {(midiClip.notes ?? []).map((note) => (
                  <div
                    key={note.id}
                    className={`vid-midi-note ${selectedNoteSet.has(note.id) ? 'sel' : ''} ${note.velocity < 0.5 ? 'soft' : ''}`}
                    style={{
                      left: `${(note.start / midiClip.duration) * 100}%`,
                      width: `${Math.max(1.5, (note.duration / midiClip.duration) * 100)}%`,
                      top: (MIDI_HIGH - note.pitch) * ROW_H + 1,
                      height: ROW_H - 2,
                    }}
                    title={`${noteName(note.pitch)} · ${note.start.toFixed(2)}s · ${Math.round(note.velocity * 127)}`}
                    onDoubleClick={(event) => {
                      event.stopPropagation();
                      updateClipNotes(midiClip.id, (notes) => notes.filter((n) => n.id !== note.id));
                      setMidiSelection((current) => current.filter((id) => id !== note.id));
                    }}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      setMidiInsertAt(note.start);
                      if (event.shiftKey || event.ctrlKey || event.metaKey) {
                        setMidiSelection((current) =>
                          current.includes(note.id)
                            ? current.filter((id) => id !== note.id)
                            : [...current, note.id],
                        );
                        return;
                      }
                      setMidiSelection([note.id]);
                      setMidiVelocity(note.velocity);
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
                        Math.round((state.note.start + dx) / midiGrid) * midiGrid,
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
                          Math.max(midiGrid, Math.round((state.note.duration + dx) / midiGrid) * midiGrid),
                          midiGrid,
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
              ) : midiView === 'score' ? (
                <Notation
                  notes={midiClip.notes ?? []}
                  duration={midiClip.duration}
                  bpm={bpmOf(doc)}
                  beatsPerBar={beatsPerBarOf(doc)}
                  beatUnit={beatUnitOf(doc)}
                  onChange={(notes) => updateNotes(midiClip.id, notes)}
                />
              ) : (
                <RhythmLane
                  notes={midiClip.notes ?? []}
                  duration={midiClip.duration}
                  bpm={bpmOf(doc)}
                  beatsPerBar={beatsPerBarOf(doc)}
                  beatUnit={beatUnitOf(doc)}
                  onChange={(notes) => updateNotes(midiClip.id, notes)}
                />
              )}
            </div>

            <div className="vid-midi-foot mono">
              {midiView === 'roll'
                ? tr('Klick: Note hinzufügen · Ziehen: Tonhöhe/Position · Rechter Rand: Länge · Doppelklick: löschen')
                : midiView === 'score'
                  ? tr('Klick: Note hinzufügen · Ziehen: Tonhöhe/Position · Doppelklick: löschen · Dauer unten wählen')
                  : tr('Klick: Schritt an- oder ausschalten · 16tel-Raster')}
            </div>
          </div>
        </div>
      )}

      {effectsTarget && (
        <MidiEffectsDialog
          effects={midiEffectsOf(effectsTarget)}
          onChange={(effects) => patchClip(effectsTarget.id, { effects })}
          onClose={() => setEffectsClip(null)}
          favorites={doc?.favorites?.effects}
          onToggleFavorite={(effect) => toggleFavorite('effects', effect)}
        />
      )}
      <RenameDialog
        open={renaming}
        name={title}
        placeholder={tr('Track')}
        onConfirm={(name) => {
          setRenaming(false);
          setTitle(name);
          dirtyRef.current = true;
          setSaveState('dirty');
        }}
        onCancel={() => setRenaming(false)}
      />
    </main>
  );
}
