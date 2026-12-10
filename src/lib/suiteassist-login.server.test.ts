import { afterEach, describe, expect, it, vi } from "vitest";
import { hmacHex } from "./sso.server";
import { requestSuiteAssistLoginUrl } from "./suiteassist-login.server";

const ENDPOINT = "https://sweetassist.test/api/ymd/sso/exchange";
const SECRET = "test-reverse-secret";

type Sent = { url: string; method: string; headers: Record<string, string>; body: string };

function stubFetch(status: number, json: unknown) {
  const sent: Sent[] = [];
  globalThis.fetch = vi.fn(async (input: unknown, init: any) => {
    sent.push({
      url: String(input),
      method: init.method,
      headers: init.headers as Record<string, string>,
      body: String(init.body),
    });
    return new Response(typeof json === "string" ? json : JSON.stringify(json), {
      status,
      headers: { "content-type": "application/json" },
    });
  }) as unknown as typeof fetch;
  return sent;
}

function configure() {
  process.env["SA_REVERSE_SSO_ENDPOINT"] = ENDPOINT;
  process.env["SA_REVERSE_SSO_SECRET"] = SECRET;
}

afterEach(() => {
  delete process.env["SA_REVERSE_SSO_ENDPOINT"];
  delete process.env["SA_REVERSE_SSO_SECRET"];
  vi.restoreAllMocks();
});

describe("reverse Sweet Assist sign-on request", () => {
  it("reports not_enabled instead of throwing while the endpoint or secret is unset", async () => {
    configure();
    delete process.env["SA_REVERSE_SSO_SECRET"];
    expect(await requestSuiteAssistLoginUrl("agent@test.com")).toEqual({ result: "not_enabled" });

    configure();
    delete process.env["SA_REVERSE_SSO_ENDPOINT"];
    expect(await requestSuiteAssistLoginUrl("agent@test.com")).toEqual({ result: "not_enabled" });
  });

  it("signs the exact raw body with X-YMD-Signature and normalizes the email", async () => {
    configure();
    const sent = stubFetch(200, { url: "https://sweetassist.test/login/one-time" });

    const result = await requestSuiteAssistLoginUrl("  Agent@Test.COM  ");

    expect(result).toEqual({ result: "ok", url: "https://sweetassist.test/login/one-time" });
    expect(sent).toHaveLength(1);
    const request = sent[0]!;
    expect(request.url).toBe(ENDPOINT);
    expect(request.method).toBe("POST");
    expect(request.headers["X-YMD-Signature"]).toBeDefined();

    const body = JSON.parse(request.body);
    expect(body.email).toBe("agent@test.com");
    expect(typeof body.issued_at).toBe("number");
    expect(body.issued_at).toBeCloseTo(Math.floor(Date.now() / 1000), -5);
    expect(body.nonce).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

    // Sweet Assist verifies the HMAC over the raw bytes it received, so the
    // signature must match the body string actually sent, not a re-serialised copy.
    expect(request.headers["X-YMD-Signature"]).toBe(await hmacHex(SECRET, request.body));
  });

  it("maps Sweet Assist's replies onto the four results the Account page shows", async () => {
    configure();
    stubFetch(404, { message: "no account" });
    expect(await requestSuiteAssistLoginUrl("agent@test.com")).toEqual({ result: "not_found" });

    stubFetch(403, { message: "not enabled" });
    expect(await requestSuiteAssistLoginUrl("agent@test.com")).toEqual({ result: "failed" });

    stubFetch(200, { message: "no link here" });
    expect(await requestSuiteAssistLoginUrl("agent@test.com")).toEqual({ result: "failed" });
  });

  it("reports failed when the endpoint is unreachable", async () => {
    configure();
    globalThis.fetch = vi.fn(async () => {
      throw new Error("connection refused");
    }) as unknown as typeof fetch;

    expect(await requestSuiteAssistLoginUrl("agent@test.com")).toEqual({ result: "failed" });
  });
});
