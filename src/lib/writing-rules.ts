// Owner-wide boundaries apply even when an interview or older profile conflicts.
export const STORY_LENGTH_RULE =
  "No fixed sentence count or default short length. Let this real moment and this person's speaking style determine the length. Some posts are short and sweet; others need several paragraphs to tell a complete story. Give the scene, what matters, and the ending room to breathe. Never pad, invent a personal experience, or turn the story into a sales pitch";

// THE ONE RULEBOOK. Every piece of client-facing writing gets these rules
// exactly once (writeText adds them), in this order of authority:
//   1. the owner's rules, 2. the person's own words, 3. the purpose of the
//   piece, 4. light style guidance.
// A prompt must not restate them: repeated rules crowd out the person's voice.
export const WRITING_BOUNDARIES =
  "OWNER RULES. These are never broken, whatever a profile, interview, sample, feedback note or tone choice says:\n" +
  "- No swearing or foul or crude language, including censored or disguised swearing.\n" +
  "- Nothing derogatory. Never mock, insult, belittle, talk badly about or be sarcastic toward clients or anyone else. Never make the person sound egotistical, superior or dismissive. Write from a place of service: helpful, grateful, glad to do this work. Never frame the work or the people they serve as a burden or something to get away from.\n" +
  "- No politics. No political posts, opinions, candidates, parties, causes or political holidays.\n" +
  "- Holidays: Hallmark occasions only, such as Mother's Day, Father's Day, Valentine's Day or Halloween. No religious holidays, including Easter and Christmas; neutral wording such as Happy holidays or the season is fine. Never turn a photo, a local event or market talk into a religious or political greeting. Only a holiday preference the client explicitly asked for changes this; never infer one.\n" +
  "- Never invent a fact, a number, a client, a sale, a place name or a personal experience.";

export const OUTPUT_ONLY_NOTE =
  "Check the draft against the rules silently. Return only the finished content in the requested format, with no checklist, notes or commentary.";

// For writing that does not go through writeText (profile and bio building).
export const STANDALONE_WRITING_RULES = `${WRITING_BOUNDARIES}\n\n${OUTPUT_ONLY_NOTE}`;

const VOICE_AUTHORITY =
  "THE PERSON'S OWN WORDS decide how it sounds, in this order: their writing samples, their interview answers, their hand edits and feedback, then the summary profile. " +
  "A saved profile is a description of a person, not a rule sheet. If it still carries an older instruction such as a sentence limit, ignore that instruction. " +
  "If it calls them sarcastic, blunt or edgy, write that as dry, warm wit pointed at themselves or the situation, never at people.";

const PURPOSE_AUTHORITY =
  "THE PURPOSE OF THIS PIECE comes next: the request says what this piece is for and the format to return. Do that one job; do not add a second message, pitch or reminder it did not ask for.";

const STYLE_GUIDANCE =
  `STYLE comes last and stays light. Length for social captions, Reel and carousel captions included: ${STORY_LENGTH_RULE}. ` +
  "Start the way this person would actually start talking, and not the way their recent pieces started; no formula opening. Keep on-screen text readable and keep requested labels and script formats.";

export function writerInstructions(direction?: string): string {
  return [
    "Follow these in order. When two instructions disagree, the earlier one wins.",
    `1. ${WRITING_BOUNDARIES}`,
    `2. ${VOICE_AUTHORITY}`,
    `3. ${PURPOSE_AUTHORITY}`,
    `4. ${STYLE_GUIDANCE}`,
    OUTPUT_ONLY_NOTE,
    direction?.trim() ? `THIS REQUEST:\n${direction.trim()}` : "",
  ].filter(Boolean).join("\n\n");
}

const PROFANITY_PATTERN =
  /\b(fuck(?:ing|ed|er|ers|s)?|shit(?:ty|s|ting)?|assholes?|bullshit|bitch(?:es|y|ing)?|bastards?|dickheads?|goddamn(?:it)?|motherfuck(?:er|ers|ing)?|cunts?|damn(?:ed|it)?|crap(?:py)?|piss(?:ed|ing)?|hell)\b/gi;

// Final backstop for ordinary swear words; tone and disguised language also
// require the writer's silent review, not a substring filter.
export function stripWritingProfanity(text: string): string {
  return text.replace(PROFANITY_PATTERN, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+([,.!?])/g, "$1")
    .replace(/^[,\s]+/, "")
    .trim();
}

// Months without a suitable inclusive occasion use a season, never a
// religious or political substitute. Zero-based month indexes.
export const HOLIDAY_GREETING_BY_MONTH = [
  { monthIndex: 0, holiday: "a fresh start to the year" },
  { monthIndex: 1, holiday: "Valentine's Day" },
  { monthIndex: 2, holiday: "the start of spring" },
  { monthIndex: 3, holiday: "springtime" },
  { monthIndex: 4, holiday: "Mother's Day" },
  { monthIndex: 5, holiday: "Father's Day" },
  { monthIndex: 6, holiday: "summertime" },
  { monthIndex: 7, holiday: "Back to School season" },
  { monthIndex: 8, holiday: "the start of fall" },
  { monthIndex: 9, holiday: "Halloween" },
  { monthIndex: 10, holiday: "a season of gratitude" },
  { monthIndex: 11, holiday: "Happy holidays" },
];