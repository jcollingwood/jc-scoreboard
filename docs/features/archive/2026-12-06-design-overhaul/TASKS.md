# Tasks — design-overhaul

Work top-down. A task is DONE only when its verify command passes.

- [x] 1. Topic 1 (visual foundation): build 2–3 variant prototypes + `notes.md`
       in `docs/design/explore/visual-foundation/`, self-check via headless
       screenshots, add gallery entries. (4 variants: 01a–01d)
  Verify: `ls docs/design/explore/visual-foundation/*.html | wc -l` → 2–3, and
  each has a PNG in `shots/` that was inspected for layout bugs.
- [x] 2. User reviews `docs/design/gallery/index.html`; feedback logged in
       `notes.md` **before** any iteration. (whimsy request; cursive-legibility
       request — both logged)
  Verify: `grep -c "^- 2" docs/design/explore/visual-foundation/notes.md` ≥ 1.
- [x] 3. Iterate (refine chosen variant(s)) until the user explicitly approves.
  (01d Crayon Box; approved 2026-12-05: "happy with the crayon box design")
  Verify: `notes.md` contains an explicit approval line (e.g. `APPROVED`).
- [x] 4. Adopt: fill DESIGN.md tables (remove all TBDs) + change log; add a
       `D-<n>` line to `docs/DECISIONS.md`; copy canonical prototype(s) to
       `docs/features/design-overhaul/design/` with an `<!-- ADOPTED ... -->`
       header; link them in PLAN.md's Design reference. (DESIGN.md v1, D-13)
  Verify: `grep -c TBD docs/design/DESIGN.md` → 0.
- [x] 5. Implement: restyle app screens to the approved design (spec = prototype
       + DESIGN.md; loop back to task 3 if implementation reveals a design flaw).
  (2026-12-06: coder restyled index.css + GameScreen/GameHeader; reviewer
  verified token-exact conformance, behavior preserved, SHIP. Open minor:
  44px quiet-target vs 48px principle tension → user decision on DESIGN.md
  wording vs code bump.)
  Verify: `cd app && npm test` passes, and Playwright screenshots of every
  screen match the approved prototype with no layout bugs.

## Session log

<!-- Subagent tool `feature: "docs/features/design-overhaul"` appends result blocks here. -->

### coder — 2026-12-06T06:59:16.966Z

Done. The Crayon Box restyle is complete — nothing committed, and the only files I touched are under `app/src/` (the `docs/` modifications in git status were pre-existing in the working tree, not mine).

## Changes

**`app/src/index.css`** (full rewrite) — all DESIGN.md v1 tokens as CSS variables (colors, wobbly slash-syntax radii, `--shadow-1` sticker offset, spacing scale, 48px tap target, motion); notebook-lines background on `body`; sticker cards with ink outlines + alternating ±0.5/0.6° rotation; wobbly-blob avatar (−4° tilt); 42px/800 tabular-nums crayon-colored totals; accent-filled chips, ghost danger −, dashed quiet Undo/Edit; ink-outlined tilted History link; restyled inputs, list items, clamp cue, install hint. `color-scheme: light` (design is light-only). No libraries, no external assets.

**`app/src/screens/GameScreen.tsx`** — added per-player crayon class via `index % 4` cycling (`CRAYON_CLASSES`), avatar span with initial (`aria-hidden`), leader star SVG (exact prototype path, `role="img" aria-label="Leading"`) + "Leader!" tag on the top-scoring player (ties mark all; suppressed at 0–0), history button class `back` → `history-link`. All `data-testid`/`aria-label`/roles preserved; zero logic changes.

**`app/src/screens/GameHeader.tsx`** — h1 wrapped with squiggle-underline SVG (sanctioned iconography, per prototype).

## Verification

