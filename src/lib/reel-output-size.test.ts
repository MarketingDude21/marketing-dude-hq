import { describe, expect, it } from "vitest";
import { REEL_MAX_LONG_SIDE, REEL_MAX_SHORT_SIDE, reelOutputSize } from "./reel-output-size";

describe("reelOutputSize", () => {
  it("shrinks a large phone photo to fit the video service's 1080p limit", () => {
    expect(reelOutputSize(1500, 2000)).toEqual({ width: 1080, height: 1440 });
    expect(reelOutputSize(3024, 4032)).toEqual({ width: 1080, height: 1440 });
    expect(reelOutputSize(4032, 3024)).toEqual({ width: 1440, height: 1080 });
  });

  it("shrinks a 4K video and a very tall frame", () => {
    expect(reelOutputSize(2160, 3840)).toEqual({ width: 1080, height: 1920 });
    expect(reelOutputSize(1080, 2400)).toEqual({ width: 864, height: 1920 });
  });

  it("leaves a frame that already fits alone", () => {
    expect(reelOutputSize(1080, 1920)).toEqual({ width: 1080, height: 1920 });
    expect(reelOutputSize(720, 1280)).toEqual({ width: 720, height: 1280 });
  });

  it("never exceeds the limit and always gives even sizes", () => {
    for (const [w, h] of [[1501, 2001], [4000, 1801], [1081, 1921], [999, 5000], [3, 3]] as const) {
      const out = reelOutputSize(w, h);
      expect(Math.max(out.width, out.height)).toBeLessThanOrEqual(REEL_MAX_LONG_SIDE);
      expect(Math.min(out.width, out.height)).toBeLessThanOrEqual(REEL_MAX_SHORT_SIDE);
      expect(out.width % 2).toBe(0);
      expect(out.height % 2).toBe(0);
    }
  });

  it("falls back to a standard vertical Reel when the size is unknown", () => {
    expect(reelOutputSize(0, 0)).toEqual({ width: 1080, height: 1920 });
  });
});
