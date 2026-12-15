# Tasks — card-fill

Work top-down. A task is DONE only when its verify command passes.

- [x] 1. Implement filling rows + corner star badge: `app/src/index.css`
       (replace the 2-column grid + head-row layout with the D-19 card
       internals; add `--star` to `:root`) and `app/src/screens/GameScreen.tsx`
       (card markup: avatar + star badge, name, right-aligned score; drop the
       card-level "Leader!" tag — the sheet header keeps it)
  Verify: `cd app && npm run build`
- [x] 2. e2e: update `scoring.spec.ts` geometry assertions for the new grid;
       add row-fill + badge-presence checks; full suite green
  Verify: `cd app && npm run check`
- [ ] 3. Visual comparison vs the canonical prototype (portrait + landscape,
       2 / 4 / 8 players) — human check
  Verify: manual — run `cd app && npm run dev`, open
       `docs/features/card-fill/design/01-corner-sticker.html` side by side at
       390×844 and 844×390, confirm they match

## Session log

<!-- Subagent tool `feature: "docs/features/<slug>"` appends result blocks here. -->

### coder — 2026-12-15T14:33:22.446Z

Done. `npm run check` exits 0 and `npm run build` succeeds; TASKS.md tasks 1–2 checked, task 3 (human visual check) left unchecked.

## Files changed

| File | Summary |
|---|---|
| `app/src/index.css` | Added `--star: #ffd43b` to `:root`; avatar → 44px (prototype values); new `.avatar-wrap` + `.star-badge` (20px, rotate 12°, drop shadow) + `.star path/.star-badge path { fill: var(--star) }`; `.player-grid` → full-width filling rows `grid-auto-rows: minmax(96px, 250px)`, `align-content: start`, `flex: 1; min-height: 0; overflow-y: auto`; new `.scoring-screen` (100dvh flex column, zeroed bottom padding); `.player-card` → horizontal row layout (min-height 96px, padding 12/16); removed `.pcard-head`; `.pcard-name` → `--text-xl` ellipsis (no crayon, per prototype); `.player-total` kept right-aligned `--text-3xl` (dropped letter-spacing for prototype fidelity); landscape → 2×2 grid, same cap, score `--text-2xl`; sheet/scrim/header CSS untouched |
| `app/src/screens/GameScreen.tsx` | Card internals rebuilt: `avatar-wrap` (avatar + `StarBadge` for the leader) · name · right-aligned score; dropped `LeaderMark` from cards — sheet header keeps it; added `data-testid="star-badge"`; `main` gains `scoring-screen` class; SVG fills moved from hardcoded attrs to the `--star` token via CSS (only `#ffd43b` left is the token definition) |
| `app/e2e/scoring.spec.ts` | Added 3 tests: grid fills viewport with 4 players (grid box + lowest card bottom near viewport edge, install hint dismissed first), exactly one star badge on the leader's card (and none at 0–0, none on the non-leader), no "Leader!" text on cards while the sheet header keeps it (leader yes / non-leader no) |
| `docs/features/card-fill/TASKS.md` | Checked off tasks 1–2 |

`app/e2e/helpers.ts` — **unchanged** (no selector changes).

## Existing e2e assertions adapted

**None needed.** I grepped `app/e2e/` for every class/testid touched (`.pcard-name`, `.pcard-head`, `.player-total`, `.player-grid`, `.player-card`, `.avatar`, `.star`, `.leader-tag`, "Leader!") — zero usages; specs only use preserved `data-testid`s (`player-row-*`, `total-*`). All 43 existing tests pass unmodified, including the landscape sheet-vs-`game-header` dock assertion and the 390×844 no-horizontal-scroll test (names now get ~240px at `--text-xl`).

One failure during development was in my **new** fill test: I initially measured `player-row-Dana` as "last card", but rosters render alphabetically (not insertion order), so Dana was card 2 of 4. Fixed by scanning all cards for the lowest bottom edge — order-independent.

## Final counts

- **vitest:** 60 unit tests passed (8 files)
- **e2e:** 46 passed (43 existing + 3 new), 11.3s
- `npm run check` → exit 0; `npm run build` → success
- No temp files left in `app/` (probes deleted in the same command); nothing committed

