import { describe, expect, it } from "vitest";
import { CAROUSEL_ASPECT, coverCrop } from "./carousel-frame";

describe("carousel slide frame", () => {
  it("is 4:5", () => {
    expect(CAROUSEL_ASPECT).toBeCloseTo(0.8);
  });
  it("crops a wide photo to the centered 4:5 part", () => {
    expect(coverCrop(2000, 1500, CAROUSEL_ASPECT)).toEqual({ sx: 400, sy: 0, sw: 1200, sh: 1500 });
  });
  it("crops a tall photo top and bottom", () => {
    expect(coverCrop(1000, 2000, CAROUSEL_ASPECT)).toEqual({ sx: 0, sy: 375, sw: 1000, sh: 1250 });
  });
  it("leaves a 4:5 photo whole", () => {
    expect(coverCrop(1200, 1500, CAROUSEL_ASPECT)).toEqual({ sx: 0, sy: 0, sw: 1200, sh: 1500 });
  });
});
