// Fixed agency script structures; shared by monthly and one-at-a-time writing.
export const EDUCATIONAL_VIDEO_TEMPLATE =
  "VIDEO SCRIPT TEMPLATE #1 — EDUCATIONAL\n" +
  "Hook: a strong reason to stop and watch.\n" +
  "The problem: identify one clear problem the viewer faces.\n" +
  "Why it matters: explain another practical consequence without fear mongering.\n" +
  "Promise of value: say what the viewer will understand or be able to do.\n" +
  "Body: explain the problem, the common approach, why it falls short, a better solution and why it works. Give practical steps.\n" +
  "Close: a natural invitation to ask questions, never a hard sell.\n" +
  "Never invent client stories, personal experiences or credentials. Adapt the education to the agent's profession and Voice DNA.";

export const LOCAL_DEVELOPMENT_VIDEO_TITLE = "Local Development Update — Video Script #2";

export const LOCAL_DEVELOPMENT_VIDEO_TEMPLATE =
  "VIDEO SCRIPT TEMPLATE #2 — LOCAL DEVELOPMENT UPDATE\n" +
  "[Curiosity-driven hook about something new or changing in the community.]\n\n" +
  "Here's what's happening.\n" +
  "[Explain the development, its location, and its current status.]\n\n" +
  "Now, here's what's interesting about this.\n" +
  "[Share two or three noteworthy details that make this development worth talking about.]\n\n" +
  "So what does this mean for those of us living here?\n" +
  "[Explain the practical impact, benefit, or potential concern for local residents.]\n\n" +
  "[Close with a relevant community engagement question or invitation to follow for more local updates.]";

export function localDevelopmentVideoDirection(city: string, month: string): string {
  return `${LOCAL_DEVELOPMENT_VIDEO_TEMPLATE}\n\n` +
    `Research one real development in ${city} relevant to ${month}, using fresh web research and credible local reporting or official planning/project announcements. Verify its location and current status; distinguish proposed, approved, under construction and open. Never invent a development, dates, statistics, benefits or concerns. If no development can be verified, return RESEARCH_UNAVAILABLE rather than a fictional script.\n` +
    "Replace every bracketed instruction with finished spoken words, through the agent's Voice DNA and My Brand profile. Keep the curiosity hook, the three body transitions above, 2–3 noteworthy details, practical resident impact, and the community-focused close. No hard sell. Use HOOK, BODY and CLOSE labels: put the curiosity hook under HOOK, the three transitions and their explanations under BODY, and the community question or follow invitation under CLOSE. Do not include research narration or unfilled placeholders. After CLOSE, append SOURCE REFERENCES: with publication, title, date and direct URL for each source. These references are review notes, not spoken script.";
}

export const NATIONAL_NEWS_VIDEO_TITLE = "National News & Education — Video Script #3";

export function nationalNewsVideoDirection(city: string, month: string): string {
  return "VIDEO SCRIPT TEMPLATE #3 — NATIONAL REAL ESTATE NEWS & EDUCATION\n" +
    `Research fresh news for ${month} affecting US real estate, homeowners or housing finances, with relevant local context for ${city}. Prefer stories from the last 7–14 days; expand to 30 days if needed. Use actual research-time publication dates, never invent future news for a future calendar month.\n` +
    "Consider housing policy, lending guidelines and programs, loan limits, inflation, inventory, insurance, property taxes, consumer regulations, construction and major economic developments. Do not default to interest rates. A state or regional story may be selected when it matters more to this audience. Select ONE timely, significant, educational story, not a roundup. Avoid repeating the agent's prior news topic unless there is a meaningful new development.\n" +
    "Verify significant claims against at least TWO credible sources, prioritizing primary announcements and research from the Federal Reserve, Freddie Mac, Fannie Mae, FHFA, HUD, CFPB, BLS, Census and relevant government agencies; Reuters, AP and established housing research are useful corroboration. Check announcement, publication and effective dates. Distinguish approved changes from proposals, and facts from forecasts or opinions. Never fabricate facts, statistics, quotes or local implications. If live research is unavailable or two-source verification cannot be completed, return RESEARCH_UNAVAILABLE and do not write an unverified script.\n" +
    "Adapt the owner's educational EMAIL brief into a SPOKEN VIDEO, not an email: HOOK gives a surprising fact, question or misconception and a reason to care. BODY explains what happened (who, what, when, where and why), what it actually means for everyday people, a practical example if useful (label hypothetical examples and assumptions), and supported local impact. Do not assume national trends apply locally; acknowledge uncertainty. CLOSE gives the bottom line, what to watch next if relevant, and a natural invitation to ask questions. No subject lines, email greeting or email sign-off.\n" +
    "Use the agent's Voice DNA, profile, profession and service area. Short spoken sentences, plain language at a sixth- to eighth-grade reading level, educational without a sales pitch. No invented experiences, political opinions, sensationalism, fear, urgency, guarantees, emojis or HTML. Match the requested video length instead of the email's 200–350 words.\n" +
    "After CLOSE append SOURCE REFERENCES: with publication name, article title, publication date and direct URL for each source used (at least two). Keep these review notes separate from the spoken words. Check freshness, significant claims, examples, supported local implications and authentic agent voice before returning.";
}

