import { describe, expect, it } from "vitest";
import { CONTENT_CREATOR_TABS, shownInContentCreator, shownInMonthlyList } from "./creator-tabs";

describe("Content Creator tabs", () => {
  it("no longer offers the video script tab", () => {
    expect(CONTENT_CREATOR_TABS).not.toContain("video_script");
    expect([...CONTENT_CREATOR_TABS]).toEqual(["photo_scan", "reels", "carousel", "email", "post"]);
  });
  it("leaves saved video scripts to Video Dude", () => {
    expect(shownInContentCreator({ content_type: "video" })).toBe(false);
    expect(shownInContentCreator({ content_type: "post" })).toBe(true);
    expect(shownInContentCreator({ content_type: "email" })).toBe(true);
  });
  it("lists every monthly group except video scripts", () => {
    expect(["post", "canva", "email", "video", "carousel"].filter(shownInMonthlyList)).toEqual(["post", "canva", "email", "carousel"]);
  });
});
