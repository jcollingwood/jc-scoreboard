// Built-in template catalog + validation helpers (game-templates PLAN §1/§6).
// Presets are code-shipped and immutable: they are NEVER written to Dexie, so
// they cannot be edited, deleted, or drifted by user data — and app updates
// can add/adjust presets with zero migration or seed-flag logic. Editing a
// preset = duplicate: the UI creates a user template pre-filled with the
// preset's values (new id, user renames it).
import { isValidStartingScore } from "./gameConfig";
import { isValidPickList, QUICK_PICK_INCREMENT_DEFAULTS } from "./quickPick";
import type { GameTemplate, LeaderRule } from "./types";

/** The user-controllable fields of a template. `id` + timestamps are assigned
 * at create/save time and are never carried by this shape (the repository
 * fills them); built-in catalog entries share the same shape so a duplicate
 * can be created from a preset verbatim. */
export interface TemplateInput {
  name: string;
  quick_picks: number[];
  leader_rule: LeaderRule;
  /** Whether games started from this template allow negative totals
   * (minor-refinements D-26). Optional: the repository persists an
   * explicit boolean (omitted → true, the ALLOW default), so half-typed
   * callers stay valid. */
  allow_negative?: boolean;
  /** Default starting score for games started from this template
   * (starting-score). Optional: the repository persists an explicit
   * integer (omitted → 0), so half-typed callers stay valid. Integers
   * only — negatives allowed everywhere, no cap (locked D-b). */
  starting_score?: number;
  /** Whether games started from this template use the custom-delta "+/−"
   * chip (D-27). Optional: the repository persists an explicit boolean
   * (omitted → false, the opt-in OFF default), so half-typed callers stay
   * valid. */
  custom_delta?: boolean;
}

/** Ordered built-in catalog (PLAN §6). Classic is pinned first because it is
 * the default selection AND the legacy-game fallback; its picks reference
 * QUICK_PICK_INCREMENT_DEFAULTS — the single source of truth (PLAN §3). All
 * except Classic are explicitly example/placeholder content (per the feature
 * request) — users duplicate and tune them into their own. */
export const BUILT_IN_TEMPLATES: readonly TemplateInput[] = [
  // Built-in default; legacy games resolve to these values too.
  {
    name: "Classic",
    quick_picks: [...QUICK_PICK_INCREMENT_DEFAULTS],
    leader_rule: "high",
  },
  // Real cornhole bag values (1-pt / 3-pt).
  { name: "Cornhole", quick_picks: [1, 3], leader_rule: "high" },
  // Free throw / field goal / three.
  { name: "Basketball", quick_picks: [1, 2, 3], leader_rule: "high" },
  // All-negative counting, closest to zero leads; demonstrates negative picks
  // (revives D-21's deferred "Penalty template").
  { name: "Penalty", quick_picks: [-1, -5, -10], leader_rule: "high" },
  // Custom-delta only (D-27): no quick picks — the "+/−" dial chip is the
  // sole scoring control, for games with variable, non-increment scoring.
  { name: "Free scoring", quick_picks: [], leader_rule: "high", custom_delta: true },
];

function isLeaderRule(value: unknown): value is LeaderRule {
  return value === "high" || value === "low" || value === "off";
}

/** allow_negative is unknown-tolerant like the rest of the shape: absent
 * is valid (the repository defaults it to the ALLOW default), a stored
 * boolean passes, anything else is rejected. */
function isAllowNegative(value: unknown): boolean {
  return value === undefined || typeof value === "boolean";
}

/** starting_score is unknown-tolerant like the rest of the shape: absent
 * is valid (the repository defaults it to 0), a stored integer passes
 * (D-b: negatives allowed everywhere, no cap), anything else is rejected. */
function isStartingScore(value: unknown): boolean {
  return value === undefined || isValidStartingScore(value);
}

/** custom_delta is unknown-tolerant like the rest of the shape: absent is
 * valid (the repository defaults it to false — the opt-in OFF default), a
 * stored boolean passes, anything else is rejected (D-27). */
function isCustomDelta(value: unknown): boolean {
  return value === undefined || typeof value === "boolean";
}

/** Template names are non-empty after trim; NOT unique (ids are). */
export function isValidTemplateName(name: unknown): boolean {
  return typeof name === "string" && name.trim().length > 0;
}

/** Full save-validation (PLAN §5: fail-fast, never a silent bad row):
 * non-empty name + valid pick list (non-empty, non-zero ints, negatives
 * allowed) + valid leader rule + optional allow_negative boolean (D-26;
 * absent is valid — the repository stores the ALLOW default) + optional
 * starting_score integer (starting-score D-b: integers only, negatives
 * allowed everywhere, no cap; absent is valid — the repository stores 0).
 * Unknown-tolerant shape, mirroring effectiveQuickPicks/
 * effectiveLeaderRule — callers may hand in half-typed data (e.g. a parsed
 * draft) without a cast. */
