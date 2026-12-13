import { lineHead, lineHeadSize } from './geometry';
import type { LineHeadKind } from './types';

export function LineHead({
  x,
  y,
  angle,
  width,
  kind,
  color,
}: {
  x: number;
  y: number;
  angle: number;
  width: number;
  kind?: LineHeadKind;
  color: string;
}) {
  const head = lineHead(x, y, angle, lineHeadSize(width), kind ?? 'triangle', width);
  return (
    <path
      d={head.d}
      fill={head.fill ? color : 'none'}
      stroke={head.fill ? undefined : color}
      strokeWidth={head.fill ? undefined : head.strokeWidth}
      strokeLinecap={head.linecap}
      strokeLinejoin="round"
    />
  );
}
