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
    .split(/[\s.\-'’]+/)
    .filter(Boolean);
}

export function isRealNamePart(value: string | null | undefined, part: "first" | "last"): boolean {
  const text = (value ?? "").trim();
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

  const leadingParticles = words.findIndex((word) => !SURNAME_PARTICLES.has(word));
  const core = leadingParticles === -1 ? [] : words.slice(leadingParticles);
  if (core.length === 0 || core.length > 2) return false;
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
