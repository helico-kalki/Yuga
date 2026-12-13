import type { ShadowOptions } from './shadow';
import type { OutlineOptions } from './OutlineDialog';
import type { GradientStyle } from './gradients';

/** Canvas blend modes offered for each layer. */
export type LayerBlendMode =
  | 'source-over'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'color-burn'
  | 'hard-light'
  | 'soft-light'
  | 'difference'
  | 'exclusion'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity'
  | 'xor';

export interface PicsLayer {
  id: string;
  name: string;
  /** Data URL of the layer image; empty for the base layer and blank layers. */
  src: string;
  visible: boolean;
  opacity: number;
  /** How the layer blends with everything below it. */
  mode?: LayerBlendMode;
}

export interface PicsToolSettings {
  tool?: 'select' | 'wand' | 'node' | 'shape' | 'text' | 'brush' | 'eraser' | 'clone' | 'picker' | 'fill' | 'gradient';
  selKind?: 'rect' | 'ellipse' | 'lasso' | 'mask' | 'path';
  nodeMode?: 'straight' | 'spline' | 'bezier';
  selCombine?: 'replace' | 'add' | 'subtract' | 'cut' | 'xor';
  selMove?: 'selection' | 'pixels';
  wandTolerance?: number;
  fillTolerance?: number;
  color1?: string;
  color2?: string;
  size?: number;
  opacity?: number;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  shapeKind?: 'rect' | 'ellipse' | 'triangle' | 'rightTriangle' | 'line';
  /** Older documents only knew a solid or linear shape fill. */
  shapeFill?: 'solid' | 'gradient';
  gradientStyle?: GradientStyle;
  capStyle?: 'round' | 'flat';
  pressure?: boolean;
  filled?: boolean;
  corner?: number;
  arrowEnd?: boolean;
  brushStyle?: 'round' | 'soft';
  toolSmooth?: boolean;
  pixelGrid?: boolean;
  rulers?: boolean;
  textFont?: string;
  textSize?: number;
  textBold?: boolean;
}

/** Last-used values of effect dialogs, kept with the document. */
export interface PicsEffectSettings {
  filters?: Record<string, Record<string, number>>;
  shadow?: ShadowOptions;
  outline?: OutlineOptions;
}

export interface PicsSettings {
  tool?: PicsToolSettings;
  effects?: PicsEffectSettings;
}

export interface PicsDoc {
  version: 1;
  /** Data URL of the source image. Empty until the user picks one. */
  src: string;
  width: number;
  height: number;
  rotate: 0 | 90 | 180 | 270;
  flipX: boolean;
  flipY: boolean;
  brightness: number;
  contrast: number;
  saturation: number;
  blur: number;
  grayscale: number;
  sepia: number;
  /** Combined adjustments (Kalki): channel offsets and temperature/tint, −100…100. */
  red: number;
  blue: number;
  yellow: number;
  temp: number;
  tint: number;
  /** Image layers, including the original picture as the `base` layer. */
  layers?: PicsLayer[];
  /** Set when the original background layer was deleted. */
  baseRemoved?: boolean;
  /** Tool and effect options remembered per document. */
  settings?: PicsSettings;
}

export const PICS_DEFAULTS = {
  brightness: 1,
  contrast: 1,
  saturation: 1,
  blur: 0,
  grayscale: 0,
  sepia: 0,
  red: 0,
  blue: 0,
  yellow: 0,
  temp: 0,
  tint: 0,
} as const;
