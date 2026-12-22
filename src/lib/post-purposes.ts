// Every monthly photo post is given its job BEFORE it is written, so the
// month's format is built on purpose instead of labelled afterwards.
// Mike (2026-12-22): one referral thank-you, two local posts when the
// photos support them, the rest split between the work and their own life.

export type PostPurpose = "gratitude" | "local" | "real_estate" | "personal_brand";

export const POST_PURPOSES: PostPurpose[] = ["gratitude", "local", "real_estate", "personal_brand"];

export type PurposeCounts = Record<PostPurpose, number>;

export function emptyPurposeCounts(): PurposeCounts {
  return { gratitude: 0, local: 0, real_estate: 0, personal_brand: 0 };
}

/** How a month of `total` photo posts divides up. A full month is 8. */
export function purposeTargets(total: number): PurposeCounts {
  const n = Math.max(0, Math.floor(total));
  const gratitude = n >= 1 ? 1 : 0;
  const local = n >= 6 ? 2 : n >= 2 ? 1 : 0;
  const rest = n - gratitude - local;
  const realEstate = Math.ceil(rest / 2);
  return { gratitude, local, real_estate: realEstate, personal_brand: rest - realEstate };
}

export type PurposeCandidate = {
  id: string;
  // What the photo honestly supports, best fit first.
  fits: PostPurpose[];
};

export type PurposeAssignment = { id: string; purpose: PostPurpose };

function workOrLife(fits: PostPurpose[]): PostPurpose {
  return fits.find((f) => f === "real_estate" || f === "personal_brand") ?? "personal_brand";
}

/**
 * Chooses which photos become this run's posts and what each one is for.
 * `already` is what this month already holds, so a top-up run completes the
 * format instead of starting it again.
 */
export function planPostPurposes(
  candidates: PurposeCandidate[],
  requested: number,
  already: PurposeCounts = emptyPurposeCounts(),
): PurposeAssignment[] {
  const want = Math.max(0, Math.min(Math.floor(requested), candidates.length));
  if (!want) return [];
  const alreadyTotal = POST_PURPOSES.reduce((n, p) => n + already[p], 0);
  const targets = purposeTargets(alreadyTotal + want);
  const need = (p: PostPurpose) => Math.max(0, targets[p] - already[p]);

  const remaining = [...candidates];
  const chosen: PurposeAssignment[] = [];
  const takeWhere = (test: (c: PurposeCandidate) => boolean): PurposeCandidate | undefined => {
    const i = remaining.findIndex(test);
    return i === -1 ? undefined : remaining.splice(i, 1)[0];
  };

  // The thank-you always happens: a photo that shows it when there is one,
  // otherwise a moment from their own life to say thanks around.
  if (need("gratitude") > 0 && chosen.length < want) {
    const pick =
      takeWhere((c) => c.fits.includes("gratitude")) ??
      takeWhere((c) => c.fits[0] === "personal_brand") ??
      takeWhere(() => true);
    if (pick) chosen.push({ id: pick.id, purpose: "gratitude" });
  }

  // Local posts only when a photo really shows a local place.
  for (let i = need("local"); i > 0 && chosen.length < want; i--) {
    const pick = takeWhere((c) => c.fits.includes("local"));
    if (!pick) break;
    chosen.push({ id: pick.id, purpose: "local" });
  }

  // The rest alternates between the work and their life, by what each photo
  // shows. A local slot no photo could fill is absorbed here.
  let wantWork = need("real_estate");
  let wantLife = need("personal_brand");
  while (chosen.length < want) {
    const preferWork = wantWork >= wantLife;
    const first: PostPurpose = preferWork ? "real_estate" : "personal_brand";
    const second: PostPurpose = preferWork ? "personal_brand" : "real_estate";
    const exact = takeWhere((c) => workOrLife(c.fits) === first) ?? takeWhere((c) => workOrLife(c.fits) === second);
    const pick = exact ?? takeWhere(() => true);
    if (!pick) break;
    const purpose = workOrLife(pick.fits);
    if (purpose === "real_estate") wantWork--;
    else wantLife--;
    chosen.push({ id: pick.id, purpose });
  }
  return chosen;
}

/** The purpose a stand-in photo takes when the planned photo could not be written. */
export function purposeForReplacement(planned: PostPurpose, fits: PostPurpose[]): PostPurpose {
  if (planned === "gratitude") return "gratitude";
  if (planned === "local") return fits.includes("local") ? "local" : workOrLife(fits);
  return workOrLife(fits);
}

const FIT_WORDS: [RegExp, PostPurpose][] = [
  [/gratitude|thank/i, "gratitude"],
  [/local/i, "local"],
  [/real[ _-]?estate|work/i, "real_estate"],
  [/personal|life/i, "personal_brand"],
];

/** Reads the planning look at one photo: "DESCRIPTION: ...\nFITS: local, personal". */
export function parsePhotoLook(raw: string): { description: string; fits: PostPurpose[] } | null {
  const description = raw.match(/DESCRIPTION:\s*(.+)/i)?.[1]?.trim() ?? "";
  if (!description) return null;
  const fitsLine = raw.match(/FITS:\s*(.+)/i)?.[1] ?? "";
  const fits: PostPurpose[] = [];
  for (const word of fitsLine.split(/[,;/|]/)) {
    const match = FIT_WORDS.find(([pattern]) => pattern.test(word));
    if (match && !fits.includes(match[1])) fits.push(match[1]);
  }
  return { description, fits: fits.length ? fits : ["personal_brand"] };
}

export const PHOTO_LOOK_PROMPT =
  "Look at this photo and answer two things, nothing else.\n" +
  "DESCRIPTION: one plain sentence of what is actually in the photo.\n" +
  "FITS: which of these kinds of post the photo honestly supports, best fit first, separated by commas. Use only these words:\n" +
  "- gratitude: clients or people this person served or is celebrating with, a closing, a thank-you gift or card\n" +
  "- local: a recognizable local business, restaurant, park, landmark, community event or neighborhood spot\n" +
  "- real estate: a moment from the work itself, such as a house, a listing, a sign, a showing, keys, the office or paperwork\n" +
  "- personal: their own life, such as family, pets, hobbies, travel, food or an everyday moment\n" +
  "List one word when only one fits. If the photo shows nothing you can describe, write DESCRIPTION: unreadable.";
