import { expect, it } from "vitest";
import { DEFAULT_PHOTO_DURATION_SEC, photoDurationSeconds } from "./reel-photo-timing";

it("starts every photo at five seconds", () => {
  expect(DEFAULT_PHOTO_DURATION_SEC).toBe(5);
});
it("keeps photos readable for at least five seconds", () => {
  expect(photoDurationSeconds(3)).toBe(5);
  expect(photoDurationSeconds(0)).toBe(5);
});
it("allows extending a photo's display time", () => {
  expect(photoDurationSeconds(7)).toBe(7);
  expect(photoDurationSeconds(10.5)).toBe(10.5);
});