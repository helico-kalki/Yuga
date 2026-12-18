import { useId, type ReactNode } from 'react';
import type { PieceType } from './chess';

const base = (x = 17, width = 30) => (
  <path
    d={`M${x + 2} 50h${width - 4}c2 0 3 2 3 4v1.5c0 1.7-1.3 3-3 3H${x + 2}c-1.7 0-3-1.3-3-3V54c0-2 1-4 3-4z`}
  />
);

/** Chunky silhouettes with thick comic outlines; shading is added above. */
const bodies: Record<PieceType, ReactNode> = {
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
      <path d="M19 12h6v5h5v-5h5v5h5v-5h5v13H19z" />
      <path d="M22 25h20l-1.5 6h-17z" />
      <path d="M23.5 31c-3.5 5-5.5 10-6 19h29c-.5-9-2.5-14-6-19z" />
      {base(14, 36)}
    </>
  ),
  n: (
    <>
      {/* Knight silhouette adapted from Tabler Icons (MIT). */}
      <g transform="scale(2.6667)" strokeWidth="1.15">
        <path d="m8.959 1.99l-.147.028l-.115.029a1 1 0 0 0-.646 1.27L8.8 5.562L5.985 7.297a2 2 0 0 0-.655 2.751l.089.133A2 2 0 0 0 7.033 11l1.563-.001l-1.614 4.674A1 1 0 0 0 7.927 17h7.961a1 1 0 0 0 1-.978l.112-5c0-3.827-1.555-6.878-4.67-7.966l-2.399-.83l-.375-.121l-.258-.074L9.163 2l-.101-.013l-.055-.001zM18 18H6a1 1 0 0 0-1 1a2 2 0 0 0 2 2h10a2 2 0 0 0 1.987-1.768l.011-.174A1 1 0 0 0 18 18" />
      </g>
    </>
  ),
  b: (
    <>
      <circle cx="32" cy="9.5" r="5" />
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
      <path d="M28.5 6h7v5h4.5v6h-4.5v4h-7v-4H24v-6h4.5z" />
      <path d="M17 21h30l-3 12-3 7H23l-3-7z" />
      <path d="M23 40h18l-2 10H25z" />
      {base(17, 30)}
    </>
  ),
};

/** Flat cel-shading on the right side of each piece. */
const shades: Record<PieceType, ReactNode> = {
  p: (
    <>
      <path d="M34 34c4 4 6.5 9 7 16h7.5c-.8-6.5-3.3-11.5-7.8-16z" />
      <path d="M28 28h12l-1.3 3.5H29z" />
      <path d="M37 50h7c2 0 3 2 3 4v1.5c0 1.7-1.3 3-3 3H37z" />
    </>
  ),
  r: (
    <>
      <path d="M40 12h5v13h-5z" />
      <path d="M32 25h10l-1.5 6H32z" />
      <path d="M34 31c3.5 5 5.5 10 6 19h6.5c-.5-9-2.5-14-6-19z" />
      <path d="M40 50h8c2 0 3 2 3 4v1.5c0 1.7-1.3 3-3 3h-8z" />
    </>
  ),
  n: <path d="M31 0h33v64H28c5-8 5-18 1-28 3-10 4-22 2-36z" />,
  b: (
    <>
      <path d="M32 14c8 4 13 14 11 24l-1.2 5H34l1.5-5c1.5-8 0-17-3.5-24z" />
      <path d="M34 41h7l-1.3 9H34z" />
      <path d="M37 50h8c2 0 3 2 3 4v1.5c0 1.7-1.3 3-3 3h-8z" />
    </>
  ),
  q: (
    <>
      <path d="M42 26l6-6-3 21H34l2-8z" />
      <path d="M34 41h7l-2 9h-5z" />
      <path d="M37 50h8c2 0 3 2 3 4v1.5c0 1.7-1.3 3-3 3h-8z" />
    </>
  ),
  k: (
    <>
      <path d="M32 6h3.5v5H40v6h-4.5v4H32z" />
      <path d="M34 21h13l-3 12-3 7h-6l1-7z" />
      <path d="M34 40h7l-2 10h-5z" />
      <path d="M37 50h8c2 0 3 2 3 4v1.5c0 1.7-1.3 3-3 3h-8z" />
    </>
  ),
};

