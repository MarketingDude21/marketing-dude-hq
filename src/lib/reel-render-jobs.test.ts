import { describe, expect, it } from "vitest";
import {
  applyRenderedMedia,
  editorSource,
  hasTextAlready,
  needsOriginal,
  nextRenderJobStep,
  nextTextSource,
  parseRenderTarget,
} from "./reel-render-jobs";

const POST = "11111111-1111-4111-8111-111111111111";
const media = { id: "m-new", url: "https://x/new.mp4" };

describe("where a finished video goes", () => {
  it("replaces a post's photo with the video", () => {
    const next = applyRenderedMedia(
      { title: "keep", media_id: "old", drive_file_id: "d1" },
      { kind: "post", postId: POST },
      media,
      "e1",
    );
    expect(next).toMatchObject({ title: "keep", media_id: "m-new", media_type: "video", drive_file_id: null });
  });

  it("swaps one Reel slot in place and keeps its instructions and neighbours", () => {
    const next = applyRenderedMedia(
      {
        reel_photos: [
          { id: "a", url: "a.jpg" },
          { id: "b", url: "b.jpg", publishingInstructions: "Post Friday" },
        ],
      },
      { kind: "reel", postId: POST, photoId: "b" },
      media,
      "e1",
    );
    expect(next?.["reel_photos"]).toEqual([
      { id: "a", url: "a.jpg" },
      {
        id: "e1",
        source: "library",
        url: media.url,
        mediaType: "video",
        publishingInstructions: "Post Friday",
        mediaId: "m-new",
        textSource: { url: "b.jpg", mediaType: "photo", mediaId: null, renderedUrl: media.url },
      },
    ]);
  });

  it("leaves the post alone when the slot was removed meanwhile", () => {
    expect(
      applyRenderedMedia({ email_photos: [] }, { kind: "email", postId: POST, photoId: "gone" }, media, "e1"),
    ).toBeNull();
  });

  it("rejects a target it does not know", () => {
    expect(parseRenderTarget({ kind: "post", postId: "nope" })).toBeNull();
    expect(parseRenderTarget({ kind: "post", postId: POST })).toEqual({ kind: "post", postId: POST });
  });
});

describe("adding text again never doubles the text", () => {
  const target = { kind: "post", postId: POST } as const;
  const original = { media_id: "orig", media_url: "https://x/orig.jpg", media_type: "photo" };

  it("reopens the clean original, not the finished video with text in it", () => {
    const first = applyRenderedMedia(original, target, media, "e1")!;
    const shown = { url: first["media_url"] as string, mediaType: "video" as const };
    expect(editorSource(shown, first["text_source"])).toEqual({ url: "https://x/orig.jpg", mediaType: "photo" });
  });

  it("still remembers the original after a second and third edit", () => {
    const first = applyRenderedMedia(original, target, media, "e1")!;
    const second = applyRenderedMedia(first, target, { id: "m2", url: "https://x/second.mp4" }, "e2")!;
    expect(editorSource({ url: "https://x/second.mp4", mediaType: "video" }, second["text_source"])).toEqual({
      url: "https://x/orig.jpg",
      mediaType: "photo",
    });
  });

  it("opens a newly chosen photo as it is", () => {
    const first = applyRenderedMedia(original, target, media, "e1")!;
    const changed = { url: "https://x/other.jpg", mediaType: "photo" as const };
    expect(editorSource(changed, first["text_source"])).toEqual(changed);
    const again = applyRenderedMedia({ ...first, media_url: changed.url, media_type: "photo" }, target, media, "e3")!;
    expect(again["text_source"]).toMatchObject({ url: "https://x/other.jpg" });
  });
});

describe("checking on a video that is finishing", () => {
  const t0 = 1_000_000_000_000;
  it("keeps checking while it renders, with nobody watching", () => {
    expect(nextRenderJobStep("rendering", t0, t0, t0 + 10 * 60_000)).toBe("check");
  });
  it("does not save the same video twice at once", () => {
    expect(nextRenderJobStep("saving", t0, t0 + 30_000, t0 + 40_000)).toBe("wait");
    expect(nextRenderJobStep("saving", t0, t0 + 30_000, t0 + 30_000 + 4 * 60_000)).toBe("check");
  });
  it("stops after an hour and never touches a finished one", () => {
    expect(nextRenderJobStep("rendering", t0, t0, t0 + 61 * 60_000)).toBe("give-up");
    expect(nextRenderJobStep("done", t0, t0, t0 + 61 * 60_000)).toBe("finished");
  });
});

describe("a picture that already has text and no known original", () => {
  const finished = "https://x/media/a/123-text-overlay.mp4";
  const clean = "https://x/media/a/IMG_1.jpg";

  it("recognises files the text editor made", () => {
    expect(hasTextAlready(finished)).toBe(true);
    expect(hasTextAlready("https://x/media/a/9-text-overlay.jpg?v=2")).toBe(true);
    expect(hasTextAlready(clean)).toBe(false);
  });

  it("does not open the editor on it", () => {
    expect(needsOriginal({ url: finished }, null)).toBe(true);
    // A record made for a different finished file does not count.
    expect(
      needsOriginal({ url: finished }, { url: clean, mediaType: "photo", mediaId: null, renderedUrl: "https://x/other" }),
    ).toBe(true);
  });

  it("opens the editor when the original is on record, or when there is no text yet", () => {
    expect(
      needsOriginal({ url: finished }, { url: clean, mediaType: "photo", mediaId: null, renderedUrl: finished }),
    ).toBe(false);
    expect(needsOriginal({ url: clean }, null)).toBe(false);
  });

  it("never remembers a file with text as the original", () => {
    expect(nextTextSource(null, { url: finished, mediaType: "video", mediaId: null }, "https://x/new")).toBeNull();
  });

  it("keeps the same original through a second and third edit", () => {
    let meta: Record<string, unknown> = { media_url: clean, media_type: "photo", media_id: "m0" };
    for (const n of [1, 2, 3]) {
      const url = `https://x/media/a/${n}-text-overlay.mp4`;
      meta = applyRenderedMedia(meta, { kind: "post", postId: "00000000-0000-4000-8000-000000000000" }, { id: `m${n}`, url }, "e")!;
      expect(editorSource({ url, mediaType: "video" }, meta["text_source"])).toEqual({ url: clean, mediaType: "photo" });
      expect(needsOriginal({ url }, meta["text_source"])).toBe(false);
    }
  });
});
