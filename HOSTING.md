# KyrosMindMap hosting notes

App needs three env vars (see `.env.example`): `DATABASE_URL`
(Postgres), `GROQ_API_KEY`, `SESSION_SECRET`. `npm run build`
produces `dist/`; `npm start` serves it on `$PORT`. No Replit
account needed — the Replit Vite plugins only load when `REPL_ID`
is set, and the Replit Auth OIDC code is unwired.

## Options (checked Nov 2026 — prices change, verify before paying)

### $0 — Render free web service + Neon free Postgres
- Render free web: 750 hrs/mo, sleeps after 15 min idle (~1 min
  cold start). Render's own free Postgres expires after 30 days,
  so use Neon for the database instead.
- Neon free Postgres: $0, no card needed, 1 GB storage, 100
  compute-hours/project/month, scales to zero after 5 idle min
  and wakes in under a second. A mind-map app fits easily.
- Downside: first load after idle is slow.

### ~$4/mo — Fly.io app + Neon free Postgres (recommended if paying)
- Fly.io: ~$3.69/mo for a 512 MB machine that never sleeps.
  Needs a Dockerfile or buildpack; `fly launch` from the repo.
  Do NOT buy Fly's managed Postgres ($38/mo) — Neon covers it.
- Same free Neon database as above.

### ~$5/mo — Railway Hobby + Neon free Postgres (simplest)
- Railway Hobby: $5/mo including $5 of usage; git-push deploy,
  Postgres available in-project, but Neon free is still the
  cheaper database. Easiest dashboard of the three.
- Note: Railway disclosed an Oct 2026 incident in which stored
  environment variables may have been accessed — rotate the
  Groq key / session secret if they were ever stored there.

### Paid Render, all-in
- Render web $7/mo + Render Postgres ~$6/mo (+ $25/mo Pro
  workspace fee on newer plans — check before choosing).
  Simplest single-vendor paid option, priciest of these.

## Not a fit
- Cloudflare Workers: this is a long-running Express server with
  a Postgres pool and cookie sessions, not a serverless function.
  A cheap VPS (Hetzner/DigitalOcean ~$4–6/mo) would work but
  means owning OS updates and Postgres yourself.
- Vercel Hobby: serverless functions, wrong shape for this app.

## Deploy steps (any PaaS above)
1. Push this folder to a private GitHub repo (Adam's word first).
2. Create the Neon Postgres project, copy its `DATABASE_URL`.
3. Set the three env vars in the host dashboard.
4. Deploy; then run the migration once:
   `DATABASE_URL=... npx drizzle-kit push`
   (or `npm run db:push` with `DATABASE_URL` set).
5. Open the site, log in with a username, create a map, hit the
   sparkle button — AI suggestions need `GROQ_API_KEY` set.
