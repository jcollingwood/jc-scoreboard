---
name: design-iterate
description: Iterate on JC Scoreboard UI design ideas as standalone HTML prototypes in docs/design/, decoupled from app code. Use when exploring design language, look and feel, visual mockups, screen/component/flow design, styling direction, or adopting an approved design into a feature plan.
---

# Design iteration workflow

Design work happens in `docs/design/` as self-contained HTML prototypes — never by
editing `app/` code. App code changes only happen later, during feature
implementation, against an **approved** prototype + `docs/design/DESIGN.md`.

Read first (once per session): `docs/design/DESIGN.md` (current language) and
`docs/design/explore/README.md` (prototype conventions).

## The loop

### 1. Diverge
- Create/extend a topic folder: `docs/design/explore/<topic>/`.
- Produce **2–3 variant prototypes** exploring genuinely different directions
  (layout, density, tone — not just color swaps). Follow the prototype rules in
  `explore/README.md`: self-contained single HTML, 390×844 phone frame, tokens from
  DESIGN.md copied into a `:root` block, realistic mock data, lowest fidelity that
  answers the question.
- Start `notes.md` for the topic: list each variant, the question it answers, and
  any proposed new token values.
- **Self-check before handing off:** render each prototype headlessly and look at it:

  ```bash
  cd app && npx playwright screenshot --viewport-size=390,844 \
    "file://$PWD/../docs/design/explore/<topic>/<file>.html" \
    "../docs/design/explore/<topic>/shots/<file>.png"
  ```

  Inspect the PNGs for layout bugs (overflow, contrast, tap targets < 44px) and fix
  before the user reviews. Delete `shots/` contents when done if desired.
- Add entries to `docs/design/gallery/index.html` (copy the example block).

### 2. Review (user)
- Tell the user: open `docs/design/gallery/index.html` in a browser (or serve
  `docs/` — e.g. `python3 -m http.server` from repo root — and check on a phone).
- **Stop and wait for feedback.** Do not iterate speculatively.

### 3. Iterate
- Log feedback in the topic's `notes.md` **before** changing anything:
  `- YYYY-MM-DD — feedback → what changed`.
- Refine the chosen variant(s); update gallery captions if directions shifted.
- Repeat steps 2–3 until the user explicitly approves.

### 4. Adopt (only on explicit approval)
- Language-level changes (palette, type, spacing, principles): update
  `docs/design/DESIGN.md` tables + change log, and add a one-line `D-<n>` entry to
  `docs/DECISIONS.md`.
- Create the feature folder from `docs/features/TEMPLATE/` (see repo
  `docs/features/README.md`). Move/copy the canonical prototype(s) into
  `docs/features/<slug>/design/`, add the `<!-- ADOPTED ... -->` status header,
  and fill PLAN.md's **Design reference** section with links to them.
- Acceptance criteria must include: *"matches approved prototype(s) in design/ and
  conforms to DESIGN.md"*.

### 5. Hand off
- Implementation of the feature is a separate task (normal feature workflow). The
  prototype + DESIGN.md are the spec — the implementer conforms to them, not the
  other way around. If implementation reveals a design flaw, loop back to step 3
  (update prototype first, then code).

## Guardrails

- Never touch `app/src` as part of design iteration.
- Never adopt a design into DESIGN.md without explicit user approval.
- Keep prototypes dependency-free: no frameworks, no CDNs, no build steps (D-8).
- One topic folder per design question; don't pile unrelated screens together.