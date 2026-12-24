import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Box,
  Boxes,
  Check,
  Circle,
  CircleDot,
  ClipboardPaste,
  Combine,
  Cone,
  Copy,
  Cylinder,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FlipHorizontal2,
  Grid3x3,
  GripHorizontal,
  Info,
  Layers,
  Maximize2,
  Minus,
  Move,
  MousePointer2,
  MousePointerSquareDashed,
  Move3D,
  PanelRight,
  Pencil,
  PenTool,
  Play,
  Plus,
  Redo2,
  Rotate3D,
  Save,
  Scaling,
  Scissors,
  SlidersHorizontal,
  Spline,
  Split,
  Square,
  Terminal as TerminalIcon,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import { getFile, getPref, putFile, setPref, type WorkspaceFile } from '../lib/storage';
import { openTerminalForFile } from '../lib/openTerminal';
import { useFileUpdated } from '../lib/aiActions';
import { attachPinchZoom } from '../lib/pinchZoom';
import { useBarDragScroll } from '../lib/useBarDragScroll';
import { useMobileMode } from '../lib/useMobileMode';
import { RenameDialog } from '../components/RenameDialog';
import { MobileBarMenu } from '../components/MobileBarMenu';
import { download, slugify } from '../lib/utils';
import { tr } from '../lib/i18n';
import { isStylusOnlyOnIpad, useSettings } from '../lib/settings';
import { toast } from '../lib/toast';
import {
  buildMesh,
  chamferProfile,
  faceFrame,
  meshToStl,
  objectBounds,
  objectBoxEdges,
  pointOnPlane,
  roundProfile,
  sceneBounds,
  type Tri,
} from '../form/geometry';
import { circleProfile, offsetSketch, splineProfile, trimSketch } from '../form/sketch';
import { textTris } from '../form/text';
import { meshTo3mf } from '../form/threemf';
import {
  cameraBasis,
  drawSliceLayers,
  frameCamera,
  pickFace,
  pickObject,
  pickSketchObject,
  planePointAt,
  projectPoint,
  renderScene,
} from '../form/render';
import {
  cubeFaceAt,
  drawOrientationCube,
  viewForFace,
} from '../form/orientation';
import {
  drawSlicePreview,
  formatMass,
  formatTime,
  sliceGcode,
  sliceModel,
  sliceStats,
  type SliceLayer,
} from '../form/slice';
import {
  createFormDoc,
  createFormFile,
  DEFAULT_FORM_NAME,
  createObject,
  createSketchObject,
  formExcerpt,
  KIND_LABEL,
  normalizeSlice,
  OBJECT_COLORS,
  PRIMITIVES,
} from '../form/model';
import {
  combineObjects,
  loftObjects,
  sketchFromObject,
  meshObjectFromTris,
  mirrorObject,
  nextObjectId,
  revolveSketchObject,
  splitObject,
} from '../form/ops';
import {
  circularPattern,
  rectangularPattern,
  type PatternAxis,
} from '../form/patterns';
import {
  axisParameter,
  drawGizmo,
  gizmoCenter,
  gizmoCenterScreen,
  pickGizmoAxis,
  pointerRay,
  rotationSign,
  type GizmoAxis,
  type GizmoMode,
} from '../form/gizmo';
import type {
  BevelMode,
  FormCamera,
  FormDoc,
  FormObject,
  FormOp,
  FormPrimitive,
  FormSketch,
  SketchPlane,
  SketchPoint,
} from '../form/types';

const CLAMP_PITCH = Math.PI / 2;
const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const distanceToSegment = (
  x: number,
  y: number,
  a: { x: number; y: number },
  b: { x: number; y: number },
) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length ? clamp(((x - a.x) * dx + (y - a.y) * dy) / length, 0, 1) : 0;
  return Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
};

/** Nearest projected box edge within the pointer tolerance. */
const pickBoxEdge = (
  object: FormObject,
  camera: FormCamera,
  width: number,
  height: number,
  x: number,
  y: number,
) => {
  const cam = cameraBasis(camera, width, height);
  let best: number | null = null;
  let bestDistance = 8;
  for (const edge of objectBoxEdges(object)) {
    const a = projectPoint(edge.a, cam);
    const b = projectPoint(edge.b, cam);
    if (!a || !b) continue;
    const distance = distanceToSegment(x, y, a, b);
    if (distance <= bestDistance) {
      bestDistance = distance;
      best = edge.index;
    }
  }
  return best;
};

const KIND_ICON: Record<FormPrimitive, typeof Box> = {
  box: Box,
  cylinder: Cylinder,
  sphere: Circle,
  cone: Cone,
  extrude: PenTool,
  mesh: Boxes,
  sketch: Spline,
};

const FIELD_STEP = 1;

const SKETCH_PLANES: { plane: SketchPlane; label: string; color: string }[] = [
  { plane: 'xy', label: 'XY · Platte', color: '#8B9DFF' },
  { plane: 'xz', label: 'XZ · Vorne', color: '#D9A066' },
  { plane: 'yz', label: 'YZ · Seite', color: '#6FD39A' },
];

const OPERATIONS: { op: FormOp; label: string }[] = [
  { op: 'new', label: 'Neu' },
  { op: 'join', label: 'Vereinigen' },
  { op: 'cut', label: 'Subtrahieren' },
];

/** Older documents kept sketches in a stash; they are scene objects now. */
function migrateSketches(data: FormDoc): FormDoc {
  const slice = normalizeSlice(data.slice);
  const legacy = data.sketches ?? [];
  if (!legacy.length) return { ...data, slice, sketches: [] };
  const sketchCount = data.objects.filter((object) => object.kind === 'sketch').length;
  return {
    ...data,
    slice,
    sketches: [],
    objects: [
      ...data.objects,
      ...legacy.map((sketch, index) => createSketchObject(sketch, sketchCount + index + 1)),
    ],
  };
}

function Printer3dIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M5 21V8h14v13" />
      <path d="M5 8V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3" />
      <path d="M8 21v-6h8v6" />
      <path d="M12 8v3" />
      <path d="M10 11h4" />
      <path d="M3 21h18" />
    </svg>
  );
}

function NumberField({
  label,
  value,
  onChange,
  step = FIELD_STEP,
  suffix = 'mm',
  min,
  max,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  suffix?: string;
  min?: number;
  max?: number;
}) {
  return (
    <label className="form-field">
      <span>{label}</span>
      <input
        type="number"
        value={Number.isFinite(value) ? Math.round(value * 100) / 100 : 0}
        step={step}
        min={min}
        max={max}
        onChange={(event) => {
          const next = Number(event.target.value);
          if (Number.isFinite(next)) onChange(next);
        }}
      />
      {suffix && <em>{suffix}</em>}
    </label>
  );
}

