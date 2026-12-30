import { describe, it, expect } from "vitest";
import { calendarNeedsRetry, combineCalendarAttempts, calendarRunNote } from "./monthly-calendar-result";
describe("monthly calendar attempts", () => {
  it("retries a failed piece, not a successful or empty run", () => {
    expect(calendarNeedsRetry({ created: 7, failures: ["Local Letter failed"], emailAudience: "realtor" })).toBe(true);
    expect(calendarNeedsRetry({ created: 8, failures: [], emailAudience: "realtor" })).toBe(false);
    expect(calendarNeedsRetry({ created: 0, failures: [], emailAudience: null })).toBe(false);
  });
  it("counts only new pieces and retains the second attempt's real failures", () => {
    expect(combineCalendarAttempts(
      { created: 7, failures: ["Local Letter failed"], emailAudience: "lender" },
      { created: 1, failures: [], emailAudience: "lender" },
    )).toEqual({ created: 8, failures: [], emailAudience: "lender" });
    expect(combineCalendarAttempts(
      { created: 7, failures: ["Local Letter failed"], emailAudience: "lender" },
      { created: 0, failures: ["Local Letter still failed"], emailAudience: "lender" },
    ).failures).toEqual(["Local Letter still failed"]);
  });
  it("doesn't claim that other professions got monthly emails", () => {
    expect(calendarRunNote({ created: 4, failures: [], emailAudience: null })).toBe("Generated 4 pieces from this month's calendar items and video scripts. Automatic monthly emails are for realtors and lenders only.");
  });
});
