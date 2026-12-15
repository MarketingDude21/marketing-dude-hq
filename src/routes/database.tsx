import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Pencil, Check, X, ArrowRight, Download } from "lucide-react";
import { stepsStillNeeded } from "@/lib/onboarding-steps";
import { AppShell, useOnboardingProgressContext } from "@/components/AppShell";
import {
  getSoiAccess,
  provisionSoiClient,
  provisionSoiClientForAgent,
  listSoiClients,
  listSoiUploads,
  uploadSoiFile,
  deleteSoiUpload,
  resetSoiDatabase,
  processSoiUploads,
  getSoiHubCounts,
  getSoiReviewCandidates,
  getSoiListView,
  setSoiReviewFlag,
  exportSoiList,
  exportSoiListLocal,
  previewDatazappAppend,
  finalizeDatazappAppend,
  previewDatazappEmailList,
  finalizeDatazappEmailList,
  saveAppendDataStaging,
  getAppendDataStaging,
  saveAppendDataCheckedRows,
  clearAppendDataStaging,
  cleanContactRows,
  recoverPhonesFromNotesForClient,
  updateReviewContact,
  resolveSoiClientIdByEmail,
  resolveSoiClientEmail,
  type SoiAccess,
  type ContactCleanupReport,
  type DatazappRowOverride,
} from "@/lib/soi-builder";
import { resolveAgentByEmail } from "@/lib/marketing";
import { getStoredAdminAgent, setStoredAdminAgent } from "@/lib/admin-agent-selection";

export const Route = createFileRoute("/database")({
  head: () => ({
    meta: [
      { title: "Build My Database — Your Marketing Dude" },
      {
        name: "description",
        content: "Clean and segment your contact database into marketing lists.",
      },
      { property: "og:title", content: "Build My Database — Your Marketing Dude" },
      { property: "og:description", content: "Review your contacts and download one final marketing database." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "application-name", content: "Your Marketing Dude",
      },
    ],
  }),
  component: DatabasePage,
});

type ClientOption = { id: string; name: string };

const LIST_LABELS: Record<string, string> = {
  direct_mail: "Full Direct Mail",
  email_phone: "Email + Phone",
  email_list: "Email Only",
  incomplete: "Incomplete",
  nonqualified: "Nonqualified",
  realtor_excluded: "Realtor Excluded",
  business_excluded: "Business Excluded",
};
const HUB_ORDER = [
  "direct_mail",
  "email_phone",
  "email_list",
  "incomplete",
  "nonqualified",
  "realtor_excluded",
  "business_excluded",
] as const;

// Database Breakdown summary cards - separate from LIST_LABELS/HUB_ORDER
// above (those still label each contact's own individual list_assignment for
// the per-row "List" badge on the combined "Your Most Complete Data" review
// step). Mike wants the breakdown itself to show Full Direct Mail and
// Email + Phone combined into one "Complete Data" number, since that matches
// how the review step already treats them as one combined bucket.
// mode picks how the card's number is computed from `lists`' totals and
// `checkedLists`' _checked counts (see getSoiHubCounts): "checked" shows
// checked/total for an opt-IN list (email_list/incomplete - checked = kept);
// "survivors" shows (total - checked)/total for an opt-OUT list (direct_mail/
// email_phone - checked = removed, so survivors are the UNCHECKED ones);
// "none" is just the plain total, no live math. Both live formats give Mike
// real-time transparency on who'll actually make the final list without
// downloading anything.
const BREAKDOWN_CARDS = [
  {
    key: "complete_data",
    label: "Complete Data",
    lists: ["direct_mail", "email_phone"] as const,
    checkedLists: ["direct_mail", "email_phone"] as const,
    mode: "survivors" as const,
  },
  {
    key: "email_list",
    label: "Email Only",
    lists: ["email_list"] as const,
    checkedLists: ["email_list"] as const,
    mode: "checked" as const,
  },
  {
    key: "incomplete",
    label: "Incomplete",
    lists: ["incomplete"] as const,
    checkedLists: ["incomplete"] as const,
    mode: "checked" as const,
  },
  {
    key: "nonqualified",
    label: "Non-qualified",
    lists: ["nonqualified"] as const,
    // 2026-10-15 - Mike: "The No qualifies list needs the ability to be
    // cleaned up too... this is essentially the basis of the final combined
    // lists." Now a reviewable, opt-in list same as Email Only/Incomplete,
    // so its tile shows the live "kept" count instead of just a flat total.
    checkedLists: ["nonqualified"] as const,
    mode: "checked" as const,
  },
  {
    key: "realtor_excluded",
    label: "Realtor Excluded",
    lists: ["realtor_excluded"] as const,
    checkedLists: [] as const,
    mode: "none" as const,
  },
  {
    key: "business_excluded",
    label: "Business Excluded",
    lists: ["business_excluded"] as const,
    checkedLists: [] as const,
    mode: "none" as const,
  },
] as const;

// direct_mail/email_phone: opt-OUT (checking = remove). email_list/incomplete: opt-IN (checking = keep).
// This whole tab bar matches the original SOI Builder app's own review flow
// tab-for-tab: 3 editable review steps, then read-only browsable lists for
// everything else the old app also let you look through (not just download).
const REVIEW_STEPS = [
  {
    key: "complete",
    label: "Your Most Complete Data",
    kind: "review" as const,
    lists: ["direct_mail", "email_phone"] as const,
    optOut: true,
    description:
      "Full addresses, plus everyone with a first name, last name, email, and phone. Check off anyone you don't actually know.",
  },
  {
    key: "email_list",
    label: "Email List",
    kind: "review" as const,
    lists: ["email_list"] as const,
    optOut: false,
    description: "Everyone else with a usable email. Check off anyone you actually know and want to keep.",
  },
  {
    key: "incomplete",
    label: "Incomplete",
    kind: "review" as const,
    lists: ["incomplete"] as const,
    optOut: false,
    description: "Missing enough info to sort automatically. Check off anyone you actually know and want to keep.",
  },
  {
    key: "nonqualified",
    label: "Non-qualified",
    // 2026-10-15 - was a read-only "view" step; Mike asked for this to be
    // cleanable "the same process as email list clean up," since it's part
    // of the basis for the final combined list. Opt-IN, same as Email
    // List/Incomplete: didn't qualify automatically for another list
    // doesn't mean Mike doesn't actually want them.
    kind: "review" as const,
    lists: ["nonqualified"] as const,
    optOut: false,
    description:
      "Didn't qualify automatically for any other list. Check off anyone you actually know and want to keep.",
  },
  {
    key: "final_full_contact",
    label: "Final Combined List",
    kind: "view" as const,
    description: "All kept contacts combined, including those with missing data.",
  },
] as const;

// Big on-screen headline + a short instructional subheadline for the 3
// editable review steps only (not the read-only browsable views) - matches
// the old app's own "who don't you know on this list" framing, exact copy
// from Mike. Kept as a separate lookup rather than extra fields on
// REVIEW_STEPS above so that array's per-entry shape doesn't need to change.
// Mike's said a short how-to video will eventually go in this same spot too -
// nothing to build for that yet, just keep this location in mind.
const STEP_COPY: Partial<Record<(typeof REVIEW_STEPS)[number]["key"], { headline: string; subheadline: string }>> = {
  complete: {
    headline: "Who Don't You Want To Market To On This List?",
    subheadline:
      "Is there anyone on this list you don't know, like, trust, or want to see your content? This list should be comprised of past clients, family, friends, and anyone whom you'd expect to hire you when moving or refer you to a friend.",
  },
  email_list: {
    headline: "Who Should Receive Your Content?",
    subheadline:
      "Is there anyone on this list that you want to see your content? Place a check next to anyone you want to add to your marketing lists. This list should be comprised of current leads, past clients, family, friends, and anyone whom you'd expect to hire you when moving or refer you to a friend.",
  },
  incomplete: {
    headline: "Who Should Receive Your Content?",
    subheadline:
      "Is there anyone on this list that you want to see your content? Place a check next to anyone you want to add to your marketing lists. This list should be comprised of current leads, past clients, family, friends, and anyone whom you'd expect to hire you when moving or refer you to a friend.",
  },
  // 2026-10-15 - same opt-in review as Email List/Incomplete above, just
  // worded for a list that didn't qualify automatically rather than one
  // that's simply missing data.
  nonqualified: {
    headline: "Who Should Receive Your Content?",
    subheadline:
      "These didn't qualify automatically for any other list. Is there anyone here you still want to see your content? Place a check next to anyone you want to add to your marketing lists - this becomes part of the basis for your final combined list, same as Email List and Incomplete.",
  },
};

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-3xl border border-border bg-glass p-6 backdrop-blur-2xl ${className}`}>{children}</div>
  );
}

function Button({
  children,
  onClick,
  variant = "primary",
  disabled,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "danger";
  disabled?: boolean;
}) {
  const styles =
    variant === "primary"
      ? "bg-primary text-primary-foreground shadow-lg shadow-primary/30 hover:-translate-y-0.5"
      : variant === "danger"
        ? "border border-destructive/40 text-destructive hover:bg-destructive/10"
        : "border border-border bg-glass hover:bg-secondary";
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`rounded-full px-5 py-2 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${styles}`}
    >
      {children}
    </button>
  );
}

// Shared inline-edit pieces for every review table in this file (the main
// Review tab, the Final Combined List's Needs Data table, and both Append
// Data stages) - added 2026-11-05 per Mike: "Add an edit feature on all
// screens that have data displayed like this so that if there is an error
// uploaded we can easily click edit and fix it vs having to download it or
// fix later... Add a pencil icon next to the Keep check box im thinking.
// People know how that works already." Each table still owns its own
// editing state and save logic (they save to genuinely different places -
// a real contact record on two of them, a client-side override on the
// other two - see updateReviewContact and DatazappRowOverride in
// soi-builder.ts for why), but they all look and behave the same way.
function EditIconButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Edit this row"
      aria-label="Edit this row"
      className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
    >
      <Pencil size={14} />
    </button>
  );
}

function SaveCancelIconButtons({
  onSave,
  onCancel,
  saving,
}: {
  onSave: () => void;
  onCancel: () => void;
  saving?: boolean;
}) {
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={onSave}
        disabled={saving}
        title="Save"
        aria-label="Save"
        className="rounded-full p-1 text-primary transition-colors hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Check size={14} />
      </button>
      <button
        type="button"
        onClick={onCancel}
        disabled={saving}
        title="Cancel"
        aria-label="Cancel"
        className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-50"
      >
        <X size={14} />
      </button>
    </div>
  );
}

function EditableTextCell({
  value,
  editing,
  draftValue,
  onDraftChange,
  title,
}: {
  value: React.ReactNode;
  editing: boolean;
  draftValue: string;
  onDraftChange: (v: string) => void;
  title?: string;
}) {
  if (editing) {
    return (
      <input
        value={draftValue}
        onChange={(e) => onDraftChange(e.target.value)}
        className="w-full min-w-24 rounded-lg border border-border bg-background px-2 py-1 text-sm outline-none ring-ring transition focus:ring-2"
      />
    );
  }
  return <span title={title}>{value}</span>;
}

// Object.fromEntries(aMap) types its result as Record<string, V>, not
// Record<number, V>, which the two Append Data finalize server functions'
// `overrides` param expects (keyed by rowIndex) - this builds the same
// object with the right type instead of fighting that mismatch at every
// call site.
function overridesToRecord(map: Map<number, DatazappRowOverride>): Record<number, DatazappRowOverride> {
  const out: Record<number, DatazappRowOverride> = {};
  for (const [rowIndex, value] of map) out[rowIndex] = value;
  return out;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      resolve(result.split(",")[1] ?? "");
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// Excel/ODS/TSV support: SheetJS is loaded from a CDN at runtime instead of
// an npm dependency, so this works the moment the file is pasted in — no
// separate "add a package" step in Lovable needed. Cached after the first
// load so picking a second spreadsheet file in the same session doesn't
// re-fetch it. Typed as `any` on purpose: it's a runtime-loaded module a
// build-time type checker can never see a declaration for.
let sheetJsPromise: Promise<any> | null = null;
async function loadSheetJs(): Promise<any> {
  if (!sheetJsPromise) {
    // @ts-expect-error — CDN URL module specifier, not resolvable at build time.
    sheetJsPromise = import(/* @vite-ignore */ "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm");
  }
  return sheetJsPromise;
}

// Fixed 2026-12-01 off Mike's real "Alex Tuccio full DB" export: that file
// has a title row ("Alex Tuccio full DB (3)," blank everywhere else) sitting
// ABOVE its real column headers (ClientID, First Name, ..., Address, City,
// State, Zip Code, ...), which is a real shape a spreadsheet export can have
// (a sheet title merged across row 1, headers starting on row 2). The old
// code below always called sheet_to_json with no header option, which
// unconditionally treats row 1 as the header row with no way to tell it
// otherwise — on a file shaped like this, every real header ends up as a
// stray VALUE sitting under a meaningless "__EMPTY_5"-style placeholder
// name instead of becoming a usable column name, so guessColumnMapping
// below never finds an "Address" (or City/State/Zip/Phone/anything) header
// to match against — not "doesn't recognize the spelling," genuinely
// invisible. That's exactly why "direct mail addresses are not appearing":
// the data was always in the file, the upload tool just never found the
// column it was sitting in. Fixed by reading the sheet as plain rows-of-
// cells first, scoring each of the first few rows against the same alias
// lists guessColumnMapping already uses, and using whichever row actually
// looks like a real header row — see findHeaderRowIndex below.
async function parseSpreadsheet(file: File): Promise<{ headers: string[]; rows: Record<string, string>[] }> {
  const XLSX = await loadSheetJs();
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const firstSheetName: string | undefined = workbook.SheetNames[0];
  if (!firstSheetName) return { headers: [], rows: [] };
  const sheet = workbook.Sheets[firstSheetName];
  const rawRows: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  if (!rawRows.length) return { headers: [], rows: [] };
  const headerIdx = findHeaderRowIndex(rawRows);
  const headers = uniqueHeaderNames((rawRows[headerIdx] ?? []).map((h) => String(h ?? "").trim()));
  const rows = rawRows.slice(headerIdx + 1).map((rawRow) => {
    const out: Record<string, string> = {};
    headers.forEach((h, i) => {
      const v = rawRow[i];
      out[h] = v === null || v === undefined ? "" : String(v);
    });
    return out;
  });
  return { headers, rows };
}

// Scores each of a sheet's first few rows against the SAME alias lists
// guessColumnMapping (below) already matches real headers against, and
// returns whichever row looks most like a genuine header row — a real
// header row like "ClientID, First Name, Last Name, ..., Address, City,
// State, Zip Code, ..." matches several aliases at once, while a title row
// (one cell of free text, everything else blank) matches none. Needs at
// least 2 recognized headers AND a strictly better score than row 1 before
// overriding it, so every file that already worked (header already on row
// 1, the normal case) is never second-guessed — this only kicks in for a
// file that scores worse on row 1 than some row below it.
function findHeaderRowIndex(rawRows: unknown[][]): number {
  const scoreRow = (row: unknown[]): number => {
    let score = 0;
    for (const cell of row) {
      const normalized = normalizeHeader(String(cell ?? ""));
      if (!normalized) continue;
      if (Object.values(MAPPING_ALIASES).some((aliases) => aliases.includes(normalized))) score++;
    }
    return score;
  };
  const limit = Math.min(rawRows.length, 10);
  let bestIdx = 0;
  let bestScore = scoreRow(rawRows[0] ?? []);
  for (let i = 1; i < limit; i++) {
    const score = scoreRow(rawRows[i] ?? []);
    if (score >= 2 && score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

// A blank header cell (common past the last real column, or a merged title
// row's empty neighbors) or two columns sharing the same name would
// otherwise collide into the same object key and silently drop data — gives
// every column a distinct, non-empty name instead.
function uniqueHeaderNames(raw: string[]): string[] {
  const seen = new Map<string, number>();
  return raw.map((h, i) => {
    const base = h || `Column ${i + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base} (${count + 1})`;
  });
}

function parseCsv(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((l) => l.length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };
  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        out.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  };
  const headers = splitLine(lines[0] ?? "").map((h) => h.trim());
  const rows = lines.slice(1).map((line) => {
    const cells = splitLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => (row[h] = cells[i] ?? ""));
    return row;
  });
  return { headers, rows };
}

const MAPPING_FIELDS = [
  { key: "first_name", label: "First name" },
  { key: "last_name", label: "Last name" },
  { key: "full_name", label: "Full name (if no separate first/last)" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "address", label: "Address" },
  { key: "address_2", label: "Address 2" },
  { key: "city", label: "City" },
  { key: "state", label: "State" },
  { key: "zip", label: "Zip" },
  { key: "notes", label: "Notes" },
] as const;

// Recognized header spellings per field, so a normal CRM export (WiseAgent,
// Follow Up Boss, a phone contacts export, etc.) maps itself automatically
// instead of making the person pick every dropdown by hand. Anything that
// doesn't match one of these still shows up as "— none —" for a manual pick
// — this only fills in the obvious ones, it never guesses wrong silently
// because the dropdowns stay fully visible and editable either way.
const MAPPING_ALIASES: Record<string, string[]> = {
  first_name: ["first name", "firstname", "first", "fname", "given name"],
  last_name: ["last name", "lastname", "last", "lname", "surname", "family name"],
  full_name: ["full name", "fullname", "name", "contact name", "display name"],
  // "consolidated email"/"consolidated phone" are synthetic columns this
  // file builds itself (see consolidateMultiColumn below) - never a real
  // header from a file, always matched last since nothing a real export
  // would use normalizes to those exact words.
  email: ["email", "e mail", "email address", "e mail address", "primary email", "emails", "consolidated email"],
  phone: [
    "phone",
    "phone number",
    "cell",
    "cell phone",
    "mobile",
    "mobile phone",
    "home phone",
    "primary phone",
    "telephone",
    "phones",
    "consolidated phone",
  ],
  address: ["address", "address 1", "street address", "address line 1", "mailing address", "street"],
  address_2: ["address 2", "address line 2", "apt", "unit", "suite"],
  city: ["city", "town"],
  state: ["state", "st", "province"],
  zip: ["zip", "zip code", "zipcode", "postal code"],
  notes: ["notes", "note", "comments", "comment"],
};

function normalizeHeader(header: string): string {
  return header
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Fix, 2026-12-01 - Mike uploaded a real export (ClientID, First Name,
// ..., "Home Street", "Home City", "Home State", "Home Postal Code", ...)
// where every one of those is obviously an address/city/state/zip column
// to a person looking at it, but none of them exact-matched MAPPING_ALIASES
// above, so they were silently dropped. His own words: "we don't know
// where people are going to export their contacts from... it's going to
// be very hard for us to get every single upload to have the proper
// fields... the system needs to be able to read the data regardless of
// what the header says." Hand-adding "home street" as a one-off alias
// would "fix" this one file and nothing else - the next CRM's "Work
// Address" or "Mailing City" would hit the exact same wall. These two
// helpers are the general fix instead of another one-off: one strips a
// common qualifier word off either end of a header before re-trying the
// exact match (catches almost any "<Qualifier> <Field>" export), the
// other looks at the actual VALUES in a still-unmatched column, for only
// the fields where real data has a distinctive, checkable shape.
const HEADER_QUALIFIER_WORDS = [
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
];

// "home city" -> try "home city" first (unchanged behavior), then "city".
// Only strips ONE qualifier word, and only from an edge, so this stays a
// narrow, predictable rule rather than a fuzzy one that could match the
// wrong thing - "city" alone or "home" alone are left as nothing-to-strip.
function headerMatchCandidates(normalized: string): string[] {
  const words = normalized.split(" ").filter(Boolean);
  if (words.length < 2) return [normalized];
  const candidates = [normalized];
  if (HEADER_QUALIFIER_WORDS.includes(words[0]!)) candidates.push(words.slice(1).join(" "));
  if (HEADER_QUALIFIER_WORDS.includes(words[words.length - 1]!)) candidates.push(words.slice(0, -1).join(" "));
  return candidates;
}

function guessColumnMapping(headers: string[]): Record<string, string> {
  const guessed: Record<string, string> = {};
  const claimed = new Set<string>();
  // Pass 1 - exact alias match, unchanged from before this fix. Any file
  // that already mapped correctly keeps mapping exactly the same way.
  for (const field of MAPPING_FIELDS) {
    const aliases = MAPPING_ALIASES[field.key] ?? [];
    const match = headers.find((h) => !claimed.has(h) && aliases.includes(normalizeHeader(h)));
    if (match) {
      guessed[field.key] = match;
      claimed.add(match);
    }
  }
  // Pass 2 - qualifier-stripped match, only for fields pass 1 left empty
  // and headers pass 1 didn't already use. This is what catches "Home
  // Street"/"Home City"/"Home State"/"Home Postal Code" and the same
  // pattern from any other export.
  for (const field of MAPPING_FIELDS) {
    if (guessed[field.key]) continue;
    const aliases = MAPPING_ALIASES[field.key] ?? [];
    const match = headers.find(
      (h) => !claimed.has(h) && headerMatchCandidates(normalizeHeader(h)).some((c) => aliases.includes(c)),
    );
    if (match) {
      guessed[field.key] = match;
      claimed.add(match);
    }
  }
  return guessed;
}

const US_STATE_ABBREVIATIONS = new Set([
  "al",
  "ak",
  "az",
  "ar",
  "ca",
  "co",
  "ct",
  "de",
  "fl",
  "ga",
  "hi",
  "id",
  "il",
  "in",
  "ia",
  "ks",
  "ky",
  "la",
  "me",
  "md",
  "ma",
  "mi",
  "mn",
  "ms",
  "mo",
  "mt",
  "ne",
  "nv",
  "nh",
  "nj",
  "nm",
  "ny",
  "nc",
  "nd",
  "oh",
  "ok",
  "or",
  "pa",
  "ri",
  "sc",
  "sd",
  "tn",
  "tx",
  "ut",
  "vt",
  "va",
  "wa",
  "wv",
  "wi",
  "wy",
  "dc",
]);

// Second safety net, for a header with no recognizable name at all (a
// generic export tool's own made-up label, a truncated column, etc.).
// Looks at a sample of the ACTUAL VALUES in any column neither pass above
// claimed, and checks whether they look like a real email / phone / zip /
// state. Deliberately restricted to these 4 fields - their values have a
// distinctive, checkable shape. Name/address/city are free text with no
// reliable shape to detect from content alone, and guessing wrong there
// would silently put the WRONG data in a field, which is worse than
// leaving it unmapped - so this never touches those.
const CONTENT_DETECTORS: Record<string, (v: string) => boolean> = {
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
  phone: (v) => /\d/.test(v) && v.replace(/\D/g, "").length >= 7 && v.replace(/\D/g, "").length <= 15,
  zip: (v) => /^\d{5}(-\d{4})?$/.test(v.trim()),
  state: (v) => US_STATE_ABBREVIATIONS.has(v.trim().toLowerCase()),
};

function sampleNonBlank(rows: Record<string, string>[], header: string, max = 25): string[] {
  const out: string[] = [];
  for (const row of rows) {
    const v = (row[header] ?? "").trim();
    if (v) out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

function fillUnmappedFieldsByContent(
  mapping: Record<string, string>,
  headers: string[],
  rows: Record<string, string>[],
): Record<string, string> {
  const claimed = new Set(Object.values(mapping));
  const next = { ...mapping };
  for (const field of Object.keys(CONTENT_DETECTORS)) {
    if (next[field]) continue;
    const detector = CONTENT_DETECTORS[field]!;
    let bestHeader: string | null = null;
    let bestRatio = 0;
    for (const h of headers) {
      if (claimed.has(h)) continue;
      const samples = sampleNonBlank(rows, h);
      if (samples.length < 3) continue;
      const matchCount = samples.filter(detector).length;
      const ratio = matchCount / samples.length;
      if (ratio > bestRatio) {
        bestRatio = ratio;
        bestHeader = h;
      }
    }
    // Requires a strong majority (at least 4 of 5 sampled values), not
    // just a coincidental couple - a column that's actually something
    // else essentially never clears this bar by accident.
    if (bestHeader && bestRatio >= 0.8) {
      next[field] = bestHeader;
      claimed.add(bestHeader);
    }
  }
  return next;
}

// Visibility fix, 2026-12-01 - per Mike: "a lot of oversight, a lot of
// mismanagement" is his worry about header names he can't control. This
// upload has never had any screen showing what got mapped to what (see
// uploadOneFile's own comment where guessColumnMapping is called: no
// manual mapping step exists), so there was no way to even notice a miss
// without opening the imported contacts by hand. This turns the mapping
// result into one short, honest line added to the per-file summary -
// what WAS recognized, and, just as importantly, which core field (name,
// email, phone, address) came up with nothing, so a miss is visible right
// under the file name instead of silent.
const CORE_FIELD_LABELS: Record<string, string> = {
  email: "email",
  phone: "phone",
  address: "address",
  city: "city",
  state: "state",
  zip: "zip",
};

function summarizeFieldMapping(mapping: Record<string, string>): string | null {
  const found: string[] = [];
  const hasName = Boolean(mapping["first_name"] || mapping["last_name"] || mapping["full_name"]);
  if (hasName) found.push("name");
  for (const key of ["email", "phone", "address", "city", "state", "zip"]) {
    if (mapping[key]) found.push(CORE_FIELD_LABELS[key]!);
  }
  const missing: string[] = [];
  if (!hasName) missing.push("name");
  if (!mapping["email"]) missing.push("email");
  if (!mapping["phone"]) missing.push("phone");
  if (!mapping["address"]) missing.push("address");
  if (!missing.length) return null;
  return `Heads up: couldn't find a ${missing.join("/")} column in this file (recognized: ${found.join(", ") || "nothing standard"})`;
}

