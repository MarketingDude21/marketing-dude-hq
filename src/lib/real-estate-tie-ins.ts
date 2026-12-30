// Professional pieces get specific subjects; personal pieces stay personal.
// Mike's reviewed baseline supplies ideas, the client's interview the voice.

import type { PostPurpose } from "./post-purposes";
import { baselineIdeaFor, baselineSubject, BASELINE_WRITING_RULE, communityIdeaLine, type RealEstateIdea } from "./real-estate-idea-bank";
import {
  categoryInstruction,
  generalExpertiseAngle,
  openCategoryInstruction,
  referralAngleFor,
  reelInstruction,
  socialCraftRules,
  type ReelKind,
} from "./social-strategy";

export type TieInAngle = { id: string; label: string; guide: string };
export type TieInAudience = "agent" | "lender";

const AGENT_ANGLES: TieInAngle[] = [
  { id: "local_life", label: "Local life", guide: "what living around here is actually like: the routines, the weekend habits, the reasons people stay once they move in. The person who knows the area, not the person selling it." },
  { id: "market_pulse", label: "The market right now", guide: "a plain-talk observation about how the market feels lately (busy, slow, buyers hesitating, sellers waiting), said the way they'd say it to a neighbor. No numbers, rates or statistics." },
  { id: "buying_steps", label: "How buying actually goes", guide: "one real step of buying a home: getting pre-approved, the first tour, writing an offer, the inspection, the appraisal, the final walk-through, getting the keys." },
  { id: "selling_steps", label: "How selling actually goes", guide: "one real step of selling: deciding it's time, getting the house ready, pricing it, photo day, showings while you still live there, reviewing offers, packing up." },
  { id: "expectations", label: "Expectation vs reality", guide: "something buyers or sellers expect that turns out differently: how long it takes, how many houses they see, what the inspection finds, how emotional it gets." },
  { id: "client_feelings", label: "What clients go through", guide: "the feelings people have in a move: nerves before an offer, the wait for an answer, second-guessing, relief at closing. Speak in general patterns, never a specific client." },
  { id: "house_details", label: "What people really want in a house", guide: "the details buyers fall for or regret skipping: the kitchen everyone ends up in, a porch, storage, light, the yard, the commute." },
  { id: "life_changes", label: "Why people move", guide: "the life change behind a move: a new baby, a new job, kids leaving, wanting less to take care of, wanting to be closer to family." },
  { id: "myths", label: "A myth worth clearing up", guide: "one thing people commonly get wrong about buying or selling (waiting for the perfect time, needing a perfect house, what an agent does all day), corrected lightly." },
  { id: "money_talk", label: "The money side, in plain words", guide: "how people think about affording a home: renting vs owning, what a payment really covers, equity building quietly over the years. No figures." },
  { id: "first_timers", label: "First-time buyers", guide: "what it's like doing this for the first time: not knowing the vocabulary, being afraid to ask, the moment it becomes real." },
  { id: "owning_a_home", label: "Life after closing", guide: "owning a home day to day: the project list, the thing that breaks the first month, seasonal upkeep, making a place yours." },
  { id: "behind_the_job", label: "Behind the scenes of the job", guide: "what the work is actually like: the late call, the lockbox that won't open, a Sunday open house, driving the same streets ten times, paperwork nobody sees." },
  { id: "the_one_they_call", label: "The friend people call", guide: "being the one friends and neighbors ask housing questions at a cookout, a game, the school pickup line, and being glad to be asked." },
  { id: "season_timing", label: "Time of year", guide: "how this time of year shows up in housing: who's moving now, what a house looks like this season, what people start thinking about." },
  { id: "one_tip", label: "One useful tip", guide: "a single practical thing a buyer, seller or homeowner should know, said in one breath the way they'd tell a friend. Not a list." },
  { id: "trained_eye", label: "What an agent notices", guide: "what their eye catches that other people miss when they walk into a place: the layout, the light, the thing that will matter at resale." },
  { id: "open_door", label: "An open door", guide: "a one-line, no-pressure reminder that they're around for housing questions whenever someone is curious. A friend offering, never a pitch." },
];