- **`cd app && npm run check` exits 0**: typecheck ✓, eslint ✓, 22 vitest ✓, 26 Playwright e2e ✓ — no test modifications.
- **Screenshots (390×844)** in `app/design-shots/`: `home.png`, `setup.png`, `game.png`, `history.png` — the install hint appears atop every screen (captured, box 358×64).
- **Automated audit per screen**: no horizontal overflow; zero interactive targets < 44px.
- **Game-screen fidelity audit** (computed styles vs prototype): notebook gradient bg ✓, wobbly `--radius-lg` corners ✓, sticker shadow ✓, −0.6°/+0.5° card rotations ✓, blob avatar radii + red crayon + −4° tilt ✓, total `800 42px tabular-nums` in crayon color ✓, chips `#1864ab` on white (≈6:1, AA) ✓, dashed muted corrections ✓, star/tag only on the leader ✓, squiggle present ✓.

One note: Chromium serializes the 2.5px borders as 2px in computed styles (device-pixel snapping) — declared values match the spec exactly and render identically to the prototype in the same browser.

### reviewer — 2026-12-06T07:05:44.768Z

Review complete. Here's the report.

# Code Review — Crayon Box restyle (`app/src`)

## Verification performed

- **`cd app && npm run check` → exit 0** ✓ (typecheck, eslint, 22 vitest, 26 Playwright e2e — including `scoring.spec.ts:44 no horizontal scrolling at 390×844` — all passed, run by me, not taken on report)
- **Scope**: `git status` shows only `app/src/index.css`, `app/src/screens/GameScreen.tsx`, `app/src/screens/GameHeader.tsx` modified under `app/`; the `docs/` modifications and untracked `design/`/`design-shots/` are consistent with the pre-existing designer step. `git log -1` is still `07e48e8 design iterations` — no commits made ✓
- **Behavior**: GameScreen diff is render-only — guards (`isMutating`, mutationPending), data flow, `refresh`/`append`/clamps untouched; all `data-testid`s (`player-row-*`, `total-*`, `sub-*`, `chip-*`, `undo-*`, `edit-*`, `save-edit-*`, `history-button`) and `aria-label`s preserved; only class changes (`back` → `history-link`, additive `player-card c-*`) ✓
- **D-8**: no `url()`, `@import`, `@font-face`, or external references in `index.css`; squiggle + star are inline SVGs matching the sanctioned iconography (exact prototype paths, `#ffd43b`, 4px / 1.6 ink stroke) ✓
- **Token conformance**: all colors, wobbly radius pairs, `--shadow-1`, spacing, weights, and sizes match DESIGN.md v1 exactly. Notebook-rules gradient matches the spec string. Tabular numerals on totals and history deltas ✓. Totals are `800 42px` ✓. Card rotations −0.6°/+0.5°, avatar −4° blob, leader tag `#6f5900`/`#fff3bf`/`#e6b800` ✓
- **Contrast** (computed): chips white-on-`#1864ab` ≈ 6.1:1; history-link ≈ 6.1:1; leader-tag ≈ 6.1:1; muted ≈ 5.8:1; crayon name/total on white: red 4.51, blue 5.0, green 5.3, purple 5.8 — all ≥ 4.5:1 as DESIGN.md requires ✓
- **Focus visibility**: `button:focus-visible / input / a` get a 3px accent outline with 2px offset — present and visible against white cards for all new styles ✓
- **Reduced motion**: the only new animation is the button press transition, disabled under `prefers-reduced-motion: reduce` ✓
- **Crayon stability**: index-cycling looked suspicious vs. DESIGN.md's "stable for the game's lifetime", but `SetupScreen.tsx:38-40` bounces started games (roster frozen for the game's lifetime) and rows are name-sorted (`db/games.ts:73`), so colors are stable in practice ✓

## Findings

**Blocker:** none. **Major:** none.

**Minor**
1. **44px targets vs. the "every interactive target ≥ 48px" principle** — `index.css:222` (`button.back` 44px), `:239` (`.history-link` 44px), `:411` (`.corrections > button` 44px), `:505` (install-hint button 44px). These match the canonical prototype exactly (which itself uses 44px for `.fix`/`.history-link`), so this is a DESIGN.md principle-vs-prototype tension, not a coder error — but DESIGN.md is the "single source of truth" and currently contradicts the approved prototype. Worth a DESIGN.md clarification or a 48px bump in a follow-up; not worth blocking this change.

