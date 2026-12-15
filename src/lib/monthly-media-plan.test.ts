import { describe, expect, it } from "vitest";
import { monthlyMediaPlan, photoPostsToScan, scaledMonthlyTargets, unusedMediaCounts } from "./monthly-media-plan";

const row = (source: string, content_type = "post") => ({ content_type, metadata: { source } });
const copies = (source: string, count: number) => Array.from({ length: count }, () => row(source));

describe("monthly media baseline", () => {
  it("starts with eight posts and four reels", () => {
    expect(monthlyMediaPlan([])).toMatchObject({ photoScanTarget: 8, remainingReels: 4 });
  });
  it("tops up incomplete photo posts to eight, not five more", () => {
    expect(monthlyMediaPlan(copies("library_photo_scan", 1)).photoScanTarget).toBe(7);
    expect(monthlyMediaPlan(copies("library_photo_scan", 7)).photoScanTarget).toBe(1);
  });
  it("allows five extra photo posts only after the eight-post baseline", () => {
    expect(monthlyMediaPlan(copies("library_photo_scan", 8)).photoScanTarget).toBe(5);
  });
  it("counts photo and video reels together so a rerun cannot add another fallback", () => {
    const plan = monthlyMediaPlan([...copies("library_video_scan", 2), ...copies("library_photo_reel_scan", 2)]);
    expect(plan).toMatchObject({ reels: 4, remainingReels: 0 });
  });
  it("reserves only missing reel slots and never requests a negative number", () => {
    expect(monthlyMediaPlan(copies("library_photo_reel_scan", 3)).remainingReels).toBe(1);
    expect(monthlyMediaPlan(copies("library_photo_reel_scan", 6)).remainingReels).toBe(0);
  });
  it("keeps calendar extras outside baseline counts", () => {
    expect(monthlyMediaPlan([row("content_calendar"), row("library_carousel_scan", "carousel")])).toMatchObject({ posts: 0, reels: 0, carousels: 1, extraCalendarItems: 1 });
  });
  it("reports Alex's original short month without confusing calendar reels with baseline reels", () => {
    const rows = [
      ...copies("library_photo_scan", 1),
      ...copies("library_photo_reel_scan", 4),
      row("library_carousel_scan", "carousel"), row("library_carousel_scan", "carousel"),
      ...copies("content_calendar", 4),
      ...Array.from({ length: 4 }, () => row("content_calendar", "video")),
      ...Array.from({ length: 2 }, () => row("content_calendar", "email")),
    ];
    expect(monthlyMediaPlan(rows)).toMatchObject({ posts: 1, reels: 4, carousels: 2, extraCalendarItems: 10, photoScanTarget: 7, remainingReels: 0 });
  });
  it("ignores archived content and counts slots even without a media id", () => {
    expect(monthlyMediaPlan([{ ...row("library_photo_reel_scan"), archived: true }, row("library_photo_reel_scan")])).toMatchObject({ reels: 1, remainingReels: 3 });
  });
});
const none = { posts: 0, reels: 0, carousels: 0 };

describe("small libraries cut the month in proportion", () => {
  it("keeps the full 8/4/2 when there is enough media", () => {
    expect(scaledMonthlyTargets(none, { photos: 14, videos: 0 })).toEqual({ posts: 8, reels: 4, carousels: 2, reduced: false });
    expect(scaledMonthlyTargets(none, { photos: 40, videos: 9 })).toMatchObject({ posts: 8, reels: 4, carousels: 2, reduced: false });
  });
  it("turns half a month of photos into 4 posts, 2 reels and 1 carousel", () => {
    expect(scaledMonthlyTargets(none, { photos: 7, videos: 0 })).toEqual({ posts: 4, reels: 2, carousels: 1, reduced: true });
  });
  it("gives an eighth photo to posts rather than leaving it unused", () => {
    expect(scaledMonthlyTargets(none, { photos: 8, videos: 0 })).toMatchObject({ posts: 5, reels: 2, carousels: 1 });
  });
  it("never plans more pieces than there is media", () => {
    for (let photos = 0; photos < 14; photos++) {
      for (let videos = 0; videos < 6; videos++) {
        const t = scaledMonthlyTargets(none, { photos, videos });
        expect(t.posts + t.carousels).toBeLessThanOrEqual(photos);
        expect(t.posts + t.reels + t.carousels).toBeLessThanOrEqual(photos + videos);
        expect(t.posts).toBeGreaterThanOrEqual(t.carousels);
      }
    }
  });
  it("uses videos for reels first and shares the photos between posts and carousels", () => {
    expect(scaledMonthlyTargets(none, { photos: 5, videos: 4 })).toMatchObject({ posts: 4, reels: 4, carousels: 1 });
  });
  it("keeps the same targets once the pieces are made", () => {
    expect(scaledMonthlyTargets({ posts: 4, reels: 2, carousels: 1 }, { photos: 0, videos: 0 })).toMatchObject({ posts: 4, reels: 2, carousels: 1 });
  });
  it("never takes away what an earlier run already made", () => {
    expect(scaledMonthlyTargets({ posts: 1, reels: 4, carousels: 2 }, { photos: 0, videos: 0 })).toMatchObject({ posts: 1, reels: 4, carousels: 2 });
  });
  it("asks the photo scan only for the reduced share", () => {
    const targets = scaledMonthlyTargets(none, { photos: 7, videos: 0 });
    expect(photoPostsToScan({ posts: 0, photoScanTarget: 8 }, targets)).toBe(4);
    expect(photoPostsToScan({ posts: 4, photoScanTarget: 4 }, targets)).toBe(0);
    expect(photoPostsToScan({ posts: 8, photoScanTarget: 5 }, { posts: 8, reels: 4, carousels: 2, reduced: false })).toBe(5);
  });
  it("counts only media no piece has claimed", () => {
    const media = [{ id: "a", media_type: "photo" }, { id: "b", media_type: "photo" }, { id: "c", media_type: "video" }, { id: "d", media_type: "photo" }];
    expect(unusedMediaCounts(media, [{ media_id: "a" }, { carousel_slides: [{ mediaId: "d" }] }, null])).toEqual({ photos: 1, videos: 1 });
  });
});
