# card-fill — player cards that use the space (and stop eating names)

**Question (user feedback, 2026-12-14):** on the merged responsive-scoring
game screen, avatar + name + star + "Leader!" tag crowd the ~180px card so
the name can truncate to nothing (even short names); the star + leader chip
should live somewhere cleaner; and the grid should grow to fill the viewport
in portrait (full-width rows) and landscape.

**Base:** the adopted `responsive-scoring/01-slim-sheet.html` (D-18). Slim
header and adjustment sheet are unchanged; the landscape sheet keeps the
review fix (`top: 76px`). Only the grid + card internals differ per variant.

**Canvas deviation (same as the responsive-scoring topic):** prototypes fill
the viewport and switch via `@media (orientation: …)` instead of a fixed
390×844 frame — the question *is* how the layout fills real viewports.

**Mock data:** Priya 87 (leader, red), **Alexander** 64 (blue), Jo 52
(green), Dana 39 (purple). "Alexander" is the truncation stress test; the
checker asserts every name is fully visible in both orientations.

## Variants

### 01 — corner sticker (`01-corner-sticker.html`)
- Portrait: **full-width rows** (`grid-template-columns: 1fr`,
  `grid-auto-rows: minmax(96px, 1fr)`, grid `flex: 1`) growing to fill the
  viewport; rows scroll only if players overflow (≥~7).
- Card = one horizontal row: avatar (44px) · name (`--text-xl`, flex: 1) ·
  score right (`--text-3xl`). Name gets ~270px portrait / ~320px landscape.
- **Leader star = 20px sticker badge pinned to the avatar's top-right
  corner** (rotate 12°, soft drop shadow). No "Leader!" text on cards — the
  tag stays in the adjustment-card header where there's room.
- Landscape: **2×2 grid, rows stretch** (`grid-auto-rows: 1fr`) to fill.

### 02 — marks on the score row (`02-score-row-marks.html`)
- Portrait: same filling rows; card is two rows — name row on top (avatar +
  name, full width), **star + "Leader!" tag bottom-right beside the score
  they earned** (semantically tied: this score ⇒ leader).
- Landscape: **one full-height column per player** (`grid-auto-flow:
  column; grid-auto-columns: 1fr`) — podium-style; avatar/name top, big
  score center, marks bottom. Caveat: degrades with 6+ players (columns get
  narrow); 01/03's 2×2 + scroll scales better.

### 03 — accent only (`03-accent-only.html`)
- **No star, no tag on cards.** Leader card = 9px star-yellow left edge +
  soft warm tint (`--leader-tint`). Star survives only in the adjustment-card
  header — note the **D-12 tension** (the sanctioned leader star would no
  longer appear on the board itself).
- Card internals identical to 01 (isolates the leader-marking variable);
  landscape 2×2 like 01. Leader also gets "— leading" in the card aria-label.

## Proposed tokens (not yet in DESIGN.md)

| Token | Value | Used by | Note |
|---|---|---|---|
| `--star` | `#ffd43b` | 01 badge, 02 marks, 03 edge | promotes the star yellow that's hardcoded in the SVG today |
| `--leader-tint` | `#fffbe6` | 03 only | soft warm card background for the leader |

Non-token styling values: star badge 20px / rotate 12° (01); row min 96px;
card name `--text-xl` (was `--text-sm` — the crowding forced it down).

## Verification

`check-layout.mjs` (run from `app/`, copy-in pattern): **42/42 PASS** — no
horizontal overflow, **every name fully visible** (scrollWidth ≤ clientWidth)
in all 3 variants × both orientations, grid reaches the viewport bottom, all
cards ≥44px tall. Screenshots in `shots/` (3 variants × 2 orientations).
Visual/aesthetic self-review not possible this session (no image viewing) —
user reviews renders via the gallery.

## Open questions

1. **Row cap with few players:** full `1fr` fill makes rows ~370px with 2
   players and ~740px with 1. Accept full fill, or cap rows (~200px, then
   top-align / center the leftover)?
2. **"Leader!" text:** drop it on cards entirely (01: badge only, 03:
   nothing) or keep it beside the score (02)?
3. **Landscape:** 2×2 stretched (01/03) vs full-height column strip (02)?
4. **D-12:** is it OK that 03 removes the sanctioned star from the board?
5. **Longest realistic name?** 9 chars ("Alexander") fits everywhere now; if
   15+ chars are possible, prefer a 2-line clamp over ellipsis?
6. **5–8 players:** rows keep the 96px floor and the grid scrolls — OK?

## Iteration log

- 2026-12-14 — user picked **01 (corner sticker)**; asked for **row caps with
  few players**; **drop "Leader!" text** (01 already does); **2×2 landscape**
  confirmed; remaining defaults fine (ellipsis names, 96px floor + scroll for
  5–8 players) → changes: `grid-auto-rows` capped at `minmax(96px, 200px)` in
  both orientations with `align-content: start` (top-aligned leftover — the
  notes had offered "top-align / center"; top-align chosen as the standard
  list behavior, user said defaults fine). Added `#solo`/`#duo` hash hooks to
  the prototype + cap checks to `check-layout.mjs` (rows ≤ 200px, top-aligned)
  since 4-player defaults can't expose the cap. 02/03 kept as the decision
  record, gallery captions marked accordingly. Not yet adopted — awaiting
  final look at the capped 01.
- 2026-12-14 (later, same day) — user after seeing renders: the grid should
  "fill as much of the available screen real estate as possible"; "the 2×2 grid
  in portrait might not make sense" (read: the current merged app's 2-col
  portrait grid — 01's full-width rows already replace it); "grow the cards to
  fill all available space" — which tensions the 200px cap approved minutes
  earlier. Response: added a combinable `#full` review hook (uncapped fill, works
  in both orientations) + a `#duo-full` comparison figure next to the capped
  `#duo` one in the gallery. OPEN: keep the 200px cap, raise it, or go
  uncapped? Awaiting the user's pick — one-line change either way.
- 2026-12-14 (later still) — user asked to **see all three cap options** →
  added a `#mid` hook (raised 250px cap) and relabeled the gallery `#duo*`
  figures as OPTION 1 (hold 200px) / OPTION 2 (raise 250px) / OPTION 3
  (uncapped full fill). Checker extended: `#duo-mid` rows must land in
  (201, 251]. Reminder for the decision: at 4+ players all three options are
  identical (rows ~187px, under any cap); only 1–3 player games differ. The
  `#solo` hook shows the 1-player extreme if wanted.
- 2026-12-14 — **OPTION 2 (250px cap) selected by the user → ADOPTED.**
  Resolves the cap question (and open Q1/Q5): rows are `minmax(96px, 250px)`
  in both orientations, leftover top-aligned. Canonical prototype copied to
  `docs/features/card-fill/design/01-corner-sticker.html` with 250px as the
  default (hooks kept: `#solo`/`#duo`/`#full`; `#mid` retired — it is now the
  default). Remaining open questions resolved by adoption: Q2 moot (header
  unchanged), Q3 ellipsis stands, Q4 scroll stands, Q6 empty state deferred.
  Adopted into DESIGN.md v1.3 + D-19.