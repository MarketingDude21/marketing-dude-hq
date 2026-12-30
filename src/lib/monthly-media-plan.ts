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
export type MonthlyTargets = { posts: number; reels: number; carousels: number; reduced: boolean };
type Counts = { posts: number; reels: number; carousels: number };

/** Splits `total` pieces by weight, largest remainder first, never past a cap. */
function share(total: number, weights: readonly number[], caps: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const quotas = weights.map((w) => (total * w) / sum);
  const out = quotas.map((q, i) => Math.min(caps[i] ?? 0, Math.floor(q)));
  let left = Math.min(total, caps.reduce((a, b) => a + b, 0)) - out.reduce((a, b) => a + b, 0);
  const order = quotas.map((q, i) => ({ i, rest: q - Math.floor(q) })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  while (left > 0) {
    let placed = false;
    for (const { i } of order) {
      if (left > 0 && (out[i] ?? 0) < (caps[i] ?? 0)) {
        out[i] = (out[i] ?? 0) + 1;
        left--;
        placed = true;
      }
    }
    if (!placed) break;
  }
  return out;
}

/**
 * Owner rule (2026-12-15): a library too small for the full 8/4/2 month gets
 * every media deliverable cut in the same proportion, so 7 photos become
 * 4 posts, 2 Reels and 1 carousel instead of Reels and carousels taking all.
 * Each piece uses one photo or video; videos can only become Reels.
 */
export function scaledMonthlyTargets(have: Counts, unused: { photos: number; videos: number }): MonthlyTargets {
  const full = MONTHLY_MEDIA_TARGETS;
  const videoReels = Math.min(Math.max(0, unused.videos), Math.max(0, full.reels - have.reels));
  const total = have.posts + have.reels + have.carousels + Math.max(0, unused.photos) + videoReels;
  if (total >= full.posts + full.reels + full.carousels) return { ...full, reduced: false };
  const [, reelShare = 0] = share(total, [full.posts, full.reels, full.carousels], [full.posts, full.reels, full.carousels]);
  // Videos go to Reels first, and nothing already made is taken away.
  const reels = Math.min(full.reels, Math.max(reelShare, have.reels + videoReels));
  const photoPieces = Math.max(0, total - reels);
  const [postShare = 0, carouselShare = 0] = share(photoPieces, [full.posts, full.carousels], [full.posts, full.carousels]);
  let posts = Math.max(postShare, have.posts);
  let carousels = Math.max(carouselShare, have.carousels);
  if (posts + carousels > photoPieces) {
    if (carousels > carouselShare) posts = Math.max(have.posts, photoPieces - carousels);
    else carousels = Math.max(have.carousels, photoPieces - posts);
  }
  return { posts, reels, carousels, reduced: true };
}

/** How many photo posts the next scan should ask for. */
export function photoPostsToScan(current: { posts: number; photoScanTarget: number }, targets: MonthlyTargets): number {
  return targets.reduced ? Math.max(0, targets.posts - current.posts) : current.photoScanTarget;
}

type MediaRow = { id: string; media_type: string | null };
type UsedMeta = { media_id?: string | null; carousel_slides?: { mediaId?: string | null }[] | null } | null;

/**
 * Library items no generated piece has claimed yet, in the order given.
 * Claimed items are removed BEFORE any picker takes its first few, so a
 * library whose oldest items are all spoken for still offers its newer ones.
 */
export function unusedMedia<T extends MediaRow>(media: readonly T[], postMetadata: readonly UsedMeta[]) {
  const used = new Set<string>();
  for (const meta of postMetadata) {
    if (meta?.media_id) used.add(meta.media_id);
    for (const slide of meta?.carousel_slides ?? []) if (slide?.mediaId) used.add(slide.mediaId);
  }
  const free = media.filter((m) => !used.has(m.id));
  const isVideo = (m: MediaRow) => m.media_type === "video";
  return {
    // Anything that is not a video is treated as a photo, as the pickers do.
    photos: free.filter((m) => !isVideo(m)),
    videos: free.filter(isVideo),
    claimedPhotos: media.filter((m) => !isVideo(m) && used.has(m.id)).length,
  };
}

/** Available library items that no generated piece has claimed yet. */
export function unusedMediaCounts(media: readonly MediaRow[], postMetadata: readonly UsedMeta[]) {
  const free = unusedMedia(media, postMetadata);
  return { photos: free.photos.length, videos: free.videos.length };
}

/** What a month is still missing against its targets; never negative. */
export function monthShortfall(have: Counts, targets: Counts): Counts {
  return {
    posts: Math.max(0, targets.posts - have.posts),
    reels: Math.max(0, targets.reels - have.reels),
    carousels: Math.max(0, targets.carousels - have.carousels),
  };
}

export function isShort(missing: Counts): boolean {
  return missing.posts + missing.reels + missing.carousels > 0;
}

/**
 * The line a run ends on: what the month holds against the full 8/4/2, and,
 * when it is short, whether the library ran out or media was left unused.
 */
export function monthSummary(have: Counts, unused: { photos: number; videos: number }): string {
  const full = MONTHLY_MEDIA_TARGETS;
  if (!isShort(monthShortfall(have, full))) {
    return `This month now has ${have.posts} posts, ${have.reels} Reels and ${have.carousels} carousels: a full month.`;
  }
  const line =
    `This month now has ${have.posts} of ${full.posts} posts, ${have.reels} of ${full.reels} Reels ` +
    `and ${have.carousels} of ${full.carousels} carousels.`;
  const photosShort = have.posts < full.posts || have.carousels < full.carousels;
  if (unused.photos === 0 && (unused.videos === 0 || have.reels >= full.reels)) {
    return `${line} The library has no unused ${photosShort ? "photos" : "photos or videos"} left, so this is a smaller month. Upload more and scan again to fill it.`;
  }
  return (
    `${line} ${unused.photos} photo${unused.photos === 1 ? "" : "s"} and ${unused.videos} video${unused.videos === 1 ? "" : "s"} ` +
    "are still unused but could not be turned into content this time (usually a copy of a photo already used, or a file that can't be read). Scan again to retry, or upload more."
  );
}
