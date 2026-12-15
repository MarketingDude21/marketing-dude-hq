type MonthlyPost = {
  content_type: string;
  archived?: boolean | undefined;
  metadata?: { source?: string | null | undefined; media_id?: string | null | undefined } | null | undefined;
};

export const MONTHLY_MEDIA_TARGETS = { posts: 8, reels: 4, carousels: 2 } as const;

/** Shared-calendar items are extras, not scanned baseline slots. */
export function monthlyMediaPlan(rows: readonly MonthlyPost[]) {
  const active = rows.filter((row) => !row.archived);
  const photos = active.filter((row) => row.content_type === "post" && row.metadata?.source === "library_photo_scan");
  const videoReels = active.filter((row) => row.content_type === "post" && row.metadata?.source === "library_video_scan");
  const photoReels = active.filter((row) => row.content_type === "post" && row.metadata?.source === "library_photo_reel_scan");
  const ids = (posts: MonthlyPost[]) => posts.flatMap((row) => row.metadata?.media_id ? [row.metadata.media_id] : []);
  const reels = videoReels.length + photoReels.length;
  return {
    posts: photos.length,
    reels,
    carousels: active.filter((row) => row.content_type === "carousel" && row.metadata?.source === "library_carousel_scan").length,
    extraCalendarItems: active.filter((row) => row.metadata?.source === "content_calendar").length,
    photoIds: ids(photos),
    videoReelIds: ids(videoReels),
    photoReelIds: ids(photoReels),
    // Keep the owner's explicit five-more behavior only after reaching eight.
    photoScanTarget: photos.length < MONTHLY_MEDIA_TARGETS.posts ? MONTHLY_MEDIA_TARGETS.posts - photos.length : 5,
    remainingReels: Math.max(0, MONTHLY_MEDIA_TARGETS.reels - reels),
  };
}