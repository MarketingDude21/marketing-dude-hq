import { describe, expect, it } from "vitest";
import {
  emptyPurposeCounts,
  parseChosenCategory,
  parsePhotoLook,
  planPostPurposes,
  purposeForReplacement,
  purposeTargets,
  savedPostPurpose,
  type PostPurpose,
  type PurposeCandidate,
} from "./post-purposes";
import { tieInInstruction, type TieInPlan } from "./real-estate-tie-ins";
import { carouselInstruction, reelKindForSlot, referralAngleFor } from "./social-strategy";

const photo = (id: string, ...fits: PostPurpose[]): PurposeCandidate => ({ id, fits });
const count = (plan: { purpose: PostPurpose | null }[], purpose: PostPurpose | null) =>
  plan.filter((p) => p.purpose === purpose).length;

const fullLibrary = [
  photo("dog", "personal", "gratitude"),
  photo("desk", "expertise"),
  photo("family", "gratitude", "personal"),
  photo("coffee", "community", "personal"),
  photo("clients", "referral", "expertise"),
  photo("listing", "expertise"),
  photo("costume", "other", "personal"),
  photo("kids", "gratitude"),
  photo("golf", "personal"),
  photo("office", "expertise"),
];

describe("monthly post format", () => {
  it("a full month of 8 is 2 expertise, 2 gratitude, 1 personal, 1 community, 1 referral and 1 creative post", () => {
    expect(purposeTargets(8)).toEqual({ expertise: 2, gratitude: 2, personal: 1, community: 1, referral: 1, other: 1 });
  });

  it("plans the eight posts together from what the photos support", () => {
    const plan = planPostPurposes(fullLibrary, 8);
    expect(plan).toHaveLength(8);
    expect(plan.find((p) => p.purpose === "referral")?.id).toBe("clients");
    expect(plan.find((p) => p.purpose === "community")?.id).toBe("coffee");
    expect(plan.find((p) => p.purpose === "other")?.id).toBe("costume");
    expect(plan.filter((p) => p.purpose === "gratitude").map((p) => p.id)).toEqual(["family", "kids"]);
    expect(count(plan, "expertise")).toBe(2);
    expect(count(plan, "personal")).toBe(1);
    expect(new Set(plan.map((p) => p.id)).size).toBe(8);
  });

  it("always includes the referral post, even in a small month with no photo of clients", () => {
    const plan = planPostPurposes([photo("a", "personal"), photo("b", "personal"), photo("c", "personal")], 3);
    expect(count(plan, "referral")).toBe(1);
    expect(purposeTargets(1)).toMatchObject({ referral: 1 });
  });

  it("never invents a community or gratitude post the photos do not support", () => {
    const plan = planPostPurposes(
      Array.from({ length: 8 }, (_, i) => photo(`p${i}`, i % 2 ? "expertise" : "personal")),
      8,
    );
    expect(plan).toHaveLength(8);
    expect(count(plan, "community")).toBe(0);
    expect(count(plan, "gratitude")).toBe(0);
    expect(count(plan, "referral")).toBe(1);
    expect(count(plan, "expertise")).toBeLessThanOrEqual(3);
  });

  it("a top-up run completes the format without a second referral post", () => {
    const already = { ...emptyPurposeCounts(), referral: 1, expertise: 2, gratitude: 1, personal: 1, community: 1 };
    const plan = planPostPurposes([photo("a", "referral"), photo("b", "gratitude"), photo("c", "other")], 2, already);
    expect(count(plan, "referral")).toBe(0);
    expect(count(plan, "gratitude")).toBe(1);
    expect(count(plan, "other")).toBe(1);
  });

  it("additional posts after the eight are left for the writer to decide", () => {
    const already = purposeTargets(8);
    const plan = planPostPurposes(fullLibrary, 5, already);
    expect(plan).toHaveLength(5);
    expect(count(plan, null)).toBe(5);
  });

  it("uses each photo once and never plans more posts than photos", () => {
    const plan = planPostPurposes([photo("a", "community"), photo("b", "personal")], 8);
    expect(plan).toHaveLength(2);
    expect(new Set(plan.map((p) => p.id)).size).toBe(2);
  });

  it("a stand-in photo keeps the referral job, and only takes a community job when it shows one", () => {
    expect(purposeForReplacement("referral", ["personal"])).toBe("referral");
    expect(purposeForReplacement("community", ["community"])).toBe("community");
    expect(purposeForReplacement("community", ["expertise"])).toBe("expertise");
    expect(purposeForReplacement(null, ["expertise"])).toBeNull();
  });

  it("reads the category of posts saved under the earlier four labels", () => {
    expect(savedPostPurpose({ scan_lane: "gratitude" })).toBe("referral");
    expect(savedPostPurpose({ scan_lane: "local" })).toBe("community");
    expect(savedPostPurpose({ scan_lane: "real_estate" })).toBe("expertise");
    expect(savedPostPurpose({ post_category: "gratitude", scan_lane: "local" })).toBe("gratitude");
    expect(savedPostPurpose({})).toBeNull();
  });
});

