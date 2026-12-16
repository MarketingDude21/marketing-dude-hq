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

  it.each([[200, "failed"], [403, "not_enabled"], [404, "not_found"], [500, "failed"]] as const)("does not claim creation for HTTP %s", async (status, result) => {
    vi.stubEnv("SA_DRAFT_ENDPOINT", "https://sweetassist.test/drafts");
    vi.stubEnv("SA_DRAFT_SECRET", "test-draft-secret");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status })));
    expect(await sendDraft("mike@test.com", "Subject", "Body")).toEqual({ result });
  });
});