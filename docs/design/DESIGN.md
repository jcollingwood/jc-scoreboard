# Design Language — JC Scoreboard

**Status:** v0 skeleton. The MVP's styling is slated for overhaul; token values below
are TBD and will be filled in by the design-overhaul feature (via the `design-iterate`
workflow). Until then, exploratory prototypes may introduce values — adopting them
here is what makes them canonical.

## How to use this file

- This is the **single source of truth** for the app's look and feel. Every design
  prototype and every implementation conforms to it.
- Prototypes are **self-contained HTML** — they copy token values into inline CSS
  (no external stylesheets, no build step). If a prototype needs a value that isn't
  in a table below, it's a proposal: add it here when the design is approved.
- Changes here are **durable, language-level decisions** → mirror a one-line entry
  in `docs/DECISIONS.md`.
- Approved screen/flow designs live with their feature
  (`docs/features/<slug>/design/`); this file holds only cross-feature language.

## Principles

<!-- 3–5 short sentences defining the feel, e.g. "legible at arm's length in
sunlight", "one thumb, anywhere", "instant feedback". TBD by overhaul. -->

- TBD

## Color

| Token | Value | Usage |
|---|---|---|
| `--color-bg` | TBD | app background |
| `--color-surface` | TBD | cards, panels |
| `--color-text` | TBD | primary text |
| `--color-text-muted` | TBD | secondary text |
| `--color-accent` | TBD | primary action / active state |
| `--color-danger` | TBD | destructive / corrections |
| `--color-success` | TBD | confirmation |
| `--color-border` | TBD | dividers, outlines |

<!-- Add `--color-accent-subtle`, dark-mode tokens, etc. as needed. -->

## Typography

| Token | Value | Usage |
|---|---|---|
| `--font-body` | TBD | UI text (system stack? webfont? — mind offline-first) |
| `--font-display` | TBD | scores / hero numbers |
| `--text-xs` … `--text-3xl` | TBD | type scale (define the steps + sizes) |
| `--weight-regular` / `--weight-bold` | TBD | weights |

## Spacing & layout

| Token | Value | Usage |
|---|---|---|
| `--space-1` … `--space-6` | TBD | spacing scale (base unit?) |
| `--radius-sm` / `-md` / `-lg` | TBD | corners |
| `--tap-target` | TBD | minimum touch target (≥44px? — mobile-first, D-6) |

## Elevation & motion

| Token | Value | Usage |
|---|---|---|
| `--shadow-1` | TBD | subtle lift |
| `--motion-fast` / `--motion-base` | TBD | durations |
| `--ease-standard` | TBD | easing |

## Component conventions

<!-- Per-component rules that aren't pure tokens: score buttons, player rows,
history timeline entries, dialogs. One short block each, added as components get
designed. TBD. -->

## Iconography

<!-- Icon set or hand-drawn SVG conventions, stroke width, sizing. TBD. -->

## Change log

- 2026-12-05 — v0 skeleton created (design-iterate workflow formalization, D-12).