**Nit**
2. `app/src/screens/GameScreen.tsx:171` — `maxTotal` is recomputed inside every `rows.map` iteration (O(n²)); hoist it above the map. Cosmetic.
3. `app/src/screens/GameScreen.tsx:23-24` — comment says crayon color is "stable for the game's lifetime (DESIGN.md v1)"; the stability actually comes from the roster being frozen post-start, not from the index cycling itself. Slightly overstated; a stable hash of `player.id` would be robust by construction.
4. Fidelity: prototype shows "History ★"; implemented button is "History" (`GameScreen.tsx:160`). Trivial, arguably better (star is reserved for the leader).
5. `index.css:7` — `color-scheme` changed from `light dark` (HEAD) to `light`. Correct for a light-only design language, but it is a (deliberate?) behavior change for dark-mode-OS users; flagging so it's a conscious choice at commit time.
6. White avatar initials on `--crayon-red` are 4.51:1 — passes AA exactly at the line, but the avatar is `aria-hidden` decoration anyway.
7. `app/design-shots/` (untracked, outside `app/src`) — verification artifacts, harmless; just don't include them in the source commit or add to `.gitignore`.

## Verdict: **SHIP**

The implementation is token-exact against DESIGN.md v1, faithful to the `01d-crayon-box.html` prototype (differences are improvements or doc-level ambiguities), behavior-preserving, fully accessible, and the full check suite passes on my run. The one minor (44px quiet/correction targets) is a pre-existing tension between DESIGN.md's principle and the approved prototype — route it to the user as a DESIGN.md clarification rather than a code fix.

### coder — 2026-12-06T14:26:02.798Z

Done. D-14 refinements applied, styling-only, all within `app/src/`.

## Changes

**1. Squiggle removal**
- `app/src/screens/GameHeader.tsx` — deleted the squiggle `<svg>`; leader star untouched.
- `app/src/index.css` — deleted the `.squiggle` rule and the "(title + squiggle underline)" comment. `.title-wrap` had no squiggle-only spacing (the `-4px` offset lived on `.squiggle` itself), so it stays for the centered rotated `<h1>`, matching the revised prototype.

**2. Sticker-shadow clear space (gaps changed)**

| Selector | Old → New | Covers |
|---|---|---|
| `.corrections` margin-top | `--space-1` (4px) → `--space-3` (12px) | corrections row below score-chip row (Game) |
| `.list` gap | `--space-2` (8px) → `--space-3` (12px) | `.list-item` saved-game buttons (Home), player-row buttons (Setup), player cards (Game), history event cards (History) |
| `.card` margin-bottom | `--space-2` (8px) → `--space-3` (12px) | stacked cards on Home (Create → Resume) |
| `.list > .card` margin-bottom | *(new)* 0 | prevents double spacing inside lists (the 12px gap already applies); `.history-item`'s existing zero rule kept |

**Audited, no change needed:** `.history-link` (already 12px below), `button.block` (24px above), install-hint (dashed ghost, no shadow; sits atop the viewport with 12px screen padding below), edit-input row under `.corrections` (correction buttons are `box-shadow: none`), `.back` button (no shadow).

## Verification
- `cd app && npm run check` → **exit 0** (typecheck, eslint, 22 vitest, 26 Playwright e2e), no test modifications.
- Screenshots refreshed at 390×844 in `app/design-shots/` (`home/setup/game/history.png`, Dec 6 06:22) via a throwaway Playwright script (deleted; nothing added to the repo).
- `document.querySelector('.squiggle')` → `null` on the game view; computed styles confirm all layout gaps now 12px (rotated-card bounding-rect measurements read ~2px under due to the sanctioned ±0.6° tilt — layout gap is exactly `--space-3`).

Note: `git status` also shows pre-existing uncommitted design-overhaul changes (`GameScreen.tsx`, most of `index.css`, `docs/`) from the prior feature session — I left those untouched. No commit made, as instructed.

