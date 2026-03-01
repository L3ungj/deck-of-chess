// Re-export shared costs so existing imports keep working
export { CardType, CARD_COSTS, getCardCosts, getCardPlayType, needsBoardPlacement, isChessPiece } from '../../shared/costs';
import { CardType, CARD_COSTS, getCardCosts } from '../../shared/costs';

/** Map chess.js single-char piece symbols to CardType. */
export const CHESS_SYMBOL_TO_CARD_TYPE: Record<string, CardType> = {
  p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king',
};

/** Map CardType to chess.js single-char piece symbols. */
export const CARD_TYPE_TO_CHESS_SYMBOL: Record<string, string> = {
  pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k',
};

export interface CardInHand {
  id: string; // unique identifier for this card instance
  cardType: CardType;
  played?: boolean; // true when card has been used this turn (stays visible but disabled)
}

export interface MarketCard {
  id: string;
  cardType: CardType;
  buyCost: number;
  playCost: number;
}

export interface PlayerDeckState {
  deck: CardInHand[];
  hand: CardInHand[];
  discard: CardInHand[];
  stonedCards: CardInHand[];
  gold: number;
  safeGold: number;
}

/** Total available gold (regular + safe). */
export function totalGold(ds: PlayerDeckState): number {
  return ds.gold + ds.safeGold;
}

/** Spend gold, depleting regular gold first, then safe gold. */
export function spendGold(ds: PlayerDeckState, amount: number): void {
  if (amount <= ds.gold) {
    ds.gold -= amount;
  } else {
    const remainder = amount - ds.gold;
    ds.gold = 0;
    ds.safeGold -= remainder;
  }
}

export interface MarketState {
  slots: (MarketCard | null)[]; // 5 visible market slots
  deck: MarketCard[];           // market draw pile
}

// Create the initial 3-card player deck: 1 King + 2 Pawns
export function createInitialDeck(playerColor: 'w' | 'b'): CardInHand[] {
  const prefix = playerColor;
  const deck: CardInHand[] = [
    { id: `${prefix}-king-0`, cardType: 'king' },
    { id: `${prefix}-pawn-0`, cardType: 'pawn' },
    { id: `${prefix}-pawn-1`, cardType: 'pawn' },
    { id: `${prefix}-goldmine-0`, cardType: 'goldmine' },
  ];
  return shuffleDeck(deck);
}

// Create the shared market deck (pieces + spell cards players can buy)
export function createMarketDeck(): MarketCard[] {
  const deck: MarketCard[] = [];
  let id = 0;

  const addCard = (cardType: CardType, count: number) => {
    const costs = CARD_COSTS[cardType];
    if (costs.buy < 0) return;
    for (let i = 0; i < count; i++) {
      deck.push({
        id: `market-${cardType}-${id++}`,
        cardType,
        buyCost: costs.buy,
        playCost: costs.play,
      });
    }
  };

  addCard('pawn',   16);
  addCard('knight',  8);
  addCard('bishop',  8);
  addCard('rook',    8);
  addCard('queen',   4);
  addCard('recapture', 4);
  addCard('clone', 4);
  addCard('invincibility', 4);
  addCard('petrify', 4);
  addCard('goldmine', 6);
  addCard('stoneritual', 2);

  return shuffleDeck(deck) as MarketCard[];
}

// Fill empty market slots from the market deck
export function refillMarket(market: MarketState): void {
  for (let i = 0; i < market.slots.length; i++) {
    if (market.slots[i] === null && market.deck.length > 0) {
      market.slots[i] = market.deck.pop()!;
    }
  }
}

// Shuffle a deck using Fisher-Yates algorithm
export function shuffleDeck(deck: CardInHand[]): CardInHand[] {
  const shuffled = [...deck];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

// Draw cards from deck, reshuffling discard if needed
export function drawCards(
  deck: CardInHand[],
  discard: CardInHand[],
  count: number
): {
  newDeck: CardInHand[];
  newDiscard: CardInHand[];
  drawnCards: CardInHand[];
} {
  const drawnCards: CardInHand[] = [];
  let currentDeck = [...deck];
  let currentDiscard = [...discard];

  for (let i = 0; i < count; i++) {
    // If deck is empty, reshuffle discard pile
    if (currentDeck.length === 0) {
      if (currentDiscard.length === 0) {
        // No cards left at all
        break;
      }
      currentDeck = shuffleDeck(currentDiscard);
      currentDiscard = [];
    }

    // Draw a card
    const card = currentDeck.pop();
    if (card) {
      drawnCards.push(card);
    }
  }

  return {
    newDeck: currentDeck,
    newDiscard: currentDiscard,
    drawnCards,
  };
}
