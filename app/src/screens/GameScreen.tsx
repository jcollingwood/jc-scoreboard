import { useCallback, useEffect, useRef, useState } from "react";

import { navigate } from "../router";
import { eventsRepo, gamesRepo } from "../state/repos";
import { replay } from "../domain/replay";
import { buildCorrectEvent, buildUndoEvent } from "../domain/events";
import {
  QUICK_PICK_INCREMENT_DEFAULTS,
  effectiveQuickPicks,
} from "../domain/quickPick";
import {
  effectiveAllowNegative,
  effectiveCrayonColor,
  effectiveCustomDelta,
  effectiveLeaderRule,
  effectiveStartingScore,
} from "../domain/gameConfig";
import type { Game, Player } from "../db/games";
import type { ScoreEvent } from "../domain/types";
import type { ReplayResult } from "../domain/replay";
import { CustomDeltaPicker } from "../components/CustomDeltaPicker";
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

/** Active recording round (D-23): the game's stored current_round; legacy
 * rows and unknown games resolve to 1 (GamesRepository.getCurrentRound
 * semantics, mirrored in-UI from the already-loaded game row). */
function activeRoundOf(game: Game | undefined): number {
  return game?.current_round ?? 1;
}

function finishedNow(game: Game | undefined): boolean {
  return !!game?.finished;
}

