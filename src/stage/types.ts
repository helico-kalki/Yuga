import type { GitaElement } from '../gita/types';

/** Stage slides live in a fixed 16:9 coordinate space. */
export const SLIDE_W = 1280;
export const SLIDE_H = 720;

export interface StageSlide {
  id: string;
  elements: GitaElement[];
  /** Optional override of the deck background. */
  background?: string;
  /** Speaker notes, never shown to the audience. */
  notes?: string;
}

export interface StageDeck {
  version: 1;
  /** Palette id used for background, ink and accent. */
  theme: string;
  slides: StageSlide[];
  /** Optional custom deck title shown in the presenter corner. */
  title?: string;
}
