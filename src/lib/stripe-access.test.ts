import { describe, expect, it } from "vitest";
import { qualifyingStripeStatus, stripeAccountAccess } from "./stripe-access";

const row = { subscription_status: "trial", subscription_plan: "challenge", challenge_started_at: "2026-12-01T00:00:00Z", stripe_access_managed: true };
const expired = new Date("2027-01-01T00:00:00Z");
describe("Stripe-controlled client access", () => {
  it("keeps any active subscription unlocked after day 30", () => {
    expect(stripeAccountAccess(row, "active", expired).locked).toBe(false);
  });
  it("keeps existing clients active regardless of Stripe", () => {
    expect(stripeAccountAccess({ ...row, stripe_access_managed: false, subscription_status: "active", subscription_plan: "complimentary" }, "canceled", expired).locked).toBe(false);
  });
  it("keeps Sweet Assist free forever", () => {
    expect(stripeAccountAccess({ ...row, subscription_status: "sweet_assist", subscription_plan: "sweet_assist" }, "unpaid", expired).locked).toBe(false);
  });
  it.each(["past_due", "unpaid", "canceled", "paused", "incomplete", "incomplete_expired"])("locks on %s", (status) => {
    expect(stripeAccountAccess(row, status, new Date("2026-12-02")).locked).toBe(true);
  });
  it("allows the initial challenge without a subscription", () => {
    expect(stripeAccountAccess(row, "none", new Date("2026-12-02")).locked).toBe(false);
  });
  it("locks unsubscribed clients at the day-30 boundary", () => {
    expect(stripeAccountAccess(row, "none", new Date("2026-12-31T00:00:00Z")).locked).toBe(true);
  });
  it("doesn't accept a Stripe trial instead of a paid subscription", () => {
    expect(stripeAccountAccess(row, "trialing", expired).locked).toBe(true);
  });
  it("respects a manual lock even with an active subscription", () => {
    expect(stripeAccountAccess({ ...row, subscription_plan: "locked", subscription_status: "locked" }, "active").locked).toBe(true);
  });
  it("an active second subscription wins over a canceled first subscription", () => {
    expect(qualifyingStripeStatus(["canceled", "active", "past_due"])).toBe("active");
  });
  it("a scheduled cancellation still qualifies while Stripe reports active", () => {
    expect(stripeAccountAccess(row, qualifyingStripeStatus(["active"]), expired).locked).toBe(false);
  });
});