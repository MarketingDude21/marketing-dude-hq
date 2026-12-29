// Reads an uploaded contact file into the app's standard columns, whatever
// its headers are called. One field can be fed by several columns: each row
// takes the first filled one. A block of looked-up columns that carries its
// own name (DataZapp_First, DataZapp_Last, DataZapp_Address...) is only used
// on rows where that name matches the contact's own name.
import { firstNamesEquivalent, sameLastName } from "@/lib/soi-name-match";

export const STANDARD_FIELDS = [
  { key: "first_name", label: "First name" },
  { key: "last_name", label: "Last name" },
  { key: "full_name", label: "Full name" },
  { key: "address", label: "Address" },
  { key: "address_2", label: "Address 2" },
  { key: "city", label: "City" },
  { key: "state", label: "State" },
  { key: "zip", label: "Zip" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "notes", label: "Notes" },
] as const;

export type StandardField = (typeof STANDARD_FIELDS)[number]["key"];
// "extra" is kept in Notes as "Header: value"; "ignore" is left out.
export type ColumnRole = StandardField | "extra" | "ignore";
export type ColumnSource = "header" | "contents" | "ai" | "manual" | "none";

export type ColumnReading = {
  header: string;
  role: ColumnRole;
  source: ColumnSource;
  // Set when the column belongs to a looked-up block that is name-checked.
  lookupBlock: string | null;
  // Second person in a looked-up block (DataZapp_FIRST2 / LAST2).
  secondary: boolean;
  sample: string;
};

export type FileReading = {
  columns: ColumnReading[];
  lookupBlocks: string[];
};

export type ReadingResult = {
  rows: Record<string, string>[];
  mapping: Record<string, string>;
  filled: Record<StandardField, number>;
  lookup: { rows: number; matched: number; held: number };
};

const QUALIFIERS = new Set([
  "home",
  "work",
  "business",
  "mailing",
  "primary",
  "secondary",
  "main",
  "personal",
  "office",
  "other",
  "billing",
  "shipping",
  "current",
  "preferred",
  "full",
  "contact",
  "display",
  "client",
  "customer",
  "lead",
  "formatted",
  "consolidated",
  "property",
  "street",
  "the",
  "1",
]);

// A column about the field rather than the field itself: never a candidate.
const DESCRIPTOR_TOKENS = new Set([
  "type",
  "status",
  "source",
  "date",
  "opt",
  "consent",
  "verified",
  "valid",
  "dnc",
  "count",
  "id",
  "score",
  "carrier",
  "line",
  "label",
  "fax",
  "created",
  "updated",
  "modified",
  "plus4",
  "zip4",
]);
const ORGANISATION_TOKENS = new Set(["company", "organization", "organisation", "employer", "brokerage"]);
const OTHER_PERSON_TOKENS = new Set([
  "spouse",
  "partner",
  "co",
  "second",
  "alt",
  "alternate",
  "emergency",
  "assistant",
  "referred",
  "referrer",
  "agent",
  "user",
  "file",
  "list",
  "middle",
  "nick",
  "nickname",
  "maiden",
]);

export function headerTokens(header: string): string[] {
  return header
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Za-z])(\d)/g, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

function has(tokens: string[], ...words: string[]): boolean {
  return words.some((w) => tokens.includes(w));
}

type HeaderGuess = { role: ColumnRole; secondary: boolean };

export function classifyHeader(header: string): HeaderGuess {
  const tokens = headerTokens(header);
  const none: HeaderGuess = { role: "extra", secondary: false };
  if (tokens.length === 0 || /^__empty/i.test(header.trim())) return { role: "ignore", secondary: false };
  const joined = tokens.join(" ");
  if (joined.includes("do not") || joined.includes("donot")) return { role: "ignore", secondary: false };
  const numbered2 = tokens.some((t) => /^[2-9]$/.test(t));
  if (has(tokens, "zip", "zipcode", "postal") && tokens.includes("4")) return { role: "ignore", secondary: false };

  if (has(tokens, "first", "firstname", "fname", "given", "last", "lastname", "lname", "surname", "family")) {
    if (has(tokens, ...ORGANISATION_TOKENS) || has(tokens, ...DESCRIPTOR_TOKENS.values())) return none;
    const role: StandardField = has(tokens, "first", "firstname", "fname", "given") ? "first_name" : "last_name";
    if (has(tokens, ...OTHER_PERSON_TOKENS)) return none;
    return { role, secondary: numbered2 };
  }
  if (has(tokens, ...ORGANISATION_TOKENS)) return none;
  if (has(tokens, ...DESCRIPTOR_TOKENS.values())) {
    // "Address 2" / "Address Line 2" are real fields, not descriptors.
    const addressLine = has(tokens, "address", "addr", "street") && (numbered2 || has(tokens, "line"));
    if (!addressLine) return { role: "ignore", secondary: false };
  }
  if (has(tokens, "email", "emails") || joined.includes("e mail")) return { role: "email", secondary: false };
  if (has(tokens, "phone", "phones", "cell", "cellphone", "mobile", "tel", "telephone"))
    return { role: "phone", secondary: false };
  if (has(tokens, "apt", "apartment", "unit", "suite")) return { role: "address_2", secondary: false };
  if (has(tokens, "address", "addr", "addresses")) {
    return { role: tokens.includes("2") ? "address_2" : "address", secondary: false };
  }
  if (has(tokens, "zip", "zipcode", "postal", "postcode")) return { role: "zip", secondary: false };
  if (has(tokens, "city", "town")) return { role: "city", secondary: false };
  if (has(tokens, "state", "province")) return { role: "state", secondary: false };
  if (has(tokens, "street")) return { role: "address", secondary: false };
  if (tokens.includes("st") && tokens.length <= 2) return { role: "state", secondary: false };
  if (has(tokens, "notes", "note", "comments", "comment", "remarks", "memo", "description"))
    return { role: "notes", secondary: false };
  if (has(tokens, "name", "fullname")) {
    if (has(tokens, ...OTHER_PERSON_TOKENS)) return none;
    const rest = tokens.filter((t) => t !== "name" && t !== "fullname" && !QUALIFIERS.has(t));
    if (rest.length === 0) return { role: "full_name", secondary: false };
  }
  return none;
}

