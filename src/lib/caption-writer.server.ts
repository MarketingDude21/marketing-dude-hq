// Captions, Reel on-screen text, carousels, rewrites, emails and video
// scripts are written by ChatGPT through the Lovable AI Gateway. Callers pass
// the same blocks they used to send to Claude (photos first, then the prompt)
// and get the written text back.
import { streamResponse } from "@lovable.dev/ai-gateway";
import { stripWritingProfanity, writerInstructions } from "@/lib/writing-rules";

export type CaptionBlock =
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } }
  | { type: "text"; text: string };

export type WriterMessage = { role: string; content: string | CaptionBlock[] };

// This model reasons before it writes, and web searches are paid for out of
// the same allowance, so the writing limit gets room on top of both. Without
// it a short limit is spent before any text appears.
const REASONING_ROOM = 2000;
const SEARCH_ROOM = 3000;
const MAX_SEARCHES = 3;

export function writerBudget(maxTokens: number, webSearch: boolean): number {
  return maxTokens + REASONING_ROOM + (webSearch ? SEARCH_ROOM : 0);
}

// Web search replies arrive with link citations dropped into the sentences,
// such as " ([site.com](https://site.com/page))". Those must never reach a
// caption or an email, so they are removed; any other link keeps its label
// and address as plain text.
export function stripSearchCitations(text: string): string {
  return text
    .replace(/[ \t]*\(\[[^\]\n]+\]\([^)\s]+\)(?:,\s*\[[^\]\n]+\]\([^)\s]+\))*\)/g, "")
    .replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (_m, label: string, url: string) => `${label} (${url})`)
    .replace(/[?&]utm_source=openai/g, "")
    .replace(/[ \t]+([,.!?])/g, "$1");
}

export function writerInput(messages: WriterMessage[]) {
  return messages.map((m) => {
    if (m.role === "assistant") {
      const text =
        typeof m.content === "string"
          ? m.content
          : m.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      return { role: "assistant" as const, content: text };
    }
    const blocks: CaptionBlock[] =
      typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content;
    return {
      role: "user" as const,
      content: blocks.map((b) =>
        b.type === "image"
          ? {
              type: "input_image" as const,
              detail: "auto" as const,
              image_url: `data:${b.source.media_type};base64,${b.source.data}`,
            }
          : { type: "input_text" as const, text: b.text },
      ),
    };
  });
}

export async function writeText(request: {
  system?: string;
  messages: WriterMessage[];
  maxTokens: number;
  webSearch?: boolean;
}): Promise<string> {
  const webSearch = Boolean(request.webSearch);
  let budget = writerBudget(request.maxTokens, webSearch);
  let text = "";
  // A reply that runs out of room is asked for again from the start with
  // twice the room, once.
  for (let attempt = 0; attempt < 2; attempt++) {
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      reasoning: { effort: "low" },
      max_output_tokens: budget,
      input: writerInput(request.messages),
      instructions: writerInstructions(request.system),
      ...(webSearch
        ? { tools: [{ type: "web_search" as const }], max_tool_calls: MAX_SEARCHES }
        : {}),
    });
    text = "";
    let cutOff = false;
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") text += event.delta;
      else if (event.type === "response.incomplete") cutOff = true;
    }
    if (!cutOff) break;
    budget *= 2;
  }
  return stripWritingProfanity(webSearch ? stripSearchCitations(text) : text);
}

export function writeCaptionText(
  content: string | CaptionBlock[],
  maxTokens: number,
): Promise<string> {
  return writeText({ messages: [{ role: "user", content }], maxTokens });
}
