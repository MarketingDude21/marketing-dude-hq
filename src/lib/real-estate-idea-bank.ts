import type { TieInAngle, TieInAudience, TieInPlan } from "./real-estate-tie-ins";

export type RealEstateIdea = TieInAngle & {
  purpose: "expertise" | "referral";
  audiences: TieInAudience[];
  keywords: string[];
  photoGuidance: string;
};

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
  const history = plan.recentCaptions.map((caption) => ` ${normalized(caption)} `);
  const score = (idea: RealEstateIdea) => history.reduce((total, caption, i) =>
    total + (idea.keywords.some((keyword) => caption.includes(` ${normalized(keyword)} `)) ? history.length - i : 0), 0);
  const ranked = (plan.ideaBank ?? [])
    .filter((idea) => idea.purpose === purpose && idea.audiences.includes(plan.audience!))
    .map((idea) => ({ idea, score: score(idea), order: hash(`${plan.seed}:${plan.month ?? plan.startAt}:${idea.id}`) }))
    .sort((a, b) => a.score - b.score || a.order - b.order || a.idea.id.localeCompare(b.idea.id));
  // Don't wrap onto a recently used idea while untouched ideas remain.
  const fresh = ranked.filter((item) => item.score === 0);
  return (fresh.length ? fresh : ranked).map((item) => item.idea);
}

export function baselineIdeaFor(plan: TieInPlan, offset: number, purpose: RealEstateIdea["purpose"]): RealEstateIdea | null {
  const ideas = rankedBaselineIdeas(plan, purpose);
  return ideas[Math.max(0, Math.floor(offset)) % ideas.length] ?? null;
}

export function baselineSubject(idea: RealEstateIdea): string {
  return `${idea.label}: ${idea.guide}\nSuitable supporting media (guidance, not facts about this photo): ${idea.photoGuidance}`;
}