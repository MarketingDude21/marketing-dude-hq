// Mike's monthly social media strategy (2026-12-22). What each photo post,
// Reel and carousel is FOR lives here; how a person sounds stays with their
// own words (interview-voice.ts) and the owner rules stay in
// writing-rules.ts. Emails and spoken video scripts do not use this file.

import type { PostPurpose } from "./post-purposes";
import { professionKind } from "./profession";

export const CATEGORY_LABELS: Record<PostPurpose, string> = {
  expertise: "Expertise",
  gratitude: "Gratitude",
  personal: "Personal",
  community: "Community",
  referral: "Referral thank-you",
  other: "Creative",
};

// Rotated month to month so the referral post is never the same thank-you.
export const REFERRAL_ANGLES = [
  "appreciation for referrals",
  "appreciation for introductions",
  "gratitude for repeat business",
  "gratitude for the professional relationships around their work",
  "appreciation for the trust people place in them",
  "why they enjoy this profession",
  "why helping people matters to them",
  "appreciation for past clients",
  "the kinds of people they help",
  "how much relationships matter in their business",
  "what it means to be recommended by someone who knows them",
] as const;

/** The referral angle for a month ("2027-01"): a different one every month, per client. */
export function referralAngleFor(seed: string, month: string | undefined, shift = 0): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  const m = month?.match(/^(\d{4})-(\d{1,2})/);
  const monthNumber = m ? Number(m[1]) * 12 + Number(m[2]) : 0;
  const index = (h + monthNumber + Math.max(0, Math.floor(shift))) % REFERRAL_ANGLES.length;
  return REFERRAL_ANGLES[index] ?? REFERRAL_ANGLES[0];
}

// Expertise angles for professions without a list of their own.
export const GENERAL_EXPERTISE_ANGLES = [
  "a problem they solve for people",
  "a common frustration their customers have",
  "a question they get asked all the time",
  "something people commonly get wrong about their field",
  "a mistake customers often make",
  "something customers do not understand about how the work goes",
  "a behind-the-scenes part of the job customers rarely see",
  "a lesson their years in the work taught them",
  "a situation where professional guidance makes a difference",
  "what people should know before making an important decision in their field",
] as const;

export function generalExpertiseAngle(position: number): string {
  const n = Math.max(0, Math.floor(position)) % GENERAL_EXPERTISE_ANGLES.length;
  return GENERAL_EXPERTISE_ANGLES[n] ?? GENERAL_EXPERTISE_ANGLES[0];
}

