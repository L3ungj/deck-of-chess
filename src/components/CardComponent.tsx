'use client';

import Image from 'next/image';
import { CardInHand } from '@/types/card';
import { getCardDisplay } from '@/cards/pieces';
import { Coins } from 'lucide-react';

interface CardComponentProps {
  card: CardInHand;
  onClick?: () => void;
  onRightClick?: () => void;
  selected?: boolean;
  disabled?: boolean;
  stoned?: boolean;
}

export function CardComponent({ card, onClick, onRightClick, selected, disabled, stoned }: CardComponentProps) {
  // Look up the full card details from the card type (works for pieces and spells)
  const displayCard = getCardDisplay(card.cardType);

  return (
    <div
      onClick={disabled ? undefined : onClick}
      onContextMenu={onRightClick ? (e: React.MouseEvent) => { e.preventDefault(); onRightClick(); } : undefined}
      className={`
       relative w-24 h-32 rounded-lg border-2 transition-all cursor-pointer
        ${selected 
          ? 'border-primary shadow-lg shadow-primary/50 -translate-y-2' 
          : stoned
            ? 'border-zinc-400 dark:border-zinc-500'
            : 'border-zinc-300 dark:border-zinc-700 hover:-translate-y-1'
        }
        ${disabled 
          ? 'opacity-50 cursor-not-allowed' 
          : stoned
            ? 'hover:border-zinc-500 dark:hover:border-zinc-400 hover:-translate-y-1'
            : 'hover:border-zinc-400 dark:hover:border-zinc-600 hover:-translate-y-1'
        }
        ${stoned
          ? 'bg-gradient-to-br from-zinc-200 to-zinc-300 dark:from-zinc-700 dark:to-zinc-800'
          : 'bg-white dark:bg-zinc-800'
        }
        p-2 flex flex-col items-center justify-between
      `}
    >
      {/* Card name */}
      <div className={`text-xs font-semibold uppercase text-center ${stoned ? 'text-zinc-600 dark:text-zinc-300' : 'text-zinc-900 dark:text-zinc-50'}`}>
        {displayCard.name}
      </div>

      {/* Card image */}
      <div className="flex-1 flex items-center justify-center">
        <Image 
          src={displayCard.image} 
          alt={displayCard.name}
          width={48}
          height={48}
          className={`w-12 h-12 ${stoned ? 'opacity-70' : ''}`}
        />
      </div>

      {/* Cost / Stoned label */}
      {stoned ? (
        <div className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400 uppercase">
          Stoned
        </div>
      ) : displayCard.playCost >= 0 ? (
        <div className="flex items-center gap-1 text-xs font-bold">
          <Coins className="w-3 h-3 text-yellow-600 dark:text-yellow-400" />
          <span className="text-yellow-700 dark:text-yellow-300">{displayCard.playCost}</span>
        </div>
      ) : null}
    </div>
  );
}
