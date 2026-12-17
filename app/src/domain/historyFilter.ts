// Pure client-side projections for the history timeline (history-player-filter,
// D-22; rounds, D-23): filters a replayed timeline onto a selected set of
// player ids and/or rounds, annotates cross-round undos, and groups the
// result by round for the grouped history UI.
//
// Contract:
// - Filtering is a DISPLAY projection only — the event log is never touched,
//   and each entry's `totalAfter` (that player's running total over the FULL
//   log) is preserved as-is. Totals are never recomputed over the subset.
// - Empty selection = show all entries (the default view).
// - Unknown ids/rounds in the selection are simply ignored (safe against
//   roster drift); a selection matching no events yields an empty list, not
//   an error.
// - Filters never mutate the input and compose in any order (AND semantics).
//   Annotations from `annotateTimeline` ride through filters unchanged —
//   annotate BEFORE filtering, against the ENTIRE log, so a cross-round
//   undo's "(Round N)" note stays visible even when the undone event's own
//   round is filtered out of the view.
// - Events without a `round` are Round 1 everywhere (legacy fallback).
import type { ScoreEvent } from "./types";
import type { TimelineEntry } from "./replay";

/** A timeline entry plus cross-round undo note data (D-23). */
export interface AnnotatedTimelineEntry extends TimelineEntry {
  /** The effective round of the event this undo compensates — the player's
   * latest prior event in the full log — present ONLY when that differs from
   * the round the undo was recorded in (a cross-round undo). The history UI
   * renders this as the "(Round N)" note. Undefined for same-round undos,
   * non-undo events, and undos with no pairable prior event. */
  undoneRound?: number;
}

/** Effective round of an event: legacy events without `round` are Round 1. */
function effectiveRound(event: ScoreEvent): number {
  return event.round ?? 1;
}

/** Annotate a replayed timeline with cross-round undo note data (D-23).
 *
 * Each `undo` is paired with the SAME player's latest prior event in the
 * timeline, any kind (add, correct, or a prior undo). If the paired event
 * belongs to a different round than the undo was recorded in, the entry
 * gets `undoneRound` = the paired event's effective round (legacy → 1) —
 * the "(Round N)" note for the history UI. Same-round undos carry no note.
 *
 * Run this BEFORE any filtering, against the ENTIRE log: pairing is against
 * the full log, and filters preserve annotations unchanged, so the note
 * survives even when the undone event is filtered out of the view.
 *
 * Pure: the input is never mutated. Entries without a note are returned by
 * reference; entries with one are new objects sharing the same `event`
 * reference and `totalAfter`. */
export function annotateTimeline(
  timeline: readonly TimelineEntry[],
): AnnotatedTimelineEntry[] {
  const latestByPlayer = new Map<string, TimelineEntry>();
  return timeline.map((entry) => {
    const previous = latestByPlayer.get(entry.event.player_id);
    latestByPlayer.set(entry.event.player_id, entry);
    if (entry.event.kind !== "undo" || !previous) return entry;
    const undoneRound = effectiveRound(previous.event);
    if (undoneRound === effectiveRound(entry.event)) return entry;
    return { ...entry, undoneRound };
  });
}

/** Filter a replayed timeline down to entries belonging to the selected
 * players. Returns a new array; the input is never mutated. Annotations
 * (see `annotateTimeline`) ride through unchanged. */
export function filterTimelineByPlayers<T extends TimelineEntry>(
  timeline: readonly T[],
  selectedPlayerIds: ReadonlySet<string>,
): T[] {
  if (selectedPlayerIds.size === 0) return [...timeline];
  return timeline.filter((entry) =>
    selectedPlayerIds.has(entry.event.player_id),
  );
}

/** Filter a replayed timeline down to entries recorded in the selected
 * rounds (D-23). Empty selection = all entries; unknown rounds simply match
 * nothing; events without `round` count as Round 1 (legacy fallback).
 * Returns a new array; the input is never mutated. Annotations (see
 * `annotateTimeline`) ride through unchanged. */
export function filterTimelineByRounds<T extends TimelineEntry>(
  timeline: readonly T[],
  selectedRounds: ReadonlySet<number>,
): T[] {
  if (selectedRounds.size === 0) return [...timeline];
  return timeline.filter((entry) =>
    selectedRounds.has(effectiveRound(entry.event)),
  );
}

/** One round's group in the grouped history timeline: the round label, the
 * count of visible entries (the "M" in the "Round N · M events" header),
 * and the group's entries, NEWEST FIRST. Groups with zero visible entries
 * are never produced — filtering a round's entries away simply drops the
 * group. */
export interface RoundGroup<T extends TimelineEntry = TimelineEntry> {
  /** The round label; events without `round` group under 1 (legacy). */
  round: number;
  /** Number of visible entries in this group. */
  count: number;
  /** Visible entries, newest first. */
  entries: T[];
}

/** Group a (possibly filtered) replayed timeline by round for the grouped
 * history UI: newest-first groups, events newest-first within each group,
 * per-group counts. Events without `round` group under Round 1 (legacy
 * fallback). Pure: the input is never mutated. */
export function groupTimelineByRound<T extends TimelineEntry>(
  timeline: readonly T[],
): RoundGroup<T>[] {
  const byRound = new Map<number, T[]>();
  for (const entry of timeline) {
    const round = effectiveRound(entry.event);
    const group = byRound.get(round);
    if (group) group.push(entry);
    else byRound.set(round, [entry]);
  }
  const groups: RoundGroup<T>[] = [];
  for (const [round, entries] of byRound) {
    groups.push({
      round,
      count: entries.length,
      entries: [...entries].reverse(),
    });
  }
  groups.sort((a, b) => b.round - a.round);
  return groups;
}