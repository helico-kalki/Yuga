/** Stroke pattern shared by docs elements, the canvas pen and the Pics brush. */
export type LineStyle = 'solid' | 'dashed' | 'dotted' | 'none';

export const LINE_STYLES: { value: LineStyle; label: string }[] = [
  { value: 'solid', label: 'durchgezogen' },
  { value: 'dashed', label: 'gestrichelt' },
  { value: 'dotted', label: 'gepunktet' },
];

/** Dash pattern in document pixels for a given stroke width. */
export function dashArray(style: LineStyle | undefined, width = 1.5): string | undefined {
  if (!style || style === 'solid' || style === 'none') return undefined;
  const w = Math.max(0.5, width);
  if (style === 'dotted') {
    return `${Math.max(0.8, w * 0.45)} ${Math.max(2.5, w * 2.4)}`;
  }
  return `${Math.max(5, w * 3.4)} ${Math.max(4, w * 2.4)}`;
}

/** Pattern in the coarse pixels of the Pics editor, for canvas dash arrays. */
export function picDash(style: LineStyle): number[] {
  return style === 'dashed' ? [12, 8] : style === 'dotted' ? [2, 7] : [];
}


/** Existing documents only carry `dashed`; treat that as a dashed line. */
export function lineStyleOf(el: { lineStyle?: LineStyle; dashed?: boolean }): LineStyle {
  if (el.lineStyle) return el.lineStyle;
  return el.dashed ? 'dashed' : 'solid';
}