// Bug fix, 2026-10-15 - Mike uploaded a real contacts export with "Phone 1,
// Phone 2, Phone 3... Email 1, Email 2..." columns (a very common shape -
// this is exactly what a phone/address-book contacts export looks like) and
// got NOTHING mapped for phone or email at all: guessColumnMapping's alias
// lists above only had plain, un-numbered spellings ("phone", "cell",
// "email", etc.), so "Phone 1" normalized to "phone 1" and matched nothing.
// His own words: "I believe its becasue it says Phone 1, Phone 2,... you
// need to be smarter than that an know thats their phone number. We could
// have lost all that data which is how i got the appended list" - meaning
// this is very plausibly why a real chunk of his contacts needed a DataZapp
// append in the first place, when the actual phone number was sitting right
// there in his own original file the entire time.
//
// Goes one step further than just recognizing "Phone 1" as a phone column,
// too: `contacts` only has ONE phone field and ONE email field, but a file
// like this can have SEVERAL phone-ish or email-ish columns at once (Phone
// 1 through 6 in Mike's exact file) - picking only the first one by header
// order (which is all the old single-header-per-field mapping could ever
// do, even once it recognized a column) still silently drops data whenever
// THAT column happens to be blank for a given row but a sibling column
// isn't. So this looks at every column that looks like a phone (or email)
// column - an exact alias match, OR "<alias> <number>" - and builds one new
// column per row from the first non-blank value across all of them. That
// new column is what actually gets mapped to the phone/email field -
// guessColumnMapping above never sees the original numbered columns at all
// once this runs (see consolidateMultiColumn's own comment for why that
// matters), so there's no ambiguity about which one wins.
function looksLikeAliasColumn(header: string, aliases: string[]): boolean {
  const n = normalizeHeader(header);
  return aliases.some((alias) => {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return n === alias || new RegExp(`^${escaped}\\s*\\d+$`).test(n);
  });
}

function consolidateMultiColumn(
  rows: Record<string, string>[],
  headers: string[],
  aliases: string[],
  outKey: string,
): string[] {
  const cols = headers.filter((h) => looksLikeAliasColumn(h, aliases));
  if (cols.length === 0) return headers;
  for (const row of rows) {
    row[outKey] = cols.map((c) => (row[c] ?? "").trim()).find((v) => v) ?? "";
  }
  // Drop the original phone/email-ish columns from what guessColumnMapping
  // gets to see - otherwise it could grab whichever original column happens
  // to come first in the file (an exact, already-recognized alias like
  // "Cell" sitting next to "Phone 1", say) even when THAT one is blank for a
  // row and a sibling column has the real value. Only this new consolidated
  // column is left for the phone/email field to match.
  const colSet = new Set(cols);
  return [...headers.filter((h) => !colSet.has(h)), outKey];
}

function DatabasePage() {
  // Added 2026-12-10 per Mike's real-order correction — Build Your Database
  // is Step 4 now, for real, not just by label: it stays locked for an
  // individual agent (access.role === "client" below) until Step 3 (Create
  // your first month's content) is actually done, using the same
  // contentCreated signal start-here.tsx shows. A team member (dude/admin)
  // is never "an agent" to useOnboardingProgress, so they always get the
  // unlocked default and bypass this entirely, same as every other gate in
  // this app.
  const [access, setAccess] = useState<SoiAccess | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [selected, setSelected] = useState<ClientOption | null>(null);
  // Added 2026-12-02 per Mike, re: Pamala Spivey — "I cannot access her
  // database when I click on it it doesnt show he has an account." Holds
  // whoever's picked on the main dashboard side (Start Here/the agent
  // pickers) when THIS SCREEN'S reconciliation (right below) can't find a
  // matching client for them — i.e., they've never personally opened Build
  // My Database under their own login, so no record was ever auto-created
  // for them, and Mike had no way to fix that from his side until now.
  const [missingStoredAgent, setMissingStoredAgent] = useState<{ name: string; email: string } | null>(null);
  const [provisioning, setProvisioning] = useState(false);
  const [provisionError, setProvisionError] = useState<string | null>(null);

  // Added 2026-11-27 per Mike: picking an agent on the main dashboard side
  // (Monthly Marketing/My Brand/Start Here, which already share a
  // sessionStorage selection — see admin-agent-selection.ts) should carry
  // over here too, not land back on "Choose a client" every time — he hit
  // this exact thing clicking Start Here's own "Build Your Database" step.
  // Wraps setSelected so picking (or clearing) a client here also updates
  // that same shared slot, resolving the client's email to the matching
  // `agents` row over there first (see resolveSoiClientEmail /
  // resolveAgentByEmail) since the 2 systems have no id in common.
  function selectClient(client: ClientOption | null) {
    setSelected(client);
    if (!client) {
      setStoredAdminAgent(null);
      return;
    }
    resolveSoiClientEmail({ data: { clientId: client.id } })
      .then(({ email }) => {
        if (!email) return;
        return resolveAgentByEmail({ data: { email } }).then((agent) => {
          if (agent) setStoredAdminAgent({ id: agent.id, name: agent.name, email: agent.email });
        });
      })
      .catch(() => {
        // Non-fatal — worst case this pick just doesn't carry over to the
        // other pages, same as before this feature existed.
      });
  }

  // Added 2026-12-02, see missingStoredAgent above — does exactly what
  // someone's own first visit here would have done automatically
  // (provisionSoiClient), just triggered by Mike on their behalf via the
  // new team-only provisionSoiClientForAgent instead of waiting on them to
  // personally log in and open this page themselves first.
  async function setUpMissingAgent() {
    if (!missingStoredAgent) return;
    setProvisioning(true);
    setProvisionError(null);
    try {
      const { clientId, clientName } = await provisionSoiClientForAgent({
        data: { email: missingStoredAgent.email, name: missingStoredAgent.name },
      });
      const newClient = { id: clientId, name: clientName };
      setClients((cur) => (cur.some((c) => c.id === clientId) ? cur : [...cur, newClient]));
      setMissingStoredAgent(null);
      selectClient(newClient);
    } catch (e) {
      setProvisionError(e instanceof Error ? e.message : String(e));
    } finally {
      setProvisioning(false);
    }
  }

  useEffect(() => {
    getSoiAccess()
      .then(async (a) => {
        // First time anyone new opens this: auto-create their Build My
        // Database client record right here, instead of showing a "not set
        // up yet" message and waiting on a team member to do it by hand.
        // Signing into the dashboard is the onboarding step now.
        const resolved = a.role === "none" ? await provisionSoiClient() : a;
        setAccess(resolved);
        if (resolved.role === "team") {
          const list = await listSoiClients();
          const mapped = list.map((c) => ({ id: c.id, name: c.name }));
          setClients(mapped);
          // Reconcile against whoever's selected on the main dashboard
          // side, if anyone — see the comment on selectClient above.
          const stored = getStoredAdminAgent();
          if (stored?.email) {
            try {
              const { clientId } = await resolveSoiClientIdByEmail({ data: { email: stored.email } });
              const match = clientId ? mapped.find((c) => c.id === clientId) : undefined;
              if (match) {
                setSelected(match);
              } else {
                // They're selected elsewhere in the app, but Build My
                // Database has never heard of them — show the "set up for
                // them" offer below instead of just leaving them invisible.
                setMissingStoredAgent({ name: stored.name, email: stored.email });
              }
            } catch {
              // Non-fatal — just shows the picker, same as before this
              // feature existed.
            }
          }
        } else if (resolved.role === "client") {
          setSelected({ id: resolved.clientId, name: resolved.clientName });
        }
      })
      .catch((e) => setAccessError(e instanceof Error ? e.message : String(e)));
  }, []);

  if (accessError) {
    return (
      <AppShell>
        <PageHeader />
        <Card className="mt-5">
          <p className="text-sm text-destructive">{accessError}</p>
        </Card>
      </AppShell>
    );
  }

  if (!access) {
    return (
      <AppShell>
        <PageHeader />
        <Card className="mt-5">
          <p className="text-sm text-muted-foreground">Loading…</p>
        </Card>
      </AppShell>
    );
  }

  if (access.role === "none") {
    return (
      <AppShell>
        <PageHeader />
        <Card className="mt-5">
          <p className="text-sm text-muted-foreground">
            We couldn't set up your Build My Database account automatically. Refresh and try again, or ask your team to
            check your access.
          </p>
        </Card>
      </AppShell>
    );
  }

  if (access.role === "team" && !selected) {
    return (
      <AppShell>
        <PageHeader />
        <Card className="mt-5">
          <h2 className="font-display text-lg font-semibold">Choose a client</h2>
          {/* Added 2026-12-02 per Mike, re: Pamala Spivey not appearing here
              — see missingStoredAgent above for the root cause. Only shows
              when someone's picked elsewhere in the app but has never
              personally opened Build My Database, so there was never a
              record for them to show up as. */}
          {missingStoredAgent && (
            <div className="mt-3 rounded-xl border border-primary/40 bg-primary/5 p-3">
              <p className="text-sm">
                <strong>{missingStoredAgent.name}</strong> is selected elsewhere in the app, but they've never
                personally opened Build My Database yet, so there's nothing here for them.
              </p>
              {provisionError && <p className="mt-1 text-xs text-destructive">{provisionError}</p>}
              <button
                onClick={setUpMissingAgent}
                disabled={provisioning}
                className="mt-2 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-60"
              >
                {provisioning ? "Setting up…" : `Set up Build My Database for ${missingStoredAgent.name}`}
              </button>
            </div>
          )}
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {clients.map((c) => (
              <button
                key={c.id}
                onClick={() => selectClient(c)}
                className="rounded-2xl border border-border bg-glass px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-secondary"
              >
                {c.name}
              </button>
            ))}
            {clients.length === 0 && <p className="text-sm text-muted-foreground">No clients yet.</p>}
          </div>
        </Card>
      </AppShell>
    );
  }

  if (!selected) return null;

  return (
    <AppShell>
      <PageHeader
        clientName={selected.name}
        onChangeClient={access.role === "team" ? () => selectClient(null) : undefined}
      />
      <FirstContentGuard isClient={access.role === "client"}>
        <Workspace clientId={selected.id} clientName={selected.name} />
      </FirstContentGuard>
    </AppShell>
  );
}

