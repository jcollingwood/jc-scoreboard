# game-config — refining the New Game (game configuration) page

**Question (user feedback):** the New Game page works but wants refinements —
(a) choose a player's **crayon color** when naming them, (b) a **leader-rule
toggle** (highest / lowest / no indicator — today the leader is hard-coded to
highest), (c) more breathing room between a card **label and its input**,
(d) a better **add-player flow**, and (e) anything obviously missing. A FUTURE
step adds **game-template selection** that drives quick picks (and possibly the
options above) — variant 03 previews that direction.

**Canvas:** all three variants render the full New Game page and **fill the
viewport** (notebook-line background per DESIGN.md); the gallery/screenshot
supplies the 390×844 frame. The page is a form, so it **scrolls** when content
exceeds 844px (the real New Game screen scrolls the same way; ~1020px with the
4-player mock roster). Each state's key subject (composer / sheet / scoring
card) sits in the top 844px.

**Mock data:** game name "Game Night"; players **Alice** (crayon-red, 51),
**Bob** (crayon-blue, 37), **Cara** (crayon-green, 42), **Dev** (crayon-purple,
18). Rows show the D-19 avatar (44px wobbly blob, initial, crayon color, −4°
tilt) + name + a quiet score + muted Rename/Remove (≥48px tap). *Scores are
shown so the leader rule has something to key off — the shipped page has no
scores until the game starts.*

**Fidelity:** interactive (level 2) — vanilla JS for the composer, the sheet,
the leader toggle, and the template chips. Quick-pick chips/add-row are static
context except where a variant makes them live.

## Variants

**01–03 are frozen exploration references; 04 is the current candidate.**

### 01 — inline composer (`01-inline-composer.html`) — *one-page flow*
The add-player card is a dashed-border **"+"** that **expands in place** into a
composer (crayon swatches + name input + Add / Done) — no modal, no scroll jump.
Added players append to the list; Done collapses. **Question:** is an in-place
expansion enough, or does adding players need more focus (a sheet)?
Hook: `#compose` renders it expanded.

### 02 — sheet composer (`02-sheet-composer.html`) — *modal sheet flow*
The players section leads with a dashed **"+"** button card; tapping raises a
**bottom sheet** (sticker card over `--scrim`, the adjustment-sheet mechanics
from card-fill / D-18) with the swatch picker + name input + Add / Cancel.
Scrim tap or Cancel closes (reverse motion). **Question:** does a dedicated
sheet make color-picking feel more deliberate than 01's inline expansion?
Hook: `#open` renders the sheet open.

### 03 — template-ready (`03-template-ready.html`) — *template-driven IA*
An **information-architecture sketch previewing D-4's template layer** (not a
built feature). A **Game type** card (Classic / Penalty / Custom) sits above a
**Scoring** card that shows what the chosen template configures: Classic →
"+1 +5 +10 · Leader: highest", Penalty → "+1 −5 · Leader: highest" (read-only
summary with mini-chips), **Custom → reveals the manual controls inline** (the
quick-picks chips + the Leader segmented control). Players use the 01-style
inline composer. **Question:** should templates subsume quick picks + the leader
rule, leaving "Custom" as the escape hatch? Hooks: `#penalty`, `#custom`.

### 04 — consolidated (`04-consolidated.html`) — *refined candidate*
The **current candidate** (01–03 stay frozen as references). Fuses the two
things the 2026-12-15 feedback liked: **02's sheet add-player flow** — with the
"+" trigger moved to the **END of the player roster** (last element before
Start game, ≥12px clear space above it) — and **03's template card with
Classic + Custom only** (Penalty dropped). All config on ONE page: Name →
Game type (segmented Classic/Custom pills) → Scoring → Players roster → "+"
card → Start game. The Scoring card has two states: **Classic** (default) =
read-only summary copied from 03 (mini-chips +1 +5 +10 · "Leader: highest
score" + star glyph); **Custom** = manual controls (toggleable quick-pick
chips + a custom-value **add-row** ("e.g. -5 or 20"; validated per the app's
`parsePickValue` contract, negative chips danger-filled) + Highest/Lowest/Off
segmented control + hint). Under Classic the star
sits on Alice regardless of the (unseen) leader control; in Custom the leader
rule drives the star as usual. Sheet mechanics are 02's unchanged (swatch
defaults to first unused color, reverse-motion close, added players append
above the "+" with score 0). **Question:** does this consolidated page read as
the finished New Game config, or does the template card still feel like
scaffolding? Hooks: `#custom`, `#open`.

