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
  if (!endpoint || !secret) return { result: "failed" };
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
    console.log(JSON.stringify({ evt: "sa_draft", status: res.status }));
    if (res.status === 201) return { result: "ok" };
    if (res.status === 403) {
      let message: string | undefined;
      try {
        const json = (await res.json()) as { message?: unknown };
        if (typeof json?.message === "string" && json.message.trim()) message = json.message.trim().slice(0, 300);
      } catch {
        /* non-JSON body */
      }
      return message ? { result: "not_enabled", message } : { result: "not_enabled" };
    }
    if (res.status === 404) return { result: "not_found" };
    return { result: "failed" };
  } catch {
    console.log(JSON.stringify({ evt: "sa_draft", status: "network_or_timeout" }));
    return { result: "failed" };
  } finally {
    clearTimeout(timer);
  }
}
