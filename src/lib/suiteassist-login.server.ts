// Server-only: the REVERSE half of the existing Sweet Assist <-> Your
// Marketing Dude single sign-on. The existing direction (see sso.server.ts
// and src/routes/api/public/sso/exchange.ts) is Sweet Assist calling INTO
// this app: their server signs {email, issued_at, nonce} with a shared
// secret, POSTs it to our /api/public/sso/exchange, and we hand back a
// one-time Supabase magic-link URL for that email.
//
// This file is the mirror image, added 2026-12-10 per Mike: "I'd like to
// make the other connection reverse back into there" (a button in our app
// that drops the agent straight into Sweet Assist, already logged in,
// instead of them having to sign in there separately). It calls OUT to a
// new endpoint that Sweet Assist's own team needs to build on their side —
// see claude/suiteassist-reverse-sso-spec.md (delivered to Mike alongside
// this) for exactly what that endpoint needs to do. Until Sweet Assist's
// team ships it and gives us its real URL + a shared secret, SA_REVERSE_SSO_
// ENDPOINT / SA_REVERSE_SSO_SECRET are unset and this safely reports
// "not_enabled" rather than breaking the Account page.
//
// Deliberately a SEPARATE secret from SA_SSO_SHARED_SECRET (the inbound
// one) and from SA_DRAFT_SECRET (the existing outbound draft-email push) —
// same reasoning as why those two don't share a secret either: one leaked
// secret should never compromise a different integration.
import { hmacHex } from "@/lib/sso.server";

export type SuiteAssistLoginResult =
  | { result: "ok"; url: string }
  | { result: "not_enabled" | "not_found" | "failed" };

export async function requestSuiteAssistLoginUrl(email: string): Promise<SuiteAssistLoginResult> {
  const endpoint = process.env["SA_REVERSE_SSO_ENDPOINT"];
  const secret = process.env["SA_REVERSE_SSO_SECRET"];
  if (!endpoint || !secret) return { result: "not_enabled" };

  const body = JSON.stringify({
    email: email.trim().toLowerCase(),
    issued_at: Math.floor(Date.now() / 1000),
    nonce: crypto.randomUUID(),
  });
  const signature = await hmacHex(secret, body);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", "X-YMD-Signature": signature },
      body,
      signal: ctrl.signal,
      redirect: "manual",
    });
    console.log(JSON.stringify({ evt: "sa_reverse_sso", status: res.status }));
    if (res.status !== 200) {
      if (res.status === 404) return { result: "not_found" };
      return { result: "failed" };
    }
    const json = (await res.json()) as { url?: unknown };
    if (typeof json.url !== "string" || !json.url) return { result: "failed" };
    return { result: "ok", url: json.url };
  } catch (e) {
    console.error(JSON.stringify({ evt: "sa_reverse_sso_error", message: (e as Error)?.message }));
    return { result: "failed" };
  } finally {
    clearTimeout(timer);
  }
}
