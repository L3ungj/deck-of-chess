'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Play, Users } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';

export default function Home() {
  const router = useRouter();
  const [joinRoomId, setJoinRoomId] = useState('');

  const createNewGame = () => {
    // Generate a random room ID (6 characters)
    const roomId = Math.random().toString(36).substring(2, 8).toUpperCase();
    router.push(`/game/${roomId}`);
  };

  const joinGame = (e: React.FormEvent) => {
    e.preventDefault();
    if (joinRoomId.trim()) {
      router.push(`/game/${joinRoomId.trim().toUpperCase()}`);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-zinc-50 to-zinc-100 dark:from-zinc-950 dark:to-black px-4">
      {/* Theme toggle */}
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <main className="w-full max-w-md space-y-8">
        {/* Title */}
        <div className="text-center space-y-2">
          <h1 className="text-5xl font-bold text-zinc-900 dark:text-zinc-50">
            ♟️ Deck of Chess
          </h1>
          <p className="text-lg text-zinc-600 dark:text-zinc-400">
            Real-time multiplayer chess
          </p>
        </div>

        {/* Actions */}
        <div className="space-y-4">
          {/* Create New Game */}
          <button
            onClick={createNewGame}
            className="w-full flex items-center justify-center gap-3 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 text-white dark:text-zinc-900 font-semibold py-4 px-6 rounded-xl transition-all shadow-lg hover:shadow-xl transform hover:-translate-y-0.5"
          >
            <Play className="w-5 h-5" />
            Create New Game
          </button>

          {/* Divider */}
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-zinc-300 dark:border-zinc-700"></div>
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="px-4 bg-gradient-to-br from-zinc-50 to-zinc-100 dark:from-zinc-950 dark:to-black text-zinc-500 dark:text-zinc-400">
                or
              </span>
            </div>
          </div>

          {/* Join Game */}
          <form onSubmit={joinGame} className="space-y-3">
            <input
              type="text"
              value={joinRoomId}
              onChange={(e) => setJoinRoomId(e.target.value)}
              placeholder="Enter room code"
              className="w-full px-4 py-3 rounded-lg border-2 border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-500 dark:focus:ring-zinc-400 font-mono text-center uppercase"
              maxLength={6}
            />
            <button
              type="submit"
              className="w-full flex items-center justify-center gap-3 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 font-semibold py-4 px-6 rounded-xl border-2 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-600 transition-all hover:shadow-lg transform hover:-translate-y-0.5"
            >
              <Users className="w-5 h-5" />
              Join Game
            </button>
          </form>
        </div>

        {/* Footer */}
        <div className="text-center text-sm text-zinc-500 dark:text-zinc-500 pt-8">
          <p>Share the room code with your opponent to play</p>
        </div>
      </main>
    </div>
  );
}
