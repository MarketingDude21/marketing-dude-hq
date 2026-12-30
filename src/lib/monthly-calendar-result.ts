type CalendarResult = { created: number; failures: string[]; emailAudience: string | null };

/** One extra attempt only when a calendar writer explicitly failed. */
export function calendarNeedsRetry(result: CalendarResult): boolean {
  return result.failures.length > 0;
}

/** A second request skips already saved pieces; only new pieces add up. */
export function combineCalendarAttempts<T extends CalendarResult>(first: T, retry: T): T {
  return { ...retry, created: first.created + retry.created };
}

export function calendarRunNote(result: CalendarResult): string {
  const source = result.emailAudience
    ? "calendar items, video scripts and monthly emails"
    : "calendar items and video scripts";
  const made = result.created
    ? `Generated ${result.created} piece${result.created === 1 ? "" : "s"} from this month's ${source}.`
    : `No new ${source} were needed; the saved pieces are already here.`;
  return result.emailAudience ? made : `${made} Automatic monthly emails are for realtors and lenders only.`;
}
