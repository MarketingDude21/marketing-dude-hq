import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Always asks for a link for the CALLER'S OWN email, taken from their own
// verified auth claims -- never a browser-supplied email -- so there's no
// way for one agent to request a Sweet Assist login link for someone else.
export const getSuiteAssistLoginUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    if (!email) return { result: "failed" as const };
    const { requestSuiteAssistLoginUrl } = await import("@/lib/suiteassist-login.server");
    return await requestSuiteAssistLoginUrl(email);
  });
