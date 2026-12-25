// BUILT_IN_TEMPLATES catalog + validation helpers + picker row helpers
// (game-templates PLAN §1/§6, D-25 picker ordering).
import { describe, expect, it } from "vitest";

import { QUICK_PICK_INCREMENT_DEFAULTS } from "./quickPick";
import {
  BUILT_IN_TEMPLATES,
  buildPickerRows,
  filterPickerRows,
  findPickerRow,
  isValidTemplateName,
  isValidTemplateInput,
} from "./templates";
import type { GameTemplate } from "./types";

describe("BUILT_IN_TEMPLATES", () => {
  it("is ordered with Classic pinned first (default selection + legacy fallback)", () => {
    expect(BUILT_IN_TEMPLATES[0]?.name).toBe("Classic");
  });

  it("ships the built-in presets in order", () => {
    expect(BUILT_IN_TEMPLATES.map((t) => t.name)).toEqual([
      "Classic",
      "Cornhole",
      "Basketball",
      "Penalty",
      "Free scoring",
    ]);
    expect(BUILT_IN_TEMPLATES.map((t) => t.quick_picks)).toEqual([
      [1, 5, 10],
      [1, 3],
      [1, 2, 3],
      [-1, -5, -10],
      [],
    ]);
    expect(BUILT_IN_TEMPLATES.map((t) => t.leader_rule)).toEqual([
      "high",
      "high",
      "high",
      "high",
      "high",
    ]);
  });

  it("Classic's picks ARE QUICK_PICK_INCREMENT_DEFAULTS (single source of truth)", () => {
    expect(BUILT_IN_TEMPLATES[0]?.quick_picks).toEqual([
      ...QUICK_PICK_INCREMENT_DEFAULTS,
    ]);
  });

  it("demonstrates negative picks (Penalty) — closest to zero leads", () => {
    const penalty = BUILT_IN_TEMPLATES.find((t) => t.name === "Penalty");
    expect(penalty?.quick_picks).toEqual([-1, -5, -10]);
    expect(penalty?.leader_rule).toBe("high");
  });

  it("every entry passes save-validation (duplicate-able into a user template as-is)", () => {
    for (const preset of BUILT_IN_TEMPLATES) {
      expect(isValidTemplateInput(preset)).toBe(true);
    }
  });
});

describe("isValidTemplateName", () => {
  it("accepts non-empty names, incl. whitespace-padded ones", () => {
    expect(isValidTemplateName("Classic")).toBe(true);
    expect(isValidTemplateName(" My picks ")).toBe(true);
    expect(isValidTemplateName("a")).toBe(true);
  });

  it("rejects empty, whitespace-only, and non-string names", () => {
    expect(isValidTemplateName("")).toBe(false);
    expect(isValidTemplateName("   ")).toBe(false);
    expect(isValidTemplateName("\t\n ")).toBe(false);
    expect(isValidTemplateName(undefined)).toBe(false);
    expect(isValidTemplateName(null)).toBe(false);
    expect(isValidTemplateName(5)).toBe(false);
  });
});

