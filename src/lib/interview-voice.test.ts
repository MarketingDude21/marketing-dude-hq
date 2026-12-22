import { describe, expect, it } from "vitest";
import {
  editLessonNote,
  INTERVIEW_CHAR_BUDGET,
  interviewAnswersWithinBudget,
  interviewVoiceBlock,
} from "./interview-voice";

describe("interview words reach the writer", () => {
  it("carries every saved answer word for word", () => {
    const block = interviewVoiceBlock({
      answers: [
        { question: "What do you do on a Saturday?", answer: "Honestly? I'm at the lake with the dogs, no phone." },
        { question: "Skipped", answer: "   " },
        { question: "How do friends describe you?", answer: "Loud. Loyal. Always late, never sorry." },
      ],
    });
    expect(block).toContain("Honestly? I'm at the lake with the dogs, no phone.");
    expect(block).toContain("Loud. Loyal. Always late, never sorry.");
    expect(block).not.toContain("Skipped");
    expect(block).toContain("follow these words");
  });

  it("adds nothing when no interview is saved", () => {
    expect(interviewVoiceBlock(null)).toBeNull();
    expect(interviewVoiceBlock({ answers: [] })).toBeNull();
    expect(interviewVoiceBlock({ serviceAreas: "Reno" })).toBeNull();
  });

  it("keeps a normal interview whole and trims only an oversized one", () => {
    const normal = { answers: [{ question: "Q", answer: "word ".repeat(2000).trim() }] };
    expect(interviewAnswersWithinBudget(normal)[0]?.answer).toBe("word ".repeat(2000).trim());

    const huge = {
      answers: [
        { question: "Long", answer: "story ".repeat(6000).trim() },
        { question: "Short", answer: "Keep it simple." },
      ],
    };
    const trimmed = interviewAnswersWithinBudget(huge);
    const total = trimmed.reduce((n, a) => n + a.answer.length, 0);
    expect(total).toBeLessThanOrEqual(INTERVIEW_CHAR_BUDGET + 2);
    expect(trimmed[1]?.answer).toBe("Keep it simple.");
  });
});

describe("a hand edit is remembered with the draft it replaced", () => {
  it("shows both the draft and the client's version", () => {
    const note = editLessonNote("Thrilled to announce a new listing!", "New one just hit. Come see it.", "review link");
    expect(note).toContain('The draft said: "Thrilled to announce a new listing!"');
    expect(note).toContain('They changed it to: "New one just hit. Come see it."');
  });

  it("falls back to the final text when there was no draft", () => {
    expect(editLessonNote("", "Hello there.", "team")).toBe('Manually rewritten by the team to: "Hello there."');
  });
});
