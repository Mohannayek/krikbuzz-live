# Krikbuzz Live

Real-time AI cricket companion built as a single persistent Node.js server hosting:
- **Express REST API** (`/api/*`)
- **WebSocket Streaming & Replay Hub** (`/ws?matchId=demo&since=0`) using `ws`
- **Next.js App Router + Tailwind CSS** responsive dark cricket dashboard
- **MongoDB Atlas** (Mongoose) persistence with sequence-safe replay
- **Gemini AI** (`@google/genai`) for non-blocking ball commentary, chat moderation, and grounded **Ask the Match**

> Note: Hosted as a persistent Node.js HTTP + WebSocket server (not Vercel serverless functions) so `/ws` connections and the live 3-second ball simulator run continuously.

## Architecture

```
Client (Browser / Mobile / API Tester)
   │
   ├── HTTP /api/*        ──▶ Express API (JWT + RBAC + Zod validation)
   ├── WS   /ws?matchId=  ──▶ wsHub (buffer-then-drain replay, monotonic seq)
   └── HTTP /*            ──▶ Next.js App Router (Tailwind dark dashboard)
                                    │
                                    ▼
                        MongoDB Atlas (Users, Matches, Balls, Predictions, Chat)
                                    ▲
                                    │
                Background Ball Simulator (3s) ──▶ Non-blocking Gemini AI Commentary
```

### Race-Condition-Free WebSocket Replay (`/ws?matchId=demo&since=N`)
1. On connection, the socket is registered **immediately** in `replaying` state before any `await`.
2. MongoDB is queried for `{ matchId, seq: { $gt: since } }` sorted by `seq` ascending.
3. Live deliveries arriving during the DB query are pushed into the client's in-memory `buffer`.
4. After sending all replayed balls, `buffer` is sorted, deduplicated against `lastSentSeq`, drained, and the socket flips to `live` **synchronously** with no `await` in between — guaranteeing zero missed, duplicated, or out-of-order deliveries.

## Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment
Copy `.env.example` to `.env` and fill in your values:
```bash
cp .env.example .env
```

Key variables:
- `MONGODB_URI`: MongoDB Atlas connection string (required in production)
- `ALLOW_MEMORY_DB`: Set `true` only for local dev/testing without Atlas (default `true` when `NODE_ENV !== production`)
- `JWT_SECRET`: Strong random secret (required in production)
- `ADMIN_EMAIL` / `ADMIN_PASSWORD`: Seeded admin account for `/api/matches/:id/simulate` and `/admin`
- `ADMIN_SIGNUP_CODE`: Optional invite code required if signing up with `role: "admin"`
- `GEMINI_API_KEY`: Gemini API key for `@google/genai` (graceful fallbacks engage automatically if unset or rate-limited)
- `SIMULATOR_AUTO_START`: `true` (default)
- `SIMULATOR_INTERVAL_MS`: `3000` (default)

### 3. Run in Development
```bash
npm run dev
```
Open `http://localhost:3000`.

### 4. Build & Run in Production
```bash
npm run build
npm start
```
Deploy on any persistent Node.js host (Render, Railway, Fly.io, DigitalOcean App Platform, EC2, etc.) using:
- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm start`
- **Health Check:** `GET /api/health`

### 5. Run Integration Tests
```bash
npm test
```
Verifies health, signup/login, duplicate/RBAC checks, demo ball simulation, score/over/extra/CRR accuracy, prediction locking & 10/3/0 scoring, leaderboard, WebSocket replay & live delivery, chat moderation (HTTP 422), rate limiting (HTTP 429), and Ask the Match grounding.

## API Contract

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Server, DB, AI, simulator, and WS status |
| `POST` | `/api/auth/signup` | Public | Register fan account (`role: admin` requires `ADMIN_SIGNUP_CODE`) |
| `POST` | `/api/auth/login` | Public | Authenticate and receive JWT bearer token |
| `GET` | `/api/auth/me` | Bearer | Return current user profile |
| `GET` | `/api/matches` | Public | List matches (always includes permanent `demo` match) |
| `GET` | `/api/matches/:id` | Public | Detailed live summary for a match |
| `GET` | `/api/matches/:id/balls?since=` | Public | Persisted balls with `seq > since` in ascending order |
| `POST` | `/api/matches/:id/predictions` | Bearer | Submit prediction `{ innings, over, bucket: "0-5" \| "6-10" \| "11+" }` |
| `GET` | `/api/matches/:id/predictions/me` | Bearer | Current user's prediction history |
| `GET` | `/api/matches/:id/leaderboard` | Public | Live aggregated leaderboard (10 exact / 3 adjacent) |
| `GET` | `/api/matches/:id/chat` | Public | Recent persisted fan chat messages |
| `POST` | `/api/matches/:id/chat` | Bearer | Send chat (5 msgs/10s -> 429; abusive -> 422) |
| `POST` | `/api/matches/:id/ask` | Optional | Grounded MongoDB + Gemini Q&A with insufficient-data detection |
| `POST` | `/api/matches/:id/simulate` | Admin | `{ action: "ball" \| "start" \| "stop" \| "status", intervalMs? }` |
| `WS` | `/ws?matchId=demo&since=0` | Public | Replay missed balls then stream live `type: "ball"` frames |

## Default Development Admin Credentials
Only seeded in development (or when `ADMIN_EMAIL` and `ADMIN_PASSWORD` are explicitly set in production):
- **Email:** `admin@krikbuzz.live`
- **Password:** `AdminPassword123!`
