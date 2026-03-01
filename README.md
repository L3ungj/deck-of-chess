# ♟️ Deck of Chess

A real-time multiplayer chess game built with Next.js 16, Socket.io, and chess.js. Play with friends using shareable room codes!

![Next.js](https://img.shields.io/badge/Next.js-16-black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue)
![Socket.io](https://img.shields.io/badge/Socket.io-4-green)

## ✨ Features

- 🎮 **Real-time multiplayer** - Play chess with friends in real-time
- 🔗 **Private game rooms** - Generate unique room codes and share with opponents
- ♟️ **Full chess rules** - Powered by chess.js for complete game logic
- ⏱️ **Turn timer** - 30-second turn timer with visual warning
- 📜 **Move history** - Track all moves with FEN notation
- 🎨 **Dark/Light theme** - Toggle between themes with persistent preference
- 📱 **Responsive design** - Play on desktop, tablet, or mobile
- 🔄 **Reconnection handling** - Resume games after disconnection
- 🎯 **Drag-and-drop UI** - Smooth chess piece movement

## 🚀 Quick Start

### Prerequisites

- Node.js 20+
- npm or yarn

### Installation

1. **Clone the repository**
```bash
git clone <your-repo-url>
cd deck-of-chess
```

2. **Install frontend dependencies**
```bash
npm install
```

3. **Install server dependencies**
```bash
cd server
npm install
```

### Development

1. **Start the Socket.io server** (in `server/` directory)
```bash
cd server
npm run dev
```
Server will run on `http://localhost:3001`

2. **Start the Next.js app** (in root directory)
```bash
npm run dev
```
App will run on `http://localhost:3000`

3. **Open your browser**
Navigate to `http://localhost:3000` and start playing!

## 📦 Project Structure

```
deck-of-chess/
├── src/
│   ├── app/
│   │   ├── game/[roomId]/
│   │   │   └── page.tsx          # Game page with chessboard
│   │   ├── layout.tsx             # Root layout with ThemeProvider
│   │   ├── page.tsx               # Home page with room creation
│   │   └── globals.css            # Global styles
│   └── components/
│       ├── ThemeProvider.tsx      # Theme context provider
│       └── ThemeToggle.tsx        # Theme toggle button
├── server/
│   ├── src/
│   │   └── index.ts               # Socket.io server
│   ├── package.json
│   └── tsconfig.json
├── package.json
└── README.md
```

## 🌐 Deployment

### Frontend (Vercel)

1. **Push your code to GitHub**

2. **Deploy to Vercel**
   - Go to [vercel.com](https://vercel.com)
   - Import your GitHub repository
   - Configure build settings (auto-detected for Next.js)
   - Add environment variable:
     - `NEXT_PUBLIC_SERVER_URL` = your server URL (e.g., `https://your-game.railway.app`)

3. **Deploy!**

### Backend (Railway, Render, or similar)

#### Using Railway:

1. **Create a new project on [Railway](https://railway.app)**

2. **Add a new service from the server directory**

3. **Configure build settings:**
   - Build Command: `npm install && npm run build`
   - Start Command: `npm start`

4. **Add environment variables:**
   - `PORT` = 3001 (or Railway's automatic `PORT`)
   - `CLIENT_URL` = your Vercel frontend URL (e.g., `https://your-app.vercel.app`)

5. **Deploy and copy the service URL**

6. **Update your Vercel environment variable** with the Railway URL

#### Using Render:

1. **Create a new Web Service on [Render](https://render.com)**

2. **Configure:**
   - Root Directory: `server`
   - Build Command: `npm install && npm run build`
   - Start Command: `npm start`

3. **Add environment variables:**
   - `CLIENT_URL` = your Vercel frontend URL

4. **Deploy and update Vercel with the Render URL**

## 🛠️ Tech Stack

### Frontend
- **Next.js 16** - React framework with App Router
- **TypeScript** - Type safety
- **Tailwind CSS** - Styling
- **react-chessboard** - Chess UI component
- **chess.js** - Chess game logic
- **socket.io-client** - WebSocket client
- **lucide-react** - Icons

### Backend
- **Node.js** - Runtime
- **Socket.io** - Real-time WebSocket server
- **chess.js** - Server-side game validation
- **TypeScript** - Type safety

## 🎮 How to Play

1. **Create a game** - Click "Create New Game" on the home page
2. **Share the room code** - Copy and share the 6-character code with your opponent
3. **Wait for opponent** - Your opponent enters the code to join
4. **Play!** - Drag and drop pieces to make moves
5. **30-second turns** - Each player has 30 seconds per turn (visual warning only)
6. **Game ends** - Checkmate, stalemate, or draw conditions end the game

## 🔧 Configuration

### Environment Variables

**Frontend (.env.local):**
```bash
NEXT_PUBLIC_SERVER_URL=http://localhost:3001
```

**Backend (server/.env):**
```bash
PORT=3001
CLIENT_URL=http://localhost:3000
```

## 📝 API Events

### Client → Server
- `joinRoom(roomId)` - Join or create a game room
- `move({ roomId, move })` - Make a move
- `reconnect(roomId)` - Reconnect to a game

### Server → Client
- `roomJoined(data)` - Room joined successfully
- `gameStart(data)` - Both players connected, game starts
- `moveMade(data)` - A move was made
- `gameOver(data)` - Game ended
- `playerJoined(data)` - Opponent joined
- `playerDisconnected()` - Opponent disconnected
- `playerReconnected()` - Opponent reconnected
- `roomFull()` - Room is full
- `invalidMove(data)` - Move validation failed
- `error(data)` - General error

## 🤝 Contributing

Feel free to submit issues and enhancement requests!

## 📄 License

MIT License - feel free to use this project for your own purposes

## Attributions
- Chess SVGs from Wikimedia Commons
- Icons from Lucide (https://lucide.dev/)
- Cave (Gold mine) icons created by Iconic Panda - Flaticon (with little edits)

