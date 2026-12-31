import { describe, expect, it } from "vitest";
import { scriptFirstLine, spokenScript, spokenText } from "./teleprompter-script";

const SCRIPT = `HOOK (first 3 seconds, grab attention):
Love the kitchen. But where does your desk go?

BODY (main point, story, or insight):
It's easy to walk through a house and forget to check how you'd live there.

Here's a better way to tour.

CLOSE (natural ending, no hard sell):
Not sure what to check? Ask me.`;

describe("spokenScript", () => {
  it("keeps the spoken words and drops the HOOK / BODY / CLOSE labels", () => {
    const text = spokenText(SCRIPT);
    expect(text).toBe(
      "Love the kitchen. But where does your desk go?\n\nIt's easy to walk through a house and forget to check how you'd live there.\n\nHere's a better way to tour.\n\nNot sure what to check? Ask me.",
    );
    expect(text).not.toMatch(/HOOK|BODY|CLOSE|first 3 seconds|no hard sell/);
  });

  it("leaves small section markers", () => {
    expect(spokenScript(SCRIPT).map((s) => s.marker)).toEqual(["Hook", "Body", "Close"]);
  });

  it("drops Video Goal and Script Instructions, on their own line or inline", () => {
    const text = spokenText(
      `Video Goal: Get buyers to book a tour\n\nScript Instructions:\nFilm this outside.\nKeep it under a minute.\n\nHOOK: Rates moved again.\nBODY:\nHere is what that means.`,
    );
    expect(text).toBe("Rates moved again.\n\nHere is what that means.");
  });

  it("cuts SOURCE REFERENCES and everything after it", () => {
    const text = spokenText(`HOOK:\nA quick tip.\n\nCLOSE:\nCall me.\n\nSOURCE REFERENCES\n1. https://example.com/report\nBODY: not spoken`);
    expect(text).toBe("A quick tip.\n\nCall me.");
  });

  it("removes markdown bold, headings and rules around labels", () => {
    const text = spokenText(`## **HOOK (first 3 seconds):**\n**Stop** scrolling.\n\n---\n\n**Body:** One thing to know.`);
    expect(text).toBe("Stop scrolling.\n\nOne thing to know.");
  });

  it("keeps a script that has no labels, and ordinary sentences with colons", () => {
    expect(spokenText("Here's the thing: buyers notice.\n\nSecond line.")).toBe("Here's the thing: buyers notice.\n\nSecond line.");
    expect(spokenScript("")).toEqual([]);
  });
});

describe("scriptFirstLine", () => {
  it("shows the first spoken line, never a label", () => {
    expect(scriptFirstLine(SCRIPT)).toBe("Love the kitchen. But where does your desk go?");
  });
  it("shortens a long opening and copes with an empty script", () => {
    expect(scriptFirstLine(`HOOK:\n${"word ".repeat(60)}`, 40).length).toBeLessThanOrEqual(40);
    expect(scriptFirstLine("")).toBe("");
  });
});
