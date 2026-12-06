/**
 * Small chess engine for the Canvas "Schach" widget.
 *
 * Moves are stored as UCI-like strings (`e2e4`, `e7e8q`) on the widget, and the
 * position is replayed from the initial setup. That keeps documents portable
 * and lets undo/autosave work without serialising the whole board.
 */

export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface Piece {
  color: Color;
  type: PieceType;
}

export type Board = (Piece | null)[][];
export type Square = [number, number];

export interface Move {
  from: Square;
  to: Square;
  promotion?: PieceType;
  castle?: 'K' | 'Q';
  enPassant?: boolean;
}

export interface ChessState {
  board: Board;
  turn: Color;
  castling: { wk: boolean; wq: boolean; bk: boolean; bq: boolean };
  ep: Square | null;
}

const PIECE_POINTS: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

/** Material value both sides start with; captured points are the difference. */
export const STARTING_POINTS = 39;

const FILES = 'abcdefgh';
const INITIAL = [
  'rnbqkbnr',
  'pppppppp',
  '........',
  '........',
  '........',
  '........',
  'PPPPPPPP',
  'RNBQKBNR',
] as const;

const PIECES: Record<string, Piece> = {
  p: { color: 'b', type: 'p' },
  n: { color: 'b', type: 'n' },
  b: { color: 'b', type: 'b' },
  r: { color: 'b', type: 'r' },
  q: { color: 'b', type: 'q' },
  k: { color: 'b', type: 'k' },
  P: { color: 'w', type: 'p' },
  N: { color: 'w', type: 'n' },
  B: { color: 'w', type: 'b' },
  R: { color: 'w', type: 'r' },
  Q: { color: 'w', type: 'q' },
  K: { color: 'w', type: 'k' },
};

const other = (color: Color): Color => (color === 'w' ? 'b' : 'w');
const inside = (row: number, col: number) =>
  row >= 0 && row < 8 && col >= 0 && col < 8;
const cloneBoard = (board: Board): Board => board.map((row) => row.slice());

export const squareName = ([row, col]: Square) => `${FILES[col]}${8 - row}`;

export function parseSquare(name: string): Square | null {
  if (!/^[a-h][1-8]$/.test(name)) return null;
  return [8 - Number(name[1]), FILES.indexOf(name[0])];
}

export function moveKey(move: Move): string {
  return `${squareName(move.from)}${squareName(move.to)}${move.promotion ?? ''}`;
}

export function initialState(): ChessState {
  const board: Board = INITIAL.map((rank) =>
    [...rank].map((letter) => (letter === '.' ? null : PIECES[letter])),
  );
  return {
    board,
    turn: 'w',
    castling: { wk: true, wq: true, bk: true, bq: true },
    ep: null,
  };
}

export function materialPoints(board: Board, color: Color): number {
  let total = 0;
  for (const row of board) {
    for (const piece of row) {
      if (piece?.color === color) total += PIECE_POINTS[piece.type];
    }
  }
  return total;
}

export function findKing(board: Board, color: Color): Square | null {
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const piece = board[row][col];
      if (piece?.type === 'k' && piece.color === color) return [row, col];
    }
  }
  return null;
}

