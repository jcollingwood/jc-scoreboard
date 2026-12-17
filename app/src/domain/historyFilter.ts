// Pure client-side filter for the history timeline (history-player-filter,
// D-22): projects a replayed timeline onto a selected set of player ids.
//
// Contract:
// - Filtering is a DISPLAY projection only — the event log is never touched,
//   and each entry's `totalAfter` (that player's running total over the FULL
//   log) is preserved as-is. Totals are never recomputed over the subset.
// - Empty selection = show all entries (the default view).
// - Unknown ids in the selection are simply ignored (safe against roster
//   drift); a selection matching no events yields an empty list, not an
//   error.
import type { TimelineEntry } from "./replay";

/** Filter a replayed timeline down to entries belonging to the selected
 * players. Returns a new array; the input is never mutated. */
export function filterTimelineByPlayers(
  timeline: readonly TimelineEntry[],
  selectedPlayerIds: ReadonlySet<string>,
): TimelineEntry[] {
  if (selectedPlayerIds.size === 0) return [...timeline];
  return timeline.filter((entry) =>
    selectedPlayerIds.has(entry.event.player_id),
  );
}