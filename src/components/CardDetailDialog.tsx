'use client';

import Image from 'next/image';
import { CardType } from '@/types/card';
import { getCardDisplay } from '@/cards/pieces';
import { Coins, X } from 'lucide-react';
import { useEffect } from 'react';

const PIECE_MOVEMENT: Record<string, string> = {
  pawn: 'Moves forward one square (or two from its starting rank). Captures diagonally.',
  knight: 'Moves in an L-shape: two squares in one direction and one square perpendicular. Can jump over other pieces.',
  bishop: 'Slides diagonally any number of squares.',
  rook: 'Slides horizontally or vertically any number of squares.',
  queen: 'Slides horizontally, vertically, or diagonally any number of squares.',
  king: 'Moves one square in any direction. Capture the opponent\'s king to win!',
};

interface CardDetailDialogProps {
  cardType: CardType;
  onClose: () => void;
}

export function CardDetailDialog({ cardType, onClose }: CardDetailDialogProps) {
  const displayCard = getCardDisplay(cardType);
  const movementDesc = PIECE_MOVEMENT[cardType];

  // Close on Escape key
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-72 bg-white dark:bg-zinc-800 rounded-xl border-2 border-zinc-200 dark:border-zinc-700 shadow-2xl p-6 flex flex-col items-center gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close button */}
        <button
          onClick={onClose}
          className="absolute top-3 right-3 p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Card name */}
        <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-50 uppercase tracking-wide">
          {displayCard.name}
        </h2>

        {/* Card image */}
        <div className="w-24 h-24 flex items-center justify-center">
          <Image
            src={displayCard.image}
            alt={displayCard.name}
            width={96}
            height={96}
            className="w-24 h-24"
          />
        </div>

        {/* Description */}
        <p className="text-sm text-zinc-600 dark:text-zinc-400 text-center">
          {displayCard.description}
        </p>

        {/* Movement rules (piece cards only) */}
        {movementDesc && (
          <p className="text-xs text-zinc-500 dark:text-zinc-500 text-center italic">
            {movementDesc}
          </p>
        )}

        {/* Costs */}
        <div className="flex items-center gap-4 pt-2 border-t border-zinc-200 dark:border-zinc-700 w-full justify-center flex-wrap">
          {displayCard.playCost >= 0 && (
            <div className="flex items-center gap-1 text-sm">
              <Coins className="w-4 h-4 text-yellow-500" />
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">Play: {displayCard.playCost}</span>
            </div>
          )}
          <div className="flex items-center gap-1 text-sm">
            <Coins className="w-4 h-4 text-amber-500" />
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">Buy: {displayCard.buyCost === -1 ? '—' : displayCard.buyCost}</span>
          </div>
          <div className="flex items-center gap-1 text-sm">
            <Coins className="w-4 h-4 text-orange-500" />
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">Stone: {displayCard.stoneCost}</span>
          </div>
          {displayCard.convertValue >= 0 && (
            <div className="flex items-center gap-1 text-sm">
              <Coins className="w-4 h-4 text-green-500" />
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">Convert: +{displayCard.convertValue}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
