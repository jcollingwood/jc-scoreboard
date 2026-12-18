# Template picker — design exploration

**Topic:** how the game-template library surfaces in the New Game flow and
on the management screen, per `docs/design/DESIGN.md` v1.6 "Crayon Box" and
`docs/features/game-templates/PLAN.md` §4–6.

**Decided context (PLAN decides behavior; DESIGN.md decides looks):** the
template picker REPLACES the Classic/Custom game-type card; built-in presets
are the one-tap formats; Custom survives as a pinned dashed picker choice;
library size ≤ 6 templates → inline 2-column grid, ≥ 7 → a collapsed
"Choose template…" row opening a bottom sheet with name-filter search;
edit/delete live ONLY on `#/templates` (never inside the New Game flow);
built-ins are protected (Duplicate only); delete uses the app's two-step
confirmation. Selection is never color-alone (ink ring + ✓ badge, swatch/
segmented precedent). Target: phone portrait 390×844.

## Variants

| File | Question it answers | Direction |
|---|---|---|
| `01-inline-grid.html` | **≤6 case:** can an inline 2-column grid of template cards stay one-tap and scannable? | A (rev. 2026-12-18) — grid inside the Scoring card: **name-only** tiles (no chips/leader on tiles); "Custom" is just another tile, last in the grid; Classic preselected on mount. Below the grid: a **bottom viewing section** for the SELECTED template — preset: name heading + read-only mini chips + leader line; Custom: editable quick-pick chips + custom-value add-row + Highest/Lowest/Off segmented control + one contextual "Save as template…" ghost. (Removed per feedback: "Customize" ghost, dashed Custom card, "Manage templates" link.) |
| `02-sheet-picker.html` | **≥7 case:** when the grid no longer fits, does a collapsed row + searchable sheet beat scrolling a long grid? | B (rev. 2026-12-18, realigned to 01) — collapsed "Choose template…" row (**name + caret only**) opens a D-18 sheet: search input (label above, ≥12px gap), presets first with a quiet "Preset" tag (identity, allowed in rows), then user templates alphabetical, then Custom last; rows ≥56px **name-only**, selected row = ring + ✓; "Manage templates" stays as the sheet's bottom row. Below the collapsed row: the SAME bottom viewing section as 01. |
| `03-manage.html` | **Management:** how do protected presets differ from editable user templates without cluttering rows? | C — `#/templates` rows: name + mini-chip summary + leader line; presets tagged "Preset" with **Duplicate only**; user templates with Edit / Duplicate / Delete; two-step delete confirmation as a centered sticker card over the scrim (message + danger-filled confirm + ghost Cancel); "New template" dashed add card at the END of the list (D-21). |
| `04-editor-sheet.html` | **Editor:** one sheet for both "Save as template…" and Edit — how do negative picks and the leader rule read inside a sheet? | D — bottom sheet: name input (label above, ≥12px gap) + quick-pick chips (selected negatives fill `--color-danger` per D-16/D-21; unselected = dashed muted ghost) + flat Highest/Lowest/Off segmented control + hint line + Save/Cancel. Shown in the Edit case ("My picks"); the Save-as case is the same sheet with an empty name. |

## Review hooks

| File | Hook | State |
|---|---|---|
| 02 | *(default)* | Sheet open over the collapsed New Game screen (Classic selected) |
| 02 | `#closed` | Collapsed "Choose template…" row only |
| 03 | *(default)* | Full list: 5 presets + 2 user templates + dashed add card |
| 03 | `#confirm` | Delete-confirm step for "Dog walk points" |
| 04 | *(default)* | Editor sheet open over a dimmed management screen |

## Mock data

