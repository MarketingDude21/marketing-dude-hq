import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "crypto";
import { z } from "zod";

// The video service calls this when a video is finished, so it is saved even
// when nobody has the app open. The caller is checked two ways: the secret
// token made for that one video must match, and the video's real state is
// then read from the video service itself, never from this request.
const BodySchema = z.object({ id: z.string().min(8).max(100) }).passthrough();

const reply = (status: number) =>
  new Response(JSON.stringify({ ok: status === 200 }), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export const Route = createFileRoute("/api/public/shotstack/callback")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = new URL(request.url).searchParams.get("token") ?? "";
        const parsed = BodySchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success || token.length < 32 || token.length > 200) return reply(400);

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { RENDER_JOB_COLUMNS, settleRenderJob } = await import("@/lib/reel-render.server");
        const { data: job } = await supabaseAdmin
          .from("reel_render_jobs")
          .select(`${RENDER_JOB_COLUMNS}, callback_token`)
          .eq("render_id", parsed.data.id)
          .maybeSingle();
        const expected = Buffer.from(job?.callback_token ?? "");
        const given = Buffer.from(token);
        if (!job || expected.length !== given.length || !timingSafeEqual(expected, given)) return reply(401);

        const { shotstackBase, shotstackKey } = await import("@/lib/marketing");
        await settleRenderJob(job, { base: shotstackBase(), key: shotstackKey() });
        return reply(200);
      },
    },
  },
});
