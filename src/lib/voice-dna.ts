import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  requireAgentAccess,
  messagesSinceLastClear,
  CHAT_THREAD_CLEAR_MARKER,
  isRealEstateProfession,
  getAgentProfession,
  supabaseErrorMessage,
  type ChatMessageRow,
} from "@/lib/marketing";
import { CLAUDE_NO_PRETHINKING } from "@/lib/claude-options";
import { STANDALONE_WRITING_RULES, STORY_LENGTH_RULE, WRITING_BOUNDARIES } from "@/lib/writing-rules";

// Bios are written here directly, outside the shared writer, so they carry
// the owner rules themselves.
const EMOTIONAL_INTELLIGENCE_CHECK = `\n\n${STANDALONE_WRITING_RULES}`;

// The 16-question Voice DNA interview. Ported verbatim from the standalone
// voice-dna Netlify app (marketing-dude-platform/voice-dna/index.html) so
// existing answers/profiles stay meaningful and comparable.
export type VoiceDnaQuestion = {
  section: string;
  question: string;
  nudge: string;
};

// Trimmed from 16 to 12 questions (2026-11-24) per Mike: "What questions
// should we ditch and which should we keep... I want you to become a
// professional AI marketer trying to accomplish... an authentic AI bot for
// people... that feels and sounds just like them," followed by "less
// questions would be better, I don't have any rules, it's more so that we
// can get the app the right information to do a good job." Four questions
// were cut because they were quietly duplicating a stronger question right
// next to them, or asking for a self-applied label instead of letting the
// real answer surface on its own:
//   - "What does your morning look like" — folded into the "something real
//     about your life right now" question's nudge as one example instead of
//     its own question; most answers here landed generic (coffee, kids,
//     gym) and it was really just one flavor of that broader question.
//   - "What kind of agent are you, personality-wise — the friend/straight-
//     shooter/over-deliverer" — cut entirely. Offering categories to pick
//     from tends to produce a generic self-label ("I'm the friend type")
//     where the open "describe yourself as a person" question already gets
//     the same ground more honestly.
//   - "Tell me about another client moment, the messier the better" — cut
//     as a separate question, folded into the first client-moment
//     question's nudge instead. Two client-story questions back to back
//     usually means the best story comes out first and the second is
//     thinner — one open prompt that invites a second story if they've got
//     one beats forcing it.
//   - "What's your favorite local spot" — cut. The caption rules this
//     interview feeds (see captionPhotoInVoice in marketing.ts) explicitly
//     forbid naming any specific location/neighborhood/place in a post, so
//     this question's answer was never actually usable downstream as
//     written.
// The "straight to the point or build up" question was also reworded (not
// cut) to pull double duty, since Mike separately flagged scanned-photo
// captions running too wordy — it now surfaces a direct brevity signal,
// not just a storytelling-pace one.
//
// IMPORTANT for anyone editing this array further: VoiceDnaAnswer (below)
// stores its own question TEXT alongside every answer specifically so nothing
// here is ever matched back to a stored answer by array position — see the
// restore-by-question-text logic in voice.tsx's useEffect for why
// (Mike, same message: "as long as this doesn't affect anyone who already
// took the questionnaire"). An agent who already completed the old
// 16-question interview keeps their existing generated profile exactly as
// it is, untouched by this change; the only thing that changes is what a
// FRESH or redone interview asks going forward.
export const VOICE_DNA_QUESTIONS: VoiceDnaQuestion[] = [
  {
    section: "Who you are",
    question: "Describe yourself in a few words — not professionally, just as a person.",
    nudge: "How would your closest friends describe you at dinner?",
  },
  {
    section: "Who you are",
    question: "What kind of humor do you have? Sarcastic? Dry? Self-deprecating? Dad jokes?",
    nudge: "This shows up in your content more than anything else.",
  },
  {
    section: "How you communicate",
    question:
      "Do you ramble or get to the point fast — are you a one-liner person, or does a story need the whole scene to land?",
    nudge:
      "Think about how you actually talk, not how you write an email. This shapes how short or long your posts should be.",
  },
  {
    section: "How you communicate",
    question: "What do you say all the time — phrases that just come out automatically?",
    nudge: "The stuff your family would tease you about.",
  },
  {
    section: "Your life",
    question:
      "Tell me something real about your life right now — family, where you live, what your days actually feel like.",
    nudge:
      "Early riser or night owl, routine or chaos, whatever's actually true right now — the stuff that makes you a real person, not a profile.",
  },
  {
    section: "Real estate you",
    // Generalized 2026-12-02 per Mike: "we have some attorneys... we also
    // have lenders" — this app is no longer only for real estate agents
    // (see the `profession` field on VoiceDnaAnswers and
    // isRealEstateProfession in marketing.ts). This question works
    // identically for literally any profession worded this way, so it
    // needed no new "ask their profession first" sequencing — just a
    // reword. Section label left as "Real estate you" since it's purely an
    // internal grouping label never shown as the question itself matters
    // more than the label.
    question: "Why did you get into this line of work — and be honest, was it always the plan?",
    nudge: "The real story is always better than the polished one.",
  },
  {
    section: "Real estate you",
    question: "What's a moment with a client you'd never forget — good or bad?",
    nudge: "Something that stuck, the messier the better. Give me a second one too if you've got it.",
  },
  {
    section: "Real estate you",
    question: "What do you wish you could say on social that you've always held back?",
    nudge: "The hot take, the real opinion, the thing you think but never post.",
  },
  {
    section: "How you show up on camera",
    question:
      "Is there anything people always notice about you — something you wear, drive, carry, or always have with you?",
    nudge:
      "A hat, a truck, a coffee order, a dog that comes to showings — the stuff that makes you recognizable in a photo before anyone reads a caption.",
  },
  {
    section: "How you show up on camera",
    question: "Walk me through a normal day on the job — what are you actually doing between appointments?",
    nudge:
      "Previewing homes, doing paperwork at a specific coffee shop, calling clients from your car — the everyday moments worth filming, not the highlight reel.",
  },
  {
    section: "Who you are not",
    question: "What kind of agent do you NOT want to be mistaken for?",
    nudge:
      "The pushy closer, the fake-cheerful Instagram realtor, the guy who never stops selling — who's the opposite of you?",
  },
  {
    section: "Boundaries",
    question:
      "Is there anything that should stay off-limits for your content — people, topics, or anything from your past you don't want referenced?",
    nudge:
      "Family members, old jobs, anything private. We will never post it, this just keeps us out of bounds you didn't ask for.",
  },
];

export type VoiceDnaAnswer = { question: string; answer: string };

// Added 2026-10-22 per Mike's "beneath the headshot logo section, we should
// put in the rest of their information... phone number, their website,
// their license number if applicable, their email address, and the
// address" request - see saveAgentBusinessInfo below for why these live
// here instead of new dedicated columns. Phone itself isn't in here - it
// already has its own `agents.phone` column (shared with the interview's
// own Basics step), so this only holds the fields that had nowhere else to
// go.
export type AgentBusinessInfo = {
  website: string;
  licenseNumber: string;
  email: string;
  officeAddress: string;
  // Added 2026-11-16 per Mike: "how should people contact you? What is
  // your call to action?... that CTA needs to be embedded through all of
  // the profile headers or about sections... so that it's sunk throughout."
  // Free text rather than another phone/website/email field — this is the
  // AGENT'S OWN framing of it ("Call or text me anytime", "DM me on
  // Instagram @...", "Book a free call at ..."), which buildBioContextBlock
  // and buildBrandGraphicPrompt below both prefer over assembling a raw
  // contact line themselves once this is filled in.
  contactCta: string;
};

// Added 2026-11-13 per Mike: "we should also plug in their social media
// handles... Instagram, Facebook, LinkedIn, YouTube, Zillow, Trulia" —
// specifically as reference text the bio writer below can work from, not
// as something this app fetches live (see the comment on generateBrandBios
// for why). TikTok added alongside the ones Mike actually listed since this
// whole app already leans on Reels/video content and most agents using it
// will have one; easy to drop if it turns out nobody fills it in.
export type AgentSocialHandles = {
  instagram: string;
  facebook: string;
  linkedin: string;
  youtube: string;
  tiktok: string;
  zillow: string;
  trulia: string;
};

// Website Scan (2026-11-13) — per Mike, right after the bio writer/graphics
// generator shipped: "you should be able to scan their website and create
// content too... to grab other images etc, if need be, but the only thing
// you should need is headshot and logo." So this is purely additive — an
// agent who's only ever uploaded a headshot and logo still gets full bios
// and graphics (see generateBrandBios and renderBrandGraphic in voice.tsx),
// this just optionally enriches both further when the agent's own website
// is already on file (see Business Info above). Images found on the page
// are re-hosted into our own "media" Storage bucket (see scanAgentWebsite
// below) rather than linked directly — most real-world sites don't send
// CORS headers, which would silently block the browser's <canvas> from
// ever using them as a graphic background.
export type WebsiteScan = {
  scannedAt: string;
  title: string;
  description: string;
  images: string[];
  // Added same day per Mike: "when you scan their website that should give
  // you colors... give me a whole branding kit with the click of a
  // button." Pulled from the page's own <meta name="theme-color"> tag when
  // it sets one — that tag exists specifically so a browser/OS can tint its
  // own UI to match a site's brand, so it's a direct, reliable signal
  // rather than a guess (see scanAgentWebsite). Not every site sets one;
  // when it's missing, renderBrandGraphic in voice.tsx falls back to
  // sampling the agent's logo instead (extractAccentColor), same as before
  // this existed.
  brandColor: string | null;
};

// Shape stored in the agents.voice_answers jsonb column. businessInfo,
// contentBrandingStrategy, socialHandles, and websiteScan are all set
// independently of the interview's own answers/serviceAreas, via their own
// save calls below - see saveAgentVoiceProfile's merge-not-overwrite
// comment for why that matters.
export type VoiceDnaAnswers = {
  answers: VoiceDnaAnswer[];
  serviceAreas: string;
  businessInfo?: AgentBusinessInfo;
  contentBrandingStrategy?: string;
  socialHandles?: AgentSocialHandles;
  websiteScan?: WebsiteScan;
  // Added 2026-11-24 per Mike: "refer to the MY Brand page where we have
  // Brand Writer give 4 options of the tone of posts... We should follow
  // the same pattern here to choose their tone on their My Brand page so
  // that's determined for their content." Reuses BrandBioTone (defined
  // further down) rather than a parallel type — same 4 labels he named
  // (Professional/Personable/Funny/Relatable), just a second, independent
  // selection: this one drives scanned-photo captions (see
  // getAgentContentTone/CONTENT_TONE_DESCRIPTIONS in marketing.ts), the
  // existing bioTone client state still only drives Brand Bio Writer.
  // Optional/undefined for every agent until they open My Brand and pick
  // one - the shared content-tone helper defaults an unset agent to
  // Relatable; later explicit client choices remain available.
  contentTone?: BrandBioTone;
  // Writing Samples (2026-12-02) — per Mike, reviewing Dino Schultz's live
  // content: scanned-photo captions sounded close but not quite right ("he
  // wouldn't normally talk like that") even though the Voice DNA interview
  // had already run — a self-described personality ("sarcastic," "dry
  // humor") is inherently a step removed from how someone actually writes.
  // This is real evidence instead: the agent pastes actual texts, captions,
  // or DMs they've genuinely sent, and every content-generation prompt
  // quotes them directly (see brandContextAddendum in marketing.ts) as the
  // most reliable signal of their real voice — closer to a style reference
  // than a description of one. Free text, not a structured list, same as
  // Content Branding Strategy right above — an agent (or Mike, acting as
  // them) can paste in as many or as few examples as they want, in whatever
  // format they already have them in.
  writingSamples?: string;
  // Profession (2026-12-02) — per Mike: "we have some attorneys that this
  // can work for, we also have lenders... how do we toggle it so it speaks
  // like an attorney, a lender/mortgage broker, a realtor." This app had
  // "real estate" hardcoded directly into its content-generation prompts
  // everywhere (first flagged as a known gap in build-status round 29,
  // never built until now). Free text, not a fixed enum, per Mike's own
  // framing: "Claude can ask what a [profession] would use to market their
  // business behind the scenes" rather than Mike maintaining a hand-written
  // lookup table that can never cover every profession someone eventually
  // signs up as. My Brand offers quick-pick buttons (Realtor, Attorney,
  // Lender/Mortgage Broker) that just fill this field, plus a free-text
  // "Other" for literally anything else. Undefined/empty, or literally
  // "realtor"/"real estate agent"/"real estate"/"agent" (case-insensitive —
  // see isRealEstateProfession in marketing.ts), means exactly today's
  // hardcoded real-estate behavior, unchanged, for every existing agent who
  // has never touched this field. Any other value tells every content-
  // generation prompt in the app (see brandContextAddendum,
  // professionNodInstruction, and every function that reads
  // isRealEstateProfession/getAgentProfession in marketing.ts) to translate
  // real-estate-specific concepts to this profession's own natural
  // equivalent instead, working it out case by case rather than from a
  // hardcoded script.
  profession?: string;
  // ADDED 2026-12-13 — per Mike: "make the work able to be saved... save
  // the last generated image even when I log off... you should be able to
  // save a draft so you do not lose it." Before this, a generated YouTube
  // banner or Facebook cover only ever lived as an in-memory blob: URL in
  // the browser tab (see applyYoutubeBanner/applyFacebookMaster in
  // voice.tsx) — a refresh, a closed tab, or just coming back tomorrow lost
  // it entirely, with no way back to that exact result short of
  // re-generating (and re-spending the AI call) from scratch. This is an
  // explicit, separate save, not autosave — the agent clicks "Save draft" to
  // snapshot everything needed to restore exactly what they're looking at:
  // which template/layout/mode was picked, the tagline and background/
  // header-photo choices that produced it, and the two FINAL generated
  // images themselves (uploaded to Storage via createBrandAssetUploadUrl/
  // finalizeBrandAssetUpload's new "generatedGraphic" kind below, so these
  // are real permanent URLs, not blob: URLs that die with the tab). See
  // saveGraphicsDraft below. GraphicsDraft itself is defined further down,
  // next to BrandGraphicTemplate/YoutubeBannerLayout/YoutubeBannerMode (a
  // forward type reference — fine for a type-only field like this).
  graphicsDraft?: GraphicsDraft;
};

function buildVoiceDnaPrompt(name: string, city: string, answers: VoiceDnaAnswer[]): string {
  const qa = answers
    .map((a, i) => `Q: ${VOICE_DNA_QUESTIONS[i]?.question ?? a.question}\nA: ${a.answer || "(no answer)"}`)
    .join("\n\n");

  return `You are building a Voice DNA profile for a real estate agent. This is NOT about real estate — it is about who they are as a person.

GOAL: A profile so specific and human that content written with it could NEVER be mistaken for AI. ${STORY_LENGTH_RULE}. Everything should sound like this person talking to a friend.

${WRITING_BOUNDARIES}

Agent: ${name}, ${city}.

Interview:
${qa}

Pull DIRECTLY from their words. Generic = failure. Output ONLY between the --- markers:

---
VOICE DNA — ${name.toUpperCase()} | ${city.toUpperCase()}
Generated: ${new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}

WHO THEY ARE AS A PERSON:
[3-4 sentences. Specific details only. No filler.]

HOW THEY NATURALLY TALK:
[Energy, humor, sentence length, stories or straight shooter?]

THEIR HUMOR:
[Specific type with real examples from their answers.]

PHRASES THEY ACTUALLY USE:
[Verbatim phrases from their answers, each in quotes. This is a reference for recognizing their voice, NOT a checklist to work into every post — most posts should use NONE of these. If one ever fits a specific post naturally, at most one, and never the same one twice in a row. Overusing a listed phrase is the single fastest way to make content sound like an AI that was handed a script, which is the opposite of the goal here.]

VISUAL IDENTITY:
[What makes them recognizable on camera before anyone reads a caption — recurring item, vehicle, pet, habit they mentioned. If nothing specific was shared, write "Not specified yet."]

DAILY MOMENTS WORTH FILMING:
[2-4 specific everyday moments from their answers that could become content — not generic real estate b-roll, the actual things they described doing.]

WHO THEY ARE NOT:
[Pull directly from their answer about who they refuse to be mistaken for. This is as important as who they are.]

THEIR PERSONALITY IN 5 WORDS:
[Five words only.]

CONTENT VIBE:
[2-3 sentences. What should every post feel like?]

ALWAYS DO:
- [rule from their personality]
- [rule from their personality]
- [rule from their personality]
- [rule from their personality]

NEVER DO:
- No hyphens used as dashes, ever
- No AI-tell phrases: "as a real estate professional," "in the world of real estate," "I am passionate about," "navigating the market," "elevate," "unlock," "dive in," "game-changer"
- No corporate or salesy language of any kind
- Don't force in a phrase from "PHRASES THEY ACTUALLY USE" above — most posts should use none of them, and never the same one twice in a row
- [thing that feels fake for THIS person, from their answers]
- [thing that feels fake for THIS person, from their answers]

OFF-LIMITS:
[Pull directly from their boundaries answer — people, topics, or anything they said should stay private. If nothing was shared, write "Nothing specified — ask before referencing family or past jobs."]

SHORT-FORM RULES:
[How their posts should land in their own voice. No sentence limits: leave room for a full story when the moment calls for one, and keep a brief thought brief.]

AUTHENTICITY TEST:
"Would ${name} actually text this to a friend?"
---`;
}

