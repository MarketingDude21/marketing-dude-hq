import { describe, expect, it } from "vitest";
import { restoreContractions, stripQuotesKeepApostrophes } from "./overlay-text";

describe("on-screen text apostrophes", () => {
  it("keeps apostrophes inside words", () => {
    expect(stripQuotesKeepApostrophes("Nobody commits before they've tried it")).toBe(
      "Nobody commits before they've tried it",
    );
    expect(stripQuotesKeepApostrophes("It’s only $10. Okay, I’m in.")).toBe("It's only $10. Okay, I'm in.");
  });

  it("still removes quote marks wrapped around a line", () => {
    expect(stripQuotesKeepApostrophes(`"Hands up?" 'Never let go.'`)).toBe("Hands up? Never let go.");
  });

  it("repairs lines saved before the fix", () => {
    expect(restoreContractions("Nobody commits before theyve tried it")).toBe(
      "Nobody commits before they've tried it",
    );
    expect(restoreContractions("Its only $10. Okay, Im in.")).toBe("It's only $10. Okay, I'm in.");
  });

  it("leaves real words alone", () => {
    expect(restoreContractions("Every home has its story")).toBe("Every home has its story");
    expect(restoreContractions("Well done. We were there.")).toBe("Well done. We were there.");
  });
});
