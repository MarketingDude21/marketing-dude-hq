import { describe, expect, it } from "vitest";
import { publicMediaActionSchema, publicMediaUpdate, requirePublicMediaOwner } from "./public-media";

describe("shared client photo library", () => {
  it("saves trimmed notes and allows clearing them", () => {
    expect(publicMediaUpdate("notes", "  My aunt Sue  ", "now")).toEqual({ notes: "My aunt Sue", updated_at: "now" });
    expect(publicMediaUpdate("notes", " ", "now").notes).toBeNull();
  });
  it("marks media used and restores it to active", () => {
    expect(publicMediaUpdate("used", "", "now")).toEqual({ status: "used", used_at: "now", used_in_post_id: null });
    expect(publicMediaUpdate("restore")).toEqual({ status: "available", used_at: null, used_in_post_id: null });
  });
  it("rejects another client's media and missing media", () => {
    expect(() => requirePublicMediaOwner("other", "client")).toThrow();
    expect(() => requirePublicMediaOwner(undefined, "client")).toThrow();
    expect(() => requirePublicMediaOwner("client", "client")).not.toThrow();
  });
  it("rejects invalid tokens and oversized notes", () => {
    expect(publicMediaActionSchema.safeParse({ token: "", mediaId: "", action: "delete" }).success).toBe(false);
    expect(publicMediaActionSchema.safeParse({ token: "11111111-1111-4111-8111-111111111111", mediaId: "22222222-2222-4222-8222-222222222222", action: "notes", notes: "x".repeat(501) }).success).toBe(false);
  });
});