import { describe, expect, it } from "vitest";
import { baselineIdeaFor, rankedBaselineIdeas, type RealEstateIdea } from "./real-estate-idea-bank";
import { expertiseSubjectForPlan, recentCaptionLines, tieInInstruction, type TieInPlan } from "./real-estate-tie-ins";

const bank: RealEstateIdea[] = [
  { id: "cost", purpose: "expertise", audiences: ["agent", "lender"], label: "Total monthly cost", guide: "Consider taxes, insurance and HOA costs.", keywords: ["insurance", "hoa"], photoGuidance: "A desk or portrait." },
  { id: "repair", purpose: "expertise", audiences: ["agent"], label: "Repairs versus resale value", guide: "Maintenance does not promise an equal rise in resale value.", keywords: ["new roof", "resale value"], photoGuidance: "A home or portrait." },
  { id: "questions", purpose: "expertise", audiences: ["agent", "lender"], label: "Basic questions", guide: "Make a process question approachable.", keywords: ["basic question"], photoGuidance: "A conversation or portrait." },
  { id: "trust", purpose: "referral", audiences: ["agent", "lender"], label: "Trust behind a referral", guide: "Thank people for trusting you with a friend.", keywords: ["trusting"], photoGuidance: "A simple portrait." },
];
const plan: TieInPlan = { audience: "agent", seed: "client", startAt: 25, recentCaptions: [], ideaBank: bank };

describe("monthly baseline plus the client's interview", () => {
  it("gives simultaneous professional pieces different specific baseline subjects", () => {
    const ideas = [0, 1, 2].map((offset) => baselineIdeaFor(plan, offset, "expertise")?.id);
    expect(new Set(ideas).size).toBe(3);
    expect(ideas.every(Boolean)).toBe(true);
  });
  it("avoids a recently covered subject while unused ideas remain", () => {
    const recent = { ...plan, recentCaptions: ["Taxes, insurance and HOA can change the actual cost."] };
    expect(rankedBaselineIdeas(recent, "expertise").map((idea) => idea.id)).not.toContain("cost");
    expect(baselineIdeaFor(recent, 15, "expertise")?.id).not.toBe("cost");
  });
  it("keeps the repeated nod at the end of a long recent caption", () => {
    const recent = recentCaptionLines(["An ordinary day. ".repeat(100) + "A new roof does not guarantee resale value."]);
    expect(recent[0]).toContain("resale value");
    expect(rankedBaselineIdeas({ ...plan, recentCaptions: recent }, "expertise").map((idea) => idea.id)).not.toContain("repair");
  });
  it("limits the bank to realtors and lenders, with role-specific choices", () => {
    expect(baselineIdeaFor({ ...plan, audience: null, profession: "Marketer" }, 0, "expertise")).toBeNull();
    expect(rankedBaselineIdeas({ ...plan, audience: "lender" }, "expertise").map((idea) => idea.id)).not.toContain("repair");
    expect(tieInInstruction({ ...plan, audience: null, profession: "Marketer" }, 0, { purpose: "expertise" })).not.toContain("BASELINE + CLIENT VOICE");
  });
  it("uses the baseline as intent and the verbatim client interview as voice, without a photo analogy", () => {
    const text = tieInInstruction(plan, 0, { purpose: "expertise" });
    expect(text).toContain(expertiseSubjectForPlan(plan, 0));
    expect(text).toContain("verbatim interview");
    expect(text).toContain("The photo supports the idea; it need not cause it");
    expect(text).toContain("not the wording, personality or a client story");
  });
  it.each(["personal", "gratitude", "community"] as const)("does not impose an archive reminder on %s posts", (purpose) => {
    const text = tieInInstruction(plan, 0, { purpose });
    expect(text).not.toContain("BASELINE + CLIENT VOICE");
    expect(text).not.toContain("Total monthly cost");
    expect(text).not.toContain("Repairs versus resale value");
  });
  it("separates referral appreciation from expertise", () => {
    expect(baselineIdeaFor(plan, 0, "referral")?.id).toBe("trust");
    const text = tieInInstruction(plan, 0, { purpose: "referral" });
    expect(text).toContain("Thank people for trusting you with a friend");
    expect(text).not.toContain("Total monthly cost");
  });
  it("feeds professional Reels a subject but leaves personal Reels alone", () => {
    expect(tieInInstruction(plan, 0, { format: "reel", reelKind: "expertise" })).toContain(expertiseSubjectForPlan(plan, 0));
    expect(tieInInstruction(plan, 0, { format: "reel", reelKind: "personal" })).not.toContain("fresh baseline subject");
    expect(tieInInstruction(plan, 0, { format: "reel", reelKind: "personal" })).not.toContain("BASELINE + CLIENT VOICE");
  });
  it("falls back to the existing rotation when the bank is unavailable", () => {
    expect(expertiseSubjectForPlan({ ...plan, ideaBank: [] })).toBeTruthy();
    expect(baselineIdeaFor({ ...plan, ideaBank: [] }, 0, "expertise")).toBeNull();
  });
});