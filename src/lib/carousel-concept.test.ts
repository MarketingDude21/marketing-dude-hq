import { describe, expect, it } from "vitest";
import { carouselReplacementInput, parseCarouselSelections, replaceCarouselMetadata } from "./carousel-concept";

const slide = { text: "A new concept", imageUrl: "https://example.com/slide.jpg", style: "outline" as const };

describe("carousel concept replacement", () => {
  it("keeps calendar placement and source data when replacing slides", () => {
    const metadata = { month: "2026-12", source: "library_carousel_scan", media_id: "original", carousel_slides: [{ text: "Old" }] };
    expect(replaceCarouselMetadata(metadata, [slide])).toEqual({ ...metadata, carousel_slides: [slide] });
    expect(metadata.carousel_slides).toEqual([{ text: "Old" }]);
  });

  it("rejects a replacement if the saved slide count changed", () => {
    expect(() => replaceCarouselMetadata({ carousel_slides: [{}, {}] }, [slide])).toThrow("slides changed");
  });

  it("retains each supported text style and permits older slides without one", () => {
    for (const style of ["white", "black", "box", "yellow", "outline", undefined]) {
      const parsed = carouselReplacementInput.parse({
        agentId: "00000000-0000-4000-8000-000000000001",
        postId: "00000000-0000-4000-8000-000000000002",
        caption: "New caption",
        slides: [{ text: slide.text, imageUrl: slide.imageUrl, ...(style ? { style } : {}) }],
      });
      expect(parsed.slides[0]?.style).toBe(style);
    }
  });
});
describe("carouselPickCount", () => {
  it("changes the main photo for every rebuilt slide while preserving calendar placement", () => {
    const slides = [0, 1, 2].map(() => ({ ...slide, mediaId: "00000000-0000-4000-8000-000000000003" }));
    const result = replaceCarouselMetadata({ source: "library_carousel_scan", month: "2026-12", carousel_slides: [{}, {}, {}], media_id: "old" }, slides);
    expect(result["media_id"]).toBe(slides[0]?.mediaId);
    expect(result["carousel_format"]).toBe("repeated-photo");
    expect(result["carousel_slides"]).toEqual(slides);
    expect(result["source"]).toBe("library_carousel_scan");
    expect(result["month"]).toBe("2026-12");
  });
  it("always asks for both of the month's 2 carousels when photos are available", async () => {
    const { carouselPickCount } = await import("./carousel-concept");
    expect(carouselPickCount(2, 10)).toBe(2);
    expect(carouselPickCount(1, 10)).toBe(1);
  });
  it("asks for only as many as there are unused photos", async () => {
    const { carouselPickCount } = await import("./carousel-concept");
    expect(carouselPickCount(2, 1)).toBe(1);
    expect(carouselPickCount(2, 0)).toBe(0);
  });
});

describe("parseCarouselSelections", () => {
  const one = '{"photoNumber":6,"caption":"An ad dashboard.","slides":["a","b","c","d","e"]}';
  const two = '{"photoNumber":1,"caption":"Family photo.","slides":["a","b","c","d"]}';

  it("reads a complete answer", () => {
    expect(parseCarouselSelections(`{"selections":[${one},${two}]}`).map((s) => s.photoNumber)).toEqual([6, 1]);
  });

  it("keeps both carousels when the answer stops before its closing brackets", () => {
    const picks = parseCarouselSelections(`{"selections":[${one},${two}`);
    expect(picks.map((s) => s.photoNumber)).toEqual([6, 1]);
    expect(picks[1]?.slides).toHaveLength(4);
  });

  it("keeps the finished carousel when the second one is cut off mid-sentence", () => {
    const picks = parseCarouselSelections(`{"selections":[${one},{"photoNumber":1,"caption":"Family ph`);
    expect(picks.map((s) => s.photoNumber)).toEqual([6]);
  });

  it("reads an answer wrapped in a code fence and drops one with too few slides", () => {
    const short = '{"photoNumber":2,"caption":"x","slides":["a","b"]}';
    expect(parseCarouselSelections("```json\n" + `{"selections":[${one},${short}]}` + "\n```").map((s) => s.photoNumber)).toEqual([6]);
  });

  it("returns nothing for text that is not an answer", () => {
    expect(parseCarouselSelections("Sorry, I can't do that.")).toEqual([]);
  });
});