## Shared baseline (01–03; 04 deviates — see its entry)

- Back "← Games" → h1 "New game" → **Name card** (label ABOVE input, gap
  increased — see proposals) → **Quick picks** (chips +1 +5 +10 selected +
  add-row "e.g. -5 or 20") → **Leader** card (01/02) → add-player flow →
  "Players" + roster → primary "Start game".
- **Leader card:** 3-way segmented control **Highest / Lowest / Off** (wobbly
  pills ≥48px; selected = accent fill + white text, unselected = ghost with ink
  border) + a one-line muted hint. Toggling **moves the D-19 star badge** in the
  roster (highest→Alice, lowest→Dev, off→none). Star = the sanctioned
  hand-drawn leader star inline SVG (`--star` fill, 1.6 stroke `--color-text`).
- **Color swatch picker** (add-player flow): the 4 crayons as ≥48px round/blob
  swatches; **selected = 2.5px ink ring AND a white check glyph** (selection
  never rides on color alone, per DESIGN.md); default = **first unused color**.
- All interactive targets ≥48px; ≥12px gap below shadowed elements; alternating
  ±0.5° card rotations where cards stack.

## Proposed values (ADOPTED — now in DESIGN.md v1.4 / D-21)

_Kept as the historical proposal record; all five rows landed in DESIGN.md
v1.4 component conventions on 2026-12-16._

| Proposal | Value | Current state | Used by |
|---|---|---|---|
| **label→input gap** | **12px** (`--space-3`) | `app/src/index.css` has **no** rule for the bare `<label>` in the Name card — it renders inline flush against the input (**~0px**). The only label spacing in the app is `.pick-label { margin-bottom: var(--space-2) }` = **8px** (PickSelector). | 01/02/03 Name card |
| **dashed "+" card** | 2.5px dashed `--color-text-muted`, no fill/shadow, ≥56px, muted label + plus glyph | new | 01/02/03 add-player |
| **segmented control** | row of wobbly pills (`--radius-md`), each ≥48px, `flex:1`, gap 8px; selected = accent fill + white text, unselected = surface + 2.5px ink border; **flat (no sticker shadow)**; muted hint line below | new | Leader (01/02/03-Custom) |
| **swatch size / selected** | 48px blob (avatar radius), 2.5px ink border, small offset shadow; selected = **2.5px ink outline ring** (`outline-offset:2.5px`) **+ white ✓** | new | color picker |
| **template chip / mini-chip** | template chips = same segmented-pill style; read-only summary mini-chips 32px (`pos`=accent, `neg`=danger) | new | 03 only |

## Review hooks

| Hook | State |
|---|---|
| `01…#compose` | composer expanded on load |
| `02…#open` | bottom sheet open on load |
| `03…#penalty` / `#custom` | template preselected |
| `04…#custom` / `#open` | Custom template preselected / bottom sheet open on load |

## Verification

`check-layout.mjs` (resolves playwright from `app/node_modules`; run
`node docs/design/explore/game-config/check-layout.mjs`): **99/99 PASS** across
all 10 states (01–03 as before + 04 base/`#custom`/`#open`) — no horizontal
overflow, every interactive target ≥48px, no clipped text, WCAG contrast
passes on meaningful text, star fill == `--star`, and the behaviors (composer
expand/collapse/add, sheet open/close/add, leader toggle moving the star,
template chips switching the summary, hash states, plus 04's "+"-card-after-
roster DOM order + ≥12px gap, template switch, chip toggles, sheet add, and
04's custom-value add-row: ≥48px targets, invalid/"0" → cue + no chip,
"-5" → selected danger chip, duplicate → silent no-op, "20" → accent chip,
added chip toggles).
A pixel-coverage pass confirmed the expected colors render in each PNG
(incl. 04: template-pill fills + the scrim blend sampled in the shots).
**Visual/aesthetic self-review not possible this session (model has no image
viewing)** — layout/behavior are machine-verified; aesthetics are reviewed via
the gallery renders.

