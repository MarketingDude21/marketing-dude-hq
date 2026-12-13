// An agent's saved editor look: the text style, music and volumes every new
// video starts from. Stored on the agent's profile (agents.metadata.editor_look).
import { z } from "zod";

import { OVERLAY_STYLES, type OverlayStyleId } from "./overlay-styles";

export const editorLookSchema = z.object({
  style: z.enum(OVERLAY_STYLES),
  musicPrompt: z.string().max(200),
  musicVolume: z.number().min(0).max(1),
  videoAudioVolume: z.number().min(0).max(1),
});
export type EditorLook = z.infer<typeof editorLookSchema>;

/** Reads a saved look, returning null for anything missing or malformed. */
export function parseEditorLook(value: unknown): EditorLook | null {
  const parsed = editorLookSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * Picks the text style that stays readable on a picture, from the brightness
 * (0 to 1) of the area behind the text: plain white on a dark, calm
 * background, plain black on a very light, calm one, and a white box whenever
 * the background is busy or in between.
 */
export function pickTextStyle(meanBrightness: number, contrast: number): OverlayStyleId {
  if (contrast > 0.2) return "box";
  if (meanBrightness < 0.45) return "white";
  return meanBrightness > 0.7 ? "black" : "box";
}
