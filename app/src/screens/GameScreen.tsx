import { useCallback, useEffect, useRef, useState } from "react";

import { navigate } from "../router";
import { eventsRepo, gamesRepo, settingsRepo } from "../state/repos";
import { replay } from "../domain/replay";
import { buildCorrectEvent, buildUndoEvent } from "../domain/events";
import {
  QUICK_PICK_INCREMENT_DEFAULTS,
  effectiveQuickPicks,
} from "../domain/quickPick";
import {
  effectiveCrayonColor,
  effectiveLeaderRule,
} from "../domain/gameConfig";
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

/** Leader mark (star + tag) for the adjustment-card header. Grid cards use
 * the avatar-corner StarBadge instead — cards carry no leader text (D-19). */
function LeaderMark() {
  return (
    <>
      <svg
        className="star"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        role="img"
        aria-label="Leading"
      >
        <path
          d="M12 2.5 L14.6 8.6 L21.5 9.2 L16.3 13.7 L18 20.4 L12 16.8 L6 20.4 L7.7 13.7 L2.5 9.2 L9.4 8.6 Z"
          stroke="#2b3138"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
      <span className="leader-tag">Leader!</span>
    </>
  );
}

/** Leader star sticker badge (D-19): 20px, rotated 12°, soft drop shadow,
 * --star fill via CSS — pinned to the leader card's avatar corner. Cards
 * carry no leader text; the tag survives only in the sheet header. */
