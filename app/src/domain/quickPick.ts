// Quick-pick increment defaults (PLAN: single-tap chips sized for thumb use).
// These ARE the Classic template's values (domain/templates.ts references
// them as the single source of truth) and the fallback for legacy games whose
// rows predate the snapshot columns (effectiveQuickPicks). The per-app
// settings store that used to hold them is retired (game-templates D-25);
// the `settings` table survives only as the boot-migration source.

export const QUICK_PICK_INCREMENT_DEFAULTS: readonly number[] = [1, 5, 10];

/** Parse one pick value: optional leading +/- , digits only, non-zero integer,
 * |value| <= 999 (chips are one-tap; keep them small). Returns
 * { ok: true, value } or { ok: false, error }. Rejects "0", "-0", "2.5",
 * "1e3", "abc". */
export function parsePickValue(input: string):
  | { ok: true; value: number }
  | { ok: false; error: string } {
  const trimmed = input.trim();
  // Digits only after an optional sign: rejects non-integers ("2.5"),
  // exponent notation ("1e3"), and anything non-numeric ("abc").
  if (!/^[-+]?\d+$/.test(trimmed)) {
    return { ok: false, error: `"${input}" is not an integer.` };
  }
  const value = Number(trimmed);
  // Catches "0" and "-0".
  if (value === 0) {
    return { ok: false, error: `Value must be non-zero (got ${trimmed}).` };
  }
  if (Math.abs(value) > 999) {
    return { ok: false, error: `Magnitude too large — use at most ±999 (got ${trimmed}).` };
  }
  return { ok: true, value };
}

/** A stored pick set is valid iff it is a non-empty array of non-zero ints. */
export function isValidPickList(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((n) => Number.isInteger(n) && n !== 0)
  );
}

/** Per-game resolution: the game's own set when valid, else the app-level
 * fallback (which callers pass in already-resolved). */
export function effectiveQuickPicks(
  game: { quick_picks?: unknown } | undefined,
  fallback: readonly number[],
): number[] {
  if (game) {
    const qp = game.quick_picks;
    // An explicit empty list is a deliberate "no quick picks" choice — the
    // custom-delta "custom-only" preset (D-27) ships quick_picks: [] so its
    // chip row shows only the "+/−" chip. Preserve it; absent/invalid still
    // falls back (legacy rows, bad data).
    if (Array.isArray(qp) && qp.length === 0) return [];
    if (isValidPickList(qp)) return [...qp];
  }
  return [...fallback];
}
