# Project Plan: Comedy Manager Agent

## 1. Objective
Build an automated, human-in-the-loop comedy manager agent that regularly scours the web and incoming emails for standup opportunities (local shows, branded national shows, festivals, college circuits), evaluates them against my Comedian Context, tracks them in a local database, and drafts tailored applications/pitches for my final approval.

## 2. Hard Guardrails (Non-Negotiable)
- **Human-in-the-loop only:** Never auto-submit web forms, never auto-send emails to bookers, and never pay submission fees automatically. All outbound actions must stop at a draft or approval queue.
- **No duplicate pitches:** Every opportunity must be deduplicated against the database before surfacing or drafting.
- **Keep it simple:** Use the simplest working implementation for v1. Do not add a web UI, Docker, or unnecessary abstractions unless requested.

## 3. Tech Stack & Project Structure
- **Language:** Python 3.11+
- **Database:** SQLite (`data/opportunities.db`)
- **LLM / Agent:** Anthropic Claude API (structured JSON outputs for triage/scoring)
- **Scouting:** Tavily or Exa API (web search) + Firecrawl (page extraction) + IMAP/Gmail API (newsletter/flyer intake)
- **Notifications:** Email digest (SMTP/Resend) or Slack Webhook

    comedy-manager/
    ├── CLAUDE.md                 # Short repo rules & test commands (<100 lines)
    ├── config/
    │   ├── comedian_profile.yaml # My bio, tape links, clean/dirty rating, travel radius, blackout dates
    │   └── search_queries.yaml   # Scheduled scouting queries & target sources
    ├── data/
    │   └── opportunities.db      # SQLite DB (opportunities, submission_history, drafts)
    ├── src/
    │   ├── db.py                 # Schema, CRUD, deduplication logic
    │   ├── scout_web.py          # Runs search queries & extracts structured opp details
    │   ├── scout_email.py        # Parses forwarded flyers & industry newsletters
    │   ├── matcher.py            # Scores opps (0-100) against comedian_profile.yaml
    │   ├── drafter.py            # Generates tailored pitches & application cheat sheets
    │   └── digest.py             # Formats and sends weekly action digest
    ├── tests/                    # Pytest suite with mocked API fixtures
    └── run_pipeline.py           # CLI entrypoint with --dry-run support

## 4. Phased Implementation Plan

### Phase 1: Foundation, Profile Schema & Database
1. Initialize the Python project (`pyproject.toml`, `.env.example`, `.gitignore` excluding `.env` and `data/`).
2. Create `config/comedian_profile.yaml` with structured placeholders for:
   - Identity, home city, travel radius, blackout dates.
   - Clean/dirty rating, themes, ready set lengths (5/10/15/30/45 min).
   - Tape library (URL, length, clean/dirty, date recorded, venue type).
   - Bio variants (50, 150, 300 words) and credits.
3. Build `src/db.py` with SQLite tables:
   - `opportunities` (id, title, type, location, deadline, fee, tape_req, url, source, score, status, raw_text, created_at)
   - `submission_history` (id, opportunity_id, booker_email, date_submitted, outcome, notes)
   - `drafts` (id, opportunity_id, pitch_subject, pitch_body, selected_tape_url, missing_assets, created_at)
4. Implement URL + fuzzy title/date deduplication.
- **Verification Check:** Write and pass `tests/test_db.py` confirming schema creation, profile YAML validation, and duplicate rejection.

### Phase 2: Scouting Engine (Web + Email)
1. Create `config/search_queries.yaml` covering festivals, branded national shows, showcases, and open submissions.
2. Build `src/scout_web.py` to query the search API, scrape submission pages, and extract structured fields (deadline, fee, tape length/cleanliness requirements, submission URL).
3. Build `src/scout_email.py` to pull unread emails from a dedicated inbox/label (for comedy newsletters and manually forwarded Instagram/Facebook flyers) and extract the same structured fields.
- **Verification Check:** Write and pass `tests/test_scouts.py` using saved HTML/email fixtures (no live API calls in unit tests) to verify field extraction and graceful handling of missing deadlines or fees.

### Phase 3: Triage & Matching Engine
1. Build `src/matcher.py` using Claude with structured JSON output to evaluate each new opportunity against `comedian_profile.yaml` and `submission_history`.
2. Output must include:
   - `fit_score` (0-100)
   - `reasoning` (2-3 concise bullets)
   - `recommended_tape_url` (best match from tape library)
   - `missing_assets` (e.g., "Requires clean 5-min clip shot within 12 months")
   - `calendar_conflict` (boolean against blackout dates)
3. Filter out opportunities scoring below a configurable threshold (default: 60) or already present in `submission_history`.
- **Verification Check:** Write and pass `tests/test_matcher.py` with 3 mock opportunities (1 strong fit, 1 blackout conflict, 1 missing-asset mismatch) verifying accurate scoring and flagging.

### Phase 4: Drafter & Weekly Digest
1. Build `src/drafter.py` to generate a ready-to-review pitch email or application cheat sheet for every qualified opportunity (score >= 60), pulling the right bio length, credits, and tape link from `comedian_profile.yaml`.
2. Build `src/digest.py` to compile a clean Markdown/HTML digest grouped by urgency (Deadlines < 7 days, High-Fit Festivals, Local/Branded Shows) with direct submission links and attached drafts.
- **Verification Check:** Run `python run_pipeline.py --dry-run` against fixture data and verify a complete, formatted digest renders to stdout without sending any external emails.

### Phase 5: Automation & Scheduling
1. Add a GitHub Actions workflow (`.github/workflows/weekly_scout.yml`) or cron setup to run `run_pipeline.py` twice weekly.
2. Create a concise `CLAUDE.md` (under 100 lines) documenting setup, env vars, and the exact `pytest` + `--dry-run` commands.
- **Verification Check:** Full `pytest` suite passes and `python run_pipeline.py --dry-run` exits with code 0.

## 5. Execution Rules for Claude
- Work one phase at a time. Stop after each phase's verification check passes and report the result before starting the next phase.
- Do not modify existing tests just to make them pass.
- Ask clarifying questions up front if you need my preferred API keys (Tavily vs. Exa, Gmail vs. Slack) before Phase 2.