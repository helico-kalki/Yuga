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
}

export const PICS_DEFAULTS = {
  brightness: 1,
  contrast: 1,
  saturation: 1,
  blur: 0,
  grayscale: 0,
  sepia: 0,
} as const;
