// Table-driven tests for parsePickValue / effectiveQuickPicks (PLAN §2).
import { describe, expect, it } from "vitest";

import {
  effectiveQuickPicks,
  isValidPickList,
  parsePickValue,
  QUICK_PICK_INCREMENT_DEFAULTS,
} from "./quickPick";

describe("parsePickValue", () => {
  const validCases: Array<[string, number]> = [
    ["5", 5],
    ["-1", -1],
    ["+3", 3],
    ["999", 999], // max magnitude accepted
    ["-999", -999],
    [" 7 ", 7], // surrounding whitespace tolerated
  ];

  it.each(validCases)('parses %j → { ok: true, value: %d }', (input, expected) => {
    expect(parsePickValue(input)).toEqual({ ok: true, value: expected });
  });

  const invalidCases = [
    "", // empty
    "   ", // whitespace only
    "0", // zero is not allowed
    "-0", // negative zero is still zero
    "2.5", // non-integer
    "1e3", // exponent notation rejected
    "abc", // non-numeric
    "1000", // magnitude exceeds 999
    "-1000",
    "+0",
  ];

  it.each(invalidCases)('rejects %j with an error', (input) => {
    const result = parsePickValue(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.length).toBeGreaterThan(0);
  });

  it("keeps the default increments unchanged", () => {
    expect([...QUICK_PICK_INCREMENT_DEFAULTS]).toEqual([1, 5, 10]);
  });
});

describe("isValidPickList", () => {
  it("accepts non-empty arrays of non-zero ints (negatives allowed)", () => {
    expect(isValidPickList([1, 5])).toBe(true);
    expect(isValidPickList([-5, 2])).toBe(true);
    expect(isValidPickList([42])).toBe(true);
  });

  it("rejects empty arrays, non-arrays, zero and non-int entries", () => {
    expect(isValidPickList([])).toBe(false);
    expect(isValidPickList(undefined)).toBe(false);
    expect(isValidPickList(null)).toBe(false);
    expect(isValidPickList("1,5")).toBe(false);
    expect(isValidPickList([0])).toBe(false);
    expect(isValidPickList([-0])).toBe(false); // Number("-0") === 0
    expect(isValidPickList([1, 2.5])).toBe(false);
    expect(isValidPickList(["a"])).toBe(false);
  });
});

describe("effectiveQuickPicks", () => {
  const fallback = [1, 5, 10];

  it("prefers the game's own set when valid (incl. negatives)", () => {
    expect(effectiveQuickPicks({ quick_picks: [2, -3] }, fallback)).toEqual([2, -3]);
  });

  it("falls back for a missing field", () => {
    expect(effectiveQuickPicks({}, fallback)).toEqual(fallback);
  });

  it("preserves an explicit empty array (custom-only preset, D-27)", () => {
    expect(effectiveQuickPicks({ quick_picks: [] }, fallback)).toEqual([]);
  });

  it("falls back for non-int entries", () => {
    expect(effectiveQuickPicks({ quick_picks: [1, "5"] }, fallback)).toEqual(fallback);
    expect(effectiveQuickPicks({ quick_picks: [2.5] }, fallback)).toEqual(fallback);
  });

  it("falls back for zero entries", () => {
    expect(effectiveQuickPicks({ quick_picks: [0, -1] }, fallback)).toEqual(fallback);
  });

  it("falls back when the field is null or the game is undefined", () => {
    expect(effectiveQuickPicks({ quick_picks: null }, fallback)).toEqual(fallback);
    expect(effectiveQuickPicks(undefined, fallback)).toEqual(fallback);
  });

  it("returns copies, not references to either input", () => {
    const game = { quick_picks: [2] as number[] };
    const fb = [1, 5, 10];
    expect(effectiveQuickPicks(game, fb)).not.toBe(game.quick_picks);
    expect(effectiveQuickPicks(undefined, fb)).not.toBe(fb);
  });
});
