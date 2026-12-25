// TemplatesRepository CRUD tests (fake-indexeddb), game-templates PLAN §2.
// Exactly the four mutation/read paths: list / get / save / remove.
import "fake-indexeddb/auto";

import { afterEach, describe, expect, it, vi } from "vitest";

import { ScoreEventsDb } from "./scoreEvents";
import { TemplatesRepository } from "./templates";

let dbCounter = 0;
function freshDb(): ScoreEventsDb {
  return new ScoreEventsDb(`test-templates-${dbCounter++}`);
}

const input = {
  name: "My picks",
  quick_picks: [2, -4],
  leader_rule: "high" as const,
};

// Date.now is spied (NOT fake timers — fake-indexeddb dispatches requests
// on real timers, which fake timers would freeze).
let nowSpy: ReturnType<typeof vi.spyOn> | undefined;
function freezeNow(value: number): void {
  nowSpy = vi.spyOn(Date, "now").mockReturnValue(value);
}

afterEach(() => {
  nowSpy?.mockRestore();
  nowSpy = undefined;
});

describe("TemplatesRepository", () => {
  it("list is empty on a fresh db", async () => {
    const repo = new TemplatesRepository(freshDb());
    expect(await repo.list()).toEqual([]);
  });

  it("save creates a row: fresh id, created_at === updated_at, values stored", async () => {
    freezeNow(1_000);
    const db = freshDb();
    const repo = new TemplatesRepository(db);

    const saved = await repo.save(input);
    expect(saved).toMatchObject({
      name: "My picks",
      quick_picks: [2, -4],
      leader_rule: "high",
      created_at: 1_000,
      updated_at: 1_000,
    });
    expect(saved.id).toBeTruthy();
    expect(typeof saved.id).toBe("string");

    // The row is actually in the table and round-trips through get.
    expect(await db.templates.count()).toBe(1);
    expect(await repo.get(saved.id)).toEqual(saved);
    expect(await repo.list()).toEqual([saved]);
  });

  it("save update preserves created_at and refreshes updated_at (one row, not two)", async () => {
    freezeNow(1_000);
    const repo = new TemplatesRepository(freshDb());
    const created = await repo.save(input);

    freezeNow(2_000);
    const updated = await repo.save({ ...input, name: "Renamed" }, created.id);
    expect(updated.id).toBe(created.id);
    expect(updated.name).toBe("Renamed");
    expect(updated.created_at).toBe(1_000); // preserved
    expect(updated.updated_at).toBe(2_000); // refreshed on every edit
    expect(await repo.list()).toHaveLength(1); // upsert, not duplicate
  });

  it("save stores the name trimmed (non-empty after trim is the validity rule)", async () => {
    const repo = new TemplatesRepository(freshDb());
    const saved = await repo.save({ ...input, name: "  Spaced  " });
    expect(saved.name).toBe("Spaced");
  });

  it("save rejects invalid input (fail-fast) and writes nothing", async () => {
    const db = freshDb();
    const repo = new TemplatesRepository(db);

    await expect(repo.save({ ...input, name: "" })).rejects.toThrow();
    await expect(repo.save({ ...input, name: "   " })).rejects.toThrow();
    await expect(repo.save({ ...input, quick_picks: [] })).rejects.toThrow();
    await expect(repo.save({ ...input, quick_picks: [0, 1] })).rejects.toThrow();
    await expect(
      repo.save({ ...input, leader_rule: "nope" as never }),
    ).rejects.toThrow();

    expect(await db.templates.count()).toBe(0);
  });

  it("save persists starting_score explicitly: given verbatim, omitted → 0", async () => {
    const repo = new TemplatesRepository(freshDb());

    const given = await repo.save({ ...input, starting_score: 20 });
    expect(given.starting_score).toBe(20);
    expect((await repo.get(given.id))?.starting_score).toBe(20);

    // Omitted input materializes the 0 default (mirrors allow_negative's
    // always-explicit treatment) — the row never relies on the reader's
    // fallback.
    const omitted = await repo.save(input);
    expect(omitted.starting_score).toBe(0);
    expect((await repo.get(omitted.id))?.starting_score).toBe(0);
  });

  it("save persists custom_delta explicitly: given verbatim, omitted → false (D-27)", async () => {
    const repo = new TemplatesRepository(freshDb());

    const given = await repo.save({ ...input, custom_delta: true });
    expect(given.custom_delta).toBe(true);
    expect((await repo.get(given.id))?.custom_delta).toBe(true);

    // Omitted input materializes the false (opt-in OFF) default.
    const omitted = await repo.save(input);
    expect(omitted.custom_delta).toBe(false);
    expect((await repo.get(omitted.id))?.custom_delta).toBe(false);
  });

  it("save accepts empty quick_picks when custom_delta is on (D-27 custom-only)", async () => {
    const repo = new TemplatesRepository(freshDb());
    const saved = await repo.save({
      ...input,
      quick_picks: [],
      custom_delta: true,
    });
    expect(saved.quick_picks).toEqual([]);
    expect(saved.custom_delta).toBe(true);
  });

  it("save update path carries starting_score (negatives accepted — D-b)", async () => {
    freezeNow(1_000);
    const repo = new TemplatesRepository(freshDb());
    const created = await repo.save({ ...input, starting_score: -5 });
    expect(created.starting_score).toBe(-5);

    freezeNow(2_000);
    const updated = await repo.save(
      { ...input, starting_score: 10 },
      created.id,
    );
    expect(updated.starting_score).toBe(10);
    expect(updated.created_at).toBe(1_000); // preserved
    expect(updated.updated_at).toBe(2_000);
    expect((await repo.get(created.id))?.starting_score).toBe(10);
  });

  it("save rejects a non-integer starting_score (fail-fast, names the field)", async () => {
    const db = freshDb();
    const repo = new TemplatesRepository(db);

    await expect(
      repo.save({ ...input, starting_score: 2.5 }),
    ).rejects.toThrow(/starting_score/);
    await expect(
      repo.save({ ...input, starting_score: "20" as never }),
    ).rejects.toThrow(/starting_score/);
    await expect(
      repo.save({ ...input, starting_score: NaN }),
    ).rejects.toThrow(/starting_score/);

    expect(await db.templates.count()).toBe(0);
  });

  it("save accepts a large negative starting_score (no magnitude cap — D-b)", async () => {
    const repo = new TemplatesRepository(freshDb());
    const saved = await repo.save({ ...input, starting_score: -1_000_000 });
    expect((await repo.get(saved.id))?.starting_score).toBe(-1_000_000);
  });

  it("get returns undefined for an unknown id", async () => {
    const repo = new TemplatesRepository(freshDb());
    expect(await repo.get("missing")).toBeUndefined();
  });

  it("remove deletes the row; removing a missing id is a no-op", async () => {
    const db = freshDb();
    const repo = new TemplatesRepository(db);
    const saved = await repo.save(input);

    await repo.remove(saved.id);
    expect(await db.templates.count()).toBe(0);
    expect(await repo.get(saved.id)).toBeUndefined();

    await expect(repo.remove(saved.id)).resolves.toBeUndefined();
  });

  it("round-trips negative picks and every leader rule", async () => {
    const repo = new TemplatesRepository(freshDb());
    for (const leader_rule of ["high", "low", "off"] as const) {
      const saved = await repo.save({
        ...input,
        quick_picks: [-1, -5, -10],
        leader_rule,
      });
      expect(await repo.get(saved.id)).toMatchObject({
        quick_picks: [-1, -5, -10],
        leader_rule,
      });
    }
  });
});
