# Topic: visual-foundation

**Question:** What is JC Scoreboard's visual language — palette, type, density,
tone, spacing — expressed through the live game screen? This topic fills every
TBD value in `docs/design/DESIGN.md`; adoption is the whole point.

**Context:** one-handed phone (390×844), often outdoors (sunlight legibility
matters — D-6), family/friends game night (D-4/D-10), offline-first (no webfonts —
D-3/D-8: system stacks only). Mock screen: "Rummy · Round 4", 4 players,
−/+1/+5/+10 chips, Undo/Edit, History link. Fidelity: static comp (language
question, not behavior).

## Variants

### 01a — Field Guide
Practical high-contrast **light scoreboard**. White surfaces on cool gray,
near-black text, deep-green accent, leaderboard rows with rank badges and
44px tabular totals; corrections de-emphasized as underlined text. Compact
density. Answers: *"can it feel like a serious, glanceable scoreboard that
survives sunlight?"*

### 01b — Night Arena
Dark, **dramatic game-show tone**. Charcoal surfaces, glowing amber accent,
uppercase kicker header, hero numbers at 56px, leader card outlined in amber
with glow, pill controls. Airier density. Answers: *"does a dark, theatrical
direction beat daylight utility for evening use?"* (Risk: poor outdoor
legibility — judge honestly.)

### 01c — Warm Casual
**Friendly and tactile**: warm paper background, rounded cards with avatar
initials, tangerine accent, chunky 52px pill buttons with soft shadows,
springy easing, `ui-rounded` display face. Loosest density. Answers: *"should
the app feel like a board-game-night toy rather than a tool?"*

All variants share the same screen and data so tone/density differences, not
content, drive the choice.

### 01d — Crayon Box (added 2026-12-05)
Kid-oriented **hand-drawn whimsy**: notebook-paper background, wobbly ink
outlines (asymmetric border-radii), offset "sticker" shadows, slight card
rotations, per-player crayon colors, hand-drawn star for the leader, handwriting
system-font display (`Chalkboard SE` → `Comic Sans MS` → `Segoe Print` →
system stack). Answers: *"how playful can it get before it stops being a
scoreboard?"* Originally shipped with a handwriting display stack; dropped
after legibility feedback (see feedback log) — whimsy now lives in shape,
color, and rotation, not letterforms.

## Proposed token values (per DESIGN.md table)

| Token | 01a Field Guide | 01b Night Arena | 01c Warm Casual |
|---|---|---|---|
| `--color-bg` | `#f6f7f9` | `#0e1116` | `#f8f3ea` |
| `--color-surface` | `#ffffff` | `#171c24` | `#fffdf8` |
| `--color-text` | `#14181d` | `#eef2f6` | `#33291f` |
| `--color-text-muted` | `#5c6670` | `#8b96a3` | `#8f8272` |
| `--color-accent` | `#0b7a44` | `#ffb224` | `#e8590c` |
| `--color-danger` | `#c92a2a` | `#ff6b6b` | `#d6455d` |
| `--color-success` | `#0b7a44` | `#51cf66` | `#2f9e44` |
| `--color-border` | `#dfe3e8` | `#262d38` | `#e9dfcd` |
| `--font-body` | system-ui stack | system-ui stack | system-ui stack |
| `--font-display` | system-ui stack, wt 800 | system-ui stack, wt 800 | ui-rounded → system-ui, wt 800 |
| `--text-xs…3xl` | 11/13/15/18/24/32/44 | 11/13/15/18/24/32/40 (+56 hero, new) | 11/13/15/18/24/32/42 |
| weights | 400 / 700 / 800 | 400 / 700 / 800 | 400 / 700 / 800 |
| `--space-1…6` | 4/8/12/16/24/32 (base 4) | 4/8/12/16/24/32 (base 4) | 8/12/16/24/32/40 (base 8) |
| radii sm/md/lg | 6/10/14 | 8/12/18 | 12/16/24 |
| `--tap-target` | 48px | 48px | 52px |
| `--shadow-1` | `0 1px 2px rgba(20,24,29,.08)` | `0 2px 10px rgba(0,0,0,.45)` | `0 2px 10px rgba(90,70,40,.10)` |
| motion fast/base | 120/200ms | 120/200ms | 120/240ms |
| `--ease-standard` | `cubic-bezier(.2,0,.2,1)` | `cubic-bezier(.2,0,.2,1)` | `cubic-bezier(.34,1.2,.64,1)` (springy) |

New-token proposals beyond DESIGN.md's current rows: `--weight-display` (800,
vs body bold), `--glow-accent` (01b only), `--text-hero` 56px (01b only).

### 01d proposed values

