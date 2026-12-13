import { useEffect, useRef, useState } from "react";

import { navigate } from "../router";
import { gamesRepo, settingsRepo } from "../state/repos";
import { PickSelector } from "../components/PickSelector";

/** A draft player before Start: no game row exists until createStartedGame. */
interface DraftPlayer {
  id: string;
  name: string;
}

/** Dedicated New Game page (PLAN §1): Name → Quick picks → Players → Start,
 * one atomic creation point. Drafts are ephemeral — a reload loses them and
 * no game row exists until Start is tapped. */
export default function NewGameScreen() {
  const [name, setName] = useState("");
  // Quick-picks draft: seeded ONCE on mount from the app-level default — an
  // untouched draft equals today's behavior (app default). Null until loaded.
  const [picks, setPicks] = useState<number[] | null>(null);
  const [players, setPlayers] = useState<DraftPlayer[]>([]);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  // Shown when createStartedGame rejects — the only creation path must not
  // fail silently.
  const [startError, setStartError] = useState<string | null>(null);
  // Uncontrolled inputs: value is read at submit time so rapid
  // type+click sequences can't race React state updates.
  const newNameInput = useRef<HTMLInputElement>(null);
  const renameInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    void settingsRepo.getQuickPicks().then((values) => {
      if (!cancelled) setPicks(values);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function addPlayer() {
    // Capture AND clear synchronously before any state update, so a fast
    // subsequent fill() can't be wiped by a late clear.
    const trimmed = newNameInput.current?.value.trim() ?? "";
    if (!trimmed) return;
    if (newNameInput.current) newNameInput.current.value = "";
    setPlayers((prev) => [...prev, { id: crypto.randomUUID(), name: trimmed }]);
  }

  function saveRename(playerId: string) {
    const trimmed = renameInput.current?.value.trim() ?? "";
    if (trimmed) {
      setPlayers((prev) =>
        prev.map((p) => (p.id === playerId ? { ...p, name: trimmed } : p)),
      );
    }
    setRenamingId(null);
  }

  function removePlayer(playerId: string) {
    setPlayers((prev) => prev.filter((p) => p.id !== playerId));
    if (renamingId === playerId) setRenamingId(null);
  }

  // Union of the two old guards: non-empty name (Home's create card) AND at
  // least one player (SetupScreen).
  const canStart = name.trim() !== "" && players.length > 0;

  async function startGame() {
    if (!canStart || !picks) return;
    try {
      const game = await gamesRepo.createStartedGame(
        name.trim(),
        picks,
        players.map((p) => p.name),
      );
      navigate(`/game/${game.id}`);
    } catch (error) {
      // This is the only creation path — surface a cue instead of an
      // unobserved rejection that leaves the user stuck on the form.
      setStartError(
        error instanceof Error ? error.message : "Could not start the game",
      );
    }
  }

  if (picks === null) return <main className="screen">Loading…</main>;

  return (
    <main className="screen" data-testid="new-game-screen">
      <button data-testid="back-button" className="back" onClick={() => navigate("/")}>
        ← Games
      </button>
      <h1>New game</h1>
      <section className="card" aria-label="Game name">
        {startError && (
          <p data-testid="start-error" role="alert" className="clamp-cue">
            {startError}
          </p>
        )}
        <label htmlFor="new-game-name-input">Name</label>
        <input
          id="new-game-name-input"
          data-testid="new-game-name-input"
          type="text"
          placeholder="Game name"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </section>
      <section className="card" data-testid="new-game-picks-card" aria-label="Quick picks">
        <PickSelector label="Quick picks" value={picks} onChange={setPicks} />
      </section>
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
            onClick={addPlayer}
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
                  onClick={() => saveRename(player.id)}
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
                  onClick={() => removePlayer(player.id)}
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
        disabled={!canStart}
        onClick={() => void startGame()}
      >
        Start game
      </button>
    </main>
  );
}