export function isValidTemplateInput(input: TemplateInput): boolean {
  return (
    isValidTemplateName(input.name) &&
    // Quick picks: a valid non-empty list, OR an explicit empty list when the
    // custom-delta chip is on (the "custom-only" preset, D-27 — the dial is
    // the sole scoring control, so no quick picks are required). The empty
    // check runs FIRST — before isValidPickList's type guard — so the
    // number[]-typed field isn't narrowed to `never` for the `.length` read.
    ((Array.isArray(input.quick_picks) &&
      input.quick_picks.length === 0 &&
      input.custom_delta === true) ||
      isValidPickList(input.quick_picks)) &&
    isLeaderRule(input.leader_rule) &&
    isAllowNegative(input.allow_negative) &&
    isStartingScore(input.starting_score) &&
    isCustomDelta(input.custom_delta)
  );
}

/** One row of the New Game template picker sheet (D-25, 02 prototype).
 * Preset rows carry their catalog values; user rows carry their stored row
 * (id included — that id becomes `games.template_id` provenance); the
 * Custom sentinel row carries NO config — its values live in the screen's
 * manual draft state. Keys are stable selection ids: `preset:<catalog
 * index>` / `user:<id>` / `custom`. */
export type PickerRow =
  | {
      kind: "preset";
      key: string;
      name: string;
      quick_picks: number[];
      leader_rule: LeaderRule;
      /** Stored template value (D-26); presets never carry it — they
       * resolve to the ALLOW default via effectiveAllowNegative. */
      allow_negative?: boolean;
      /** Default starting score (starting-score); presets carry no field —
       * it resolves to 0 via effectiveStartingScore. */
      starting_score?: number;
      /** Whether games from this preset use the custom-delta chip (D-27);
       * presets without it resolve to false via effectiveCustomDelta. */
      custom_delta?: boolean;
    }
  | {
      kind: "user";
      key: string;
      id: string;
      name: string;
      quick_picks: number[];
      leader_rule: LeaderRule;
      /** Carried from the stored row (D-26); ABSENT on legacy rows —
       * resolves to the ALLOW default via effectiveAllowNegative. */
      allow_negative?: boolean;
      /** Carried from the stored row (starting-score); ABSENT on legacy
       * rows — resolves to 0 via effectiveStartingScore. */
      starting_score?: number;
      /** Carried from the stored row (D-27); ABSENT on legacy rows —
       * resolves to false via effectiveCustomDelta. */
      custom_delta?: boolean;
    }
  | { kind: "custom"; key: string; name: string };

/** Picker row ordering (D-25): presets FIRST in catalog order, then user
 * templates alphabetical by name (case-insensitive), Custom LAST. Pure —
 * the caller owns loading user rows (the screen loads them from the
 * templates table on mount). */
export function buildPickerRows(
  userTemplates: readonly GameTemplate[],
): PickerRow[] {
  const presetRows: PickerRow[] = BUILT_IN_TEMPLATES.map(
    (template, index): PickerRow => ({
      kind: "preset",
      key: `preset:${index}`,
      name: template.name,
      quick_picks: [...template.quick_picks],
      leader_rule: template.leader_rule,
      // Presets never carry the field (D-26): conditional spread keeps it
      // absent so effectiveAllowNegative resolves the ALLOW default.
      ...(template.allow_negative !== undefined
        ? { allow_negative: template.allow_negative }
        : {}),
      // Presets ship no starting score (starting-score): conditional
      // spread keeps it absent so effectiveStartingScore resolves 0.
      ...(template.starting_score !== undefined
        ? { starting_score: template.starting_score }
        : {}),
      // D-27: carry custom_delta; presets without it keep it absent so
      // effectiveCustomDelta resolves the OFF default.
      ...(template.custom_delta !== undefined
        ? { custom_delta: template.custom_delta }
        : {}),
    }),
  );
  const userRows: PickerRow[] = [...userTemplates]
    .sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    )
    .map(
      (template): PickerRow => ({
        kind: "user",
        key: `user:${template.id}`,
        id: template.id,
        name: template.name,
        quick_picks: [...template.quick_picks],
        leader_rule: template.leader_rule,
        // D-26: carry the stored value; legacy rows keep it absent.
        ...(template.allow_negative !== undefined
          ? { allow_negative: template.allow_negative }
          : {}),
        // starting-score: carry the stored default; legacy rows keep it
        // absent (resolves to 0).
        ...(template.starting_score !== undefined
          ? { starting_score: template.starting_score }
          : {}),
        // D-27: carry the stored custom_delta; legacy rows keep it absent.
        ...(template.custom_delta !== undefined
          ? { custom_delta: template.custom_delta }
          : {}),
      }),
    );
  const customRow: PickerRow = {
    kind: "custom",
    key: "custom",
    name: "Custom",
  };
  return [...presetRows, ...userRows, customRow];
}

/** Name filter for the picker sheet's search field: case-insensitive
 * substring match on the row name; blank/whitespace query shows everything.
 * Returns a new array — rows are never mutated. */
export function filterPickerRows(
  rows: readonly PickerRow[],
  query: string,
): PickerRow[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return [...rows];
  return rows.filter((row) => row.name.toLowerCase().includes(needle));
}

/** Selection lookup by row key — the screen keeps only the key in state and
 * re-derives the row, so a stale key (e.g. after a delete in another tab)
 * resolves to `undefined` and the caller falls back to a safe default. */
export function findPickerRow(
  rows: readonly PickerRow[],
  key: string,
): PickerRow | undefined {
  return rows.find((row) => row.key === key);
}
