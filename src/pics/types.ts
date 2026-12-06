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
  /** Data URL of the layer image, drawn above the base picture. */
  src: string;
  visible: boolean;
  opacity: number;
  /** How the layer blends with everything below it. */
  mode?: LayerBlendMode;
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
  /** Plain image layers above the base bitmap. */
  layers?: PicsLayer[];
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
