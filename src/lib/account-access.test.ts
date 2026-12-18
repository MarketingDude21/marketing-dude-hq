import { describe, expect, it } from "vitest";
import { accessUpdateForPlan, accountAccess, accountLockMessage } from "./account-access";

const START = "2026-12-01T12:00:00.000Z";
const BEFORE_DAY_30 = new Date("2026-12-31T11:59:59.000Z");
const EXACT_DAY_30 = new Date("2026-12-31T12:00:00.000Z");

function challenge(status = "trial", plan = "challenge") {
  return { subscription_status: status, subscription_plan: plan, challenge_started_at: START };
}

describe("30-day challenge access", () => {
  it("starts with 30 days remaining", () => {
    const access = accountAccess(challenge(), new Date(START));
    expect(access.locked).toBe(false);
    expect(access.daysRemaining).toBe(30);
    expect(access.challengeEndsAt).toBe("2026-12-31T12:00:00.000Z");
  });

  it("keeps access just before day 30", () => {
    const access = accountAccess(challenge(), BEFORE_DAY_30);
    expect(access.locked).toBe(false);
    expect(access.daysRemaining).toBe(1);
  });

  it("locks at the exact day-30 boundary", () => {
    const access = accountAccess(challenge(), EXACT_DAY_30);
    expect(access.locked).toBe(true);
    expect(access.lockReason).toBe("expired");
    expect(accountLockMessage(access)).toContain("30-day challenge has ended");
  });

  it("fails closed when a trial has no valid start date", () => {
    const access = accountAccess({ subscription_status: "trial", subscription_plan: "challenge", challenge_started_at: null });
    expect(access.locked).toBe(true);
    expect(access.lockReason).toBe("not_started");
  });
});

describe("plan-based access", () => {
  it.each(["diy", "done_for_you", "video_ads", "complimentary"])("keeps %s active after day 30", (plan) => {
    const access = accountAccess(challenge("active", plan), EXACT_DAY_30);
    expect(access.locked).toBe(false);
    expect(access.lockReason).toBeNull();
  });

  it("keeps Sweet Assist free forever", () => {
    const access = accountAccess(challenge("sweet_assist", "sweet_assist"), new Date("2036-12-31T12:00:00.000Z"));
    expect(access.locked).toBe(false);
    expect(access.priceLabel).toBe("Included with Sweet Assist");
  });

  it("honors a manual lock even on a paid plan", () => {
    const access = accountAccess(challenge("locked", "diy"), BEFORE_DAY_30);
    expect(access.locked).toBe(true);
    expect(access.lockReason).toBe("manual");
  });

  it("maps each admin plan choice to the right status", () => {
    expect(accessUpdateForPlan("diy").subscription_status).toBe("active");
    expect(accessUpdateForPlan("done_for_you").subscription_status).toBe("active");
    expect(accessUpdateForPlan("video_ads").subscription_status).toBe("active");
    expect(accessUpdateForPlan("sweet_assist").subscription_status).toBe("sweet_assist");
    expect(accessUpdateForPlan("locked").subscription_status).toBe("locked");
    expect(accessUpdateForPlan("challenge", START).challenge_started_at).toBe(START);
  });
});