type GenerateVoiceDnaInput = {
  name: string;
  city: string;
  answers: VoiceDnaAnswer[];
};

type AnthropicContentBlock = { type?: string; text?: string };
type AnthropicResponse = {
  content?: AnthropicContentBlock[];
  error?: { message?: string };
};

// Server function: builds the prompt and calls Claude with the server-only
// ANTHROPIC_API_KEY secret. Gated by requireSupabaseAuth, so this can only be
// called by someone already signed into the dashboard — there is no separate
// login for this module anymore, since it's the same app, same session.
export const generateVoiceDnaProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: GenerateVoiceDnaInput) => data)
  .handler(async ({ data }): Promise<{ profile: string }> => {
    const apiKey = process.env["ANTHROPIC_API_KEY"];
    if (!apiKey) {
      throw new Error("Voice DNA generation isn't configured yet — add ANTHROPIC_API_KEY in Lovable Cloud → Secrets.");
    }

    const prompt = buildVoiceDnaPrompt(data.name, data.city, data.answers);

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-5-5",
        thinking: CLAUDE_NO_PRETHINKING,
        max_tokens: 2000,
        messages: [{ role: "user", content: prompt }],
      }),
    });

    const json = (await res.json()) as AnthropicResponse;

    if (!res.ok) {
      throw new Error(json.error?.message ?? `Claude API error (${res.status})`);
    }

    const raw = (json.content ?? [])
      .map((block) => block.text ?? "")
      .join("")
      .trim();
    if (!raw) {
      throw new Error("Empty response from Claude — try again.");
    }

    const match = raw.match(/---\n([\s\S]+?)\n---/);
    const profile = match
      ? (match[1] ?? "").trim()
      : raw
          .replace(/^---\n?/, "")
          .replace(/\n?---$/, "")
          .trim();
    if (!profile) {
      throw new Error("Could not parse the generated profile — try again.");
    }

    return { profile };
  });

// ============================================================================
// Build My Brand — admin "act as agent" support + brand assets (2026-09-28)
//
// Mike, after switching to a client in Build My Database and then clicking
// Build My Brand: "it only takes me to my personal account under build my
// brand... it should be for whoever's account I'm logged into... whoever the
// admin is logged in at, that's what should appear under the build my brand
// section, unless they're logged in as themselves."
//
// Root cause: voice.tsx always read/wrote the SIGNED-IN user's own `agents`
// row directly from the browser (`supabase.from("agents")...eq("id",
// user.id)`), relying on that table's own RLS (auth.uid() = id). That RLS
// is exactly why an admin could never see or edit another agent's Voice DNA
// from the browser client no matter what UI you put in front of it — the
// database itself refuses the read/write. Monthly Marketing solved the
// identical problem months ago with its own "Change agent" picker backed by
// server functions that check access explicitly and then read/write with
// the service-role client — that's the same fix applied here, reusing
// Monthly Marketing's own access model (requireAgentAccess, imported above)
// rather than inventing a second one, since both pages already share one
// admin_allowlist + agents identity system.
//
// NOTE on scope: Build My Database's "Change client" picker is a SEPARATE
// concept from this one — it's picking a client in the entirely separate
// SOI Builder Supabase project (see soi-builder.ts's file header), which has
// no shared id with this dashboard's own `agents` table. So this is its own
// "Change agent" picker, matching the one Monthly Marketing already has —
// not a single global switch shared across every tool. Each tool remembers
// its own pick while you're in it, same as Monthly Marketing already works.
// ============================================================================

export type AgentVoiceProfile = {
  full_name: string | null;
  market_area: string | null;
  phone: string | null;
  voice_answers: VoiceDnaAnswers | null;
  voice_summary: string | null;
  headshot_url: string | null;
  logo_url: string | null;
};

// Reads the target agent's Voice DNA + brand-asset fields with the
// service-role client, after confirming the caller is either that agent
// themselves or an admin — the same boundary every Monthly Marketing action
// already enforces, just applied to the `agents` row directly instead of
// agent_photos/generated_posts.
export const getAgentVoiceProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { agentId: string }) => data)
  .handler(async ({ data, context }): Promise<AgentVoiceProfile | null> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("agents")
      .select("full_name, market_area, phone, voice_answers, voice_summary, headshot_url, logo_url")
      .eq("id", data.agentId)
      .maybeSingle();
    if (error) throw new Error(supabaseErrorMessage(error, "Something went wrong saving this."));
    if (!row) return null;
    return {
      full_name: row.full_name,
      market_area: row.market_area,
      phone: row.phone,
      voice_answers: (row.voice_answers as VoiceDnaAnswers | null) ?? null,
      voice_summary: row.voice_summary,
      headshot_url: row.headshot_url ?? null,
      logo_url: row.logo_url ?? null,
    };
  });

// Saves the target agent's basics + interview answers + generated profile.
// Same guard as the read above, re-checked fresh (never trusts a prior
// check from earlier in the session).
export const saveAgentVoiceProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      agentId: string;
      fullName: string;
      marketArea: string;
      phone: string;
      voiceAnswers: VoiceDnaAnswers;
      voiceSummary: string;
    }) => data,
  )
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Merge rather than blindly overwrite (2026-10-22): voice_answers now
    // also carries businessInfo/contentBrandingStrategy (see the types
    // above and the two new save functions below), set independently of
    // the interview through their own save calls, any time. Finishing or
    // redoing the 16-question interview writes a fresh `answers`/
    // `serviceAreas` pair here - it must never silently wipe out business
    // info or a content branding strategy someone already filled in on
    // this same screen, which a blind overwrite of the whole column would
    // have done.
    const { data: existingRow } = await supabaseAdmin
      .from("agents")
      .select("voice_answers")
      .eq("id", data.agentId)
      .maybeSingle();
    const existing = (existingRow?.voice_answers as VoiceDnaAnswers | null) ?? null;
    const nextVoiceAnswers: VoiceDnaAnswers = {
      ...existing,
      answers: data.voiceAnswers.answers,
      serviceAreas: data.voiceAnswers.serviceAreas,
    };

    const { error } = await supabaseAdmin
      .from("agents")
      .update({
        full_name: data.fullName.trim() || null,
        market_area: data.marketArea.trim() || null,
        phone: data.phone.trim() || null,
        voice_answers: nextVoiceAnswers,
        voice_summary: data.voiceSummary,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.agentId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  });

// Business Info — phone/website/license/email/office address (2026-10-22),
// per Mike: "beneath the headshot logo section, we should put in the rest
// of their information, where they could put their phone number, their
// website, their license number if applicable, their email address, and
// the address, like where their office location is." Independent of the
// interview entirely - same "live independent of interview stage, saved
// immediately" pattern the headshot/logo uploads already use (see
// uploadBrandAsset in voice.tsx), not gated behind finishing all 16
// questions the way the rest of voice_answers normally is.
//
// Phone reuses the existing agents.phone column the interview's own Basics
// step already writes - one canonical phone number, editable from either
// place. The other four fields have no existing column, so they go into
// voice_answers.businessInfo instead - no schema migration needed, same
// reasoning as everything else added to this column. Read-modify-write,
// since voice_answers may already hold real interview answers/service
// areas (or a content branding strategy, saved separately below) that a
// blind overwrite here would wipe out.
export const saveAgentBusinessInfo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      agentId: string;
      phone: string;
      website: string;
      licenseNumber: string;
      email: string;
      officeAddress: string;
      contactCta: string;
    }) => data,
  )
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: existingRow, error: readErr } = await supabaseAdmin
      .from("agents")
      .select("voice_answers")
      .eq("id", data.agentId)
      .maybeSingle();
    if (readErr) return { ok: false, error: readErr.message };

    const existing = (existingRow?.voice_answers as VoiceDnaAnswers | null) ?? { answers: [], serviceAreas: "" };
    const nextVoiceAnswers: VoiceDnaAnswers = {
      ...existing,
      businessInfo: {
        website: data.website.trim(),
        licenseNumber: data.licenseNumber.trim(),
        email: data.email.trim(),
        officeAddress: data.officeAddress.trim(),
        contactCta: data.contactCta.trim(),
      },
    };

    const { error } = await supabaseAdmin
      .from("agents")
      .update({
        phone: data.phone.trim() || null,
        voice_answers: nextVoiceAnswers,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.agentId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  });

// Content Branding Strategy (2026-10-22) — per Mike: "once somebody is
// finished with the interview... I want to add a section... called their
// content branding strategy. This section will just have a document that I
// can upload inside of here that'll also play into their voice DNA
// profile." See withContentBrandingStrategy/withContentBrandingStrategyOptional
// in marketing.ts for exactly how this text gets woven into every place
// that builds a content-generation prompt from this agent's Voice DNA.
//
// Plain text only, by design: typed or pasted directly in the textarea, or
// auto-filled from a plain-text (.txt/.md) file the browser reads
// client-side with zero new dependencies (see handleContentStrategyFile in
// voice.tsx). A real Word/PDF upload-and-extract is a materially bigger,
// separate build - it needs an actual parsing library - so it's flagged to
// Mike as a follow-up rather than guessed at here; the textarea is always
// available either way for pasting a doc's text in by hand right now.
export const saveContentBrandingStrategy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { agentId: string; text: string }) => data)
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: existingRow, error: readErr } = await supabaseAdmin
      .from("agents")
      .select("voice_answers")
      .eq("id", data.agentId)
      .maybeSingle();
    if (readErr) return { ok: false, error: readErr.message };

    const existing = (existingRow?.voice_answers as VoiceDnaAnswers | null) ?? { answers: [], serviceAreas: "" };
    const nextVoiceAnswers: VoiceDnaAnswers = {
      ...existing,
      contentBrandingStrategy: data.text.trim(),
    };

    const { error } = await supabaseAdmin
      .from("agents")
      .update({ voice_answers: nextVoiceAnswers, updated_at: new Date().toISOString() })
      .eq("id", data.agentId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  });

// Writing Samples (2026-12-02) — see the writingSamples field comment on
// VoiceDnaAnswers above for why this exists. Same read-modify-write pattern
// as saveContentBrandingStrategy right above; this is purely storage,
// brandContextAddendum in marketing.ts is what actually weaves it into
// content-generation prompts.
export const saveAgentWritingSamples = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { agentId: string; text: string }) => data)
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: existingRow, error: readErr } = await supabaseAdmin
      .from("agents")
      .select("voice_answers")
      .eq("id", data.agentId)
      .maybeSingle();
    if (readErr) return { ok: false, error: readErr.message };

    const existing = (existingRow?.voice_answers as VoiceDnaAnswers | null) ?? { answers: [], serviceAreas: "" };
    const nextVoiceAnswers: VoiceDnaAnswers = {
      ...existing,
      writingSamples: data.text.trim(),
    };

    const { error } = await supabaseAdmin
      .from("agents")
      .update({ voice_answers: nextVoiceAnswers, updated_at: new Date().toISOString() })
      .eq("id", data.agentId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  });

// ADDED 2026-12-13 — see the GraphicsDraft comment above VoiceDnaAnswers for
// why this exists. Same read-modify-write-into-voice_answers pattern as
// saveAgentWritingSamples right above; this is purely storage, voice.tsx's
// handleSaveGraphicsDraft is what decides when to call it (an explicit
// "Save draft" click, not autosave) and what to upload first.
export const saveGraphicsDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { agentId: string; draft: GraphicsDraft }) => data)
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: existingRow, error: readErr } = await supabaseAdmin
      .from("agents")
      .select("voice_answers")
      .eq("id", data.agentId)
      .maybeSingle();
    if (readErr) return { ok: false, error: readErr.message };

    const existing = (existingRow?.voice_answers as VoiceDnaAnswers | null) ?? { answers: [], serviceAreas: "" };
    const nextVoiceAnswers: VoiceDnaAnswers = {
      ...existing,
      graphicsDraft: data.draft,
    };

    const { error } = await supabaseAdmin
      .from("agents")
      .update({ voice_answers: nextVoiceAnswers, updated_at: new Date().toISOString() })
      .eq("id", data.agentId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  });

// Profession (2026-12-02) — see the profession field comment on
// VoiceDnaAnswers above for why this exists. Same read-modify-write pattern
// as saveAgentWritingSamples/saveContentBrandingStrategy right above; this
// is purely storage, isRealEstateProfession/getAgentProfession and
// everywhere they're used in marketing.ts is what actually does anything
// with it.
export const saveAgentProfession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { agentId: string; profession: string }) => data)
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: existingRow, error: readErr } = await supabaseAdmin
      .from("agents")
      .select("voice_answers")
      .eq("id", data.agentId)
      .maybeSingle();
    if (readErr) return { ok: false, error: readErr.message };

    const existing = (existingRow?.voice_answers as VoiceDnaAnswers | null) ?? { answers: [], serviceAreas: "" };
    const nextVoiceAnswers: VoiceDnaAnswers = {
      ...existing,
      profession: data.profession.trim(),
    };

    const { error } = await supabaseAdmin
      .from("agents")
      .update({ voice_answers: nextVoiceAnswers, updated_at: new Date().toISOString() })
      .eq("id", data.agentId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  });

// Social Media Handles (2026-11-13) — see AgentSocialHandles above. Same
// read-modify-write-into-voice_answers pattern as saveAgentBusinessInfo and
// saveContentBrandingStrategy; this is purely storage, generateBrandBios
// below is what actually does anything with these.
export const saveAgentSocialHandles = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      agentId: string;
      instagram: string;
      facebook: string;
      linkedin: string;
      youtube: string;
      tiktok: string;
      zillow: string;
      trulia: string;
    }) => data,
  )
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: existingRow, error: readErr } = await supabaseAdmin
      .from("agents")
      .select("voice_answers")
      .eq("id", data.agentId)
      .maybeSingle();
    if (readErr) return { ok: false, error: readErr.message };

    const existing = (existingRow?.voice_answers as VoiceDnaAnswers | null) ?? { answers: [], serviceAreas: "" };
    const nextVoiceAnswers: VoiceDnaAnswers = {
      ...existing,
      socialHandles: {
        instagram: data.instagram.trim(),
        facebook: data.facebook.trim(),
        linkedin: data.linkedin.trim(),
        youtube: data.youtube.trim(),
        tiktok: data.tiktok.trim(),
        zillow: data.zillow.trim(),
        trulia: data.trulia.trim(),
      },
    };

    const { error } = await supabaseAdmin
      .from("agents")
      .update({ voice_answers: nextVoiceAnswers, updated_at: new Date().toISOString() })
      .eq("id", data.agentId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  });

