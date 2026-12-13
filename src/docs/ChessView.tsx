import { useEffect, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { tr } from '../lib/i18n';
import { useDocStore } from './store';
import { ChessPieceIcon } from './ChessPieces';
import type { WidgetElement } from './types';
import {
  findKing,
  legalMoves,
  materialPoints,
  moveKey,
  parseSquare,
  replay,
  status,
  STARTING_POINTS,
  type Square,
} from './chess';

const DEFAULT_CLOCK = 300;
const EMPTY: string[] = [];

const sameSquare = (a: Square | null, b: Square) =>
  !!a && a[0] === b[0] && a[1] === b[1];

const clockText = (seconds: number) => {
  const total = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

/** Palette surface decides whether the chess board uses its light or dark set. */
const isDarkColor = (value: string) => {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return true;
  const hex = match[1];
  const parts =
    hex.length === 3
      ? [...hex].map((character) => parseInt(character + character, 16))
      : [hex.slice(0, 2), hex.slice(2, 4), hex.slice(4, 6)].map((part) =>
          parseInt(part, 16),
        );
  const [r, g, b] = parts;
  return (r * 299 + g * 587 + b * 114) / 1000 < 128;
};

export function ChessView({
  el,
  onPatch,
}: {
  el: WidgetElement;
  onPatch?: (patch: Partial<WidgetElement>) => void;
}) {
  const moves = el.chessMoves ?? EMPTY;
  const state = useMemo(() => replay(moves), [moves]);
  const info = useMemo(() => status(state), [state]);
  const [selected, setSelected] = useState<Square | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const legal = useMemo(
    () => (selected ? legalMoves(state, selected) : []),
    [state, selected],
  );

  const timeControl = el.chessTimeControl ?? DEFAULT_CLOCK;
  const whiteBase = el.chessWhiteTime ?? timeControl;
  const blackBase = el.chessBlackTime ?? timeControl;
  const running = !!el.chessRunning && !info.over;
  const clockStart = el.chessClockAt || now;
  const elapsed = running ? Math.max(0, (now - clockStart) / 1000) : 0;
  const whiteLeft = Math.max(
    0,
    whiteBase - (running && state.turn === 'w' ? elapsed : 0),
  );
  const blackLeft = Math.max(
    0,
    blackBase - (running && state.turn === 'b' ? elapsed : 0),
  );
  const timedOut = whiteLeft <= 0 || blackLeft <= 0;
  const gameOver = info.over || timedOut;

  const whitePoints = STARTING_POINTS - materialPoints(state.board, 'b');
  const blackPoints = STARTING_POINTS - materialPoints(state.board, 'w');

  useEffect(() => {
    if (!el.chessRunning || info.over || timedOut) return;
    const timer = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(timer);
  }, [el.chessRunning, el.chessClockAt, info.over, timedOut]);

  useEffect(() => {
    setSelected(null);
  }, [moves.length]);

  const commit = (patch: Partial<WidgetElement>) => {
    if (onPatch) onPatch(patch);
    else useDocStore.getState().updateElement(el.id, patch);
  };

  const reset = () => {
    setSelected(null);
    setNow(Date.now());
    commit({
      chessMoves: [],
      chessWhiteTime: timeControl,
      chessBlackTime: timeControl,
      chessClockAt: 0,
      chessRunning: false,
    });
  };

  const clocksAfterMove = () => {
    const stamp = Date.now();
    const used = el.chessRunning
      ? Math.max(0, (stamp - (el.chessClockAt || stamp)) / 1000)
      : 0;
    let white = whiteBase;
    let black = blackBase;
    if (el.chessRunning && state.turn === 'w') white = Math.max(0, white - used);
    if (el.chessRunning && state.turn === 'b') black = Math.max(0, black - used);
    return { white, black, stamp };
  };

  const clickSquare = (square: Square) => {
    if (gameOver) return;
    if (selected) {
      const move = legal.find(
        (item) => item.to[0] === square[0] && item.to[1] === square[1],
      );
      if (move) {
        const clock = clocksAfterMove();
        if (clock.white <= 0 || clock.black <= 0) {
          setNow(clock.stamp);
          return;
        }
        setSelected(null);
        setNow(clock.stamp);
        commit({
          chessMoves: [...moves, moveKey(move)],
          chessWhiteTime: clock.white,
          chessBlackTime: clock.black,
          chessClockAt: clock.stamp,
          chessRunning: true,
        });
        return;
      }
    }
    const piece = state.board[square[0]][square[1]];
    if (piece?.color === state.turn) setSelected(square);
    else setSelected(null);
  };

  const last = moves.length ? moves[moves.length - 1] : null;
  const lastFrom = last ? parseSquare(last.slice(0, 2)) : null;
  const lastTo = last ? parseSquare(last.slice(2, 4)) : null;
  const king = info.check ? findKing(state.board, state.turn) : null;
  const statusText = timedOut
    ? tr('Zeit abgelaufen')
    : info.checkmate
      ? tr('Schachmatt')
      : info.stalemate
        ? tr('Patt')
        : info.check
          ? tr('Schach!')
          : state.turn === 'w'
            ? tr('Weiß am Zug')
            : tr('Schwarz am Zug');
  const sides = [
    {
      color: 'b' as const,
      name: tr('Schwarz'),
      points: blackPoints,
      left: blackLeft,
    },
    {
      color: 'w' as const,
      name: tr('Weiß'),
      points: whitePoints,
      left: whiteLeft,
    },
  ];

  const tone = isDarkColor(el.fill) ? 'dark' : 'light';

  return (
    <div className="w-chess" data-tone={tone} data-widget-hit>
      <div className="w-chess-hud">
        {sides.map((side) => (
          <div
            key={side.color}
            className={[
              'w-chess-side',
              side.color,
              state.turn === side.color ? 'on' : '',
              side.left <= 0 ? 'out' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            <span className={`w-chess-side-dot ${side.color}`} />
            <span className="w-chess-side-name">{side.name}</span>
            <span className="w-chess-side-points" title={tr('Punkte')}>
              {side.points}
              <em>P</em>
            </span>
            <span className="w-chess-clock">{clockText(side.left)}</span>
          </div>
        ))}
      </div>
      <div className="w-chess-bar">
        <span
          className={`w-chess-status${info.check ? ' check' : ''}${
            timedOut ? ' out' : ''
          }`}
        >
          {statusText}
        </span>
        <button
          type="button"
          className="w-chess-reset"
          onClick={reset}
          title={tr('Neu starten')}
          aria-label={tr('Neu starten')}
        >
          <RotateCcw size={12} />
        </button>
      </div>
      <div className="w-chess-board">
        {state.board.map((row, r) =>
          row.map((piece, c) => {
            const square: Square = [r, c];
            const isSelected = sameSquare(selected, square);
            const target = legal.some(
              (move) => move.to[0] === r && move.to[1] === c,
            );
            const capture = target && !!piece;
            const isLast =
              (lastFrom && sameSquare(lastFrom, square)) ||
              (lastTo && sameSquare(lastTo, square));
            const isCheckKing = !!king && sameSquare(king, square);
            return (
              <button
                key={`${r}-${c}`}
                type="button"
                className={[
                  'w-chess-sq',
                  (r + c) % 2 ? 'dark' : 'light',
                  isSelected ? 'sel' : '',
                  isLast ? 'last' : '',
                  isCheckKing ? 'check' : '',
                  target ? 'target' : '',
                  capture ? 'capture' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => clickSquare(square)}
                aria-label={`${'abcdefgh'[c]}${8 - r}`}
              >
                {piece && (
                  <span className={`w-chess-piece ${piece.color}`}>
                    <ChessPieceIcon type={piece.type} />
                  </span>
                )}
                {target && <span className="w-chess-hint" />}
              </button>
            );
          }),
        )}
      </div>
    </div>
  );
}
