/**
 * Minimal FEN parser for the client side.
 * Only needs to store a FEN and look up pieces by square —
 * all game logic lives on the server.
 */

export interface Piece {
  type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k' | 'g';
  color: 'w' | 'b';
}

export class FenParser {
  private board: (Piece | null)[][];

  constructor(fen?: string) {
    this.board = this.empty();
    if (fen) this.load(fen);
  }

  load(fen: string): void {
    this.board = this.empty();
    const rows = fen.split(' ')[0].split('/');
    for (let r = 0; r < 8; r++) {
      let c = 0;
      for (const ch of rows[r]) {
        if (ch >= '1' && ch <= '8') {
          c += parseInt(ch, 10);
        } else {
          const color: 'w' | 'b' = ch === ch.toUpperCase() ? 'w' : 'b';
          this.board[r][c] = { type: ch.toLowerCase() as Piece['type'], color };
          c++;
        }
      }
    }
  }

  get(square: string): Piece | null {
    const col = square.charCodeAt(0) - 97;
    const row = 8 - parseInt(square[1], 10);
    if (row < 0 || row > 7 || col < 0 || col > 7) return null;
    return this.board[row][col];
  }

  private empty(): (Piece | null)[][] {
    return Array.from({ length: 8 }, () => Array<Piece | null>(8).fill(null));
  }
}
