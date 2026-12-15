# Mobile pass, installable app, and "Share from Recorder"

Handoff plan, approved by Blake 2026-12-15. Branch `comedy-section`. Build the parts in order; each one should leave `npm test` and `npm run build` passing.

**Context:**
- Blake uses an Android phone with Google Recorder.
- The site is static, on GitLab Pages at `https://bforland.gitlab.io/home/comedy/`, with the tracker under `app/` (HashRouter).
- Don't add dependencies unless a step says to. Pin any you do add to an exact version at least 14 days old.
- Don't commit or deploy.

## 0. Hide placeholders in production (landing page)
- `src/landing/main.tsx`: call `parseLandingConfig(rawConfig, { hidePlaceholders: import.meta.env.PROD })`, so placeholder social links never ship.
- Also in production, hide the bio paragraph if the bio contains `PLACEHOLDER`, using the same option. Extend `parseLandingConfig` and test it.

## 1. Installable app (PWA) for the tracker
- Add `comedy/public/app/manifest.webmanifest` (or emit it through Vite, so it lands at `app/manifest.webmanifest` in the build):
  - `name: "Comedy tracker"`, `short_name: "Comedy"`
  - `start_url: "./#/"`, `scope: "./"`, `display: "standalone"`
  - `background_color` and `theme_color` from the light tokens
  - icons at 192 and 512 px, including `purpose: "maskable"`. Make simple PNGs: a mic glyph or "BF" monogram on the accent color. Generate them with a small Node script using only Node built-ins, or hand-make SVG→PNG.
- Link the manifest from `app/index.html`, and add `<meta name="theme-color">` for both color schemes.
- **Service worker** (`app/sw.js`, scope `./`, hand-written, no Workbox):
  - Precache the app shell (index.html and the hashed assets, via a list injected at build time, or cache on first fetch).
  - Serve the shell offline with a network-first strategy for navigations.
  - **Never cache** Supabase API calls (`*.supabase.co`).
  - Register it from `src/app/main.tsx` only in production builds.
- **Offline:** if the network is down, the Feed shows "You're offline" rather than a crash. Queueing offline logs isn't needed in v1.

## 2. Mobile layout pass
- **Bottom tab bar** below 700 px width, fixed to the bottom:
  - Tabs: **Feed · Log · Opportunities · Profile**, each with an icon and a label. The "new opportunities" count badge moves onto the Opportunities tab.
  - Pad the bottom by `env(safe-area-inset-bottom)`, and add matching bottom padding to the page so content isn't hidden.
  - Sign out moves into the Profile page.
- **Desktop and wide screens** keep the current top bar.
- **Tap targets:** at least 44 px for all buttons, the kind picker, the rating stars and the tabs.
- **Inputs** at least 16 px font, so iOS/Android don't zoom when you tap into a field.
- **Quick log:**
  - On `#/log`, the listing picker comes first, with tonight's mics as large cards.
  - Picking one goes straight to a compact form: kind (pre-set), rating, minutes on stage and notes.
  - Everything else (crowd size, Recorder link, audio, transcript) sits under a "More details" disclosure.
  - Keep "Save set" visible: sticky at the bottom of the form, above the tab bar.
- **Check every page at 360 px and 412 px wide**: Feed, Log, SetDetail, Opportunities (cards and detail), Profile, and the heatmap (it scrolls inside its box, today visible). The page body must never scroll sideways.
- Keep dark mode working everywhere.

## 3. Share from Google Recorder (Web Share Target)
Recorder's Share menu can send a link, the audio file, or the transcript text. Make the installed tracker appear there and receive them.

**Manifest** `share_target`:
```json
{
  "action": "./share-target",
  "method": "POST",
  "enctype": "multipart/form-data",
  "params": {
    "title": "title",
    "text": "text",
    "url": "url",
    "files": [{ "name": "files", "accept": ["audio/*", ".m4a", "text/plain", ".txt"] }]
  }
}
```

**Service worker:**
- Intercept `POST ./share-target`. GitLab Pages can't receive POSTs, so the service worker must handle it.
- Read the form data.
- Store the shared items under a single key in IndexedDB (`pending-share`): the files as Blobs, plus title, text and url.
- Respond with a `303` redirect to `./#/log?shared=1`.

**App, on `#/log?shared=1`:**
- Load `pending-share` and pre-fill the form:
  - an **audio file** becomes the selected audio upload (same 50 MB check)
  - a **`.txt` file or long `text`** becomes the transcript
  - a **`recorder.google.com` URL** found in `url` or `text` becomes the Recorder link. Use the existing `normalizeRecorderShareUrl`.
- Show a banner: "From Recorder: audio ✓ · transcript ✓ · link ✓". Then the usual "pick your mic" step.
- Clear `pending-share` after saving or on "Discard".
- If the user isn't signed in, keep the pending share through sign-in and apply it afterwards.
- A shared transcript's first line or the Recorder title can pre-fill the notes, but leave the notes empty if unsure.

**Pure helpers** (`src/app/lib/sharedRecording.ts`, with tests): classify the shared items (audio, transcript, Recorder link), pick the right file when several arrive, and extract the Recorder URL from free text.

## Done when
- `npm test` and `npm run build` pass.
- The build output has `app/manifest.webmanifest`, `app/sw.js` and the icons, with the manifest paths correct for the `/home/comedy/app/` base.
- At 360/412 px there's no horizontal scroll, and the bottom tabs work.
- Write a short "How to install and share from Recorder" section into `docs/comedy/NEXT-STEPS.md`:
  - Chrome → ⋮ → **Add to Home screen / Install**.
  - Then in Recorder: **Share → Comedy tracker**.
  - It works only on the live https site, not on localhost.
