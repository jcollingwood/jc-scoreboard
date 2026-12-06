# mvp-scorekeeping — v1 MVP: offline-first scorekeeping PWA

## Why

JC Scoreboard exists to track scores for card games, yard games, and any
activity that needs score and state tracking. The current reality is ad-hoc
paper/mental bookkeeping, which is error-prone and leaves no record of how a
score changed. The first device is a single phone in portrait, often outdoors
with spotty or no connectivity, so the app must work fully offline from day one
(D-3, D-6). v1 proves the core loop — set up players, score points, correct
mistakes, review what happened — before any templates, sharing, or accounts.

## What

A mobile-first (single phone, portrait), offline-first PWA for generic
scorekeeping, per D-4:

- **Player management** — configurable player names; add/rename/remove players
  before a game starts (mid-game roster edits are out of scope for v1).
- **Scoring** — increment/decrement per player, with quick-pick increments
  (configurable per app, applied via a single tap) sized for thumb use.
- **Free-form score edit** — implemented as `correct` events in the event log
  (never as a silent mutation of stored state).
- **History/timeline view** — chronological, human-readable list of every
  score change in the game, derived from the event log.
- **Multiple saved game sessions** — local persistence of games; an
  in-progress game can be resumed after app close/reload/device restart.
- **Event-sourced data model (non-negotiable, D-7)** — append-only
  `score_events`: `{ id (client-generated, unique), game_id, player_id,
  delta, kind: add | undo | correct, seq (per-game monotonic), ts }`. All
  displayed state (per-player totals, timeline) is *derived* by replaying the
  log; no stored mutable score rows.
- **Correction semantics (deterministic replay)** — a `correct` event stores
  the signed difference between the corrected total and the derived total at
  edit time; replay applies it like an `add` (the `correct` kind is kept for
  display only). `undo` compensates the most recent event for that player of
  *any* kind, so undo-after-correct cancels the correction.
- **Zero backend (D-7)** — all data lives client-side; deployment is static
  file serving via Docker Compose (D-9).
- **PWA** — web app manifest + service worker; installable to home screen
  (with brief in-app guidance); full offline operation after first load.

Stack per D-8: React + Vite + TypeScript, hand-rolled CSS, no heavy UI
libraries.

### Approved dependency set (D-8 gate)

- Runtime: `react`, `react-dom`, `dexie` — nothing else without a decision.
- Dev: `vite`, `@vitejs/plugin-react`, `typescript`, `vitest`,
  `fake-indexeddb` (Dexie repo unit tests), `@playwright/test`, `eslint`,
  `prettier`, `@types/react`, `@types/react-dom` (mandatory type declarations
  for the React+TS stack chosen in D-8; not new surface area).
- Any addition must be justified in the task that adds it and reflected here.

### Storage choice: Dexie/IndexedDB (not wa-sqlite+OPFS)

Chosen: **Dexie over IndexedDB**. Rationale:

- **Safari/private-browsing correctness** — OPFS is unavailable in Safari
  private browsing, so wa-sqlite+OPFS would either crash or silently lose
  games mid-session on the primary device class (iPhone). IndexedDB works in
  all contexts Safari supports for local data.
- **Production risk** — the wa-sqlite author explicitly disclaims the VFS layer
  as not production-ready; adopting it means owning risk in the one component
  that holds the user's only copy of their games. Dexie is mature, stable, and
  a thin typed wrapper over a platform API (consistent with the D-8
  prefer-platform-apis policy).
- **Dependency weight** — Dexie is a single small package (~25 kB) with no
  WASM runtime; wa-sqlite pulls in a WASM binary plus OPFS sync-access-file
  plumbing. For a pure append-log workload, IndexedDB's key-range/compound
  index reads are sufficient; SQL query power buys nothing in v1.
- **Sync attachability (D-5/D-7)** — the event-sourced schema is storage-
  agnostic: sync engines care about the append-only log shape
  (`id, game_id, seq, ts`), not the local store. A thin repository interface
  over Dexie keeps a future swap (e.g. wa-sqlite if the chosen sync engine
  mandates SQLite) to one adapter, with no data migration since events
  replay identically from either store.

The schema must be identical under either choice; only the access adapter
differs.

## Out of scope

- **Game templates** / per-game customizable scoring modes (later layer, D-4).
- **Auth, accounts, public signup** (D-10).
- **Sync, sharing, live spectators, multi-device** (deferred; D-3/D-5/D-7).
- **Any backend or server-side storage** (D-7); deployment is static serving only (D-9).
- **Native/mobile apps** — architecture stays portable (D-1) but v1 is web-only.
- i18n, theming, accessibility certification beyond baseline (keyboard/contrast sanity), analytics.

## Acceptance criteria

- [ ] A game can be created with 1–N named players; players can be added, renamed, and removed before scoring begins.
- [ ] During a game, tapping a player's + button (or a quick-pick chip) appends an `add` event and the player's derived total updates immediately.
- [ ] Per-player decrement works (total never displayed below 0; blocked or clamped with a visible cue — implementer picks one and tests it).
- [ ] A free-form score edit records a `correct` event; the timeline shows both the original and correcting events; replaying the log reproduces the corrected total.
- [ ] An `undo` action removes the effect of the most recent event for that player via a compensating event; the log remains append-only (no event ever deleted or mutated).
- [ ] The history view lists every event in chronological order (per-game `seq`) with player, delta, kind, and timestamp.
- [ ] At least two games can be saved simultaneously; closing and reopening the app resumes the last in-progress game with all events intact (verified via reload).
- [ ] `score_events` rows are immutable after write: no code path updates or deletes an event (enforced in the repository layer and covered by a unit test).
- [ ] The app passes an offline check: after one online load, airplane-mode reload allows full create/score/resume flow with zero network requests.
- [ ] The app is installable (valid manifest + registered service worker; Lighthouse PWA checks or equivalent assertions pass in e2e).
- [ ] `docker compose up` serves the built app over HTTP on a configurable port; the served app passes the offline acceptance check.
- [ ] UI is usable in portrait phone viewport (e2e tests run at a 390×844 mobile viewport); no horizontal scrolling in the scoring view.