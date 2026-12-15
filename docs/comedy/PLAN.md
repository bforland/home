# Comedy section: landing page, private tracker, opportunity agent (cross-poster later)

## Context
Blake's personal site (`bforland.gitlab.io/home`) is static w3.css HTML on GitLab Pages, with no build step and no backend. The goal is a new comedy section, reached from a top-bar link and free to use its own look. Blake restated it (2026-12-15) as **three pieces**:
1. **Public landing page**: social links and upcoming shows (later, latest clips).
2. **Private Strava-style tracker** to organize the work: log open mics and shows, attach Google Recorder recordings, rate sets, track bits, see stats.
3. **Opportunity agent** that does a comedy agent's legwork. It scouts festivals, contests, showcases, college-circuit calls and Colorado bookings, scores each one's fit, and drafts applications. Blake approves everything; nothing is submitted automatically. See the "Piece 3" section below. Blake's starting brief was a Gemini-written plan, copied to `docs/comedy/opportunity-agent-brief.md`. Its guardrails and scoring ideas are kept; its stack is replaced.
4. **Cross-poster** (kept, built after the agent): upload one vertical video once and publish it to Instagram Reels, YouTube Shorts and TikTok.

Decisions already made with the user:
- **Cross-posting**: direct official APIs. YouTube and Instagram publish publicly. TikTok goes in as an **inbox draft** that Blake finishes in the app, because TikTok forces apps that haven't passed its audit to post privately.
- **Backend**: this repo plus **Supabase** (Auth, Postgres, Storage, Edge Functions). Videos are staged in **Cloudflare R2**, because Supabase's free tier caps files at 50 MB.
- **Recordings**: a Recorder share link, plus an optional upload of the exported m4a and transcript. Recorder has no official API.
- **Tracker v1**: stats dashboard, bit tracking, set rating. There is no venue map, but venues are saved so they can autocomplete.
- **denverstandup.com listings** (added 2026-12-15): sync the site's open mics, shows and showcases daily into a `listings` table to power **one-tap set logging**. Pick tonight's mic and the venue, kind and time are pre-filled; the set links to the listing. This is built in Phase 2. The site has no API or ICS feed, but its homepage server-renders every occurrence as a `button.event-row-btn` with `data-event-*` attributes. `robots.txt` allows `/`, and the terms are silent on reuse. The import fetches the homepage once a day with a generic User-Agent, and the app shows the last sync time so a markup change is visible. Courtesy note for Blake: tell the site owner through their contact form.
- Only vertical short video maps across all three platforms. YouTube has no image-post API, so carousels and photo posts are out of v1. Publishing is built as per-platform adapters so a photo type (Instagram + TikTok) can be added later.

## Architecture
```
bforland.gitlab.io/home/comedy/        → landing (static, plus public Supabase views)
bforland.gitlab.io/home/comedy/app/#/  → private SPA (Supabase Auth, owner only)
Supabase: Postgres (RLS) · Storage bucket `recordings` · Edge Functions (OAuth, publish)
Cloudflare R2: `comedy-video-staging` (presigned PUT from the browser, auto-deleted after 3 days)
```
- **Source**: `comedy/` holds the Vite, React and TypeScript app, built in multi-page mode with two entries: `index.html` (landing) and `app/index.html` (SPA). It also builds static `privacy.html` and `terms.html`, which TikTok and Meta require for app review.
- **Build**: GitLab CI runs `npm ci && npm run build` in `comedy/` and writes the output to `public/comedy/`. That folder is gitignored and never committed. Vite uses `base: './'`, and the SPA uses `HashRouter` because GitLab Pages has no SPA fallback.
- **Styling**: plain CSS with design tokens on `:root` and a dark-mode variant. No w3.css.

## Files
**Modify**
- `public/index.html:62-64`: add `<a href="comedy/" class="w3-bar-item w3-button">Comedy</a>` to the always-visible `w3-right` div next to Resume, so it shows on mobile. Add the same link to the navbars in `CV.html`, `portfolio.html` and `stories.html`.
- `.gitlab-ci.yml`: switch the image to `node:22-alpine` and add a build step before the artifact. `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` come from CI variables.
- `.gitignore`: add `public/comedy/`, `node_modules/` and `.env*`.

