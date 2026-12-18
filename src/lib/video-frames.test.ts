import { describe, expect, it } from "vitest";
import { isBlankFrame, isUnreadableVideoReply } from "./video-frames";

function frame(pixel: [number, number, number, number], count = 64) {
  return Array.from({ length: count }, () => pixel).flat();
}

describe("isBlankFrame", () => {
  it("treats an undecoded (transparent) or solid black frame as blank", () => {
    expect(isBlankFrame(frame([0, 0, 0, 0]))).toBe(true);
    expect(isBlankFrame(frame([0, 0, 0, 255]))).toBe(true);
    expect(isBlankFrame(frame([6, 6, 6, 255]))).toBe(true);
    expect(isBlankFrame([])).toBe(true);
  });
  it("keeps a real picture, including a dark one with something in it", () => {
    expect(isBlankFrame(frame([120, 90, 60, 255]))).toBe(false);
    expect(isBlankFrame([...frame([2, 2, 2, 255], 60), ...frame([200, 200, 200, 255], 4)])).toBe(false);
  });
});

describe("isUnreadableVideoReply", () => {
  it("rejects the reply Mike saw saved as a Reel caption", () => {
    expect(
      isUnreadableVideoReply(
        "DESCRIPTION: ...",
        "All five frames are completely black, so there's no visible action.",
        "I can't see anything in these frames, they all came through black. Re-upload the clip or send frames where I can actually see what's happening and I'll write it in Mike's voice right away.",
      ),
    ).toBe(true);
    expect(isUnreadableVideoReply("UNREADABLE", "", "")).toBe(true);
  });
  it("keeps a normal caption, even one that says can't see", () => {
    expect(
      isUnreadableVideoReply(
        "DESCRIPTION: ...",
        "A guy in sunglasses rides a roller coaster.",
        "Business is basically this ride. I can't see myself doing anything else.",
      ),
    ).toBe(false);
  });
});