// Step 4 of Start Here. Rendered inside AppShell so it reads the progress
// AppShell actually fetched; read above AppShell it only ever saw the
// unlocked default, so the lock never applied. The team is never locked, and
// a failed check leaves the page open.
function FirstContentGuard({ isClient, children }: { isClient: boolean; children: React.ReactNode }) {
  const { progress, ready } = useOnboardingProgressContext();
  if (!isClient) return <>{children}</>;
  if (!ready) {
    return (
      <Card className="mt-5">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </Card>
    );
  }
  if (stepsStillNeeded(progress, "content").length === 0) return <>{children}</>;
  return (
    <Card className="mt-5">
      <h2 className="font-display text-lg font-semibold">Finish onboarding first</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Build Your Database unlocks once your first month's content has been created — see Start Here for exactly where
        you stand.
      </p>
      <Link
        to="/start-here"
        className="mt-4 inline-block rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition-transform hover:-translate-y-0.5"
      >
        Go to Start Here
      </Link>
    </Card>
  );
}

function PageHeader({
  clientName,
  onChangeClient,
}: {
  clientName?: string | undefined;
  onChangeClient?: (() => void) | undefined;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Build My Database</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {clientName ? `Working on: ${clientName}` : "Clean and segment your contacts into marketing lists."}
        </p>
      </div>
      {onChangeClient && (
        <Button variant="secondary" onClick={onChangeClient}>
          Change client
        </Button>
      )}
    </div>
  );
}

// The full report handed back by processSoiUploads - raw/unique counts and a
// dedupe/address/borderline breakdown, straight from the real process-upload
// Edge Function. Pulled from processSoiUploads's own return type (rather than
// hand-duplicated) so it can never drift out of sync with what it returns.
type ProcessReport = Awaited<ReturnType<typeof processSoiUploads>>;

function Workspace({ clientId, clientName }: { clientId: string; clientName: string }) {
  // Upload / Review / Append Data / Export. "Append Data" added 2026-10-15
  // per Mike's request, after a round of real-world DataZapp append files -
  // its own second-round upload step for a file that gets matched/merged
  // straight into contacts already sitting in this client's database,
  // rather than treated like a normal new list (see soi-builder.ts's
  // DataZapp-append section for why that has to be a different code path
  // from the Upload tab below). Sits after Review/Final Combined List and
  // before Export, since it only makes sense once a client's been through a
  // first round already and DataZapp's reply is in hand.
  const [tab, setTab] = useState<"upload" | "review" | "append" | "export">("upload");
  // The most recent Process run's report (raw/unique/dedupe counts) - lives
  // here so it survives switching from Upload to Review right after
  // processing, without needing to persist it anywhere server-side.
  const [lastProcessReport, setLastProcessReport] = useState<ProcessReport | null>(null);
  // Bug fix, 2026-10-15 - Mike: "I did a reset and the append data was still
  // there, that should reset too." resetSoiDatabase itself was already
  // correct (it does wipe the append-data staging blob and every contact,
  // including anything just written by "appended_full_data"/"appended_email")
  // - the real bug was that AppendDataTab is a normal React component that
  // only ever loads its own state ONCE, on mount (the staging-restore effect,
  // plus whatever Stage 1/Stage 2 result is already sitting in its state from
  // the session). Resetting the database from the Upload tab had no way to
  // tell an already-mounted AppendDataTab (or ExportTab) "your in-memory
  // state is stale now, throw it away" - so if Mike reset without leaving
  // the Append Data tab, or came back to it, it kept showing (and could even
  // re-download) the exact pre-reset result, which is also the likely
  // explanation for "Marketable file on appended full data is empty but it
  // does download on append data screen": the download that still worked was
  // reading stale component state, not the database, while the Export tab's
  // button correctly queried the now-actually-empty database. Bumping this
  // counter on every successful reset and using it as those tabs' React
  // `key` forces a full, clean remount - the same effect as a page reload,
  // but scoped to just those two tabs.
  const [resetCounter, setResetCounter] = useState(0);
  return (
    <div className="mt-5">
      <div className="flex flex-wrap gap-1 rounded-full border border-border bg-card p-2 backdrop-blur-xl w-fit">
        {(["upload", "review", "append", "export"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            aria-pressed={tab === t}
            className={`rounded-xl border-2 px-5 py-3 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring ${
              tab === t ? "border-primary bg-primary text-primary-foreground" : "border-border bg-secondary text-foreground hover:border-primary"
            }`}
          >
            {t === "upload" ? "Upload" : t === "review" ? "Review" : t === "append" ? "Append Data" : "Export"}
          </button>
        ))}
      </div>
      <div className="mt-5">
        {tab === "upload" && (
          <UploadTab
            clientId={clientId}
            clientName={clientName}
            onProcessed={() => setTab("review")}
            onReport={setLastProcessReport}
            onReset={() => {
              setLastProcessReport(null);
              setResetCounter((n) => n + 1);
            }}
          />
        )}
        {tab === "review" && (
          <ReviewTab
            key={resetCounter}
            clientId={clientId}
            clientName={clientName}
            lastProcessReport={lastProcessReport}
            onExport={() => setTab("export")}
          />
        )}
        {tab === "append" && <AppendDataTab key={resetCounter} clientId={clientId} clientName={clientName} />}
        {tab === "export" && <ExportTab key={resetCounter} clientId={clientId} clientName={clientName} />}
      </div>
    </div>
  );
}

// Formats SheetJS can read directly, browser-side, with no server round trip.
const SPREADSHEET_EXTENSIONS = [".xlsx", ".xls", ".xlsm", ".xlsb", ".ods", ".tsv"];

type BatchItem = {
  file: File;
  status: "pending" | "uploading" | "done" | "error" | "needs_conversion";
  error?: string;
  cleanupSummary?: string;
};

// Bug fix, 2026-11-05 - Mike hit "StorageApiError: Invalid key" trying to
// upload a real Gmail contacts export named "Gmail sweep - Jan 2024-Oct
// 2026 • Review & Duplicates (1).xlsx" - the bullet character (and likely
// any other non-ASCII punctuation) breaks whatever builds the Storage
// object key over in the separate SOI Builder backend, which isn't
// reachable from here to fix directly. Sanitized defensively on this side
// instead: strip anything that isn't a plain ASCII filename character
// before fileName/sourceLabel are ever sent, so a messy real-world
// filename (smart quotes, bullets, emoji, stray symbols) can never trip
// this again, regardless of what the remote key-builder does internally.
function sanitizeStorageFileName(name: string): string {
  const dotIdx = name.lastIndexOf(".");
  const base = dotIdx > 0 ? name.slice(0, dotIdx) : name;
  const ext = dotIdx > 0 ? name.slice(dotIdx) : "";
  const cleanedBase = base
    .replace(/[^\x20-\x7E]/g, "") // strip non-ASCII (bullets, smart quotes, emoji, etc.)
    .replace(/[^A-Za-z0-9 ._()-]/g, "-") // swap remaining unsafe punctuation (&, :, /, etc.)
    .replace(/\s+/g, " ")
    .trim();
  const cleanedExt = ext.replace(/[^A-Za-z0-9.]/g, "");
  return `${cleanedBase || "upload"}${cleanedExt}`;
}

// Turns a ContactCleanupReport into the one-line "what changed" summary
// shown under each uploaded file - Mike's call (see the cleanContactRows
// comment in soi-builder.ts for the full reasoning) was a short summary
// rather than nothing at all or a full row-by-row review.
function formatCleanupSummary(report: ContactCleanupReport): string | null {
  const parts: string[] = [];
  if (report.namesCleaned > 0) parts.push(`${report.namesCleaned} name${report.namesCleaned === 1 ? "" : "s"} split`);
  if (report.addressesSplit > 0)
    parts.push(`${report.addressesSplit} address${report.addressesSplit === 1 ? "" : "es"} parsed`);
  if (report.phonesFormatted > 0)
    parts.push(`${report.phonesFormatted} phone${report.phonesFormatted === 1 ? "" : "s"} reformatted`);
  if (report.internationalRemoved > 0)
    parts.push(
      `${report.internationalRemoved} international contact${report.internationalRemoved === 1 ? "" : "s"} removed`,
    );
  if (report.phonesRecoveredFromNotes > 0)
    parts.push(
      `${report.phonesRecoveredFromNotes} phone number${report.phonesRecoveredFromNotes === 1 ? "" : "s"} found in notes`,
    );
  if (parts.length === 0) return null;
  return `Cleaned: ${parts.join(", ")}`;
}

