import { describe, expect, it } from "vitest";
import { MUSIC_MOODS, musicTrackClips, musicTrackPath, pickMusicMood } from "./music-samples";

describe("music moods", () => {
  it("gives every mood its own ready-made track", () => {
    expect(MUSIC_MOODS).toHaveLength(12);
    expect(new Set(MUSIC_MOODS.map((m) => m.trackPath)).size).toBe(12);
    expect(musicTrackPath("  fun & playful ")).toBe("music-library/fun-playful.mp3");
  });

  it("has no ready-made track for a typed style", () => {
    expect(musicTrackPath("soft jazz piano")).toBeNull();
    expect(musicTrackPath("")).toBeNull();
  });

  it("plays the track once on a short video and repeats it on a long one", () => {
    expect(musicTrackClips(22.5)).toEqual([{ start: 0, length: 22.5 }]);
    expect(musicTrackClips(150)).toEqual([
      { start: 0, length: 60 },
      { start: 60, length: 60 },
      { start: 120, length: 30 },
    ]);
  });

  it("picks a mood that exists, from the on-screen lines", () => {
    const labels = MUSIC_MOODS.map((m) => m.label);
    expect(pickMusicMood(["Merry Christmas from our family"])).toBe("Holiday & festive");
    expect(labels).toContain(pickMusicMood(["Just sold in Maple Grove"]));
    expect(labels).toContain(pickMusicMood(["Something with no hints at all"]));
  });
});
