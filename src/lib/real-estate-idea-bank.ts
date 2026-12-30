import type { TieInAngle, TieInAudience, TieInPlan } from "./real-estate-tie-ins";

export type IdeaPurpose = "expertise" | "referral" | "community";

// Purposes the caption writer is offered. The bank also stores gratitude,
// personal and holiday ideas for reference; those posts stay with the photo.
export const CAPTION_IDEA_PURPOSES: IdeaPurpose[] = ["expertise", "referral", "community"];

export type RealEstateIdea = TieInAngle & {
  purpose: IdeaPurpose;
  audiences: TieInAudience[];
  keywords: string[];
  photoGuidance: string;
  // Month numbers (1-12) the idea fits; empty or left out means any month.
  months?: number[] | undefined;
  // Community ideas: the kind of question to ask, in neutral words.
  question?: string | null | undefined;
};

const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/**
 * The month number being written. The app names a month "January 2027";
 * "2027-01" is read too. Without a month, today's month.
 */
export function ideaMonthNumber(month: string | undefined, now: Date = new Date()): number {
  const text = (month ?? "").trim().toLowerCase();
  const word = text.match(/^[a-z]{3,}/)?.[0];
  const named = word ? MONTH_NAMES.findIndex((name) => name.startsWith(word)) : -1;
  if (named >= 0) return named + 1;
  const m = text.match(/^\d{4}-(\d{1,2})/);
  const n = m ? Number(m[1]) : now.getMonth() + 1;
  return n >= 1 && n <= 12 ? n : now.getMonth() + 1;
}

/** A Thanksgiving idea belongs in November only; an idea with no months fits any month. */
export function ideaInSeason(months: number[] | null | undefined, monthNumber: number): boolean {
  return !months?.length || months.includes(monthNumber);
}

export const BASELINE_WRITING_RULE =
  "BASELINE + CLIENT VOICE: the baseline supplies the subject and intent, not the wording, personality or a client story. Write it through this person's verbatim interview, My Brand and learned edits. The photo supports the idea; it need not cause it. A simple portrait can accompany a useful housing observation without a contrived analogy. Do not describe the picture and then tack on a professional nod. Never invent an experience to connect them. If the media contradicts the idea, choose another suitable subject. Vary the opening, storytelling approach and ending, not just the nouns. Do not turn personal, gratitude or community pieces into work posts.";

function hash(text: string): number {
  let h = 2166136261;
  for (const char of text) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  return h >>> 0;
}

function normalized(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Prefer concepts not mentioned recently, then rotate deterministically within a run. */
export function rankedBaselineIdeas(plan: TieInPlan, purpose: RealEstateIdea["purpose"]): RealEstateIdea[] {
  if (!plan.audience) return [];
  const monthNumber = ideaMonthNumber(plan.month);
  const history = plan.recentCaptions.map((caption) => ` ${normalized(caption)} `);
  const score = (idea: RealEstateIdea) => history.reduce((total, caption, i) =>
    total + (idea.keywords.some((keyword) => caption.includes(` ${normalized(keyword)} `)) ? history.length - i : 0), 0);
  const ranked = (plan.ideaBank ?? [])
    .filter((idea) => idea.purpose === purpose && idea.audiences.includes(plan.audience!) && ideaInSeason(idea.months, monthNumber))
    .map((idea) => ({ idea, score: score(idea), order: hash(`${plan.seed}:${plan.month ?? plan.startAt}:${idea.id}`) }))
    .sort((a, b) => a.score - b.score || a.order - b.order || a.idea.id.localeCompare(b.idea.id));
  // Don't wrap onto a recently used idea while untouched ideas remain.
  const fresh = ranked.filter((item) => item.score === 0);
  const ideas = (fresh.length ? fresh : ranked).map((item) => item.idea);
  // One timely idea leads the month when the season has one; the rest rotate.
  const seasonal = ideas.findIndex((idea) => idea.months?.length);
  if (seasonal > 0) ideas.unshift(...ideas.splice(seasonal, 1));
  return ideas;
}

/** A local question idea for a community post: offered, never required. */
export function communityIdeaLine(plan: TieInPlan, offset: number): string | undefined {
  const idea = baselineIdeaFor(plan, offset, "community");
  if (!idea) return undefined;
  return `${idea.label}: ${idea.question?.trim() || idea.guide}`;
}

export function baselineIdeaFor(plan: TieInPlan, offset: number, purpose: RealEstateIdea["purpose"]): RealEstateIdea | null {
  const ideas = rankedBaselineIdeas(plan, purpose);
  return ideas[Math.max(0, Math.floor(offset)) % ideas.length] ?? null;
}

export function baselineSubject(idea: RealEstateIdea): string {
  return `${idea.label}: ${idea.guide}\nSuitable supporting media (guidance, not facts about this photo): ${idea.photoGuidance}`;
}