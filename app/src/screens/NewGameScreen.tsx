import { useEffect, useRef, useState } from "react";

import { useDialogSheet } from "../hooks/useDialogSheet";
import { navigate } from "../router";
import { gamesRepo, templatesRepo } from "../state/repos";
import { PickSelector } from "../components/PickSelector";
import {
  CRAYON_COLORS,
  effectiveAllowNegative,
  effectiveCustomDelta,
  effectiveStartingScore,
  isValidStartingScore,
} from "../domain/gameConfig";
import {
  BUILT_IN_TEMPLATES,
  buildPickerRows,
  filterPickerRows,
  findPickerRow,
  isValidTemplateInput,
  type PickerRow,
  type TemplateInput,
} from "../domain/templates";
import type { CrayonColor, GameTemplate, LeaderRule } from "../domain/types";

/** A draft player before Start: no game row exists until createStartedGame. */
interface DraftPlayer {
  id: string;
  name: string;
  /** Crayon chosen in the add sheet (default: first unused color). */
  color: CrayonColor;
}

/** Hint line under the leader rule control (prototype 04). */
const LEADER_HINTS: Record<LeaderRule, string> = {
  high: "Star badge marks the top scorer.",
  low: "Star badge marks the bottom scorer.",
  off: "No leader mark shown.",
};

/** Dedicated New Game page (game-templates D-25): Name → Template (picker
 * sheet + bottom viewing section) → Players roster → "+" add card → Start,
 * one atomic creation point. Drafts are ephemeral — a reload loses them and
 * no game row exists until Start is tapped. The selected template's values
 * are SNAPSHOT into the game row at creation (PLAN §2): later template
 * edits/deletes never touch started games. */
