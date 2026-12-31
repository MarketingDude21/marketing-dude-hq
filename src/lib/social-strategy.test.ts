import { describe, expect, it } from "vitest";
import { socialCraftRules } from "./social-strategy";

describe("profession-specific social compliance", () => {
  it("treats a realtor with an advisor title as a realtor", () => {
    const rules = socialCraftRules("Real Estate Advisor");
    expect(rules).toContain("fair housing");
    expect(rules).not.toContain("promised returns");
  });

  it("keeps financial guidance for an actual financial advisor", () => {
    expect(socialCraftRules("Financial Advisor")).toContain("promised returns");
  });

  it("uses lending guidance for every lender title", () => {
    expect(socialCraftRules("MLO")).toContain("interest rate");
  });
});
