import { accountAccess, accountLockMessage } from "./account-access";

export async function assertActiveAccount(userId: string): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: agent, error } = await supabaseAdmin
    .from("agents")
    .select("subscription_status, subscription_plan, challenge_started_at")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw new Error("Couldn't verify your account access. Please try again.");
  if (!agent) throw new Error("Your account isn't set up yet. Contact Your Marketing Dude.");
  const access = accountAccess(agent);
  if (access.locked) throw new Error(accountLockMessage(access));
}