// Content Tone (2026-11-24) — see the contentTone field added to
// VoiceDnaAnswers above for the full "why." Same read-modify-write-into-
// voice_answers pattern as saveAgentSocialHandles right above; the only
// consumer is getAgentContentTone/captionPhotoInVoice in marketing.ts,
// this is purely storage, same division of labor as everything else in
// this file.
export const saveAgentContentTone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { agentId: string; tone: BrandBioTone }) => data)
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: existingRow, error: readErr } = await supabaseAdmin
      .from("agents")
      .select("voice_answers")
      .eq("id", data.agentId)
      .maybeSingle();
    if (readErr) return { ok: false, error: readErr.message };

    const existing = (existingRow?.voice_answers as VoiceDnaAnswers | null) ?? { answers: [], serviceAreas: "" };
    const nextVoiceAnswers: VoiceDnaAnswers = { ...existing, contentTone: data.tone };

    const { error } = await supabaseAdmin
      .from("agents")
      .update({ voice_answers: nextVoiceAnswers, updated_at: new Date().toISOString() })
      .eq("id", data.agentId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  });

// Meta (Facebook + Instagram) scheduling — connect flow, Phase 1 (2026-11-15).
//
// Per Mike: "I don't want to deal with a lot of the dev right now on my
// own. I'd rather have a plug into an app that we could tap into... All we
// want to do is be able to schedule our content with the photos directly
// into Meta, Instagram, and Facebook." Researched this directly against
// the earlier Meta-direct scoping (individual-posts-hub-scoping.md's
// sibling doc, meta-scheduling-scoping.md) and against Upload-Post's own
// current docs (docs.upload-post.com) before building anything — going
// through a third-party provider like this is the whole point: their own
// Meta app already has App Review and Business Verification, so an agent
// connects their Facebook Page / Instagram Business account through
// Upload-Post's own hosted OAuth page, never through an app of ours that
// would need its own review. Full plan + open questions in
// claude/upload-post-scheduling-scoping.md.
//
// One Upload-Post "profile" per agent, keyed by a deterministic username
// derived from the agent's own id — no new column/migration needed to
// remember it, it's just recomputed the same way every time.
function uploadPostUsernameForAgent(agentId: string): string {
  return `agent-${agentId}`;
}

const UPLOAD_POST_API_BASE = "https://api.upload-post.com/api";

function requireUploadPostApiKey(): string {
  const key = process.env["UPLOAD_POST_API_KEY"];
  if (!key) {
    throw new Error("Scheduling isn't configured yet — add an UPLOAD_POST_API_KEY secret in Lovable Cloud → Secrets.");
  }
  return key;
}

// Upload-Post's public docs don't pin down the exact shape of a profile's
// `social_accounts` field (seen described both as an array of entries with
// their own `platform` field, and as an object keyed by platform name) —
// parsed defensively here so either shape still surfaces which platforms
// are actually connected, rather than guessing one shape and silently
// showing "not connected" when it's really the other.
function extractConnectedPlatforms(socialAccounts: unknown): string[] {
  if (!socialAccounts) return [];
  if (Array.isArray(socialAccounts)) {
    return socialAccounts
      .map((entry) => (entry && typeof entry === "object" ? (entry as { platform?: unknown }).platform : entry))
      .filter((p): p is string => typeof p === "string");
  }
  if (typeof socialAccounts === "object") {
    return Object.entries(socialAccounts as Record<string, unknown>)
      .filter(([, v]) => Boolean(v))
      .map(([k]) => k);
  }
  return [];
}

async function fetchFacebookPagesForProfile(apiKey: string, username: string): Promise<{ id: string; name: string }[]> {
  const res = await fetch(
    `${UPLOAD_POST_API_BASE}/uploadposts/facebook/pages?profile=${encodeURIComponent(username)}`,
    { headers: { Authorization: `Apikey ${apiKey}` } },
  );
  if (!res.ok) return [];
  const json = (await res.json().catch(() => null)) as { pages?: Record<string, unknown>[] } | null;
  return (json?.pages ?? [])
    .map((p) => ({
      id: String(p["id"] ?? p["page_id"] ?? ""),
      name: String(p["name"] ?? p["page_name"] ?? "Facebook Page"),
    }))
    .filter((p) => p.id);
}

export type AgentSocialConnectStatus = {
  connected: boolean;
  platforms: string[];
  facebookPages: { id: string; name: string }[];
};

export const getAgentSocialConnectStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data: { agentId: string }) => data)
  .handler(async ({ data, context }): Promise<AgentSocialConnectStatus> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const apiKey = requireUploadPostApiKey();
    const username = uploadPostUsernameForAgent(data.agentId);

    const res = await fetch(`${UPLOAD_POST_API_BASE}/uploadposts/users`, {
      headers: { Authorization: `Apikey ${apiKey}` },
    });
    if (!res.ok) throw new Error(`Upload-Post error (${res.status}) checking connection status.`);
    const json = (await res.json().catch(() => ({}))) as {
      profiles?: { username?: string; social_accounts?: unknown }[];
    };

    const profile = (json.profiles ?? []).find((p) => p.username === username);
    if (!profile) return { connected: false, platforms: [], facebookPages: [] };

    const platforms = extractConnectedPlatforms(profile.social_accounts);
    let facebookPages: { id: string; name: string }[] = [];
    if (platforms.includes("facebook")) {
      // Non-fatal if this particular call fails — the schedule step falls
      // back to "exactly one Page connected" behavior when the list is empty.
      facebookPages = await fetchFacebookPagesForProfile(apiKey, username).catch(() => []);
    }

    return { connected: platforms.length > 0, platforms, facebookPages };
  });