const LENDER_ANGLES: TieInAngle[] = [
  { id: "preapproval", label: "Getting pre-approved", guide: "why knowing what you can borrow comes first and how much calmer house hunting gets once you do." },
  { id: "rates_plain_talk", label: "Rates, in plain words", guide: "how people feel about rates lately and what actually matters more than the headline. No numbers or predictions." },
  { id: "payment_not_price", label: "Payment over price", guide: "shopping by a monthly payment you're comfortable with instead of the biggest number you qualify for." },
  { id: "down_payment_myths", label: "Down payment myths", guide: "one thing people get wrong about how much they need saved before they can buy, corrected lightly. No figures." },
  { id: "credit", label: "Credit, without the shame", guide: "how normal it is not to have perfect credit, and that the first conversation is about a plan, not a judgment." },
  { id: "loan_steps", label: "How a loan actually goes", guide: "one real step of the loan: the document hunt, underwriting, the appraisal, clear to close, signing day." },
  { id: "expectations", label: "Expectation vs reality", guide: "something borrowers expect that turns out differently: how long it takes, how many documents, how often plans change." },
  { id: "first_timers", label: "First-time buyers", guide: "what it's like doing this for the first time: the vocabulary, being afraid to ask, the moment the numbers make sense." },
  { id: "life_changes", label: "Why people borrow", guide: "the life change behind a loan: a growing family, a new job, a move closer to family, wanting more room or less." },
  { id: "equity", label: "Equity and refinancing", guide: "what the equity in a home can quietly do for an owner, and when a second look at a loan is worth it. No figures." },
  { id: "self_employed", label: "Not a standard paycheck", guide: "buying when income doesn't fit a neat box: self-employed, commission, a recent job change." },
  { id: "budget_comfort", label: "Comfortable, not maxed out", guide: "leaving room in the budget for the rest of life: the kids' sports, the trip, the roof that will need replacing." },
  { id: "behind_the_job", label: "Behind the scenes of the job", guide: "what the work is actually like: the late text, the missing bank statement, the call that the loan is approved." },
  { id: "the_one_they_call", label: "The friend people call", guide: "being the one friends ask money and mortgage questions at a cookout or a game, and being glad to be asked." },
  { id: "one_tip", label: "One useful tip", guide: "a single practical thing a future buyer or homeowner should know about financing, said in one breath to a friend." },
  { id: "open_door", label: "An open door", guide: "a one-line, no-pressure reminder that they're around to run numbers whenever someone is curious. Never a pitch." },
];

export function tieInAngles(audience: TieInAudience): TieInAngle[] {
  return audience === "lender" ? LENDER_ANGLES : AGENT_ANGLES;
}

