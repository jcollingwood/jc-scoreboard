import { useCallback, useEffect, useRef, useState } from "react";

import { navigate } from "../router";
import { gamesRepo } from "../state/repos";
import type { Game } from "../db/games";

export default function HomeScreen() {
  const [games, setGames] = useState<Game[] | null>(null);
  const [resumable, setResumable] = useState<Game | null>(null);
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
        {/* Game templates entry (D-25 option A, prototype 05): a peer menu
            row — the WHOLE row is the tap surface (label left, muted caret
            right). Second card in the stack: management is a utility, not a
            per-game action, and the stateful Resume card stays last. Task 6
            removes the quick-picks card below, leaving this as card #2. */}
        <button
          className="card tentry"
          data-testid="templates-entry"
          aria-label="Game templates — manage the template library"
          onClick={() => navigate("/templates")}
        >
          <span className="row-name">Game templates</span>
          <span className="caret" aria-hidden="true">
            ▾
          </span>
        </button>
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
