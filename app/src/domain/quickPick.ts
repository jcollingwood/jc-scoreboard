// Quick-pick increment defaults (PLAN: single-tap chips sized for thumb use).
// Configurable per app via the settings table; these constants are the
// fallback/default when no valid stored value exists.

export const QUICK_PICK_INCREMENT_DEFAULTS: readonly number[] = [1, 5, 10];

/** Parse user input like "1, 5, 10" into validated increments.
 * Returns { ok: true, values } or { ok: false, error }. Rules:
 * - split on commas and/or whitespace; every token must be a positive integer
 *   (no zero, no negatives, no non-integers);
 * - duplicates are removed; result is sorted ascending;
 * - at least 1 and at most 4 values (4 chips is the max that fits one row
 *   in the 390px viewport). */
export function parseQuickPicks(
  input: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const tokens = input.trim().split(/[\s,]+/).filter((t) => t.length > 0);

  if (tokens.length === 0) {
    return { ok: false, error: "Enter at least one value." };
  }
  if (tokens.length > 4) {
    return { ok: false, error: "Use at most 4 values." };
  }

  const values = new Set<number>();
  for (const token of tokens) {
    // Digits only: rejects negatives ("-1"), non-integers ("2.5", "1e3"),
    // and anything non-numeric ("abc").
    if (!/^\d+$/.test(token)) {
      return { ok: false, error: `"${token}" is not a positive integer.` };
    }
    const n = Number(token);
    if (n <= 0) {
      return { ok: false, error: `Values must be greater than zero (got ${token}).` };
    }
    values.add(n);
  }

  return { ok: true, values: [...values].sort((a, b) => a - b) };
}
