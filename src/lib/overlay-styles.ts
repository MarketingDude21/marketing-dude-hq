// The one table of on-screen text styles. The editor preview, the saved photo
// and the finished video all draw from it, so they cannot drift apart.
//
// The video renderer ignores text shadows and strokes, so an edge (outline or
// halo) is drawn as flat copies of the text shifted around it. The preview and
// the saved photo draw the same copies.

export const OVERLAY_STYLES = ["white", "black", "box", "yellow", "outline"] as const;
export type OverlayStyleId = (typeof OVERLAY_STYLES)[number];

type Edge = { color: string; opacity: number; radiusEm: number; steps: number };
type StyleSpec = { label: string; color: string; background: string | null; edge: Edge | null };

/** Box padding and corner radius, as a share of the text size. */
export const OVERLAY_BOX = { padXEm: 0.6, padYEm: 0.3, radiusEm: 0.2 } as const;

export const OVERLAY_STYLE_SPECS: Record<OverlayStyleId, StyleSpec> = {
  white: {
    label: "White",
    color: "#ffffff",
    background: null,
    edge: { color: "#000000", opacity: 0.5, radiusEm: 0.03, steps: 8 },
  },
  black: {
    label: "Black",
    color: "#0b0c0f",
    background: null,
    edge: { color: "#ffffff", opacity: 0.6, radiusEm: 0.03, steps: 8 },
  },
  box: { label: "White box", color: "#15171c", background: "rgba(255,255,255,0.95)", edge: null },
  yellow: { label: "Yellow box", color: "#15171c", background: "#ffd400", edge: null },
  outline: {
    label: "Outline",
    color: "#ffffff",
    background: null,
    edge: { color: "#000000", opacity: 1, radiusEm: 0.07, steps: 12 },
  },
};

export function parseOverlayStyle(value: unknown, fallback: OverlayStyleId): OverlayStyleId {
  return (OVERLAY_STYLES as readonly unknown[]).includes(value) ? (value as OverlayStyleId) : fallback;
}

/** Where each edge copy sits relative to the text, in pixels (down and right are positive). */
export function overlayEdgeOffsets(style: OverlayStyleId, fontPx: number): { dx: number; dy: number }[] {
  const edge = OVERLAY_STYLE_SPECS[style].edge;
  if (!edge) return [];
  const radius = edge.radiusEm * fontPx;
  const round = (n: number) => Math.round(n * 100) / 100 || 0;
  return Array.from({ length: edge.steps }, (_, i) => {
    const angle = (2 * Math.PI * i) / edge.steps;
    return { dx: round(Math.cos(angle) * radius), dy: round(Math.sin(angle) * radius) };
  });
}

function hexToRgba(hex: string, opacity: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${opacity})`;
}

/** The edge as a CSS text-shadow for the editor preview; undefined for styles without one. */
export function overlayTextShadow(style: OverlayStyleId, fontPx: number): string | undefined {
  const edge = OVERLAY_STYLE_SPECS[style].edge;
  if (!edge) return undefined;
  const color = hexToRgba(edge.color, edge.opacity);
  return overlayEdgeOffsets(style, fontPx)
    .map((o) => `${o.dx}px ${o.dy}px 0 ${color}`)
    .join(", ");
}

/**
 * CSS for one text clip in the finished video. "main" is the text itself;
 * "edge" is one flat copy in the edge colour, placed by the caller.
 */
export function overlayRenderCss(style: OverlayStyleId, fontPx: number, layer: "main" | "edge"): string {
  const spec = OVERLAY_STYLE_SPECS[style];
  const color = layer === "edge" && spec.edge ? spec.edge.color : spec.color;
  const base = `font-family: 'Montserrat ExtraBold', Arial, sans-serif; font-weight: 800; font-size: ${fontPx}px; color: ${color}; text-align: center;`;
  if (!spec.background) return `p { ${base} }`;
  const radius = Math.round(OVERLAY_BOX.radiusEm * fontPx);
  return `p { ${base} background: ${spec.background}; border-radius: ${radius}px; padding: ${OVERLAY_BOX.padYEm}em ${OVERLAY_BOX.padXEm}em; display: inline-block; }`;
}
