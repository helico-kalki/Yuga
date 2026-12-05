import { createFile, type WorkspaceFile } from '../lib/storage';
import { uid } from '../lib/utils';
import type { StageDeck, StageSlide } from './types';

export function emptySlide(): StageSlide {
  return { id: uid('sl_'), elements: [] };
}

export function createStageDeck(): StageDeck {
  return {
    version: 1,
    theme: 'signal',
    slides: [emptySlide()],
  };
}

export async function createStageFile(
  title = 'Unbenanntes Deck',
): Promise<WorkspaceFile<StageDeck>> {
  return createFile<StageDeck>({
    app: 'stage',
    name: title,
    kind: 'stage.deck',
    data: createStageDeck(),
    meta: { slides: 1, theme: 'signal' },
  });
}

export function deckExcerpt(deck: StageDeck, limit = 160): string {
  return deck.slides
    .flatMap((slide) => slide.elements)
    .filter((el) => el.type === 'note')
    .map((el) => el.text)
    .join(' · ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit);
}
