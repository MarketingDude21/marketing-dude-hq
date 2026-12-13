import { describe, expect, it } from "vitest";
import {
  OVERLAY_STYLES,
  OVERLAY_STYLE_SPECS,
  overlayEdgeOffsets,
  overlayRenderCss,
  overlayTextShadow,
  parseOverlayStyle,
} from "./overlay-styles";

describe("on-screen text styles", () => {
  it("offers black text with no background", () => {
    expect(OVERLAY_STYLES).toContain("black");
    expect(OVERLAY_STYLE_SPECS.black.background).toBeNull();
    expect(overlayRenderCss("black", 60, "main")).toContain("color: #0b0c0f");
    expect(overlayRenderCss("black", 60, "main")).not.toContain("background");
  });

  it("draws the outline as black copies all the way round white text", () => {
    const offsets = overlayEdgeOffsets("outline", 100);
    expect(offsets).toHaveLength(12);
    for (const o of offsets) expect(Math.hypot(o.dx, o.dy)).toBeCloseTo(7, 1);
    expect(offsets.some((o) => o.dx > 0) && offsets.some((o) => o.dx < 0)).toBe(true);
    expect(offsets.some((o) => o.dy > 0) && offsets.some((o) => o.dy < 0)).toBe(true);
    expect(overlayRenderCss("outline", 100, "edge")).toContain("color: #000000");
    expect(overlayRenderCss("outline", 100, "main")).toContain("color: #ffffff");
  });

  it("never asks the video renderer for a stroke or shadow it ignores", () => {
    for (const style of OVERLAY_STYLES) {
      const css = overlayRenderCss(style, 60, "main") + overlayRenderCss(style, 60, "edge");
      expect(css).not.toMatch(/text-stroke|text-shadow/);
    }
  });

  it("gives the preview the same copies the video gets", () => {
    const shadow = overlayTextShadow("outline", 100) ?? "";
    expect(shadow.split(", ")).toHaveLength(overlayEdgeOffsets("outline", 100).length);
    expect(shadow).toContain("7px 0px 0 rgba(0,0,0,1)");
    expect(overlayTextShadow("box", 100)).toBeUndefined();
  });

  it("falls back for an unknown style", () => {
    expect(parseOverlayStyle("neon", "white")).toBe("white");
    expect(parseOverlayStyle("black", "white")).toBe("black");
  });
});