// Generates a hosted Upload-Post connect link for this agent to open and
// link their own Facebook Page + Instagram Business/Creator account —
// "Upload-Post handles all authentication and token storage securely," per
// their own docs, so this app never sees or stores the agent's Meta
// credentials, only the fact that Upload-Post's profile for them is
// connected. The access_url it returns is valid for 48 hours.
export const generateAgentSocialConnectLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { agentId: string }) => data)
  .handler(async ({ data, context }): Promise<{ accessUrl: string }> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const apiKey = requireUploadPostApiKey();
    const username = uploadPostUsernameForAgent(data.agentId);

    // Create the profile if it doesn't exist yet. If it already does,
    // Upload-Post's own error for that is swallowed here on purpose — the
    // profile existing is exactly the state we want before generating a
    // link for it, not a real failure.
    //
    // FIXED 2026-11-15 per Mike's report — "error on connecting to FB and
    // IG here" (Upload-Post error 404 generating the connect link). Root
    // cause, confirmed against Upload-Post's own API docs: this used to
    // swallow EVERY failure here, not just "already exists" — a real
    // failure (rate limit, malformed response, anything) left the profile
    // never actually created, and the very next generate-jwt call below
    // then 404s with their documented PROFILE_NOT_FOUND, which is exactly
    // the symptom Mike hit. Now only an actual "already exists" response is
    // treated as non-fatal; anything else surfaces Upload-Post's real error
    // instead of silently proceeding to a call that's doomed to fail.
    const createRes = await fetch(`${UPLOAD_POST_API_BASE}/uploadposts/users`, {
      method: "POST",
      headers: { Authorization: `Apikey ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ username }),
    }).catch((e) => {
      throw new Error(
        `Couldn't reach Upload-Post to set up this profile: ${e instanceof Error ? e.message : String(e)}`,
      );
    });
    if (!createRes.ok) {
      const createJson = (await createRes.json().catch(() => ({}))) as { error?: string };
      const alreadyExists = /exist/i.test(createJson.error ?? "");
      if (!alreadyExists) {
        throw new Error(
          createJson.error
            ? `Upload-Post error creating this profile: ${createJson.error}`
            : `Upload-Post error (${createRes.status}) creating this profile.`,
        );
      }
    }

    const jwtRes = await fetch(`${UPLOAD_POST_API_BASE}/uploadposts/users/generate-jwt`, {
      method: "POST",
      headers: { Authorization: `Apikey ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ username }),
    });
    const jwtJson = (await jwtRes.json().catch(() => ({}))) as { access_url?: string; error?: string };
    if (!jwtRes.ok || !jwtJson.access_url) {
      throw new Error(jwtJson.error ?? `Upload-Post error (${jwtRes.status}) generating the connect link.`);
    }
    return { accessUrl: jwtJson.access_url };
  });

// Scan My Website (2026-11-13) — see WebsiteScan above for why this exists.
// Server-side only (never fetched from the browser): the site being scanned
// is a third party from the browser's point of view, so a client-side fetch
// would just hit CORS and fail for most sites anyway, and a server function
// is also where API keys/secrets stay out of the client bundle, same reason
// every Claude call in this file already runs server-side.
//
// Deliberately simple — no HTML-parsing library pulled in (nothing in this
// repo already does that), just a handful of targeted regexes against the
// raw HTML for <title>, the meta description, and image URLs (og:image
// first, then a handful of <img src> tags). This is this agent's OWN site,
// scanned at their own request for their own content — a materially
// different call than the "should we scrape Instagram/Facebook/etc." one
// flagged on generateBrandBios above, where the platform's own ToS is what
// rules scraping out.
//
// Found images are downloaded here (server-side, so no CORS concern on the
// read) and re-uploaded into the same "media" Storage bucket brand assets
// already use, under this agent's own `${agentId}/brand/website-scan/`
// prefix — never linked to directly. Most real business sites don't send
// Access-Control-Allow-Origin headers, and the <canvas> compositor in
// voice.tsx (renderBrandGraphic) needs crossOrigin="anonymous" to export
// anything it draws; without re-hosting, a background photo picked here
// would just silently fail to load there. One bad image (fails to
// download, isn't actually an image, etc.) is skipped rather than failing
// the whole scan — this is a best-effort enrichment, not a hard dependency.
export const scanAgentWebsite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { agentId: string }) => data)
  .handler(async ({ data, context }): Promise<({ ok: true } & WebsiteScan) | { ok: false; error: string }> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: existingRow, error: readErr } = await supabaseAdmin
      .from("agents")
      .select("voice_answers")
      .eq("id", data.agentId)
      .maybeSingle();
    if (readErr) return { ok: false, error: readErr.message };

    const existing = (existingRow?.voice_answers as VoiceDnaAnswers | null) ?? { answers: [], serviceAreas: "" };
    const rawWebsite = existing.businessInfo?.website?.trim();
    if (!rawWebsite) {
      return { ok: false, error: "Add a website in Business Info above and save it first." };
    }
    const baseUrl = /^https?:\/\//i.test(rawWebsite) ? rawWebsite : `https://${rawWebsite}`;

    // FIXED 2026-11-18 per Mike: scanning real.hw-realty.com (a real IDX/MLS
    // real estate site) failed with "Couldn't reach that site (520)" even
    // though the site itself is live and loads fine in a real browser —
    // confirmed directly by fetching it the normal way. Root cause: this
    // was identifying itself with a self-naming bot User-Agent
    // ("...YourMarketingDudeBot/1.0...") and nothing else a browser would
    // normally send (no Accept, no Accept-Language) — exactly the
    // fingerprint that a bot-protection layer (Cloudflare and similar, very
    // commonly sitting in front of IDX/MLS real estate sites specifically,
    // since their listing-data feeds are under license and get scraped
    // often) blocks or challenges on sight, which is what a 520 here usually
    // actually means. This is the agent's OWN site, scanned at their own
    // request for their own benefit — there's nothing to hide here, so
    // requesting it the way an ordinary visitor's browser would (a real
    // browser User-Agent plus the headers a real browser sends) is the
    // honest fix, not a workaround: it's what lets a legitimate request
    // through sites that reflexively block anything self-identifying as a
    // bot, which is most real estate IDX platforms.
    async function fetchWithTimeout(url: string, timeoutMs: number, extraHeaders?: Record<string, string>) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        return await fetch(url, {
          signal: controller.signal,
          redirect: "follow",
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            ...extraHeaders,
          },
        });
      } finally {
        clearTimeout(timer);
      }
    }

    // Added 2026-12-04 per Mike (Puja Yagnik's account): "Website not
    // scannig" — "Couldn't reach that site (520)" even with the 2026-11-18
    // browser-like-headers fix above already in place. A 520 specifically
    // means SOMETHING between here and the real page (most often Cloudflare,
    // sitting in front of the origin) returned a malformed/empty response —
    // which can be either a genuine, repeatable block, or a one-off hiccup
    // (a slow/cold origin, a brief edge error) that a second try clears on
    // its own. One extra attempt, a second apart, costs nothing on the
    // common case (a real failure fails fast both times) and quietly
    // recovers the transient case — same "give it one more independent try
    // before giving up" pattern already used for Scan My Videos' caption
    // calls (captionVideoFramesInVoice) and Claude's own pause_turn resume
    // logic elsewhere in this app, for the same reason: a single failure
    // on a network call isn't always the real, final answer.
    let html: string | undefined;
    let finalUrl: string | undefined;
    let lastError: string | null = null;
    for (let attempt = 1; attempt <= 2 && html === undefined; attempt++) {
      try {
        const res = await fetchWithTimeout(baseUrl, 8000);
        if (!res.ok) {
          lastError = `Couldn't reach that site (${res.status}).`;
        } else {
          const contentType = res.headers.get("content-type") ?? "";
          if (!contentType.includes("html")) {
            lastError = "That website didn't return a normal web page.";
            break; // not the kind of failure a retry fixes — same response either way
          }
          finalUrl = res.url || baseUrl;
          const fullText = await res.text();
          html = fullText.slice(0, 600_000); // cap — plenty for head/meta tags and the first screenful of images
        }
      } catch {
        lastError = "Couldn't reach that site — double check the URL in Business Info.";
      }
      if (html === undefined && attempt === 1) await new Promise((r) => setTimeout(r, 1000));
    }
    if (html === undefined || finalUrl === undefined) {
      return { ok: false, error: lastError ?? "Couldn't reach that site — double check the URL in Business Info." };
    }

    function decodeEntities(s: string): string {
      return s
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#0?39;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&nbsp;/g, " ")
        .trim();
    }

    const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
    const ogTitleMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/i);
    const title = decodeEntities(ogTitleMatch?.[1] || titleMatch?.[1] || "");

    const descMatch =
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
      html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i);
    const description = decodeEntities(descMatch?.[1] || "").slice(0, 600);

    const ogImageMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']*)["']/i);

    // theme-color's content/name attributes can appear in either order in
    // real-world markup, so two passes rather than assuming name comes first.
    const themeColorMatch =
      html.match(/<meta[^>]+name=["']theme-color["'][^>]+content=["']([^"']*)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']theme-color["']/i);
    const rawThemeColor = themeColorMatch?.[1]?.trim() ?? "";
    const brandColor = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(rawThemeColor) ? rawThemeColor.toLowerCase() : null;

    const SKIP_PATTERN = /logo|icon|sprite|pixel|favicon|spacer|blank|placeholder|avatar/i;
    const candidateUrls: string[] = [];
    if (ogImageMatch?.[1]) candidateUrls.push(ogImageMatch[1]);
    const imgTagRe = /<img[^>]+src=["']([^"']+)["']/gi;
    let m: RegExpExecArray | null;
    while ((m = imgTagRe.exec(html)) && candidateUrls.length < 14) {
      const src = m[1]!;
      if (src.startsWith("data:")) continue;
      if (SKIP_PATTERN.test(src)) continue;
      if (!/\.(jpe?g|png|webp)(\?|$)/i.test(src) && !src.includes("?")) continue;
      candidateUrls.push(src);
    }

    // Resolve to absolute URLs and dedupe, keeping first-seen order (og:image
    // stays first since it was pushed in before the <img> scan).
    const seen = new Set<string>();
    const absoluteUrls: string[] = [];
    for (const u of candidateUrls) {
      try {
        const abs = new URL(u, finalUrl).toString();
        if (!seen.has(abs)) {
          seen.add(abs);
          absoluteUrls.push(abs);
        }
      } catch {
        // not a parseable URL — skip it
      }
    }

    // Download + re-upload up to 6 candidates server-side, so the browser
    // <canvas> never has to load a cross-origin image directly (see the
    // comment above this function for why). Best-effort: a failure on any
    // one candidate just means it's skipped, not that the scan fails.
    const images: string[] = [];
    for (const url of absoluteUrls) {
      if (images.length >= 6) break;
      try {
        const imgRes = await fetchWithTimeout(url, 6000);
        if (!imgRes.ok) continue;
        const contentType = imgRes.headers.get("content-type") ?? "";
        if (!contentType.startsWith("image/")) continue;
        const buf = Buffer.from(await imgRes.arrayBuffer());
        if (buf.byteLength < 4000 || buf.byteLength > 8_000_000) continue; // too small = icon/tracking pixel, too big = skip
        const ext = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
        const path = `${data.agentId}/brand/website-scan/${crypto.randomUUID()}.${ext}`;
        const { error: uploadErr } = await supabaseAdmin.storage
          .from("media")
          .upload(path, buf, { contentType, upsert: true });
        if (uploadErr) continue;
        const { data: pub } = supabaseAdmin.storage.from("media").getPublicUrl(path);
        images.push(pub.publicUrl);
      } catch {
        continue;
      }
    }

    const scan: WebsiteScan = { scannedAt: new Date().toISOString(), title, description, images, brandColor };
    const nextVoiceAnswers: VoiceDnaAnswers = { ...existing, websiteScan: scan };
    const { error: writeErr } = await supabaseAdmin
      .from("agents")
      .update({ voice_answers: nextVoiceAnswers, updated_at: new Date().toISOString() })
      .eq("id", data.agentId);
    if (writeErr) return { ok: false, error: writeErr.message };

    return { ok: true, ...scan };
  });

// Brand Bio Writer (2026-11-13) — per Mike: "we need to create a done-for-
// you bio section that can be created just based on what they've already
// created in that section... Instagram header with the link and emojis...
// the introduction for your Facebook profile settings... the about page
// for your website, your LinkedIn profile, your Zillow profile... rate it
// by how do you want to be, professional, personable, funny, relatable."
//
// Deliberately does NOT attempt to fetch/scrape the agent's actual
// Instagram/Facebook/LinkedIn/Zillow/Trulia pages live — asked Mike about
// this directly, since none of those platforms offer a public API for this
// and scraping them is both fragile (breaks on any markup change) and
// against most of their terms of service. His call: "you know what my
// goals are, put a marketing dude in their pocket" — so this uses
// everything already captured about the agent (Voice DNA, business info,
// the social handles/links themselves as reference text, any content
// branding strategy) as the raw material instead, same as every other
// content-generation call in this app already does.
export type BrandBioResult = {
  instagram: string;
  facebook: string;
  linkedin: string;
  realtorProfile: string;
  websiteAbout: string;
};

export type BrandBioTone = "professional" | "personable" | "funny" | "relatable";

const BRAND_BIO_TONE_DESCRIPTIONS: Record<BrandBioTone, string> = {
  professional: "Polished and credible, minimal flourishes, still warm — never stiff or corporate.",
  personable: "Warm, approachable, first-person and conversational — like introducing yourself to a new neighbor.",
  funny: "Playful, a little witty or self-deprecating, personality-forward — still trustworthy, never a joke account.",
  // Generalized (2026-12-02) — used to literally say "sell real estate," no
  // matter who was logged in. See isRealEstateProfession in marketing.ts.
  relatable:
    "Down-to-earth and real, like a text from a friend who happens to do this for a living — nothing that sounds rehearsed.",
};

export type BrandBioVariant = keyof BrandBioResult;

const BRAND_BIO_VARIANT_LABELS: Record<BrandBioVariant, string> = {
  instagram: "INSTAGRAM",
  facebook: "FACEBOOK",
  linkedin: "LINKEDIN",
  realtorProfile: "REALTOR PROFILE",
  websiteAbout: "WEBSITE ABOUT",
};

// Each variant's spec, shared by the full 5-bio generator just below
// (buildBrandBioPrompt) and the single-bio rewrite flow added 2026-11-16
// (buildSingleBioRewritePrompt, regenerateBrandBio) further down — per
// Mike: "when it says to regenerate bios, you need the ability to add
// feedback, maybe rewrite per bio or add feedback per bio." A
// feedback-driven rewrite of just the Instagram bio, say, still gets held
// to the exact same length/format rules a from-scratch generation would.
const BRAND_BIO_VARIANT_SPECS: Record<BrandBioVariant, string> = {
  instagram:
    "Under 150 characters total — Instagram enforces this as a hard limit. Punchy, can use relevant emojis, line breaks are fine, end pointing at their link or a DM. Not full sentences — bio-style fragments are fine.",
  facebook: `2-3 sentences for Facebook's "Intro" field on their profile. Warm, personable, first person.`,
  linkedin: `A professional "About" summary, 4-6 sentences, first person. More polished than the others but still unmistakably this specific person, never corporate boilerplate.`,
  // Kept as the real-estate-specific default here (used as-is whenever
  // isRealEstateProfession is true) — see brandBioVariantSpec below, which
  // is what every actual call site reads from now.
  realtorProfile:
    "For Zillow/Trulia/Realtor.com-style public agent profiles. Consumer-facing and trust-building, 3-5 sentences, first person, mentions their market area and what makes working with them worth it.",
  // Updated 2026-11-18 per Mike: "Their YouTube info should always include
  // phone, email and website contact information... like this for example
  // Rich Maston / 954.461.3818 / rich@hw-realty.com" — regardless of
  // whether the agent has filled in a Contact CTA. The CTA (when set)
  // already gets woven as a natural closing line in buildBrandBioPrompt
  // below; this is a SEPARATE, unconditional requirement specifically for
  // this one variant, since a real YouTube channel's About section
  // conventionally ends with a plain, literal business-contact block
  // (name/phone/email/website on their own lines), not just a prose CTA —
  // and that block needs to be there every time, CTA or no CTA.
  websiteAbout:
    'The longest one — 2-3 short paragraphs for their website\'s About page or a YouTube channel description. Tells a real story, not just a credentials list, first person. ALWAYS end with a short, clearly separated contact block on its own lines — their name, then phone, then website, then email, each on its own line, reproduced exactly from the Agent/CONTACT details above (skip any one of those that says "(not given)"). Include this literal contact block every single time, even if a call-to-action sentence appears earlier in the bio — a real YouTube/website About page always closes with plain contact details on their own lines, separate from and in addition to any call-to-action.',
};

// Profession (2026-12-02) — the internal section label ("REALTOR PROFILE")
// stays exactly as it's always been everywhere below (it's just an internal
// routing token the output-parsing regex looks for, never shown to Mike or
// an agent outside the one UI tile already relabeled in voice.tsx), but
// what this variant actually asks Claude to WRITE needs to change for
// anyone who isn't a real estate agent — Zillow/Trulia/Realtor.com are real
// estate-only platforms, so an attorney or lender got a bio spec that made
// no sense for them. Every call site below reads the spec through this
// function instead of the raw BRAND_BIO_VARIANT_SPECS record now.
function brandBioVariantSpec(variant: BrandBioVariant, profession: string | undefined): string {
  if (variant !== "realtorProfile" || isRealEstateProfession(profession)) return BRAND_BIO_VARIANT_SPECS[variant];
  return `For this ${profession}'s equivalent of a public, consumer-facing directory/profile listing (think Avvo or Martindale-Hubbell for an attorney, a lender directory or NMLS-style profile for a loan officer, Zillow/Realtor.com for a real estate agent — work out whichever actually fits a ${profession}). Trust-building, 3-5 sentences, first person, mentions their practice/service area and what makes working with them worth it.`;
}

// Factored out of buildBrandBioPrompt 2026-11-16 so the single-bio rewrite
// prompt below can share the exact same agent context instead of a second,
// driftable copy of it. Deliberately returns a string that ends exactly
// where "TONE REQUESTED:" should be concatenated next (see both call
// sites) — not a standalone paragraph — to reproduce the original prompt's
// spacing byte-for-byte.
function buildBioContextBlock(opts: {
  name: string;
  city: string;
  phone: string;
  businessInfo: AgentBusinessInfo | undefined;
  socialHandles: AgentSocialHandles | undefined;
  voiceSummary: string | null;
  contentBrandingStrategy: string | undefined;
  websiteScan: WebsiteScan | undefined;
  // Profession (2026-12-02) — see isRealEstateProfession in marketing.ts.
  profession?: string | undefined;
}): string {
  const bi = opts.businessInfo;
  const sh = opts.socialHandles;
  const contact =
    `Phone: ${opts.phone || "(not given)"}\n` +
    `Website: ${bi?.website || "(not given)"}\n` +
    `Email: ${bi?.email || "(not given)"}\n` +
    `License: ${bi?.licenseNumber || "(not given)"}` +
    (bi?.contactCta?.trim()
      ? `\nTheir own call-to-action (use this, don't invent a different one): ${bi.contactCta.trim()}`
      : "");
  const handles =
    `Instagram: ${sh?.instagram || "(not given)"}\n` +
    `Facebook: ${sh?.facebook || "(not given)"}\n` +
    `LinkedIn: ${sh?.linkedin || "(not given)"}\n` +
    `YouTube: ${sh?.youtube || "(not given)"}\n` +
    `TikTok: ${sh?.tiktok || "(not given)"}\n` +
    `Zillow: ${sh?.zillow || "(not given)"}\n` +
    `Trulia: ${sh?.trulia || "(not given)"}`;

  return `Agent: ${opts.name}, serving ${opts.city || "their local market"}.

CONTACT:
${contact}

SOCIAL HANDLES/LINKS (reference only — weave the relevant ones in naturally where a platform calls for it, don't just list them):
${handles}

VOICE DNA:
${
  opts.voiceSummary ??
  `Warm, authentic, conversational. Sounds like a real person, not a ${isRealEstateProfession(opts.profession) ? "real estate agent" : "corporate brochure"}.`
}

${opts.contentBrandingStrategy ? `BRAND/CONTENT STRATEGY NOTES:\n${opts.contentBrandingStrategy}\n\n` : ""}${
    opts.websiteScan?.title || opts.websiteScan?.description
      ? `FROM THEIR OWN WEBSITE (scanned automatically, reference only — real specifics to draw from, not something to quote verbatim):\nTitle: ${opts.websiteScan.title || "(none)"}\nDescription: ${opts.websiteScan.description || "(none)"}\n\n`
      : ""
  }`;
}

function buildBrandBioPrompt(opts: {
  name: string;
  city: string;
  phone: string;
  businessInfo: AgentBusinessInfo | undefined;
  socialHandles: AgentSocialHandles | undefined;
  voiceSummary: string | null;
  contentBrandingStrategy: string | undefined;
  websiteScan: WebsiteScan | undefined;
  tone: BrandBioTone;
  extraNotes: string;
  // Profession (2026-12-02) — see isRealEstateProfession in marketing.ts.
  profession?: string | undefined;
}): string {
  const isRE = isRealEstateProfession(opts.profession);
  return `You are writing branding bio copy for a ${isRE ? "real estate agent" : opts.profession} — their own "about me" text, reused wherever they need to introduce themselves. This is NOT a social media post or caption.

${buildBioContextBlock(opts)}TONE REQUESTED: ${BRAND_BIO_TONE_DESCRIPTIONS[opts.tone]}

${opts.extraNotes.trim() ? `ADDITIONAL NOTES FROM THE AGENT:\n${opts.extraNotes.trim()}\n\n` : ""}Write 5 distinct bios below, each written for exactly where it will be used — don't write one generic bio and repeat it. Pull from the Voice DNA so every version still sounds like THIS specific person. NEVER use ${isRE ? "real-estate-agent" : "generic professional-services"} clichés: no "passionate about,"${isRE ? ` "navigating the market,"` : ""} "your trusted advisor," "dedicated to excellence," or similar. No hyphens used as dashes. First person throughout.${
    opts.businessInfo?.contactCta?.trim()
      ? ` Every one of the 5 bios below must end by naturally working in this agent's call-to-action — "${opts.businessInfo.contactCta.trim()}" — phrased to fit that specific platform (a casual nudge for Instagram, a slightly more formal close for LinkedIn, etc.), not copy-pasted verbatim each time.`
      : ""
  }
${EMOTIONAL_INTELLIGENCE_CHECK}

Output ONLY in this exact format, nothing before or after:

INSTAGRAM:
[${BRAND_BIO_VARIANT_SPECS.instagram}]

FACEBOOK:
[${BRAND_BIO_VARIANT_SPECS.facebook}]

LINKEDIN:
[${BRAND_BIO_VARIANT_SPECS.linkedin}]

REALTOR PROFILE:
[${brandBioVariantSpec("realtorProfile", opts.profession)}]

WEBSITE ABOUT:
[${BRAND_BIO_VARIANT_SPECS.websiteAbout}]`;
}

// Single-bio rewrite (2026-11-16) — per Mike: "when it says to regenerate
// bios, you need the ability to add feedback, maybe rewrite per bio or add
// feedback per bio." Regenerating all 5 from scratch (generateBrandBios
// above) throws away any of the 4 the agent was happy with just to fix the
// 1 they weren't — this targets exactly one variant instead, using the
// agent's own note on what's wrong with it plus the same context/tone as
// the original generation, and returns just that one piece of text.
function buildSingleBioRewritePrompt(opts: {
  name: string;
  city: string;
  phone: string;
  businessInfo: AgentBusinessInfo | undefined;
  socialHandles: AgentSocialHandles | undefined;
  voiceSummary: string | null;
  contentBrandingStrategy: string | undefined;
  websiteScan: WebsiteScan | undefined;
  tone: BrandBioTone;
  variant: BrandBioVariant;
  currentText: string;
  feedback: string;
  // Profession (2026-12-02) — see isRealEstateProfession in marketing.ts.
  profession?: string | undefined;
}): string {
  const isRE = isRealEstateProfession(opts.profession);
  return `You are rewriting ONE piece of branding bio copy for a ${isRE ? "real estate agent" : opts.profession} — their own "about me" text. This is NOT a social media post or caption.

${buildBioContextBlock(opts)}TONE REQUESTED: ${BRAND_BIO_TONE_DESCRIPTIONS[opts.tone]}

THIS IS THE ${BRAND_BIO_VARIANT_LABELS[opts.variant]} VERSION. Spec: ${brandBioVariantSpec(opts.variant, opts.profession)}

CURRENT DRAFT:
${opts.currentText || "(nothing written yet)"}

FEEDBACK FROM THE AGENT ON THIS DRAFT:
${opts.feedback.trim()}

Rewrite it to address that feedback directly. Keep it in the same voice and tone as requested above, pull from the Voice DNA so it still sounds like this specific person, and still follow the spec exactly (especially any length limit). NEVER use ${isRE ? "real-estate-agent" : "generic professional-services"} clichés: no "passionate about,"${isRE ? ` "navigating the market,"` : ""} "your trusted advisor," "dedicated to excellence," or similar. No hyphens used as dashes. First person throughout.${
    opts.businessInfo?.contactCta?.trim()
      ? ` Still naturally work in this agent's call-to-action — "${opts.businessInfo.contactCta.trim()}" — phrased to fit this platform, unless the feedback above specifically asks to drop or change it.`
      : ""
  }
${EMOTIONAL_INTELLIGENCE_CHECK}

Output ONLY the rewritten text, nothing before or after — no label, no quotation marks, no commentary.`;
}

export const generateBrandBios = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { agentId: string; tone: BrandBioTone; extraNotes: string }) => data)
  .handler(async ({ data, context }): Promise<BrandBioResult> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const apiKey = process.env["ANTHROPIC_API_KEY"];
    if (!apiKey) {
      throw new Error("Bio generation isn't configured yet — add ANTHROPIC_API_KEY in Lovable Cloud → Secrets.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("agents")
      .select("full_name, market_area, phone, voice_answers, voice_summary")
      .eq("id", data.agentId)
      .maybeSingle();
    if (error) throw new Error(supabaseErrorMessage(error, "Something went wrong saving this."));
    if (!row) throw new Error("Couldn't find this agent.");

    const voiceAnswers = (row.voice_answers as VoiceDnaAnswers | null) ?? null;
    const prompt = buildBrandBioPrompt({
      name: row.full_name ?? "this agent",
      city: row.market_area ?? "",
      phone: row.phone ?? "",
      businessInfo: voiceAnswers?.businessInfo,
      socialHandles: voiceAnswers?.socialHandles,
      voiceSummary: row.voice_summary,
      contentBrandingStrategy: voiceAnswers?.contentBrandingStrategy,
      websiteScan: voiceAnswers?.websiteScan,
      tone: data.tone,
      extraNotes: data.extraNotes,
      profession: getAgentProfession(voiceAnswers),
    });

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: "claude-sonnet-5-5",
        thinking: CLAUDE_NO_PRETHINKING,
        max_tokens: 2000,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    const json = (await res.json()) as AnthropicResponse;
    if (!res.ok) {
      throw new Error(json.error?.message ?? `Claude API error (${res.status})`);
    }
    const raw = (json.content ?? [])
      .map((block) => block.text ?? "")
      .join("")
      .trim();
    if (!raw) throw new Error("Empty response from Claude — try again.");

    // Pulls each labeled section out in order, each one running until the
    // next known label (or end of string) — same idea as the DESCRIPTION/
    // POST/TEXT OVERLAYS parsing marketing.ts already uses for photo scans,
    // just with 5 labels instead of 3.
    function section(label: string, nextLabels: string[]): string {
      const stopPattern = nextLabels.length ? `(?:\\n(?:${nextLabels.join("|")}):|$)` : "$";
      const re = new RegExp(`${label}:\\s*\\n([\\s\\S]*?)${stopPattern}`, "i");
      const match = raw.match(re);
      return (match?.[1] ?? "").trim();
    }

    const result: BrandBioResult = {
      instagram: section("INSTAGRAM", ["FACEBOOK", "LINKEDIN", "REALTOR PROFILE", "WEBSITE ABOUT"]),
      facebook: section("FACEBOOK", ["LINKEDIN", "REALTOR PROFILE", "WEBSITE ABOUT"]),
      linkedin: section("LINKEDIN", ["REALTOR PROFILE", "WEBSITE ABOUT"]),
      realtorProfile: section("REALTOR PROFILE", ["WEBSITE ABOUT"]),
      websiteAbout: section("WEBSITE ABOUT", []),
    };
    if (!result.instagram && !result.facebook && !result.linkedin && !result.realtorProfile && !result.websiteAbout) {
      throw new Error("Could not parse the generated bios — try again.");
    }
    return result;
  });

// See buildSingleBioRewritePrompt above for why this exists alongside
// generateBrandBios: a targeted rewrite of one variant, from the agent's
// own feedback on the current draft, instead of regenerating all 5.
export const regenerateBrandBio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: { agentId: string; tone: BrandBioTone; variant: BrandBioVariant; currentText: string; feedback: string }) =>
      data,
  )
  .handler(async ({ data, context }): Promise<{ text: string }> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const apiKey = process.env["ANTHROPIC_API_KEY"];
    if (!apiKey) {
      throw new Error("Bio generation isn't configured yet — add ANTHROPIC_API_KEY in Lovable Cloud → Secrets.");
    }
    if (!data.feedback.trim()) {
      throw new Error("Add a note on what to change first.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("agents")
      .select("full_name, market_area, phone, voice_answers, voice_summary")
      .eq("id", data.agentId)
      .maybeSingle();
    if (error) throw new Error(supabaseErrorMessage(error, "Something went wrong saving this."));
    if (!row) throw new Error("Couldn't find this agent.");

    const voiceAnswers = (row.voice_answers as VoiceDnaAnswers | null) ?? null;
    const prompt = buildSingleBioRewritePrompt({
      name: row.full_name ?? "this agent",
      city: row.market_area ?? "",
      phone: row.phone ?? "",
      businessInfo: voiceAnswers?.businessInfo,
      socialHandles: voiceAnswers?.socialHandles,
      voiceSummary: row.voice_summary,
      contentBrandingStrategy: voiceAnswers?.contentBrandingStrategy,
      websiteScan: voiceAnswers?.websiteScan,
      tone: data.tone,
      variant: data.variant,
      currentText: data.currentText,
      feedback: data.feedback,
      profession: getAgentProfession(voiceAnswers),
    });

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: "claude-sonnet-5-5",
        thinking: CLAUDE_NO_PRETHINKING,
        max_tokens: 800,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    const json = (await res.json()) as AnthropicResponse;
    if (!res.ok) {
      throw new Error(json.error?.message ?? `Claude API error (${res.status})`);
    }
    const text = (json.content ?? [])
      .map((block) => block.text ?? "")
      .join("")
      .trim();
    if (!text) throw new Error("Empty response from Claude — try again.");
    return { text };
  });

// ============================================================================
// Bio feedback — real chat thread (2026-11-24). Same redesign as
// marketing.ts's post-feedback thread (sendPostFeedbackMessage there — see
// the comment block above it for the full backstory/scope), applied here to
// the per-bio "Add feedback / rewrite this one" box above, which used to be
// a single textarea -> regenerateBrandBio -> replace, with no visible
// back-and-forth. Reuses agent_chat_messages the same way, mode
// "bio_feedback", scoped per variant via metadata.bio_variant.
//
// One real difference from post feedback: a generated bio is NEVER
// persisted server-side (generateBrandBios/regenerateBrandBio only ever
// return text — confirmed no agents table write). So there's no DB row this
// can fetch "the current draft" from the way post feedback fetches
// generated_posts — the client (voice.tsx) has to pass its own current
// bioResult[variant] text on every turn, same as regenerateBrandBio already
// required. The client is responsible for merging a returned revisedText
// into its own state, same shape as before, just now wrapped in a visible
// thread instead of a single swap.
const BIO_FEEDBACK_MODE = "bio_feedback";

function bioFeedbackMatches(row: { metadata: unknown }, variant: BrandBioVariant): boolean {
  return (row.metadata as { bio_variant?: string } | null)?.bio_variant === variant;
}

export const listBioFeedbackThread = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { agentId: string; variant: BrandBioVariant }) => data)
  .handler(async ({ data, context }): Promise<ChatMessageRow[]> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .from("agent_chat_messages")
      .select("id, role, content, mode, metadata, created_at")
      .eq("agent_id", data.agentId)
      .eq("mode", BIO_FEEDBACK_MODE)
      .order("created_at", { ascending: true })
      .limit(500);
    if (error) throw new Error(supabaseErrorMessage(error, "Something went wrong saving this."));
    const scoped = ((rows ?? []) as unknown as ChatMessageRow[]).filter((r) => bioFeedbackMatches(r, data.variant));
    return messagesSinceLastClear(scoped);
  });

export const sendBioFeedbackMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: { agentId: string; variant: BrandBioVariant; tone: BrandBioTone; currentText: string; message: string }) =>
      data,
  )
  .handler(async ({ data, context }): Promise<{ ok: true; reply: ChatMessageRow; revisedText: string | null }> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const message = data.message.trim();
    if (!message) throw new Error("Type something first.");
    const apiKey = process.env["ANTHROPIC_API_KEY"];
    if (!apiKey) {
      throw new Error("Bio generation isn't configured yet — add ANTHROPIC_API_KEY in Lovable Cloud → Secrets.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("agents")
      .select("full_name, market_area, phone, voice_answers, voice_summary")
      .eq("id", data.agentId)
      .maybeSingle();
    const agentName = row?.full_name ?? "this agent";
    const voiceAnswers = (row?.voice_answers as VoiceDnaAnswers | null) ?? null;
    const profession = getAgentProfession(voiceAnswers);
    const isRE = isRealEstateProfession(profession);

    await supabaseAdmin.from("agent_chat_messages").insert({
      agent_id: data.agentId,
      role: "user",
      mode: BIO_FEEDBACK_MODE,
      content: message,
      metadata: { bio_variant: data.variant },
    });

    const { data: historyRows } = await supabaseAdmin
      .from("agent_chat_messages")
      .select("role, content, metadata")
      .eq("agent_id", data.agentId)
      .eq("mode", BIO_FEEDBACK_MODE)
      .order("created_at", { ascending: true })
      .limit(500);
    const scopedHistory = ((historyRows ?? []) as { role: string; content: string; metadata: unknown }[]).filter((r) =>
      bioFeedbackMatches(r, data.variant),
    );
    const recentHistory = messagesSinceLastClear(scopedHistory).slice(-20);
    while (recentHistory.length && recentHistory[0]?.role !== "user") recentHistory.shift();
    const claudeMessages = recentHistory.map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: m.content,
    }));

    const systemPrompt =
      `You are going back and forth with ${agentName} about ONE specific piece of their branding bio copy — the ${BRAND_BIO_VARIANT_LABELS[data.variant]} version — an ongoing conversation about this one piece of text, not a one-shot rewrite form. This is NOT a social media post or caption.\n\n` +
      `${buildBioContextBlock({
        name: agentName,
        city: row?.market_area ?? "",
        phone: row?.phone ?? "",
        businessInfo: voiceAnswers?.businessInfo,
        socialHandles: voiceAnswers?.socialHandles,
        voiceSummary: row?.voice_summary ?? null,
        contentBrandingStrategy: voiceAnswers?.contentBrandingStrategy,
        websiteScan: voiceAnswers?.websiteScan,
        profession,
      })}TONE REQUESTED: ${BRAND_BIO_TONE_DESCRIPTIONS[data.tone]}\n\n` +
      `SPEC FOR THIS VERSION: ${brandBioVariantSpec(data.variant, profession)}\n\n` +
      `CURRENT DRAFT:\n${data.currentText || "(nothing written yet)"}\n\n` +
      "HOW TO RESPOND:\n" +
      "1. Respond like a real collaborator who read exactly what they just said — acknowledge it specifically, don't drift into an unrelated full rewrite.\n" +
      "2. If they're asking for an actual change, make only the change(s) they're asking for, keeping the spec above (especially any length limit).\n" +
      `3. If they're just asking a question or chatting, respond to that without forcing a rewrite.\n` +
      `4. When you do revise it: NEVER use ${isRE ? "real-estate-agent" : "generic professional-services"} clichés ("passionate about,"${isRE ? ' "navigating the market,"' : ""} "your trusted advisor," etc), no hyphens used as dashes, first person throughout.\n` +
      EMOTIONAL_INTELLIGENCE_CHECK +
      "\n\nOutput format — ALWAYS both lines, in this order, nothing else before or after:\n" +
      "REPLY: [your short, conversational response]\n" +
      'REVISED BIO: [the full updated bio text, or exactly "no change" if this message does not call for one]';

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: "claude-sonnet-5-5",
        thinking: CLAUDE_NO_PRETHINKING,
        max_tokens: 1000,
        system: systemPrompt,
        messages: claudeMessages,
      }),
    });
    const json = (await res.json()) as AnthropicResponse;
    if (!res.ok) throw new Error(json.error?.message ?? `Claude API error (${res.status})`);
    const raw = (json.content ?? [])
      .map((b) => b.text ?? "")
      .join("")
      .trim();
    if (!raw) throw new Error("Empty response from Claude — try again.");

    const replyMatch = raw.match(/REPLY:\s*([\s\S]*?)(?=\nREVISED\s|$)/i);
    const revisedMatch = raw.match(/REVISED BIO:\s*([\s\S]*)/i);
    const replyText = replyMatch ? replyMatch[1]!.trim() : raw;
    const revisedRaw = revisedMatch ? revisedMatch[1]!.trim() : "";
    const revisedText = revisedRaw && !/^no change\.?$/i.test(revisedRaw) ? revisedRaw : null;

    const { data: assistantRow, error: assistantInsertErr } = await supabaseAdmin
      .from("agent_chat_messages")
      .insert({
        agent_id: data.agentId,
        role: "assistant",
        mode: BIO_FEEDBACK_MODE,
        content: replyText,
        metadata: { bio_variant: data.variant },
      })
      .select("id, role, content, mode, metadata, created_at")
      .single();
    if (assistantInsertErr)
      throw new Error(supabaseErrorMessage(assistantInsertErr, "Couldn't save the assistant's reply."));
    return { ok: true, reply: assistantRow as unknown as ChatMessageRow, revisedText };
  });

