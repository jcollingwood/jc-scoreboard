// Table-driven tests for the game-config resolution helpers (PLAN: optional
// games.leader_rule / players.color fall back when absent — legacy rows).
import { describe, expect, it } from "vitest";

import {
  CRAYON_COLORS,
  effectiveAllowNegative,
  effectiveCrayonColor,
  effectiveLeaderRule,
} from "./gameConfig";

describe("effectiveLeaderRule", () => {
  it("passes through valid stored rules", () => {
    expect(effectiveLeaderRule({ leader_rule: "high" })).toBe("high");
    expect(effectiveLeaderRule({ leader_rule: "low" })).toBe("low");
    expect(effectiveLeaderRule({ leader_rule: "off" })).toBe("off");
  });

  it("falls back to high for a missing field", () => {
    expect(effectiveLeaderRule({})).toBe("high");
    expect(effectiveLeaderRule({ leader_rule: undefined })).toBe("high");
  });

  it("falls back to high for invalid values or a missing game", () => {
    expect(effectiveLeaderRule({ leader_rule: "sideways" })).toBe("high");
    expect(effectiveLeaderRule({ leader_rule: null })).toBe("high");
    expect(effectiveLeaderRule({ leader_rule: 3 })).toBe("high");
    expect(effectiveLeaderRule(undefined)).toBe("high");
  });
});

describe("effectiveAllowNegative", () => {
  it("passes through stored booleans", () => {
    expect(effectiveAllowNegative({ allow_negative: true })).toBe(true);
    expect(effectiveAllowNegative({ allow_negative: false })).toBe(false);
  });

  it("defaults to ALLOW for a missing field", () => {
    // Legacy games/templates pre-date the field — they allow negatives
    // (D-26 reverses D-16's rejection; makes the Penalty preset usable).
    expect(effectiveAllowNegative({})).toBe(true);
    expect(effectiveAllowNegative({ allow_negative: undefined })).toBe(true);
  });

  it("defaults to ALLOW for invalid values or a missing row", () => {
    expect(effectiveAllowNegative({ allow_negative: "yes" })).toBe(true);
    expect(effectiveAllowNegative({ allow_negative: "true" })).toBe(true);
    expect(effectiveAllowNegative({ allow_negative: null })).toBe(true);
    expect(effectiveAllowNegative({ allow_negative: 1 })).toBe(true);
    expect(effectiveAllowNegative({ allow_negative: 0 })).toBe(true);
    expect(effectiveAllowNegative(undefined)).toBe(true);
  });
});

describe("effectiveCrayonColor", () => {
  it("passes through valid stored colors", () => {
    for (const color of CRAYON_COLORS) {
      // index 99 must NOT matter when a valid color is stored.
      expect(effectiveCrayonColor(color, 99)).toBe(color);
    }
  });

  it("falls back to index-cycling for a missing color", () => {
    expect(effectiveCrayonColor(undefined, 0)).toBe("red");
    expect(effectiveCrayonColor(undefined, 1)).toBe("blue");
    expect(effectiveCrayonColor(undefined, 2)).toBe("green");
    expect(effectiveCrayonColor(undefined, 3)).toBe("purple");
  });

  it("wraps the index cycle past the palette length", () => {
    expect(effectiveCrayonColor(undefined, 4)).toBe("red");
    expect(effectiveCrayonColor(undefined, 5)).toBe("blue");
    expect(effectiveCrayonColor(undefined, 10)).toBe("green");
  });

  it("falls back for invalid stored values", () => {
    expect(effectiveCrayonColor("orange", 2)).toBe("green");
    expect(effectiveCrayonColor(null, 1)).toBe("blue");
    expect(effectiveCrayonColor(42, 3)).toBe("purple");
  });
});