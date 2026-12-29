// Owner rule (Mike 2026-12-29): a contact belongs on Incomplete, not
// Non-qualified, when it has a REAL first name and a REAL last name plus a
// phone number and/or an email. The missing pieces can be appended later.
// A label such as "Buyer", "Seller", "Mom" or "New Lead FB" is not a name.

// Never a name, even as the only word.
const LABEL_WORDS = new Set(
  `buyer buyers seller sellers lead leads client clients tenant tenants renter landlord investor
   agent realtor lender mortgage refi escrow appraiser
   mom mum mother dad father brother sister wife husband son daughter cousin uncle aunt
   neighbor neighbour roommate boyfriend girlfriend fiance grandma grandpa bro sis
   cell mobile mobil work office phone number fax home new old direct
   fb facebook instagram zillow bbr naca kw remax exp realty realestate llc inc corp company
   taxi pizza restaurant resturant delivery delivary hooka
   team group cleaning cleaners title doctor dr insurance sales service services construction auto cars
   station gas store shop garage property properties rental rent condo apartment apt agency media
   dept department school hotel salon dj cpa plumber plumbing electrician electric handyman roofer roofing
   contractor inspector attorney lawyer accountant dentist dental nanny manager manger assistant
   instructor stylist loan photography photographer medical clinic hospital pharmacy kitchen burger
   tour tours travel jewelry jewelary cafe airline airlines hvac heating cooling landscaping lawn towing
   tire tires dealer dealership mechanic bakery grocery liquor grill cake tv cable install customer
   vendor limo bus uber lyft att verizon tmobile sprint comcast
   tech twp ext referral referal account management wireless solutions enterprises associates assoc
   support admission enrollment email gmail com www http source thank you his her their
   loans security landline keeper bookkeeper past cruise firewood social control pin mls address
   unknown none test spam dnc`.split(/\s+/),
);

// Also real surnames or first names (Barber, Park, Guy, Mark), so they only
// count as a label when the name runs to more than one word.
const LABEL_WORDS_IN_PHRASES = new Set(
  `friend buddy team group guy guys lady man woman person girl boy kid
   owner broker builder painter cleaner driver barber teacher coach nurse boss singer
   bank car market center depot house homes church main fresh dream now adv
   from for of in at to the my with up on by and
   best good big short tall nice bad hot cute crazy fat little`.split(/\s+/),
);

// Words that legitimately start a longer surname ("de la Cruz", "Van Der Berg").
const SURNAME_PARTICLES = new Set(
  "de del la le di da dos van von der den ter st san santa al el bin ben abu abo mc mac ابو".split(" "),
);

