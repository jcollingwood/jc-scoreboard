import { useCallback, useEffect, useRef, useState } from "react";

import { navigate } from "../router";
import { eventsRepo, gamesRepo } from "../state/repos";
import { replay } from "../domain/replay";
import {
  annotateTimeline,
  filterTimelineByPlayers,
  filterTimelineByRounds,
  groupTimelineByRound,
} from "../domain/historyFilter";
import {
  effectiveCrayonColor,
  effectiveStartingScore,
} from "../domain/gameConfig";
import { formatEventTime } from "../domain/timeFormat";
import type { ReplayResult, TimelineEntry } from "../domain/replay";
import type { AnnotatedTimelineEntry } from "../domain/historyFilter";

interface Props {
  gameId: string;
}

/** Roster entry as displayed on this screen: name + resolved crayon class
 * (stored color when valid, else the index-cycle fallback — same resolution
 * GameScreen uses) + uppercase initial for the chip/avatar blob. */
interface RosterEntry {
  id: string;
  name: string;
  /** "c-red" | "c-blue" | "c-green" | "c-purple" — sets --crayon. */
  colorClass: string;
  initial: string;
}

/** Dimension-aware result hint (D-22 + D-23): names only the ACTIVE
 * dimensions — "1 player · 1 round · 3 events"; the event count is always
 * last. With no dimensions selected the caller passes the full counts, which
 * reproduces today's "N players · M events" format. */
function dimensionHint(
  playerCount: number,
  roundCount: number,
  eventCount: number,
): string {
  const parts: string[] = [];
  if (playerCount > 0) {
    parts.push(
      `${playerCount} ${playerCount === 1 ? "player" : "players"}`,
    );
  }
  if (roundCount > 0) {
    parts.push(`${roundCount} ${roundCount === 1 ? "round" : "rounds"}`);
  }
  parts.push(`${eventCount} ${eventCount === 1 ? "event" : "events"}`);
  return parts.join(" · ");
}

/** Sticker round-group header label: "Round N · M events" (plural-aware). */
function roundHeaderLabel(round: number, count: number): string {
  return `Round ${round} · ${count} ${count === 1 ? "event" : "events"}`;
}

/** Event timeline derived from the append-only log via replay (TASKS task
 * 6), rendered NEWEST-FIRST (descending seq — reverse of the chronological
 * append order; a user-directed post-approval refinement that supersedes the
 * oldest-first design). Read-only: no mutation surface. Filtering is a
 * display-only client-side projection (history-player-filter, D-22): the
 * committed player set narrows the rendered list, but every entry keeps its
 * full-replay running total and the event log is never touched. */