export const clearBioFeedbackThread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { agentId: string; variant: BrandBioVariant }) => data)
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("agent_chat_messages").insert({
      agent_id: data.agentId,
      role: "system",
      mode: BIO_FEEDBACK_MODE,
      content: "",
      metadata: { type: CHAT_THREAD_CLEAR_MARKER, bio_variant: data.variant },
    });
    if (error) throw new Error(supabaseErrorMessage(error, "Something went wrong saving this."));
    return { ok: true };
  });

// Branding Graphics v2 — real AI image generation (2026-11-13). The first
// version of this (see renderBrandGraphic, formerly in voice.tsx) drew
// shapes on a <canvas> by hand: a circle, a gradient, some text. Mike's
// reaction, after sending 3 examples of real polished agent banners: "worst
// cover photo ever I literally gave you examples... This is why you need
// to scan the website and come up with some cool shit... use all your
// resources... pretend you are [a graphic designer] and make marketing
// dude look awesome." He's right that hand-drawn shapes were never going
// to compete with an actually-designed banner — so this replaces that
// approach entirely with a real text-to-image model (OpenAI's gpt-image-1,
// the same model behind image generation in ChatGPT, which he explicitly
// pointed at) doing actual design work from a detailed art-directed prompt,
// given the agent's real headshot, logo, scanned website photo, and brand
// color as reference images. Needs an OPENAI_API_KEY secret in Lovable
// Cloud — same setup as the existing ANTHROPIC_API_KEY, just a different
// provider since Claude's own API is text-only and has no image model.
//
// One generation call returns one landscape "master" image; voice.tsx then
// crops that same image into the exact YouTube banner and Facebook cover
// pixel dimensions client-side (cheap, free, no second API call) — see
// cropMasterGraphic there. That's also why the prompt below explicitly asks
// the model to keep the headshot and all text inside the vertical-center
// band of the frame: a Facebook cover is a much shorter/wider strip than
// the model can generate directly, so the top and bottom have to be safe
// to crop away.
// ADDED 2026-12-13 — per Mike: "make any website automatically start with
// www. and remove any / after a domain." Agents paste whatever their actual
// URL bar shows ("https://pujayagnik.com/", "http://www.foo.com", bare
// "foo.com", etc.) into Business Info, and that raw value is exactly right
// to KEEP as-is there (it's a real URL used elsewhere, e.g. the website
// scanner). This only reformats how it's DISPLAYED on a generated graphic —
// strips the protocol, drops everything from the first "/" (or "?"/"#")
// onward so no trailing slash or path ever shows, then prefixes "www." if
// it isn't already there. Used by both the YouTube deterministic renderer
// (voice.tsx) and Facebook's AI prompt builders below, so a banner always
// shows the same clean "www.domain.com" regardless of what the agent typed.
export function formatWebsiteDisplay(raw: string): string {
  let v = raw.trim();
  if (!v) return v;
  v = v.replace(/^https?:\/\//i, "");
  v = v.split(/[/?#]/)[0] ?? v;
  if (!v) return v;
  if (!/^www\./i.test(v)) v = `www.${v}`;
  return v;
}

export type BrandGraphicTemplate = "bold-split" | "photo-backdrop" | "centered-minimal" | "cutout-spotlight";

// YouTube-only simplification (2026-12-12) — per Mike, after looking at more
// real renders: "there's not really too much difference between the bold
// editorial and photo backdrop... why don't we just make this really
// simple? Dark, you have headshot to the left, and then headshot in the
// middle. Those are the two formats we have, and there's a light and dark
// version of each." Confirmed via a direct scoping question that this
// replaces the YouTube banner templates ONLY — Facebook keeps its 4
// templates (BrandGraphicTemplate, immediately above) completely
// untouched. These two new, independent axes replace the old 4-way
// `template` choice for YouTube everywhere below: the deterministic
// compositor in voice.tsx, the background-art prompt builders, and the
// generateYouTubeBannerBackground server function.
export type YoutubeBannerLayout = "headshot-left" | "headshot-center";
export type YoutubeBannerMode = "light" | "dark";

// ADDED 2026-12-13 — the full snapshot saveGraphicsDraft (below, near
// createBrandAssetUploadUrl/finalizeBrandAssetUpload) writes into
// voice_answers.graphicsDraft, and getAgentVoiceProfile reads back out
// unchanged (it already returns the whole voice_answers object). The two
// image URLs are real Storage URLs (the "generatedGraphic" upload kind
// below), not blob: URLs, specifically so they still resolve after the
// browser tab that generated them is long gone.
export type GraphicsDraft = {
  template: BrandGraphicTemplate;
  youtubeLayout: YoutubeBannerLayout;
  youtubeMode: YoutubeBannerMode;
  tagline: string;
  backgroundImageUrl: string | null;
  headerPhotoUrl: string | null;
  // The two FINAL rendered images (Facebook's cropped cover, YouTube's full
  // composite) — uploaded to Storage via the "generatedGraphic" kind so
  // these are real permanent URLs, not the blob: URLs they start as.
  facebookImageUrl: string | null;
  youtubeImageUrl: string | null;
  // Added with the LinkedIn banner; absent on drafts saved before it existed.
  linkedinImageUrl?: string | null;
  // graphicMasterUrl/ytBackgroundUrl in voice.tsx are already permanent,
  // non-blob URLs (the AI generation call's own returned imageUrl) — saved
  // here too, for free, purely so "Apply this change" (handleRefineGraphics)
  // still has something to edit after a reload instead of silently no-oping
  // because those two pieces of state came back empty.
  facebookMasterUrl: string | null;
  youtubeBackgroundMasterUrl: string | null;
  savedAt: string;
};

// Profession (2026-12-02) — these 3 briefs used to say "real estate brand,"
// "real estate team," and "brokerage" by name, baked into pure style/flavor
// text (not anything literally rendered on the image). Generalized to plain
// "professional"/"business"/"professional practice" so an attorney's or
// lender's banner gets the exact same quality of art direction instead of
// being steered toward a real-estate look — see isRealEstateProfession in
// marketing.ts and build-status.md's fortieth round.
const BRAND_GRAPHIC_TEMPLATE_BRIEFS: Record<BrandGraphicTemplate, string> = {
  "bold-split":
    "STYLE: Bold modern editorial. Deep, rich dark background in the brand color (moody gradient, subtle diagonal light streak or soft geometric shapes for depth — never flat/empty). The headshot sits in a clean circular frame with a thin glowing ring in a light accent color, positioned left-of-center. Large, confident, bold condensed sans-serif typography for the name, in white, immediately to the right of the headshot. A thinner, lighter-weight tagline line beneath the name. This should feel like a premium professional brand's cover photo — polished, a little dramatic, unmistakably professional.",
  "photo-backdrop":
    "STYLE: Lifestyle photo backdrop. Use the provided website photo as a full-bleed background, subtly darkened/color-graded toward the brand color with a soft gradient overlay so text stays perfectly legible — never leave it bright/uncolored, and never leave text low-contrast. If the reference photo itself already has any text, words, a tagline, a watermark, or a logo baked into it (many real estate website hero photos do), paint over and remove it completely — the finished background must have zero readable text or lettering of any kind anywhere in it, only the photo's scenery. The headshot sits in a clean white-bordered circular badge, with the name and tagline in a semi-opaque rounded card/panel so they read clearly over the photo. This should feel like a real, published business's cover photo — warm, inviting, true to their actual business, not a stock-photo collage.",
  "centered-minimal":
    'STYLE: Clean minimal centered. Soft, airy, light background in a gentle tint of the brand color (think warm cream, soft sage, or pale sand depending on the brand color given — never stark white, never a hard gradient). Headshot centered in a clean circular frame with a soft drop shadow. Name centered beneath it in confident, elegant typography (a refined serif or a clean bold sans — designer\'s choice), tagline centered below that in a lighter weight. Tasteful, generous whitespace. This should feel like a boutique professional practice\'s polished About page hero image. IMPORTANT: "centered" and "airy" describe the ARRANGEMENT of the headshot/name/tagline relative to EACH OTHER, not the overall shape of the canvas — the canvas itself is a WIDE landscape banner, not a square or portrait card, and the headshot-plus-text group, taken together, must read as a short, wide horizontal cluster sitting in the middle of a much wider frame (see the composition constraint below for exact proportions) — never a tall stack that would look like a square Instagram post or a phone wallpaper if the sides were trimmed away.',
  // Added 2026-12-04 per Mike: "Yes — cutout spotlight style" (answering
  // "the picture of the person on the header... Does it need to be in
  // circle, with if you want body and background cut out?"). NOT a circle
  // this time — the person themselves (half or full body, from the header
  // photo, not the small circular headshot) becomes the main graphic
  // element, standing confidently with the background dropped away behind
  // them, like a real magazine cover or a premium speaker/agent poster.
  // Note for future-me: like every other template here, this is the AI
  // model REDRAWING the person in this style from the reference photo, the
  // same way it already redraws the headshot into a circular frame for the
  // other 3 templates — it is not a literal pixel-perfect background
  // removal/cutout of the actual photo. A true, perfectly crisp photographic
  // cutout would need a dedicated background-removal API wired in
  // separately (a new paid dependency, not yet added — see build-status.md
  // round 50), which would be a genuine upgrade on top of this, not a
  // prerequisite for it.
  "cutout-spotlight":
    "STYLE: Bold photographic cutout spotlight. The agent (half-body or full-body, standing, confident, true to the header photo provided) is the dominant visual element, positioned to one side of the frame — but fully inside the frame with a comfortable margin from that edge, never bled off or cropped by it — with NO visible background behind them (as if their photo were cleanly cut out and placed on a solid or gradient-color backdrop in the agent's brand color). Bold, large, confident typography for the name sits in the open space on the opposite side, with the tagline beneath it in a lighter weight, and the contact line and license line smaller still beneath that. A thin accent-color geometric shape (a bold color block, a diagonal stripe, or a soft glow) can sit behind the person to add depth, but the area directly around them must read as a clean, crisp cutout — no literal room, studio, or outdoor background visible around their silhouette. This should feel like a premium keynote speaker's event banner or a top-producing agent's billboard — confident, modern, a little dramatic.",
};

// Added 2026-12-12 per Mike, after several real renders came back with the
// headshot bleeding off the top of the canvas (Puja's Facebook cover) and
// her logo nearly unreadable against a dark background (Puja's cutout-
// spotlight Facebook cover): "We need rules that no photo or text should
// ever bleed off the space we're creating within... Need to set a rule
// that text must be visible." The per-template briefs above already asked
// for "comfortably inside the centered middle," but that was qualitative
// only — not strong or specific enough to reliably beat a model's own
// stylistic instincts. This is the same containment math cropMasterGraphic
// actually uses (see its comment in voice.tsx): the 1536x1024 master image
// gets center-cropped down to Facebook's 851x315 strip, which keeps only
// the middle ~55.6% of the master's height and silently discards
// everything above or below that — so "centered middle" needed a real
// number, not just a vibe.
//
// Tightened again same day, per Mike looking at more real renders: "we just
// need to keep all images on the inside and leave all text or image to be
// minimum of 1 centimeter away from the edge of the design... that way
// nothing bleeds off." The ~55.6%-of-height crop window above is the
// absolute outer limit before content is silently discarded by the crop —
// it has ZERO margin built into it on its own. A real "1cm clear of the
// edge" margin, measured on the FINISHED 851x315 cover photo at a normal
// 96dpi screen scale (1cm ≈ 37.8px there), has to be converted back up
// into the 1536x1024 master's own coordinates, since that's the canvas the
// model is actually drawing on: the master-to-final scale factor is
// 851/1536 ≈ 0.554, so a 37.8px margin on the finished cover is ≈68px on
// the master. Applying that 68px inset on every side of the crop window
// above gives the real numbers below — keep critical content within the
// middle ~91% of the master's WIDTH and the middle ~42% of its HEIGHT (not
// the ~55.6% raw-crop figure quoted above — that number is the edge of the
// cliff, not a safe margin from it). Shared between the first-generation
// and refinement prompts below so both get the same hard floor.
const BRAND_GRAPHIC_HARD_RULES = `HARD RULES — these override any stylistic idea above if they ever conflict, because a design that breaks either of these isn't usable no matter how good it looks otherwise:
1. CONTAINMENT: Keep the headshot, the logo, and every line of text entirely inside the canvas with a real, generous safety margin on every side — nothing may touch, cross, or bleed past any edge, even partially. Specifically, on this 1536×1024 canvas, keep all of that critical content within the middle ~91% of the width (roughly 68px clear of the left and right edges) and the middle ~42% of the height (roughly 296px clear of the top and bottom edges). That vertical band looks tight, but it has to be: this image is also center-cropped afterward down to Facebook's much shorter, wider 851×315 strip, and that crop alone already discards everything outside the middle ~55.6% of the height — the extra inset on top of that crop is what finally produces a true, comfortable margin (about a centimeter, at normal screen scale) on the FINISHED cover photo, not just on the uncropped master. If a composition idea above would push something toward an edge or outside that band, shrink it or pull it inward instead — containment always wins over the stylistic suggestion.
2. LEGIBILITY: Every line of text and the logo must have strong, clear contrast against whatever is directly behind it. If what's behind the logo or a line of text would otherwise be a similar tone (dark-on-dark, light-on-light), add a soft rounded card, subtle scrim, or thin outline behind it so it stays easily readable at a glance from across a room. Never let text or the logo visually blend into or disappear against the background.`;

function buildBrandGraphicPrompt(opts: {
  name: string;
  tagline: string;
  phone: string;
  website: string;
  email: string;
  licenseNumber: string;
  contactCta: string;
  brandColorHex: string | null;
  template: BrandGraphicTemplate;
  hasLogo: boolean;
  hasBackgroundPhoto: boolean;
  // Profession (2026-12-02) — see isRealEstateProfession in marketing.ts.
  // Undefined, or a literal realtor/real-estate-agent value, keeps every
  // word below exactly as it's always read for a real estate agent.
  profession?: string | undefined;
}): string {
  // CHANGED 2026-12-11 per Mike, working off a reference banner he sent
  // (a Dallas relocation agent's real channel art) and asked to adjust
  // every client's banner toward: "you need the call text, and then you
  // need the email... easy to see, easy to get... we should also put in
  // our website... based upon what's in their profile." Phone, website,
  // and email are now ALWAYS rendered as their own distinct, icon-labeled
  // lines pulled straight from this agent's saved profile — no longer
  // silently replaced by a Contact CTA sentence the way this worked since
  // 2026-11-16 ("that CTA... needs to be embedded through all of the
  // profile headers"). A CTA phrase, if the agent has one, is now an EXTRA
  // short line alongside the real contact info, never a swap-in for it —
  // Mike's new instruction is specifically that the real phone/email/
  // website must be "easy to see, easy to get," which a CTA replacing them
  // outright would work against.
  const phoneLine = opts.phone.trim();
  const emailLine = opts.email.trim();
  const websiteLine = formatWebsiteDisplay(opts.website);
  // DROPPED 2026-12-11 per Mike, looking at Puja Yagnik's actual rendered
  // banner: "You have two, you don't need the call me twice. You already
  // have the call text there, so there's no reason to have the phone
  // number listed twice... You could remove the pink call me at 973, make
  // that standard template." The Contact CTA field almost always restates
  // the same phone number already shown on its own Call/Text line above it
  // — that's the redundant "pink Call Me At" line Mike is pointing at. This
  // banner now simply never renders it; the CTA field itself is untouched
  // and still used elsewhere (bios, chat), this is scoped to the banner
  // prompt only.
  const isRE = isRealEstateProfession(opts.profession);
  const personLabel = isRE ? "real estate agent" : (opts.profession ?? "").trim() || "real estate agent";

  return `You are a senior graphic designer creating a professional Facebook cover photo for a ${personLabel}. Output a single polished, high-end, realistic marketing graphic — not a mockup, not a collage, not a template with placeholder-looking text. This needs to look like it came out of a real design agency.

${BRAND_GRAPHIC_TEMPLATE_BRIEFS[opts.template]}

${BRAND_GRAPHIC_HARD_RULES}

${opts.brandColorHex ? `BRAND COLOR: Build the entire palette around ${opts.brandColorHex} — this is this agent's real brand color, pulled from their own website. Use it with confidence, not as a token accent.` : `BRAND COLOR: No brand color was given — choose a sophisticated, trustworthy palette (deep navy, warm charcoal, or an editorial green/teal all work well for ${isRE ? "real estate" : "most professional brands"}) and commit to it fully.`}

IMAGES PROVIDED: The first image is this agent's real headshot — use their actual likeness, ${opts.template === "cutout-spotlight" ? "rendered as the bold cutout-style figure described above" : "cropped into the circular frame described above"}, do not alter their face or replace it with a generic person.${opts.hasLogo ? " The second image is their company/team logo — place it small, directly to the LEFT of the headshot, on the same row (never above it, never below it, never in a corner) — preserving its exact design, never redrawn or altered, and placed this way specifically so it costs no extra vertical space beyond what the headshot already needs." : ""}${
    opts.hasBackgroundPhoto
      ? ` The ${opts.hasLogo ? "third" : "second"} image is a real photo from this agent's own website. ${
          opts.template === "photo-backdrop"
            ? "Use it exactly as instructed in the style brief above (as the full background)."
            : "Do not place it literally in the design — use only its colors, lighting, and mood as inspiration for the background palette."
        }`
      : ""
  }

TEXT TO RENDER (exact spelling, bold and perfectly legible, real typography — not garbled or approximated):
Name: "${opts.name}"
Tagline: "${opts.tagline}"
${phoneLine ? `Call/Text line, its own short line with a small phone-handset icon before it, never merged with the email or website: "CALL/TEXT ${phoneLine}"` : ""}
${emailLine ? `Email line, its own short line with a small envelope icon before it: "${emailLine}"` : ""}
${websiteLine ? `Website line, its own short line with a small globe or browser icon before it: "${websiteLine}"` : ""}
${opts.licenseNumber.trim() ? `License line (small, subtle): "License #${opts.licenseNumber.trim()}"` : ""}

CRITICAL COMPOSITION CONSTRAINT — this is a Facebook cover photo ONLY (851×315, a wide, short, letterbox-shaped canvas — nothing here is ever shown as a YouTube banner or judged against YouTube's safe-area spec; that's an entirely separate, deterministically-composited graphic built elsewhere, not this one). Facebook itself crops this cover photo a little differently between desktop and mobile, so keep the headshot, logo, name, tagline, and every contact line comfortably inside the centered middle of the frame — on this 1536×1024 canvas, that means staying within the middle ~91% of the width and the middle ~42% of the height (see the HARD RULES above for exactly why) — a real, visible margin on all four sides, nothing crowding or touching the outer edges, rather than running anything edge-to-edge. Within that centered area, size things so the whole design reads clearly at this wide, short aspect ratio: the agent's name should be the largest text, tagline and contact lines clearly smaller and spaced in a tight, compact stack.

Landscape orientation. No watermarks, no stock-photo text, no placeholder text of any kind. Do not add an "As seen on" row of press/media logos — this agent doesn't have press features to show, so skip that element entirely even though a reference banner might have one. Do not render a "Subscribe" button, bell icon, or any other YouTube-specific callout anywhere in this design — this is a Facebook cover photo, never YouTube.

One last check before you finish: look at the headshot, the logo, and every line of text and confirm none of them touch, cross, or come within roughly 68px of the canvas's left/right edges, or within roughly 296px of its top/bottom edges — and confirm each one is still clearly readable against what's directly behind it. Fix anything that fails either check.`;
}

// Refine/re-prompt (2026-11-16) — per Mike: "you need the ability to
// reprompt it and also add files for the user... I might want to switch
// out the photo or something in the background... It's not giving me any
// options." Rather than a second from-scratch generation (which would
// redesign everything, not just the one thing the agent wants changed),
// this feeds the PREVIOUS master image back in as the first reference
// image alongside a prompt that instructs the model to change only what
// was asked and preserve the rest — see generateBrandGraphicAI below for
// how baseImageUrl/refinementNote route here instead of
// buildBrandGraphicPrompt.
function buildBrandGraphicRefinementPrompt(opts: {
  name: string;
  tagline: string;
  phone: string;
  website: string;
  email: string;
  licenseNumber: string;
  contactCta: string;
  brandColorHex: string | null;
  template: BrandGraphicTemplate;
  hasLogo: boolean;
  hasBackgroundPhoto: boolean;
  refinementNote: string;
  // Profession (2026-12-02) — see buildBrandGraphicPrompt above.
  profession?: string | undefined;
}): string {
  // See the matching comment in buildBrandGraphicPrompt above (2026-12-11) —
  // same change here: phone/email/website are always their own distinct
  // lines, and the CTA line is dropped entirely from banners (it was
  // duplicating the phone number already on the Call/Text line).
  const phoneLine = opts.phone.trim();
  const emailLine = opts.email.trim();
  const websiteLine = formatWebsiteDisplay(opts.website);

  const personLabel = isRealEstateProfession(opts.profession)
    ? "real estate agent"
    : (opts.profession ?? "").trim() || "real estate agent";

  return `You are a senior graphic designer. The FIRST image attached is a marketing banner you designed previously for this same ${personLabel} — do not start over or redesign it from scratch. Make ONLY the specific change requested below, and keep everything else about it (layout, style, colors, typography, headshot placement, logo placement, all text) exactly as it already is unless the requested change itself requires otherwise.

REQUESTED CHANGE: "${opts.refinementNote.trim()}"

${BRAND_GRAPHIC_TEMPLATE_BRIEFS[opts.template]}

${BRAND_GRAPHIC_HARD_RULES}

${opts.brandColorHex ? `BRAND COLOR: ${opts.brandColorHex} — keep using this unless the requested change says otherwise.` : ""}

IMAGES PROVIDED: The first image is the existing design to edit (described above) — treat it as the source of truth for everything the requested change doesn't mention. The second image is this agent's real headshot — use their actual likeness, do not alter their face or replace it with a generic person.${opts.hasLogo ? " The third image is their company/team logo — preserve its exact design, never redrawn or altered. Place it small, directly to the LEFT of the headshot, same row — not above, below, or in a corner — even if the existing design has it somewhere else, since that costs no extra vertical space beyond what the headshot already needs." : ""}${
    opts.hasBackgroundPhoto
      ? ` The ${opts.hasLogo ? "fourth" : "third"} image is a real photo from this agent's own website — use it only if the requested change calls for a new or different background, otherwise ignore it.`
      : ""
  }

TEXT TO RENDER (keep exactly as in the existing design unless the requested change says to alter it — exact spelling, bold and perfectly legible, real typography):
Name: "${opts.name}"
Tagline: "${opts.tagline}"
${phoneLine ? `Call/Text line, its own short line with a small phone-handset icon before it: "CALL/TEXT ${phoneLine}"` : ""}
${emailLine ? `Email line, its own short line with a small envelope icon before it: "${emailLine}"` : ""}
${websiteLine ? `Website line, its own short line with a small globe or browser icon before it: "${websiteLine}"` : ""}
${opts.licenseNumber.trim() ? `License line: "License #${opts.licenseNumber.trim()}"` : ""}
If the existing design above has a second, separate "Call Me At" or phone-number line beyond the Call/Text line listed here — a duplicate of the same phone number — remove it. One phone number, one line, is correct; two is not, even if that duplicate isn't the specific thing requested.

CRITICAL COMPOSITION CONSTRAINT (apply this even if the existing design above doesn't fully follow it): this is a Facebook cover photo ONLY (851×315, a wide, short, letterbox-shaped canvas — nothing here is ever shown as a YouTube banner or judged against YouTube's safe-area spec; that's an entirely separate, deterministically-composited graphic built elsewhere, not this one). Facebook crops this cover photo a little differently between desktop and mobile, so keep the headshot, logo, name, tagline, and every contact line comfortably inside the centered middle of the frame — on this 1536×1024 canvas, that means staying within the middle ~91% of the width and the middle ~42% of the height (see the HARD RULES above for exactly why) — a real, visible margin on all four sides — rather than running anything edge-to-edge, even if the existing design above crowds an edge. The name should be the largest text; tagline and contact lines clearly smaller and spaced in a tight, compact stack.

If the existing design above has a "Subscribe" button, bell icon, or any other YouTube-specific callout, remove it — this is a Facebook cover photo, never YouTube, even if removing it isn't the specific thing requested.

Landscape orientation. No watermarks, no stock-photo text, no placeholder text of any kind. Do not add an "As seen on" row of press/media logos unless this agent genuinely has press features on file — skip that element by default.

One last check before you finish: look at the headshot, the logo, and every line of text and confirm none of them touch, cross, or come within roughly 68px of the canvas's left/right edges, or within roughly 296px of its top/bottom edges — and confirm each one is still clearly readable against what's directly behind it — even if the existing design you're editing already had either problem. Fix anything that fails either check.`;
}

// Added 2026-12-04 per Mike (Puja Yagnik's account): "Generate graphics"
// failed with OpenAI's own raw error — "Invalid file 'image[1]': unsupported
// mimetype ('image/svg+xml')" — which named neither which image nor what to
// do about it. The real fix is the client-side SVG→PNG auto-conversion
// (convertSvgToPngIfNeeded in voice.tsx) applied the moment a file is
// uploaded, so no new SVG ever reaches here again — but an asset uploaded
// BEFORE that fix existed (like Puja's logo) is still sitting in Storage as
// a raw SVG today, and re-rasterizing it here isn't realistic (that needs a
// real image library, and this runs in a serverless Cloudflare Workers
// runtime with no native equivalent available). So this sniffs for that one
// specific, already-seen failure mode and turns it into a clear, actionable
// message naming exactly which image and what to do, instead of forwarding
// a doomed request to OpenAI and relaying back their generic error text.
async function fetchAsBlob(url: string, label: string): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Couldn't load your ${label} (${res.status}).`);
  const blob = await res.blob();
  if (blob.type === "image/svg+xml" || url.toLowerCase().endsWith(".svg")) {
    throw new Error(
      `Your ${label} is saved as an SVG file, which the banner generator can't use directly — re-upload it above (even the same file works now) and it'll convert automatically.`,
    );
  }
  return blob;
}

export const generateBrandGraphicAI = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      agentId: string;
      template: BrandGraphicTemplate;
      tagline: string;
      backgroundImageUrl: string | null;
      // Added 2026-12-04 per Mike: "the picture of the person on the
      // header. right now we can only change background photo" — lets a
      // banner use a different photo of the agent than their one main
      // profile headshot (e.g. a full-body shot for the cutout-spotlight
      // template), without touching that main headshot slot at all. null
      // or omitted = use the agent's main headshot, same as always.
      headshotOverrideUrl?: string | null;
      // Both present together = refine an existing design rather than
      // generate a fresh one — see buildBrandGraphicRefinementPrompt above.
      refinementNote?: string;
      baseImageUrl?: string | null;
    }) => data,
  )
  .handler(async ({ data, context }): Promise<{ imageUrl: string }> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const apiKey = process.env["OPENAI_API_KEY"];
    if (!apiKey) {
      throw new Error(
        "Branding Graphics needs an OPENAI_API_KEY secret — add it in Lovable Cloud → Secrets, then try again.",
      );
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("agents")
      .select("full_name, phone, headshot_url, logo_url, voice_answers")
      .eq("id", data.agentId)
      .maybeSingle();
    if (error) throw new Error(supabaseErrorMessage(error, "Something went wrong saving this."));
    if (!row) throw new Error("Couldn't find this agent.");
    if (!row.headshot_url) throw new Error("Upload a headshot above first — these are built from it.");
    // See headshotOverrideUrl on the validator above — falls back to the
    // agent's one main headshot, exactly as this always worked before.
    const effectiveHeadshotUrl = data.headshotOverrideUrl?.trim() || row.headshot_url;

    const voiceAnswers = (row.voice_answers as VoiceDnaAnswers | null) ?? null;
    const bi = voiceAnswers?.businessInfo;
    const isRefinement = Boolean(data.refinementNote?.trim() && data.baseImageUrl);
    // Profession (2026-12-02) — same field the Profession toggle set on My
    // Brand already drives everywhere else; unset/realtor leaves this whole
    // feature exactly as it's always worked. Also fixes the tagline default
    // below, which used to say "Real Estate Agent" no matter who you were.
    const profession = getAgentProfession(voiceAnswers);
    const defaultTagline = isRealEstateProfession(profession)
      ? "Real Estate Agent"
      : (profession ?? "Real Estate Agent");

    const prompt = isRefinement
      ? buildBrandGraphicRefinementPrompt({
          name: row.full_name ?? "Your Name",
          tagline: data.tagline.trim() || defaultTagline,
          phone: row.phone ?? "",
          website: bi?.website ?? "",
          email: bi?.email ?? "",
          licenseNumber: bi?.licenseNumber ?? "",
          contactCta: bi?.contactCta ?? "",
          brandColorHex: voiceAnswers?.websiteScan?.brandColor ?? null,
          template: data.template,
          hasLogo: Boolean(row.logo_url),
          hasBackgroundPhoto: Boolean(data.backgroundImageUrl),
          refinementNote: data.refinementNote ?? "",
          profession,
        })
      : buildBrandGraphicPrompt({
          name: row.full_name ?? "Your Name",
          tagline: data.tagline.trim() || defaultTagline,
          phone: row.phone ?? "",
          website: bi?.website ?? "",
          email: bi?.email ?? "",
          licenseNumber: bi?.licenseNumber ?? "",
          contactCta: bi?.contactCta ?? "",
          brandColorHex: voiceAnswers?.websiteScan?.brandColor ?? null,
          template: data.template,
          hasLogo: Boolean(row.logo_url),
          hasBackgroundPhoto: Boolean(data.backgroundImageUrl),
          profession,
        });

    // Model pinned here, not hardcoded as a bare literal: OpenAI shut down
    // the original gpt-image-1 entirely on 2026-10-23 (confirmed on their
    // own API reference — calling it now returns "The model 'gpt-image-1'
    // does not exist", which is exactly the error Mike hit testing this).
    // Their image lineup has churned fast (1 → 1.5 → 2 → 2.5 → 2.6 inside
    // about a year, with full shutdowns of older ones along the way), so an
    // optional OPENAI_IMAGE_MODEL secret lets this be repointed at whatever
    // OpenAI calls their current model later WITHOUT a code change/re-paste
    // — just a secret update in Lovable Cloud. Default is
    // "gpt-image-2.5-sunburst", OpenAI's own stated default for this exact
    // endpoint and the one they currently describe as "most capable" for
    // editing — the right fit here since the prompt below is explicitly
    // about precision editing (keep the agent's real face, keep the logo
    // exactly as given), not freeform generation.
    const imageModel = process.env["OPENAI_IMAGE_MODEL"] || "gpt-image-2.5-sunburst";

    const formData = new FormData();
    formData.append("model", imageModel);
    formData.append("prompt", prompt);
    formData.append("size", "1536x1024");
    // "high" over the cheaper/faster options — this is specifically about
    // rendering a name, tagline, and contact info accurately and legibly,
    // and lower quality settings on this model noticeably hurt text
    // fidelity. Worth the extra cost/latency for something an agent will
    // actually publish.
    formData.append("quality", "high");
    // Refinement mode puts the previous master image FIRST — matching the
    // "the first image is the existing design to edit" ordinal language in
    // buildBrandGraphicRefinementPrompt above.
    if (isRefinement && data.baseImageUrl) {
      formData.append("image[]", await fetchAsBlob(data.baseImageUrl, "previous design"), "previous-design.png");
    }
    formData.append("image[]", await fetchAsBlob(effectiveHeadshotUrl, "header photo"), "headshot.png");
    if (row.logo_url) formData.append("image[]", await fetchAsBlob(row.logo_url, "logo"), "logo.png");
    if (data.backgroundImageUrl)
      formData.append("image[]", await fetchAsBlob(data.backgroundImageUrl, "background photo"), "background.png");

    const res = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: formData,
    });
    const json = (await res.json()) as { data?: { b64_json?: string }[]; error?: { message?: string } };
    if (!res.ok) {
      throw new Error(json.error?.message ?? `Image generation failed (${res.status}).`);
    }
    const b64 = json.data?.[0]?.b64_json;
    if (!b64) throw new Error("Image generation returned nothing usable — try again.");

    const buf = Buffer.from(b64, "base64");

    // Added 2026-12-04 per Mike (Puja Yagnik's account): "the clean minimal
    // came in a totally different format. All banners need to come out
    // with the same dimensions." The "1536x1024" size parameter requested
    // above is a request, not a guarantee — OpenAI's image models can and
    // sometimes do return a different actual aspect ratio than asked for,
    // most often when a prompt leans hard toward a centered/symmetric
    // composition (as "Clean minimal" does) and the model drifts toward a
    // squarer result that doesn't crop cleanly into a very wide banner.
    // cropMasterGraphic (voice.tsx) always force-crops to the exact right
    // OUTPUT pixel dimensions regardless, so a final downloaded file is
    // never literally the wrong size — but a master image that came back
    // far from landscape gets cropped badly (heads/text cut off), which is
    // what actually looked "totally different." PNG's own IHDR chunk
    // stores width/height in its first 24 bytes, no image library needed —
    // reading it here catches a badly-shaped result BEFORE it's saved and
    // shown as a design, with a clear, honest message instead of a broken
    // preview, rather than catching it only after Mike notices.
    if (buf.length > 24 && buf.toString("ascii", 12, 16) === "IHDR") {
      const pngWidth = buf.readUInt32BE(16);
      const pngHeight = buf.readUInt32BE(20);
      if (pngWidth > 0 && pngHeight > 0 && pngWidth / pngHeight < 1.3) {
        throw new Error(
          "This design came back in the wrong shape (too square/tall for a landscape banner) — this can happen occasionally with this template. Try Generate graphics again.",
        );
      }
    }

    const path = `${data.agentId}/brand/ai-graphics/${crypto.randomUUID()}.png`;
    const { error: uploadErr } = await supabaseAdmin.storage
      .from("media")
      .upload(path, buf, { contentType: "image/png", upsert: true });
    if (uploadErr) throw new Error(supabaseErrorMessage(uploadErr, "Couldn't upload this file."));
    const { data: pub } = supabaseAdmin.storage.from("media").getPublicUrl(path);
    return { imageUrl: pub.publicUrl };
  });

