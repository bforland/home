# Comedy Phase 3: bits, stats, upcoming shows

Handoff plan for the executor. Branch `comedy-section`. It builds on Phase 2. Read `docs/comedy/PLAN.md` for context; this file wins where they differ.

## Ground rules
- Pin any new npm dependency to an exact version at least 14 days old. Phase 3 should need **no** new dependencies.
- Charts are hand-rolled SVG, with no chart library.
- Match the existing code style: small typed API functions in `src/app/lib/`, pure logic with `vitest` tests next to it, and routes in `src/app/routes/`.
- Never put secrets in `VITE_*` variables. Don't commit `.env.local`.
- Migrations get applied by Blake with `npx supabase@3.6.0 db push --remote=fsebvjivkslnigiesxea`. Don't apply them yourself.
- Done means `npm test` and `npm run build` (in `comedy/`) both pass.

## 1. Migration `supabase/migrations/20261216120000_bits.sql`
- `create type public.bit_status as enum ('new', 'working', 'solid', 'retired');`
- `create type public.bit_outcome as enum ('hit', 'ok', 'miss');`
- `public.bits`:
  - columns: `id uuid pk default gen_random_uuid()`, `owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade`, `title text not null`, `premise text`, `status bit_status not null default 'new'`, `tags text[] not null default '{}'`, `created_at`, `updated_at`
  - reuse the `public.touch_updated_at` trigger.
- `public.set_bits`:
  - columns: `set_id uuid references sets(id) on delete cascade`, `bit_id uuid references bits(id) on delete cascade`, `owner_id uuid not null default auth.uid()`, `position int not null`, `outcome bit_outcome`, `notes text`
  - `primary key (set_id, bit_id)`, plus an index on `bit_id`.
  - Add a trigger or check so that `set_bits.owner_id` matches both the parent set's and the bit's owner. A `before insert or update` plpgsql function with `security invoker` and `search_path = ''` is enough.
- View `public.bit_performance with (security_invoker = true)`: one row per bit, with `bit_id`, `times_run`, `last_run_at` (max `sets.performed_at`), `hits`, `oks`, `misses`, and `hit_rate` (hits / rated runs, null when nothing is rated).
- RLS:
  - Enable RLS on `bits` and `set_bits`, with policy `owner_id = (select auth.uid())` for all operations, to `authenticated`.
  - Revoke all from `anon`. Grant select/insert/update/delete to `authenticated`, and all to `service_role`.
  - Grant select on the view to `authenticated` only.

## 2. Migration `supabase/migrations/20261216120100_public_shows.sql`
- Function `public.get_public_upcoming_shows()`:
  - `returns table (performed_at timestamptz, venue_name text, city text, ticket_url text, kind set_kind)`
  - `language sql stable security definer set search_path = ''`
  - Select future (`performed_at >= now() - interval '3 hours'`) rows where `sets.is_public`, left joined to `venues`, ordered ascending, limit 20.
  - Return **only** those five columns: no notes, ratings, ids or owner.
- `revoke execute ... from public; grant execute ... to anon, authenticated;`
- A function is used rather than a view so the anon exposure is explicit and Supabase's security-definer-view lint stays quiet.
- `public_clips` waits for Phase 5 (there's no `posts` table yet).

## 3. Set form: public and ticket fields
- In `setForm.ts` and `SetForm.tsx`, add an **"Show on my public page"** checkbox (`is_public`) and a **Ticket link** field (`ticket_url`).
- The ticket link must be `https:`, validated in `validateSetDraft` with a test.
- The form already allows a future date. Label the date field "Date and time" instead of "Performed at", so logging an upcoming show reads naturally.
- In the Feed, give future-dated sets an "Upcoming" badge, and keep them out of stats (see 5).

## 4. Bits (`#/bits`, `#/bits/:bitId`)
- `src/app/lib/bitsApi.ts`: fetch the list with its `bit_performance` row; create, update and delete; fetch a set's bits; save a set's bits (replace all rows for that set: delete, then insert in position order).
- **Bits page:**
  - The list shows title, status, tags, times run, hit rate and last run.
  - Filter by status, plus a text search.
  - "New bit" uses an inline form (title, premise, tags as comma-separated input, status).
- **BitDetail:** edit fields, a performance summary, and a list of the sets it was run in (date and venue, linking to the set, with outcome).
- **Set form:** a "Bits run" section. Pick existing bits in order, or quick-add a new bit by title; set each one's outcome (hit/ok/miss) and optional note. Save it after the set saves (via `bitsApi`).
- **SetDetail:** show the bits run, in order, with outcomes.
- Pure helpers go in `src/app/lib/bits.ts`, with tests: tag parsing, `hit_rate` formatting, set-bit ordering.

## 5. Stats (`#/stats`)
- `src/app/lib/stats.ts`: pure functions over `SetRow[]` and a `now: Date` plus a timezone. Use the browser timezone and pass it in for tests. Only count sets with `performed_at <= now`.
  - totals: this week, month, year and all time (count and stage minutes)
  - `weeklyStreak`: consecutive Monday-start weeks with at least one set, ending this week, or last week if this week has none yet
  - `heatmap52`: sets per day for the last 52 weeks, as week columns × weekday rows
  - `venueCounts`: top 10 venues
  - `ratingTrend`: rolling average of the last 10 rated sets
  - `kindBreakdown`: counts by kind
- `stats.test.ts` covers streaks across week and year boundaries, a DST change (America/Denver, Mar and Nov), empty data, and future sets being excluded.
- **Stats page:**
  - Stat tiles (sets, stage minutes and streak) at the top.
  - A 52-week heatmap (SVG grid).
  - Rating trend as an SVG line chart.
  - Top venues as horizontal bars.
  - Kind breakdown.
  - Load the `dataviz` skill before writing the charts, if your tool has it. Otherwise:
    - Use one accent color from `tokens.css` at 5 lightness steps for the heatmap.
    - Show text labels on the bars; don't rely on legends alone.
    - Give each chart a `<title>` and an `aria-label` summary.
    - Make sure charts work in dark mode and at 400 px width.
- Fetch all sets once for the page (`select performed_at, stage_minutes, rating, kind, venue:venues(name)`); the expected volume is small.

## 6. Landing page: upcoming shows
- `src/landing/upcomingShows.ts`: call `get_public_upcoming_shows` with a supabase-js client built from the same `VITE_*` variables. If Supabase isn't configured or the call fails, render nothing; the landing page must never break.
- `Landing.tsx` replaces the "Upcoming shows" comment with a section: date ("Fri, Jan 9 · 8:00 PM", in America/Denver), venue, city, and a "Tickets" link when there is one. Hide the section entirely when there are no shows.
- Put the formatting in a pure function with a test.

## 7. Navigation
`AppShell` nav: Feed · Log a set · Bits · Stats · Sign out. Make it wrap cleanly at phone width.

## Verification (executor)
- `npm test` and `npm run build` pass.
- Check the SQL by reading it against section 1 and 2. Blake runs `db push`.

## Verification (Blake and Claude, after `db push`)
- Log a past set with two bits (one hit, one miss). Then check that the Bits list shows times run and a 50% hit rate, and that the Stats tiles count it.
- Log a future public set with a ticket link. The landing page (`http://localhost:5173/`) should show it under Upcoming shows.
- Anon checks with the publishable key:
  - `bits`, `set_bits` and `bit_performance` give permission denied.
  - `rpc/get_public_upcoming_shows` returns only the five columns.
