/**
 * Single source of truth for card types and costs.
 * Imported by both the server (server/src/) and the client (src/).
 */

/** Union of all card types. */
export type CardType = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king' | 'recapture' | 'clone' | 'invincibility' | 'petrify' | 'goldmine' | 'stoneritual';

/** Cost & placement structure for every card type. maxPlacement = 8 when the card places a piece on the board after buying, 0 otherwise. */
export const CARD_COSTS: Record<CardType, { play: number; buy: number; stone: number; convert: number; maxPlacement: number }> = {
  pawn:          { play: 0, buy: 1, stone: 2, convert: 0, maxPlacement: 8 },
  knight:        { play: 2, buy: 3, stone: 6, convert: 1, maxPlacement: 8 },
  bishop:        { play: 2, buy: 3, stone: 6, convert: 1, maxPlacement: 8 },
  rook:          { play: 3, buy: 5, stone: 10, convert: 2, maxPlacement: 8 },
  queen:         { play: 4, buy: 9, stone: 12, convert: 3, maxPlacement: 8 },
  king:          { play: 2, buy: 4, stone: 6, convert: 1, maxPlacement: 8 },
  goldmine:      { play: 0, buy: 5, stone: 10, convert: 1, maxPlacement: 8 },
  // spells
  recapture:     { play: 2, buy: 5, stone: 6, convert: 1, maxPlacement: 0 },
  clone:         { play: 8, buy: 5, stone: 12, convert: 1, maxPlacement: 0 },
  invincibility: { play: 3, buy: 5, stone: 12, convert: 1, maxPlacement: 0 },
  petrify:       { play: 3, buy: 5, stone: 12, convert: 1, maxPlacement: 0 },
  stoneritual:   { play: -1, buy: 5, stone: 6, convert: 1, maxPlacement: 0 },
};

// ── Card play type (how the card is played on the board) ──
export type CardPlayType = 'drag' | 'apply';

/**
 * Maps every CardType to its play type:
 * - 'drag'  → played by dragging/moving a piece (piece movement cards + recapture)
 * - 'apply' → played by clicking a target square (clone, invincibility, petrify, goldmine)
 */
export const CARD_PLAY_TYPES: Record<CardType, CardPlayType> = {
  pawn: 'drag',
  knight: 'drag',
  bishop: 'drag',
  rook: 'drag',
  queen: 'drag',
  king: 'drag',
  recapture: 'drag',
  clone: 'apply',
  invincibility: 'apply',
  petrify: 'apply',
  goldmine: 'apply',
  stoneritual: 'apply',
};

/** Get the play type for a card type */
export function getCardPlayType(ct: CardType): CardPlayType {
  return CARD_PLAY_TYPES[ct];
}

/** Whether buying this card type requires choosing a board square for placement */
export function needsBoardPlacement(ct: CardType): boolean {
  return CARD_COSTS[ct].maxPlacement > 0;
}

/** Whether a card type represents a standard chess piece (drag-playable + placed on board) */
export function isChessPiece(ct: CardType): boolean {
  return CARD_COSTS[ct].maxPlacement > 0 && CARD_PLAY_TYPES[ct] === 'drag';
}

/** Look up costs for any CardType. */
export function getCardCosts(ct: CardType): { play: number; buy: number; stone: number; convert: number; maxPlacement: number } {
  return CARD_COSTS[ct];
}
