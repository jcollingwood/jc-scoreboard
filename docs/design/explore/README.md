# Design exploration sandbox

Prototypes for ideas **not yet adopted** into a feature live here, one folder per topic:

```
explore/<topic>/
  notes.md              # iteration log: feedback given → changes made (the "why")
  01-<name>.html        # numbered prototypes; variants = 02a-<name>.html, 02b-<name>.html
  shots/                # optional: headless screenshots for review/self-check (gitignored-able)
```

## Prototype rules

- **Self-contained single HTML file**: inline CSS + vanilla JS, no build step, no
  external assets. Openable directly from the filesystem.
- **Mobile-first canvas**: design for the phone-portrait target (D-6). Default a
  centered 390×844 frame on neutral background for desktop review.
- **Tokens from `DESIGN.md`**: copy token values into inline CSS (`:root` block).
  Values not yet in DESIGN.md are proposals — note them in `notes.md`.
- **Realistic mock data**: real player names/scores, not "Lorem ipsum" — designs must
  be judged against real content.
- **Fidelity ladder** (pick the lowest that answers the question):
  1. *Static comp* — one state, no JS.
  2. *Interactive* — vanilla JS for taps/state changes (score increments, tab switches).
  3. *Flow* — multi-screen clickable sequence (setup → game → history).

## Lifecycle

- Feedback goes into `notes.md` **before** the next iteration (date + feedback +
  what changed), so the reasoning survives.
- On approval: update `docs/design/DESIGN.md` (language-level), then move/copy the
  canonical prototype into the feature folder's `design/` dir and reference it from
  that feature's `PLAN.md`. Add a status header comment in the HTML:
  `<!-- ADOPTED by <feature-slug> YYYY-MM-DD -->`.
- On feature archive, the prototype archives with the feature folder.

## Gallery

Add every prototype to `docs/design/gallery/index.html` (copy an existing entry)
so the whole exploration surface is reviewable from one page.