// YouTube banner v2 — deterministic compositing, scoped to YouTube ONLY
// (2026-12-11). Four straight rounds of tightening the SAME prompt language
// above never once produced a banner that actually measured up against
// YouTube Studio's own "viewable on all devices" box, because asking an AI
// image model in English to hit an exact pixel proportion gets you its best
// guess, not a measurement. Mike, after the 4th regenerated banner still
// crossed the box: "You have the dimensions, so you use your own dimension
// builder." So this stops asking the model to place the headshot, the name,
// the contact lines, the logo, or the Subscribe callout for YouTube at all —
// the model below only ever paints BACKGROUND art (mood, color, and — for
// cutout-spotlight only — the stylized photo of the agent, since that
// template's whole identity IS that cutout figure). Everything else — the
// real headshot photo cropped into a circle, the real logo pixels, every
// line of text, and the Subscribe badge — gets drawn afterward by
// renderYouTubeBannerDeterministic (voice.tsx) at hard pixel coordinates
// computed from YouTube's own safe-area spec. That can't drift out of the
// box the way an AI model's guess can, because it's arithmetic, not a
// request.
//
// Scope, per Mike's explicit correction the same round: "those edits were
// only to the YouTube banner... Facebook is Facebook... Reset everything
// back to the original Facebook covers." buildBrandGraphicPrompt,
// buildBrandGraphicRefinementPrompt, generateBrandGraphicAI above, and
// cropMasterGraphic's "facebook" path in voice.tsx are completely untouched
// by this addition — Facebook keeps generating one full AI-designed master
// image with the headshot/logo/text baked in, exactly as it always has. The
// two formats no longer share one master image at all going forward: this
// is a second, independent generation call specifically for YouTube's
// background, which costs one extra image-generation call per "Generate
// graphics"/"Apply this change" click — a real, worthwhile tradeoff given
// four rounds of the shared-prompt approach never once landing inside the
// box on a real client's banner.
// REBUILT 2026-12-12 — see the YoutubeBannerLayout/YoutubeBannerMode comment
// above BrandGraphicTemplate for the full context on why this collapsed
// from 4 templates to 2 axes. One real consequence for this file
// specifically: NEITHER new YouTube layout ever asks the model to draw the
// agent's person anymore — "headshot-center" (the old cutout-spotlight)
// used to have the AI redraw a cutout figure of the agent into the
// background, which is exactly the thing that kept bleeding off-canvas no
// matter how the prompt was worded (see renderYouTubeBannerDeterministic's
// changelog in voice.tsx). Mike's own fix for that was to stop asking the
// AI to draw the person at all: "cut out should just take the person's
// headshot and make all parts of them appear within that box" — so now
// BOTH layouts get a pure background (mood/color art, or the agent's real
// uploaded photo used literally) with zero depicted person, and the real
// headshot/header photo gets composited afterward by
// renderYouTubeBannerDeterministic at hard pixel coordinates — the same
// "arithmetic, not a request" approach already proven out for text/logo
// placement. That also means the background brief no longer needs to vary
// by LAYOUT at all (layout only matters once the deterministic compositor
// decides where to place things) — only by MODE (light vs dark), so this
// is 2 briefs now, not 4.
const YOUTUBE_BACKGROUND_MODE_BRIEFS: Record<YoutubeBannerMode, string> = {
  dark: "STYLE: Bold modern editorial, dark mode. Deep, rich dark background in the brand color — a moody gradient, a subtle diagonal light streak, soft geometric shapes for depth. Never flat or empty.",
  light:
    "STYLE: Clean minimal, light mode. Soft, airy, light background in a gentle tint of the brand color (warm cream, soft sage, or pale sand depending on the brand color given — never stark white, never a hard gradient). Tasteful, generous whitespace.",
};

