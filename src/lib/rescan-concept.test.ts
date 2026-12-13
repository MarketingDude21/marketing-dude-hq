import { describe, expect, it } from "vitest";
import { rescanAvoidNote, rescanPostUpdate } from "./rescan-concept";

const metadata = {
  media_id: "m1",
  media_type: "video",
  media_url: "https://example.com/clip.mov",
  month: "January 2027",
  source: "library_video_scan",
  text_overlay_suggestions: ["old line"],
};

describe("rescan keeps the media and changes the concept", () => {
  it("never changes which photo or video is attached", () => {
    const update = rescanPostUpdate(metadata, { title: "New", content: "New caption", overlays: ["new line"] });
    expect(update.metadata.media_id).toBe("m1");
    expect(update.metadata.media_url).toBe("https://example.com/clip.mov");
    expect(update.metadata.media_type).toBe("video");
    expect(update.metadata.month).toBe("January 2027");
  });
  it("replaces the caption and the suggested on-screen text", () => {
    const update = rescanPostUpdate(metadata, { title: "New", content: "New caption", overlays: ["new line", " "] });
    expect(update.content).toBe("New caption");
    expect(update.metadata.text_overlay_suggestions).toEqual(["new line"]);
  });
  it("keeps the old on-screen text when the rescan returns none", () => {
    expect(rescanPostUpdate(metadata, { title: "New", content: "c" }).metadata.text_overlay_suggestions).toEqual(["old line"]);
  });
  it("tells the writer which concept was rejected", () => {
    const note = rescanAvoidNote({ caption: "Business is a roller coaster.", overlays: ["Slow leads, big drop"] }, "video");
    expect(note).toContain("Business is a roller coaster.");
    expect(note).toContain("Slow leads, big drop");
    expect(note).toContain("same video");
  });
  it("adds nothing on a first scan", () => {
    expect(rescanAvoidNote(null, "photo")).toBe("");
    expect(rescanAvoidNote({ caption: " ", overlays: [] }, "photo")).toBe("");
  });
});