const NOT_NAME_CHARACTERS = /[\d/\\()[\]{}@&,:;#+*_=<>"!?|]/;

function nameWords(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/['’`]/g, "")
    .split(/[\s.\-]+/)
    .filter(Boolean);
}

export function isRealNamePart(value: string | null | undefined, part: "first" | "last"): boolean {
  // A couple shares one contact: "Jeffrey & Pamela" reads as "Jeffrey and Pamela".
  const text = part === "first" ? (value ?? "").trim().replace(/\s*&\s*/g, " and ") : (value ?? "").trim();
  if (!text || NOT_NAME_CHARACTERS.test(text)) return false;
  const words = nameWords(text);
  if (words.length === 0) return false;
  if ((text.match(/\p{L}/gu) ?? []).length < 2) return false;
  if (words.some((word) => LABEL_WORDS.has(word))) return false;

  if (part === "first") {
    // "Mary Ann" and couples ("John and Mary") are real people.
    if (words.length > 3) return false;
    if (words[0] === "and" || words[words.length - 1] === "and") return false;
    return !words.some((word) => word !== "and" && words.length > 1 && LABEL_WORDS_IN_PHRASES.has(word));
  }

  // A middle initial typed in front of the surname ("A. Ramirez") is fine.
  const surname = words.length > 1 && (words[0] ?? "").length === 1 ? words.slice(1) : words;
  const leadingParticles = surname.findIndex((word) => !SURNAME_PARTICLES.has(word));
  // "Le" and "La" are whole surnames too.
  if (leadingParticles === -1) return surname.length === 1 && (surname[0] ?? "").length >= 2;
  const core = surname.slice(leadingParticles);
  if (core.length > 2) return false;
  if (core.some((word) => word.length < 2)) return false;
  return !(words.length > 1 && core.some((word) => LABEL_WORDS_IN_PHRASES.has(word)));
}

export function hasUsablePhone(phone: string | null | undefined): boolean {
  return (phone ?? "").replace(/\D/g, "").length >= 7;
}

export function hasUsableEmail(email: string | null | undefined): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((email ?? "").trim());
}

export type NameAndReach = {
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  email: string | null;
};

export function qualifiesForIncomplete(contact: NameAndReach): boolean {
  return (
    isRealNamePart(contact.first_name, "first") &&
    isRealNamePart(contact.last_name, "last") &&
    (hasUsablePhone(contact.phone) || hasUsableEmail(contact.email))
  );
}


// ---------------------------------------------------------------------------
// Name clean-up (Mike 2026-12-29): "Amanda Nadeem ( Abo Sandi)" is a real
// person with a note typed into the name. Keep the real name; the caller
// saves the name as uploaded in Notes. Only used when BOTH parts come out
// real, so a contact never loses a name part it had.

const NAME_CUT = /[\d/\\|,;:&+@#*_=<>"!?]|\s-|-\s|-$/;
const TITLES = new Set("dr doctor mr mrs ms miss".split(" "));
// Tags people type after a surname in their phone ("Rhea Cell", "Garcea Neighbor").
const TRAILING_TAGS = new Set("cell mobile mobil work home office buyer buyers seller sellers client clients tenant neighbor neighbour lead new old".split(" "));
const bare = (word: string) => word.toLowerCase().replace(/[^\p{L}]/gu, "");

export function cleanNamePart(value: string | null | undefined, part: "first" | "last"): string {
  let text = (value ?? "").replace(/\([^)]*\)?|\[[^\]]*\]?|\{[^}]*\}?/g, " ").trimStart();
  const cut = text.search(NAME_CUT);
  if (cut !== -1) text = text.slice(0, cut);
  let words = text.split(/\s+/).filter(Boolean);
  while (words.length > 1 && TITLES.has(bare(words[0] ?? ""))) words = words.slice(1);
  if (part === "last") while (words.length > 1 && TRAILING_TAGS.has(bare(words[words.length - 1] ?? ""))) words = words.slice(0, -1);
  const kept = words.join(" ").replace(/[.\-'’\s]+$/, "");
  return isRealNamePart(kept, part) ? kept : "";
}

// real: a person's first and last name (possibly after clean-up).
// missing: no first or no last name. label: a describing word, not a name.
// unclear: none of the above, e.g. a single-letter surname.
export type NameVerdict = "real" | "missing" | "label" | "unclear";
export type CleanedName = { first_name: string; last_name: string; verdict: NameVerdict; changed: boolean };

const hasLabelWord = (value: string) => nameWords(value).some((word) => LABEL_WORDS.has(word));

export function cleanContactName(first: string | null | undefined, last: string | null | undefined): CleanedName {
  const first_name = (first ?? "").trim();
  const last_name = (last ?? "").trim();
  if (isRealNamePart(first_name, "first") && isRealNamePart(last_name, "last")) {
    return { first_name, last_name, verdict: "real", changed: false };
  }
  const cleanFirst = cleanNamePart(first_name, "first");
  const cleanLast = cleanNamePart(last_name, "last");
  if (cleanFirst && cleanLast) return { first_name: cleanFirst, last_name: cleanLast, verdict: "real", changed: true };
  const verdict: NameVerdict =
    !first_name || !last_name ? "missing" : hasLabelWord(first_name) || hasLabelWord(last_name) ? "label" : "unclear";
  return { first_name, last_name, verdict, changed: false };
}