function buildYouTubeBannerBackgroundPrompt(opts: {
  brandColorHex: string | null;
  mode: YoutubeBannerMode;
  hasBackgroundPhoto: boolean;
  profession?: string | undefined;
}): string {
  const isRE = isRealEstateProfession(opts.profession);
  const personLabel = isRE ? "real estate agent" : (opts.profession ?? "").trim() || "real estate agent";
  return `You are a senior graphic designer creating ONLY the background art for a YouTube channel banner for a ${personLabel} — a separate, precise process will add their real photo, logo, and every line of text afterward, so your entire job here is the backdrop, nothing else.

${
  opts.hasBackgroundPhoto
    ? `STYLE: Use the provided real photo from this agent's own website as a full-bleed background. ${opts.mode === "dark" ? "Subtly darken/color-grade it toward the brand color with a soft gradient overlay — never leave it bright/uncolored." : "Lighten and soften it with a gentle pale/translucent color-graded overlay toward the brand color — airy and bright, never left dark or high-contrast."} If the reference photo itself already has any text, words, a tagline, a watermark, or a logo baked into it (many real estate website hero photos do), paint over and remove it completely — this is background art only and must end up with zero readable text or lettering anywhere.`
    : YOUTUBE_BACKGROUND_MODE_BRIEFS[opts.mode]
}

