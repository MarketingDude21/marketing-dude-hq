import Stripe from "stripe";
import { accountAccess, type AccountAccess } from "./account-access";
import { qualifyingStripeStatus, stripeAccountAccess, type StripeAccessRow } from "./stripe-access";

type AgentRow = StripeAccessRow & { id: string; email: string | null };

export function stripeClient(): Stripe {
  const key = process.env["STRIPE_SECRET_KEY"];
  if (!key) throw new Error("Stripe subscription checks are not configured yet. Contact Your Marketing Dude.");
  return new Stripe(key, { httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 1, timeout: 10000 });
}

export async function verifyStripeAccess(agent: AgentRow): Promise<AccountAccess> {
  if (!agent.stripe_access_managed || ["sweet_assist", "complimentary", "locked"].includes(agent.subscription_plan ?? "") || agent.subscription_status === "locked") return accountAccess(agent);
  const email = agent.email?.trim().toLowerCase();
  if (!email) throw new Error("Your account needs an email to verify its Stripe subscription.");
  let status: string;
  let customerId: string | null = null;
  try {
    const stripe = stripeClient();
    const statuses: string[] = [];
    let customersSeen = 0;
    // Exact customer email, from the protected agent row, never browser input.
    for await (const customer of stripe.customers.list({ email, limit: 100 })) {
      if (++customersSeen > 100) throw new Error("Too many matching customers.");
      if (customer.email?.trim().toLowerCase() !== email) continue;
      customerId ??= customer.id;
      let subscriptionsSeen = 0;
      for await (const subscription of stripe.subscriptions.list({ customer: customer.id, status: "all", limit: 100 })) {
        if (++subscriptionsSeen > 1000) throw new Error("Too many matching subscriptions.");
        if (subscription.status === "active") {
          statuses.push("active");
          customerId = customer.id;
          break;
        }
        statuses.push(subscription.status);
      }
      if (statuses.includes("active")) break;
    }
    status = qualifyingStripeStatus(statuses);
  } catch {
    // No stale active access on failure; don't persist a lock caused by an outage.
    throw new Error("Couldn't verify your Stripe subscription right now. Please try again. Your saved content is unchanged.");
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("agents").update({
    stripe_customer_id: customerId,
    stripe_subscription_status: status,
    stripe_checked_at: new Date().toISOString(),
  }).eq("id", agent.id).eq("stripe_access_managed", true).neq("subscription_plan", "sweet_assist").neq("subscription_plan", "complimentary");
  if (error) throw new Error("Couldn't save your subscription check. Please try again.");
  return stripeAccountAccess(agent, status);
}

export async function loadVerifiedAccountAccess(userId: string): Promise<AccountAccess | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("agents")
    .select("id, email, subscription_status, subscription_plan, challenge_started_at, stripe_access_managed")
    .eq("id", userId).maybeSingle();
  if (error) throw new Error("Couldn't verify your account access. Please try again.");
  if (!data) return null;
  if (!data.stripe_access_managed || ["sweet_assist", "complimentary", "locked"].includes(data.subscription_plan ?? "")) return accountAccess(data);
  // Profile email is editable; billing identity must come from the verified sign-in account.
  const { data: auth, error: authError } = await supabaseAdmin.auth.admin.getUserById(userId);
  if (authError || !auth.user?.email || !auth.user.email_confirmed_at) throw new Error("Confirm your sign-in email before verifying Stripe access.");
  return verifyStripeAccess({ ...data, email: auth.user.email });
}