// formatEventTime tests (PLAN §3): time-only for the current local day,
// date + time otherwise. Timestamps are constructed relative to "now" so
// they land deterministically on today / yesterday / an earlier month.
import { describe, expect, it } from "vitest";

import { formatEventTime } from "./timeFormat";

describe("formatEventTime", () => {
  it("returns time-only for a timestamp on the current local day", () => {
    const now = new Date();
    // Noon today: unambiguously the same local day as "now".
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0);
    expect(formatEventTime(d.getTime())).toBe(d.toLocaleTimeString());
  });

  it("returns date + time for yesterday", () => {
    const now = new Date();
    const y = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 1, // normalizes across month/year boundaries
      9,
      30,
    );
    expect(formatEventTime(y.getTime())).toBe(
      `${y.toLocaleDateString()} ${y.toLocaleTimeString()}`,
    );
  });

  it("returns date + time for an earlier month", () => {
    const now = new Date();
    // A month guaranteed different from the current one.
    const m = (now.getMonth() + 6) % 12;
    const year = m < now.getMonth() ? now.getFullYear() - 1 : now.getFullYear();
    const d = new Date(year, m, 5, 14, 14);
    expect(formatEventTime(d.getTime())).toBe(
      `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`,
    );
    // And it must not be the bare time-only form.
    expect(formatEventTime(d.getTime())).not.toBe(d.toLocaleTimeString());
  });
});