Do NOT depict any person, any circular frame, any badge, any text, or any logo anywhere in the image — this is pure background art, nothing else. Keep the vertical-center third of the frame relatively calm and uncluttered (soft gradient, gentle shapes, or the photo's own simplest/softest detail — nothing with hard edges or fine detail right through that band) since a real photo and real text get placed there afterward by a separate, precise process — a busy or detailed background right through the middle will fight with that content once it's added.

${opts.brandColorHex ? `BRAND COLOR: Build the entire palette around ${opts.brandColorHex} — this is this agent's real brand color, pulled from their own website. Use it with confidence, not as a token accent.` : `BRAND COLOR: No brand color was given — choose a sophisticated, trustworthy palette (deep navy, warm charcoal, or an editorial green/teal all work well for ${isRE ? "real estate" : "most professional brands"}) and commit to it fully.`}

${opts.hasBackgroundPhoto ? "IMAGE PROVIDED: a real photo from this agent's own website — use it exactly as instructed above, as the full background." : ""}

Landscape orientation, wide banner proportions (roughly 16:9 or wider). No text of any kind, anywhere — no name, no placeholder text, no watermark, no stock-photo text. No logos. No circular frames or badges. No person, no headshot, no silhouette, no figure of any kind. This is backdrop art only.`;
}

function buildYouTubeBannerBackgroundRefinementPrompt(opts: {
  brandColorHex: string | null;
  mode: YoutubeBannerMode;
  hasBackgroundPhoto: boolean;
  refinementNote: string;
  profession?: string | undefined;
}): string {
  const isRE = isRealEstateProfession(opts.profession);
  const personLabel = isRE ? "real estate agent" : (opts.profession ?? "").trim() || "real estate agent";
  return `You are a senior graphic designer. The first image attached is YouTube banner BACKGROUND art you designed previously for this same ${personLabel} — do not start over, keep everything about it except what the requested change below asks for. This is background art only — there is no text, logo, badge, or person in it to edit, because a separate, precise process draws all of that afterward; ignore any instruction that sounds like it's about moving/resizing text, a logo, a badge, or a person, since none of that exists in this image at all.

REQUESTED CHANGE: "${opts.refinementNote.trim()}"

${
  opts.hasBackgroundPhoto
    ? `STYLE: Use the provided real photo from this agent's own website as a full-bleed background. ${opts.mode === "dark" ? "Subtly darken/color-grade it toward the brand color with a soft gradient overlay." : "Lighten and soften it with a gentle pale/translucent color-graded overlay toward the brand color."}`
    : YOUTUBE_BACKGROUND_MODE_BRIEFS[opts.mode]
}

${opts.brandColorHex ? `BRAND COLOR: ${opts.brandColorHex} — keep using this unless the requested change says otherwise.` : ""}

${opts.hasBackgroundPhoto ? "IMAGE PROVIDED: a real photo from this agent's own website — use it only if the requested change calls for a new or different background, otherwise ignore it." : ""}

No text of any kind, anywhere. No logos. No circular frames or badges. No person, no headshot, no silhouette, no figure of any kind. This is backdrop art only.`;
}

export const generateYouTubeBannerBackground = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      agentId: string;
      mode: YoutubeBannerMode;
      backgroundImageUrl: string | null;
      refinementNote?: string;
      baseImageUrl?: string | null;
    }) => data,
  )
  .handler(async ({ data, context }): Promise<{ imageUrl: string }> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const apiKey = process.env["OPENAI_API_KEY"];
    if (!apiKey) {
      throw new Error(
        "Branding Graphics needs an OPENAI_API_KEY secret — add it in Lovable Cloud → Secrets, then try again.",
      );
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // NOTE (2026-12-12 YouTube-only simplification): no longer selects
    // headshot_url here — the old "headshot-center" (cutout-spotlight)
    // needed the agent's real likeness as a reference image so the AI
    // could redraw a cutout figure of them. That's gone: neither layout
    // ever asks the AI to draw a person anymore (see the comment above
    // YOUTUBE_BACKGROUND_MODE_BRIEFS), so this background-only generator
    // has no use for the headshot at all. The real headshot/header photo
    // is still used — just client-side, by renderYouTubeBannerDeterministic
    // in voice.tsx, which composites it deterministically after this call
    // returns.
    const { data: row, error } = await supabaseAdmin
      .from("agents")
      .select("voice_answers")
      .eq("id", data.agentId)
      .maybeSingle();
    if (error) throw new Error(supabaseErrorMessage(error, "Something went wrong saving this."));
    if (!row) throw new Error("Couldn't find this agent.");

    const voiceAnswers = (row.voice_answers as VoiceDnaAnswers | null) ?? null;
    const profession = getAgentProfession(voiceAnswers);

    const isRefinement = Boolean(data.refinementNote?.trim() && data.baseImageUrl);
    const needsBackgroundRef = Boolean(data.backgroundImageUrl);

    const prompt = isRefinement
      ? buildYouTubeBannerBackgroundRefinementPrompt({
          brandColorHex: voiceAnswers?.websiteScan?.brandColor ?? null,
          mode: data.mode,
          hasBackgroundPhoto: needsBackgroundRef,
          refinementNote: data.refinementNote ?? "",
          profession,
        })
      : buildYouTubeBannerBackgroundPrompt({
          brandColorHex: voiceAnswers?.websiteScan?.brandColor ?? null,
          mode: data.mode,
          hasBackgroundPhoto: needsBackgroundRef,
          profession,
        });

    const imageModel = process.env["OPENAI_IMAGE_MODEL"] || "gpt-image-2.5-sunburst";
    // Reference images are only ever needed for refinement (editing a
    // previous background) or a real website/uploaded photo used as the
    // literal backdrop. With no layout ever needing the agent's likeness as
    // an AI reference anymore, a from-scratch generation with no background
    // photo needs no reference image at all — pure text-to-image via the
    // generations endpoint.
    const needsAnyImage = isRefinement || needsBackgroundRef;

    // SPEED FIX (2026-12-13) — per Mike: "any way to speed up image
    // generation?" Facebook's generateBrandGraphicAI call (elsewhere in this
    // file) stays on "high" because the model draws the agent's actual name,
    // tagline, phone, etc. directly onto that image, and lower quality
    // settings measurably hurt text fidelity there. This YouTube background
    // call is different: ever since the deterministic-compositor rebuild,
    // the AI step here ONLY ever paints abstract background art (see
    // YOUTUBE_BACKGROUND_MODE_BRIEFS below) — no text, no logo, no person is
    // ever drawn by the model itself, all of that is composited afterward in
    // voice.tsx. So the text-fidelity reason for "high" doesn't apply here,
    // and "medium" renders meaningfully faster for a background that's
    // getting covered by a legibility tint overlay anyway.
    const imageQuality = "medium";

    let res: Response;
    if (needsAnyImage) {
      const formData = new FormData();
      formData.append("model", imageModel);
      formData.append("prompt", prompt);
      formData.append("size", "1536x1024");
      formData.append("quality", imageQuality);
      if (isRefinement && data.baseImageUrl) {
        formData.append(
          "image[]",
          await fetchAsBlob(data.baseImageUrl, "previous YouTube background"),
          "previous-bg.png",
        );
      }
      if (needsBackgroundRef && data.backgroundImageUrl) {
        formData.append("image[]", await fetchAsBlob(data.backgroundImageUrl, "background photo"), "background.png");
      }
      res = await fetch("https://api.openai.com/v1/images/edits", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
        body: formData,
      });
    } else {
      res = await fetch("https://api.openai.com/v1/images/generations", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: imageModel, prompt, size: "1536x1024", quality: imageQuality }),
      });
    }
    const json = (await res.json()) as { data?: { b64_json?: string }[]; error?: { message?: string } };
    if (!res.ok) {
      throw new Error(json.error?.message ?? `YouTube background generation failed (${res.status}).`);
    }
    const b64 = json.data?.[0]?.b64_json;
    if (!b64) throw new Error("Background generation returned nothing usable — try again.");
    const buf = Buffer.from(b64, "base64");

    const path = `${data.agentId}/brand/ai-graphics/yt-bg-${crypto.randomUUID()}.png`;
    const { error: uploadErr } = await supabaseAdmin.storage
      .from("media")
      .upload(path, buf, { contentType: "image/png", upsert: true });
    if (uploadErr) throw new Error(supabaseErrorMessage(uploadErr, "Couldn't upload this file."));
    const { data: pub } = supabaseAdmin.storage.from("media").getPublicUrl(path);
    return { imageUrl: pub.publicUrl };
  });

// Brand assets — headshot + logo (2026-09-28). Mike: "they should also be
// able to upload their headshots and logos to this section... their
// headshot and logos would give us like their brand colors and everything
// else we need for anything marketing going forward." Built now: upload +
// storage + display.
//
// The bio builder and the YouTube/Facebook graphics generator Mike flagged
// as "eventually" additions here are now built too — see generateBrandBios
// above (bios) and renderBrandGraphic in voice.tsx (the client-side canvas
// compositor behind the banner/cover generator, built the same way
// marketing.tsx's photo text-overlay tool composites text onto a photo —
// no new server function needed for that half at all).
//
// Same two-step signed-upload-URL pattern Monthly Marketing's Media tab
// already uses (createMediaUploadUrl/finalizeMediaUpload in marketing.ts) —
// the browser uploads bytes straight to Storage, this never proxies the
// file itself. The only difference: a headshot/logo is a single replaceable
// slot per agent (stored directly on the agents row), not a gallery item
// (agent_photos), so "finalize" here updates agents.headshot_url/logo_url
// instead of inserting a new agent_photos row — uploading a new one simply
// overwrites the old URL, matching "replace my headshot" being the only
// thing that makes sense for a single profile photo/logo slot.
export const createBrandAssetUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      agentId: string;
      fileName: string;
      // "generatedGraphic" added 2026-12-13 for saveGraphicsDraft (see
      // GraphicsDraft above) — uploads the FINAL rendered YouTube banner/
      // Facebook cover PNG (a canvas.toBlob() result client-side) so a saved
      // draft points at a real Storage URL, not a blob: URL that dies with
      // the tab. "headshotCutout" added same day, same reasoning, for the
      // background-removed PNG getHeadshotCutout (voice.tsx) produces — see
      // the comment there for why headshot-center needs this at all.
      kind: "headshot" | "logo" | "customBackground" | "headerPhoto" | "generatedGraphic" | "headshotCutout";
    }) => data,
  )
  .handler(async ({ data, context }): Promise<{ path: string; token: string }> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const safeName = data.fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120);
    const path = `${data.agentId}/brand/${data.kind}-${crypto.randomUUID()}-${safeName}`;
    const { data: signed, error } = await supabaseAdmin.storage.from("media").createSignedUploadUrl(path);
    if (error) throw new Error(supabaseErrorMessage(error, "Something went wrong saving this."));
    return { path, token: signed.token };
  });

export const finalizeBrandAssetUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      agentId: string;
      storagePath: string;
      kind: "headshot" | "logo" | "customBackground" | "headerPhoto" | "generatedGraphic" | "headshotCutout";
    }) => data,
  )
  .handler(async ({ data, context }): Promise<{ ok: true; url: string }> => {
    const email = (context.claims as { email?: string } | undefined)?.email;
    await requireAgentAccess(context.userId, email, data.agentId);
    if (!data.storagePath.startsWith(`${data.agentId}/brand/`)) {
      throw new Error("Upload path does not belong to this agent.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: pub } = supabaseAdmin.storage.from("media").getPublicUrl(data.storagePath);
    // A custom background (2026-11-16, for Branding Graphics' "upload your
    // own" option) and a header photo (2026-12-04, added per Mike: "the
    // picture of the person on the header. right now we can only change
    // background photo" — a second, specifically-for-this-banner photo of
    // the agent, separate from their one main profile headshot) both aren't
    // a single profile slot like headshot/logo — there's no agents-table
    // column for either and no "replace the one on file" meaning, they're
    // just more images the agent can pick from for a graphic, so this skips
    // the agents-table update entirely and just hands back the public URL
    // for the client to use directly.
    if (
      data.kind === "customBackground" ||
      data.kind === "headerPhoto" ||
      data.kind === "generatedGraphic" ||
      data.kind === "headshotCutout"
    ) {
      return { ok: true, url: pub.publicUrl };
    }
    // Explicit branches rather than a computed { [column]: ... } key — the
    // computed form widens to a generic string index signature and doesn't
    // type-check against the generated Update type.
    const updatePayload =
      data.kind === "headshot"
        ? { headshot_url: pub.publicUrl, updated_at: new Date().toISOString() }
        : { logo_url: pub.publicUrl, updated_at: new Date().toISOString() };
    const { error } = await supabaseAdmin.from("agents").update(updatePayload).eq("id", data.agentId);
    if (error) throw new Error(supabaseErrorMessage(error, "Something went wrong saving this."));
    return { ok: true, url: pub.publicUrl };
  });
