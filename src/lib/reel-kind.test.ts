import { describe, expect, it } from "vitest";
import { isReelPost } from "./reel-kind";

const post = (metadata: Record<string, string | null>) => ({ content_type: "post", metadata });

describe("isReelPost", () => {
  it("keeps a video Reel a Reel after its video is swapped for a photo", () => {
    expect(isReelPost(post({ source: "library_video_scan", media_type: "video" }))).toBe(true);
    expect(isReelPost(post({ source: "library_video_scan", media_type: "photo" }))).toBe(true);
    expect(isReelPost(post({ source: "library_video_scan", media_type: null }))).toBe(true);
  });

  it("keeps a photo Reel a Reel whatever it holds", () => {
    expect(isReelPost(post({ source: "library_photo_reel_scan", media_type: "image" }))).toBe(true);
    expect(isReelPost(post({ source: "library_photo_reel_scan", media_type: "video" }))).toBe(true);
  });

  it("keeps a photo post a post after music turns its photo into a video", () => {
    expect(isReelPost(post({ source: "library_photo_scan", media_type: "image" }))).toBe(false);
    expect(isReelPost(post({ source: "library_photo_scan", media_type: "video" }))).toBe(false);
  });

  it("treats template Reels and other videos as Reels, and only posts", () => {
    expect(isReelPost(post({ source: "content_calendar", canva_link: "https://canva.com/x" }))).toBe(true);
    expect(isReelPost(post({ source: "chat_hub", media_type: "video" }))).toBe(true);
    expect(isReelPost(post({ source: "content_calendar" }))).toBe(false);
    expect(isReelPost({ content_type: "email", metadata: { media_type: "video" } })).toBe(false);
  });
});
