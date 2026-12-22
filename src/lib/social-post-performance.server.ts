import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Json } from "@/integrations/supabase/types";
import type { PostMetadata } from "@/lib/marketing";
import {
  parseUploadPostAnalytics,
  parseUploadPostHistory,
  SOCIAL_RESULT_PLATFORMS,
  type SocialPostPerformance,
  type UploadPostHistorySeed,
} from "@/lib/social-post-performance";

const UPLOAD_POST_API_BASE = "https://api.upload-post.com/api";

function uploadPostUsernameForAgent(agentId: string): string {
  return `agent_${agentId.replaceAll("-", "")}`;
}

function requireUploadPostApiKey(): string {
  const key = process.env["UPLOAD_POST_API_KEY"];
  if (!key) throw new Error("Social posting is not configured yet.");
  return key;
}

async function uploadPostGet(path: string): Promise<unknown> {
  const response = await fetch(`${UPLOAD_POST_API_BASE}${path}`, {
    headers: { Authorization: `Apikey ${requireUploadPostApiKey()}` },
    cache: "no-store",
  });
  const body = await response.text();
  if (!response.ok) {
    console.error(`Upload-Post analytics request failed [${response.status}]: ${body}`);
    throw new Error(`Upload-Post returned ${response.status}.`);
  }
  try {
    return JSON.parse(body) as unknown;
  } catch {
    throw new Error("Upload-Post returned an unreadable response.");
  }
}

export type SocialPerformanceSyncResult = {
  ok: boolean;
  status: string | null;
  performance: SocialPostPerformance | null;
  message: string | null;
};

/**
 * Recover Upload-Post's publishing request ID, fetch the latest per-platform
 * results, and save them on the same generated_posts row. The caller owns
 * authorization; this helper re-verifies the post belongs to that agent.
 */
export async function syncSocialPostPerformance(
  agentId: string,
  postId: string,
): Promise<SocialPerformanceSyncResult> {
  const { data: post, error: postError } = await supabaseAdmin
    .from("generated_posts")
    .select("id, agent_id, metadata")
    .eq("id", postId)
    .eq("agent_id", agentId)
    .maybeSingle();
  if (postError) throw new Error(postError.message);
  if (!post) throw new Error("Post not found.");

  const metadata = (post.metadata ?? {}) as PostMetadata;
  const previous = metadata.upload_post_performance ?? null;
  let status = metadata.upload_post_status ?? null;
  let requestId = metadata.upload_post_request_id ?? null;
  let publishedAt = previous?.publishedAt ?? null;
  let seed: UploadPostHistorySeed | null = null;
  const attemptedAt = new Date().toISOString();

  const saveMetadata = async (performance: SocialPostPerformance | null) => {
    const next: PostMetadata = {
      ...metadata,
      upload_post_status: status,
      upload_post_request_id: requestId,
      upload_post_performance: performance,
      upload_post_performance_attempted_at: attemptedAt,
    };
    const { error } = await supabaseAdmin
      .from("generated_posts")
      .update({ metadata: next as unknown as NonNullable<Json> })
      .eq("id", postId)
      .eq("agent_id", agentId);
    if (error) throw new Error(error.message);
  };

  try {
    // History is the bridge for scheduled and older posts: scheduling saved a
    // job ID, while analytics is keyed by the request ID created at publish.
    if (!requestId || !publishedAt) {
      const query = new URLSearchParams({
        external_id: postId,
        status: "success",
        limit: "10",
      });
      const history = await uploadPostGet(`/uploadposts/history?${query.toString()}`);
      seed = parseUploadPostHistory(history, postId);
      // Some older publishing records are easier to find by the scheduled job
      // ID we already saved than by the external ID sent with the upload.
      if (!seed.hasSuccessfulPost && metadata.upload_post_job_id) {
        const jobQuery = new URLSearchParams({
          job_id: metadata.upload_post_job_id,
          status: "success",
          limit: "10",
        });
        const jobHistory = await uploadPostGet(`/uploadposts/history?${jobQuery.toString()}`);
        seed = parseUploadPostHistory(jobHistory, postId);
      }
      requestId = requestId ?? seed.requestId;
      publishedAt = publishedAt ?? seed.publishedAt;
      if (seed.hasSuccessfulPost) status = "posted";
    }

    if (status !== "posted") {
      await saveMetadata(previous);
      return { ok: true, status, performance: previous, message: null };
    }

    let performance: SocialPostPerformance;
    let partialFailure = false;
    if (requestId) {
      const analytics = await uploadPostGet(`/uploadposts/post-analytics/${encodeURIComponent(requestId)}`);
      performance = parseUploadPostAnalytics(analytics, {
        requestId,
        publishedAt,
        checkedAt: attemptedAt,
        seed,
        previous,
      });
    } else {
      // Documented fallback for posts whose history has no request ID: query
      // each native Instagram/Facebook post ID directly.
      const targets = SOCIAL_RESULT_PLATFORMS.flatMap((name) => {
        const platformPostId = seed?.platforms[name]?.platformPostId;
        return platformPostId ? [{ name, platformPostId }] : [];
      });
      if (!targets.length) {
        await saveMetadata(previous);
        return {
          ok: false,
          status,
          performance: previous,
          message: "The post is published, but its publishing ID is not available for analytics yet.",
        };
      }
      let merged = previous ?? { requestId: null, checkedAt: attemptedAt, publishedAt, platforms: {} };
      for (const target of targets) {
        try {
          const query = new URLSearchParams({
            platform_post_id: target.platformPostId,
            platform: target.name,
            user: uploadPostUsernameForAgent(agentId),
          });
          const analytics = await uploadPostGet(`/uploadposts/post-analytics?${query.toString()}`);
          merged = parseUploadPostAnalytics(analytics, {
            requestId,
            publishedAt,
            checkedAt: attemptedAt,
            seed,
            previous: merged,
          });
          requestId = requestId ?? merged.requestId;
        } catch (error) {
          console.error(`Could not refresh ${target.name} results by platform post ID:`, error);
          partialFailure = true;
          const prior = merged.platforms[target.name];
          merged = {
            ...merged,
            platforms: {
              ...merged.platforms,
              [target.name]: {
                metrics: prior?.metrics ?? {},
                platformPostId: target.platformPostId,
                postUrl: prior?.postUrl ?? seed?.platforms[target.name]?.postUrl ?? null,
                error: "Refresh failed",
              },
            },
          };
        }
      }
      performance = merged;
    }
    await saveMetadata(performance);
    return {
      ok: !partialFailure,
      status,
      performance,
      message: partialFailure ? "Some platform results could not be refreshed. Saved results are still shown." : null,
    };
  } catch (error) {
    console.error("Could not sync per-post social results:", error);
    // Throttle failed automatic attempts too, without destroying good numbers
    // already saved on the post.
    await saveMetadata(previous);
    return {
      ok: false,
      status,
      performance: previous,
      message: "The social platforms could not refresh these results. Please try again later.",
    };
  }
}
