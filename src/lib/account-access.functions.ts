import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireAdmin, supabaseErrorMessage } from "@/lib/marketing";
import { ACCESS_PLANS, accessUpdateForPlan, accountAccess, type AccountAccess } from "./account-access";

const planIds = ACCESS_PLANS.map((plan) => plan.id) as [
  (typeof ACCESS_PLANS)[number]["id"],
  ...(typeof ACCESS_PLANS)[number]["id"][],
];

const updateSchema = z.object({
  agentId: z.string().uuid(),
  plan: z.enum(planIds),
  challengeStartedAt: z.string().optional(),
});

export const updateAgentAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => updateSchema.parse(data))
  .handler(async ({ context, data }): Promise<{ ok: true; access: AccountAccess }> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAdmin(context.userId, email);
    const update = accessUpdateForPlan(data.plan, data.challengeStartedAt);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: agent, error } = await supabaseAdmin
      .from("agents")
      .update(update)
      .eq("id", data.agentId)
      .select("subscription_status, subscription_plan, challenge_started_at")
      .single();

    if (error) throw new Error(supabaseErrorMessage(error, "Couldn't update this client's access."));
    return { ok: true, access: accountAccess(agent) };
  });
