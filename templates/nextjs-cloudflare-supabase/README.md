# Stoa Starter — Next.js + Cloudflare + Supabase

A minimal, **Stoa-verifiable** full-stack starter:

```
Next.js frontend → Cloudflare Worker → Queue (jobs)
Next.js frontend → Supabase (items table, auth)
```

It ships `architecture.md` (the intended design) and `stoa.config.json` (the
conventions) **pre-wired**, so Stoa's Blueprint verifies the flows out of the box
— the code already matches the architecture.

## Layout

```
app/page.tsx            frontend: supabase.from('items'), .auth, fetch(config.workerUrl/...)
lib/config.ts           config.workerUrl  ← NEXT_PUBLIC_API_URL
lib/supabase.ts         the browser Supabase client
worker/                 the Cloudflare Worker (produces + consumes the `jobs` queue)
supabase/migrations/    the `items` table
architecture.md         intended design (the Blueprint contract)
stoa.config.json        how Stoa reads this repo (workerBaseUrl convention)
```

## Get going

1. **Install:** `npm install`
2. **Supabase:** create a project, run `supabase/migrations/0001_init.sql`, then
   copy `.env.example` → `.env` and fill `NEXT_PUBLIC_SUPABASE_URL` /
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. **Cloudflare Worker:** `cd worker && npx wrangler deploy`, then set
   `NEXT_PUBLIC_API_URL` in `.env` to the deployed worker URL.
4. **Run the app:** `npm run dev`.
5. **Verify with Stoa:** `npx stoa-plugin .` → connect Cloudflare + Supabase →
   **Sync** on each tab → the Blueprint lights up. As you build, keep it green.

The frontend → table/auth/worker flows verify from the code; the worker ↔ queue
flow verifies from your Cloudflare account once the worker is deployed and synced.
