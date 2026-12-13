import { describe, expect, it } from "vitest";
import {
  BANNER_FORMATS,
  BANNER_FORMAT_KEYS,
  EDGE_MARGIN_RATIO,
  contentBoxFor,
  findEdgeViolations,
  retoneLogoPixel,
  type BannerElement,
  type BannerFormat,
  type BannerReport,
} from "./brand-banner-render";

function reportWith(format: BannerFormat, elements: BannerElement[]): BannerReport {
  const spec = BANNER_FORMATS[format];
  return {
    format,
    layout: "headshot-left",
    mode: "light",
    canvas: { width: spec.width, height: spec.height },
    contentBox: contentBoxFor(format),
    elements,
    backgroundLuminance: 0.9,
    logoRequested: true,
    logoDrawn: true,
    logoRetone: "none",
    headshotDrawn: true,
  };
}

describe("banner sizes", () => {
  it("offers YouTube, Facebook and LinkedIn at each platform's own dimensions", () => {
    expect([...BANNER_FORMAT_KEYS]).toEqual(["youtube", "facebook", "linkedin"]);
    expect([BANNER_FORMATS.youtube.width, BANNER_FORMATS.youtube.height]).toEqual([2560, 1440]);
    // Facebook 851x315 and LinkedIn 1584x396, both drawn at exactly 2x.
    expect([BANNER_FORMATS.facebook.width, BANNER_FORMATS.facebook.height]).toEqual([851 * 2, 315 * 2]);
    expect([BANNER_FORMATS.linkedin.width, BANNER_FORMATS.linkedin.height]).toEqual([1584 * 2, 396 * 2]);
  });
});

describe("edge rule: nothing within the margin of a banner's edge", () => {
  it.each(BANNER_FORMAT_KEYS)("%s keeps a real margin on all four sides of its safe area", (format) => {
    const { safe, width, height } = BANNER_FORMATS[format];
    const box = contentBoxFor(format);
    const margin = Math.round(safe.h * EDGE_MARGIN_RATIO);
    expect(margin).toBeGreaterThanOrEqual(20);
    expect(box.x - safe.x).toBe(margin);
    expect(box.y - safe.y).toBe(margin);
    expect(safe.x + safe.w - (box.x + box.w)).toBe(margin);
    expect(safe.y + safe.h - (box.y + box.h)).toBe(margin);
    // The safe area itself never leaves the canvas.
    expect(safe.x).toBeGreaterThanOrEqual(0);
    expect(safe.y).toBeGreaterThanOrEqual(0);
    expect(safe.x + safe.w).toBeLessThanOrEqual(width);
    expect(safe.y + safe.h).toBeLessThanOrEqual(height);
  });

  it.each(BANNER_FORMAT_KEYS)("%s flags text, photo or logo that crosses into the margin", (format) => {
    const box = contentBoxFor(format);
    const inside: BannerElement = { kind: "name", x: box.x + 10, y: box.y + 10, w: 200, h: 60 };
    expect(findEdgeViolations(reportWith(format, [inside]))).toEqual([]);

    const offLeft: BannerElement = { kind: "logo", x: box.x - 5, y: box.y + 10, w: 200, h: 60 };
    const offBottom: BannerElement = { kind: "website", x: box.x + 10, y: box.y + box.h - 20, w: 200, h: 60 };
    const offRight: BannerElement = { kind: "headshot", x: box.x + box.w - 100, y: box.y + 10, w: 200, h: 60 };
    const offTop: BannerElement = { kind: "tagline", x: box.x + 10, y: box.y - 8, w: 200, h: 60 };
    expect(findEdgeViolations(reportWith(format, [inside, offLeft, offBottom, offRight, offTop]))).toEqual([
      offLeft,
      offBottom,
      offRight,
      offTop,
    ]);
  });

  it("keeps YouTube's Subscribe callout out of the all-devices area and off the canvas edge", () => {
    const { safe, width } = BANNER_FORMATS.youtube;
    const margin = Math.round(safe.h * EDGE_MARGIN_RATIO);
    const ok: BannerElement = { kind: "subscribe", x: safe.x + safe.w + margin + 10, y: safe.y + 100, w: 240, h: 120 };
    const overlapsSafeArea: BannerElement = { ...ok, x: safe.x + safe.w - 50 };
    const touchesCanvasEdge: BannerElement = { ...ok, x: width - 240 };
    expect(findEdgeViolations(reportWith("youtube", [ok]))).toEqual([]);
    expect(findEdgeViolations(reportWith("youtube", [overlapsSafeArea, touchesCanvasEdge]))).toEqual([
      overlapsSafeArea,
      touchesCanvasEdge,
    ]);
  });
});

const lightness = ([r, g, b]: [number, number, number]) => (Math.max(r, g, b) + Math.min(r, g, b)) / 510;

describe("logo on a dark banner: a lighter logo, never a white box", () => {
  it("turns black ink white", () => {
    expect(retoneLogoPixel(0, 0, 0, "light")).toEqual([255, 255, 255]);
  });

  it("keeps a brand color's hue while making it light", () => {
    const [r, g, b] = retoneLogoPixel(190, 60, 90, "light");
    expect(lightness([r, g, b])).toBeGreaterThanOrEqual(0.7);
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
    expect(b).toBeGreaterThan(g);
  });

  it("makes every tone light enough to read on a dark photo", () => {
    for (const v of [0, 40, 90, 140, 200, 255]) {
      expect(lightness(retoneLogoPixel(v, v, v, "light"))).toBeGreaterThanOrEqual(0.7);
      expect(lightness(retoneLogoPixel(v, 20, 120, "light"))).toBeGreaterThanOrEqual(0.69);
    }
  });

  it("does the reverse for a white logo on a light banner", () => {
    expect(retoneLogoPixel(255, 255, 255, "dark")).toEqual([0, 0, 0]);
    expect(lightness(retoneLogoPixel(240, 200, 210, "dark"))).toBeLessThanOrEqual(0.3);
  });
});

describe("YouTube's own requirements", () => {
  it("is 2560×1440 (16:9) with the all-devices area 1546×423 centered, capped at 6 MB", () => {
    const { width, height, safe, maxBytes } = BANNER_FORMATS.youtube;
    expect([width, height]).toEqual([2560, 1440]);
    expect(width / height).toBeCloseTo(16 / 9, 5);
    expect([safe.w, safe.h]).toEqual([1546, 423]);
    expect(safe.x).toBe((width - safe.w) / 2);
    expect(Math.abs(safe.y - (height - safe.h) / 2)).toBeLessThanOrEqual(1);
    expect(maxBytes).toBe(6 * 1024 * 1024);
  });
});
