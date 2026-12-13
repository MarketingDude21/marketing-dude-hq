import { describe, expect, it } from "vitest";
import { mediaToRelease } from "./media-release";

describe("mediaToRelease", () => {
  it("frees every photo and Drive file used by deleted content", () => {
    const out = mediaToRelease(
      [
        { mediaIds: ["a", "b"], driveFileIds: ["d1"] },
        { mediaIds: ["b", "c"], driveFileIds: [] },
      ],
      [],
    );
    expect(out.mediaIds.sort()).toEqual(["a", "b", "c"]);
    expect(out.driveFileIds).toEqual(["d1"]);
  });

  it("keeps media that content which remains still uses", () => {
    const out = mediaToRelease(
      [{ mediaIds: ["a", "b"], driveFileIds: ["d1", "d2"] }],
      [{ mediaIds: ["b"], driveFileIds: ["d2"] }],
    );
    expect(out).toEqual({ mediaIds: ["a"], driveFileIds: ["d1"] });
  });
});
