import { describe, expect, it } from "vitest";
import { DEFAULT_CONTENT_TONE, getAgentContentTone } from "./content-tone";

describe("content tone", () => {
  it("defaults new, unset and invalid profiles to relatable", () => {
    expect(DEFAULT_CONTENT_TONE).toBe("relatable");
    for (const profile of [undefined, null, {}, { contentTone: null }, { contentTone: "unknown" }]) {
      expect(getAgentContentTone(profile)).toBe("relatable");
    }
  });

  it("honors a client's later explicit tone choice", () => {
    for (const tone of ["funny", "professional", "personable", "relatable"] as const) {
      expect(getAgentContentTone({ contentTone: tone })).toBe(tone);
    }
  });
});