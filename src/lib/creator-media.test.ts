import { describe, expect, it } from "vitest";
import { chosenOnly, togglePick } from "./creator-media";

const pool = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];

describe("chosenOnly", () => {
  it("scans only the picked items, never others from the pool", () => {
    expect(chosenOnly(pool, ["c"], 3)).toEqual([{ id: "c" }]);
  });
  it("keeps the order the agent picked in and ignores unknown ids", () => {
    expect(chosenOnly(pool, ["d", "zzz", "a"], 3).map((p) => p.id)).toEqual(["d", "a"]);
  });
  it("scans nothing when the picks are empty", () => {
    expect(chosenOnly(pool, [], 3)).toEqual([]);
  });
  it("caps the picks at the limit", () => {
    expect(chosenOnly(pool, ["a", "b", "c", "d"], 3)).toHaveLength(3);
  });
  it("takes the first few only when no picks are given", () => {
    expect(chosenOnly(pool, undefined, 2).map((p) => p.id)).toEqual(["a", "b"]);
  });
});

describe("togglePick", () => {
  it("adds, removes and stops at the limit", () => {
    expect(togglePick(["a"], "b", 3)).toEqual(["a", "b"]);
    expect(togglePick(["a", "b"], "a", 3)).toEqual(["b"]);
    expect(togglePick(["a", "b", "c"], "d", 3)).toEqual(["a", "b", "c"]);
  });
});
