// Game-config resolution helpers (docs/features/game-config/PLAN.md):
// optional fields on games/players rows are resolved here so callers never
// branch on "field missing vs. present". Pure functions, unit-tested — the
// same pattern as effectiveQuickPicks in ./quickPick.ts.
import type { CrayonColor, LeaderRule } from "./types";

/** Crayon palette in cycle order (DESIGN.md v1). The index position also
 * defines the legacy fallback assignment for players without a stored
 * color — the same index-cycling GameScreen used before colors were
 * choosable. */
export const CRAYON_COLORS: readonly CrayonColor[] = [
  "red",
  "blue",
  "green",
  "purple",
];

function isCrayonColor(value: unknown): value is CrayonColor {
  return (
    typeof value === "string" &&
    (CRAYON_COLORS as readonly string[]).includes(value)
  );
}

/** Leader-rule resolution: the stored rule when valid, else "high" —
 * legacy games (no field) behave exactly like today's highest-scorer
 * rule (D-19). Mirrors effectiveQuickPicks' unknown-tolerant shape. */
export function effectiveLeaderRule(
  game: { leader_rule?: unknown } | undefined,
): LeaderRule {
  const rule = game?.leader_rule;
  return rule === "low" || rule === "off" ? rule : "high";
}

/** Allow-negative resolution (minor-refinements D-26): the stored boolean
 * when present and valid, else true — legacy games/templates (no field)
 * allow negative totals by default, which is what makes the built-in
 * Penalty preset usable (reverses D-16's "allowing negative totals"
 * rejection). Mirrors effectiveLeaderRule's unknown-tolerant shape. */
export function effectiveAllowNegative(
  row: { allow_negative?: unknown } | undefined,
): boolean {
  return typeof row?.allow_negative === "boolean" ? row.allow_negative : true;
}

/** Custom-delta resolution (custom-delta D-27): the stored boolean when
 * present and valid, else false — legacy games/templates (no field) have no
 * "+/−" chip, so the feature is opt-in. Mirrors effectiveAllowNegative's
 * unknown-tolerant shape, with the opposite default (allow_negative defaults
 * true; custom_delta defaults false). */
export function effectiveCustomDelta(
  row: { custom_delta?: unknown } | undefined,
): boolean {
  return typeof row?.custom_delta === "boolean" ? row.custom_delta : false;
}

/** Starting-score validation (starting-score, locked D-b): integer only —
 * negative starting scores are allowed EVERYWHERE (no clamp-at-0 gating, no
 * silent clamping) and there is NO magnitude cap (consistent with the
 * free-form edit). Shared by the UI cues and the repository backstop so the
 * rule never drifts between layers. */
export function isValidStartingScore(value: unknown): boolean {
  return Number.isInteger(value);
}

/** Starting-score resolution (starting-score): the stored integer when
 * valid, else 0 — legacy games/templates (no field) behave exactly like
 * today's zero-start games. Mirrors effectiveAllowNegative's unknown-
 * tolerant shape. */
export function effectiveStartingScore(
  row: { starting_score?: unknown } | undefined,
): number {
  const stored = row?.starting_score;
  return typeof stored === "number" && Number.isInteger(stored)
    ? stored
    : 0;
}

/** Player color resolution: the stored crayon when valid, else the
 * index-cycle fallback (legacy players get the color they would have
 * received from index-cycling before colors were choosable). */
export function effectiveCrayonColor(
  color: unknown,
  index: number,
): CrayonColor {
  if (isCrayonColor(color)) return color;
  return CRAYON_COLORS[index % CRAYON_COLORS.length];
}