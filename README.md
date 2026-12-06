# JC Scoreboard

A scoreboard / score-tracking application for card games, yard games, and any
activity that needs score and state tracking.

- **Initial target:** web app (mobile-friendly)
- **Future goal:** possible native/mobile apps — keep architecture portable

## Status

🚧 **Planning / scaffolding phase.** No implementation decisions are locked in yet.
See `docs/DECISIONS.md` for durable decisions and `docs/features/` for planned work.

## Repo layout

```
docs/
  DECISIONS.md          # one line per durable decision (id, date, decision, rejected alts)
  design/               # design language + HTML prototypes (design-iterate workflow)
    DESIGN.md           # the design language spec (source of truth)
    gallery/            # phone-frame review page for all prototypes
    explore/            # sandbox prototypes for un-adopted ideas
  features/             # index of planned/active work; one folder per feature
    README.md           # workflow conventions for feature docs
    TEMPLATE/           # copy-to-start template (PLAN.md + TASKS.md)
    archive/            # completed features move here (YYYY-MM-DD-<slug>)
```

## Workflow (OpenSpec-lite)

1. Brainstorm → questions land in the conversation; decisions land in `docs/DECISIONS.md`.
2. When direction is set, a feature folder is created from `docs/features/TEMPLATE/`
   with a `PLAN.md` (Why / What / Out of scope / Acceptance criteria) and
   `TASKS.md` (resume checklist; each task has a `Verify:` command; ends with a
   `## Session log`).
3. Tasks are worked top-down; a task is DONE only when its verify command passes.
4. When all acceptance criteria map to verified tasks, the folder moves to
   `docs/features/archive/`.