Presets (PLAN §6 catalog order): Classic `[1,5,10]` high · Cornhole `[1,3]`
high · Basketball `[1,2,3]` high · Golf `[1,2,3]` **low** · Penalty
`[-1,-5,-10]` high. User templates (alphabetical): "Dog walk points"
`[1,2,5]` high · "My picks" `[-1,1,5]` high. Library = 7 → 02 shows the ≥7
sheet case; 01 shows the ≤6 case (5 presets + "My picks" — "Dog walk
points" is the 7th member that triggers the collapse). Context players:
Alice (red), Bob (blue), Cara (green); game "Game Night".

## Proposed new tokens / components

Values/patterns not yet in DESIGN.md — proposals for adoption review (per
explore/README, these get added to DESIGN.md only on approval):

1. **Selectable template card/row + selection language** (01/02): 2.5px ink
   ring via `outline` at `outline-offset: 2.5px` (the color-swatch precedent)
   PLUS a 24px **✓ blob badge** (accent fill, white ✓, 2px ink border,
   wobble-circle radius `47% 53% 45% 55% / 52% 46% 54% 48%`) pinned top-right
   (`top: -10px; right: -8px`, inside the 12px grid gaps). Shape + glyph,
   never color alone. Grid cards stay **flat** (no ±0.5–0.6° tilt — they read
   as controls inside the Scoring card, not display stickers).
2. **Negative mini-chip variant** (01/02/03): D-21 read-only mini chips only
   define positive = accent fill; Penalty `[-1,-5,-10]` and "My picks"
   `[-1,1,5]` need the negative variant = `--color-danger` fill + white text,
   same 2px ink border / `--radius-sm` / 40×32 / tabular numerals.
3. **"Preset" tag** (02/03): flat quiet tag — transparent fill, 2px
   `--color-text-muted` border, muted `--text-xs` bold text, `--radius-sm`,
   no shadow, min-height 20px.
4. **"Choose template…" collapsed row** (02): full-width sticker row
   (min-height 56px, 2.5px ink border, `--radius-md`, `--shadow-1`) — rev.
   2026-12-18: name + caret `▾` only (muted, `margin-left: auto`); the
   selection's config lives in the bottom viewing section below it, not in
   the row. The ≥7 entry point; the sheet is its only expansion.
5. **Picker sheet rows** (02): rev. 2026-12-18 — **single-line** rows
   (name + optional quiet "Preset" tag), min-height 56px, `--radius-md`,
   `--shadow-1`, 12px row gaps (sticker-shadow rule); selected = ring + ✓
   (same language as 01 cards); "No templates match." muted hint when
   search empties the list (not in the screenshots — the mock list is
   populated).
6. **Delete-confirm overlay** (03): centered sticker card (312px,
   `--radius-lg`, `--shadow-1`, −0.5° tilt) over `--scrim` — message
   ("Delete "X"? Games already started keep their scoring.") + danger-filled
   **Delete** (`--color-danger` fill, white text, 2.5px ink border,
   `--shadow-1`) + dashed ghost **Cancel** — the app's Home delete-game /
   End-game two-step pattern, verbatim in structure.

04 proposes nothing: it reuses quick-pick chips (D-16/D-21), the segmented
control (D-21), label→input gaps (D-21) and sheet mechanics (D-18) as built.

## DESIGN.md-vs-plan conflicts (resolved)

- **Grid row height:** PLAN §4 sketches "~72px rows"; fitting name + 3
  mini chips + a leader line legibly needs more → cards use `min-height:
  84px` (content grows to ~96px with 3 chips). DESIGN.md legibility wins;
  the 72px figure is treated as a sketch, not a spec.
- **Leader line pictographs:** PLAN §5 puts a "leader line" on management
  rows; DESIGN.md iconography sanctions ONLY the leader-star pictograph →
  rows use the star glyph + "High"/"Low" text; no new glyphs invented.
- **Selection state:** DESIGN.md defines selected states for swatches and
  segments but not for cards/rows → proposal 1 extends the swatch precedent
  (ring + ✓). Not a conflict; a gap filled.
- **Custom placement:** PLAN pins Custom as a picker choice with the D-21
  dashed treatment; D-21 places dashed add cards at the END of a list. Here
  Custom sits after the grid + summary as the picker's terminal option — the
  same dashed language, list-end position. Noted; no DESIGN.md change needed.

## Self-check

All states rendered headlessly (`npx playwright screenshot --viewport-size=
390,844`, shots in `shots/`, incl. both hooks) and verified via a
programmatic layout/behavior harness — **51/51 assertions passed**: no
horizontal overflow at 390px; all visible tap targets ≥ 48×44; ≥12px layout
clear space below every shadowed element (measured transform-free — the
±0.5° sticker tilts inflate rotated bounding boxes); mini chips ≥ 40×32 and
single-row; sheet-over-scrim z-order (21 > 20) and sheet inside the frame;
hook states (#closed / #confirm); selection ring + ✓ present on exactly one
card/row; danger fills exact (`rgb(224,49,49)` / accent `rgb(24,100,171)`);
search filter + Cancel-dismiss smoke tests.

Round-1 fixes made during the pass:
- **01 chip wrapping (real bug):** 3 mini chips (136px at D-21's 40px
  minimum) overflowed the ~125px grid-card content and wrapped 2+1 → card
  padding tightened to `--space-2` and in-card chip gaps to `--space-1`
  (128px in ~133px — single row, 5.5px slack). Chips themselves keep the
  D-21 40×32 minimum.
- **Selection ring:** Chrome snaps fractional `outline` widths to integers
  (2.5px rendered/computed as 2px) → the ring is drawn as box-shadow
  spread layers (`0 0 0 2.5px` surface gap + `0 0 0 5px` ink) for an exact
  2.5px ring at 2.5px offset. Worth knowing if DESIGN.md's swatch
  "2.5px ink outline ring" is implemented with `outline`.

NOTE: the PNGs were NOT eyeballed in this session (image viewing
unavailable to the model, same as the rounds self-check) — the harness
above is the verification; please glance at `shots/` before reviewing.

## Iteration log

- 2026-12-17 — initial DIVERGE pass: 4 prototypes + hooks per game-templates
  PLAN §4–6. Self-check: 51/51 harness assertions; fixed 01 chip wrapping
  and the selection-ring rendering (see Self-check). No user feedback yet.
- 2026-12-18 — user feedback round 2: 01's flow approved BUT (a) template
  name must separate from what it configures — tiles are NAME ONLY (no mini
  chips, no leader line); config appears in a bottom viewing section for the
  SELECTED template only (scales as templates grow); (b) "Custom" becomes its
  own selectable tile in the grid (same treatment as others); REMOVE the
  "Customize" ghost, the "Custom — set picks by hand" dashed card and the
  "Manage templates" link from the picker section; 02 rejected as-is (no
  specifics) → realigned to the new 01 language; 03/04 approved, untouched.
  → 01: name-only tiles + Custom tile (last); bottom viewing section
  (preset: name heading + read-only chips + leader; Custom: editable
  quick-pick chips + custom-value add-row + Highest/Lowest/Off segmented
  control + ONE contextual "Save as template…" ghost inside the Custom state
  only). 02: single-line name-only sheet rows (presets keep the quiet
  "Preset" tag — identity, not config; users alphabetical; Custom last),
  chooserow name + caret only, SAME bottom viewing section below it;
  Customize/dashed-Custom removed from the New Game screen too (sheet keeps
  its "Manage templates" bottom row per PLAN §4). Decisions made: Save-as
  lives inside the Custom viewing state (contextual, not persistent chrome);
  Custom tile sits last, after the library templates; preset tags remain on
  sheet rows; Custom added as the sheet's final row in 02 so the ≥7 case
  keeps Custom reachable (same placement rule as 01). Supersedes the
  "Custom survives as a pinned dashed picker choice" line above.
- 2026-12-18 — user initially misread 02; on re-reading, now prefers 02
  exactly as revised OVER 01 → preference switched: the 02 sheet picker
  becomes the CANONICAL template-selection flow for ALL library sizes; the
  ≤6/≥7 threshold is RETIRED (single pattern). 01 becomes a frozen
  reference (rounds-topic precedent: "04 is a frozen reference"). The
  02/03/04 HTML files are NOT changed — 02 is approved as-is.
- 2026-12-18 — management entry point: user chose option A — the Home
  screen gains a "Game templates" entry (rather than a management-only
  route or a picker-footer link) → new prototype `05-home-entry.html`
  mocks the 390×844 Home screen with the entry integrated.
- 2026-12-18 — orchestrator correction: 05 initially mirrored the CURRENT
  Home screen (Quick picks card included), but game-templates REMOVES that
  card (user-approved open question #2) → 05 re-mocked as the POST-CHANGE
  Home: entry is now the 2nd card (New Game → Game templates → Resume);
  harness assertion updated to prove the Quick picks card is absent;
  73/73 assertions pass.