| Token | 01d Crayon Box |
|---|---|
| `--color-bg` | `#eef6fc` (sky paper) + faint notebook lines |
| `--color-surface` | `#ffffff` |
| `--color-text` | `#2b3138` |
| `--color-text-muted` | `#5c6672` (darkened from #6b7683 to pass AA) |
| `--color-accent` | `#1864ab` (crayon blue, darkened from #1c7ed6 to pass AA as text) |
| `--color-danger` | `#e03131` |
| `--color-success` | `#2b8a3e` |
| `--color-border` | `#2b3138` (ink outline, 2.5px) |
| `--font-display` | system-ui stack, wt 800 (handwriting stack dropped — legibility feedback) |
| `--font-body` | system-ui stack (legibility stays adult-grade) |
| type scale | same steps as 01a (11…44) |
| `--space-1…6` | 4/8/12/16/24/32 (base 4) |
| radii sm/md/lg | wobbly pairs, e.g. `14px 18px 15px 19px / 18px 14px 19px 15px` |
| `--tap-target` | 48px |
| `--shadow-1` | `3px 4px 0 rgba(43,49,56,0.9)` (offset sticker, replaces soft shadow) |
| motion / ease | 120/240ms, `cubic-bezier(.34,1.4,.64,1)` (bouncy) |
| new tokens | `--color-player-{red,blue,green,purple}` decorative per-row crayons (green `#2f7a33`, darkened for AA) |

Design note: per-player crayon colors are **decorative only** (avatar, name,
total) — state meaning never rides on color alone, and every colored text
passes ≥4.5:1 on white (AA for body text).

## Principles (candidate, from this topic)
- Legible at arm's length, in sunlight, at a glance (all variants assume this).
- One thumb, anywhere: every control ≥48px, primary actions in the lower half.
- Instant feedback: totals re-derive and repaint on every tap; corrections are
  one tap away but never in the thumb path.

## Self-check (2026-12-05, before handing off)

Headless Playwright measurement at 390×844 (overflow / tap targets / text contrast):

- **01a Field Guide** — fits 844px exactly with 4 players; no targets < 44px;
  worst contrast 5.41:1. ✓
- **01b Night Arena** — **scrolls** (≈973px with 4 players); no targets < 44px;
  worst contrast 5.69:1. Scrolling with a full table is an inherent cost of the
  airy/dramatic density — flag it during review as part of the trade-off, not
  something to silently fix by flattening the variant.
- **01c Warm Casual** — **scrolls** (≈1010px); no targets < 44px; worst
  contrast 3.3:1 on the 42px bold leader total (passes WCAG AA large-text ≥3:1).
  Same density trade-off as 01b.

Initial round fixed: Undo/Edit/History targets raised to ≥44px everywhere;
01a tightened to fit one screen without scrolling.

**01d self-check (2026-12-05):** first pass failed AA on 4 elements and
overflowed by ~100px. Fixed: darkened muted/accent/green tokens (all text now
passes size-adjusted AA), trimmed padding to fit 844px exactly with 4 players.
No targets < 44px. Note: headless Chromium on Linux lacks the handwriting
fonts, so screenshots show the generic fallback — judge 01d on a real phone.

## Feedback log

<!-- YYYY-MM-DD — feedback → what changed. Log BEFORE changing anything. -->

- 2026-12-05 — "another option, a bit more whimsical, closer to kid-oriented
  and hand-drawn" → added **01d Crayon Box**: notebook-paper bg, wobbly ink
  outlines + offset sticker shadows, slight card rotations, per-player crayon
  colors, leader star + tag, handwriting system-font display. Self-checked and
  fixed to AA contrast + one-screen fit (see above).
- 2026-12-05 — "looks great with the skew and the number text, but don't like
  the cursive text for legibility" → 01d display font stack changed from
  handwriting (`Chalkboard SE`/`Comic Sans MS`/cursive) back to the system
  stack at weight 800. Whimsy now comes purely from shape/color/rotation
  (wobbly borders, sticker shadows, crayon colors, star), not letterforms.
  This also retires the OS-dependent-font risk noted above.
- 2026-12-05 — APPROVED: user picked 01d Crayon Box ("happy with the crayon box design and want to move forward"), adopted as DESIGN.md v1 / D-13.
- 2026-12-06 — post-implementation feedback: (1) "yellow squiggle isn't quite
  working, omit it" → squiggle removed from prototype + DESIGN.md iconography
  (it only ever appeared in the game view); leader star stays. (2) "buttons
  need more padding below — close to no padding with items below them" →
  root cause: sticker shadow extends 4px past the border-box, so the 4px
  gaps (chips→corrections, card→card) left ~0px visible space. New language
  rule: **≥12px layout gap below any sticker-shadowed element** (≥8px visible
  after the shadow overhang). Trade-off logged: with roomier gaps the game
  screen now scrolls ~35px with 4 players instead of fitting 844px exactly —
  accepted per user feedback (breathing room > exact fit).