/** True when `square` is attacked by the given colour. */
export function isAttacked(board: Board, square: Square, by: Color): boolean {
  const [row, col] = square;
  const pawn = by === 'w' ? 1 : -1;
  for (const dc of [-1, 1]) {
    const piece = board[row + pawn]?.[col + dc];
    if (piece?.color === by && piece.type === 'p') return true;
  }
  const knight = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knight) {
    const piece = board[row + dr]?.[col + dc];
    if (piece?.color === by && piece.type === 'n') return true;
  }
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (!dr && !dc) continue;
      const piece = board[row + dr]?.[col + dc];
      if (piece?.color === by && piece.type === 'k') return true;
    }
  }
  const rays: [number, number, PieceType[]][] = [
    [-1, 0, ['r', 'q']],
    [1, 0, ['r', 'q']],
    [0, -1, ['r', 'q']],
    [0, 1, ['r', 'q']],
    [-1, -1, ['b', 'q']],
    [-1, 1, ['b', 'q']],
    [1, -1, ['b', 'q']],
    [1, 1, ['b', 'q']],
  ];
  for (const [dr, dc, types] of rays) {
    let r = row + dr;
    let c = col + dc;
    while (inside(r, c)) {
      const piece = board[r][c];
      if (piece) {
        if (piece.color === by && types.includes(piece.type)) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }
  return false;
}

function pseudoMoves(state: ChessState, from: Square): Move[] {
  const [row, col] = from;
  const piece = state.board[row]?.[col];
  if (!piece || piece.color !== state.turn) return [];
  const moves: Move[] = [];
  const add = (r: number, c: number, extra?: Partial<Move>) => {
    if (!inside(r, c)) return;
    const target = state.board[r][c];
    if (target?.color === piece.color) return;
    moves.push({ from, to: [r, c], ...extra });
  };
  const addSlide = (dr: number, dc: number) => {
    let r = row + dr;
    let c = col + dc;
    while (inside(r, c)) {
      const target = state.board[r][c];
      if (target?.color === piece.color) break;
      moves.push({ from, to: [r, c] });
      if (target) break;
      r += dr;
      c += dc;
    }
  };

  if (piece.type === 'p') {
    const dir = piece.color === 'w' ? -1 : 1;
    const start = piece.color === 'w' ? 6 : 1;
    const last = piece.color === 'w' ? 0 : 7;
    const one = row + dir;
    if (inside(one, col) && !state.board[one][col]) {
      moves.push({
        from,
        to: [one, col],
        ...(one === last ? { promotion: 'q' as PieceType } : {}),
      });
      const two = row + dir * 2;
      if (row === start && !state.board[two][col]) {
        moves.push({ from, to: [two, col] });
      }
    }
    for (const dc of [-1, 1]) {
      const r = row + dir;
      const c = col + dc;
      if (!inside(r, c)) continue;
      const target = state.board[r][c];
      if (target && target.color !== piece.color) {
        moves.push({
          from,
          to: [r, c],
          ...(r === last ? { promotion: 'q' as PieceType } : {}),
        });
      } else if (
        !target &&
        state.ep &&
        state.ep[0] === r &&
        state.ep[1] === c
      ) {
        moves.push({ from, to: [r, c], enPassant: true });
      }
    }
  } else if (piece.type === 'n') {
    for (const [dr, dc] of [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ]) {
      add(row + dr, col + dc);
    }
  } else if (piece.type === 'b') {
    for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) addSlide(dr, dc);
  } else if (piece.type === 'r') {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) addSlide(dr, dc);
  } else if (piece.type === 'q') {
    for (const [dr, dc] of [
      [-1, -1], [-1, 1], [1, -1], [1, 1],
      [-1, 0], [1, 0], [0, -1], [0, 1],
    ]) addSlide(dr, dc);
  } else {
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dr || dc) add(row + dr, col + dc);
      }
    }
    const enemy = other(piece.color);
    const home = piece.color === 'w' ? 7 : 0;
    const rights = piece.color === 'w' ? state.castling : {
      wk: state.castling.bk,
      wq: state.castling.bq,
    };
    if (row === home && col === 4 && !isAttacked(state.board, [row, 4], enemy)) {
      if (
        rights.wk &&
        !state.board[home][5] &&
        !state.board[home][6] &&
        state.board[home][7]?.type === 'r' &&
        state.board[home][7]?.color === piece.color &&
        !isAttacked(state.board, [home, 5], enemy) &&
        !isAttacked(state.board, [home, 6], enemy)
      ) {
        moves.push({ from, to: [home, 6], castle: 'K' });
      }
      if (
        rights.wq &&
        !state.board[home][1] &&
        !state.board[home][2] &&
        !state.board[home][3] &&
        state.board[home][0]?.type === 'r' &&
        state.board[home][0]?.color === piece.color &&
        !isAttacked(state.board, [home, 3], enemy) &&
        !isAttacked(state.board, [home, 2], enemy)
      ) {
        moves.push({ from, to: [home, 2], castle: 'Q' });
      }
    }
  }
  return moves;
}

