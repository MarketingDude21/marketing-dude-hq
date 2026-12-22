// Every monthly photo post is given its job BEFORE it is written, so the
// month is planned as one campaign instead of labelled afterwards.
// Mike's content strategy (2026-12-22): a full month of 8 photo posts is
// 2 expertise, 2 gratitude, 1 personal, 1 community or recommendation,
// 1 referral appreciation (always) and 1 creative-freedom post.
// Anything made beyond that format (extra scans, rescans, Content Creator)
// has no assigned job: the writer picks the strongest one for the photo.

export type PostPurpose = "expertise" | "gratitude" | "personal" | "community" | "referral" | "other";

export const POST_PURPOSES: PostPurpose[] = ["expertise", "gratitude", "personal", "community", "referral", "other"];

export const MONTHLY_POST_FORMAT = 8;

// The order slots are filled as a month grows toward 8, so a smaller month
// keeps the most important jobs. The referral post is always first.
const SLOT_ORDER: PostPurpose[] = [
  "referral",
  "expertise",
  "gratitude",
  "personal",
  "community",
  "expertise",
  "gratitude",
  "other",
];

export type PurposeCounts = Record<PostPurpose, number>;

export function emptyPurposeCounts(): PurposeCounts {
  return { expertise: 0, gratitude: 0, personal: 0, community: 0, referral: 0, other: 0 };
}

/** How a month of `total` photo posts divides up. Posts past 8 have no assigned job. */
export function purposeTargets(total: number): PurposeCounts {
  const counts = emptyPurposeCounts();
  for (const purpose of SLOT_ORDER.slice(0, Math.max(0, Math.floor(total)))) counts[purpose]++;
  return counts;
}

// Posts saved before 2026-12-22 used four labels, where "gratitude" meant
// the referral thank-you. New posts save `post_category`.
const LEGACY_LANES: Record<string, PostPurpose> = {
  gratitude: "referral",
  local: "community",
  real_estate: "expertise",
  personal_brand: "personal",
};

/** The category a saved post holds, whichever format it was saved in. */
export function savedPostPurpose(
  metadata: { post_category?: string | null; scan_lane?: string | null } | null | undefined,
): PostPurpose | null {
  const current = metadata?.post_category;
  if (current && (POST_PURPOSES as string[]).includes(current)) return current as PostPurpose;
  const legacy = metadata?.scan_lane;
  return legacy ? (LEGACY_LANES[legacy] ?? null) : null;
}

export type PurposeCandidate = {
  id: string;
  // What the photo honestly supports, best fit first.
  fits: PostPurpose[];
};

// purpose null: no assigned job, the writer decides.
export type PurposeAssignment = { id: string; purpose: PostPurpose | null };

const MAX_EXPERTISE = 3;

/**
 * Chooses which photos become this run's posts and what each one is for.
 * `already` is what this month already holds, so a top-up run completes the
 * format instead of starting it again, and posts past the 8 are left open.
 */
export function planPostPurposes(
  candidates: PurposeCandidate[],
  requested: number,
  already: PurposeCounts = emptyPurposeCounts(),
): PurposeAssignment[] {
  const want = Math.max(0, Math.min(Math.floor(requested), candidates.length));
  if (!want) return [];
  const alreadyTotal = POST_PURPOSES.reduce((n, p) => n + already[p], 0);
  const formatSlots = Math.max(0, Math.min(want, MONTHLY_POST_FORMAT - alreadyTotal));
  const targets = purposeTargets(alreadyTotal + formatSlots);
  const have = { ...already };
  const need = (p: PostPurpose) => Math.max(0, targets[p] - have[p]);

  const remaining = [...candidates];
  const chosen: PurposeAssignment[] = [];
  const takeWhere = (test: (c: PurposeCandidate) => boolean): PurposeCandidate | undefined => {
    const i = remaining.findIndex(test);
    return i === -1 ? undefined : remaining.splice(i, 1)[0];
  };
  const assign = (pick: PurposeCandidate | undefined, purpose: PostPurpose) => {
    if (!pick) return false;
    chosen.push({ id: pick.id, purpose });
    have[purpose]++;
    return true;
  };
  const room = () => chosen.length < formatSlots;
  const fitsBest = (p: PostPurpose) => (c: PurposeCandidate) => c.fits[0] === p;
  const fitsAt = (p: PostPurpose) => (c: PurposeCandidate) => c.fits.includes(p);

  // The referral post always happens: a photo that shows the people they
  // serve or the work when there is one, otherwise any photo to say it around.
  if (need("referral") > 0 && room()) {
    assign(takeWhere(fitsAt("referral")) ?? takeWhere(fitsAt("expertise")) ?? takeWhere(() => true), "referral");
  }
  // These three only happen when a photo honestly supports them.
  for (const purpose of ["community", "gratitude", "other"] as const) {
    while (need(purpose) > 0 && room()) {
      if (!assign(takeWhere(fitsBest(purpose)) ?? takeWhere(fitsAt(purpose)), purpose)) break;
    }
  }
  while (need("expertise") > 0 && room()) {
    if (!assign(takeWhere(fitsBest("expertise")) ?? takeWhere(fitsAt("expertise")), "expertise")) break;
  }
  while (need("personal") > 0 && room()) {
    if (!assign(takeWhere(fitsBest("personal")) ?? takeWhere(fitsAt("personal")) ?? takeWhere(() => true), "personal")) break;
  }
  // Any photo can start an expertise post; the photo is only the starting point.
  while (need("expertise") > 0 && room()) {
    if (!assign(takeWhere(() => true), "expertise")) break;
  }
  // A slot no photo could fill honestly goes to what the next photo does show.
  while (room()) {
    const pick = takeWhere(() => true);
    if (!pick) break;
    assign(pick, flexiblePurpose(pick.fits, have));
  }
  // Past the monthly format the writer decides.
  while (chosen.length < want) {
    const pick = takeWhere(() => true);
    if (!pick) break;
    chosen.push({ id: pick.id, purpose: null });
  }
  return chosen;
}

