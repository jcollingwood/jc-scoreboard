import { useEffect, useRef, useState } from "react";

import {
  effectiveAllowNegative,
  effectiveStartingScore,
  isValidStartingScore,
} from "../domain/gameConfig";
import { QUICK_PICK_INCREMENT_DEFAULTS } from "../domain/quickPick";
import {
  BUILT_IN_TEMPLATES,
  isValidTemplateInput,
  type TemplateInput,
} from "../domain/templates";
import type { GameTemplate, LeaderRule } from "../domain/types";
import { useDialogSheet } from "../hooks/useDialogSheet";
import { navigate } from "../router";
import { PickSelector } from "../components/PickSelector";
import { templatesRepo } from "../state/repos";

/** Editor sheet draft: `id` present = update this row; absent = create new
 * (Duplicate uses a pre-filled create — a preset/user row becomes a fresh
 * user copy, PLAN §6). */
interface EditorDraft {
  id?: string;
  name: string;
  quick_picks: number[];
  leader_rule: LeaderRule;
  /** Negative-scores option (D-26): ALWAYS an explicit boolean in the
   * draft — seeded resolved (effectiveAllowNegative on the source row,
   * ALLOW default for fresh creates) so Save persists a definite value. */
  allow_negative: boolean;
  /** Starting score (starting-score): ALWAYS an explicit integer in the
   * draft — seeded resolved (effectiveStartingScore on the source row for
   * edit/duplicate, 0 for fresh creates) so Save persists a definite
   * value. The sheet's input is free text; it is parsed + validated at
   * save time (integer only — D-b). */
  starting_score: number;
}

/** Hint line under the leader rule control (same copy as New Game). */
const LEADER_HINTS: Record<LeaderRule, string> = {
  high: "Star badge marks the top scorer.",
  low: "Star badge marks the bottom scorer.",
  off: "No leader mark shown.",
};

/** Compact leader caption for management rows (prototype 03). */
function leaderLabel(rule: LeaderRule): string {
  return rule === "high" ? "High" : rule === "low" ? "Low" : "Off";
}

/** Template library management (game-templates TASKS 5, prototype 03):
 * code-shipped presets (Duplicate-only — editing a preset means making a
 * user copy) + user templates (Edit / Duplicate / Delete) + the dashed
 * "New template" card at the END of the list (D-21). Reached from the Home
 * entry row (#/templates). Deleting a template NEVER touches started games
 * — they hold their own value snapshot (PLAN §2); `games.template_id` is
 * provenance only. */
