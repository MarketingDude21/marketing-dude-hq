import { describe, expect, it } from "vitest";
import { professionKind } from "./profession";
import { monthlyEmailAudience } from "./monthly-emails";
import { tieInAudience } from "./real-estate-tie-ins";
import { isRealEstateProfession } from "./marketing";

describe("account type from the My Brand profession", () => {
  it("reads real estate agents however they word it", () => {
    for (const p of ["", "  ", "Realtor", "REALTOR®", "Real Estate Agent", "Real Estate Broker", "Realtor & Team Lead", "Broker/Owner", "Associate Broker", "agent", "Buyer Agent, Sell Agent, New Home Sale Consultant", "Listing agent"]) {
      expect(professionKind(p), p).toBe("realtor");
    }
  });
  it("keeps realtors with additional roles in the realtor audience", () => {
    for (const p of ["Real Estate Advisor", "Realtor & Marketing Coach", "Realtor / Property Manager", "Realtor and Builder", "Real Estate Investor Relations"]) {
      expect(professionKind(p), p).toBe("realtor");
      expect(tieInAudience(p), p).toBe("agent");
      expect(monthlyEmailAudience(p), p).toBe("realtor");
    }
  });
  it("reads lenders", () => {
    for (const p of ["Lender & Mortgage Broker", "Loan Officer", "Mortgage Loan Originator", "Lender", "Home Loans"]) {
      expect(professionKind(p), p).toBe("lender");
    }
  });
  it("leaves every other line of work as its own profession", () => {
    for (const p of ["Attorney", "Real estate attorney", "Real estate photographer", "Marketer aka Marketing Dude", "Marketing - Your Marketing Dude Coast to Coast", "Insurance Agent", "Insurance broker", "Title agent", "Home inspector", "Financial Advisor", "Travel agent", "Business broker"]) {
      expect(professionKind(p), p).toBe("other");
    }
  });
  it("every part of the app agrees on the same account type", () => {
    for (const p of ["Real Estate Broker", "REALTOR®", "Buyer Agent, Sell Agent, New Home Sale Consultant", ""]) {
      expect(isRealEstateProfession(p), p).toBe(true);
      expect(tieInAudience(p), p).toBe("agent");
      expect(monthlyEmailAudience(p), p).toBe("realtor");
    }
    for (const p of ["Lender & Mortgage Broker", "Loan Officer"]) {
      expect(isRealEstateProfession(p), p).toBe(false);
      expect(tieInAudience(p), p).toBe("lender");
      expect(monthlyEmailAudience(p), p).toBe("lender");
    }
    for (const p of ["Attorney", "Real estate attorney", "Marketer aka Marketing Dude"]) {
      expect(isRealEstateProfession(p), p).toBe(false);
      expect(tieInAudience(p), p).toBeNull();
      expect(monthlyEmailAudience(p), p).toBeNull();
    }
  });
});
