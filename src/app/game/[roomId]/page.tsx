'use client';

import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Image from 'next/image';
import { Chessboard, ChessboardOptions, PieceDropHandlerArgs, PieceRenderObject, SquareHandlerArgs, SquareRenderer, defaultPieces } from 'react-chessboard';
import { FenParser } from '@/lib/fen-utils';
import { io, Socket } from 'socket.io-client';
import { Copy, Check, Clock, User, AlertCircle, Home, Coins, HelpCircle, Lock, ChevronLeft, ChevronRight, X, RefreshCw, Cuboid } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { CardComponent } from '@/components/CardComponent';
import { CardDetailDialog } from '@/components/CardDetailDialog';
import { MarketSlotComponent } from '@/components/MarketSlotComponent';
import { CardInHand, MarketSlot, CardType } from '@/types/card';
import { getCardDisplay } from '@/cards/pieces';
import { isChessPiece, getCardPlayType, needsBoardPlacement } from '@shared/costs';
import SpellInvincibility from '@/assets/Spell_invincibility.svg';
import SpellPetrify from '@/assets/Spell_petrify.svg';
import SpellStoneRitual from '@/assets/Spell_stoneritual.svg';
import WhiteGoldmine from '@/assets/wgt.svg';
import BlackGoldmine from '@/assets/bgt.svg';
import HelpMove from '@/assets/help/move.png';
import HelpMarket from '@/assets/help/market.png';
import HelpStone from '@/assets/help/stone.png';
import HelpConvert from '@/assets/help/convert.png';
import HelpSafe from '@/assets/help/safe.png';
import HelpRitual from '@/assets/help/ritual.png';

type PlayerColor = 'w' | 'b';
type GameStatus = 'waiting' | 'active' | 'ended';
type TurnPhase = 'draw' | 'play';

interface GameState {
  fen: string;
  currentTurn: PlayerColor;
  playerColor: PlayerColor | null;
  moveHistory: string[];
  gameStatus: GameStatus;
  turnStartTime: number;
  winner?: 'white' | 'black' | 'draw';
  opponentConnected: boolean;
  turnPhase: TurnPhase;
  // Deck state
  hand: CardInHand[];
  gold: number;
  safeGold: number;
  deckSize: number;
  discardSize: number;
  stonedCards: CardInHand[];
  // Opponent deck state
  opponentHand: CardInHand[];
  opponentHandSize: number;
  opponentGold: number;
  opponentSafeGold: number;
  opponentDeckSize: number;
  opponentDiscardSize: number;
  opponentStonedCards: CardInHand[];
  // Market
  marketSlots: (MarketSlot | null)[];
  marketDeckSize: number;
  // Piece types already moved this turn
  playedPieceTypes: CardType[];
  // Recapture: squares where the opponent captured last turn (empty if none)
  lastCaptureSquares: string[];
  // Active spell effects on the board
  invincibleSquares: { square: string; caster: PlayerColor }[];
  petrifiedSquares: { square: string; caster: PlayerColor }[];
  ritualSquares: string[];
}

