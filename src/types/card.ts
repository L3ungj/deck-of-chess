import { StaticImageData } from "next/image";
export type { CardType, CardPlayType } from '@shared/costs';
import { CardType } from '@shared/costs';

export interface Card {
    name: string;
    description: string;
    image: StaticImageData;
    type: 'drag' | 'apply';
    buyCost: number;
    playCost: number;   // -1 = cannot be played normally
    stoneCost: number;
    convertValue: number; // -1 = cannot be converted
}

export interface CardInHand {
  id: string; // unique identifier for this card instance
  cardType: CardType;
  played?: boolean; // true when card has been used this turn (stays visible but disabled)
}

export interface MarketSlot {
  id: string;
  cardType: CardType;
  buyCost: number;
  playCost: number;
}
