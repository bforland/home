# Comedy section: what's needed from Blake

Last updated: 2026-12-15. The code is on the `comedy-section` branch; nothing has been merged to `master` or deployed yet.

## Where things stand
| Piece | Status |
|---|---|
| 1. Public landing page (`/home/comedy/`) | Built. Shows placeholder bio and social links until you fill them in. |
| 2. Private tracker (`/home/comedy/app/`) | Phase 2 built, and working locally against the hosted Supabase project (2026-12-15): sign-in, listings sync (manual and daily), logging sets, and RLS verified. Not deployed yet; see step 2.7. Phase 3 (bits, stats, upcoming shows) is planned in [`comedy-phase-3.md`](comedy-phase-3.md) and deferred. |
| 3. Opportunity agent | Phase 4a code written (migration, `scout-mcp`, Profile and Opportunities pages, agent files); setup steps in section 4a below. 4b (email digest, run button, intake) is later. Plan: [`comedy-phase-4.md`](comedy-phase-4.md). |
| Cross-poster (Reels, Shorts, TikTok) | Designed; built after the agent. Phase 5. |

The full plan is in [`PLAN.md`](PLAN.md). The original agent brief is in [`opportunity-agent-brief.md`](opportunity-agent-brief.md).

## 1. Set up the new computer
1. Install **Node.js 22.12 or newer** (or 24.15+) and **git**.
2. Get the code:
   ```
   git clone https://github.com/bforland/home.git && cd home
   git switch comedy-section
   cd comedy && npm ci && npm test && cd ..
   ```
   If you already have a clone, run `git fetch && git switch comedy-section` instead.
3. Optional, to keep the same workflow: Claude Code plus herdr with OpenCode in a right-hand pane. Claude plans and reviews, and the right pane writes the code.

## 2. Supabase (needed now for the tracker), about 10 minutes
Supabase is the hosted database and login service the private tracker runs on. GitHub Pages can only serve files. The free tier is enough.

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
   - **Authentication → URL Configuration**: set the Site URL to `https://bforland.github.io/home/comedy/app/`, and add the redirect URLs `http://localhost:5173/app/` and `https://bforland.github.io/home/comedy/app/`.
   - **Authentication → Email Templates → Magic Link**: add the line `Or enter this code: {{ .Token }}`. Links only work in the browser that requested them, so the code is your fallback on phones. On the free plan, editing templates needs custom SMTP; skip it until Resend is set up in Phase 4b, and open the magic link on the same device that requested it.
5. **Hand off to Claude.** Say "Supabase is set up" and paste the Project URL and anon key. Claude will then:
   - create `comedy/.env.local`, which is never committed;
   - deploy the denverstandup.com sync (`npx supabase@3.6.0 functions deploy import-denverstandup --no-verify-jwt --use-api`), set its secrets, and run it once;
   - start the app locally so you can sign in and log a test set;
   - check that nobody but you can read your data.
6. **After your first sign-in:**
   - Turn off **Authentication → Sign In / Providers → Allow new users to sign up**, so the tracker stays yours.
   - Claude will then lock the sync to your user id and give you two lines to paste into the SQL editor to turn on the daily automatic sync.
7. **Go live.** Add the GitHub Actions variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (GitHub → Settings → Secrets and variables → Actions → Variables). Then merge `comedy-section` into `master`, which deploys the site.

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

## 4a. Phase 4 setup: opportunity scout (code is written; these steps are yours)
The files are on the branch: the migration `supabase/migrations/20261216130000_opportunities.sql`, the `scout-mcp` Edge Function, the Profile and Opportunities pages, and `agents/opportunity-scout/`. Nothing agent-related is created or deployed until you run these. Run each in your own terminal, from the repo root.

**Status (2026-12-15):**
- Steps 1–8 are done. The deployment is `depl_01R6LeahpHsq9a1u312bK6XD`.
- The first manual run saved 15 opportunities for $1.28.
- Next: add your 150-word bio, credits and a headshot to the Profile page, then run again: `ant beta:deployments run --deployment-id depl_01R6LeahpHsq9a1u312bK6XD`. Then step 10.

1. **Install and sign in to the Anthropic CLI.**
   - `brew install anthropics/tap/ant`, then check that `ant --version` is 2.18.0 or newer.
   - `ant auth login` signs in to the **Claude Console** (separate from claude.ai; API usage is billed there).
   - If Claude Code warns that its own `/login` is expiring, run `/login` first.
2. **Create the tables:** `npx supabase@3.6.0 db push --remote=fsebvjivkslnigiesxea`.
3. **Generate the MCP token and set the function secrets.** `openssl rand -hex 32` makes the token. Then:
   `npx supabase@3.6.0 secrets set SCOUT_MCP_TOKEN=<token> OWNER_USER_ID=<your user uuid> --remote=fsebvjivkslnigiesxea`
   (check the flags with `--help`; `OWNER_USER_ID` may already be set for the listings sync). Keep the token for step 7; don't paste it into a chat.
4. **Deploy the function:** `npx supabase@3.6.0 functions deploy scout-mcp --no-verify-jwt --use-api --remote=fsebvjivkslnigiesxea`. Check it rejects strangers: `curl -i -X POST https://fsebvjivkslnigiesxea.supabase.co/functions/v1/scout-mcp` should return 401.
5. **Fill in the Profile page** (`#/profile`) **and add at least one tape.** The scout stops early without a profile.
6. **Create the agent resources:**
   `ant apply --dry-run -v agents/opportunity-scout/agent.md agents/opportunity-scout/environment.yaml agents/opportunity-scout/vault.yaml`
   It should show creates only. Then run the same command without `--dry-run`.