**Create: frontend (`comedy/`)**
- `package.json`, `vite.config.ts` (multi-page inputs, `outDir: '../public/comedy'`), `tsconfig.json`
- `landing.config.json`: bio, headshot path and social links. Placeholders until Blake fills them in.
- `src/landing/`: renders the config, plus `public_upcoming_shows` and `public_clips` fetched from Supabase. YouTube clips are embedded; Instagram and TikTok get links.
- `src/app/routes/`:
  - `Feed`: Strava-like activity cards, newest first
  - `LogSet` / `EditSet`: mobile-first quick log that defaults to now and the last venue
  - `SetDetail`: inline audio player, transcript, bits run
  - `Stats`
  - `Bits`, `BitDetail`
  - `Compose`, `Posts`
  - `Connections`: connect YouTube, Instagram and TikTok
- `src/lib/supabase.ts`: client and auth guard; unauthenticated users are redirected to a magic-link login.
- `src/lib/stats.ts`: pure functions for totals per week, month, year and all time, stage minutes, the weekly streak (Monday-start weeks, local timezone), 52-week heatmap buckets, per-venue counts and the rating trend. Charts are hand-rolled SVG with no chart library. Load the `dataviz` skill when building them.
- `src/lib/videoCheck.ts`: reads `<video>` metadata in the browser and warns if the video isn't portrait or runs longer than 180 s (the Shorts limit).

**Create: backend (`supabase/`)**
- `migrations/0001_tracker.sql`:
  - `venues(id, owner_id, name, city, notes)`
  - `sets(id, owner_id, venue_id, kind enum[open_mic, show, showcase, other], performed_at timestamptz, slot_minutes, stage_minutes, rating 1–5, crowd_size, notes, recorder_share_url, audio_path, transcript, is_public, ticket_url)`
  - `bits(id, owner_id, title, premise, status enum[new, working, solid, retired], tags text[])`
  - `set_bits(set_id, bit_id, position, outcome enum[hit, ok, miss], notes)`
  - A `bit_performance` view (`security_invoker`) with times run, last run and hit rate.
  - RLS on every table: `owner_id = auth.uid()`, with `owner_id default auth.uid()`.
- `migrations/0002_publishing.sql`:
  - `posts(id, owner_id, set_id null, caption, yt_title, yt_description, video_key, test_mode, created_at)`
  - `post_targets(post_id, platform, status enum[pending, processing, published, draft_sent, failed], remote_id, permalink, error, updated_at)`
  - `private.social_tokens` and `private.oauth_states`, both in a schema **not exposed** to the REST API, so only the Edge Functions' service role can read them.
  - `pg_cron` runs `refresh-tokens` weekly.
- `migrations/0003_public.sql`:
  - `public_upcoming_shows` view: future `is_public` sets, with only date, venue name, city and ticket_url. Granted to `anon`.
  - `public_clips` view: published targets, with only platform, permalink and caption.
- Storage bucket `recordings` (private), path `{uid}/{set_id}.m4a`, played back through signed URLs. Transcript `.txt` uploads are read into `sets.transcript`.
- `functions/_shared/`:
  - `auth.ts`: verifies the JWT and that it matches the `OWNER_USER_ID` secret
  - `r2.ts`: presigning with `aws4fetch`
  - `tokens.ts`: refreshes tokens when used
  - `platforms/youtube.ts`, `instagram.ts`, `tiktok.ts`
- `functions/oauth-start` (JWT): builds the provider auth URL, stores state and the PKCE verifier in `private.oauth_states`.
- `functions/oauth-callback` (`verify_jwt = false`, state validated): exchanges the code and stores tokens, then redirects to `app/#/connections`.
- `functions/video-upload-url`: returns a presigned R2 PUT URL. The R2 bucket's CORS rules allow the site's origin and `localhost:5173`.
- `functions/publish`: starts each selected platform:
  - **YouTube**: resumable upload to `videos.insert`, streaming the file from R2. Public, or private in test mode. Vertical and ≤3 min means YouTube treats it as a Short.
  - **Instagram**: `POST graph.instagram.com/{ig-id}/media` with `media_type=REELS`, a presigned R2 GET `video_url` and the caption. The container id is saved as `processing`.
  - **TikTok**: `POST /v2/post/publish/inbox/video/init/` with `FILE_UPLOAD`, then chunked PUTs from R2. Marked `draft_sent`. The inbox flow can't take a caption, so the UI shows a "Copy caption" button.
