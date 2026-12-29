import { describe, expect, it } from "vitest";
import { isRealNamePart, qualifiesForIncomplete } from "./soi-name-quality";

const contact = (first_name: string, last_name: string, phone = "(248) 555-0100", email = "") => ({
  first_name,
  last_name,
  phone,
  email,
});

describe("Incomplete instead of Non-qualified", () => {
  it("moves a real first and last name with a phone number", () => {
    expect(qualifiesForIncomplete(contact("Mike", "Koza"))).toBe(true);
    expect(qualifiesForIncomplete(contact("David", "Narso"))).toBe(true);
    expect(qualifiesForIncomplete(contact("Maria", "de la Cruz"))).toBe(true);
    expect(qualifiesForIncomplete(contact("John and Mary", "Smith-Jones"))).toBe(true);
  });
  it("moves a real first and last name with only an email", () => {
    expect(qualifiesForIncomplete(contact("Nidhi", "Shah", "", "nidhi@example.com"))).toBe(true);
  });
  it("moves a real name with both a phone number and an email", () => {
    expect(qualifiesForIncomplete(contact("Nidhi", "Shah", "248-555-0100", "nidhi@example.com"))).toBe(true);
  });
  it("leaves a real name with no phone number and no email", () => {
    expect(qualifiesForIncomplete(contact("Mike", "Koza", "", ""))).toBe(false);
  });
  it("leaves contacts missing a first or a last name", () => {
    expect(qualifiesForIncomplete(contact("Robert", ""))).toBe(false);
    expect(qualifiesForIncomplete(contact("", "Ali"))).toBe(false);
    expect(qualifiesForIncomplete(contact("", "", "", "someone@example.com"))).toBe(false);
  });
  it('leaves labels such as "buyer" or "seller" in place of a name', () => {
    for (const [first, last] of [
      ["Abbas", "Dream Market Buyer"],
      ["Marlin", "New Buyer FB"],
      ["Azhar", "Jasim New Buyer"],
      ["Hanaa", "Seller Christine Cousin"],
      ["Farid", "Athraa Father"],
      ["Basel", "Brikho Cell"],
      ["KAREN", "WORK"],
      ["Wasan", "Hair Stylist / Seller"],
      ["Pete", "GManger Lexus Of Merriville"],
      ["Buyer", "Smith"],
      ["John", "Seller"],
      ["Tom", "A"],
      ["Jim", "Smith 2"],
    ] as const) {
      expect(qualifiesForIncomplete(contact(first, last)), `${first} ${last}`).toBe(false);
    }
  });
  it("keeps surnames that are also everyday words when they stand alone", () => {
    expect(isRealNamePart("Barber", "last")).toBe(true);
    expect(isRealNamePart("Park", "last")).toBe(true);
    expect(isRealNamePart("Smith Barber", "last")).toBe(false);
  });
});
