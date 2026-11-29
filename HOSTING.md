# KyrosMindMap hosting — Cloudflare Workers + Durable Objects

The Express server and Postgres are gone (conversion 2026-11-29).
The Worker in `worker/index.ts` answers `/api/*` and the built
client is served as static assets from `dist/public`. State lives in
Durable Objects — no database, no server to keep awake, no card on
file anywhere.

## What it costs
$0 at this scale. Workers free: 100k requests a day. Durable Objects
free: 100k requests a day, SQLite-backed (the kind the free plan
allows, and the kind Cloudflare recommends). No payment method is
needed to use either.

## The one secret
`GROQ_API_KEY` — set it with `wrangler secret put GROQ_API_KEY` or
in the dashboard (Workers & Pages > kyrosmindmap > Settings >
Variables and Secrets). There is no `DATABASE_URL` and no
`SESSION_SECRET` anymore.

## Data layout (KyrosStore objects, see `worker/store-do.ts`)
- One shared "directory" object: user records (login is
  username-only by design, find-or-create) and login sessions
  (7-day expiry).
- One object per user: settings (AI provider / suggestion count),
  mind maps (one whole map per stored record), and rate-limit
  counters (ai-suggest 20/hr, models 60/hr).

Each object handles its own requests one at a time, so saves are
atomic: two tabs saving the same map cannot clobber each other.
Data is not browsable as files in the dashboard — that was R2's
edge, and R2 is out because activating it asks for a payment
method on file.

## Local dev
1. `npm install`
2. Copy `.dev.vars.example` to `.dev.vars` and put the Groq key in it
   (leave it empty and AI endpoints answer "not configured").
3. `npm run dev` — `wrangler dev` on http://localhost:8787 with
   local simulated Durable Objects (state in `.wrangler/`,
   gitignored).
4. `npm run check` (tsc), `npm run build` (Vite client only).

## Deploy
1. Set the `GROQ_API_KEY` secret (dashboard or
   `wrangler secret put`).
2. `npm run deploy` — or connect the repo to Workers Builds
   (git deploy): build command `npm run build`, deploy command
   `npx wrangler deploy`. The wrangler.toml in the repo carries the
   Durable Object binding + migration and the assets directory;
   nothing else to configure.
3. Open the site, log in with a username, create a map, hit the
   sparkle button — AI suggestions need the key set.

## Old options (superseded 2026-11-29)
R2 was built first and then dropped the same day: its activation
page wants a payment method on file. Render + Neon, Fly.io + Neon,
Railway + Neon were priced before Adam chose Cloudflare instead.
The Express/Postgres code all of those assumed has been removed
from the repo.
