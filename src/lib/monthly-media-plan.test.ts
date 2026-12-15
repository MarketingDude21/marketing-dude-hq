import { describe, expect, it } from "vitest";
import { monthlyMediaPlan } from "./monthly-media-plan";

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