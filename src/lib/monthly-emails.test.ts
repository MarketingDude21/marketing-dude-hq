import { describe, expect, it } from "vitest";
import { marketUpdateDueThisMonth } from "./monthly-emails";

describe("marketUpdateDueThisMonth", () => {
  it("sends the Market Update email in every month of the year, not only each quarter", () => {
    for (let monthIndex = 0; monthIndex < 12; monthIndex++) {
      expect(marketUpdateDueThisMonth(monthIndex)).toBe(true);
    }
  });
});
