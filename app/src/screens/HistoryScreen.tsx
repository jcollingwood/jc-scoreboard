import { useCallback, useEffect, useRef, useState } from "react";

import { navigate } from "../router";
import { eventsRepo, gamesRepo } from "../state/repos";
import { replay } from "../domain/replay";
import { formatEventTime } from "../domain/timeFormat";
import type { ReplayResult, TimelineEntry } from "../domain/replay";

interface Props {
  gameId: string;
}

/** Chronological event timeline derived from the append-only log via
 * replay (TASKS task 6). Read-only: no mutation surface. */
export default function HistoryScreen({ gameId }: Props) {
  const [loaded, setLoaded] = useState(false);
  const [entries, setEntries] = useState<readonly TimelineEntry[]>([]);
  const [namesById, setNamesById] = useState<Readonly<Record<string, string>>>({});
  const [gameName, setGameName] = useState<string | undefined>();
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
    const map: Record<string, string> = {};
    for (const player of players) map[player.id] = player.name;
    setNamesById(map);
    setEntries(result.timeline);
    setLoaded(true);
  }, [gameId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!loaded) return <main className="screen">Loading…</main>;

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
      <div className="title-wrap">
        <h1>{gameName ?? "Game"}</h1>
      </div>
      <ul data-testid="event-list" className="list">
        {entries.map(({ event, totalAfter }) => (
          <li
            key={event.id}
            data-testid={`event-item-${event.seq}`}
            className="card history-item"
          >
            <div className="history-head">
              <span className="player-name">
                {namesById[event.player_id] ?? "Unknown player"}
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
        ))}
        {entries.length === 0 && (
          <li className="empty" data-testid="history-empty">
            No events yet.
          </li>
        )}
      </ul>
    </main>
  );
}