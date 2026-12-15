import { describe, expect, it } from "vitest";
import { LOCAL_DEVELOPMENT_VIDEO_TITLE, NATIONAL_NEWS_VIDEO_TITLE, monthlyVideoScripts, videoResearchResult, withMonthlyVideoScripts } from "./monthly-video-scripts";

describe("monthly video mix", () => {
  it("adds two educational, one local and one national script to an empty calendar", () => {
    const scripts = withMonthlyVideoScripts([], "San Diego", "January 2027");
    expect(scripts).toHaveLength(4);
    expect(scripts.filter((s) => s.title.startsWith("Educational Video"))).toHaveLength(2);
    expect(scripts.filter((s) => s.title === LOCAL_DEVELOPMENT_VIDEO_TITLE)).toHaveLength(1);
    expect(scripts.filter((s) => s.title === NATIONAL_NEWS_VIDEO_TITLE)).toHaveLength(1);
  });
  it("keeps manual calendar scripts on top of the four-script baseline", () => {
    const manual = { type: "video" as const, title: "Winter tips", goal: "", hook: "", script: "Check the gutters.", targetDate: "2027-01-12" };
    const scripts = withMonthlyVideoScripts([manual], "Detroit", "January 2027");
    expect(scripts).toHaveLength(5);
    expect(scripts[0]).toEqual(manual);
  });
  it("does not duplicate built-in scripts on repeat assembly", () => {
    const scripts = monthlyVideoScripts("Detroit", "January 2027");
    expect(withMonthlyVideoScripts(scripts, "Detroit", "January 2027")).toEqual(scripts);
  });
});

describe("video research review", () => {
  it("does not save content when live research is unavailable", () => {
    expect(() => videoResearchResult("RESEARCH_UNAVAILABLE", NATIONAL_NEWS_VIDEO_TITLE)).toThrow("manual review");
  });
  it("requires two distinct source links for national news", () => {
    expect(() => videoResearchResult("HOOK: news\nSOURCE REFERENCES:\nhttps://example.org/report", NATIONAL_NEWS_VIDEO_TITLE)).toThrow("two source");
    expect(() => videoResearchResult("HOOK: news\nSOURCE REFERENCES:\nhttps://example.org/report\nhttps://example.org/report", NATIONAL_NEWS_VIDEO_TITLE)).toThrow("two source");
  });
  it("keeps references separate from spoken script", () => {
    const result = videoResearchResult("HOOK: news\nBODY: explanation\nCLOSE: questions?\nSOURCE REFERENCES:\nhttps://example.org/report\nhttps://example.net/announcement", NATIONAL_NEWS_VIDEO_TITLE);
    expect(result.script).toBe("HOOK: news\nBODY: explanation\nCLOSE: questions?");
    expect(result.references).toContain("https://example.net/announcement");
  });
  it("requires a source link for a local development", () => {
    expect(() => videoResearchResult("HOOK: a proposed park", LOCAL_DEVELOPMENT_VIDEO_TITLE)).toThrow("source reference");
  });
  it("leaves ordinary educational and manual scripts without research notes intact", () => {
    expect(videoResearchResult("HOOK: clean gutters", "Winter tips")).toEqual({ script: "HOOK: clean gutters", references: "" });
  });
});