import { describe, expect, it } from "vitest";
import { marketUpdateDueThisMonth } from "./monthly-emails";

describe("marketUpdateDueThisMonth", () => {
  it("sends the Market Update email in every month of the year, not only each quarter", () => {
    for (let monthIndex = 0; monthIndex < 12; monthIndex++) {
      expect(marketUpdateDueThisMonth(monthIndex)).toBe(true);
    }
  });
});

import { contentCreatorEmailRole, emailAudienceRole, monthlyEmailAudience } from "./monthly-emails";

describe("monthlyEmailAudience", () => {
  it("writes the monthly emails for realtors", () => {
    for (const p of ["", undefined, "Realtor", "real estate agent", "Agent", "Real Estate Broker"]) {
      expect(monthlyEmailAudience(p)).toBe("realtor");
    }
  });
  it("writes the monthly emails for lenders", () => {
    for (const p of ["Lender & Mortgage Broker", "lender", "Mortgage broker", "Loan Officer"]) {
      expect(monthlyEmailAudience(p)).toBe("lender");
    }
    expect(emailAudienceRole("lender")).toBe("mortgage lender");
  });
  it("writes none of them for any other profession", () => {
    for (const p of ["Attorney", "Marketer aka Marketing Dude", "Insurance agent", "Photographer"]) {
      expect(monthlyEmailAudience(p)).toBeNull();
    }
  });
});

describe("contentCreatorEmailRole", () => {
  it("lets every profession write the four email types in Content Creator", () => {
    expect(contentCreatorEmailRole("Realtor")).toBe("real estate agent");
    expect(contentCreatorEmailRole("Loan Officer")).toBe("mortgage lender");
    expect(contentCreatorEmailRole("Marketer aka Marketing Dude")).toBe("Marketer aka Marketing Dude");
  });
});
