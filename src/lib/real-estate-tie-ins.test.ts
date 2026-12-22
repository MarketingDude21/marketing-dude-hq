import { describe, expect, it } from "vitest";
import {
  recentCaptionLines,
  tieInAngles,
  tieInAudience,
  tieInForPosition,
  tieInInstruction,
} from "./real-estate-tie-ins";

describe("real estate tie-ins", () => {
  it("offers many different reminders, not one", () => {
    expect(tieInAngles("agent").length).toBeGreaterThanOrEqual(15);
    expect(tieInAngles("lender").length).toBeGreaterThanOrEqual(12);
    expect(new Set(tieInAngles("agent").map((a) => a.id)).size).toBe(tieInAngles("agent").length);
  });

  it("gives every post of a full month a different reminder", () => {
    // 8 posts, 4 Reels and 2 carousels written in one run.
    const ids = Array.from({ length: 14 }, (_, i) => tieInForPosition("agent", "agent-1", 37 + i).id);
    expect(new Set(ids).size).toBe(14);
  });

  it("uses the whole list before repeating, and never repeats back to back", () => {
    const total = tieInAngles("agent").length;
    const ids = Array.from({ length: total * 3 }, (_, i) => tieInForPosition("agent", "agent-2", i).id);
    expect(new Set(ids.slice(0, total)).size).toBe(total);
    ids.forEach((id, i) => {
      if (i > 0) expect(id).not.toBe(ids[i - 1]);
    });
  });

  it("walks different clients through the list in a different order", () => {
    const a = Array.from({ length: 6 }, (_, i) => tieInForPosition("agent", "client-a", i).id);
    const b = Array.from({ length: 6 }, (_, i) => tieInForPosition("agent", "client-b", i).id);
    expect(a).not.toEqual(b);
  });

  it("treats realtors and lenders separately and leaves other professions alone", () => {
    expect(tieInAudience(undefined)).toBe("agent");
    expect(tieInAudience("Realtor")).toBe("agent");
    expect(tieInAudience("Mortgage Loan Officer")).toBe("lender");
    expect(tieInAudience("Marketer")).toBeNull();
  });

  it("shows the writer what it already wrote and offers a fresh subject", () => {
    const plan = { audience: "agent" as const, seed: "x", startAt: 0, recentCaptions: recentCaptionLines(["Old caption one.", "", null]) };
    const text = tieInInstruction(plan, 0);
    expect(text).toContain(tieInForPosition("agent", "x", 0).label);
    expect(text).toContain("1. Old caption one.");
    expect(tieInInstruction(plan, 1)).toContain(tieInForPosition("agent", "x", 1).label);
    expect(tieInInstruction(undefined)).toBe("");
  });

  it("looks back over about three months of content, not just the last few posts", () => {
    expect(recentCaptionLines(Array.from({ length: 40 }, (_, i) => `Caption ${i}`))).toHaveLength(20);
  });
});
