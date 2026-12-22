import { describe, expect, it, vi, beforeEach } from "vitest";
import { HOLIDAY_GREETING_BY_MONTH, stripWritingProfanity } from "./writing-rules";

const { streamResponse } = vi.hoisted(() => ({ streamResponse: vi.fn() }));
vi.mock("@lovable.dev/ai-gateway", () => ({ streamResponse }));
import { writeText, writeCaptionText } from "./caption-writer.server";

beforeEach(() => {
  streamResponse.mockReset();
  streamResponse.mockImplementation(async () => (async function* () {
    yield { type: "response.output_text.delta", delta: "One. Two. Three. Four. Five. Six." };
  })());
});

describe("owner writing rules reach every ChatGPT request", () => {
  it("keeps a whole story without shortening it to three sentences", async () => {
    const story = await writeCaptionText("Write from this real photo.", 450);
    expect(story).toBe("One. Two. Three. Four. Five. Six.");
    expect(streamResponse.mock.calls[0]?.[0].instructions).toContain("No fixed sentence count");
    expect(streamResponse.mock.calls[0]?.[0].instructions).toContain("supersedes any sentence-count rule");
  });

  it("keeps clean language even when a caller supplies its own system direction", async () => {
    streamResponse.mockImplementation(async () => (async function* () {
      yield { type: "response.output_text.delta", delta: "This damn paperwork is fucking hard. We can help." };
    })());
    const text = await writeText({ system: "Write a funny email.", messages: [{ role: "user", content: "Draft it." }], maxTokens: 800 });
    expect(text).toBe("This paperwork is hard. We can help.");
    const instructions = streamResponse.mock.calls[0]?.[0].instructions;
    expect(instructions).toContain("Write a funny email.");
    expect(instructions).toContain("Never swear");
  });

  it("requires client respect regardless of funny tone or derogatory examples", async () => {
    await writeText({ system: "Use this client's dry humor.", messages: [{ role: "user", content: "My clients are annoying. Write a post." }], maxTokens: 800 });
    expect(streamResponse.mock.calls[0]?.[0].instructions).toContain("Never mock, insult, belittle, talk badly about, or be sarcastic toward clients");
    expect(streamResponse.mock.calls[0]?.[0].instructions).toContain("without bragging");
  });

  it("applies inclusive holiday defaults without removing explicit client direction", async () => {
    await writeText({ system: "The client explicitly requests an Easter greeting.", messages: [{ role: "user", content: "Write an email." }], maxTokens: 800 });
    const instructions = streamResponse.mock.calls[0]?.[0].instructions;
    expect(instructions).toContain("The client explicitly requests an Easter greeting.");
    expect(instructions).toContain("Do not default to religious or political holiday greetings");
    expect(instructions).toContain("A client may explicitly request a different holiday preference");
  });
});

describe("holiday selections", () => {
  const holiday = (month: number) => HOLIDAY_GREETING_BY_MONTH.find((h) => h.monthIndex === month)?.holiday;
  it("uses springtime instead of Easter and Happy holidays instead of Christmas", () => {
    expect(holiday(3)).toBe("springtime");
    expect(holiday(11)).toBe("Happy holidays");
  });
  it("retains Mother's Day and Father's Day", () => {
    expect(holiday(4)).toBe("Mother's Day");
    expect(holiday(5)).toBe("Father's Day");
  });
  it("covers the whole year without religious or political automatic greetings", () => {
    expect(new Set(HOLIDAY_GREETING_BY_MONTH.map((h) => h.monthIndex)).size).toBe(12);
    for (const h of HOLIDAY_GREETING_BY_MONTH) {
      expect(h.holiday).not.toMatch(/Easter|Christmas|Patrick|Independence|Labor Day|Thanksgiving/i);
    }
  });
});

describe("clean language backstop", () => {
  it("removes foul words without damaging unrelated words", () => {
    expect(stripWritingProfanity("Shells, classic photos, and assistance. No bullshit."))
      .toBe("Shells, classic photos, and assistance. No.");
  });
  it("preserves paragraphs and JSON used by carousel generators", () => {
    expect(stripWritingProfanity('First paragraph.\n\nSecond paragraph.')).toBe('First paragraph.\n\nSecond paragraph.');
    expect(JSON.parse(stripWritingProfanity('{"caption":"A damn good moment.","slides":["Hello"]}')))
      .toEqual({ caption: "A good moment.", slides: ["Hello"] });
  });
});