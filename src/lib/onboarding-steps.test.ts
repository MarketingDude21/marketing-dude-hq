import { describe, expect, it } from "vitest";
import { hasCompletedContentSteps, stepsStillNeeded } from "./onboarding-steps";

const none = { step1Brand: false, step2Photos: false, contentCreated: false };

describe("hasCompletedContentSteps", () => {
  it("keeps a new user on Start Here until all three content steps are complete", () => {
    expect(hasCompletedContentSteps(none)).toBe(false);
    expect(hasCompletedContentSteps({ ...none, step1Brand: true })).toBe(false);
    expect(hasCompletedContentSteps({ ...none, step1Brand: true, step2Photos: true })).toBe(false);
  });

  it("allows the normal workspace after all three content steps are complete", () => {
    expect(hasCompletedContentSteps({ step1Brand: true, step2Photos: true, contentCreated: true })).toBe(true);
  });
});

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

  it("opens the database on day one with no content steps completed", () => {
    expect(stepsStillNeeded(none, "database")).toEqual([]);
  });

  it("keeps the database open throughout the content challenge", () => {
    expect(stepsStillNeeded({ ...none, step1Brand: true }, "database")).toEqual([]);
    expect(stepsStillNeeded({ ...none, step1Brand: true, step2Photos: true }, "database")).toEqual([]);
    expect(stepsStillNeeded({ step1Brand: true, step2Photos: true, contentCreated: true }, "database")).toEqual([]);
  });
});
