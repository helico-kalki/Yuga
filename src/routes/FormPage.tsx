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
  Circle,
  ClipboardPaste,
  Combine,
  Cone,
  Copy,
  Cylinder,
  Download,
  FileCode2,
  FlipHorizontal2,
  Grid3x3,
  Home,
  Layers,
  Maximize2,
  Minus,
  MousePointerSquareDashed,
  Move3D,
  PanelRight,
  PenTool,
  Play,
  Plus,
  Redo2,
  Rotate3D,
  Save,
  Scaling,
  Scissors,
  Spline,
  Split,
  Terminal as TerminalIcon,
  Trash2,
  Undo2,
} from 'lucide-react';
import { ContextMenu } from '../components/ContextMenu';
import { getFile, putFile, type WorkspaceFile } from '../lib/storage';
import { openTerminalForFile } from '../lib/openTerminal';
import { useFileUpdated } from '../lib/aiActions';
import { download, slugify } from '../lib/utils';
import { tr } from '../lib/i18n';
import { toast } from '../lib/toast';
import {
  buildMesh,
  chamferProfile,
  faceFrame,
  meshToStl,
  objectBounds,
  pointOnPlane,
  roundProfile,
  sceneBounds,
  type Tri,
} from '../form/geometry';
import { circleProfile, splineProfile } from '../form/sketch';
import {
  cameraBasis,
  frameCamera,
  pickFace,
  pickObject,
  planePointAt,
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
  MATERIALS,
  sliceGcode,
  sliceModel,
  sliceStats,
  type SliceLayer,
} from '../form/slice';
import {
  createFormDoc,
  createFormFile,
  createObject,
  formExcerpt,
  KIND_LABEL,
  OBJECT_COLORS,
  PRIMITIVES,
} from '../form/model';
import {
  combineObjects,
  loftSketches,
  meshObjectFromTris,
  mirrorObject,
  nextObjectId,
  revolveSketch,
  splitObject,
} from '../form/ops';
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

