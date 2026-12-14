import { describe, expect, it } from "vitest";
import { stepsStillNeeded } from "./onboarding-steps";

const none = { step1Brand: false, step2Photos: false, contentCreated: false };

describe("stepsStillNeeded", () => {
  it("opens Upload Photos as soon as My Brand is done, before any photo exists", () => {
    expect(stepsStillNeeded({ ...none, step1Brand: true }, "brand")).toEqual([]);
    expect(stepsStillNeeded(none, "brand")).toEqual(["brand"]);
  });

  it("keeps monthly content locked until the photos are uploaded", () => {
    expect(stepsStillNeeded({ ...none, step1Brand: true }, "photos")).toEqual(["photos"]);
    expect(stepsStillNeeded(none, "photos")).toEqual(["brand", "photos"]);
    expect(stepsStillNeeded({ ...none, step1Brand: true, step2Photos: true }, "photos")).toEqual([]);
  });

  it("keeps the database locked until the first month's content exists", () => {
    expect(stepsStillNeeded({ step1Brand: true, step2Photos: true, contentCreated: false }, "content")).toEqual([
      "content",
    ]);
    expect(stepsStillNeeded({ step1Brand: true, step2Photos: true, contentCreated: true }, "content")).toEqual([]);
  });
});