export default function HistoryScreen({ gameId }: Props) {
  const [loaded, setLoaded] = useState(false);
  const [entries, setEntries] = useState<readonly TimelineEntry[]>([]);
  const [roster, setRoster] = useState<readonly RosterEntry[]>([]);
  const [gameName, setGameName] = useState<string | undefined>();
  // Starting score (starting-score): the game's initial value, held from the
  // already-loaded game row — every timeline entry renders its ABSOLUTE
  // total (startingScore + totalAfter). Legacy rows resolve to 0; the
  // timeline log itself is untouched (no synthetic start entry).
  const [startingScore, setStartingScore] = useState(0);
  // Committed filter sets (drives timeline + badge + strip); empty = that
  // dimension is unfiltered. Players (D-22) AND rounds (D-23).
  const [committed, setCommitted] = useState<ReadonlySet<string>>(new Set());
  const [committedRounds, setCommittedRounds] = useState<
    ReadonlySet<number>
  >(new Set());
  // Sheet drafts — chips edit these; Apply commits, Clear resets both.
  const [draft, setDraft] = useState<ReadonlySet<string>>(new Set());
  const [draftRounds, setDraftRounds] = useState<ReadonlySet<number>>(
    new Set(),
  );
  // Adjustment-card (D-18) sheet mechanics, mirroring GameScreen: the sheet
  // mounts without `.open`, gains it two frames later so the slide-in
  // transition runs; close slides out, then unmounts (an invisible sheet
  // must not keep focusable chips in the tab order — review follow-up N2).
  const [sheetMounted, setSheetMounted] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const sheetRef = useRef<HTMLElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const loadSeq = useRef(0);

  const refresh = useCallback(async () => {
    const token = ++loadSeq.current;
    const [players, events, game] = await Promise.all([
      gamesRepo.playersForGame(gameId),
      eventsRepo.eventsForGame(gameId),
      gamesRepo.getGame(gameId),
    ]);
    if (token !== loadSeq.current) return; // stale snapshot
    setGameName(game?.name);
    setStartingScore(effectiveStartingScore(game));
    const result: ReplayResult = replay(events);
    setRoster(
      players.map((player, index) => ({
        id: player.id,
        name: player.name,
        colorClass: `c-${effectiveCrayonColor(player.color, index)}`,
        initial: player.name.trim().charAt(0).toUpperCase(),
      })),
    );
    setEntries(result.timeline);
    setLoaded(true);
  }, [gameId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Clear any pending close-unmount when the screen goes away.
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  // Slide-in: mount with the closed transform, add `.open` two frames later.
  useEffect(() => {
    if (!sheetMounted) return;
    setSheetOpen(false);
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setSheetOpen(true));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [sheetMounted]);

  // Focus follows the sheet in.
  useEffect(() => {
    if (!sheetMounted) return;
    sheetRef.current?.focus({ preventScroll: true });
  }, [sheetMounted]);

  /** Open the filter sheet: seed both drafts from the committed sets. */
  function openFilterSheet(opener?: HTMLElement) {
    openerRef.current = opener ?? null;
    window.clearTimeout(closeTimer.current);
    setDraft(new Set(committed));
    setDraftRounds(new Set(committedRounds));
    if (sheetMounted) {
      // Re-tapped while the sheet is closing (mount not yet torn down):
      // slide back in instead of re-triggering the mount effect — the same
      // race-safe shape GameScreen's adjustment card uses.
      setSheetOpen(true);
      return;
    }
    setSheetMounted(true);
  }

  /** Close: slide out, then unmount once the transition has played; focus
   * returns to the pill that opened the dialog. */
  function closeFilterSheet() {
    setSheetOpen(false);
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(
      () => setSheetMounted(false),
      260, // just over --motion-base (240ms)
    );
    openerRef.current?.focus();
    openerRef.current = null;
  }

  // Escape closes the filter sheet; Tab is trapped inside it while open
  // (an aria-modal dialog must not leak focus to the background).
  useEffect(() => {
    if (!sheetMounted) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeFilterSheet();
        return;
      }
      if (event.key !== "Tab") return;
      const sheet = sheetRef.current;
      if (!sheet) return;
      const focusables = Array.from(
        sheet.querySelectorAll<HTMLElement>(
          'button, input, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(
        (el) => !el.hasAttribute("disabled") && el.offsetParent !== null,
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (!sheet.contains(active)) {
        // Focus escaped the dialog — pull it back in.
        event.preventDefault();
        first.focus();
        return;
      }
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sheetMounted]);

  function toggleDraft(playerId: string) {
    setDraft((prev) => {
      const next = new Set(prev);
      if (next.has(playerId)) next.delete(playerId);
      else next.add(playerId);
      return next;
    });
  }

  function toggleDraftRound(round: number) {
    setDraftRounds((prev) => {
      const next = new Set(prev);
      if (next.has(round)) next.delete(round);
      else next.add(round);
      return next;
    });
  }

  /** Apply commits both drafts and closes the sheet. */
  function applyFilter() {
    setCommitted(new Set(draft));
    setCommittedRounds(new Set(draftRounds));
    closeFilterSheet();
  }

  /** Strip removal: drop one player from the committed set immediately
   * (no confirmation); the whole chip is the tap target. */
  function removeFromFilter(playerId: string) {
    setCommitted((prev) => {
      const next = new Set(prev);
      next.delete(playerId);
      return next;
    });
  }

  /** Strip removal for a round chip (same immediate-removal semantics). */
  function removeFromRoundFilter(round: number) {
    setCommittedRounds((prev) => {
      const next = new Set(prev);
      next.delete(round);
      return next;
    });
  }

  if (!loaded) return <main className="screen">Loading…</main>;

  const rosterById = new Map(roster.map((entry) => [entry.id, entry]));
  // Rounds present in the log (legacy events → Round 1), ascending — the
  // filter chips' source of truth. Round chrome (group headers) appears only
  // once ≥2 rounds exist; unused games stay visually flat on Round 1.
  const roundSet = new Set<number>();
  for (const { event } of entries) roundSet.add(event.round ?? 1);
  const availableRounds = Array.from(roundSet).sort((a, b) => a - b);
  const grouped = availableRounds.length >= 2;

  // Display projection (D-22 + D-23): annotate FIRST — cross-round undo
  // pairing runs against the ENTIRE log — then AND the player and round
  // filters (empty set = that dimension unfiltered), then group. Empty
  // selection = full timeline; totalAfter values come from the FULL replay
  // and are never recomputed over the subset.
  const annotated = annotateTimeline(entries);
  const visibleEntries = filterTimelineByRounds(
    filterTimelineByPlayers(annotated, committed),
    committedRounds,
  );
  const committedCount = committed.size + committedRounds.size;
  const hasFilter = committedCount > 0;

  // Display order: newest-first. Grouped: groups newest-round-first, events
  // newest-first within a group (groupTimelineByRound); zero-entry groups
  // are never produced. Flat: reverse the chronological replay order for
  // rendering only. Each card still shows its chronological running total
  // (totalAfter from the FULL replay); the count hints are order-independent.
  const roundGroups = groupTimelineByRound(visibleEntries);
  const displayEntries = [...visibleEntries].reverse();

  // In-sheet hint reflects the DRAFT while open (what Apply would commit).
  // No dimension selected = today's format ("N players · M events");
  // otherwise dimension-aware ("1 player · 1 round · 3 events").
  const draftEmpty = draft.size === 0 && draftRounds.size === 0;
  const draftHint = draftEmpty
    ? dimensionHint(roster.length, 0, entries.length)
    : dimensionHint(
        draft.size,
        draftRounds.size,
        filterTimelineByRounds(
          filterTimelineByPlayers(annotated, draft),
          draftRounds,
        ).length,
      );

  /** One event card — shared by flat and grouped rendering. */
  function renderEventCard(entry: AnnotatedTimelineEntry) {
    const { event, totalAfter } = entry;
    const person = rosterById.get(event.player_id);
    return (
      <li
        key={event.id}
        data-testid={`event-item-${event.seq}`}
        data-player={event.player_id}
        data-round={event.round ?? 1}
        className="card history-item"
      >
        <div className="history-head">
          <span className="player-name">
            {/* Decorative crayon dot (D-22): identity only, no state
                meaning; aria-hidden. Roster colors already resolved
                via effectiveCrayonColor (index-cycle fallback for
                legacy players, same as GameScreen). */}
            <span
              className={`pdot${person ? ` ${person.colorClass}` : ""}`}
              aria-hidden="true"
            />
            {person?.name ?? "Unknown player"}
          </span>
          <span
            data-testid={`event-delta-${event.seq}`}
            className="history-delta"
          >
            {event.delta >= 0 ? `+${event.delta}` : event.delta}
          </span>
        </div>
        <div className="history-meta">
          <span
            data-testid={`event-kind-${event.seq}`}
            className="history-kind"
          >
            {event.kind}
            {/* Cross-round undo note (D-23): the undo is stamped into the
                round it was recorded in, with a quiet pointer to the round
                it corrects. Same-round undos carry no note. */}
            {entry.undoneRound != null && (
              <span
                className="xround"
                data-testid={`event-xround-${event.seq}`}
              >
                {" "}
                {`(Round ${entry.undoneRound})`}
              </span>
            )}
          </span>
          <span data-testid={`event-ts-${event.seq}`}>
            {formatEventTime(event.ts)}
          </span>
          {/* Absolute total (starting-score): the replay-derived running
              total plus the game's starting offset — history shows the same
              numbers as the game screen. */}
          <span className="list-item-meta">
            total {startingScore + totalAfter}
          </span>
        </div>
      </li>
    );
  }

  const emptyMessage = hasFilter ? (
    <li className="empty" data-testid="history-filter-empty">
      No events match the selected filters.
    </li>
  ) : (
    <li className="empty" data-testid="history-empty">No events yet.</li>
  );

  return (
    <main className="screen" data-testid="history-view">
      {/* Own top nav (PLAN §5): one tap back to the scoring view — no dead
          end. GameHeader's "←" back button stays on GameScreen, where it is
          correct. */}
      <button
        data-testid="history-back-button"
        className="back"
        onClick={() => navigate(`/game/${gameId}`)}
      >
        ← Back to {gameName ?? "the game"}
      </button>
      <div className="title-row">
        <div className="title-wrap">
          <h1>{gameName ?? "Game"}</h1>
        </div>
        {/* Filter pill + active-count badge (D-22). The badge is a decorative
            overlay; the count is folded into the pill's accessible label
            (review follow-up N1) so screen readers hear it. */}
        <button
          data-testid="filter-button"
          className="filter-btn"
          aria-haspopup="dialog"
          aria-expanded={sheetMounted}
          aria-controls="filter-sheet"
          aria-label={
            committedCount === 0
              ? "Filter events"
              : `Filter events — ${committedCount} active ${committedCount === 1 ? "filter" : "filters"}`
          }
          onClick={(event) => openFilterSheet(event.currentTarget)}
        >
          Filter
          <span
            data-testid="filter-badge"
            className="filter-badge"
            aria-hidden="true"
            hidden={committedCount === 0}
          >
            {committedCount}
          </span>
        </button>
      </div>
      {/* Active-filter strip: pinned between header and timeline, visible
          only when ≥1 filter is committed — players (D-22) and/or rounds
          (D-23). */}
      {hasFilter && (
        <section
          data-testid="filter-strip"
          className="fstrip"
          aria-label="Active filters"
        >
          <div className="fstrip-row">
            {/* One removable chip per committed player, in committed order. */}
            {Array.from(committed).map((playerId) => {
              const person = rosterById.get(playerId);
              if (!person) return null;
              return (
                <button
                  key={person.id}
                  type="button"
                  data-testid={`strip-chip-${person.name}`}
                  className="fchip sel"
                  aria-label={`Remove ${person.name} from filter`}
                  onClick={() => removeFromFilter(person.id)}
                >
                  <span
                    className={`fchip-blob ${person.colorClass}`}
                    aria-hidden="true"
                  >
                    {person.initial}
                  </span>
                  <span>{person.name}</span>
                  <span className="fchip-rm" aria-hidden="true">
                    ✕
                  </span>
                </button>
              );
            })}
            {/* Removable round chips (D-23): ascending, after the player
                chips — the whole chip is the tap target. */}
            {Array.from(committedRounds)
              .sort((a, b) => a - b)
              .map((round) => (
                <button
                  key={round}
                  type="button"
                  data-testid={`strip-chip-round-${round}`}
                  className="fchip sel fchip-round"
                  aria-label={`Remove Round ${round} from filter`}
                  onClick={() => removeFromRoundFilter(round)}
                >
                  <span>Round {round}</span>
                  <span className="fchip-rm" aria-hidden="true">
                    ✕
                  </span>
                </button>
              ))}
            <button
              type="button"
              data-testid="strip-clear"
              className="fstrip-clear"
              aria-label="Clear all filters"
              onClick={() => {
                setCommitted(new Set());
                setCommittedRounds(new Set());
              }}
            >
              Clear ✕
            </button>
          </div>
          <p
            data-testid="strip-hint"
            className="strip-hint"
            aria-live="polite"
          >
            {dimensionHint(
              committed.size,
              committedRounds.size,
              visibleEntries.length,
            )}
          </p>
        </section>
      )}
      {/* Timeline: GROUPED by round when the game has ≥2 rounds (D-23) —
          newest-first groups with sticker headers, events newest-first
          within a group, zero-entry groups omitted under any filter
          combination. Single-round games stay flat (no round chrome). */}
      <div data-testid="event-list" className="timeline">
        {grouped && roundGroups.length > 0 ? (
          roundGroups.map((group) => (
            <section
              key={group.round}
              data-testid={`round-group-${group.round}`}
              className="rgroup"
              aria-label={`Round ${group.round}`}
            >
              <h2 data-testid={`round-header-${group.round}`} className="rhead">
                {roundHeaderLabel(group.round, group.count)}
              </h2>
              <ul className="list">{group.entries.map(renderEventCard)}</ul>
            </section>
          ))
        ) : (
          <ul className="list">
            {!grouped && displayEntries.map(renderEventCard)}
            {visibleEntries.length === 0 && emptyMessage}
          </ul>
        )}
      </div>
      {sheetMounted && (
        <>
          {/* Scrim tap cancels: discards the draft. */}
          <div
            data-testid="filter-scrim"
            className={`scrim${sheetOpen ? " show" : ""}`}
            aria-hidden="true"
            onClick={closeFilterSheet}
          />
          <section
            ref={sheetRef}
            id="filter-sheet"
            tabIndex={-1}
            data-testid="filter-sheet"
            className={`sheet filter-sheet${sheetOpen ? " open" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-label="Filter events"
          >
            <h2 className="sheet-title">Filter</h2>
            <div className="group">
              <span className="field-label" id="filter-players-label">
                Players
              </span>
              <div
                className="chips"
                role="group"
                aria-labelledby="filter-players-label"
              >
                {roster.map((person) => {
                  const on = draft.has(person.id);
                  return (
                    <button
                      key={person.id}
                      type="button"
                      data-testid={`filter-chip-${person.name}`}
                      className={`fchip${on ? " sel" : ""}`}
                      aria-pressed={on}
                      onClick={() => toggleDraft(person.id)}
                    >
                      <span
                        className={`fchip-blob ${person.colorClass}`}
                        aria-hidden="true"
                      >
                        {person.initial}
                      </span>
                      <span>{person.name}</span>
                      <span className="fchip-check" aria-hidden="true">
                        ✓
                      </span>
                    </button>
                  );
                })}
                {roster.length === 0 && (
                  <p className="hint">No players in this game.</p>
                )}
              </div>
            </div>
            {/* Round filter group (D-23 — the reserved spot from D-22 is
                LIVE): multi-select quick-pick chips, AND-ed with the player
                filter. One chip per round present in the log (legacy events
                → R1). */}
            <div className="group">
              <span className="field-label" id="filter-rounds-label">
                Round
              </span>
              <div
                className="chips"
                role="group"
                aria-labelledby="filter-rounds-label"
              >
                {availableRounds.map((round) => {
                  const on = draftRounds.has(round);
                  return (
                    <button
                      key={round}
                      type="button"
                      data-testid={`filter-chip-round-${round}`}
                      className={`fchip fchip-round${on ? " sel" : ""}`}
                      aria-pressed={on}
                      aria-label={`Round ${round}`}
                      onClick={() => toggleDraftRound(round)}
                    >
                      <span>R{round}</span>
                      <span className="fchip-check" aria-hidden="true">
                        ✓
                      </span>
                    </button>
                  );
                })}
                {availableRounds.length === 0 && (
                  <p className="hint">
                    Round chips appear here once scoring begins.
                  </p>
                )}
              </div>
            </div>
            <div className="sheet-meta">
              <p
                data-testid="filter-hint"
                className="hint"
                aria-live="polite"
              >
                {draftHint}
              </p>
            </div>
            <div className="sheet-actions">
              <button
                type="button"
                data-testid="filter-apply"
                className="primary"
                onClick={applyFilter}
              >
                Apply
              </button>
              <button
                type="button"
                data-testid="filter-sheet-clear"
                className="btn-ghost"
                onClick={() => {
                  setDraft(new Set());
                  setDraftRounds(new Set());
                }}
              >
                Clear
              </button>
            </div>
          </section>
        </>
      )}
    </main>
  );
}