function StarBadge() {
  return (
    <svg
      className="star-badge"
      data-testid="star-badge"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      role="img"
      aria-label="Leading"
    >
      <path
        d="M12 2.5 L14.6 8.6 L21.5 9.2 L16.3 13.7 L18 20.4 L12 16.8 L6 20.4 L7.7 13.7 L2.5 9.2 L9.4 8.6 Z"
        stroke="#2b3138"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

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
  // Adjustment card (responsive-scoring): which player's sheet is open, and
  // whether it has slid in yet. The sheet mounts without `.open`, then gains
  // it on a later frame so the CSS transition actually runs.
  const [sheetPlayerId, setSheetPlayerId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);
  const sheetRef = useRef<HTMLElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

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

  // Slide-in: the sheet mounts with its closed transform; add `.open` two
  // frames later so the transition has a starting style to animate from.
  useEffect(() => {
    if (sheetPlayerId == null) return;
    setSheetOpen(false);
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setSheetOpen(true));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [sheetPlayerId]);

  // Clear any pending close-unmount when the screen goes away.
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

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

  /** Open a player's adjustment card (fresh mount → slide in via effect).
   * `opener` is the card button that opened it; focus returns there on close. */
  function openSheet(player: Player, opener?: HTMLElement) {
    openerRef.current = opener ?? null;
    window.clearTimeout(closeTimer.current);
    setEditingPlayerId(null);
    setClampCue(null);
    if (sheetPlayerId === player.id) {
      // Same player re-tapped while the card is closing: slide back in.
      setSheetOpen(true);
      return;
    }
    setSheetPlayerId(player.id);
  }

  /** Close: slide out, then unmount once the transition has played. */
  function closeSheet() {
    setSheetOpen(false);
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(
      () => setSheetPlayerId(null),
      260, // just over --motion-base (240ms)
    );
    // Return focus to the card that opened the dialog.
    openerRef.current?.focus();
    openerRef.current = null;
  }

  // Move focus into the dialog when it opens (focus follows the sheet in).
  useEffect(() => {
    if (sheetPlayerId == null) return;
    sheetRef.current?.focus({ preventScroll: true });
  }, [sheetPlayerId]);

  // Focus the edit input as soon as the edit row opens (keyboard-first).
  useEffect(() => {
    if (editingPlayerId == null) return;
    editInput.current?.focus();
  }, [editingPlayerId]);

  // Escape closes the adjustment card; Tab is trapped inside it while open
  // (an aria-modal dialog must not leak focus to the background).
  useEffect(() => {
    if (sheetPlayerId == null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeSheet();
        return;
      }
      if (event.key !== "Tab") return;
      const sheet = sheetRef.current;
      if (!sheet) return;
      const focusables = Array.from(
        sheet.querySelectorAll<HTMLElement>(
          'button, input, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(
        (el) => !el.hasAttribute("disabled") && el.offsetParent !== null,
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (!sheet.contains(active)) {
        // Focus escaped the dialog — pull it back in.
        event.preventDefault();
        first.focus();
        return;
      }
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sheetPlayerId]);

  if (!loaded) return <main className="screen">Loading…</main>;

  const finished = !!game?.finished;
  // Leader rule (game-config): written once at creation — Classic stores
  // "high", Custom stores the chosen rule; legacy rows resolve to "high".
  // Ties mark EVERY tied player (as today); "off" hides the mark entirely.
  // The mark only appears once someone has scored, so a fresh 0-0 game has
  // no leader under either high or low. "Scored" is rule-relative: a
  // positive total under high, but under low a NEGATIVE total also counts —
  // otherwise an all-non-positive game would mark nobody.
  const leaderRule = effectiveLeaderRule(game);
  const totals = rows.map((row) => row.total);
  const maxTotal = totals.length > 0 ? Math.max(...totals) : 0;
  const minTotal = totals.length > 0 ? Math.min(...totals) : 0;
  const leaderIds = new Set<string>();
  const someoneScored =
    leaderRule === "low" ? maxTotal > 0 || minTotal < 0 : maxTotal > 0;
  if (leaderRule !== "off" && someoneScored) {
    const targetTotal = leaderRule === "high" ? maxTotal : minTotal;
    for (const row of rows) {
      if (row.total === targetTotal) leaderIds.add(row.player.id);
    }
  }
  const sheetIndex = rows.findIndex((r) => r.player.id === sheetPlayerId);
  const sheetRow = sheetIndex >= 0 ? rows[sheetIndex] : undefined;
  const sheetPlayer = sheetRow?.player;
  const sheetLeader = sheetPlayer != null && leaderIds.has(sheetPlayer.id);
  // Stored crayon per player (game-config); legacy players fall back to the
  // index-cycle color they would have received before colors were choosable.
  const sheetColorClass = sheetPlayer
    ? `c-${effectiveCrayonColor(sheetPlayer.color, sheetIndex)}`
    : "";

  return (
    <main className="screen scoring-screen" data-testid="scoring-view">
      <GameHeader gameId={gameId}>
        <button
          data-testid="history-button"
          className="hbtn"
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
            className="hbtn danger"
            onClick={() => setFinishConfirm(true)}
          >
            Finish game
          </button>
        )}
      </GameHeader>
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
      <div
        data-testid="player-rows"
        className="player-grid"
        role="group"
        aria-label="Players — tap a card to adjust their score"
      >
        {rows.map(({ player, total }, index) => {
          // Leader membership follows the game's leader rule (star badge on
          // the avatar corner; ties mark all tied players; "off" marks
          // nobody). Cards carry no leader text (D-19).
          const isLeader = leaderIds.has(player.id);
          const initial = player.name.trim().charAt(0).toUpperCase();
          const inner = (
            <>
              <span className="avatar-wrap">
                <span className="avatar" aria-hidden="true">
                  {initial}
                </span>
                {isLeader && <StarBadge />}
              </span>
              <span className="pcard-name">{player.name}</span>
              <span
                data-testid={`total-${player.name}`}
                className="player-total"
              >
                {total}
              </span>
            </>
          );
          return finished ? (
            // Finished: display-only card, no sheet, no interaction.
            <div
              key={player.id}
              data-testid={`player-row-${player.name}`}
              className={`player-card c-${effectiveCrayonColor(player.color, index)}`}
            >
              {inner}
            </div>
          ) : (
            <button
              key={player.id}
              data-testid={`player-row-${player.name}`}
              className={`player-card c-${effectiveCrayonColor(player.color, index)}`}
              aria-haspopup="dialog"
              aria-label={`${player.name}, ${total} points${isLeader ? " — leading" : ""} — adjust score`}
              onClick={(e) => openSheet(player, e.currentTarget)}
            >
              {inner}
            </button>
          );
        })}
        {rows.length === 0 && (
          <p className="empty">No players in this game.</p>
        )}
      </div>
      {!finished && sheetPlayer && (
        <>
          <div
            className={`scrim${sheetOpen ? " show" : ""}`}
            data-testid="sheet-scrim"
            aria-hidden="true"
            onClick={closeSheet}
          />
          <section
            ref={sheetRef}
            tabIndex={-1}
            className={`sheet ${sheetColorClass}${sheetOpen ? " open" : ""}`}
            data-testid="adjust-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={`Adjust ${sheetPlayer.name}'s score`}
          >
            <div className="sheet-head">
              <span className="avatar" aria-hidden="true">
                {sheetPlayer.name.trim().charAt(0).toUpperCase()}
              </span>
              <span className="player-name sheet-name">
                {sheetPlayer.name}
              </span>
              {sheetLeader && <LeaderMark />}
              <button
                data-testid="sheet-done"
                className="sheet-done"
                onClick={closeSheet}
              >
                Done
              </button>
            </div>
            <div className="sheet-score">
              {sheetRow?.total ?? 0}
            </div>
            <div className="sheet-chips">
              <button
                data-testid={`sub-${sheetPlayer.name}`}
                className="chip-sub"
                disabled={mutationPending}
                aria-label={`Decrease ${sheetPlayer.name}`}
                onClick={() => void applyDelta(sheetPlayer, -1)}
              >
                −
              </button>
              {increments.map((increment) => (
                <button
                  key={increment}
                  data-testid={`chip-${sheetPlayer.name}-${increment}`}
                  className={increment > 0 ? "primary" : "penalty"}
                  disabled={mutationPending}
                  aria-label={
                    increment > 0
                      ? `Add ${increment} to ${sheetPlayer.name}`
                      : `Subtract ${-increment} from ${sheetPlayer.name}`
                  }
                  onClick={() => void applyDelta(sheetPlayer, increment)}
                >
                  {`${increment > 0 ? "+" : ""}${increment}`}
                </button>
              ))}
            </div>
            <div className="row corrections">
              <button
                data-testid={`undo-${sheetPlayer.name}`}
                disabled={mutationPending || !lastEventByPlayer[sheetPlayer.id]}
                aria-label={`Undo ${sheetPlayer.name}'s latest change`}
                onClick={() => void undo(sheetPlayer)}
              >
                Undo
              </button>
              <button
                data-testid={`edit-${sheetPlayer.name}`}
                disabled={mutationPending}
                aria-label={`Edit ${sheetPlayer.name}'s score`}
                onClick={() =>
                  setEditingPlayerId(
                    editingPlayerId === sheetPlayer.id ? null : sheetPlayer.id,
                  )
                }
              >
                Edit score
              </button>
            </div>
            {editingPlayerId === sheetPlayer.id && (
              <div className="row sheet-edit">
                <input
                  ref={editInput}
                  data-testid={`edit-input-${sheetPlayer.name}`}
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  placeholder={`Set ${sheetPlayer.name}'s score`}
                  aria-label={`New score for ${sheetPlayer.name}`}
                />
                <button
                  data-testid={`save-edit-${sheetPlayer.name}`}
                  className="primary"
                  disabled={mutationPending}
                  onClick={() => void saveEdit(sheetPlayer)}
                >
                  Save
                </button>
              </div>
            )}
            {clampCue && (
              <p data-testid="clamp-cue" role="status" className="clamp-cue">
                {clampCue}
              </p>
            )}
          </section>
        </>
      )}
    </main>
  );
}