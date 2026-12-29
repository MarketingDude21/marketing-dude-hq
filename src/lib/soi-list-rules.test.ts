import { describe, expect, it } from "vitest";
import { decideList } from "./soi-list-rules";

const contact = (list: string, first: string, last: string, extra: { email?: string; phone?: string; notes?: string } = {}) => ({
  first_name: first,
  last_name: last,
  email: extra.email ?? "",
  phone: extra.phone ?? "",
  notes: extra.notes ?? null,
  list_assignment: list,
});
const listFor = (...args: Parameters<typeof contact>) => decideList(contact(...args))?.list_assignment;

describe("owner list rules", () => {
  it("puts a real name with a phone only on Incomplete", () => {
    expect(listFor("nonqualified", "Mike", "Babi", { phone: "248-555-0100" })).toBe("incomplete");
    expect(listFor("email_list", "Jay", "Franzen", { phone: "(602) 555-0100" })).toBe("incomplete");
  });
  it("puts a real name with an email on the Email List", () => {
    expect(listFor("incomplete", "Nancy", "Schaffer", { email: "nancy@example.com" })).toBe("email_list");
    expect(listFor("nonqualified", "Nancy", "Schaffer", { email: "nancy@example.com", phone: "248-555-0100" })).toBe("email_list");
  });
  it("sends a contact with no last name to Non-qualified", () => {
    expect(listFor("incomplete", "Firas", "", { email: "firas@example.com", phone: "248-555-0100" })).toBe("nonqualified");
    expect(listFor("email_list", "Wayne", "", { email: "wayne@example.com" })).toBe("nonqualified");
  });
  it("sends labels and businesses to Non-qualified, even from Most Complete", () => {
    expect(listFor("email_phone", "MAX", "Tech", { email: "donotreply@maxtech.me", phone: "248-555-0100" })).toBe("nonqualified");
    expect(listFor("direct_mail", "Service", "One Title Office", { email: "d@serviceonetitle.com" })).toBe("nonqualified");
    expect(listFor("nonqualified", "Dan", "/Tina Seller", { phone: "248-555-0100" })).toBe("nonqualified");
  });
  it("sends an automated mailbox to Non-qualified whatever the name", () => {
    expect(listFor("email_phone", "John", "Smith", { email: "no-reply@example.com", phone: "248-555-0100" })).toBe("nonqualified");
  });
  it("keeps real people on Most Complete, including couples, initials and their own web address", () => {
    for (const [first, last, email] of [
      ["Jeffrey & Pamela", "McAnally", ""],
      ["Jim", "O'Brien", "jim@example.com"],
      ["Tuan", "Le", ""],
      ["Ivan", "A. Ramirez", ""],
      ["Jim", "P", "jamesp@example.com"],
      ["Pamala", "Spivey", "info@spiveydaniel.com"],
      ["Karl", "Meyer", "contact@karlmeyer.biz"],
    ] as const) {
      const decision = decideList(contact("direct_mail", first, last, { email }));
      expect(decision?.list_assignment).toBe("direct_mail");
      expect(decision?.changed).toBe(false);
    }
  });
  it("clears the checkmark when a contact leaves Most Complete, and only then", () => {
    expect(decideList(contact("email_phone", "MAX", "Tech", { email: "donotreply@maxtech.me" }))?.clearCheck).toBe(true);
    expect(decideList(contact("nonqualified", "Mike", "Babi", { phone: "248-555-0100" }))?.clearCheck).toBe(false);
  });
  it("cleans a note out of a name and keeps the name as uploaded in Notes", () => {
    const decision = decideList(contact("nonqualified", "Amanda", "Nadeem ( Abo Sandi)", { phone: "248-555-0100", notes: "Friend" }));
    expect(decision).toMatchObject({ list_assignment: "incomplete", first_name: "Amanda", last_name: "Nadeem" });
    expect(decision?.notes).toBe("Friend | Name as uploaded: Amanda Nadeem ( Abo Sandi)");
    expect(decideList(contact("nonqualified", "Jamie", "Rhea Cell", { phone: "248-555-0100" }))?.last_name).toBe("Rhea");
  });
  it("leaves the excluded lists alone", () => {
    expect(decideList(contact("realtor_excluded", "Andy", "Senawe", { email: "andy@example.com" }))).toBeNull();
  });
});