/** What one photo post is for. `work` is "real estate", "lending" or the profession. */
export function categoryInstruction(
  purpose: PostPurpose,
  work: string,
  detail: { expertiseAngle?: string | undefined; referralAngle?: string | undefined; communityIdea?: string | undefined; ideaFirst?: boolean | undefined } = {},
): string {
  switch (purpose) {
    case "expertise":
      return (
        `WHAT THIS POST IS FOR: expertise. Remind people what this person does by showing how they help and what they know about ${work}, ${detail.ideaFirst ? "starting from the baseline subject, with the picture supporting it" : "starting from what is in the picture"}. ` +
        (detail.expertiseAngle ? `The subject this time: ${detail.expertiseAngle} Use this subject and no other. ` : "") +
        "Show the expertise, never claim it. Tell it as a story, an observation, an opinion or a relatable situation; not a list of tips and not a lesson. Never tell people to hire them. " +
        (detail.ideaFirst ? "The photo does not require an analogy to the subject. Keep it honest and never make up a scene or client experience." : "The link from the photo to the point must feel natural; if this subject cannot be linked honestly, use the nearest related one.")
      );
    case "gratitude":
      return (
        "WHAT THIS POST IS FOR: gratitude. Something in this picture that this person is plainly glad to have in their life: people, a pet, a place, a milestone, an ordinary good day. " +
        "A simple honest thank-you is enough; it needs no life lesson and no mention of their work. Keep it from turning sentimental or inspirational. " +
        'Unless they talk this way themselves, never write "feeling blessed", "my heart is full", "it\'s the little things", "so incredibly grateful", "a beautiful reminder", "life moves fast" or "this is what it\'s all about". ' +
        "Never invent a relationship or a feeling the photo or the note does not confirm."
      );
    case "personal":
      return (
        "WHAT THIS POST IS FOR: personal and relatable. Give people one more reason to like and remember this person: an everyday observation, a hobby, a funny or familiar moment from the picture. " +
        "Do not mention their work, do not turn the moment into a business lesson, and do not make it inspirational. No call to action."
      );
    case "community":
      return (
        "WHAT THIS POST IS FOR: community. Either a local favorite shown in the picture, or a genuine request for a local recommendation the picture naturally leads to, such as the best locally owned coffee, pizza, trail or weekend spot. " +
        "Ask one specific, easy question this person would really want answered, in their own words. " +
        (detail.communityIdea ? `A question idea that has not been used lately, to take only if the picture honestly leads to it (otherwise ignore it): ${detail.communityIdea} ` : "") +
        'Never write engagement bait such as "drop your answer below", "sound off in the comments", "let me know in the comments", "who agrees" or "tag someone". ' +
        "Name a business or place only when the note from the agent or readable signage confirms it; never invent a visit, an endorsement or a recommendation. Knowing and caring about the area is the reminder of what they do, so add no other."
      );
    case "referral":
      return (
        `WHAT THIS POST IS FOR: the month's referral appreciation and professional reminder. It must be clear that this person works in ${work} and who or what they help with, while thanking the people who support that work. ` +
        (detail.referralAngle ? `The angle this month: ${detail.referralAngle}. ` : "") +
        "Appreciative, never transactional: do not ask for referrals, do not sound like they need business, no pressure, no guilt, no offer or incentive. " +
        "Do not claim a specific referral, client or sale happened; thank people for the trust it takes to recommend someone. Tie it honestly to what is in the picture, and make it a different thank-you than any recent one."
      );
    case "other":
      return (
        "WHAT THIS POST IS FOR: creative freedom. Ask what an experienced marketer who knows this person would do with this picture if there were no categories: humor, a throwback, a seasonal note, a surprising observation, an entertaining comment. " +
        "It does not have to teach, promote, thank or ask anything; making people smile is enough. Creative freedom never allows an invented story, opinion or claim."
      );
  }
}

/** For a post with no assigned job: extra scans, rescans and Content Creator. */
export function openCategoryInstruction(work: string, expertiseAngle?: string): string {
  return (
    "WHAT THIS POST IS FOR: you decide. Look at the picture and choose the ONE job it does best for this person, considering what they posted recently so their feed stays varied:\n" +
    `- expertise: shows how they help and what they know about ${work}, as a story or observation, never a tip list or a pitch` +
    (expertiseAngle ? ` (a fresh subject if you choose this: ${expertiseAngle})` : "") +
    "\n" +
    "- gratitude: something in the picture they are plainly glad to have, said simply, no life lesson\n" +
    "- personal: a relatable or funny everyday moment, with no mention of their work\n" +
    "- community: a local favorite, or one genuine question asking for a local recommendation\n" +
    `- referral: appreciation for the people who trust and recommend them, making clear they work in ${work}, never asking for business\n` +
    "- other: any stronger creative idea, such as humor, a throwback or a seasonal note\n" +
    "Do that one job only. Do not add a reminder of their work to a personal, gratitude or community post."
  );
}

export type ReelKind = "industry" | "personal" | "expertise" | "other";

const REEL_ORDER: ReelKind[] = ["industry", "personal", "expertise", "other"];

/** The job of a month's Nth Reel (0-based). Reels past the four have no assigned job. */
export function reelKindForSlot(slot: number): ReelKind | null {
  return Number.isInteger(slot) && slot >= 0 ? (REEL_ORDER[slot] ?? null) : null;
}

const REEL_BASICS =
  "Entertaining before educational, never a sales message. The first on-screen line must land the idea at once, with no introduction. Keep on-screen text short enough to read comfortably, and make the Reel understandable without the caption. The caption adds to the Reel instead of repeating its on-screen text.";

