import type { BrandBioTone } from "./voice-dna";

export const DEFAULT_CONTENT_TONE: BrandBioTone = "relatable";

/** Use the client's explicit choice, otherwise the owner-approved default. */
export function getAgentContentTone(voiceAnswers: unknown): BrandBioTone {
  if (voiceAnswers && typeof voiceAnswers === "object") {
    const tone = (voiceAnswers as { contentTone?: unknown }).contentTone;
    if (tone === "professional" || tone === "personable" || tone === "funny" || tone === "relatable") return tone;
  }
  return DEFAULT_CONTENT_TONE;
}