// What makes a post a Reel. Decided by how the post was made, not by the
// photo or video it currently holds, so swapping its media never moves it
// out of (or into) the Reels group.
type ReelPostLike = {
  content_type: string;
  metadata?:
    | {
        canva_link?: string | null | undefined;
        source?: string | null | undefined;
        media_type?: string | null | undefined;
      }
    | null
    | undefined;
};

const REEL_SOURCES = new Set(["library_video_scan", "library_photo_reel_scan"]);
const PHOTO_POST_SOURCES = new Set(["library_photo_scan", "drive_photo_scan"]);

export function isReelPost(post: ReelPostLike): boolean {
  if (post.content_type !== "post") return false;
  const meta = post.metadata;
  if (!meta) return false;
  if (meta.canva_link) return true;
  const source = meta.source ?? "";
  if (REEL_SOURCES.has(source)) return true;
  if (PHOTO_POST_SOURCES.has(source)) return false;
  // Anything else (older or hand-made items): a video is a Reel.
  return meta.media_type === "video";
}
