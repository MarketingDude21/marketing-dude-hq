// Owner rules for the four review lists (Mike 2026-12-29). Applied on top of
// the sorting service after every sort:
//   Most Complete  real first + last name, plus a mailing address or email and phone
//   Email List     real first + last name, plus an email
//   Incomplete     real first + last name, plus a phone only (these get appended)
//   Non-qualified  everything else: one name only, labels, businesses, junk
import { cleanContactName, hasUsableEmail, hasUsablePhone } from "@/lib/soi-name-quality";

export type RuleContact = {
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  notes: string | null;
  list_assignment: string | null;
};

const COMPLETE_LISTS = new Set(["direct_mail", "email_phone"]);
const OPT_IN_LISTS = new Set(["email_list", "incomplete", "nonqualified"]);

// Mailboxes no person reads. Shared ones (info@, support@) are left alone:
// plenty of real people, clients included, use them as their own address.
const AUTOMATED_MAILBOX = /^(no|not|donot|dont)reply|^mailerdaemon|^postmaster|^bounces?$|^notifications?$|^newsletters?$|^alerts?$|^unsubscribe/;

// A machine, not a person: an automated mailbox such as donotreply@.
export function isJunkContact(contact: Pick<RuleContact, "email">): boolean {
  const email = (contact.email ?? "").trim().toLowerCase();
  if (!hasUsableEmail(email)) return false;
  return AUTOMATED_MAILBOX.test((email.split("@")[0] ?? "").replace(/[^a-z]/g, ""));
}

export type ListDecision = {
  list_assignment: string;
  first_name: string;
  last_name: string;
  notes: string | null;
  // True when the contact left Most Complete (check-to-remove) for a
  // check-to-keep list: its saved checkmark means the opposite there and
  // must be cleared, or a removed contact would come back as kept.
  clearCheck: boolean;
  changed: boolean;
};

export function decideList(contact: RuleContact): ListDecision | null {
  const current = contact.list_assignment ?? "";
  const isComplete = COMPLETE_LISTS.has(current);
  if (!isComplete && !OPT_IN_LISTS.has(current)) return null;

  const name = cleanContactName(contact.first_name, contact.last_name);
  const junk = isJunkContact(contact);
  const person = name.verdict === "real" && !junk;
  // A name we cannot judge (a single-letter surname, say) is never thrown
  // out: it stays among the lists it was already on.
  const stays = name.verdict === "unclear" && !junk && current !== "nonqualified";

  let list = "nonqualified";
  if (person || stays) {
    if (isComplete) list = current;
    else if (hasUsableEmail(contact.email)) list = "email_list";
    else if (hasUsablePhone(contact.phone)) list = "incomplete";
  }

  let notes = contact.notes;
  if (person && name.changed) {
    const original = `Name as uploaded: ${[contact.first_name, contact.last_name].map((v) => (v ?? "").trim()).filter(Boolean).join(" ")}`;
    if (!(notes ?? "").includes(original)) notes = notes?.trim() ? `${notes.trim()} | ${original}` : original;
  }
  const renamed = person && name.changed;
  return {
    list_assignment: list,
    first_name: renamed ? name.first_name : (contact.first_name ?? ""),
    last_name: renamed ? name.last_name : (contact.last_name ?? ""),
    notes,
    clearCheck: isComplete && list !== current,
    changed: list !== current || renamed,
  };
}
