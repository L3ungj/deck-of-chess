import { Card } from "@/types/card";
import { CARD_COSTS, CardType } from "@shared/costs";
import { SPELL_CARDS } from "@/cards/spells";
import pawnImage from "@/assets/Chess_plt45.svg";
import knightImage from "@/assets/Chess_nlt45.svg";
import bishopImage from "@/assets/Chess_blt45.svg";
import rookImage from "@/assets/Chess_rlt45.svg";
import queenImage from "@/assets/Chess_qlt45.svg";
import kingImage from "@/assets/Chess_klt45.svg";

const C_PAWN : Card = {
    name: "Pawn",
    description: "Move a pawn.",
    image: pawnImage,
    type: "drag",
    buyCost: CARD_COSTS.pawn.buy,
    playCost: CARD_COSTS.pawn.play,
    stoneCost: CARD_COSTS.pawn.stone,
    convertValue: CARD_COSTS.pawn.convert,
};

const C_KNIGHT : Card = {
    name: "Knight",
    description: "Move a knight.",
    image: knightImage,
    type: "drag",
    buyCost: CARD_COSTS.knight.buy,
    playCost: CARD_COSTS.knight.play,
    stoneCost: CARD_COSTS.knight.stone,
    convertValue: CARD_COSTS.knight.convert,
};

const C_BISHOP : Card = {
    name: "Bishop",
    description: "Move a bishop.",
    image: bishopImage,
    type: "drag",
    buyCost: CARD_COSTS.bishop.buy,
    playCost: CARD_COSTS.bishop.play,
    stoneCost: CARD_COSTS.bishop.stone,
    convertValue: CARD_COSTS.bishop.convert,
};

const C_ROOK : Card = {
    name: "Rook",
    description: "Move a rook.",
    image: rookImage,
    type: "drag",
    buyCost: CARD_COSTS.rook.buy,
    playCost: CARD_COSTS.rook.play,
    stoneCost: CARD_COSTS.rook.stone,
    convertValue: CARD_COSTS.rook.convert,
};

const C_QUEEN : Card = {
    name: "Queen",
    description: "Move a queen.",
    image: queenImage,
    type: "drag",
    buyCost: CARD_COSTS.queen.buy,
    playCost: CARD_COSTS.queen.play,
    stoneCost: CARD_COSTS.queen.stone,
    convertValue: CARD_COSTS.queen.convert,
};

const C_KING : Card = {
    name: "King",
    description: "Move a king.",
    image: kingImage,
    type: "drag",
    buyCost: CARD_COSTS.king.buy,
    playCost: CARD_COSTS.king.play,
    stoneCost: CARD_COSTS.king.stone,
    convertValue: CARD_COSTS.king.convert,
};

export const PIECE_CARDS: Record<string, Card> = {
    pawn: C_PAWN,
    knight: C_KNIGHT,
    bishop: C_BISHOP,
    rook: C_ROOK,
    queen: C_QUEEN,
    king: C_KING,
};

/**
 * Unified lookup: get display Card for any CardType.
 */
export function getCardDisplay(ct: CardType): Card {
  if (ct in PIECE_CARDS) return PIECE_CARDS[ct];
  if (ct in SPELL_CARDS) return SPELL_CARDS[ct];
  throw new Error(`Unknown card type: ${ct}`);
}

export { C_PAWN, C_KNIGHT, C_BISHOP, C_ROOK, C_QUEEN, C_KING };
