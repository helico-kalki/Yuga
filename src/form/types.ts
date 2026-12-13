/** Model document of the Form app: a small CAD scene plus slicer settings. */

export type FormPrimitive =
  | 'box'
  | 'cylinder'
  | 'sphere'
  | 'cone'
  | 'extrude'
  | 'mesh'
  | 'sketch';

/** Triangle mesh of an arbitrary body, stored around the object pivot. */
export interface FormMeshData {
  verts: { x: number; y: number; z: number }[];
  tris: [number, number, number][];
  /** Extent the vertices were built with; w/d/h scale relative to this. */
  base: { w: number; d: number; h: number };
}

/** Chamfer style of a box: soft round or a single flat cut. */
export type BevelMode = 'round' | 'bevel';

export interface SketchPoint {
  x: number;
  y: number;
}

/** Construction plane a sketch lives on: build plate, front or side plane. */
export type SketchPlane = 'xy' | 'xz' | 'yz';

/** Arbitrary work plane, e.g. on the planar face of an existing body. */
export interface FormPlaneFrame {
  /** World-space point the plane passes through. */
  origin: { x: number; y: number; z: number };
  /** In-plane axes and outward normal, all unit vectors in world space. */
  u: { x: number; y: number; z: number };
  v: { x: number; y: number; z: number };
  n: { x: number; y: number; z: number };
}

/** How a body combines with the form part that is already there. */
export type FormOp = 'new' | 'join' | 'cut';

/** A 2D profile drawn on a construction plane, ready for a 3D action. */
export interface FormSketch {
  points: SketchPoint[];
  /** Clicked points of a spline; only these are drawn as nodes. */
  controls?: SketchPoint[];
  /** Plane the points live on; defaults to the build plate. */
  plane?: SketchPlane;
  /** Distance of the plane from the origin along its normal. */
  offset?: number;
  /** Face the sketch was drawn on; overrides plane and offset. */
  frame?: FormPlaneFrame;
  /** Closed profiles become a single face; open ones stay as sketch lines. */
  closed?: boolean;
}

/** A sketch is a container; points, lines and shapes live inside it. */
export interface SketchGroup {
  id: string;
  name: string;
  /** Hidden sketches do not draw their points, lines and shapes. */
  hidden?: boolean;
}

export interface FormObject {
  id: string;
  kind: FormPrimitive;
  name: string;
  /** Position of the base centre in millimetres. */
  x: number;
  y: number;
  z: number;
  /** Rotation in degrees around the base centre. */
  rx: number;
  ry: number;
  rz: number;
  /** Bounding size in millimetres. For round shapes w is the diameter. */
  w: number;
  d: number;
  h: number;
  color: string;
  /** Extrusion or sketch: 2D profile relative to the object origin. */
  profile?: SketchPoint[];
  /** Sketch profile: true when the points form one closed shape. */
  closed?: boolean;
  /** Sketch that holds this point, line or shape. */
  sketchId?: string;
  /** Plane the extrusion grows out of; defaults to the build plate. */
  plane?: SketchPlane;
  /** Arbitrary face frame the extrusion grows out of. */
  frame?: FormPlaneFrame;
  /** Extrusion grows from the plate down and up instead of only upwards. */
  centered?: boolean;
  /** Body operation; `join` adds to the target body, `cut` subtracts from it. */
  op?: FormOp;
  /** Id of the body this extrusion joins or cuts. */
  target?: string;
  /** Arbitrary body built by combine, split, mirror, loft or revolve. */
  mesh?: FormMeshData;
  /** Edge treatment radius in millimetres (boxes and sketch profiles). */
  bevel?: number;
  bevelMode?: BevelMode;
  /** Box edges (0–11) that receive the bevel; empty/undefined means all edges. */
  bevelEdges?: number[];
}

export interface FormCamera {
  /** Horizontal and vertical angle in radians, distance in millimetres. */
  yaw: number;
  pitch: number;
  distance: number;
  tx: number;
  ty: number;
  tz: number;
  /** Flat projection, so cube-face views read as 2D drawings. */
  ortho?: boolean;
}

export type FormMaterial = 'PLA' | 'PETG' | 'ABS';

/** Infill shapes offered by the slicer. */
export type FormInfillPattern =
  | 'lines'
  | 'grid'
  | 'cross'
  | 'triangles'
  | 'concentric'
  | 'gyroid'
  | 'lightning'
  | 'none';

export interface FormSliceSettings {
  /** Nozzle height: the thickness of one printed layer. */
  layerHeight: number;
  /** Nozzle width: the line width of one printed path. */
  nozzleWidth: number;
  infill: number;
  infillPattern: FormInfillPattern;
  /** Solid outlines around every layer. */
  wallLoops: number;
  /** Solid layers on top and bottom of the part. */
  topLayers: number;
  bottomLayers: number;
  /** Overhang support structures. */
  supports: boolean;
  /** Overhang angle in degrees that still prints without support. */
  supportAngle: number;
  material: FormMaterial;
  pricePerKg: number;
}

export interface FormDoc {
  version: 1;
  objects: FormObject[];
  /** Profile currently being drawn on a construction plane (2D sketch). */
  sketch?: FormSketch | null;
  /** Visible construction planes. */
  planes: Record<SketchPlane, boolean>;
  /** Plane new sketch points land on. */
  sketchPlane: SketchPlane;
  /** Height of the active sketch plane above the origin in millimetres. */
  sketchOffset: number;
  /** Face frame chosen with the surface-sketch tool; overrides the plane. */
  workFrame?: FormPlaneFrame | null;
  /** Profiles kept for loft, revolve and repeated extrudes. */
  sketches?: FormSketch[];
  /** Sketches that hold points, lines and shapes in the scene. */
  sketchGroups?: SketchGroup[];
  camera: FormCamera;
  grid: boolean;
  wireframe: boolean;
  slice: FormSliceSettings;
}
