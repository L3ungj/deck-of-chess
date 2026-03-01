import 'dotenv/config';
import { Server } from 'socket.io';
import { ChessEngine, Square } from './chess-engine';
import { createInitialDeck, createMarketDeck, refillMarket, drawCards, PlayerDeckState, CardInHand, MarketCard, MarketState, CardType, CARD_COSTS, getCardCosts, getCardPlayType, needsBoardPlacement, isChessPiece, CHESS_SYMBOL_TO_CARD_TYPE, CARD_TYPE_TO_CHESS_SYMBOL, totalGold, spendGold } from './deck';

const PORT = parseInt(process.env.PORT || '3001', 10);

// Create Socket.io server
const io = new Server(PORT, {
  cors: {
    origin: process.env.CLIENT_URL || 'http://localhost:3000',
    methods: ['GET', 'POST'],
  },
});

// Types
interface Player {
  id: string;
  color: 'w' | 'b' | null;
  connected: boolean;
}

interface GameState {
  chess: ChessEngine;
  players: {
    white: Player | null;
    black: Player | null;
  };
  currentTurn: 'w' | 'b';
  moveHistory: string[]; // FEN history
  turnStartTime: number;
  gameStatus: 'waiting' | 'active' | 'ended';
  winner?: 'white' | 'black' | 'draw';
  turnPhase: 'draw' | 'play'; // track turn phase
  // Deck states for each player
  deckStates: {
    white: PlayerDeckState;
    black: PlayerDeckState;
  };
  goldPerTurn: number; // gold gained per turn (default 3)
  market: MarketState;  // shared market
  playedPieceTypes: Set<CardType>; // piece types already moved this turn
  /** Squares where captures happened last turn (available for Recapture). */
  lastCaptureSquares: string[];
  /** Squares where captures are happening during the current turn. */
  currentCaptureSquares: string[];
  /** Squares with invincible pieces (cannot be captured). Cleared at caster's next turn start. */
  invincibleSquares: { square: string; caster: 'w' | 'b' }[];
  /** Squares with petrified pieces (cannot move). Cleared at caster's next turn start. */
  petrifiedSquares: { square: string; caster: 'w' | 'b' }[];
  /** Squares where pawns were sacrificed by a Stone Ritual (permanent visual markers). */
  ritualSquares: string[];
}

// Custom error for invalid turn moves
class InvalidTurnMoveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidTurnMoveError';
  }
}

// In-memory game storage
const games = new Map<string, GameState>();

// Helper functions
// Custom starting position: King on e-file + pawns on d & e files
const INITIAL_FEN = '3gk3/3pp3/8/8/8/8/3PP3/3GK3 w - - 0 1';

// ── Demo room configurations ──
interface DemoRoomConfig {
  fen: string;
  gold: number;
  safeGold: number;
  deck: CardType[];
}

const DEMO_ROOMS: Record<string, DemoRoomConfig> = {
  R1TUAL: {
    fen: '3nkrgb/q1npprb1/1q6/3P4/1P2PP2/3NK3/2P1P3/8 w - - 0 1',
    gold: 5,
    safeGold: 10,
    deck: ['king', 'pawn', 'stoneritual'],
  },
  SP3LLS: {
    fen: '3gk3/3pp3/8/8/8/8/3PP3/3GK3 w - - 0 1',
    gold: 5,
    safeGold: 100,
    deck: ['king', 'pawn', 'pawn', 'recapture', 'clone', 'invincibility', 'petrify', 'goldmine'],
  },
};

function createGame(roomId: string): GameState {
  // ── Demo room overrides ──
  const upperRoom = roomId.toUpperCase();
  const demoConfig = DEMO_ROOMS[upperRoom];

  const fen = demoConfig?.fen ?? INITIAL_FEN;

  // Create initial decks for both players
  const buildDeck = (color: 'w' | 'b') => {
    const prefix = color;
    if (demoConfig) {
      const cards: CardInHand[] = demoConfig.deck.map((ct, i) => ({ id: `${prefix}-${ct}-${i}`, cardType: ct }));
      return cards; // no shuffle for demo — predictable hand
    }
    return createInitialDeck(color);
  };

  const whiteDeck = buildDeck('w');
  const blackDeck = buildDeck('b');

  // Draw initial cards for each player
  const drawCount = demoConfig ? demoConfig.deck.length : 3;
  const whiteDrawResult = drawCards(whiteDeck, [], drawCount);
  const blackDrawResult = drawCards(blackDeck, [], drawCount);

  // Create shared market
  const marketDeck = createMarketDeck();
  const market: MarketState = { slots: [null, null, null, null, null], deck: marketDeck };
  refillMarket(market);

  return {
    chess: new ChessEngine(fen),
    players: {
      white: null,
      black: null,
    },
    currentTurn: 'w',
    moveHistory: [fen],
    turnStartTime: Date.now(),
    gameStatus: 'waiting',
    turnPhase: 'play',
    deckStates: {
      white: {
        deck: whiteDrawResult.newDeck,
        hand: whiteDrawResult.drawnCards,
        discard: whiteDrawResult.newDiscard,
        stonedCards: [],
        gold: demoConfig?.gold ?? 3,
        safeGold: demoConfig?.safeGold ?? 0,
      },
      black: {
        deck: blackDrawResult.newDeck,
        hand: blackDrawResult.drawnCards,
        discard: blackDrawResult.newDiscard,
        stonedCards: [],
        gold: demoConfig?.gold ?? 0,
        safeGold: demoConfig?.safeGold ?? 0,
      },
    },
    goldPerTurn: 3,
    market,
    playedPieceTypes: new Set(),
    lastCaptureSquares: [],
    currentCaptureSquares: [],
    invincibleSquares: [],
    petrifiedSquares: [],
    ritualSquares: [],
  };
}

function assignPlayerColor(game: GameState, socketId: string): 'w' | 'b' | null {
  if (!game.players.white) {
    game.players.white = { id: socketId, color: 'w', connected: true };
    return 'w';
  } else if (!game.players.black) {
    game.players.black = { id: socketId, color: 'b', connected: true };
    return 'b';
  }
  return null;
}

function getPlayerColor(game: GameState, socketId: string): 'w' | 'b' | null {
  if (game.players.white?.id === socketId) return 'w';
  if (game.players.black?.id === socketId) return 'b';
  return null;
}

function isGameFull(game: GameState): boolean {
  return game.players.white !== null && game.players.black !== null;
}