- `functions/post-status`: polled by the Posts page. It finishes the Instagram publish (`media_publish` once the container is `FINISHED`), fetches TikTok and YouTube processing status, fills in permalinks, and deletes the R2 object when every target is done. An R2 lifecycle rule deletes leftovers after 3 days as a backstop. Polling from the client avoids Edge Function wall-clock limits.
- `functions/refresh-tokens`:
  - Instagram long-lived token: 60 days, refreshed weekly.
  - TikTok: 24 h access token, 365-day refresh token.
  - Google: the refresh token lasts indefinitely once the app is in Production.

## Manual setup (Blake, one time)
1. **Supabase project**: create it, sign up once, then **disable new signups**. Put your user id in the `OWNER_USER_ID` secret.
2. **Cloudflare R2**: create the bucket, an API token, the CORS rules and the 3-day lifecycle rule. Store the keys in Supabase secrets.
3. **Google Cloud**:
   - Enable YouTube Data API v3.
   - Create an OAuth Web client with scopes `youtube.upload` and `youtube.readonly`. Its redirect is the `oauth-callback` URL.
   - **Set the consent screen to "In production"**, because Testing mode expires refresh tokens after 7 days. You'll see an "unverified app" warning, which is fine for personal use.
4. **Instagram**:
   - Switch your account to **Creator**.
   - Create a Meta app with "Instagram API with Instagram Login" (scopes `instagram_business_basic` and `instagram_business_content_publish`).
   - Add yourself as an Instagram tester and accept the invite. Development mode is enough.
5. **TikTok**: create a developer app with Login Kit and the Content Posting API (`video.upload`). Test in sandbox with your account as a target user, then submit for scope review with the `privacy.html` and `terms.html` URLs.
6. **GitLab**: add the CI variables. Deploy the functions with `supabase functions deploy` and `supabase db push`.

## Piece 3: Opportunity agent (Phase 4)
**Decisions (2026-12-15)**:
- It's hosted on **Claude Managed Agents** as a scheduled deployment. It's in beta, billed for session runtime plus tokens, and keeps session history until deleted.
- It scouts all four kinds: festivals and contests, Colorado bookings, branded showcases, and the college circuit.
- Results go to an **Opportunities inbox in the tracker plus a weekly email digest**.

**How it works**
```
Managed Agents deployment (cron Mon+Thu ~06:47 America/Denver, hard $ budget per run)
  agent "opportunity-scout": claude-opus-5-5, toolset = web_search + web_fetch ONLY (bash/files disabled)
        + MCP toolset → Supabase Edge Function `scout-mcp` (static bearer from a vault)
             tools: get_scout_context · save_opportunities · (later) get_pending_intake
Supabase: comedian_profile · tapes · opportunities · opportunity_drafts · submissions · opportunity_intake · scout_runs
Private app: #/opportunities inbox · #/profile (bios, credits, tapes, travel radius, blackout dates)
Edge Function `send-opportunity-digest` (pg_cron weekly) → Resend → Blake's own inbox
```
- **Guardrails are structural, not just prompt text.** The agent has no tool that can send email, submit a form or pay. `web_fetch` only reads, and the only write path is `save_opportunities`, which accepts nothing but validated opportunity records. The ingest side dedupes using the canonical URL plus a normalized title and year fingerprint, and dismissed or applied items never resurface. Everything ends as a draft that Blake approves in the app.
- **Context per run**: `get_scout_context` returns the profile (home city, travel radius, blackout dates, clean/dirty rating, ready set lengths, credits, 50/150/300-word bios), the tape library, the fingerprints of known opportunities with their statuses, and the last run time. The profile lives in the database, **not in the repo**, which may be public.
- **Seed sources** (in the agent prompt, plus open web search, always re-verified at the official page):
  - Roundups: There It Is ("festivals with open submissions" monthly posts), The Comedy Crowd, Stand Up Talent.
  - Submission platforms: FilmFreeway comedy listings, ComedyFinder, CrowdWork festivals.
  - Colorado: Denver Fringe, RISE Comedy, SeriesFest, FILM@Vail, Buntport/Freaky Weeky, Comedy Works.
  - Branded: JFL New Faces and ComedyPRO, Don't Tell Comedy, Comedy Central.
  - College: NACA and APCA.
