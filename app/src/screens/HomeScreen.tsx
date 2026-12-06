import { useCallback, useEffect, useRef, useState } from "react";

import { navigate } from "../router";
import { gamesRepo } from "../state/repos";
import type { Game } from "../db/games";

export default function HomeScreen() {
  const [games, setGames] = useState<Game[] | null>(null);
  const [resumable, setResumable] = useState<Game | null>(null);
  // Uncontrolled: read the value at submit time so rapid type+click can't
  // race React state updates.
  const nameInput = useRef<HTMLInputElement>(null);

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

  async function createGame() {
    // Capture AND clear synchronously before awaiting.
    const trimmed = nameInput.current?.value.trim() ?? "";
    if (!trimmed) return;
    if (nameInput.current) nameInput.current.value = "";
    const game = await gamesRepo.createGame(trimmed);
    await refresh();
    navigate(`/game/${game.id}/setup`);
  }

  return (
    <main className="screen">
      <h1>JC Scoreboard</h1>
      <section className="card" aria-label="Create a game">
        <label htmlFor="new-game-input">New game</label>
        <div className="row">
          <input
            id="new-game-input"
            ref={nameInput}
            data-testid="new-game-input"
            type="text"
            placeholder="Game name"
          />
          <button
            data-testid="create-game-button"
            className="primary"
            onClick={() => void createGame()}
          >
            Create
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
      <h2>Saved games</h2>
      <ul data-testid="game-list" className="list">
        {(games ?? []).map((game) => (
          <li key={game.id}>
            <button
              data-testid={`game-item-${game.name}`}
              className="list-item"
              onClick={() =>
                navigate(game.started ? `/game/${game.id}` : `/game/${game.id}/setup`)
              }
            >
              <span className="list-item-name">{game.name}</span>
              <span className="list-item-meta">
                {game.started ? "In progress" : "Setup"}
              </span>
            </button>
          </li>
        ))}
        {games?.length === 0 && <li className="empty">No games yet.</li>}
      </ul>
    </main>
  );
}
