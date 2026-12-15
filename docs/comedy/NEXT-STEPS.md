# Comedy section: what's needed from Blake

Last updated: 2026-12-15. The code is on the `comedy-section` branch; nothing has been merged to `master` or deployed yet.

## Where things stand
| Piece | Status |
|---|---|
| 1. Public landing page (`/home/comedy/`) | Built. Shows placeholder bio and social links until you fill them in. |
| 2. Private tracker (`/home/comedy/app/`) | Phase 2 built, and working locally against the hosted Supabase project (2026-12-15): sign-in, listings sync (manual and daily), logging sets, and RLS verified. Not deployed yet; see step 2.7. Phase 3 (bits, stats, upcoming shows) is planned in [`comedy-phase-3.md`](comedy-phase-3.md) and deferred. |
| 3. Opportunity agent | Phase 4, being built next from [`comedy-phase-4.md`](comedy-phase-4.md), ahead of Phase 3. |
| Cross-poster (Reels, Shorts, TikTok) | Designed; built after the agent. Phase 5. |

The full plan is in [`PLAN.md`](PLAN.md). The original agent brief is in [`opportunity-agent-brief.md`](opportunity-agent-brief.md).

## 1. Set up the new computer
1. Install **Node.js 22.12 or newer** (or 24.15+) and **git**.
2. Get the code:
   ```
   git clone https://gitlab.com/bforland/home.git && cd home
   git switch comedy-section
   cd comedy && npm ci && npm test && cd ..
   ```
   If you already have a clone, run `git fetch && git switch comedy-section` instead.
3. Optional, to keep the same workflow: Claude Code plus herdr with OpenCode in a right-hand pane. Claude plans and reviews, and the right pane writes the code.

## 2. Supabase (needed now for the tracker), about 10 minutes
Supabase is the hosted database and login service the private tracker runs on. GitLab Pages can only serve files. The free tier is enough.

1. **Create the project.** Sign up at supabase.com and click **New project**. Name it something like `comedy`, pick a US region, and set a **database password**. Save the password in your password manager.
2. **Copy two values** from Project Settings → API, to give to Claude:
   - **Project URL** (`https://<ref>.supabase.co`). The `<ref>` part is your project ref.
   - **anon / publishable key.** It's designed to be public, because it ships in the website; the database's security rules protect your data.
   - Don't share the database password or the `service_role` key.
3. **Create the tables.** Run these in your own terminal, from the repo root, so the password stays private:
   ```
   npx supabase@3.6.0 login
   npx supabase@3.6.0 link --project-ref <ref>
   npx supabase@3.6.0 db push --remote=<ref>
   ```
   `login` opens a browser, `link` asks for the database password, and `db push` creates the tables and storage. In CLI 3.x, `db push` targets a local Docker database unless you pass `--remote`.
4. **Two dashboard settings:**
   - **Authentication → URL Configuration**: set the Site URL to `https://bforland.gitlab.io/home/comedy/app/`, and add the redirect URLs `http://localhost:5173/app/` and `https://bforland.gitlab.io/home/comedy/app/`.
   - **Authentication → Email Templates → Magic Link**: add the line `Or enter this code: {{ .Token }}`. Links only work in the browser that requested them, so the code is your fallback on phones. On the free plan, editing templates needs custom SMTP; skip it until Resend is set up in Phase 4b, and open the magic link on the same device that requested it.
5. **Hand off to Claude.** Say "Supabase is set up" and paste the Project URL and anon key. Claude will then:
   - create `comedy/.env.local`, which is never committed;
   - deploy the denverstandup.com sync (`npx supabase@3.6.0 functions deploy import-denverstandup --no-verify-jwt --use-api`), set its secrets, and run it once;
   - start the app locally so you can sign in and log a test set;
   - check that nobody but you can read your data.
6. **After your first sign-in:**
   - Turn off **Authentication → Sign In / Providers → Allow new users to sign up**, so the tracker stays yours.
   - Claude will then lock the sync to your user id and give you two lines to paste into the SQL editor to turn on the daily automatic sync.
7. **Go live.** Add the GitLab CI/CD variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (GitLab → Settings → CI/CD → Variables). Then merge `comedy-section` into `master`, which deploys the site.

## 3. Content to fill in (whenever you're ready, before going live)
- `comedy/landing.config.json`: your tagline, bio, real Instagram, TikTok and YouTube URLs, and an optional contact email.
- Headshot (optional): put the image in a new `comedy/public/` folder and set `headshotPath` to its file name.
- The line above your name on the landing page ("A little time on the mic") is placeholder text in `comedy/src/landing/Landing.tsx`.
- `comedy/privacy.html` and `comedy/terms.html`: replace `PLACEHOLDER@example.com` with your contact email.
- Courtesy note: tell the denverstandup.com owner, through their contact form, that you sync their listings once a day for personal use.

## 4. Needed later (not yet)
- **Phase 4, opportunity agent:**
  - An **Anthropic Console** account (`ant auth login`) to host the agent on Claude Managed Agents. Budget about $3 per run while it's tuned, twice a week.
  - A **Resend** account (free) for the weekly email digest to yourself.
  - Your profile in the app: bios (50, 150 and 300 words), credits, tape links, travel radius, blackout dates, and whether your material is clean or dirty.
- **Phase 5, cross-poster:**
  - A **Cloudflare R2** bucket (free tier) for temporary video storage.
  - **Google Cloud** OAuth for YouTube uploads, with the consent screen set to *In production*.
  - Your Instagram switched to a **Creator** account, plus a **Meta** developer app.
  - A **TikTok** developer app. Posts arrive as drafts you finish in the app.

## Notes for Claude on the new computer
- Read `docs/comedy/PLAN.md` first. Phase plans live in `~/.claude/plans/` on the old machine; this folder has the master plan only.
- Workflow: plan and review in Claude Code, and hand coding to the OpenCode agent in the right herdr pane through the `route-handoff` skill.
  - Create every new file's parent directory before handing off; the executor blocks otherwise.
  - Pin npm and Deno dependencies to exact versions at least 14 days old.
- No Docker was available on the old machine, so the SQL migrations have been reviewed but **not yet run**. The first `db push` is their first execution; fix anything it reports before testing the app.
