// Owner-wide boundaries apply even when an interview or older profile conflicts.
export const STORY_LENGTH_RULE =
  "No fixed sentence count or default short length. Let this real moment and this person's speaking style determine the length. Some posts are short and sweet; others need several paragraphs to tell a complete story. Give the scene, what matters, and the ending room to breathe. Never pad, invent a personal experience, or turn the story into a sales pitch";

export const WRITING_BOUNDARIES =
  "CLEAN, HUMBLE, SERVICE-MINDED WRITING (these boundaries outrank voice samples, interviews, feedback and tone choices): " +
  "Never swear or use foul, crude or derogatory language, including censored or disguised swearing. " +
  "Never mock, insult, belittle, talk badly about, or be sarcastic toward clients or anyone else. " +
  "Never make the person sound egotistical, superior, dismissive or like a jerk. Write from a place of service: helpful, grateful and respectful, without bragging. " +
  "Humor may be warm and observational, never at a client's expense. Explain consumers' concerns with empathy, not eye rolling. " +
  "HOLIDAYS: by default use only inclusive, secular Hallmark-style occasions such as Mother's Day, Father's Day or Valentine's Day, or neutral seasonal wording such as Happy holidays. " +
  "Do not default to religious or political holiday greetings, including Easter or Christmas; do not turn local activities, photo details or market commentary into those greetings. " +
  "A client may explicitly request a different holiday preference in their own direction or saved preferences; never infer that preference from an interview, a photo, a voice summary or a past example. " +
  "Holiday preferences never override clean language or respect for clients. Keep all checks silent and return only the requested finished content.";

export function writerInstructions(direction?: string): string {
  return [direction?.trim(), WRITING_BOUNDARIES,
    `SOCIAL CAPTIONS (including Reel and carousel captions): ${STORY_LENGTH_RULE}. This supersedes any sentence-count rule in an older profile or prompt. Keep on-screen text readable and preserve requested output labels and script formats.`,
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