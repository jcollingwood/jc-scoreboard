# Feature docs workflow

`ls docs/features/` is the index — never create a generated index file.

## Conventions

- One folder per feature: `docs/features/<slug>/` containing `PLAN.md` and `TASKS.md`.
- Start a feature by copying `docs/features/TEMPLATE/` to `docs/features/<slug>/`.
- **PLAN.md** — Why / What / Out of scope / Acceptance criteria (condensed designer plan).
- **TASKS.md** — resume checklist, worked top-down. Format:

  ```
  - [ ] N. <task>
    Verify: <exact command>
  ```

  Ends with a `## Session log` section where subagent result blocks are appended.
- A task is **DONE only when its verify command passes** — never before.
- **Design reference:** if a feature has an approved visual design, link the
  prototype(s) in PLAN.md's *Design reference* section; prototypes live in the
  feature folder's `design/` subdir.
- Durable cross-feature decisions go in `docs/DECISIONS.md`, not in feature docs.
- **Archive rule:** when every PLAN.md acceptance criterion maps to a checked,
  verified task, move the folder to `docs/features/archive/YYYY-MM-DD-<slug>/`.

## Design iteration

Look-and-feel work runs through the **design-iterate** skill (`.agents/skills/design-iterate/`)
and lives in `docs/design/` — standalone HTML prototypes, never app code:

- `docs/design/DESIGN.md` — the design language spec (source of truth).
- `docs/design/explore/<topic>/` — sandbox prototypes for un-adopted ideas (+ `notes.md` feedback log).
- `docs/design/gallery/index.html` — phone-frame review page for the user.
- On approval: language changes update DESIGN.md (+ a `DECISIONS.md` line); the
  canonical prototype moves into the feature's `design/` dir and is referenced from
  PLAN.md. Acceptance criteria must include "matches approved prototype + conforms
  to DESIGN.md". Prototypes archive with the feature folder.

## Current index

- **mvp-scorekeeping** — v1 MVP: offline-first scorekeeping PWA (players, increment/decrement, corrections, history, local sessions, Docker static serving). Plan reviewed 2026-12-06; implementation complete (all 10 tasks verified, final gate passed) pending review.