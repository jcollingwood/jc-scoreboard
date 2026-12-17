# history-player-filter — filtering the game history by player

**Question (user ask):** the per-game history screen (`#/game/:id/history`) is one
long chronological list with no way to narrow it down. Users want **multi-select
chips, one per player in the game** — default = NO filters selected (all events
shown); selecting players shows that player's scoring changes. A **later
follow-up adds "Round"** as a second filterable metadata dimension — the designs
must not preclude it, but round filtering is NOT built here.

**Canvas:** each variant is a **390×844 phone frame centered on a neutral
background** (README rule). Inside the frame the screen fills the viewport: slim
back bar ("← Back to Game Night") + game title (mirrors the app's HistoryScreen),
the filter affordance, and a **timeline that scrolls inside the frame**. The
neutral grey surround (`#e9edf1` on `body`) is **review scaffolding only** — not
a design token; it is invisible inside the 390×844 gallery frames/screenshots.

**Mock data (identical in all variants):** game **"Game Night"**; players
**Alice** (crayon-red), **Bob** (crayon-blue), **Cara** (crayon-green),
**Dev** (crayon-purple) — the e2e-fixture naming convention (Alice/Bob/Cara) +
the 4-crayon roster cap. **14 events**, chronological, incl. **2 undos** (Cara
−5 @4:18, Alice −5 @4:33) and **1 correct** (Dev −5 @4:27). Per-player running
totals (replay = uniform signed-delta sum, per `domain/replay.ts`):

| Player | Events | Running totals | Final |
|---|---|---|---|
| Alice | 4 | 5 → 10 → 20 → 15 | **15** |
| Bob | 3 | 5 → 10 → 20 | **20** |
| Cara | 4 | 10 → 5 → 10 → 15 | **15** |
| Dev | 3 | 5 → 0 → 5 | **5** |

Filtered views keep each event's **"total N"** (that player's running total after
the event), consistent with the table above.

**Fidelity:** interactive (level 2) — vanilla JS; tapping a chip toggles it and
filters the timeline immediately. Default state in every variant = no selection =
full timeline.

## Variants

### 01 — inline chips (`01-inline-chips.html`) — *persistent one-tap filtering*
An **always-visible sticky chip row** under the header (pinned chrome; the
timeline scrolls beneath it). One wobbly chip per player — 26px initials blob
(crayon color = identity) + name — in the quick-pick convention (D-16/D-21):
unselected = 2.5px dashed muted ghost; selected = solid ink border + accent fill
+ white text + `--shadow-1` + a **✓** (selection is shape+fill+glyph, never
color alone). Below: a muted **result hint** ("4 players · 14 events" default,
"2 players · 7 events" when filtered) and a dashed **Clear ✕** button that
appears only while a filter is active. **Question:** is persistent filtering the
right default — one tap, zero modal — or does it crowd the history screen?
Hooks: `?f=alice,bob` preselects players on load.

### 02 — sheet filter (`02-sheet-filter.html`) — *modal, scales to more dimensions*
The header keeps a slim **"Filter" pill** with an **active-count badge** (hidden
at 0). Tapping raises a **bottom sheet** (adjustment-sheet mechanics, D-18:
`--scrim` + sticker card + translateY-in with `--motion-base`/`--ease-standard`)
containing the same multi-select chips plus **Apply / Clear**. Chips edit a
**draft**; Apply commits + closes; Clear resets the draft (sheet stays open);
scrim-tap cancels (discards draft). The sheet has a **"Players" group** and a
visibly reserved **second group — "Round — soon"** (dashed placeholder chip +
muted hint, ≥24px group gap) so the Round dimension slots in later without
rework. **Question:** does a dedicated sheet feel more deliberate (and scale to
Round + future dimensions) than 01's inline row — or is it a modal tax for a
2-tap job? Hooks: `#open` renders the sheet open; `?f=alice,cara` preselects the
committed filter (badge shows 2).