// Socket.io event handlers
io.on('connection', (socket) => {
  console.log(`Client connected: ${socket.id}`);

  // Join or create a room
  socket.on('joinRoom', (roomId: string) => {
    console.log(`${socket.id} attempting to join room: ${roomId}`);

    // Get or create game
    let game = games.get(roomId);
    if (!game) {
      game = createGame(roomId);
      games.set(roomId, game);
    }

    // Check if player is reconnecting
    const existingColor = getPlayerColor(game, socket.id);
    let playerColor: 'w' | 'b' | null;

    if (existingColor) {
      // Reconnecting player
      playerColor = existingColor;
      const player = game.players[existingColor === 'w' ? 'white' : 'black'];
      if (player) {
        player.connected = true;
      }
    } else {
      // New player
      playerColor = assignPlayerColor(game, socket.id);
    }

    if (playerColor === null) {
      console.error(`[${socket.id}] Room full: ${roomId}`);
      // Send info about which players are disconnected so UI can offer takeover
      socket.join(roomId);
      socket.emit('roomFull', {
        message: 'Room is full',
        whiteConnected: game.players.white?.connected ?? false,
        blackConnected: game.players.black?.connected ?? false,
        fen: game.chess.fen(),
        gameStatus: game.gameStatus,
        currentTurn: game.currentTurn,
      });
      return;
    }

    socket.join(roomId);

    // Get player's deck state
    const deckState = playerColor === 'w' ? game.deckStates.white : game.deckStates.black;
    const opponentDeckState = playerColor === 'w' ? game.deckStates.black : game.deckStates.white;

    // Send current game state to the joining player
    socket.emit('roomJoined', {
      roomId,
      playerColor,
      fen: game.chess.fen(),
      moveHistory: game.moveHistory,
      currentTurn: game.currentTurn,
      gameStatus: game.gameStatus,
      turnStartTime: game.turnStartTime,
      turnPhase: game.turnPhase,
      // Player's own deck state (full info)
      hand: deckState.hand,
      gold: deckState.gold,
      safeGold: deckState.safeGold,
      deckSize: deckState.deck.length,
      discardSize: deckState.discard.length,
      stonedCards: deckState.stonedCards,
      // Opponent's deck state (limited info)
      opponentConnected: (playerColor === 'w' ? game.players.black?.connected : game.players.white?.connected) ?? false,
      opponentHandSize: opponentDeckState.hand.length,
      opponentHand: opponentDeckState.hand,
      opponentGold: opponentDeckState.gold,
      opponentSafeGold: opponentDeckState.safeGold,
      opponentDeckSize: opponentDeckState.deck.length,
      opponentDiscardSize: opponentDeckState.discard.length,
      opponentStonedCards: opponentDeckState.stonedCards,
      // Market
      marketSlots: game.market.slots,
      marketDeckSize: game.market.deck.length,
      // Recapture
      lastCaptureSquares: game.lastCaptureSquares,
      invincibleSquares: game.invincibleSquares,
      petrifiedSquares: game.petrifiedSquares,
      ritualSquares: game.ritualSquares,
    });

    // If game is now full and was waiting, start it
    if (isGameFull(game) && game.gameStatus === 'waiting') {
      game.gameStatus = 'active';
      game.turnStartTime = Date.now();
      io.to(roomId).emit('gameStart', {
        whitePlayer: game.players.white?.id,
        blackPlayer: game.players.black?.id,
        currentTurn: game.currentTurn,
        turnStartTime: game.turnStartTime,
      });
    }

    // Notify other players in the room
    socket.to(roomId).emit('playerJoined', {
      playerColor,
      playerId: socket.id,
      gameStatus: game.gameStatus,
    });
  });

  // Handle play drag card (piece movement + recapture)
  socket.on('playDragCard', ({ roomId, cardId, move }: { 
    roomId: string; 
    cardId: string; 
    move: { from: string; to: string; promotion?: string } 
  }) => {
    console.log(`[${socket.id}] playDragCard: roomId=${roomId}, cardId=${cardId}, move=${JSON.stringify(move)}`);
    
    try {
      const game = games.get(roomId);
      if (!game) {
        throw new InvalidTurnMoveError('Game not found');
      }

      if (game.gameStatus !== 'active') {
        throw new InvalidTurnMoveError('Game not active');
      }

      const playerColor = getPlayerColor(game, socket.id);
      if (!playerColor) {
        throw new InvalidTurnMoveError('You are not in this game');
      }

      if (playerColor !== game.currentTurn) {
        throw new InvalidTurnMoveError('Not your turn');
      }

      if (game.turnPhase !== 'play') {
        throw new InvalidTurnMoveError('Not in play phase');
      }

      const deckState = playerColor === 'w' ? game.deckStates.white : game.deckStates.black;

      // Find the card in player's hand or stoned cards
      let cardIndex = deckState.hand.findIndex(c => c.id === cardId);
      let isStoned = false;
      let card: CardInHand;

      if (cardIndex !== -1) {
        card = deckState.hand[cardIndex];
        if (card.played) {
          throw new InvalidTurnMoveError('Card has already been played this turn');
        }
      } else {
        // Check stoned cards
        cardIndex = deckState.stonedCards.findIndex(c => c.id === cardId);
        if (cardIndex === -1) {
          throw new InvalidTurnMoveError('Card not in hand or stoned cards');
        }
        card = deckState.stonedCards[cardIndex];
        if (card.played) {
          throw new InvalidTurnMoveError('Card was stoned this turn and cannot be played yet');
        }
        isStoned = true;
      }

      // Check if player has enough gold
      const playCost = getCardCosts(card.cardType).play;
      if (totalGold(deckState) < playCost) {
        throw new InvalidTurnMoveError(`Not enough gold (need ${playCost}, have ${totalGold(deckState)})`);
      }

      // ── Recapture spell handling ──
      if (card.cardType === 'recapture') {
        if (game.lastCaptureSquares.length === 0) {
          throw new InvalidTurnMoveError('No captures to recapture this turn');
        }
        const fromSq = move.from as Square;
        const toSq = move.to as Square;

        // Target must be one of the lastCaptureSquares
        if (!game.lastCaptureSquares.includes(move.to)) {
          throw new InvalidTurnMoveError('Target square is not a capture square');
        }

        // Source piece must belong to player
        const srcPiece = game.chess.get(fromSq);
        if (!srcPiece) throw new InvalidTurnMoveError('No piece at source square');
        if (srcPiece.color !== playerColor) throw new InvalidTurnMoveError('That is not your piece');

        // Source must not be petrified
        if (game.petrifiedSquares.some(p => p.square === move.from)) {
          throw new InvalidTurnMoveError('That piece is petrified and cannot move');
        }

        // Target must have an opponent piece
        const tgtPiece = game.chess.get(toSq);
        if (!tgtPiece || tgtPiece.color === playerColor) {
          throw new InvalidTurnMoveError('No opponent piece to recapture at that square');
        }

        // Target must not be invincible
        if (game.invincibleSquares.some(p => p.square === move.to)) {
          throw new InvalidTurnMoveError('That piece is invincible and cannot be captured');
        }

        // Perform the recapture: remove target, move source there
        game.chess.remove(toSq);
        game.chess.remove(fromSq);
        game.chess.put({ type: srcPiece.type, color: srcPiece.color }, toSq);
        game.chess.setTurn(playerColor);

        // Deduct gold and mark card as played
        spendGold(deckState, playCost);
        card.played = true;

        // Remove this square from the list
        game.lastCaptureSquares = game.lastCaptureSquares.filter(s => s !== move.to);

        // Track recapture as a capture so the opponent can recapture back
        game.currentCaptureSquares.push(move.to);

        // Update game state
        game.moveHistory.push(game.chess.fen());
        game.turnStartTime = Date.now();

        // Check if king was captured (win condition)
        const opponentColor = playerColor === 'w' ? 'b' : 'w';
        const board = game.chess.board();
        let opponentKingExists = false;
        for (const row of board) {
          for (const square of row) {
            if (square && square.type === 'k' && square.color === opponentColor) {
              opponentKingExists = true;
              break;
            }
          }
          if (opponentKingExists) break;
        }

        if (!opponentKingExists) {
          game.gameStatus = 'ended';
          game.winner = playerColor === 'w' ? 'white' : 'black';
          io.to(roomId).emit('gameOver', {
            winner: game.winner,
            reason: 'kingCaptured',
            fen: game.chess.fen(),
          });
        }

        const opponentDeckState = playerColor === 'w' ? game.deckStates.black : game.deckStates.white;

        io.to(roomId).emit('dragCardPlayed', {
          playerColor,
          cardId,
          cardType: card.cardType,
          move: { from: move.from, to: move.to },
          fen: game.chess.fen(),
          moveHistory: game.moveHistory,
          turnStartTime: game.turnStartTime,
          gameStatus: game.gameStatus,
          hand: deckState.hand,
          gold: deckState.gold,
          safeGold: deckState.safeGold,
          deckSize: deckState.deck.length,
          discardSize: deckState.discard.length,
          stonedCards: deckState.stonedCards,
          opponentHandSize: opponentDeckState.hand.length,
          opponentHand: opponentDeckState.hand,
          opponentGold: opponentDeckState.gold,
          opponentSafeGold: opponentDeckState.safeGold,
          opponentStonedCards: opponentDeckState.stonedCards,
          marketSlots: game.market.slots,
          marketDeckSize: game.market.deck.length,
          playedPieceTypes: Array.from(game.playedPieceTypes),
          lastCaptureSquares: game.lastCaptureSquares,
          invincibleSquares: game.invincibleSquares,
          petrifiedSquares: game.petrifiedSquares,
          ritualSquares: game.ritualSquares,
        });
        return; // early return — recapture handled
      }

      // ── Normal piece card handling ──
      if (getCardPlayType(card.cardType) !== 'drag') {
        throw new InvalidTurnMoveError('This card does not make a move');
      }

      const cardType = card.cardType;

      // Enforce one move per piece type per turn
      if (game.playedPieceTypes.has(cardType)) {
        throw new InvalidTurnMoveError(`Already moved a ${cardType} this turn`);
      }

      // Check if the piece being moved matches the card type
      const piece = game.chess.get(move.from as Square);
      if (!piece) {
        throw new InvalidTurnMoveError('No piece at source square');
      }

      const movingPieceType = CHESS_SYMBOL_TO_CARD_TYPE[piece.type];

      if (movingPieceType !== cardType) {
        throw new InvalidTurnMoveError(`Card is for ${cardType}, but you're trying to move a ${movingPieceType}`);
      }

      // Validate the piece color matches player
      if (piece.color !== playerColor) {
        throw new InvalidTurnMoveError('Cannot move opponent\'s piece');
      }

      // Enforce petrified: piece cannot move if petrified
      if (game.petrifiedSquares.some(p => p.square === move.from)) {
        throw new InvalidTurnMoveError('That piece is petrified and cannot move');
      }

      // Check if target square has an opponent piece (capture detection)
      const targetPiece = game.chess.get(move.to as Square);
      const isCapture = targetPiece && targetPiece.color !== playerColor;

      // Enforce invincible: target piece cannot be captured
      if (isCapture && game.invincibleSquares.some(p => p.square === move.to)) {
        throw new InvalidTurnMoveError('That piece is invincible and cannot be captured');
      }

      const result = game.chess.move(move);
      if (!result) {
        throw new InvalidTurnMoveError('Invalid chess move');
      }

      // Track capture for Recapture spell
      if (isCapture) {
        game.currentCaptureSquares.push(move.to);
      }

      // Ensure turn stays the same until player ends turn
      game.chess.setTurn(playerColor); 

      // Track piece type as used this turn
      game.playedPieceTypes.add(cardType);

      // Deduct gold and mark card as played
      spendGold(deckState, playCost);
      card.played = true;

      // Update game state
      game.moveHistory.push(game.chess.fen());
      game.turnStartTime = Date.now();

      // Check if king was captured (win condition)
      const opponentColor = playerColor === 'w' ? 'b' : 'w';
      let kingCaptured = false;
      
      // Check if opponent king is still on the board
      const board = game.chess.board();
      let opponentKingExists = false;
      for (let row of board) {
        for (let square of row) {
          if (square && square.type === 'k' && square.color === opponentColor) {
            opponentKingExists = true;
            break;
          }
        }
        if (opponentKingExists) break;
      }

      if (!opponentKingExists) {
        kingCaptured = true;
        game.gameStatus = 'ended';
        game.winner = playerColor === 'w' ? 'white' : 'black';
        
        io.to(roomId).emit('gameOver', {
          winner: game.winner,
          reason: 'kingCaptured',
          fen: game.chess.fen(),
        });
      }

      const opponentDeckState = playerColor === 'w' ? game.deckStates.black : game.deckStates.white;

      // Broadcast card play to all players in room
      io.to(roomId).emit('dragCardPlayed', {
        playerColor,
        cardId,
        cardType: card.cardType,
        move: result,
        fen: game.chess.fen(),
        moveHistory: game.moveHistory,
        turnStartTime: game.turnStartTime,
        gameStatus: game.gameStatus,
        // Updated deck state for current player
        hand: deckState.hand,
        gold: deckState.gold,
        safeGold: deckState.safeGold,
        deckSize: deckState.deck.length,
        discardSize: deckState.discard.length,
        stonedCards: deckState.stonedCards,
        // Opponent info
        opponentHandSize: opponentDeckState.hand.length,
        opponentHand: opponentDeckState.hand,
        opponentGold: opponentDeckState.gold,
        opponentSafeGold: opponentDeckState.safeGold,
        opponentStonedCards: opponentDeckState.stonedCards,
        // Market
        marketSlots: game.market.slots,
        marketDeckSize: game.market.deck.length,
        // Played piece types this turn
        playedPieceTypes: Array.from(game.playedPieceTypes),
        invincibleSquares: game.invincibleSquares,
        petrifiedSquares: game.petrifiedSquares,
        ritualSquares: game.ritualSquares,
      });
    } catch (error) {
      if (error instanceof InvalidTurnMoveError) {
        console.error(`[${socket.id}] playDragCard: ${error.message} - ${roomId}`);
        socket.emit('error', { message: error.message });
      } else {
        console.error(`[${socket.id}] playDragCard: Unexpected error - ${roomId}`, error);
        socket.emit('error', { message: 'An unexpected error occurred' });
      }
    }
  });

  // Handle play apply card (clone, invincibility, petrify, goldmine)
  socket.on('playApplyCard', ({ roomId, cardId, targetSquare }: {
    roomId: string;
    cardId: string;
    targetSquare: string;
  }) => {
    console.log(`[${socket.id}] playApplyCard: roomId=${roomId}, cardId=${cardId}, target=${targetSquare}`);

    try {
      const game = games.get(roomId);
      if (!game) throw new InvalidTurnMoveError('Game not found');
      if (game.gameStatus !== 'active') throw new InvalidTurnMoveError('Game not active');

      const playerColor = getPlayerColor(game, socket.id);
      if (!playerColor) throw new InvalidTurnMoveError('You are not in this game');
      if (playerColor !== game.currentTurn) throw new InvalidTurnMoveError('Not your turn');

      const deckState = playerColor === 'w' ? game.deckStates.white : game.deckStates.black;

      // Find the card in hand or stoned cards
      let cardIndex = deckState.hand.findIndex(c => c.id === cardId);
      let isStoned = false;
      let card: CardInHand;

      if (cardIndex !== -1) {
        card = deckState.hand[cardIndex];
        if (card.played) throw new InvalidTurnMoveError('Card has already been played this turn');
      } else {
        cardIndex = deckState.stonedCards.findIndex(c => c.id === cardId);
        if (cardIndex === -1) throw new InvalidTurnMoveError('Card not in hand or stoned cards');
        card = deckState.stonedCards[cardIndex];
        if (card.played) throw new InvalidTurnMoveError('Card was stoned this turn and cannot be played yet');
        isStoned = true;
      }

      if (getCardPlayType(card.cardType) !== 'apply') {
        throw new InvalidTurnMoveError('Card is not an apply-type card');
      }

      const applyType = card.cardType;

      // Stone Ritual can only be played from stoned cards
      if (applyType === 'stoneritual' && !isStoned) {
        throw new InvalidTurnMoveError('Stone Ritual must be stoned before it can be played');
      }

      // Check gold cost (stoneritual is free once stoned)
      const playCost = applyType === 'stoneritual' ? 0 : getCardCosts(applyType).play;
      if (playCost < 0) throw new InvalidTurnMoveError('This card cannot be actively played');
      if (totalGold(deckState) < playCost) {
        throw new InvalidTurnMoveError(`Not enough gold (need ${playCost}, have ${totalGold(deckState)})`);
      }

      const targetPiece = game.chess.get(targetSquare as Square);

      // ── Clone ──
      if (applyType === 'clone') {
        if (!targetPiece) throw new InvalidTurnMoveError('No piece on target square');
        if (targetPiece.color !== playerColor) throw new InvalidTurnMoveError('Can only clone your own piece');
        if (targetPiece.type === 'k') throw new InvalidTurnMoveError('Cannot clone the king');

        // Compute the square directly behind (toward player's back rank)
        const file = targetSquare[0];
        const rank = parseInt(targetSquare[1], 10);
        const behindRank = playerColor === 'w' ? rank - 1 : rank + 1;

        if (behindRank < 1 || behindRank > 8) {
          throw new InvalidTurnMoveError('No room behind that piece (edge of board)');
        }

        const behindSquare = file + behindRank.toString();
        const occupant = game.chess.get(behindSquare as Square);
        if (occupant) {
          throw new InvalidTurnMoveError(`Square ${behindSquare} is not vacant`);
        }

        // Place the clone
        game.chess.put({ type: targetPiece.type, color: targetPiece.color }, behindSquare as Square);
      }

      // ── Invincibility ──
      else if (applyType === 'invincibility') {
        if (!targetPiece) throw new InvalidTurnMoveError('No piece on target square');
        if (targetPiece.type === 'k') throw new InvalidTurnMoveError('Cannot make the king invincible');

        // Check if already invincible
        if (game.invincibleSquares.some(p => p.square === targetSquare)) {
          throw new InvalidTurnMoveError('That piece is already invincible');
        }

        game.invincibleSquares.push({ square: targetSquare, caster: playerColor });
      }

      // ── Petrify ──
      else if (applyType === 'petrify') {
        if (!targetPiece) throw new InvalidTurnMoveError('No piece on target square');

        // Check if already petrified
        if (game.petrifiedSquares.some(p => p.square === targetSquare)) {
          throw new InvalidTurnMoveError('That piece is already petrified');
        }

        game.petrifiedSquares.push({ square: targetSquare, caster: playerColor });
      }

      // ── Gold Mine ──
      else if (applyType === 'goldmine') {
        if (!targetPiece) throw new InvalidTurnMoveError('No piece on target square');
        if (targetPiece.type !== 'g') throw new InvalidTurnMoveError('Target must be a Gold Mine piece');
        if (targetPiece.color !== playerColor) throw new InvalidTurnMoveError('Can only harvest your own Gold Mine');

        // Gain +2 gold
        deckState.gold += 2;
      }

      // ── Stone Ritual ──
      else if (applyType === 'stoneritual') {
        if (!targetPiece) throw new InvalidTurnMoveError('No piece on target square');
        if (targetPiece.type !== 'p') throw new InvalidTurnMoveError('Target must be a pawn');
        if (targetPiece.color !== playerColor) throw new InvalidTurnMoveError('Must choose your own pawn');

        // Compute star offsets: 4 points of a pentagram below the chosen pawn
        // For white: below = lower rank numbers; for black: below = higher rank numbers
        const fileIdx = targetSquare.charCodeAt(0) - 'a'.charCodeAt(0); // 0-7
        const rank = parseInt(targetSquare[1], 10); // 1-8
        const dir = playerColor === 'w' ? -1 : 1; // direction toward player's back rank

        const starOffsets = [
          { df: +2, dr: 1 * dir },  // right arm
          { df: +1, dr: 3 * dir },  // bottom right
          { df: -1, dr: 3 * dir },  // bottom left
          { df: -2, dr: 1 * dir },  // left arm
        ];

        const starSquares: string[] = [];
        for (const off of starOffsets) {
          const f = fileIdx + off.df;
          const r = rank + off.dr;
          if (f < 0 || f > 7 || r < 1 || r > 8) {
            throw new InvalidTurnMoveError('Star pattern extends off the board');
          }
          const sq = String.fromCharCode('a'.charCodeAt(0) + f) + r.toString();
          const piece = game.chess.get(sq as Square);
          if (!piece || piece.type !== 'p' || piece.color !== playerColor) {
            throw new InvalidTurnMoveError(`No friendly pawn at ${sq} — star pattern incomplete`);
          }
          starSquares.push(sq);
        }

        // Star is complete! Sacrifice the 5 pawns (4 star + chosen tip)
        const allSacrificed = [targetSquare, ...starSquares];
        game.ritualSquares.push(...allSacrificed);

        // Destroy the opponent's king
        const opponentColor = playerColor === 'w' ? 'b' : 'w';
        const board = game.chess.board();
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const cell = board[r][c];
            if (cell && cell.type === 'k' && cell.color === opponentColor) {
              const sq = String.fromCharCode('a'.charCodeAt(0) + c) + (8 - r).toString();
              game.chess.remove(sq as Square);
            }
          }
        }

        // Mark game as ended — ritual caster wins (gameOver emitted after applyCardPlayed)
        game.gameStatus = 'ended';
        game.winner = playerColor === 'w' ? 'white' : 'black';
      }

      else {
        throw new InvalidTurnMoveError(`Card type ${applyType} is not handled by playApplyCard`);
      }

      // Deduct gold and mark card as played
      spendGold(deckState, playCost);
      card.played = true;

      // Keep turn on current player
      game.chess.setTurn(playerColor);

      game.moveHistory.push(game.chess.fen());
      game.turnStartTime = Date.now();

      const opponentDeckState = playerColor === 'w' ? game.deckStates.black : game.deckStates.white;

      io.to(roomId).emit('applyCardPlayed', {
        playerColor,
        cardId,
        cardType: applyType,
        targetSquare,
        fen: game.chess.fen(),
        moveHistory: game.moveHistory,
        turnStartTime: game.turnStartTime,
        gameStatus: game.gameStatus,
        hand: deckState.hand,
        gold: deckState.gold,
        safeGold: deckState.safeGold,
        deckSize: deckState.deck.length,
        discardSize: deckState.discard.length,
        stonedCards: deckState.stonedCards,
        opponentHandSize: opponentDeckState.hand.length,
        opponentHand: opponentDeckState.hand,
        opponentGold: opponentDeckState.gold,
        opponentSafeGold: opponentDeckState.safeGold,
        opponentStonedCards: opponentDeckState.stonedCards,
        marketSlots: game.market.slots,
        marketDeckSize: game.market.deck.length,
        invincibleSquares: game.invincibleSquares,
        petrifiedSquares: game.petrifiedSquares,
        ritualSquares: game.ritualSquares,
      });

      // Emit gameOver after applyCardPlayed so clients update the board first
      if (game.gameStatus === 'ended' && game.winner) {
        io.to(roomId).emit('gameOver', {
          winner: game.winner,
          reason: applyType === 'stoneritual' ? 'stoneRitual' : 'unknown',
          fen: game.chess.fen(),
        });
      }
    } catch (error) {
      if (error instanceof InvalidTurnMoveError) {
        console.error(`[${socket.id}] playApplyCard: ${error.message} - ${roomId}`);
        socket.emit('error', { message: error.message });
      } else {
        console.error(`[${socket.id}] playApplyCard: Unexpected error - ${roomId}`, error);
        socket.emit('error', { message: 'An unexpected error occurred' });
      }
    }
  });

  // Handle buy card from market
  socket.on('buyCard', ({ roomId, marketIndex, square }: { roomId: string; marketIndex: number; square: string }) => {
    console.log(`[${socket.id}] buyCard: roomId=${roomId}, marketIndex=${marketIndex}, square=${square}`);

    try {
      const game = games.get(roomId);
      if (!game) throw new InvalidTurnMoveError('Game not found');

      if (game.gameStatus !== 'active') throw new InvalidTurnMoveError('Game not active');

      const playerColor = getPlayerColor(game, socket.id);
      if (!playerColor) throw new InvalidTurnMoveError('You are not in this game');

      if (playerColor !== game.currentTurn) throw new InvalidTurnMoveError('Not your turn');

      // Validate market index
      if (marketIndex < 0 || marketIndex >= game.market.slots.length) {
        throw new InvalidTurnMoveError('Invalid market slot');
      }

      const marketCard = game.market.slots[marketIndex];
      if (!marketCard) throw new InvalidTurnMoveError('Market slot is empty');

      const deckState = playerColor === 'w' ? game.deckStates.white : game.deckStates.black;
      const opponentDeckState = playerColor === 'w' ? game.deckStates.black : game.deckStates.white;

      // Check if player can afford it
      if (totalGold(deckState) < marketCard.buyCost) {
        throw new InvalidTurnMoveError(`Not enough gold (need ${marketCard.buyCost}, have ${totalGold(deckState)})`);
      }

      // ── Gold Mine spell: requires board placement (like piece cards) ──
      if (marketCard.cardType === 'goldmine') {
        const sq = square as Square;
        const existingPiece = game.chess.get(sq);
        if (existingPiece) {
          throw new InvalidTurnMoveError('Target square is already occupied');
        }

        // Validate square is within the player's first two ranks
        const gmRank = parseInt(square[1], 10);
        if (playerColor === 'w' && gmRank > 2) {
          throw new InvalidTurnMoveError('White can only place Gold Mines on ranks 1-2');
        }
        if (playerColor === 'b' && gmRank < 7) {
          throw new InvalidTurnMoveError('Black can only place Gold Mines on ranks 7-8');
        }

        // Place the gold mine piece on the board
        const placed = game.chess.put({ type: 'g' as any, color: playerColor }, sq);
        if (!placed) {
          throw new InvalidTurnMoveError('Failed to place Gold Mine on the board');
        }

        // Deduct gold
        spendGold(deckState, marketCard.buyCost);

        // Add bought card to player's discard pile
        const boughtCard: CardInHand = {
          id: marketCard.id,
          cardType: marketCard.cardType,
        };
        deckState.discard.push(boughtCard);

        // Remove card from market and refill
        game.market.slots[marketIndex] = null;
        refillMarket(game.market);

        // Update move history with new board state
        game.moveHistory.push(game.chess.fen());

        // Broadcast the buy to all players
        io.to(roomId).emit('cardBought', {
          playerColor,
          marketIndex,
          square,
          boughtCard: { cardType: marketCard.cardType, buyCost: marketCard.buyCost },
          fen: game.chess.fen(),
          moveHistory: game.moveHistory,
          gold: deckState.gold,
          safeGold: deckState.safeGold,
          deckSize: deckState.deck.length,
          discardSize: deckState.discard.length,
          opponentGold: opponentDeckState.gold,
          opponentSafeGold: opponentDeckState.safeGold,
          marketSlots: game.market.slots,
          marketDeckSize: game.market.deck.length,
        });
        return;
      }

      // Cards that don't need board placement go straight to discard
      if (!needsBoardPlacement(marketCard.cardType)) {
        // Deduct gold
        spendGold(deckState, marketCard.buyCost);

        // Add bought card to player's discard pile
        const boughtCard: CardInHand = {
          id: marketCard.id,
          cardType: marketCard.cardType,
        };
        deckState.discard.push(boughtCard);

        // Remove card from market and refill
        game.market.slots[marketIndex] = null;
        refillMarket(game.market);

        // Broadcast the buy to all players
        io.to(roomId).emit('cardBought', {
          playerColor,
          marketIndex,
          square: null,
          boughtCard: { cardType: marketCard.cardType, buyCost: marketCard.buyCost },
          fen: game.chess.fen(),
          moveHistory: game.moveHistory,
          gold: deckState.gold,
          safeGold: deckState.safeGold,
          deckSize: deckState.deck.length,
          discardSize: deckState.discard.length,
          opponentGold: opponentDeckState.gold,
          opponentSafeGold: opponentDeckState.safeGold,
          marketSlots: game.market.slots,
          marketDeckSize: game.market.deck.length,
        });
        return;
      }

      // ── Card with board placement (chess pieces) ──
      const cardType = marketCard.cardType;

      // Validate the target square
      const sq = square as Square;
      const existingPiece = game.chess.get(sq);
      if (existingPiece) {
        throw new InvalidTurnMoveError('Target square is already occupied');
      }

      // Validate square is within the player's first two ranks
      const rank = parseInt(square[1], 10);
      if (playerColor === 'w' && rank > 2) {
        throw new InvalidTurnMoveError('White can only place pieces on ranks 1-2');
      }
      if (playerColor === 'b' && rank < 7) {
        throw new InvalidTurnMoveError('Black can only place pieces on ranks 7-8');
      }

      // Pawns cannot be placed on the back rank
      if (cardType === 'pawn' && (playerColor === 'w' ? rank === 1 : rank === 8)) {
        throw new InvalidTurnMoveError('Pawns cannot be placed on the first rank');
      }

      const chessPieceType = CARD_TYPE_TO_CHESS_SYMBOL[cardType] as 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

      // Place the piece on the board
      const placed = game.chess.put({ type: chessPieceType, color: playerColor }, sq);
      if (!placed) {
        throw new InvalidTurnMoveError('Failed to place piece on the board');
      }

      // Deduct gold
      spendGold(deckState, marketCard.buyCost);

      // Add bought card to player's discard pile (as a CardInHand)
      const boughtCard: CardInHand = {
        id: marketCard.id,
        cardType: marketCard.cardType,
      };
      deckState.discard.push(boughtCard);

      // Remove card from market and refill
      game.market.slots[marketIndex] = null;
      refillMarket(game.market);

      // Update move history with new board state
      game.moveHistory.push(game.chess.fen());

      // Broadcast the buy to all players
      io.to(roomId).emit('cardBought', {
        playerColor,
        marketIndex,
        square,
        boughtCard: { cardType: marketCard.cardType, buyCost: marketCard.buyCost },
        fen: game.chess.fen(),
        moveHistory: game.moveHistory,
        // Updated deck state for current player
        gold: deckState.gold,
        safeGold: deckState.safeGold,
        deckSize: deckState.deck.length,
        discardSize: deckState.discard.length,
        // Opponent info
        opponentGold: opponentDeckState.gold,
        opponentSafeGold: opponentDeckState.safeGold,
        // Market
        marketSlots: game.market.slots,
        marketDeckSize: game.market.deck.length,
      });
    } catch (error) {
      if (error instanceof InvalidTurnMoveError) {
        console.error(`[${socket.id}] buyCard: ${error.message} - ${roomId}`);
        socket.emit('error', { message: error.message });
      } else {
        console.error(`[${socket.id}] buyCard: Unexpected error - ${roomId}`, error);
        socket.emit('error', { message: 'An unexpected error occurred' });
      }
    }
  });

  // Handle stone card (permanently commit a hand card)
  socket.on('stoneCard', ({ roomId, cardId }: { roomId: string; cardId: string }) => {
    console.log(`[${socket.id}] stoneCard: roomId=${roomId}, cardId=${cardId}`);

    try {
      const game = games.get(roomId);
      if (!game) throw new InvalidTurnMoveError('Game not found');
      if (game.gameStatus !== 'active') throw new InvalidTurnMoveError('Game not active');

      const playerColor = getPlayerColor(game, socket.id);
      if (!playerColor) throw new InvalidTurnMoveError('You are not in this game');
      if (playerColor !== game.currentTurn) throw new InvalidTurnMoveError('Not your turn');

      const deckState = playerColor === 'w' ? game.deckStates.white : game.deckStates.black;
      const opponentDeckState = playerColor === 'w' ? game.deckStates.black : game.deckStates.white;

      // Find card in hand
      const cardIndex = deckState.hand.findIndex(c => c.id === cardId);
      if (cardIndex === -1) throw new InvalidTurnMoveError('Card not in hand');

      const card = deckState.hand[cardIndex];

      if (card.played) throw new InvalidTurnMoveError('Card has already been played this turn');

      // Check max 5 stoned cards
      if (deckState.stonedCards.length >= 5) {
        throw new InvalidTurnMoveError('Maximum of 5 stoned cards reached');
      }

      // Check stone cost
      const stoneCost = getCardCosts(card.cardType).stone;
      if (totalGold(deckState) < stoneCost) {
        throw new InvalidTurnMoveError(`Not enough gold to stone (need ${stoneCost}, have ${totalGold(deckState)})`);
      }

      // Stone the card: remove from hand, add to stonedCards, deduct gold
      // Mark as played so it cannot be used this turn
      card.played = true;
      deckState.hand.splice(cardIndex, 1);
      deckState.stonedCards.push(card);
      spendGold(deckState, stoneCost);

      // Broadcast stone event
      io.to(roomId).emit('cardStoned', {
        playerColor,
        cardId,
        cardType: card.cardType,
        // Updated deck state for current player
        hand: deckState.hand,
        gold: deckState.gold,
        safeGold: deckState.safeGold,
        stonedCards: deckState.stonedCards,
        // Opponent info
        opponentHandSize: opponentDeckState.hand.length,
        opponentHand: opponentDeckState.hand,
        opponentGold: opponentDeckState.gold,
        opponentSafeGold: opponentDeckState.safeGold,
        opponentStonedCards: opponentDeckState.stonedCards,
      });
    } catch (error) {
      if (error instanceof InvalidTurnMoveError) {
        console.error(`[${socket.id}] stoneCard: ${error.message} - ${roomId}`);;
        socket.emit('error', { message: error.message });
      } else {
        console.error(`[${socket.id}] stoneCard: Unexpected error - ${roomId}`, error);
        socket.emit('error', { message: 'An unexpected error occurred' });
      }
    }
  });

  // Handle convert card (piece: requires type already played; spell: always allowed, even stoned)
  socket.on('convertCard', ({ roomId, cardId }: { roomId: string; cardId: string }) => {
    console.log(`[${socket.id}] convertCard: roomId=${roomId}, cardId=${cardId}`);

    try {
      const game = games.get(roomId);
      if (!game) throw new InvalidTurnMoveError('Game not found');
      if (game.gameStatus !== 'active') throw new InvalidTurnMoveError('Game not active');

      const playerColor = getPlayerColor(game, socket.id);
      if (!playerColor) throw new InvalidTurnMoveError('You are not in this game');
      if (playerColor !== game.currentTurn) throw new InvalidTurnMoveError('Not your turn');

      const deckState = playerColor === 'w' ? game.deckStates.white : game.deckStates.black;
      const opponentDeckState = playerColor === 'w' ? game.deckStates.black : game.deckStates.white;

      // Find card in hand or stoned cards
      let card: { id: string; cardType: CardType; played?: boolean } | undefined;
      let fromStoned = false;
      const handIndex = deckState.hand.findIndex(c => c.id === cardId);
      if (handIndex !== -1) {
        card = deckState.hand[handIndex];
      } else {
        const stonedIndex = deckState.stonedCards.findIndex(c => c.id === cardId);
        if (stonedIndex !== -1) {
          card = deckState.stonedCards[stonedIndex];
          fromStoned = true;
        }
      }
      if (!card) throw new InvalidTurnMoveError('Card not in hand or stoned cards');

      if (card.played) throw new InvalidTurnMoveError('Card has already been played this turn');

      const convertGold = getCardCosts(card.cardType).convert;
      card.played = true;

      deckState.gold += convertGold;

      io.to(roomId).emit('cardConverted', {
        playerColor,
        cardId,
        cardType: card.cardType,
        convertGold,
        hand: deckState.hand,
        gold: deckState.gold,
        safeGold: deckState.safeGold,
        discardSize: deckState.discard.length,
        stonedCards: deckState.stonedCards,
        opponentHandSize: opponentDeckState.hand.length,
        opponentHand: opponentDeckState.hand,
        opponentGold: opponentDeckState.gold,
        opponentSafeGold: opponentDeckState.safeGold,
        opponentStonedCards: opponentDeckState.stonedCards,
      });
    } catch (error) {
      if (error instanceof InvalidTurnMoveError) {
        console.error(`[${socket.id}] convertCard: ${error.message} - ${roomId}`);
        socket.emit('error', { message: error.message });
      } else {
        console.error(`[${socket.id}] convertCard: Unexpected error - ${roomId}`, error);
        socket.emit('error', { message: 'An unexpected error occurred' });
      }
    }
  });

  // Handle end turn
  socket.on('endTurn', ({ roomId }: { roomId: string }) => {
    try {
      const game = games.get(roomId);
      if (!game) {
        throw new InvalidTurnMoveError('Game not found');
      }

      if (game.gameStatus !== 'active') {
        throw new InvalidTurnMoveError('Game not active');
      }

      const playerColor = getPlayerColor(game, socket.id);
      if (!playerColor) {
        throw new InvalidTurnMoveError('You are not in this game');
      }

      if (playerColor !== game.currentTurn) {
        throw new InvalidTurnMoveError('Not your turn');
      }

    const deckState = playerColor === 'w' ? game.deckStates.white : game.deckStates.black;

    // Validate all stoned PIECE cards have been played (or have no legal moves)
    // Spell stoned cards (e.g. Recapture) are never forced to play via endTurn.
    for (const stonedCard of deckState.stonedCards) {
      // Skip non-chess-piece cards — they have their own activation rules
      if (!isChessPiece(stonedCard.cardType)) continue;
      // Skip cards stoned this turn (marked played) — they can't be used until next turn
      if (stonedCard.played) continue;

      if (!game.playedPieceTypes.has(stonedCard.cardType)) {
        // Check if there are any legal moves for this piece type
        const chessType = CARD_TYPE_TO_CHESS_SYMBOL[stonedCard.cardType];
        const board = game.chess.board();
        let hasLegalMove = false;
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            if (p && p.color === playerColor && p.type === chessType) {
              const sq = String.fromCharCode(97 + c) + (8 - r).toString();
              const moves = game.chess.legalMoves(sq);
              if (moves.length > 0) {
                hasLegalMove = true;
                break;
              }
            }
          }
          if (hasLegalMove) break;
        }
        if (hasLegalMove) {
          throw new InvalidTurnMoveError(`Must play stoned card: ${stonedCard.cardType} (has legal moves available)`);
        }
      }
    }

    // Discard remaining cards in hand (including played cards) — clear played flag
    for (const c of deckState.hand) { delete c.played; }
    deckState.discard.push(...deckState.hand);
    deckState.hand = [];

    // Clear played flag on stoned cards so they're usable next turn
    for (const c of deckState.stonedCards) { delete c.played; }

    // Save half of remaining gold (rounded down) into the safe; discard the rest
    deckState.safeGold += Math.floor(deckState.gold / 2);
    deckState.gold = 0;

    // Draw 3 cards for ending player (they start next turn with a fresh hand)
    const drawResult = drawCards(deckState.deck, deckState.discard, 3);
    deckState.deck = drawResult.newDeck;
    deckState.discard = drawResult.newDiscard;
    deckState.hand = drawResult.drawnCards;

    // Reset played piece types for next turn
    game.playedPieceTypes.clear();

    // Swap capture arrays: current turn's captures become next turn's lastCaptureSquares.
    game.lastCaptureSquares = game.currentCaptureSquares;
    game.currentCaptureSquares = [];

    // Switch turn
    game.currentTurn = game.currentTurn === 'w' ? 'b' : 'w';

    // Clear invincible/petrified effects cast by the player whose turn is now starting
    // ("until the start of your next turn" means they expire when the caster's turn begins)
    game.invincibleSquares = game.invincibleSquares.filter(p => p.caster !== game.currentTurn);
    game.petrifiedSquares = game.petrifiedSquares.filter(p => p.caster !== game.currentTurn);
    game.turnPhase = 'play';
    game.turnStartTime = Date.now();
    game.chess.setTurn(game.currentTurn); 

    // Get next player's deck state
    const nextDeckState = game.currentTurn === 'w' ? game.deckStates.white : game.deckStates.black;

    // Add gold for new turn
    nextDeckState.gold += game.goldPerTurn;

    // Broadcast turn change
    io.to(roomId).emit('turnEnded', {
      currentTurn: game.currentTurn,
      turnPhase: game.turnPhase,
      turnStartTime: game.turnStartTime,
      // Current (next) player deck state
      currentPlayerHand: nextDeckState.hand,
      currentPlayerGold: nextDeckState.gold,
      currentPlayerSafeGold: nextDeckState.safeGold,
      currentPlayerDeckSize: nextDeckState.deck.length,
      currentPlayerDiscardSize: nextDeckState.discard.length,
      currentPlayerStonedCards: nextDeckState.stonedCards,
      // Previous player deck state (they drew cards already)
      previousPlayerHand: deckState.hand,
      previousPlayerHandSize: deckState.hand.length,
      previousPlayerGold: deckState.gold,
      previousPlayerSafeGold: deckState.safeGold,
      previousPlayerDeckSize: deckState.deck.length,
      previousPlayerDiscardSize: deckState.discard.length,
      previousPlayerStonedCards: deckState.stonedCards,
      // Market
      marketSlots: game.market.slots,
      marketDeckSize: game.market.deck.length,
      // Recapture info for next player
      lastCaptureSquares: game.lastCaptureSquares,
      invincibleSquares: game.invincibleSquares,
      petrifiedSquares: game.petrifiedSquares,
      ritualSquares: game.ritualSquares,
    });
    } catch (error) {
      if (error instanceof InvalidTurnMoveError) {
        console.error(`[${socket.id}] endTurn: ${error.message} - ${roomId}`);
        socket.emit('error', { message: error.message });
      } else {
        console.error(`[${socket.id}] endTurn: Unexpected error - ${roomId}`, error);
        socket.emit('error', { message: 'An unexpected error occurred' });
      }
    }
  });

  // Handle takeover of a disconnected player
  socket.on('takeoverPlayer', ({ roomId, color }: { roomId: string; color: 'w' | 'b' }) => {
    console.log(`[${socket.id}] takeoverPlayer: roomId=${roomId}, color=${color}`);

    try {
      const game = games.get(roomId);
      if (!game) throw new InvalidTurnMoveError('Game not found');

      const side = color === 'w' ? 'white' : 'black';
      const player = game.players[side];
      if (!player) throw new InvalidTurnMoveError('No player in that seat');
      if (player.connected) throw new InvalidTurnMoveError('That player is still connected');

      // Replace the disconnected player with this socket
      player.id = socket.id;
      player.connected = true;

      socket.join(roomId);

      const deckState = color === 'w' ? game.deckStates.white : game.deckStates.black;
      const opponentDeckState = color === 'w' ? game.deckStates.black : game.deckStates.white;

      // Send full game state to the taking-over player
      socket.emit('roomJoined', {
        roomId,
        playerColor: color,
        fen: game.chess.fen(),
        moveHistory: game.moveHistory,
        currentTurn: game.currentTurn,
        gameStatus: game.gameStatus,
        turnStartTime: game.turnStartTime,
        turnPhase: game.turnPhase,
        hand: deckState.hand,
        gold: deckState.gold,
        safeGold: deckState.safeGold,
        deckSize: deckState.deck.length,
        discardSize: deckState.discard.length,
        stonedCards: deckState.stonedCards,
        opponentConnected: (color === 'w' ? game.players.black?.connected : game.players.white?.connected) ?? false,
        opponentHandSize: opponentDeckState.hand.length,
        opponentHand: opponentDeckState.hand,
        opponentGold: opponentDeckState.gold,
        opponentSafeGold: opponentDeckState.safeGold,
        opponentDeckSize: opponentDeckState.deck.length,
        opponentDiscardSize: opponentDeckState.discard.length,
        opponentStonedCards: opponentDeckState.stonedCards,
        marketSlots: game.market.slots,
        marketDeckSize: game.market.deck.length,
        lastCaptureSquares: game.lastCaptureSquares,
        invincibleSquares: game.invincibleSquares,
        petrifiedSquares: game.petrifiedSquares,
        ritualSquares: game.ritualSquares,
      });

      // Notify the room
      socket.to(roomId).emit('playerReconnected', {
        playerColor: color,
        playerId: socket.id,
      });
    } catch (error) {
      if (error instanceof InvalidTurnMoveError) {
        console.error(`[${socket.id}] takeoverPlayer: ${error.message} - ${roomId}`);
        socket.emit('error', { message: error.message });
      } else {
        console.error(`[${socket.id}] takeoverPlayer: Unexpected error - ${roomId}`, error);
        socket.emit('error', { message: 'An unexpected error occurred' });
      }
    }
  });

  // Handle disconnect
  socket.on('disconnect', () => {
    console.log(`Client disconnected: ${socket.id}`);

    // Find all games this player is in and mark as disconnected
    games.forEach((game, roomId) => {
      const playerColor = getPlayerColor(game, socket.id);
      if (playerColor) {
        const player = game.players[playerColor === 'w' ? 'white' : 'black'];
        if (player) {
          player.connected = false;
        }

        // Notify other players
        socket.to(roomId).emit('playerDisconnected', {
          playerColor,
          playerId: socket.id,
        });
      }
    });
  });

  // Handle reconnection
  socket.on('reconnect', (roomId: string) => {
    const game = games.get(roomId);
    if (!game) return;

    const playerColor = getPlayerColor(game, socket.id);
    if (playerColor) {
      const player = game.players[playerColor === 'w' ? 'white' : 'black'];
      if (player) {
        player.connected = true;
      }

      socket.join(roomId);
      socket.to(roomId).emit('playerReconnected', {
        playerColor,
        playerId: socket.id,
      });
    }
  });
});

console.log(`Socket.io server running on port ${PORT}`);
console.log(`Accepting connections from: ${process.env.CLIENT_URL || 'http://localhost:3000'}`);
