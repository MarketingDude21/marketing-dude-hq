// The Voice DNA interview is the record of how a client actually talks.
// Mike (2026-12-22): "the whole point of doing the interview was to capture
// their speaking style, which is also their posting style... not a summary
// doc." So every writing request gets the client's own interview answers,
// word for word, alongside the summary profile built from them.

type InterviewAnswer = { question: string; answer: string };

// Room for a whole interview: the longest one saved when this was written
// was about 13,600 characters. A longer one is trimmed answer by answer so
// no single long answer crowds the others out.
export const INTERVIEW_CHAR_BUDGET = 16000;

function readAnswers(voiceAnswers: unknown): InterviewAnswer[] {
  if (!voiceAnswers || typeof voiceAnswers !== "object") return [];
  const raw = (voiceAnswers as { answers?: unknown }).answers;
  if (!Array.isArray(raw)) return [];
  const out: InterviewAnswer[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { question, answer } = item as { question?: unknown; answer?: unknown };
    const text = typeof answer === "string" ? answer.replace(/\s+/g, " ").trim() : "";
    if (!text) continue;
    out.push({ question: typeof question === "string" ? question.trim() : "", answer: text });
  }
  return out;
}

function cutAtWord(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > limit * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** The client's answers, trimmed only when the interview is over budget. */
export function interviewAnswersWithinBudget(
  voiceAnswers: unknown,
  budget: number = INTERVIEW_CHAR_BUDGET,
): InterviewAnswer[] {
  const answers = readAnswers(voiceAnswers);
  const total = (limit: number) => answers.reduce((n, a) => n + Math.min(a.answer.length, limit), 0);
  let limit = answers.reduce((n, a) => Math.max(n, a.answer.length), 0);
  while (limit > 200 && total(limit) > budget) limit = Math.floor(limit * 0.9);
  return answers.map((a) => ({ question: a.question, answer: cutAtWord(a.answer, limit) }));
}

/** The block every writing prompt carries, or null when no interview is saved. */
export function interviewVoiceBlock(voiceAnswers: unknown): string | null {
  const answers = interviewAnswersWithinBudget(voiceAnswers);
  if (!answers.length) return null;
  const transcript = answers.map((a) => (a.question ? `Q: ${a.question}\nA: ${a.answer}` : `A: ${a.answer}`)).join("\n\n");
  return (
    "THEIR VOICE INTERVIEW, IN THEIR OWN WORDS (they spoke or typed these answers themselves; nothing here was written for them). " +
    "People post the way they talk, so this is how the writing should sound. Match their vocabulary, contractions, sentence rhythm, humor and the way they build a story. " +
    "The Voice DNA profile above is a summary of this interview: where the summary and these words pull in different directions, follow these words. " +
    "Make it readable, not more formal: drop filler like um, false starts and speech-to-text slips, but keep their expressions and plain way of saying things. Do not polish them into someone else. " +
    "Learn HOW they talk from this. Do not lift these stories or details into a piece about something else, do not quote whole answers, and anything they said to keep private or off limits stays out.\n\n" +
    transcript
  );
}

// Length follows the person. The old rule was a flat "1-3 sentences max",
// which squeezed natural storytellers into the same shape as everyone else.
export const CAPTION_LENGTH_RULE =
  "Usually 1 to 3 sentences, short and human like a text to a friend. Go to 4 or 5 only when their interview answers show they naturally tell a fuller story AND this moment has one worth telling. Never pad to fill space";

/**
 * What gets remembered when someone rewrites a draft by hand. Showing the
 * draft next to their version lets the writer see what they changed
 * (wording, length, opening) instead of only the end result.
 */
export function editLessonNote(draft: string | null | undefined, final: string, where: "team" | "review link"): string {
  const who = where === "team" ? "Manually rewritten by the team" : "Manually rewritten via the public review link";
  const before = cutAtWord((draft ?? "").replace(/\s+/g, " ").trim(), 600);
  const after = cutAtWord(final.replace(/\s+/g, " ").trim(), 600);
  if (!before) return `${who} to: "${after}"`;
  return `${who}. The draft said: "${before}" They changed it to: "${after}" Notice what they changed (words, length, opening, tone) and write that way next time.`;
}
