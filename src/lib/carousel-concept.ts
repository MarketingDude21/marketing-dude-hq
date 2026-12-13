import { z } from "zod";

export const carouselConceptInput = z.object({
  agentId: z.string().uuid(),
  postId: z.string().uuid(),
});

export const carouselReplacementInput = carouselConceptInput.extend({
  caption: z.string().trim().min(1),
  slides: z.array(z.object({
    text: z.string().trim().min(1),
    imageUrl: z.string().url(),
    mediaId: z.string().uuid().nullish(),
    style: z.enum(["white", "box", "yellow", "outline"]).optional(),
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
  return { ...metadata, carousel_slides: slides };
}
// Every month always gets its full set of carousels: ask for every open slot,
// limited only by how many unused photos there are to choose from.
export function carouselPickCount(openSlots: number, unusedPhotos: number): number {
  return Math.max(0, Math.min(openSlots, unusedPhotos));
}
