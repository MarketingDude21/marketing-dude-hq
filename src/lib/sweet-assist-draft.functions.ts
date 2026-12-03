import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireAgentAccess } from "@/lib/marketing";

export type SendDraftResult = "ok" | "not_enabled" | "not_found" | "failed";

// Only the post id comes from the browser; email, subject and body are loaded server-side.
export const sendEmailToSweetAssist = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { postId: string }) => {
    if (!data || typeof data.postId !== "string" || !/^[0-9a-f-]{36}$/i.test(data.postId)) {
      throw new Error("Invalid post");
    }
    return { postId: data.postId };
  })
  .handler(async ({ context, data }): Promise<{ result: SendDraftResult; message?: string }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: post } = await supabaseAdmin
      .from("generated_posts")
      .select("id, agent_id, content, content_type, title")
      .eq("id", data.postId)
      .maybeSingle();
    if (!post || post.content_type !== "email") throw new Error("Email not found");
    const callerEmail = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, callerEmail, post.agent_id);

    const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(post.agent_id);
    const ownerEmail = authUser?.user?.email;
    if (!ownerEmail) return { result: "not_found" };

    const { extractEmailParts, sendDraft } = await import("@/lib/sweet-assist-draft.server");
    const parts = extractEmailParts(post.content ?? "", post.title);
    if (!parts.content) return { result: "failed" };
    return await sendDraft(ownerEmail, parts.subject, parts.content);
  });