// Realtors and lenders get the angle list; any other profession keeps its
// own open-ended work nod.
export function tieInAudience(profession: string | undefined): TieInAudience | null {
  const p = (profession ?? "").trim().toLowerCase();
  if (/lender|mortgage|loan officer|loan originator/.test(p)) return "lender";
  if (p === "" || p === "realtor" || p === "real estate agent" || p === "real estate" || p === "agent") return "agent";
  return null;
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// The order one client walks through the list. Each pass through the list
// is shuffled differently, and a pass never opens with the angle the last
// one closed on.
function cycleOrder(audience: TieInAudience, seed: string, cycle: number): TieInAngle[] {
  const order = [...tieInAngles(audience)];
  let state = hash(`${seed}:${cycle}`) || 1;
  for (let i = order.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const a = order[i];
    const b = order[j];
    if (a && b) {
      order[i] = b;
      order[j] = a;
    }
  }
  if (cycle > 0) {
    const previous = cycleOrder(audience, seed, cycle - 1);
    const last = previous[previous.length - 1];
    if (last && order[0]?.id === last.id && order.length > 1) {
      const first = order.shift();
      if (first) order.push(first);
    }
  }
  return order;
}

// The angle for a client's Nth post. Consecutive positions never repeat an
// angle until the whole list has been used.
export function tieInForPosition(audience: TieInAudience, seed: string, position: number): TieInAngle {
  const angles = tieInAngles(audience);
  const n = Math.max(0, Math.floor(position));
  const order = cycleOrder(audience, seed, Math.floor(n / angles.length));
  const angle = order[n % angles.length] ?? angles[0];
  if (!angle) throw new Error("No tie-in angles are defined.");
  return angle;
}

export type TieInPlan = {
  audience: TieInAudience | null;
  seed: string;
  // How many posts this client already has: where the rotation picks up.
  startAt: number;
  recentCaptions: string[];
  // Named for a profession outside real estate and lending, which has no
  // angle list of its own.
  profession?: string | undefined;
  // The month being written ("2027-01"); picks the month's referral angle.
  month?: string | undefined;
  // The other pieces planned for this month, so pieces written side by side
  // know about each other.
  monthPlan?: string[] | undefined;
  ideaBank?: RealEstateIdea[] | undefined;
};

const RECENT_SHOWN = 20;
const RECENT_MAX_CHARS = 1000;

export function recentCaptionLines(captions: (string | null | undefined)[]): string[] {
  return captions
    .map((c) => (c ?? "").replace(/\s+/g, " ").trim())
    .filter((c) => c.length > 0)
    .slice(0, RECENT_SHOWN)
    // The repeated work nod is often at the end. Preserve both ends.
    .map((c) => (c.length > RECENT_MAX_CHARS ? `${c.slice(0, 650)} … ${c.slice(-350)}` : c));
}

export function expertWriterRole(audience: TieInAudience | null, profession: string | undefined): string {
  const field =
    audience === "lender"
      ? "mortgage lending"
      : audience === "agent"
        ? "real estate"
        : `the work of a ${profession?.trim() || "local professional"}`;
  const knows =
    audience === "lender"
      ? "how people really finance a home, what the process feels like from application to closing, the local community, and what borrowers worry about and expect"
      : audience === "agent"
        ? "the local community, how the market behaves, how buying and selling really go step by step, and what buyers, sellers and homeowners worry about and expect"
        : "the day to day of that work, the local community, and what their customers worry about and expect";
  return (
    `You write as a senior social media strategist, copywriter and storyteller for individual professionals whose business runs on relationships, trust and referrals, with years inside ${field}. You know ${knows}. ` +
    "You are marketing this one person, as someone who knows them well would, so the people who know them keep them in mind and recommend them. " +
    "You take a real photo or clip from their life and find the strongest thing it lets them say. Not every post mentions their work; across the month people are reminded who they are and what they do, without anything sounding like an ad. " +
    "Never invent a statistic, price, rate, client, sale or event.\n\n"
  );
}

function workWord(plan: TieInPlan): string {
  return plan.audience === "lender"
    ? "mortgage lending"
    : plan.audience === "agent"
      ? "real estate"
      : plan.profession?.trim() || "their profession";
}

// The expertise subject for this post: rotated per client so a month never
// circles back to one tie-in.
export function expertiseSubjectForPlan(plan: TieInPlan, offset = 0): string {
  const idea = baselineIdeaFor(plan, offset, "expertise");
  if (idea) return baselineSubject(idea);
  if (!plan.audience) return `${generalExpertiseAngle(plan.startAt + offset)}.`;
  const angle = tieInForPosition(plan.audience, plan.seed, plan.startAt + offset);
  return `${angle.label}: ${angle.guide}`;
}

export type PieceJob = {
  // The category assigned by the monthly plan. Left out for an extra scan, a
  // rescan or Content Creator, where the writer decides.
  purpose?: PostPurpose | null | undefined;
  format?: "post" | "reel" | undefined;
  // The assigned job of a monthly Reel; null or left out means the writer decides.
  reelKind?: ReelKind | null | undefined;
};

// The block added to a caption prompt: what the piece is for, the craft
// rules, the rest of the month and what was written recently. `offset` is
// this piece's place within the batch being written, so pieces written side
// by side get different subjects. This is the only place a caption is told
// what it is for and how to mention the work.
export function tieInInstruction(plan: TieInPlan | undefined, offset = 0, job: PieceJob = {}): string {
  if (!plan) return "";
  const work = workWord(plan);
  const parts: string[] = [];
  const hasBaseline = Boolean(plan.audience && plan.ideaBank?.length);
  const subject = expertiseSubjectForPlan(plan, offset);
  if (job.format === "reel") {
    parts.push(reelInstruction(job.reelKind ?? null, work));
    if (hasBaseline && (!job.reelKind || job.reelKind === "expertise" || job.reelKind === "industry")) {
      parts.push(`If this Reel's job is professional, use this fresh baseline subject: ${subject}. Keep the assigned Reel job; personal Reels stay personal.`);
    }
  } else if (job.purpose) {
    parts.push(
      categoryInstruction(job.purpose, work, {
        expertiseAngle: job.purpose === "expertise" ? subject : undefined,
        referralAngle: job.purpose === "referral" ? (baselineIdeaFor(plan, offset, "referral")?.guide ?? referralAngleFor(plan.seed, plan.month, offset)) : undefined,
        communityIdea: job.purpose === "community" && hasBaseline ? communityIdeaLine(plan, offset) : undefined,
        ideaFirst: hasBaseline,
      }),
    );
  } else {
    parts.push(openCategoryInstruction(work, subject));
  }
  if (hasBaseline && (job.format === "reel"
    ? !job.reelKind || job.reelKind === "expertise" || job.reelKind === "industry"
    : !job.purpose || job.purpose === "expertise" || job.purpose === "referral")) parts.push(BASELINE_WRITING_RULE);
  if (job.format !== "reel" && (!job.purpose || job.purpose === "expertise" || job.purpose === "referral")) {
    parts.push(
      'Worn-out lines you must not write in any form: "same energy I bring to", "that\'s what I do for my clients", "just like finding the right home", "home is where", "helping families find", "that\'s why I love what I do".',
    );
  }
  parts.push(socialCraftRules(plan.profession));
  if (plan.monthPlan?.length) {
    parts.push(
      "THE REST OF THIS MONTH, being written alongside this piece. Each has its own job; do not cover the same subject, story or question as any of them:\n" +
        plan.monthPlan.map((line, i) => `${i + 1}. ${line}`).join("\n"),
    );
  }
  if (plan.recentCaptions.length) {
    parts.push(
      "ALREADY WRITTEN FOR THIS PERSON RECENTLY. Do not reuse the subject, story, recommendation question, thank-you, opening move, closing line or sentence shape of any of these:\n" +
        plan.recentCaptions.map((c, i) => `${i + 1}. ${c}`).join("\n"),
    );
  }
  return `\n${parts.join("\n\n")}\n`;
}
