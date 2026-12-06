# Tasks — design-overhaul

Work top-down. A task is DONE only when its verify command passes.

- [ ] 1. Topic 1 (visual foundation): build 2–3 variant prototypes + `notes.md`
       in `docs/design/explore/visual-foundation/`, self-check via headless
       screenshots, add gallery entries.
  Verify: `ls docs/design/explore/visual-foundation/*.html | wc -l` → 2–3, and
  each has a PNG in `shots/` that was inspected for layout bugs.
- [ ] 2. User reviews `docs/design/gallery/index.html`; feedback logged in
       `notes.md` **before** any iteration.
  Verify: `grep -c "^- 2" docs/design/explore/visual-foundation/notes.md` ≥ 1.
- [ ] 3. Iterate (refine chosen variant(s)) until the user explicitly approves.
  Verify: `notes.md` contains an explicit approval line (e.g. `APPROVED`).
- [ ] 4. Adopt: fill DESIGN.md tables (remove all TBDs) + change log; add a
       `D-<n>` line to `docs/DECISIONS.md`; copy canonical prototype(s) to
       `docs/features/design-overhaul/design/` with an `<!-- ADOPTED ... -->`
       header; link them in PLAN.md's Design reference.
  Verify: `grep -c TBD docs/design/DESIGN.md` → 0.
- [ ] 5. Implement: restyle app screens to the approved design (spec = prototype
       + DESIGN.md; loop back to task 3 if implementation reveals a design flaw).
  Verify: `cd app && npm test` passes, and Playwright screenshots of every
  screen match the approved prototype with no layout bugs.

## Session log

<!-- Subagent tool `feature: "docs/features/design-overhaul"` appends result blocks here. -->