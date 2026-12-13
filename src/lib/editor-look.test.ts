import { describe, expect, it } from "vitest";
import { parseEditorLook, pickTextStyle } from "./editor-look";

describe("saved editor look", () => {
  const look = { style: "box", musicPrompt: "Fun & playful", musicVolume: 0.5, videoAudioVolume: 1 };
  it("reads back a saved look", () => {
    expect(parseEditorLook(look)).toEqual(look);
  });
  it("ignores a missing or broken look", () => {
    expect(parseEditorLook(undefined)).toBeNull();
    expect(parseEditorLook({ ...look, style: "neon" })).toBeNull();
    expect(parseEditorLook({ ...look, musicVolume: 4 })).toBeNull();
  });
});

describe("readable text style", () => {
  it("uses plain white only on a dark, calm picture", () => {
    expect(pickTextStyle(0.2, 0.05)).toBe("white");
  });
  it("uses a box on a bright or busy picture", () => {
    expect(pickTextStyle(0.85, 0.05)).toBe("box");
    expect(pickTextStyle(0.3, 0.35)).toBe("box");
  });
});
