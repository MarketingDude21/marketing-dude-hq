// Saves a finished video and puts it on its post. Runs on the server from
// three places: the editor's progress check, the Monthly Marketing page when
// it opens, and the video service's "finished" notice. Safe to call any number
// of times for the same job.
import type { Json } from "@/integrations/supabase/types";
import {
  applyRenderedMedia,
  nextRenderJobStep,
  parseRenderTarget,
  type RenderJobStatus,
  type RenderTarget,
} from "@/lib/reel-render-jobs";

export type RenderJobView = {
  renderId: string;
  status: RenderJobStatus;
  url: string | null;
  error: string | null;
  /** True when the video was put on its post; false when it is only in the Media Library. */
  attached: boolean;
  target: RenderTarget | null;
};

type JobRow = {
  id: string;
  agent_id: string;
  render_id: string;
  caption: string | null;
  target: unknown;
  status: string;
  error: string | null;
  media_url: string | null;
  attached: boolean;
  created_at: string;
  updated_at: string;
};

export const RENDER_JOB_COLUMNS =
  "id, agent_id, render_id, caption, target, status, error, media_url, attached, created_at, updated_at";

function view(job: JobRow, patch: Partial<JobRow> = {}): RenderJobView {
  const j = { ...job, ...patch };
  return {
    renderId: j.render_id,
    status: j.status as RenderJobStatus,
    url: j.media_url,
    error: j.error,
    attached: j.attached,
    target: parseRenderTarget(j.target),
  };
}

export async function settleRenderJob(
  job: JobRow,
  shotstack: { base: string; key: string },
): Promise<RenderJobView> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const now = Date.now();
  const step = nextRenderJobStep(
    job.status as RenderJobStatus,
    Date.parse(job.created_at),
    Date.parse(job.updated_at),
    now,
  );
  if (step === "finished" || step === "wait") return view(job);
  if (step === "give-up") {
    const patch = { status: "failed", error: "This video took too long to finish. Please try again." };
    await supabaseAdmin.from("reel_render_jobs").update(patch).eq("id", job.id).in("status", ["rendering", "saving"]);
    return view(job, patch);
  }

  // The answer comes from the video service itself, never from a caller.
  const res = await fetch(`${shotstack.base}/render/${encodeURIComponent(job.render_id)}`, {
    headers: { "x-api-key": shotstack.key },
  });
  if (!res.ok) return view(job);
  const json = (await res.json().catch(() => null)) as {
    response?: { status?: string; url?: string; error?: string };
  } | null;
  const remote = json?.response;
  if (remote?.status === "failed") {
    const patch = { status: "failed", error: remote.error || "The video could not be finished." };
    await supabaseAdmin.from("reel_render_jobs").update(patch).eq("id", job.id);
    return view(job, patch);
  }
  if (remote?.status !== "done" || !remote.url) return view(job);

  // Claim the job so two requests never save the same video twice.
  const claim = supabaseAdmin
    .from("reel_render_jobs")
    .update({ status: "saving", updated_at: new Date().toISOString() })
    .eq("id", job.id)
    .eq("status", job.status)
    .eq("updated_at", job.updated_at)
    .select("id");
  const { data: claimed } = await claim;
  if (!claimed?.length) return view(job, { status: "saving" });

  try {
    const file = await fetch(remote.url);
    if (!file.ok) throw new Error("download failed");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const path = `${job.agent_id}/${crypto.randomUUID()}-text-overlay.mp4`;
    const { error: uploadErr } = await supabaseAdmin.storage
      .from("media")
      .upload(path, bytes, { contentType: "video/mp4" });
    if (uploadErr) throw uploadErr;
    const { data: pub } = supabaseAdmin.storage.from("media").getPublicUrl(path);
    const { data: media, error: mediaErr } = await supabaseAdmin
      .from("agent_photos")
      .insert({
        agent_id: job.agent_id,
        url: pub.publicUrl,
        storage_path: path,
        media_type: "video",
        source: "upload",
        status: "available",
        caption: job.caption,
        tags: [],
      })
      .select("id")
      .single();
    if (mediaErr) throw mediaErr;

    const target = parseRenderTarget(job.target);
    let attached = false;
    if (target) {
      const { data: post } = await supabaseAdmin
        .from("generated_posts")
        .select("agent_id, metadata")
        .eq("id", target.postId)
        .maybeSingle();
      if (post && post.agent_id === job.agent_id) {
        const next = applyRenderedMedia(
          (post.metadata as Record<string, unknown> | null) ?? {},
          target,
          { id: media.id, url: pub.publicUrl },
          crypto.randomUUID(),
        );
        if (next) {
          const { error: postErr } = await supabaseAdmin
            .from("generated_posts")
            .update({ metadata: next as NonNullable<Json>, updated_at: new Date().toISOString() })
            .eq("id", target.postId);
          if (postErr) throw postErr;
          attached = true;
          await supabaseAdmin.from("feedback_history").insert({
            agent_id: job.agent_id,
            post_id: target.postId,
            rating: "photo_changed",
            notes: `Finished video with on-screen text attached (media ${media.id}).`,
          });
        }
      }
    }
    const patch = { status: "done", media_id: media.id, media_url: pub.publicUrl, attached, error: null };
    await supabaseAdmin.from("reel_render_jobs").update(patch).eq("id", job.id);
    return view(job, patch);
  } catch (e) {
    console.error("[reel-render] saving a finished video failed", job.render_id, e);
    // Released so the next check tries again; it gives up after an hour.
    await supabaseAdmin.from("reel_render_jobs").update({ status: "rendering" }).eq("id", job.id);
    return view(job, { status: "saving" });
  }
}