export type MonthlyVideoDoc = {
  type: "video"; title: string; goal: string; hook: string; script: string; targetDate: string | null;
};

export function monthlyVideoScripts(city: string, month: string): MonthlyVideoDoc[] {
  return [
    { type: "video", title: "Educational Video 1 — Common Mistake", goal: "Teach one common mistake and a practical better approach relevant to the agent's profession.", hook: "A relatable problem or misconception.", script: EDUCATIONAL_VIDEO_TEMPLATE + "\nFocus on a common mistake and its solution. Do not cover seasonal homeowner maintenance; that is the other educational script.", targetDate: null },
    { type: "video", title: "Educational Video 2 — Practical Guide", goal: `Teach a useful seasonal preparation or maintenance topic for residents of ${city} in ${month}.`, hook: "A practical thing the viewer may be overlooking.", script: EDUCATIONAL_VIDEO_TEMPLATE + "\nFocus on a seasonal homeowner preparation or maintenance guide appropriate to the local climate. Do not repeat the common-mistake script.", targetDate: null },
    { type: "video", title: LOCAL_DEVELOPMENT_VIDEO_TITLE, goal: "Explain one new or changing local development and what it means for residents.", hook: "A curiosity-driven hook about something new or changing in the community.", script: localDevelopmentVideoDirection(city, month), targetDate: null },
    { type: "video", title: NATIONAL_NEWS_VIDEO_TITLE, goal: "Explain one verified national housing news story and what it means for everyday people.", hook: "A news fact, question or misconception that gives the viewer a reason to care.", script: nationalNewsVideoDirection(city, month), targetDate: null },
  ];
}

export function withMonthlyVideoScripts(scripts: MonthlyVideoDoc[], city: string, month: string): MonthlyVideoDoc[] {
  // Manual calendar scripts are extras; exact built-in titles avoid double insertion.
  const existingTitles = new Set(scripts.map((script) => script.title));
  return [...scripts, ...monthlyVideoScripts(city, month).filter((script) => !existingTitles.has(script.title))];
}

export function videoResearchResult(raw: string, title: string): { script: string; references: string } {
  if (raw.includes("RESEARCH_UNAVAILABLE")) throw new Error("Current news could not be verified; manual review needed");
  const marker = raw.match(/^[ \t]*(?:\*\*)?SOURCE REFERENCES(?:\*\*)?[ \t]*:/im);
  const references = marker ? raw.slice(marker.index! + marker[0].length).trim() : "";
  const script = marker ? raw.slice(0, marker.index).trim() : raw;
  const urls = new Set(references.match(/https?:\/\/[^\s)<>]+/g) ?? []);
  if (title === NATIONAL_NEWS_VIDEO_TITLE && urls.size < 2) throw new Error("National news needs two source references; manual review needed");
  if (title === LOCAL_DEVELOPMENT_VIDEO_TITLE && urls.size < 1) throw new Error("Local development needs a source reference; manual review needed");
  return { script, references };
}