- **Each record holds**:
  - title, organizer, type (`festival` / `contest` / `showcase` / `booking` / `college` / `branded_open_call` / `other`)
  - location, event dates, deadline(s), fee
  - tape requirements: length, clean, recency, unedited
  - submission and source URLs, eligibility
  - `fit_score` 0–100 with 2–3 reasons, recommended tape, `missing_assets[]`, `calendar_conflict`
  - a draft: a pitch email or an application cheat sheet, using the right bio length and credits
- **Inbox actions**:
  - Interested, Dismiss (with a reason), Mark applied (logs to `submissions`), and record the result.
  - An accepted show can become a planned public set, which feeds the landing page's Upcoming shows.
  - "Add from link or flyer text" goes to `opportunity_intake` for Instagram and Facebook flyers. A "Run scout now" button triggers a manual deployment run through an owner-only Edge Function.
- **Weekly digest**: grouped by urgency (deadlines in under 7 days, high-fit festivals and contests, Colorado bookings, college), with links into the inbox.
- **Setup files** live in the repo under `agents/opportunity-scout/` (`agent.md`, `environment.yaml`, `vault.yaml` without secret values, `deployment-*.yaml`) and are synced with `ant apply`.
- **Before building, load the `claude-api` skill** and read: managed-agents onboarding, tools (§ Agent Toolset, web settings, MCP, Vaults, permission policies), scheduled deployments, async tools, and multiagent. Decide on workflows at that point. Default to a single agent; consider workflows only if a run's context fills up. Turn async tools on per the skill.
- **Costs**: Opus 5.5 is $4/$20 per MTok, plus web-search fees and session runtime. Start with a **$3 per-run budget**, measure the first manual runs, then set the schedule. Effort starts at the default (`medium`) and gets tuned on real runs.
- **Prereqs from Blake**: an Anthropic Console account (`ant auth login`), a Resend account (it sends to his own address), and a filled-in profile and tape library in the app.

## Implementation order (each phase ships on its own)
1. Scaffold `comedy/`, CI build, navbar link and landing page (static config first).
2. Supabase schema, magic-link auth, log/edit set, feed, set detail with Recorder link, audio and transcript. Also the denverstandup.com listings sync (daily import function plus the "pick from listings" step in Log a set). Handoff plan: `comedy-phase-2.md`. That plan wins over this one on migration names and order.
3. Bits library, linking bits to sets, stats dashboard, public views on the landing page.
4. **Opportunity agent** (Piece 3): migrations for profile, tapes, opportunities, drafts, submissions, intake and scout runs; the `scout-mcp` Edge Function; the Profile and Opportunities pages; the Managed Agent, environment, vault and deployment (`ant apply`); the digest function plus Resend.
5. Cross-poster (publishing): R2, OAuth connections, YouTube, then Instagram, then the TikTok draft adapter, Compose and the Posts status page. Its migrations come after Phase 4's.

## Risks and fallbacks
- **TikTok while unaudited**: if inbox drafts still fail or come out private, the TikTok target falls back to a manual checklist item: download the original and copy the caption. The adapter sits behind a flag.
- **Supabase free tier**: projects pause after a week of inactivity. Visitors to the landing page and regular use keep it alive; a weekly GitLab scheduled pipeline can ping it as a backstop.
- **Edge Function time limit** (150 s on free): YouTube uploads stream from R2 to Google, which is fine for clips under about 200 MB. If uploads time out, move the YouTube upload to a browser-direct resumable upload.

## Verification
- **Unit**:
  - `vitest` for `stats.ts`: streaks across week and year boundaries, timezone edges, empty data.
  - `videoCheck.ts`.
  - `deno test` for each platform adapter against mocked `fetch`: request shapes and token refresh.
- **Local**:
  - `supabase start` and `npm run dev`. Log sets, attach a Recorder link and an m4a, add bits, and check the stats numbers by hand.
  - **RLS checks with the anon key**: `sets` returns 0 rows; `public_upcoming_shows` exposes only the safe columns; `private.*` isn't reachable over REST; a second test user can't read the owner's rows.
- **Publishing, end to end**: compose a test post in **test mode** (YouTube private). Confirm:
  - YouTube: the video appears as a private Short.
  - Instagram: the Reel publishes (then delete it).
  - TikTok: the draft arrives in the inbox.
  - The Posts page shows permalinks, and the R2 object is deleted afterwards.
- **Deployed**:
  - Push to `master`, the CI build succeeds, the Comedy link on `index.html` reaches `/home/comedy/`, and `/home/comedy/app/` asks for login.
  - The landing page renders the social links and upcoming public shows on a phone-width screen.