7. **Add the vault credential.** Use a `static_bearer` credential with `mcp_server_url` set to `https://fsebvjivkslnigiesxea.supabase.co/functions/v1/scout-mcp` and the token from step 3. Use the Console's vault page, or `ant beta:vaults:credentials create`, in your own terminal.
8. **Create the deployment.** Put the `vlt_` id from `claude-lock.json` into `agents/opportunity-scout/deployment-scout.md` (replacing `REPLACE_WITH_VAULT_ID`), then run `ant apply` on it. Test with `ant beta:deployments run --deployment-id <id>`. Commit `claude-lock.json`.
9. **Review the results** in the Opportunities inbox, tune the prompt or effort, and run again. A run should cost under $3, and a re-run should not duplicate anything or resurface dismissed items.
10. **Turn on the schedule** once runs look right: uncomment `schedule` in the deployment file and apply.

Phase 4b (needs a Resend account): the weekly digest email, a "Run scout now" button, and "Add from link or flyer text".

## 4b. Install the tracker on your phone and share from Recorder
Works only on the live https site (`https://bforland.github.io/home/comedy/app/`), not on localhost, because service workers and Share targets need a secure, deployed origin. Merge to `master` and let the deploy finish first.

1. On your Android phone, open the live tracker in **Chrome**, sign in, then tap **⋮ → Add to Home screen** (or **Install app**). It opens in its own window with the mic icon.
2. Open the app once while online so it caches itself. After that the shell opens offline; data still needs a connection (the Feed says "You're offline" instead of failing).
3. In **Google Recorder**, open a recording and tap **Share → Comedy tracker**. You can share the link, the audio file, or the transcript text.
4. The app opens on **Log**, with a banner like "Ready to add: audio ✓ · transcript ✓ · link ✓". Pick your mic or show, check the details, and save. The shared audio, transcript and link are filled in for you, and the notes are left blank unless Recorder sent a short title.
5. Tap **Discard** on the banner to throw a shared item away. If you weren't signed in, sign in and open **Log**; the shared item is kept until you save or discard it.
6. Audio over 50 MB is left out with a warning; export a smaller file from Recorder.

**From any other recorder, or on an iPhone:** open **Log → Import a recording** and pick the audio file (M4A, MP3, WAV, AAC or WebM), plus a `.txt` transcript if you have one. On an iPhone, a web app can't appear in the share sheet, so in Voice Memos tap **Share → Save to Files** first, then import it. It's kept until you save or discard it, the same as a share.

**Record in the tracker:** tap the red microphone on Sets (or long-press the app icon → **Record a set**), then the large red microphone.
- **Leave the phone unlocked with the screen showing.** The app keeps the screen on, but Chrome silences the microphone if you press the power button or switch apps, so the recording stops there and is saved. You'll see when it stopped the next time you look.
- **Hold** the red button for a second to stop, so a tap or a bump doesn't.
- The recording waits on the Record screen until you add it to a set or delete it. If the app closes in the middle, everything but the last few seconds is there when you reopen it.
- **Save to phone** on Android asks for a folder the first time, and after that new recordings are saved there when you stop (as long as Chrome still has permission). On an iPhone it opens the share sheet; pick **Save to Files** for iCloud Drive.
- Past about 70 minutes (50 MB) a recording can be saved to your phone but not added to a set.
- Recording works without a signal or sign-in once the app has been opened online. Adding to a set needs both.

If "Comedy tracker" doesn't show in Recorder's Share sheet, uninstall and reinstall the app from Chrome so Android re-reads the manifest.

## 4c. Your mics: open mics denverstandup.com doesn't list
The code is on the branch: the migration `supabase/migrations/20261225120000_mic_series.sql`, the `/mics` page, the scout's `save_open_mics` tool and its updated instructions. Run these from the repo root, in your own terminal.

1. **Create the tables:** `npx supabase@3.6.0 db push --remote=fsebvjivkslnigiesxea`. This also schedules the daily date refresh (pg_cron, 13:41 UTC).
2. **Deploy the function:** `npx supabase@3.6.0 functions deploy scout-mcp --no-verify-jwt --use-api --remote=fsebvjivkslnigiesxea`.
3. **Update the agent:** `ant apply --dry-run -v agents/opportunity-scout/agent.md`. It should show one update. Then run it without `--dry-run`.
4. **Add what you already know** on **Log → Your mics**:
   - Freak Train, The Bug Theatre: once a month, last Monday, 8 pm. Sign-up is at 7 in person, and the first 12 get 5 minutes. The link is https://www.bugtheatre.org/freak-train.
   - Under "Places the scout checks every run", add The Bug Theatre and Spirit Hound Highlands. Cloudy Eyed Comedy runs one-off mics at Spirit Hound.
5. **Run the scout once** (`ant beta:deployments run --deployment-id depl_01R6LeahpHsq9a1u312bK6XD`) and check **Your mics** for what it added.

How it fits together:
- **Imported mics:** The denverstandup.com import still runs daily and brings in every mic that site lists.
- **Your mics:** Mics you add or the scout finds show in the Log picker on their dates, next to the imported ones. The page shows each mic's next date.
- **What the scout won't touch:** It never changes a mic you added, and it never switches a mic back on after you switch it off.

## Notes for Claude on the new computer
- Read `docs/comedy/PLAN.md` first. Phase plans live in `~/.claude/plans/` on the old machine; this folder has the master plan only.
- Workflow: plan and review in Claude Code, and hand coding to the OpenCode agent in the right herdr pane through the `route-handoff` skill.
  - Create every new file's parent directory before handing off; the executor blocks otherwise.
  - Pin npm and Deno dependencies to exact versions at least 14 days old.
- No Docker was available on the old machine, so the SQL migrations have been reviewed but **not yet run**. The first `db push` is their first execution; fix anything it reports before testing the app.