describe("isValidTemplateInput", () => {
  const valid = {
    name: "Test",
    quick_picks: [1, -5],
    leader_rule: "high" as const,
  };

  it("accepts valid input for every leader rule (negatives allowed)", () => {
    expect(isValidTemplateInput(valid)).toBe(true);
    for (const leader_rule of ["high", "low", "off"] as const) {
      expect(isValidTemplateInput({ ...valid, leader_rule })).toBe(true);
    }
  });

  it("rejects empty/whitespace-only names", () => {
    expect(isValidTemplateInput({ ...valid, name: "" })).toBe(false);
    expect(isValidTemplateInput({ ...valid, name: "   " })).toBe(false);
  });

  it("rejects invalid pick lists (empty, zero, non-int, non-numeric)", () => {
    expect(isValidTemplateInput({ ...valid, quick_picks: [] })).toBe(false);
    expect(isValidTemplateInput({ ...valid, quick_picks: [0] })).toBe(false);
    expect(isValidTemplateInput({ ...valid, quick_picks: [1, 0, 2] })).toBe(false);
    expect(isValidTemplateInput({ ...valid, quick_picks: [1, 2.5] })).toBe(false);
    expect(isValidTemplateInput({ ...valid, quick_picks: ["1" as never] })).toBe(false);
  });

  it("accepts empty quick_picks ONLY when custom_delta is on (D-27 custom-only preset)", () => {
    expect(
      isValidTemplateInput({ ...valid, quick_picks: [], custom_delta: true }),
    ).toBe(true);
    // Empty picks without custom_delta stay invalid.
    expect(isValidTemplateInput({ ...valid, quick_picks: [] })).toBe(false);
    expect(
      isValidTemplateInput({ ...valid, quick_picks: [], custom_delta: false }),
    ).toBe(false);
  });

  it("rejects a non-boolean custom_delta; absent stays valid", () => {
    expect(isValidTemplateInput({ ...valid, custom_delta: true })).toBe(true);
    expect(isValidTemplateInput({ ...valid, custom_delta: false })).toBe(true);
    expect(isValidTemplateInput(valid)).toBe(true);
    expect(
      isValidTemplateInput({ ...valid, custom_delta: "yes" as never }),
    ).toBe(false);
  });

  it("rejects invalid leader rules", () => {
    expect(
      isValidTemplateInput({ ...valid, leader_rule: "middle" as never }),
    ).toBe(false);
    expect(
      isValidTemplateInput({ ...valid, leader_rule: undefined as never }),
    ).toBe(false);
  });

  it("accepts a starting_score integer, incl. negatives and 0 (D-b)", () => {
    expect(isValidTemplateInput({ ...valid, starting_score: 20 })).toBe(true);
    expect(isValidTemplateInput({ ...valid, starting_score: 0 })).toBe(true);
    expect(isValidTemplateInput({ ...valid, starting_score: -5 })).toBe(true);
    // No magnitude cap (D-b): large integers stay valid.
    expect(isValidTemplateInput({ ...valid, starting_score: 1_000_000 })).toBe(
      true,
    );
  });

  it("rejects a non-integer starting_score; absent stays valid", () => {
    expect(
      isValidTemplateInput({ ...valid, starting_score: 2.5 }),
    ).toBe(false);
    expect(
      isValidTemplateInput({
        ...valid,
        starting_score: "20" as never,
      }),
    ).toBe(false);
    expect(
      isValidTemplateInput({ ...valid, starting_score: NaN }),
    ).toBe(false);
    // Absent is valid — the repository stores the 0 default.
    expect(isValidTemplateInput(valid)).toBe(true);
  });

  it("accepts a save-as draft shape (Custom picks + rule + typed name)", () => {
    // The New Game screen's "Save as template…" hands exactly this shape:
    // the manual draft (picks + leader rule) plus the typed name.
    const draft = {
      name: "  Friday darts ",
      quick_picks: [-1, -5, 20],
      leader_rule: "high" as const,
    };
    expect(isValidTemplateInput(draft)).toBe(true);
    expect(isValidTemplateInput({ ...draft, name: "   " })).toBe(false);
  });
});

