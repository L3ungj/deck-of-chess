/**
 * Lightweight custom chess engine for "Capture the King" variant.
 *
 * Rules enforced:
 *  - Piece-specific pseudo-legal movement (no check / pin validation)
 *  - No castling, en passant, or promotion
 *  - Win by capturing the opponent's king
 *
 * API mirrors a subset of chess.js so the rest of the codebase
 * needs only minimal changes.
 */

export type Color = 'w' | 'b';
export type PieceSymbol = 'p' | 'n' | 'b' | 'r' | 'q' | 'k' | 'g';
export type Square = string; // algebraic, e.g. 'a1', 'e4'

export interface Piece {
  type: PieceSymbol;
  color: Color;
}

export interface MoveResult {
  from: string;
  to: string;
  piece: PieceSymbol;
  color: Color;
  captured?: PieceSymbol;
}

// ── Helpers ──────────────────────────────────────────────────────────

function sqToIndex(sq: string): [number, number] {
  const col = sq.charCodeAt(0) - 97; // 'a' = 0
  const row = 8 - parseInt(sq[1], 10); // rank 8 → row 0
  return [row, col];
}

function indexToSq(row: number, col: number): string {
  return String.fromCharCode(97 + col) + (8 - row).toString();
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

// ── Engine ───────────────────────────────────────────────────────────

export class ChessEngine {
  private grid: (Piece | null)[][];
  private turn: Color;
  private halfmoveClock: number;
  private fullmoveNumber: number;

  constructor(fen?: string) {
    this.grid = this.empty();
    this.turn = 'w';
    this.halfmoveClock = 0;
    this.fullmoveNumber = 1;
    if (fen) this.load(fen);
  }

  // ── FEN ──────────────────────────────────────────────────────────

  load(fen: string): void {
    this.grid = this.empty();
    const parts = fen.split(' ');
    const rows = parts[0].split('/');

    for (let r = 0; r < 8; r++) {
      let c = 0;
      for (const ch of rows[r]) {
        if (ch >= '1' && ch <= '8') {
          c += parseInt(ch, 10);
        } else {
          const color: Color = ch === ch.toUpperCase() ? 'w' : 'b';
          this.grid[r][c] = { type: ch.toLowerCase() as PieceSymbol, color };
          c++;
        }
      }
    }

    this.turn = (parts[1] || 'w') as Color;
    // parts[2] castling – ignored
    // parts[3] en passant – ignored
    this.halfmoveClock = parseInt(parts[4] || '0', 10);
    this.fullmoveNumber = parseInt(parts[5] || '1', 10);
  }

  fen(): string {
    const rows: string[] = [];
    for (let r = 0; r < 8; r++) {
      let row = '';
      let gap = 0;
      for (let c = 0; c < 8; c++) {
        const p = this.grid[r][c];
        if (!p) {
          gap++;
        } else {
          if (gap) { row += gap; gap = 0; }
          row += p.color === 'w' ? p.type.toUpperCase() : p.type;
        }
      }
      if (gap) row += gap;
      rows.push(row);
    }
    return `${rows.join('/')} ${this.turn} - - ${this.halfmoveClock} ${this.fullmoveNumber}`;
  }

  // ── Piece access ─────────────────────────────────────────────────

  get(square: Square): Piece | null {
    const [r, c] = sqToIndex(square);
    if (!inBounds(r, c)) return null;
    return this.grid[r][c] ? { ...this.grid[r][c]! } : null;
  }

  put(piece: Piece, square: Square): boolean {
    const [r, c] = sqToIndex(square);
    if (!inBounds(r, c)) return false;
    this.grid[r][c] = { ...piece };
    return true;
  }

  remove(square: Square): Piece | null {
    const [r, c] = sqToIndex(square);
    if (!inBounds(r, c)) return null;
    const p = this.grid[r][c];
    this.grid[r][c] = null;
    return p;
  }

  // ── Turn management ──────────────────────────────────────────────

  setTurn(color: Color): void {
    this.turn = color;
  }

  getTurn(): Color {
    return this.turn;
  }

  // ── Board snapshot (matches chess.js .board() shape) ─────────────
  // Returns 8×8 array: board()[row][col], row 0 = rank 8.

  board(): (Piece | null)[][] {
    return this.grid.map(row => row.map(p => (p ? { ...p } : null)));
  }

  // ── Move generation (pseudo-legal, no check awareness) ──────────

  legalMoves(square: Square): string[] {
    const piece = this.get(square);
    if (!piece || piece.color !== this.turn) return [];

    const [row, col] = sqToIndex(square);
    const targets: string[] = [];

    switch (piece.type) {
      case 'p': this.pawnTargets(row, col, piece.color, targets); break;
      case 'n': this.knightTargets(row, col, piece.color, targets); break;
      case 'b': this.slideTargets(row, col, piece.color, DIAG, targets); break;
      case 'r': this.slideTargets(row, col, piece.color, ORTH, targets); break;
      case 'q': this.slideTargets(row, col, piece.color, ALL8, targets); break;
      case 'k': this.kingTargets(row, col, piece.color, targets); break;
    }

    return targets;
  }

  // ── Move execution ───────────────────────────────────────────────

  move(input: { from: string; to: string; promotion?: string }): MoveResult | null {
    const piece = this.get(input.from);
    if (!piece || piece.color !== this.turn) return null;

    const moves = this.legalMoves(input.from);
    if (!moves.includes(input.to)) return null;

    const [fr, fc] = sqToIndex(input.from);
    const [tr, tc] = sqToIndex(input.to);
    const captured = this.grid[tr][tc];

    // Execute
    this.grid[tr][tc] = this.grid[fr][fc];
    this.grid[fr][fc] = null;

    // Clocks
    if (piece.type === 'p' || captured) {
      this.halfmoveClock = 0;
    } else {
      this.halfmoveClock++;
    }
    if (this.turn === 'b') this.fullmoveNumber++;

    // Flip turn
    this.turn = this.turn === 'w' ? 'b' : 'w';

    return {
      from: input.from,
      to: input.to,
      piece: piece.type,
      color: piece.color,
      captured: captured?.type,
    };
  }

  // ── Private helpers ──────────────────────────────────────────────

  private empty(): (Piece | null)[][] {
    return Array.from({ length: 8 }, () => Array<Piece | null>(8).fill(null));
  }

  private canLandOn(r: number, c: number, color: Color): boolean {
    if (!inBounds(r, c)) return false;
    const t = this.grid[r][c];
    return !t || t.color !== color;
  }

  // Pawn: forward 1 (or 2 from home rank), diagonal capture. No en passant / promotion.
  private pawnTargets(row: number, col: number, color: Color, out: string[]): void {
    const dir = color === 'w' ? -1 : 1;
    const home = color === 'w' ? 6 : 1;

    // Forward 1
    const r1 = row + dir;
    if (inBounds(r1, col) && !this.grid[r1][col]) {
      out.push(indexToSq(r1, col));
      // Forward 2 from home rank
      const r2 = row + 2 * dir;
      if (row === home && inBounds(r2, col) && !this.grid[r2][col]) {
        out.push(indexToSq(r2, col));
      }
    }

    // Diagonal captures
    for (const dc of [-1, 1]) {
      const nc = col + dc;
      if (inBounds(r1, nc)) {
        const t = this.grid[r1][nc];
        if (t && t.color !== color) out.push(indexToSq(r1, nc));
      }
    }
  }

  private knightTargets(row: number, col: number, color: Color, out: string[]): void {
    for (const [dr, dc] of KNIGHT) {
      const nr = row + dr, nc = col + dc;
      if (this.canLandOn(nr, nc, color)) out.push(indexToSq(nr, nc));
    }
  }

  private slideTargets(
    row: number, col: number, color: Color,
    dirs: readonly (readonly [number, number])[], out: string[],
  ): void {
    for (const [dr, dc] of dirs) {
      let nr = row + dr, nc = col + dc;
      while (inBounds(nr, nc)) {
        const t = this.grid[nr][nc];
        if (!t) {
          out.push(indexToSq(nr, nc));
        } else {
          if (t.color !== color) out.push(indexToSq(nr, nc));
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  }

  private kingTargets(row: number, col: number, color: Color, out: string[]): void {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = row + dr, nc = col + dc;
        if (this.canLandOn(nr, nc, color)) out.push(indexToSq(nr, nc));
      }
    }
  }
}

// Direction tables
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const;
const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;
const ALL8 = [...DIAG, ...ORTH] as const;
const KNIGHT = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2],
  [1, -2], [1, 2], [2, -1], [2, 1],
] as const;
