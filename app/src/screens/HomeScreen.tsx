import { useCallback, useEffect, useRef, useState } from "react";

import { navigate } from "../router";
import { gamesRepo, settingsRepo } from "../state/repos";
import { QUICK_PICK_INCREMENT_DEFAULTS } from "../domain/quickPick";
import type { Game } from "../db/games";

export default function HomeScreen() {
  const [games, setGames] = useState<Game[] | null>(null);
  const [resumable, setResumable] = useState<Game | null>(null);
  // Quick-picks summary (PLAN §3): read-only chips + Change link into the
  // Settings screen. Defaults are the fallback until the stored value loads
  // once on mount.
  const [quickPicks, setQuickPicks] = useState<number[]>([
    ...QUICK_PICK_INCREMENT_DEFAULTS,
  ]);
  // Which finished game's row is showing its inline delete confirm (task 5).
  const [deleteConfirmName, setDeleteConfirmName] = useState<string | null>(null);

  // Guard against overlapping refreshes resolving out of order.
  const refreshSeq = useRef(0);
  const refresh = useCallback(async () => {
    const token = ++refreshSeq.current;
    const [games, lastStarted] = await Promise.all([
      gamesRepo.listGames(),
      gamesRepo.lastStartedGame(),
    ]);
    if (token === refreshSeq.current) {
      setGames(games);
      setResumable(lastStarted ?? null);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Load the stored quick-pick increments once on mount.
  useEffect(() => {
    let cancelled = false;
    void settingsRepo.getQuickPicks().then((values) => {
      if (!cancelled) setQuickPicks(values);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** Delete a finished game (row + players + events, one transaction). */
  async function confirmDelete(game: Game) {
    await gamesRepo.deleteGame(game.id);
    setDeleteConfirmName(null);
    await refresh();
  }

  return (
    <main className="screen">
      <h1>JC Scoreboard</h1>
      {/* Top menu: stacked cards in portrait; a side-by-side grid in landscape
       * (the wrapper is a plain block outside the landscape media query). */}
      <div className="home-menu">
        <section
          className="card"
          aria-label="Create a game"
          data-testid="new-game-card"
        >
          <button
            data-testid="new-game-button"
            className="primary block"
            onClick={() => navigate("/new")}
          >
            New Game
          </button>
        </section>
        <section
          className="card quick-picks-card"
          aria-label="Quick picks"
          data-testid="quick-picks-card"
        >
          <div className="row">
            <span className="list-item-name">Quick picks</span>
            <span className="row qp-chips">
              {quickPicks.map((value) => (
                <button
                  key={value}
                  data-testid={`qp-chip-${value}`}
                  className="primary qp-chip"
                  disabled
                  aria-label={`Quick pick ${value}`}
                >
                  {value > 0 ? `+${value}` : value}
                </button>
              ))}
            </span>
            <button data-testid="settings-link" onClick={() => navigate("/settings")}>
              Change
            </button>
          </div>
        </section>
        {resumable && (
          <section
            className="card resume-card"
            data-testid="resume-card"
            aria-label="Resume last in-progress game"
          >
            <div className="row">
              <span className="list-item-name">In progress: {resumable.name}</span>
              <button
                data-testid="resume-game-button"
                className="primary"
                onClick={() => navigate(`/game/${resumable.id}`)}
              >
                Resume
              </button>
            </div>
          </section>
        )}
      </div>
      <h2>Saved games</h2>
      <ul data-testid="game-list" className="list">
        {(games ?? []).map((game) => (
          <li key={game.id} className="list-row">
            {/* Legacy unstarted rows open the game screen directly — GameScreen
             * renders players + scoring regardless of the flag; no setup route. */}
            <button
              data-testid={`game-item-${game.name}`}
              className="list-item"
              onClick={() => navigate(`/game/${game.id}`)}
            >
              <span className="list-item-name">{game.name}</span>
              <span className="list-item-meta">
                {game.finished ? "Finished" : game.started ? "In progress" : "Setup"}
              </span>
            </button>
            {game.finished &&
              (deleteConfirmName === game.name ? (
                <div data-testid={`delete-confirm-${game.name}`} className="confirm-row">
                  <span>Delete {game.name} and its history? This can't be undone.</span>
                  <span className="row">
                    <button
                      data-testid={`confirm-delete-${game.name}`}
                      className="primary"
                      onClick={() => void confirmDelete(game)}
                    >
                      Confirm delete
                    </button>
                    <button onClick={() => setDeleteConfirmName(null)}>Cancel</button>
                  </span>
                </div>
              ) : (
                <button
                  data-testid={`delete-${game.name}`}
                  className="danger"
                  aria-label={`Delete ${game.name}`}
                  onClick={() => setDeleteConfirmName(game.name)}
                >
                  Delete
                </button>
              ))}
          </li>
        ))}
        {games?.length === 0 && <li className="empty">No games yet.</li>}
      </ul>
    </main>
  );
}
