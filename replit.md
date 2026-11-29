> MOVED 2026-11-29: this app no longer runs on Replit. It is a Cloudflare Worker + R2 now (see HOSTING.md). The notes below describe the old Replit setup and are kept as history.

# MindMap - Visual Thinking Canvas

## Overview

A canvas-based mind-mapping web application built with React and Konva.js. The app provides an infinite canvas where users can create, connect, and organize ideas visually through draggable nodes with curved arrow connections. It supports both desktop and mobile interfaces with touch gestures, undo/redo functionality, JSON import/export, AI-powered idea suggestions, user authentication, and cloud storage for mind maps.

## User Preferences

Preferred communication style: Simple, everyday language.

## Recent Changes (January 2026)

- Added Replit Auth integration for user authentication (Google, GitHub, Apple, email)
- Added PostgreSQL database for persistent mind map storage
- Created Dashboard page for managing saved mind maps
- Implemented auto-save functionality (debounced 2-second saves)
- Added Landing page for unauthenticated users

## System Architecture

### Frontend Architecture
- **Framework**: React 18 with TypeScript, bundled via Vite
- **Canvas Rendering**: react-konva (Konva.js wrapper) for performant 2D canvas graphics
- **State Management**: Zustand for centralized mind map state (nodes, connections, history, viewport)
- **Routing**: Wouter for lightweight client-side routing
- **Data Fetching**: TanStack React Query for API calls and caching
- **UI Components**: shadcn/ui component library built on Radix UI primitives
- **Styling**: Tailwind CSS with custom design tokens for a minimalist, canvas-focused interface
- **Authentication**: useAuth hook wrapping the username-only session login (`POST /api/login`, no password by design)

### Backend Architecture
- **Runtime**: Node.js with Express
- **API Design**: RESTful endpoints under `/api` prefix
- **Authentication**: Username-only session login (express-session + PostgreSQL-backed sessions via connect-pg-simple). The Replit Auth OIDC code is present but unwired.
- **Session Storage**: PostgreSQL-backed sessions via connect-pg-simple
- **Build System**: Custom esbuild script bundles server code, Vite handles client build
- **Development**: Vite dev server with HMR proxied through Express

### Key Design Patterns
- **Canvas-First UI**: Full viewport canvas with floating toolbars (desktop: top-left, mobile: bottom-anchored)
- **Responsive Detection**: `useIsMobile` hook triggers different toolbar layouts
- **History Pattern**: Undo/redo implemented via state snapshots stored in Zustand
- **Serialization**: Mind map state exports as JSON for persistence and sharing
- **Auto-Save**: Debounced saves to database every 2 seconds on changes

### Data Flow
1. User logs in with a username (no password, by design) and gets a session cookie
2. Dashboard fetches user's mind maps from `/api/mindmaps`
3. User interactions (drag, click, edit) trigger Zustand store actions
4. Store updates propagate to Konva canvas components via React re-renders
5. Auto-save periodically syncs state to PostgreSQL via PATCH `/api/mindmaps/:id`
6. AI suggestions hit `/api/ai-suggest` endpoint, returning contextual idea nodes

### API Routes
- `GET /api/mindmaps` - List user's mind maps
- `POST /api/mindmaps` - Create new mind map
- `GET /api/mindmaps/:id` - Get single mind map
- `PATCH /api/mindmaps/:id` - Update mind map (name/data)
- `DELETE /api/mindmaps/:id` - Delete mind map
- `POST /api/ai-suggest` - Generate AI suggestions for a node

## External Dependencies

### Database
- **ORM**: Drizzle ORM with PostgreSQL dialect
- **Schema Location**: `shared/schema.ts` defines mindmaps, users, and sessions tables
- **Migrations**: Generated via `drizzle-kit push` to `./migrations` directory
- **Connection**: Requires `DATABASE_URL` environment variable
- **Tables**: users (auth), sessions (auth), mindmaps (user data)

### Third-Party Services
- **Authentication**: Username-only login by design (no password) — find-or-create user, session cookie. The Replit Auth OIDC code under `server/replit_integrations/` is unwired, not broken; leave it alone.
- **AI Suggestions**: Real implementation — `server/ai-service.ts` calls Groq's free-tier API (`GROQ_API_KEY`, default model `llama-3.1-8b-instant`); `server/model-catalog.ts` fetches the live model list with a static fallback. `/api/ai-suggest` and `/api/models` are login-gated with a light per-user rate limit (20 / 60 per hour) so strangers can't exhaust the free tier.

### Key Runtime Dependencies
- `konva` / `react-konva`: Canvas rendering engine
- `zustand`: State management
- `@tanstack/react-query`: Server state management
- `drizzle-orm` / `drizzle-zod`: Database ORM and validation
- `express`: HTTP server
- `openid-client` / `passport`: Authentication
- `express-session` / `connect-pg-simple`: Session management
- `zod`: Schema validation

### Development Tools
- Replit-specific Vite plugins for development experience
- TypeScript with strict mode enabled
- Path aliases: `@/*` maps to `client/src/*`, `@shared/*` maps to `shared/*`