const STATE_CODES = new Set(
  "al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy dc".split(
    " ",
  ),
);

const CONTENT_CHECKS: Partial<Record<StandardField, (v: string) => boolean>> = {
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
  phone: (v) => {
    const digits = v.replace(/\D/g, "").length;
    return digits >= 7 && digits <= 15 && !/^\d{4}-\d{2}-\d{2}/.test(v) && !/^\d{1,2}\/\d{1,2}\/\d{2,4}/.test(v);
  },
  zip: (v) => /^\d{5}(-\d{4})?$/.test(v.trim()),
  state: (v) => STATE_CODES.has(v.trim().toLowerCase()),
};

function samples(rows: Record<string, string>[], header: string, max = 25): string[] {
  const out: string[] = [];
  for (const row of rows) {
    const v = (row[header] ?? "").trim();
    if (v) out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

function matchRatio(values: string[], check: (v: string) => boolean): number {
  return values.length ? values.filter(check).length / values.length : 0;
}

// The first segment of a header such as "DataZapp_First" or "Vendor City".
function headerPrefix(header: string): string | null {
  const m = header.trim().match(/^([A-Za-z][A-Za-z0-9]*?)[\s_.\-:]+\S/);
  if (!m) return null;
  const prefix = m[1]!.toLowerCase();
  if (QUALIFIERS.has(prefix)) return null;
  return prefix;
}

const NAME_ROLES: ColumnRole[] = ["first_name", "last_name", "full_name"];
const PLACE_ROLES: ColumnRole[] = ["address", "city", "state", "zip", "email"];

export function readColumns(
  headers: string[],
  rows: Record<string, string>[],
  overrides: Record<string, { role: ColumnRole; source: ColumnSource }> = {},
): FileReading {
  const columns: ColumnReading[] = headers.map((header) => {
    const sampleValues = samples(rows, header);
    const guess = classifyHeader(header);
    let role = guess.role;
    let source: ColumnSource = role === "extra" || role === "ignore" ? "none" : "header";
    // A labelled email, phone or zip column whose contents are clearly
    // something else is not trusted.
    const check = CONTENT_CHECKS[role as StandardField];
    if (check && role !== "state" && sampleValues.length >= 3 && matchRatio(sampleValues, check) < 0.5) {
      role = "extra";
      source = "none";
    }
    if (sampleValues.length === 0 && role === "extra") role = "ignore";
    return { header, role, source, lookupBlock: null, secondary: guess.secondary, sample: sampleValues[0] ?? "" };
  });

  // Unlabelled columns: recognise email, phone, zip and state by what is in them.
  for (const field of ["email", "phone", "zip", "state"] as const) {
    if (columns.some((c) => c.role === field)) continue;
    const check = CONTENT_CHECKS[field]!;
    let best: ColumnReading | null = null;
    let bestRatio = 0;
    for (const col of columns) {
      if (col.role !== "extra" || classifyHeader(col.header).role === "ignore") continue;
      const values = samples(rows, col.header);
      if (values.length < 3) continue;
      const ratio = matchRatio(values, check);
      if (ratio > bestRatio) {
        bestRatio = ratio;
        best = col;
      }
    }
    if (best && bestRatio >= 0.8) {
      best.role = field;
      best.source = "contents";
    }
  }

  for (const col of columns) {
    const override = overrides[col.header];
    if (override) {
      col.role = override.role;
      col.source = override.source;
      if (override.source === "manual") col.secondary = false;
    }
  }

  // A prefix group with its own name and its own address or email, in a file
  // that also names the contact elsewhere, is a looked-up block.
  const byPrefix = new Map<string, ColumnReading[]>();
  for (const col of columns) {
    const prefix = headerPrefix(col.header);
    if (!prefix) continue;
    byPrefix.set(prefix, [...(byPrefix.get(prefix) ?? []), col]);
  }
  const lookupBlocks: string[] = [];
  for (const [prefix, group] of byPrefix) {
    const hasOwnName = group.some((c) => c.role === "first_name") && group.some((c) => c.role === "last_name");
    const hasPlace = group.some((c) => PLACE_ROLES.includes(c.role));
    const groupSet = new Set(group);
    const nameElsewhere = columns.some((c) => !groupSet.has(c) && NAME_ROLES.includes(c.role));
    if (hasOwnName && hasPlace && nameElsewhere) {
      lookupBlocks.push(prefix);
      for (const c of group) c.lookupBlock = prefix;
    }
  }
  return { columns, lookupBlocks };
}

const OUT_KEY = (field: StandardField) => `__std_${field}`;
const NOTES_LIMIT = 500;

function firstFilled(row: Record<string, string>, cols: ColumnReading[]): string {
  for (const c of cols) {
    const v = (row[c.header] ?? "").trim();
    if (v) return v;
  }
  return "";
}

export function applyReading(rows: Record<string, string>[], reading: FileReading): ReadingResult {
  const own = (field: StandardField) => reading.columns.filter((c) => c.role === field && !c.lookupBlock);
  const inBlock = (block: string, field: StandardField, secondary = false) =>
    reading.columns.filter((c) => c.lookupBlock === block && c.role === field && c.secondary === secondary);
  const extras = reading.columns.filter((c) => c.role === "extra" && !c.lookupBlock);
  const fields = STANDARD_FIELDS.map((f) => f.key);
  const filled = Object.fromEntries(fields.map((f) => [f, 0])) as Record<StandardField, number>;
  const lookup = { rows: 0, matched: 0, held: 0 };
  const used = new Set<StandardField>();

  const out = rows.map((row) => {
    const next: Record<string, string> = { ...row };
    const values = {} as Record<StandardField, string>;
    for (const f of fields) values[f] = firstFilled(row, own(f));

    let ownFirst = values.first_name;
    let ownLast = values.last_name;
    if (!ownFirst && !ownLast && values.full_name) {
      const parts = values.full_name.trim().split(/\s+/);
      ownFirst = parts[0] ?? "";
      ownLast = parts.length > 1 ? parts[parts.length - 1]! : "";
    }

    for (const block of reading.lookupBlocks) {
      const blockHasData = reading.columns.some((c) => c.lookupBlock === block && (row[c.header] ?? "").trim());
      if (!blockHasData) continue;
      lookup.rows++;
      const matches = (secondary: boolean) =>
        sameLastName(firstFilled(row, inBlock(block, "last_name", secondary)), ownLast) &&
        firstNamesEquivalent(firstFilled(row, inBlock(block, "first_name", secondary)), ownFirst);
      if (!(matches(false) || matches(true))) {
        lookup.held++;
        continue;
      }
      lookup.matched++;
      for (const f of ["address", "address_2", "city", "state", "zip", "email", "phone"] as const) {
        if (!values[f]) values[f] = firstFilled(row, inBlock(block, f));
      }
    }

    const extraNotes = extras
      .map((c) => {
        const v = (row[c.header] ?? "").trim();
        return v && /[A-Za-z]/.test(v) ? `${c.header.trim()}: ${v}` : "";
      })
      .filter(Boolean);
    if (extraNotes.length) {
      values.notes = [values.notes, ...extraNotes].filter(Boolean).join(" | ").slice(0, NOTES_LIMIT);
    }

    for (const f of fields) {
      next[OUT_KEY(f)] = values[f];
      if (values[f]) {
        filled[f]++;
        used.add(f);
      }
    }
    return next;
  });

  const mapping: Record<string, string> = {};
  for (const f of fields) {
    if (!used.has(f)) continue;
    mapping[f] = OUT_KEY(f);
  }
  return { rows: out, mapping, filled, lookup };
}

export const CORE_FIELDS: StandardField[] = ["email", "phone", "address", "city", "state", "zip"];

// Core fields no column feeds yet: the cue to ask the AI about unknown columns.
export function missingCoreFields(reading: FileReading): StandardField[] {
  const roles = new Set(reading.columns.map((c) => c.role));
  const missing: StandardField[] = [];
  if (!roles.has("first_name") && !roles.has("last_name") && !roles.has("full_name")) missing.push("full_name");
  for (const f of CORE_FIELDS) if (!roles.has(f)) missing.push(f);
  return missing;
}

export function unknownColumns(
  reading: FileReading,
  rows: Record<string, string>[],
): { header: string; samples: string[] }[] {
  return reading.columns
    .filter((c) => c.role === "extra" && c.source === "none" && !c.lookupBlock)
    .map((c) => ({ header: c.header, samples: samples(rows, c.header, 5) }));
}

export function isColumnRole(value: unknown): value is ColumnRole {
  return value === "extra" || value === "ignore" || STANDARD_FIELDS.some((f) => f.key === value);
}
