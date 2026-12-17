import { useCallback, useEffect, useRef, useState } from "react";

import { navigate } from "../router";
import { eventsRepo, gamesRepo } from "../state/repos";
import { replay } from "../domain/replay";
import { filterTimelineByPlayers } from "../domain/historyFilter";
import { effectiveCrayonColor } from "../domain/gameConfig";
import { formatEventTime } from "../domain/timeFormat";
import type { ReplayResult, TimelineEntry } from "../domain/replay";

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

/** Plural-aware result hint: "N players · M events" (D-22). */
function resultHint(playerCount: number, eventCount: number): string {
  return `${playerCount} ${playerCount === 1 ? "player" : "players"} · ${eventCount} ${eventCount === 1 ? "event" : "events"}`;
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
  // Committed filter set (drives timeline + badge + strip); empty = all.
  const [committed, setCommitted] = useState<ReadonlySet<string>>(new Set());
  // Sheet draft — chips edit this; Apply commits, Clear resets it.
  const [draft, setDraft] = useState<ReadonlySet<string>>(new Set());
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

  /** Open the filter sheet: seed the draft from the committed set. */
  function openFilterSheet(opener?: HTMLElement) {
    openerRef.current = opener ?? null;
    window.clearTimeout(closeTimer.current);
    setDraft(new Set(committed));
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

  /** Apply commits the draft and closes the sheet. */
  function applyFilter() {
    setCommitted(new Set(draft));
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

  if (!loaded) return <main className="screen">Loading…</main>;

  const rosterById = new Map(roster.map((entry) => [entry.id, entry]));
  // Default (no selection) = full timeline; otherwise the pure client-side
  // projection — totalAfter values come from the FULL replay and are never
  // recomputed over the subset.
  const visibleEntries =
    committed.size === 0
      ? entries
      : filterTimelineByPlayers(entries, committed);

  // Display order: newest-first — reverse the chronological replay order for
  // rendering only. Each card still shows its chronological running total
  // (totalAfter from the FULL replay); the count hints are order-independent.
  const displayEntries = [...visibleEntries].reverse();

  // In-sheet hint reflects the DRAFT while open (what Apply would commit);
  // an empty draft means "show all".
  const draftPlayers = draft.size === 0 ? roster.length : draft.size;
  const draftEvents =
    draft.size === 0
      ? entries.length
      : filterTimelineByPlayers(entries, draft).length;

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
            committed.size === 0
              ? "Filter events"
              : `Filter events — ${committed.size} active ${committed.size === 1 ? "filter" : "filters"}`
          }
          onClick={(event) => openFilterSheet(event.currentTarget)}
        >
          Filter
          <span
            data-testid="filter-badge"
            className="filter-badge"
            aria-hidden="true"
            hidden={committed.size === 0}
          >
            {committed.size}
          </span>
        </button>
      </div>
      {/* Active-filter strip: pinned between header and timeline, visible
          only when ≥1 player is committed (D-22). */}
      {committed.size > 0 && (
        <section
          data-testid="filter-strip"
          className="fstrip"
          aria-label="Active player filters"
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
            <button
              type="button"
              data-testid="strip-clear"
              className="fstrip-clear"
              aria-label="Clear player filters"
              onClick={() => setCommitted(new Set())}
            >
              Clear ✕
            </button>
          </div>
          <p
            data-testid="strip-hint"
            className="strip-hint"
            aria-live="polite"
          >
            {resultHint(committed.size, visibleEntries.length)}
          </p>
        </section>
      )}
      <ul data-testid="event-list" className="list">
        {displayEntries.map(({ event, totalAfter }) => {
          const person = rosterById.get(event.player_id);
          return (
            <li
              key={event.id}
              data-testid={`event-item-${event.seq}`}
              data-player={event.player_id}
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
                <span data-testid={`event-kind-${event.seq}`} className="history-kind">
                  {event.kind}
                </span>
                <span data-testid={`event-ts-${event.seq}`}>
                  {formatEventTime(event.ts)}
                </span>
                <span className="list-item-meta">
                  total {totalAfter}
                </span>
              </div>
            </li>
          );
        })}
        {visibleEntries.length === 0 &&
          (committed.size === 0 ? (
            <li className="empty" data-testid="history-empty">
              No events yet.
            </li>
          ) : (
            // Selection with no events (e.g. a player who never scored) —
            // a message, not a blank list.
            <li className="empty" data-testid="history-filter-empty">
              No events match the selected players.
            </li>
          ))}
      </ul>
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
            {/* Reserved second filter group (D-22): non-interactive
                placeholder so the Round dimension slots in later without
                layout rework. Round filtering is out of scope here. */}
            <div className="group" aria-label="Round (reserved)">
              <span className="field-label">Round</span>
              <div className="chips">
                <span className="fchip soon" aria-disabled="true">
                  Round — soon
                </span>
              </div>
              <p className="hint">
                A second filter group is coming later — this spot is reserved
                for it.
              </p>
            </div>
            <div className="sheet-meta">
              <p
                data-testid="filter-hint"
                className="hint"
                aria-live="polite"
              >
                {resultHint(draftPlayers, draftEvents)}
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
                onClick={() => setDraft(new Set())}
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