/** Apply a pseudo-legal move and update turn, castling rights and en passant. */
export function applyMove(state: ChessState, move: Move): ChessState {
  const board = cloneBoard(state.board);
  const piece = board[move.from[0]][move.from[1]];
  if (!piece) return state;
  const [fr, fc] = move.from;
  const [tr, tc] = move.to;
  if (move.enPassant) board[fr][tc] = null;
  board[fr][fc] = null;
  board[tr][tc] = move.promotion
    ? { color: piece.color, type: move.promotion }
    : piece;
  if (move.castle) {
    const home = piece.color === 'w' ? 7 : 0;
    if (move.castle === 'K') {
      board[home][5] = board[home][7];
      board[home][7] = null;
    } else {
      board[home][3] = board[home][0];
      board[home][0] = null;
    }
  }
  const castling = { ...state.castling };
  if (piece.type === 'k') {
    if (piece.color === 'w') {
      castling.wk = false;
      castling.wq = false;
    } else {
      castling.bk = false;
      castling.bq = false;
    }
  }
  if (piece.type === 'r') {
    if (piece.color === 'w' && fr === 7 && fc === 0) castling.wq = false;
    if (piece.color === 'w' && fr === 7 && fc === 7) castling.wk = false;
    if (piece.color === 'b' && fr === 0 && fc === 0) castling.bq = false;
    if (piece.color === 'b' && fr === 0 && fc === 7) castling.bk = false;
  }
  for (const [row, col, key] of [
    [7, 0, 'wq'],
    [7, 7, 'wk'],
    [0, 0, 'bq'],
    [0, 7, 'bk'],
  ] as const) {
    if (tr === row && tc === col) castling[key] = false;
  }
  const ep =
    piece.type === 'p' && Math.abs(tr - fr) === 2
      ? [((fr + tr) / 2) as number, fc] as Square
      : null;
  return { board, turn: other(state.turn), castling, ep };
}

export function legalMoves(state: ChessState, from?: Square): Move[] {
  const moves: Move[] = [];
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const piece = state.board[row][col];
      if (piece?.color !== state.turn) continue;
      if (from && (from[0] !== row || from[1] !== col)) continue;
      for (const move of pseudoMoves(state, [row, col])) {
        const next = applyMove(state, move);
        const king = findKing(next.board, state.turn);
        if (king && !isAttacked(next.board, king, other(state.turn))) {
          moves.push(move);
        }
      }
    }
  }
  return moves;
}

export function replay(moves: string[]): ChessState {
  let state = initialState();
  for (const key of moves) {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(key)) break;
    const from = parseSquare(key.slice(0, 2));
    const to = parseSquare(key.slice(2, 4));
    if (!from || !to) break;
    const promotion = key[4] as PieceType | undefined;
    const move = legalMoves(state, from).find(
      (item) =>
        item.to[0] === to[0] &&
        item.to[1] === to[1] &&
        item.promotion === promotion,
    );
    if (!move) break;
    state = applyMove(state, move);
  }
  return state;
}

export interface ChessStatus {
  over: boolean;
  check: boolean;
  checkmate: boolean;
  stalemate: boolean;
}

export function status(state: ChessState): ChessStatus {
  const check = (() => {
    const king = findKing(state.board, state.turn);
    return !!king && isAttacked(state.board, king, other(state.turn));
  })();
  const moves = legalMoves(state).length;
  return {
    over: moves === 0,
    check,
    checkmate: moves === 0 && check,
    stalemate: moves === 0 && !check,
  };
}
