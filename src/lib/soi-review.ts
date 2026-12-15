export const PRIMARY_REVIEW_LISTS = ["direct_mail", "email_phone", "email_list", "incomplete", "nonqualified"] as const;

export function isPrimaryReviewSurvivor(c: { list_assignment: string | null; flagged: boolean }): boolean {
  if (c.list_assignment === "direct_mail" || c.list_assignment === "email_phone") return !c.flagged;
  if (c.list_assignment === "email_list" || c.list_assignment === "incomplete" || c.list_assignment === "nonqualified") return c.flagged;
  return false;
}