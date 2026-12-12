import { useCallback, useEffect, useRef, useState } from "react";

import { navigate } from "../router";
import { gamesRepo, settingsRepo } from "../state/repos";
import { parseQuickPicks, QUICK_PICK_INCREMENT_DEFAULTS } from "../domain/quickPick";
import type { Game } from "../db/games";

export default function HomeScreen() {
  const [games, setGames] = useState<Game[] | null>(null);
  const [resumable, setResumable] = useState<Game | null>(null);
  // Quick-picks setting (task 6): current values + edit-mode state. Defaults
  // are the fallback until the stored value loads on mount.
  const [quickPicks, setQuickPicks] = useState<number[]>([
    ...QUICK_PICK_INCREMENT_DEFAULTS,
  ]);
  const [editingQp, setEditingQp] = useState(false);
  const [qpError, setQpError] = useState<string | null>(null);
  // Which finished game's row is showing its inline delete confirm (task 5).
  const [deleteConfirmName, setDeleteConfirmName] = useState<string | null>(null);
  // Uncontrolled: read the value at submit time so rapid type+click can't
  // race React state updates.
  const nameInput = useRef<HTMLInputElement>(null);
  const qpInput = useRef<HTMLInputElement>(null);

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

  async function createGame() {
    // Capture AND clear synchronously before awaiting.
    const trimmed = nameInput.current?.value.trim() ?? "";
    if (!trimmed) return;
    if (nameInput.current) nameInput.current.value = "";
    const game = await gamesRepo.createGame(trimmed);
    await refresh();
    navigate(`/game/${game.id}/setup`);
  }

  /** Save quick picks: parse + validate; on failure show the inline cue and
   * stay in edit mode (old value untouched); on success persist + close. */
  async function saveQuickPicks() {
    const raw = qpInput.current?.value ?? "";
    const parsed = parseQuickPicks(raw);
    if (!parsed.ok) {
      setQpError(parsed.error);
      return;
    }
    await settingsRepo.setQuickPicks(parsed.values);
    setQuickPicks(parsed.values);
    setEditingQp(false);
    setQpError(null);
  }

  function cancelQuickPicks() {
    setEditingQp(false);
    setQpError(null);
  }

  /** Delete a finished game (row + players + events, one transaction). */
  async function confirmDelete(game: Game) {
    await gamesRepo.deleteGame(game.id);
    setDeleteConfirmName(null);
    await refresh();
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
      <section className="card quick-picks-card" aria-label="Quick picks">
        <div className="row">
          <span className="list-item-name">Quick picks</span>
          {editingQp ? null : (
            <>
              <span className="row qp-chips">
                {quickPicks.map((value) => (
                  <button
                    key={value}
                    data-testid={`qp-chip-${value}`}
                    className="primary qp-chip"
                    disabled
                    aria-label={`Quick pick ${value}`}
                  >
                    +{value}
                  </button>
                ))}
              </span>
              <button
                data-testid="edit-quick-picks-button"
                onClick={() => setEditingQp(true)}
              >
                Edit
              </button>
            </>
          )}
        </div>
        {editingQp && (
          <>
            <div className="row">
              <input
                ref={qpInput}
                data-testid="quick-picks-input"
                type="text"
                placeholder="e.g. 1, 5, 10"
                defaultValue={quickPicks.join(", ")}
                aria-label="Quick pick increments"
              />
              <button
                data-testid="save-quick-picks-button"
                className="primary"
                onClick={() => void saveQuickPicks()}
              >
                Save
              </button>
              <button
                data-testid="cancel-quick-picks-button"
                onClick={cancelQuickPicks}
              >
                Cancel
              </button>
            </div>
            {qpError && (
              <p data-testid="quick-picks-error" role="alert" className="clamp-cue">
                {qpError}
              </p>
            )}
          </>
        )}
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
          <li key={game.id} className="list-row">
            <button
              data-testid={`game-item-${game.name}`}
              className="list-item"
              onClick={() =>
                navigate(game.started ? `/game/${game.id}` : `/game/${game.id}/setup`)
              }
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
