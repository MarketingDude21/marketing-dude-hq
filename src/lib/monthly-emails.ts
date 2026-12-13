// Which automatic emails a month's content run includes.

// Per Mike 2026-12-13: all four email templates go out every month. The
// Market Update used to be limited to January, April, July and October.
export function marketUpdateDueThisMonth(monthIndex: number): boolean {
  return Number.isInteger(monthIndex) && monthIndex >= 0 && monthIndex <= 11;
}

// Per Mike 2026-12-13: the four monthly emails are written only for realtors
// and lenders. Any other profession gets none of them.
export type EmailAudience = "realtor" | "lender";

export function monthlyEmailAudience(profession: string | undefined | null): EmailAudience | null {
  const p = (profession ?? "").trim().toLowerCase();
  if (/lender|mortgage|loan officer|loan originator/.test(p)) return "lender";
  if (p === "" || p === "agent" || /realtor|real estate/.test(p)) return "realtor";
  return null;
}

export function emailAudienceRole(audience: EmailAudience): string {
  return audience === "lender" ? "mortgage lender" : "real estate agent";
}

// Per Mike 2026-12-13: Content Creator lists all four email types for every
// profile, so anyone can write one at any time. A profile that is neither a
// realtor nor a lender is written for as its own profession.
export function contentCreatorEmailRole(profession: string | undefined | null): string {
  const audience = monthlyEmailAudience(profession);
  if (audience) return emailAudienceRole(audience);
  return (profession ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || "real estate agent";
}

// Per Mike 2026-12-13: every email is written by an email copywriter and
// storyteller working inside the agent's own voice, and always closes from
// gratitude: a thank-you that keeps their name top of mind and credits the
// reader for the referrals and repeat business. A thank-you, never an ask.
export function emailCraftRules(agentName: string): string {
  return (
    `\n\nCRAFT: Write this as a skilled email copywriter and storyteller working entirely inside ${agentName}'s own voice. Everything in the Voice DNA and brand notes above (their personality, their real writing samples, their service area, their business, their strategy) is the lens for every sentence. Lead with a small, true-to-life moment or observation instead of an announcement, and never invent a personal experience that was not given to you.\n` +
    `SUBJECT LINES: the three options must be clearly different from each other: a different angle, a different first word and a different length for each. Never three versions of the same sentence, and never a generic label.\n` +
    `SIGN OFF (required in every email): close from a place of gratitude. The last lines before the name sincerely thank the reader ("thank you so much" or ${agentName}'s own way of saying it) and say, in their own words, that a lot of their business comes from referrals and repeat clients and that the reader is a big part of why. This is a thank-you, never an ask: do not request referrals or business, and add no sales pitch. Word it freshly every time so it never reads like a stock paragraph, keep it to one or two sentences, and end with ${agentName}'s name so it stays top of mind. This sign off overrides any earlier instruction to leave out business or referral mentions.\n`
  );
}
