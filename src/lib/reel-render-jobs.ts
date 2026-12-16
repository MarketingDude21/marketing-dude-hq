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

/** The photo or video a finished video was made from, before any text was put on it. */
export type TextSource = { url: string; mediaType: "photo" | "video"; mediaId: string | null; renderedUrl: string };

function readTextSource(value: unknown): TextSource | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Metadata;
  const url = v["url"];
  const renderedUrl = v["renderedUrl"];
  if (typeof url !== "string" || !url || typeof renderedUrl !== "string") return null;
  const mediaId = v["mediaId"];
  return {
    url,
    mediaType: v["mediaType"] === "video" ? "video" : "photo",
    mediaId: typeof mediaId === "string" ? mediaId : null,
    renderedUrl,
  };
}

/**
 * What the text editor should open: the clean original when the media now
 * showing is the finished video made from it, so text is never put on top of
 * text that is already in the picture. Anything else (a changed photo, an
 * older finished video with no record) opens as it is.
 */
export function editorSource(
  current: { url: string; mediaType: "photo" | "video" },
  saved: unknown,
): { url: string; mediaType: "photo" | "video" } {
  const source = readTextSource(saved);
  if (!source || source.renderedUrl !== current.url) return current;
  return { url: source.url, mediaType: source.mediaType };
}

/** True for a file the text editor made: a photo or video that already has text in the picture. */
export function hasTextAlready(url: unknown): boolean {
  return typeof url === "string" && /-text-overlay\.[a-z0-9]+(?:[?#]|$)/i.test(url);
}

/**
 * True when what is showing already has text in the picture and its clean
 * original is not on record. The editor must not open on it: any text added
 * would sit on top of the text already there.
 */
export function needsOriginal(current: { url: string }, saved: unknown): boolean {
  if (!hasTextAlready(current.url)) return false;
  const source = readTextSource(saved);
  return !source || source.renderedUrl !== current.url || hasTextAlready(source.url);
}

/** The original to remember: the one already on record if this is a re-edit, else what is showing now. */
export function nextTextSource(
  saved: unknown,
  current: { url: unknown; mediaType: unknown; mediaId: unknown },
  renderedUrl: string,
): TextSource | null {
  const earlier = readTextSource(saved);
  if (earlier && earlier.renderedUrl === current.url) return { ...earlier, renderedUrl };
  if (typeof current.url !== "string" || !current.url) return null;
  // A file that already has text is never a clean original.
  if (hasTextAlready(current.url)) return null;
  return {
    url: current.url,
    mediaType: current.mediaType === "video" ? "video" : "photo",
    mediaId: typeof current.mediaId === "string" ? current.mediaId : null,
    renderedUrl,
  };
}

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
      text_source: nextTextSource(
        metadata["text_source"],
        { url: metadata["media_url"], mediaType: metadata["media_type"], mediaId: metadata["media_id"] },
        media.url,
      ),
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
    textSource: nextTextSource(
      old["textSource"],
      { url: old["url"], mediaType: old["mediaType"], mediaId: old["mediaId"] },
      media.url,
    ),
  };
  return { ...metadata, [key]: next };
}
