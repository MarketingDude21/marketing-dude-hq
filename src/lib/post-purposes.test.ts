import { describe, expect, it } from "vitest";
import {
  emptyPurposeCounts,
  parsePhotoLook,
  planPostPurposes,
  purposeForReplacement,
  purposeTargets,
  type PostPurpose,
  type PurposeCandidate,
} from "./post-purposes";
import { tieInInstruction, type TieInPlan } from "./real-estate-tie-ins";

const photo = (id: string, ...fits: PostPurpose[]): PurposeCandidate => ({ id, fits });
const count = (plan: { purpose: PostPurpose }[], purpose: PostPurpose) => plan.filter((p) => p.purpose === purpose).length;

describe("monthly post format", () => {
  it("a full month of 8 is 1 thank-you, 2 local and the rest split between work and life", () => {
    expect(purposeTargets(8)).toEqual({ gratitude: 1, local: 2, real_estate: 3, personal_brand: 2 });
  });

  it("assigns one gratitude and two local posts when the photos support them", () => {
    const plan = planPostPurposes(
      [
        photo("life1", "personal_brand"),
        photo("clients", "gratitude", "real_estate"),
        photo("diner", "local", "personal_brand"),
        photo("house1", "real_estate"),
        photo("park", "local"),
        photo("life2", "personal_brand"),
        photo("house2", "real_estate"),
        photo("trail", "local"),
        photo("life3", "personal_brand"),
        photo("house3", "real_estate"),
      ],
      8,
    );
    expect(plan).toHaveLength(8);
    expect(plan.find((p) => p.purpose === "gratitude")?.id).toBe("clients");
    expect(plan.filter((p) => p.purpose === "local").map((p) => p.id)).toEqual(["diner", "park"]);
    expect(count(plan, "real_estate")).toBe(3);
    expect(count(plan, "personal_brand")).toBe(2);
  });

  it("still writes the thank-you when no photo shows clients, and never invents a local post", () => {
    const plan = planPostPurposes(
      Array.from({ length: 8 }, (_, i) => photo(`p${i}`, i % 2 ? "real_estate" : "personal_brand")),
      8,
    );
    expect(plan).toHaveLength(8);
    expect(count(plan, "gratitude")).toBe(1);
    expect(count(plan, "local")).toBe(0);
  });

  it("a top-up run does not add a second thank-you or a third local post", () => {
    const already = { ...emptyPurposeCounts(), gratitude: 1, local: 2, real_estate: 2 };
    const plan = planPostPurposes(
      [photo("a", "gratitude"), photo("b", "local"), photo("c", "personal_brand")],
      3,
      already,
    );
    expect(plan).toHaveLength(3);
    expect(count(plan, "gratitude")).toBe(0);
    expect(count(plan, "local")).toBe(0);
  });

  it("uses each photo once and never plans more posts than photos", () => {
    const plan = planPostPurposes([photo("a", "local"), photo("b", "personal_brand")], 8);
    expect(plan).toHaveLength(2);
    expect(new Set(plan.map((p) => p.id)).size).toBe(2);
  });

  it("a stand-in photo keeps the thank-you, and only takes a local job when it shows a local place", () => {
    expect(purposeForReplacement("gratitude", ["real_estate"])).toBe("gratitude");
    expect(purposeForReplacement("local", ["local"])).toBe("local");
    expect(purposeForReplacement("local", ["real_estate"])).toBe("real_estate");
  });
});

describe("the planning look at a photo", () => {
  it("reads the description and the fits in order", () => {
    expect(parsePhotoLook("DESCRIPTION: A couple holding keys on a porch.\nFITS: gratitude, real estate")).toEqual({
      description: "A couple holding keys on a porch.",
      fits: ["gratitude", "real_estate"],
    });
  });
  it("treats a photo with no stated fit as a personal moment, and no description as unusable", () => {
    expect(parsePhotoLook("DESCRIPTION: A dog on a couch.")?.fits).toEqual(["personal_brand"]);
    expect(parsePhotoLook("I can't help with that.")).toBeNull();
  });
});

describe("one instruction about the work per caption", () => {
  const plan: TieInPlan = { audience: "agent", seed: "agent-1", startAt: 0, recentCaptions: [] };

  it("the thank-you thanks and never sells or adds a second reminder", () => {
    const text = tieInInstruction(plan, 0, "gratitude");
    expect(text).toContain("the month's thank-you");
    expect(text).toContain("It thanks, it never sells");
    expect(text).not.toContain("REMINDER FOR THIS POST");
  });

  it("a local post may name a confirmed place and carries no other reminder", () => {
    const text = tieInInstruction(plan, 0, "local");
    expect(text).toContain("Name the place when the note from the agent or readable signage");
    expect(text).not.toContain("REMINDER FOR THIS POST");
  });

  it("work and life posts carry exactly one rotating reminder", () => {
    for (const purpose of ["real_estate", "personal_brand", undefined] as const) {
      const text = tieInInstruction(plan, 0, purpose);
      expect(text.split("REMINDER FOR THIS POST").length - 1).toBe(1);
      expect(text).toContain("Use this angle and no other, once");
    }
  });
});
