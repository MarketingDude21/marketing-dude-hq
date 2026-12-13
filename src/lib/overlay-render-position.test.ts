import { describe, expect, it } from "vitest";
import { renderWidthPct, toRenderPosition } from "./overlay-render-position";

describe("text lands where it was dragged", () => {
  it("keeps the middle in the middle", () => {
    expect(toRenderPosition(50, 50)).toEqual({ position: "center", offset: { x: 0, y: 0 } });
  });
  it("moves text placed low in the picture down, not up", () => {
    // 70% from the top is 20% below the middle; the renderer counts up as positive.
    expect(toRenderPosition(50, 70).offset).toEqual({ x: 0, y: -0.2 });
    expect(toRenderPosition(50, 28).offset).toEqual({ x: 0, y: 0.22 });
  });
  it("moves text placed to the right to the right", () => {
    expect(toRenderPosition(72, 50).offset).toEqual({ x: 0.22, y: 0 });
  });
  it("narrows a block near an edge so it stays inside the picture", () => {
    expect(renderWidthPct(50, 80)).toBe(80);
    expect(renderWidthPct(20, 80)).toBe(34);
  });
});
