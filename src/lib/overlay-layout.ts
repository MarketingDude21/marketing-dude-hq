// Where on-screen text blocks sit in the editor. Rule (Mike, 2026-12-13):
// text blocks must never be born on top of each other; they stack with a gap
// and stay inside the picture.

export type OverlayBlock = { text: string; xPct: number; yPct: number; fontScale: number; widthPct?: number };

const FONT_RATIO_PCT = 6.5; // font size as a share of the picture's width, same as the finished render
const LINE_HEIGHT = 1.25;
const AVG_CHAR_WIDTH_EM = 0.66; // Montserrat ExtraBold is a wide face
const BLOCK_PADDING_PCT = 2.5;
export const STACK_GAP_PCT = 2.5;
export const EDGE_MARGIN_PCT = 6;
export const SNAP_THRESHOLD_PCT = 2;

function clampScale(scale: number): number {
  return Math.min(3, Math.max(0.4, scale || 1));
}

/** Estimated height of a block, in percent of the picture's height. `aspect` is width / height. */
export function estimateBlockHeightPct(block: OverlayBlock, aspect: number): number {
  const fontPct = FONT_RATIO_PCT * clampScale(block.fontScale);
  const usableWidthPct = Math.max(12, (block.widthPct ?? 80) - 6);
  const charsPerLine = Math.max(4, Math.floor(usableWidthPct / (fontPct * AVG_CHAR_WIDTH_EM)));
  const lines = (block.text || "Drag me")
    .split("\n")
    .reduce((sum, part) => sum + Math.max(1, Math.ceil((part.length * 1.08) / charsPerLine)), 0);
  return lines * LINE_HEIGHT * fontPct * (aspect || 1) + BLOCK_PADDING_PCT;
}

type Rect = { left: number; right: number; top: number; bottom: number };

function rectOf(block: OverlayBlock, aspect: number): Rect {
  const w = block.widthPct ?? 80;
  const h = estimateBlockHeightPct(block, aspect);
  return { left: block.xPct - w / 2, right: block.xPct + w / 2, top: block.yPct - h / 2, bottom: block.yPct + h / 2 };
}

export function blocksOverlap(a: OverlayBlock, b: OverlayBlock, aspect: number): boolean {
  const ra = rectOf(a, aspect);
  const rb = rectOf(b, aspect);
  return ra.left < rb.right && rb.left < ra.right && ra.top < rb.bottom && rb.top < ra.bottom;
}

export function anyOverlap(blocks: OverlayBlock[], aspect: number): boolean {
  for (let i = 0; i < blocks.length; i++) {
    for (let j = i + 1; j < blocks.length; j++) {
      if (blocksOverlap(blocks[i]!, blocks[j]!, aspect)) return true;
    }
  }
  return false;
}

/**
 * Stacks blocks top to bottom, centered, with a gap between them. Shrinks the
 * text evenly when the stack would not fit inside the picture.
 */
export function stackBlocks<T extends OverlayBlock>(blocks: T[], aspect: number, anchorYPct = 60): T[] {
  if (!blocks.length) return blocks;
  const available = 100 - EDGE_MARGIN_PCT * 2;
  let sized = blocks.map((b) => ({ ...b, xPct: 50, widthPct: Math.min(86, b.widthPct ?? 80) }));
  const total = (list: T[]) =>
    list.reduce((sum, b) => sum + estimateBlockHeightPct(b, aspect), 0) + STACK_GAP_PCT * (list.length - 1);
  for (let i = 0; i < 12 && total(sized) > available; i++) {
    sized = sized.map((b) => ({ ...b, fontScale: Math.max(0.4, Math.round(clampScale(b.fontScale) * 0.9 * 100) / 100) }));
  }
  const height = total(sized);
  let top = Math.min(100 - EDGE_MARGIN_PCT - height, Math.max(EDGE_MARGIN_PCT, anchorYPct - height / 2));
  top = Math.max(EDGE_MARGIN_PCT, top);
  return sized.map((b) => {
    const h = estimateBlockHeightPct(b, aspect);
    const placed = { ...b, yPct: Math.round((top + h / 2) * 10) / 10 };
    top += h + STACK_GAP_PCT;
    return placed;
  });
}

/** A spot for one new block that touches none of the blocks already there. */
export function placeNewBlock<T extends OverlayBlock>(existing: OverlayBlock[], block: T, aspect: number): T {
  const h = estimateBlockHeightPct(block, aspect);
  const lo = EDGE_MARGIN_PCT + h / 2;
  const hi = 100 - EDGE_MARGIN_PCT - h / 2;
  const candidates = [block.yPct, 28, 72, 50, 14, 86];
  for (let y = 10; y <= 90; y += 4) candidates.push(y);
  let best = { y: block.yPct, hits: Number.POSITIVE_INFINITY };
  for (const raw of candidates) {
    const y = Math.min(Math.max(raw, lo), Math.max(lo, hi));
    const trial = { ...block, xPct: 50, yPct: y };
    const hits = existing.filter((e) => blocksOverlap(e, trial, aspect)).length;
    if (hits === 0) return trial;
    if (hits < best.hits) best = { y, hits };
  }
  return { ...block, xPct: 50, yPct: best.y };
}

/** Snaps a dragged block to the picture's center lines and to other blocks' centers. */
export function snapPosition(
  xPct: number,
  yPct: number,
  others: { xPct: number; yPct: number }[],
): { xPct: number; yPct: number; guideX: number | null; guideY: number | null } {
  const near = (value: number, targets: number[]) =>
    targets.find((t) => Math.abs(t - value) <= SNAP_THRESHOLD_PCT) ?? null;
  const guideX = near(xPct, [50, ...others.map((o) => o.xPct)]);
  const guideY = near(yPct, [50, ...others.map((o) => o.yPct)]);
  return { xPct: guideX ?? xPct, yPct: guideY ?? yPct, guideX, guideY };
}
