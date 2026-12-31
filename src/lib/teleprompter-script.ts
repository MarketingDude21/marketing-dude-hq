// Turns a saved video script into the words the client actually says on
// camera. Scripts are stored with production labels ("HOOK (first 3 seconds,
// grab attention):", "Video Goal", "SOURCE REFERENCES"...) that must never
// scroll past on the teleprompter.

export type ScriptSegment = { marker: string | null; text: string };

// Spoken sections: the label goes, the words stay, a small marker remains.
const SPOKEN: [RegExp, string][] = [
  [/^(hook|opening hook|open|opening|intro|introduction)$/, "Hook"],
  [/^(body|main point|main points|middle|story)$/, "Body"],
  [/^(close|closing|outro|ending|cta|call to action|sign[- ]?off)$/, "Close"],
];

// Notes for the person filming, never said out loud: the whole section goes.
const SILENT =
  /^(video goal|goal|script instructions?|instructions?|filming (notes?|tips?)|production notes?|video title|title|length|format|b-?roll|visuals?|on[- ]screen text|caption)$/;

// Everything from this heading on is reference material.
const CUT = /^\W*source references?\b/i;

// "HOOK (first 3 seconds, grab attention): words" / "**Body:**" / "Video Goal"
const LABEL = /^([A-Za-z][A-Za-z -]{1,28}?)\s*(?:\([^)]*\))?\s*[:：]\s*(.*)$/;

function cleanLine(line: string): string {
  return line
    .replace(/^\s*#{1,6}\s*/, "")
    .replace(/\*\*|__/g, "")
    .replace(/^\s*[-*•]\s+/, "")
    .trim();
}

function readLabel(line: string): { kind: "spoken"; marker: string; rest: string } | { kind: "silent" } | null {
  const bare = line.replace(/[:：]\s*$/, "").trim().toLowerCase();
  if (SILENT.test(bare)) return { kind: "silent" };
  const m = line.match(LABEL);
  const name = (m?.[1] ?? "").trim().toLowerCase();
  if (!m || !name) return null;
  if (SILENT.test(name)) return { kind: "silent" };
  for (const [pattern, marker] of SPOKEN) {
    if (pattern.test(name)) return { kind: "spoken", marker, rest: (m[2] ?? "").trim() };
  }
  return null;
}

export function spokenScript(content: string | null | undefined): ScriptSegment[] {
  const segments: ScriptSegment[] = [];
  let current: { marker: string | null; lines: string[] } | null = { marker: null, lines: [] };
  let silent = false;

  const flush = () => {
    if (!current) return;
    const text = current.lines
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (text) segments.push({ marker: current.marker, text });
    current = null;
  };

  for (const raw of (content ?? "").replace(/\r\n?/g, "\n").split("\n")) {
    const line = cleanLine(raw);
    if (CUT.test(line)) break;
    if (/^[-_=*]{3,}$/.test(line)) continue;
    const label = readLabel(line);
    if (label?.kind === "silent") {
      flush();
      silent = true;
      continue;
    }
    if (label?.kind === "spoken") {
      flush();
      silent = false;
      current = { marker: label.marker, lines: label.rest ? [label.rest] : [] };
      continue;
    }
    if (silent) continue;
    if (!current) current = { marker: null, lines: [] };
    current.lines.push(line);
  }
  flush();
  return segments;
}

export function spokenText(content: string | null | undefined): string {
  return spokenScript(content)
    .map((s) => s.text)
    .join("\n\n");
}

// The first thing the person will say, for a script card.
export function scriptFirstLine(content: string | null | undefined, maxLength = 110): string {
  const first = spokenText(content)
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean);
  if (!first) return "";
  return first.length > maxLength ? `${first.slice(0, maxLength - 1).trimEnd()}…` : first;
}
