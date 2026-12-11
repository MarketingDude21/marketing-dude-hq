import { describe, expect, it } from "vitest";
import { supabaseErrorMessage } from "./marketing";

// Regression test for the exact bug Mike reported 2026-12-11: "no emails
// are coming out for January" turned out to be generateMonthlyBatch
// rejecting with a raw Supabase error object (not a real Error instance),
// which the client showed as the literal text "[object Object]" — zero
// information, impossible to diagnose from the UI. supabaseErrorMessage is
// the fix: it always returns a real, readable string, whatever shape the
// thing it's given actually is.
describe("supabaseErrorMessage", () => {
  it("uses the real message when a Supabase-style error object has one", () => {
    expect(supabaseErrorMessage({ message: "duplicate key value violates unique constraint" }, "fallback")).toBe(
      "duplicate key value violates unique constraint",
    );
  });

  it("falls back when the error has no message, is null, or the message is blank", () => {
    expect(supabaseErrorMessage(null, "Couldn't save this.")).toBe("Couldn't save this.");
    expect(supabaseErrorMessage(undefined, "Couldn't save this.")).toBe("Couldn't save this.");
    expect(supabaseErrorMessage({}, "Couldn't save this.")).toBe("Couldn't save this.");
    expect(supabaseErrorMessage({ message: "" }, "Couldn't save this.")).toBe("Couldn't save this.");
    expect(supabaseErrorMessage({ message: "   " }, "Couldn't save this.")).toBe("Couldn't save this.");
  });

  it("never returns the literal '[object Object]' for a plain error object", () => {
    // This is the actual failure mode Mike saw on screen: `throw error`
    // on a Supabase PostgrestError, caught downstream by
    // `reason instanceof Error ? reason.message : String(reason)`, which
    // for a plain object always produces this exact useless string.
    const postgrestError = { message: undefined, code: "23505", details: "Key already exists.", hint: null };
    const result = supabaseErrorMessage(postgrestError, "fallback");
    expect(result).not.toBe("[object Object]");
    expect(result).toBe("fallback");
  });
});
