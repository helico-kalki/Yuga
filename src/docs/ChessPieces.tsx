import { useId, type ReactNode } from 'react';
import type { PieceType } from './chess';

const base = (x = 17, width = 30) => (
  <path
    d={`M${x + 2} 50h${width - 4}c2 0 3 2 3 4v1.5c0 1.7-1.3 3-3 3H${x + 2}c-1.7 0-3-1.3-3-3V54c0-2 1-4 3-4z`}
  />
);

const shapes: Record<PieceType, ReactNode> = {
  p: (
    <>
      <circle cx="32" cy="15.5" r="8.5" />
      <path d="M27 23h10v6H27z" />
      <path d="M24 28h16l-2.5 7h-11z" />
      <path d="M25.5 34c-4.5 5-7 9.5-8 16h29c-1-6.5-3.5-11-8-16z" />
      {base(18, 28)}
    </>
  ),
  r: (
    <>
      <path d="M15 10h8v7h6v-7h6v7h6v-7h8v17H15z" />
      <path d="M22 27h20l-1.5 6h-17z" />
      <path d="M23.5 33c-3.5 5-5.5 10-6 17h29c-.5-7-2.5-12-6-17z" />
      {base(14, 36)}
    </>
  ),
  n: (
    <>
      {/* Knight silhouette adapted from Tabler Icons (MIT). */}
      <g transform="scale(2.6667)" stroke="none">
        <path d="m8.959 1.99l-.147.028l-.115.029a1 1 0 0 0-.646 1.27L8.8 5.562L5.985 7.297a2 2 0 0 0-.655 2.751l.089.133A2 2 0 0 0 7.033 11l1.563-.001l-1.614 4.674A1 1 0 0 0 7.927 17h7.961a1 1 0 0 0 1-.978l.112-5c0-3.827-1.555-6.878-4.67-7.966l-2.399-.83l-.375-.121l-.258-.074L9.163 2l-.101-.013l-.055-.001zM18 18H6a1 1 0 0 0-1 1a2 2 0 0 0 2 2h10a2 2 0 0 0 1.987-1.768l.011-.174A1 1 0 0 0 18 18" />
      </g>
    </>
  ),
  b: (
    <>
      <circle cx="32" cy="10.5" r="3.5" />
      <path d="M32 14c-8 4-13 14-11 24l2 5h18l2-5c2-10-3-20-11-24z" />
      <path d="M23 41h18l-2 9H25z" />
      {base(17, 30)}
    </>
  ),
  q: (
    <>
      <path d="M16 20l6 6 4-12 4 12 2-15 2 15 4-12 4 12 6-6-3 21H19z" />
      <circle cx="16" cy="19" r="3" />
      <circle cx="26" cy="13" r="3" />
      <circle cx="32" cy="7.5" r="3" />
      <circle cx="38" cy="13" r="3" />
      <circle cx="48" cy="19" r="3" />
      <path d="M23 41h18l-2 9H25z" />
      {base(17, 30)}
    </>
  ),
  k: (
    <>
      <path d="M29 8h6v5h4v5h-4v4h-6v-4h-4v-5h4z" />
      <path d="M20 24h24l-2 9-3 6H25l-3-6z" />
      <path d="M23 39h18l-2 11H25z" />
      {base(17, 30)}
    </>
  ),
};

export function ChessPieceIcon({ type }: { type: PieceType }) {
  const gradientId = `chess-piece-${useId().replace(/:/g, '')}`;
  return (
    <svg
      className="w-chess-glyph"
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={gradientId} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.36" />
          <stop offset="0.3" stopColor="currentColor" />
          <stop offset="0.76" stopColor="currentColor" />
          <stop offset="1" stopColor="#000" stopOpacity="0.3" />
        </linearGradient>
      </defs>
      <g
        fill={`url(#${gradientId})`}
        stroke="#000"
        strokeOpacity="0.14"
        strokeWidth="0.8"
        strokeLinejoin="round"
      >
        {shapes[type]}
      </g>
    </svg>
  );
}
