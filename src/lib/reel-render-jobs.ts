// Rules for a video that is being finished. The server keeps one job per
// video so it is saved and put on its post even when the page is closed.
import { z } from "zod";

/** Where the finished video goes: a post's own photo, or one slot of a Reel or email. */
export const renderTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("post"), postId: z.string().uuid() }),
  z.object({ kind: z.literal("reel"), postId: z.string().uuid(), photoId: z.string().min(1).max(100) }),
  z.object({ kind: z.literal("email"), postId: z.string().uuid(), photoId: z.string().min(1).max(100) }),
]);
export type RenderTarget = z.infer<typeof renderTargetSchema>;

export function parseRenderTarget(value: unknown): RenderTarget | null {
  const parsed = renderTargetSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export type RenderJobStatus = "rendering" | "saving" | "done" | "failed";

const SAVING_STALE_MS = 3 * 60 * 1000;
const GIVE_UP_MS = 60 * 60 * 1000;

/** What to do with a job when someone checks on it. */
export function nextRenderJobStep(
  status: RenderJobStatus,
  createdAtMs: number,
  updatedAtMs: number,
  nowMs: number,
): "finished" | "wait" | "check" | "give-up" {
  if (status === "done" || status === "failed") return "finished";
  if (nowMs - createdAtMs > GIVE_UP_MS) return "give-up";
  // Another request is saving it right now; take over only if that one died.
  if (status === "saving" && nowMs - updatedAtMs < SAVING_STALE_MS) return "wait";
  return "check";
}

type Metadata = Record<string, unknown>;
type PhotoEntry = { id?: unknown; publishingInstructions?: unknown } & Metadata;

/**
 * The post's details with the finished video put where the edited photo or
 * clip was. Returns null when that slot no longer exists, so the video just
 * stays in the Media Library.
 */
export function applyRenderedMedia(
  metadata: Metadata,
  target: RenderTarget,
  media: { id: string; url: string },
  newEntryId: string,
): Metadata | null {
  if (target.kind === "post") {
    return {
      ...metadata,
      media_id: media.id,
      media_url: media.url,
      media_type: "video",
      drive_file_id: null,
      drive_thumbnail_url: null,
      unsplash_photographer: null,
      unsplash_credit_url: null,
    };
  }
  const key = target.kind === "reel" ? "reel_photos" : "email_photos";
  const list = Array.isArray(metadata[key]) ? (metadata[key] as PhotoEntry[]) : [];
  const index = list.findIndex((p) => p?.id === target.photoId);
  const old = list[index];
  if (!old) return null;
  const next = [...list];
  next[index] = {
    id: newEntryId,
    source: "library",
    url: media.url,
    mediaType: "video",
    publishingInstructions: typeof old.publishingInstructions === "string" ? old.publishingInstructions : "",
    mediaId: media.id,
  };
  return { ...metadata, [key]: next };
}
