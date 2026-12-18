import { accountAccess, type AccountAccess, type AccountAccessRow } from "./account-access";

export type StripeAccessRow = AccountAccessRow & {
  stripe_access_managed?: boolean;
  stripe_subscription_status?: string | null;
};

export function stripeAccountAccess(row: StripeAccessRow, status: string, now = new Date()): AccountAccess {
  const base = accountAccess(row, now);
  if (!row.stripe_access_managed || row.subscription_plan === "sweet_assist" || row.subscription_plan === "complimentary") return base;
  if (row.subscription_plan === "locked" || row.subscription_status === "locked") return base;
  if (status === "active") return { ...base, status: "active", label: "Active Stripe subscription", priceLabel: null, daysRemaining: null, challengeEndsAt: null, locked: false, lockReason: null };
  // Absence of a subscription never removes the initial paid challenge window.
  // A failed payment or ended subscription, however, pauses access immediately.
  if (["past_due", "unpaid", "canceled", "paused", "incomplete", "incomplete_expired"].includes(status)) {
    return { ...base, status, locked: true, lockReason: "billing" };
  }
  if (row.subscription_plan === "challenge") return accountAccess({ ...row, subscription_status: "trial" }, now);
  return { ...base, status, locked: true, lockReason: "billing" };
}

export function qualifyingStripeStatus(statuses: string[]): string {
  if (statuses.includes("active")) return "active";
  return ["past_due", "unpaid", "paused", "incomplete", "incomplete_expired", "canceled", "trialing"].find((status) => statuses.includes(status)) ?? "none";
}