export function reelInstruction(kind: ReelKind | null, work: string): string {
  const job =
    kind === "industry"
      ? `WHAT THIS REEL IS FOR: a humorous or relatable take on ${work}, such as expectation versus reality, something only people in the field understand, or a common misconception, built from what the clip or photo actually shows.`
      : kind === "personal"
        ? "WHAT THIS REEL IS FOR: personal and entertaining. Their life, interests or humor as shown; no mention of their work and no lesson."
        : kind === "expertise"
          ? `WHAT THIS REEL IS FOR: expertise or behind the scenes. One thing about ${work} people do not usually see or realize, shown rather than taught.`
          : kind === "other"
            ? "WHAT THIS REEL IS FOR: creative freedom. A seasonal, local or simply entertaining idea that suits what is shown."
            : `WHAT THIS REEL IS FOR: you decide. Choose the one job the clip or photo does best: a humorous or relatable take on ${work}, a personal and entertaining moment with no mention of work, a behind-the-scenes look at the work, or any stronger creative idea.`;
  return `${job} ${REEL_BASICS} Never invent a client, a testimonial, a result or a situation that is not shown.`;
}

/** The job of a month's Nth carousel (0-based): the first teaches, the second is free. */
export function carouselInstruction(slot: number, work: string): string {
  return slot === 0
    ? `an EXPERTISE carousel: useful knowledge about ${work}, such as common mistakes, a misconception, a frequently asked question, things people should know, or a problem this person helps solve`
    : "a FLEXIBLE carousel with a different purpose, structure and tone than an expertise one: a local favorite, a personal interest, humor, a story, a seasonal topic or an entertaining observation. It does not have to teach";
}

export const CAROUSEL_SHAPE =
  "Slide 1 is the cover: a clear, specific headline that gives a reason to swipe, never a greeting. Each following slide adds one new thing, with no filler and nothing repeated. The last slide is a satisfying ending: a takeaway, a punchline, or a natural invitation when one fits; never an automatic sales pitch. Keep each slide short enough to read at a glance. The caption introduces or adds to the carousel instead of repeating the slides.";

function complianceLine(profession: string | undefined): string {
  const kind = professionKind(profession);
  if (kind === "lender")
    return "No interest rate, payment or approval claims, and nothing that reads as a lending guarantee.";
  if (kind === "realtor")
    return "Nothing that describes who should or should not live somewhere (fair housing), and no promised sale price or outcome.";
  const p = (profession ?? "").toLowerCase();
  if (/attorney|lawyer|legal/.test(p))
    return "No promised legal outcomes, case results, client details or individual legal advice.";
  if (/financ|advis|wealth|account|cpa|insur/.test(p))
    return "No promised returns or savings and no individual financial advice.";
  return "No guaranteed outcomes and no advice aimed at one person's situation.";
}

// Craft rules for social posts only. Kept short on purpose: the person's own
// voice outranks all of it, and every phrase here is allowed when they
// really talk that way.
export function socialCraftRules(profession: string | undefined): string {
  return (
    "SOCIAL POST CRAFT (the person's own way of talking outranks all of this):\n" +
    "- You are marketing the person, not a company. The picture is the starting point, not always the subject; do not simply describe what people can already see, and do not force a deeper meaning, a metaphor or a business lesson onto it.\n" +
    "- People in a photo are not clients, family, coworkers or friends unless the note says so. Do not assume a closing, a sale, a win, a trip, an owner or a location.\n" +
    "- One clear idea. Do not end every post with a question or a call to action, and do not say the same thing twice in different words.\n" +
    '- No stock openings: "Let\'s be honest", "Here\'s the thing", "In today\'s fast-paced world", "If there\'s one thing I\'ve learned", "People always ask me", "Nobody talks about this", "Can we talk about", "It\'s not about X, it\'s about Y", "A little reminder", "Unpopular opinion".\n' +
    '- No marketing filler: "navigating the complexities", "ever-changing landscape", "your trusted partner", "making dreams a reality", "more than just a transaction", "every step of the way", "let\'s make it happen", "game changer", "level up", "here\'s to new beginnings", "whether you\'re buying, selling or just curious".\n' +
    "- No rows of dramatic one-line paragraphs, forced groups of three, artificial suspense or motivational endings. Emojis and hashtags only if this person uses them, and sparingly.\n" +
    "- No invented conversations, quotes, client stories, statistics or testimonials, no false urgency and no fear. " +
    complianceLine(profession) +
    "\n" +
    "- Before you finish, read it as them: would they say this out loud to people they know? Cut anything robotic, over-polished, dramatic or promotional, without adding any new claim."
  );
}
