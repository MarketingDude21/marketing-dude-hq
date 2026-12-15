export const PRIMARY_REVIEW_LISTS = ["direct_mail", "email_phone", "email_list", "incomplete", "nonqualified"] as const;

export function isPrimaryReviewSurvivor(c: { list_assignment: string | null; flagged: boolean }): boolean {
  if (c.list_assignment === "direct_mail" || c.list_assignment === "email_phone") return !c.flagged;
  if (c.list_assignment === "email_list" || c.list_assignment === "incomplete" || c.list_assignment === "nonqualified") return c.flagged;
  return false;
}

type AddressFields = { address: string | null; city: string | null; state: string | null; zip: string | null };

// A contact can be mailed only with street, city, state and zip all present.
export function hasMailingAddress(c: AddressFields): boolean {
  return !!(c.address?.trim() && c.city?.trim() && c.state?.trim() && c.zip?.trim());
}

// Headers the Append Data upload reads back as the "original" columns, so the
// file sent to the data company round-trips without remapping.
export const MISSING_ADDRESS_HEADERS = ["First Name", "Last Name", "Phone", "Email", "Address", "City", "State", "Zip"] as const;

type MissingAddressRow = AddressFields & {
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  email: string | null;
};

function csvCell(value: string | null): string {
  const v = value ?? "";
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function buildMissingAddressCsv(rows: MissingAddressRow[]): string {
  const lines = [MISSING_ADDRESS_HEADERS.join(",")];
  for (const r of rows.filter((row) => !hasMailingAddress(row))) {
    lines.push([r.first_name, r.last_name, r.phone, r.email, r.address, r.city, r.state, r.zip].map(csvCell).join(","));
  }
  return lines.join("\n");
}

// Keys used to find the saved contact a returned row belongs to. Phone ignores
// punctuation and a leading US country code; email ignores case.
export function phoneMatchKey(phone: string | null | undefined): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
}

export function emailMatchKey(email: string | null | undefined): string {
  return (email ?? "").trim().toLowerCase();
}
