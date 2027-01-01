// Table-driven tests for the revolve-dial draft math (D-29, PLAN §1).
import { describe, expect, it } from "vitest";

import {
  advanceSpin,
  commitDelta,
  PER_TURN,
  posOf,
  projectedTotal,
  snapSpin,
  spinPoints,
  thetaOf,
  wrapDegrees,
} from "./revolve";

describe("spinPoints", () => {
  // [degrees, points]
  const cases: Array<[number, number]> = [
    [360, 20],   // one full revolution
    [180, 10],   // half
    [90, 5],     // quarter
    [18, 1],     // one point at the default PER_TURN
    [-540, -30], // CCW 1.5 revolutions
    [9, 0.5],    // fractional — the accumulator keeps the remainder
  ];
  it.each(cases)("spinPoints(%i) === %i", (deg, pts) => {
    expect(spinPoints(deg)).toBeCloseTo(pts, 10);
  });
});

describe("wrapDegrees", () => {
  // [raw, normalized] — normalized lands in [−180, 180); +180 resolves to −180
  const cases: Array<[number, number]> = [
    [0, 0],
    [180, -180],   // half-revolution resolves CCW
    [-180, -180],
    [190, -170],   // crosses the +180 seam
    [-190, 170],   // crosses the −180 seam
    [359, -1],
    [-359, 1],
  ];
  it.each(cases)("wrapDegrees(%i) === %i", (raw, norm) => {
    expect(wrapDegrees(raw)).toBeCloseTo(norm, 10);
  });
});

/** Simulate a realistic drag: `totalDeg` applied as `steps` per-move deltas
 *  (the harness's spinDial does the same — moves stay under the 180° wrap). */
function spin(acc: number, totalDeg: number, steps = 24): number {
  let a = acc;
  const step = totalDeg / steps;
  for (let i = 0; i < steps; i++) a = advanceSpin(a, step);
  return a;
}

describe("advanceSpin + snapSpin (float accumulator, unbounded — D-29)", () => {
  it("1.5 revolutions CW = +30", () => {
    expect(snapSpin(spin(0, 540))).toBe(30);
  });

  it("sub-tick moves stack: two 9° moves = +1, not 0", () => {
    const acc = advanceSpin(advanceSpin(0, 9), 9); // 0.5 + 0.5
    expect(acc).toBeCloseTo(1, 10);
    expect(snapSpin(acc)).toBe(1);
  });

  it("integer snap rounds the fractional remainder", () => {
    const acc = advanceSpin(0.5, 18); // 0.5 + 1 = 1.5
    expect(snapSpin(acc)).toBe(2);
  });

  it("UNBOUNDED: a +110-point spin keeps its full amount (no session cap)", () => {
    const acc = spin(0, 1980, 110); // 1980° / 110 moves of 18° = +110
    expect(snapSpin(acc)).toBe(110);
    expect(snapSpin(advanceSpin(acc, 90))).toBe(115); // chip-scale +5 on top
  });

  it("CCW subtracts past zero", () => {
    expect(snapSpin(spin(5, -540))).toBe(-25);
  });
});

describe("posOf / thetaOf (odometer geometry)", () => {
  // [value, within-lap position]
  const posCases: Array<[number, number]> = [
    [0, 0],
    [5, 5],
    [20, 0],   // completed lap → back at 12 o'clock
    [25, 5],
    [-5, 15],  // −5 ≡ 15 within a lap (handle at 9 o'clock at 20/lap)
    [-20, 0],
    [-25, 15],
    [115, 15],
  ];
  it.each(posCases)("posOf(%i) === %i", (v, p) => {
    expect(posOf(v)).toBe(p);
  });

  // [position, degrees] — 0 = 12 o'clock, CW positive
  const thetaCases: Array<[number, number]> = [
    [0, 0],
    [5, 90],
    [10, 180],
    [15, 270],
    [20, 360],
  ];
  it.each(thetaCases)("thetaOf(%i) === %i", (p, deg) => {
    expect(thetaOf(p)).toBe(deg);
  });

  it("PER_TURN default is 20 (18° per point)", () => {
    expect(PER_TURN).toBe(20);
    expect(360 / PER_TURN).toBe(18);
  });
});

describe("commitDelta / projectedTotal (D-26 gate, D-28 clamp-at-total)", () => {
  // negatives OFF: below-zero clamps at the total
  it("clamps a below-zero delta at the total", () => {
    expect(commitDelta(42, -50, false)).toBe(-42);
    expect(commitDelta(42, -42, false)).toBe(-42); // exact-to-zero edge
    expect(commitDelta(42, 10, false)).toBe(10);   // positives pass through
  });

  it("zero total + negative delta clamps to +0 (never −0)", () => {
    const d = commitDelta(0, -5, false);
    expect(d).toBe(0);
    expect(Object.is(d, -0)).toBe(false);
  });

  // negatives ALLOWED (D-26 default): no clamp at all
  it("passes deltas through untouched when negatives are allowed", () => {
    expect(commitDelta(42, -50, true)).toBe(-50);
    expect(commitDelta(-5, 2, true)).toBe(2);
    expect(commitDelta(0, -115, true)).toBe(-115); // unbounded, negative total
  });

  // hero preview "42 → 59"
  it("projectedTotal mirrors the hero preview", () => {
    expect(projectedTotal(42, 17, false)).toBe(59);
    expect(projectedTotal(42, -50, false)).toBe(0);  // clamped preview
    expect(projectedTotal(42, -50, true)).toBe(-8);  // negatives allowed
    expect(projectedTotal(0, -5, false)).toBe(0);
  });
});