export default function GameScreen({ gameId }: Props) {
  const [loaded, setLoaded] = useState(false);
  const [rows, setRows] = useState<RowState[]>([]);
  const [game, setGame] = useState<Game | undefined>();
  // Negative-scores gate (D-26): resolved from the game row (missing/invalid
  // → ALLOW). When allowed, BOTH clamp paths below are skipped; when off,
  // today's clamp-at-0 behavior and cues are preserved verbatim.
  const allowNegative = effectiveAllowNegative(game);
  // Custom-delta game (D-27, flattened by D-28): resolved from the game row
  // (snapshot at creation). OFF unless the game was created with custom_delta
  // (e.g. the "Free scoring"). When on, the rotary dial renders AUTOMATICALLY
  // in the adjustment sheet — no "+/−" chip toggle anymore.
  const customDeltaEnabled = effectiveCustomDelta(game);
  // Quick-pick increments: resolved ONCE on mount (not in refresh(), which
  // re-runs after every mutation) as effectiveQuickPicks(game, classic) —
  // the game's own set when valid, else the built-in Classic default
  // (D-25: the app-level setting is retired). Defaults are the fallback
  // until loaded.
  const [increments, setIncrements] = useState<number[]>([
    ...QUICK_PICK_INCREMENT_DEFAULTS,
  ]);
  const [lastEventByPlayer, setLastEventByPlayer] = useState<
    Readonly<Record<string, ScoreEvent>>
  >({});
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [clampCue, setClampCue] = useState<string | null>(null);
  // Rounds (D-23): the highest round this game has reached — the latest of
  // the stored current_round and every event's stamped round (legacy events
  // resolve to 1). Rows/jumps are bounded by it; back-recording is
  // activeRound < latestRound. Derived in refresh() alongside the totals.
  const [latestRound, setLatestRound] = useState(1);
  // Leader gate (starting-score, locked D-a): whether anyone has ACTUALLY
  // scored, derived in refresh() from the replay-DERIVED totals (pre-offset)
  // plus the game's leader rule — the starting score can never trigger the
  // mark. The `latestRound` pattern: refresh derives, render consumes.
  const [someoneScored, setSomeoneScored] = useState(false);
  // Game lifecycle sheet (round chip → sheet): mount + slide-in mechanics,
  // the in-sheet two-step End game confirm, and the finished-state lock cue.
  const [roundSheetMounted, setRoundSheetMounted] = useState(false);
  const [roundSheetOpen, setRoundSheetOpen] = useState(false);
  const [roundEndConfirm, setRoundEndConfirm] = useState(false);
  const [lockCue, setLockCue] = useState(false);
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
  // More-options disclosure (D-28): Undo + Edit Score collapse behind a
  // "More options" row, collapsed by default. Reset every time the
  // adjustment sheet opens (see openSheet). The custom-delta dial needs no
  // toggle state anymore — it renders automatically (D-28).
  const [moreOptionsOpen, setMoreOptionsOpen] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);
  const sheetRef = useRef<HTMLElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  // Lifecycle sheet mirrors the adjustment card's sheet refs/timers.
  const roundSheetRef = useRef<HTMLElement | null>(null);
  const roundOpenerRef = useRef<HTMLElement | null>(null);
  const roundCloseTimer = useRef<number | undefined>(undefined);
  // Focus landing spot for the sheet-end transition (M1): when a game ends
  // from the lifecycle sheet the round chip (the sheet opener) unmounts with
  // the finished re-render, so focus would drop to <body>. These move it to
  // the Finished tag instead — on that transition only.
  const finishedTagRef = useRef<HTMLSpanElement>(null);
  const endedFromSheet = useRef(false);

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
    // Latest round reached (D-23): the stored active round or any event's
    // stamped round, whichever is higher (legacy events → round 1). The
    // lifecycle sheet's rows and the back-recording cue derive from it.
    let latest = row?.current_round ?? 1;
    for (const event of events) {
      latest = Math.max(latest, event.round ?? 1);
    }
    setLatestRound(latest);
    const result: ReplayResult = replay(events);
    // Starting score (starting-score): the game's initial value, added to
    // every derived total so RowState.total is the ABSOLUTE score — clamp
    // gates (applyDelta/saveEdit), correction diffs, and undo all keep
    // operating on absolute values unchanged. Legacy rows resolve to 0.
    const startingScore = effectiveStartingScore(row);
    setRows(
      players.map((player) => ({
        player,
        total: startingScore + (result.totals[player.id] ?? 0),
      })),
    );
    // Leader gate (locked D-a): computed over the replay-DERIVED totals
    // (PRE-offset — a zero-event game derives all zeros no matter the
    // starting score), using the existing rule-relative semantics. The
    // empty-totals fallback (0 for both bounds) preserves today's behavior
    // for event-less rosters: result.totals has no keys for players without
    // events, so the derived array is built per roster player.
    const derivedTotals = players.map(
      (player) => result.totals[player.id] ?? 0,
    );
    const maxDerived =
      derivedTotals.length > 0 ? Math.max(...derivedTotals) : 0;
    const minDerived =
      derivedTotals.length > 0 ? Math.min(...derivedTotals) : 0;
    const derivedRule = effectiveLeaderRule(row);
    setSomeoneScored(
      derivedRule === "low"
        ? maxDerived > 0 || minDerived < 0
        : maxDerived > 0,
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
  // one-time fetch of the game row, resolved via effectiveQuickPicks — not
  // in refresh(), which re-runs after every mutation. Legacy rows without
  // quick_picks fall back to the built-in Classic default (D-25).
  useEffect(() => {
    let cancelled = false;
    void gamesRepo
      .getGame(gameId)
      .then((game) => {
        if (!cancelled)
          setIncrements(
            effectiveQuickPicks(game, QUICK_PICK_INCREMENT_DEFAULTS),
          );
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
  useEffect(() => {
    return () => {
      window.clearTimeout(closeTimer.current);
      window.clearTimeout(roundCloseTimer.current);
    };
  }, []);

  // Lifecycle sheet slide-in: mount with the closed transform, add `.open`
  // two frames later (same mechanics as the adjustment card, D-18).
  useEffect(() => {
    if (!roundSheetMounted) return;
    setRoundSheetOpen(false);
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setRoundSheetOpen(true));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [roundSheetMounted]);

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

  /** End the game from the lifecycle sheet's confirm step: lock scoring and
   * drop it out of resume (task 4). The two-step confirm lives inside the
   * sheet; only this path ends the game. */
  async function confirmEndFromSheet() {
    await guard(async () => {
      await gamesRepo.finishGame(gameId);
      setRoundEndConfirm(false);
      endedFromSheet.current = true; // focus the Finished tag after re-render
      closeRoundSheet();
      await refresh();
    });
  }

  /** Jump the active round to any round ≤ latest (backward allowed, NO
   * confirmation — D-23): a plain current_round write, then re-render. */
  async function jumpToRound(round: number) {
    await gamesRepo.setCurrentRound(gameId, round);
    await refresh();
    closeRoundSheet();
  }

  /** "Start next round →": advance past the latest reached round and make
   * it active (the sheet's primary forward action). */
  async function startNextRound() {
    const next = Math.max(latestRound, activeRoundOf(game)) + 1;
    await gamesRepo.setCurrentRound(gameId, next);
    await refresh();
    closeRoundSheet();
  }

  /** Open the lifecycle sheet from the round chip. Unreachable once the
   * game is finished (the chip is swapped for the Finished tag). */
  function openRoundSheet(opener?: HTMLElement) {
    if (finishedNow(game)) return;
    roundOpenerRef.current = opener ?? null;
    window.clearTimeout(roundCloseTimer.current);
    setRoundEndConfirm(false);
    if (roundSheetMounted) {
      // Re-tapped while the sheet is closing: slide back in.
      setRoundSheetOpen(true);
      return;
    }
    setRoundSheetMounted(true);
  }

  /** Close the lifecycle sheet: slide out, unmount after the transition,
   * reset the confirm step (a reopened sheet shows the plain "End game"
   * button again), and return focus to the chip that opened it. */
  function closeRoundSheet() {
    setRoundSheetOpen(false);
    setRoundEndConfirm(false);
    window.clearTimeout(roundCloseTimer.current);
    roundCloseTimer.current = window.setTimeout(
      () => setRoundSheetMounted(false),
      260, // just over --motion-base (240ms)
    );
    roundOpenerRef.current?.focus();
    roundOpenerRef.current = null;
  }

  // Focus follows the lifecycle sheet in.
  useEffect(() => {
    if (!roundSheetMounted) return;
    roundSheetRef.current?.focus({ preventScroll: true });
  }, [roundSheetMounted]);

  // M1: after ending a game from the lifecycle sheet, the round chip
  // (sheet opener) unmounts with the finished re-render and focus would
  // drop to <body>. Move it to the Finished tag — only on the sheet-end
  // transition, never when loading an already-finished game (the ref flag
  // is set solely by confirmEndFromSheet; `game` re-renders after refresh).
  useEffect(() => {
    if (!endedFromSheet.current) return;
    if (!finishedNow(game)) return;
    endedFromSheet.current = false;
    finishedTagRef.current?.focus({ preventScroll: true });
  }, [game]);

  // Escape closes the lifecycle sheet; Tab is trapped inside it while open
  // (same aria-modal mechanics as the adjustment card).
  useEffect(() => {
    if (!roundSheetMounted) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeRoundSheet();
        return;
      }
      if (event.key !== "Tab") return;
      const sheet = roundSheetRef.current;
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
  }, [roundSheetMounted]);

  /** Append an event stamped with the ACTIVE round (D-23), then re-derive
   * every total from the log. Every append path (add/undo/correct) stamps
   * the round it is recorded in. */
  async function append(playerId: string, delta: number) {
    await eventsRepo.append({
      game_id: gameId,
      player_id: playerId,
      delta,
      kind: "add",
      round: activeRoundOf(game),
    });
    await refresh();
  }

  /** Apply a signed delta (every quick-pick chip + the custom-delta picker
   * route through here). Clamp semantics (only when the game does NOT allow
   * negatives, D-26; clamp-at-total refinement D-28): when total + delta < 0
   * the delta CLAMPS at the player's total (delta = -current) and the clamped
   * amount is committed, together with the standard clamp cue — a clamped
   * delta of 0 appends no event. So penalties can never push a total below 0
   * when the option is off. Resolves true only when an event was actually
   * appended (false on the zero-clamp edge or when a mutation is already in
   * flight). */
  async function applyDelta(player: Player, delta: number): Promise<boolean> {
    let applied = false;
    await guard(async () => {
      const current = rows.find((r) => r.player.id === player.id)?.total ?? 0;
      if (!allowNegative && current + delta < 0) {
        setClampCue(
          `${player.name} only has ${current} — scores can't go below 0.`,
        );
        delta = -current; // clamp at the player's total (D-28)
      } else {
        setClampCue(null);
      }
      if (delta !== 0) {
        await append(player.id, delta);
        applied = true;
      }
    });
    return applied;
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
      // Free-form clamp path (D-26): same gate as applyDelta — negative
      // edits are only rejected when the game disallows negatives.
      if (!allowNegative && desired < 0) {
        setClampCue(`${player.name}'s score can't be negative.`);
        return;
      }
      const derivedTotal = rows.find((r) => r.player.id === player.id)?.total ?? 0;
      if (desired === derivedTotal) return; // no-op edit
      // Corrections stamp the round they are RECORDED in (D-23) — not the
      // round of the event they correct.
      await eventsRepo.append(
        buildCorrectEvent(
          player.id,
          gameId,
          derivedTotal,
          desired,
          Date.now(),
          activeRoundOf(game),
        ),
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
      // Undos stamp the round they are RECORDED in (D-23): a Round-1 undo
      // performed during Round 2 lands in Round 2. The history UI derives
      // the cross-round "(Round N)" note from the log.
      await eventsRepo.append(
        buildUndoEvent(latest, Date.now(), activeRoundOf(game)),
      );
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
    setMoreOptionsOpen(false);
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

  const finished = finishedNow(game);
  const activeRound = activeRoundOf(game);
  // Back-recording (D-23): the active round is older than the latest reached
  // round — the chip drops to the dashed-ghost treatment and a slim hint
  // line appears under the bar (both clear when returning to the latest).
  const backRecording = !finished && activeRound < latestRound;
  // Leader rule (game-config): written once at creation — Classic stores
  // "high", Custom stores the chosen rule; legacy rows resolve to "high".
  // Ties mark EVERY tied player (as today); "off" hides the mark entirely.
  // The mark only appears once someone has SCORED: the gate (`someoneScored`,
  // refresh()-derived state) reads the replay-DERIVED totals (pre-offset),
  // so a starting score N never triggers it — a fresh game shows no leader
  // under either high or low, no matter its starting score. "Scored" is
  // rule-relative: a positive derived total under high, but under low a
  // NEGATIVE derived total also counts — otherwise an all-non-positive game
  // would mark nobody. Leader SELECTION below runs over the ABSOLUTE totals
  // (a uniform offset preserves order/ties, so the marked set is identical).
  const leaderRule = effectiveLeaderRule(game);
  const totals = rows.map((row) => row.total);
  const maxTotal = totals.length > 0 ? Math.max(...totals) : 0;
  const minTotal = totals.length > 0 ? Math.min(...totals) : 0;
  const leaderIds = new Set<string>();
  if (leaderRule !== "off" && someoneScored) {
    const targetTotal = leaderRule === "high" ? maxTotal : minTotal;
    for (const row of rows) {
      if (row.total === targetTotal) leaderIds.add(row.player.id);
    }
  }
  const sheetIndex = rows.findIndex((r) => r.player.id === sheetPlayerId);
  const sheetRow = sheetIndex >= 0 ? rows[sheetIndex] : undefined;
  const sheetPlayer = sheetRow?.player;
  // NEW — dock side (Change B), derived from the roster index (no DOM
  // measurement): the landscape grid is 2 columns, so the side is
  // column parity (index % 2); the portrait grid is 1 full-width column,
  // so the side is the top/bottom half (index * 2 < roster length).
  // CSS media queries decide which pair is styled where — rotation
  // re-docks with zero JS.
  const sheetDockLeft = sheetIndex >= 0 && sheetIndex % 2 === 0;
  const sheetDockTop = sheetIndex >= 0 && sheetIndex * 2 < rows.length;
  const sheetLeader = sheetPlayer != null && leaderIds.has(sheetPlayer.id);
  // Stored crayon per player (game-config); legacy players fall back to the
  // index-cycle color they would have received before colors were choosable.
  const sheetColorClass = sheetPlayer
    ? `c-${effectiveCrayonColor(sheetPlayer.color, sheetIndex)}`
    : "";

  return (
    <main className="screen scoring-screen" data-testid="scoring-view">
      <GameHeader gameId={gameId}>
        {/* Compact round chip (D-23, "R3 ▾") between the game name and the
            action pills; once finished it swaps for the quiet Finished tag
            in the header actions (the lifecycle sheet is unreachable). */}
        {!finished && (
          <button
            type="button"
            data-testid="round-chip"
            className={`round-chip${backRecording ? " past" : ""}`}
            aria-haspopup="dialog"
            aria-expanded={roundSheetMounted}
            aria-controls="round-sheet"
            aria-label={`Round ${activeRound} — choose round`}
            onClick={(event) => openRoundSheet(event.currentTarget)}
          >
            <span data-testid="round-chip-label">R{activeRound}</span>
            <span className="round-chip-caret" aria-hidden="true">
              ▾
            </span>
          </button>
        )}
        <button
          data-testid="history-button"
          className="hbtn"
          onClick={() => navigate(`/game/${gameId}/history`)}
        >
          History
        </button>
        {finished && (
          <span
            ref={finishedTagRef}
            tabIndex={-1}
            data-testid="finished-tag"
            className="finished-tag"
          >
            Finished
          </span>
        )}
      </GameHeader>
      {/* Back-recording hint: slim muted line under the bar, visible ONLY
          while recording into a past round (D-23). */}
      {backRecording && (
        <p data-testid="round-past-hint" className="round-past-hint">
          Back-recording — new scores land in Round {activeRound}.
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
            // Finished: scoring is locked. Tapping a card surfaces the lock
            // cue instead of opening a sheet (D-23).
            <button
              key={player.id}
              type="button"
              data-testid={`player-row-${player.name}`}
              className={`player-card c-${effectiveCrayonColor(player.color, index)}`}
              aria-label={`${player.name}, ${total} points — game finished, scoring locked`}
              onClick={() => setLockCue(true)}
            >
              {inner}
            </button>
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
      {/* Locked cue (D-23): status line shown when a finished game's card
          is tapped. */}
      {finished && lockCue && (
        <p data-testid="lock-cue" role="status" className="lock-cue">
          Game finished — scoring is locked.
        </p>
      )}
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
            className={`sheet sheet-adjust ${sheetColorClass}${sheetOpen ? " open" : ""}${sheetDockLeft ? " dock-left" : " dock-right"}${sheetDockTop ? " dock-top" : " dock-bottom"}`}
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
            <p data-testid="sheet-round-cue" className="sheet-round-cue">
              Recording in Round {activeRound}
            </p>
            <div className="sheet-chips">
              {increments.map((increment) => (
                <button
                  key={increment}
                  data-testid={`chip-${sheetPlayer.name}-${increment}`}
                  className={increment > 0 ? "positive" : "penalty"}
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
            {/* Flat sheet (D-28): the dial renders automatically whenever the
                game allows custom deltas — no "+/−" chip tap. Quick-picks
                coexist with it (notes.md shared decision). */}
            {customDeltaEnabled && (
              <CustomDeltaPicker
                playerName={sheetPlayer.name}
                disabled={mutationPending}
                onApply={(delta) => {
                  void applyDelta(sheetPlayer, delta);
                }}
              />
            )}
            {/* More-options disclosure (D-28): corrections collapse behind a
                flat dashed-ghost row; unmounted while collapsed, reset on
                every sheet open (openSheet). */}
            <div className="sheet-more">
              <button
                type="button"
                data-testid="more-options"
                className="sheet-more-btn"
                aria-expanded={moreOptionsOpen}
                aria-controls="sheet-corrections"
                onClick={() => setMoreOptionsOpen((open) => !open)}
              >
                More options
                <span className="more-caret" aria-hidden="true">
                  ▾
                </span>
              </button>
              {moreOptionsOpen && (
                <div id="sheet-corrections" className="sheet-more-body">
                  <div className="row corrections">
                    <button
                      data-testid={`undo-${sheetPlayer.name}`}
                      disabled={
                        mutationPending || !lastEventByPlayer[sheetPlayer.id]
                      }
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
                          editingPlayerId === sheetPlayer.id
                            ? null
                            : sheetPlayer.id,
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
                        // min=0 only mirrors the clamp when negatives are off
                        // (D-26); with the option allowed the input goes negative.
                        min={allowNegative ? undefined : 0}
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
                </div>
              )}
            </div>
            <p data-testid="sheet-stamp" className="sheet-stamp">
              New points are stamped with Round {activeRound}.
            </p>
            {clampCue && (
              <p data-testid="clamp-cue" role="status" className="clamp-cue">
                {clampCue}
              </p>
            )}
          </section>
        </>
      )}
      {/* Game lifecycle sheet (D-23): round rows jump to ANY round ≤ latest
          (backward allowed, no confirmation), the primary "Start next
          round →" advances, and the quiet "End game" danger ghost keeps the
          app's two-step finish confirmation INSIDE the sheet. */}
      {!finished && roundSheetMounted && (
        <>
          {/* Scrim tap closes (and resets the confirm step). */}
          <div
            data-testid="round-sheet-scrim"
            className={`scrim${roundSheetOpen ? " show" : ""}`}
            aria-hidden="true"
            onClick={closeRoundSheet}
          />
          <section
            ref={roundSheetRef}
            id="round-sheet"
            tabIndex={-1}
            data-testid="round-sheet"
            className={`sheet round-lifecycle-sheet${roundSheetOpen ? " open" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-label="Game"
          >
            <h2 className="sheet-title">Game</h2>
            <p className="sheet-hint">
              Scores are recorded in the round you pick — tap to jump, no
              confirmation.
            </p>
            <div className="round-rows">
              {Array.from(
                { length: latestRound },
                (_, index) => index + 1,
              ).map((round) => {
                const selected = round === activeRound;
                return (
                  <button
                    key={round}
                    type="button"
                    data-testid={`round-row-${round}`}
                    className={`round-row${selected ? " sel" : ""}`}
                    aria-pressed={selected}
                    onClick={() => void jumpToRound(round)}
                  >
                    <span className="round-row-label">
                      Round {round}
                      {selected ? " — current" : ""}
                    </span>
                    <span className="round-row-check" aria-hidden="true">
                      ✓
                    </span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              data-testid="next-round-button"
              className="next-round-button"
              onClick={() => void startNextRound()}
            >
              Start next round <span aria-hidden="true">→</span>
            </button>
            {roundEndConfirm ? (
              /* Two-step finish confirmation, kept inside the sheet (D-23):
                 only "Confirm end" ends the game; "Cancel" returns to the
                 plain End game button; closing the sheet resets this step. */
              <div
                data-testid="end-confirm-block"
                className="end-confirm-block"
              >
                <p
                  data-testid="end-confirm-message"
                  role="alert"
                  className="end-confirm-message"
                >
                  End this game? Scoring will be locked.
                </p>
                <div className="end-confirm-buttons">
                  <button
                    type="button"
                    data-testid="confirm-end-button"
                    className="confirm-end-button"
                    onClick={() => void confirmEndFromSheet()}
                  >
                    Confirm end
                  </button>
                  <button
                    type="button"
                    data-testid="cancel-end-button"
                    className="cancel-end-button"
                    onClick={() => setRoundEndConfirm(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                data-testid="end-game-button"
                className="end-game-button"
                onClick={() => setRoundEndConfirm(true)}
              >
                End game
              </button>
            )}
          </section>
        </>
      )}
    </main>
  );
}