export function FormPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const mobileMode = useMobileMode();
  /* Subscribes to the settings so the panel follows a language change. */
  const { language } = useSettings();

  const [file, setFile] = useState<WorkspaceFile<FormDoc> | null>(null);
  const [doc, setDoc] = useState<FormDoc | null>(null);
  const [title, setTitle] = useState(DEFAULT_FORM_NAME);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [saved, setSaved] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [edgeSelection, setEdgeSelection] = useState<number[]>([]);
  const [slicerOpen, setSlicerOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [overlayDock, setOverlayDock] = useState<'top' | 'bottom' | 'left' | 'right'>('top');
  const overlayBarDrag = useBarDragScroll(
    overlayDock === 'top' || overlayDock === 'bottom' ? 'x' : 'y',
  );
  const [overlayDrag, setOverlayDrag] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let alive = true;
    void getPref<string>('formActionDock', 'top').then((value) => {
      if (
        alive &&
        (value === 'left' || value === 'right' || value === 'top' || value === 'bottom')
      ) {
        setOverlayDock(value);
      }
    });
    return () => {
      alive = false;
    };
  }, []);
  const [panelOpen, setPanelOpen] = useState(true);
  const [hintOpen, setHintOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [planesOpen, setPlanesOpen] = useState(false);
  const [tool, setTool] = useState<'select' | 'sketch' | 'face'>('sketch');
  const [sketchShape, setSketchShape] = useState<
    'poly' | 'circle' | 'spline' | 'trim' | 'point' | 'line'
  >('poly');
  /** First clicked point while the line tool waits for its second click. */
  const [lineDraft, setLineDraft] = useState<SketchPoint | null>(null);
  /** Sketch object that is open in the editor; finish updates it in place. */
  const [editingSketchId, setEditingSketchId] = useState<string | null>(null);
  /** Sketch that new points, lines and shapes join. */
  const [activeSketchId, setActiveSketchId] = useState<string | null>(null);
  /** Right-click menu of a sketch row. */
  const [sketchMenu, setSketchMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const [sketchOffsetAmount, setSketchOffsetAmount] = useState(2);
  const [sketchText, setSketchText] = useState('');
  const [sketchTextSize, setSketchTextSize] = useState(10);
  const [sketchTextHeight, setSketchTextHeight] = useState(2);
  const [circleDraft, setCircleDraft] = useState<SketchPoint | null>(null);
  const [splineDraft, setSplineDraft] = useState<SketchPoint[]>([]);
  const [sketchRound, setSketchRound] = useState(5);
  const [sketchCursor, setSketchCursor] = useState<SketchPoint | null>(null);
  const [extrudeHeight, setExtrudeHeight] = useState(20);
  const [symmetricExtrude, setSymmetricExtrude] = useState(false);
  const [extrudeMode, setExtrudeMode] = useState<FormOp>('new');
  const [gizmo, setGizmo] = useState<GizmoMode>('move');
  const [bevelRadius, setBevelRadius] = useState(3);
  const [revolveAxis, setRevolveAxis] = useState<'x' | 'y' | 'z'>('y');
  const [revolveAngle, setRevolveAngle] = useState(360);
  const [formTool, setFormTool] = useState<
    'extrude' | 'revolve' | 'loft' | 'mirror' | 'split' | 'patternRect' | 'patternCircle' | null
  >(null);
  const [patternAxis, setPatternAxis] = useState<PatternAxis>('z');
  const [patternCount, setPatternCount] = useState(4);
  const [patternSpacing, setPatternSpacing] = useState(20);
  const [patternAngle, setPatternAngle] = useState(360);
  const [extrudeProfileId, setExtrudeProfileId] = useState<string | null>(null);
  const [extrudeTargetId, setExtrudeTargetId] = useState<string | null>(null);
  const [revolveProfileId, setRevolveProfileId] = useState<string | null>(null);
  const [loftAId, setLoftAId] = useState<string | null>(null);
  const [loftBId, setLoftBId] = useState<string | null>(null);
  const [splitTargetId, setSplitTargetId] = useState<string | null>(null);
  const [mirrorPlane, setMirrorPlane] = useState<SketchPlane>('xy');
  const [mirrorOffset, setMirrorOffset] = useState(0);
  const [mirrorKeep, setMirrorKeep] = useState(true);
  const [marquee, setMarquee] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    additive: boolean;
  } | null>(null);
  const marqueeRef = useRef<typeof marquee>(null);
  /* Active touch pointers: the second finger belongs to pinch zoom. */
  const activeTouches = useRef(0);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const clipboard = useRef<FormObject[]>([]);
  const keys = useRef(new Set<string>());
  /* Middle mouse held: A/D orbit the camera instead of strafing. */
  const mmbHeld = useRef(false);
  const gizmoDrag = useRef<{
    axis: GizmoAxis;
    mode: GizmoMode;
    objects: FormObject[];
    startT: number;
    startAngle: number;
    startDistance: number;
    sign: number;
    center: { x: number; y: number };
  } | null>(null);
  const [layers, setLayers] = useState<SliceLayer[] | null>(null);
  const [layerIndex, setLayerIndex] = useState(0);
  const [slicing, setSlicing] = useState(false);
  const [sliceStale, setSliceStale] = useState(true);
  const [, setHistoryTick] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef<HTMLDivElement | null>(null);
  const cubeRef = useRef<HTMLCanvasElement | null>(null);
  const docRef = useRef<FormDoc | null>(null);
  const cameraRef = useRef<FormCamera | null>(null);
  const trisRef = useRef<Tri[]>([]);
  const drawRef = useRef<() => void>(() => {});
  const undoStack = useRef<FormDoc[]>([]);
  const redoStack = useRef<FormDoc[]>([]);
  const ready = useRef<string | null>(null);
  const drag = useRef<{
    x: number;
    y: number;
    button: number;
    moved: boolean;
    pan: boolean;
    camera: FormCamera;
  } | null>(null);
  const previewTimer = useRef<number | undefined>(undefined);

  /* Objects of hidden sketches stay in the document but leave the scene. */
  const visibleObjects = useMemo(() => {
    const hidden = new Set(
      (doc?.sketchGroups ?? []).filter((group) => group.hidden).map((group) => group.id),
    );
    return (doc?.objects ?? []).filter(
      (object) => object.kind !== 'sketch' || !hidden.has(object.sketchId ?? ''),
    );
  }, [doc?.objects, doc?.sketchGroups]);
  const visibleObjectsRef = useRef<FormObject[]>([]);
  visibleObjectsRef.current = visibleObjects;
  const tris = useMemo(() => (doc ? buildMesh(visibleObjects) : []), [doc, visibleObjects]);
  trisRef.current = tris;
  /* Flat sketch profiles stay pickable but never enter slicing or STL export. */
  const solidTris = useMemo(() => {
    const sketchIds = new Set(
      (doc?.objects ?? []).filter((object) => object.kind === 'sketch').map((object) => object.id),
    );
    return tris.filter((tri) => !sketchIds.has(tri.objectId));
  }, [tris, doc?.objects]);
  const solidTrisRef = useRef<Tri[]>([]);
  solidTrisRef.current = solidTris;

  const selectedId = selection[selection.length - 1] ?? null;
  const setSelectedId = (id: string | null) => setSelection(id ? [id] : []);
  const toggleSelected = (id: string) =>
    setSelection((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  const selected = doc?.objects.find((object) => object.id === selectedId) ?? null;
  const selectedObjects = useMemo(
    () => doc?.objects.filter((object) => selection.includes(object.id)) ?? [],
    [doc, selection],
  );

  useEffect(() => {
    setEdgeSelection(selected?.kind === 'box' ? selected.bevelEdges ?? [] : []);
  }, [selectedId, selected?.kind, selected?.bevelEdges]);

  const toolSelectedIds = useMemo(() => {
    if (!formTool) return selection;
    if (formTool === 'loft') return [loftAId, loftBId].filter((id): id is string => Boolean(id));
    if (formTool === 'extrude')
      return [extrudeProfileId, extrudeMode === 'new' ? null : extrudeTargetId].filter(
        (id): id is string => Boolean(id),
      );
    if (formTool === 'revolve')
      return [revolveProfileId].filter((id): id is string => Boolean(id));
    if (formTool === 'split')
      return [splitTargetId].filter((id): id is string => Boolean(id));
    return selection;
  }, [
    formTool,
    selection,
    loftAId,
    loftBId,
    extrudeProfileId,
    extrudeTargetId,
    extrudeMode,
    revolveProfileId,
    splitTargetId,
  ]);
  const stats = useMemo(
    () => (layers && doc ? sliceStats(layers, doc.slice) : null),
    [layers, doc],
  );

  /* ---------------------------------------------------------------- load */

  useEffect(() => {
    let cancelled = false;
    undoStack.current = [];
    redoStack.current = [];
    setHistoryTick((tick) => tick + 1);
    setSelectedId(null);
    setLayers(null);
    setSliceStale(true);
    setSketchCursor(null);
    if (!id) {
      const data = createFormDoc();
      setFile(null);
      setDoc(data);
      docRef.current = data;
      cameraRef.current = data.camera;
      setTool('sketch');
      setTitle(DEFAULT_FORM_NAME);
      setLoading(false);
      setNotFound(false);
      return;
    }
    setLoading(true);
    ready.current = null;
    getFile<FormDoc>(id).then((loaded) => {
      if (cancelled) return;
      if (!loaded || loaded.app !== 'form') {
        setNotFound(true);
        setLoading(false);
        return;
      }
      const data = migrateSketches({
        ...createFormDoc(),
        ...loaded.data,
        sketch: loaded.data.sketch ?? null,
      });
      setFile(loaded);
      setDoc(data);
      docRef.current = data;
      cameraRef.current = data.camera;
      setTool(data.objects.length ? 'select' : 'sketch');
      setTitle(loaded.name);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  /* ---------------------------------------------------------------- save */

  useEffect(() => {
    if (!file || !doc) return;
    if (ready.current !== file.id) {
      ready.current = file.id;
      return;
    }
    setSaved(false);
    const timer = window.setTimeout(() => {
      void putFile({
        ...file,
        name: title.trim() || DEFAULT_FORM_NAME,
        data: doc,
        meta: { excerpt: formExcerpt(doc) },
      }).then(() => setSaved(true));
    }, 600);
    return () => window.clearTimeout(timer);
  }, [doc, title, file]);

  /* AI actions in the terminal change the stored file; pick that up live. */
  useFileUpdated(file?.id, (update) => {
    if (!update.data) return;
    const incoming = update.data as FormDoc;
    const data = migrateSketches({
      ...createFormDoc(),
      ...incoming,
      sketch: incoming.sketch ?? null,
    });
    docRef.current = data;
    cameraRef.current = data.camera;
    setDoc(data);
    if (update.name) setTitle(update.name);
    setLayers(null);
    setSliceStale(true);
    setHistoryTick((tick) => tick + 1);
  });

  /* -------------------------------------------------------------- render */

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const current = docRef.current;
    const camera = cameraRef.current;
    if (!canvas || !current || !camera) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.round(rect.width * dpr);
    const height = Math.round(rect.height * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const preview =
      sketchCursor && sketchShape === 'circle' && circleDraft
        ? circleProfile(circleDraft, sketchCursor)
        : sketchCursor && sketchShape === 'spline' && splineDraft.length
          ? splineProfile([...splineDraft, sketchCursor])
          : null;
    const sliced =
      slicerOpen && !sliceStale && layers && layers.length > 0 ? layers : null;
    renderScene({
      ctx,
      width: rect.width,
      height: rect.height,
      doc: { ...current, objects: visibleObjectsRef.current },
      tris: sliced ? [] : trisRef.current,
      camera,
      selectedIds: sliced ? [] : toolSelectedIds,
      sketchCursor,
      sketchPreview: sliced ? null : preview,
    });
    if (sliced) drawSliceLayers(ctx, rect.width, rect.height, sliced, layerIndex, camera);
    const active = current.objects.find((object) => object.id === selectedId);
    if (!sliced && !formTool && active?.kind === 'box' && tool === 'select') {
      const cam = cameraBasis(camera, rect.width, rect.height);
      const accent = getComputedStyle(canvas).getPropertyValue('--accent').trim() || '#5cc8a1';
      const edges = objectBoxEdges(active);
      ctx.save();
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.33;
      ctx.strokeStyle = accent;
      for (const edge of edges) {
        const a = projectPoint(edge.a, cam);
        const b = projectPoint(edge.b, cam);
        if (!a || !b) continue;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = accent;
      for (const edge of edges) {
        if (!edgeSelection.includes(edge.index)) continue;
        const a = projectPoint(edge.a, cam);
        const b = projectPoint(edge.b, cam);
        if (!a || !b) continue;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (!sliced && !formTool && active && tool === 'select') {
      drawGizmo(
        ctx,
        camera,
        rect.width,
        rect.height,
        active,
        gizmo,
        gizmoDrag.current?.axis ?? null,
      );
    }
    if (cubeRef.current) drawOrientationCube(cubeRef.current, camera, tr);
  }, [
    selection,
    selectedId,
    sketchCursor,
    gizmo,
    tool,
    sketchShape,
    circleDraft,
    splineDraft,
    layers,
    layerIndex,
    slicerOpen,
    sliceStale,
    edgeSelection,
    formTool,
    toolSelectedIds,
  ]);
  drawRef.current = draw;

  useEffect(() => {
    draw();
  }, [draw, tris, doc, selectedId, sketchCursor]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => drawRef.current());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [loading]);

  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas || !layers || !doc || !slicerOpen) return;
    const timer = window.setTimeout(
      () => drawSlicePreview(canvas, layers, layerIndex, doc.slice),
      0,
    );
    return () => window.clearTimeout(timer);
  }, [layers, layerIndex, doc, slicerOpen]);

  /* ------------------------------------------------------------ document */

  const patch = (changes: Partial<FormDoc>, record = true) => {
    const current = docRef.current;
    if (!current) return;
    if (record) {
      undoStack.current.push(current);
      if (undoStack.current.length > 60) undoStack.current.shift();
      redoStack.current = [];
      setHistoryTick((tick) => tick + 1);
    }
    const next = { ...current, ...changes };
    docRef.current = next;
    if (changes.camera) cameraRef.current = changes.camera;
    setDoc(next);
  };

  const undo = () => {
    const previous = undoStack.current.pop();
    if (!previous) return;
    const current = docRef.current;
    if (current) redoStack.current.push(current);
    docRef.current = previous;
    cameraRef.current = previous.camera;
    setDoc(previous);
    setSliceStale(true);
    setHistoryTick((tick) => tick + 1);
  };

  const redo = () => {
    const next = redoStack.current.pop();
    if (!next) return;
    const current = docRef.current;
    if (current) undoStack.current.push(current);
    docRef.current = next;
    cameraRef.current = next.camera;
    setDoc(next);
    setSliceStale(true);
    setHistoryTick((tick) => tick + 1);
  };

  const updateObject = (objectId: string, changes: Partial<FormObject>, record = true) => {
    const current = docRef.current;
    if (!current) return;
    patch(
      {
        objects: current.objects.map((object) =>
          object.id === objectId ? { ...object, ...changes } : object,
        ),
      },
      record,
    );
    setSliceStale(true);
  };

  const addObject = (kind: FormPrimitive) => {
    const current = docRef.current;
    if (!current) return;
    const object = createObject(kind, current.objects.length + 1);
    // New shapes land beside the existing scene instead of inside it.
    if (current.objects.length)
      object.x = Math.round(sceneBounds(current.objects).max.x + object.w / 2 + 10);
    patch({ objects: [...current.objects, object] });
    setSelectedId(object.id);
    setAddOpen(false);
    setSliceStale(true);
  };

  const duplicateSelected = () => {
    const current = docRef.current;
    if (!current || !selectedObjects.length) return;
    const copies = selectedObjects.map((object) => ({
      ...(JSON.parse(JSON.stringify(object)) as FormObject),
      id: `obj-${Math.random().toString(36).slice(2, 10)}`,
      name: `${object.name} ${tr('Kopie')}`,
      x: object.x + 20,
    }));
    patch({ objects: [...current.objects, ...copies] });
    setSelection(copies.map((copy) => copy.id));
    setSliceStale(true);
  };

  const removeSelected = () => {
    const current = docRef.current;
    if (!current || !selection.length) return;
    const ids = new Set(selection);
    patch({ objects: current.objects.filter((object) => !ids.has(object.id)) });
    setSelectedId(null);
    setSliceStale(true);
  };

  /** Record one undo step before a continuous drag or a compound action. */
  const pushUndo = () => {
    const current = docRef.current;
    if (!current) return;
    undoStack.current.push(current);
    if (undoStack.current.length > 60) undoStack.current.shift();
    redoStack.current = [];
    setHistoryTick((tick) => tick + 1);
  };

  /* ------------------------------------------------------------ clipboard */

  const copySelected = () => {
    if (!selectedObjects.length) return;
    clipboard.current = JSON.parse(
      JSON.stringify(selectedObjects),
    ) as FormObject[];
    toast(tr(selectedObjects.length > 1 ? 'Objekte kopiert' : 'Objekt kopiert'));
  };

  const cutSelected = () => {
    if (!selectedObjects.length) return;
    copySelected();
    removeSelected();
  };

  const pasteClipboard = () => {
    const source = clipboard.current;
    const current = docRef.current;
    if (!source.length || !current) return;
    const copies = source.map((item) => ({
      ...(JSON.parse(JSON.stringify(item)) as FormObject),
      id: nextObjectId(),
      name: `${item.name} ${tr('Kopie')}`,
      x: item.x + 20,
      y: item.y + 20,
      op: undefined,
      target: undefined,
    }));
    patch({ objects: [...current.objects, ...copies] });
    setSelection(copies.map((copy) => copy.id));
    setSliceStale(true);
  };

  /* --------------------------------------------------------- CAD operations */

  const applyBevel = (mode: BevelMode) => {
    const current = docRef.current;
    if (!current || !selected) return;
    if (selected.kind !== 'box' && selected.kind !== 'extrude') {
      toast(tr('Runden und Fasen gehen bei Quadern und Extrusionen.'));
      return;
    }
    const edges =
      selected.kind === 'box' &&
      edgeSelection.length > 0 &&
      edgeSelection.length < 12
        ? [...edgeSelection].sort((a, b) => a - b)
        : undefined;
    updateObject(selected.id, {
      bevel: Math.max(0.2, bevelRadius),
      bevelMode: mode,
      bevelEdges: edges,
    });
  };

  const clearBevel = () => {
    if (!selected) return;
    updateObject(selected.id, { bevel: 0, bevelEdges: undefined });
    setEdgeSelection([]);
  };

  const combineWith = (targetId: string) => {
    const current = docRef.current;
    if (!current || !selected) return;
    const target = current.objects.find((object) => object.id === targetId);
    if (!target) return;
    const merged = combineObjects([selected, target], {
      name: `${selected.name} ${tr('kombiniert')}`,
      color: selected.color,
    });
    if (!merged) {
      toast(tr('Die Formteile konnten nicht kombiniert werden.'));
      return;
    }
    patch({
      objects: [
        ...current.objects.filter(
          (object) => object.id !== selected.id && object.id !== target.id,
        ),
        merged,
      ],
    });
    setSelectedId(merged.id);
    setSliceStale(true);
  };

  const splitSelected = () => {
    const current = docRef.current;
    if (!current) return;
    const target =
      current.objects.find((object) => object.id === splitTargetId) ?? selected;
    if (!target || target.kind === 'sketch') {
      toast(tr('Wähle ein Formteil zum Teilen.'));
      return;
    }
    const parts = splitObject(
      target,
      current.sketchPlane ?? 'xy',
      current.sketchOffset ?? 0,
      target.name,
    );
    if (parts.length < 2) {
      toast(tr('Die Ebene schneidet dieses Formteil nicht.'));
      return;
    }
    const index = current.objects.findIndex((object) => object.id === target.id);
    const objects = [...current.objects];
    objects.splice(index, 1, ...parts);
    patch({ objects });
    setSelectedId(parts[0]?.id ?? null);
    setFormTool(null);
    setSliceStale(true);
  };

  /** Open one of the Fusion-style tools; targets are then picked in the viewport. */
  const openFormTool = (
    kind: 'extrude' | 'revolve' | 'loft' | 'mirror' | 'split' | 'patternRect' | 'patternCircle',
  ) => {
    const current = docRef.current;
    const sketches = current?.objects.filter((object) => object.kind === 'sketch') ?? [];
    const closed = sketches.filter(
      (object) => object.closed !== false && (object.profile?.length ?? 0) >= 3,
    );
    const preferred = selected?.kind === 'sketch' ? selected.id : null;
    if (kind === 'extrude') {
      setExtrudeProfileId(
        selected?.kind === 'sketch' && closed.some((object) => object.id === selected.id)
          ? selected.id
          : null,
      );
      setExtrudeTargetId(null);
      setExtrudeMode('new');
    }
    if (kind === 'revolve') setRevolveProfileId(preferred);
    if (kind === 'loft') {
      const chosen = closed.filter((object) => selection.includes(object.id));
      setLoftAId(chosen[0]?.id ?? null);
      setLoftBId(chosen[1]?.id ?? null);
    }
    if (kind === 'mirror') {
      setMirrorPlane(current?.sketchPlane ?? 'xy');
      setMirrorOffset(current?.sketchOffset ?? 0);
      setMirrorKeep(true);
    }
    if (kind === 'patternRect') {
      setPatternAxis('x');
      setPatternCount(3);
      setPatternSpacing(20);
      setSelection(selected && selected.kind !== 'sketch' ? [selected.id] : selection);
    }
    if (kind === 'patternCircle') {
      setPatternAxis('z');
      setPatternCount(6);
      setPatternAngle(360);
      setSelection(selected && selected.kind !== 'sketch' ? [selected.id] : selection);
    }
    if (kind === 'split') {
      const target =
        selected && selected.kind !== 'sketch' ? selected.id : null;
      setSplitTargetId(target);
      if (target) setSelection([target]);
    }
    setTool('select');
    setContextMenu(null);
    setFormTool(kind);
  };

  /** Repeat the selected bodies in a rectangle or a circle, like Fusion 360. */
  const applyPattern = (kind: 'patternRect' | 'patternCircle') => {
    const current = docRef.current;
    const originals = current?.objects.filter((object) => selection.includes(object.id)) ?? [];
    if (!current || !originals.length) return;
    const suffix = tr('Muster');
    const copies =
      kind === 'patternRect'
        ? rectangularPattern(originals, patternAxis, patternCount, patternSpacing, suffix)
        : circularPattern(originals, patternAxis, patternCount, patternAngle, suffix);
    if (!copies.length) {
      toast(tr('Ein Muster braucht mindestens zwei Körper.'));
      return;
    }
    patch({ objects: [...current.objects, ...copies] });
    setSelection(copies.map((copy) => copy.id));
    setFormTool(null);
    setSliceStale(true);
  };

  /** Mirror the selected bodies across a construction plane. */
  const mirrorSelection = () => {
    const current = docRef.current;
    if (!current || !selection.length) return;
    const originals = current.objects.filter((object) => selection.includes(object.id));
    const copies = originals
      .map((object) =>
        mirrorObject(
          object,
          mirrorPlane,
          mirrorOffset,
          `${object.name} ${tr('gespiegelt')}`,
        ),
      )
      .filter((object): object is FormObject => Boolean(object));
    if (!copies.length) {
      toast(tr('Spiegeln ist für diese Auswahl nicht möglich.'));
      return;
    }
    patch({
      objects: mirrorKeep
        ? [...current.objects, ...copies]
        : [...current.objects.filter((object) => !selection.includes(object.id)), ...copies],
    });
    setSelection(copies.map((copy) => copy.id));
    setFormTool(null);
    setSliceStale(true);
  };

  /* --------------------------------------------------------------- sketch */

  const snapPoint = (point: SketchPoint): SketchPoint => ({
    x: Math.round(point.x / 5) * 5,
    y: Math.round(point.y / 5) * 5,
  });

  /** Adds a point, line or shape to the active sketch, opening one if needed. */
  const addSketchEntity = (object: FormObject) => {
    const current = docRef.current;
    if (!current) return;
    const groups = [...(current.sketchGroups ?? [])];
    let id = activeSketchId ?? '';
    if (!id || !groups.some((group) => group.id === id)) {
      id = `sk-${Math.random().toString(36).slice(2, 8)}`;
      groups.push({ id, name: `Sketch ${groups.length + 1}` });
    }
    setActiveSketchId(id);
    patch({
      objects: [...current.objects, { ...object, sketchId: id }],
      sketchGroups: groups,
    });
  };

  /** Hides a sketch and, with it, the points, lines and shapes inside it. */
  const toggleSketch = (id: string) => {
    const current = docRef.current;
    if (!current) return;
    /* Loose objects get a real sketch first, so they can be hidden too. */
    if (!id) {
      const group = {
        id: `sk-${Math.random().toString(36).slice(2, 8)}`,
        name: 'Sketch',
        hidden: true,
      };
      patch({
        objects: current.objects.map((object) =>
          object.kind === 'sketch' && !object.sketchId
            ? { ...object, sketchId: group.id }
            : object,
        ),
        sketchGroups: [...(current.sketchGroups ?? []), group],
      });
      return;
    }
    const hidden = (current.sketchGroups ?? []).find((group) => group.id === id)?.hidden;
    patch({
      sketchGroups: (current.sketchGroups ?? []).map((group) =>
        group.id === id ? { ...group, hidden: !hidden } : group,
      ),
    });
  };

  /** Opens a sketch: new points, lines and shapes go into it. */
  const enterSketch = (id: string) => {
    setActiveSketchId(id || null);
    setTool('sketch');
    toast(tr('Skizze geöffnet'));
  };

  /* Points of the drawn sketch: the clicked ones of a spline, else the outline. */
  const sketchNodes = (sketch: FormSketch) =>
    sketch.controls && sketch.controls.length ? sketch.controls : sketch.points;

  /** Same sketch with new node positions; a spline is sampled again. */
  const withSketchNodes = (sketch: FormSketch, nodes: SketchPoint[]): FormSketch => {
    if (sketch.controls && sketch.controls.length) {
      if (nodes.length < 2) return { ...sketch, points: nodes, controls: undefined };
      return { ...sketch, controls: nodes, points: splineProfile(nodes, 12, Boolean(sketch.closed)) };
    }
    return { ...sketch, points: nodes };
  };

  /** Screen position of every sketch node. */
  const sketchNodeScreens = (camera: FormCamera, rect: DOMRect) => {
    const current = docRef.current;
    const sketch = current?.sketch;
    if (!sketch) return [];
    const cam = cameraBasis(camera, rect.width, rect.height);
    const planeName = sketch.plane ?? current.sketchPlane ?? 'xy';
    const offset = sketch.offset ?? current.sketchOffset ?? 0;
    const frame = sketch.frame ?? current.workFrame ?? null;
    return sketchNodes(sketch).map((point) =>
      projectPoint(pointOnPlane(planeName, offset, point, frame), cam),
    );
  };

  const nodeDistance = (
    screens: ReturnType<typeof sketchNodeScreens>,
    x: number,
    y: number,
    limit: number,
  ) => {
    let best = -1;
    let closest = limit;
    screens.forEach((screen, index) => {
      if (!screen) return;
      const distance = Math.hypot(screen.x - x, screen.y - y);
      if (distance < closest) {
        closest = distance;
        best = index;
      }
    });
    return best;
  };

  const sketchNodeDrag = useRef<{ index: number } | null>(null);

  /**
   * In the sketch: a press on a node drags it, Alt-click removes it. Returns
   * true when the press was used, so no new point is added.
   */
  const sketchNodePress = (clientX: number, clientY: number, remove: boolean) => {
    const camera = cameraRef.current;
    const canvas = canvasRef.current;
    const current = docRef.current;
    const sketch = current?.sketch;
    if (!camera || !canvas || !sketch) return false;
    const rect = canvas.getBoundingClientRect();
    const screens = sketchNodeScreens(camera, rect);
    const index = nodeDistance(screens, clientX - rect.left, clientY - rect.top, 9);
    if (index < 0) return false;
    pushUndo();
    if (remove) {
      const next = sketchNodes(sketch).filter((_, slot) => slot !== index);
      patch({ sketch: withSketchNodes(sketch, next) });
      setSliceStale(true);
      return true;
    }
    sketchNodeDrag.current = { index };
    return true;
  };

  const addSketchPoint = (raw: SketchPoint) => {
    const current = docRef.current;
    if (!current) return;
    const point = snapPoint(raw);
    const points = current.sketch?.points ?? [];
    const last = points[points.length - 1];
    if (last && last.x === point.x && last.y === point.y) return;
    patch({
      sketch: {
        points: [...points, point],
        plane: current.sketchPlane ?? 'xy',
        offset: current.sketchOffset ?? 0,
        frame: current.workFrame ?? current.sketch?.frame,
      },
    });
    setTool('sketch');
  };

  const handleSketchClick = (raw: SketchPoint) => {
    const current = docRef.current;
    if (!current) return;
    const point = snapPoint(raw);
    const sketchPlane = current.sketchPlane ?? 'xy';
    const offset = current.sketchOffset ?? 0;
    const frame = current.workFrame ?? current.sketch?.frame;
    const nextIndex = current.objects.filter((item) => item.kind === 'sketch').length + 1;
    /* A single point straight into the scene. */
    if (sketchShape === 'point') {
      const object = createSketchObject({ points: [point], plane: sketchPlane, offset, frame }, nextIndex);
      addSketchEntity(object);
      setSelectedId(object.id);
      setSliceStale(true);
      return;
    }
    /* A line: the first click sets the start, the second one the end. */
    if (sketchShape === 'line') {
      if (!lineDraft) {
        setLineDraft(point);
        return;
      }
      const object = createSketchObject(
        { points: [lineDraft, point], plane: sketchPlane, offset, frame, closed: false },
        nextIndex,
      );
      setLineDraft(null);
      addSketchEntity(object);
      setSelectedId(object.id);
      setSliceStale(true);
      return;
    }
    if (sketchShape === 'circle') {
      if (!circleDraft) {
        setCircleDraft(point);
        return;
      }
      patch({
        sketch: {
          points: circleProfile(circleDraft, point),
          plane: sketchPlane,
          offset,
          frame,
          closed: true,
        },
      });
      setCircleDraft(null);
      setTool('sketch');
      return;
    }
    if (sketchShape === 'trim') {
      const points = current.sketch?.points ?? [];
      const trimmed = trimSketch(points, point);
      if (!trimmed || !current.sketch) {
        toast(tr('Stutzen braucht eine Kreuzung in der Skizze'));
        return;
      }
      patch({ sketch: { ...current.sketch, points: trimmed } });
      setTool('sketch');
      return;
    }
    if (sketchShape === 'spline') {
      // A click back on the first point closes the spline; it then runs into
      // its start as a curve instead of a straight, sharp chord.
      const first = splineDraft[0];
      const closes =
        Boolean(first) &&
        splineDraft.length >= 3 &&
        Math.hypot(first.x - point.x, first.y - point.y) <= 5;
      const next = closes ? splineDraft : [...splineDraft, point];
      setSplineDraft(closes ? [] : next);
      if (next.length >= 2) {
        patch({
          sketch: {
            points: splineProfile(next, 12, closes),
            controls: next,
            closed: closes || undefined,
            plane: sketchPlane,
            offset,
            frame,
          },
        });
      }
      return;
    }
    addSketchPoint(raw);
  };

  const chooseSketchShape = (
    shape: 'poly' | 'circle' | 'spline' | 'trim' | 'point' | 'line',
  ) => {
    setSketchShape(shape);
    setCircleDraft(null);
    setSplineDraft([]);
    setLineDraft(null);
    setSketchCursor(null);
    setTool('sketch');
  };

  const finishSpline = () => {
    setSplineDraft([]);
    setSketchCursor(null);
  };

  /** Versatz: a parallel copy of the drawn line, kept as a new sketch. */
  const applySketchOffset = () => {
    const current = docRef.current;
    const sketch = current?.sketch;
    if (!current || !sketch || sketch.points.length < 2) return;
    const points = offsetSketch(sketch.points, !!sketch.closed, sketchOffsetAmount);
    if (points.length < 2) return;
    const object = createSketchObject(
      { ...sketch, points, closed: sketch.closed },
      current.objects.filter((item) => item.kind === 'sketch').length + 1,
    );
    patch({ objects: [...current.objects, object] });
    setSelectedId(object.id);
    setSliceStale(true);
    toast(tr('Versatz-Kontur erstellt'));
  };

  /** Text as real outlines on the active sketch plane. */
  const insertSketchText = () => {
    const current = docRef.current;
    const text = sketchText.trim();
    if (!current || !text) return;
    const tris = textTris(
      text,
      sketchTextSize,
      sketchTextHeight,
      current.sketchPlane,
      current.sketchOffset,
      current.workFrame ?? current.sketch?.frame,
    );
    const object = tris.length
      ? meshObjectFromTris(tris, {
          name: `${tr('Text')} ${text}`,
          color: OBJECT_COLORS[current.objects.length % OBJECT_COLORS.length],
        })
      : null;
    if (!object) {
      toast(tr('Text konnte nicht erstellt werden'));
      return;
    }
    patch({ objects: [...current.objects, object] });
    setSelectedId(object.id);
    setTool('select');
    setSliceStale(true);
  };

  const roundSketchCorners = (mode: 'round' | 'bevel') => {
    const current = docRef.current;
    const sketch = current?.sketch;
    if (!current || !sketch || sketch.points.length < 3) return;
    const points =
      mode === 'round'
        ? roundProfile(sketch.points, Math.max(0.2, sketchRound))
        : chamferProfile(sketch.points, Math.max(0.2, sketchRound));
    if (points.length < 3) return;
    patch({ sketch: { ...sketch, points } });
  };

  const removeSketchPoint = () => {
    const current = docRef.current;
    const points = current?.sketch?.points ?? [];
    if (!current || !points.length) return;
    const sketch = current.sketch;
    patch({
      sketch:
        points.length > 1 && sketch
          ? { ...sketch, points: points.slice(0, -1) }
          : null,
    });
  };

  const setSketchPlane = (plane: SketchPlane) => {
    const current = docRef.current;
    if (!current) return;
    setCircleDraft(null);
    setSplineDraft([]);
    patch({
      sketchPlane: plane,
      workFrame: null,
      sketch: current.sketch ? { ...current.sketch, plane, frame: undefined } : null,
    });
  };

  const setSketchOffset = (offset: number) => {
    const current = docRef.current;
    if (!current) return;
    patch({
      sketchOffset: offset,
      sketch: current.sketch ? { ...current.sketch, offset } : null,
    });
  };

  const clearSketch = () => {
    setCircleDraft(null);
    setSplineDraft([]);
    setLineDraft(null);
    setEditingSketchId(null);
    if (docRef.current?.sketch) patch({ sketch: null });
  };

  /** Enter closes the current drawing; the sketch stays open for the next one. */
  const finishDrawing = () => {
    const current = docRef.current;
    const sketch = current?.sketch;
    if (!current || !sketch || sketch.points.length === 0) {
      setSplineDraft([]);
      setLineDraft(null);
      setSketchCursor(null);
      return;
    }
    const object = createSketchObject(
      sketch,
      current.objects.filter((item) => item.kind === 'sketch').length + 1,
    );
    const editing = editingSketchId;
    if (editing) {
      patch({
        objects: current.objects.map((item) =>
          item.id === editing
            ? { ...object, id: item.id, name: item.name, color: item.color, sketchId: item.sketchId }
            : item,
        ),
        sketch: null,
      });
      setSelectedId(editing);
      setEditingSketchId(null);
    } else {
      addSketchEntity(object);
      setSelectedId(object.id);
    }
    setCircleDraft(null);
    setSplineDraft([]);
    setLineDraft(null);
    setSketchCursor(null);
    setSliceStale(true);
  };

  /** Store the drawing in the scene; an opened sketch is updated in place. */
  const finishSketch = () => {
    const current = docRef.current;
    const sketch = current?.sketch;
    if (!current || !sketch || sketch.points.length < 1) {
      setCircleDraft(null);
      setSplineDraft([]);
      setLineDraft(null);
      setSketchCursor(null);
      setEditingSketchId(null);
      setActiveSketchId(null);
      setTool('select');
      return;
    }
    const object = createSketchObject(
      sketch,
      current.objects.filter((item) => item.kind === 'sketch').length + 1,
    );
    const editing = editingSketchId;
    if (!editing) {
      addSketchEntity(object);
      setEditingSketchId(null);
      setActiveSketchId(null);
      setCircleDraft(null);
      setSplineDraft([]);
      setLineDraft(null);
      setSketchCursor(null);
      setTool('select');
      setSliceStale(true);
      toast(
        tr(
          (object.profile?.length ?? 0) === 1
            ? 'Punkt in die Szene gelegt'
            : object.closed
              ? 'Geschlossene Skizze als Fläche erstellt'
              : 'Offene Skizze als Linien erstellt',
        ),
      );
      return;
    }
    const objects = current.objects.map((item) =>
      item.id === editing
        ? { ...object, id: item.id, name: item.name, color: item.color, sketchId: item.sketchId }
        : item,
    );
    patch({ objects, sketch: null });
    setSelectedId(editing);
    setEditingSketchId(null);
    setCircleDraft(null);
    setSplineDraft([]);
    setLineDraft(null);
    setSketchCursor(null);
    setTool('select');
    setSliceStale(true);
    toast(tr('Skizze aktualisiert'));
  };

  /** Open a sketch of the scene in the editor; finishing writes it back. */
  const editSketch = () => {
    const current = docRef.current;
    const target = selected && selected.kind === 'sketch' ? selected : null;
    if (!current || !target) return;
    const loaded = sketchFromObject(target, 1);
    if (!loaded) return;
    patch({ sketch: { ...loaded, controls: undefined }, workFrame: null });
    setEditingSketchId(target.id);
    setSketchShape('poly');
    setCircleDraft(null);
    setSplineDraft([]);
    setLineDraft(null);
    setSketchCursor(null);
    setTool('sketch');
    toast(tr('Skizze zum Bearbeiten geöffnet'));
  };

  /** Drop the drawing on the offset sketch layer into the scene so tools can pick it. */
  const addSketchLayerToScene = () => {
    const current = docRef.current;
    const sketch = current?.sketch;
    if (!current || !sketch || sketch.points.length < 1) return;
    const object = createSketchObject(
      sketch,
      current.objects.filter((item) => item.kind === 'sketch').length + 1,
    );
    addSketchEntity(object);
    setSelectedId(object.id);
    setSliceStale(true);
    toast(tr('Skizzenebene in die Szene gelegt'));
  };

  /** Extrude a closed sketch shape from the scene. */
  const extrudeProfile = () => {
    const current = docRef.current;
    const source = current?.objects.find((object) => object.id === extrudeProfileId);
    if (!current || !source || source.kind !== 'sketch') return;
    if (!source.profile || source.profile.length < 3 || source.closed === false) return;
    const object = createObject('extrude', current.objects.length + 1);
    object.x = source.x;
    object.y = source.y;
    object.z = source.z;
    object.plane = source.plane;
    object.frame = source.frame;
    object.w = source.w;
    object.d = source.d;
    object.h = Math.max(0.5, extrudeHeight);
    object.centered = symmetricExtrude;
    object.profile = source.profile.map((point) => ({ ...point }));
    object.name = `${tr('Extrusion')} ${current.objects.length + 1}`;
    if (extrudeMode !== 'new' && extrudeTarget) {
      object.op = extrudeMode;
      object.target = extrudeTarget.id;
    }
    patch({ objects: [...current.objects, object] });
    setSelectedId(object.id);
    setFormTool(null);
    setTool('select');
    setSliceStale(true);
  };

  /** Revolve a sketch (open lines or a closed shape) around a world axis. */
  const revolveProfile = () => {
    const current = docRef.current;
    const source = current?.objects.find((object) => object.id === revolveProfileId);
    if (!current || !source || source.kind !== 'sketch') return;
    const body = revolveSketchObject(source, revolveAxis, revolveAngle, {
      name: `${tr('Rotation')} ${current.objects.length + 1}`,
      color: OBJECT_COLORS[current.objects.length % OBJECT_COLORS.length],
    });
    if (!body) {
      toast(tr('Aus dieser Skizze entsteht keine Rotation.'));
      return;
    }
    patch({ objects: [...current.objects, body] });
    setSelectedId(body.id);
    setFormTool(null);
    setTool('select');
    setSliceStale(true);
  };

  /** Loft between two closed sketch shapes. */
  const loftProfiles = () => {
    const current = docRef.current;
    if (!current || !loftAId || !loftBId || loftAId === loftBId) return;
    const first = current.objects.find((object) => object.id === loftAId);
    const second = current.objects.find((object) => object.id === loftBId);
    if (!first || !second) return;
    const loft = loftObjects(first, second, {
      name: `${tr('Loft')} ${current.objects.length + 1}`,
      color: OBJECT_COLORS[current.objects.length % OBJECT_COLORS.length],
    });
    if (!loft) {
      toast(tr('Für einen Loft brauchst du zwei geschlossene Skizzen oder eine Skizze und einen Punkt.'));
      return;
    }
    patch({ objects: [...current.objects, loft] });
    setSelectedId(loft.id);
    setFormTool(null);
    setTool('select');
    setSliceStale(true);
  };

  const canFinishSketch = (doc?.sketch?.points.length ?? 0) >= 1;
  const sketching = tool === 'sketch';
  const sketchObjects = doc?.objects.filter((object) => object.kind === 'sketch') ?? [];
  const closedSketchObjects = sketchObjects.filter(
    (object) => object.closed !== false && (object.profile?.length ?? 0) >= 3,
  );
  /* A sketch with one point works as the tip of a loft (a cone). */
  const pointSketchObjects = sketchObjects.filter((object) => (object.profile?.length ?? 0) === 1);
  const loftSketchObjects = [...closedSketchObjects, ...pointSketchObjects];
  const canLoft =
    closedSketchObjects.length >= 2 ||
    (closedSketchObjects.length >= 1 && pointSketchObjects.length >= 1);
  const bodyObjects =
    doc?.objects.filter(
      (object) => object.kind !== 'sketch' && (!object.op || object.op === 'new'),
    ) ?? [];
  const extrudeTarget = bodyObjects.find((object) => object.id === extrudeTargetId) ?? null;
  const extrudeProfileSource =
    sketchObjects.find((object) => object.id === extrudeProfileId) ?? null;
  const revolveProfileSource =
    sketchObjects.find((object) => object.id === revolveProfileId) ?? null;
  const splitTarget =
    doc?.objects.find((object) => object.id === splitTargetId) ?? null;
  const plane = doc?.sketchPlane ?? 'xy';
  const planeOffset = doc?.sketchOffset ?? 0;
  const workFrame = doc?.workFrame ?? doc?.sketch?.frame ?? null;
  const sketchPoint = (camera: FormCamera, rect: DOMRect, clientX: number, clientY: number) =>
    planePointAt(
      camera,
      rect.width,
      rect.height,
      clientX - rect.left,
      clientY - rect.top,
      plane,
      planeOffset,
      workFrame,
    );

  /** Pick a body face and turn it into the active sketch plane. */
  const sketchOnFace = (clientX: number, clientY: number) => {
    const camera = cameraRef.current;
    const canvas = canvasRef.current;
    const current = docRef.current;
    if (!camera || !canvas || !current) return;
    const rect = canvas.getBoundingClientRect();
    const hit = pickFace(
      trisRef.current,
      camera,
      rect.width,
      rect.height,
      clientX - rect.left,
      clientY - rect.top,
    );
    if (!hit) {
      toast(tr('Klicke auf eine Fläche eines Formteils.'));
      return;
    }
    const cam = cameraBasis(camera, rect.width, rect.height);
    const normal =
      hit.tri.normal.x * cam.forward.x +
        hit.tri.normal.y * cam.forward.y +
        hit.tri.normal.z * cam.forward.z >
      0
        ? { x: -hit.tri.normal.x, y: -hit.tri.normal.y, z: -hit.tri.normal.z }
        : hit.tri.normal;
    patch({ workFrame: faceFrame(hit.point, normal), sketch: null, sketchOffset: 0 });
    setTool('sketch');
    setSketchCursor(null);
    toast(tr('Fläche als Skizzenebene gewählt'));
  };

  /* -------------------------------------------------------------- camera */

  const applyCamera = (next: FormCamera, save = false) => {
    cameraRef.current = next;
    drawRef.current();
    if (save) patch({ camera: next }, false);
  };

  const frame = (object?: FormObject | null) => {
    const current = docRef.current;
    const camera = cameraRef.current;
    const canvas = canvasRef.current;
    if (!current || !camera || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const bounds = object ? objectBounds(object) : sceneBounds(current.objects);
    applyCamera(frameCamera(camera, bounds, rect.width, rect.height), true);
  };

  /* Face views are framed head-on and centred, so a box reads as a flat side. */
  const faceView = (normal: { x: number; y: number; z: number }) => {
    const current = docRef.current;
    const camera = cameraRef.current;
    const canvas = canvasRef.current;
    if (!current || !camera || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const bounds = selected ? objectBounds(selected) : sceneBounds(current.objects);
    applyCamera(
      frameCamera({ ...camera, ...viewForFace(normal) }, bounds, rect.width, rect.height),
      true,
    );
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === 'touch' && tool === 'sketch' && isStylusOnlyOnIpad()) {
      return;
    }
    if (event.pointerType === 'touch') {
      const others = activeTouches.current;
      activeTouches.current += 1;
      if (others > 0) return;
    }
    const camera = cameraRef.current;
    const canvas = canvasRef.current;
    if (!camera) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* Pointer already released (e.g. a synthetic event); orbit still works. */
    }

    /* Transform handles take the press before orbiting does. */
    if (event.button === 1) {
      event.preventDefault();
      mmbHeld.current = true;
    }
    if (event.button === 0 && selected && tool === 'select' && canvas) {
      const rect = canvas.getBoundingClientRect();
      const localX = event.clientX - rect.left;
      const localY = event.clientY - rect.top;
      const axis = pickGizmoAxis(
        camera,
        rect.width,
        rect.height,
        selected,
        gizmo,
        localX,
        localY,
      );
      const center = gizmoCenterScreen(camera, rect.width, rect.height, selected);
      if (axis && center) {
        pushUndo();
        const ray = pointerRay(camera, rect.width, rect.height, localX, localY);
        gizmoDrag.current = {
          axis,
          mode: gizmo,
          objects: selectedObjects.map((object) => ({ ...object })),
          startT: axisParameter(ray, gizmoCenter(selected), axis),
          startAngle: Math.atan2(localY - center.y, localX - center.x),
          startDistance: Math.hypot(localX - center.x, localY - center.y),
          sign: rotationSign(camera, selected, axis),
          center,
        };
        return;
      }
    }

    /* Dragging or removing a point of the sketch comes before drawing. */
    if (
      event.button === 0 &&
      tool === 'sketch' &&
      sketchShape !== 'point' &&
      sketchShape !== 'line' &&
      canvas
    ) {
      if (sketchNodePress(event.clientX, event.clientY, event.altKey)) return;
    }

    /* Left drag in the select tool draws a marquee around objects. */
    if (event.button === 0 && tool === 'select' && !event.shiftKey && canvas) {
      const rect = canvas.getBoundingClientRect();
      const box = {
        x0: event.clientX - rect.left,
        y0: event.clientY - rect.top,
        x1: event.clientX - rect.left,
        y1: event.clientY - rect.top,
        additive: event.ctrlKey || event.metaKey,
      };
      marqueeRef.current = box;
      setMarquee(box);
    }

    drag.current = {
      x: event.clientX,
      y: event.clientY,
      button: event.button,
      moved: false,
      pan: event.button === 2 || (event.button === 0 && event.shiftKey),
      camera: { ...camera },
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const state = drag.current;
    const camera = cameraRef.current;
    const canvas = canvasRef.current;
    if (!camera || !canvas) return;
    if (sketchNodeDrag.current) {
      const current = docRef.current;
      const rect = canvas.getBoundingClientRect();
      const point = sketchPoint(camera, rect, event.clientX, event.clientY);
      if (current?.sketch && point) {
        const nodes = [...sketchNodes(current.sketch)];
        nodes[sketchNodeDrag.current.index] = snapPoint(point);
        patch({ sketch: withSketchNodes(current.sketch, nodes) });
      }
      return;
    }
    const active = gizmoDrag.current;
    if (active) {
      const rect = canvas.getBoundingClientRect();
      const localX = event.clientX - rect.left;
      const localY = event.clientY - rect.top;
      const start =
        active.objects.find((object) => object.id === selectedId) ?? active.objects[0];
      if (!start) return;
      const origin = active.objects.map((object) => ({ id: object.id, object }));
      const current = docRef.current;
      if (!current) return;
      const apply = (change: (seed: FormObject) => Partial<FormObject>) => {
        const seeds = new Map(origin.map((item) => [item.id, item.object]));
        patch(
          {
            objects: current.objects.map((object) => {
              const seed = seeds.get(object.id);
              return seed ? { ...object, ...change(seed) } : object;
            }),
          },
          false,
        );
      };
      if (active.mode === 'move') {
        const ray = pointerRay(camera, rect.width, rect.height, localX, localY);
        let delta =
          axisParameter(ray, gizmoCenter(start), active.axis) - active.startT;
        delta = Math.round(delta * 2) / 2;
        apply((seed) => ({
          x: seed.x + (active.axis === 'x' ? delta : 0),
          y: seed.y + (active.axis === 'y' ? delta : 0),
          z: seed.z + (active.axis === 'z' ? delta : 0),
        }));
      } else if (active.mode === 'rotate') {
        const angle = Math.atan2(localY - active.center.y, localX - active.center.x);
        const delta = Math.round(
          (((angle - active.startAngle) * 180) / Math.PI) * active.sign,
        );
        apply((seed) => ({
          rx: seed.rx + (active.axis === 'x' ? delta : 0),
          ry: seed.ry + (active.axis === 'y' ? delta : 0),
          rz: seed.rz + (active.axis === 'z' ? delta : 0),
        }));
      } else {
        const distance = Math.hypot(localX - active.center.x, localY - active.center.y);
        const factor = clamp(
          active.startDistance > 4 ? distance / active.startDistance : 1,
          0.05,
          20,
        );
        apply((seed) => ({
          w: active.axis === 'x' ? clamp(seed.w * factor, 0.5, 5000) : seed.w,
          d: active.axis === 'y' ? clamp(seed.d * factor, 0.5, 5000) : seed.d,
          h: active.axis === 'z' ? clamp(seed.h * factor, 0.5, 5000) : seed.h,
        }));
      }
      return;
    }
    if (!state) {
      if (tool === 'sketch') {
        const rect = canvas.getBoundingClientRect();
        const point = sketchPoint(camera, rect, event.clientX, event.clientY);
        if (point) {
          const snapped = {
            x: Math.round(point.x / 5) * 5,
            y: Math.round(point.y / 5) * 5,
          };
          setSketchCursor((current) =>
            current && current.x === snapped.x && current.y === snapped.y ? current : snapped,
          );
        }
      }
      return;
    }
    /* W/S while the middle button is down: the middle button is ignored. */
    if (state.button === 1 && (keys.current.has('w') || keys.current.has('s'))) {
      drag.current = null;
      return;
    }
    const dx = event.clientX - state.x;
    const dy = event.clientY - state.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) state.moved = true;
    if (marqueeRef.current && canvas) {
      const rect = canvas.getBoundingClientRect();
      const box = {
        ...marqueeRef.current,
        x1: event.clientX - rect.left,
        y1: event.clientY - rect.top,
      };
      marqueeRef.current = box;
      setMarquee(box);
    }
    if (!state.moved) return;
    // Always move from the camera captured on pointerdown, with the total
    // pointer delta. Applying deltas to the already moved camera ran away.
    const base = state.camera;
    let next: FormCamera;
    if (state.button !== 1 && !state.pan) {
      // Left drag is reserved for selection and the transform handles.
      return;
    }
    if (state.pan) {
      const rect = canvas.getBoundingClientRect();
      const focal = rect.height / 2 / Math.tan((42 * Math.PI) / 180 / 2);
      const worldPerPixel = base.distance / focal;
      const yaw = base.yaw;
      const pitch = base.pitch;
      const right = { x: Math.cos(yaw), y: Math.sin(yaw) };
      const up = {
        x: -Math.sin(yaw) * Math.sin(pitch),
        y: Math.cos(yaw) * Math.sin(pitch),
        z: Math.cos(pitch),
      };
      next = {
        ...base,
        tx: base.tx - right.x * dx * worldPerPixel + up.x * dy * worldPerPixel,
        ty: base.ty - right.y * dx * worldPerPixel + up.y * dy * worldPerPixel,
        tz: base.tz + up.z * dy * worldPerPixel,
      };
    } else {
      next = {
        ...base,
        yaw: base.yaw - dx * 0.008,
        pitch: clamp(base.pitch + dy * 0.008, -CLAMP_PITCH, CLAMP_PITCH),
      };
    }
    applyCamera(next);
  };

  /** Resolve a viewport click to a sketch profile and/or a body. */
  const pickToolEntity = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const camera = cameraRef.current;
    const current = docRef.current;
    if (!canvas || !camera || !current) return null;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const sketchId = pickSketchObject(
      current.objects,
      camera,
      rect.width,
      rect.height,
      x,
      y,
    );
    const face = pickFace(trisRef.current, camera, rect.width, rect.height, x, y);
    const bodyId =
      face?.tri.objectId ??
      pickObject(trisRef.current, camera, rect.width, rect.height, x, y);
    return { current, sketchId, bodyId };
  };

  const handleToolClick = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const hit = pickToolEntity(event);
    if (!hit) return;
    const { current, sketchId, bodyId } = hit;
    const sketch = sketchId
      ? current.objects.find((object) => object.id === sketchId)
      : null;
    const closed =
      Boolean(sketch) && sketch?.closed !== false && (sketch?.profile?.length ?? 0) >= 3;

    if (formTool === 'extrude') {
      if (sketchId) {
        if (!closed) {
          toast(tr('Extrusion braucht ein geschlossenes Profil.'));
          return;
        }
        setExtrudeProfileId(sketchId);
        setSelectedId(sketchId);
        return;
      }
      if (bodyId && extrudeMode !== 'new') {
        setExtrudeTargetId(bodyId);
        setSelectedId(bodyId);
        return;
      }
      toast(
        tr('Klicke ein geschlossenes Profil im 3D-Fenster an.'),
      );
      return;
    }

    if (formTool === 'revolve') {
      if (sketchId) {
        setRevolveProfileId(sketchId);
        setSelectedId(sketchId);
      } else {
        toast(tr('Klicke eine Skizze oder Linie im 3D-Fenster an.'));
      }
      return;
    }

    if (formTool === 'loft') {
      if (!sketchId || !sketch) {
        toast(tr('Klicke zwei geschlossene Profile oder ein Profil und einen Punkt an.'));
        return;
      }
      const isPoint = (sketch.profile?.length ?? 0) === 1;
      if (!closed && !isPoint) {
        toast(tr('Loft braucht geschlossene Profile oder einen Punkt.'));
        return;
      }
      if (loftAId === sketchId) setLoftAId(null);
      else if (loftBId === sketchId) setLoftBId(null);
      else if (!loftAId) setLoftAId(sketchId);
      else setLoftBId(sketchId);
      setSelectedId(sketchId);
      return;
    }

    if (formTool === 'mirror' || formTool === 'patternRect' || formTool === 'patternCircle') {
      if (!bodyId) {
        toast(tr('Klicke ein Formteil im 3D-Fenster an.'));
        return;
      }
      setSelection((currentSelection) =>
        currentSelection.includes(bodyId)
          ? currentSelection.filter((id) => id !== bodyId)
          : [...currentSelection, bodyId],
      );
      setSelectedId(bodyId);
      return;
    }

    if (formTool === 'split') {
      if (!bodyId) {
        toast(tr('Klicke ein Formteil im 3D-Fenster an.'));
        return;
      }
      setSplitTargetId(bodyId);
      setSelection([bodyId]);
      setSelectedId(bodyId);
    }
  };

  const finishDrag = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === 'touch') {
      activeTouches.current = Math.max(0, activeTouches.current - 1);
    }
    if (sketchNodeDrag.current) {
      sketchNodeDrag.current = null;
      setSliceStale(true);
      drawRef.current();
      return;
    }
    if (gizmoDrag.current) {
      gizmoDrag.current = null;
      /* Moving, rotating or scaling changes the mesh: the old slices are stale. */
      setSliceStale(true);
      drawRef.current();
      return;
    }
    if (event.button === 1) mmbHeld.current = false;
    const state = drag.current;
    drag.current = null;
    if (!state) return;
    const camera = cameraRef.current;
    if (camera && state.moved) patch({ camera }, false);
    const box = marqueeRef.current;
    marqueeRef.current = null;
    setMarquee(null);
    if (box && state.moved && camera) {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const minX = Math.min(box.x0, box.x1);
      const maxX = Math.max(box.x0, box.x1);
      const minY = Math.min(box.y0, box.y1);
      const maxY = Math.max(box.y0, box.y1);
      if (maxX - minX > 4 && maxY - minY > 4) {
        const cam = cameraBasis(camera, rect.width, rect.height);
        const hits = (docRef.current?.objects ?? [])
          .filter((object) => {
            const center = projectPoint(objectBounds(object).center, cam);
            return (
              center &&
              center.x >= minX &&
              center.x <= maxX &&
              center.y >= minY &&
              center.y <= maxY
            );
          })
          .map((object) => object.id);
        setSelection((current) =>
          box.additive ? Array.from(new Set([...current, ...hits])) : hits,
        );
        return;
      }
    }
    if (!state.moved && event.button === 0) {
      const canvas = canvasRef.current;
      if (!canvas || !camera) return;
      const rect = canvas.getBoundingClientRect();
      if (formTool) {
        handleToolClick(event);
        return;
      }
      if (tool === 'face') {
        sketchOnFace(event.clientX, event.clientY);
        return;
      }
      if (tool === 'sketch') {
        const point = sketchPoint(camera, rect, event.clientX, event.clientY);
        if (point) handleSketchClick(point);
        return;
      }
      const active = docRef.current?.objects.find((object) => object.id === selectedId);
      if (active?.kind === 'box') {
        const edge = pickBoxEdge(
          active,
          camera,
          rect.width,
          rect.height,
          event.clientX - rect.left,
          event.clientY - rect.top,
        );
        if (edge !== null) {
          setEdgeSelection((current) =>
            current.includes(edge)
              ? current.filter((index) => index !== edge)
              : [...current, edge],
          );
          drawRef.current();
          return;
        }
      }
      const picked = pickObject(
        trisRef.current,
        camera,
        rect.width,
        rect.height,
        event.clientX - rect.left,
        event.clientY - rect.top,
      );
      if (picked && (event.ctrlKey || event.metaKey)) {
        toggleSelected(picked);
      } else if (picked) {
        if (picked === selectedId) setEdgeSelection([]);
        setSelectedId(picked);
      } else if (!event.ctrlKey && !event.metaKey) {
        setSelectedId(null);
        setEdgeSelection([]);
      }
    }
  };

  /* Native, non-passive listener: browsers ignore preventDefault on wheel when
     React's synthetic handler owns the event. */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const camera = cameraRef.current;
      if (!camera) return;
      applyCamera({
        ...camera,
        distance: clamp(camera.distance * Math.exp(event.deltaY * 0.0012), 30, 6000),
      });
      window.clearTimeout(previewTimer.current);
      previewTimer.current = window.setTimeout(() => {
        const latest = cameraRef.current;
        if (latest) patch({ camera: latest }, false);
      }, 350);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [loading]);

  /* Two-finger pinch changes the camera distance. */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    return attachPinchZoom(canvas, {
      onStart: () => {
        drag.current = null;
        gizmoDrag.current = null;
        sketchNodeDrag.current = null;
        marqueeRef.current = null;
        setMarquee(null);
      },
      onZoom: ({ scale, dx, dy }) => {
        const camera = cameraRef.current;
        if (!camera) return;
        let next = {
          ...camera,
          distance: clamp(camera.distance / scale, 30, 6000),
        };
        if (dx || dy) {
          const rect = canvas.getBoundingClientRect();
          const focal = rect.height / 2 / Math.tan((42 * Math.PI) / 180 / 2);
          const worldPerPixel = next.distance / focal;
          const right = { x: Math.cos(next.yaw), y: Math.sin(next.yaw) };
          const up = {
            x: -Math.sin(next.yaw) * Math.sin(next.pitch),
            y: Math.cos(next.yaw) * Math.sin(next.pitch),
            z: Math.cos(next.pitch),
          };
          next = {
            ...next,
            tx: next.tx - right.x * dx * worldPerPixel + up.x * dy * worldPerPixel,
            ty: next.ty - right.y * dx * worldPerPixel + up.y * dy * worldPerPixel,
            tz: next.tz + up.z * dy * worldPerPixel,
          };
        }
        applyCamera(next);
      },
      onEnd: () => {
        const camera = cameraRef.current;
        if (camera) patch({ camera }, false);
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  /* ------------------------------------------------------------ slicing */

  const runSlice = useCallback(() => {
    const current = docRef.current;
    if (!current) return;
    setSlicing(true);
    window.setTimeout(() => {
      const result = sliceModel(solidTrisRef.current, current.slice);
      setLayers(result);
      setLayerIndex(Math.max(0, result.length - 1));
      setSlicing(false);
      setSliceStale(false);
      setSlicerOpen(true);
      if (!result.length) toast(tr('Keine Schichten – das Modell ist leer.'));
    }, 20);
  }, []);

  /* The floating action bar snaps to the closest edge after a drag. */
  const barScale = () =>
    Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui')) || 1;

  const overlayGripDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setOverlayDrag({ x: event.clientX, y: event.clientY });
  };

  const overlayGripMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!overlayDrag) return;
    setOverlayDrag({ x: event.clientX, y: event.clientY });
  };

  const overlayGripUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!overlayDrag) return;
    setOverlayDrag(null);
    const area = viewRef.current?.getBoundingClientRect();
    if (!area) return;
    const gaps = {
      top: Math.max(0, event.clientY - area.top),
      bottom: Math.max(0, area.bottom - event.clientY),
      left: Math.max(0, event.clientX - area.left),
      right: Math.max(0, area.right - event.clientX),
    };
    const side = (Object.keys(gaps) as ('top' | 'bottom' | 'left' | 'right')[]).reduce(
      (best, key) => (gaps[key] < gaps[best] ? key : best),
    );
    setOverlayDock(side);
    void setPref('formActionDock', side);
  };

  const overlayStyle = overlayDrag
    ? { left: overlayDrag.x / barScale(), top: overlayDrag.y / barScale() }
    : undefined;

  const exportStl = () => {
    if (!solidTrisRef.current.length) return;
    download(`${slugify(title || 'modell')}.stl`, meshToStl(solidTrisRef.current, title));
    toast(tr('STL exportiert.'));
  };

  const export3mf = () => {
    if (!solidTrisRef.current.length) return;
    const names = Object.fromEntries(
      (docRef.current?.objects ?? []).map((object) => [object.id, object.name]),
    );
    download(
      `${slugify(title || 'modell')}.3mf`,
      meshTo3mf(solidTrisRef.current, title, names, docRef.current?.slice),
    );
    toast(tr('3MF exportiert.'));
  };

  const exportGcode = () => {
    const current = docRef.current;
    if (!current) return;
    const result =
      !layers || sliceStale ? sliceModel(solidTrisRef.current, current.slice) : layers;
    if (!result.length) return;
    download(`${slugify(title || 'modell')}.gcode`, sliceGcode(result, current.slice, title));
    toast(tr('G-code exportiert.'));
  };

  const saveAsFile = async () => {
    const current = docRef.current;
    if (!current) return;
    const created = await createFormFile(title.trim() || DEFAULT_FORM_NAME);
    const next = { ...created, data: current };
    await putFile(next);
    ready.current = created.id;
    setFile(next);
    setSaved(true);
    navigate(`/form/${created.id}`, { replace: true });
  };

  const openTerminal = async () => {
    const current = docRef.current;
    if (!file || !current) return;
    await putFile({
      ...file,
      name: title.trim() || DEFAULT_FORM_NAME,
      data: current,
      meta: { ...file.meta, excerpt: formExcerpt(current) },
    });
    openTerminalForFile(navigate, file.id);
  };

  /* ------------------------------------------------------------ shortcuts */

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === 'y') {
        event.preventDefault();
        redo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === 'd') {
        event.preventDefault();
        duplicateSelected();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === 'c') {
        event.preventDefault();
        copySelected();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === 'x') {
        event.preventDefault();
        cutSelected();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === 'v') {
        event.preventDefault();
        pasteClipboard();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === 's') {
        event.preventDefault();
        void saveAsFile();
        return;
      }
      if (event.key === 'Enter' && tool === 'sketch') {
        event.preventDefault();
        /* Enter finishes the current drawing; the sketch stays open. */
        if (sketchShape === 'circle' && circleDraft && sketchCursor) {
          handleSketchClick(sketchCursor);
          setSketchCursor(null);
          return;
        }
        finishDrawing();
        return;
      }
      if (!event.ctrlKey && !event.metaKey && key === 'v') {
        setTool('select');
        return;
      }
      if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        if (key === 'g') setGizmo('move');
        if (key === 'r') setGizmo('rotate');
        if (event.key === 'Escape') {
          setCircleDraft(null);
          setSplineDraft([]);
          setSelectedId(null);
          setTool('select');
        }
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selectedId) {
          event.preventDefault();
          removeSelected();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /* WASD/QE glide the camera target through the scene. */
  useEffect(() => {
    let frame = 0;
    let last = 0;
    let saveTimer: number | undefined;
    const tick = (time: number) => {
      frame = requestAnimationFrame(tick);
      const camera = cameraRef.current;
      const dt = last ? Math.min(0.06, (time - last) / 1000) : 0;
      last = time;
      const active = keys.current;
      if (!camera || !active.size || dt <= 0) return;
      /* Holding the middle mouse button turns A/D into an orbit. W/S keep
         moving the camera and make the middle button step aside. */
      const orbit = mmbHeld.current && !active.has('w') && !active.has('s');
      if (orbit && (active.has('a') || active.has('d'))) {
        const turn = (active.has('d') ? 1 : 0) - (active.has('a') ? 1 : 0);
        cameraRef.current = { ...camera, yaw: camera.yaw + turn * 1.8 * dt };
        drawRef.current();
        window.clearTimeout(saveTimer);
        saveTimer = window.setTimeout(() => {
          const latest = cameraRef.current;
          if (latest) patch({ camera: latest }, false);
        }, 400);
        return;
      }
      let fx = 0;
      let fy = 0;
      let fz = 0;
      if (active.has('w')) {
        fx -= Math.sin(camera.yaw);
        fy += Math.cos(camera.yaw);
      }
      if (active.has('s')) {
        fx += Math.sin(camera.yaw);
        fy -= Math.cos(camera.yaw);
      }
      if (active.has('d')) {
        fx += Math.cos(camera.yaw);
        fy += Math.sin(camera.yaw);
      }
      if (active.has('a')) {
        fx -= Math.cos(camera.yaw);
        fy -= Math.sin(camera.yaw);
      }
      if (active.has('q')) fz += 1;
      if (active.has('e')) fz -= 1;
      const flat = Math.hypot(fx, fy);
      const step = camera.distance * 0.9 * dt;
      if (flat < 1e-3 && !fz) return;
      const next: FormCamera = {
        ...camera,
        tx: camera.tx + (flat ? (fx / flat) * step : 0),
        ty: camera.ty + (flat ? (fy / flat) * step : 0),
        tz: camera.tz + fz * step,
      };
      cameraRef.current = next;
      drawRef.current();
      window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => {
        const latest = cameraRef.current;
        if (latest) patch({ camera: latest }, false);
      }, 400);
    };
    frame = requestAnimationFrame(tick);
    const down = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (!['w', 'a', 's', 'd', 'q', 'e'].includes(key)) return;
      keys.current.add(key);
    };
    const up = (event: KeyboardEvent) => keys.current.delete(event.key.toLowerCase());
    const blur = () => {
      keys.current.clear();
      mmbHeld.current = false;
    };
    /* The button can be released outside the viewport. */
    const pointerUp = (event: PointerEvent) => {
      if (event.button === 1) mmbHeld.current = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    window.addEventListener('pointerup', pointerUp);
    window.addEventListener('pointercancel', pointerUp);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(saveTimer);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      window.removeEventListener('pointerup', pointerUp);
      window.removeEventListener('pointercancel', pointerUp);
    };
  }, []);

  if (loading) {
    return (
      <div className="form-page">
        <div className="form-loading mono">{tr('Modell wird geladen …')}</div>
      </div>
    );
  }
  if (!doc) {
    return (
      <div className="form-page">
        <div className="form-loading mono">
          {notFound ? tr('Modell nicht gefunden') : tr('Modell wird geladen …')}
        </div>
      </div>
    );
  }

  const zoomPercent = Math.max(1, Math.round((175 / doc.camera.distance) * 100));
  const formViewControls = (
    <>
      <button
        className="form-view-btn"
        onClick={() => {
          const camera = cameraRef.current;
          if (!camera) return;
          applyCamera({ ...camera, distance: clamp(camera.distance * 1.2, 30, 6000) }, true);
        }}
        title={tr('Herauszoomen')}
      >
        <Minus size={13} />
      </button>
      <span className="form-zoom-level mono">{zoomPercent}%</span>
      <button
        className="form-view-btn"
        onClick={() => {
          const camera = cameraRef.current;
          if (!camera) return;
          applyCamera({ ...camera, distance: clamp(camera.distance / 1.2, 30, 6000) }, true);
        }}
        title={tr('Hineinzoomen')}
      >
        <Plus size={13} />
      </button>
      <span className="form-zoom-sep" />
      <button className="form-view-btn" onClick={() => frame(selected)} title={tr('Einpassen (Doppelklick)')}>
        <Maximize2 size={13} />
      </button>
      <span className="form-zoom-sep" />
      <button
        className={`form-view-btn ${doc.camera.ortho ? 'on' : ''}`}
        onClick={() => {
          const camera = cameraRef.current;
          if (!camera) return;
          applyCamera({ ...camera, ortho: !camera.ortho }, true);
        }}
        title={tr('Orthografisch')}
        aria-label={tr('Orthografisch')}
        aria-pressed={doc.camera.ortho}
      >
        <Square size={12} />
      </button>
      <span className="form-zoom-sep" />
      <button
        className={`form-view-btn ${doc.grid ? 'on' : ''}`}
        onClick={() => patch({ grid: !doc.grid }, false)}
        title={tr('Raster anzeigen')}
        aria-label={tr('Raster anzeigen')}
        aria-pressed={doc.grid}
      >
        <Grid3x3 size={13} />
      </button>
      <button
        className={`form-view-btn ${doc.wireframe ? 'on' : ''}`}
        onClick={() => patch({ wireframe: !doc.wireframe }, false)}
        title={tr('Drahtgitter')}
        aria-label={tr('Drahtgitter')}
        aria-pressed={doc.wireframe}
      >
        <Layers size={13} />
      </button>
    </>
  );

  const sketchItems: ContextMenuItem[] = sketchMenu
    ? [
        {
          id: 'edit-sketch',
          label: tr('Skizze bearbeiten'),
          icon: <Move size={12} />,
          onSelect: () => enterSketch(sketchMenu.id),
        },
        {
          id: 'hide-sketch',
          label:
            (doc?.sketchGroups ?? []).find((group) => group.id === sketchMenu.id)?.hidden
              ? tr('Skizze einblenden')
              : tr('Skizze ausblenden'),
          icon:
            (doc?.sketchGroups ?? []).find((group) => group.id === sketchMenu.id)?.hidden ? (
              <Eye size={12} />
            ) : (
              <EyeOff size={12} />
            ),
          onSelect: () => toggleSketch(sketchMenu.id),
        },
      ]
    : [];

  const contextItems: ContextMenuItem[] = selected
    ? selected.kind === 'sketch'
      ? [
          {
            id: 'copy',
            label: tr('Kopieren'),
            icon: <Copy size={12} />,
            onSelect: copySelected,
          },
          {
            id: 'duplicate',
            label: tr('Duplizieren'),
            icon: <Copy size={12} />,
            onSelect: duplicateSelected,
          },
          {
            id: 'frame',
            label: tr('Einpassen'),
            icon: <Maximize2 size={12} />,
            onSelect: () => frame(selected),
          },
          {
            id: 'extrude',
            label: tr('Extrudieren …'),
            icon: <Layers size={12} />,
            disabled: selected.closed === false,
            onSelect: () => openFormTool('extrude'),
          },
          {
            id: 'revolve',
            label: tr('Rotieren …'),
            icon: <Rotate3D size={12} />,
            onSelect: () => openFormTool('revolve'),
          },
          {
            id: 'loft',
            label: tr('Loft …'),
            icon: <Combine size={12} />,
            disabled: !canLoft,
            onSelect: () => openFormTool('loft'),
          },
          {
            id: 'mirror',
            label: tr('Spiegeln …'),
            icon: <FlipHorizontal2 size={12} />,
            onSelect: () => openFormTool('mirror'),
          },
          {
            id: 'delete',
            label: tr('Löschen'),
            icon: <Trash2 size={12} />,
            danger: true,
            onSelect: removeSelected,
          },
        ]
      : [
          {
            id: 'copy',
            label: tr('Kopieren'),
            icon: <Copy size={12} />,
            onSelect: copySelected,
          },
          {
            id: 'cut',
            label: tr('Ausschneiden'),
            icon: <Scissors size={12} />,
            onSelect: cutSelected,
          },
          {
            id: 'paste',
            label: tr('Einfügen (Zwischenablage)'),
            icon: <ClipboardPaste size={12} />,
            onSelect: pasteClipboard,
            disabled: !clipboard.current,
          },
          {
            id: 'duplicate',
            label: tr('Duplizieren'),
            icon: <Copy size={12} />,
            onSelect: duplicateSelected,
          },
          {
            id: 'frame',
            label: tr('Einpassen'),
            icon: <Maximize2 size={12} />,
            onSelect: () => frame(selected),
          },
          {
            id: 'split',
            label: tr('Teilen …'),
            icon: <Split size={12} />,
            onSelect: () => openFormTool('split'),
          },
          {
            id: 'mirror',
            label: tr('Spiegeln …'),
            icon: <FlipHorizontal2 size={12} />,
            onSelect: () => openFormTool('mirror'),
          },
          {
            id: 'round',
            label: `${tr('Abrunden')} · ${bevelRadius} mm`,
            onSelect: () => applyBevel('round'),
            disabled: selected.kind !== 'box' && selected.kind !== 'extrude',
          },
          {
            id: 'bevel',
            label: `${tr('Fase')} · ${bevelRadius} mm`,
            onSelect: () => applyBevel('bevel'),
            disabled: selected.kind !== 'box' && selected.kind !== 'extrude',
          },
          ...bodyObjects
            .filter((object) => object.id !== selected.id)
            .map((object) => ({
              id: `combine-${object.id}`,
              label: `${tr('Kombinieren mit')} ${object.name}`,
              icon: <Combine size={12} />,
              onSelect: () => combineWith(object.id),
            })),
          {
            id: 'delete',
            label: tr('Löschen'),
            icon: <Trash2 size={12} />,
            danger: true,
            onSelect: removeSelected,
          },
        ]
    : [
        {
          id: 'paste',
          label: tr('Einfügen (Zwischenablage)'),
          icon: <ClipboardPaste size={12} />,
          onSelect: pasteClipboard,
          disabled: !clipboard.current,
        },
        {
          id: 'frame-all',
          label: tr('Alles einpassen'),
          icon: <Maximize2 size={12} />,
          onSelect: () => frame(null),
        },
        {
          id: 'new-sketch',
          label: tr('Neue Skizze'),
          icon: <PenTool size={12} />,
          onSelect: () => {
            setActiveSketchId(null);
            setTool('sketch');
          },
        },
        {
          id: 'finish-sketch',
          label: tr('Skizze fertigstellen'),
          icon: <Check size={12} />,
          disabled: !canFinishSketch,
          onSelect: finishSketch,
        },
        {
          id: 'loft',
          label: tr('Loft …'),
          icon: <Combine size={12} />,
          disabled: !canLoft,
          onSelect: () => openFormTool('loft'),
        },
      ];

  const slice = doc.slice;

  /** Sketches in the scene, each with its own points, lines and shapes. */
  const sketchEntities = (doc?.objects ?? []).filter((object) => object.kind === 'sketch');
  const sketchGroups = (() => {
    const groups = [...(doc?.sketchGroups ?? [])];
    const known = new Set(groups.map((group) => group.id));
    const loose = sketchEntities.some(
      (object) => !object.sketchId || !known.has(object.sketchId),
    );
    if (loose) groups.push({ id: '', name: tr('Skizze') });
    return groups;
  })();
  const entitiesOf = (id: string) =>
    sketchEntities.filter((object) => (object.sketchId ?? '') === id);
  const hiddenSketches = new Set(
    (doc?.sketchGroups ?? []).filter((group) => group.hidden).map((group) => group.id),
  );

  /** One row of a scene list. */
  const sceneRow = (object: FormObject) => {
    const Icon = KIND_ICON[object.kind];
    return (
      <div
        key={object.id}
        role="button"
        tabIndex={0}
        className={`form-object ${
          object.kind === 'sketch' && hiddenSketches.has(object.sketchId ?? '') ? 'is-hidden' : ''
        } ${selection.includes(object.id) ? 'active' : ''}`}
        onClick={(event) => {
          if (event.ctrlKey || event.metaKey) toggleSelected(object.id);
          else setSelectedId(object.id);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          setSelectedId(object.id);
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!selection.includes(object.id)) setSelectedId(object.id);
          setContextMenu({ x: event.clientX, y: event.clientY });
        }}
      >
        <Icon size={13} style={{ color: object.color }} />
        <span>{object.name}</span>
        <label
          className="form-object-color"
          style={{ background: object.color }}
          title={tr('Farbe ändern')}
          onClick={(event) => event.stopPropagation()}
        >
          <input
            type="color"
            value={object.color}
            aria-label={tr('Farbe ändern')}
            onChange={(event) => updateObject(object.id, { color: event.target.value }, false)}
          />
        </label>
        {object.op && object.op !== 'new' && (
          <i className="form-op mono">
            {tr(object.op === 'join' ? 'Vereinigen' : 'Subtrahieren')}
          </i>
        )}
        <em className="mono">
          {object.kind === 'sketch'
            ? (object.profile?.length ?? 0) === 1
              ? tr('Punkt')
              : `${object.profile?.length ?? 0} ${tr('Punkte')} · ${
                  object.closed ? tr('geschlossen') : tr('offen')
                }`
            : `${Math.round(object.w)}×${Math.round(object.d)}×${Math.round(object.h)}`}
        </em>
      </div>
    );
  };

  return (
    <div className="form-page">
      <header className="form-top">
        <button
          className="form-top-btn"
          onClick={() => navigate('/?app=form')}
          title={tr('Zurück zu den Dateien')}
        >
          <ArrowLeft size={14} />
        </button>
        <button
          type="button"
          className="form-title title-btn"
          title={tr('Umbenennen')}
          onClick={() => setRenaming(true)}
        >
          {title || DEFAULT_FORM_NAME}
        </button>
        <span className={`form-save mono ${saved ? '' : 'busy'}`}>
          {file ? (saved ? tr('Gespeichert') : tr('Speichert …')) : tr('Nicht gespeichert')}
        </span>
        {!file && (
          <button
            className="form-top-btn form-save-btn"
            onClick={() => void saveAsFile()}
            title={tr('Als Modell speichern')}
          >
            <Save size={13} /> {tr('Speichern')}
          </button>
        )}
        <span className="spacer" />
        <div className="form-tools bar-desktop">
          <button
            className={`form-top-btn ${slicerOpen ? 'on' : ''}`}
            onClick={() => setSlicerOpen((open) => !open)}
            title={tr('Slicer öffnen')}
            aria-pressed={slicerOpen}
          >
            <Printer3dIcon />
          </button>
          <div className="form-add-wrap">
            <button
              className={`form-top-btn ${planesOpen ? 'on' : ''}`}
              onClick={() => setPlanesOpen((open) => !open)}
              title={tr('Konstruktionsebenen')}
              aria-pressed={planesOpen}
            >
              <Boxes size={14} />
            </button>
            {planesOpen && (
              <div className="popover form-add-menu form-planes-menu">
                {SKETCH_PLANES.map((item) => {
                  const active = plane === item.plane;
                  return (
                    <button
                      key={item.plane}
                      className="menu-item"
                      onClick={() => {
                        setSketchPlane(item.plane);
                        setPlanesOpen(false);
                      }}
                      aria-pressed={active}
                    >
                      <span
                        className="form-plane-dot"
                        style={{ background: item.color, opacity: active ? 1 : 0.35 }}
                      />
                      {tr(item.label)}
                      <em>{active ? tr('aktiv') : tr('wählen')}</em>
                    </button>
                  );
                })}
                <button
                  className="menu-item"
                  onClick={() => {
                    setTool('face');
                    setSketchCursor(null);
                    setPlanesOpen(false);
                  }}
                  aria-pressed={tool === 'face'}
                >
                  <span
                    className="form-plane-dot"
                    style={{ background: '#B9A5FF', opacity: tool === 'face' ? 1 : 0.35 }}
                  />
                  {tr('Face')}
                  <em>{tool === 'face' ? tr('aktiv') : tr('wählen')}</em>
                </button>
              </div>
            )}
          </div>
          <button className="form-top-btn" onClick={exportStl} title={tr('Als STL exportieren')}>
            <Download size={14} />
          </button>
          <button className="form-top-btn" onClick={() => void openTerminal()} disabled={!file} title={tr('Chat mit diesem Modell als Kontext')}>
            <TerminalIcon size={14} />
          </button>
          <button
            className={`form-top-btn ${panelOpen ? 'on' : ''}`}
            onClick={() => setPanelOpen((open) => !open)}
            aria-pressed={panelOpen}
            title={tr('Seitenleiste ein- und ausblenden')}
          >
            <PanelRight size={14} />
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
              id: 'slicer',
              label: tr('Slicer öffnen'),
              icon: <Printer3dIcon />,
              hint: slicerOpen ? tr('aktiv') : undefined,
              onSelect: () => setSlicerOpen((open) => !open),
            },
            ...SKETCH_PLANES.map((item) => ({
              id: `plane-${item.plane}`,
              label: tr(item.label),
              hint: plane === item.plane ? tr('aktiv') : undefined,
              onSelect: () => {
                setSketchPlane(item.plane);
                setPlanesOpen(false);
              },
            })),
            {
              id: 'face',
              label: tr('Face'),
              hint: tool === 'face' ? tr('aktiv') : undefined,
              onSelect: () => {
                setTool('face');
                setSketchCursor(null);
                setPlanesOpen(false);
              },
            },
            {
              id: 'stl',
              label: tr('Als STL exportieren'),
              icon: <Download size={12} />,
              onSelect: exportStl,
            },
            {
              id: 'chat',
              label: tr('Chat mit diesem Modell als Kontext'),
              icon: <TerminalIcon size={12} />,
              disabled: !file,
              onSelect: () => void openTerminal(),
            },
            {
              id: 'sidebar',
              label: tr('Seitenleiste ein- und ausblenden'),
              icon: <PanelRight size={12} />,
              hint: panelOpen ? tr('aktiv') : undefined,
              onSelect: () => setPanelOpen((open) => !open),
            },
          ]}
        />
      </header>

      <div className="form-body">
        <div className="form-view" ref={viewRef}>
          <canvas
            ref={canvasRef}
            className={`form-canvas ${tool === 'sketch' ? 'sketch' : ''}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={finishDrag}
            onPointerCancel={() => {
              drag.current = null;
              marqueeRef.current = null;
              setMarquee(null);
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              const target = canvasRef.current;
              const camera = cameraRef.current;
              if (!camera) return;
              if (target) {
                const rect = target.getBoundingClientRect();
                const picked = pickObject(
                  trisRef.current,
                  camera,
                  rect.width,
                  rect.height,
                  event.clientX - rect.left,
                  event.clientY - rect.top,
                );
                if (picked) {
                  setSelection((current) =>
                    current.includes(picked)
                      ? [...current.filter((id) => id !== picked), picked]
                      : [picked],
                  );
                              }
              }
              setContextMenu({ x: event.clientX, y: event.clientY });
            }}
            onDoubleClick={() => frame(selected)}
          />
          {marquee && (
            <div
              className="form-marquee"
              style={{
                left: Math.min(marquee.x0, marquee.x1),
                top: Math.min(marquee.y0, marquee.y1),
                width: Math.abs(marquee.x1 - marquee.x0),
                height: Math.abs(marquee.y1 - marquee.y0),
              }}
            />
          )}
          <div className="form-hint-wrap">
            <button
              className={`form-hint-toggle ${hintOpen ? 'on' : ''}`}
              onClick={() => setHintOpen((open) => !open)}
              title={tr('Hinweise')}
              aria-label={tr('Hinweise')}
              aria-expanded={hintOpen}
            >
              <Info size={12} />
            </button>
            {hintOpen && (
              <span className="form-hint mono" role="status">
                {tool === 'face'
                  ? tr('Klicke auf eine Fläche, um dort eine Skizze zu beginnen')
                  : tool === 'sketch'
                    ? tr('Skizze: Klick setzt Punkte · Enter/Fertig stellt fertig · WASD: bewegen · Mittel: drehen')
                    : tr('Linksklick: wählen · Ziehen: Rahmenauswahl · Strg+Klick: mehrere · Mittel: drehen · Rechts/Shift: verschieben · Rad: zoomen')}
                <button
                  className="form-hint-close"
                  onClick={() => setHintOpen(false)}
                  aria-label={tr('Schließen')}
                >
                  <X size={10} />
                </button>
              </span>
            )}
          </div>
          {formTool && (
            <div className="form-tool-card" role="dialog" aria-label={tr('Werkzeug')}>
              <header className="form-tool-head">
                <strong>
                  {formTool === 'extrude'
                    ? tr('Extrudieren')
                    : formTool === 'revolve'
                      ? tr('Rotieren (Revolve)')
                      : formTool === 'loft'
                        ? tr('Loft')
                        : formTool === 'split'
                          ? tr('Teilen')
                          : formTool === 'patternRect'
                            ? tr('Rechteckmuster')
                            : formTool === 'patternCircle'
                              ? tr('Kreismuster')
                              : tr('Spiegeln')}
                </strong>
                <button
                  className="form-tool-close"
                  onClick={() => setFormTool(null)}
                  title={tr('Schließen')}
                >
                  <X size={13} />
                </button>
              </header>

              {formTool === 'extrude' && (
                <>
                  <div className="form-field wide">
                    <span>{tr('Profil')}</span>
                    <span className="form-picked">
                      {extrudeProfileSource?.name ?? tr('Im 3D-Fenster anklicken')}
                    </span>
                  </div>
                  <div className="form-extrude-row">
                    <NumberField
                      label={tr('Höhe')}
                      value={extrudeHeight}
                      min={0.5}
                      onChange={(value) => setExtrudeHeight(Math.max(0.5, value))}
                    />
                    <label className="form-check mono">
                      <input
                        type="checkbox"
                        checked={symmetricExtrude}
                        onChange={(event) => setSymmetricExtrude(event.target.checked)}
                      />
                      {tr('symmetrisch')}
                    </label>
                  </div>
                  <div className="form-chips">
                    {OPERATIONS.map((item) => (
                      <button
                        key={item.op}
                        className={`form-chip ${extrudeMode === item.op ? 'on' : ''}`}
                        disabled={item.op !== 'new' && !bodyObjects.length}
                        onClick={() => setExtrudeMode(item.op)}
                        aria-pressed={extrudeMode === item.op}
                      >
                        {tr(item.label)}
                      </button>
                    ))}
                  </div>
                  {extrudeMode !== 'new' && (
                    <div className="form-field wide">
                      <span>{tr('Ziel')}</span>
                      <span className="form-picked">
                        {extrudeTarget?.name ?? tr('Formteil im 3D-Fenster anklicken')}
                      </span>
                    </div>
                  )}
                  <p className="form-empty mono">
                    {tr('Klicke ein geschlossenes Profil im 3D-Fenster an.')}
                  </p>
                  <button
                    className="form-slice-btn"
                    onClick={extrudeProfile}
                    disabled={
                      !extrudeProfileSource ||
                      extrudeProfileSource.closed === false ||
                      (extrudeMode !== 'new' && !extrudeTarget)
                    }
                  >
                    <Layers size={14} /> {tr('Extrudieren')}
                  </button>
                </>
              )}

              {formTool === 'revolve' && (
                <>
                  <div className="form-field wide">
                    <span>{tr('Skizze / Linien')}</span>
                    <span className="form-picked">
                      {revolveProfileSource?.name ?? tr('Im 3D-Fenster anklicken')}
                    </span>
                  </div>
                  <div className="form-chips">
                    {(['x', 'y', 'z'] as const).map((axis) => (
                      <button
                        key={axis}
                        className={`form-chip ${revolveAxis === axis ? 'on' : ''}`}
                        onClick={() => setRevolveAxis(axis)}
                        aria-pressed={revolveAxis === axis}
                        title={tr('Weltachse der Rotation')}
                      >
                        {tr('Achse')} {axis.toUpperCase()}
                      </button>
                    ))}
                    <span className="form-inline-field">
                      <NumberField
                        label={tr('Winkel')}
                        value={revolveAngle}
                        suffix="°"
                        step={15}
                        min={-360}
                        max={360}
                        onChange={(value) => setRevolveAngle(clamp(value, -360, 360))}
                      />
                    </span>
                  </div>
                  <p className="form-empty mono">
                    {tr('Offene Linien erzeugen eine Rotationsfläche, geschlossene einen Körper.')}
                  </p>
                  <button
                    className="form-slice-btn"
                    onClick={revolveProfile}
                    disabled={!revolveProfileSource}
                  >
                    <Rotate3D size={14} /> {tr('Rotieren (Revolve)')}
                  </button>
                </>
              )}

              {formTool === 'loft' && (
                <>
                  {([
                    ['A', loftAId, setLoftAId],
                    ['B', loftBId, setLoftBId],
                  ] as const).map(([label, id, clear]) => (
                    <div className="form-field wide" key={label}>
                      <span>{tr('Profil')} {label}</span>
                      <span className="form-picked">
                        {loftSketchObjects.find((object) => object.id === id)?.name ??
                          tr('Im 3D-Fenster anklicken')}
                      </span>
                      {id && (
                        <button
                          className="form-mini"
                          onClick={() => clear(null)}
                          title={tr('Auswahl entfernen')}
                        >
                          <X size={10} />
                        </button>
                      )}
                    </div>
                  ))}
                  <p className="form-empty mono">
                    {tr(
                      'Klicke zwei geschlossene Profile an, oder ein Profil und einen Punkt (Punkt = Spitze, z. B. für einen Kegel).',
                    )}
                  </p>
                  <button
                    className="form-slice-btn"
                    onClick={loftProfiles}
                    disabled={!loftAId || !loftBId || loftAId === loftBId}
                  >
                    <Combine size={14} /> {tr('Loft erzeugen')}
                  </button>
                </>
              )}

              {formTool === 'mirror' && (
                <>
                  <p className="form-empty mono">
                    {selection.length === 1
                      ? `${tr('Objekt')}: ${selected?.name ?? ''}`
                      : `${selection.length} ${tr('Objekte gewählt')}`}
                  </p>
                  <p className="form-empty mono">
                    {tr('Klicke Formteile im 3D-Fenster an, um sie zu wählen oder abzuwählen.')}
                  </p>
                  <div className="form-chips">
                    {SKETCH_PLANES.map((item) => (
                      <button
                        key={item.plane}
                        className={`form-chip ${mirrorPlane === item.plane ? 'on' : ''}`}
                        onClick={() => setMirrorPlane(item.plane)}
                        aria-pressed={mirrorPlane === item.plane}
                      >
                        {item.plane.toUpperCase()}
                      </button>
                    ))}
                  </div>
                  <NumberField
                    label={tr('Ebenenabstand')}
                    value={mirrorOffset}
                    step={5}
                    onChange={setMirrorOffset}
                  />
                  <label className="form-check mono">
                    <input
                      type="checkbox"
                      checked={mirrorKeep}
                      onChange={(event) => setMirrorKeep(event.target.checked)}
                    />
                    {tr('Original behalten')}
                  </label>
                  <button
                    className="form-slice-btn"
                    onClick={mirrorSelection}
                    disabled={!selection.length}
                  >
                    <FlipHorizontal2 size={14} /> {tr('Spiegeln')}
                  </button>
                </>
              )}

              {formTool === 'patternRect' && (
                <>
                  <p className="form-empty mono">
                    {selection.length === 1
                      ? `${tr('Objekt')}: ${selected?.name ?? ''}`
                      : `${selection.length} ${tr('Objekte gewählt')}`}
                  </p>
                  <div className="form-chips">
                    {(['x', 'y', 'z'] as PatternAxis[]).map((item) => (
                      <button
                        key={item}
                        className={`form-chip ${patternAxis === item ? 'on' : ''}`}
                        onClick={() => setPatternAxis(item)}
                        aria-pressed={patternAxis === item}
                      >
                        {item.toUpperCase()}
                      </button>
                    ))}
                  </div>
                  <NumberField
                    label={tr('Anzahl')}
                    value={patternCount}
                    min={2}
                    step={1}
                    onChange={(value) => setPatternCount(Math.max(2, Math.round(value)))}
                  />
                  <NumberField
                    label={tr('Abstand')}
                    value={patternSpacing}
                    step={5}
                    onChange={setPatternSpacing}
                  />
                  <p className="form-empty mono">
                    {tr('Kopien liegen gleichmäßig entlang der Achse. Das Original bleibt erhalten.')}
                  </p>
                  <button
                    className="form-slice-btn"
                    onClick={() => applyPattern('patternRect')}
                    disabled={!selection.length}
                  >
                    <Grid3x3 size={14} /> {tr('Rechteckmuster')}
                  </button>
                </>
              )}

              {formTool === 'patternCircle' && (
                <>
                  <p className="form-empty mono">
                    {selection.length === 1
                      ? `${tr('Objekt')}: ${selected?.name ?? ''}`
                      : `${selection.length} ${tr('Objekte gewählt')}`}
                  </p>
                  <div className="form-chips">
                    {(['x', 'y', 'z'] as PatternAxis[]).map((item) => (
                      <button
                        key={item}
                        className={`form-chip ${patternAxis === item ? 'on' : ''}`}
                        onClick={() => setPatternAxis(item)}
                        aria-pressed={patternAxis === item}
                      >
                        {item.toUpperCase()}
                      </button>
                    ))}
                  </div>
                  <NumberField
                    label={tr('Anzahl')}
                    value={patternCount}
                    min={2}
                    step={1}
                    onChange={(value) => setPatternCount(Math.max(2, Math.round(value)))}
                  />
                  <NumberField
                    label={tr('Winkel')}
                    value={patternAngle}
                    step={15}
                    suffix="°"
                    onChange={setPatternAngle}
                  />
                  <p className="form-empty mono">
                    {tr('Die Achse läuft durch den Ursprung. 360° verteilt die Kopien im Kreis.')}
                  </p>
                  <button
                    className="form-slice-btn"
                    onClick={() => applyPattern('patternCircle')}
                    disabled={!selection.length}
                  >
                    <Rotate3D size={14} /> {tr('Kreismuster')}
                  </button>
                </>
              )}

              {formTool === 'split' && (
                <>
                  <div className="form-field wide">
                    <span>{tr('Formteil')}</span>
                    <span className="form-picked">
                      {splitTarget?.name ?? tr('Im 3D-Fenster anklicken')}
                    </span>
                  </div>
                  <div className="form-chips">
                    {SKETCH_PLANES.map((item) => (
                      <button
                        key={item.plane}
                        className={`form-chip ${plane === item.plane ? 'on' : ''}`}
                        onClick={() => setSketchPlane(item.plane)}
                        aria-pressed={plane === item.plane}
                      >
                        {item.plane.toUpperCase()}
                      </button>
                    ))}
                  </div>
                  <NumberField
                    label={tr('Ebenenabstand')}
                    value={planeOffset}
                    step={5}
                    onChange={setSketchOffset}
                  />
                  <p className="form-empty mono">
                    {tr('Klicke ein Formteil im 3D-Fenster an und wähle die Schnittebene.')}
                  </p>
                  <button
                    className="form-slice-btn"
                    onClick={splitSelected}
                    disabled={!splitTarget}
                  >
                    <Split size={14} /> {tr('Teilen')}
                  </button>
                </>
              )}
            </div>
          )}
          <div
            className={`form-overlay-bar dock-${overlayDock}${overlayDrag ? ' is-dragging' : ''}${mobileMode && optionsOpen ? ' mobile-overlay-open' : ''}`}
            style={overlayStyle}
            {...overlayBarDrag}
          >
            {mobileMode && optionsOpen && (
              <button
                className="rail-back"
                data-no-drag-scroll
                title={tr('Zur Werkzeugleiste')}
                aria-label={tr('Zur Werkzeugleiste')}
                onClick={() => setOptionsOpen(false)}
              >
                <SlidersHorizontal size={15} />
              </button>
            )}
            {mobileMode && optionsOpen && (
              <div className="flyout-open">
                <div className="form-view-inline">{formViewControls}</div>
              </div>
            )}
            <button
              className="form-overlay-grip"
              data-no-drag-scroll
              title={tr('Leiste verschieben')}
              aria-label={tr('Leiste verschieben')}
              onPointerDown={overlayGripDown}
              onPointerMove={overlayGripMove}
              onPointerUp={overlayGripUp}
              onPointerCancel={overlayGripUp}
            >
              <GripHorizontal size={13} />
            </button>
            <button
              className="form-top-btn"
              onClick={undo}
              disabled={undoStack.current.length === 0}
              title={tr('Rückgängig (Strg+Z)')}
            >
              <Undo2 size={14} />
            </button>
            <button
              className="form-top-btn"
              onClick={redo}
              disabled={redoStack.current.length === 0}
              title={tr('Wiederholen (Strg+Shift+Z)')}
            >
              <Redo2 size={14} />
            </button>
            {mobileMode && (
              <button
                className={`form-top-btn canvas-options-btn${optionsOpen ? ' on' : ''}`}
                onClick={() => setOptionsOpen((open) => !open)}
                title={tr('Canvas-Optionen')}
                aria-label={tr('Canvas-Optionen')}
                aria-pressed={optionsOpen}
              >
                <SlidersHorizontal size={14} />
              </button>
            )}
            <div className="form-add-wrap">
              <button
                className={`form-top-btn ${addOpen ? 'on' : ''}`}
                onClick={() => setAddOpen((open) => !open)}
                title={tr('Objekt hinzufügen')}
                aria-pressed={addOpen}
              >
                <Plus size={14} />
              </button>
              {addOpen && (
                <div className="popover form-add-menu">
                  {PRIMITIVES.map((primitive) => {
                    const Icon = KIND_ICON[primitive.kind];
                    return (
                      <button
                        key={primitive.kind}
                        className="menu-item"
                        onClick={() => addObject(primitive.kind)}
                      >
                        <Icon /> {tr(primitive.label)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <span className="form-sep" />
            <button
              className={`form-top-btn ${tool === 'select' ? 'on' : ''}`}
              onClick={() => {
                setTool('select');
                setCircleDraft(null);
                setSplineDraft([]);
              }}
              title={tr('Auswählen (V) · Ziehen für Rahmenauswahl')}
              aria-pressed={tool === 'select'}
            >
              <MousePointer2 size={14} />
            </button>
            <button
              className={`form-top-btn ${tool === 'select' && gizmo === 'move' ? 'on' : ''}`}
              onClick={() => {
                setTool('select');
                setGizmo('move');
              }}
              title={tr('Verschieben (bewegen)')}
              aria-pressed={gizmo === 'move' && tool === 'select'}
            >
              <Move3D size={14} />
            </button>
            <button
              className={`form-top-btn ${tool === 'select' && gizmo === 'rotate' ? 'on' : ''}`}
              onClick={() => {
                setTool('select');
                setGizmo('rotate');
              }}
              title={tr('Rotieren')}
              aria-pressed={gizmo === 'rotate' && tool === 'select'}
            >
              <Rotate3D size={14} />
            </button>
            <button
              className={`form-top-btn ${tool === 'select' && gizmo === 'scale' ? 'on' : ''}`}
              onClick={() => {
                setTool('select');
                setGizmo('scale');
              }}
              title={tr('Skalieren')}
              aria-pressed={gizmo === 'scale' && tool === 'select'}
            >
              <Scaling size={14} />
            </button>
            <span className="form-sep" />
            <button
              className={`form-top-btn ${tool === 'sketch' ? 'on' : ''}`}
              onClick={() => {
                setActiveSketchId(null);
                setTool('sketch');
              }}
              title={tr('Skizze starten')}
              aria-pressed={tool === 'sketch'}
            >
              <Pencil size={14} />
            </button>
            {tool === 'sketch' ? (
              <>
                <button
                  className={`form-top-btn ${sketchShape === 'poly' ? 'on' : ''}`}
                  onClick={() => chooseSketchShape('poly')}
                  title={tr('Linie')}
                  aria-pressed={sketchShape === 'poly'}
                >
                  <PenTool size={14} />
                </button>
                <button
                  className={`form-top-btn ${sketchShape === 'circle' ? 'on' : ''}`}
                  onClick={() => chooseSketchShape('circle')}
                  title={tr('Kreis')}
                  aria-pressed={sketchShape === 'circle'}
                >
                  <Circle size={14} />
                </button>
                <button
                  className={`form-top-btn ${sketchShape === 'spline' ? 'on' : ''}`}
                  onClick={() => chooseSketchShape('spline')}
                  title={tr('Spline')}
                  aria-pressed={sketchShape === 'spline'}
                >
                  <Spline size={14} />
                </button>
                <button
                  className={`form-top-btn ${sketchShape === 'trim' ? 'on' : ''}`}
                  onClick={() => chooseSketchShape('trim')}
                  title={tr('Stutzen')}
                  aria-pressed={sketchShape === 'trim'}
                >
                  <Scissors size={14} />
                </button>
                <button
                  className={`form-top-btn ${sketchShape === 'point' ? 'on' : ''}`}
                  onClick={() => chooseSketchShape('point')}
                  title={tr('Punkt als Objekt in die Szene legen')}
                  aria-pressed={sketchShape === 'point'}
                >
                  <CircleDot size={14} />
                </button>
                <button
                  className={`form-top-btn ${sketchShape === 'line' ? 'on' : ''}`}
                  onClick={() => chooseSketchShape('line')}
                  title={tr('Linie als Objekt in die Szene legen: zwei Klicks')}
                  aria-pressed={sketchShape === 'line'}
                >
                  <Minus size={14} />
                </button>
                <button
                  className="form-top-btn"
                  onClick={() => roundSketchCorners('round')}
                  disabled={(doc.sketch?.points.length ?? 0) < 3}
                  title={tr('Ecken abrunden')}
                >
                  <Circle size={14} />
                </button>
                <button
                  className="form-top-btn"
                  onClick={() => roundSketchCorners('bevel')}
                  disabled={(doc.sketch?.points.length ?? 0) < 3}
                  title={tr('Ecken fasen')}
                >
                  <Split size={14} />
                </button>
              </>
            ) : (
              <>
                <button
                  className="form-top-btn"
                  onClick={() => openFormTool('extrude')}
                  disabled={!closedSketchObjects.length}
                  title={tr('Extrudieren')}
                >
                  <Layers size={14} />
                </button>
                <button
                  className="form-top-btn"
                  onClick={() => openFormTool('revolve')}
                  disabled={!sketchObjects.length}
                  title={tr('Rotieren (Revolve)')}
                >
                  <Rotate3D size={14} />
                </button>
                <button
                  className="form-top-btn"
                  onClick={() => openFormTool('loft')}
                  disabled={!canLoft}
                  title={tr('Loft')}
                >
                  <Combine size={14} />
                </button>
                <button
                  className="form-top-btn"
                  onClick={() => openFormTool('mirror')}
                  disabled={!bodyObjects.length}
                  title={tr('Spiegeln')}
                >
                  <FlipHorizontal2 size={14} />
                </button>
                <button
                  className="form-top-btn"
                  onClick={() => openFormTool('split')}
                  disabled={!bodyObjects.length}
                  title={tr('Teilen')}
                >
                  <Split size={14} />
                </button>
                <button
                  className="form-top-btn"
                  onClick={() => applyBevel('round')}
                  disabled={!selected || (selected.kind !== 'box' && selected.kind !== 'extrude')}
                  title={tr('Abrunden')}
                >
                  <Circle size={14} />
                </button>
                <button
                  className="form-top-btn"
                  onClick={() => applyBevel('bevel')}
                  disabled={!selected || (selected.kind !== 'box' && selected.kind !== 'extrude')}
                  title={tr('Fase')}
                >
                  <Box size={14} />
                </button>
                <button
                  className="form-top-btn"
                  onClick={splitSelected}
                  disabled={!selected || selected.kind === 'sketch'}
                  title={tr('Teilen')}
                >
                  <Split size={14} />
                </button>
              </>
            )}
            {canFinishSketch && (
              <>
                <span className="form-sep" />
                <button
                  className={`form-top-btn ${tool === 'sketch' ? 'on' : ''}`}
                  onClick={finishSketch}
                  title={tr('Skizze fertigstellen')}
                >
                  <Check size={14} />
                </button>
              </>
            )}
          </div>
          <div className="form-cube">
            <canvas
              ref={cubeRef}
              className="form-cube-canvas"
              width={100}
              height={100}
              title={tr('Ansicht über den Würfel wechseln')}
              onPointerDown={(event) => {
                const camera = cameraRef.current;
                if (!camera) return;
                const rect = event.currentTarget.getBoundingClientRect();
                const size = event.currentTarget.clientWidth || 100;
                const face = cubeFaceAt(
                  camera,
                  size,
                  event.clientX - rect.left,
                  event.clientY - rect.top,
                );
                if (!face) return;
                event.preventDefault();
                faceView(face.normal);
              }}
            />
          </div>
          <div className="form-view-tools">{formViewControls}</div>
        </div>
        {slicerOpen && (
          <aside className="form-slicer" aria-label={tr('Slicer')}>
              <div className="form-slicer-head">
                <span className="mono">
                  <Layers size={12} /> {tr('Slicer')}
                  {sliceStale && (
                    <i
                      className="form-dot"
                      title={tr('Modell geändert – Slicer aktualisieren')}
                    />
                  )}
                </span>
                <button
                  className="form-top-btn"
                  onClick={() => setSlicerOpen(false)}
                  title={tr('Schließen')}
                  aria-label={tr('Schließen')}
                >
                  ×
                </button>
              </div>
              <div className="form-slicer-body">
                <section className="form-section">
                  <span className="form-section-title mono">{tr('Druck')}</span>
                  <div className="form-chips">
                    {[0.12, 0.16, 0.2, 0.28].map((height) => (
                      <button
                        key={height}
                        className={`form-chip ${slice.layerHeight === height ? 'on' : ''}`}
                        onClick={() => {
                          patch({ slice: { ...slice, layerHeight: height } });
                          setSliceStale(true);
                        }}
                      >
                        {height.toFixed(2)} mm
                      </button>
                    ))}
                  </div>
                  <div className="form-triple">
                    <NumberField
                      label={tr('Düsenbreite')}
                      value={slice.nozzleWidth ?? 0.4}
                      suffix="mm"
                      step={0.05}
                      min={0.1}
                      max={2}
                      onChange={(value) => {
                        patch({ slice: { ...slice, nozzleWidth: clamp(value, 0.1, 2) } });
                        setSliceStale(true);
                      }}
                    />
                    <NumberField
                      label={tr('Schichthöhe')}
                      value={slice.layerHeight}
                      suffix="mm"
                      step={0.02}
                      min={0.05}
                      max={1.2}
                      onChange={(value) => {
                        patch({ slice: { ...slice, layerHeight: clamp(value, 0.05, 1.2) } });
                        setSliceStale(true);
                      }}
                    />
                    <NumberField
                      label={tr('Infill')}
                      value={slice.infill}
                      suffix="%"
                      step={5}
                      min={0}
                      max={100}
                      onChange={(value) => {
                        patch({ slice: { ...slice, infill: clamp(value, 0, 100) } });
                        setSliceStale(true);
                      }}
                    />
                  </div>
                  <label className="form-field wide">
                    <span>{tr('Infill-Muster')}</span>
                    <select
                      value={slice.infillPattern ?? 'grid'}
                      onChange={(event) => {
                        patch({
                          slice: { ...slice, infillPattern: event.target.value as typeof slice.infillPattern },
                        });
                        setSliceStale(true);
                      }}
                    >
                      <option value="grid">Grid</option>
                      <option value="lines">Lines</option>
                      <option value="cross">Cross</option>
                      <option value="triangles">Triangles</option>
                      <option value="concentric">Concentric</option>
                      <option value="gyroid">Gyroid</option>
                      <option value="lightning">Lightning</option>
                      <option value="none">None</option>
                    </select>
                  </label>
                  <div className="form-triple">
                    <NumberField
                      label={tr('Wandstärke')}
                      value={slice.wallLoops ?? 2}
                      suffix={tr('Linien')}
                      step={1}
                      min={1}
                      max={8}
                      onChange={(value) => {
                        patch({ slice: { ...slice, wallLoops: Math.round(clamp(value, 1, 8)) } });
                        setSliceStale(true);
                      }}
                    />
                    <NumberField
                      label={tr('Oben')}
                      value={slice.topLayers ?? 4}
                      suffix={tr('Schichten')}
                      step={1}
                      min={0}
                      max={40}
                      onChange={(value) => {
                        patch({ slice: { ...slice, topLayers: Math.round(clamp(value, 0, 40)) } });
                        setSliceStale(true);
                      }}
                    />
                    <NumberField
                      label={tr('Unten')}
                      value={slice.bottomLayers ?? 3}
                      suffix={tr('Schichten')}
                      step={1}
                      min={0}
                      max={40}
                      onChange={(value) => {
                        patch({ slice: { ...slice, bottomLayers: Math.round(clamp(value, 0, 40)) } });
                        setSliceStale(true);
                      }}
                    />
                  </div>
                  <div className="form-triple">
                    <label className="form-check wide">
                      <input
                        type="checkbox"
                        checked={slice.supports ?? false}
                        onChange={(event) => {
                          patch({ slice: { ...slice, supports: event.target.checked } });
                          setSliceStale(true);
                        }}
                      />
                      <span>{tr('Stützen')}</span>
                    </label>
                    <NumberField
                      label={tr('Stützwinkel')}
                      value={slice.supportAngle ?? 45}
                      suffix="°"
                      step={5}
                      min={0}
                      max={90}
                      onChange={(value) => {
                        patch({ slice: { ...slice, supportAngle: clamp(value, 0, 90) } });
                        setSliceStale(true);
                      }}
                    />
                    <NumberField
                      label={tr('Preis')}
                      value={slice.pricePerKg}
                      suffix="€/kg"
                      step={1}
                      min={0}
                      onChange={(value) => patch({ slice: { ...slice, pricePerKg: Math.max(0, value) } }, false)}
                    />
                  </div>
                </section>

                <button className="form-slice-btn" onClick={runSlice} disabled={slicing || !doc.objects.length}>
                  {slicing ? <Layers size={14} className="form-pulse" /> : <Play size={14} />}
                  {slicing ? tr('Schnitte werden berechnet …') : tr('Modell slicen')}
                </button>

                {stats && (
                  <>
                    <section className="form-section">
                      <span className="form-section-title mono">{tr('Schätzung')}</span>
                      <div className="form-stats">
                        <div>
                          <em>{tr('Schichten')}</em>
                          <strong>{stats.layers}</strong>
                        </div>
                        <div>
                          <em>{tr('Filament')}</em>
                          <strong>{(stats.filamentMm / 1000).toFixed(2)} m</strong>
                        </div>
                        <div>
                          <em>{tr('Gewicht')}</em>
                          <strong>{formatMass(stats.massG)}</strong>
                        </div>
                        <div>
                          <em>{tr('Kosten')}</em>
                          <strong>{stats.cost.toFixed(2)} €</strong>
                        </div>
                        <div className="wide">
                          <em>{tr('Druckzeit')}</em>
                          <strong>{formatTime(stats.seconds)}</strong>
                        </div>
                      </div>
                    </section>

                    <section className="form-section">
                      <div className="form-layer-head">
                        <span className="form-section-title mono">
                          {tr('Schicht')} {Math.min(layerIndex + 1, layers?.length ?? 0)} /{' '}
                          {layers?.length ?? 0}
                        </span>
                        <span className="mono form-layer-z">
                          {(layers?.[layerIndex]?.z ?? 0).toFixed(1)} mm
                        </span>
                      </div>
                      <canvas ref={previewRef} className="form-preview" />
                      <input
                        className="form-range"
                        type="range"
                        min={0}
                        max={Math.max(0, (layers?.length ?? 1) - 1)}
                        value={layerIndex}
                        onChange={(event) => setLayerIndex(Number(event.target.value))}
                        aria-label={tr('Schicht auswählen')}
                      />
                    </section>

                    <div className="form-actions">
                      <button className="form-action" onClick={exportGcode}>
                        <FileCode2 size={13} /> G-code
                      </button>
                      <button className="form-action" onClick={exportStl}>
                        <Download size={13} /> STL
                      </button>
                      <button className="form-action" onClick={export3mf}>
                        <Download size={13} /> 3MF
                      </button>
                    </div>
                  </>
                )}

                {!stats && (
                  <p className="form-empty">
                    {tr(
                      'Slicen berechnet Schichten, Filament, Gewicht, Kosten und Druckzeit und schreibt daraus G-code für Marlin-Drucker.',
                    )}
                  </p>
                )}
              </div>
            </aside>
          )}

        {panelOpen && !slicerOpen && (
          <aside className="form-side">
                <section className="form-section form-sketch-section">
                  <span className="form-section-title mono">{tr('Skizze')}</span>
                  <div className="form-chips">
                    {SKETCH_PLANES.map((item) => (
                      <button
                        key={item.plane}
                        className={`form-chip ${plane === item.plane ? 'on' : ''}`}
                        onClick={() => setSketchPlane(item.plane)}
                        title={tr('Skizzenebene wählen')}
                        aria-pressed={plane === item.plane}
                      >
                        <span className="form-plane-inline" style={{ background: item.color }} />{' '}
                        {item.plane.toUpperCase()}
                      </button>
                    ))}
                    <button
                      className={`form-chip ${tool === 'face' ? 'on' : ''}`}
                      onClick={() => {
                        setTool('face');
                        setSketchCursor(null);
                      }}
                      title={tr('Auf einer Fläche skizzieren')}
                      aria-pressed={tool === 'face'}
                    >
                      <MousePointerSquareDashed size={12} /> {tr('Face')}
                    </button>
                  </div>
                  <NumberField
                    label={tr('Abstand')}
                    value={planeOffset}
                    step={5}
                    onChange={setSketchOffset}
                  />
                  {planeOffset !== 0 && (
                    <button
                      className="form-action"
                      onClick={addSketchLayerToScene}
                      disabled={(doc.sketch?.points.length ?? 0) < 2}
                      title={tr('Skizze als Objekt in die Szene legen')}
                    >
                      <Layers size={13} /> {tr('Ebene zur Szene hinzufügen')}
                    </button>
                  )}
                  {workFrame && (
                    <div className="form-sketch-row mono">
                      <span>{tr('Fläche aktiv')}</span>
                      <button
                        className="form-mini"
                        onClick={() => {
                          const current = docRef.current;
                          patch({
                            workFrame: null,
                            sketch: current?.sketch
                              ? { ...current.sketch, frame: undefined }
                              : null,
                          });
                        }}
                      >
                        {tr('Ebene verlassen')}
                      </button>
                    </div>
                  )}
                  {tool === 'face' && (
                    <p className="form-empty mono">
                      {tr('Klicke im Modell auf eine Fläche. Die Skizze liegt danach auf dieser Fläche.')}
                    </p>
                  )}
                  {sketching ? (
                    <>
                      <div className="form-inline-field">
                        <NumberField
                          label={tr('Radius')}
                          value={sketchRound}
                          min={1}
                          onChange={(value) => setSketchRound(Math.max(1, value))}
                        />
                      </div>
                      <div className="form-inline-field">
                        <NumberField
                          label={tr('Versatz')}
                          value={sketchOffsetAmount}
                          suffix="mm"
                          step={1}
                          onChange={setSketchOffsetAmount}
                        />
                      </div>
                      <button
                        className="form-action"
                        onClick={applySketchOffset}
                        disabled={(doc.sketch?.points.length ?? 0) < 2}
                        title={tr('Parallele Kontur der Skizze erstellen')}
                      >
                        <Boxes size={13} /> {tr('Versatz erstellen')}
                      </button>
                      <div className="form-field wide">
                        <span>{tr('Text')}</span>
                        <input
                          value={sketchText}
                          placeholder={tr('Schriftzug')}
                          onChange={(event) => setSketchText(event.target.value)}
                        />
                      </div>
                      <div className="form-inline-field">
                        <NumberField
                          label={tr('Schriftgröße')}
                          value={sketchTextSize}
                          suffix="mm"
                          min={1}
                          step={1}
                          onChange={(value) => setSketchTextSize(Math.max(1, value))}
                        />
                      </div>
                      <div className="form-inline-field">
                        <NumberField
                          label={tr('Texthöhe')}
                          value={sketchTextHeight}
                          suffix="mm"
                          min={0.1}
                          step={0.5}
                          onChange={(value) => setSketchTextHeight(Math.max(0.1, value))}
                        />
                      </div>
                      <button
                        className="form-action"
                        onClick={insertSketchText}
                        disabled={!sketchText.trim()}
                        title={tr('Text als Körper auf der Skizzenebene erstellen')}
                      >
                        <Type size={13} /> {tr('Text einfügen')}
                      </button>
                      <div className="form-sketch-row mono">
                        <span>{doc.sketch?.points.length ?? 0} {tr('Punkte')}</span>
                        <button
                          className="form-mini"
                          onClick={removeSketchPoint}
                          disabled={!doc.sketch?.points.length}
                        >
                          {tr('Punkt zurück')}
                        </button>
                        <button
                          className="form-mini"
                          onClick={clearSketch}
                          disabled={!doc.sketch?.points.length}
                        >
                          {tr('Löschen')}
                        </button>
                      </div>
                    </>
                  ) : null}
                </section>

                <section className="form-section">
                  <span className="form-section-title mono">{tr('Objekte')}</span>
                  {bodyObjects.length === 0 ? (
                    <p className="form-empty">{tr('Noch kein Objekt. Füge oben über + eine Form hinzu.')}</p>
                  ) : (
                    <div
                      className="form-objects"
                      onContextMenu={(event) => {
                        if (event.target !== event.currentTarget) return;
                        event.preventDefault();
                        setSelectedId(null);
                        setContextMenu({ x: event.clientX, y: event.clientY });
                      }}
                    >
                      {bodyObjects.map((object) => sceneRow(object))}
                    </div>
                  )}
                  {sketching && (
                    <div className="form-add-row">
                      {PRIMITIVES.map((primitive) => {
                        const Icon = KIND_ICON[primitive.kind];
                        return (
                          <button
                            key={primitive.kind}
                            className="form-add-btn"
                            onClick={() => addObject(primitive.kind)}
                            title={tr(primitive.label)}
                          >
                            <Icon size={14} />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="form-section">
                  <span className="form-section-title mono">{tr('Formen')}</span>
                  {sketchEntities.length === 0 ? (
                    <p className="form-empty">
                      {tr('Noch keine Form. Zeichne oben mit dem Stift einen Punkt, eine Linie oder eine Form.')}
                    </p>
                  ) : (
                    <div
                      className="form-objects"
                      onContextMenu={(event) => {
                        if (event.target !== event.currentTarget) return;
                        event.preventDefault();
                        setSelectedId(null);
                        setContextMenu({ x: event.clientX, y: event.clientY });
                      }}
                    >
                      {sketchEntities.map((object) => sceneRow(object))}
                    </div>
                  )}
                </section>

                <section className="form-section">
                  <span className="form-section-title mono">{tr('Skizzen')}</span>
                  {sketchGroups.length === 0 ? (
                    <p className="form-empty">{tr('Noch keine Skizze.')}</p>
                  ) : (
                    <div className="form-objects">
                      {sketchGroups.map((group) => {
                        const hidden = group.hidden === true;
                        return (
                          <div
                            key={group.id || 'loose'}
                            role="button"
                            tabIndex={0}
                            className={`form-object ${hidden ? 'is-hidden' : ''}`}
                            onClick={() => {
                              const entities = entitiesOf(group.id);
                              if (entities.length) setSelectedId(entities[0].id);
                            }}
                            onKeyDown={(event) => {
                              if (event.key !== 'Enter' && event.key !== ' ') return;
                              event.preventDefault();
                              enterSketch(group.id);
                            }}
                            onContextMenu={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              setSketchMenu({ x: event.clientX, y: event.clientY, id: group.id });
                            }}
                          >
                            <Spline size={13} style={{ color: hidden ? 'var(--muted)' : undefined }} />
                            <span>{group.name}</span>
                            <em className="mono">{entitiesOf(group.id).length}</em>
                            <button
                              type="button"
                              className="form-icon-btn"
                              title={hidden ? tr('Skizze einblenden') : tr('Skizze ausblenden')}
                              aria-label={hidden ? tr('Skizze einblenden') : tr('Skizze ausblenden')}
                              onClick={(event) => {
                                event.stopPropagation();
                                toggleSketch(group.id);
                              }}
                            >
                              {hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {selected ? (
                  <>
                    <section className="form-section">
                      <span className="form-section-title mono">
                        {tr(KIND_LABEL[selected.kind])}
                      </span>
                      <input
                        className="form-name"
                        value={selected.name}
                        onChange={(event) => updateObject(selected.id, { name: event.target.value }, false)}
                        aria-label={tr('Objektname')}
                      />
                      <div className="form-triple">
                        <NumberField
                          label="X"
                          value={selected.x}
                          onChange={(value) => updateObject(selected.id, { x: value }, false)}
                        />
                        <NumberField
                          label="Y"
                          value={selected.y}
                          onChange={(value) => updateObject(selected.id, { y: value }, false)}
                        />
                        <NumberField
                          label="Z"
                          value={selected.z}
                          onChange={(value) => updateObject(selected.id, { z: value }, false)}
                        />
                      </div>
                    </section>

                    <section className="form-section">
                      <span className="form-section-title mono">{tr('Maße')}</span>
                      {selected.kind === 'extrude' ? (
                        <>
                          <p className="form-empty mono">
                            {tr('Profil')} · {selected.profile?.length ?? 0} {tr('Punkte')} ·{' '}
                            {selected.centered ? tr('symmetrisch') : tr('nach oben')}
                          </p>
                          <NumberField
                            label={tr('Extrusion')}
                            value={selected.h}
                            min={0.5}
                            onChange={(value) => updateObject(selected.id, { h: Math.max(0.5, value) }, false)}
                          />
                          <div className="form-chips">
                            {OPERATIONS.map((item) => {
                              const others = bodyObjects.filter(
                                (object) => object.id !== selected.id,
                              );
                              return (
                                <button
                                  key={item.op}
                                  className={`form-chip ${
                                    (selected.op ?? 'new') === item.op ? 'on' : ''
                                  }`}
                                  disabled={item.op !== 'new' && !others.length}
                                  onClick={() =>
                                    updateObject(
                                      selected.id,
                                      item.op === 'new'
                                        ? { op: 'new', target: undefined }
                                        : {
                                            op: item.op,
                                            target: selected.target ?? others[0]?.id,
                                          },
                                    )
                                  }
                                  title={tr('Extrusion mit dem gewählten Formteil verrechnen')}
                                >
                                  {tr(item.label)}
                                </button>
                              );
                            })}
                          </div>
                          {(selected.op === 'join' || selected.op === 'cut') && (
                            <label className="form-field wide">
                              <span>{tr('Ziel')}</span>
                              <select
                                value={selected.target ?? ''}
                                onChange={(event) =>
                                  updateObject(selected.id, {
                                    target: event.target.value || undefined,
                                  })
                                }
                              >
                                {bodyObjects
                                  .filter((object) => object.id !== selected.id)
                                  .map((object) => (
                                    <option key={object.id} value={object.id}>
                                      {object.name}
                                    </option>
                                  ))}
                              </select>
                            </label>
                          )}
                        </>
                      ) : selected.kind === 'sketch' ? (
                        <>
                          <p className="form-empty mono">
                            {selected.profile?.length ?? 0} {tr('Punkte')} ·{' '}
                            {selected.closed ? tr('geschlossene Fläche') : tr('offene Linien')} ·{' '}
                            {(selected.plane ?? 'xy').toUpperCase()}
                          </p>
                          <div className="form-actions">
                            <button
                              className="form-action"
                              onClick={() => openFormTool('extrude')}
                              disabled={selected.closed === false}
                            >
                              <Layers size={13} /> {tr('Extrudieren')}
                            </button>
                            <button className="form-action" onClick={() => openFormTool('revolve')}>
                              <Rotate3D size={13} /> {tr('Rotieren (Revolve)')}
                            </button>
                          </div>
                          <div className="form-actions">
                            <button
                              className="form-action"
                              onClick={editSketch}
                              title={tr(
                                'Skizze im Zeichenmodus öffnen; Fertigstellen schreibt sie zurück',
                              )}
                            >
                              <Move size={13} /> {tr('Skizze bearbeiten')}
                            </button>
                          </div>
                          <div className="form-actions">
                            <button
                              className="form-action"
                              onClick={() => openFormTool('loft')}
                              disabled={!canLoft}
                            >
                              <Combine size={13} /> {tr('Loft')}
                            </button>
                            <button className="form-action" onClick={() => openFormTool('mirror')}>
                              <FlipHorizontal2 size={13} /> {tr('Spiegeln')}
                            </button>
                          </div>
                        </>
                      ) : (
                        <div className="form-triple">
                          <NumberField
                            label={selected.kind === 'box' ? tr('Breite') : tr('Durchmesser')}
                            value={selected.w}
                            min={1}
                            onChange={(value) => updateObject(selected.id, { w: Math.max(1, value) }, false)}
                          />
                          <NumberField
                            label={tr('Tiefe')}
                            value={selected.d}
                            min={1}
                            onChange={(value) => updateObject(selected.id, { d: Math.max(1, value) }, false)}
                          />
                          <NumberField
                            label={tr('Höhe')}
                            value={selected.h}
                            min={1}
                            onChange={(value) => updateObject(selected.id, { h: Math.max(1, value) }, false)}
                          />
                        </div>
                      )}
                    </section>

                    <section className="form-section">
                      <span className="form-section-title mono">{tr('Kanten')}</span>
                      <div className="form-extrude-row">
                        <NumberField
                          label={tr('Radius')}
                          value={bevelRadius}
                          step={0.5}
                          min={0.2}
                          onChange={(value) => setBevelRadius(Math.max(0.2, value))}
                        />
                        <button
                          className="form-mini"
                          onClick={clearBevel}
                          disabled={!selected.bevel}
                        >
                          {tr('Entfernen')}
                        </button>
                      </div>
                      {selected.kind === 'box' && (
                        <>
                          <div className="form-extrude-row">
                            <span className="form-empty mono">
                              {edgeSelection.length
                                ? `${edgeSelection.length} / 12 ${tr('Kanten gewählt')}`
                                : tr('Ganzes Objekt · alle Kanten')}
                            </span>
                            {edgeSelection.length > 0 && (
                              <button
                                className="form-mini"
                                onClick={() => setEdgeSelection([])}
                              >
                                {tr('Alle Kanten')}
                              </button>
                            )}
                          </div>
                          <p className="form-empty mono">
                            {tr(
                              'Kanten im 3D-Fenster anklicken. Ohne Auswahl gilt das ganze Objekt.',
                            )}
                          </p>
                        </>
                      )}
                      <div className="form-actions">
                        <button
                          className="form-action"
                          onClick={() => applyBevel('round')}
                          disabled={selected.kind !== 'box' && selected.kind !== 'extrude'}
                        >
                          <Circle size={13} /> {tr('Abrunden')}
                        </button>
                        <button
                          className="form-action"
                          onClick={() => applyBevel('bevel')}
                          disabled={selected.kind !== 'box' && selected.kind !== 'extrude'}
                        >
                          <Box size={13} /> {tr('Fase')}
                        </button>
                      </div>
                      <div className="form-actions">
                        <button className="form-action" onClick={() => openFormTool('mirror')}>
                          <FlipHorizontal2 size={13} /> {tr('Spiegeln')}
                        </button>
                        <button
                          className="form-action"
                          onClick={splitSelected}
                          disabled={selected.kind === 'sketch'}
                        >
                          <Split size={13} /> {tr('Teilen')}
                        </button>
                      </div>
                      <div className="form-actions">
                        <button
                          className="form-action"
                          onClick={() => openFormTool('patternRect')}
                          disabled={selected.kind === 'sketch'}
                        >
                          <Grid3x3 size={13} /> {tr('Rechteckmuster')}
                        </button>
                        <button
                          className="form-action"
                          onClick={() => openFormTool('patternCircle')}
                          disabled={selected.kind === 'sketch'}
                        >
                          <Rotate3D size={13} /> {tr('Kreismuster')}
                        </button>
                      </div>
                    </section>

                    <section className="form-section">
                      <span className="form-section-title mono">{tr('Drehung')}</span>
                      <div className="form-triple">
                        <NumberField
                          label="X"
                          value={selected.rx}
                          suffix="°"
                          onChange={(value) => updateObject(selected.id, { rx: value }, false)}
                        />
                        <NumberField
                          label="Y"
                          value={selected.ry}
                          suffix="°"
                          onChange={(value) => updateObject(selected.id, { ry: value }, false)}
                        />
                        <NumberField
                          label="Z"
                          value={selected.rz}
                          suffix="°"
                          onChange={(value) => updateObject(selected.id, { rz: value }, false)}
                        />
                      </div>
                    </section>

                    <section className="form-section">
                      <span className="form-section-title mono">{tr('Farbe')}</span>
                      <div className="form-colors">
                        {OBJECT_COLORS.map((color) => (
                          <button
                            key={color}
                            className={`form-color ${selected.color === color ? 'on' : ''}`}
                            style={{ background: color }}
                            onClick={() => updateObject(selected.id, { color })}
                            title={color}
                            aria-label={color}
                          />
                        ))}
                        <label className="form-color-custom" title={tr('Eigene Farbe')}>
                          <input
                            type="color"
                            value={selected.color}
                            onChange={(event) =>
                              updateObject(selected.id, { color: event.target.value }, false)
                            }
                          />
                        </label>
                      </div>
                    </section>

                    <div className="form-actions">
                      <button className="form-action" onClick={duplicateSelected}>
                        <Copy size={13} /> {tr('Duplizieren')}
                      </button>
                      <button className="form-action danger" onClick={removeSelected}>
                        <Trash2 size={13} /> {tr('Löschen')}
                      </button>
                    </div>
                  </>
                ) : null}
          </aside>
        )}
      </div>

      {sketchMenu && (
        <ContextMenu
          x={sketchMenu.x}
          y={sketchMenu.y}
          onClose={() => setSketchMenu(null)}
          items={sketchItems}
        />
      )}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          items={contextItems}
        />
      )}
      <RenameDialog
        open={renaming}
        name={title}
        placeholder={DEFAULT_FORM_NAME}
        onConfirm={(name) => {
          setRenaming(false);
          setTitle(name);
        }}
        onCancel={() => setRenaming(false)}
      />
    </div>
  );
}
