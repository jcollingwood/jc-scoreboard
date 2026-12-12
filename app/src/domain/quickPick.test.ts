// Table-driven tests for parseQuickPicks (PLAN §2 validation contract).
import { describe, expect, it } from "vitest";

import { parseQuickPicks, QUICK_PICK_INCREMENT_DEFAULTS } from "./quickPick";

describe("parseQuickPicks", () => {
  const validCases: Array<[string, number[]]> = [
    ["1, 5, 10", [1, 5, 10]],
    ["2 3", [2, 3]], // whitespace-separated
    ["7", [7]], // single value
    ["5, 1, 5", [1, 5]], // dedupe + sort ascending
    ["10,2,9,4", [2, 4, 9, 10]], // four values is the max
    ["  3 ,  1 ", [1, 3]], // surrounding whitespace tolerated
  ];

  it.each(validCases)('parses %j → { ok: true, values: %o }', (input, expected) => {
    expect(parseQuickPicks(input)).toEqual({ ok: true, values: expected });
  });

  const invalidCases = [
    "", // empty
    "   ", // whitespace only
    ",", // separators but no tokens
    "0", // zero is not positive
    "0, -1", // zero and negative (PLAN AC 7)
    "-1",
    "abc", // non-numeric
    "2.5", // non-integer
    "1e3", // exponent notation rejected
    "1,2,3,4,5", // five values exceeds the max of 4
  ];

  it.each(invalidCases)('rejects %j with an error', (input) => {
    const result = parseQuickPicks(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.length).toBeGreaterThan(0);
  });

  it("keeps the default increments unchanged", () => {
    expect([...QUICK_PICK_INCREMENT_DEFAULTS]).toEqual([1, 5, 10]);
  });
});
