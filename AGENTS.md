# AGENTS.md

This file provides guidance to WARP (warp.dev) when working with code in this repository.

## Project Overview

Sentinel-Vision is an AI-powered surveillance threat detection system. It has three main components:
1. **React frontend** (`client/`) — Dashboard, Upload, Threats, Analytics pages
2. **Express backend** (`server/`) — REST API + WebSocket server (Node.js/TypeScript)
3. **Python ML service** (`ml-service/`) — YOLOv8, Whisper, BERT models on Flask (port 5001)

The Express server (port 5000) serves both the API and the Vite-bundled React app. When the ML service is unavailable, the system falls back to simulated threat detection automatically (see `server/ml/processor.ts`).

## Build and Development Commands

```pwsh
# Start dev server (Express + Vite HMR, serves on http://localhost:5000)
npm run dev:win

# TypeScript type-check
npm run check

# Initialize database tables and seed default user
npm run db:init

# Push Drizzle schema changes to database
npm run db:push

# Production build (Vite client + esbuild server → dist/)
npm run build

# Run production server
npm start
```

### ML Service (separate terminal, optional)

```pwsh
cd ml-service
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
python app.py        # Runs on http://localhost:5001
```

FFmpeg is required for audio extraction from videos.

## Architecture

### Shared Contract Pattern

`shared/schema.ts` defines the Drizzle ORM schema (tables: `users`, `videos`, `threats`) and exports inferred TypeScript types (`Video`, `Threat`, `InsertVideo`, `InsertThreat`). Both client and server import from `@shared/*`.

`shared/routes.ts` defines the API contract — route paths, methods, and Zod response schemas. The server registers handlers using these paths (`api.videos.list.path`, etc.), and the client hooks (`client/src/hooks/use-api.ts`) fetch from the same paths. `buildUrl()` handles parameterized routes (e.g. `/api/videos/:id`).

### Path Aliases

- `@/*` → `client/src/*`
- `@shared/*` → `shared/*`

Configured in both `tsconfig.json` and `vite.config.ts`.

### Server Entry Flow

`server/index.ts` → creates Express app + HTTP server → calls `registerRoutes()` (sets up auth, REST routes, WebSocket, multer uploads) → in dev, sets up Vite middleware; in prod, serves static files from `dist/public`.

### Data Flow for Video Processing

1. Client uploads video via `POST /api/videos/upload` (multipart, handled by multer)
2. `server/routes.ts` saves to `uploads/` dir and creates a DB record
3. `processVideoWithML()` in `server/ml/processor.ts` is called (async, non-blocking)
4. If ML service is healthy at `http://localhost:5001`, sends video to `/detect/video` and audio to `/transcribe`; otherwise falls back to `simulateProcessing()`
5. Threats are saved to DB and broadcast via WebSocket (`threatAlert` for high/critical, `videoProgress` for all)
6. Client `use-websocket.ts` hook receives broadcasts and updates TanStack Query cache in-place

### Authentication

Local Passport.js strategy with plain-text password comparison (dev only). Session-based via `express-session`. Auth routes: `POST /api/login`, `POST /api/logout`, `GET /api/user`. Default credentials: `admin` / `admin123`.

### Frontend Patterns

- Routing: Wouter (`Switch`/`Route`) with a `ProtectedRoute` wrapper that checks `useAuth()`
- Data fetching: TanStack Query hooks in `client/src/hooks/use-api.ts` — one hook per API endpoint
- UI components: shadcn/ui in `client/src/components/ui/`, layout in `client/src/components/layout/`
- Styling: TailwindCSS
- Charts: Recharts (Analytics page)
- File uploads: react-dropzone

### ML Service Endpoints

- `GET /health` — model status and device info
- `POST /detect/frame` — single frame detection (multipart `frame` + `timestamp`)
- `POST /detect/video` — full video batch processing (multipart `video`)
- `POST /transcribe` — audio transcription + NLP threat analysis (multipart `audio`)
- `POST /extract-audio` — extract WAV audio from video via FFmpeg

The ML service URL is configured via `ML_SERVICE_URL` env var (default `http://localhost:5001`).

### Database

PostgreSQL with Drizzle ORM. Connection via `DATABASE_URL` env var. Schema in `shared/schema.ts`, Drizzle config in `drizzle.config.ts`. The `db:init` script (`server/init-db.ts`) creates tables with raw SQL and seeds a test user.

## Conventions

- TypeScript strict mode is enabled
- All API routes are defined in `server/routes.ts`; route paths come from `shared/routes.ts`
- Database operations go through `server/storage.ts` (implements `IStorage` interface)
- Schema changes go in `shared/schema.ts`, then run `npm run db:push`
- UI components should reuse existing shadcn/ui components from `client/src/components/ui/`
- The `dev:win` script omits `NODE_ENV=development` (not valid in PowerShell); use `dev` on Unix
- The build process (`script/build.ts`) uses Vite for the client and esbuild for the server, outputting to `dist/`
