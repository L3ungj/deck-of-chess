'use client';

import { MarketSlot } from '@/types/card';
import { getCardDisplay } from '@/cards/pieces';
import { Coins } from 'lucide-react';

interface MarketSlotComponentProps {
  slot: MarketSlot;
  selected: boolean;
  canAfford: boolean;
  disabled: boolean;
  onClick: () => void;
  onRightClick: () => void;
}

export function MarketSlotComponent({
  slot,
  selected,
  canAfford,
  disabled,
  onClick,
  onRightClick,
}: MarketSlotComponentProps) {
  const displayCard = getCardDisplay(slot.cardType);

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      onClick={disabled ? undefined : onClick}
      onContextMenu={(e: React.MouseEvent) => { e.preventDefault(); onRightClick(); }}
      aria-disabled={disabled}
      className={`w-full flex items-center gap-3 p-2 rounded-lg border-2 transition-all
        ${selected
          ? 'bg-amber-200 dark:bg-amber-900/50 border-amber-500 dark:border-amber-400 ring-2 ring-amber-400 dark:ring-amber-500 cursor-pointer'
          : canAfford
            ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700 hover:border-amber-500 dark:hover:border-amber-500 cursor-pointer'
            : 'bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 opacity-60 cursor-not-allowed'
        }`}
    >
      <div className="w-10 h-10 flex-shrink-0 bg-white dark:bg-zinc-800 rounded border border-zinc-200 dark:border-zinc-600 flex items-center justify-center overflow-hidden">
        {displayCard && (
          <img
            src={displayCard.image.src}
            alt={displayCard.name}
            className="w-8 h-8 object-contain"
          />
        )}
      </div>
      <div className="flex-1 text-left">
        <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-50 capitalize">
          {displayCard.name}
        </div>
        {slot.playCost >= 0 && (
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            Play cost: {slot.playCost}
          </div>
        )}
      </div>
      <div className="flex items-center gap-1 px-2 py-1 bg-yellow-100 dark:bg-yellow-900/40 rounded text-sm font-bold text-yellow-700 dark:text-yellow-300">
        <Coins className="w-3.5 h-3.5" />
        {slot.buyCost}
      </div>
    </div>
  );
}
