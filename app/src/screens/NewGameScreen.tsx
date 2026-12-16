import { useEffect, useRef, useState } from "react";

import { navigate } from "../router";
import { gamesRepo, settingsRepo } from "../state/repos";
import { PickSelector } from "../components/PickSelector";
import { CRAYON_COLORS } from "../domain/gameConfig";
import type { CrayonColor, LeaderRule } from "../domain/types";

/** A draft player before Start: no game row exists until createStartedGame. */
interface DraftPlayer {
  id: string;
  name: string;
  /** Crayon chosen in the add sheet (default: first unused color). */
  color: CrayonColor;
}

/** Game-type draft: Classic (default) or Custom. Only Custom reveals the
 * manual scoring controls; Classic always stores "high" at creation. */
type GameTemplate = "classic" | "custom";

/** Hint line under the leader rule control (prototype 04). */
const LEADER_HINTS: Record<LeaderRule, string> = {
  high: "Star badge marks the top scorer.",
  low: "Star badge marks the bottom scorer.",
  off: "No leader mark shown.",
};

/** Dedicated New Game page (game-config PLAN): Name → Game type → Scoring
 * (Classic = read-only summary; Custom = manual quick picks + leader rule)
 * → Players roster → "+" add card → Start, one atomic creation point.
 * Drafts are ephemeral — a reload loses them and no game row exists until
 * Start is tapped. */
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
  // Game-config drafts: template + leader rule live here so switching
  // Classic ↔ Custom retains edits (never reset).
  const [template, setTemplate] = useState<GameTemplate>("classic");
  const [leaderRule, setLeaderRule] = useState<LeaderRule>("high");
  // Add-player sheet: mounted + slid-in flags — D-18 mechanics shared with
  // the adjustment sheet (mount closed, gain `.open` two frames later).
  const [sheetMounted, setSheetMounted] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Bumped on EVERY open: closeSheet defers the unmount by 260ms, so a
  // reopen inside that window finds the sheet already mounted — the token
  // re-runs the slide-in effect, which the mount flag alone cannot re-trigger.
  const [sheetOpenToken, setSheetOpenToken] = useState(0);
  const [selectedColor, setSelectedColor] = useState<CrayonColor | null>(null);
  // Uncontrolled inputs: value is read at submit time so rapid
  // type+click sequences can't race React state updates.
  const renameInput = useRef<HTMLInputElement>(null);
  const sheetNameInput = useRef<HTMLInputElement>(null);
  const sheetRef = useRef<HTMLElement | null>(null);
  const addPromptRef = useRef<HTMLButtonElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const closeTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    void settingsRepo.getQuickPicks().then((values) => {
      if (!cancelled) setPicks(values);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Slide-in: the sheet mounts with its closed transform; add `.open` two
  // frames later so the transition has a starting style to animate from
  // (same mechanics as the adjustment sheet, D-18). The open token also
  // re-triggers it when a reopen lands inside the close-unmount window.
  useEffect(() => {
    if (!sheetMounted) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setSheetOpen(true));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [sheetMounted, sheetOpenToken]);

  // Focus the name input as soon as the sheet mounts or reopens
  // (keyboard-first).
  useEffect(() => {
    if (sheetMounted) sheetNameInput.current?.focus();
  }, [sheetMounted, sheetOpenToken]);

  // Clear any pending close-unmount when the screen goes away.
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  // Escape closes the sheet; Tab is trapped inside it while open (an
  // aria-modal dialog must not leak focus — same handling as the
  // adjustment sheet in GameScreen).
  useEffect(() => {
    if (!sheetMounted) return;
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
  }, [sheetMounted]);

  /** First unused crayon for the sheet's default selection; repeats are
   * allowed (only 4 crayons), so the first color is the final fallback. */
  function firstUnusedColor(): CrayonColor {
    const used = new Set(players.map((p) => p.color));
    return CRAYON_COLORS.find((c) => !used.has(c)) ?? CRAYON_COLORS[0];
  }

  /** Open the add-player sheet: fresh color default + cleared input. The
   * token bump re-triggers the slide-in when a reopen lands inside the
   * close-unmount window (the sheet is still mounted, so `sheetMounted`
   * alone would not re-run it). */
  function openSheet() {
    openerRef.current = addPromptRef.current;
    window.clearTimeout(closeTimer.current);
    setSelectedColor(firstUnusedColor());
    setSheetOpenToken((token) => token + 1);
    setSheetMounted(true);
  }

  /** Close: slide out, then unmount once the transition has played; focus
   * returns to the "+" card that opened the dialog. */
  function closeSheet() {
    setSheetOpen(false);
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(
      () => setSheetMounted(false),
      260, // just over --motion-base (240ms)
    );
    openerRef.current?.focus();
    openerRef.current = null;
  }

  function confirmAddPlayer() {
    // Capture AND clear synchronously before any state update (race-safe).
    const trimmed = sheetNameInput.current?.value.trim() ?? "";
    if (!trimmed) {
      sheetNameInput.current?.focus();
      return;
    }
    if (sheetNameInput.current) sheetNameInput.current.value = "";
    setPlayers((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        name: trimmed,
        color: selectedColor ?? firstUnusedColor(),
      },
    ]);
    closeSheet();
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
  // least one player (SetupScreen) — unchanged by game-config.
  const canStart = name.trim() !== "" && players.length > 0;

  async function startGame() {
    if (!canStart || !picks) return;
    try {
      const game = await gamesRepo.createStartedGame(
        name.trim(),
        picks,
        players.map(({ name: playerName, color }) => ({
          name: playerName,
          color,
        })),
        // Classic stores "high" regardless of any Custom-mode state; Custom
        // stores the chosen rule (game-config PLAN, D-16 mutation rule).
        template === "custom" ? leaderRule : "high",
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
        {/* Label ABOVE the input with a ≥12px gap (D-21). */}
        <label className="field-label" htmlFor="new-game-name-input">
          Name
        </label>
        <input
          id="new-game-name-input"
          data-testid="new-game-name-input"
          type="text"
          placeholder="Game name"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </section>
      <section className="card" data-testid="game-type-card" aria-label="Game type">
        <span className="field-label">Game type</span>
        <div className="seg" role="group" aria-label="Game type">
          <button
            type="button"
            data-testid="game-type-classic"
            className={`seg-btn${template === "classic" ? " sel" : ""}`}
            aria-pressed={template === "classic"}
            onClick={() => setTemplate("classic")}
          >
            Classic
          </button>
          <button
            type="button"
            data-testid="game-type-custom"
            className={`seg-btn${template === "custom" ? " sel" : ""}`}
            aria-pressed={template === "custom"}
            onClick={() => setTemplate("custom")}
          >
            Custom
          </button>
        </div>
      </section>
      <section className="card" data-testid="new-game-picks-card" aria-label="Scoring">
        <span className="field-label">Scoring</span>
        {template === "classic" ? (
          /* Classic: read-only summary seeded from the app-default picks —
             no manual controls. Draft edits survive a Classic ↔ Custom
             switch because the drafts live in parent state. */
          <div data-testid="classic-summary">
            <div className="sumrow">
              <span className="sum-k">Chips</span>
              <span className="sum-v" data-testid="summary-chips">
                {picks.map((value) => (
                  <span
                    key={value}
                    data-testid={`mini-chip-${value}`}
                    className={`mini-chip${value > 0 ? " pos" : ""}`}
                  >
                    {value > 0 ? `+${value}` : value}
                  </span>
                ))}
              </span>
            </div>
            <div className="sumrow">
              <span className="sum-k">Leader</span>
              <span className="sum-v">
                Highest score
                <svg
                  className="star"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  role="img"
                  aria-label="Leader star"
                >
                  <path
                    d="M12 2.5 L14.6 8.6 L21.5 9.2 L16.3 13.7 L18 20.4 L12 16.8 L6 20.4 L7.7 13.7 L2.5 9.2 L9.4 8.6 Z"
                    stroke="#2b3138"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            </div>
          </div>
        ) : (
          <div data-testid="custom-scoring">
            <PickSelector label="Quick picks" value={picks} onChange={setPicks} />
            <span className="sublabel">Leader</span>
            <div
              className="seg"
              role="group"
              aria-label="Leader rule"
              data-testid="leader-rule-control"
            >
              {(["high", "low", "off"] as const).map((rule) => (
                <button
                  key={rule}
                  type="button"
                  data-testid={`leader-rule-${rule}`}
                  className={`seg-btn${leaderRule === rule ? " sel" : ""}`}
                  aria-pressed={leaderRule === rule}
                  onClick={() => setLeaderRule(rule)}
                >
                  {rule === "high" ? "Highest" : rule === "low" ? "Lowest" : "Off"}
                </button>
              ))}
            </div>
            <p className="hint" data-testid="leader-hint">
              {LEADER_HINTS[leaderRule]}
            </p>
          </div>
        )}
      </section>
      <h2>Players</h2>
      <ul data-testid="player-list" className="list" aria-label="Players">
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
              /* Draft roster row: color avatar (chosen at add time) + name
                 + quiet Rename/Remove actions (prototype 04). */
              <div className={`roster-row c-${player.color}`}>
                <span className="avatar-wrap">
                  <span className="avatar" aria-hidden="true">
                    {player.name.trim().charAt(0).toUpperCase()}
                  </span>
                </span>
                <span className="roster-name">{player.name}</span>
                <button
                  data-testid={`rename-${player.name}`}
                  className="qbtn"
                  aria-label={`Rename ${player.name}`}
                  onClick={() => setRenamingId(player.id)}
                >
                  Rename
                </button>
                <button
                  data-testid={`remove-${player.name}`}
                  className="qbtn danger"
                  aria-label={`Remove ${player.name}`}
                  onClick={() => removePlayer(player.id)}
                >
                  Remove
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {/* Dashed "+" card at the END of the roster (D-21) — opens the
          add-player sheet. */}
      <section
        className="card addcard"
        data-testid="add-player-card"
        aria-label="Add a player"
      >
        <button
          ref={addPromptRef}
          data-testid="add-player-button"
          className="add-prompt"
          aria-haspopup="dialog"
          onClick={openSheet}
        >
          <span className="plus" aria-hidden="true">
            +
          </span>{" "}
          Add player
        </button>
      </section>
      <button
        data-testid="start-game-button"
        className="primary block"
        disabled={!canStart}
        onClick={() => void startGame()}
      >
        Start game
      </button>
      {sheetMounted && (
        <>
          <div
            className={`scrim${sheetOpen ? " show" : ""}`}
            data-testid="add-player-scrim"
            aria-hidden="true"
            onClick={closeSheet}
          />
          <section
            ref={sheetRef}
            tabIndex={-1}
            className={`sheet${sheetOpen ? " open" : ""}`}
            data-testid="add-player-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Add player"
          >
            <h2 className="sheet-title">Add player</h2>
            <span className="field-label">Pick a crayon</span>
            <div
              className="swatches"
              role="group"
              aria-label="Crayon color"
              data-testid="swatch-picker"
            >
              {CRAYON_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  data-testid={`swatch-${color}`}
                  className={`swatch c-${color}${
                    selectedColor === color ? " sel" : ""
                  }`}
                  aria-label={color}
                  aria-pressed={selectedColor === color}
                  onClick={() => setSelectedColor(color)}
                >
                  <span className="check" aria-hidden="true">
                    ✓
                  </span>
                </button>
              ))}
            </div>
            <input
              ref={sheetNameInput}
              data-testid="sheet-player-name-input"
              type="text"
              placeholder="Player name"
              aria-label="Player name"
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  confirmAddPlayer();
                }
              }}
            />
            <div className="sheet-actions">
              <button
                data-testid="sheet-add-button"
                className="primary"
                onClick={confirmAddPlayer}
              >
                Add
              </button>
              <button data-testid="sheet-cancel-button" onClick={closeSheet}>
                Cancel
              </button>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