export default function TemplatesScreen() {
  // Null until the first load lands — the local table loads instantly, but
  // the empty-state hint must not flash for users who have templates.
  const [userTemplates, setUserTemplates] = useState<GameTemplate[] | null>(
    null,
  );
  // Editor sheet draft (create / edit / duplicate share one sheet).
  const [editor, setEditor] = useState<EditorDraft | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  // Two-step delete confirmation (prototype 03 overlay): row awaiting
  // confirm — the row's Delete button only ARMS the confirmation.
  const [deleteTarget, setDeleteTarget] = useState<GameTemplate | null>(null);
  // In-flight guards (review minors): a double-tap on Save/Delete must not
  // create two templates / fire two removes; the delete overlay keeps its
  // error cue visible instead of closing on failure.
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Delete-overlay focus management: Cancel is focused on open; closing
  // via Cancel/Escape restores focus to the arming Delete button (a
  // successful delete unmounts the row, so focus simply falls away).
  const deleteCancelRef = useRef<HTMLButtonElement>(null);
  const deleteOpenerRef = useRef<HTMLButtonElement | null>(null);

  const editorSheet = useDialogSheet();
  const nameInputRef = useRef<HTMLInputElement>(null);
  // Free-text starting-score input (starting-score): seeded from the draft's
  // resolved number whenever the editor opens; parsed + validated at save
  // time (integer only — D-b), never written raw.
  const [startingScoreText, setStartingScoreText] = useState("0");

  useEffect(() => {
    let cancelled = false;
    void templatesRepo.list().then((list) => {
      if (!cancelled) setUserTemplates(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function refreshList(): Promise<void> {
    setUserTemplates(await templatesRepo.list());
  }

  // User rows alphabetical by name (same comparator as the picker, D-25).
  const sortedUsers = (userTemplates ?? [])
    .slice()
    .sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );

  function openEditor(draft: EditorDraft, opener: HTMLElement | null): void {
    setEditor(draft);
    setEditorError(null);
    // Seed the input from the draft's resolved number (fresh creates: "0";
    // edit/duplicate: the stored value, legacy rows included).
    setStartingScoreText(String(draft.starting_score));
    editorSheet.openSheet(opener);
  }

  // Focus the name field when the sheet mounts/reopens (keyboard-first).
  useEffect(() => {
    if (editorSheet.mounted) nameInputRef.current?.focus();
  }, [editorSheet.mounted, editorSheet.token]);

  /** Fail-fast save (PLAN §5): invalid input → inline cue, NOTHING is
   * written (the repository validation is the backstop, not the cue). */
  async function saveEditor(): Promise<void> {
    if (!editor || saving) return;
    // Starting score (starting-score): parsed from the free-text input at
    // save time — empty or non-integer fails fast with the cue, NOTHING is
    // written (D-b: integers only, negatives allowed everywhere, no cap).
    const startingText = startingScoreText.trim();
    const startingScore = Number(startingText);
    if (startingText === "" || !isValidStartingScore(startingScore)) {
      setEditorError("Starting score must be a whole number.");
      return;
    }
    const input: TemplateInput = {
      name: editor.name.trim(),
      quick_picks: editor.quick_picks,
      leader_rule: editor.leader_rule,
      // Explicit boolean (D-26): the draft always carries a resolved value,
      // so the saved row never relies on the repository's default.
      allow_negative: editor.allow_negative,
      // Explicit integer (starting-score): parsed above; the repository
      // persists it verbatim.
      starting_score: startingScore,
    };
    if (!isValidTemplateInput(input)) {
      setEditorError(
        input.name.length === 0
          ? "Enter a name for the template."
          : "Quick picks must be non-zero whole numbers.",
      );
      return;
    }
    setSaving(true);
    try {
      await templatesRepo.save(input, editor.id);
      await refreshList();
      editorSheet.closeSheet();
    } catch (error) {
      setEditorError(
        error instanceof Error ? error.message : "Could not save the template",
      );
    } finally {
      setSaving(false);
    }
  }

  /** Two-step delete: remove + refresh, then close. The overlay stays open
   * on failure so the cue is visible (review minor). Started games keep
   * their snapshot either way (PLAN §2 airtight rule). */
  async function confirmDelete(): Promise<void> {
    if (!deleteTarget || deleting) return;
    const target = deleteTarget;
    setDeleting(true);
    setDeleteError(null);
    try {
      await templatesRepo.remove(target.id);
      setDeleteTarget(null);
      await refreshList();
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : "Could not delete the template",
      );
    } finally {
      setDeleting(false);
    }
  }

  /** Cancel/Escape/shim path: close and restore focus to the arming
   * Delete button (the row is still mounted on this path). */
  function closeDeleteOverlay(): void {
    setDeleteTarget(null);
    deleteOpenerRef.current?.focus();
  }

  // Delete-overlay focus management (review minor): focus Cancel on open;
  // Escape closes exactly like Cancel.
  useEffect(() => {
    if (!deleteTarget) return;
    deleteCancelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setDeleteTarget(null);
      deleteOpenerRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [deleteTarget]);

  return (
    <main className="screen" data-testid="templates-screen">
      <button data-testid="back-button" className="back" onClick={() => navigate("/")}>
        ← Games
      </button>
      <h1>Templates</h1>
      {/* Presets: code-shipped + immutable — Duplicate-only (editing a
          preset means making a user copy, PLAN §6). */}
      {BUILT_IN_TEMPLATES.map((preset, index) => (
        <div
          key={`preset-${index}`}
          className="mgmt-row"
          data-testid={`template-mgmt-preset-${index}`}
        >
          <div className="mgmt-line1">
            <span className="tname">{preset.name}</span>
            <span className="tag">Preset</span>
          </div>
          <div className="mgmt-line2">
            <span className="minis">
              {preset.quick_picks.map((value) => (
                <span
                  key={value}
                  className={`mini-chip${value > 0 ? " pos" : " neg"}`}
                >
                  {/* Always signed: + for positives (negatives carry −). */}
                  {value > 0 ? `+${value}` : value}
                </span>
              ))}
            </span>
            <span className="leader">
              {preset.leader_rule !== "off" && (
                <svg
                  className="star"
                  width="16"
                  height="16"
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
              {leaderLabel(preset.leader_rule)}
            </span>
            <button
              type="button"
              data-testid={`template-mgmt-duplicate-preset-${index}`}
              className="act"
              onClick={(event) =>
                openEditor(
                  {
                    name: `${preset.name} copy`,
                    quick_picks: [...preset.quick_picks],
                    leader_rule: preset.leader_rule,
                    // Presets carry no field → resolve the ALLOW default.
                    allow_negative: effectiveAllowNegative(preset),
                    // Presets carry no starting score → resolve 0 (D-b).
                    starting_score: effectiveStartingScore(preset),
                  },
                  event.currentTarget,
                )
              }
            >
              Duplicate
            </button>
          </div>
        </div>
      ))}
      {/* User templates: Edit / Duplicate / Delete (two-step confirm). */}
      {sortedUsers.map((template) => (
        <div
          key={template.id}
          className="mgmt-row"
          data-testid={`template-mgmt-${template.id}`}
        >
          <div className="mgmt-line1">
            <span className="tname">{template.name}</span>
          </div>
          <div className="mgmt-line2">
            <span className="minis">
              {template.quick_picks.map((value) => (
                <span
                  key={value}
                  className={`mini-chip${value > 0 ? " pos" : " neg"}`}
                >
                  {/* Always signed: + for positives (negatives carry −). */}
                  {value > 0 ? `+${value}` : value}
                </span>
              ))}
            </span>
            <span className="leader">
              {template.leader_rule !== "off" && (
                <svg
                  className="star"
                  width="16"
                  height="16"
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
              {leaderLabel(template.leader_rule)}
            </span>
          </div>
          <div className="mgmt-actions">
            <button
              type="button"
              data-testid={`template-edit-${template.id}`}
              className="act"
              onClick={(event) =>
                openEditor(
                  {
                    id: template.id,
                    name: template.name,
                    quick_picks: [...template.quick_picks],
                    leader_rule: template.leader_rule,
                    // Legacy rows lack the field → resolve ALLOW (D-26).
                    allow_negative: effectiveAllowNegative(template),
                    // Legacy rows lack the field → resolve 0 (starting-score).
                    starting_score: effectiveStartingScore(template),
                  },
                  event.currentTarget,
                )
              }
            >
              Edit
            </button>
            <button
              type="button"
              data-testid={`template-duplicate-${template.id}`}
              className="act"
              onClick={(event) =>
                openEditor(
                  {
                    name: `${template.name} copy`,
                    quick_picks: [...template.quick_picks],
                    leader_rule: template.leader_rule,
                    // Duplicate carries the stored value (D-26).
                    allow_negative: effectiveAllowNegative(template),
                    // Duplicate carries the stored starting score verbatim.
                    starting_score: effectiveStartingScore(template),
                  },
                  event.currentTarget,
                )
              }
            >
              Duplicate
            </button>
            <button
              type="button"
              data-testid={`template-delete-${template.id}`}
              className="act danger"
              aria-label={`Delete ${template.name}`}
              onClick={(event) => {
                deleteOpenerRef.current = event.currentTarget;
                setDeleteError(null);
                setDeleteTarget(template);
              }}
            >
              Delete
            </button>
          </div>
        </div>
      ))}
      {userTemplates !== null && sortedUsers.length === 0 && (
        <p className="empty" data-testid="templates-empty">
          No saved templates yet — duplicate a preset or create your own.
        </p>
      )}
      {/* Dashed "+" card at the END of the list (D-21). */}
      <section className="card addcard" aria-label="Create a template">
        <button
          data-testid="new-template-button"
          className="add-prompt"
          onClick={(event) =>
            openEditor(
              {
                name: "",
                quick_picks: [...QUICK_PICK_INCREMENT_DEFAULTS],
                leader_rule: "high",
                // Fresh templates default to ALLOW (D-26).
                allow_negative: true,
                // Fresh templates start at 0 (starting-score).
                starting_score: 0,
              },
              event.currentTarget,
            )
          }
        >
          <span className="plus" aria-hidden="true">
            +
          </span>{" "}
          New template
        </button>
      </section>
      {/* Editor sheet (create / edit / duplicate): name + quick picks +
          leader rule, validated save (fail-fast — nothing written on an
          invalid draft). */}
      {editorSheet.mounted && editor && (
        <>
          <div
            className={`scrim${editorSheet.open ? " show" : ""}`}
            data-testid="template-editor-scrim"
            aria-hidden="true"
            onClick={editorSheet.closeSheet}
          />
          <section
            ref={editorSheet.sheetRef}
            tabIndex={-1}
            className={`sheet${editorSheet.open ? " open" : ""}`}
            data-testid="template-editor-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={editor.id ? "Edit template" : "New template"}
          >
            <div className="sheet-head">
              <h2 className="sheet-title">
                {editor.id ? "Edit template" : "New template"}
              </h2>
              <button
                type="button"
                data-testid="template-editor-close"
                className="closebtn"
                aria-label="Close"
                onClick={editorSheet.closeSheet}
              >
                ✕
              </button>
            </div>
            <label className="field-label" htmlFor="template-editor-name-input">
              Template name
            </label>
            <input
              id="template-editor-name-input"
              ref={nameInputRef}
              data-testid="template-editor-name-input"
              className="search"
              type="text"
              placeholder="e.g. Friday darts"
              autoComplete="off"
              value={editor.name}
              onChange={(event) => {
                const value = event.target.value;
                setEditor((prev) => (prev ? { ...prev, name: value } : prev));
                if (editorError) setEditorError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void saveEditor();
                }
              }}
            />
            <div className="editor-block">
              <PickSelector
                label="Quick picks"
                value={editor.quick_picks}
                onChange={(values) =>
                  setEditor((prev) =>
                    prev ? { ...prev, quick_picks: values } : prev,
                  )
                }
              />
            </div>
            <span className="sublabel">Leader</span>
            <div
              className="seg"
              role="group"
              aria-label="Leader rule"
              data-testid="template-editor-leader"
            >
              {(["high", "low", "off"] as const).map((rule) => (
                <button
                  key={rule}
                  type="button"
                  data-testid={`template-editor-leader-${rule}`}
                  className={`seg-btn${editor.leader_rule === rule ? " sel" : ""}`}
                  aria-pressed={editor.leader_rule === rule}
                  onClick={() =>
                    setEditor((prev) =>
                      prev ? { ...prev, leader_rule: rule } : prev,
                    )
                  }
                >
                  {rule === "high" ? "Highest" : rule === "low" ? "Lowest" : "Off"}
                </button>
              ))}
            </div>
            <p className="hint">{LEADER_HINTS[editor.leader_rule]}</p>
            {/* Negative-scores option (D-26): segmented control, same
                convention as the leader rule. Draft carries an explicit
                boolean; Save persists it verbatim. */}
            <span className="sublabel">Negative scores</span>
            <div
              className="seg"
              role="group"
              aria-label="Allow negative scores"
              data-testid="template-editor-negatives"
            >
              <button
                type="button"
                data-testid="template-editor-negatives-allowed"
                className={`seg-btn${editor.allow_negative ? " sel" : ""}`}
                aria-pressed={editor.allow_negative}
                onClick={() =>
                  setEditor((prev) =>
                    prev ? { ...prev, allow_negative: true } : prev,
                  )
                }
              >
                Allowed
              </button>
              <button
                type="button"
                data-testid="template-editor-negatives-clamped"
                className={`seg-btn${editor.allow_negative ? "" : " sel"}`}
                aria-pressed={!editor.allow_negative}
                onClick={() =>
                  setEditor((prev) =>
                    prev ? { ...prev, allow_negative: false } : prev,
                  )
                }
              >
                Clamped at 0
              </button>
            </div>
            {/* Starting score (starting-score): label ABOVE the input with a
                ≥12px gap (D-21), integer text input, hint line under the
                field. Negatives allowed everywhere (D-b) — validation is
                integer-only, fail-fast at save. */}
            <label
              className="field-label"
              htmlFor="template-editor-starting-score-input"
            >
              Starting score
            </label>
            <input
              id="template-editor-starting-score-input"
              data-testid="template-editor-starting-score-input"
              className="search"
              type="text"
              inputMode="numeric"
              placeholder="0"
              autoComplete="off"
              value={startingScoreText}
              onChange={(event) => {
                setStartingScoreText(event.target.value);
                if (editorError) setEditorError(null);
              }}
            />
            <p className="hint">Score every player starts at.</p>
            {editorError && (
              <p data-testid="template-editor-error" role="alert" className="clamp-cue">
                {editorError}
              </p>
            )}
            <div className="sheet-actions">
              <button
                data-testid="template-editor-save"
                className="primary"
                disabled={saving}
                onClick={() => void saveEditor()}
              >
                Save
              </button>
              <button
                data-testid="template-editor-cancel"
                onClick={editorSheet.closeSheet}
              >
                Cancel
              </button>
            </div>
          </section>
        </>
      )}
      {/* Two-step delete confirmation (DESIGN.md v1.7 D-25): centered
          sticker card over the scrim — the app's two-step destructive
          pattern in overlay form (prototype 03). Started games keep their
          scoring regardless (PLAN §2). */}
      {deleteTarget && (
        <div className="overlay" data-testid="delete-overlay">
          <div
            className="oshim"
            data-testid="delete-overlay-shim"
            onClick={closeDeleteOverlay}
          />
          <div
            className="obox"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-overlay-msg"
            data-testid="delete-overlay-box"
          >
            <p className="msg" id="delete-overlay-msg">
              Delete{" "}
              <strong data-testid="delete-overlay-name">
                "{deleteTarget.name}"
              </strong>
              ? Games already started keep their scoring.
            </p>
            {deleteError && (
              <p role="alert" className="clamp-cue">
                {deleteError}
              </p>
            )}
            <div className="obtns">
              <button
                data-testid="delete-confirm-button"
                className="dangerbtn"
                disabled={deleting}
                onClick={() => void confirmDelete()}
              >
                Delete
              </button>
              <button
                ref={deleteCancelRef}
                data-testid="delete-cancel-button"
                className="ghostbtn"
                onClick={closeDeleteOverlay}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
