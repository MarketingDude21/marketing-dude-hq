import { describe, expect, it } from "vitest";
import { PRIMARY_REVIEW_LISTS, isPrimaryReviewSurvivor } from "./soi-review";

describe("final marketable review rules", () => {
  for (const list_assignment of ["direct_mail", "email_phone"]) {
    it(`keeps unchecked ${list_assignment} and removes checked contacts`, () => {
      expect(isPrimaryReviewSurvivor({ list_assignment, flagged: false })).toBe(true);
      expect(isPrimaryReviewSurvivor({ list_assignment, flagged: true })).toBe(false);
    });
  }
  for (const list_assignment of ["email_list", "incomplete", "nonqualified"]) {
    it(`includes kept ${list_assignment} without requiring complete data`, () => {
      expect(PRIMARY_REVIEW_LISTS).toContain(list_assignment);
      expect(isPrimaryReviewSurvivor({ list_assignment, flagged: true })).toBe(true);
      expect(isPrimaryReviewSurvivor({ list_assignment, flagged: false })).toBe(false);
    });
  }
  it("excludes realtors and businesses from the reviewed final list", () => {
    for (const list_assignment of ["realtor_excluded", "business_excluded"]) {
      expect(isPrimaryReviewSurvivor({ list_assignment, flagged: true })).toBe(false);
    }
  });
  it("retains kept contacts beyond 1,000 rows", () => {
    const rows = Array.from({ length: 1205 }, (_, id) => ({ id, list_assignment: "nonqualified", flagged: id % 2 === 0 }));
    const kept = rows.filter(isPrimaryReviewSurvivor);
    expect(kept).toHaveLength(603);
    expect(kept.at(-1)?.id).toBe(1204);
  });
});