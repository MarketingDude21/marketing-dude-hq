import { describe, expect, it } from "vitest";
import { claudeTokenBudget, parseMonthInfo, resumableContent } from "./claude-options";

describe("parseMonthInfo", () => {
  it("reads the month label the calendar stores", () => {
    expect(parseMonthInfo("December 2026")).toEqual({ monthName: "December", year: 2026, monthIndex: 11 });
  });
  it("reads the numeric form too", () => {
    expect(parseMonthInfo("2027-01")).toEqual({ monthName: "January", year: 2027, monthIndex: 0 });
  });
  it("refuses a month it cannot read instead of producing 'Invalid Date NaN'", () => {
    expect(() => parseMonthInfo("Smarch 2026")).toThrow();
    expect(() => parseMonthInfo("")).toThrow();
  });
});

describe("resumableContent", () => {
  it("drops trailing thinking blocks, which the API rejects at the end of a resumed reply", () => {
    const content = [{ type: "text" }, { type: "server_tool_use" }, { type: "thinking" }, { type: "thinking" }];
    expect(resumableContent(content)).toEqual([{ type: "text" }, { type: "server_tool_use" }]);
  });
  it("keeps thinking blocks that are not at the end", () => {
    const content = [{ type: "thinking" }, { type: "text" }];
    expect(resumableContent(content)).toEqual(content);
  });
});

describe("claudeTokenBudget", () => {
  it("leaves room for the searches on top of the writing", () => {
    expect(claudeTokenBudget(800, true)).toBeGreaterThanOrEqual(800 + 2000);
    expect(claudeTokenBudget(800, false)).toBe(800);
  });
});