describe("picker row helpers (D-25)", () => {
  const userTemplate = (id: string, name: string): GameTemplate => ({
    id,
    name,
    quick_picks: [2, -3],
    leader_rule: "high",
    created_at: 1,
    updated_at: 1,
  });

  it("orders presets first in catalog order, user templates alphabetical, Custom LAST", () => {
    const rows = buildPickerRows([
      userTemplate("u1", "zebra nights"),
      userTemplate("u2", "Alpha"),
      userTemplate("u3", "mid"),
    ]);
    expect(rows.map((r) => r.name)).toEqual([
      "Classic",
      "Cornhole",
      "Basketball",
      "Penalty",
      "Free scoring",
      // users alphabetical, case-insensitive ("Alpha" < "mid" < "zebra")
      "Alpha",
      "mid",
      "zebra nights",
      "Custom",
    ]);
    expect(rows[rows.length - 1]?.kind).toBe("custom");
  });

  it("gives every row a stable selection key (preset:<n> / user:<id> / custom)", () => {
    const rows = buildPickerRows([userTemplate("abc", "My picks")]);
    const keys = rows.map((r) => r.key);
    expect(keys).toContain("preset:0");
    expect(keys).toContain("user:abc");
    expect(keys).toContain("custom");
    expect(keys).toHaveLength(BUILT_IN_TEMPLATES.length + 2);
  });

  it("user rows carry starting_score when stored; absent stays absent (D-26 pattern)", () => {
    const rows = buildPickerRows([
      { ...userTemplate("u1", "Handicap"), starting_score: -5 },
      userTemplate("u2", "Plain"),
    ]);
    const withStart = rows.find((r) => r.key === "user:u1");
    const withoutStart = rows.find((r) => r.key === "user:u2");
    expect(
      withStart && withStart.kind === "user" && withStart.starting_score,
    ).toBe(-5);
    // Legacy-style rows keep the field ABSENT (not undefined-valued).
    expect(withoutStart && !("starting_score" in withoutStart)).toBe(true);
  });

  it("preset rows never carry starting_score (the catalog ships no field → 0)", () => {
    const rows = buildPickerRows([]);
    for (const row of rows) {
      if (row.kind === "preset") {
        expect("starting_score" in row).toBe(false);
      }
    }
  });

  it("carries custom_delta on preset + user rows; absent stays absent (D-27)", () => {
    const rows = buildPickerRows([
      { ...userTemplate("u1", "Dial"), custom_delta: true },
      userTemplate("u2", "Plain"),
    ]);
    // The Free scoring preset (catalog index 4) carries custom_delta: true.
    const freeScoring = rows.find((r) => r.key === "preset:4");
    expect(
      freeScoring && "custom_delta" in freeScoring && freeScoring.custom_delta,
    ).toBe(true);
    // A user template that stored custom_delta carries it; a legacy row stays absent.
    const userDial = rows.find((r) => r.key === "user:u1");
    expect(userDial && "custom_delta" in userDial && userDial.custom_delta).toBe(
      true,
    );
    const userPlain = rows.find((r) => r.key === "user:u2");
    expect(userPlain && !("custom_delta" in userPlain)).toBe(true);
  });

  it("user rows carry their stored values; the Custom row carries none", () => {
    const rows = buildPickerRows([userTemplate("abc", "My picks")]);
    const userRow = rows.find((r) => r.kind === "user");
    expect(userRow && userRow.kind === "user" && userRow.id).toBe("abc");
    expect(userRow && userRow.kind === "user" && userRow.quick_picks).toEqual([
      2, -3,
    ]);
    const customRow = rows.find((r) => r.kind === "custom");
    expect(customRow && !("quick_picks" in customRow)).toBe(true);
  });

  it("filterPickerRows matches names case-insensitively; blank query keeps all", () => {
    const rows = buildPickerRows([]);
    expect(filterPickerRows(rows, "COR").map((r) => r.name)).toEqual([
      "Cornhole",
      "Free scoring", // "sCORing" — substring match includes the D-27 preset
    ]);
    expect(filterPickerRows(rows, "custom").map((r) => r.name)).toEqual([
      "Custom",
    ]);
    expect(filterPickerRows(rows, "   ")).toHaveLength(rows.length);
    expect(filterPickerRows(rows, "zzz")).toEqual([]);
  });

  it("findPickerRow resolves a row by key; unknown keys are undefined", () => {
    const rows = buildPickerRows([userTemplate("abc", "My picks")]);
    expect(findPickerRow(rows, "user:abc")?.name).toBe("My picks");
    expect(findPickerRow(rows, "preset:0")?.name).toBe("Classic");
    expect(findPickerRow(rows, "nope")).toBeUndefined();
  });
});