## Beyond the ask — candidate improvements (react to these)

1. **Default-suggest the first unused crayon** when the composer/sheet opens
   (already implemented) — speeds up solo add; but with all 4 crayons taken it
   falls back to red (see #2).
2. **Color repeats beyond 4 players** — only 4 crayons exist. Options: allow
   repeats, add more crayons, or assign by index-cycling. Needs a decision.
3. **Colors visible in the roster before the game starts** — currently shown
   (avatar + colored name on add); confirm this is desirable vs. deferring color
   until the first score.
4. **Leader-rule hint line** ("Star badge marks the top scorer.") — included;
   keep, shorten, or drop?
5. **Templates subsuming quick picks + leader rule** (03) — if adopted, the
   standalone Quick picks / Leader cards disappear into the template layer and
   "Custom" becomes the manual escape hatch. This is the big IA question.

## Design decisions made beyond the brief

- **Scores shown in the roster** (mock) so the leader rule is demonstrable; the
  shipped page won't have pre-game scores.
- **Segmented control is flat (no sticker shadow)** to avoid the ≥12px
  clear-space rule under it and to read as a compact control, not a stack of
  buttons. Selected quick-pick chips DO keep the sticker shadow (matches app
  `.pick-toggle.primary`).
- **Add-player card: 01 keeps it dashed in both states** (collapsed "+", and
  the expanded composer sits in the same dashed card) to preserve the "same
  card" feel; 02's is a dashed button that opens a separate solid sheet.
- **Added players get score 0** in the mock (a fresh player has no score yet).
- **04's Custom state omits the custom-value add-row** ("e.g. -5 or 20") — the
  brief enumerates chips + Leader control + hint; the quick-pick chips are
  **live-toggleable** (visual state only). The "+" card keeps **16px** clear
  space above it (spec: ≥12px), and an empty roster shows just the "+" card
  (no placeholder line).

## Iteration log

- 2026-12-15 — initial exploration built: 3 variants + notes + gallery +
  headless shots + `check-layout.mjs`. Awaiting user feedback on the variant
  choice and the "Beyond the ask" list. Nothing adopted yet.
- 2026-12-15 — feedback: **02's modal sheet is the preferred add-player flow,
  but the "+" trigger moves to the END of the player list** (not leading the
  section). Config stays on one page with the rest of the setup. **03's
  template concept is also wanted — with only Classic + Custom** (Penalty
  dropped for now). → Refined candidate `04-consolidated.html` being built:
  02's sheet flow (+ at list end) + 03's Game type card (Classic/Custom);
  01–03 stay frozen as exploration references. Nothing adopted yet.
- 2026-12-15 — **04-consolidated.html built** (the refined candidate): 02's
  sheet flow with "+" moved to the END of the roster + 03's template card
  (Classic/Custom only, Penalty dropped); Scoring card fuses 03's read-only
  summary (Classic) with 02's leader control (inside Custom); quick-pick chips
  made toggleable; empty roster shows just the "+" card. check-layout.mjs
  extended to **92/92 PASS**; shots 04-base/04-custom/04-open captured +
  pixel-sampled; gallery updated. 01–03 HTML untouched. Nothing adopted yet.
- 2026-12-15 — feedback: 04 "looks good"; one fix requested — **restore the
  custom-value add-row** ("e.g. -5 or 20") in Custom mode, so Custom can add
  chip values like −5 or 20, not just toggle +1/+5/+10. (Accepted as-is:
  the leader toggle stays Custom-only.) → Added the add-row to 04's Custom
  state: validated per the app's `parsePickValue` contract (optional +/-,
  digits only, non-zero, |v| ≤ 999), inline danger cue on invalid input,
  negative chips render danger-filled (per the scoring contract in
  game-setup-and-settings PLAN §2). check-layout.mjs extended accordingly.
- 2026-12-16 — **04 approved and ADOPTED** (D-21): DESIGN.md updated to v1.4
  (all five proposed values became component conventions); feature folder
  created at `docs/features/game-config/` with the canonical prototype
  (`design/04-consolidated.html` + ADOPTED header), PLAN.md, TASKS.md.
  01–03 stay frozen here as exploration references; this folder is the
  exploration record. Implementation is a separate feature-workflow task.