describe("the planning look at a photo", () => {
  it("reads the description and the fits in order", () => {
    expect(parsePhotoLook("DESCRIPTION: A couple holding keys on a porch.\nFITS: referral, expertise")).toEqual({
      description: "A couple holding keys on a porch.",
      fits: ["referral", "expertise"],
    });
  });
  it("treats a photo with no stated fit as a personal moment, and no description as unusable", () => {
    expect(parsePhotoLook("DESCRIPTION: A dog on a couch.")?.fits).toEqual(["personal"]);
    expect(parsePhotoLook("I can't help with that.")).toBeNull();
  });
  it("reads the category the writer chose for itself", () => {
    expect(parseChosenCategory("CATEGORY: community\nDESCRIPTION: A cup of coffee.")).toBe("community");
    expect(parseChosenCategory("DESCRIPTION: A cup of coffee.")).toBeNull();
  });
});

describe("what each piece is told it is for", () => {
  const plan: TieInPlan = { audience: "agent", seed: "agent-1", startAt: 0, recentCaptions: [], month: "2027-01" };

  it("the referral post makes the profession clear and never asks for business", () => {
    const text = tieInInstruction(plan, 0, { purpose: "referral" });
    expect(text).toContain("works in real estate");
    expect(text).toContain("do not ask for referrals");
    expect(text).toContain(referralAngleFor("agent-1", "2027-01"));
  });

  it("uses a different referral angle the following month", () => {
    expect(referralAngleFor("agent-1", "2027-02")).not.toBe(referralAngleFor("agent-1", "2027-01"));
  });

  it("personal, gratitude and community posts carry no work reminder", () => {
    expect(tieInInstruction(plan, 0, { purpose: "personal" })).toContain("Do not mention their work");
    expect(tieInInstruction(plan, 0, { purpose: "gratitude" })).toContain("no mention of their work");
    expect(tieInInstruction(plan, 0, { purpose: "community" })).toContain("add no other");
  });

  it("a community post asks a real question and names only a confirmed place", () => {
    const text = tieInInstruction(plan, 0, { purpose: "community" });
    expect(text).toContain("only when the note from the agent or readable signage confirms it");
    expect(text).toContain("engagement bait");
  });

  it("an extra scan, a rescan or Content Creator lets the writer decide", () => {
    const text = tieInInstruction(plan, 0);
    expect(text).toContain("WHAT THIS POST IS FOR: you decide");
    expect(text).not.toContain("the month's referral appreciation");
  });

  it("every writer is shown the rest of the month's plan", () => {
    const text = tieInInstruction({ ...plan, monthPlan: ["Gratitude post, from a photo of: a dog on a couch"] }, 0, { purpose: "expertise" });
    expect(text).toContain("THE REST OF THIS MONTH");
    expect(text).toContain("1. Gratitude post, from a photo of: a dog on a couch");
  });

  it("the month's four Reels each get a different job and later ones are open", () => {
    expect([0, 1, 2, 3].map(reelKindForSlot)).toEqual(["industry", "personal", "expertise", "other"]);
    expect(reelKindForSlot(4)).toBeNull();
    expect(tieInInstruction(plan, 0, { format: "reel", reelKind: "personal" })).toContain("no mention of their work");
    expect(tieInInstruction(plan, 0, { format: "reel" })).toContain("WHAT THIS REEL IS FOR: you decide");
  });

  it("the first carousel teaches and the second is flexible", () => {
    expect(carouselInstruction(0, "real estate")).toContain("EXPERTISE");
    expect(carouselInstruction(1, "real estate")).toContain("FLEXIBLE");
  });
});