function UploadTab({
  clientId,
  clientName,
  onProcessed,
  onReport,
  onReset,
}: {
  clientId: string;
  clientName: string;
  onProcessed: () => void;
  onReport: (report: ProcessReport) => void;
  onReset: () => void;
}) {
  const [uploads, setUploads] = useState<
    Array<{ id: string; file_name: string; source_label: string; status: string }>
  >([]);
  // "Reset database" confirmation - typing the client's own name is the
  // gate, same spirit as GitHub/Lovable's own "type to confirm" deletes,
  // since resetSoiDatabase is irreversible and wipes every contact this
  // client has, not just the files on this screen.
  const [resetOpen, setResetOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetDone, setResetDone] = useState<{ deletedContacts: number; deletedUploads: number } | null>(null);
  // One-time cleanup for contacts that were already in the database before
  // the notes-phone recovery step existed — see recoverPhonesFromNotesForClient's
  // own comment in soi-builder.ts. Safe/non-destructive (only ever fills an
  // empty phone field), so no "type to confirm" gate like Reset above.
  const [recoverBusy, setRecoverBusy] = useState(false);
  const [recoverError, setRecoverError] = useState<string | null>(null);
  const [recoverDone, setRecoverDone] = useState<{ scanned: number; recovered: number } | null>(null);
  // The current drag/pick batch and how far it's gotten — files upload
  // automatically the moment they're picked (parsed, columns auto-matched,
  // sent) with no per-file "confirm and click Upload" step, so a whole
  // batch goes straight through to the Process step without stopping to
  // ask for anything, matching how the old app worked.
  const [batch, setBatch] = useState<BatchItem[]>([]);
  const [batchRunning, setBatchRunning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [processResult, setProcessResult] = useState<Record<string, number> | null>(null);
  // Once Process finishes successfully we jump straight to the Review tab
  // (where the breakdown + report now live) instead of leaving the results
  // sitting inline here — this just remembers that this batch has already
  // been run, so the button still reads "Processed" if he clicks back to
  // this tab.
  const [processed, setProcessed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = () => listSoiUploads({ data: { clientId } }).then(setUploads);
  useEffect(() => {
    refresh();
  }, [clientId]);

  async function uploadOneFile(file: File): Promise<string | null> {
    const lowerName = file.name.toLowerCase();
    // Sanitized before either is ever sent - see sanitizeStorageFileName's
    // own comment for the real "StorageApiError: Invalid key" this fixes.
    const fileName = sanitizeStorageFileName(file.name);
    const sourceLabel = sanitizeStorageFileName(file.name.replace(/\.[^.]+$/, ""));
    if (lowerName.endsWith(".vcf")) {
      const content = await fileToBase64(file);
      await uploadSoiFile({ data: { clientId, fileName, sourceLabel, kind: "vcf", content } });
      return null;
    }
    let preview: { headers: string[]; rows: Record<string, string>[] };
    if (SPREADSHEET_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
      try {
        preview = await parseSpreadsheet(file);
      } catch {
        throw new Error("Couldn't read that file — try re-saving/exporting it as a .csv instead.");
      }
    } else {
      preview = parseCsv(await file.text());
    }
    // Multi-column phone/email consolidation BEFORE guessing the mapping -
    // see consolidateMultiColumn's own comment above for why this has to
    // run first (a file with "Phone 1, Phone 2..." style columns used to
    // get nothing mapped for phone at all).
    let headers = consolidateMultiColumn(
      preview.rows,
      preview.headers,
      MAPPING_ALIASES["phone"] ?? [],
      "Consolidated Phone",
    );
    headers = consolidateMultiColumn(preview.rows, headers, MAPPING_ALIASES["email"] ?? [], "Consolidated Email");
    // Auto-match columns from the file's own headers (First Name, Email,
    // etc.) — see guessColumnMapping's comment for what counts as
    // recognizable. No manual mapping step; this is what lets a batch go
    // straight through without stopping for each file.
    let mapping = guessColumnMapping(headers);
    // Second safety net for a header with no recognizable name at all —
    // see fillUnmappedFieldsByContent's own comment above for exactly
    // what this does and doesn't touch.
    mapping = fillUnmappedFieldsByContent(mapping, headers, preview.rows);
    let rows = preview.rows;
    let cleanupSummary: string | null = null;
    // Clean & Standardize — splits a combined name/address field and fixes
    // up phone formatting before this ever reaches the real backend. See
    // cleanContactRows' own comment in soi-builder.ts for the full
    // reasoning. Non-fatal on purpose: if this fails for any reason (AI
    // unreachable, etc.) the upload still goes through with whatever
    // header-only mapping was already guessed, same as before this feature
    // existed, rather than blocking the whole upload on it.
    try {
      const cleaned = await cleanContactRows({ data: { rows, mapping } });
      rows = cleaned.rows;
      mapping = cleaned.mapping;
      cleanupSummary = formatCleanupSummary(cleaned.report);
    } catch {
      // Falls through with the original rows/mapping, untouched.
    }
    await uploadSoiFile({
      data: {
        clientId,
        fileName,
        sourceLabel,
        kind: "mapped_csv",
        content: JSON.stringify({ mapping, rows }),
      },
    });
    // Mapping-visibility note — see summarizeFieldMapping's own comment
    // above. Only shows up when something core is actually missing, so a
    // normal file that mapped cleanly doesn't get an extra line of noise.
    const mappingNote = summarizeFieldMapping(mapping);
    if (!mappingNote) return cleanupSummary;
    return cleanupSummary ? `${cleanupSummary} ${mappingNote}` : mappingNote;
  }

  async function handleFilesPicked(files: File[]) {
    if (files.length === 0) return;
    setError(null);
    setProcessed(false);
    const items: BatchItem[] = files.map((file) => ({ file, status: "pending" }));
    setBatch(items);
    setBatchRunning(true);
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item) continue;
      // Caught here, before ever attempting an upload, rather than as a
      // thrown error from uploadOneFile - Apple's .numbers format is a
      // proprietary bundle no browser-side library can parse, so this isn't
      // a failure to report, it's a known, expected limitation with a clear
      // one-click fix. Rendered as its own full-width callout below (see
      // the batch list JSX) instead of squeezed into the same single-line
      // status text every other row uses, after Mike said he saw this but
      // it clearly didn't land: "it does not allow numbers files to be
      // uploaded. Is there a reason for that?"
      if (item.file.name.toLowerCase().endsWith(".numbers")) {
        setBatch((cur) => cur.map((it, idx) => (idx === i ? { ...it, status: "needs_conversion" } : it)));
        continue;
      }
      setBatch((cur) => cur.map((it, idx) => (idx === i ? { ...it, status: "uploading" } : it)));
      try {
        const cleanupSummary = await uploadOneFile(item.file);
        setBatch((cur) =>
          cur.map((it, idx) =>
            idx === i ? { ...it, status: "done", ...(cleanupSummary ? { cleanupSummary } : {}) } : it,
          ),
        );
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        setBatch((cur) => cur.map((it, idx) => (idx === i ? { ...it, status: "error", error: message } : it)));
      }
    }
    setBatchRunning(false);
    await refresh();
  }

  async function handleProcess() {
    setBusy(true);
    setError(null);
    try {
      const result = await processSoiUploads({ data: { clientId } });
      setProcessResult(result.list_counts);
      setProcessed(true);
      onReport(result);
      // Don't make Mike hunt for the results on this screen — jump straight
      // to the Review tab, where the breakdown + report now live.
      onProcessed();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    if (resetConfirmText.trim() !== clientName.trim()) return;
    setResetBusy(true);
    setResetError(null);
    try {
      const result = await resetSoiDatabase({ data: { clientId } });
      setResetDone(result);
      setResetOpen(false);
      setResetConfirmText("");
      // Clear every bit of local state this screen (and Review, via
      // onReset) was holding, so it's a genuinely clean slate without
      // needing a page reload.
      setUploads([]);
      setBatch([]);
      setProcessed(false);
      setProcessResult(null);
      onReset();
    } catch (e) {
      setResetError(e instanceof Error ? e.message : String(e));
    } finally {
      setResetBusy(false);
    }
  }

  async function handleRecoverPhones() {
    setRecoverBusy(true);
    setRecoverError(null);
    try {
      const result = await recoverPhonesFromNotesForClient({ data: { clientId } });
      setRecoverDone(result);
    } catch (e) {
      setRecoverError(e instanceof Error ? e.message : String(e));
    } finally {
      setRecoverBusy(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <h2 className="font-display text-lg font-semibold">Add a file</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          CSV, Excel, or OpenDocument spreadsheet export from your CRM, or a .vcf contacts export. (Apple Numbers files
          need to be exported to CSV or Excel first — Numbers can do that in one click via File &gt; Export To.)
        </p>
        <label className="mt-4 flex cursor-pointer flex-col items-start gap-3 rounded-2xl border border-dashed border-border bg-background/40 px-5 py-6 transition-colors hover:bg-secondary/40 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-sm text-muted-foreground">
            {batchRunning
              ? "Uploading…"
              : "Drop one or more files here, or click to browse — they upload automatically."}
          </span>
          <span className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition-transform hover:-translate-y-0.5">
            Choose files
          </span>
          <input
            type="file"
            multiple
            accept=".csv,.vcf,.xls,.xlsx,.xlsm,.xlsb,.ods,.tsv,.numbers"
            onChange={(e) => handleFilesPicked(Array.from(e.target.files ?? []))}
            className="hidden"
          />
        </label>
        {batch.length > 0 && (
          <ul className="mt-4 space-y-2">
            {batch.map((item, idx) =>
              item.status === "needs_conversion" ? (
                // Full-width callout, not squeezed into the same one-line
                // status text every other row uses below — the whole point
                // is that this gets seen and understood as "a quick export
                // step, not an error," not missed as small inline text.
                <li key={idx} className="rounded-2xl border border-border bg-secondary/40 px-4 py-3 text-sm">
                  <p className="truncate font-medium">{item.file.name}</p>
                  <p className="mt-1 font-medium text-foreground">
                    This is an Apple Numbers file — it needs a quick one-click export first, same as any other app that
                    isn't Numbers itself:
                  </p>
                  <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-muted-foreground">
                    <li>Open the file in Numbers on your Mac.</li>
                    <li>File &gt; Export To &gt; CSV (or Excel) &mdash; one click, no data is lost.</li>
                    <li>Come back here and upload that exported file instead.</li>
                  </ol>
                </li>
              ) : (
                <li key={idx} className="text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate">{item.file.name}</span>
                    <span
                      className={
                        item.status === "done"
                          ? "text-xs font-medium text-primary"
                          : item.status === "error"
                            ? "text-xs font-medium text-destructive"
                            : "text-xs text-muted-foreground"
                      }
                    >
                      {item.status === "pending" && "Waiting…"}
                      {item.status === "uploading" && "Uploading…"}
                      {item.status === "done" && "Uploaded ✓"}
                      {item.status === "error" && (item.error ?? "Failed")}
                    </span>
                  </div>
                  {/* Clean & Standardize's short summary of what it changed
                      in this file (names split, addresses parsed, phones
                      reformatted, international contacts dropped) - see
                      formatCleanupSummary's own comment for why this is a
                      one-line count rather than nothing or a full review. */}
                  {item.cleanupSummary && <p className="mt-0.5 text-xs text-muted-foreground">{item.cleanupSummary}</p>}
                </li>
              ),
            )}
          </ul>
        )}
        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
      </Card>

      <Card>
        <h2 className="font-display text-lg font-semibold">Uploaded files</h2>
        <ul className="mt-3 space-y-2">
          {uploads.map((u) => (
            <li
              key={u.id}
              className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm"
            >
              <span>
                {u.file_name} <span className="text-muted-foreground">({u.source_label})</span>
              </span>
              <button
                onClick={() => deleteSoiUpload({ data: { clientId, uploadId: u.id } }).then(refresh)}
                className="text-xs text-destructive hover:underline"
              >
                Remove
              </button>
            </li>
          ))}
          {uploads.length === 0 && <p className="text-sm text-muted-foreground">No files uploaded yet.</p>}
        </ul>
        <div className="mt-5 border-t border-border pt-4">
          <Button onClick={handleProcess} disabled={busy || uploads.length === 0}>
            {busy ? "Processing…" : processed ? "Processed ✓" : "Process all uploads"}
          </Button>
          {processed && processResult && (
            <p className="mt-3 text-sm text-muted-foreground">
              Done — see the breakdown on the{" "}
              <button onClick={onProcessed} className="font-medium text-primary hover:underline">
                Review
              </button>{" "}
              tab.
            </p>
          )}
        </div>
      </Card>

      {/* One-time cleanup for contacts uploaded before the notes-phone
          recovery step existed — Mike's call, 2026-11-27, after seeing real
          lists (Sean Buffine / O'Donnell) with a phone sitting unused in
          Notes because a shared household note only lives on one person's
          row. Safe to run any time: it only ever fills an empty Phone
          field, never touches Notes, and never overwrites a phone that's
          already there, so running it twice just finds nothing new the
          second time. */}
      <Card className="lg:col-span-2">
        <h2 className="font-display text-lg font-semibold">Recover phone numbers from notes</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Some uploaded lists have a phone number sitting in the Notes field instead of the Phone field — usually
          because one note was written for a couple and only one of them has an actual Phone column filled in. This
          scans every contact {clientName} already has and fills in anyone's blank Phone field from their notes, without
          changing the notes or touching anyone who already has a phone. Safe to run any time.
        </p>
        {recoverDone && (
          <p className="mt-3 text-sm text-muted-foreground">
            Done — checked {recoverDone.scanned} contact{recoverDone.scanned === 1 ? "" : "s"}, filled in{" "}
            {recoverDone.recovered} phone number{recoverDone.recovered === 1 ? "" : "s"}.
          </p>
        )}
        {recoverError && <p className="mt-3 text-sm text-destructive">{recoverError}</p>}
        <div className="mt-3">
          <Button variant="secondary" onClick={handleRecoverPhones} disabled={recoverBusy}>
            {recoverBusy ? "Scanning…" : "Recover phone numbers"}
          </Button>
        </div>
      </Card>

      {/* "There should be a reset button on the Upload screen anytime you
          want to rerun a new database. People may come back and add
          contacts to it or clean their list." — added 2026-10-15. Wipes
          every file and every contact this client has via
          resetSoiDatabase, so a new upload round starts completely clean
          instead of deduping against whatever's already in there. Gated
          behind typing the client's own name, since there's no undo. */}
      <Card className="lg:col-span-2 border-destructive/40">
        <h2 className="font-display text-lg font-semibold text-destructive">Start over</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Permanently deletes every uploaded file and every contact for {clientName} so you can run a brand-new database
          from scratch. This can't be undone — use it when a client wants their whole list wiped and re-cleaned, not
          just a new batch added to what's already here.
        </p>
        {resetDone && !resetOpen && (
          <p className="mt-3 text-sm text-muted-foreground">
            Done — removed {resetDone.deletedContacts} contact{resetDone.deletedContacts === 1 ? "" : "s"} and{" "}
            {resetDone.deletedUploads} uploaded file{resetDone.deletedUploads === 1 ? "" : "s"}. Ready for a fresh
            upload.
          </p>
        )}
        {!resetOpen ? (
          <div className="mt-3">
            <Button variant="danger" onClick={() => setResetOpen(true)}>
              Reset database
            </Button>
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            <p className="text-sm text-muted-foreground">
              Type <span className="font-semibold text-foreground">{clientName}</span> to confirm.
            </p>
            <input
              value={resetConfirmText}
              onChange={(e) => setResetConfirmText(e.target.value)}
              placeholder={clientName}
              className="w-full max-w-sm rounded-2xl border border-border bg-background px-4 py-2.5 text-sm outline-none ring-ring transition focus:ring-2"
            />
            <div className="flex gap-2">
              <Button
                variant="danger"
                onClick={handleReset}
                disabled={resetBusy || resetConfirmText.trim() !== clientName.trim()}
              >
                {resetBusy ? "Resetting…" : "Permanently delete everything"}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setResetOpen(false);
                  setResetConfirmText("");
                  setResetError(null);
                }}
              >
                Cancel
              </Button>
            </div>
            {resetError && <p className="text-sm text-destructive">{resetError}</p>}
          </div>
        )}
      </Card>
    </div>
  );
}

// Turns a dedupe_stats key like "exact_email_match" into "Exact email match" -
// generic on purpose, since the real reason codes live in the process-upload
// Edge Function and could be renamed/added to there without this needing to
// change in lockstep.
function formatDedupeReason(key: string): string {
  const words = key.replace(/_/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : key;
}

// The breakdown counts used to live on their own separate "Database
// Breakdown" tab - Mike found that confusing and asked for it folded into
// the top of Review instead, directly above the step tabs. Also surfaces the
// duplicate-removal report from the most recent Process run (the "little
// report" the old app had), when there is one.
function DatabaseBreakdown({
  clientId,
  lastProcessReport,
  refreshSignal,
}: {
  clientId: string;
  lastProcessReport: ProcessReport | null;
  // Bumped by ReviewTab any time a checkbox is saved, so the checked/total
  // numbers below stay live instead of only updating on the next Process run
  // or tab switch - this is the "reflect the math in real time" Mike asked for.
  refreshSignal: number;
}) {
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    getSoiHubCounts({ data: { clientId } }).then(setCounts);
    // Re-fetch on a fresh Process run and on every saved checkbox change, not just on client change.
  }, [clientId, lastProcessReport, refreshSignal]);

  const duplicatesRemoved = lastProcessReport ? lastProcessReport.raw_total - lastProcessReport.unique_total : 0;

  return (
    <div className="mb-6">
      <h2 className="font-display text-lg font-semibold">Database Breakdown</h2>
      {counts ? (
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {BREAKDOWN_CARDS.map((card) => {
            const total = card.lists.reduce((sum: number, l) => sum + (counts[l] ?? 0), 0);
            const checkedSum = card.checkedLists.reduce((sum: number, l) => sum + (counts[`${l}_checked`] ?? 0), 0);
            const display =
              card.mode === "checked"
                ? `${checkedSum}/${total}`
                : card.mode === "survivors"
                  ? `${total - checkedSum}/${total}`
                  : total;
            const caption =
              card.mode === "checked"
                ? "checked off / total on list"
                : card.mode === "survivors"
                  ? "will make final list / total on list"
                  : null;
            return (
              <Card key={card.key}>
                <p className="text-sm text-muted-foreground">{card.label}</p>
                <p className="mt-1 font-display text-3xl font-bold">{display}</p>
                {caption && <p className="mt-1 text-xs text-muted-foreground">{caption}</p>}
              </Card>
            );
          })}
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">Loading…</p>
      )}

      {lastProcessReport && (
        <Card className="mt-4">
          <h3 className="font-display text-base font-semibold">Just processed</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {lastProcessReport.raw_total} contact{lastProcessReport.raw_total === 1 ? "" : "s"} uploaded →{" "}
            {lastProcessReport.unique_total} unique ({duplicatesRemoved} duplicate{duplicatesRemoved === 1 ? "" : "s"}{" "}
            removed).
          </p>
          {Object.keys(lastProcessReport.dedupe_stats).length > 0 && (
            <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
              {Object.entries(lastProcessReport.dedupe_stats).map(([reason, count]) => (
                <li key={reason}>
                  {formatDedupeReason(reason)}: {count}
                </li>
              ))}
            </ul>
          )}
          {lastProcessReport.address_corrections.length > 0 && (
            <p className="mt-2 text-sm text-muted-foreground">
              {lastProcessReport.address_corrections.length} address correction
              {lastProcessReport.address_corrections.length === 1 ? "" : "s"} made.
            </p>
          )}
          {lastProcessReport.borderline_flags.length > 0 && (
            <p className="mt-1 text-sm text-muted-foreground">
              {lastProcessReport.borderline_flags.length} borderline email/domain flag
              {lastProcessReport.borderline_flags.length === 1 ? "" : "s"} worth a second look.
            </p>
          )}
        </Card>
      )}
    </div>
  );
}

// The preview/finalize summary shapes returned by soi-builder.ts's
// DataZapp-append functions - pulled from their own return types rather
// than hand-duplicated, same reasoning as ProcessReport above.
type DatazappPreview = Awaited<ReturnType<typeof previewDatazappAppend>>;
type DatazappFinalizeResult = Awaited<ReturnType<typeof finalizeDatazappAppend>>;
type DatazappReviewRow = DatazappPreview["reviewRows"][number];

// Stage 2 ("Email List") shapes - same reasoning as above, pulled from the
// server functions' own return types.
type DatazappEmailPreview = Awaited<ReturnType<typeof previewDatazappEmailList>>;
type DatazappEmailFinalizeResult = Awaited<ReturnType<typeof finalizeDatazappEmailList>>;
type DatazappEmailReviewRow = DatazappEmailPreview["reviewRows"][number];

const DATAZAPP_TIER_LABELS: Record<string, string> = {
  confirmed: "Confirmed match",
  household: "Same household (address only)",
  mismatch: "Name doesn't match — not reviewable",
  no_data: "DataZapp had nothing to add",
};

