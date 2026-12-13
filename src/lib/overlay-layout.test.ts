import { describe, expect, it } from "vitest";
import { EDGE_MARGIN_PCT, anyOverlap, estimateBlockHeightPct, placeNewBlock, snapPosition, stackBlocks } from "./overlay-layout";

const PORTRAIT = 9 / 16;
const block = (text: string, xPct = 50, yPct = 50) => ({ text, xPct, yPct, fontScale: 1, widthPct: 80 });

describe("text blocks never overlap", () => {
  it("separates three long lines that start on the same spot", () => {
    const start = [
      block("Nobody commits before they've tried it", 50, 28),
      block("Your first offer is your best salesperson", 28, 50),
      block("It's only $10. Okay, I'm in.", 50, 50),
    ];
    expect(anyOverlap(start, PORTRAIT)).toBe(true);
    const out = stackBlocks(start, PORTRAIT);
    expect(anyOverlap(out, PORTRAIT)).toBe(false);
    expect(out.map((b) => b.text)).toEqual(start.map((b) => b.text));
  });

  it("keeps a stack of five inside the picture, shrinking text if needed", () => {
    const out = stackBlocks(
      Array.from({ length: 5 }, (_, i) => block(`A fairly long line of on screen text number ${i}`)),
      1,
    );
    expect(anyOverlap(out, 1)).toBe(false);
    for (const b of out) {
      const h = estimateBlockHeightPct(b, 1);
      expect(b.yPct - h / 2).toBeGreaterThanOrEqual(EDGE_MARGIN_PCT - 0.2);
      expect(b.yPct + h / 2).toBeLessThanOrEqual(100 - EDGE_MARGIN_PCT + 0.2);
    }
  });

  it("puts a new block where nothing else is", () => {
    const existing = [block("First line here", 50, 28), block("Second line here", 50, 72)];
    const added = placeNewBlock(existing, block("", 50, 28), PORTRAIT);
    expect(anyOverlap([...existing, added], PORTRAIT)).toBe(false);
  });
});

describe("snap guides", () => {
  it("snaps to the center line when close and reports the guide", () => {
    expect(snapPosition(51.2, 30, [])).toEqual({ xPct: 50, yPct: 30, guideX: 50, guideY: null });
  });
  it("lines up with another block", () => {
    expect(snapPosition(20, 71, [{ xPct: 80, yPct: 72 }]).yPct).toBe(72);
  });
  it("leaves a far away position alone", () => {
    expect(snapPosition(20, 20, [])).toEqual({ xPct: 20, yPct: 20, guideX: null, guideY: null });
  });
});
