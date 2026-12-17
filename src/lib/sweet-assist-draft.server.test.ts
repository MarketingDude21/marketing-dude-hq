import { afterEach, describe, expect, it, vi } from "vitest";
import { extractEmailParts, sendDraft } from "./sweet-assist-draft.server";
import { hmacHex } from "./sso.server";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Sweet Assist email drafts", () => {
  it("copies a saved email subject and body without sending its writing instructions", () => {
    expect(extractEmailParts("Subject: Thank you for being here\n\nHi Mike,\n\nThank you so much!", "Holiday")).toEqual({
      subject: "Thank you for being here", content: "Hi Mike,\n\nThank you so much!",
    });
  });

  it("signs the saved subject/body for the agent and accepts confirmed creation only", async () => {
    vi.stubEnv("SA_DRAFT_ENDPOINT", "https://sweetassist.test/drafts");
    vi.stubEnv("SA_DRAFT_SECRET", "test-draft-secret");
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", fetch);
    expect(await sendDraft(" Mike@Test.com ", "A thank you", "Thank you so much!")).toEqual({ result: "ok" });
    const [url, request] = fetch.mock.calls[0]!;
    expect(url).toBe("https://sweetassist.test/drafts");
    expect(JSON.parse(request.body)).toMatchObject({ email: "mike@test.com", subject: "A thank you", content: "Thank you so much!" });
    expect(request.headers["X-YMD-Signature"]).toBe(await hmacHex("test-draft-secret", request.body));
  });

  it.each([[200, "failed"], [403, "failed"], [404, "failed"], [500, "failed"]] as const)("does not claim creation for HTTP %s", async (status, result) => {
    vi.stubEnv("SA_DRAFT_ENDPOINT", "https://sweetassist.test/drafts");
    vi.stubEnv("SA_DRAFT_SECRET", "test-draft-secret");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status })));
    expect(await sendDraft("mike@test.com", "Subject", "Body")).toMatchObject({ result });
  });

  it("explains the account email mismatch returned by Sweet Assist", async () => {
    vi.stubEnv("SA_DRAFT_ENDPOINT", "https://sweetassist.test/drafts");
    vi.stubEnv("SA_DRAFT_SECRET", "test-draft-secret");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ status: "error", message: "User not found" }, { status: 404 })));
    expect(await sendDraft(" Client@Test.com ", "Subject", "Body")).toEqual({
      result: "not_found", message: "Sweet Assist could not find an account for client@test.com. Check that this client uses the same email in both apps. No draft was created.",
    });
  });

  it("does not call a missing draft route a missing client account", async () => {
    vi.stubEnv("SA_DRAFT_ENDPOINT", "https://sweetassist.test/drafts");
    vi.stubEnv("SA_DRAFT_SECRET", "test-draft-secret");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ message: "The route could not be found" }, { status: 404 })));
    expect(await sendDraft("client@test.com", "Subject", "Body")).toMatchObject({ result: "failed", message: expect.stringContaining("draft address") });
  });

  it("does not call an invalid signature a disabled Video Email account", async () => {
    vi.stubEnv("SA_DRAFT_ENDPOINT", "https://sweetassist.test/drafts");
    vi.stubEnv("SA_DRAFT_SECRET", "test-draft-secret");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ message: "Invalid signature" }, { status: 403 })));
    expect(await sendDraft("client@test.com", "Subject", "Body")).toMatchObject({ result: "failed", message: expect.stringContaining("security check") });
  });

  it("reports disabled Video Email only when Sweet Assist identifies it", async () => {
    vi.stubEnv("SA_DRAFT_ENDPOINT", "https://sweetassist.test/drafts");
    vi.stubEnv("SA_DRAFT_SECRET", "test-draft-secret");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ message: "Video Email is not enabled" }, { status: 403 })));
    expect(await sendDraft("client@test.com", "Subject", "Body")).toEqual({ result: "not_enabled" });
  });

  it("never retries an uncertain send and warns that the draft may have arrived", async () => {
    vi.stubEnv("SA_DRAFT_ENDPOINT", "https://sweetassist.test/drafts");
    vi.stubEnv("SA_DRAFT_SECRET", "test-draft-secret");
    const fetch = vi.fn().mockRejectedValue(new Error("timeout"));
    vi.stubGlobal("fetch", fetch);
    expect(await sendDraft("client@test.com", "Subject", "Body")).toMatchObject({ result: "failed", message: expect.stringContaining("draft may have arrived") });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});