### 03 — focus summary (`03-focus-summary.html`) — *filtering as a mini scorecard*
Inline chips like 01, **BUT** when ≥1 player is selected a **compact per-player
summary strip** appears above the timeline: each selected player's avatar blob +
name + **current replay total** (crayon-colored on white — the sanctioned
decorative direction). Filtering then doubles as "how is each of these players
doing". Strip is hidden at default (no selection). **Question:** does pairing
the filter with live totals make history a *review* tool, not just a log — and
is the extra strip worth the vertical space it takes from the timeline?
Hooks: `?f=alice,dev` preselects (strip shows Alice 15, Dev 5).

### 04 — combined (`04-combined.html`) — *user-chosen consolidation: pill + sheet + active-only strip*
The consolidation the user chose from the 2026-12-16 feedback (**Option 2**): **02's**
header (slim back bar + Filter pill with active-count badge) and bottom-sheet filter
(draft/Apply/Clear, scrim-tap cancels, Players + reserved "Round — soon" groups) — the
sheet is the **ONLY** place to edit the filter — PLUS a new **active-filter strip**
pinned between header and timeline (pinned chrome, like 01's sticky row), visible
**only when ≥1 player is committed**: one removable chip per committed player, in
committed order (selected-state quick-pick styling — solid ink border + accent fill +
white text + `--shadow-1` — plus a 26px initials blob and a **✕ glyph** replacing the
sheet's ✓; the whole chip is the ≥48px tap target and removes that player immediately,
no confirmation), a dashed muted **Clear ✕** ghost at the row end (removes ALL
committed players), and a muted result-hint row ("N players · M events", plural-aware).
The default view stays clean (no strip, badge hidden); removing the last player hides
the strip and the layout reclaims the space. **No** totals/summary strip — the user did
not opt in to 03's totals. **Question:** does the consolidation deliver 02's deliberate
modal scale (Room for Round + future dimensions) *and* 01/03's at-a-glance active state
— without 01's always-on default clutter? Hooks: `#open` renders the sheet open;
`?f=alice,bob` preselects the committed set (strip + badge on load); the two combine
(`?f=alice,bob#open`).

## Proposed values (PROPOSALS — not yet in DESIGN.md)

| Proposal | Value | Rationale | Used by |
|---|---|---|---|
| **Player filter-chip** | Quick-pick chip (D-16/D-21 states) + a **26px initials blob** inside the chip (wobble radius `47% 53% 45% 55% / 52% 46% 54% 48%`, crayon fill, white initial, 2px ink border) | Players need identity at a glance; the blob reuses avatar language at chip scale. State stays accent-fill + ✓ + shadow (never color alone) | 01, 02, 03, 04 (sheet) |
| **Active-count badge** | 22px circle, accent fill + white number (tabular), 2px ink border, pinned top-right of the Filter pill (decorative overlay, not a separate target) | Makes "filter is on" visible without opening the sheet | 02 |
| **Removable filter-chip (strip chip)** | Selected-state quick-pick chip (solid ink border + accent fill + white text + `--shadow-1`) carrying a 26px initials blob + name + a **✕ glyph** in place of the ✓; the whole chip is the tap target — tapping removes that player from the committed filter immediately (no confirmation) | Makes active filters visible AND one-tap removable without opening the sheet; ✕ reads as removal where the sheet chip's ✓ reads as selection | 04 |
| **Summary-strip item** | Compact D-19 internals: 40px avatar blob (−4° tilt) + name (`--text-sm` bold muted) + total (`--text-xl` display, tabular, player's crayon color) in a 2px-border `--radius-md` tile | Per-player "how are they doing" readout without full player cards | 03 |
| **Reserved filter group** | Label + dashed ghost placeholder chip ("Round — soon", non-interactive) + muted hint; ≥24px gap between groups | Visually reserves the second dimension's spot so Round lands without layout rework | 02 |
| **Result-hint row** | `--text-sm` `--color-text-muted` line: "N players · M events" (plural-aware), with the Clear button right-aligned; ≥12px below shadowed chips | Communicates the filtered scope + the way out | 01, 02 (in-sheet), 03, 04 (strip) |
| **Crayon dot on history cards** | 10px decorative dot before the player name, player's crayon color (`aria-hidden`) | Ties timeline events to their chip/avatar; decorative only, no state meaning | 01, 02, 03 |
| **Page surround** | `#e9edf1` neutral grey + soft frame shadow on `.phone` | Review scaffolding for desktop review (README frame rule) — explicitly NOT a design token; invisible in gallery frames/screenshots | all |

Everything else uses DESIGN.md v1.4 token values verbatim (copied into each
file's `:root`).

## Future considerations — the Round follow-up

- **Round is not built here.** 02 is the only variant that pre-places it (the
  reserved "Round — soon" group); if 01 or 03 wins, the Round chips would become
  a **second labeled group** in the chip bar (label above chips, ≥12px gap, D-21
  convention) or a second row — the chip component is dimension-agnostic
  (group + set-of-ids), so no component rework is expected.
- **Selection model:** today it's one group (players). With Round, filtering
  becomes *cross-dimension AND, within-dimension OR* (e.g. "Alice OR Bob" ×
  "Round 2"). The hint line generalizes ("2 players · Round 2 · 7 events") —
  worth deciding when Round's metadata exists (there is no round field on
  ScoreEvent yet).
- **Empty-intersection risk:** player×round combinations can yield zero events;
  none of these variants show an empty state (impossible with players alone —
  any selection yields ≥1 event). Add a dashed "No events match" card when Round
  lands.
- **Undo/correct events belong to the player who triggered them** (they're
  compensating events in the log) — filtering by player includes their undos and
  corrections, which is what makes the running-total math stay honest.

## Review hooks

| Hook | State |
|---|---|
| `01…?f=alice,bob` | Alice + Bob preselected (7 events) |
| `02…#open` | sheet open on load |
| `02…?f=alice,cara` | committed filter = 2 (badge), timeline filtered |
| `02…#open` + `?f=…` | sheet open with that draft preselected |
| `03…?f=alice,dev` | Alice + Dev selected; summary strip shows totals 15 / 5 |
| `04…#open` | sheet open on load |
| `04…?f=alice,bob` | committed = Alice + Bob: strip shows 2 removable chips (in order), badge 2, timeline 7 events |
| `04…?f=alice,bob#open` | combined hooks: sheet open with that draft; strip + badge live behind the scrim |

## Verification

- `check-layout.mjs` (same harness pattern as game-config; run
  `node docs/design/explore/history-player-filter/check-layout.mjs`): **98/98
  PASS** — overflow / tap-targets ≥48px / clipping / WCAG contrast across all
  11 states (incl. 04's default/open/filtered/all-4-wrap), plus behavior:
  default = full timeline (14 events incl. an undo + a correct), chip toggles
  filter, filtered running totals match the mock replay table for every
  player, clear restores, 02's draft/apply/cancel + badge semantics, 03's
  summary appear/hide + totals, 04's active-filter strip (committed order,
  tap-to-remove, Clear-all, hide-at-zero, ≥12px shadow clearance) + sheet
  seeds draft from committed + draft-isolation + scrim cancel + combined hooks.
- `pixel-check.mjs` (run
  `node docs/design/explore/history-player-filter/pixel-check.mjs`): **26/26
  PASS** — decodes the rendered PNGs (minimal built-in-zlib decoder) and
  samples the pixels that carry meaning: accent chip fills in filtered states,
  crayon identity blobs, the scrim blend band over the sheets, badge accent,
  03's summary avatars, 04's accent strip chips + blob + badge, and the
  strips' layout consequences (cards shift down).
- `shots/` holds the 390×844 renders (default + filtered/open states, hooks as
  listed above, incl. 04-default/04-open/04-filtered). **The reviewing model has no image viewing this session** —
  layout/behavior/pixels are machine-verified; the PNGs are provided for human
  visual review.
- Gallery check: all 10 iframe srcs resolve, and every frame renders its state
  when scrolled into view. Note for future sessions: **headless full-page
  screenshots of the gallery can capture below-fold iframes unrendered**
  (Chromium defers offscreen iframes) — scroll each frame into the viewport
  before sampling, or judge blank lower frames as a capture artifact, not a
  gallery bug.

## Implementation follow-ups (from 2026-12-16 review of 04 — verdict: APPROVE, no blocking findings)

Carry into the feature spec when this design is adopted; none block the prototype:

- **Badge AT announcement** — the pill badge's static `aria-label="Active filters"` overrides its numeric content, so screen readers never hear the count; fold the count into the label on render. (04-combined.html, inherited from 02)
- **Sheet focus handling** — the closed sheet is only translated off-screen, so its chips/Apply/Clear stay keyboard-focusable while invisible; no Escape-to-close, no focus trap/restore. Fix at implementation. (inherited from 02)
- **`total N` tabular-nums** — timeline running totals lack `font-variant-numeric: tabular-nums` (DESIGN.md: scores/totals always use it). (inherited from 01/02/03)
- ~~**Wrapped-chip clearance ruling**~~ — RESOLVED at adoption 2026-12-16: chip-group rows use `--space-3` (12px) gaps (sticker-shadow rule applies; the flat-control exemption doesn't cover shadowed chips). `.chips`/`.fstrip-row` updated in 04-combined.html; shots re-rendered; harness re-run green.
- **Clear-space assertion precision** — the ≥12px chip→timeline check measures across the hint row; the tightest point (chip shadow → hint) is the fixed 12px margin. Tighten the assertion at adoption.

## Iteration log

- 2026-12-16 — **post-approval clearance fix (user-reported; app-only)**: in the
  no-filter state the 48px Filter pill overflows the ~38px title row by ~5px and
  its 4px sticker shadow touched the first card (measured 3.2px layout gap — the
  "reads as no padding" zone, DESIGN.md:96-99). Fixed with
  `.title-row + .list { margin-top: var(--space-5); }` — applies only when the
  list directly follows the title row (no filter active; the strip separates them
  otherwise, so the selector does not match). Measured gap 3.2px → 19.2px
  (≈15px visibly clear), pill position unchanged. Prototype needs no change
  (its header result-hint already provides the spacing; app-only fix).
- 2026-12-16 — **post-approval ordering change (user-directed; supersedes the
  oldest-first design)**: the history timeline now displays **newest-first**
  (descending seq). Display-only — replay()/the event log and each card's
  chronological running total are untouched; the count hints are
  order-independent. 04-combined.html (both the explore and feature copies)
  reversed for display; check-layout.mjs running-total checks made
  order-agnostic (compared in chronological seq order) + newest-first
  assertions added (100/100 PASS); pixel-check.mjs was already order-agnostic
  (26/26 PASS). App implementation updated the same way (HistoryScreen
  display-order reversal + e2e newest-first assertions); PLAN.md updated.
- 2026-12-16 — user approved 04 ("looks good, implement") → **adopted**. Adoption ruling (review N4): chip-group rows use 12px (`--space-3`) gaps — sticker-shadow clear-space applies to shadowed chips; prototype updated + re-verified. Adopted into DESIGN.md v1.5 (D-22) + `docs/features/history-player-filter/` (canonical prototype in `design/`). Implementation follow-ups N1/N2/N3 carry into the feature spec.
- 2026-12-16 — user feedback on the three variants: liked **02's modal filter view**
  and the **displayed strip of filter items**; asked for "the Filter pill and that
  filter config modal from 02 and the inline chips from 03 all in one change". On how
  the two surfaces coexist, chose **Option 2**: the pill + sheet is the ONLY place to
  edit filters; inline chips appear ONLY when a filter is active, as a strip of
  removable chips (tap to remove, plus Clear); the default view stays clean; NO
  totals/summary strip (the user did not opt in) → built **04-combined.html** (02's
  header + sheet mechanics + the new active-filter strip), extended both machine
  checks for the 04 states, rendered the 04 shots, added gallery entries. 01/02/03
  untouched (kept for the record). Nothing adopted yet.
- 2026-12-16 — initial exploration built: 3 variants (inline chips / sheet
  filter / focus summary) + shared mock + gallery entries + machine checks.
  Awaiting user feedback on the direction. Nothing adopted yet.