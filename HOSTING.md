# KyrosMindMap hosting — Cloudflare Workers + R2

The Express server and Postgres are gone (conversion 2026-11-29). The
Worker in `worker/index.ts` answers `/api/*` and the built client is
served as static assets from `dist/public`. All data is JSON objects
in one R2 bucket — no database, no server to keep awake.

## What it costs
$0 at this scale. R2 free tier: 10 GB storage, 1M writes, 10M reads
a month, egress free. Workers free: 100k requests a day. Note:
enabling R2 on the Cloudflare account asks for a payment method on
file, even though usage stays inside the free tier.

## The one secret
`GROQ_API_KEY` — set it with `wrangler secret put GROQ_API_KEY` or in
the dashboard (Workers & Pages > kyrosmindmap > Settings > Variables).
Use the ROTATED key: the one from the Replit export sat in plain text
in the project files. There is no `DATABASE_URL` and no
`SESSION_SECRET` anymore.

## Data layout (R2 bucket `kyrosmindmap-data`)
- `users/by-name/<username>.json` — user record (login is
  username-only by design, find-or-create)
- `sessions/<token>.json` — login session, 7-day expiry
- `users/<userId>/settings.json` — AI provider / suggestion count
- `users/<userId>/maps/<id>.json` — one whole mind map per file
- `ratelimit/<userId>/<name>.json` — ai-suggest 20/hr, models 60/hr

Each map is one whole JSON file, so a save is one PUT of the complete
map. A PUT is all-or-nothing per file: a failed save leaves the
previous good file untouched, and a save can never leave a
half-written map. The one thing R2 does NOT do is atomic
read-modify-write — two saves racing (same map open in two tabs)
end with the last one winning. One person, one tab: a non-issue.

## Local dev
1. `npm install`
2. Copy `.dev.vars.example` to `.dev.vars` and put the Groq key in it
   (leave it empty and AI endpoints answer "not configured").
3. `npm run dev` — `wrangler dev` on http://localhost:8787 with a
   local simulated R2 bucket (state in `.wrangler/`, gitignored).
4. `npm run check` (tsc), `npm run build` (Vite client only).

## Deploy
1. Create the R2 bucket once (dashboard or
   `wrangler r2 bucket create kyrosmindmap-data`).
2. Set the `GROQ_API_KEY` secret.
3. `npm run deploy` — or connect the repo to Workers Builds
   (git deploy): build command `npm run build`, deploy command
   `npx wrangler deploy`. The wrangler.toml in the repo carries the
   R2 binding and the assets directory; nothing else to configure.
4. Open the site, log in with a username, create a map, hit the
   sparkle button — AI suggestions need the key set.

## Old options (superseded 2026-11-29)
Render + Neon, Fly.io + Neon, Railway + Neon were priced and
written up here before Adam chose Cloudflare + JSON files instead.
They are no longer the plan; the Express/Postgres code they assumed
has been removed from the repo.
