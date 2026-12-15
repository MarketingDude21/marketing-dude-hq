import { describe, expect, it } from "vitest";
import {
  PRIMARY_REVIEW_LISTS,
  buildMissingAddressCsv,
  emailMatchKey,
  hasMailingAddress,
  isPrimaryReviewSurvivor,
  phoneMatchKey,
} from "./soi-review";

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

describe("missing mailing address list", () => {
  const full = { first_name: "Ann", last_name: "Lee", phone: "5551112222", email: "ann@x.com", address: "1 Main St", city: "Tampa", state: "FL", zip: "33601" };
  it("counts a contact as mailable only with street, city, state and zip", () => {
    expect(hasMailingAddress(full)).toBe(true);
    for (const field of ["address", "city", "state", "zip"] as const) {
      expect(hasMailingAddress({ ...full, [field]: null })).toBe(false);
      expect(hasMailingAddress({ ...full, [field]: "  " })).toBe(false);
    }
  });
  it("lists only contacts without a full mailing address, with headers Append Data reads back", () => {
    const csv = buildMissingAddressCsv([full, { ...full, first_name: "Bo", address: null, city: "St. Pete, FL" }]);
    const lines = csv.split("\n");
    expect(lines[0]).toBe("First Name,Last Name,Phone,Email,Address,City,State,Zip");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe('Bo,Lee,5551112222,ann@x.com,,"St. Pete, FL",FL,33601');
  });
  it("matches returned rows to saved contacts by phone digits or email, ignoring formatting", () => {
    expect(phoneMatchKey("+1 (555) 111-2222")).toBe(phoneMatchKey("555.111.2222"));
    expect(phoneMatchKey(null)).toBe("");
    expect(emailMatchKey(" Ann@X.com ")).toBe("ann@x.com");
  });
});
