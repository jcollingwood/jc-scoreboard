import { useCallback, useEffect, useRef, useState } from "react";

import { navigate } from "../router";
import { gamesRepo } from "../state/repos";
import type { Game, Player } from "../db/games";

interface Props {
  gameId: string;
}

export default function SetupScreen({ gameId }: Props) {
  const [game, setGame] = useState<Game | undefined>();
  const [players, setPlayers] = useState<Player[]>([]);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  // Uncontrolled inputs: value is read at submit time so rapid
  // type+click sequences can't race React state updates.
  const newNameInput = useRef<HTMLInputElement>(null);
  const renameInput = useRef<HTMLInputElement>(null);

  // Guard against overlapping refreshes resolving out of order and
  // clobbering newer state with a stale snapshot.
  const refreshSeq = useRef(0);
  const refresh = useCallback(async () => {
    const token = ++refreshSeq.current;
    const [g, ps] = await Promise.all([
      gamesRepo.getGame(gameId),
      gamesRepo.playersForGame(gameId),
    ]);
    if (token !== refreshSeq.current) return;
    setGame(g);
    setPlayers(ps);
  }, [gameId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // A started game has no editable roster; bounce back to the game screen.
  useEffect(() => {
    if (game?.started) navigate(`/game/${gameId}`);
  }, [game, gameId]);

  async function addPlayer() {
    // Capture AND clear synchronously before awaiting, so a fast subsequent
    // fill() can't be wiped by a late clear.
    const trimmed = newNameInput.current?.value.trim() ?? "";
    if (!trimmed) return;
    if (newNameInput.current) newNameInput.current.value = "";
    await gamesRepo.addPlayer(gameId, trimmed);
    await refresh();
  }

  async function saveRename(playerId: string) {
    const trimmed = renameInput.current?.value.trim() ?? "";
    if (trimmed) await gamesRepo.renamePlayer(playerId, trimmed);
    setRenamingId(null);
    await refresh();
  }

  async function removePlayer(playerId: string) {
    await gamesRepo.removePlayer(playerId);
    await refresh();
  }

  async function startGame() {
    if (!game || players.length === 0) return;
    await gamesRepo.setStarted(game.id, true);
    navigate(`/game/${game.id}`);
  }

  if (!game) return <main className="screen">Loading…</main>;

  return (
    <main className="screen">
      <button data-testid="back-button" className="back" onClick={() => navigate("/")}>
        ← Games
      </button>
      <h1 data-testid="setup-title">{game.name}</h1>
      <p className="muted">Add players before the game starts.</p>
      <section className="card" aria-label="Add a player">
        <div className="row">
          <input
            ref={newNameInput}
            data-testid="player-name-input"
            type="text"
            placeholder="Player name"
          />
          <button
            data-testid="add-player-button"
            className="primary"
            onClick={() => void addPlayer()}
          >
            Add
          </button>
        </div>
      </section>
      <h2>Players</h2>
      <ul data-testid="player-list" className="list">
        {players.map((player) => (
          <li key={player.id} data-testid={`player-item-${player.name}`}>
            {renamingId === player.id ? (
              <div className="row">
                <input
                  ref={renameInput}
                  data-testid={`rename-input-${player.name}`}
                  type="text"
                  defaultValue={player.name}
                />
                <button
                  data-testid={`save-rename-${player.name}`}
                  className="primary"
                  onClick={() => void saveRename(player.id)}
                >
                  Save
                </button>
                <button onClick={() => setRenamingId(null)}>Cancel</button>
              </div>
            ) : (
              <div className="row">
                <span className="list-item-name">{player.name}</span>
                <button
                  data-testid={`rename-${player.name}`}
                  onClick={() => setRenamingId(player.id)}
                >
                  Rename
                </button>
                <button
                  data-testid={`remove-${player.name}`}
                  className="danger"
                  onClick={() => void removePlayer(player.id)}
                >
                  Remove
                </button>
              </div>
            )}
          </li>
        ))}
        {players.length === 0 && <li className="empty">No players yet.</li>}
      </ul>
      <button
        data-testid="start-game-button"
        className="primary block"
        disabled={players.length === 0}
        onClick={() => void startGame()}
      >
        Start game
      </button>
    </main>
  );
}
