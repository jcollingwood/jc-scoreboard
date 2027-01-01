// Revolve-dial draft math (D-29) — pure functions ported from the approved
// prototype (docs/features/batch-scoring/design/05-odometer.html).
//
// The scoring sheet's draft is ONE signed value fed by the revolve dial and
// the quick-pick chips (the row always includes default −1/+1); nothing
// commits until Apply. The dial
// is dragged RELATIVELY: a pointer move contributes its angular delta (CW =
// add, CCW = subtract) to a FLOAT accumulator owned by the component; the
// committed value is the integer snap of the accumulator. The draft is
// UNBOUNDED (D-29 — no session cap); the only gate is the D-26/D-28
// below-zero floor applied at COMMIT (negatives-off games).

/** Points contributed by one full revolution — configurable constant
 *  (per-game setting deferred, D-29). 18° = 1 point at this default. */
export const PER_TURN = 20;

/** Raw point contribution of a rotation of `degrees` (may be fractional). */
export function spinPoints(degrees: number): number {
  return (degrees / 360) * PER_TURN;
}

/** Normalize a raw angular difference to [−180, 180) — survives the ±180
 *  wrap so a drag that crosses the 6 o'clock seam keeps its direction.
 *  Per-MOVE contract: pointer moves are small; a single move never carries
 *  more than half a revolution (180° resolves to −180). Multi-revolution
 *  drags arrive as a sequence of moves (see spinDial in the harness). */
export function wrapDegrees(d: number): number {
  return ((d + 540) % 360) - 180;
}

/** Advance a float accumulator by one pointer-move delta (degrees). The
 *  caller keeps the accumulator between moves; it is UNBOUNDED (D-29). */
export function advanceSpin(acc: number, degrees: number): number {
  return acc + spinPoints(wrapDegrees(degrees));
}

/** Integer snap of the accumulator (1-point granularity). */
export function snapSpin(acc: number): number {
  return Math.round(acc);
}

/** Within-lap position of a signed value: 0..PER_TURN (−5 → 15 at 20/lap).
 *  The odometer: the handle shows the within-lap position; completed laps
 *  render as a full ring (rendering concern, not modeled here). */
export function posOf(v: number): number {
  return ((v % PER_TURN) + PER_TURN) % PER_TURN;
}

/** Dial angle (degrees) for a within-lap position: 0 = 12 o'clock,
 *  clockwise positive. Handle point: (CX + R·sin θ, CY − R·cos θ). */
export function thetaOf(pos: number): number {
  return (pos / PER_TURN) * 360;
}

/** Delta to COMMIT (D-26 gate / D-28 clamp-at-total refinement): with
 *  negatives OFF, a delta that would push the total below 0 clamps at the
 *  player's total; with negatives ALLOWED (D-26 default) the delta passes
 *  through untouched. Mirrors GameScreen.applyDelta. */
export function commitDelta(
  total: number,
  delta: number,
  allowNegative: boolean,
): number {
  if (allowNegative) return delta;
  // INVARIANT: with negatives OFF a stored total is never below 0 — the
  // D-26 gate enforces it on every write path, so the clamp below never
  // sees a negative `total` (a negative total here would yield a bogus
  // "rescue" delta rather than a clamp).
  // `0 - total` (not `-total`) so a clamp at a zero total yields +0, not −0.
  return total + delta < 0 ? 0 - total : delta;
}

/** Projected total after committing `delta` — the sheet hero's preview
 *  ("42 → 59"); equals `total + commitDelta(...)`. */
export function projectedTotal(
  total: number,
  delta: number,
  allowNegative: boolean,
): number {
  return total + commitDelta(total, delta, allowNegative);
}