export default function NewGameScreen() {
  const [name, setName] = useState("");
  const [players, setPlayers] = useState<DraftPlayer[]>([]);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  // Shown when createStartedGame rejects — the only creation path must not
  // fail silently.
  const [startError, setStartError] = useState<string | null>(null);
  // In-flight guards (review minor): a double-tap must not create two
  // templates / two games.
  const [savingAs, setSavingAs] = useState(false);
  const [starting, setStarting] = useState(false);

  // Template library (game-templates, D-25). Presets are code-shipped
  // (BUILT_IN_TEMPLATES — Classic pinned first, the default selection);
  // user templates load from the templates table on mount.
  const [userTemplates, setUserTemplates] = useState<GameTemplate[]>([]);
  // The screen stores only the selected row's KEY; the row is re-derived
  // (findPickerRow) so a stale key falls back to the first row safely.
  const [selectionKey, setSelectionKey] = useState("preset:0");
  // Custom draft: manual picks + leader rule live HERE (never on a row),
  // so switching templates never resets manual edits (draft retention,
  // TASKS 4). Seeded ONCE with the built-in Classic values.
  const [picks, setPicks] = useState<number[]>(() => [
    ...BUILT_IN_TEMPLATES[0].quick_picks,
  ]);
  const [leaderRule, setLeaderRule] = useState<LeaderRule>(
    () => BUILT_IN_TEMPLATES[0].leader_rule,
  );
  // Negative-scores draft option (D-26): ALLOW by default — built-in
  // presets carry no field and resolve to true, so the draft starts at the
  // same value. Draft retention: switching templates never resets it.
  const [allowNegative, setAllowNegative] = useState(true);
  // Custom-delta draft option (D-27): opt-in "+/−" arbitrary add/subtract
  // chip. OFF by default — built-in presets carry no field and resolve to
  // false ("Free scoring" is the exception, carrying true). Draft retention:
  // switching templates never resets it.
  const [customDelta, setCustomDelta] = useState(false);
  // Starting score (starting-score): per-game draft in the Template card,
  // uniform across selection kinds. Controlled text draft (initial "0" —
  // Classic carries no default); `touched` marks a manual edit so the
  // override STICKS across template switches (draft retention — same rule
  // as picks/leader/negatives). While untouched, selecting a template
  // re-seeds the field from that row's default; Custom never re-seeds (no
  // default exists). Parsed + integer-validated at Start (D-b).
  const [startingScoreText, setStartingScoreText] = useState("0");
  const [startingScoreTouched, setStartingScoreTouched] = useState(false);
  const [startingScoreError, setStartingScoreError] = useState<
    string | null
  >(null);
  // Picker sheet search query (reset on every open).
  const [templateQuery, setTemplateQuery] = useState("");
  // Save-as sheet (Custom draft → user template): name + validation cue.
  const [saveName, setSaveName] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [selectedColor, setSelectedColor] = useState<CrayonColor | null>(null);

  const rows = buildPickerRows(userTemplates);
  const selectedRow = findPickerRow(rows, selectionKey) ?? rows[0];
  const visibleRows = filterPickerRows(rows, templateQuery);

  // Starting-score derivation (starting-score): the selected row's default
  // (Custom carries none → 0) and the sticky-override hint — shown when a
  // touched draft differs from the default (hidden for Custom). Unparseable
  // or empty text counts as differing, so the default stays discoverable.
  const selectedDefaultStartingScore =
    selectedRow.kind === "custom" ? 0 : effectiveStartingScore(selectedRow);
  const startingScoreDraft = Number(startingScoreText.trim());
  const showStartingScoreDefaultHint =
    startingScoreTouched &&
    selectedRow.kind !== "custom" &&
    (!Number.isFinite(startingScoreDraft) ||
      startingScoreDraft !== selectedDefaultStartingScore);

  // Load user templates once on mount; a failure degrades the picker to
  // presets + Custom and must never block starting a game (PLAN §7).
  useEffect(() => {
    let cancelled = false;
    void templatesRepo.list().then((list) => {
      if (!cancelled) setUserTemplates(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const pickerSheet = useDialogSheet();
  const saveSheet = useDialogSheet();
  const addSheet = useDialogSheet();

  // Uncontrolled inputs: value is read at submit time so rapid
  // type+click sequences can't race React state updates.
  const renameInput = useRef<HTMLInputElement>(null);
  const sheetNameInput = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const saveNameInputRef = useRef<HTMLInputElement>(null);
  const addPromptRef = useRef<HTMLButtonElement | null>(null);
  const chooserRowRef = useRef<HTMLButtonElement | null>(null);
  const saveAsRef = useRef<HTMLButtonElement | null>(null);

  // Focus the field of whichever sheet mounts/reopens (keyboard-first).
  useEffect(() => {
    if (pickerSheet.mounted) searchInputRef.current?.focus();
  }, [pickerSheet.mounted, pickerSheet.token]);
  useEffect(() => {
    if (saveSheet.mounted) saveNameInputRef.current?.focus();
  }, [saveSheet.mounted, saveSheet.token]);
  useEffect(() => {
    if (addSheet.mounted) sheetNameInput.current?.focus();
  }, [addSheet.mounted, addSheet.token]);

  /** First unused crayon for the sheet's default selection; repeats are
   * allowed (only 4 crayons), so the first color is the final fallback. */
  function firstUnusedColor(): CrayonColor {
    const used = new Set(players.map((p) => p.color));
    return CRAYON_COLORS.find((c) => !used.has(c)) ?? CRAYON_COLORS[0];
  }

  function openAddPlayerSheet() {
    setSelectedColor(firstUnusedColor());
    addSheet.openSheet(addPromptRef.current);
  }

  function openPickerSheet() {
    setTemplateQuery("");
    pickerSheet.openSheet(chooserRowRef.current);
  }

  /** Tap a picker row: select it and close. The Custom draft (picks +
   * leader rule + negative-scores option) is untouched by the switch —
   * draft retention (TASKS 4). The starting-score draft (starting-score)
   * re-seeds from the row's default ONLY while untouched; a typed override
   * sticks across switches, and Custom never re-seeds (no default). */
  function selectTemplate(row: PickerRow) {
    setSelectionKey(row.key);
    if (!startingScoreTouched && row.kind !== "custom") {
      setStartingScoreText(String(effectiveStartingScore(row)));
    }
    pickerSheet.closeSheet();
  }

  function openSaveAsSheet() {
    setSaveName("");
    setSaveError(null);
    saveSheet.openSheet(saveAsRef.current);
  }

  /** Custom draft → user template (fail-fast, PLAN §5: an invalid draft
   * writes NOTHING). On success the new template becomes the selection so
   * the user sees its read-only summary right away. */
  async function saveAsTemplate() {
    if (savingAs) return;
    // Starting score (starting-score): the per-game draft rides into the
    // saved template as its new default. Non-integer text fails fast with
    // the cue, nothing written (D-b: integers only, negatives allowed).
    const startingText = startingScoreText.trim();
    const startingScore = Number(startingText);
    if (startingText === "" || !isValidStartingScore(startingScore)) {
      setSaveError("Starting score must be a whole number.");
      return;
    }
    const input: TemplateInput = {
      name: saveName.trim(),
      quick_picks: picks,
      leader_rule: leaderRule,
      // Carry the draft's resolved option (D-26) into the saved template.
      allow_negative: allowNegative,
      // Carry the custom-delta draft into the saved template (D-27).
      custom_delta: customDelta,
      // Carry the starting-score draft into the template default.
      starting_score: startingScore,
    };
    if (!isValidTemplateInput(input)) {
      setSaveError(
        input.name.length === 0
          ? "Enter a name for the template."
          : "Quick picks must be non-zero whole numbers.",
      );
      return;
    }
    setSavingAs(true);
    try {
      const saved = await templatesRepo.save(input);
      setUserTemplates(await templatesRepo.list());
      setSelectionKey(`user:${saved.id}`);
      saveSheet.closeSheet();
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "Could not save the template",
      );
    } finally {
      setSavingAs(false);
    }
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
    addSheet.closeSheet();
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
  // least one player (SetupScreen) — unchanged by game-templates.
  const canStart = name.trim() !== "" && players.length > 0;

  async function startGame() {
    if (!canStart || starting) return;
    // Starting score (starting-score): integer required at Start — fail
    // fast, nothing created (D-b: negatives allowed everywhere, no
    // clamp-at-0 gating, no magnitude cap).
    const startingText = startingScoreText.trim();
    const startingScore = Number(startingText);
    if (startingText === "" || !isValidStartingScore(startingScore)) {
      setStartingScoreError("Starting score must be a whole number.");
      return;
    }
    setStartingScoreError(null);
    setStarting(true);
    try {
      const game = await gamesRepo.createStartedGame(
        name.trim(),
        // Snapshot semantics (PLAN §2): the row stores the selected
        // template's values VERBATIM — later template edits/deletes never
        // touch started games.
        selectedRow.kind === "custom" ? picks : selectedRow.quick_picks,
        players.map(({ name: playerName, color }) => ({
          name: playerName,
          color,
        })),
        selectedRow.kind === "custom" ? leaderRule : selectedRow.leader_rule,
        // Snapshot semantics (D-26): resolved once here — Custom drafts
        // carry their toggle value; template selections carry the
        // template's stored value (legacy/preset rows resolve to the
        // ALLOW default).
        selectedRow.kind === "custom"
          ? allowNegative
          : effectiveAllowNegative(selectedRow),
        // Provenance only (D-25): user templates carry an id; preset
        // selections and Custom drafts store none.
        selectedRow.kind === "user" ? selectedRow.id : undefined,
        // Starting score (starting-score): the per-game draft snapshots
        // onto the game row — uniform across selection kinds (explicit,
        // even 0; the screen always passes the resolved draft).
        startingScore,
        // Custom delta (D-27): opt-in "+/−" chip. Custom drafts carry their
        // toggle value; template selections carry the template's stored value
        // (presets/legacy resolve to OFF; the "Free scoring" preset → true).
        selectedRow.kind === "custom"
          ? customDelta
          : effectiveCustomDelta(selectedRow),
      );
      navigate(`/game/${game.id}`);
    } catch (error) {
      // This is the only creation path — surface a cue instead of an
      // unobserved rejection that leaves the user stuck on the form.
      setStartError(
        error instanceof Error ? error.message : "Could not start the game",
      );
    } finally {
      setStarting(false);
    }
  }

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
      <section className="card" data-testid="template-card" aria-label="Template">
        <span className="field-label">Template</span>
        {/* Collapsed chooser row (D-25): selected template NAME + muted
            caret; its sole expansion is the picker sheet. */}
        <button
          ref={chooserRowRef}
          type="button"
          data-testid="template-chooser-row"
          className="chooserow"
          aria-haspopup="dialog"
          aria-label={`Template: ${selectedRow.name}. Choose a different template`}
          onClick={openPickerSheet}
        >
          <span className="cname" data-testid="template-chooser-name">
            {selectedRow.name}
          </span>
          <span className="caret" aria-hidden="true">
            ▾
          </span>
        </button>
        {/* Bottom viewing section (D-25): the selected template's config —
            preset = read-only summary; Custom = manual controls + the
            contextual "Save as template…" ghost. */}
        <div className="tview" data-testid="template-view">
          {selectedRow.kind === "custom" ? (
            <div data-testid="custom-scoring">
              <div className="vname">Custom</div>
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
              {/* Negative-scores option (D-26): segmented control, same
                  convention as the leader rule. Snapshotted onto the game
                  row at creation (Custom → this draft value). */}
              <span className="sublabel">Negative scores</span>
              <div
                className="seg"
                role="group"
                aria-label="Allow negative scores"
                data-testid="allow-negative-control"
              >
                <button
                  type="button"
                  data-testid="allow-negative-allowed"
                  className={`seg-btn${allowNegative ? " sel" : ""}`}
                  aria-pressed={allowNegative}
                  onClick={() => setAllowNegative(true)}
                >
                  Allowed
                </button>
                <button
                  type="button"
                  data-testid="allow-negative-clamped"
                  className={`seg-btn${allowNegative ? "" : " sel"}`}
                  aria-pressed={!allowNegative}
                  onClick={() => setAllowNegative(false)}
                >
                  Clamped at 0
                </button>
              </div>
              {/* Custom-delta option (D-27): opt-in "+/−" chip for arbitrary
                  add/subtract. Segmented control, same convention as the
                  leader rule / negatives. Snapshotted at creation. */}
              <span className="sublabel">Custom ± scoring</span>
              <div
                className="seg"
                role="group"
                aria-label="Custom delta scoring"
                data-testid="custom-delta-control"
              >
                <button
                  type="button"
                  data-testid="custom-delta-off"
                  className={`seg-btn${customDelta ? "" : " sel"}`}
                  aria-pressed={!customDelta}
                  onClick={() => setCustomDelta(false)}
                >
                  Off
                </button>
                <button
                  type="button"
                  data-testid="custom-delta-on"
                  className={`seg-btn${customDelta ? " sel" : ""}`}
                  aria-pressed={customDelta}
                  onClick={() => setCustomDelta(true)}
                >
                  On
                </button>
              </div>
              {/* Contextual ghost, Custom state ONLY (D-25): save the
                  current draft as a user template. */}
              <div className="saveas-row">
                <button
                  ref={saveAsRef}
                  type="button"
                  data-testid="save-template-button"
                  className="ghost"
                  aria-haspopup="dialog"
                  onClick={openSaveAsSheet}
                >
                  Save as template…
                </button>
              </div>
            </div>
          ) : (
            <div data-testid="template-view-preset">
              <div className="vname" data-testid="template-view-name">
                {selectedRow.name}
              </div>
              <div className="vrow">
                <span className="sum-v" data-testid="template-view-chips">
                  {selectedRow.quick_picks.map((value) => (
                    <span
                      key={value}
                      data-testid={`mini-chip-${value}`}
                      className={`mini-chip${value > 0 ? " pos" : " neg"}`}
                    >
                      {/* Always signed: + for positives (negatives carry
                          their own −), matching every other score display. */}
                      {value > 0 ? `+${value}` : value}
                    </span>
                  ))}
                </span>
                <span className="leader" data-testid="template-view-leader">
                  {selectedRow.leader_rule !== "off" && (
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
                  )}
                  {selectedRow.leader_rule === "high"
                    ? "Highest score"
                    : selectedRow.leader_rule === "low"
                      ? "Lowest score"
                      : "No leader mark"}
                </span>
                {/* Negative-scores setting, read-only (D-26): the resolved
                    value the game will snapshot at creation. Presets and
                    legacy user rows carry no field → ALLOW default. */}
                <span className="leader" data-testid="template-view-negatives">
                  {effectiveAllowNegative(selectedRow)
                    ? "Negatives allowed"
                    : "Clamped at 0"}
                </span>
                {/* Custom-delta indicator (D-27), read-only: this template
                    opts into the "+/−" chip (e.g. the Free scoring preset). */}
                {effectiveCustomDelta(selectedRow) && (
                  <span className="leader" data-testid="template-view-custom">
                    Custom ± scoring
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
        {/* Starting score (starting-score): per-game field in the Template
            card BELOW the viewing section — uniform across selection kinds
            (preset / user template / Custom). Label ABOVE the input with a
            ≥12px gap (D-21); integer input, negatives allowed everywhere
            (D-b). Untouched selection inherits the row's default; a typed
            override sticks across template switches (quiet hint below). */}
        <label className="field-label" htmlFor="starting-score-input">
          Starting score
        </label>
        <input
          id="starting-score-input"
          data-testid="starting-score-input"
          type="text"
          inputMode="numeric"
          placeholder="0"
          autoComplete="off"
          value={startingScoreText}
          onChange={(event) => {
            setStartingScoreText(event.target.value);
            setStartingScoreTouched(true);
            if (startingScoreError) setStartingScoreError(null);
          }}
        />
        {startingScoreError && (
          <p
            data-testid="starting-score-error"
            role="alert"
            className="clamp-cue"
          >
            {startingScoreError}
          </p>
        )}
        {showStartingScoreDefaultHint && (
          <p data-testid="starting-score-default-hint" className="hint">
            Template default: {selectedDefaultStartingScore}
          </p>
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
          onClick={openAddPlayerSheet}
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
        disabled={!canStart || starting}
        onClick={() => void startGame()}
      >
        Start game
      </button>
      {/* Template picker sheet (D-25 / D-18 mechanics): name-filter search
          + name-only rows — presets first with a quiet "Preset" tag, user
          templates alphabetical, Custom LAST. Selection = ink ring + ✓
          blob badge + aria-pressed (never color alone). No management link
          inside the New Game flow (D-25 — management lives on Home). */}
      {pickerSheet.mounted && (
        <>
          <div
            className={`scrim${pickerSheet.open ? " show" : ""}`}
            data-testid="template-scrim"
            aria-hidden="true"
            onClick={pickerSheet.closeSheet}
          />
          <section
            ref={pickerSheet.sheetRef}
            tabIndex={-1}
            className={`sheet sheet-picker${pickerSheet.open ? " open" : ""}`}
            data-testid="template-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Choose template"
          >
            <div className="sheet-head">
              <h2 className="sheet-title">Choose template</h2>
              <button
                type="button"
                data-testid="template-sheet-close"
                className="closebtn"
                aria-label="Close"
                onClick={pickerSheet.closeSheet}
              >
                ✕
              </button>
            </div>
            <label className="field-label" htmlFor="template-search-input">
              Search
            </label>
            <input
              id="template-search-input"
              ref={searchInputRef}
              data-testid="template-search-input"
              className="search"
              type="text"
              placeholder="e.g. classic"
              autoComplete="off"
              value={templateQuery}
              onChange={(event) => setTemplateQuery(event.target.value)}
            />
            <div className="tlist" role="group" aria-label="Templates">
              {visibleRows.map((row) => (
                <button
                  key={row.key}
                  type="button"
                  data-testid={`template-row-${row.key.replace(":", "-")}`}
                  data-template-name={row.name}
                  className="trow"
                  aria-pressed={row.key === selectionKey}
                  onClick={() => selectTemplate(row)}
                >
                  <span className="tname">{row.name}</span>
                  {row.kind === "preset" && <span className="tag">Preset</span>}
                </button>
              ))}
              {visibleRows.length === 0 && (
                <p className="empty" data-testid="template-empty">
                  No templates match.
                </p>
              )}
            </div>
          </section>
        </>
      )}
      {/* Save-as sheet (Custom state only): name the draft, then persist a
          user template. Fail-fast validation — nothing is written on an
          invalid name (PLAN §5). */}
      {saveSheet.mounted && (
        <>
          <div
            className={`scrim${saveSheet.open ? " show" : ""}`}
            data-testid="save-template-scrim"
            aria-hidden="true"
            onClick={saveSheet.closeSheet}
          />
          <section
            ref={saveSheet.sheetRef}
            tabIndex={-1}
            className={`sheet${saveSheet.open ? " open" : ""}`}
            data-testid="save-template-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Save as template"
          >
            <div className="sheet-head">
              <h2 className="sheet-title">Save as template</h2>
              <button
                type="button"
                data-testid="save-template-close"
                className="closebtn"
                aria-label="Close"
                onClick={saveSheet.closeSheet}
              >
                ✕
              </button>
            </div>
            <label className="field-label" htmlFor="save-template-name-input">
              Template name
            </label>
            <input
              id="save-template-name-input"
              ref={saveNameInputRef}
              data-testid="save-template-name-input"
              className="search"
              type="text"
              placeholder="e.g. Friday darts"
              autoComplete="off"
              value={saveName}
              onChange={(event) => {
                setSaveName(event.target.value);
                if (saveError) setSaveError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void saveAsTemplate();
                }
              }}
            />
            {saveError && (
              <p data-testid="save-template-error" role="alert" className="clamp-cue">
                {saveError}
              </p>
            )}
            <div className="sheet-actions">
              <button
                data-testid="save-template-confirm"
                className="primary"
                disabled={savingAs}
                onClick={() => void saveAsTemplate()}
              >
                Save
              </button>
              <button data-testid="save-template-cancel" onClick={saveSheet.closeSheet}>
                Cancel
              </button>
            </div>
          </section>
        </>
      )}
      {addSheet.mounted && (
        <>
          <div
            className={`scrim${addSheet.open ? " show" : ""}`}
            data-testid="add-player-scrim"
            aria-hidden="true"
            onClick={addSheet.closeSheet}
          />
          <section
            ref={addSheet.sheetRef}
            tabIndex={-1}
            className={`sheet${addSheet.open ? " open" : ""}`}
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
              <button data-testid="sheet-cancel-button" onClick={addSheet.closeSheet}>
                Cancel
              </button>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