const CLAMP_PITCH = 1.45;
const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const KIND_ICON: Record<FormPrimitive, typeof Box> = {
  box: Box,
  cylinder: Cylinder,
  sphere: Circle,
  cone: Cone,
  extrude: PenTool,
  mesh: Boxes,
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

  const [file, setFile] = useState<WorkspaceFile<FormDoc> | null>(null);
  const [doc, setDoc] = useState<FormDoc | null>(null);
  const [title, setTitle] = useState('Modell');
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [saved, setSaved] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [tab, setTab] = useState<'object' | 'slicer'>('object');
  const [panelOpen, setPanelOpen] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [planesOpen, setPlanesOpen] = useState(false);
  const [tool, setTool] = useState<'select' | 'sketch' | 'face'>('sketch');
  const [sketchShape, setSketchShape] = useState<'poly' | 'circle' | 'spline'>('poly');
  const [circleDraft, setCircleDraft] = useState<SketchPoint | null>(null);
  const [splineDraft, setSplineDraft] = useState<SketchPoint[]>([]);
  const [sketchRound, setSketchRound] = useState(5);
  const [sketchCursor, setSketchCursor] = useState<SketchPoint | null>(null);
  const [extrudeHeight, setExtrudeHeight] = useState(20);
  const [symmetricExtrude, setSymmetricExtrude] = useState(false);
  const [extrudeMode, setExtrudeMode] = useState<FormOp>('new');
  const [gizmo, setGizmo] = useState<GizmoMode>('move');
  const [bevelRadius, setBevelRadius] = useState(3);
  const [revolveAxis, setRevolveAxis] = useState<'u' | 'v'>('v');
  const [revolveAngle, setRevolveAngle] = useState(360);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const clipboard = useRef<FormObject[]>([]);
  const keys = useRef(new Set<string>());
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

  const tris = useMemo(() => (doc ? buildMesh(doc.objects) : []), [doc?.objects]);
  trisRef.current = tris;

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
      setTitle('Modell');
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
      const data: FormDoc = {
        ...createFormDoc(),
        ...loaded.data,
        sketch: loaded.data.sketch ?? null,
      };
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
        name: title.trim() || 'Modell',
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
    const data: FormDoc = {
      ...createFormDoc(),
      ...incoming,
      sketch: incoming.sketch ?? null,
      sketches: incoming.sketches ?? [],
    };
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
    renderScene({
      ctx,
      width: rect.width,
      height: rect.height,
      doc: current,
      tris: trisRef.current,
      camera,
      selectedIds: selection,
      sketchCursor,
      sketchPreview: preview,
    });
    const active = current.objects.find((object) => object.id === selectedId);
    if (active && tool === 'select') {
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
  }, [selection, selectedId, sketchCursor, gizmo, tool, sketchShape, circleDraft, splineDraft]);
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
    if (!canvas || !layers || !doc || tab !== 'slicer') return;
    const timer = window.setTimeout(
      () => drawSlicePreview(canvas, layers, layerIndex, doc.slice),
      0,
    );
    return () => window.clearTimeout(timer);
  }, [layers, layerIndex, doc, tab, panelOpen]);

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
    setTab('object');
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
    updateObject(selected.id, {
      bevel: Math.max(0.2, bevelRadius),
      bevelMode: mode,
    });
  };

  const clearBevel = () => {
    if (!selected) return;
    updateObject(selected.id, { bevel: 0 });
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
    if (!current || !selected) return;
    const parts = splitObject(
      selected,
      current.sketchPlane ?? 'xy',
      current.sketchOffset ?? 0,
      selected.name,
    );
    if (parts.length < 2) {
      toast(tr('Die Ebene schneidet dieses Formteil nicht.'));
      return;
    }
    const index = current.objects.findIndex((object) => object.id === selected.id);
    const objects = [...current.objects];
    objects.splice(index, 1, ...parts);
    patch({ objects });
    setSelectedId(parts[0]?.id ?? null);
    setSliceStale(true);
  };

  const mirrorSelected = () => {
    const current = docRef.current;
    if (!current || !selected) return;
    const mirrored = mirrorObject(
      selected,
      current.sketchPlane ?? 'xy',
      current.sketchOffset ?? 0,
      `${selected.name} ${tr('gespiegelt')}`,
    );
    if (!mirrored) return;
    patch({ objects: [...current.objects, mirrored] });
    setSelectedId(mirrored.id);
    setSliceStale(true);
  };

  const stashSketch = () => {
    const current = docRef.current;
    if (!current?.sketch || current.sketch.points.length < 3) return;
    const sketches = [...(current.sketches ?? []), { ...current.sketch }].slice(-12);
    patch({ sketches });
    toast(tr('Skizze gespeichert'));
  };

  const removeStashedSketch = (index: number) => {
    const current = docRef.current;
    if (!current) return;
    patch({ sketches: (current.sketches ?? []).filter((_, position) => position !== index) });
  };

  const loftSaved = () => {
    const current = docRef.current;
    const sketches = current?.sketches ?? [];
    if (!current || sketches.length < 2) return;
    const [first, second] = sketches.slice(-2);
    const loft = loftSketches(first, second, {
      name: `${tr('Loft')} ${current.objects.length + 1}`,
      color: OBJECT_COLORS[current.objects.length % OBJECT_COLORS.length],
    });
    if (!loft) {
      toast(tr('Für einen Loft brauchst du zwei geschlossene Skizzen.'));
      return;
    }
    patch({ objects: [...current.objects, loft] });
    setSelectedId(loft.id);
    setTab('object');
    setSliceStale(true);
  };

  const revolveActive = () => {
    const current = docRef.current;
    if (!current?.sketch || current.sketch.points.length < 3) return;
    const body = revolveSketch(current.sketch, revolveAxis, revolveAngle, {
      name: `${tr('Rotation')} ${current.objects.length + 1}`,
      color: OBJECT_COLORS[current.objects.length % OBJECT_COLORS.length],
    });
    if (!body) {
      toast(tr('Aus dieser Skizze entsteht keine Rotation.'));
      return;
    }
    patch({ objects: [...current.objects, body], sketch: null });
    setSelectedId(body.id);
    setTab('object');
    setTool('select');
    setSliceStale(true);
  };

  /* --------------------------------------------------------------- sketch */

  const snapPoint = (point: SketchPoint): SketchPoint => ({
    x: Math.round(point.x / 5) * 5,
    y: Math.round(point.y / 5) * 5,
  });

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
    if (sketchShape === 'circle') {
      if (!circleDraft) {
        setCircleDraft(point);
        return;
      }
      patch({
        sketch: { points: circleProfile(circleDraft, point), plane: sketchPlane, offset, frame },
      });
      setCircleDraft(null);
      setTool('sketch');
      return;
    }
    if (sketchShape === 'spline') {
      const next = [...splineDraft, point];
      setSplineDraft(next);
      if (next.length >= 2) {
        patch({ sketch: { points: splineProfile(next), plane: sketchPlane, offset, frame } });
      }
      return;
    }
    addSketchPoint(raw);
  };

  const chooseSketchShape = (shape: 'poly' | 'circle' | 'spline') => {
    setSketchShape(shape);
    setCircleDraft(null);
    setSplineDraft([]);
    setSketchCursor(null);
    setTool('sketch');
  };

  const finishSpline = () => {
    setSplineDraft([]);
    setSketchCursor(null);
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
    if (docRef.current?.sketch) patch({ sketch: null });
  };

  /** 2D sketch → 3D body: extrude the closed profile out of its plane. */
  const extrudeSketch = () => {
    const current = docRef.current;
    const points = current?.sketch?.points ?? [];
    if (!current || points.length < 3) return;
    const plane = current.sketch?.plane ?? current.sketchPlane ?? 'xy';
    const offset = current.sketch?.offset ?? current.sketchOffset ?? 0;
    const frame = current.sketch?.frame ?? current.workFrame ?? undefined;
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const object = createObject('extrude', current.objects.length + 1);
    const base = pointOnPlane(plane, offset, { x: cx, y: cy }, frame);
    object.x = Math.round(base.x * 100) / 100;
    object.y = Math.round(base.y * 100) / 100;
    object.z = Math.round(base.z * 100) / 100;
    object.plane = plane;
    object.frame = frame;
    object.w = Math.max(1, Math.round(maxX - minX));
    object.d = Math.max(1, Math.round(maxY - minY));
    object.h = Math.max(0.5, extrudeHeight);
    object.centered = symmetricExtrude;
    object.profile = points.map((point) => ({
      x: Math.round((point.x - cx) * 100) / 100,
      y: Math.round((point.y - cy) * 100) / 100,
    }));
    const target = current.objects.find(
      (item) => item.id === selectedId && (!item.op || item.op === 'new'),
    );
    if (extrudeMode !== 'new' && target) {
      object.op = extrudeMode;
      object.target = target.id;
    }
    patch({ objects: [...current.objects, object], sketch: null });
    setSelectedId(object.id);
    setTab('object');
    setTool('select');
    setSliceStale(true);
  };

  const canExtrude = (doc?.sketch?.points.length ?? 0) >= 3;
  const extrudeTarget =
    doc?.objects.find((object) => object.id === selectedId && (!object.op || object.op === 'new')) ??
    null;
  const bodyObjects = doc?.objects.filter((object) => !object.op || object.op === 'new') ?? [];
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
    setTab('object');
    toast(tr('Fläche als Skizzenebene gewählt'));
  };

  /* -------------------------------------------------------------- camera */

  const applyCamera = (next: FormCamera, save = false) => {
    cameraRef.current = next;
    drawRef.current();
    if (save) patch({ camera: next }, false);
  };

  const presetView = (yaw: number, pitch: number) => {
    const current = cameraRef.current;
    if (!current) return;
    applyCamera({ ...current, yaw, pitch }, true);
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

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const camera = cameraRef.current;
    const canvas = canvasRef.current;
    if (!camera) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* Pointer already released (e.g. a synthetic event); orbit still works. */
    }

    /* Transform handles take the press before orbiting does. */
    if (event.button === 1) event.preventDefault();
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
    const dx = event.clientX - state.x;
    const dy = event.clientY - state.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) state.moved = true;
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

  const finishDrag = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (gizmoDrag.current) {
      gizmoDrag.current = null;
      drawRef.current();
      return;
    }
    const state = drag.current;
    drag.current = null;
    if (!state) return;
    const camera = cameraRef.current;
    if (camera && state.moved) patch({ camera }, false);
    if (!state.moved && event.button === 0) {
      const canvas = canvasRef.current;
      if (!canvas || !camera) return;
      const rect = canvas.getBoundingClientRect();
      if (tool === 'face') {
        sketchOnFace(event.clientX, event.clientY);
        return;
      }
      if (tool === 'sketch') {
        const point = sketchPoint(camera, rect, event.clientX, event.clientY);
        if (point) handleSketchClick(point);
        return;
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
        setSelectedId(picked);
      } else if (!event.ctrlKey && !event.metaKey) {
        setSelectedId(null);
      }
      if (picked) setTab('object');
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

  /* ------------------------------------------------------------ slicing */

  const runSlice = useCallback(() => {
    const current = docRef.current;
    if (!current) return;
    setSlicing(true);
    window.setTimeout(() => {
      const result = sliceModel(trisRef.current, current.slice);
      setLayers(result);
      setLayerIndex(Math.max(0, result.length - 1));
      setSlicing(false);
      setSliceStale(false);
      setTab('slicer');
      if (!result.length) toast(tr('Keine Schichten – das Modell ist leer.'));
    }, 20);
  }, []);

  const exportStl = () => {
    if (!trisRef.current.length) return;
    download(`${slugify(title || 'modell')}.stl`, meshToStl(trisRef.current, title));
    toast(tr('STL exportiert.'));
  };

  const exportGcode = () => {
    const current = docRef.current;
    if (!current) return;
    const result = !layers || sliceStale ? sliceModel(trisRef.current, current.slice) : layers;
    if (!result.length) return;
    download(`${slugify(title || 'modell')}.gcode`, sliceGcode(result, current.slice, title));
    toast(tr('G-code exportiert.'));
  };

  const saveAsFile = async () => {
    const current = docRef.current;
    if (!current) return;
    const created = await createFormFile(title.trim() || 'Modell');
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
      name: title.trim() || 'Modell',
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
        if (sketchShape === 'circle' && circleDraft && sketchCursor) {
          handleSketchClick(sketchCursor);
        } else if (sketchShape === 'spline' && splineDraft.length > 1) {
          finishSpline();
        }
        setSketchCursor(null);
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
    const blur = () => keys.current.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(saveTimer);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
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

  const slice = doc.slice;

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
        <input
          className="form-title"
          value={title}
          placeholder={tr('Modell')}
          aria-label={tr('Modellname')}
          onChange={(event) => setTitle(event.target.value)}
        />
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
        <div className="form-tools">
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
          <span className="form-sep" />
          <div className="form-add-wrap">
            <button
              className={`form-top-btn ${addOpen ? 'on' : ''}`}
              onClick={() => setAddOpen((open) => !open)}
              title={tr('Objekt hinzufügen')}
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
            className={`form-top-btn ${tool === 'sketch' ? 'on' : ''}`}
            onClick={() => {
              setTool((current) => (current === 'sketch' ? 'select' : 'sketch'));
              setSketchCursor(null);
            }}
            title={tr('2D-Skizze auf eine Konstruktionsebene zeichnen')}
            aria-pressed={tool === 'sketch'}
          >
            <PenTool size={14} />
          </button>
          <button
            className={`form-top-btn ${tool === 'face' ? 'on' : ''}`}
            onClick={() => {
              setTool('face');
              setSketchCursor(null);
            }}
            title={tr('Auf einer Fläche skizzieren')}
            aria-pressed={tool === 'face'}
          >
            <MousePointerSquareDashed size={14} />
          </button>
          <span className="form-sep" />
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
              </div>
            )}
          </div>
          <button
            className={`form-top-btn ${doc.grid ? 'on' : ''}`}
            onClick={() => patch({ grid: !doc.grid }, false)}
            title={tr('Raster anzeigen')}
            aria-pressed={doc.grid}
          >
            <Grid3x3 size={14} />
          </button>
          <button
            className={`form-top-btn ${doc.wireframe ? 'on' : ''}`}
            onClick={() => patch({ wireframe: !doc.wireframe }, false)}
            title={tr('Drahtgitter')}
            aria-pressed={doc.wireframe}
          >
            <Layers size={14} />
          </button>
          <span className="form-sep" />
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
      </header>

      <div className="form-body">
        <div className="form-view">
          <canvas
            ref={canvasRef}
            className={`form-canvas ${tool === 'sketch' ? 'sketch' : ''}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={finishDrag}
            onPointerCancel={() => {
              drag.current = null;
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
                  setTab('object');
                }
              }
              setContextMenu({ x: event.clientX, y: event.clientY });
            }}
            onDoubleClick={() => frame(selected)}
          />
          <span className="form-hint mono">
            {tool === 'face'
              ? tr('Klicke auf eine Fläche, um dort eine Skizze zu beginnen')
              : tool === 'sketch'
                ? tr('Skizze: Klick setzt Punkte · WASD: bewegen · Mittel: drehen · Rechts/Shift: verschieben')
                : tr('Linksklick: wählen · Strg+Klick: mehrere · Mittel: drehen · Rechts/Shift: verschieben · WASD: bewegen · Rad: zoomen')}
          </span>
          <div className="form-cube">
            <button
              className="form-cube-home"
              onClick={() => presetView(0.72, 0.55)}
              title={tr('Isometrie')}
              aria-label={tr('Isometrie')}
            >
              <Home size={10} />
            </button>
            <canvas
              ref={cubeRef}
              className="form-cube-canvas"
              width={92}
              height={92}
              title={tr('Ansicht über den Würfel wechseln')}
              onPointerDown={(event) => {
                const camera = cameraRef.current;
                if (!camera) return;
                const rect = event.currentTarget.getBoundingClientRect();
                const size = event.currentTarget.clientWidth || 92;
                const face = cubeFaceAt(
                  camera,
                  size,
                  event.clientX - rect.left,
                  event.clientY - rect.top,
                );
                if (!face) return;
                event.preventDefault();
                const view = viewForFace(face.normal);
                presetView(view.yaw, view.pitch);
              }}
            />
          </div>
          <div className="form-badges mono">
            <span>{doc.objects.length} {doc.objects.length === 1 ? tr('Objekt') : tr('Objekte')}</span>
            <span>{tris.length.toLocaleString('de-DE')} {tr('Dreiecke')}</span>
          </div>
          <div className="form-view-tools">
            <button className="form-view-btn" onClick={() => frame(selected)} title={tr('Einpassen (Doppelklick)')}>
              <Maximize2 size={13} />
            </button>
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
          </div>
        </div>

        {panelOpen && (
          <aside className="form-side">
            <div className="form-tabs">
              <button
                className={`form-tab ${tab === 'object' ? 'on' : ''}`}
                onClick={() => setTab('object')}
              >
                <Box size={12} /> {tr('Objekt')}
              </button>
              <button
                className={`form-tab ${tab === 'slicer' ? 'on' : ''}`}
                onClick={() => setTab('slicer')}
              >
                <Layers size={12} /> {tr('Slicer')}
                {sliceStale && <i className="form-dot" />}
              </button>
            </div>

            {tab === 'object' ? (
              <>
                <section className="form-section form-sketch-section">
                  <span className="form-section-title mono">{tr('2D-Skizze → 3D')}</span>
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
                  </div>
                  <NumberField
                    label={tr('Abstand')}
                    value={planeOffset}
                    step={5}
                    onChange={setSketchOffset}
                  />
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
                  <div className="form-chips">
                    {([
                      ['poly', 'Linie', PenTool],
                      ['circle', 'Kreis', Circle],
                      ['spline', 'Spline', Spline],
                    ] as const).map(([shape, label, Icon]) => (
                      <button
                        key={shape}
                        className={`form-chip ${tool === 'sketch' && sketchShape === shape ? 'on' : ''}`}
                        onClick={() => chooseSketchShape(shape)}
                        aria-pressed={tool === 'sketch' && sketchShape === shape}
                      >
                        <Icon size={12} /> {tr(label)}
                      </button>
                    ))}
                    {sketchShape === 'spline' && splineDraft.length > 0 && (
                      <button className="form-chip" onClick={finishSpline}>
                        {tr('Spline fertig')}
                      </button>
                    )}
                  </div>
                  <div className="form-inline-field">
                    <NumberField
                      label={tr('Radius')}
                      value={sketchRound}
                      min={1}
                      onChange={(value) => setSketchRound(Math.max(1, value))}
                    />
                  </div>
                  <div className="form-actions">
                    <button
                      className="form-action"
                      onClick={() => roundSketchCorners('round')}
                      disabled={(doc.sketch?.points.length ?? 0) < 3}
                    >
                      <Circle size={13} /> {tr('Ecken abrunden')}
                    </button>
                    <button
                      className="form-action"
                      onClick={() => roundSketchCorners('bevel')}
                      disabled={(doc.sketch?.points.length ?? 0) < 3}
                    >
                      <Scissors size={13} /> {tr('Ecken fasen')}
                    </button>
                  </div>
                  {circleDraft && (
                    <p className="form-empty mono">{tr('Klick setzt den Radius des Kreises.')}</p>
                  )}
                  {tool === 'sketch' ? (
                    <>
                      <p className="form-empty">
                        {tr('Klick setzt Punkte auf der aktiven Ebene (5-mm-Raster), Enter beendet die Skizze. Aus dem geschlossenen Umriss wird ein Körper.')}
                      </p>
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
                        {OPERATIONS.map((item) => {
                          const disabled = item.op !== 'new' && !extrudeTarget;
                          return (
                            <button
                              key={item.op}
                              className={`form-chip ${extrudeMode === item.op ? 'on' : ''}`}
                              disabled={disabled}
                              onClick={() => setExtrudeMode(item.op)}
                              title={
                                disabled
                                  ? tr('Zuerst ein Formteil auswählen')
                                  : tr('Extrusion mit dem gewählten Formteil verrechnen')
                              }
                              aria-pressed={extrudeMode === item.op}
                            >
                              {tr(item.label)}
                            </button>
                          );
                        })}
                      </div>
                      {extrudeMode !== 'new' && (
                        <p className="form-empty mono">
                          {tr('Ziel')}: {extrudeTarget ? extrudeTarget.name : tr('kein Formteil gewählt')}
                        </p>
                      )}
                      <button
                        className="form-slice-btn"
                        onClick={extrudeSketch}
                        disabled={!canExtrude}
                        title={tr('Geschlossene Skizze zu einem Körper extrudieren')}
                      >
                        <Layers size={14} /> {tr('Extrudieren')}
                      </button>
                    </>
                  ) : (
                    <>
                      <p className="form-empty">
                        {canExtrude
                          ? tr('Die Skizze ist bereit für eine 3D-Aktion.')
                          : tr('Zeichne zuerst einen geschlossenen Umriss auf der aktiven Ebene.')}
                      </p>
                      <div className="form-actions">
                        <button className="form-action" onClick={() => setTool('sketch')}>
                          <PenTool size={13} /> {tr('Skizze starten')}
                        </button>
                        {canExtrude && (
                          <button className="form-action" onClick={extrudeSketch}>
                            <Layers size={13} /> {tr('Extrudieren')}
                          </button>
                        )}
                      </div>
                    </>
                  )}
                  <div className="form-sketch-row mono">
                    <span>
                      {doc.sketches?.length ?? 0} {tr('gespeicherte Skizzen')}
                    </span>
                    <button className="form-mini" onClick={stashSketch} disabled={!canExtrude}>
                      {tr('Skizze merken')}
                    </button>
                  </div>
                  {!!doc.sketches?.length && (
                    <div className="form-stash">
                      {doc.sketches.map((item, index) => (
                        <div key={`${item.points.length}-${index}`} className="form-stash-row mono">
                          <span>
                            {tr('Skizze')} {index + 1} · {item.points.length} {tr('Punkte')} ·{' '}
                            {(item.plane ?? 'xy').toUpperCase()}
                          </span>
                          <button
                            className="form-mini"
                            onClick={() => removeStashedSketch(index)}
                            title={tr('Entfernen')}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="form-actions">
                    <button
                      className="form-action"
                      onClick={loftSaved}
                      disabled={(doc.sketches?.length ?? 0) < 2}
                      title={tr('Zwei gespeicherte Skizzen verbinden')}
                    >
                      <Combine size={13} /> {tr('Loft')}
                    </button>
                  </div>
                  <div className="form-chips">
                    {(['u', 'v'] as const).map((axis) => (
                      <button
                        key={axis}
                        className={`form-chip ${revolveAxis === axis ? 'on' : ''}`}
                        onClick={() => setRevolveAxis(axis)}
                        title={tr('Achse der Rotation')}
                        aria-pressed={revolveAxis === axis}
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
                  <button
                    className="form-slice-btn"
                    onClick={revolveActive}
                    disabled={!canExtrude}
                    title={tr('Skizze um ihre Achse rotieren')}
                  >
                    <Rotate3D size={14} /> {tr('Revolve')}
                  </button>
                </section>

                <section className="form-section">
                  <span className="form-section-title mono">{tr('Szene')}</span>
                  {doc.objects.length === 0 ? (
                    <p className="form-empty">{tr('Noch kein Objekt. Füge oben über + eine Form hinzu.')}</p>
                  ) : (
                    <div className="form-objects">
                      {doc.objects.map((object) => {
                        const Icon = KIND_ICON[object.kind];
                        return (
                          <button
                            key={object.id}
                            className={`form-object ${selection.includes(object.id) ? 'active' : ''}`}
                            onClick={(event) => {
                              if (event.ctrlKey || event.metaKey) toggleSelected(object.id);
                              else setSelectedId(object.id);
                              setTab('object');
                            }}
                          >
                            <Icon size={13} style={{ color: object.color }} />
                            <span>{object.name}</span>
                            {object.op && object.op !== 'new' && (
                              <i className="form-op mono">
                                {tr(object.op === 'join' ? 'Vereinigen' : 'Subtrahieren')}
                              </i>
                            )}
                            <em className="mono">
                              {Math.round(object.w)}×{Math.round(object.d)}×{Math.round(object.h)}
                            </em>
                          </button>
                        );
                      })}
                    </div>
                  )}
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
                        <button className="form-action" onClick={mirrorSelected}>
                          <FlipHorizontal2 size={13} /> {tr('Spiegeln')}
                        </button>
                        <button className="form-action" onClick={splitSelected}>
                          <Split size={13} /> {tr('Teilen')}
                        </button>
                      </div>
                      <p className="form-empty">
                        {tr('Rechtsklick auf der Fläche: Kopieren, Kombinieren, Teilen, Spiegeln, Runden und mehr.')}
                      </p>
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
                ) : (
                  <p className="form-empty">{tr('Klicke ein Objekt auf der Fläche an, um es zu bearbeiten.')}</p>
                )}
              </>
            ) : (
              <>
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
                      label={tr('Düse')}
                      value={slice.nozzle}
                      suffix="mm"
                      step={0.1}
                      min={0.1}
                      max={2}
                      onChange={(value) => {
                        patch({ slice: { ...slice, nozzle: clamp(value, 0.1, 2) } });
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
                    <NumberField
                      label={tr('Preis')}
                      value={slice.pricePerKg}
                      suffix="€/kg"
                      step={1}
                      min={0}
                      onChange={(value) => patch({ slice: { ...slice, pricePerKg: Math.max(0, value) } }, false)}
                    />
                  </div>
                  <label className="form-field wide">
                    <span>{tr('Material')}</span>
                    <select
                      value={slice.material}
                      onChange={(event) => {
                        patch({
                          slice: { ...slice, material: event.target.value as typeof slice.material },
                        });
                        setSliceStale(true);
                      }}
                    >
                      {(Object.keys(MATERIALS) as (keyof typeof MATERIALS)[]).map((name) => (
                        <option key={name} value={name}>
                          {MATERIALS[name].label}
                        </option>
                      ))}
                    </select>
                  </label>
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
              </>
            )}
          </aside>
        )}
      </div>

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          items={
            selected
              ? [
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
                    label: tr('Teilen'),
                    icon: <Split size={12} />,
                    onSelect: splitSelected,
                  },
                  {
                    id: 'mirror',
                    label: tr('Spiegeln'),
                    icon: <FlipHorizontal2 size={12} />,
                    onSelect: mirrorSelected,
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
                  ...doc.objects
                    .filter(
                      (object) =>
                        object.id !== selected.id && (!object.op || object.op === 'new'),
                    )
                    .map((object) => ({
                      id: `combine-${object.id}`,
                      label: `${tr('Kombinieren mit')} ${object.name}`,
                      icon: <Combine size={12} />,
                      onSelect: () => combineWith(object.id),
                    })),
                  {
                    id: 'loft',
                    label: tr('Loft aus zwei Skizzen'),
                    disabled: (doc.sketches?.length ?? 0) < 2,
                    onSelect: loftSaved,
                  },
                  {
                    id: 'revolve',
                    label: tr('Rotieren (Revolve)'),
                    disabled: !doc.sketch || doc.sketch.points.length < 3,
                    onSelect: revolveActive,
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
                    id: 'paste',
                    label: tr('Einfügen (Zwischenablage)'),
                    icon: <ClipboardPaste size={12} />,
                    onSelect: pasteClipboard,
                    disabled: !clipboard.current,
                  },
                  ...PRIMITIVES.map((primitive) => ({
                    id: `add-${primitive.kind}`,
                    label: `${tr('Hinzufügen')}: ${tr(primitive.label)}`,
                    onSelect: () => addObject(primitive.kind),
                  })),
                  {
                    id: 'frame-all',
                    label: tr('Alles einpassen'),
                    icon: <Maximize2 size={12} />,
                    onSelect: () => frame(null),
                  },
                  {
                    id: 'loft',
                    label: tr('Loft aus zwei Skizzen'),
                    disabled: (doc.sketches?.length ?? 0) < 2,
                    onSelect: loftSaved,
                  },
                  {
                    id: 'revolve',
                    label: tr('Rotieren (Revolve)'),
                    disabled: !doc.sketch || doc.sketch.points.length < 3,
                    onSelect: revolveActive,
                  },
                ]
          }
        />
      )}
    </div>
  );
}