function triggerCsvDownload(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// Added 2026-10-15 per Mike: "All downloads files should have the file name
// then last name of User so they can be identified" - with several clients
// and several downloads apiece, a folder full of "final-full-contact-
// 2026-10-15.csv" files from different clients all look identical once
// they've landed in Downloads. Pulls the last word of the client's name
// (handles the normal "First Last" case; falls back to the whole name for
// anything else, like a company name with no obvious "last name") and
// tucks it in right before the .csv extension, so every download this tab
// produces - the Append Data CSVs, every Export tab button, Needs Data -
// stays identifiable regardless of which one of these functions built it.
function clientLastNameForFilename(clientName: string): string {
  const parts = clientName.trim().split(/\s+/).filter(Boolean);
  const candidate = parts.length > 0 ? (parts[parts.length - 1] ?? clientName) : clientName;
  const safe = candidate
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return safe || "client";
}

function withClientSuffix(filename: string, clientName: string): string {
  const suffix = clientLastNameForFilename(clientName);
  return /\.csv$/i.test(filename) ? filename.replace(/\.csv$/i, `-${suffix}.csv`) : `${filename}-${suffix}`;
}

// Standalone pass over a DataZapp return file, with no connection to this
// client's actual contacts at all. REDESIGNED TWICE the same day this first
// shipped - see soi-builder.ts's header comment on this whole feature for
// the full story. The short version: version 1 looked up each row's phone
// number against this client's stored contacts and auto-applied matches
// with no review; Mike tested it live, got "Applied: Updated 0 of 927
// contacts," and separately said auto-apply was the wrong call regardless.
// Version 2 added a review wizard but kept the contacts lookup - and Mike
// said THAT was the real mistake: "The append data should have nothing to
// do with the prior contacts... I'm uploading an appended list that's still
// showing me zero results because I don't have that data from the original
// upload, so it doesn't make sense." His own description of the process:
// "you upload the appended data file. It's going to give you all the
// matches. It's going to give you all the mismatches, and then it's going
// to clean that list up... and it's going to ask us who we're keeping."
// This version does exactly that and nothing else - the file already
// carries its own original name/phone/email next to DataZapp's appended
// columns, so matching is a same-row comparison, no database lookup
// involved anywhere. The result is a standalone downloadable list, the
// same kind of thing as "Final Full Contact" elsewhere in this tab, not a
// write to any contact record.
function AppendDataTab({ clientId, clientName }: { clientId: string; clientName: string }) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<Record<string, string>[] | null>(null);
  const [preview, setPreview] = useState<DatazappPreview | null>(null);
  const [checkedRows, setCheckedRows] = useState<Set<number>>(new Set());
  const [finalizeResult, setFinalizeResult] = useState<DatazappFinalizeResult | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Bug fix, 2026-10-15: Mike switched tabs mid-review and lost everything -
  // "I went away from the Append Data screen and when I came back all data
  // was not saved. I only switched windows." `restoring` covers the brief
  // moment on mount while this checks for a previously-staged file (see
  // getAppendDataStaging in soi-builder.ts) before deciding whether to show
  // the empty upload prompt.
  const [restoring, setRestoring] = useState(true);

  // Stage 2 - "Email List" pass over whatever Stage 1 didn't keep.
  const [emailPreview, setEmailPreview] = useState<DatazappEmailPreview | null>(null);
  const [emailChecked, setEmailChecked] = useState<Set<number>>(new Set());
  const [emailFinalizeResult, setEmailFinalizeResult] = useState<DatazappEmailFinalizeResult | null>(null);
  const [emailSearch, setEmailSearch] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailStageOpen, setEmailStageOpen] = useState(false);

  // Inline pencil-icon editing, 2026-11-05 per Mike: "Add an edit feature on
  // all screens that have data displayed like this... Add a pencil icon next
  // to the Keep checkbox." Both Stage 1 and Stage 2 tables index into the
  // SAME underlying `rows` array by rowIndex, and Stage 2's preview is always
  // built from rows Stage 1 didn't keep - so the two stages' rowIndex sets
  // never overlap, and one shared `overrides` map keyed by rowIndex is safe
  // to use for both tables. This is a client-side patch only (see
  // DatazappRowOverride in soi-builder.ts) - it never touches the uploaded
  // file or the matching logic, and only takes effect once a row gets
  // finalized/downloaded (handleFinalize/handleEmailFinalize pass it along).
  const [overrides, setOverrides] = useState<Map<number, DatazappRowOverride>>(new Map());
  const [editingRowIndex, setEditingRowIndex] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<DatazappRowOverride>({});

  function startEditRow(r: DatazappReviewRow) {
    const existing = overrides.get(r.rowIndex);
    setEditDraft({
      firstName: existing?.firstName ?? r.firstName,
      lastName: existing?.lastName ?? r.lastName,
      phone: existing?.phone ?? r.phone,
      email: existing?.email ?? r.finalEmail,
      address: existing?.address ?? r.finalAddress,
      city: existing?.city ?? r.finalCity,
      state: existing?.state ?? r.finalState,
      zip: existing?.zip ?? r.finalZip,
    });
    setEditingRowIndex(r.rowIndex);
  }

  function startEditEmailRow(r: DatazappEmailReviewRow) {
    const existing = overrides.get(r.rowIndex);
    setEditDraft({
      firstName: existing?.firstName ?? r.firstName,
      lastName: existing?.lastName ?? r.lastName,
      phone: existing?.phone ?? r.phone,
      email: existing?.email ?? r.email,
    });
    setEditingRowIndex(r.rowIndex);
  }

  function cancelEdit() {
    setEditingRowIndex(null);
    setEditDraft({});
  }

  function saveEdit(rowIndex: number) {
    setOverrides((cur) => {
      const copy = new Map(cur);
      copy.set(rowIndex, editDraft);
      return copy;
    });
    setEditingRowIndex(null);
    setEditDraft({});
  }

  useEffect(() => {
    let cancelled = false;
    setRestoring(true);
    getAppendDataStaging({ data: { clientId } })
      .then(async (staged) => {
        if (cancelled || !staged) return;
        setFileName(staged.fileName);
        setRows(staged.rows);
        const result = await previewDatazappAppend({ data: { clientId, rows: staged.rows } });
        if (cancelled) return;
        setPreview(result);
        // Real-time persistence, added 2026-10-22: if this client has
        // previously-saved checked/unchecked state (anyone, admin or
        // client, who touched this screen before), restore it exactly as
        // they left it - instead of silently defaulting back to "everyone
        // checked," which is what was throwing away progress before (see
        // saveAppendDataCheckedRows in soi-builder.ts for the full story).
        // Filtered against this file's actual row indexes as a defensive
        // guard against stale state from a different file.
        if (staged.checkedRowIndexes) {
          const validRowIndexes = new Set(result.reviewRows.map((r) => r.rowIndex));
          setCheckedRows(new Set(staged.checkedRowIndexes.filter((i) => validRowIndexes.has(i))));
        } else {
          setCheckedRows(new Set(result.reviewRows.map((r) => r.rowIndex)));
        }
      })
      .catch(() => {
        // A failed restore just means the tab opens empty, same as someone's
        // first time here - not worth surfacing as an error.
      })
      .finally(() => {
        if (!cancelled) setRestoring(false);
      });
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  function resetEmailStage() {
    setEmailPreview(null);
    setEmailChecked(new Set());
    setEmailFinalizeResult(null);
    setEmailSearch("");
    setEmailError(null);
    setEmailStageOpen(false);
  }

  async function handleFilePicked(file: File) {
    setError(null);
    setPreview(null);
    setFinalizeResult(null);
    setSearch("");
    setFileName(file.name);
    setBusy(true);
    resetEmailStage();
    setOverrides(new Map());
    setEditingRowIndex(null);
    setEditDraft({});
    try {
      const lowerName = file.name.toLowerCase();
      const parsed = SPREADSHEET_EXTENSIONS.some((ext) => lowerName.endsWith(ext))
        ? await parseSpreadsheet(file)
        : parseCsv(await file.text());
      if (parsed.rows.length === 0) throw new Error("That file doesn't have any rows in it.");
      setRows(parsed.rows);
      const result = await previewDatazappAppend({ data: { clientId, rows: parsed.rows } });
      setPreview(result);
      // Opt-OUT, same as Mike's own description of how this should work:
      // everyone worth reviewing starts checked (kept); his team unchecks
      // the ones they don't want rather than having to check every row by
      // hand.
      setCheckedRows(new Set(result.reviewRows.map((r) => r.rowIndex)));
      // Best-effort: stage this upload so it survives a tab switch. A
      // failure here doesn't block the review itself - just means this
      // particular upload won't survive navigating away.
      saveAppendDataStaging({ data: { clientId, fileName: file.name, rows: parsed.rows } }).catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  // Real-time persistence, added 2026-10-22 per Mike: "Anything that the
  // client unchecks needs to automatically save in real time and transfer
  // through to anything on the admin side... it needs to update in real
  // time the same way it works throughout the rest of the system." Same
  // shape as `toggle` on the main Review tab above (lines ~1911-1916):
  // compute the new set from current state, setState with it directly, then
  // fire the save - not debounced, not awaited (best-effort, same as every
  // other staging save in this tab), so one click is one save and nothing
  // ever outruns a page navigation.
  function toggleRow(rowIndex: number, next: boolean) {
    const copy = new Set(checkedRows);
    if (next) copy.add(rowIndex);
    else copy.delete(rowIndex);
    setCheckedRows(copy);
    saveAppendDataCheckedRows({ data: { clientId, checkedRowIndexes: Array.from(copy) } }).catch(() => {});
  }

  function toggleAllVisible(visible: DatazappReviewRow[], next: boolean) {
    const copy = new Set(checkedRows);
    for (const r of visible) {
      if (next) copy.add(r.rowIndex);
      else copy.delete(r.rowIndex);
    }
    setCheckedRows(copy);
    saveAppendDataCheckedRows({ data: { clientId, checkedRowIndexes: Array.from(copy) } }).catch(() => {});
  }

  // Explicit, deliberate wipe - the only thing that should ever clear a
  // staged list (see clearAppendDataStaging's header comment in
  // soi-builder.ts). Added 2026-10-22 per Mike: the only existing way to
  // start over was the small "— click to replace" text in the upload
  // dropzone below, which he asked to make "a lot more obvious" with a real
  // button, available any time a list is staged - not just after it's been
  // finalized/downloaded.
  function handleDeleteList() {
    setFinalizeResult(null);
    setPreview(null);
    setRows(null);
    setFileName(null);
    setCheckedRows(new Set());
    setSearch("");
    setError(null);
    resetEmailStage();
    setOverrides(new Map());
    setEditingRowIndex(null);
    setEditDraft({});
    clearAppendDataStaging({ data: { clientId } }).catch(() => {});
  }

  async function handleFinalize() {
    if (!rows) return;
    setBusy(true);
    setError(null);
    try {
      const result = await finalizeDatazappAppend({
        data: { clientId, rows, includedRowIndexes: Array.from(checkedRows), overrides: overridesToRecord(overrides) },
      });
      setFinalizeResult(result);
      if (result.csv) {
        triggerCsvDownload(
          withClientSuffix(`datazapp-appended-${new Date().toISOString().slice(0, 10)}.csv`, clientName),
          result.csv,
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleStartEmailStage() {
    if (!rows) return;
    setEmailStageOpen(true);
    setEmailBusy(true);
    setEmailError(null);
    try {
      const result = await previewDatazappEmailList({
        data: { clientId, rows, keptRowIndexes: Array.from(checkedRows) },
      });
      setEmailPreview(result);
      setEmailChecked(new Set(result.reviewRows.map((r) => r.rowIndex)));
    } catch (e) {
      setEmailError(e instanceof Error ? e.message : String(e));
    } finally {
      setEmailBusy(false);
    }
  }

  function toggleEmailRow(rowIndex: number, next: boolean) {
    setEmailChecked((cur) => {
      const copy = new Set(cur);
      if (next) copy.add(rowIndex);
      else copy.delete(rowIndex);
      return copy;
    });
  }

  function toggleAllEmailVisible(visible: DatazappEmailReviewRow[], next: boolean) {
    setEmailChecked((cur) => {
      const copy = new Set(cur);
      for (const r of visible) {
        if (next) copy.add(r.rowIndex);
        else copy.delete(r.rowIndex);
      }
      return copy;
    });
  }

  async function handleEmailFinalize() {
    if (!rows) return;
    setEmailBusy(true);
    setEmailError(null);
    try {
      const result = await finalizeDatazappEmailList({
        data: { clientId, rows, includedRowIndexes: Array.from(emailChecked), overrides: overridesToRecord(overrides) },
      });
      setEmailFinalizeResult(result);
      if (result.csv) {
        triggerCsvDownload(
          withClientSuffix(`datazapp-email-list-${new Date().toISOString().slice(0, 10)}.csv`, clientName),
          result.csv,
        );
      }
    } catch (e) {
      setEmailError(e instanceof Error ? e.message : String(e));
    } finally {
      setEmailBusy(false);
    }
  }

  const q = search.trim().toLowerCase();
  const reviewRows = preview?.reviewRows ?? [];
  const filtered = q
    ? reviewRows.filter((r) => [r.firstName, r.lastName, r.phone].some((v) => (v ?? "").toLowerCase().includes(q)))
    : reviewRows;
  const allFilteredChecked = filtered.length > 0 && filtered.every((r) => checkedRows.has(r.rowIndex));
  const checkedCount = checkedRows.size;

  const emailQ = emailSearch.trim().toLowerCase();
  const emailReviewRows = emailPreview?.reviewRows ?? [];
  const emailFiltered = emailQ
    ? emailReviewRows.filter((r) =>
        [r.firstName, r.lastName, r.email, r.phone].some((v) => (v ?? "").toLowerCase().includes(emailQ)),
      )
    : emailReviewRows;
  const allEmailFilteredChecked = emailFiltered.length > 0 && emailFiltered.every((r) => emailChecked.has(r.rowIndex));
  const emailCheckedCount = emailChecked.size;

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold">Append Data</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Upload the file DataZapp sent back after appending emails or direct-mail addresses to the contacts you
              sent them. We check DataZapp's own appended name against the original name already in the file before
              trusting any of it — common nicknames (Mike/Michael, Kate/Catherine) count as a match, and a
              same-household match (last name agrees, first name doesn't) still gets the mailing address, just not the
              email. Once you check who to keep below and click to add them, that data is written straight into this
              client's database — filling in whatever was missing (email, phone, address, city, state, zip) without
              overwriting anything already there — and saved as its own "Appended Full Data" list (Export tab, under
              Marketable). Every checkbox below saves automatically as you click it — anyone else who opens this screen
              for this client sees the same list, up to date.
            </p>
          </div>
          {fileName && (
            <Button variant="danger" onClick={handleDeleteList} disabled={busy}>
              Delete this list
            </Button>
          )}
        </div>
        <label className="mt-4 flex cursor-pointer items-center justify-center rounded-2xl border border-dashed border-border bg-muted/50 px-4 py-8 text-sm text-muted-foreground transition-colors hover:bg-muted">
          <input
            type="file"
            accept=".csv,.xlsx,.xls,.xlsm,.xlsb,.ods,.tsv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFilePicked(file);
              e.target.value = "";
            }}
          />
          {restoring
            ? "Checking for a saved file…"
            : busy && !preview
              ? "Working…"
              : fileName
                ? `${fileName} — click to replace`
                : "Click to choose the DataZapp file"}
        </label>
        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
      </Card>

      {preview && !finalizeResult && (
        <>
          <Card>
            <h3 className="font-display text-base font-semibold">Here's who we found data for</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Check the box next to everyone whose data you want added to this client's marketing lists — everyone
              starts checked, so just uncheck anyone you don't want.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {(["confirmed", "household", "mismatch", "no_data"] as const).map((tier) => (
                <div key={tier} className="rounded-2xl border border-border bg-glass px-4 py-3">
                  <p className="text-2xl font-bold tabular-nums">{preview.counts[tier]}</p>
                  <p className="text-xs text-muted-foreground">{DATAZAPP_TIER_LABELS[tier]}</p>
                </div>
              ))}
            </div>
            {preview.possibleBusinessCount > 0 && (
              <p className="mt-1 text-sm text-muted-foreground">
                {preview.possibleBusinessCount} came back with a company name attached — worth a look before treating
                them as a personal contact.
              </p>
            )}
            <p className="mt-4 text-sm text-muted-foreground">
              Only the {preview.counts.confirmed + preview.counts.household} confirmed/same-household matches below are
              worth reviewing. Mismatches and rows DataZapp had nothing for never make the list either way, so there's
              nothing to decide on them.
            </p>
          </Card>

          {reviewRows.length === 0 ? (
            <Card>
              <p className="text-sm text-muted-foreground">
                Nothing here matched well enough to review — DataZapp didn't return anything your team can safely use
                from this file.
              </p>
            </Card>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  <span className="font-semibold text-foreground">{checkedCount}</span> of {reviewRows.length} kept —
                  uncheck anyone you don't want on the final list.
                </p>
                <Button onClick={handleFinalize} disabled={busy || checkedCount === 0}>
                  {busy ? "Saving…" : `Add ${checkedCount} to database`}
                </Button>
              </div>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or phone…"
                className="w-full max-w-md rounded-2xl border border-border bg-background px-4 py-2.5 text-sm outline-none ring-ring transition focus:ring-2"
              />
              <Card>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-muted-foreground">
                        <th className="sticky left-0 z-10 w-24 min-w-24 max-w-24 truncate bg-background pb-2 pr-4">
                          First name
                        </th>
                        <th className="sticky left-24 z-10 w-28 min-w-28 max-w-28 truncate border-r border-border bg-background pb-2 pr-4">
                          Last name
                        </th>
                        <th className="whitespace-nowrap pb-2 pr-4">Phone</th>
                        <th className="whitespace-nowrap pb-2 pr-4">Match</th>
                        <th className="pb-2 pr-4">Email</th>
                        <th className="pb-2 pr-4">Address</th>
                        <th className="whitespace-nowrap pb-2 pr-4">City</th>
                        <th className="whitespace-nowrap pb-2 pr-4">State</th>
                        <th className="whitespace-nowrap pb-2 pr-4">Zip</th>
                        <th className="sticky right-0 z-10 whitespace-nowrap border-l border-border bg-background pb-2 pl-3">
                          <div className="flex items-center gap-2">
                            <span>Keep</span>
                            <button
                              type="button"
                              onClick={() => toggleAllVisible(filtered, !allFilteredChecked)}
                              disabled={filtered.length === 0}
                              className="text-xs font-medium normal-case text-primary underline-offset-2 transition-colors hover:underline disabled:opacity-60"
                            >
                              {allFilteredChecked ? "Clear all" : "Select all"}
                            </button>
                          </div>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((r) => {
                        const ov = overrides.get(r.rowIndex);
                        const isEditing = editingRowIndex === r.rowIndex;
                        const firstName = ov?.firstName ?? r.firstName;
                        const lastName = ov?.lastName ?? r.lastName;
                        const phone = ov?.phone ?? r.phone;
                        const finalEmail = ov?.email ?? r.finalEmail;
                        const finalAddress = ov?.address ?? r.finalAddress;
                        const finalCity = ov?.city ?? r.finalCity;
                        const finalState = ov?.state ?? r.finalState;
                        const finalZip = ov?.zip ?? r.finalZip;
                        return (
                          <tr key={r.rowIndex} className="border-t border-border">
                            <td
                              title={firstName || undefined}
                              className="sticky left-0 z-10 w-24 min-w-24 max-w-24 truncate bg-background py-2 pr-4"
                            >
                              <EditableTextCell
                                value={firstName}
                                editing={isEditing}
                                draftValue={editDraft.firstName ?? ""}
                                onDraftChange={(v) => setEditDraft((d) => ({ ...d, firstName: v }))}
                              />
                            </td>
                            <td
                              title={lastName || undefined}
                              className="sticky left-24 z-10 w-28 min-w-28 max-w-28 truncate border-r border-border bg-background py-2 pr-4"
                            >
                              <EditableTextCell
                                value={lastName}
                                editing={isEditing}
                                draftValue={editDraft.lastName ?? ""}
                                onDraftChange={(v) => setEditDraft((d) => ({ ...d, lastName: v }))}
                              />
                            </td>
                            <td className="whitespace-nowrap py-2 pr-4">
                              <EditableTextCell
                                value={phone}
                                editing={isEditing}
                                draftValue={editDraft.phone ?? ""}
                                onDraftChange={(v) => setEditDraft((d) => ({ ...d, phone: v }))}
                              />
                            </td>
                            <td className="py-2 pr-4">
                              <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                {r.tier === "confirmed" ? "Confirmed" : "Household"}
                              </span>
                            </td>
                            <td className="py-2 pr-4">
                              <EditableTextCell
                                value={
                                  finalEmail || (
                                    <span className="text-muted-foreground">
                                      {r.tier === "household" ? "— (withheld, household match)" : "—"}
                                    </span>
                                  )
                                }
                                editing={isEditing}
                                draftValue={editDraft.email ?? ""}
                                onDraftChange={(v) => setEditDraft((d) => ({ ...d, email: v }))}
                              />
                            </td>
                            <td className="py-2 pr-4">
                              <EditableTextCell
                                value={finalAddress || <span className="text-muted-foreground">—</span>}
                                editing={isEditing}
                                draftValue={editDraft.address ?? ""}
                                onDraftChange={(v) => setEditDraft((d) => ({ ...d, address: v }))}
                              />
                            </td>
                            <td className="whitespace-nowrap py-2 pr-4">
                              <EditableTextCell
                                value={finalCity}
                                editing={isEditing}
                                draftValue={editDraft.city ?? ""}
                                onDraftChange={(v) => setEditDraft((d) => ({ ...d, city: v }))}
                              />
                            </td>
                            <td className="whitespace-nowrap py-2 pr-4">
                              <EditableTextCell
                                value={finalState}
                                editing={isEditing}
                                draftValue={editDraft.state ?? ""}
                                onDraftChange={(v) => setEditDraft((d) => ({ ...d, state: v }))}
                              />
                            </td>
                            <td className="whitespace-nowrap py-2 pr-4">
                              <EditableTextCell
                                value={finalZip}
                                editing={isEditing}
                                draftValue={editDraft.zip ?? ""}
                                onDraftChange={(v) => setEditDraft((d) => ({ ...d, zip: v }))}
                              />
                            </td>
                            <td className="sticky right-0 z-10 border-l border-border bg-background py-2 pl-3">
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={checkedRows.has(r.rowIndex)}
                                  onChange={(e) => toggleRow(r.rowIndex, e.target.checked)}
                                />
                                {isEditing ? (
                                  <SaveCancelIconButtons onSave={() => saveEdit(r.rowIndex)} onCancel={cancelEdit} />
                                ) : (
                                  <EditIconButton onClick={() => startEditRow(r)} />
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {filtered.length === 0 && (
                    <p className="text-sm text-muted-foreground">No matches for that search.</p>
                  )}
                </div>
              </Card>
            </>
          )}
        </>
      )}

      {finalizeResult && (
        <Card>
          <h3 className="font-display text-base font-semibold">List ready</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            {finalizeResult.keptCount} contact{finalizeResult.keptCount === 1 ? "" : "s"} saved to this client's
            "Appended Full Data" list (find it on the Export tab, under Marketable) — {finalizeResult.written.inserted}{" "}
            new, {finalizeResult.written.updated} filled in on an existing contact. Here's the same list as a CSV too,
            ready to upload wherever else you need it (Suite Assist, or anywhere else).
          </p>
          {finalizeResult.csv ? (
            <div className="mt-3">
              <Button
                variant="secondary"
                onClick={() =>
                  triggerCsvDownload(
                    withClientSuffix(`datazapp-appended-${new Date().toISOString().slice(0, 10)}.csv`, clientName),
                    finalizeResult.csv!,
                  )
                }
              >
                Download the list again
              </Button>
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">Nothing was kept, so there's no list to download.</p>
          )}
        </Card>
      )}

      {/* Stage 2 - "Email List": added 2026-10-15 per Mike - "Most of the
          people that they asked for data to be appended they want to keep...
          we need to also be able to create an email list out of" whoever
          Stage 1 didn't keep but who still has a usable email. */}
      {finalizeResult && !emailStageOpen && (
        <Card>
          <h3 className="font-display text-base font-semibold">Build an Email List from the rest</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Everyone from this file who wasn't kept above but still has an email on file (their own original email,
            never DataZapp's appended one unless it was already a confirmed match) — worth keeping for email even
            without a mailing address.
          </p>
          <div className="mt-3">
            <Button onClick={handleStartEmailStage} disabled={emailBusy}>
              {emailBusy ? "Working…" : "Review the rest for email"}
            </Button>
          </div>
        </Card>
      )}

      {emailStageOpen && emailPreview && !emailFinalizeResult && (
        <>
          <Card>
            <h3 className="font-display text-base font-semibold">{emailPreview.total} have a usable email</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Counted from every tier, not just confirmed/household — a mismatch or no-data row still goes on this email
              list if it has an email, DataZapp's appended one included. Only a row with no usable email at all (neither
              its own original email nor anything DataZapp appended) is left off.
            </p>
            {/* Visibility into exactly what happened to the rows Stage 1
                didn't keep, broken down by tier — added per Mike: "What
                happens to the bottom 2 rows of 275 and 287 people... I'd
                like to be able to see the data on those." */}
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {(["confirmed", "household", "mismatch", "no_data"] as const)
                .filter((tier) => emailPreview.remainingByTier[tier] > 0)
                .map((tier) => (
                  <div key={tier} className="rounded-2xl border border-border bg-glass px-4 py-3">
                    <p className="text-2xl font-bold tabular-nums">
                      {emailPreview.remainingByTier[tier] - emailPreview.noEmailByTier[tier]}{" "}
                      <span className="text-sm font-normal text-muted-foreground">
                        of {emailPreview.remainingByTier[tier]}
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">{DATAZAPP_TIER_LABELS[tier]} — have a usable email</p>
                  </div>
                ))}
            </div>
            {emailError && <p className="mt-3 text-sm text-destructive">{emailError}</p>}
          </Card>

          {emailReviewRows.length === 0 ? (
            <Card>
              <p className="text-sm text-muted-foreground">Nobody left over has a usable email.</p>
            </Card>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  <span className="font-semibold text-foreground">{emailCheckedCount}</span> of {emailReviewRows.length}{" "}
                  kept — uncheck anyone you don't want on the email list.
                </p>
                <Button onClick={handleEmailFinalize} disabled={emailBusy || emailCheckedCount === 0}>
                  {emailBusy ? "Saving…" : `Add ${emailCheckedCount} to database`}
                </Button>
              </div>
              <input
                value={emailSearch}
                onChange={(e) => setEmailSearch(e.target.value)}
                placeholder="Search name or email…"
                className="w-full max-w-md rounded-2xl border border-border bg-background px-4 py-2.5 text-sm outline-none ring-ring transition focus:ring-2"
              />
              <Card>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-muted-foreground">
                        <th className="pb-2 pr-4">First name</th>
                        <th className="pb-2 pr-4">Last name</th>
                        <th className="pb-2 pr-4">Email</th>
                        <th className="pb-2 pr-4">Phone</th>
                        <th className="pb-2 pr-4">From</th>
                        <th className="whitespace-nowrap border-l border-border pb-2 pl-3">
                          <div className="flex items-center gap-2">
                            <span>Keep</span>
                            <button
                              type="button"
                              onClick={() => toggleAllEmailVisible(emailFiltered, !allEmailFilteredChecked)}
                              disabled={emailFiltered.length === 0}
                              className="text-xs font-medium normal-case text-primary underline-offset-2 transition-colors hover:underline disabled:opacity-60"
                            >
                              {allEmailFilteredChecked ? "Clear all" : "Select all"}
                            </button>
                          </div>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {emailFiltered.map((r) => {
                        const ov = overrides.get(r.rowIndex);
                        const isEditing = editingRowIndex === r.rowIndex;
                        const firstName = ov?.firstName ?? r.firstName;
                        const lastName = ov?.lastName ?? r.lastName;
                        const email = ov?.email ?? r.email;
                        const phone = ov?.phone ?? r.phone;
                        return (
                          <tr key={r.rowIndex} className="border-t border-border">
                            <td className="py-2 pr-4">
                              <EditableTextCell
                                value={firstName}
                                editing={isEditing}
                                draftValue={editDraft.firstName ?? ""}
                                onDraftChange={(v) => setEditDraft((d) => ({ ...d, firstName: v }))}
                              />
                            </td>
                            <td className="py-2 pr-4">
                              <EditableTextCell
                                value={lastName}
                                editing={isEditing}
                                draftValue={editDraft.lastName ?? ""}
                                onDraftChange={(v) => setEditDraft((d) => ({ ...d, lastName: v }))}
                              />
                            </td>
                            <td className="py-2 pr-4">
                              <EditableTextCell
                                value={email}
                                editing={isEditing}
                                draftValue={editDraft.email ?? ""}
                                onDraftChange={(v) => setEditDraft((d) => ({ ...d, email: v }))}
                              />
                            </td>
                            <td className="whitespace-nowrap py-2 pr-4">
                              <EditableTextCell
                                value={phone}
                                editing={isEditing}
                                draftValue={editDraft.phone ?? ""}
                                onDraftChange={(v) => setEditDraft((d) => ({ ...d, phone: v }))}
                              />
                            </td>
                            <td className="py-2 pr-4">
                              <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                {DATAZAPP_TIER_LABELS[r.originalTier]}
                              </span>
                            </td>
                            <td className="border-l border-border py-2 pl-3">
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={emailChecked.has(r.rowIndex)}
                                  onChange={(e) => toggleEmailRow(r.rowIndex, e.target.checked)}
                                />
                                {isEditing ? (
                                  <SaveCancelIconButtons onSave={() => saveEdit(r.rowIndex)} onCancel={cancelEdit} />
                                ) : (
                                  <EditIconButton onClick={() => startEditEmailRow(r)} />
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {emailFiltered.length === 0 && (
                    <p className="text-sm text-muted-foreground">No matches for that search.</p>
                  )}
                </div>
              </Card>
            </>
          )}
        </>
      )}

      {emailFinalizeResult && (
        <Card>
          <h3 className="font-display text-base font-semibold">Email list ready</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            {emailFinalizeResult.keptCount} contact{emailFinalizeResult.keptCount === 1 ? "" : "s"} saved to this
            client's "Appended Email" list (Export tab, under Marketable) — {emailFinalizeResult.written.inserted} new,{" "}
            {emailFinalizeResult.written.updated} filled in on an existing contact.
          </p>
          {emailFinalizeResult.csv ? (
            <div className="mt-3">
              <Button
                variant="secondary"
                onClick={() =>
                  triggerCsvDownload(
                    withClientSuffix(`datazapp-email-list-${new Date().toISOString().slice(0, 10)}.csv`, clientName),
                    emailFinalizeResult.csv!,
                  )
                }
              >
                Download the list again
              </Button>
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">Nothing was kept, so there's no list to download.</p>
          )}
        </Card>
      )}

      {finalizeResult && (
        <div>
          <Button variant="secondary" onClick={handleDeleteList}>
            Upload another file
          </Button>
        </div>
      )}
    </div>
  );
}

type ReviewContact = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  list_assignment: string | null;
  flagged: boolean;
};

// Matches updateReviewContact's `fields` param exactly (see soi-builder.ts) -
// shared between ReviewTab and FinalCombinedListStep, the two tables that
// edit real, saved contacts directly.
type ReviewEditDraft = Partial<{
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  zip: string;
}>;

function positionKey(clientId: string, stepKey: string): string {
  return `soi-review-position:${clientId}:${stepKey}`;
}

function ReviewTab({
  clientId,
  clientName,
  lastProcessReport,
  onExport,
}: {
  clientId: string;
  clientName: string;
  lastProcessReport: ProcessReport | null;
  onExport: () => void;
}) {
  const [stepKey, setStepKey] = useState<(typeof REVIEW_STEPS)[number]["key"]>("complete");
  const step = REVIEW_STEPS.find((s) => s.key === stepKey) ?? REVIEW_STEPS[0];
  const editable = step.kind === "review";
  const [contacts, setContacts] = useState<ReviewContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [leftOffId, setLeftOffId] = useState<string | null>(null);
  const [jumpTo, setJumpTo] = useState<string | null>(null);
  // Bumped after every saved checkbox change, so DatabaseBreakdown's
  // checked/total numbers refetch and stay live rather than only updating on
  // the next Process run.
  const [refreshSignal, setRefreshSignal] = useState(0);
  const rowRefs = useMemo(() => new Map<string, HTMLTableRowElement>(), []);

  // Inline pencil-icon editing, 2026-11-05 (see the shared helpers' header
  // comment above EditIconButton for the full "why"). This table reads real,
  // already-saved `contacts` rows with a stable id, so an edit here is a
  // direct `updateReviewContact` write, not a client-side override like the
  // Append Data tables use.
  const [editingContactId, setEditingContactId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<ReviewEditDraft>({});
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    setSearch("");
    setJumpTo(null);
    setLoadError(null);
    setEditingContactId(null);
    setEditDraft({});

    // "Final Combined List" gets its own dedicated Full Contact / Needs Data
    // component below (FinalCombinedListStep) instead of the generic table -
    // it fetches its own data, so skip the generic fetch entirely here.
    if (step.key === "final_full_contact") {
      setContacts([]);
      setLoading(false);
      setLeftOffId(null);
      return;
    }

    setLoading(true);
    const request = Promise.all(step.lists.map((l) => getSoiReviewCandidates({ data: { clientId, listAssignment: l } })));
    request
      .then((results) => setContacts(results.flat()))
      // A failed fetch used to just leave this list empty with no
      // explanation while the error surfaced as an uncaught rejection
      // elsewhere - show it here instead, on the step it actually happened
      // on, so it's obvious this is "the list failed to load" rather than
      // "this list is genuinely empty."
      .catch((e) => setLoadError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));

    if (step.kind === "review") {
      try {
        setLeftOffId(localStorage.getItem(positionKey(clientId, step.key)));
      } catch {
        setLeftOffId(null);
      }
    } else {
      setLeftOffId(null);
    }
  }, [clientId, step]);

  function savePosition(contactId: string) {
    try {
      localStorage.setItem(positionKey(clientId, step.key), contactId);
    } catch {
      // Browser storage isn't available - resume just won't be offered next time.
    }
  }

  async function toggle(contactId: string, next: boolean) {
    setContacts((cs) => cs.map((c) => (c.id === contactId ? { ...c, flagged: next } : c)));
    savePosition(contactId);
    await setSoiReviewFlag({ data: { clientId, contactId, reviewType: "primary", flagged: next } });
    setRefreshSignal((n) => n + 1);
  }

  async function toggleAll(next: boolean) {
    const ids = filtered.map((c) => c.id);
    setContacts((cs) => cs.map((c) => (ids.includes(c.id) ? { ...c, flagged: next } : c)));
    await Promise.all(
      ids.map((id) => setSoiReviewFlag({ data: { clientId, contactId: id, reviewType: "primary", flagged: next } })),
    );
    setRefreshSignal((n) => n + 1);
  }

  function startEdit(c: ReviewContact) {
    setEditingContactId(c.id);
    setEditDraft({
      first_name: c.first_name ?? "",
      last_name: c.last_name ?? "",
      email: c.email ?? "",
      phone: c.phone ?? "",
      address: c.address ?? "",
      city: c.city ?? "",
      state: c.state ?? "",
      zip: c.zip ?? "",
    });
  }

  function cancelEdit() {
    setEditingContactId(null);
    setEditDraft({});
  }

  async function saveEdit(contactId: string) {
    setSavingEdit(true);
    try {
      const fields = editDraft;
      await updateReviewContact({ data: { clientId, contactId, fields } });
      setContacts((cs) => cs.map((c) => (c.id === contactId ? { ...c, ...fields } : c)));
      setEditingContactId(null);
      setEditDraft({});
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingEdit(false);
    }
  }

  const q = search.trim().toLowerCase();
  const filtered = q
    ? contacts.filter((c) =>
        [c.first_name, c.last_name, c.email, c.phone].some((v) => (v ?? "").toLowerCase().includes(q)),
      )
    : contacts;
  const allChecked = filtered.length > 0 && filtered.every((c) => c.flagged);
  const showListColumn = step.kind === "review" && step.lists.length > 1;
  // Same full-address layout on every screen, not just Incomplete, so Mike
  // can see how the data sorts on any list at a glance.
  const showAddressColumns = true;
  const leftOffContact = leftOffId ? contacts.find((c) => c.id === leftOffId) : undefined;
  const stepCopy = STEP_COPY[step.key];
  // Live "how many will actually make the final list" math for every
  // editable review step, so Mike can reconcile without downloading
  // anything. email_list/incomplete are opt-IN (checked = kept), so the
  // number that matters is how many are checked; "Your Most Complete Data"
  // (direct_mail/email_phone) is opt-OUT (checked = removed), so the number
  // that matters is how many are UNCHECKED - i.e. total minus checked.
  const checkedCount = contacts.filter((c) => c.flagged).length;
  const showCheckedCount = step.kind === "review";
  const makesFinalListCount = step.kind === "review" && step.optOut ? contacts.length - checkedCount : checkedCount;

  useEffect(() => {
    if (!jumpTo) return;
    const row = rowRefs.get(jumpTo);
    if (row) row.scrollIntoView({ behavior: "smooth", block: "center" });
    setJumpTo(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTo]);

  return (
    <div>
      <DatabaseBreakdown clientId={clientId} lastProcessReport={lastProcessReport} refreshSignal={refreshSignal} />
      <div className="mt-5 rounded-2xl border border-border bg-card p-4">
        <h2 className="font-display text-lg font-semibold">Review your contacts, one list at a time</h2>
        <p className="mt-1 text-sm text-muted-foreground">Click each step below. Everyone you keep goes into your final marketable database, even if information is missing.</p>
        <div role="tablist" aria-label="Contact review steps" className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {REVIEW_STEPS.map((s, index) => (
            <button
              key={s.key}
              role="tab"
              aria-selected={stepKey === s.key}
              aria-controls="contact-review-panel"
              onClick={() => setStepKey(s.key)}
              className={`flex min-h-24 items-center gap-3 rounded-xl border-2 px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                stepKey === s.key ? "border-primary bg-primary text-primary-foreground shadow-lg shadow-primary/20" : "border-border bg-secondary text-foreground hover:border-primary hover:bg-primary/15"
              }`}
            >
              <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full border border-current text-sm font-bold">{index + 1}</span>
              <span className="min-w-0 text-sm font-semibold">{s.label}<span className={`mt-1 block text-xs font-normal ${stepKey === s.key ? "text-primary-foreground" : "text-muted-foreground"}`}>{s.key === "final_full_contact" ? "Combine & download" : s.optOut ? "Check to remove" : "Check to keep"}</span></span>
            </button>
          ))}
        </div>
      </div>
      <div id="contact-review-panel" role="tabpanel" aria-label={step.label}>
      {step.key === "final_full_contact" ? (
        <FinalCombinedListStep clientId={clientId} clientName={clientName} onExport={onExport} />
      ) : (
        <>
          {stepCopy ? (
            <div className="mt-4">
              <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">{stepCopy.headline}</h1>
              <p className="mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">{stepCopy.subheadline}</p>
              {showCheckedCount ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  <span className="font-semibold text-foreground">
                    {makesFinalListCount}/{contacts.length}
                  </span>{" "}
                  {step.kind === "review" && step.optOut
                    ? "will make your final list — checked contacts get removed."
                    : "checked off — these are the ones that'll make your final list."}
                </p>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">
                  {contacts.length} contact{contacts.length === 1 ? "" : "s"} on this list.
                </p>
              )}
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">
              {contacts.length} contact{contacts.length === 1 ? "" : "s"} on this list. {step.description}
            </p>
          )}

          {leftOffContact && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-background/40 px-4 py-3">
              <p className="text-sm text-muted-foreground">
                You left off around{" "}
                <span className="font-semibold text-foreground">
                  {leftOffContact.first_name} {leftOffContact.last_name}
                </span>{" "}
                last time.
              </p>
              <div className="flex gap-2">
                <Button onClick={() => setJumpTo(leftOffContact.id)}>Jump back there</Button>
                <Button variant="secondary" onClick={() => setLeftOffId(null)}>
                  Start from the top
                </Button>
              </div>
            </div>
          )}

          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, or phone…"
            className="mt-4 w-full max-w-md rounded-2xl border border-border bg-background px-4 py-2.5 text-sm outline-none ring-ring transition focus:ring-2"
          />

          <Card className="mt-4">
            {loading ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : loadError ? (
              <p className="text-sm text-destructive">Couldn't load this list: {loadError}</p>
            ) : (
              <div className="overflow-x-auto">
                {/* FIXED (2026-09-25) — per Mike: "we can't see the keep all
                    section from when you look at the name... the user needs
                    to now scroll left to see what the name is and scroll
                    right... the entire view needs to be shifted over or
                    expanded so that you can see every column." Root cause:
                    with 8-9 columns of real address data this table is wider
                    than the page, so the overflow-x-auto div has to scroll —
                    unavoidable on most screens without dropping columns
                    Mike didn't ask to drop. Instead of removing columns,
                    First name / Last name are now frozen (sticky) on the
                    left and the checkbox column is frozen on the right, so
                    whichever way you scroll to read Email/Address/Zip/etc.,
                    the name AND the checkbox stay on screen the whole time
                    — you never lose track of who you're looking at. Padding
                    also tightened slightly (pr-6 → pr-4) so more columns
                    fit before scrolling is even needed. Same fix applied to
                    the "Needs Data" table below in FinalCombinedListStep,
                    which had the identical layout and would hit the same
                    complaint. */}
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="sticky left-0 z-10 w-24 min-w-24 max-w-24 truncate bg-background pb-2 pr-4">
                        First name
                      </th>
                      <th className="sticky left-24 z-10 w-28 min-w-28 max-w-28 truncate border-r border-border bg-background pb-2 pr-4">
                        Last name
                      </th>
                      <th className="pb-2 pr-4">Email</th>
                      <th className="whitespace-nowrap pb-2 pr-4">Phone</th>
                      {showAddressColumns && <th className="pb-2 pr-4">Address</th>}
                      <th className="whitespace-nowrap pb-2 pr-4">City</th>
                      {showAddressColumns && (
                        <>
                          <th className="whitespace-nowrap pb-2 pr-4">State</th>
                          <th className="whitespace-nowrap pb-2 pr-4">Zip</th>
                        </>
                      )}
                      {showListColumn && <th className="whitespace-nowrap pb-2 pr-4">List</th>}
                      {editable && (
                        <th className="sticky right-0 z-10 whitespace-nowrap border-l border-border bg-background pb-2 pl-3">
                          <label className="flex items-center gap-1.5">
                            <input type="checkbox" checked={allChecked} onChange={(e) => toggleAll(e.target.checked)} />
                            {step.optOut ? "Remove all" : "Keep all"}
                          </label>
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((c) => {
                      const isEditing = editable && editingContactId === c.id;
                      return (
                        <tr
                          key={c.id}
                          ref={(el) => {
                            if (el) rowRefs.set(c.id, el);
                            else rowRefs.delete(c.id);
                          }}
                          className={`border-t border-border ${c.id === leftOffId ? "bg-secondary/40" : ""}`}
                        >
                          {/* Sticky cells stay fully opaque (not the row's
                              bg-secondary/40 "left off" tint) on purpose —
                              they need a solid backing so the columns
                              scrolling underneath them don't show through. */}
                          <td
                            title={c.first_name || undefined}
                            className="sticky left-0 z-10 w-24 min-w-24 max-w-24 truncate bg-background py-2 pr-4"
                          >
                            <EditableTextCell
                              value={c.first_name}
                              editing={isEditing}
                              draftValue={editDraft.first_name ?? ""}
                              onDraftChange={(v) => setEditDraft((d) => ({ ...d, first_name: v }))}
                            />
                          </td>
                          <td
                            title={c.last_name || undefined}
                            className="sticky left-24 z-10 w-28 min-w-28 max-w-28 truncate border-r border-border bg-background py-2 pr-4"
                          >
                            <EditableTextCell
                              value={c.last_name}
                              editing={isEditing}
                              draftValue={editDraft.last_name ?? ""}
                              onDraftChange={(v) => setEditDraft((d) => ({ ...d, last_name: v }))}
                            />
                          </td>
                          <td className="py-2 pr-4">
                            <EditableTextCell
                              value={c.email}
                              editing={isEditing}
                              draftValue={editDraft.email ?? ""}
                              onDraftChange={(v) => setEditDraft((d) => ({ ...d, email: v }))}
                            />
                          </td>
                          <td className="whitespace-nowrap py-2 pr-4">
                            <EditableTextCell
                              value={c.phone}
                              editing={isEditing}
                              draftValue={editDraft.phone ?? ""}
                              onDraftChange={(v) => setEditDraft((d) => ({ ...d, phone: v }))}
                            />
                          </td>
                          {showAddressColumns && (
                            <td className="py-2 pr-4">
                              <EditableTextCell
                                value={c.address}
                                editing={isEditing}
                                draftValue={editDraft.address ?? ""}
                                onDraftChange={(v) => setEditDraft((d) => ({ ...d, address: v }))}
                              />
                            </td>
                          )}
                          <td className="whitespace-nowrap py-2 pr-4">
                            <EditableTextCell
                              value={c.city}
                              editing={isEditing}
                              draftValue={editDraft.city ?? ""}
                              onDraftChange={(v) => setEditDraft((d) => ({ ...d, city: v }))}
                            />
                          </td>
                          {showAddressColumns && (
                            <>
                              <td className="whitespace-nowrap py-2 pr-4">
                                <EditableTextCell
                                  value={c.state}
                                  editing={isEditing}
                                  draftValue={editDraft.state ?? ""}
                                  onDraftChange={(v) => setEditDraft((d) => ({ ...d, state: v }))}
                                />
                              </td>
                              <td className="whitespace-nowrap py-2 pr-4">
                                <EditableTextCell
                                  value={c.zip}
                                  editing={isEditing}
                                  draftValue={editDraft.zip ?? ""}
                                  onDraftChange={(v) => setEditDraft((d) => ({ ...d, zip: v }))}
                                />
                              </td>
                            </>
                          )}
                          {showListColumn && (
                            <td className="whitespace-nowrap py-2 pr-4">
                              <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                {LIST_LABELS[c.list_assignment ?? ""] ?? c.list_assignment}
                              </span>
                            </td>
                          )}
                          {editable && (
                            <td className="sticky right-0 z-10 border-l border-border bg-background py-2 pl-3">
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={c.flagged}
                                  onChange={(e) => toggle(c.id, e.target.checked)}
                                />
                                {isEditing ? (
                                  <SaveCancelIconButtons
                                    onSave={() => saveEdit(c.id)}
                                    onCancel={cancelEdit}
                                    saving={savingEdit}
                                  />
                                ) : (
                                  <EditIconButton onClick={() => startEdit(c)} />
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {filtered.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    {contacts.length === 0 ? "Nobody on this list." : "No matches for that search."}
                  </p>
                )}
              </div>
            )}
          </Card>
        </>
      )}
      </div>
    </div>
  );
}

// Type of one entry in exportSoiList's `contacts` array (used by the
// needs_data_list / needs_data_download scopes) - pulled from exportSoiList's
// own return type instead of hand-duplicated, so this can never drift out of
// sync with what the server function actually returns.
type NeedsDataContact = NonNullable<Awaited<ReturnType<typeof exportSoiList>>["contacts"]>[number];

function FinalCombinedListStep({ clientId, clientName, onExport }: { clientId: string; clientName: string; onExport: () => void }) {
  const [combinedCount, setCombinedCount] = useState<number | null>(null);
  const [view, setView] = useState<"summary" | "select">("summary");
  const [fullContactCount, setFullContactCount] = useState<number | null>(null);
  const [needsData, setNeedsData] = useState<NeedsDataContact[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectAllBusy, setSelectAllBusy] = useState(false);

  // Inline pencil-icon editing, 2026-11-05 - same direct updateReviewContact
  // write as ReviewTab above (this table also reads real, saved `contacts`
  // rows with a stable id).
  const [editingContactId, setEditingContactId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<ReviewEditDraft>({});
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    setView("summary");
    setLoading(true);
    setLoadError(null);
    Promise.all([
      getSoiListView({ data: { clientId, view: "final_full_contact" } }),
      getSoiListView({ data: { clientId, view: "combine_marketable" } }),
      exportSoiList({ data: { clientId, scope: "needs_data_list" } }),
    ])
      .then(([fullContact, combined, needs]) => {
        setCombinedCount(combined.length);
        setFullContactCount(fullContact.length);
        setNeedsData(needs.contacts ?? []);
      })
      .catch((e) => setLoadError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, [clientId]);

  async function downloadCsv(scope: string) {
    setDownloading(scope);
    try {
      // Bug fix, 2026-10-15: this screen's own Full Contact count above
      // comes from getSoiListView's final_full_contact branch (correct,
      // already fixed) - but the download used to go through the remote
      // export-lists Edge Function instead, which still has a known
      // URL-length-limit bug for a big client and came back with a
      // header-only, zero-row CSV for one of Mike's clients despite the
      // on-screen count showing 391. exportSoiListLocal reuses the exact
      // same local logic the on-screen count already uses, so the two can
      // never disagree again. "needs_data_download" (a different scope,
      // used only from the "select" view below) is untouched - not reported
      // broken, still goes through the original remote function.
      const result =
        (scope === "final_full_contact" || scope === "combine_marketable")
          ? await exportSoiListLocal({ data: { clientId, scope } })
          : await exportSoiList({ data: { clientId, scope } });
      for (const [name, content] of Object.entries(result.files ?? {})) {
        const blob = new Blob([content], { type: "text/csv" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = withClientSuffix(name, clientName);
        a.click();
        URL.revokeObjectURL(url);
      }
    } finally {
      setDownloading(null);
    }
  }

  async function toggleSelected(contactId: string, next: boolean) {
    setNeedsData((cur) => (cur ? cur.map((c) => (c.id === contactId ? { ...c, already_selected: next } : c)) : cur));
    await setSoiReviewFlag({ data: { clientId, contactId, reviewType: "datazap_append", flagged: next } });
  }

  // Bulk version of toggleSelected, added 2026-10-12 per Mike's "select all
  // button" request on this screen — applies to whichever rows are
  // currently visible (so it respects the search box: searching first, then
  // "Select all" only checks off the filtered matches, not the whole list).
  // Only fires a setSoiReviewFlag call for rows that actually need to
  // change, same no-op-skipping care toggleSelected's callers already rely
  // on elsewhere in this file.
  async function toggleAllVisible(contacts: NeedsDataContact[], next: boolean) {
    const ids = new Set(contacts.map((c) => c.id));
    setNeedsData((cur) => (cur ? cur.map((c) => (ids.has(c.id) ? { ...c, already_selected: next } : c)) : cur));
    await Promise.all(
      contacts
        .filter((c) => c.already_selected !== next)
        .map((c) =>
          setSoiReviewFlag({ data: { clientId, contactId: c.id, reviewType: "datazap_append", flagged: next } }),
        ),
    );
  }

  function startEdit(c: NeedsDataContact) {
    setEditingContactId(c.id);
    setEditDraft({
      first_name: c.first_name ?? "",
      last_name: c.last_name ?? "",
      email: c.email ?? "",
      phone: c.phone ?? "",
      address: c.address ?? "",
      city: c.city ?? "",
      state: c.state ?? "",
      zip: c.zip ?? "",
    });
  }

  function cancelEdit() {
    setEditingContactId(null);
    setEditDraft({});
  }

  async function saveEdit(contactId: string) {
    setSavingEdit(true);
    try {
      const fields = editDraft;
      await updateReviewContact({ data: { clientId, contactId, fields } });
      setNeedsData((cur) => (cur ? cur.map((c) => (c.id === contactId ? { ...c, ...fields } : c)) : cur));
      setEditingContactId(null);
      setEditDraft({});
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingEdit(false);
    }
  }

  if (loadError) {
    return (
      <Card className="mt-4">
        <p className="text-sm text-destructive">Couldn't load this list: {loadError}</p>
      </Card>
    );
  }

  if (loading || !needsData) {
    return (
      <Card className="mt-4">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </Card>
    );
  }

  if (view === "select") {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? needsData.filter((c) =>
          [c.first_name, c.last_name, c.email, c.phone].some((v) => (v ?? "").toLowerCase().includes(q)),
        )
      : needsData;
    const selectedCount = needsData.filter((c) => c.already_selected).length;
    // Drives the header button's label/behavior — respects the search box,
    // same as toggleAllVisible itself: with no search typed, "filtered" is
    // just everyone, so this is a plain select-all; with a search typed, it
    // only covers the visible matches.
    const allFilteredSelected = filtered.length > 0 && filtered.every((c) => c.already_selected);
    async function onSelectAllClick() {
      setSelectAllBusy(true);
      try {
        await toggleAllVisible(filtered, !allFilteredSelected);
      } finally {
        setSelectAllBusy(false);
      }
    }
    return (
      <div className="mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold">Needs Data — select who to research</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Datazap charges per contact appended, so check off only the people worth paying to research.{" "}
              {selectedCount} selected.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setView("summary")}>
              ← Back
            </Button>
            <Button
              onClick={() => downloadCsv("needs_data_download")}
              disabled={downloading === "needs_data_download" || selectedCount === 0}
            >
              {downloading === "needs_data_download" ? "Preparing…" : "Download selected for Datazap"}
            </Button>
          </div>
        </div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email, or phone…"
          className="mt-4 w-full max-w-md rounded-2xl border border-border bg-background px-4 py-2.5 text-sm outline-none ring-ring transition focus:ring-2"
        />
        <Card className="mt-4">
          <div className="overflow-x-auto">
            {/* Same frozen-columns fix as the review table above (2026-09-25) —
                identical column layout, same scrolling complaint would apply. */}
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="sticky left-0 z-10 w-24 min-w-24 max-w-24 truncate bg-background pb-2 pr-4">
                    First name
                  </th>
                  <th className="sticky left-24 z-10 w-28 min-w-28 max-w-28 truncate border-r border-border bg-background pb-2 pr-4">
                    Last name
                  </th>
                  <th className="pb-2 pr-4">Email</th>
                  <th className="whitespace-nowrap pb-2 pr-4">Phone</th>
                  <th className="pb-2 pr-4">Address</th>
                  <th className="whitespace-nowrap pb-2 pr-4">City</th>
                  <th className="whitespace-nowrap pb-2 pr-4">State</th>
                  <th className="whitespace-nowrap pb-2 pr-4">Zip</th>
                  <th className="whitespace-nowrap pb-2 pr-4">Missing</th>
                  <th className="sticky right-0 z-10 whitespace-nowrap border-l border-border bg-background pb-2 pl-3">
                    {/* "Select all" button, added 2026-10-12 per Mike's
                        request on this exact screen — toggles every
                        currently-visible (filtered) row at once instead of
                        making someone click each checkbox by hand. Flips to
                        "Clear all" once everything visible is already
                        checked, so it's reversible with the same button. */}
                    <div className="flex items-center gap-2">
                      <span>Select</span>
                      <button
                        type="button"
                        onClick={onSelectAllClick}
                        disabled={selectAllBusy || filtered.length === 0}
                        className="text-xs font-medium normal-case text-primary underline-offset-2 transition-colors hover:underline disabled:opacity-60"
                      >
                        {selectAllBusy ? "Working…" : allFilteredSelected ? "Clear all" : "Select all"}
                      </button>
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => {
                  const isEditing = editingContactId === c.id;
                  return (
                    <tr key={c.id} className="border-t border-border">
                      <td
                        title={c.first_name || undefined}
                        className="sticky left-0 z-10 w-24 min-w-24 max-w-24 truncate bg-background py-2 pr-4"
                      >
                        <EditableTextCell
                          value={c.first_name}
                          editing={isEditing}
                          draftValue={editDraft.first_name ?? ""}
                          onDraftChange={(v) => setEditDraft((d) => ({ ...d, first_name: v }))}
                        />
                      </td>
                      <td
                        title={c.last_name || undefined}
                        className="sticky left-24 z-10 w-28 min-w-28 max-w-28 truncate border-r border-border bg-background py-2 pr-4"
                      >
                        <EditableTextCell
                          value={c.last_name}
                          editing={isEditing}
                          draftValue={editDraft.last_name ?? ""}
                          onDraftChange={(v) => setEditDraft((d) => ({ ...d, last_name: v }))}
                        />
                      </td>
                      <td className="py-2 pr-4">
                        <EditableTextCell
                          value={c.email}
                          editing={isEditing}
                          draftValue={editDraft.email ?? ""}
                          onDraftChange={(v) => setEditDraft((d) => ({ ...d, email: v }))}
                        />
                      </td>
                      <td className="whitespace-nowrap py-2 pr-4">
                        <EditableTextCell
                          value={c.phone}
                          editing={isEditing}
                          draftValue={editDraft.phone ?? ""}
                          onDraftChange={(v) => setEditDraft((d) => ({ ...d, phone: v }))}
                        />
                      </td>
                      <td className="py-2 pr-4">
                        <EditableTextCell
                          value={c.address}
                          editing={isEditing}
                          draftValue={editDraft.address ?? ""}
                          onDraftChange={(v) => setEditDraft((d) => ({ ...d, address: v }))}
                        />
                      </td>
                      <td className="whitespace-nowrap py-2 pr-4">
                        <EditableTextCell
                          value={c.city}
                          editing={isEditing}
                          draftValue={editDraft.city ?? ""}
                          onDraftChange={(v) => setEditDraft((d) => ({ ...d, city: v }))}
                        />
                      </td>
                      <td className="whitespace-nowrap py-2 pr-4">
                        <EditableTextCell
                          value={c.state}
                          editing={isEditing}
                          draftValue={editDraft.state ?? ""}
                          onDraftChange={(v) => setEditDraft((d) => ({ ...d, state: v }))}
                        />
                      </td>
                      <td className="whitespace-nowrap py-2 pr-4">
                        <EditableTextCell
                          value={c.zip}
                          editing={isEditing}
                          draftValue={editDraft.zip ?? ""}
                          onDraftChange={(v) => setEditDraft((d) => ({ ...d, zip: v }))}
                        />
                      </td>
                      <td className="py-2 pr-4">
                        <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {c.missing.join(", ") || "—"}
                        </span>
                      </td>
                      <td className="sticky right-0 z-10 border-l border-border bg-background py-2 pl-3">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={c.already_selected}
                            onChange={(e) => toggleSelected(c.id, e.target.checked)}
                          />
                          {isEditing ? (
                            <SaveCancelIconButtons
                              onSave={() => saveEdit(c.id)}
                              onCancel={cancelEdit}
                              saving={savingEdit}
                            />
                          ) : (
                            <EditIconButton onClick={() => startEdit(c)} />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filtered.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {needsData.length === 0 ? "Nobody needs more data." : "No matches for that search."}
              </p>
            )}
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      <Card className="border-primary/50 sm:col-span-2">
        <h2 className="font-display text-xl font-semibold">Your final marketable database</h2>
        <p className="mt-2 text-sm text-muted-foreground">All contacts kept in Your Most Complete Data, Email List, Incomplete and Non-qualified, plus appended contacts. Missing information does not exclude anyone you kept. Duplicates are merged.</p>
        <p className="mt-3 font-display text-3xl font-bold">{combinedCount ?? 0} <span className="text-base font-normal text-muted-foreground">contacts</span></p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button onClick={() => downloadCsv("combine_marketable")} disabled={downloading === "combine_marketable"}><Download className="mr-2 inline size-4" />{downloading === "combine_marketable" ? "Preparing…" : "Download final combined list"}</Button>
          <Button variant="secondary" onClick={onExport}>Go to Export <ArrowRight className="ml-2 inline size-4" /></Button>
        </div>
      </Card>
      <Card>
        <h2 className="font-display text-lg font-semibold">Full Contact</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Complete-record subset only. Contacts with missing fields are still included in your final marketable database.
        </p>
        <p className="mt-3 font-display text-3xl font-bold">{fullContactCount ?? 0}</p>
        <div className="mt-4">
          <Button onClick={() => downloadCsv("final_full_contact")} disabled={downloading === "final_full_contact"}>
            {downloading === "final_full_contact" ? "Preparing…" : "Download"}
          </Button>
        </div>
      </Card>
      <Card>
        <h2 className="font-display text-lg font-semibold">Needs Data</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Survived review but missing at least one field. Datazap charges per contact appended, so pick exactly who's
          worth paying to research rather than sending everyone.
        </p>
        <p className="mt-3 font-display text-3xl font-bold">{needsData.length}</p>
        <div className="mt-4">
          <Button variant="secondary" onClick={() => setView("select")}>
            Review &amp; select →
          </Button>
        </div>
      </Card>
    </div>
  );
}

// Reorganized 2026-10-15 per Mike: "we should have here, these lists broken
// into 2 sections. 'Marketable' is top bucket of lists... Then there can be
// a button to combine all into one final database... 'Non-Marketable' is
// the second list/bucket/column." Final Full Contact stays its own
// prominent button at top, unchanged position - it was already the one
// button Mike singled out by name ("ready to use)") before this reorg, and
// it's the one this round's bug fix is actually about. Facebook Audience
// doesn't fit either bucket (it's not a mailing/email list, it's an ad
// platform upload) so it gets its own small section at the bottom, same as
// before, just visually separated now instead of sitting in the same flat
// grid as everything else.
//
// `local: true` entries go through exportSoiListLocal (see soi-builder.ts's
// header comment on that function for why): the two brand-new buckets this
// round added, which only exist as local list_assignment values and were
// never in the remote export-lists Edge Function to begin with. Every
// `local: false` entry is untouched from before this reorg - still the
// original remote export-lists call.
const MARKETABLE_SCOPES = [
  { scope: "complete", label: "Your Most Complete Data — kept", local: true },
  { scope: "email_list", label: "Email List — kept", local: true },
  { scope: "incomplete", label: "Incomplete — kept", local: true },
  { scope: "nonqualified", label: "Non-qualified — kept", local: true },
  { scope: "appended_full_data", label: "Appended Full Data", local: true },
  { scope: "appended_email", label: "Appended Email", local: true },
] as const;

const NON_MARKETABLE_SCOPES = [
  { scope: "realtor_excluded", label: "Realtor Excluded", local: false },
  { scope: "business_excluded", label: "Business Excluded", local: false },
] as const;

function ExportTab({ clientId, clientName }: { clientId: string; clientName: string }) {
  const [busyScope, setBusyScope] = useState<string | null>(null);

  async function runExport(scope: string, local: boolean) {
    setBusyScope(scope);
    try {
      const result = local
        ? await exportSoiListLocal({
            data: {
              clientId,
              scope: scope as "final_full_contact" | "appended_full_data" | "appended_email" | "combine_marketable" | "complete" | "email_list" | "incomplete" | "nonqualified",
            },
          })
        : await exportSoiList({ data: { clientId, scope } });
      for (const [name, content] of Object.entries(result.files ?? {})) {
        const blob = new Blob([content], { type: "text/csv" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = withClientSuffix(name, clientName);
        a.click();
        URL.revokeObjectURL(url);
      }
    } finally {
      setBusyScope(null);
    }
  }

  return (
    <div className="space-y-4">

      <Card>
        <h2 className="font-display text-lg font-semibold">Marketable</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          All contacts you kept, including Incomplete and Non-qualified contacts with missing information. Download one combined database or the kept contacts from each list below.
        </p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {MARKETABLE_SCOPES.map((s) => (
            <Button
              key={s.scope}
              variant="secondary"
              onClick={() => runExport(s.scope, s.local)}
              disabled={busyScope === s.scope}
            >
              {busyScope === s.scope ? "Preparing…" : s.label}
            </Button>
          ))}
        </div>
        <div className="mt-4 border-t border-border pt-4">
          <Button onClick={() => runExport("combine_marketable", true)} disabled={busyScope === "combine_marketable"}>
            {busyScope === "combine_marketable" ? "Preparing…" : "Combine all into one final database"}
          </Button>
          <p className="mt-2 text-sm text-muted-foreground">
            Combines everyone you kept on Direct Mail, Email/Phone, Email List, Incomplete, and Non-qualified — plus Appended Full Data
            and Appended Email above — into one CSV, matching and merging anyone who shows up more than once (by email,
            then phone, then name) instead of listing them twice. Being incomplete, or not yet selected for Datazap
            research, never keeps someone off this list — they just show up with whatever fields they already have.
          </p>
        </div>
      </Card>

      <Card>
        <h2 className="font-display text-lg font-semibold">Full Contact — complete-record subset</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Everyone who made it through review with a complete record (name, address, city, state, zip, email, AND phone)
          — a subset only. Use the combined Marketable download above to include everyone you kept, even with missing fields.
        </p>
        <div className="mt-3">
          <Button onClick={() => runExport("final_full_contact", true)} disabled={busyScope === "final_full_contact"}>
            {busyScope === "final_full_contact" ? "Preparing…" : "Download"}
          </Button>
        </div>
      </Card>


      <Card>
        <h2 className="font-display text-lg font-semibold">Non-Marketable</h2>
        <p className="mt-1 text-sm text-muted-foreground">Realtors and businesses excluded from your marketing lists. Kept Incomplete and Non-qualified contacts are in Marketable above.</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {NON_MARKETABLE_SCOPES.map((s) => (
            <Button
              key={s.scope}
              variant="secondary"
              onClick={() => runExport(s.scope, s.local)}
              disabled={busyScope === s.scope}
            >
              {busyScope === s.scope ? "Preparing…" : s.label}
            </Button>
          ))}
        </div>
      </Card>

      <Card>
        <h2 className="font-display text-lg font-semibold">Facebook Audience</h2>
        <p className="mt-1 text-sm text-muted-foreground">Everyone targetable, formatted for an ad platform upload.</p>
        <div className="mt-3">
          <Button
            variant="secondary"
            onClick={() => runExport("facebook_audience", false)}
            disabled={busyScope === "facebook_audience"}
          >
            {busyScope === "facebook_audience" ? "Preparing…" : "Download"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
