import { z } from "zod";

export const carouselConceptInput = z.object({
  agentId: z.string().uuid(),
  postId: z.string().uuid(),
  topic: z.string().max(4000).optional(),
  sourceMediaId: z.string().uuid().optional(),
});

export const carouselReplacementInput = carouselConceptInput.extend({
  caption: z.string().trim().min(1),
  slides: z.array(z.object({
    text: z.string().trim().min(1),
    imageUrl: z.string().url(),
    mediaId: z.string().uuid().nullish(),
    style: z.enum(["white", "black", "box", "yellow", "outline"]).optional(),
  })).min(1).max(7),
});

// Replace the concept in place, retaining calendar/source and approval metadata.
export function replaceCarouselMetadata(
  metadata: Record<string, unknown>,
  slides: z.infer<typeof carouselReplacementInput>["slides"],
): Record<string, unknown> {
  const previous = metadata["carousel_slides"];
  if (!Array.isArray(previous) || previous.length !== slides.length) {
    throw new Error("The carousel's slides changed — reopen it before rescanning.");
  }
  const ids = new Set(slides.map((s) => s.mediaId).filter(Boolean));
  return { ...metadata, carousel_slides: slides,
    ...(ids.size === 1 ? { media_id: slides[0]?.mediaId, carousel_format: "repeated-photo" } : {}),
  };
}
// Every month always gets its full set of carousels: ask for every open slot,
// limited only by how many unused photos there are to choose from.
export function carouselPickCount(openSlots: number, unusedPhotos: number): number {
  return Math.max(0, Math.min(openSlots, unusedPhotos));
}

export type CarouselSelection = { photoNumber: number; caption: string; slides: string[] };

// Closes whatever a cut-short JSON answer left open: an unfinished string,
// then every bracket still waiting for its partner.
function closeOpenJson(text: string): string {
  const open: string[] = [];
  let inString = false;
  let escaped = false;
  for (const ch of text) {
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "{") open.push("}");
    else if (ch === "[") open.push("]");
    else if (ch === "}" || ch === "]") open.pop();
  }
  return (inString ? `${text}"` : text).replace(/,\s*$/, "") + open.reverse().join("");
}

/**
 * Reads the writer's carousel picks. The writer sometimes stops before the
 * final brackets (a month once lost both carousels to a missing "]}"), so an
 * answer that fails to parse is closed and read again before it is given up on.
 */
export function parseCarouselSelections(raw: string): CarouselSelection[] {
  const cleaned = raw.replace(/^\s*```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  const start = cleaned.indexOf("{");
  if (start < 0) return [];
  const body = cleaned.slice(start);
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    try {
      parsed = JSON.parse(closeOpenJson(body));
    } catch {
      return [];
    }
  }
  const list = (parsed as { selections?: unknown } | null)?.selections;
  if (!Array.isArray(list)) return [];
  const out: CarouselSelection[] = [];
  for (const item of list as { photoNumber?: unknown; caption?: unknown; slides?: unknown }[]) {
    const photoNumber = Number(item?.photoNumber);
    const caption = typeof item?.caption === "string" ? item.caption.trim() : "";
    const slides = Array.isArray(item?.slides) ? item.slides.map((s) => String(s).trim()).filter(Boolean).slice(0, 6) : [];
    // A carousel needs a photo, a caption and at least four slides.
    if (!Number.isInteger(photoNumber) || photoNumber < 1 || !caption || slides.length < 4) continue;
    out.push({ photoNumber, caption, slides });
  }
  return out;
}
