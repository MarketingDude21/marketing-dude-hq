// Which automatic emails a month's content run includes.

// Per Mike 2026-12-13: all four email templates go out every month. The
// Market Update used to be limited to January, April, July and October.
export function marketUpdateDueThisMonth(monthIndex: number): boolean {
  return Number.isInteger(monthIndex) && monthIndex >= 0 && monthIndex <= 11;
}
