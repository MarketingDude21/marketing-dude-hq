// Rescan means "same photo or video, new idea". It rewrites the words only
// (heading, caption, suggested on-screen text) and never touches the media.

export type PreviousConcept = { caption?: string | null | undefined; overlays?: readonly string[] | null | undefined };

// Prompt note telling the writer which concept was rejected, so the new one
// takes a different angle instead of rewording the old one.
export function rescanAvoidNote(previous: PreviousConcept | null | undefined, media: "photo" | "video"): string {
  const caption = previous?.caption?.trim() ?? "";
  const overlays = (previous?.overlays ?? []).map((line) => line.trim()).filter(Boolean);
  if (!caption && !overlays.length) return "";
  return (
    `\n\nTHIS ${media.toUpperCase()} ALREADY HAS A CONCEPT THE AGENT REJECTED. They asked to rescan the same ${media} because they want a genuinely different idea, not a reword.` +
    (caption ? `\nRejected caption:\n"${caption}"` : "") +
    (overlays.length ? `\nRejected on-screen text:\n${overlays.map((line) => `- ${line}`).join("\n")}` : "") +
    `\nPick a different angle, story or joke about the same ${media}: a different opening, a different point, different on-screen text. Do not reuse its hook, its metaphor or its punchline.`
  );
}

// The only fields a rescan may write. Everything else on the post, including
// which photo or video is attached, is carried over unchanged.
export function rescanPostUpdate<M extends Record<string, unknown>>(
  metadata: M,
  next: { title: string; content: string; overlays?: readonly string[] | undefined },
): { title: string; content: string; metadata: M & { text_overlay_suggestions?: string[] } } {
  const overlays = (next.overlays ?? []).map((line) => line.trim()).filter(Boolean);
  return {
    title: next.title,
    content: next.content,
    metadata: overlays.length ? { ...metadata, text_overlay_suggestions: overlays } : { ...metadata },
  };
}
