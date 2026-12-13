// Turns the editor's text position (the block's center, in percent from the
// top left) into the renderer's terms, so text lands where it was dragged.
// The renderer measures from the middle of the picture, with right and UP as
// the positive directions. Found 2026-12-13: the old math used named corners
// and treated down as positive, so text placed at 70% from the top was drawn
// on the bottom edge and cut off.

const EDGE_MARGIN_PCT = 3;

export function toRenderPosition(xPct: number, yPct: number): { position: "center"; offset: { x: number; y: number } } {
  const x = Math.min(100, Math.max(0, xPct));
  const y = Math.min(100, Math.max(0, yPct));
  return {
    position: "center",
    offset: { x: Math.round(x - 50) / 100, y: Math.round(50 - y) / 100 },
  };
}

/** The widest a block centered at xPct can be without crossing the left or right edge. */
export function renderWidthPct(xPct: number, widthPct: number | undefined): number {
  const x = Math.min(95, Math.max(5, xPct));
  const room = Math.max(4, (Math.min(x, 100 - x) - EDGE_MARGIN_PCT) * 2);
  return Math.min(widthPct ?? 90, room);
}