function flexiblePurpose(fits: PostPurpose[], have: PurposeCounts): PostPurpose {
  for (const fit of fits) {
    if (fit === "referral") continue;
    if (fit === "expertise" && have.expertise >= MAX_EXPERTISE) continue;
    if (fit === "gratitude" && have.gratitude >= 2) continue;
    if (fit === "other" && have.other >= 1) continue;
    return fit;
  }
  return "personal";
}

/** The purpose a stand-in photo takes when the planned photo could not be written. */
export function purposeForReplacement(planned: PostPurpose | null, fits: PostPurpose[]): PostPurpose | null {
  if (planned === null || planned === "referral" || planned === "expertise" || planned === "personal") return planned;
  if (fits.includes(planned)) return planned;
  return fits.find((f) => f !== "referral") ?? "personal";
}

const FIT_WORDS: [RegExp, PostPurpose][] = [
  [/referral|client/i, "referral"],
  [/gratitude|thank|appreciat/i, "gratitude"],
  [/community|local|recommend/i, "community"],
  [/expertise|work|real[ _-]?estate/i, "expertise"],
  [/personal|life|relatable/i, "personal"],
  [/other|creative|humor|season/i, "other"],
];

/** Reads the planning look at one photo: "DESCRIPTION: ...\nFITS: community, personal". */
export function parsePhotoLook(raw: string): { description: string; fits: PostPurpose[] } | null {
  const description = raw.match(/DESCRIPTION:\s*(.+)/i)?.[1]?.trim() ?? "";
  if (!description) return null;
  const fitsLine = raw.match(/FITS:\s*(.+)/i)?.[1] ?? "";
  const fits: PostPurpose[] = [];
  for (const word of fitsLine.split(/[,;/|]/)) {
    const match = FIT_WORDS.find(([pattern]) => pattern.test(word));
    if (match && !fits.includes(match[1])) fits.push(match[1]);
  }
  return { description, fits: fits.length ? fits : ["personal"] };
}

/** Reads the category the writer chose when the choice was left to it. */
export function parseChosenCategory(raw: string): PostPurpose | null {
  const word = raw.match(/CATEGORY:\s*(.+)/i)?.[1] ?? "";
  return FIT_WORDS.find(([pattern]) => pattern.test(word))?.[1] ?? null;
}

export const PHOTO_LOOK_PROMPT =
  "Look at this photo and answer two things, nothing else. Describe only what is visible or what the note confirms; never guess who people are, where it is or what occasion it was.\n" +
  "DESCRIPTION: one plain sentence of what is actually in the photo.\n" +
  "FITS: which of these kinds of post the photo honestly supports, best fit first, separated by commas. Use only these words:\n" +
  "- expertise: a moment from the work itself or one that naturally opens a point about it, such as a desk, a laptop, paperwork, a house, a sign, keys, an office or a meeting\n" +
  "- gratitude: something this person would plainly be thankful for, such as family, friends, pets, a milestone, a tradition or a good day\n" +
  "- personal: their everyday life, such as hobbies, sports, food, coffee, travel, fitness, routines or a funny moment\n" +
  "- community: a local business, restaurant, park, trail, event or landmark, or anything that naturally invites a local recommendation question\n" +
  "- referral: the people they serve or work with, a thank-you card or gift, or a clear picture of them at work\n" +
  "- other: an unusual, funny, seasonal or surprising picture that deserves a creative idea of its own\n" +
  "List one word when only one fits. If the photo shows nothing you can describe, write DESCRIPTION: unreadable.";
