import { describe, expect, it } from "vitest";
import { stripSearchCitations, writerBudget } from "@/lib/caption-writer.server";

describe("ChatGPT writer", () => {
  it("removes search citations from the writing", () => {
    expect(
      stripSearchCitations(
        "The light show runs through December 31. ([eventbrite.com](https://www.eventbrite.com/e/1?utm_source=openai)) Bring the kids!",
      ),
    ).toBe("The light show runs through December 31. Bring the kids!");
  });

  it("keeps a listed source as plain text", () => {
    expect(stripSearchCitations("- [City of Franklin](https://franklintn.gov/news?utm_source=openai)")).toBe(
      "- City of Franklin (https://franklintn.gov/news)",
    );
  });

  it("gives the writing room on top of reasoning and searches", () => {
    expect(writerBudget(450, false)).toBeGreaterThan(450);
    expect(writerBudget(450, true)).toBeGreaterThan(writerBudget(450, false));
  });
});
