import { useCallback, useEffect, useRef, useState } from "react";

import { navigate } from "../router";
import { eventsRepo, gamesRepo, settingsRepo } from "../state/repos";
import { replay } from "../domain/replay";
import { buildCorrectEvent, buildUndoEvent } from "../domain/events";
import {
  QUICK_PICK_INCREMENT_DEFAULTS,
  effectiveQuickPicks,
} from "../domain/quickPick";
import type { Game, Player } from "../db/games";
import type { ScoreEvent } from "../domain/types";
import type { ReplayResult } from "../domain/replay";
import { GameHeader } from "./GameHeader";

interface Props {
  gameId: string;
}

interface RowState {
  player: Player;
  total: number;
}

/** Decorative per-player crayon identity, assigned by stable index cycling
 * (DESIGN.md v1). Never the sole signal of state. */
const CRAYON_CLASSES = ["c-red", "c-blue", "c-green", "c-purple"] as const;

export default function GameScreen({ gameId }: Props) {
  const [loaded, setLoaded] = useState(false);
  const [rows, setRows] = useState<RowState[]>([]);
  const [game, setGame] = useState<Game | undefined>();
  // Quick-pick increments: resolved ONCE on mount (not in refresh(), which
  // re-runs after every mutation) as effectiveQuickPicks(game, appLevel) —
  // the game's own set when valid, else the app-level setting. Defaults are
  // the fallback until loaded.
  const [increments, setIncrements] = useState<number[]>([
    ...QUICK_PICK_INCREMENT_DEFAULTS,
  ]);
  const [lastEventByPlayer, setLastEventByPlayer] = useState<
    Readonly<Record<string, ScoreEvent>>
  >({});
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [finishConfirm, setFinishConfirm] = useState(false);
  const [clampCue, setClampCue] = useState<string | null>(null);
  const loadSeq = useRef(0);
  // Uncontrolled edit input; value read at submit time (same race-safe
  // pattern as the setup screen).
  const editInput = useRef<HTMLInputElement>(null);
  // Rapid-tap guard (code review M1): the ref rejects re-entrant mutations
  // even within the same tick (before React re-renders), while the state
  // disables the mutation controls for the duration of an in-flight append.
  // Together they guarantee every mutation reads a post-refresh snapshot.
  const isMutating = useRef(false);
  const [mutationPending, setMutationPending] = useState(false);

  const refresh = useCallback(async () => {
    const token = ++loadSeq.current;
    const [players, events, row] = await Promise.all([
      gamesRepo.playersForGame(gameId),
      eventsRepo.eventsForGame(gameId),
      gamesRepo.getGame(gameId),
    ]);
    if (token !== loadSeq.current) return; // stale snapshot
    setGame(row);
    // Mark this game active (resume support, task 7). Fire-and-forget:
    // never block rendering on the timestamp write.
    void gamesRepo.touchGame(gameId);
    const result: ReplayResult = replay(events);
    setRows(
      players.map((player) => ({
        player,
        total: result.totals[player.id] ?? 0,
      })),
    );
    const lastByPlayer: Record<string, ScoreEvent> = {};
    for (const { event } of result.timeline) {
      lastByPlayer[event.player_id] = event; // timeline is seq-ordered
    }
    setLastEventByPlayer(lastByPlayer);
    setLoaded(true);
  }, [gameId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Resolve this game's chip values once on mount (plan-review m1): a
  // one-time fetch of BOTH the app-level setting and the game row, resolved
  // via effectiveQuickPicks — not in refresh(), which re-runs after every
  // mutation. Legacy rows without quick_picks fall back to the app level.
  useEffect(() => {
    let cancelled = false;
    void Promise.all([settingsRepo.getQuickPicks(), gamesRepo.getGame(gameId)])
      .then(([appLevel, game]) => {
        if (!cancelled) setIncrements(effectiveQuickPicks(game, appLevel));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [gameId]);

  /** Serialize mutations: while one append is in flight, later calls are
   * dropped (ref guard, same-tick safe) and the controls are disabled, so
   * each mutation always observes a fresh post-refresh snapshot — fast
   * double-taps can no longer double-append, push a total below 0, or
   * compute a `correct` diff against a stale baseline. */
  async function guard(run: () => Promise<void>): Promise<void> {
    if (isMutating.current) return;
    isMutating.current = true;
    setMutationPending(true);
    try {
      await run();
    } finally {
      isMutating.current = false;
      setMutationPending(false);
    }
  }

  /** End the game: lock scoring and drop it out of resume (task 4). */
  async function confirmFinish() {
    await guard(async () => {
      await gamesRepo.finishGame(gameId);
      setFinishConfirm(false);
      await refresh();
    });
  }

  /** Append an event, then re-derive every total from the log. */
  async function append(playerId: string, delta: number) {
    await eventsRepo.append({ game_id: gameId, player_id: playerId, delta, kind: "add" });
    await refresh();
  }

  /** Apply a signed delta (positive chip or negative penalty). Clamp
   * invariant: block with the clamp cue when total + delta < 0 — no event is
   * appended. The −1 button and every chip route through here, so penalties
   * can never push a total below 0 either. */
  async function applyDelta(player: Player, delta: number) {
    await guard(async () => {
      const current = rows.find((r) => r.player.id === player.id)?.total ?? 0;
      if (current + delta < 0) {
        setClampCue(
          `${player.name} only has ${current} — scores can't go below 0.`,
        );
        return;
      }
      await append(player.id, delta);
      setClampCue(null);
    });
  }

  /** Free-form edit: append a `correct` event (signed diff desired−derived)
   * via buildCorrectEvent. Never mutates stored events. */
  async function saveEdit(player: Player) {
    await guard(async () => {
      const raw = editInput.current?.value.trim() ?? "";
      if (editInput.current) editInput.current.value = "";
      setEditingPlayerId(null);
      const desired = Number(raw);
      if (raw === "" || !Number.isInteger(desired)) return;
      if (desired < 0) {
        setClampCue(`${player.name}'s score can't be negative.`);
        return;
      }
      const derivedTotal = rows.find((r) => r.player.id === player.id)?.total ?? 0;
      if (desired === derivedTotal) return; // no-op edit
      await eventsRepo.append(
        buildCorrectEvent(player.id, gameId, derivedTotal, desired),
      );
      await refresh();
      setClampCue(null);
    });
  }

  /** Undo: append a compensating event for the player's latest event of any
   * kind (undo-after-correct cancels the correction). */
  async function undo(player: Player) {
    await guard(async () => {
      const latest = lastEventByPlayer[player.id];
      if (!latest) return;
      await eventsRepo.append(buildUndoEvent(latest));
      await refresh();
      setClampCue(null);
    });
  }

  if (!loaded) return <main className="screen">Loading…</main>;

  const finished = !!game?.finished;

  return (
    <main className="screen" data-testid="scoring-view">
      <GameHeader gameId={gameId} />
      <div className="row game-actions">
        <button
          data-testid="history-button"
          className="history-link"
          onClick={() => navigate(`/game/${gameId}/history`)}
        >
          History
        </button>
        {finished ? (
          <span data-testid="finished-tag" className="finished-tag">
            Finished
          </span>
        ) : finishConfirm ? null : (
          <button
            data-testid="finish-game-button"
            className="danger"
            onClick={() => setFinishConfirm(true)}
          >
            Finish game
          </button>
        )}
      </div>
      {!finished && finishConfirm && (
        <p data-testid="finish-confirm" role="alert" className="confirm-row">
          Finish this game? Scoring will be locked.
          <span className="row">
            <button
              data-testid="confirm-finish-button"
              className="primary"
              onClick={() => void confirmFinish()}
            >
              Confirm finish
            </button>
            <button onClick={() => setFinishConfirm(false)}>Cancel</button>
          </span>
        </p>
      )}
      {clampCue && (
        <p data-testid="clamp-cue" role="status" className="clamp-cue">
          {clampCue}
        </p>
      )}
      <ul data-testid="player-rows" className="list">
        {rows.map(({ player, total }, index) => {
          // Leader = top-scoring player (star + tag; ties mark all leaders).
          const maxTotal = rows.reduce((max, row) => Math.max(max, row.total), 0);
          const isLeader = maxTotal > 0 && total === maxTotal;
          return (
          <li
            key={player.id}
            data-testid={`player-row-${player.name}`}
            className={`card player-card ${CRAYON_CLASSES[index % CRAYON_CLASSES.length]}`}
          >
            <div className="player-head">
              <span className="avatar" aria-hidden="true">
                {player.name.trim().charAt(0).toUpperCase()}
              </span>
              <span className="player-name">{player.name}</span>
              {isLeader && (
                <>
                  <svg
                    className="star"
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    role="img"
                    aria-label="Leading"
                  >
                    <path
                      d="M12 2.5 L14.6 8.6 L21.5 9.2 L16.3 13.7 L18 20.4 L12 16.8 L6 20.4 L7.7 13.7 L2.5 9.2 L9.4 8.6 Z"
                      fill="#ffd43b"
                      stroke="#2b3138"
                      strokeWidth="1.6"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span className="leader-tag">Leader!</span>
                </>
              )}
              <span data-testid={`total-${player.name}`} className="player-total">
                {total}
              </span>
            </div>
            {!finished && (
            <div className="row controls">
              <button
                data-testid={`sub-${player.name}`}
                className="danger"
                disabled={mutationPending}
                aria-label={`Decrease ${player.name}`}
                onClick={() => void applyDelta(player, -1)}
              >
                −
              </button>
              {increments.map((increment) => (
                <button
                  key={increment}
                  data-testid={`chip-${player.name}-${increment}`}
                  className={increment > 0 ? "primary" : "penalty"}
                  disabled={mutationPending}
                  aria-label={
                    increment > 0
                      ? `Add ${increment} to ${player.name}`
                      : `Subtract ${-increment} from ${player.name}`
                  }
                  onClick={() => void applyDelta(player, increment)}
                >
                  {`${increment > 0 ? "+" : ""}${increment}`}
                </button>
              ))}
            </div>)}
            {!finished && (
            <div className="row controls corrections">
              <button
                data-testid={`undo-${player.name}`}
                disabled={mutationPending || !lastEventByPlayer[player.id]}
                aria-label={`Undo ${player.name}'s latest change`}
                onClick={() => void undo(player)}
              >
                Undo
              </button>
              <button
                data-testid={`edit-${player.name}`}
                disabled={mutationPending}
                aria-label={`Edit ${player.name}'s score`}
                onClick={() =>
                  setEditingPlayerId(
                    editingPlayerId === player.id ? null : player.id,
                  )
                }
              >
                Edit
              </button>
            </div>)}
            {!finished && editingPlayerId === player.id && (
              <div className="row">
                <input
                  ref={editInput}
                  data-testid={`edit-input-${player.name}`}
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  placeholder={`Set ${player.name}'s score`}
                  aria-label={`New score for ${player.name}`}
                />
                <button
                  data-testid={`save-edit-${player.name}`}
                  className="primary"
                  disabled={mutationPending}
                  onClick={() => void saveEdit(player)}
                >
                  Save
                </button>
              </div>
            )}
          </li>
          );
        })}
        {rows.length === 0 && <li className="empty">No players in this game.</li>}
      </ul>
    </main>
  );
}