/** Solid highlight patches and comic details on the lit side. */
const shines: Record<PieceType, ReactNode> = {
  p: (
    <>
      <circle cx="29" cy="12.5" r="2.6" />
      <path d="M25.5 39c1.8-2.3 3.7-4 5.8-5.2l1.4 2.2c-2 1.2-3.6 2.8-5 4.8z" />
      <rect x="22" y="52" width="8" height="2.6" rx="1.3" />
    </>
  ),
  r: (
    <>
      <rect x="21" y="14" width="4" height="9" rx="1.5" />
      <path d="M21 38c1.5-3 3.2-5.2 5.5-6.8l1.4 2.1c-2 1.4-3.6 3.3-4.8 5.8z" />
      <rect x="20" y="52" width="9" height="2.6" rx="1.3" />
    </>
  ),
  n: <path d="M22 20c1-4 4-7 8-9 1.5 3 .5 6-2 8-2 1.5-4 3.5-5 6z" />,
  b: (
    <>
      <circle cx="30.5" cy="7.8" r="2.2" />
      <path d="M26 24c1-4 3-7 5.5-9l1.8 2.2c-2.2 2-3.8 4.6-4.8 8z" />
      <rect x="22" y="52" width="8" height="2.6" rx="1.3" />
    </>
  ),
  q: (
    <>
      <path d="M21 28l3-3 2-7 1 5-2 13h-4z" />
      <path d="M25 43l4-3 1 2-4 3z" />
      <rect x="22" y="52" width="8" height="2.6" rx="1.3" />
    </>
  ),
  k: (
    <>
      <rect x="29.5" y="7.5" width="2" height="8" rx="1" />
      <rect x="20" y="25" width="4.2" height="10" rx="2" />
      <rect x="22" y="52" width="8" height="2.6" rx="1.3" />
    </>
  ),
};

export function ChessPieceIcon({ type }: { type: PieceType }) {
  const clipId = `chess-knight-${useId().replace(/:/g, '')}`;
  const clip = type === 'n' ? `url(#${clipId})` : undefined;
  return (
    <svg
      className="w-chess-glyph"
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
    >
      {type === 'n' && (
        <defs>
          <clipPath id={clipId}>
            <path
              transform="scale(2.6667)"
              d="m8.959 1.99l-.147.028l-.115.029a1 1 0 0 0-.646 1.27L8.8 5.562L5.985 7.297a2 2 0 0 0-.655 2.751l.089.133A2 2 0 0 0 7.033 11l1.563-.001l-1.614 4.674A1 1 0 0 0 7.927 17h7.961a1 1 0 0 0 1-.978l.112-5c0-3.827-1.555-6.878-4.67-7.966l-2.399-.83l-.375-.121l-.258-.074L9.163 2l-.101-.013l-.055-.001zM18 18H6a1 1 0 0 0-1 1a2 2 0 0 0 2 2h10a2 2 0 0 0 1.987-1.768l.011-.174A1 1 0 0 0 18 18"
            />
          </clipPath>
        </defs>
      )}
      {/* Offset silhouette gives each piece a solid 3D side. */}
      <g
        transform="translate(1.8 2.2)"
        fill="#000"
        fillOpacity="0.16"
        stroke="#000"
        strokeOpacity="0.22"
        strokeWidth="2.6"
        strokeLinejoin="round"
      >
        {bodies[type]}
      </g>
      <g
        fill="currentColor"
        stroke="#111111"
        strokeOpacity="0.55"
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        {bodies[type]}
      </g>
      <g fill="#000" fillOpacity="0.13" clipPath={clip}>
        {shades[type]}
      </g>
      <g fill="#fff" fillOpacity="0.24" clipPath={clip}>
        {shines[type]}
      </g>
    </svg>
  );
}
