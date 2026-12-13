import { describe, expect, it } from "vitest";
import { parsePhotoPlan, photosByLine, placementNote } from "./email-photo-plan";

describe("email photo plan", () => {
  it("never plans more than three photos", () => {
    const raw = JSON.stringify(
      ["a", "b", "c", "d", "e"].map((x) => ({ search: `Place ${x} Carlsbad`, subject: `Place ${x}`, after: `Paragraph ${x} starts here` })),
    );
    expect(parsePhotoPlan(raw)).toHaveLength(3);
  });

  it("accepts an empty plan and ignores broken or incomplete items", () => {
    expect(parsePhotoPlan("[]")).toEqual([]);
    expect(parsePhotoPlan("no photos needed")).toEqual([]);
    expect(parsePhotoPlan('[{"search":"Flower Fields Carlsbad"}, 7, {"search":"Pier","subject":"Pier","after":"Down by the pier"}]')).toEqual([
      { search: "Pier", subject: "Pier", after: "Down by the pier" },
    ]);
  });

  it("puts each photo under the paragraph it was planned for", () => {
    const lines = ["Hi Sam,", "", "**The Flower Fields** opened this week and it is worth the drive.", "", "Thank you so much."];
    const photos = [
      { id: "1", placeAfter: "The Flower Fields opened this week" },
      { id: "2", placeAfter: "A paragraph that was edited away" },
      { id: "3" },
    ];
    const placed = photosByLine(lines, photos);
    expect([...placed.keys()]).toEqual([2]);
    expect(placed.get(2)?.map((p) => p.id)).toEqual(["1"]);
  });

  it("writes the placement as a plain instruction", () => {
    expect(placementNote({ search: "x", subject: "x", after: "Down by the pier" })).toBe(
      'Place this photo under the paragraph that starts "Down by the pier".',
    );
  });
});
