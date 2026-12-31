// The tabs Content Creator offers, in order. Video scripts are not here: they
// are created, recorded and tracked in Video Creator ("Video Dude", /video).
export const CONTENT_CREATOR_TABS = ["photo_scan", "reels", "carousel", "email", "post"] as const;
export type ContentCreatorTab = (typeof CONTENT_CREATOR_TABS)[number];

// Saved video scripts show in Video Dude, not in Content Creator's saved list.
export function shownInContentCreator(post: { content_type: string }): boolean {
  return post.content_type !== "video";
}

// ...and not in the monthly content list either. They still belong to the
// month: counts, Approve All and the download keep including them.
export function shownInMonthlyList(category: string): boolean {
  return category !== "video";
}
