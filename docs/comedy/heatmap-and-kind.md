# Activity heatmap and open mic vs show

Small handoff, approved by Blake 2026-12-15. Branch `comedy-section`. No new dependencies, and no migration: it uses the existing `sets.kind` (`open_mic`, `show`, `showcase`, `other`).

## 1. Activity heatmap (a GitLab-style contribution grid)

### Placement
- On the **Feed** (`#/`) and **Log a set** (`#/log`) pages, at the very top, **above the "Sync now" block**.
- `SyncStatus` is currently rendered by `AppShell` for every route. Render `<ActivityHeatmap />` in `AppShell` just before `<SyncStatus />`, only when the route is `/` or `/log` (use `useLocation`).

### Data
- `fetchSetsForHeatmap(from)` in `setsApi.ts`: `select('performed_at, kind, venue:venues(name)')` from the first day of the grid onward, ordered ascending.
- Only count sets with `performed_at <= now`, so future-dated sets don't show.

### Pure logic (`src/app/lib/heatmap.ts`, with `heatmap.test.ts`)
- `buildHeatmap(sets, now, timeZone)` returns 53 week columns × 7 rows (Sunday–Saturday, like GitLab), ending with the week that contains today. Days after today are omitted.
- Group by **local date in `timeZone`**, using the browser zone and passing `America/Denver` in tests. A set at 11:30 p.m. Denver time belongs to that day, not to the next UTC day.
- Each day has these fields:
  - `date`
  - `count`: number of sets
  - `level`: `0` none, `1` one set, `2` two sets, `3` three or more; **the scale maxes out at 3**
  - `hasShow`: true if any set that day has kind `show` or `showcase`
  - `labels`: venue names, for the tooltip
- Tests:
  - an empty year
  - levels cap at 3 (5 sets is level 3)
  - show days
  - showcase counts as a show
  - a late-night Denver set lands on the right day
  - the week boundary at year end
  - future sets are excluded

### Rendering (`src/app/components/ActivityHeatmap.tsx`)
**Grid:**
- Hand-rolled SVG, no chart library.
- Cells about 11 px, with a 2 px gap and 2 px rounded corners.
- Month labels across the top, and Mon/Wed/Fri labels on the left, in `--color-muted` at `--type-small`.
- Scrolls horizontally inside its own `overflow-x: auto` wrapper at phone width, starting scrolled to the right so today is visible. The page itself never scrolls sideways.

**Colors:** add these to `tokens.css` in all three blocks (light `:root`, the dark media query, and `[data-theme="dark"]`):

| Token | Light | Dark |
|---|---|---|
| `--heat-0` (no sets) | `var(--color-highlight)` | `var(--color-highlight)` |
| `--heat-1` | `#84b9f3` | `#1757ac` |
| `--heat-2` | `#338ced` | `#338ced` |
| `--heat-3` (3 or more) | `#1757ac` | `#84b9f3` |
| `--heat-show` (gold) | `#b07e00` | `#c4951a` |

- The blue ramp passes the dataviz validator in both modes: one hue, lightness steadily increasing, and the lightest step at ≥2:1 against the surface.
- Gold against blue passes the colorblind checks in both modes, with ≥3:1 contrast. Don't change these values without re-running `scripts/validate_palette.js` from the dataviz skill.
- **A show day is gold, whatever its count.**

**Legend** below the grid: "Less ▢▢▢▢ More" using `heat-0` to `heat-3`, then a gold swatch labelled "Show". Add a one-line total, e.g. "41 sets in the last year · 6 shows".

**Hover and tap:**
- Each cell has a tooltip, e.g. "Fri, Dec 12 · 2 sets · Show · Comedy Works, Squire Lounge" or "No sets".
- Hit targets cover the cell plus its gap.
- Each cell is focusable with an `aria-label` that says the same thing.
- A hidden `<table>` (visually hidden, readable by screen readers) lists each day that had sets.

**Clicking a day with sets** goes to the Feed. Filtering the Feed by that day is optional; skip it if it isn't trivial.

## 2. Open mic vs show on Log a set

- In `SetForm.tsx`, replace the **Kind** `<select>` with a segmented control as the **first field** of the form, labelled "What was it?":
  - Two large buttons, **Open mic** and **Show**, side by side, about 48 px tall, with the selected one filled.
  - A smaller "More" row underneath with **Showcase** and **Other**.
  - Use radio inputs styled as buttons, with a `fieldset`/`legend` so keyboard and screen readers get proper radio-group behaviour.
- When **Show** or **Showcase** is selected, the button uses the gold token (`--heat-show`) and the page title changes to "Log a show". **Open mic** keeps the accent color and the title "Log an open mic".
- A set picked from the listings already fills in its kind. Keep that, and make the control show it clearly.
- **Feed cards and SetDetail:** show a kind badge, a gold "Show" or "Showcase" badge, or a plain "Open mic" badge, so the two are easy to tell apart at a glance.

## Done when
- `npm test` and `npm run build` pass in `comedy/`.
- It's been checked by eye at 400 px and on desktop, in light and dark modes: no horizontal page scroll, today visible, and the gold readable.
- Nothing is committed or deployed.
