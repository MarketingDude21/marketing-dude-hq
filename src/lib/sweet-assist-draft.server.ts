// Server-only: builds and sends a signed Video Email draft to Sweet Assist.
import { hmacHex } from "@/lib/sso.server";

const LABEL_LINE = /^\s*(subject(\s+line)?(\s+options?)?|subject\s+lines?|preview(\s+text)?|goal|email\s+goal|instructions?|notes?)\s*:?\s*$/i;
const SUBJECT_PREFIX = /^\s*(?:\*\*)?\s*subject(?:\s+line)?\s*:\s*/i;

function stripMd(line: string): string {
  return line
    .replace(/^\s{0,3}#{1,6}\s+/, "")
    .replace(/^\s*>\s?/, "")
    .replace(/^\s*[-*+]\s+/, "• ")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/(^|[^*])\*(?!\s)([^*]+?)\*/g, "$1$2")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .replace(/\s+$/, "");
}

/** Splits a saved email into a single subject line and a plain-text body. */
export function extractEmailParts(content: string, title: string | null): { subject: string; content: string } {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  let subject = "";
  const body: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const raw = lines[i] ?? "";
    const plain = stripMd(raw).trim();
    // "Subject Line Options" / "Goal:" style header blocks: skip header + its list/paragraph.
    if (LABEL_LINE.test(plain.replace(/[*_#]/g, "").trim())) {
      const isSubject = /subject/i.test(plain);
      i++;
      while (i < lines.length && !(lines[i] ?? "").trim()) i++;
      while (i < lines.length && (lines[i] ?? "").trim()) {
        if (isSubject && !subject) {
          subject = stripMd(lines[i] ?? "").replace(/^\s*(\d+[.)]|•|option\s*\d+\s*:?)\s*/i, "").trim();
        }
        i++;
      }
      continue;
    }
    if (SUBJECT_PREFIX.test(raw)) {
      if (!subject) subject = stripMd(raw.replace(SUBJECT_PREFIX, "")).trim();
      i++;
      continue;
    }
    if (/^\s*(goal|preview(\s+text)?)\s*:/i.test(plain)) { i++; continue; }
    if (/^\s*([-*_]\s*){3,}$/.test(raw)) { i++; continue; }
    body.push(stripMd(raw));
    i++;
  }
  const text = body.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  subject = subject.replace(/\s+/g, " ").replace(/^["'“]|["'”]$/g, "").trim();
  if (!subject) subject = (title ?? "").replace(/\s+/g, " ").trim();
  return { subject, content: text };
}

export type DraftResult = "ok" | "not_enabled" | "not_found" | "failed";

export async function sendDraft(
  email: string,
  subject: string,
  content: string,
): Promise<{ result: DraftResult; message?: string }> {
  const endpoint = process.env["SA_DRAFT_ENDPOINT"];
  const secret = process.env["SA_DRAFT_SECRET"];
  if (!endpoint || !secret) {
    console.log(JSON.stringify({ evt: "sa_draft", status: "not_configured", endpointSet: !!endpoint, secretSet: !!secret }));
    return { result: "failed", message: "The Sweet Assist draft connection is not configured. Your email is still saved here." };
  }
  const body = JSON.stringify({
    email: email.trim().toLowerCase(),
    subject: Array.from(subject).slice(0, 191).join(""),
    content,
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
    const responseText = await res.text();
    let responseData: Record<string, unknown> = {};
    try {
      const parsed: unknown = JSON.parse(responseText);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) responseData = parsed as Record<string, unknown>;
    } catch { /* Sweet Assist may return an HTML error page. */ }
    // Never log the email body, recipient, signing secret or response values.
    const accountMissing = /(?:user|account|agent).{0,40}(?:not found|does not exist)|no.{0,20}(?:user|account)/i.test(responseText);
    const routeMissing = /route.{0,100}(?:not found|could not be found)|cannot post/i.test(responseText);
    const invalidSignature = /(?:invalid|missing|expired).{0,30}signature|signature.{0,30}(?:invalid|mismatch)/i.test(responseText);
    console.log(JSON.stringify({ evt: "sa_draft", status: res.status, fields: Object.keys(responseData), accountMissing, routeMissing, invalidSignature }));
    if (res.status === 201) return { result: "ok" };
    if (res.status === 401 || invalidSignature) {
      return { result: "failed", message: "Sweet Assist rejected the draft connection’s security check. The connection needs to be checked; your email is still saved here." };
    }
    if (res.status === 403) {
      if (/video.?email.{0,60}(?:not enabled|disabled|not available)|(?:not enabled|disabled).{0,60}video.?email/i.test(responseText)) {
        return { result: "not_enabled" };
      }
      return { result: "failed", message: "Sweet Assist refused the draft request. Its account access or connection needs to be checked; your email is still saved here." };
    }
    if (res.status === 404 && accountMissing && !routeMissing) {
      return { result: "not_found", message: `Sweet Assist could not find an account for ${email.trim().toLowerCase()}. Check that this client uses the same email in both apps. No draft was created.` };
    }
    if (res.status === 404 || (res.status >= 300 && res.status < 400)) {
      return { result: "failed", message: "The Sweet Assist draft address is unavailable or redirected. The connection needs to be checked; your email is still saved here." };
    }
    return { result: "failed", message: "Sweet Assist did not confirm draft creation. Check Video Email → Drafts before trying again, to avoid creating a duplicate. Your email is still saved here." };
  } catch {
    console.log(JSON.stringify({ evt: "sa_draft", status: "network_or_timeout" }));
    return { result: "failed", message: "The Sweet Assist connection timed out or could not be reached. Check Video Email → Drafts before trying again; the draft may have arrived. Your email is still saved here." };
  } finally {
    clearTimeout(timer);
  }
}