export default function GamePage() {
  const params = useParams();
  const router = useRouter();
  const roomId = params.roomId as string;
  
  const [socket, setSocket] = useState<Socket | null>(null);
  const [gameState, setGameState] = useState<GameState>({
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    currentTurn: 'w',
    playerColor: null,
    moveHistory: ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'],
    gameStatus: 'waiting',
    turnStartTime: Date.now(),
    opponentConnected: false,
    turnPhase: 'play',
    hand: [],
    gold: 3,
    safeGold: 0,
    deckSize: 0,
    discardSize: 0,
    stonedCards: [],
    opponentHand: [],
    opponentHandSize: 0,
    opponentGold: 3,
    opponentSafeGold: 0,
    opponentDeckSize: 0,
    opponentDiscardSize: 0,
    opponentStonedCards: [],
    marketSlots: [null, null, null, null, null],
    marketDeckSize: 0,
    playedPieceTypes: [],
    lastCaptureSquares: [],
    invincibleSquares: [],
    petrifiedSquares: [],
    ritualSquares: [],
  });
  const [fenParser] = useState(new FenParser());
  const [copied, setCopied] = useState(false);
  const [timeLeft, setTimeLeft] = useState(30);
  const [error, setError] = useState<string | null>(null);
  const [selectedCard, setSelectedCard] = useState<CardInHand | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [selectedMarketIndex, setSelectedMarketIndex] = useState<number | null>(null);
  const [detailCard, setDetailCard] = useState<CardType | null>(null);
  const [takeoverInfo, setTakeoverInfo] = useState<{ whiteConnected: boolean; blackConnected: boolean } | null>(null);
  const [helpPage, setHelpPage] = useState<number | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Derived: total gold available (stack + safe)
  const playerTotalGold = gameState.gold + gameState.safeGold;
  const opponentTotalGold = gameState.opponentGold + gameState.opponentSafeGold;

  // Memoize custom pieces to avoid re-creating functions every render (causes flashing)
  const customPieces = useMemo<PieceRenderObject>(() => ({
    ...defaultPieces,
    wG: () => (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={typeof WhiteGoldmine === 'string' ? WhiteGoldmine : WhiteGoldmine.src} alt="White Gold Mine" style={{ width: '100%', height: '100%', filter: 'drop-shadow(0 0 1px rgba(0,0,0,0.3))' }} />
    ),
    bG: () => (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={typeof BlackGoldmine === 'string' ? BlackGoldmine : BlackGoldmine.src} alt="Black Gold Mine" style={{ width: '100%', height: '100%', filter: 'drop-shadow(0 0 1px rgba(0,0,0,0.3))' }} />
    ),
  }), []);

  // Socket connection
  useEffect(() => {
    const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3001';
    const newSocket = io(SERVER_URL);
    setSocket(newSocket);

    return () => {
      newSocket.close();
    };
  }, []);

  // Join room when socket connects
  useEffect(() => {
    if (!socket) return;

    socket.emit('joinRoom', roomId);

    // Room joined
    socket.on('roomJoined', (data) => {
      fenParser.load(data.fen);
      setGameState((prev) => ({
        ...prev,
        fen: data.fen,
        playerColor: data.playerColor,
        currentTurn: data.currentTurn,
        moveHistory: data.moveHistory,
        gameStatus: data.gameStatus,
        turnStartTime: data.turnStartTime,
        turnPhase: data.turnPhase,
        hand: data.hand || [],
        gold: data.gold ?? 3,
        safeGold: data.safeGold ?? 0,
        deckSize: data.deckSize || 0,
        discardSize: data.discardSize || 0,
        stonedCards: data.stonedCards || [],
        opponentHand: data.opponentHand || [],
        opponentHandSize: data.opponentHandSize || 0,
        opponentGold: data.opponentGold ?? 3,
        opponentSafeGold: data.opponentSafeGold ?? 0,
        opponentDeckSize: data.opponentDeckSize || 0,
        opponentDiscardSize: data.opponentDiscardSize || 0,
        opponentStonedCards: data.opponentStonedCards || [],
        opponentConnected: data.opponentConnected ?? prev.opponentConnected,
        marketSlots: data.marketSlots || [null, null, null, null, null],
        marketDeckSize: data.marketDeckSize || 0,
        lastCaptureSquares: data.lastCaptureSquares ?? [],
        invincibleSquares: data.invincibleSquares ?? [],
        petrifiedSquares: data.petrifiedSquares ?? [],
        ritualSquares: data.ritualSquares ?? prev.ritualSquares ?? [],
      }));
      setTakeoverInfo(null);
    });

    // Game start
    socket.on('gameStart', (data) => {
      setGameState((prev) => ({
        ...prev,
        gameStatus: 'active',
        currentTurn: data.currentTurn,
        turnStartTime: data.turnStartTime,
        opponentConnected: true,
      }));
    });

    // Card played (drag-type: piece movement + recapture)
    socket.on('dragCardPlayed', (data) => {
      fenParser.load(data.fen);
      
      setGameState((prev) => {
        // If it's our card, update our hand
        const isOurCard = data.playerColor === prev.playerColor;
        return {
          ...prev,
          fen: data.fen,
          moveHistory: data.moveHistory,
          turnStartTime: data.turnStartTime,
          gameStatus: data.gameStatus,
          hand: isOurCard ? data.hand : prev.hand,
          gold: isOurCard ? data.gold : data.opponentGold,
          safeGold: isOurCard ? (data.safeGold ?? prev.safeGold) : (data.opponentSafeGold ?? prev.opponentSafeGold),
          deckSize: isOurCard ? data.deckSize : prev.opponentDeckSize,
          discardSize: isOurCard ? data.discardSize : prev.opponentDiscardSize,
          stonedCards: isOurCard ? data.stonedCards : prev.stonedCards,
          opponentHand: isOurCard ? (data.opponentHand || prev.opponentHand) : prev.opponentHand,
          opponentHandSize: isOurCard ? data.opponentHandSize : prev.opponentHandSize,
          opponentGold: isOurCard ? data.opponentGold : data.gold,
          opponentSafeGold: isOurCard ? (data.opponentSafeGold ?? prev.opponentSafeGold) : (data.safeGold ?? prev.safeGold),
          opponentStonedCards: isOurCard ? data.opponentStonedCards : data.stonedCards,
          marketSlots: data.marketSlots || prev.marketSlots,
          marketDeckSize: data.marketDeckSize ?? prev.marketDeckSize,
          playedPieceTypes: isOurCard ? (data.playedPieceTypes || prev.playedPieceTypes) : prev.playedPieceTypes,
          lastCaptureSquares: data.lastCaptureSquares ?? prev.lastCaptureSquares,
          invincibleSquares: data.invincibleSquares ?? prev.invincibleSquares,
          petrifiedSquares: data.petrifiedSquares ?? prev.petrifiedSquares,
          ritualSquares: data.ritualSquares ?? prev.ritualSquares,
        };
      });
      
      // Clear selected card
      setSelectedCard(null);
      setSelectedSquare(null);
    });

    // Apply card played (clone, invincibility, petrify, goldmine)
    socket.on('applyCardPlayed', (data) => {
      if (data.fen) fenParser.load(data.fen);

      setGameState((prev) => {
        const isOurCard = data.playerColor === prev.playerColor;
        return {
          ...prev,
          fen: data.fen || prev.fen,
          moveHistory: data.moveHistory || prev.moveHistory,
          turnStartTime: data.turnStartTime,
          gameStatus: data.gameStatus,
          hand: isOurCard ? data.hand : prev.hand,
          gold: isOurCard ? data.gold : data.opponentGold,
          safeGold: isOurCard ? (data.safeGold ?? prev.safeGold) : (data.opponentSafeGold ?? prev.opponentSafeGold),
          deckSize: isOurCard ? data.deckSize : prev.deckSize,
          discardSize: isOurCard ? data.discardSize : prev.discardSize,
          stonedCards: isOurCard ? data.stonedCards : prev.stonedCards,
          opponentHand: isOurCard ? (data.opponentHand || prev.opponentHand) : prev.opponentHand,
          opponentHandSize: isOurCard ? data.opponentHandSize : prev.opponentHandSize,
          opponentGold: isOurCard ? data.opponentGold : data.gold,
          opponentSafeGold: isOurCard ? (data.opponentSafeGold ?? prev.opponentSafeGold) : (data.safeGold ?? prev.safeGold),
          opponentStonedCards: isOurCard ? data.opponentStonedCards : data.stonedCards,
          marketSlots: data.marketSlots || prev.marketSlots,
          marketDeckSize: data.marketDeckSize ?? prev.marketDeckSize,
          invincibleSquares: data.invincibleSquares ?? prev.invincibleSquares,
          petrifiedSquares: data.petrifiedSquares ?? prev.petrifiedSquares,
          ritualSquares: data.ritualSquares ?? prev.ritualSquares,
        };
      });

      setSelectedCard(null);
      setSelectedSquare(null);
    });

    // Turn ended
    socket.on('turnEnded', (data) => {
      const isOurTurn = data.currentTurn === gameState.playerColor;
      
      setGameState((prev) => ({
        ...prev,
        currentTurn: data.currentTurn,
        turnPhase: data.turnPhase,
        turnStartTime: data.turnStartTime,
        hand: isOurTurn ? data.currentPlayerHand : (data.previousPlayerHand || prev.hand),
        gold: isOurTurn ? data.currentPlayerGold : data.previousPlayerGold,
        safeGold: isOurTurn ? (data.currentPlayerSafeGold ?? prev.safeGold) : (data.previousPlayerSafeGold ?? prev.safeGold),
        deckSize: isOurTurn ? data.currentPlayerDeckSize : data.previousPlayerDeckSize,
        discardSize: isOurTurn ? data.currentPlayerDiscardSize : data.previousPlayerDiscardSize,
        stonedCards: isOurTurn ? (data.currentPlayerStonedCards || prev.stonedCards) : (data.previousPlayerStonedCards || prev.stonedCards),
        opponentHand: isOurTurn ? (data.previousPlayerHand || []) : data.currentPlayerHand,
        opponentHandSize: isOurTurn ? data.previousPlayerHandSize : data.currentPlayerHand.length,
        opponentGold: isOurTurn ? data.previousPlayerGold : data.currentPlayerGold,
        opponentSafeGold: isOurTurn ? (data.previousPlayerSafeGold ?? prev.opponentSafeGold) : (data.currentPlayerSafeGold ?? prev.opponentSafeGold),
        opponentDeckSize: isOurTurn ? data.previousPlayerDeckSize : data.currentPlayerDeckSize,
        opponentDiscardSize: isOurTurn ? data.previousPlayerDiscardSize : data.currentPlayerDiscardSize,
        opponentStonedCards: isOurTurn ? (data.previousPlayerStonedCards || prev.opponentStonedCards) : (data.currentPlayerStonedCards || prev.opponentStonedCards),
        marketSlots: data.marketSlots || prev.marketSlots,
        marketDeckSize: data.marketDeckSize ?? prev.marketDeckSize,
        playedPieceTypes: [], // Reset on turn change
        lastCaptureSquares: data.lastCaptureSquares ?? [],
        invincibleSquares: data.invincibleSquares ?? [],
        petrifiedSquares: data.petrifiedSquares ?? [],
        ritualSquares: data.ritualSquares ?? prev.ritualSquares ?? [],
      }));
    });

    // Game over
    socket.on('gameOver', (data) => {
      fenParser.load(data.fen);
      setGameState((prev) => ({
        ...prev,
        fen: data.fen,
        gameStatus: 'ended',
        winner: data.winner,
      }));
    });

    // Card bought from market
    socket.on('cardBought', (data) => {
      if (data.fen) fenParser.load(data.fen);
      setGameState((prev) => {
        const isOurBuy = data.playerColor === prev.playerColor;
        return {
          ...prev,
          fen: data.fen || prev.fen,
          moveHistory: data.moveHistory || prev.moveHistory,
          gold: isOurBuy ? data.gold : prev.gold,
          safeGold: isOurBuy ? (data.safeGold ?? prev.safeGold) : prev.safeGold,
          discardSize: isOurBuy ? data.discardSize : prev.discardSize,
          opponentGold: isOurBuy ? data.opponentGold : data.gold,
          opponentSafeGold: isOurBuy ? (data.opponentSafeGold ?? prev.opponentSafeGold) : (data.safeGold ?? prev.opponentSafeGold),
          opponentDiscardSize: isOurBuy ? prev.opponentDiscardSize : data.discardSize,
          marketSlots: data.marketSlots,
          marketDeckSize: data.marketDeckSize,
        };
      });
      setSelectedMarketIndex(null);
    });

    // Card converted
    socket.on('cardConverted', (data) => {
      setGameState((prev) => {
        const isOurConvert = data.playerColor === prev.playerColor;
        return {
          ...prev,
          hand: isOurConvert ? data.hand : prev.hand,
          gold: isOurConvert ? data.gold : prev.gold,
          safeGold: isOurConvert ? (data.safeGold ?? prev.safeGold) : prev.safeGold,
          discardSize: isOurConvert ? data.discardSize : prev.discardSize,
          stonedCards: isOurConvert ? (data.stonedCards ?? prev.stonedCards) : prev.stonedCards,
          opponentHand: isOurConvert ? (data.opponentHand || prev.opponentHand) : prev.opponentHand,
          opponentHandSize: isOurConvert ? data.opponentHandSize : prev.opponentHandSize,
          opponentGold: isOurConvert ? data.opponentGold : data.gold,
          opponentSafeGold: isOurConvert ? (data.opponentSafeGold ?? prev.opponentSafeGold) : prev.opponentSafeGold,
          opponentStonedCards: isOurConvert ? (data.opponentStonedCards ?? prev.opponentStonedCards) : (data.stonedCards ?? prev.opponentStonedCards),
        };
      });
    });

    // Card stoned
    socket.on('cardStoned', (data) => {
      setGameState((prev) => {
        const isOurStone = data.playerColor === prev.playerColor;
        return {
          ...prev,
          hand: isOurStone ? data.hand : prev.hand,
          gold: isOurStone ? data.gold : prev.gold,
          safeGold: isOurStone ? (data.safeGold ?? prev.safeGold) : prev.safeGold,
          stonedCards: isOurStone ? data.stonedCards : prev.stonedCards,
          opponentHand: isOurStone ? (data.opponentHand || prev.opponentHand) : prev.opponentHand,
          opponentHandSize: isOurStone ? data.opponentHandSize : prev.opponentHandSize,
          opponentGold: isOurStone ? data.opponentGold : prev.opponentGold,
          opponentSafeGold: isOurStone ? (data.opponentSafeGold ?? prev.opponentSafeGold) : prev.opponentSafeGold,
          opponentStonedCards: isOurStone ? data.opponentStonedCards : data.stonedCards,
        };
      });
    });

    // Player joined
    socket.on('playerJoined', (data) => {
      setGameState((prev) => ({
        ...prev,
        opponentConnected: true,
        gameStatus: data.gameStatus,
      }));
    });

    // Player disconnected
    socket.on('playerDisconnected', () => {
      setGameState((prev) => ({
        ...prev,
        opponentConnected: false,
      }));
    });

    // Player reconnected
    socket.on('playerReconnected', () => {
      setGameState((prev) => ({
        ...prev,
        opponentConnected: true,
      }));
    });

    // Room full
    socket.on('roomFull', (data) => {
      // Check if any player is disconnected — offer takeover
      if (!data.whiteConnected || !data.blackConnected) {
        setTakeoverInfo({ whiteConnected: data.whiteConnected, blackConnected: data.blackConnected });
      } else {
        setError('This room is full');
      }
    });

    // Invalid move
    socket.on('invalidMove', (data) => {
      setError(data.message);
      setTimeout(() => setError(null), 3000);
    });

    // Error
    socket.on('error', (data) => {
      setError(data.message);
      setTimeout(() => setError(null), 3000);
    });

    return () => {
      socket.off('roomJoined');
      socket.off('gameStart');
      socket.off('dragCardPlayed');
      socket.off('cardBought');
      socket.off('cardConverted');
      socket.off('cardStoned');
      socket.off('applyCardPlayed');
      socket.off('turnEnded');
      socket.off('gameOver');
      socket.off('playerJoined');
      socket.off('playerDisconnected');
      socket.off('playerReconnected');
      socket.off('roomFull');
      socket.off('invalidMove');
      socket.off('error');
    };
  }, [socket, roomId, fenParser, gameState.playerColor]);

  // Turn timer
  useEffect(() => {
    if (gameState.gameStatus !== 'active') {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    const updateTimer = () => {
      const elapsed = Math.floor((Date.now() - gameState.turnStartTime) / 1000);
      const remaining = Math.max(0, 30 - elapsed);
      setTimeLeft(remaining);
    };

    updateTimer();
    timerRef.current = setInterval(updateTimer, 100);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [gameState.turnStartTime, gameState.gameStatus]);

  // Handle card selection (allow selecting even if piece type already played — user can convert)
  const handleCardClick = (card: CardInHand) => {
    if (!isMyTurn) return;
    if (card.played) return; // already played this turn
    setSelectedCard(card);
    setSelectedSquare(null);
    setSelectedMarketIndex(null);
  };

  // Handle converting a card for gold
  const handleConvertCard = (card: CardInHand) => {
    if (!socket || !isMyTurn) return;
    socket.emit('convertCard', { roomId, cardId: card.id });
    setSelectedCard(null);
  };

  // Handle stoning a card from hand
  const handleStoneCard = (card: CardInHand) => {
    if (!socket || !isMyTurn) return;
    const displayCard = getCardDisplay(card.cardType);
    if (playerTotalGold < displayCard.stoneCost) {
      setError(`Not enough gold to stone (need ${displayCard.stoneCost}, have ${playerTotalGold})`);
      setTimeout(() => setError(null), 2000);
      return;
    }
    if (gameState.stonedCards.length >= 5) {
      setError('Maximum of 5 stoned cards reached');
      setTimeout(() => setError(null), 2000);
      return;
    }
    socket.emit('stoneCard', { roomId, cardId: card.id });
  };

  // Handle clicking a stoned card (select for play — free, no gold cost)
  const handleStonedCardClick = (card: CardInHand) => {
    if (!isMyTurn) return;
    if (card.played) return; // cannot use a card the same turn it was stoned

    // Piece stoned card
    if (isChessPiece(card.cardType)) {
      if (gameState.playedPieceTypes.includes(card.cardType)) {
        setError(`Already moved a ${card.cardType} this turn`);
        setTimeout(() => setError(null), 2000);
        return;
      }
    }
    setSelectedCard(card);
    setSelectedSquare(null);
    setSelectedMarketIndex(null);
  };

  // Compute isMyTurn early so it can be used in callbacks
  const isMyTurn = gameState.gameStatus === 'active' && 
                   gameState.currentTurn === gameState.playerColor;

  // Handle piece drop (for card-based movement)
  const onDrop = useCallback(
    ({ sourceSquare, targetSquare }: PieceDropHandlerArgs) => {
      if (!socket || gameState.gameStatus !== 'active') return false;
      if (!isMyTurn) return false;
      if (!targetSquare) return false;
      if (!selectedCard) return false;
      console.log('onDrop called with:', { sourceSquare, targetSquare, selectedCard });
      
      const move = {
        from: sourceSquare,
        to: targetSquare,
        promotion: 'q',
      };
      
      // Test the move locally first
      try {
        // Local move validation removed – server handles all validation
        // if (!result) {
        //   console.log('Invalid move:', move);
        //   return false;
        // }

        console.log('sending playDragCard event:', { roomId, cardId: selectedCard.id, move });

        // Send playDragCard to server
        socket.emit('playDragCard', { roomId, cardId: selectedCard.id, move });
        return true;
      } catch (error) {
        console.error('Error playing card:', error);
        return false;
      }
    },
    [socket, roomId, gameState.fen, gameState.gameStatus, selectedCard, isMyTurn]
  );

  // Handle end turn
  const handleEndTurn = () => {
    if (!socket || !isMyTurn) return;
    socket.emit('endTurn', { roomId });
  };

  // Handle market card selection (two-step: click market card → click board square)
  const handleMarketCardClick = (marketIndex: number) => {
    if (!isMyTurn) return;
    const slot = gameState.marketSlots[marketIndex];
    if (!slot) return;
    if (playerTotalGold < slot.buyCost) {
      setError(`Not enough gold (need ${slot.buyCost}, have ${playerTotalGold})`);
      setTimeout(() => setError(null), 2000);
      return;
    }
    // Cards that don't need board placement: buy immediately
    if (!needsBoardPlacement(slot.cardType)) {
      if (socket) {
        socket.emit('buyCard', { roomId, marketIndex, square: '' });
      }
      return;
    }
    // Toggle selection
    if (selectedMarketIndex === marketIndex) {
      setSelectedMarketIndex(null);
    } else {
      setSelectedMarketIndex(marketIndex);
      setSelectedCard(null); // deselect any hand card
      setSelectedSquare(null);
    }
  };

  // Handle square click on the board
  const handleSquareClick = useCallback(
    ({ square }: SquareHandlerArgs) => {
    // Apply-type card targeting: selected apply card + click square → playApplyCard
      if (selectedCard && getCardPlayType(selectedCard.cardType) === 'apply' && socket && isMyTurn) {
        socket.emit('playApplyCard', { roomId, cardId: selectedCard.id, targetSquare: square });
        setSelectedCard(null);
        setSelectedSquare(null);
        return;
      }

      // If a market card is selected, this click places the bought piece
      if (selectedMarketIndex !== null && socket && isMyTurn) {
        socket.emit('buyCard', { roomId, marketIndex: selectedMarketIndex, square });
        return;
      }
    },
    [selectedCard, selectedMarketIndex, socket, roomId, isMyTurn]
  );

  // Compute valid placement squares for highlighting
  const placementSquareStyles = (() => {
    if (selectedMarketIndex === null || !gameState.playerColor) return {};
    const marketCard = gameState.marketSlots[selectedMarketIndex];
    // Cards that need board placement show highlights
    if (!marketCard) return {};
    if (!needsBoardPlacement(marketCard.cardType)) return {};
    const styles: Record<string, React.CSSProperties> = {};
    const ranks = gameState.playerColor === 'w' ? ['1', '2'] : ['7', '8'];
    const backRank = gameState.playerColor === 'w' ? '1' : '8';
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    for (const file of files) {
      for (const rank of ranks) {
        // Pawns cannot go on the back rank
        if (marketCard?.cardType === 'pawn' && rank === backRank) continue;
        const sq = `${file}${rank}`;
        // Only highlight empty squares
        const piece = fenParser.get(sq);
        if (!piece) {
          styles[sq] = { backgroundColor: 'rgba(255, 170, 0, 0.4)' };
        }
      }
    }
    return styles;
  })();

  // Copy room code
  const copyRoomCode = async () => {
    try {
      await navigator.clipboard.writeText(roomId);
    } catch {
      // Fallback for insecure contexts (e.g. HTTP)
      const textarea = document.createElement('textarea');
      textarea.value = roomId;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Compute board square highlighting
  const boardSquareStyles = (() => {
    const styles: Record<string, React.CSSProperties> = { ...placementSquareStyles };

    // Invincible squares — golden glow
    for (const { square } of gameState.invincibleSquares) {
      styles[square] = {
        ...styles[square],
        boxShadow: 'inset 0 0 12px rgba(234, 179, 8, 0.8)',
        border: '2px solid rgba(234, 179, 8, 0.9)',
      };
    }

    // Petrified squares — stone gray overlay
    for (const { square } of gameState.petrifiedSquares) {
      styles[square] = {
        ...styles[square],
        boxShadow: 'inset 0 0 12px rgba(161, 161, 170, 0.8)',
        border: '2px solid rgba(161, 161, 170, 0.9)',
      };
    }

    // Highlight lastCaptureSquares when any recapture card is selected (hand or stoned)
    const recaptureSelected = isMyTurn && selectedCard?.cardType === 'recapture' && gameState.lastCaptureSquares.length > 0;
    if (recaptureSelected) {
      for (const sq of gameState.lastCaptureSquares) {
        styles[sq] = {
          ...styles[sq],
          backgroundColor: 'rgba(168, 85, 247, 0.5)',
          boxShadow: 'inset 0 0 8px rgba(168, 85, 247, 0.8)',
        };
      }
    }

    // Targeting hints — highlight valid targets when an apply-type card is selected
    // Stone Ritual targets only show when the card is from stoned cards (not hand)
    const isStonedCard = selectedCard && gameState.stonedCards.some(c => c.id === selectedCard.id);
    if (isMyTurn && selectedCard && getCardPlayType(selectedCard.cardType) === 'apply' && (selectedCard.cardType !== 'stoneritual' || isStonedCard)) {
      const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
      const ranks = ['1', '2', '3', '4', '5', '6', '7', '8'];
      for (const file of files) {
        for (const rank of ranks) {
          const sq = `${file}${rank}`;
          const piece = fenParser.get(sq);
          if (!piece) continue;

          let isValidTarget = false;
          if (selectedCard.cardType === 'clone') {
            // Behind square must be vacant (white: rank-1, black: rank+1)
            if (piece.color === gameState.playerColor && piece.type !== 'k') {
              const behindRank = piece.color === 'w' ? parseInt(rank, 10) - 1 : parseInt(rank, 10) + 1;
              if (behindRank >= 1 && behindRank <= 8) {
                const behindSq = `${file}${behindRank}`;
                const behindPiece = fenParser.get(behindSq);
                if (!behindPiece) {
                  isValidTarget = true;
                }
              }
            }
          } else if (selectedCard.cardType === 'invincibility') {
            isValidTarget = piece.type !== 'k';
          } else if (selectedCard.cardType === 'petrify') {
            isValidTarget = true;
          } else if (selectedCard.cardType === 'goldmine') {
            // Target must be an allied gold mine piece
            isValidTarget = piece.type === 'g' && piece.color === gameState.playerColor;
          } else if (selectedCard.cardType === 'stoneritual') {
            // Target must be the player's own pawn
            isValidTarget = piece.type === 'p' && piece.color === gameState.playerColor;
          }

          if (isValidTarget) {
            console.log(sq, 'is a valid target for', selectedCard.cardType);
            styles[sq] = {
              ...styles[sq],
              backgroundColor: 'rgba(59, 130, 246, 0.35)',
              boxShadow: 'inset 0 0 8px rgba(59, 130, 246, 0.7)',
            };
          }
        }
      }
    }

    return styles;
  })();

  const chessboardOptions: ChessboardOptions = {
    position: gameState.fen,
    onPieceDrop: onDrop,
    onSquareClick: handleSquareClick,
    boardOrientation: gameState.playerColor === 'b' ? 'black' : 'white',
    lightSquareStyle: { backgroundColor: '#B0B7B2' },
    darkSquareStyle: { backgroundColor: '#5C6366' },
    pieces: customPieces,
    squareRenderer: (({ square, children }) => {
      const extraStyle: React.CSSProperties = boardSquareStyles[square] ?? {};
      const isInvincible = gameState.invincibleSquares.some(p => p.square === square);
      const isPetrified = gameState.petrifiedSquares.some(p => p.square === square);
      const isRitual = gameState.ritualSquares.includes(square);
      const icon = isInvincible ? SpellInvincibility : isPetrified ? SpellPetrify : isRitual ? SpellStoneRitual : null;

      return (
        <div style={{ position: 'relative', width: '100%', height: '100%', ...extraStyle }}>
          {children}
          {icon && (
            <Image
              src={icon}
              alt={isInvincible ? 'Invincible' : isPetrified ? 'Petrified' : 'Ritual'}
              width={16}
              height={16}
              style={{
                position: 'absolute',
                top: 2,
                left: 2,
                width: '28%',
                height: '28%',
                pointerEvents: 'none',
                filter: isInvincible ? 'drop-shadow(0 0 2px rgba(234,179,8,0.8))' : isPetrified ? 'drop-shadow(0 0 2px rgba(161,161,170,0.8))' : 'drop-shadow(0 0 2px rgba(139,92,246,0.8))',
              }}
            />
          )}
        </div>
      );
    }) as SquareRenderer,
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-zinc-50 to-zinc-100 dark:from-zinc-950 dark:to-black p-4 md:p-8">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <button
            onClick={() => router.push('/')}
            className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-50 transition-colors"
          >
            <Home className="w-5 h-5" />
            <span className="hidden sm:inline">Back to Home</span>
          </button>
          
          <div className="flex items-center gap-3">
            <button
              onClick={() => setHelpPage(0)}
              className="p-2 bg-white dark:bg-zinc-800 rounded-lg border-2 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors"
              title="How to play"
            >
              <HelpCircle className="w-5 h-5 text-zinc-500 dark:text-zinc-400" />
            </button>
            <div className="px-4 py-2 bg-white dark:bg-zinc-800 rounded-lg border-2 border-zinc-200 dark:border-zinc-700 font-mono text-lg font-semibold">
              {roomId}
            </div>
            <button
              onClick={copyRoomCode}
              className="p-2 bg-white dark:bg-zinc-800 rounded-lg border-2 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors"
              title="Copy room code"
            >
              {copied ? <Check className="w-5 h-5 text-green-500" /> : <Copy className="w-5 h-5" />}
            </button>
            <ThemeToggle />
          </div>
        </div>

        {/* Takeover panel — shown when room is full but a player is disconnected */}
        {takeoverInfo && (
          <div className="mb-4 p-4 bg-white dark:bg-zinc-800 rounded-lg border-2 border-zinc-200 dark:border-zinc-700 text-center space-y-3">
            <p className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
              A player has disconnected. Take over?
            </p>
            <div className="flex items-center justify-center gap-4">
              {!takeoverInfo.whiteConnected && (
                <button
                  onClick={() => {
                    socket?.emit('takeoverPlayer', { roomId, color: 'w' });
                  }}
                  className="px-6 py-3 bg-zinc-100 dark:bg-zinc-200 text-zinc-900 rounded-lg font-semibold border-2 border-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-300 transition-colors"
                >
                  Play as White
                </button>
              )}
              {!takeoverInfo.blackConnected && (
                <button
                  onClick={() => {
                    socket?.emit('takeoverPlayer', { roomId, color: 'b' });
                  }}
                  className="px-6 py-3 bg-zinc-800 dark:bg-zinc-900 text-white rounded-lg font-semibold border-2 border-zinc-600 hover:bg-zinc-700 dark:hover:bg-zinc-800 transition-colors"
                >
                  Play as Black
                </button>
              )}
            </div>
          </div>
        )}

        {/* Error message */}
        {error && (
          <div className="mb-4 p-4 bg-red-100 dark:bg-red-900/20 border-2 border-red-300 dark:border-red-800 rounded-lg flex items-center gap-2 text-red-700 dark:text-red-400">
            <AlertCircle className="w-5 h-5" />
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-6">
          {/* Main game area — hidden during takeover selection */}
          {takeoverInfo ? (
            <div className="col-span-full flex items-center justify-center p-12 bg-white dark:bg-zinc-800 rounded-lg border-2 border-zinc-200 dark:border-zinc-700">
              <p className="text-zinc-500 dark:text-zinc-400">Select a player to take over above</p>
            </div>
          ) : (<>
          <div className="space-y-4">
            {/* Opponent info */}
            <div className="flex items-center justify-between p-4 bg-white dark:bg-zinc-800 rounded-lg border-2 border-zinc-200 dark:border-zinc-700">
              <div className="flex items-center gap-2">
                <User className="w-5 h-5 text-zinc-600 dark:text-zinc-400" />
                <span className="font-medium">
                  Opponent ({gameState.playerColor === 'w' ? 'Black' : 'White'})
                </span>
              </div>
              <div className="flex items-center gap-2">
                {!gameState.opponentConnected && gameState.gameStatus === 'waiting' && (
                  <span className="text-sm text-yellow-600 dark:text-yellow-400">Waiting...</span>
                )}
                {!gameState.opponentConnected && gameState.gameStatus === 'active' && (
                  <span className="text-sm text-red-600 dark:text-red-400">Disconnected</span>
                )}
                {gameState.opponentConnected && (
                  <span className="text-sm text-green-600 dark:text-green-400">Connected</span>
                )}
              </div>
            </div>

            {/* Opponent's Hand (face-down) + Stoned Cards */}
            {gameState.gameStatus === 'active' && (
              <div className="p-4 bg-white dark:bg-zinc-800 rounded-lg border-2 border-zinc-200 dark:border-zinc-700">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1 text-sm">
                      <Coins className="w-4 h-4 text-yellow-500" />
                      <span className="font-semibold text-zinc-900 dark:text-zinc-50">
                        {gameState.opponentGold}
                      </span>
                      {gameState.opponentSafeGold > 0 && (
                        <span className="flex items-center gap-0.5 text-xs text-yellow-600 dark:text-yellow-400" title="Safe gold">
                          <Lock className="w-3 h-3" />{gameState.opponentSafeGold}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-500">
                      Deck: {gameState.opponentDeckSize} | Discard: {gameState.opponentDiscardSize}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-center gap-2">
                  {/* Opponent hand cards — face-up on their turn, face-down on ours */}
                  <div className="flex gap-2">
                    {!isMyTurn && gameState.opponentHand.length > 0 ? (
                      gameState.opponentHand.map((card) => (
                        <CardComponent
                          key={card.id}
                          card={card}
                          onClick={() => {}}
                          onRightClick={() => setDetailCard(card.cardType)}
                          selected={false}
                          disabled={!!card.played}
                        />
                      ))
                    ) : (
                      Array.from({ length: gameState.opponentHandSize || 0 }).map((_, i) => (
                        <div
                          key={i}
                          className="w-24 h-32 bg-gradient-to-br from-blue-900 to-blue-700 dark:from-blue-950 dark:to-blue-800 rounded-lg border-2 border-blue-600 dark:border-blue-500 flex items-center justify-center shadow-lg"
                        >
                          <HelpCircle className="w-12 h-12 text-blue-300 dark:text-blue-400" />
                        </div>
                      ))
                    )}
                  </div>
                  {/* Vertical separator + opponent stoned cards */}
                  {gameState.opponentStonedCards.length > 0 && (
                    <>
                      <div className="w-px h-32 bg-zinc-300 dark:bg-zinc-600 mx-2" />
                      <div className="flex gap-2">
                        {gameState.opponentStonedCards.map((card) => (
                          <div
                            key={card.id}
                            onContextMenu={(e: React.MouseEvent) => { e.preventDefault(); setDetailCard(card.cardType); }}
                            className="relative w-24 h-32 rounded-lg border-2 border-zinc-400 dark:border-zinc-500 bg-gradient-to-br from-zinc-200 to-zinc-300 dark:from-zinc-700 dark:to-zinc-800 p-2 flex flex-col items-center justify-between shadow-md"
                          >
                            <div className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 uppercase text-center">
                              {getCardDisplay(card.cardType).name}
                            </div>
                            <div className="flex-1 flex items-center justify-center">
                              <Image
                                src={getCardDisplay(card.cardType).image}
                                alt={getCardDisplay(card.cardType).name}
                                width={48}
                                height={48}
                                className="w-12 h-12 opacity-70"
                              />
                            </div>
                            <div className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400 uppercase">
                              Stoned
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Chessboard */}
            <div className="aspect-square w-2/3 max-w-2xl mx-auto">
              {gameState.gameStatus === 'waiting' ? (
                <div className="w-full h-full bg-white dark:bg-zinc-800 rounded-lg border-2 border-zinc-200 dark:border-zinc-700 flex items-center justify-center">
                  <div className="text-center space-y-4">
                    <div className="animate-pulse">
                      <User className="w-16 h-16 mx-auto text-zinc-400 dark:text-zinc-600" />
                    </div>
                    <div>
                      <p className="text-xl font-semibold text-zinc-900 dark:text-zinc-50 mb-2">
                        Waiting for opponent...
                      </p>
                      <p className="text-zinc-600 dark:text-zinc-400">
                        Share the room code to invite someone
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <Chessboard
                  options={chessboardOptions}
                />
              )}
            </div>

            {/* Player's Hand + Stoned Cards */}
            {gameState.gameStatus === 'active' && (
              <div className="p-4 bg-white dark:bg-zinc-800 rounded-lg border-2 border-zinc-200 dark:border-zinc-700">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1 text-sm">
                      <Coins className="w-4 h-4 text-yellow-500" />
                      <span className="font-semibold text-zinc-900 dark:text-zinc-50">
                        {gameState.gold}
                      </span>
                      {gameState.safeGold > 0 && (
                        <span className="flex items-center gap-0.5 text-xs text-yellow-600 dark:text-yellow-400" title="Safe gold (permanent)">
                          <Lock className="w-3 h-3" />{gameState.safeGold}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-500">
                      Deck: {gameState.deckSize} | Discard: {gameState.discardSize}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {/* Convert button — always available for non-played selected cards */}
                    {selectedCard && !selectedCard.played && (
                      <button
                        onClick={() => handleConvertCard(selectedCard)}
                        className="px-4 py-2 bg-yellow-500 dark:bg-yellow-600 text-white rounded-lg font-semibold hover:bg-yellow-600 dark:hover:bg-yellow-500 transition-colors"
                      >
                        <RefreshCw className="inline w-4 h-4" /> +{getCardDisplay(selectedCard.cardType).convertValue}
                      </button>
                    )}
                    {/* Stone button — shown when a non-played hand card is selected */}
                    {selectedCard && !selectedCard.played && gameState.hand.some(c => c.id === selectedCard.id) && gameState.stonedCards.length < 5 && (
                      <button
                        onClick={() => handleStoneCard(selectedCard)}
                        disabled={playerTotalGold < getCardDisplay(selectedCard.cardType).stoneCost}
                        className="px-4 py-2 bg-zinc-400 dark:bg-zinc-500 text-white rounded-lg font-semibold hover:bg-zinc-500 dark:hover:bg-zinc-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        <Cuboid className="inline w-4 h-4" /> -{getCardDisplay(selectedCard.cardType).stoneCost}
                      </button>
                    )}
                    <button
                      onClick={handleEndTurn}
                      disabled={!isMyTurn}
                      className="px-4 py-2 bg-blue-600 dark:bg-blue-500 text-white rounded-lg font-semibold disabled:opacity-50 disabled:cursor-not-allowed hover:bg-blue-700 dark:hover:bg-blue-600 transition-colors"
                    >
                      End Turn
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-center gap-2">
                  {/* Hand cards */}
                  <div className="flex gap-2">
                    {gameState.hand.map((cardInHand) => (
                      <CardComponent
                        key={cardInHand.id}
                        card={cardInHand}
                        onClick={() => handleCardClick(cardInHand)}
                        onRightClick={() => setDetailCard(cardInHand.cardType)}
                        selected={selectedCard?.id === cardInHand.id}
                        disabled={!!cardInHand.played || !isMyTurn}
                      />
                    ))}
                  </div>
                  {/* Vertical separator + player stoned cards */}
                  {gameState.stonedCards.length > 0 && (
                    <>
                      <div className="w-px h-32 bg-zinc-300 dark:bg-zinc-600 mx-2" />
                      <div className="flex gap-2">
                        {gameState.stonedCards.map((card) => (
                          <CardComponent
                            key={card.id}
                            card={card}
                            onClick={() => handleStonedCardClick(card)}
                            onRightClick={() => setDetailCard(card.cardType)}
                            selected={selectedCard?.id === card.id}
                            disabled={!isMyTurn || !!card.played || (isChessPiece(card.cardType) && gameState.playedPieceTypes.includes(card.cardType))}
                            stoned
                          />
                        ))}
                      </div>
                    </>
                  )}
                </div>
                <p className="text-xs text-zinc-400 dark:text-zinc-500 text-center mt-2">Left click to select · Right click to view details</p>
              </div>
            )}
            <div className="flex items-center justify-between p-4 bg-white dark:bg-zinc-800 rounded-lg border-2 border-zinc-200 dark:border-zinc-700">
              <div className="flex items-center gap-2">
                <User className="w-5 h-5 text-zinc-600 dark:text-zinc-400" />
                <span className="font-medium">
                  You ({gameState.playerColor === 'w' ? 'White' : 'Black'})
                </span>
              </div>
              {isMyTurn && (
                <div className="flex items-center gap-2">
                  <Clock className="w-5 h-5 text-zinc-600 dark:text-zinc-400" />
                  <span className={`font-mono font-semibold ${timeLeft <= 5 ? 'text-red-600 dark:text-red-400 animate-pulse' : ''}`}>
                    {timeLeft}s
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-4">
            {/* Game status */}
            <div className="p-4 bg-white dark:bg-zinc-800 rounded-lg border-2 border-zinc-200 dark:border-zinc-700">
              <h3 className="text-sm font-semibold text-zinc-500 dark:text-zinc-400 uppercase mb-2">
                Status
              </h3>
              {gameState.gameStatus === 'waiting' && (
                <p className="text-lg font-medium text-yellow-600 dark:text-yellow-400">
                  Waiting for opponent
                </p>
              )}
              {gameState.gameStatus === 'active' && (
                <div>
                  <p className="text-lg font-medium text-green-600 dark:text-green-400 mb-1">
                    Game in progress
                  </p>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    {isMyTurn ? "Your turn" : "Opponent's turn"}
                  </p>
                </div>
              )}
              {gameState.gameStatus === 'ended' && (
                <div>
                  <p className="text-lg font-medium text-zinc-900 dark:text-zinc-50 mb-1">
                    Game Over
                  </p>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    {gameState.winner === 'draw' 
                      ? 'Draw' 
                      : `${gameState.winner === 'white' ? 'White' : 'Black'} wins!`}
                  </p>
                </div>
              )}
            </div>

            {/* Market */}
            {gameState.gameStatus !== 'waiting' && (
              <div className="p-4 bg-white dark:bg-zinc-800 rounded-lg border-2 border-zinc-200 dark:border-zinc-700">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-zinc-500 dark:text-zinc-400 uppercase">
                    Market
                  </h3>
                  <span className="text-xs text-zinc-500 dark:text-zinc-500">
                    Deck: {gameState.marketDeckSize}
                  </span>
                </div>
                <div className="space-y-2">
                  {gameState.marketSlots.map((slot, index) => {
                    if (!slot) {
                      return (
                        <div
                          key={`empty-${index}`}
                          className="flex items-center justify-between p-2 bg-zinc-100 dark:bg-zinc-900 rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 opacity-50"
                        >
                          <span className="text-xs text-zinc-400 dark:text-zinc-600">Empty</span>
                        </div>
                      );
                    }

                    const canAfford = isMyTurn && playerTotalGold >= slot.buyCost;
                    const isSelected = selectedMarketIndex === index;

                    return (
                      <MarketSlotComponent
                        key={slot.id}
                        slot={slot}
                        selected={isSelected}
                        canAfford={canAfford}
                        disabled={!isMyTurn || !canAfford}
                        onClick={() => handleMarketCardClick(index)}
                        onRightClick={() => setDetailCard(slot.cardType)}
                      />
                    );
                  })}
                </div>
                <p className="text-xs text-zinc-400 dark:text-zinc-500 text-center mt-2">Left click to buy · Right click to view details</p>
              </div>
            )}

          </div>
          </>)}
        </div>
      </div>

      {/* Help dialog */}
      {helpPage !== null && (() => {
        const HELP_PAGES: { title: string; body: string; image?: typeof HelpMove }[] = [
          {
            title: 'Welcome',
            body: 'Welcome to the Deck of Chess! In this game, you build a deck in order to command your pieces with the goal of capturing the opponent\'s king.',
          },
          {
            title: 'Playing Cards',
            body: 'At the beginning of your turn, you draw three cards from YOUR deck and gain +3 gold. Each card has a playing cost — you pay that much gold to play the card. To play a card, first select it, then EITHER select a valid chess piece on the board OR drag a piece to move it.',
            image: HelpMove,
          },
          {
            title: 'The Market',
            body: 'The Market allows you to buy new cards to put in your deck, if you can afford its buying cost during your turn. Bought cards go into your discard pile. If you buy a chess piece, you also get to place it on the board. Be careful — buying too many weak cards might clutter your deck!',
            image: HelpMarket,
          },
          {
            title: 'Stoning Cards',
            body: 'During your turn, you have the option to STONE a card, which means it is permanently put into play (separate from your hand). You can use its effect every turn, paying its usual playing cost.',
            image: HelpStone,
          },
          {
            title: 'Converting Cards',
            body: 'During your turn, you can CONVERT a card, which means you don\'t use its effect but instead turn it into gold.',
            image: HelpConvert,
          },
          {
            title: 'The Safe',
            body: 'At the end of your turn, half of your remaining gold (rounded down) is saved into a SAFE — the other half is discarded. Gold stored in the safe is permanent and can be used for any action.',
            image: HelpSafe,
          },
          {
            title: 'Stone Ritual',
            body: 'Choose one of your pawns. If four of your other pawns sit below it in a star pattern, they are sacrificed to destroy the opponent\'s king — you win! For example, if white chooses d5, the star pawns must be at f4, e2, c2, and b4.',
            image: HelpRitual,
          },
        ];
        const page = HELP_PAGES[helpPage];
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => setHelpPage(null)}>
            <div className="relative w-full max-w-md mx-4 bg-white dark:bg-zinc-800 rounded-xl border-2 border-zinc-200 dark:border-zinc-700 shadow-2xl" onClick={e => e.stopPropagation()}>
              {/* Close */}
              <button onClick={() => setHelpPage(null)} className="absolute top-3 right-3 p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors">
                <X className="w-5 h-5" />
              </button>
              {/* Content */}
              <div className="px-8 pt-8 pb-6">
                <p className="text-xs font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider mb-1">
                  {helpPage + 1} / {HELP_PAGES.length}
                </p>
                <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-50 mb-4">{page.title}</h2>
                {page.image && (
                  <div className="mb-4 rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-700 max-h-[50vh]">
                    <Image src={page.image} alt={page.title} className="w-full h-auto max-h-[50vh] object-contain" />
                  </div>
                )}
                <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">{page.body}</p>
              </div>
              {/* Navigation */}
              <div className="flex items-center justify-between px-8 pb-6">
                <button
                  onClick={() => setHelpPage(Math.max(0, helpPage - 1))}
                  disabled={helpPage === 0}
                  className="flex items-center gap-1 px-3 py-2 text-sm font-medium text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-700 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-600 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" /> Back
                </button>
                <button
                  onClick={() => {
                    if (helpPage < HELP_PAGES.length - 1) setHelpPage(helpPage + 1);
                    else setHelpPage(null);
                  }}
                  className="flex items-center gap-1 px-3 py-2 text-sm font-medium text-white bg-blue-600 dark:bg-blue-500 rounded-lg hover:bg-blue-700 dark:hover:bg-blue-600 transition-colors"
                >
                  {helpPage < HELP_PAGES.length - 1 ? (<>Next <ChevronRight className="w-4 h-4" /></>) : 'Got it!'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Card detail dialog */}
      {detailCard && (
        <CardDetailDialog cardType={detailCard} onClose={() => setDetailCard(null)} />
      )}
    </div>
  );
}
