export const CHALLENGE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export const ACCESS_PLANS = [
  { id: "challenge", label: "30-Day Challenge", priceLabel: "$197 one-time" },
  { id: "diy", label: "DIY", priceLabel: "$97/month" },
  { id: "done_for_you", label: "Done For You", priceLabel: "$300/month" },
  { id: "video_ads", label: "Video + Ads", priceLabel: "$1,000/month" },
  { id: "sweet_assist", label: "Sweet Assist", priceLabel: "Included with Sweet Assist" },
  { id: "complimentary", label: "Complimentary access", priceLabel: "No charge" },
  { id: "locked", label: "Locked", priceLabel: null },
] as const;

export type AccessPlan = (typeof ACCESS_PLANS)[number]["id"];
export type AccountLockReason = "expired" | "manual" | "not_started" | "billing" | null;

export type AccountAccessRow = {
  subscription_status: string;
  subscription_plan: string | null;
  challenge_started_at: string | null;
};

export type AccountAccess = {
  status: string;
  plan: AccessPlan;
  label: string;
  priceLabel: string | null;
  challengeStartedAt: string | null;
  challengeEndsAt: string | null;
  daysRemaining: number | null;
  locked: boolean;
  lockReason: AccountLockReason;
};

function isAccessPlan(value: string | null): value is AccessPlan {
  return ACCESS_PLANS.some((plan) => plan.id === value);
}

function planDetails(plan: AccessPlan) {
  return ACCESS_PLANS.find((item) => item.id === plan) ?? ACCESS_PLANS[0];
}

function validDate(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function accountAccess(row: AccountAccessRow, now = new Date()): AccountAccess {
  const plan: AccessPlan = isAccessPlan(row.subscription_plan)
    ? row.subscription_plan
    : row.subscription_status === "active"
      ? "complimentary"
      : "challenge";
  const details = planDetails(plan);
  const started = validDate(row.challenge_started_at);
  const ends = started ? new Date(started.getTime() + CHALLENGE_DAYS * DAY_MS) : null;

  let locked = false;
  let lockReason: AccountLockReason = null;

  if (row.subscription_status === "locked" || plan === "locked") {
    locked = true;
    lockReason = "manual";
  } else if (row.subscription_status !== "active" && row.subscription_status !== "sweet_assist") {
    if (!ends) {
      locked = true;
      lockReason = "not_started";
    } else if (now.getTime() >= ends.getTime()) {
      locked = true;
      lockReason = "expired";
    }
  }

  const daysRemaining = ends
    ? locked
      ? 0
      : Math.max(0, Math.ceil((ends.getTime() - now.getTime()) / DAY_MS))
    : null;

  return {
    status: row.subscription_status,
    plan,
    label: details.label,
    priceLabel: details.priceLabel,
    challengeStartedAt: started?.toISOString() ?? null,
    challengeEndsAt: ends?.toISOString() ?? null,
    daysRemaining,
    locked,
    lockReason,
  };
}

export function accountLockMessage(access: AccountAccess): string {
  if (access.lockReason === "billing") {
    return "Your Stripe subscription is not active. Contact Your Marketing Dude to update your payment or reactivate your subscription.";
  }
  if (access.lockReason === "manual") {
    return "Your account access is paused. Contact Your Marketing Dude to reactivate it.";
  }
  if (access.lockReason === "not_started") {
    return "Your challenge access needs a start date. Contact Your Marketing Dude to activate it.";
  }
  return "Your 30-day challenge has ended. Choose a plan with Your Marketing Dude to keep using the app.";
}

export function accessUpdateForPlan(
  plan: AccessPlan,
  challengeStartedAt?: string,
  now = new Date(),
): { subscription_status: string; subscription_plan: AccessPlan; challenge_started_at: string | null } {
  if (plan === "challenge") {
    const started = challengeStartedAt ? validDate(challengeStartedAt) : now;
    if (!started) throw new Error("Choose a valid challenge start date.");
    return {
      subscription_status: "trial",
      subscription_plan: plan,
      challenge_started_at: started.toISOString(),
    };
  }

  return {
    subscription_status: plan === "sweet_assist" ? "sweet_assist" : plan === "locked" ? "locked" : "active",
    subscription_plan: plan,
    challenge_started_at: null,
  };
}
