// Shared settings for every direct Claude request in this app.

// The current model "thinks" before answering unless told otherwise, and that
// thinking is paid for out of max_tokens. With the small budgets used here it
// ate the whole allowance and left no text, so posts, emails, captions and
// carousels silently came back empty. "between_tools" turns that off.
export const CLAUDE_NO_PRETHINKING = { type: "between_tools" } as const;

// Web search calls also spend their allowance on the searches themselves and
// the short notes between them, so the writing needs room on top of that.
export function claudeTokenBudget(maxTokens: number, webSearch: boolean): number {
  return webSearch ? maxTokens + 3000 : maxTokens;
}

type ClaudeBlock = { type?: string };

// A paused reply is sent back so the model can keep going, but the API
// rejects an assistant message whose last block is a thinking block.
export function resumableContent<T extends ClaudeBlock>(content: T[]): T[] {
  let end = content.length;
  while (end > 0) {
    const type = content[end - 1]?.type;
    if (type !== "thinking" && type !== "redacted_thinking") break;
    end--;
  }
  return content.slice(0, end);
}

// Month labels are stored as "December 2026"; some callers pass "2026-12".
const MONTH_LABELS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function parseMonthInfo(value: string): { monthName: string; year: number; monthIndex: number } {
  const text = value.trim();
  const numeric = text.match(/^(\d{4})-(\d{1,2})$/);
  const named = text.match(/^([A-Za-z]+)\s+(\d{4})$/);
  let year = NaN;
  let monthIndex = -1;
  if (numeric) {
    year = Number(numeric[1]);
    monthIndex = Number(numeric[2]) - 1;
  } else if (named) {
    year = Number(named[2]);
    monthIndex = MONTH_LABELS.findIndex((m) => m.toLowerCase() === named[1]!.toLowerCase());
  }
  const monthName = MONTH_LABELS[monthIndex];
  if (!monthName || !Number.isFinite(year)) throw new Error(`Couldn't read the month "${value}".`);
  return { monthName, year, monthIndex };
}
