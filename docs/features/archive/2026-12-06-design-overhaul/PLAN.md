# design-overhaul — Design language overhaul

## Why
The MVP shipped with placeholder styling. `docs/design/DESIGN.md` is a v0 skeleton
whose token values are all TBD, and the app screens (`HomeScreen`, `SetupScreen`,
`GameScreen`, `HistoryScreen`) have no coherent look and feel. The app is used
one-handed on a phone in portrait, often outdoors — it needs a deliberate
visual language (legibility, thumb-sized targets, fast feedback), not defaults.

## What
Run the `design-iterate` workflow to define and adopt the design language, then
restyle the app to match:

1. **Topic 1 — visual foundation** (`docs/design/explore/visual-foundation/`):
   2–3 genuinely different variant prototypes (palette, type, density, tone)
   expressed through the live game screen, each proposing concrete values for
   every TBD row in DESIGN.md. User reviews via the gallery and picks a
   direction; iterate until explicitly approved.
2. **Adopt**: fill DESIGN.md's tables (no TBDs remain), add a `D-<n>` line to
   `docs/DECISIONS.md`, and move the canonical prototype into this feature's
   `design/` dir with an `<!-- ADOPTED ... -->` header.
3. **Implement**: restyle the app screens to the approved design (separate
   hand-off task; prototype + DESIGN.md are the spec).

## Design reference
- Approved: `design/01d-crayon-box.html` (canonical "Crayon Box", adopted
  2026-12-05 — see DESIGN.md v1 and D-13).
- All app screens must match this prototype's language and conform to
  `docs/design/DESIGN.md`.

## Out of scope
- Dark mode as a user-facing toggle (variant B may propose dark tokens, but
  adopting them is a separate decision).
- Icon system (deferred per D-12).
- New screens or flows — no feature changes, styling only.
- Sync/sharing UI (future features).

## Acceptance criteria
- [x] User has explicitly approved a visual-foundation direction; feedback and
      outcome logged in the topic's `notes.md`. (Crayon Box 01d, 2026-12-05)
- [x] `docs/design/DESIGN.md` contains no TBD values; every token table filled;
      change log updated; one-line `D-<n>` entry in `docs/DECISIONS.md`. (v1, D-13)
- [x] Canonical prototype lives in `docs/features/design-overhaul/design/` with
      an `<!-- ADOPTED ... -->` status header and is linked here.
- [ ] App screens match the approved prototype and conform to DESIGN.md;
      `cd app && npm test` passes; Playwright screenshot review shows no layout
      bugs (overflow, contrast, tap targets < 44px).