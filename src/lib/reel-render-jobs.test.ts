import { describe, expect, it } from "vitest";
import { applyRenderedMedia, nextRenderJobStep, parseRenderTarget } from "./reel-render-jobs";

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
