import { isBlankFrame, UNREADABLE_VIDEO_MESSAGE } from "@/lib/video-frames";
import { DEFAULT_PHOTO_DURATION_SEC, MIN_PHOTO_DURATION_SEC, MAX_PHOTO_DURATION_SEC, photoDurationSeconds } from "@/lib/reel-photo-timing";
import { isReelPost } from "@/lib/reel-kind";
import { EmailPhotoCredit } from "@/components/EmailPhotoCredit";
import { SendToSweetAssistButton } from "@/components/SendToSweetAssistButton";
import { SocialPostPerformancePanel } from "@/components/SocialPostPerformance";
import { socialPerformanceNeedsRefresh } from "@/lib/social-post-performance";
import { driveFolderUrl, normalizeDriveFolderInput } from "@/lib/drive-folder-link";
import { LocalPhotoSearch } from "@/components/LocalPhotoSearch";
import { EmailInlinePhoto } from "@/components/EmailInlinePhoto";
import { photosByLine } from "@/lib/email-photo-plan";
import type { LocalPhoto } from "@/lib/local-letter-photos";
import { CAROUSEL_ASPECT, coverCrop } from "@/lib/carousel-frame";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell, useOnboardingProgressContext } from "@/components/AppShell";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import {
  getMarketingAccess,
  listMarketingAgents,
  deleteAgent,
  listMarketingPosts,
  listMarketingMonths,
  updateMarketingPost,
  setPostMedia,
  setPostDrivePhoto,
  searchEmailPhotos,
  addEmailPhotoFromLibrary,
  addEmailPhotoFromDrive,
  addEmailPhotoFromSearch,
  updateEmailPhotoInstructions,
  removeEmailPhoto,
  addReelPhotoFromLibrary,
  addReelPhotoFromDrive,
  updateReelPhotoInstructions,
  removeReelPhoto,
  listPostFeedbackThread,
  sendPostFeedbackMessage,
  clearPostFeedbackThread,
  listMarketingMedia,
  listCreatorMedia,
  createMediaUploadUrl,
  finalizeMediaUpload,
  replaceMediaFile,
  setMediaNotes,
  markMediaUsed,
  restoreMediaToAvailable,
  deleteMarketingMedia,
  getMediaUploadLink,
  regenerateMediaUploadLink,
  listAgentDriveMedia,
  getDriveThumbnails,
  markDriveFileUsed,
  restoreDriveFileToActive,
  setAgentDriveFolder,
  listCalendarMonths,
  listAllCalendarMonthsForAdmin,
  addCalendarMonth,
  removeCalendarMonth,
  setCalendarMonthArchived,
  listCalendarItems,
  addCalendarItem,
  updateCalendarItem,
  removeCalendarItem,
  auditCalendarParsingFailures,
  readContentCalendar,
  generateMonthlyBatch,
  deleteMonthContent,
  deleteGeneratedPost,
  archiveMonthContent,
  listArchivedBatchesForMonth,
  restoreArchivedBatch,
  scanAgentDrivePhotos,
  scanAgentLibraryPhotos,
  scanMediaLibraryForMonth,
  addPhotoPostsToBatch,
  regeneratePhotoScanCaption,
  approveAllPending,
  sendContentToAgent,
  listAgentChatMessages,
  sendAgentChatMessage,
  generateTemplateEmail,
  getEmailTemplateAccess,
  clearAgentChatThread,
  saveChatMessageAsPost,
  logPhotoScanToChat,
  listAgentScannableVideos,
  getMonthlyMediaSupply,
  captionVideoFrames,
  captionReelSequence,
  applyRegeneratedVideoCaption,
  getReviewLink,
  regenerateReviewLink,
  submitReelRender,
  generateMusicPreview,
  getEditorLook,
  saveEditorLook,
  checkVideoTextRenderStatus,
  checkReelRenderJob,
  listReelRenderJobs,
  ackReelRenderJobs,
  scheduleAgentPostToSocial,
  cancelAgentPostSchedule,
  refreshAgentPostScheduleStatus,
  getCarouselQuota,
  generateCarouselSlides,
  regenerateCarouselConcept,
  replaceCarouselConcept,
  saveCarouselPost,
  updateCarouselSlide,
  pickMonthlyCarouselCandidates,
  type UploadPostPlatform,
  type MarketingAccess,
  type MediaRow,
  type DriveFile,
  type CalendarMonth,
  type CalendarItem,
  type CalendarDoc,
  type PostMetadata,
  type EmailPhoto,
  type ReelPhoto,
  type CarouselSlide,
  type ArchivedBatchSummary,
  type ChatMode,
  type ChatMessageRow,
  type CalendarParsingAuditRow,
  getOnboardingProgress,
  MIN_ONBOARDING_PHOTOS,
  type OnboardingProgress,
  sortAgentsByLastName,
  getAgentApprovalDots,
  cleanOverlayLine,
} from "@/lib/marketing";
import { CreatorMediaPicker, type CreatorMediaItem } from "@/components/CreatorMediaPicker";
import { getStoredAdminAgent, setStoredAdminAgent } from "@/lib/admin-agent-selection";
import { stepsStillNeeded, type OnboardingNeed } from "@/lib/onboarding-steps";
import { MUSIC_MOODS, musicTrackPath, pickMusicMood } from "@/lib/music-samples";
import { placeNewBlock, snapPosition, stackBlocks } from "@/lib/overlay-layout";
import { pickTextStyle, type EditorLook } from "@/lib/editor-look";
import {
  OVERLAY_BOX,
  OVERLAY_STYLES,
  OVERLAY_STYLE_SPECS,
  overlayEdgeOffsets,
  overlayTextShadow,
  type OverlayStyleId,
} from "@/lib/overlay-styles";
import { editorSource, hasTextAlready, needsOriginal, type RenderTarget } from "@/lib/reel-render-jobs";
import { monthlyMediaPlan, photoPostsToScan, scaledMonthlyTargets, type MonthlyTargets } from "@/lib/monthly-media-plan";
// Connect status lives in voice-dna.ts (the "Connect Facebook & Instagram"
// card on My Brand writes it) — read-only here, just to know whether the
// schedule box below should show platform options or a "connect first"
// prompt. No cycle: voice-dna.ts imports FROM marketing.ts, not the other
// way, and this file is a third module importing from both.
import { getAgentSocialConnectStatus, type AgentSocialConnectStatus } from "@/lib/voice-dna";
// Type-only import (erased at build) — the runtime docx library is loaded
// lazily inside buildContentDocxBlob() below instead of imported at the top
// of the file, so its ~170KB gzipped bundle only ever downloads for someone
// who actually clicks "Approve All & Download," not on every visit to this
// page.
import type { Paragraph, TextRun, ExternalHyperlink } from "docx";

export const Route = createFileRoute("/marketing")({
  head: () => ({
    meta: [
      { title: "Create My Monthly Content — Your Marketing Dude" },
      {
        name: "description",
        content: "Generate your monthly content calendar and pull photos/video in from Google Drive.",
      },
      { property: "og:title", content: "Create My Monthly Content — Your Marketing Dude" },
      {
        property: "og:description",
        content: "Generate your monthly content calendar and pull photos/video in from Google Drive.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MarketingPage,
});

// hasVoiceDna added 2026-09-30 (per Mike's "duplicate accounts"
// investigation) — optional because the "agent" branch below (a
// non-admin's own login) constructs one of these without it; only the
// admin "Choose an agent" picker actually needs it, to show which of a
// pair of duplicate-looking rows has actually completed the Voice DNA
// interview and which is the empty leftover.
type AgentOption = { id: string; name: string; email: string | null; hasVoiceDna?: boolean };

// Added 2026-11-26 per Mike's "Choose an agent" screen request — a small
// colored dot per agent card showing whether their most recent month's
// content still needs approval (red) or is fully approved (green); no dot
// at all means they have no content yet. See getAgentApprovalDots in
// marketing.ts for exactly what "most recent month" and "approved" mean.
// Exported so voice.tsx's own separate "Choose an agent" picker can render
// the exact same dot instead of a second copy that could drift.
export function ApprovalDot({ status }: { status: "red" | "green" | undefined }) {
  if (!status) return null;
  return (
    <span
      title={status === "red" ? "Has content waiting on approval" : "This month's content is fully approved"}
      className={`inline-block size-2 shrink-0 rounded-full ${status === "red" ? "bg-destructive" : "bg-emerald-500"}`}
    />
  );
}

type Post = {
  id: string;
  content: string;
  content_type: string;
  title: string | null;
  platform: string | null;
  status: string;
  month: string | null;
  scheduled_for: string | null;
  created_at: string;
  metadata: PostMetadata | null;
};

// Content is grouped and ordered by kind everywhere it's shown in a batch
// (the Posts tab and the calendar review screen) so the four different
// pieces of content Mike's team produces each month never get mixed
// together in one visually identical pile — added per Mike's request
// (2026-09-18) for a clearer, more obviously-categorized layout with icons.
// Order is fixed: posts, then Canva templates, then emails, then video
// scripts.
type ContentCategory = "post" | "canva" | "email" | "video" | "carousel";

const CATEGORY_ORDER: ContentCategory[] = ["post", "canva", "email", "video", "carousel"];

// The three metadata.source values that mean "this post belongs to a
// month's calendar batch" — already fully reviewable on the "Generate My
// Monthly Content Calendar" tab (MonthWorkspace's own batchPosts filter).
// Shared by that filter and by "Create Individual Posts" (PostsTab), which
// excludes exactly this set so the two tabs show disjoint content instead
// of the same posts twice — see the comment on PostsTab (2026-09-18, per
// Mike: "this post section is repetitive to the generate my monthly
// content... we do need to remove everything that displays in it").
const BATCH_SOURCES = new Set([
  "content_calendar",
  "drive_photo_scan",
  "library_photo_scan",
  // Added 2026-11-14 for the new "Scan my videos" (Reels tab) — same
  // categorization as library_photo_scan, since it's the same kind of
  // scanned-content batch, just video instead of a still photo.
  "library_video_scan",
  // Added 2026-12-06 — see saveCarouselPost's own metadata.source comment.
  // Without this, every carousel (auto-picked by the monthly scan AND ones
  // built by hand in the Carousel tab) had no `source` at all, so it never
  // matched this set and fell through to "Create Individual Posts" instead
  // of showing on the Content Calendar where it belongs — exactly Mike's
  // report (2026-12-06): "the two carousels... appeared as drafts under
  // the individual agent profile."
  "library_carousel_scan",
  // Added 2026-12-07 — see autoBuildMonthlyPhotoReelFallback's own comment:
  // a photo standing in for a missing video Reel slot needs the same
  // Content-Calendar placement as every other scanned batch item, same
  // reasoning as library_carousel_scan just above.
  "library_photo_reel_scan",
  // Added 2026-12-10 — see BATCH_CONTENT_SOURCES's matching comment in
  // marketing.ts: the auto-generated monthly emails (The Local Letter,
  // Holiday Greetings, Market Update) need the same Content-Calendar
  // placement as every other batch source above, or they'd fall through to
  // "Create Individual Posts" instead.
  "auto_local_letter",
  "auto_holiday_greeting",
  "auto_market_update",
  // FIXED 2026-12-11 — the fourth auto email (News Reaction, see
  // buildNewsReactionPrompt's own comment in marketing.ts) was wired into
  // generateMonthlyBatch and into marketing.ts's BATCH_CONTENT_SOURCES, but
  // this client-side mirror was never updated to match — exactly the
  // "values must always match" split this set's own comment warns about.
  // Without this, a generated News Reaction email would save fine but never
  // show up on the Content Calendar tab where the other three auto emails
  // live — it would silently fall through to "Create Individual Posts"
  // instead, looking like a stray one-off post rather than this month's
  // 4th email.
  "auto_news_reaction",
]);

const CATEGORY_META: Record<ContentCategory, { label: string; icon: string; accent: string }> = {
  post: {
    label: "Posts",
    icon: "📝",
    accent: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
  // Relabeled "Canva Templates" -> "Reels" 2026-09-30 per Mike: "Lets list
  // canva posts 'Reels' too since we are creating videos with them." The
  // internal category key ("canva") is unchanged — only the label shown to
  // people changes, so this doesn't touch any stored data.
  canva: {
    label: "Reels",
    icon: "🎨",
    accent: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  },
  email: {
    label: "Emails",
    icon: "✉️",
    accent: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  video: {
    label: "Video Scripts",
    icon: "🎬",
    accent: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  // Added 2026-12-06 — see CarouselCreatorPanel/saveCarouselPost.
  carousel: {
    label: "Carousels",
    icon: "🖼️",
    accent: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  },
};

function categorizePost(post: Post): ContentCategory {
  if (post.content_type === "carousel") return "carousel";
  if (post.content_type === "email") return "email";
  if (post.content_type === "video") return "video";
  // Widened 2026-11-15 per Mike, re: the new "Scan Videos" button: "The
  // videos will just scan as reels. They won't be posts. They'll be called
  // reels." Any post whose actual attached media is a video — a Canva
  // template Reel (canva_link, no real media) and a scanned-from-footage
  // Reel (metadata.media_type === "video", a real playable clip) alike —
  // shows under "Reels," never "Posts." This also reclassifies the
  // existing "Scan my videos" (Reels chat tab) posts the same way, since
  // they were always conceptually Reels too, just never bucketed as one.
  // Widened again 2026-12-07 — a photo standing in for a missing video Reel
  // slot (autoBuildMonthlyPhotoReelFallback, metadata.source ===
  // "library_photo_reel_scan") is conceptually a Reel too, same as the two
  // cases above, even though its media_type is "image" like any other photo.
  // CHANGED 2026-12-17 — decided by how the post was made (isReelPost), not
  // by the media it holds now: a Reel whose video was swapped for a photo
  // used to drop out of Reels and look like it had disappeared.
  return isReelPost(post) ? "canva" : "post";
}

// Lightweight markdown handling for AI-written content (2026-11-17) — per
// Mike, off a screenshot of a video script pasted into Word with literal
// "**WHAT THE EXEMPTION DOES**" and "---" showing up as raw characters
// instead of real bold text and a real section break: "we need the
// scripts to be formatted so we can copy and paste them into a word
// document." The content itself (and the chat reply it came from) was
// always rendered as one plain-text blob — CSS white-space:pre-wrap only
// draws the \n's and the literal `**`/`---` on screen exactly as written —
// so selecting and copying it carries those same literal characters
// straight into Word, which has no idea they were ever meant to mean
// anything. These two helpers are the single source of truth for turning
// that raw text into something real, shared by FormattedContent and
// contentToClipboardFormats below (on-screen + the "Copy" button) and by
// buildContentDocxBlob further down (the existing Export-to-Word flow).
function parseMarkdownLine(line: string): { text: string; bold: boolean }[] {
  const runs: { text: string; bold: boolean }[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(line))) {
    if (match.index > lastIndex) runs.push({ text: line.slice(lastIndex, match.index), bold: false });
    runs.push({ text: match[1] ?? "", bold: true });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < line.length) runs.push({ text: line.slice(lastIndex), bold: false });
  return runs.length ? runs : [{ text: line, bold: false }];
}

function isDividerLine(line: string): boolean {
  return /^-{3,}$/.test(line.trim());
}

// Renders AI-written content (chat replies, saved post/video-script/email
// bodies) as real paragraphs with real bold text and a real divider rule,
// instead of one plain-text blob carrying literal "**"/"---" characters.
// Used by ChatMessageBubble and PostCard so what's ON SCREEN never shows
// raw markdown syntax either, not just what gets copied.
function FormattedContent({
  content,
  className,
  photos,
}: {
  content: string;
  className?: string;
  // Email photos that were placed under a paragraph; each is drawn there.
  photos?: EmailPhoto[] | undefined;
}) {
  const lines = content.split("\n");
  const placed = photos?.length ? photosByLine(lines, photos) : null;
  const under = (i: number) => placed?.get(i)?.map((photo) => <EmailInlinePhoto key={photo.id} photo={photo} />);
  return (
    <div className={className}>
      {lines.map((line, i) => {
        if (isDividerLine(line)) return <hr key={i} className="my-3 border-border" />;
        if (!line.trim()) return <div key={i} className="h-2" aria-hidden="true" />;
        if (placed?.has(i)) {
          return (
            <div key={i}>
              <p className="mb-1.5">
                {parseMarkdownLine(line).map((run, j) =>
                  run.bold ? <strong key={j}>{run.text}</strong> : <span key={j}>{run.text}</span>,
                )}
              </p>
              {under(i)}
            </div>
          );
        }
        return (
          <p key={i} className="mb-1.5 last:mb-0">
            {parseMarkdownLine(line).map((run, j) =>
              run.bold ? <strong key={j}>{run.text}</strong> : <span key={j}>{run.text}</span>,
            )}
          </p>
        );
      })}
    </div>
  );
}

// Builds the same content as FormattedContent above, but as a standalone
// HTML string plus a clean plain-text fallback (markdown markers actually
// removed, not just hidden), for the "Copy" button both ChatMessageBubble
// and PostCard add below. Writing BOTH formats to the clipboard — not just
// plain text — is what actually makes a direct paste into Word carry real
// bold text and real paragraph breaks, rather than hoping the browser's
// own serialization of a manual on-screen selection happens to survive
// the trip.
function contentToClipboardFormats(content: string): { html: string; plain: string } {
  const lines = content.split("\n");
  const htmlParts: string[] = [];
  const plainParts: string[] = [];
  for (const line of lines) {
    if (isDividerLine(line)) {
      htmlParts.push("<hr>");
      plainParts.push("");
      continue;
    }
    if (!line.trim()) {
      plainParts.push("");
      continue;
    }
    const runs = parseMarkdownLine(line);
    htmlParts.push(
      "<p>" +
        runs
          .map((r) => {
            const escaped = r.text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
            return r.bold ? `<strong>${escaped}</strong>` : escaped;
          })
          .join("") +
        "</p>",
    );
    plainParts.push(runs.map((r) => r.text).join(""));
  }
  return { html: htmlParts.join(""), plain: plainParts.join("\n") };
}

async function copyFormattedContent(content: string): Promise<void> {
  const { html, plain } = contentToClipboardFormats(content);
  try {
    if (navigator.clipboard && "write" in navigator.clipboard && typeof ClipboardItem !== "undefined") {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([plain], { type: "text/plain" }),
        }),
      ]);
      return;
    }
  } catch {
    // Fall through to the plain-text-only path below — some browsers
    // (notably older Safari, or outside a secure/user-gesture context)
    // don't support a multi-format clipboard write.
  }
  await navigator.clipboard.writeText(plain);
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-3xl border border-border bg-glass p-6 backdrop-blur-2xl ${className}`}>{children}</div>
  );
}

function Button({
  children,
  onClick,
  variant = "primary",
  disabled,
  title,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "danger";
  disabled?: boolean;
  title?: string | undefined;
}) {
  const styles =
    variant === "primary"
      ? "bg-primary text-primary-foreground shadow-lg shadow-primary/30 hover:-translate-y-0.5"
      : variant === "danger"
        ? "border border-destructive/40 text-destructive hover:bg-destructive/10"
        : "border border-border bg-glass hover:bg-secondary";
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`rounded-full px-5 py-2 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${styles}`}
    >
      {children}
    </button>
  );
}

// A textarea that grows to fit its content instead of staying pinned to a
// small fixed height — added 2026-09-21 per Mike's bug report: "when you
// click edit an email the whole edit screen shrinks." Root cause: the plain
// <textarea> used everywhere content gets edited had only a min-height, so
// a genuinely long piece of content (an email body is often 200+ words)
// rendered as a small scrollable box the moment you clicked Edit, instead of
// showing the same amount of text at once that the read-only view (an
// uncapped <p>) already did — it wasn't actually losing anything, it just
// LOOKED like the card had shrunk. This measures the textarea's own
// scrollHeight on mount and on every keystroke and sets its CSS height to
// match, so the edit view is always at least as tall as its content, same
// as the read view. Used everywhere a piece of already-generated content
// gets edited (a post/email/video card, a photo-scan suggestion) — not the
// small "Publishing instructions" boxes on an email photo, which are meant
// to hold a short note and are fine staying a fixed, manually resizable size.
function AutoResizeTextarea({
  value,
  onChange,
  className,
  placeholder,
  minHeightPx = 140,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  minHeightPx?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(minHeightPx, el.scrollHeight)}px`;
  }, [value, minHeightPx]);

  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={className}
      style={{ overflow: "hidden", resize: "vertical" }}
    />
  );
}

// Renders a calendar brief's image/Canva instructions as an actual bulleted
// list instead of one run-on paragraph — added 2026-09-20 per Mike's
// screenshot feedback ("too long," "very confusing," asked for bullet
// points). New content comes from marketing.ts's parsePostDoc/toBullets
// already newline-joined and cleaned; older, already-generated posts made
// before this fix still have their text semicolon-joined, so this falls
// back to splitting on "; " too, so existing pending content reads better
// immediately rather than only after a fresh Generate. Long briefs (more
// than 4 lines — the common case for a multi-slide carousel/video brief)
// show only the first 3 up front with the rest tucked behind a native
// <details> disclosure, so the card itself stays short without losing any
// detail — this is what actually answers "this is too long."
function SuggestionBullets({ text }: { text: string }) {
  const lines = (text.includes("\n") ? text.split("\n") : text.split("; ")).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return null;
  if (lines.length <= 4) {
    return (
      <ul className="list-disc space-y-0.5 pl-4">
        {lines.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
    );
  }
  const shown = lines.slice(0, 3);
  const rest = lines.slice(3);
  return (
    <>
      <ul className="list-disc space-y-0.5 pl-4">
        {shown.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
      <details className="mt-1">
        <summary className="cursor-pointer text-[11px] font-semibold text-primary">+{rest.length} more</summary>
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          {rest.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      </details>
    </>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles =
    status === "approved"
      ? "bg-[color-mix(in_oklab,var(--color-primary)_14%,transparent)] text-primary"
      : status === "flagged"
        ? "bg-destructive/10 text-destructive"
        : "bg-muted text-muted-foreground";
  const label = status === "approved" ? "Approved" : status === "flagged" ? "Flagged" : "Pending review";
  return <span className={`rounded-full px-3 py-1 text-xs font-semibold ${styles}`}>{label}</span>;
}

// Minimal ambient typing for the Web Speech API — it isn't in lib.dom.d.ts.
// Same approach voice.tsx's mic already uses; duplicated here (not imported)
// since it's a small, self-contained bit and the two routes don't currently
// share a components module.
type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: any) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: any) => void) | null;
  start: () => void;
  abort: () => void;
};

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

// WIDENED (2026-11-16) — per Mike: the mic "isn't working... not even
// catching anything" on mobile. `continuous` recognition (what this flag
// turns off) is a well-documented source of exactly that failure mode on
// mobile Chrome/Android, not just iOS — this was only ever checking for
// iOS, so Android got the less reliable continuous mode this was
// specifically meant to avoid. Same rename+widen applied to the identical
// helper in voice.tsx's Voice DNA interview mic.
function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod|Android|Mobi/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

// A small dictation button for any textarea/input in this page — added per
// Mike's request (2026-09-17, "there is no microphone options here at all").
// Same underlying browser Speech Recognition mechanism Voice DNA's own mic
// already uses (no server cost, no new secret), generalized here to work
// against any value/onChange pair instead of one indexed answers array. Tap
// to start, tap again to stop; speech is appended to whatever was already
// typed, so it can be mixed with typing.
export function MicButton({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [supported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [listening, setListening] = useState(false);
  const [label, setLabel] = useState<string | null>(null);
  const recogRef = useRef<SpeechRecognitionLike | null>(null);
  const userStoppedRef = useRef(false);
  const deniedRef = useRef(false);
  const valueRef = useRef(value);
  valueRef.current = value;
  // Watchdog for a `.start()` that returns without the engine ever
  // actually engaging (2026-11-16 fix) — kept in a ref so the unmount
  // cleanup and the manual-stop branch of toggle() can both cancel a
  // stale one instead of it firing late.
  const startTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Stall watchdog (2026-11-16, second pass) — same fix as voice.tsx's
  // identical one: a session can go fully silent mid-dictation with no
  // error and no end, so the UI truthfully keeps showing "Listening…"
  // while nothing is actually being transcribed.
  const stallIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (startTimeoutRef.current) {
        clearTimeout(startTimeoutRef.current);
        startTimeoutRef.current = null;
      }
      if (stallIntervalRef.current) {
        clearInterval(stallIntervalRef.current);
        stallIntervalRef.current = null;
      }
      const r = recogRef.current;
      if (r) {
        r.onstart = null;
        r.onresult = null;
        r.onend = null;
        r.onerror = null;
        try {
          r.abort();
        } catch {
          // ignore
        }
        recogRef.current = null;
      }
    };
  }, []);

  function resetUI(msg?: string) {
    setListening(false);
    setLabel(msg ?? null);
  }

  function attemptRestart(baseText: string, attemptNum: number) {
    if (userStoppedRef.current || deniedRef.current) return;
    try {
      startInstance(baseText);
    } catch {
      if (attemptNum < 5) {
        setTimeout(() => attemptRestart(baseText, attemptNum + 1), 150 * (attemptNum + 1));
      } else {
        resetUI("Mic paused — tap to resume, what you said so far is kept.");
      }
    }
  }

  function startInstance(baseTextIn: string) {
    let baseText = baseTextIn;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    const recog = new Ctor();
    recog.continuous = !isMobileDevice();
    recog.interimResults = true;
    recog.lang = "en-US";
    let finalTranscript = "";
    let started = false;
    let sessionEnded = false;
    let lastActivityAt = Date.now();

    function clearStartWatchdog() {
      if (startTimeoutRef.current) {
        clearTimeout(startTimeoutRef.current);
        startTimeoutRef.current = null;
      }
    }

    function clearStallWatchdog() {
      if (stallIntervalRef.current) {
        clearInterval(stallIntervalRef.current);
        stallIntervalRef.current = null;
      }
    }

    // Same fix as voice.tsx's startRecognitionInstance (2026-11-16): a
    // watchdog for a `.start()` that returns without ever actually
    // engaging (no events at all, mic stuck showing "Listening…" forever
    // with nothing captured), and a single finishSession() so `onend` and
    // the `no-speech`/`aborted` error cases can't both try to restart.
    startTimeoutRef.current = setTimeout(() => {
      if (started) return;
      sessionEnded = true;
      clearStallWatchdog();
      startTimeoutRef.current = null;
      try {
        recog.abort();
      } catch {
        // ignore
      }
      if (recogRef.current === recog) recogRef.current = null;
      if (!userStoppedRef.current && !deniedRef.current) {
        resetUI("Mic didn't start — tap to try again, or just type.");
      }
    }, 4000);

    function finishSession(shouldRestart: boolean) {
      if (sessionEnded) return;
      sessionEnded = true;
      clearStartWatchdog();
      clearStallWatchdog();
      setListening(false);
      baseText = baseText + finalTranscript;
      finalTranscript = "";
      if (shouldRestart && !userStoppedRef.current && !deniedRef.current) {
        attemptRestart(baseText, 0);
      } else if (!userStoppedRef.current && !deniedRef.current) {
        resetUI();
      }
    }

    // Same fix as voice.tsx's identical stall watchdog (2026-11-16, second
    // pass), per Mike: "It says it was recording but nothing was
    // transcribing." If 7s pass with no new result while supposedly
    // listening, don't wait on an event that may never come — tear this
    // instance down and start a fresh one, keeping whatever was captured.
    const STALL_MS = 7000;
    stallIntervalRef.current = setInterval(() => {
      if (sessionEnded || !started) return;
      if (Date.now() - lastActivityAt > STALL_MS) {
        finishSession(true);
        try {
          recog.abort();
        } catch {
          // ignore
        }
      }
    }, 1500);

    recog.onstart = () => {
      started = true;
      lastActivityAt = Date.now();
      clearStartWatchdog();
      setListening(true);
      deniedRef.current = false;
      finalTranscript = "";
      setLabel("Listening… tap to stop");
    };
    recog.onresult = (e: any) => {
      lastActivityAt = Date.now();
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalTranscript += e.results[i][0].transcript + " ";
        else interim += e.results[i][0].transcript;
      }
      onChange(baseText + finalTranscript + interim);
    };
    recog.onend = () => {
      finishSession(true);
    };
    recog.onerror = (e: any) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        deniedRef.current = true;
        userStoppedRef.current = true;
        sessionEnded = true;
        clearStartWatchdog();
        clearStallWatchdog();
        setListening(false);
        resetUI("Mic access blocked — allow microphone access, or just type.");
        return;
      }
      // FIXED (2026-11-16) — see voice.tsx's identical fix: don't rely on
      // `onend` also firing after a "no-speech"/"aborted" error on every
      // mobile browser. Restart (or stop) explicitly right here instead.
      if (e.error === "no-speech" || e.error === "aborted") {
        finishSession(true);
        return;
      }
      if (e.error === "network") {
        userStoppedRef.current = true;
        sessionEnded = true;
        clearStartWatchdog();
        clearStallWatchdog();
        setListening(false);
        resetUI("Network hiccup — tap to try again.");
        return;
      }
      userStoppedRef.current = true;
      sessionEnded = true;
      clearStartWatchdog();
      clearStallWatchdog();
      setListening(false);
      resetUI("Error — please type instead.");
    };

    recogRef.current = recog;
    recog.start();
  }

  async function toggle() {
    if (!supported) return;
    if (listening) {
      userStoppedRef.current = true;
      if (startTimeoutRef.current) {
        clearTimeout(startTimeoutRef.current);
        startTimeoutRef.current = null;
      }
      if (stallIntervalRef.current) {
        clearInterval(stallIntervalRef.current);
        stallIntervalRef.current = null;
      }
      const r = recogRef.current;
      if (r) {
        try {
          r.abort();
        } catch {
          // ignore
        }
      }
      resetUI();
      return;
    }
    userStoppedRef.current = false;
    deniedRef.current = false;

    // Same fix as voice.tsx's Voice DNA interview mic (2026-11-16): ask for
    // the real OS mic permission directly before ever touching
    // SpeechRecognition, since its own permission prompt is unreliable on
    // several mobile browsers and can silently do nothing instead.
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
      } catch {
        deniedRef.current = true;
        userStoppedRef.current = true;
        resetUI("Mic access blocked — allow microphone access, or just type.");
        return;
      }
    }

    startInstance(valueRef.current);
  }

  if (!supported) return null;

  // Made deliberately loud (2026-11-14), per Mike: "need to make the mic
  // icon much more obvious it's hard to see... Talking into it should be
  // our preferred method so we get the users voice and personality dialed
  // in." A quiet 28px outline icon undersold the one input this whole app
  // is built around, so this is now a full labeled pill with a filled
  // primary background and a glow while listening, not a bare icon.
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={toggle}
        title={
          listening ? "Tap to stop dictating" : "Tap to talk — this is the fastest way to feed your Marketing Dude"
        }
        className={`inline-flex h-11 items-center gap-2 rounded-full border-2 px-4 text-sm font-bold shadow-sm transition-all ${
          listening
            ? "scale-105 animate-pulse border-primary bg-primary text-primary-foreground shadow-lg shadow-primary/40"
            : "border-primary bg-primary text-primary-foreground hover:scale-105 hover:shadow-md hover:shadow-primary/30"
        }`}
      >
        <span className="text-lg leading-none">🎤</span>
        <span>{listening ? "Listening…" : "Tap to talk"}</span>
      </button>
      {label && <span className="text-[11px] text-muted-foreground">{label}</span>}
    </span>
  );
}

function MarketingPage() {
  const [access, setAccess] = useState<MarketingAccess | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [agents, setAgents] = useState<AgentOption[]>([]);
  // Initialized from sessionStorage (2026-11-26, per Mike: "you should
  // remain in that profile until you click change agent") so this page
  // opens straight into whichever agent was last picked on ANY of these
  // admin picker screens, instead of always starting back at "Choose an
  // agent" — see admin-agent-selection.ts.
  const [selected, setSelected] = useState<AgentOption | null>(() => getStoredAdminAgent());
  const [approvalDots, setApprovalDots] = useState<Record<string, "red" | "green">>({});
  const [showCalendarAdmin, setShowCalendarAdmin] = useState(false);
  // Delete-agent state (2026-09-30, per Mike's "duplicate accounts"
  // investigation) — confirmDeleteId gates a real click behind an inline
  // "are you sure" step rather than a native confirm() dialog (this app
  // avoids those elsewhere), deletingId disables the button mid-request,
  // deleteError surfaces a failed delete right on the card grid.
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Wraps setSelected so every pick/clear on this picker also updates the
  // shared sessionStorage slot every other admin picker in the app reads —
  // see admin-agent-selection.ts.
  function selectAgent(agent: AgentOption | null) {
    setSelected(agent);
    setStoredAdminAgent(agent ? { id: agent.id, name: agent.name, email: agent.email } : null);
  }

  useEffect(() => {
    getMarketingAccess()
      .then(async (a) => {
        setAccess(a);
        if (a.role === "admin") {
          const [list, dots] = await Promise.all([listMarketingAgents(), getAgentApprovalDots()]);
          const mapped = sortAgentsByLastName(
            list.map((ag) => ({
              id: ag.id,
              name: ag.full_name ?? ag.email ?? "Unnamed agent",
              email: ag.email ?? null,
              hasVoiceDna: !!ag.voice_summary,
            })),
          );
          setAgents(mapped);
          setApprovalDots(dots);
          // Reconcile a stored selection (from sessionStorage) against this
          // fresh list — picks up the real hasVoiceDna flag, and clears the
          // stored pick if that agent no longer exists (e.g. deleted since)
          // so the picker shows instead of silently failing downstream.
          setSelected((prev) => {
            if (!prev) return prev;
            const fresh = mapped.find((ag) => ag.id === prev.id);
            if (!fresh) {
              setStoredAdminAgent(null);
              return null;
            }
            return fresh;
          });
        } else if (a.role === "agent") {
          setSelected({ id: a.agentId, name: a.agentName, email: null });
        }
      })
      .catch((e) => setAccessError(e instanceof Error ? e.message : String(e)));
  }, []);

  // 2026-09-30, per Mike's "duplicate accounts" investigation — hard,
  // permanent delete (his explicit choice) of an agent and everything
  // scoped to them. See deleteAgent in marketing.ts for exactly what this
  // removes.
  async function handleDeleteAgent(id: string) {
    setDeletingId(id);
    setDeleteError(null);
    try {
      await deleteAgent({ data: { agentId: id } });
      setAgents((prev) => prev.filter((a) => a.id !== id));
      setConfirmDeleteId(null);
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : String(e));
    } finally {
      setDeletingId(null);
    }
  }

  if (accessError) {
    return (
      <AppShell>
        <PageHeader />
        <Card className="mt-5">
          <p className="text-sm rounded bg-destructive px-1.5 py-0.5 text-white">{accessError}</p>
        </Card>
      </AppShell>
    );
  }

  if (!access) {
    return (
      <AppShell>
        <PageHeader />
        <Card className="mt-5">
          <p className="text-sm text-muted-foreground">Loading…</p>
        </Card>
      </AppShell>
    );
  }

  if (access.role === "none") {
    return (
      <AppShell>
        <PageHeader />
        <Card className="mt-5">
          <p className="text-sm text-muted-foreground">
            Your account isn't set up yet. Ask your team to add you as an agent.
          </p>
        </Card>
      </AppShell>
    );
  }

  if (access.role === "admin" && showCalendarAdmin) {
    return (
      <AppShell>
        <PageHeader />
        <ManageCalendarScreen onBack={() => setShowCalendarAdmin(false)} />
      </AppShell>
    );
  }

  if (access.role === "admin" && !selected) {
    return (
      <AppShell>
        <PageHeader />
        <Card className="mt-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold">Content Calendar</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                One calendar, shared by every agent — build out each month's posts, emails, and video briefs once here,
                and every agent generates their own personalized version of it from their own login.
              </p>
            </div>
            <Button onClick={() => setShowCalendarAdmin(true)}>Manage Content Calendar</Button>
          </div>
        </Card>
        <Card className="mt-5">
          <h2 className="font-display text-lg font-semibold">Choose an agent</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Pick who you're working on behalf of. Every action you take here is logged against their account, not yours.
          </p>
          {deleteError && <p className="mt-2 text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{deleteError}</p>}
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {agents.map((a) => {
              // Flags a duplicate display name — added 2026-09-18 while
              // investigating Mike's report that Meghan Simons' Drive folder
              // "still" doesn't appear client-side even after being set here.
              // The code path that reads/writes drive_folder_id is confirmed
              // correct (see DriveTab) — every save/read targets the exact
              // agentId this button carries, so the leading theory left is
              // that two separate agent rows share the same display name and
              // admin is unknowingly saving the folder onto the wrong one.
              // Two identical-looking buttons here would make that mistake
              // invisible, so each one now also shows its email — and any
              // name shared by more than one row gets a visible flag.
              const isDuplicateName = agents.filter((o) => o.name === a.name).length > 1;
              const isDeleting = deletingId === a.id;
              return (
                <div
                  key={a.id}
                  className="relative rounded-2xl border border-border bg-glass px-4 py-3 text-sm font-medium transition-colors hover:bg-secondary"
                >
                  <button type="button" onClick={() => selectAgent(a)} className="block w-full pr-14 text-left">
                    <span className="flex items-center gap-1.5">
                      <ApprovalDot status={approvalDots[a.id]} />
                      {a.name}
                      {isDuplicateName && (
                        <span
                          title="Another agent also has this exact name — double check the email below before connecting anything to this one."
                          className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400"
                        >
                          ⚠ duplicate name
                        </span>
                      )}
                    </span>
                    {a.email && (
                      <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{a.email}</span>
                    )}
                    {/* Voice DNA completion signal — added 2026-09-30 so Mike
                        can tell which of a pair of duplicate-looking rows is
                        the one actually in use (has taken the interview)
                        versus an empty leftover, before deleting either. */}
                    <span className="mt-1 block text-[10px] font-normal text-muted-foreground">
                      {a.hasVoiceDna ? "✓ Voice DNA complete" : "— Voice DNA not started"}
                    </span>
                  </button>
                  <button
                    type="button"
                    title="Delete this agent"
                    onClick={() => setConfirmDeleteId(a.id)}
                    className="absolute right-2 top-2 rounded-full px-2 py-1 text-xs text-muted-foreground hover:text-destructive"
                  >
                    Delete
                  </button>
                </div>
              );
            })}
            {agents.length === 0 && <p className="text-sm text-muted-foreground">No agents yet.</p>}
          </div>
        </Card>
        {/* Delete confirmation — added 2026-11-26 per Mike: "the delete button is
            broken. It took me to Chuck Weibergs media libraby when I tried to
            delete." This used to render as a small box anchored to that one
            card's own top-right corner (position: absolute, right-2/top-2).
            Once expanded with the confirm text + 2 buttons, that box is taller
            than the small corner slot it's squeezed into, so for any agent NOT
            in the last row it visually overflowed DOWN into the card directly
            below it — a real misclick risk, not just a visual glitch, since
            Mike was aiming for "Yes, delete"/"Cancel" and landed on that other
            agent's own full-card button underneath instead, which is exactly
            what happened. A single shared Dialog (this app's existing modal
            component, already imported above) renders centered on screen with
            its own backdrop instead, so there is nothing for it to ever overlap
            no matter which agent or which grid position is being deleted. */}
        <Dialog open={!!confirmDeleteId} onOpenChange={(open) => !open && setConfirmDeleteId(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Permanently delete this agent?</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              Permanently delete {agents.find((ag) => ag.id === confirmDeleteId)?.name ?? "this agent"}? Their posts,
              photos, and Voice DNA go too — this can't be undone.
            </p>
            {deleteError && <p className="text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{deleteError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={!!deletingId}
                onClick={() => setConfirmDeleteId(null)}
                className="rounded-full border border-border px-4 py-2 text-sm disabled:opacity-50"
              >
                Cancel
              </button>
              <Button
                variant="danger"
                disabled={!!deletingId}
                onClick={() => confirmDeleteId && handleDeleteAgent(confirmDeleteId)}
              >
                {deletingId ? "Deleting…" : "Yes, delete"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </AppShell>
    );
  }

  if (!selected) return null;

  return (
    <AppShell>
      <PageHeader
        agentName={selected.name}
        onChangeAgent={access.role === "admin" ? () => selectAgent(null) : undefined}
      />
      <OnboardingGate agentId={selected.id} isAdmin={access.role === "admin"}>
        <Workspace agentId={selected.id} agentEmail={selected.email} isAdmin={access.role === "admin"} />
      </OnboardingGate>
    </AppShell>
  );
}

// Added 2026-11-13 per Mike: "Create Individual Posts" and "Media" needed
// to be their own top-level sections (their own tile on both desktop and
// mobile), not buried one tab deep inside Monthly Marketing's "What Do You
// Want To Do?" row — see the new /posts and /media routes, which render
// this with PostsTab/MediaTab as their content. This deliberately does NOT
// reuse MarketingPage above directly: MarketingPage also carries the
// "Manage Content Calendar" admin screen (ManageCalendarScreen), which is
// specific to the content-calendar feature and has no business showing up
// on the agent-picker step for the Posts or Media pages. Rather than thread
// a bunch of calendar-specific conditionals through one shared component,
// this is its own copy of just the access-check + "choose an agent" flow
// (identical logic to MarketingPage's own, minus the calendar-admin
// branch) — a little duplication, but it keeps each page's access flow
// simple and means nothing about how Monthly Marketing's admin tools work
// had to be touched to add these two new pages.
// Onboarding gate — added 2026-11-15 per Mike: "The DNA Questionnaire should
// be the first thing they see on this page and step 1 for the entire app.
// Everything else in the app should be locked out until the DNA
// Questionnaire is answered and headshot and logo are uploaded." Wraps
// every agent-scoped page's actual content (Create My Monthly Content,
// Individual Content, Upload Photos/Videos — anywhere AgentScopedPage or
// MarketingPage's own Workspace render is the entry point) so none of them
// are usable until that agent's Voice DNA interview is done AND a headshot
// AND a logo are on file — the same 3-field check voice.tsx itself now
// gates its own page below Headshot & Logo with, kept in sync here rather
// than guessed independently.
//
// Admin bypass, same reasoning as voice.tsx's own gate: an admin acting on
// an agent's behalf is how onboarding usually gets finished in the first
// place (uploading a headshot, running the interview with them on a call),
// so locking admin out here would make it impossible to ever do that setup.
// Content pages wait on brand/photos using the shared Start Here rules.
// Database access is independent and never waits on this gate.
export function OnboardingGate({
  agentId,
  isAdmin,
  needs = "photos",
  children,
}: {
  agentId: string;
  isAdmin: boolean;
  /** The Start Here step this page waits on. Upload Photos waits on My Brand only. */
  needs?: OnboardingNeed;
  children: React.ReactNode;
}) {
  // Added 2026-11-25 (same-day hotfix) — reuse AppShell's own fetch of this
  // agent's progress instead of firing a second, identical round trip
  // (including a second hit on the separate SOI Builder project) whenever
  // the agentId being viewed is the same one AppShell already fetched, which
  // is always true for a non-admin agent viewing their own pages. See
  // useOnboardingProgressContext in AppShell.tsx for why this is safe for
  // admins too (it just won't match, so they fall through to the direct
  // fetch below — moot anyway since admins bypass this gate entirely).
  const shared = useOnboardingProgressContext();
  const [progress, setProgress] = useState<OnboardingProgress | null>(
    shared.agentId === agentId ? shared.progress : null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isAdmin) return;
    if (shared.agentId === agentId) {
      setProgress(shared.progress);
      setError(null);
      return;
    }
    setProgress(null);
    setError(null);
    getOnboardingProgress({ data: { agentId } })
      .then((p) => setProgress(p))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [agentId, isAdmin, shared.agentId, shared.progress]);

  if (isAdmin) return <>{children}</>;

  if (error)
    return (
      <Card className="mt-5">
        <p className="text-sm rounded bg-destructive px-1.5 py-0.5 text-white">{error}</p>
      </Card>
    );
  if (!progress)
    return (
      <Card className="mt-5">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </Card>
    );

  const needed = stepsStillNeeded(progress, needs);
  if (needed.length) {
    const missing = needed.map((step) =>
      step === "brand"
        ? "My Brand"
        : step === "photos"
          ? `uploading at least ${MIN_ONBOARDING_PHOTOS} photos`
          : "your first month's content",
    );
    return (
      <Card className="mt-5">
        <h2 className="font-display text-lg font-semibold">Finish onboarding first</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          This section unlocks once you've completed {missing.join(", ")} — see Start Here for exactly where you stand.
        </p>
        <Link
          to="/start-here"
          className="mt-4 inline-block rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition-transform hover:-translate-y-0.5"
        >
          Go to Start Here
        </Link>
      </Card>
    );
  }

  return <>{children}</>;
}

export function AgentScopedPage({
  title,
  tagline,
  skipOnboardingGate = false,
  needs = "photos",
  children,
}: {
  needs?: OnboardingNeed;
  title: string;
  tagline: string;
  // Added 2026-11-25 — Start Here is the one AgentScopedPage caller whose
  // entire job is showing onboarding progress, so it can never correctly sit
  // behind OnboardingGate itself: that gate requires step2Photos now (was
  // step3Database before 2026-12-10's real-order fix), which still means a
  // brand-new agent opening Start Here saw it lock its OWN content
  // behind a "Go to Start Here" link back to the page they were already on
  // (caught live on Pamala Spivey's account — Mike's "it's not going to the
  // next page, it's stuck" report). Every other caller (media.tsx, posts.tsx,
  // the exported AgentScopedPage usage generally) leaves this unset and keeps
  // the real gate.
  skipOnboardingGate?: boolean;
  children: (ctx: {
    agentId: string;
    agentEmail: string | null;
    isAdmin: boolean;
    agentName: string;
  }) => React.ReactNode;
}) {
  const [access, setAccess] = useState<MarketingAccess | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [agents, setAgents] = useState<AgentOption[]>([]);
  // Initialized from sessionStorage (2026-11-26, per Mike: "you should
  // remain in that profile until you click change agent") — see
  // admin-agent-selection.ts and the matching MarketingPage copy of this
  // same pattern above.
  const [selected, setSelected] = useState<AgentOption | null>(() => getStoredAdminAgent());
  const [approvalDots, setApprovalDots] = useState<Record<string, "red" | "green">>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function selectAgent(agent: AgentOption | null) {
    setSelected(agent);
    setStoredAdminAgent(agent ? { id: agent.id, name: agent.name, email: agent.email } : null);
  }

  useEffect(() => {
    getMarketingAccess()
      .then(async (a) => {
        setAccess(a);
        if (a.role === "admin") {
          const [list, dots] = await Promise.all([listMarketingAgents(), getAgentApprovalDots()]);
          const mapped = sortAgentsByLastName(
            list.map((ag) => ({
              id: ag.id,
              name: ag.full_name ?? ag.email ?? "Unnamed agent",
              email: ag.email ?? null,
              hasVoiceDna: !!ag.voice_summary,
            })),
          );
          setAgents(mapped);
          setApprovalDots(dots);
          setSelected((prev) => {
            if (!prev) return prev;
            const fresh = mapped.find((ag) => ag.id === prev.id);
            if (!fresh) {
              setStoredAdminAgent(null);
              return null;
            }
            return fresh;
          });
        } else if (a.role === "agent") {
          setSelected({ id: a.agentId, name: a.agentName, email: null });
        }
      })
      .catch((e) => setAccessError(e instanceof Error ? e.message : String(e)));
  }, []);

  async function handleDeleteAgent(id: string) {
    setDeletingId(id);
    setDeleteError(null);
    try {
      await deleteAgent({ data: { agentId: id } });
      setAgents((prev) => prev.filter((a) => a.id !== id));
      setConfirmDeleteId(null);
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : String(e));
    } finally {
      setDeletingId(null);
    }
  }

  if (accessError) {
    return (
      <AppShell>
        <PageHeader title={title} tagline={tagline} />
        <Card className="mt-5">
          <p className="text-sm rounded bg-destructive px-1.5 py-0.5 text-white">{accessError}</p>
        </Card>
      </AppShell>
    );
  }

  if (!access) {
    return (
      <AppShell>
        <PageHeader title={title} tagline={tagline} />
        <Card className="mt-5">
          <p className="text-sm text-muted-foreground">Loading…</p>
        </Card>
      </AppShell>
    );
  }

  if (access.role === "none") {
    return (
      <AppShell>
        <PageHeader title={title} tagline={tagline} />
        <Card className="mt-5">
          <p className="text-sm text-muted-foreground">
            Your account isn't set up yet. Ask your team to add you as an agent.
          </p>
        </Card>
      </AppShell>
    );
  }

  if (access.role === "admin" && !selected) {
    return (
      <AppShell>
        <PageHeader title={title} tagline={tagline} />
        <Card className="mt-5">
          <h2 className="font-display text-lg font-semibold">Choose an agent</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Pick who you're working on behalf of. Every action you take here is logged against their account, not yours.
          </p>
          {deleteError && <p className="mt-2 text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{deleteError}</p>}
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {agents.map((a) => {
              const isDuplicateName = agents.filter((o) => o.name === a.name).length > 1;
              const isDeleting = deletingId === a.id;
              return (
                <div
                  key={a.id}
                  className="relative rounded-2xl border border-border bg-glass px-4 py-3 text-sm font-medium transition-colors hover:bg-secondary"
                >
                  <button type="button" onClick={() => selectAgent(a)} className="block w-full pr-14 text-left">
                    <span className="flex items-center gap-1.5">
                      <ApprovalDot status={approvalDots[a.id]} />
                      {a.name}
                      {isDuplicateName && (
                        <span
                          title="Another agent also has this exact name — double check the email below before connecting anything to this one."
                          className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400"
                        >
                          ⚠ duplicate name
                        </span>
                      )}
                    </span>
                    {a.email && (
                      <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{a.email}</span>
                    )}
                    <span className="mt-1 block text-[10px] font-normal text-muted-foreground">
                      {a.hasVoiceDna ? "✓ Voice DNA complete" : "— Voice DNA not started"}
                    </span>
                  </button>
                  <button
                    type="button"
                    title="Delete this agent"
                    onClick={() => setConfirmDeleteId(a.id)}
                    className="absolute right-2 top-2 rounded-full px-2 py-1 text-xs text-muted-foreground hover:text-destructive"
                  >
                    Delete
                  </button>
                </div>
              );
            })}
            {agents.length === 0 && <p className="text-sm text-muted-foreground">No agents yet.</p>}
          </div>
        </Card>
        {/* Delete confirmation — added 2026-11-26 per Mike: "the delete button is
            broken. It took me to Chuck Weibergs media libraby when I tried to
            delete." This used to render as a small box anchored to that one
            card's own top-right corner (position: absolute, right-2/top-2).
            Once expanded with the confirm text + 2 buttons, that box is taller
            than the small corner slot it's squeezed into, so for any agent NOT
            in the last row it visually overflowed DOWN into the card directly
            below it — a real misclick risk, not just a visual glitch, since
            Mike was aiming for "Yes, delete"/"Cancel" and landed on that other
            agent's own full-card button underneath instead, which is exactly
            what happened. A single shared Dialog (this app's existing modal
            component, already imported above) renders centered on screen with
            its own backdrop instead, so there is nothing for it to ever overlap
            no matter which agent or which grid position is being deleted. */}
        <Dialog open={!!confirmDeleteId} onOpenChange={(open) => !open && setConfirmDeleteId(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Permanently delete this agent?</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              Permanently delete {agents.find((ag) => ag.id === confirmDeleteId)?.name ?? "this agent"}? Their posts,
              photos, and Voice DNA go too — this can't be undone.
            </p>
            {deleteError && <p className="text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{deleteError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={!!deletingId}
                onClick={() => setConfirmDeleteId(null)}
                className="rounded-full border border-border px-4 py-2 text-sm disabled:opacity-50"
              >
                Cancel
              </button>
              <Button
                variant="danger"
                disabled={!!deletingId}
                onClick={() => confirmDeleteId && handleDeleteAgent(confirmDeleteId)}
              >
                {deletingId ? "Deleting…" : "Yes, delete"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </AppShell>
    );
  }

  if (!selected) return null;

  return (
    <AppShell>
      <PageHeader
        title={title}
        tagline={tagline}
        agentName={selected.name}
        onChangeAgent={access.role === "admin" ? () => selectAgent(null) : undefined}
      />
      {skipOnboardingGate ? (
        children({
          agentId: selected.id,
          agentEmail: selected.email,
          isAdmin: access.role === "admin",
          agentName: selected.name,
        })
      ) : (
        <OnboardingGate agentId={selected.id} isAdmin={access.role === "admin"} needs={needs}>
          {children({
            agentId: selected.id,
            agentEmail: selected.email,
            isAdmin: access.role === "admin",
            agentName: selected.name,
          })}
        </OnboardingGate>
      )}
    </AppShell>
  );
}

// title/tagline added 2026-11-13 so this same header works for the new
// standalone "My Marketing Dude" and "Media" pages too (see
// AgentScopedPage below) — each page passes its own, this route's own
// calls below just rely on the defaults so nothing here had to change at
// each call site.
function PageHeader({
  title = "Create My Monthly Content",
  tagline = "Posts, emails, and video scripts in your voice — every month.",
  agentName,
  onChangeAgent,
}: {
  title?: string;
  tagline?: string;
  agentName?: string | undefined;
  onChangeAgent?: (() => void) | undefined;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{agentName ? `Viewing as: ${agentName}` : tagline}</p>
      </div>
      {onChangeAgent && (
        <Button variant="secondary" onClick={onChangeAgent}>
          Change agent
        </Button>
      )}
    </div>
  );
}

function Workspace({ agentId, agentEmail, isAdmin }: { agentId: string; agentEmail: string | null; isAdmin: boolean }) {
  // "posts" and "media" dropped from this tab set 2026-11-13 — per Mike,
  // Create Individual Posts and Media each needed their own top-level
  // section/tile (see the new /posts and /media routes, both built on
  // PostsTab/MediaTab exported from this same file) rather than living one
  // tab deep in here. Drive is for edited-video clients and is only shown
  // when their folder link has been saved.
  const [tab, setTab] = useState<"calendar" | "drive">("calendar");
  const [connectedDrive, setConnectedDrive] = useState<{ agentId: string; folderId: string | null } | null>(null);
  const [showDriveSetup, setShowDriveSetup] = useState(false);
  const hasDrive = connectedDrive?.agentId === agentId && Boolean(connectedDrive.folderId);
  // Which month's workspace is open on the calendar tab — LIFTED UP here
  // from ContentCalendarTab (2026-09-29) per Mike: "anytime you click off or
  // you move to another screen and you come back to the generate my monthly
  // content calendar screen, you have to click on the month... it should
  // stay open to what was generated on that one screen and not reset ever."
  // Root cause: this whole tab body was only rendered while `tab ===
  // "calendar"` below, so switching to Media/Drive/Posts and back fully
  // UNMOUNTED ContentCalendarTab, wiping its local `activeMonth` state along
  // with it — that's the "have to click the month again" bug. Living here
  // instead, in the parent that never unmounts on a tab switch, means the
  // open month survives switching tabs and back. Reset to null (back to the
  // month picker) only happens on an actual agent change (see the key on
  // Workspace's caller) or when ContentCalendarTab itself calls onBack.
  const [activeMonth, setActiveMonth] = useState<CalendarMonth | null>(null);
  // Reset which month is open when the agent actually changes (admin
  // switching "Change agent") — Workspace itself is never unmounted by a
  // tab switch, only re-rendered, so this only fires on a genuine agentId
  // change, not on every tab click. ContentCalendarTab's own effect no
  // longer resets activeMonth itself (that's what re-broke this every time
  // it remounted on a tab switch) — this is the one place that does now.
  useEffect(() => {
    setActiveMonth(null);
    setTab("calendar");
    setShowDriveSetup(false);
    let cancelled = false;
    listAgentDriveMedia({ data: { agentId, folderOnly: true } })
      .then((d) => { if (!cancelled) setConnectedDrive({ agentId, folderId: d.folderId }); })
      .catch(() => { if (!cancelled) setConnectedDrive({ agentId, folderId: null }); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId]);
  return (
    <div className="mt-5">
      {/* The old "What Do You Want To Do?" heading + 4-way pill row is gone
          (2026-11-13, per Mike — Create Individual Posts and Media are now
          their own top-level sections, not tabs in here). Just Content
          Calendar and Google Drive are left, so this is a small, unlabeled
          toggle rather than the bigger "pick one of four things" selector
          it used to be. */}
      <div className="flex justify-center sm:justify-start">
        <div className="flex flex-wrap justify-center gap-1 rounded-full border border-border bg-glass p-1 backdrop-blur-xl w-fit">
          {(hasDrive ? ["calendar", "drive"] as const : ["calendar"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                tab === t ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t === "calendar" ? "Content Calendar" : "Long-form Production — Video Editing"}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-5">
        {tab === "calendar" && (
          <ContentCalendarTab
            agentId={agentId}
            isAdmin={isAdmin}
            activeMonth={activeMonth}
            setActiveMonth={setActiveMonth}
          />
        )}
        {isAdmin && connectedDrive?.agentId === agentId && !hasDrive && (
          <button onClick={() => setShowDriveSetup((open) => !open)} className="mt-4 text-sm font-medium text-muted-foreground underline">
            {showDriveSetup ? "Close production folder setup" : "Set Google Drive production folder"}
          </button>
        )}
        {((tab === "drive" && hasDrive) || (isAdmin && showDriveSetup)) && (
          <DriveTab agentId={agentId} agentEmail={agentEmail} isAdmin={isAdmin} onFolderChanged={(folderId) => {
            setConnectedDrive({ agentId, folderId });
            setShowDriveSetup(false);
            setTab(folderId ? "drive" : "calendar");
          }} />
        )}
      </div>
    </div>
  );
}

// Renamed "Posts" → "Create Individual Posts" and cut down substantially
// (2026-09-18) per Mike: "this post section is repetitive to the generate
// my monthly content... we do need to remove everything that displays in it
// because that already displays in create my monthly content... there's
// nothing for you to even look at in there." He's right that it was mixed:
// this tab's grid showed EVERY post for the agent regardless of source, so
// a month's calendar-generated batch (already fully reviewable, with its
// own Approve/Send/Download, on the "Generate My Monthly Content Calendar"
// tab) was also showing up here a second time.
//
// Fix: this tab's grid is now filtered to exclude the three sources that
// already have a home on the calendar tab (content_calendar,
// drive_photo_scan, library_photo_scan — see BATCH_SOURCES below, shared
// with MonthWorkspace's own filter so the two stay exact opposites of each
// other) — what's left here is only content this tab itself creates
// one-off, via "+ New content" (metadata.source "native_generate"). The
// Drive/Media-Library photo-scan panel was removed from this tab entirely
// for the same reason: MonthWorkspace already has its own copy, and a
// suggestion added from either one is a content_calendar-adjacent source
// that would only ever show on the calendar tab anyway — having two
// separate scan buttons that both feed the same one destination was exactly
// the kind of duplication Mike flagged, just one level deeper.
// isAdmin kept in the prop type below (so callers are unaffected) even
// though this component no longer reads it — it used to gate the public
// review link card, removed 2026-11-13 per Mike: "the public review link
// for the My Marketing Dude section for the individualized post, that can
// be removed. That's only necessarily for the monthly content calendar
// section that we use as the admin." MonthWorkspace's own
// PublicReviewLinkCard (further down, gated the same way) is untouched —
// this only removes the one that was duplicated here.
export function PostsTab({ agentId }: { agentId: string; isAdmin: boolean }) {
  const [months, setMonths] = useState<string[]>([]);
  const [month, setMonth] = useState<string>("");
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [approvingAll, setApprovingAll] = useState(false);
  const [approveNote, setApproveNote] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendNote, setSendNote] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  // Still needed here even without the photo-scan panel — PostCard's own
  // "Change photo" picker has a Google Drive tab gated on this being set.
  const [driveFolderId, setDriveFolderId] = useState<string | null>(null);

  // `clear` only true for a genuine month/agent switch — an action-triggered
  // reload (after Approve, Save, a photo change, etc.) keeps the current
  // posts on screen while the fresh list loads in the background instead of
  // wiping the whole grid to nothing first. Fixes Mike's report (2026-09-18)
  // that editing and saving a post "does a weird timeout and then comes back
  // like a reset" — that was this screen briefly unmounting every card
  // (including whichever ones had feedback/photo panels open) every single
  // time anything changed, not an actual save failure.
  function reload(opts?: { clear?: boolean }) {
    if (opts?.clear) setPosts(null);
    const payload = month ? { agentId, month } : { agentId };
    listMarketingPosts({ data: payload })
      .then((p) => setPosts(p as Post[]))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }

  useEffect(() => {
    setMonths([]);
    setMonth("");
    listMarketingMonths({ data: { agentId } })
      .then((m) => setMonths(m))
      .catch(() => {});
    listAgentDriveMedia({ data: { agentId } })
      .then((d) => setDriveFolderId(d.folderId))
      .catch(() => setDriveFolderId(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId]);

  useEffect(() => {
    reload({ clear: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId, month]);

  // Explicit confirmation text after this finishes — added per Mike's
  // report (2026-09-18) that clicking Approve all didn't seem to do
  // anything until he navigated away and back. The status badges on each
  // card do update immediately once reload() resolves, but there was no
  // unmistakable, un-missable confirmation that the click itself worked, so
  // this adds one plainly on the screen without needing to go find it.
  //
  // Also downloads the txt+docx export now (2026-09-18, second pass), via
  // the same downloadContentExport() the calendar tab's "Approve All &
  // Download" already used — this tab's "Approve all" previously only
  // flipped statuses with no download at all, which is exactly what Mike
  // meant by "no download comes up when the client or user approves on
  // their end": the client mostly lives on this tab (it's the default one),
  // not the calendar tab, so it's the one that actually needed this. Only
  // downloads when a specific month is picked — "All months" mixes batches
  // together in a way that doesn't make sense as one publishing doc.
  async function approveAll() {
    setApprovingAll(true);
    setActionError(null);
    setApproveNote(null);
    try {
      const res = await approveAllPending({ data: month ? { agentId, month } : { agentId } });
      let noteTail = "";
      if (month) {
        const files = await downloadContentExport(posts ?? [], month);
        if (files) noteTail = ` Downloaded ${files.textFileName} and ${files.docxFileName}.`;
      }
      setApproveNote(
        (res.updated > 0
          ? `Approved ${res.updated} post${res.updated === 1 ? "" : "s"}.`
          : "Nothing left to approve — everything here is already approved.") + noteTail,
      );
      reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setApprovingAll(false);
    }
  }

  async function sendToAgent() {
    if (!month) return;
    setSending(true);
    setActionError(null);
    setSendNote(null);
    try {
      const res = await sendContentToAgent({ data: { agentId, month } });
      // Surfaced 2026-09-28 per Mike: "agents not being sent the email" —
      // GoHighLevel accepting this call (no error) only means it logged the
      // message, not that it actually delivered — this id is what to look up
      // directly inside GoHighLevel (Contacts → this agent → Conversations)
      // for the real, authoritative delivery status if it doesn't arrive.
      setSendNote(
        "Sent — they'll get an email with a link to review and approve." +
          ((res as { ghlMessageId?: string }).ghlMessageId
            ? ` (GoHighLevel message ID: ${(res as { ghlMessageId?: string }).ghlMessageId} — if it doesn't arrive, look this up in GHL's Conversations tab for this agent to see its real delivery status.)`
            : ""),
      );
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  }

  if (error) {
    return (
      <Card>
        <p className="text-sm rounded bg-destructive px-1.5 py-0.5 text-white">{error}</p>
      </Card>
    );
  }

  // Only this tab's own one-off content (see BATCH_SOURCES/comment above) —
  // a calendar batch's posts, or ones added via the other tab's photo scan,
  // never show here now, only on "Generate My Monthly Content Calendar".
  const ownPosts = (posts ?? []).filter((p) => !BATCH_SOURCES.has(p.metadata?.source ?? ""));
  const pendingCount = ownPosts.filter((p) => p.status !== "approved").length;

  return (
    <div className="space-y-4">
      <RenderJobsWatcher agentId={agentId} onFinished={reload} />
      <ChatHub agentId={agentId} driveFolderId={driveFolderId} onSavedPost={reload} />

      <div className="flex flex-wrap items-center gap-2">
        {months.length > 0 && (
          <>
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Month</span>
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="rounded-xl border border-border bg-glass px-3 py-1.5 text-sm outline-none"
            >
              <option value="">All months</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </>
        )}
        {ownPosts.length > 0 && (
          <Button onClick={approveAll} disabled={approvingAll || pendingCount === 0}>
            {approvingAll ? "Approving…" : `Approve all${pendingCount ? ` (${pendingCount})` : ""}`}
          </Button>
        )}
        {/* "Send to Agent" (GoHighLevel email) hidden 2026-09-29 per Mike:
            "For the time being lets hide the send to agent button as we
            will just use the share link and email it directly to them.
            This way we avoid API errors etc for time being." sendToAgent()
            itself is untouched below so this is a one-line flip back on,
            not a rebuild, whenever GHL is trusted again. */}
      </div>

      {approveNote && <p className="text-xs text-muted-foreground">{approveNote}</p>}
      {sendNote && <p className="text-xs text-muted-foreground">{sendNote}</p>}
      {actionError && <p className="text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{actionError}</p>}

      {posts === null && (
        <Card>
          <p className="text-sm text-muted-foreground">Loading…</p>
        </Card>
      )}

      {posts !== null && ownPosts.length === 0 && (
        <Card>
          <p className="text-sm text-muted-foreground">
            Nothing created one-off yet — use "+ New content" above. Content from a month's calendar (or its photo scan)
            lives on the "Generate My Monthly Content Calendar" tab instead, not here.
          </p>
        </Card>
      )}

      {ownPosts.length > 0 && (
        <div className="space-y-6">
          {CATEGORY_ORDER.map((cat) => {
            const group = ownPosts.filter((p) => categorizePost(p) === cat);
            if (!group.length) return null;
            return (
              <BatchSection
                key={cat}
                category={cat}
                posts={group}
                agentId={agentId}
                driveFolderId={driveFolderId}
                onChanged={reload}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Individual Posts — "personal marketing dude" chat hub (2026-09-21).
//
// Replaces the old CreateContentForm (a form that submitted into the list
// below) with a real persistent thread per agent, per Mike's voice note:
// "this should basically be their individualized chat, personalized chat
// GPT... every post has to go through their voice DNA, the data needs to be
// saved, it needs to get smarter as they post." Backed by
// agent_chat_messages (see listAgentChatMessages/sendAgentChatMessage in
// marketing.ts) — as of 2026-11-13, each mode tab is its OWN separate
// thread (both what's shown and what Claude sees as context), not one
// mixed conversation across every content type — see the big comment block
// above ChatMode in marketing.ts for the full reasoning and for how "Clear
// thread" works without ever deleting anything. Scan My Photos reuses the exact
// same scanAgentDrivePhotos/scanAgentLibraryPhotos/addPhotoPostsToBatch this
// app's calendar-tab PhotoScanPanel already uses, just logged into the
// thread via logPhotoScanToChat instead of a separate panel. Carousel mode
// is shown but disabled — blocked on Mike sending a brand/template
// direction, see individual-posts-hub-scoping.md.
// ============================================================================

// "post" relabeled "Idea Factory" 2026-11-14 per Mike: "this section should
// be to get marketing ideas... a think tank of ideas where they can tap
// into our brains and get something to create... rename this section not
// social posts, but Idea Factory." "reels" added the same day as a brand
// new tab — see buildChatSystemPrompt in marketing.ts for what each mode
// actually does.
// What each Content Creator tab makes, shown under the tab strip.
const CHAT_MODE_HINTS: Record<ChatMode | "carousel", string> = {
  photo_scan: "Pick a photo from your Media Library and get a ready-to-post caption written from what's in it.",
  reels: "Pick a video from your Media Library and get a Reel caption and on-screen text written from what happens in it.",
  carousel: "Pick a few photos and a topic, and get a swipeable multi-slide post.",
  email: "Choose one of the four email types, or describe your own.",
  video_script: "Say what the video is about and get a script to film.",
  post: "A think tank: brainstorm marketing ideas before you make anything.",
};

const CHAT_MODE_LABELS: Record<ChatMode, string> = {
  post: "Idea Factory",
  email: "Email",
  video_script: "Video script",
  reels: "Reels",
  photo_scan: "Scan my photos",
};

function ChatMessageBubble({ msg, agentId, onSaved }: { msg: ChatMessageRow; agentId: string; onSaved: () => void }) {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Copy (2026-11-17) — see FormattedContent/copyFormattedContent above for
  // the real fix (real bold/dividers instead of literal "**"/"---"); this
  // is just the button + its own transient "Copied!" feedback, same pattern
  // as the bio writer's Copy button in voice.tsx.
  const [copied, setCopied] = useState(false);
  async function handleCopy() {
    try {
      await copyFormattedContent(msg.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard access can be denied/unavailable in some embedded
      // contexts — silently do nothing rather than throw a scary error for
      // what's just a convenience button.
    }
  }
  const isAssistant = msg.role === "assistant";
  const meta = (msg.metadata ?? {}) as {
    thumbnailUrl?: string;
    source?: "drive" | "library";
    sourceId?: string;
    textOverlaySuggestions?: string;
    // Added 2026-11-14 for "Scan my videos" (Reels tab) — see
    // logPhotoScanToChat in marketing.ts.
    mediaType?: "photo" | "video";
    mediaUrl?: string;
  };
  // Was `msg.mode === "photo_scan"` — widened 2026-11-14 so a video scanned
  // from the REELS tab (mode "reels", so it logs into that tab's own
  // thread, not photo_scan's) still takes this same "attach the real
  // scanned media" save path instead of falling into the plain
  // saveChatMessageAsPost branch below, which has no idea this message
  // came with a photo/video attached and would save a bare, medialess
  // post. Detecting by metadata instead of mode covers both cases.
  const isMediaScan = !!(meta.source && meta.sourceId);
  // Parsed back out here only to hand to addPhotoPostsToBatch below so the
  // suggestions survive onto the post itself (PostMetadata.text_overlay_
  // suggestions) — the actual "Add text" tool no longer lives on this bubble
  // (2026-11-06, see TextOverlayEditor): it's reachable from the Content
  // Calendar once this is saved as a post, per Mike: "take it out of the
  // media library... it should be done right inside the content calendar."
  let overlaySuggestions: string[] = [];
  try {
    const parsed = meta.textOverlaySuggestions ? JSON.parse(meta.textOverlaySuggestions) : [];
    if (Array.isArray(parsed)) overlaySuggestions = parsed.filter((s): s is string => typeof s === "string");
  } catch {
    // Old messages logged before this field existed, or anything malformed
    // — just carry over no suggestions rather than breaking the bubble.
  }

  async function saveAsPost() {
    setSaving(true);
    setError(null);
    try {
      if (isMediaScan && meta.source && meta.sourceId) {
        await addPhotoPostsToBatch({
          data: {
            agentId,
            month: new Date().toISOString().slice(0, 7),
            items: [
              {
                title: msg.content.slice(0, 60),
                content: msg.content,
                source: meta.source,
                sourceId: meta.sourceId,
                thumbnailUrl: meta.thumbnailUrl ?? "",
                textOverlaySuggestions: overlaySuggestions,
                mediaType: meta.mediaType,
                mediaUrl: meta.mediaUrl,
              },
            ],
          },
        });
      } else {
        await saveChatMessageAsPost({
          data: {
            agentId,
            messageId: msg.id,
            contentType:
              msg.mode === "email" ? "email" : msg.mode === "video_script" || msg.mode === "reels" ? "video" : "post",
          },
        });
      }
      setSaved(true);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={`flex ${isAssistant ? "justify-start" : "justify-end"}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
          isAssistant ? "border border-border bg-glass" : "bg-primary text-primary-foreground"
        }`}
      >
        {meta.thumbnailUrl && (
          <div className="mb-2 overflow-hidden rounded-xl bg-muted">
            <img src={meta.thumbnailUrl} alt="" className="max-h-64 w-full object-contain" />
          </div>
        )}
        {(() => {
          let photos: EmailPhoto[] = [];
          if (isAssistant && msg.metadata?.["email_photos"]) {
            try { photos = JSON.parse(msg.metadata["email_photos"]); } catch { /* Older messages have no photos. */ }
          }
          const placed = photosByLine(msg.content.split("\n"), photos);
          const inline = new Set([...placed.values()].flat().map((p) => p.id));
          const rest = photos.filter((p) => !inline.has(p.id));
          return (
            <>
              <FormattedContent content={msg.content} className="whitespace-pre-wrap" photos={photos} />
              {rest.length > 0 && (
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  {rest.map((photo) => (
                    <div key={photo.id}>
                      <img src={photo.url} alt={photo.credit ?? "Local place"} loading="lazy" className="aspect-[4/3] w-full rounded-xl object-contain" />
                      <EmailPhotoCredit photo={photo} />
                    </div>
                  ))}
                </div>
              )}
            </>
          );
        })()}
        {isAssistant && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {/* Copy (2026-11-17) — per Mike: "we need the scripts to be
            formatted so we can copy and paste them into a word document."
            Writes real bold/paragraph formatting to the clipboard (see
            copyFormattedContent above), not just the raw markdown text a
            manual selection would otherwise carry into Word. */}
            <Button variant="secondary" onClick={handleCopy}>
              {copied ? "Copied!" : "Copy"}
            </Button>
            {!saved ? (
              <Button variant="secondary" onClick={saveAsPost} disabled={saving}>
                {saving ? "Saving…" : "Save as draft post"}
              </Button>
            ) : (
              <span className="text-xs font-semibold text-primary">
                {/* Updated 2026-12-01 — the suggested on-screen text now
                    gets placed on the video/photo automatically (see
                    TextOverlayEditor's auto-seed effects above), so this no
                    longer asks the agent to add it themselves — just to go
                    see/tweak what's already there. */}
                Saved — open it from the Content Calendar below to see the suggested text already on it
              </span>
            )}
          </div>
        )}
        {error && <p className="mt-1 text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{error}</p>}
      </div>
    </div>
  );
}

// Samples a handful of frames from a video URL entirely client-side — no
// library, same no-dependency approach as resizeImage/compositeTextOnPhoto
// above. Added 2026-11-14 for "Scan my videos": Claude's vision API reads
// images, not video directly (confirmed against Anthropic's own docs —
// "Claude doesn't natively process video as a single object yet... sample
// frames yourself and send them as a sequence of static images"), and this
// Cloudflare-hosted server has no video decoder of its own to do that
// sampling server-side (same reason Reel renders go through Shotstack
// instead of being encoded here) — so the browser, which can already decode
// and seek video for playback, does it instead. Skips the very start/end of
// the clip (some encoders give a black or not-yet-decoded frame right at
// 0:00) by sampling evenly between 8% and 92% of the duration. crossOrigin
// = "anonymous" matches compositeTextOnPhoto's existing pattern for the
// same Supabase Storage bucket, so canvas doesn't treat this as tainted.
async function extractVideoFrames(url: string, frameCount = 5): Promise<string[]> {
  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.muted = true;
  video.preload = "auto";
  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error("Couldn't load this video to look at it — the file may be unreadable."));
    video.src = url;
  });
  const duration = video.duration || 0;
  if (!duration || !Number.isFinite(duration)) {
    throw new Error("Couldn't read this video's length — it may still be processing or the file is corrupt.");
  }
  // Sound decodes but the picture doesn't (iPhone HDR .MOV in Chrome).
  if (!video.videoWidth || !video.videoHeight) throw new Error(UNREADABLE_VIDEO_MESSAGE);

  const maxEdge = 960; // plenty for a vision caption, keeps the payload small across several frames
  const scale = Math.min(1, maxEdge / Math.max(video.videoWidth || maxEdge, video.videoHeight || maxEdge));
  const width = Math.max(1, Math.round((video.videoWidth || maxEdge) * scale));
  const height = Math.max(1, Math.round((video.videoHeight || maxEdge) * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't prepare this video's frames to look at.");

  // A tiny copy of each frame, only to tell a real picture from a blank one.
  const probe = document.createElement("canvas");
  probe.width = 32;
  probe.height = 32;
  const probeCtx = probe.getContext("2d", { willReadFrequently: true });

  const frames: string[] = [];
  for (let i = 0; i < frameCount; i++) {
    const pct = frameCount === 1 ? 0.5 : 0.08 + (i / (frameCount - 1)) * 0.84;
    const t = Math.min(duration - 0.05, Math.max(0, duration * pct));
    await new Promise<void>((resolve) => {
      const onSeeked = () => {
        video.removeEventListener("seeked", onSeeked);
        resolve();
      };
      video.addEventListener("seeked", onSeeked);
      video.currentTime = t;
    });
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(video, 0, 0, width, height);
    if (probeCtx) {
      let blank = false;
      try {
        probeCtx.clearRect(0, 0, 32, 32);
        probeCtx.drawImage(canvas, 0, 0, 32, 32);
        blank = isBlankFrame(probeCtx.getImageData(0, 0, 32, 32).data);
      } catch {
        // tainted canvas: the toDataURL below reports it
      }
      if (blank) continue;
    }
    // toDataURL throws SecurityError on a tainted canvas (crossOrigin
    // mismatch/missing CORS headers on the source) — surface that plainly
    // rather than a generic failure, since the fix is on the storage side,
    // not anything the person scanning can do.
    let dataUrl: string;
    try {
      dataUrl = canvas.toDataURL("image/jpeg", 0.8);
    } catch {
      throw new Error("Couldn't read this video's frames (a browser security restriction) — try re-uploading it.");
    }
    frames.push(dataUrl.replace(/^data:image\/jpeg;base64,/, ""));
  }
  // Every sampled frame was blank: nothing a caption could honestly be written from.
  if (!frames.length) throw new Error(UNREADABLE_VIDEO_MESSAGE);
  return frames;
}

// ADDED 2026-12-07 for "Rescan all clips" (see that button in
// TextOverlayEditor) — a photo clip's single "frame" for the multi-clip
// sequence vision call. Same scaling/encoding as extractVideoFrames above
// (960px max edge, JPEG, base64 with no "data:" prefix) so a photo clip and
// a video clip look the same to the caption call either way.
async function imageUrlToFrame(url: string): Promise<string> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Couldn't load this photo to look at it."));
    img.src = url;
  });
  const maxEdge = 960;
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth || maxEdge, img.naturalHeight || maxEdge));
  const width = Math.max(1, Math.round((img.naturalWidth || maxEdge) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || maxEdge) * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't prepare this photo to look at.");
  ctx.drawImage(img, 0, 0, width, height);
  let dataUrl: string;
  try {
    dataUrl = canvas.toDataURL("image/jpeg", 0.8);
  } catch {
    throw new Error("Couldn't read this photo (a browser security restriction) — try re-uploading it.");
  }
  return dataUrl.replace(/^data:image\/jpeg;base64,/, "");
}

// Carousel Creator (2026-12-06) — per individual-posts-hub-scoping.md
// (prepared 2026-09-21, both formats confirmed 2026-12-01). Deliberately
// NOT built on gpt-image-1/2 AI-generated backgrounds — both formats use
// the agent's own REAL photos, so this is just text generation
// (generateCarouselSlides in marketing.ts) plus the exact same client-side
// compositeTextOnPhoto engine the Reels text-overlay tool already uses —
// zero new per-image API cost, and the agent's brand kit (their own real
// photos) is already "on brand" by definition, no template needed.
const CAROUSEL_MULTI_MIN = 4;
const CAROUSEL_MULTI_MAX = 7;

function CarouselCreatorPanel({ agentId, onSaved }: { agentId: string; onSaved: () => void }) {
  const month = new Date().toISOString().slice(0, 7);
  const [quota, setQuota] = useState<{ used: number; limit: number; remaining: number } | null>(null);
  const [photos, setPhotos] = useState<MediaRow[] | null>(null);
  const [format, setFormat] = useState<"multi-photo" | "repeated-photo">("multi-photo");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [topic, setTopic] = useState("");
  const [overlayStyle, setOverlayStyle] = useState<TextOverlayStyle>("box");
  const [generating, setGenerating] = useState(false);
  const [compositing, setCompositing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [slides, setSlides] = useState<CarouselSlide[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    getCarouselQuota({ data: { agentId, month } })
      .then((q) => {
        if (!cancelled) setQuota(q);
      })
      .catch(() => {
        /* quota display is a nice-to-have — generate/save still enforce it server-side either way */
      });
    listMarketingMedia({ data: { agentId, status: "available" } })
      .then((rows) => {
        if (!cancelled) setPhotos(rows.filter((r) => r.media_type === "photo" && r.url && !hasTextAlready(r.url)));
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId]);

  function togglePhoto(id: string) {
    setSelectedIds((prev) => {
      if (format === "repeated-photo") return prev.includes(id) ? [] : [id];
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= CAROUSEL_MULTI_MAX) return prev;
      return [...prev, id];
    });
  }

  function switchFormat(f: "multi-photo" | "repeated-photo") {
    setFormat(f);
    setSelectedIds((prev) => (f === "repeated-photo" ? prev.slice(0, 1) : prev));
    setCaption("");
    setSlides(null);
    setSaved(false);
    setError(null);
  }

  async function handleGenerate() {
    if (!photos) return;
    const chosen = selectedIds
      .map((id) => photos.find((p) => p.id === id))
      .filter((p): p is MediaRow => Boolean(p?.url));
    if (format === "multi-photo" && chosen.length < CAROUSEL_MULTI_MIN) {
      setError(`Pick at least ${CAROUSEL_MULTI_MIN} photos for this format.`);
      return;
    }
    if (format === "repeated-photo" && chosen.length !== 1) {
      setError("Pick one photo for this format.");
      return;
    }
    setGenerating(true);
    setError(null);
    setSlides(null);
    setSaved(false);
    try {
      const result = await generateCarouselSlides({
        data: {
          agentId,
          month,
          format,
          topic,
          photos: chosen.map((p) => ({ url: p.url!, mediaId: p.id })),
          slideCount: format === "repeated-photo" ? 5 : undefined,
        },
      });
      setCaption(result.caption);
      setGenerating(false);
      setCompositing(true);
      // Composite each slide onto its real photo right here in the browser
      // — bottom-center placement, same safe-feeling default the Reels
      // text-overlay tool uses, then upload the FINISHED image (reusing the
      // existing signed-upload-URL pattern — no new Storage plumbing).
      const composed: CarouselSlide[] = [];
      for (let i = 0; i < result.slides.length; i++) {
        const photo = format === "multi-photo" ? chosen[i]! : chosen[0]!;
        const blob = await compositeTextOnPhoto(
          photo.url!,
          // widthPct: 92 — carousel captions are usually a short single
          // caption rather than a user-dragged block, so a wider default
          // wrap than the Reels-editor default (84) reads better here.
          [{ text: result.slides[i]!.text, xPct: 50, yPct: 85, fontScale: 1.1, widthPct: 92 }],
          overlayStyle,
          { aspect: CAROUSEL_ASPECT },
        );
        const { path, token } = await createMediaUploadUrl({
          data: { agentId, fileName: `carousel-slide-${i + 1}.jpg` },
        });
        const { error: uploadErr } = await supabase.storage.from("media").uploadToSignedUrl(path, token, blob);
        if (uploadErr) throw uploadErr;
        const { data: pub } = supabase.storage.from("media").getPublicUrl(path);
        composed.push({ text: result.slides[i]!.text, imageUrl: pub.publicUrl, mediaId: photo.id, style: overlayStyle });
      }
      setSlides(composed);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setGenerating(false);
      setCompositing(false);
    }
  }

  // Picking a style after the slides are built redraws them in that style,
  // so the preview always shows what will be saved.
  async function pickStyle(style: TextOverlayStyle) {
    setOverlayStyle(style);
    if (!slides || !slides.length || !photos) return;
    setCompositing(true);
    setError(null);
    try {
      const restyled: CarouselSlide[] = [];
      for (let i = 0; i < slides.length; i++) {
        const old = slides[i]!;
        const rawUrl = photos.find((p) => p.id === old.mediaId)?.url;
        if (!rawUrl) throw new Error("Couldn't find one of these photos anymore. Generate the carousel again.");
        const blob = await compositeTextOnPhoto(
          rawUrl,
          [{ text: old.text, xPct: 50, yPct: 85, fontScale: 1.1, widthPct: 92 }],
          style,
          { aspect: CAROUSEL_ASPECT },
        );
        const { path, token } = await createMediaUploadUrl({
          data: { agentId, fileName: `carousel-slide-${i + 1}.jpg` },
        });
        const { error: uploadErr } = await supabase.storage.from("media").uploadToSignedUrl(path, token, blob);
        if (uploadErr) throw uploadErr;
        const { data: pub } = supabase.storage.from("media").getPublicUrl(path);
        restyled.push({ ...old, imageUrl: pub.publicUrl, style });
      }
      setSlides(restyled);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCompositing(false);
    }
  }

  async function handleSave() {
    if (!slides || !slides.length) return;
    setSaving(true);
    setError(null);
    try {
      await saveCarouselPost({ data: { agentId, month, topic, caption, format, slides } });
      setSaved(true);
      setSlides(null);
      setSelectedIds([]);
      setTopic("");
      setCaption("");
      getCarouselQuota({ data: { agentId, month } })
        .then(setQuota)
        .catch(() => {});
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  const atLimit = quota ? quota.remaining <= 0 : false;

  return (
    <div className="mt-4 space-y-4 rounded-2xl border border-border bg-background/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          A multi-slide swipe post built from your own real photos — one photo per slide, or one photo repeated with
          changing text each slide.
        </p>
        {quota && (
          <p className="shrink-0 text-xs font-semibold text-muted-foreground">
            {quota.used} of {quota.limit} used this month
          </p>
        )}
      </div>

      {atLimit && !slides && !saved && (
        <p className="rounded-xl border border-border bg-glass p-3 text-xs text-muted-foreground">
          You've used this month's {quota!.limit} carousels already — more open up next month.
        </p>
      )}

      {saved && (
        <p className="text-sm font-semibold text-primary">
          Saved — open it from the Content Calendar below to review, approve, or flag it.
        </p>
      )}

      {!atLimit && !saved && (
        <>
          <div className="flex gap-1 rounded-full border border-border bg-glass p-1 w-fit">
            {(["multi-photo", "repeated-photo"] as const).map((f) => (
              <button
                key={f}
                onClick={() => switchFormat(f)}
                className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                  format === f ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {f === "multi-photo" ? "Multiple photos" : "One photo, repeated"}
              </button>
            ))}
          </div>

          <div>
            <span className="text-xs font-medium text-muted-foreground">
              {format === "multi-photo"
                ? `Pick ${CAROUSEL_MULTI_MIN}-${CAROUSEL_MULTI_MAX} photos, in the order you want them to appear`
                : "Pick one photo to repeat behind every slide"}
            </span>
            {photos === null ? (
              <p className="mt-2 text-sm text-muted-foreground">Loading your photos…</p>
            ) : photos.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">No available photos yet — add some in Media first.</p>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                {photos.map((p) => {
                  const idx = selectedIds.indexOf(p.id);
                  const selected = idx !== -1;
                  return (
                    <button
                      key={p.id}
                      onClick={() => togglePhoto(p.id)}
                      className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 transition-colors ${
                        selected ? "border-primary" : "border-transparent hover:border-border"
                      }`}
                    >
                      <img src={p.url ?? ""} alt="" className="size-full object-cover" />
                      {selected && format === "multi-photo" && (
                        <span className="absolute right-1 top-1 flex size-5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                          {idx + 1}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <label className="block">
            <span className="text-xs font-medium text-muted-foreground">Topic or angle</span>
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={format === "multi-photo" ? "Our top 5 moving tips" : "Why staging matters"}
              className="mt-1 w-full rounded-xl border border-border bg-background/60 px-3 py-2 text-sm outline-none ring-ring transition focus:ring-2"
            />
          </label>

          <div>
            <span className="text-xs font-medium text-muted-foreground">Text style</span>
            <div className="mt-1.5 flex flex-wrap gap-1 rounded-full border border-border bg-glass p-1 w-fit">
              {OVERLAY_STYLES.map((s) => (
                <button
                  key={s}
                  onClick={() => void pickStyle(s)}
                  disabled={generating || compositing}
                  className={`rounded-full px-3 py-1 text-xs font-medium capitalize transition-colors disabled:opacity-60 ${
                    overlayStyle === s ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <Button onClick={handleGenerate} disabled={generating || compositing}>
            {generating
              ? "Writing your slides…"
              : compositing
                ? slides?.length
                  ? "Updating your slides…"
                  : "Building your slides…"
                : "Generate carousel"}
          </Button>
        </>
      )}

      {error && <p className="text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{error}</p>}

      {slides && slides.length > 0 && (
        <div className="space-y-3 rounded-2xl border border-border bg-glass p-4">
          <p className="text-sm font-semibold">Preview</p>
          <p className="text-sm text-muted-foreground">{caption}</p>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {slides.map((s, i) => (
              <div key={i} className="w-32 shrink-0 overflow-hidden rounded-xl border border-border bg-muted">
                <img src={s.imageUrl} alt={`Slide ${i + 1}`} className="aspect-[4/5] w-full object-contain" />
              </div>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <Button onClick={handleSave} disabled={saving || compositing}>
              {saving ? "Saving…" : "Save as draft post"}
            </Button>
            <button
              onClick={() => {
                setSlides(null);
                setCaption("");
              }}
              className="text-xs font-medium text-muted-foreground underline hover:text-foreground"
            >
              Discard and start over
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ChatHub({
  agentId,
  driveFolderId,
  onSavedPost,
}: {
  agentId: string;
  driveFolderId: string | null;
  onSavedPost: () => void;
}) {
  const [mode, setMode] = useState<ChatMode>("photo_scan");
  const [messages, setMessages] = useState<ChatMessageRow[] | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [scanning, setScanning] = useState(false);
  // "Scan my videos" on the Reels tab (2026-11-14) — separate from
  // `scanning` above since the two buttons can't both be visible at once
  // today, but keeping them distinct avoids one spinner label lying about
  // which thing is actually running if that ever changes.
  const [scanningVideos, setScanningVideos] = useState(false);
  const [scanProgress, setScanProgress] = useState<string | null>(null);
  // Quick-pick template emails (2026-12-10), Email tab only — see
  // generateTemplateEmail in marketing.ts. `generatingTemplate` tracks which
  // of the three one-click templates is in flight (so only that one button
  // shows a spinner label); News Reaction needs an actual topic from the
  // person first, so clicking it just "arms" the normal chat input instead
  // of firing immediately — the next Send routes through
  // generateTemplateEmail with that typed topic rather than the free-form
  // sendAgentChatMessage path, then disarms itself.
  const [generatingTemplate, setGeneratingTemplate] = useState<
    "local_letter" | "holiday_greeting" | "market_update" | null
  >(null);
  // Email offers five choices: the four monthly templates plus Custom.
  type EmailChoice = "local_letter" | "holiday_greeting" | "market_update" | "news_reaction" | "custom";
  const [emailChoice, setEmailChoice] = useState<EmailChoice | null>(null);
  const [emailAccess, setEmailAccess] = useState<{ templates: boolean; holiday: string | null } | null>(null);
  const newsReactionArmed = mode === "email" && emailChoice === "news_reaction";
  useEffect(() => {
    let cancelled = false;
    setEmailChoice(null);
    setEmailAccess(null);
    getEmailTemplateAccess({ data: { agentId } })
      .then((a) => {
        if (cancelled) return;
        setEmailAccess(a);
        if (!a.templates) setEmailChoice("custom");
      })
      .catch(() => {
        if (!cancelled) setEmailAccess({ templates: true, holiday: null });
      });
    return () => {
      cancelled = true;
    };
  }, [agentId]);
  const [error, setError] = useState<string | null>(null);
  // Two-step inline confirm for "Clear thread" rather than a browser
  // confirm() popup, matching this app's own style elsewhere — not gated
  // behind typing a name the way Reset Database is, since nothing here is
  // actually destructive (see clearAgentChatThread in marketing.ts).
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  // Carousel Creator (2026-12-06) — unlike every other tab here, Carousel
  // isn't a chat thread at all (no topic fits a back-and-forth conversation
  // the way "write me a post" does — it's pick photos, pick a topic,
  // generate, save), so it gets its own panel instead of plugging into the
  // agent_chat_messages thread machinery above. Kept as a separate boolean
  // rather than adding "carousel" to ChatMode so none of that machinery
  // (loadMessages, send, clearThread) needs to know this tab exists.
  const [showCarousel, setShowCarousel] = useState(false);

  // Scoped to the active mode (2026-11-13) — switching tabs now loads THAT
  // tab's own thread, not a shared one across every mode.
  function loadMessages() {
    listAgentChatMessages({ data: { agentId, mode } })
      .then((m) => setMessages(m))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }

  useEffect(() => {
    setMessages(null);
    setConfirmingClear(false);
    // Whatever was half-typed for the old tab shouldn't bleed into the new
    // one (2026-11-14) — each mode is its own thread, so its draft box
    // starts blank too.
    setDraft("");
    setError(null);
    setEmailChoice((c) => (emailAccess?.templates === false ? "custom" : c === "news_reaction" ? null : c));
    loadMessages();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId, mode]);

  async function clearThread() {
    setClearing(true);
    setError(null);
    try {
      await clearAgentChatThread({ data: { agentId, mode } });
      setConfirmingClear(false);
      loadMessages();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setClearing(false);
    }
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function send() {
    const text = draft.trim();
    if (!text && !newsReactionArmed) return;
    setSending(true);
    setError(null);
    setDraft("");
    try {
      if (newsReactionArmed) {
        // Armed by the "News Reaction" quick-pick button below — this Send
        // carries the typed headline/topic into the structured master
        // prompt instead of the generic free-form email chat.
        await generateTemplateEmail({
          data: { agentId, template: "news_reaction", ...(text ? { topic: text } : {}) },
        });
        setEmailChoice("custom");
      } else {
        await sendAgentChatMessage({ data: { agentId, mode, message: text } });
      }
      loadMessages();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  }

  // The three quick-pick templates that need nothing beyond a click — no
  // extra input to collect first, unlike News Reaction above.
  async function runTemplate(template: "local_letter" | "holiday_greeting" | "market_update") {
    setGeneratingTemplate(template);
    setError(null);
    try {
      await generateTemplateEmail({ data: { agentId, template } });
      setEmailChoice("custom");
      loadMessages();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setGeneratingTemplate(null);
    }
  }

  // Content Creator scans only what the agent picked in CreatorMediaPicker,
  // never a random batch (Mike 2026-12-13).
  async function loadLibraryPicks(kind: "photo" | "video"): Promise<CreatorMediaItem[]> {
    const rows = await listCreatorMedia({ data: { agentId } });
    return rows
      .filter((m) => m.url && m.media_type === kind)
      .map((m) => ({
        id: m.id,
        source: "library" as const,
        isVideo: kind === "video",
        previewUrl: kind === "video" ? m.thumbnail_url : m.url,
        fileUrl: m.url,
        note: m.notes,
        inDraft: m.inDraft,
      }));
  }

  async function loadDrivePicks(): Promise<CreatorMediaItem[]> {
    const res = await listAgentDriveMedia({ data: { agentId, status: "available" } });
    const photos = res.files.filter((f) => !f.isVideo);
    const thumbs = photos.length
      ? await getDriveThumbnails({ data: { agentId, fileIds: photos.map((f) => f.id) } })
          .then((r) => r.thumbnails)
          .catch(() => ({}) as Record<string, string | null>)
      : {};
    return photos.map((f) => ({
      id: f.id,
      source: "drive" as const,
      isVideo: false,
      previewUrl: thumbs[f.id] ?? null,
      fileUrl: null,
      note: f.name,
    }));
  }

  function missedNote(picked: number, done: number, noun: string) {
    const missed = picked - done;
    if (missed <= 0) return null;
    return missed === picked
      ? `Couldn't read ${picked === 1 ? `that ${noun}` : `those ${noun}s`}. Try again, or pick a different one.`
      : `Couldn't read ${missed} of your ${picked} ${noun}s. The rest are below.`;
  }

  async function scanPhotos(picks: CreatorMediaItem[]) {
    const first = picks[0];
    if (!first) return;
    const ids = picks.map((p) => p.id);
    setScanning(true);
    setScanProgress(ids.length === 1 ? "Looking at your photo…" : `Looking at ${ids.length} photos…`);
    setError(null);
    try {
      const res =
        first.source === "drive" && driveFolderId
          ? await scanAgentDrivePhotos({
              data: { agentId, folderId: driveFolderId, maxPhotos: ids.length, onlyFileIds: ids },
            })
          : await scanAgentLibraryPhotos({ data: { agentId, maxPhotos: ids.length, onlyFileIds: ids } });
      for (const s of res.suggestions) {
        await logPhotoScanToChat({
          data: {
            agentId,
            suggestedPost: s.suggestedPost,
            source: s.source,
            sourceId: s.fileId,
            thumbnailUrl: s.thumbnailUrl,
            fileName: s.fileName,
            textOverlaySuggestions: s.textOverlaySuggestions,
          },
        });
      }
      setError(missedNote(ids.length, res.suggestions.length, "photo"));
      if (res.suggestions.length) loadMessages();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setScanning(false);
      setScanProgress(null);
    }
  }

  // Frames are pulled out in the browser (extractVideoFrames): the writing
  // service reads images, not video. One video failing doesn't stop the rest.
  async function scanVideos(picks: CreatorMediaItem[]) {
    setScanningVideos(true);
    setError(null);
    let done = 0;
    try {
      for (const [i, v] of picks.entries()) {
        if (!v.fileUrl) continue;
        setScanProgress(picks.length === 1 ? "Watching your video…" : `Watching video ${i + 1} of ${picks.length}…`);
        try {
          const frames = await extractVideoFrames(v.fileUrl, 5);
          const caption = await captionVideoFrames({ data: { agentId, frames, mediaId: v.id } });
          await logPhotoScanToChat({
            data: {
              agentId,
              mode: "reels",
              suggestedPost: caption.suggestedPost,
              source: "library",
              sourceId: v.id,
              thumbnailUrl: `data:image/jpeg;base64,${frames[0]}`,
              fileName: v.id,
              textOverlaySuggestions: caption.textOverlaySuggestions,
              mediaType: "video",
              mediaUrl: v.fileUrl,
            },
          });
          done++;
        } catch {
          // counted as missed below
        }
      }
      setError(missedNote(picks.length, done, "video"));
      if (done) loadMessages();
    } finally {
      setScanningVideos(false);
      setScanProgress(null);
    }
  }

  return (
    <Card>
      {/* Renamed 2026-09-23 per Mike: "instead of Your Marketing Dude should
          say What Kind Of Content Do You Want To Create?" */}
      <h3 className="font-display text-sm font-semibold">What Kind Of Content Do You Want To Create?</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Make one piece at a time, written in your voice. Pick a tab, then pick the photo or video you want it built
        from. Everything here is a draft until you save it as a post.
      </p>

      {/* REDESIGNED 2026-11-15 per Mike, off a screenshot of this wrapping
          into several uneven pill rows on mobile: "The buttons and options
          are all over the place the UI needs to be extremely simple to
          use... How would you lay out this section?" Previously a
          flex-wrap pill list that broke across 2-4 rows depending on screen
          width, with "Clear thread" squeezed into whatever space was left
          on the first row. Now: one single-row, horizontally-scrollable
          pill strip (the standard mobile pattern for "more tabs than fit" —
          swipe instead of wrap) on every breakpoint, with "Clear thread"
          moved to its own tidy row underneath instead of competing for
          space with the tabs. */}
      <div
        role="tablist"
        aria-label="Content type"
        className="mt-4 flex items-center gap-1 overflow-x-auto rounded-full border border-border bg-glass p-1 [&::-webkit-scrollbar]:hidden"
        style={{ scrollbarWidth: "none" }}
      >
        {/* Media-first tabs lead; Idea Factory sits last as the least used
            (Mike 2026-12-13). Carousel is its own panel, not a chat thread. */}
        {(["photo_scan", "reels", "carousel", "email", "video_script", "post"] as const).map((m) => {
          const active = m === "carousel" ? showCarousel : !showCarousel && mode === m;
          return (
            <button
              key={m}
              role="tab"
              aria-selected={active}
              onClick={() => {
                if (m === "carousel") {
                  setShowCarousel(true);
                } else {
                  setShowCarousel(false);
                  setMode(m);
                }
              }}
              className={`shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                active ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {m === "carousel" ? "Carousel" : CHAT_MODE_LABELS[m]}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">{CHAT_MODE_HINTS[showCarousel ? "carousel" : mode]}</p>

      {showCarousel ? (
        <CarouselCreatorPanel agentId={agentId} onSaved={onSavedPost} />
      ) : (
        <>
          {(mode === "photo_scan" || mode === "reels") && (
            <CreatorMediaPicker
              key={`${agentId}-${mode}`}
              kind={mode === "reels" ? "video" : "photo"}
              loadLibrary={() => loadLibraryPicks(mode === "reels" ? "video" : "photo")}
              loadDrive={mode === "photo_scan" && driveFolderId ? loadDrivePicks : undefined}
              onScan={mode === "reels" ? scanVideos : scanPhotos}
              busy={scanning || scanningVideos}
              progress={scanProgress}
            />
          )}
          {error && (mode === "photo_scan" || mode === "reels") && (
            <p role="alert" className="mt-2 rounded-lg bg-destructive px-2 py-1 text-xs text-white">
              {error}
            </p>
          )}

          <div className="mt-4 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {mode === "photo_scan" ? "Your scanned photos" : mode === "reels" ? "Your Reels and ideas" : "Your drafts"}
            </span>
            {messages !== null &&
              messages.length > 0 &&
              (confirmingClear ? (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-muted-foreground">
                    Clear this {CHAT_MODE_LABELS[mode].toLowerCase()} thread?
                  </span>
                  <Button variant="danger" onClick={clearThread} disabled={clearing}>
                    {clearing ? "Clearing…" : "Yes, clear"}
                  </Button>
                  <button
                    onClick={() => setConfirmingClear(false)}
                    className="text-muted-foreground underline hover:text-foreground"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmingClear(true)}
                  title="Starts this thread fresh — nothing is ever deleted, your Marketing Dude still remembers everything"
                  className="text-xs font-medium text-muted-foreground underline hover:text-foreground"
                >
                  Clear thread
                </button>
              ))}
          </div>

          <div className="mt-2 max-h-[420px] min-h-[120px] space-y-3 overflow-y-auto rounded-2xl border border-border bg-background/40 p-4">
            {messages === null && <p className="text-sm text-muted-foreground">Loading your thread…</p>}
            {messages !== null && messages.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {mode === "photo_scan"
                  ? "Nothing scanned yet. Pick a photo above and your caption shows up here."
                  : mode === "reels"
                    ? "Nothing here yet. Pick a video above and your Reel shows up here."
                    : "Nothing here yet. Say what you want made below."}
              </p>
            )}
            {(messages ?? []).map((m) => (
              <ChatMessageBubble key={m.id} msg={m} agentId={agentId} onSaved={onSavedPost} />
            ))}
            <div ref={bottomRef} />
          </div>

          {error && mode !== "photo_scan" && mode !== "reels" && (
            <p role="alert" className="mt-2 rounded-lg bg-destructive px-2 py-1 text-xs text-white">
              {error}
            </p>
          )}

          {mode === "photo_scan" ? null : (
            <div className="mt-3 space-y-2">
              {/* Quick-pick template emails (2026-12-10) per Mike: "also for
                  the indivudal content section also make the email category
                  have a selection of one of these options, or type in their
                  own concept." Four master-prompt templates — three fire
                  immediately on click, News Reaction arms the input below
                  for a typed headline/topic instead (see send() above). The
                  plain free-form box underneath is untouched — "type their
                  own concept" still just works exactly as it did before. */}
              {mode === "email" && (
                <div className="rounded-xl border border-border bg-background/40 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    What kind of email?
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {(
                      [
                        {
                          id: "local_letter",
                          title: "The Local Letter",
                          blurb: "What's new and worth doing around town this month.",
                          template: true,
                        },
                        {
                          id: "holiday_greeting",
                          title: "Holiday Greeting",
                          blurb: emailAccess?.holiday
                            ? `A festive ${emailAccess.holiday} note of thanks.`
                            : "A festive note of thanks for this month's holiday.",
                          template: true,
                        },
                        {
                          id: "market_update",
                          title: "Market Update",
                          blurb: "The latest local numbers, explained like a friend would.",
                          template: true,
                        },
                        {
                          id: "news_reaction",
                          title: "News Reaction",
                          blurb: "What a big headline really means for homeowners.",
                          template: true,
                        },
                        {
                          id: "custom",
                          title: "Custom",
                          blurb: "Tell me what you want to create. Type it or talk it.",
                          template: false,
                        },
                      ] as { id: EmailChoice; title: string; blurb: string; template: boolean }[]
                    )
                      .filter((o) => !o.template || emailAccess?.templates !== false)
                      .map((o) => (
                        <button
                          key={o.id}
                          onClick={() => setEmailChoice(o.id)}
                          disabled={generatingTemplate !== null || sending}
                          aria-pressed={emailChoice === o.id}
                          className={`rounded-xl border px-3 py-2 text-left transition-colors disabled:opacity-60 ${
                            emailChoice === o.id
                              ? "border-primary bg-primary/10"
                              : "border-border bg-glass hover:bg-secondary"
                          }`}
                        >
                          <span className="block text-sm font-semibold">{o.title}</span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">{o.blurb}</span>
                        </button>
                      ))}
                  </div>
                  {emailAccess?.templates === false && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      The four ready-made emails are written for realtors and lenders. Custom writes any email in your
                      voice.
                    </p>
                  )}
                  {(emailChoice === "local_letter" ||
                    emailChoice === "holiday_greeting" ||
                    emailChoice === "market_update") && (
                    <div className="mt-3">
                      <Button onClick={() => runTemplate(emailChoice)} disabled={generatingTemplate !== null}>
                        {generatingTemplate !== null ? "Writing… this can take a minute" : "Write this email"}
                      </Button>
                    </div>
                  )}
                </div>
              )}
              {(mode !== "email" || emailChoice === "custom" || emailChoice === "news_reaction") && (
                <>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {newsReactionArmed
                    ? "The headline or topic (leave empty and I'll pick this week's biggest story)"
                    : mode === "email"
                      ? "What's the point of this email?"
                      : mode === "video_script"
                        ? "What's the video about"
                        : mode === "reels"
                          ? "No video yet? Ask for reel ideas…"
                          : "What's on your mind"}
                </span>
                <MicButton value={draft} onChange={setDraft} />
              </div>
              <AutoResizeTextarea
                value={draft}
                onChange={setDraft}
                minHeightPx={60}
                placeholder={
                  newsReactionArmed
                    ? "Paste or describe the headline — e.g. the Fed just cut interest rates…"
                    : mode === "email"
                      ? "Tell me what you want to create, or what to change in the draft above…"
                      : "Talk to your Marketing Dude…"
                }
                className="min-h-[60px] w-full rounded-xl border border-border bg-glass px-3 py-2 text-sm outline-none"
              />
              <Button onClick={send} disabled={sending || (!draft.trim() && !newsReactionArmed)}>
                {sending ? "Writing…" : newsReactionArmed ? "Write News Reaction" : "Send"}
              </Button>
                </>
              )}
            </div>
          )}
        </>
      )}
    </Card>
  );
}

// Multi-photo attachments for EMAILS — added 2026-09-21 per Mike: "Emails
// should have the ability to include up to 3 photos from any combination.
// Those images would come with publishing instructions." Posts keep the
// single-photo picker in PostCard just below (openPicker/pickMedia/etc.),
// since a post only ever needs one photo — this is a separate flow just for
// emails, which can hold up to three at once, from any mix of sources, each
// with its own note for whoever actually publishes the email. Every add/
// edit/remove below calls one of the addEmailPhotoFrom.../
// updateEmailPhotoInstructions/removeEmailPhoto functions in marketing.ts,
// which re-save the post's metadata.email_photos array server-side.
//
// An email generated before this feature existed only has the old
// single-photo fields (media_url/drive_thumbnail_url/unsplash_photographer)
// — those still display read-only below as a "legacy" photo until removed,
// rather than being silently dropped or auto-migrated into the new array.
function EmailPhotosPanel({
  post,
  agentId,
  driveFolderId,
  onChanged,
}: {
  post: Post;
  agentId: string;
  driveFolderId: string | null;
  onChanged: () => void;
}) {
  // Kept in sync with MAX_EMAIL_PHOTOS in marketing.ts.
  const MAX_PHOTOS = 3;
  const photos = post.metadata?.email_photos ?? [];
  const legacyUrl = photos.length === 0 ? post.metadata?.media_url || post.metadata?.drive_thumbnail_url || null : null;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<"library" | "drive" | "local">("library");
  const [mediaOptions, setMediaOptions] = useState<MediaRow[] | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [driveOptions, setDriveOptions] = useState<DriveFile[] | null>(null);
  const [driveOptionsError, setDriveOptionsError] = useState<string | null>(null);
  const [driveThumbs, setDriveThumbs] = useState<Record<string, string | null>>({});
  const [failedDriveThumbs, setFailedDriveThumbs] = useState<Set<string>>(new Set());
  // Same as PostCard's failedLibraryThumbs (2026-09-30) — a plain <img>
  // with no onError just renders blank for a Library photo the browser
  // can't decode (almost always an iPhone HEIC photo), even though it's a
  // real, selectable photo. Tracks which ones failed so the grid can show
  // a clear placeholder instead of a blank box.
  const [failedLibraryThumbs, setFailedLibraryThumbs] = useState<Set<string>>(new Set());

  // Authenticated thumbnails for photos ALREADY ATTACHED to this email, not
  // just the picker grid (which openDriveTab below already covers) — same
  // fix, same reason as PostCard's equivalent effect: the raw drive.google.com
  // hotlink stored on each attached photo 403s now that folders are
  // privately shared. Added 2026-09-29.
  useEffect(() => {
    const ids = photos.filter((p) => p.source === "drive" && p.driveFileId).map((p) => p.driveFileId as string);
    const missing = ids.filter((id) => driveThumbs[id] === undefined);
    if (!missing.length) return;
    getDriveThumbnails({ data: { agentId, fileIds: missing } })
      .then((res) => setDriveThumbs((cur) => ({ ...cur, ...res.thumbnails })))
      .catch(() => {
        /* leave unset — falls back to the raw hotlink below */
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId, photos.map((p) => p.driveFileId).join(",")]);

  // Same fix as PostCard's openPicker (2026-09-29) — always refetch on open
  // instead of once-ever, and don't blank an already-loaded list to []
  // just because one refresh failed.
  //
  // REVERSED 2026-11-06 per Mike: this used to fetch every status so used
  // photos could show greyed out here instead of being hidden ("grey out
  // photos that are already be used or selected," 2026-09-29) — but living
  // with it, that made this picker noisy: "when a photo is used it should
  // not appear under this photo library at all, only in used... right now
  // all used photos are appearing making it harder to see which we used in
  // past." So this now asks for "available" only — a used photo simply
  // isn't offered here anymore, and the Media tab's own Used filter is the
  // one place to go look at past-used photos.
  async function openPicker() {
    setPickerOpen(true);
    setPickerTab("library");
    setError(null);
    setMediaError(null);
    try {
      setMediaOptions(await listMarketingMedia({ data: { agentId, status: "available" } }));
    } catch (e) {
      setMediaError(e instanceof Error ? e.message : String(e));
    }
  }

  // Same fix as PostCard's openDriveTab — always refetch, plus the real-
  // thumbnail batch fetch so Drive photos actually render here instead of
  // showing as empty/broken slots. status "all" (2026-09-29) so used Drive
  // files come back too, to grey out instead of hide.
  async function openDriveTab() {
    setPickerTab("drive");
    try {
      const res = await listAgentDriveMedia({ data: { agentId, status: "all" } });
      setDriveOptions(res.files);
      setDriveOptionsError(null);
      if (res.files.length) {
        getDriveThumbnails({ data: { agentId, fileIds: res.files.map((f) => f.id) } })
          .then((r) => setDriveThumbs((prev) => ({ ...prev, ...r.thumbnails })))
          .catch(() => {});
      }
    } catch (e) {
      setDriveOptions([]);
      setDriveOptionsError(e instanceof Error ? e.message : String(e));
    }
  }


  async function addFromLibrary(mediaId: string) {
    setBusy(true);
    setError(null);
    try {
      await addEmailPhotoFromLibrary({ data: { agentId, postId: post.id, mediaId } });
      setPickerOpen(false);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function addFromDrive(file: DriveFile) {
    setBusy(true);
    setError(null);
    try {
      await addEmailPhotoFromDrive({
        data: { agentId, postId: post.id, driveFileId: file.id, thumbnailUrl: file.thumbnailUrl },
      });
      setPickerOpen(false);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function addFromSearch(picked: LocalPhoto[]) {
    setBusy(true);
    setError(null);
    try {
      // One at a time: each add rewrites the email's whole photo list.
      for (const p of picked) {
      await addEmailPhotoFromSearch({
        data: {
          agentId,
          postId: post.id,
          photo: { url: p.url, sourceUrl: p.sourceUrl, credit: p.credit, license: p.license, licenseUrl: p.licenseUrl },
        },
      });
      }
      setPickerOpen(false);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function removePhoto(photoId: string) {
    setBusy(true);
    setError(null);
    try {
      await removeEmailPhoto({ data: { agentId, postId: post.id, photoId } });
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveInstructions(photoId: string) {
    const value = drafts[photoId];
    if (value === undefined) return;
    setBusy(true);
    setError(null);
    try {
      await updateEmailPhotoInstructions({
        data: { agentId, postId: post.id, photoId, publishingInstructions: value },
      });
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  // The text-overlay editor's entry point for this panel — pencil icon on
  // each tile, library-sourced photos/videos only (2026-11-06). Drive/
  // Unsplash-sourced items aren't offered here: compositeTextOnPhoto draws
  // the image onto a <canvas> client-side, which needs the source to allow
  // anonymous cross-origin reads, and a Drive hotlink generally doesn't —
  // same reason the tool was always Library-only even before this move.
  // Removes the old entry first, then adds the new one, so a panel already
  // at MAX_PHOTOS doesn't transiently exceed it mid-swap; carries the old
  // entry's publishing instructions over to the new one.
  const [editingPhotoId, setEditingPhotoId] = useState<string | null>(null);

  async function replacePhoto(old: EmailPhoto, result: { id: string; url: string }) {
    setBusy(true);
    setError(null);
    try {
      // Swapped in place on the server, which keeps the slot's spot and
      // instructions and remembers the clean original for the next edit.
      await addEmailPhotoFromLibrary({
        data: { agentId, postId: post.id, mediaId: result.id, textOfPhotoId: old.id },
      });
      setEditingPhotoId(null);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function removeLegacyPhoto() {
    setBusy(true);
    setError(null);
    try {
      await setPostMedia({ data: { agentId, postId: post.id, mediaId: null } });
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-3">
      {legacyUrl && (
        <div className="mb-3 rounded-2xl border border-border bg-muted p-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Photo (added before multi-photo support)
          </p>
          <div className="overflow-hidden rounded-xl border border-border">
            {post.metadata?.media_type === "video" ? (
              <video src={legacyUrl} controls className="max-h-56 w-full object-contain" />
            ) : (
              <img src={legacyUrl} alt="" className="max-h-56 w-full object-contain" />
            )}
          </div>
          {post.metadata?.unsplash_photographer && (
            <p className="mt-1 text-[11px] text-muted-foreground">
              Photo by {post.metadata.unsplash_photographer} on Unsplash
            </p>
          )}
          <button
            onClick={removeLegacyPhoto}
            disabled={busy}
            className="mt-2 text-xs font-semibold text-destructive hover:underline disabled:opacity-50"
          >
            Remove — I'll add new photos below instead
          </button>
        </div>
      )}

      {photos.length > 0 && (
        <div className="mb-3 grid gap-3 sm:grid-cols-3">
          {photos.map((p, photoIndex) => {
            const displayUrl = p.driveFileId ? (driveThumbs[p.driveFileId] ?? p.url) : p.url;
            const thisPhotoFailed = !!p.driveFileId && failedDriveThumbs.has(p.driveFileId);
            return (
              <div key={p.id} className="rounded-2xl border border-border bg-muted p-2">
                <div className="overflow-hidden rounded-xl border border-border">
                  {p.mediaType === "video" ? (
                    <video src={p.url} controls className="aspect-square w-full object-contain" />
                  ) : thisPhotoFailed ? (
                    <div className="flex aspect-square w-full flex-col items-center justify-center gap-1 p-2 text-center text-[10px] text-muted-foreground">
                      <span>Couldn't load this photo from Drive</span>
                    </div>
                  ) : (
                    <img
                      src={displayUrl}
                      alt=""
                      className="aspect-square w-full object-contain"
                      onError={() => p.driveFileId && setFailedDriveThumbs((s) => new Set(s).add(p.driveFileId!))}
                    />
                  )}
                </div>
                <p className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                  {p.source === "library" ? "Media Library" : p.source === "drive" ? "Google Drive" : p.source === "commons" ? "Free local photo" : p.source === "web" ? "Web photo · check rights" : "Stock photo"}
                </p>
                {p.source === "unsplash" && p.unsplashPhotographer && (
                  <p className="text-[10px] text-muted-foreground">
                    Photo by{" "}
                    <a
                      href={p.unsplashCreditUrl ?? "https://unsplash.com"}
                      target="_blank"
                      rel="noreferrer"
                      className="underline hover:text-foreground"
                    >
                      {p.unsplashPhotographer}
                    </a>{" "}
                    on Unsplash
                  </p>
                )}
                <EmailPhotoCredit photo={p} />
                <textarea
                  value={drafts[p.id] ?? p.publishingInstructions}
                  onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
                  onBlur={() => saveInstructions(p.id)}
                  placeholder="Publishing instructions (optional) — e.g. use as header image"
                  className="mt-2 min-h-[50px] w-full rounded-lg border border-border bg-glass px-2 py-1.5 text-xs outline-none"
                  disabled={busy}
                />
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {p.url && (
                      <button
                        onClick={() =>
                          downloadRemoteFile(
                            displayUrl ?? p.url!,
                            displayUrl?.startsWith("data:")
                              ? "photo.jpg"
                              : filenameFromTitle(
                                  post.title,
                                  p.url!,
                                  photos.length > 1 ? `${photoIndex + 1}` : undefined,
                                ),
                          )
                        }
                        className="text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:underline"
                      >
                        ⬇ Download
                      </button>
                    )}
                    {p.source === "library" && (
                      <button
                        onClick={() => setEditingPhotoId(p.id)}
                        disabled={busy}
                        className="text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:underline disabled:opacity-50"
                      >
                        ✏️ Add Text
                      </button>
                    )}
                  </div>
                  <button
                    onClick={() => removePhoto(p.id)}
                    disabled={busy}
                    className="text-[11px] font-semibold text-destructive hover:underline disabled:opacity-50"
                  >
                    Remove photo
                  </button>
                </div>
                {editingPhotoId === p.id && (
                  <TextEditorGate
                    agentId={agentId}
                    mediaUrl={p.url}
                    mediaType={p.mediaType === "video" ? "video" : "photo"}
                    saved={(p as Record<string, unknown>)["textSource"]}
                    suggestions={[]}
                    renderTarget={{ kind: "email", postId: post.id, photoId: p.id }}
                    onRendered={() => {
                      setEditingPhotoId(null);
                      onChanged();
                    }}
                    onClose={() => setEditingPhotoId(null)}
                    onReplaced={(result) => replacePhoto(p, result)}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {error && <p className="mb-2 text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{error}</p>}

      {photos.length < MAX_PHOTOS && (
        <Button variant="secondary" onClick={openPicker} disabled={busy}>
          {photos.length === 0 && !legacyUrl ? "Add photo" : "Add another photo"} ({photos.length}/{MAX_PHOTOS})
        </Button>
      )}

      {pickerOpen && (
        <div className="mt-3 rounded-2xl border border-border bg-background/40 p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold">Add a photo to this email</p>
            {/* Upgraded from a small muted text link to a real Button — per
                Mike: "When change photo is selected there's no way to close
                the photos" — a Close control that reads as decoration isn't
                a Close control (2026-09-29). */}
            <Button variant="secondary" onClick={() => setPickerOpen(false)}>
              Close
            </Button>
          </div>

          <div className="mt-3 flex flex-wrap gap-2 border-b border-border pb-3">
            <button
              onClick={() => setPickerTab("library")}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                pickerTab === "library"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              Media Library
            </button>
            {driveFolderId && (
              <button
                onClick={openDriveTab}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  pickerTab === "drive"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                Google Drive
              </button>
            )}
            <button
              onClick={() => setPickerTab("local")}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                pickerTab === "local"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              Local Photos
            </button>
          </div>

          {pickerTab === "library" && (
            <div className="mt-3">
              {mediaError && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-destructive/10 px-3 py-2">
                  <p className="text-xs rounded bg-destructive px-1.5 py-0.5 text-white">
                    Couldn't load your library — {mediaError}
                  </p>
                  <button onClick={openPicker} className="shrink-0 text-xs font-semibold text-primary hover:underline">
                    Retry
                  </button>
                </div>
              )}
              {mediaOptions === null && !mediaError && <p className="text-xs text-muted-foreground">Loading…</p>}
              {mediaOptions === null && mediaError && (
                <p className="text-xs text-muted-foreground">Nothing loaded yet — tap Retry above.</p>
              )}
              {mediaOptions !== null && mediaOptions.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  No photos or videos uploaded for this agent yet — add some on the Media tab.
                </p>
              )}
              {mediaOptions !== null && mediaOptions.length > 0 && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {/* Only "available" photos are fetched now (see openPicker
                      above) — a used photo never shows up here at all, per
                      Mike (2026-11-06). Still flags one already added to
                      this email, so it's not added twice by accident. */}
                  {mediaOptions.map((m) => {
                    const isSelected = photos.some((p) => p.source === "library" && p.url === m.url);
                    const badge = isSelected ? "Added" : null;
                    const failed = failedLibraryThumbs.has(m.id);
                    return (
                      <button
                        key={m.id}
                        onClick={() => addFromLibrary(m.id)}
                        disabled={busy}
                        className={`relative overflow-hidden rounded-xl border transition-colors disabled:opacity-50 ${
                          isSelected ? "border-primary" : "border-border hover:border-primary"
                        }`}
                      >
                        {m.media_type === "video" ? (
                          m.thumbnail_url ? (
                            <img src={m.thumbnail_url} alt="" className="aspect-square w-full object-cover" />
                          ) : m.url ? (
                            <video
                              src={m.url}
                              className="aspect-square w-full object-cover"
                              muted
                              playsInline
                              preload="metadata"
                            />
                          ) : (
                            <div className="flex aspect-square w-full items-center justify-center bg-muted text-[10px] text-muted-foreground">
                              video
                            </div>
                          )
                        ) : m.url && !failed ? (
                          <img
                            src={m.url}
                            alt={m.caption ?? ""}
                            className="aspect-square w-full object-cover"
                            onError={() => setFailedLibraryThumbs((s) => new Set(s).add(m.id))}
                          />
                        ) : (
                          <div className="flex aspect-square w-full flex-col items-center justify-center gap-1 bg-muted p-1 text-center text-[10px] text-muted-foreground">
                            <span>photo</span>
                            {m.caption && <span className="max-h-6 overflow-hidden">{m.caption}</span>}
                          </div>
                        )}
                        {badge && (
                          <span className="absolute bottom-1 left-1 rounded-full bg-background/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-foreground">
                            {badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {pickerTab === "drive" && (
            <div className="mt-3">
              {driveOptionsError && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-destructive/10 px-3 py-2">
                  <p className="text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{driveOptionsError}</p>
                  <button
                    onClick={openDriveTab}
                    className="shrink-0 text-xs font-semibold text-primary hover:underline"
                  >
                    Retry
                  </button>
                </div>
              )}
              {!driveOptionsError && driveOptions === null && <p className="text-xs text-muted-foreground">Loading…</p>}
              {!driveOptionsError && driveOptions !== null && driveOptions.length === 0 && (
                <p className="text-xs text-muted-foreground">No photos or videos found in this agent's Drive folder.</p>
              )}
              {driveOptions !== null && driveOptions.length > 0 && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {driveOptions.map((f) => {
                    const thumbSrc = driveThumbs[f.id] ?? f.thumbnailUrl;
                    const thumbFailed = failedDriveThumbs.has(f.id);
                    const isUsed = !!f.usedAt;
                    const isSelected = photos.some((p) => p.source === "drive" && p.driveFileId === f.id);
                    const badge = isSelected ? "Added" : isUsed ? "Used" : null;
                    return (
                      <button
                        key={f.id}
                        onClick={() => addFromDrive(f)}
                        disabled={busy}
                        className={`relative overflow-hidden rounded-xl border transition-colors disabled:opacity-50 ${
                          isSelected
                            ? "border-primary"
                            : isUsed
                              ? "border-border opacity-50 hover:opacity-80"
                              : "border-border hover:border-primary"
                        }`}
                      >
                        {f.isVideo ? (
                          <video src={thumbSrc} className="aspect-square w-full object-cover" />
                        ) : thumbFailed ? (
                          <div className="flex aspect-square w-full flex-col items-center justify-center gap-1 bg-muted p-1 text-center text-[10px] text-muted-foreground">
                            <span>photo</span>
                            <span className="max-h-6 overflow-hidden">{f.name}</span>
                          </div>
                        ) : (
                          <img
                            src={thumbSrc}
                            alt={f.name}
                            className="aspect-square w-full object-cover"
                            onError={() => setFailedDriveThumbs((s) => new Set(s).add(f.id))}
                          />
                        )}
                        {badge && (
                          <span className="absolute bottom-1 left-1 rounded-full bg-background/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-foreground">
                            {badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {pickerTab === "local" && (
            <LocalPhotoSearch
              search={(query) => searchEmailPhotos({ data: { agentId, postId: post.id, query } })}
              onPick={addFromSearch}
              slotsLeft={Math.max(0, MAX_PHOTOS - photos.length)}
              addedUrls={photos.map((p) => p.url)}
              busy={busy}
            />
          )}
        </div>
      )}
    </div>
  );
}

// Multi-photo attachments for REELS (Canva-linked posts) — added 2026-09-30
// per Mike: "Canva posts should have ability to add multiple posts to it
// since it's a reel." Near-identical structure to EmailPhotosPanel just
// above — same up-to-N-photos flow, same legacy-single-photo migration path
// — deliberately kept as its own component (rather than sharing one generic
// component) so each stays obviously correct on its own, same reasoning
// EmailPhotosPanel's own comment gives for not sharing logic across
// add/edit/remove calls. Two differences from Email's version: no Stock
// Photos/Unsplash tab (Reels only draw from this agent's own Media
// Library/Drive, per Mike's decision to keep Unsplash email-only), and a
// higher cap (MAX_PHOTOS = 6, vs. email's 3) since a Reel typically wants
// more source photos than a single email graphic.
//
// A Canva/Reel post generated before this feature existed only has the old
// single-photo fields (media_url/drive_thumbnail_url) — those still display
// read-only below as a "legacy" photo until removed, exactly like Email's
// own legacy-photo handling.
function ReelPhotosPanel({
  post,
  agentId,
  driveFolderId,
  onChanged,
}: {
  post: Post;
  agentId: string;
  driveFolderId: string | null;
  onChanged: () => void;
}) {
  // Kept in sync with MAX_REEL_PHOTOS in marketing.ts.
  const MAX_PHOTOS = 6;
  const photos = post.metadata?.reel_photos ?? [];
  const legacyUrl = photos.length === 0 ? post.metadata?.media_url || post.metadata?.drive_thumbnail_url || null : null;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<"library" | "drive">("library");
  const [mediaOptions, setMediaOptions] = useState<MediaRow[] | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [driveOptions, setDriveOptions] = useState<DriveFile[] | null>(null);
  const [driveOptionsError, setDriveOptionsError] = useState<string | null>(null);
  const [driveThumbs, setDriveThumbs] = useState<Record<string, string | null>>({});
  const [failedDriveThumbs, setFailedDriveThumbs] = useState<Set<string>>(new Set());
  const [failedLibraryThumbs, setFailedLibraryThumbs] = useState<Set<string>>(new Set());

  // Authenticated thumbnails for photos ALREADY ATTACHED to this Reel — same
  // fix, same reason as EmailPhotosPanel's equivalent effect.
  useEffect(() => {
    const ids = photos.filter((p) => p.source === "drive" && p.driveFileId).map((p) => p.driveFileId as string);
    const missing = ids.filter((id) => driveThumbs[id] === undefined);
    if (!missing.length) return;
    getDriveThumbnails({ data: { agentId, fileIds: missing } })
      .then((res) => setDriveThumbs((cur) => ({ ...cur, ...res.thumbnails })))
      .catch(() => {
        /* leave unset — falls back to the raw hotlink below */
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId, photos.map((p) => p.driveFileId).join(",")]);

  // "available" only (2026-11-06) — see EmailPhotosPanel's openPicker above
  // for why: a used photo shouldn't be offered in this picker at all anymore.
  async function openPicker() {
    setPickerOpen(true);
    setPickerTab("library");
    setError(null);
    setMediaError(null);
    try {
      setMediaOptions(await listMarketingMedia({ data: { agentId, status: "available" } }));
    } catch (e) {
      setMediaError(e instanceof Error ? e.message : String(e));
    }
  }

  async function openDriveTab() {
    setPickerTab("drive");
    try {
      const res = await listAgentDriveMedia({ data: { agentId, status: "all" } });
      setDriveOptions(res.files);
      setDriveOptionsError(null);
      if (res.files.length) {
        getDriveThumbnails({ data: { agentId, fileIds: res.files.map((f) => f.id) } })
          .then((r) => setDriveThumbs((prev) => ({ ...prev, ...r.thumbnails })))
          .catch(() => {});
      }
    } catch (e) {
      setDriveOptions([]);
      setDriveOptionsError(e instanceof Error ? e.message : String(e));
    }
  }

  async function addFromLibrary(mediaId: string) {
    setBusy(true);
    setError(null);
    try {
      await addReelPhotoFromLibrary({ data: { agentId, postId: post.id, mediaId } });
      setPickerOpen(false);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function addFromDrive(file: DriveFile) {
    setBusy(true);
    setError(null);
    try {
      await addReelPhotoFromDrive({
        data: { agentId, postId: post.id, driveFileId: file.id, thumbnailUrl: file.thumbnailUrl },
      });
      setPickerOpen(false);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function removePhoto(photoId: string) {
    setBusy(true);
    setError(null);
    try {
      await removeReelPhoto({ data: { agentId, postId: post.id, photoId } });
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveInstructions(photoId: string) {
    const value = drafts[photoId];
    if (value === undefined) return;
    setBusy(true);
    setError(null);
    try {
      await updateReelPhotoInstructions({
        data: { agentId, postId: post.id, photoId, publishingInstructions: value },
      });
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  // Same text-overlay entry point and library-only gating as
  // EmailPhotosPanel's equivalent above — see its comment for why.
  const [editingPhotoId, setEditingPhotoId] = useState<string | null>(null);

  async function replacePhoto(old: ReelPhoto, result: { id: string; url: string }) {
    setBusy(true);
    setError(null);
    try {
      // Swapped in place on the server, which keeps the slot's spot and
      // instructions and remembers the clean original for the next edit.
      await addReelPhotoFromLibrary({
        data: { agentId, postId: post.id, mediaId: result.id, textOfPhotoId: old.id },
      });
      setEditingPhotoId(null);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function removeLegacyPhoto() {
    setBusy(true);
    setError(null);
    try {
      await setPostMedia({ data: { agentId, postId: post.id, mediaId: null } });
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-3">
      {legacyUrl && (
        <div className="mb-3 rounded-2xl border border-border bg-muted p-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Photo (added before multi-photo support)
          </p>
          <div className="overflow-hidden rounded-xl border border-border">
            {post.metadata?.media_type === "video" ? (
              <video src={legacyUrl} controls className="max-h-56 w-full object-contain" />
            ) : (
              <img src={legacyUrl} alt="" className="max-h-56 w-full object-contain" />
            )}
          </div>
          <button
            onClick={removeLegacyPhoto}
            disabled={busy}
            className="mt-2 text-xs font-semibold text-destructive hover:underline disabled:opacity-50"
          >
            Remove — I'll add new photos below instead
          </button>
        </div>
      )}

      {photos.length > 0 && (
        <div className="mb-3 grid gap-3 sm:grid-cols-3">
          {photos.map((p, photoIndex) => {
            const displayUrl = p.driveFileId ? (driveThumbs[p.driveFileId] ?? p.url) : p.url;
            const thisPhotoFailed = !!p.driveFileId && failedDriveThumbs.has(p.driveFileId);
            const libraryFailed = p.source === "library" && failedLibraryThumbs.has(p.id);
            return (
              <div key={p.id} className="rounded-2xl border border-border bg-muted p-2">
                <div className="overflow-hidden rounded-xl border border-border">
                  {p.mediaType === "video" ? (
                    <video src={p.url} controls className="aspect-square w-full object-contain" />
                  ) : thisPhotoFailed ? (
                    <div className="flex aspect-square w-full flex-col items-center justify-center gap-1 p-2 text-center text-[10px] text-muted-foreground">
                      <span>Couldn't load this photo from Drive</span>
                    </div>
                  ) : libraryFailed ? (
                    <div className="flex aspect-square w-full flex-col items-center justify-center gap-1 p-2 text-center text-[10px] text-muted-foreground">
                      <span>Couldn't preview this photo</span>
                    </div>
                  ) : (
                    <img
                      src={displayUrl}
                      alt=""
                      className="aspect-square w-full object-contain"
                      onError={() => {
                        if (p.driveFileId) setFailedDriveThumbs((s) => new Set(s).add(p.driveFileId!));
                        else setFailedLibraryThumbs((s) => new Set(s).add(p.id));
                      }}
                    />
                  )}
                </div>
                <p className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                  {p.source === "library" ? "Media Library" : "Google Drive"}
                </p>
                <textarea
                  value={drafts[p.id] ?? p.publishingInstructions}
                  onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
                  onBlur={() => saveInstructions(p.id)}
                  placeholder="Publishing instructions (optional) — e.g. use as slide 2"
                  className="mt-2 min-h-[50px] w-full rounded-lg border border-border bg-glass px-2 py-1.5 text-xs outline-none"
                  disabled={busy}
                />
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {p.url && (
                      <button
                        onClick={() =>
                          downloadRemoteFile(
                            displayUrl ?? p.url!,
                            displayUrl?.startsWith("data:")
                              ? "photo.jpg"
                              : filenameFromTitle(
                                  post.title,
                                  p.url!,
                                  photos.length > 1 ? `${photoIndex + 1}` : undefined,
                                ),
                          )
                        }
                        className="text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:underline"
                      >
                        ⬇ Download
                      </button>
                    )}
                    {p.source === "library" && (
                      <button
                        onClick={() => setEditingPhotoId(p.id)}
                        disabled={busy}
                        className="text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:underline disabled:opacity-50"
                      >
                        ✏️ Add Text
                      </button>
                    )}
                  </div>
                  <button
                    onClick={() => removePhoto(p.id)}
                    disabled={busy}
                    className="text-[11px] font-semibold text-destructive hover:underline disabled:opacity-50"
                  >
                    Remove photo
                  </button>
                </div>
                {editingPhotoId === p.id && (
                  <TextEditorGate
                    agentId={agentId}
                    mediaUrl={p.url}
                    mediaType={p.mediaType === "video" ? "video" : "photo"}
                    saved={(p as Record<string, unknown>)["textSource"]}
                    suggestions={[]}
                    renderTarget={{ kind: "reel", postId: post.id, photoId: p.id }}
                    onRendered={() => {
                      setEditingPhotoId(null);
                      onChanged();
                    }}
                    onClose={() => setEditingPhotoId(null)}
                    onReplaced={(result) => replacePhoto(p, result)}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {error && <p className="mb-2 text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{error}</p>}

      {photos.length < MAX_PHOTOS && (
        <Button variant="secondary" onClick={openPicker} disabled={busy}>
          {photos.length === 0 && !legacyUrl ? "Add photo" : "Add another photo"} ({photos.length}/{MAX_PHOTOS})
        </Button>
      )}

      {pickerOpen && (
        <div className="mt-3 rounded-2xl border border-border bg-background/40 p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold">Add a photo to this Reel</p>
            <Button variant="secondary" onClick={() => setPickerOpen(false)}>
              Close
            </Button>
          </div>

          <div className="mt-3 flex flex-wrap gap-2 border-b border-border pb-3">
            <button
              onClick={() => setPickerTab("library")}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                pickerTab === "library"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              Media Library
            </button>
            {driveFolderId && (
              <button
                onClick={openDriveTab}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  pickerTab === "drive"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                Google Drive
              </button>
            )}
          </div>

          {pickerTab === "library" && (
            <div className="mt-3">
              {mediaError && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-destructive/10 px-3 py-2">
                  <p className="text-xs rounded bg-destructive px-1.5 py-0.5 text-white">
                    Couldn't load your library — {mediaError}
                  </p>
                  <button onClick={openPicker} className="shrink-0 text-xs font-semibold text-primary hover:underline">
                    Retry
                  </button>
                </div>
              )}
              {mediaOptions === null && !mediaError && <p className="text-xs text-muted-foreground">Loading…</p>}
              {mediaOptions === null && mediaError && (
                <p className="text-xs text-muted-foreground">Nothing loaded yet — tap Retry above.</p>
              )}
              {mediaOptions !== null && mediaOptions.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  No photos or videos uploaded for this agent yet — add some on the Media tab.
                </p>
              )}
              {mediaOptions !== null && mediaOptions.length > 0 && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {/* Only "available" photos are fetched now (see openPicker
                      above) — a used photo never shows up here, per Mike
                      (2026-11-06). */}
                  {mediaOptions.map((m) => {
                    const isSelected = photos.some((p) => p.source === "library" && p.url === m.url);
                    const badge = isSelected ? "Added" : null;
                    const failed = failedLibraryThumbs.has(m.id);
                    return (
                      <button
                        key={m.id}
                        onClick={() => addFromLibrary(m.id)}
                        disabled={busy}
                        className={`relative overflow-hidden rounded-xl border transition-colors disabled:opacity-50 ${
                          isSelected ? "border-primary" : "border-border hover:border-primary"
                        }`}
                      >
                        {m.media_type === "video" ? (
                          m.thumbnail_url ? (
                            <img src={m.thumbnail_url} alt="" className="aspect-square w-full object-cover" />
                          ) : m.url ? (
                            <video
                              src={m.url}
                              className="aspect-square w-full object-cover"
                              muted
                              playsInline
                              preload="metadata"
                            />
                          ) : (
                            <div className="flex aspect-square w-full items-center justify-center bg-muted text-[10px] text-muted-foreground">
                              video
                            </div>
                          )
                        ) : m.url && !failed ? (
                          <img
                            src={m.url}
                            alt={m.caption ?? ""}
                            className="aspect-square w-full object-cover"
                            onError={() => setFailedLibraryThumbs((s) => new Set(s).add(m.id))}
                          />
                        ) : (
                          <div className="flex aspect-square w-full flex-col items-center justify-center gap-1 bg-muted p-1 text-center text-[10px] text-muted-foreground">
                            <span>photo</span>
                            {m.caption && <span className="max-h-6 overflow-hidden">{m.caption}</span>}
                          </div>
                        )}
                        {badge && (
                          <span className="absolute bottom-1 left-1 rounded-full bg-background/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-foreground">
                            {badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {pickerTab === "drive" && (
            <div className="mt-3">
              {driveOptionsError && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-destructive/10 px-3 py-2">
                  <p className="text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{driveOptionsError}</p>
                  <button
                    onClick={openDriveTab}
                    className="shrink-0 text-xs font-semibold text-primary hover:underline"
                  >
                    Retry
                  </button>
                </div>
              )}
              {!driveOptionsError && driveOptions === null && <p className="text-xs text-muted-foreground">Loading…</p>}
              {!driveOptionsError && driveOptions !== null && driveOptions.length === 0 && (
                <p className="text-xs text-muted-foreground">No photos or videos found in this agent's Drive folder.</p>
              )}
              {driveOptions !== null && driveOptions.length > 0 && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {driveOptions.map((f) => {
                    const thumbSrc = driveThumbs[f.id] ?? f.thumbnailUrl;
                    const thumbFailed = failedDriveThumbs.has(f.id);
                    const isUsed = !!f.usedAt;
                    const isSelected = photos.some((p) => p.driveFileId === f.id);
                    const badge = isSelected ? "Added" : isUsed ? "Used" : null;
                    return (
                      <button
                        key={f.id}
                        onClick={() => addFromDrive(f)}
                        disabled={busy}
                        className={`relative overflow-hidden rounded-xl border transition-colors disabled:opacity-50 ${
                          isSelected
                            ? "border-primary"
                            : isUsed
                              ? "border-border opacity-50 hover:opacity-80"
                              : "border-border hover:border-primary"
                        }`}
                      >
                        {f.isVideo ? (
                          <video src={thumbSrc} className="aspect-square w-full object-cover" />
                        ) : thumbFailed ? (
                          <div className="flex aspect-square w-full flex-col items-center justify-center gap-1 bg-muted p-1 text-center text-[10px] text-muted-foreground">
                            <span>photo</span>
                            <span className="max-h-6 overflow-hidden">{f.name}</span>
                          </div>
                        ) : (
                          <img
                            src={thumbSrc}
                            alt={f.name}
                            className="aspect-square w-full object-cover"
                            onError={() => setFailedDriveThumbs((s) => new Set(s).add(f.id))}
                          />
                        )}
                        {badge && (
                          <span className="absolute bottom-1 left-1 rounded-full bg-background/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-foreground">
                            {badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function PostCard({
  post,
  agentId,
  driveFolderId,
  onChanged,
}: {
  post: Post;
  agentId: string;
  driveFolderId: string | null;
  onChanged: () => void;
}) {
  const [draft, setDraft] = useState(post.content);
  // Edit and Flag/feedback used to be two separate buttons with two
  // separate panels — MERGED (2026-09-29) per Mike: "Make EDIT/FLAG
  // FEEDBACK one button. so when you click it you can edit the words
  // directly speak or type in Place the edit feature just above the A/I
  // part where you can get it feedback. Regardless of whether they edit
  // the post themselves and rewrite it or spek into the mic or A/I to give
  // it feedback it needs to save and get smarter for the user of this
  // profile." One button now opens one panel: a direct-edit box (with mic
  // dictation) on top, the existing AI-feedback section right below it.
  // All three paths — direct Save, AI Rewrite, and feedback-only Submit —
  // write to feedback_history so fetchLearnedFeedback picks them up (the
  // direct-edit path logs via updateMarketingPost itself, server-side, see
  // marketing.ts).
  const [editorOpen, setEditorOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Added 2026-11-04 per Mike: "we need a place where the admin or user can
  // delete a certain post if they do not like concept. They can then
  // rescan a photo to add new concepts. But for any post we need the
  // ability to do that." Previously there was no way to remove a single
  // post outright — only Approve/Flag/Rewrite it, or delete the WHOLE
  // month's batch at once (MonthWorkspace's own Delete button, further
  // up). Same inline arm/confirm pattern as every other destructive action
  // in this app (no native confirm() dialog).
  const [deleteArmed, setDeleteArmed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Copy (2026-11-17) — per Mike, off a Word-paste screenshot showing
  // literal "**bold**"/"---" from a video script: "we need the scripts to
  // be formatted so we can copy and paste them into a word document." See
  // FormattedContent/copyFormattedContent above.
  const [copied, setCopied] = useState(false);
  async function handleCopy() {
    try {
      await copyFormattedContent(post.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Convenience button — fail silently rather than surface a scary
      // error over a denied/unavailable clipboard permission.
    }
  }

  async function deletePost() {
    if (!deleteArmed) {
      setDeleteArmed(true);
      return;
    }
    setDeleting(true);
    setSaveError(null);
    try {
      await deleteGeneratedPost({ data: { agentId, postId: post.id } });
      onChanged();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
      setDeleting(false);
      setDeleteArmed(false);
    }
  }
  // Post's own single-photo picker — Media Library + Google Drive (if
  // enabled) only. Stock Photos (Unsplash) was dropped from here 2026-09-21
  // per Mike ("No need for stock photos here. But they do need ability to
  // choose for google drive if enabled.") — posts always have their own
  // Drive/library photos to draw from, so there was never really a need for
  // stock photos on a post the way there was for an email. Emails now have
  // their own separate multi-photo flow — see EmailPhotosPanel below, which
  // still offers Stock Photos since that's genuinely useful there.
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<"library" | "drive">("library");
  const [mediaOptions, setMediaOptions] = useState<MediaRow[] | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [driveOptions, setDriveOptions] = useState<DriveFile[] | null>(null);
  const [driveOptionsError, setDriveOptionsError] = useState<string | null>(null);
  // Real Drive thumbnails fetched server-side with the app's own Drive auth
  // (see getDriveThumbnails in marketing.ts) — keyed by file id, filled in a
  // beat after the picker opens. Falls back to the raw (often-broken, now
  // that folders are privately shared rather than "anyone with the link")
  // drive.google.com hotlink until each one arrives, and to a filename
  // placeholder (failedDriveThumbs) if even that fails.
  const [driveThumbs, setDriveThumbs] = useState<Record<string, string | null>>({});
  const [failedDriveThumbs, setFailedDriveThumbs] = useState<Set<string>>(new Set());
  // Same idea as failedDriveThumbs, for the Media Library grid — added
  // 2026-09-30 per Mike: "in the photo library, you see some photos
  // missing... I clicked on one and it changed out the image." The photo
  // was always real and selectable; a plain <img> with no onError just
  // renders blank when the browser can't decode it (almost always an
  // iPhone HEIC photo — Chrome can't display HEIC in an <img> the way
  // Safari can), so this tracks which ones failed to show a clear
  // placeholder instead of a blank box.
  const [failedLibraryThumbs, setFailedLibraryThumbs] = useState<Set<string>>(new Set());
  // Feedback — real chat thread (2026-11-24), replacing the old one-shot
  // "type feedback -> full regenerate -> panel closes" flow. See
  // sendPostFeedbackMessage in marketing.ts for the full backstory. Loaded
  // lazily the first time the panel opens (not on every card render, since
  // most posts' panels never open), and kept loaded across close/reopen of
  // this same card instance so toggling the panel doesn't re-fetch.
  const [feedbackMessages, setFeedbackMessages] = useState<ChatMessageRow[]>([]);
  const [feedbackLoaded, setFeedbackLoaded] = useState(false);
  const [feedbackDraft, setFeedbackDraft] = useState("");
  const [feedbackSending, setFeedbackSending] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackClearArmed, setFeedbackClearArmed] = useState(false);

  useEffect(() => {
    if (!editorOpen || feedbackLoaded) return;
    listPostFeedbackThread({ data: { agentId, postId: post.id } })
      .then((msgs) => {
        setFeedbackMessages(msgs);
        setFeedbackLoaded(true);
      })
      .catch(() => setFeedbackLoaded(true)); // fail open to an empty thread rather than block the panel
  }, [editorOpen, feedbackLoaded, agentId, post.id]);

  async function sendFeedbackMessage() {
    const message = feedbackDraft.trim();
    if (!message || feedbackSending) return;
    setFeedbackSending(true);
    setFeedbackError(null);
    const optimistic: ChatMessageRow = {
      id: `optimistic-${Date.now()}`,
      role: "user",
      content: message,
      mode: "post_feedback",
      metadata: null,
      created_at: new Date().toISOString(),
    };
    setFeedbackMessages((prev) => [...prev, optimistic]);
    setFeedbackDraft("");
    try {
      const res = await sendPostFeedbackMessage({ data: { agentId, postId: post.id, message } });
      setFeedbackMessages((prev) => [...prev, res.reply]);
      if (res.revisedContent) onChanged();
    } catch (e) {
      setFeedbackError(e instanceof Error ? e.message : String(e));
    } finally {
      setFeedbackSending(false);
    }
  }

  async function clearFeedbackThread() {
    if (!feedbackClearArmed) {
      setFeedbackClearArmed(true);
      return;
    }
    setFeedbackClearArmed(false);
    try {
      await clearPostFeedbackThread({ data: { agentId, postId: post.id } });
      setFeedbackMessages([]);
    } catch (e) {
      setFeedbackError(e instanceof Error ? e.message : String(e));
    }
  }

  // Added 2026-09-29 per Mike: "you could rescan the photo." Re-fetches
  // whatever photo is currently on this post and asks for a fresh caption,
  // separate from Scan photos' own "get new photos" action above. WIDENED
  // same day, follow-up per Mike ("scan photo featur is missing form
  // this" on a regular content-calendar post) — this originally only
  // showed on posts Photo Scan itself created; now it shows for any post
  // that has a photo attached at all, however that photo got there.
  const [regenerating, setRegenerating] = useState(false);
  const hasRescannablePhoto = !!(post.metadata?.drive_file_id || post.metadata?.media_url);
  // Text-overlay editor entry point for a plain post's single photo/video —
  // library/Unsplash-sourced only, same reasoning as EmailPhotosPanel's
  // equivalent (compositeTextOnPhoto needs anonymous-CORS-friendly source
  // images, which a Drive hotlink generally isn't). Saving just points this
  // post at the new derived media via the same setPostMedia the picker
  // already uses — no new "replace" endpoint needed.
  const [editingPhotoOpen, setEditingPhotoOpen] = useState(false);
  async function replaceSinglePhoto(result: { id: string; url: string }) {
    setBusy(true);
    setSaveError(null);
    try {
      await setPostMedia({ data: { agentId, postId: post.id, mediaId: result.id, textAdded: true } });
      setEditingPhotoOpen(false);
      onChanged();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    setDraft(post.content);
  }, [post.content]);

  // Fetches an authenticated thumbnail for the photo ALREADY ATTACHED to
  // this post, not just the ones in the picker grid — added 2026-09-29.
  // The picker-grid fix above (driveThumbs/getDriveThumbnails) only ever
  // ran once the picker was opened, so the main photo shown on the card
  // itself — rendered directly from post.metadata.drive_thumbnail_url,
  // the same raw drive.google.com hotlink that 403s now that folders are
  // privately shared — was still a blank box. Found while widening the
  // Rescan/HEIC fixes above, which are drive_file_id-driven and would
  // otherwise still show an empty photo for the exact posts they just
  // fixed the caption for.
  useEffect(() => {
    const fileId = post.metadata?.drive_file_id;
    if (!fileId || driveThumbs[fileId] !== undefined) return;
    getDriveThumbnails({ data: { agentId, fileIds: [fileId] } })
      .then((res) => setDriveThumbs((cur) => ({ ...cur, ...res.thumbnails })))
      .catch(() => {
        /* leave it unset — falls back to the raw hotlink below */
      });
  }, [post.metadata?.drive_file_id, agentId]);

  // Branches on media type (2026-11-14) — per Mike's report, "Rescan this
  // photo" on a video post used to hit regeneratePhotoScanCaption, which
  // fetches the attached media server-side and hands it straight to
  // Claude's vision API, so it errored with "Claude can't read [this]
  // directly" (that function's real message, confusingly phrased around
  // HEIC/HEIF, which is what prompted his report). A video has to go
  // through the browser first (extractVideoFrames — no video decoder on
  // this server), so a video post takes a 3-step client path instead:
  // extract frames, caption them (captionVideoFrames), write the result
  // onto the post (applyRegeneratedVideoCaption). A photo post is
  // unchanged — still the original 1-call path.
  async function regenerateCaption() {
    setRegenerating(true);
    setSaveError(null);
    try {
      const videoUrl = post.metadata?.media_type === "video" ? post.metadata?.media_url : undefined;
      if (videoUrl) {
        const frames = await extractVideoFrames(videoUrl, 5);
        // media_id (when this video came from the Media Library) lets the
        // caption call look up any notes the agent added — see
        // captionVideoFrames in marketing.ts.
        const caption = await captionVideoFrames({
          data: { agentId, frames, postId: post.id, ...(post.metadata?.media_id ? { mediaId: post.metadata.media_id } : {}) },
        });
        await applyRegeneratedVideoCaption({
          data: {
            agentId,
            postId: post.id,
            title: caption.description,
            content: caption.suggestedPost,
            textOverlaySuggestions: caption.textOverlaySuggestions,
          },
        });
      } else {
        await regeneratePhotoScanCaption({ data: { agentId, postId: post.id } });
      }
      onChanged();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setRegenerating(false);
    }
  }

  async function approve() {
    setBusy(true);
    setSaveError(null);
    try {
      await updateMarketingPost({ data: { agentId, postId: post.id, status: "approved" } });
      onChanged();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit() {
    setBusy(true);
    setSaveError(null);
    try {
      await updateMarketingPost({ data: { agentId, postId: post.id, content: draft } });
      // Deliberately leave the panel open — Mike wants direct edit and AI
      // feedback in the same place regardless of which one gets used, so
      // saving a manual edit doesn't have to end the visit; "Done" below is
      // what closes it.
      onChanged();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  // The old one-shot "Submit feedback" (rewritePostContent) lived here —
  // replaced 2026-11-24 by the real chat thread above (sendFeedbackMessage),
  // per Mike: "The user experience for the feedback tool should be no
  // different than it is in Claude." See sendPostFeedbackMessage in
  // marketing.ts for the full redesign.

  // Fixed 2026-09-29 per Mike's "empty photo slots" report: this used to
  // fetch once ever (`if (!mediaOptions)`) and, on any failure, silently set
  // mediaOptions to [] — indistinguishable from a genuinely empty library
  // and never retried again for the rest of the card's life. Now it always
  // refetches on open (so a just-picked photo drops off the list and a
  // freshly-added one shows up) and a failure leaves whatever was already
  // loaded on screen instead of blanking it, with a visible Retry.
  // WIDENED 2026-09-29 per Mike: "grey out photos that are already be used
  // or selected so everyone knows" — fetched every status so used photos
  // could show greyed out instead of disappearing.
  // REVERSED 2026-11-06 per Mike: that made the picker noisy — "when a
  // photo is used it should not appear under this photo library at all,
  // only in used... right now all used photos are appearing making it
  // harder to see which we used in past." Back to "available" only; the
  // Media tab's own Used filter is where to go look at past-used photos.
  async function openPicker() {
    setPickerOpen(true);
    setPickerTab("library");
    setMediaError(null);
    try {
      const list = await listMarketingMedia({ data: { agentId, status: "available" } });
      setMediaOptions(list);
    } catch (e) {
      setMediaError(e instanceof Error ? e.message : String(e));
    }
  }

  async function pickMedia(mediaId: string | null) {
    setMediaBusy(true);
    setSaveError(null);
    try {
      await setPostMedia({ data: { agentId, postId: post.id, mediaId } });
      setPickerOpen(false);
      onChanged();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setMediaBusy(false);
    }
  }

  // Google Drive tab of the picker — added 2026-09-18 per Mike's request
  // ("when changing a photo for one of the posts we need to add a button to
  // check google drive photos too"). Reuses the same listing the Google
  // Drive tab already calls, so it's the exact same set of files, minus
  // whatever's already been moved to that folder's "used" subfolder.
  // Same always-refetch fix as openPicker above, plus kicks off the real-
  // thumbnail batch fetch (getDriveThumbnails) once the file list is in —
  // best-effort, the grid renders immediately off the list and thumbnails
  // fill in as they arrive rather than blocking the tab on N round trips.
  // WIDENED 2026-09-29 — same reasoning as openPicker above: status "all"
  // instead of the default "available" so used Drive files come back too
  // (with usedAt set), to grey out instead of hide.
  async function openDriveTab() {
    setPickerTab("drive");
    try {
      const res = await listAgentDriveMedia({ data: { agentId, status: "all" } });
      setDriveOptions(res.files);
      setDriveOptionsError(null);
      if (res.files.length) {
        getDriveThumbnails({ data: { agentId, fileIds: res.files.map((f) => f.id) } })
          .then((r) => setDriveThumbs((prev) => ({ ...prev, ...r.thumbnails })))
          .catch(() => {
            // Best-effort only — thumbnails just stay on the raw-hotlink/
            // placeholder fallback in render.
          });
      }
    } catch (e) {
      setDriveOptions([]);
      setDriveOptionsError(e instanceof Error ? e.message : String(e));
    }
  }

  async function pickDriveFile(file: DriveFile) {
    setMediaBusy(true);
    setSaveError(null);
    try {
      await setPostDrivePhoto({
        data: { agentId, postId: post.id, driveFileId: file.id, thumbnailUrl: file.thumbnailUrl },
      });
      setPickerOpen(false);
      onChanged();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setMediaBusy(false);
    }
  }

  // FIXED 2026-12-06 per Mike: "the videos label reels. Right now they're
  // still labeled posts." A scanned-from-footage Reel (metadata.media_type
  // === "video") and a Canva-template Reel (metadata.canva_link) are both
  // content_type "post" rows underneath — categorizePost above already
  // buckets either one as "Reels" for the docx export, but this card's own
  // header badge never got the same update when the real-footage Reel path
  // was added, so it kept falling through to the generic "Post" label.
  // Same test as categorizePost, reused here so the two can never disagree.
  const isReelLike = isReelPost(post);
  const typeLabel =
    post.content_type === "email"
      ? "Email"
      : post.content_type === "video"
        ? "Video script"
        : post.content_type === "post" && isReelLike
          ? "Reel"
          : "Post";
  // A Reel is a content_type "post" row with a canva_link (same test as
  // categorizePost above) — it gets its own multi-photo flow (see
  // ReelPhotosPanel) instead of the single-photo block just below, added
  // 2026-09-30 per Mike: "Canva posts should have ability to add multiple
  // posts to it since it's a reel." Deliberately narrower than isReelLike
  // above — a real scanned video already has its own correct <video>
  // preview in the plain "post" branch below, so it doesn't need (and
  // shouldn't get) ReelPhotosPanel's multi-photo-grid editing flow.
  const isReel = post.content_type === "post" && !!post.metadata?.canva_link;
  const photoUrl = post.metadata?.media_url || post.metadata?.drive_thumbnail_url || null;
  // The IMAGE actually rendered for a Drive-sourced photo — prefers the
  // authenticated thumbnail fetched above over the raw (now-broken) hotlink
  // in photoUrl. Videos aren't included: a video needs its real stream URL,
  // not a still-frame thumbnail, so photoUrl is used as-is for those.
  const driveFileId = post.metadata?.drive_file_id;
  const mainPhotoFailed = !!driveFileId && failedDriveThumbs.has(driveFileId);
  const displayPhotoUrl = driveFileId ? (driveThumbs[driveFileId] ?? photoUrl) : photoUrl;

  // ADDED 2026-12-07 per Mike: "you can't edit [a carousel]... you need to
  // be able to switch out the photos and edit the text through each photo
  // of the carousel." Was a read-only slide strip until now (see the old
  // comment this replaced) — this adds a per-slide edit affordance: swap
  // that one slide's photo and/or rewrite its text, then re-composite just
  // that slide and save it back (updateCarouselSlide, marketing.ts) without
  // touching any other slide. `carouselMedia` is fetched once, lazily, the
  // first time any slide's editor is opened on this card (no status filter
  // — unlike the picker elsewhere, this needs to find a slide's OWN current
  // photo even if that photo is already marked "used," not just the
  // available pool).
  const [carouselMedia, setCarouselMedia] = useState<MediaRow[] | null>(null);
  const [carouselMediaError, setCarouselMediaError] = useState<string | null>(null);
  const [editingSlideIndex, setEditingSlideIndex] = useState<number | null>(null);
  const [slideTextDraft, setSlideTextDraft] = useState("");
  // Added 2026-12-07 per Mike: "Is it see-through? Is it the white box? Is
  // it black? ... should be able to be edited per slide as well." Same
  // 4-preset picker the Reel text editor already has (see OverlayStyle/
  // overlayTextStyle above) — defaults to "box" to match every slide's
  // look before this existed.
  const [slideStyleDraft, setSlideStyleDraft] = useState<OverlayStyle>("box");
  const [slidePhotoPickerOpen, setSlidePhotoPickerOpen] = useState(false);
  const [slideBusy, setSlideBusy] = useState(false);
  const [slideError, setSlideError] = useState<string | null>(null);
  // Live preview of the slide being edited: the same drawing the Save
  // button uploads, redrawn whenever the text or style changes, so a style
  // tap shows at once instead of only after saving.
  const [slidePreviewUrl, setSlidePreviewUrl] = useState<string | null>(null);
  const editingSlide =
    editingSlideIndex === null ? undefined : (post.metadata?.carousel_slides ?? [])[editingSlideIndex];
  const editingSlideRawUrl = editingSlide?.mediaId
    ? (carouselMedia?.find((m) => m.id === editingSlide.mediaId)?.url ?? null)
    : null;
  const editingSlideText = slideTextDraft.trim() || editingSlide?.text || "";
  useEffect(() => {
    if (!editingSlideRawUrl || !editingSlideText) {
      setSlidePreviewUrl(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      compositeTextOnPhoto(
        editingSlideRawUrl,
        [{ text: editingSlideText, xPct: 50, yPct: 85, fontScale: 1.1, widthPct: 92 }],
        slideStyleDraft,
        { aspect: CAROUSEL_ASPECT },
      )
        .then((blob) => {
          if (cancelled) return;
          setSlidePreviewUrl(URL.createObjectURL(blob));
        })
        .catch(() => {
          if (!cancelled) setSlidePreviewUrl(null);
        });
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [editingSlideRawUrl, editingSlideText, slideStyleDraft]);
  useEffect(() => {
    if (!slidePreviewUrl) return;
    return () => URL.revokeObjectURL(slidePreviewUrl);
  }, [slidePreviewUrl]);
  // "Rescan this carousel" — added 2026-12-07 directly per Mike: "what if
  // they just don't like that photo in general... rescan the carousel and
  // the whole concept. No differently than we can rescan a photo." A
  // carousel-wide sibling to the per-slide editor just above: one button
  // that gets a completely fresh caption + fresh text for every slide at
  // once (regenerateCarouselConcept, marketing.ts), re-composites each
  // slide with that new text over its CURRENT photo and style, and saves
  // all of it back in one shot (replaceCarouselConcept).
  const [carouselRescanBusy, setCarouselRescanBusy] = useState(false);
  const [carouselPhotoPickerOpen, setCarouselPhotoPickerOpen] = useState(false);
  const [carouselSourcePhoto, setCarouselSourcePhoto] = useState<MediaRow | null>(null);
  const [carouselRescanError, setCarouselRescanError] = useState<string | null>(null);

  async function ensureCarouselMediaLoaded(): Promise<MediaRow[]> {
    if (carouselMedia) return carouselMedia;
    const rows = await listMarketingMedia({ data: { agentId } });
    setCarouselMedia(rows);
    return rows;
  }

  async function openSlideEditor(index: number, currentText: string) {
    const slide = (post.metadata?.carousel_slides ?? [])[index];
    setEditingSlideIndex(index);
    setSlideTextDraft(currentText);
    setSlideStyleDraft((slide?.style as OverlayStyle | undefined) ?? "box");
    setSlidePhotoPickerOpen(false);
    setSlideError(null);
    try {
      await ensureCarouselMediaLoaded();
    } catch (e) {
      setCarouselMediaError(e instanceof Error ? e.message : String(e));
    }
  }

  // Re-composites slide `index` with either a newly-picked photo
  // (newMediaId/newPhotoUrl) or its existing one, the edited text draft (or
  // its existing text), and the chosen style, then persists just that one
  // slide. The slide's OWN current photo is looked up by mediaId from
  // carouselMedia's un-composited agent_photos.url — never from the
  // slide's own imageUrl, which already has the OLD text baked onto it;
  // re-compositing new text onto an already-composited image would stack
  // two layers of text on top of each other instead of replacing it.
  async function saveSlideEdit(index: number, newMediaId?: string, newPhotoUrl?: string) {
    const slide = (post.metadata?.carousel_slides ?? [])[index];
    if (!slide) return;
    const mediaId = newMediaId ?? slide.mediaId ?? null;
    let rawUrl = newPhotoUrl;
    if (!rawUrl) {
      const library = await ensureCarouselMediaLoaded().catch(() => carouselMedia ?? []);
      const found = mediaId ? library.find((m) => m.id === mediaId) : undefined;
      rawUrl = found?.url ?? undefined;
      if (!rawUrl) {
        setSlideError("Can't find this slide's original photo anymore — pick a different one instead.");
        return;
      }
    }
    const text = slideTextDraft.trim() || slide.text;
    setSlideBusy(true);
    setSlideError(null);
    try {
      const blob = await compositeTextOnPhoto(
        rawUrl,
        [{ text, xPct: 50, yPct: 85, fontScale: 1.1, widthPct: 92 }],
        slideStyleDraft,
        { aspect: CAROUSEL_ASPECT },
      );
      const { path, token } = await createMediaUploadUrl({
        data: { agentId, fileName: `carousel-slide-${index + 1}-edit.jpg` },
      });
      const { error: uploadErr } = await supabase.storage.from("media").uploadToSignedUrl(path, token, blob);
      if (uploadErr) throw uploadErr;
      const { data: pub } = supabase.storage.from("media").getPublicUrl(path);
      await updateCarouselSlide({
        data: {
          agentId,
          postId: post.id,
          slideIndex: index,
          slide: { text, imageUrl: pub.publicUrl, mediaId, style: slideStyleDraft },
        },
      });
      setEditingSlideIndex(null);
      setSlidePhotoPickerOpen(false);
      onChanged();
    } catch (e) {
      setSlideError(e instanceof Error ? e.message : String(e));
    } finally {
      setSlideBusy(false);
    }
  }

  async function rescanCarousel() {
    setCarouselRescanBusy(true);
    setCarouselRescanError(null);
    try {
      const slides = post.metadata?.carousel_slides ?? [];
      if (!slides.length) throw new Error("This carousel has no slides to rescan.");
      const media = await ensureCarouselMediaLoaded();
      const { caption, slides: newTexts } = await regenerateCarouselConcept({
        data: { agentId, postId: post.id, ...(carouselSourcePhoto ? { sourceMediaId: carouselSourcePhoto.id } : {}) },
      });
      const rebuilt: CarouselSlide[] = [];
      for (let i = 0; i < slides.length; i++) {
        const oldSlide = slides[i]!;
        const text = newTexts[i]?.text || oldSlide.text;
        const style = (oldSlide.style as OverlayStyle | undefined) ?? "box";
        const rawUrl = carouselSourcePhoto?.url ?? (oldSlide.mediaId ? media.find((m) => m.id === oldSlide.mediaId)?.url : undefined);
        if (!rawUrl) {
          throw new Error(
            `Slide ${i + 1}'s original photo is missing from your Media Library — edit that slide by hand instead.`,
          );
        }
        const blob = await compositeTextOnPhoto(
          rawUrl,
          [{ text, xPct: 50, yPct: 85, fontScale: 1.1, widthPct: 92 }],
          style,
          { aspect: CAROUSEL_ASPECT },
        );
        const { path, token } = await createMediaUploadUrl({
          data: { agentId, fileName: `carousel-slide-${i + 1}-rescan.jpg` },
        });
        const { error: uploadErr } = await supabase.storage.from("media").uploadToSignedUrl(path, token, blob);
        if (uploadErr) throw uploadErr;
        const { data: pub } = supabase.storage.from("media").getPublicUrl(path);
        rebuilt.push({ text, imageUrl: pub.publicUrl, mediaId: carouselSourcePhoto?.id ?? oldSlide.mediaId, style });
      }
      await replaceCarouselConcept({ data: { agentId, postId: post.id, caption, slides: rebuilt } });
      setCarouselSourcePhoto(null);
      setCarouselPhotoPickerOpen(false);
      setEditingSlideIndex(null);
      onChanged();
    } catch (e) {
      setCarouselRescanError(e instanceof Error ? e.message : String(e));
    } finally {
      setCarouselRescanBusy(false);
    }
  }

  return (
    <Card>
      {/* Header is deliberately not clickable — per Mike's request (2026-09-18)
          after collapsing a card on click turned out to offer no value and
          just made content vanish unexpectedly. Cards always show everything. */}
      <div className="flex w-full items-center justify-between gap-3 text-left">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {typeLabel}
            {post.platform ? ` · ${post.platform}` : ""}
            {post.month ? ` · ${post.month}` : ""}
          </p>
          <h3 className="mt-1 font-display text-base font-semibold">
            {post.title || post.content.slice(0, 60) + (post.content.length > 60 ? "…" : "")}
          </h3>
        </div>
        <StatusBadge status={post.status} />
      </div>

      {(post.content_type === "post" || post.content_type === "carousel") && post.metadata?.upload_post_status === "posted" && (
        <ScheduleToSocialBox agentId={agentId} post={post} onChanged={onChanged} />
      )}

      <div className="mt-4 border-t border-border pt-4">
        {/* Single-photo display — posts only now. Emails moved to their
              own multi-photo flow (EmailPhotosPanel, just below) 2026-09-21
              per Mike's request for up to 3 photos per email, each with its
              own publishing instructions — a single photoUrl can no longer
              represent an email's attached photos. */}
        {/* Photo + its own controls now live together as one block — per
              Mike: "look at the photo and either change it or give feedback,"
              not a photo up top and a "Change photo" button buried in an
              unrelated row of buttons below the caption (2026-09-29). */}
        {isReel && (
          <ReelPhotosPanel post={post} agentId={agentId} driveFolderId={driveFolderId} onChanged={onChanged} />
        )}
        {/* Carousel — EDITABLE as of 2026-12-07 per Mike: "you need to be
            able to switch out the photos and edit the text through each
            photo of the carousel... like Canva." Each slide gets its own
            "Edit" toggle (swap its photo and/or rewrite its text), backed
            by updateCarouselSlide (marketing.ts) — see openSlideEditor/
            saveSlideEdit above. Approve/Flag/Delete below still work on the
            post as a whole, same as any other content type. */}
        {post.content_type === "carousel" && (
          <div className="mb-3">
            <div className="flex gap-3 overflow-x-auto pb-1">
              {(post.metadata?.carousel_slides ?? []).map((slide, i) => {
                const slides = post.metadata?.carousel_slides ?? [];
                const otherSlideMediaIds = slides
                  .filter((_, si) => si !== i)
                  .map((s) => s.mediaId)
                  .filter((id): id is string => Boolean(id));
                const candidates = (carouselMedia ?? []).filter(
                  (m) =>
                    m.media_type === "photo" &&
                    m.url &&
                    !hasTextAlready(m.url) &&
                    !otherSlideMediaIds.includes(m.id) &&
                    (m.status !== "used" || m.id === slide.mediaId),
                );
                const isEditing = editingSlideIndex === i;
                // WIDENED 2026-12-07 per Mike: "It's a little small to
                // choose from... make those larger" — bumped from w-40/
                // size-10 to w-56/size-16 for both the slide itself and its
                // photo-picker thumbnails, so a photo is actually
                // recognizable instead of a guess.
                return (
                  <div key={i} className="w-56 shrink-0">
                    {isEditing && slidePreviewUrl ? (
                      <div className="relative w-full overflow-hidden rounded-xl border-2 border-primary bg-muted">
                        <img
                          src={slidePreviewUrl}
                          alt={`Slide ${i + 1} preview`}
                          className="aspect-[4/5] w-full object-contain"
                        />
                        <span className="absolute left-1.5 top-1.5 rounded-full bg-background/80 px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
                          Preview · not saved yet
                        </span>
                      </div>
                    ) : (
                      <a
                        href={slide.imageUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="block w-full overflow-hidden rounded-xl border border-border bg-muted"
                        title="Open full size"
                      >
                        <img
                          src={slide.imageUrl}
                          alt={`Slide ${i + 1}`}
                          className="aspect-[4/5] w-full object-contain"
                        />
                      </a>
                    )}
                    {!isEditing ? (
                      <button
                        onClick={() => openSlideEditor(i, slide.text)}
                        className="mt-1.5 w-full rounded-full border border-border bg-glass px-2 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                      >
                        ✏️ Edit this slide
                      </button>
                    ) : (
                      <div className="mt-1.5 space-y-1.5 rounded-xl border border-border bg-background/60 p-2">
                        <textarea
                          value={slideTextDraft}
                          onChange={(e) => setSlideTextDraft(e.target.value)}
                          rows={3}
                          className="w-full rounded-lg border border-border bg-glass px-2 py-1 text-xs outline-none"
                          placeholder="Text for this slide…"
                        />
                        {/* Added 2026-12-07 per Mike: "Is it see-through? Is
                            it the white box? Is it black? ... should be
                            able to be edited per slide as well." Same
                            4-preset picker as the Reel text editor's own
                            Style row, each pill previewing its real look. */}
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Style
                          </span>
                          {(
                            [
                              { id: "white", label: "See-through" },
                              { id: "black", label: "Black" },
                              { id: "box", label: "White box" },
                              { id: "yellow", label: "Yellow box" },
                              { id: "outline", label: "Outline" },
                            ] as { id: OverlayStyle; label: string }[]
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              onClick={() => setSlideStyleDraft(opt.id)}
                              className={`flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] transition-colors ${
                                slideStyleDraft === opt.id
                                  ? "border-primary bg-primary/10 text-primary"
                                  : "border-border text-muted-foreground"
                              }`}
                            >
                              <span
                                className={`flex h-4 items-center rounded px-1 ${opt.id === "black" ? "bg-neutral-200" : "bg-neutral-800"}`}
                              >
                                <span
                                  className="text-[9px] font-extrabold leading-none"
                                  style={overlayTextStyle(opt.id, 1, 170)}
                                >
                                  Aa
                                </span>
                              </span>
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        {carouselMediaError && (
                          <p className="text-[11px] rounded bg-destructive px-1.5 py-0.5 text-white">
                            {carouselMediaError}
                          </p>
                        )}
                        {slideError && (
                          <p className="rounded bg-destructive px-1.5 py-0.5 text-[11px] text-white">{slideError}</p>
                        )}
                        {slidePhotoPickerOpen ? (
                          <div className="space-y-1">
                            <div className="flex flex-wrap gap-1.5">
                              {carouselMedia === null ? (
                                <p className="text-[11px] text-muted-foreground">Loading photos…</p>
                              ) : candidates.length === 0 ? (
                                <p className="text-[11px] text-muted-foreground">
                                  No other unused photos to switch to — scan for more in Media first.
                                </p>
                              ) : (
                                candidates.map((m) => (
                                  <button
                                    key={m.id}
                                    disabled={slideBusy}
                                    onClick={() => saveSlideEdit(i, m.id, m.url ?? undefined)}
                                    className={`size-16 shrink-0 overflow-hidden rounded-md border-2 transition-colors disabled:opacity-50 ${
                                      m.id === slide.mediaId
                                        ? "border-primary"
                                        : "border-transparent hover:border-border"
                                    }`}
                                    title="Use this photo for this slide"
                                  >
                                    <img src={m.url ?? ""} alt="" className="size-full object-cover" />
                                  </button>
                                ))
                              )}
                            </div>
                            <button
                              onClick={() => setSlidePhotoPickerOpen(false)}
                              className="text-[11px] font-semibold text-muted-foreground hover:underline"
                            >
                              Close photo picker
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setSlidePhotoPickerOpen(true)}
                            disabled={slideBusy}
                            className="w-full rounded-full border border-border px-2 py-1 text-[11px] font-semibold transition-colors hover:bg-secondary disabled:opacity-50"
                          >
                            Change photo
                          </button>
                        )}
                        <div className="flex gap-1.5">
                          {/* Plain buttons, not the shared <Button> component above —
                              that component takes no className, and this row needs the
                              compact h-7/flex-1 sizing a full-size Button can't give it.
                              Styles copied straight from Button's own primary/secondary
                              variants so these still look identical to every other
                              button on the page. */}
                          <button
                            onClick={() => saveSlideEdit(i)}
                            disabled={slideBusy}
                            className="h-7 flex-1 rounded-full bg-primary px-2 text-[11px] font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition-all hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {slideBusy ? "Saving…" : "Save"}
                          </button>
                          <button
                            onClick={() => {
                              setEditingSlideIndex(null);
                              setSlidePhotoPickerOpen(false);
                            }}
                            disabled={slideBusy}
                            className="h-7 flex-1 rounded-full border border-border bg-glass px-2 text-[11px] font-semibold transition-all hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              {(post.metadata?.carousel_slides ?? []).length} slides · tap one to open it full size, or Edit to swap its
              photo or rewrite its text
            </p>
            {/* "Rescan this carousel" — added 2026-12-07 directly per Mike:
                "what if they just don't like that photo in general...
                rescan the carousel and the whole concept. No differently
                than we can rescan a photo." Whole-carousel sibling to the
                per-slide Edit above — gets a fresh caption and fresh text
                for every slide at once, instead of rewriting each one by
                hand. */}
            <div className="mt-3 rounded-xl border border-border bg-secondary/40 p-3">
              <p className="text-xs text-muted-foreground">Keep the current photos, or choose one new main photo for every slide. Rescan rewrites the whole carousel together.</p>
              <button
                disabled={carouselRescanBusy || slideBusy}
                onClick={async () => {
                  setCarouselRescanError(null);
                  try { await ensureCarouselMediaLoaded(); setCarouselPhotoPickerOpen(true); }
                  catch (e) { setCarouselRescanError(e instanceof Error ? e.message : String(e)); }
                }}
                className="mt-2 rounded-full border border-primary px-3 py-2 text-xs font-semibold text-primary"
              >Choose new carousel photo</button>
              {carouselSourcePhoto && <div className="mt-2 flex items-center gap-3">
                <img src={carouselSourcePhoto.url ?? ""} alt="Selected carousel photo" className="size-20 rounded-lg object-cover" />
                <p className="text-xs">New photo selected · replaces every slide when you rescan</p>
                <button disabled={carouselRescanBusy} onClick={() => setCarouselSourcePhoto(null)} className="text-xs underline">Keep current photos</button>
              </div>}
              {carouselPhotoPickerOpen && <div className="mt-3">
                <div className="grid max-h-72 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-5">
                  {(carouselMedia ?? []).filter((m) => m.media_type === "photo" && m.url && !hasTextAlready(m.url)).map((m) => <button
                    key={m.id} aria-label={`Choose carousel photo ${m.caption || m.id}`} aria-pressed={carouselSourcePhoto?.id === m.id}
                    disabled={carouselRescanBusy} onClick={() => { setCarouselSourcePhoto(m); setCarouselPhotoPickerOpen(false); }}
                    className="overflow-hidden rounded-lg border-2 border-border focus:border-primary"
                  ><img src={m.url ?? ""} alt="" loading="lazy" className="aspect-square w-full object-cover" /></button>)}
                </div>
                {(carouselMedia ?? []).filter((m) => m.media_type === "photo" && m.url && !hasTextAlready(m.url)).length === 0 && <p className="text-xs">Upload a photo to the Media Library first.</p>}
                <button onClick={() => setCarouselPhotoPickerOpen(false)} className="mt-2 text-xs underline">Close carousel photo picker</button>
              </div>}
            </div>
            <button
              onClick={() => void rescanCarousel()}
              disabled={carouselRescanBusy || slideBusy}
              className="mt-2 flex items-center gap-1.5 rounded-full border border-primary px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
            >
              {carouselRescanBusy ? "Rescanning…" : "🔄 Rescan this carousel"}
            </button>
            {carouselRescanError && (
              <p className="mt-1 rounded-md bg-destructive px-2 py-1 text-xs font-medium text-white">
                {carouselRescanError}
              </p>
            )}
          </div>
        )}
        {post.content_type === "post" && !isReel && (
          <div className="mb-3">
            {photoUrl && (
              <div className="overflow-hidden rounded-2xl border border-border bg-muted">
                {post.metadata?.media_type === "video" ? (
                  <video src={photoUrl} controls className="max-h-64 w-full object-contain" />
                ) : mainPhotoFailed ? (
                  <div className="flex h-40 w-full flex-col items-center justify-center gap-1 p-2 text-center text-xs text-muted-foreground">
                    <span>Couldn't load this photo from Drive</span>
                  </div>
                ) : (
                  <img
                    src={displayPhotoUrl ?? undefined}
                    alt=""
                    className="max-h-64 w-full object-contain"
                    onError={() => driveFileId && setFailedDriveThumbs((s) => new Set(s).add(driveFileId))}
                  />
                )}
                <button
                  onClick={() =>
                    downloadRemoteFile(
                      displayPhotoUrl ?? photoUrl,
                      displayPhotoUrl?.startsWith("data:") ? "photo.jpg" : filenameFromTitle(post.title, photoUrl),
                    )
                  }
                  className="w-full border-t border-border bg-glass py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  ⬇ Download
                </button>
              </div>
            )}
            {photoUrl && post.metadata?.unsplash_photographer && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                Photo by{" "}
                <a
                  href={post.metadata.unsplash_credit_url ?? "https://unsplash.com"}
                  target="_blank"
                  rel="noreferrer"
                  className="underline hover:text-foreground"
                >
                  {post.metadata.unsplash_photographer}
                </a>{" "}
                on Unsplash
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={openPicker} disabled={busy}>
                {photoUrl ? "Change photo" : "Add photo"}
              </Button>
              {hasRescannablePhoto && (
                <Button variant="secondary" onClick={regenerateCaption} disabled={busy || regenerating}>
                  {regenerating
                    ? post.metadata?.media_type === "video"
                      ? "Watching…"
                      : "Rescanning…"
                    : post.metadata?.media_type === "video"
                      ? "Rescan this video"
                      : "Rescan this photo"}
                </Button>
              )}
              {photoUrl && !driveFileId && (
                <Button variant="secondary" onClick={() => setEditingPhotoOpen(true)} disabled={busy}>
                  ✏️ Add Text
                </Button>
              )}
            </div>
            {editingPhotoOpen && photoUrl && (
              <TextEditorGate
                agentId={agentId}
                mediaUrl={displayPhotoUrl ?? photoUrl}
                mediaType={post.metadata?.media_type === "video" ? "video" : "photo"}
                saved={(post.metadata as Record<string, unknown> | undefined)?.["text_source"]}
                // FIXED 2026-12-07, round 3 — re-cleaned here, not just at
                // generation time (see cleanOverlayLine's own comment in
                // marketing.ts for why): this is the one spot that feeds a
                // saved post's suggestions straight into the editor's very
                // first on-screen text, so it's the one spot that needs to
                // catch an old, never-cleaned label on a post scanned
                // before that generation-time fix existed.
                suggestions={(post.metadata?.text_overlay_suggestions ?? []).map(cleanOverlayLine).filter(Boolean)}
                renderTarget={{ kind: "post", postId: post.id }}
                onRendered={() => {
                  setEditingPhotoOpen(false);
                  onChanged();
                }}
                onClose={() => setEditingPhotoOpen(false)}
                onReplaced={replaceSinglePhoto}
              />
            )}

            {/* RELOCATED 2026-09-30 per Mike, pointing at a screenshot with
                an arrow at this exact spot: "the photos, when you click
                change photos, all the photos in that tab needs to open up
                directly beneath that button... I didn't even realize that
                the photo button was down as far as it was." This picker
                used to render much further down the card — after the brief
                bullets, the caption, and the Approve/Edit row — which is
                exactly what made it easy to miss. Same picker, same state,
                just moved to sit immediately under the button that opens
                it. */}
            {pickerOpen && (
              <div className="mt-3 rounded-2xl border border-border bg-background/40 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold">
                    Which image or video do you want to use dude? Click and I will make it happen.
                  </p>
                  <Button variant="secondary" onClick={() => setPickerOpen(false)}>
                    Close
                  </Button>
                </div>

                <div className="mt-3 flex flex-wrap gap-2 border-b border-border pb-3">
                  <button
                    onClick={() => setPickerTab("library")}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                      pickerTab === "library"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Media Library
                  </button>
                  {driveFolderId && (
                    <button
                      onClick={openDriveTab}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                        pickerTab === "drive"
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Google Drive
                    </button>
                  )}
                </div>

                {pickerTab === "library" && (
                  <div className="mt-3">
                    {mediaError && (
                      <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-destructive/10 px-3 py-2">
                        <p className="text-xs rounded bg-destructive px-1.5 py-0.5 text-white">
                          Couldn't load your library — {mediaError}
                        </p>
                        <button
                          onClick={openPicker}
                          className="shrink-0 text-xs font-semibold text-primary hover:underline"
                        >
                          Retry
                        </button>
                      </div>
                    )}
                    {mediaOptions === null && !mediaError && <p className="text-xs text-muted-foreground">Loading…</p>}
                    {mediaOptions === null && mediaError && (
                      <p className="text-xs text-muted-foreground">Nothing loaded yet — tap Retry above.</p>
                    )}
                    {mediaOptions !== null && mediaOptions.length === 0 && (
                      <p className="text-xs text-muted-foreground">
                        No photos or videos uploaded for this agent yet — add some on the Media tab, then come back
                        here.
                      </p>
                    )}
                    {mediaOptions !== null && mediaOptions.length > 0 && (
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {/* Only "available" photos are fetched now (see
                            openPicker above) — a used photo never shows up
                            here at all, per Mike (2026-11-06). Still flags
                            whichever one is already this post's current
                            photo. */}
                        {mediaOptions.map((m) => {
                          const isSelected = m.id === post.metadata?.media_id;
                          const badge = isSelected ? "Current" : null;
                          // FIXED 2026-09-30 per Mike: "in the photo library,
                          // you see some photos missing... I clicked on one
                          // and it changed out the image" — the record and
                          // url were always valid, but a plain <img> with no
                          // onError just renders blank when the browser
                          // can't decode it (this is almost always an
                          // iPhone-format HEIC photo — Chrome, unlike
                          // Safari, cannot display HEIC in an <img> at all).
                          // Added the same load-failure fallback the Drive
                          // grid below already had, so a thumbnail that
                          // can't render shows a clear, still-clickable
                          // placeholder instead of a blank box.
                          const failed = failedLibraryThumbs.has(m.id);
                          return (
                            <button
                              key={m.id}
                              onClick={() => pickMedia(m.id)}
                              disabled={mediaBusy}
                              className={`relative overflow-hidden rounded-xl border transition-colors disabled:opacity-50 ${
                                isSelected ? "border-primary" : "border-border hover:border-primary"
                              }`}
                            >
                              {m.media_type === "video" ? (
                                m.thumbnail_url ? (
                                  <img src={m.thumbnail_url} alt="" className="aspect-square w-full object-cover" />
                                ) : m.url ? (
                                  <video
                                    src={m.url}
                                    className="aspect-square w-full object-cover"
                                    muted
                                    playsInline
                                    preload="metadata"
                                  />
                                ) : (
                                  <div className="flex aspect-square w-full items-center justify-center bg-muted text-[10px] text-muted-foreground">
                                    video
                                  </div>
                                )
                              ) : m.url && !failed ? (
                                <img
                                  src={m.url}
                                  alt={m.caption ?? ""}
                                  className="aspect-square w-full object-cover"
                                  onError={() => setFailedLibraryThumbs((s) => new Set(s).add(m.id))}
                                />
                              ) : (
                                <div className="flex aspect-square w-full flex-col items-center justify-center gap-1 bg-muted p-1 text-center text-[10px] text-muted-foreground">
                                  <span>photo</span>
                                  {m.caption && <span className="max-h-6 overflow-hidden">{m.caption}</span>}
                                </div>
                              )}
                              {badge && (
                                <span className="absolute bottom-1 left-1 rounded-full bg-background/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-foreground">
                                  {badge}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {pickerTab === "drive" && (
                  <div className="mt-3">
                    {driveOptionsError && (
                      <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-destructive/10 px-3 py-2">
                        <p className="text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{driveOptionsError}</p>
                        <button
                          onClick={openDriveTab}
                          className="shrink-0 text-xs font-semibold text-primary hover:underline"
                        >
                          Retry
                        </button>
                      </div>
                    )}
                    {!driveOptionsError && driveOptions === null && (
                      <p className="text-xs text-muted-foreground">Loading…</p>
                    )}
                    {!driveOptionsError && driveOptions !== null && driveOptions.length === 0 && (
                      <p className="text-xs text-muted-foreground">
                        No photos or videos found in this agent's Drive folder.
                      </p>
                    )}
                    {driveOptions !== null && driveOptions.length > 0 && (
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {driveOptions.map((f) => {
                          const thumbSrc = driveThumbs[f.id] ?? f.thumbnailUrl;
                          const thumbFailed = failedDriveThumbs.has(f.id);
                          const isUsed = !!f.usedAt;
                          const isSelected = f.id === post.metadata?.drive_file_id;
                          const badge = isSelected ? "Current" : isUsed ? "Used" : null;
                          return (
                            <button
                              key={f.id}
                              onClick={() => pickDriveFile(f)}
                              disabled={mediaBusy}
                              className={`relative overflow-hidden rounded-xl border transition-colors disabled:opacity-50 ${
                                isSelected
                                  ? "border-primary"
                                  : isUsed
                                    ? "border-border opacity-50 hover:opacity-80"
                                    : "border-border hover:border-primary"
                              }`}
                            >
                              {f.isVideo ? (
                                <video src={thumbSrc} className="aspect-square w-full object-cover" />
                              ) : thumbFailed ? (
                                <div className="flex aspect-square w-full flex-col items-center justify-center gap-1 bg-muted p-1 text-center text-[10px] text-muted-foreground">
                                  <span>photo</span>
                                  <span className="max-h-6 overflow-hidden">{f.name}</span>
                                </div>
                              ) : (
                                <img
                                  src={thumbSrc}
                                  alt={f.name}
                                  className="aspect-square w-full object-cover"
                                  onError={() => setFailedDriveThumbs((s) => new Set(s).add(f.id))}
                                />
                              )}
                              {badge && (
                                <span className="absolute bottom-1 left-1 rounded-full bg-background/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-foreground">
                                  {badge}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {photoUrl && (
                  <button
                    onClick={() => pickMedia(null)}
                    disabled={mediaBusy}
                    className="mt-3 text-xs font-semibold text-destructive hover:underline disabled:opacity-50"
                  >
                    Remove photo
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {post.content_type === "email" && (
          <EmailPhotosPanel post={post} agentId={agentId} driveFolderId={driveFolderId} onChanged={onChanged} />
        )}
        {post.content_type === "post" && post.metadata?.image_suggestion && (
          <div className="mb-2 text-xs text-muted-foreground">
            <p className="mb-1 font-semibold">📸 Image direction from the brief</p>
            <SuggestionBullets text={post.metadata.image_suggestion} />
            {!photoUrl && (
              <p className="mt-1">
                No photo on file yet to attach automatically — add one on the Media tab or pick one above.
              </p>
            )}
          </div>
        )}
        <FormattedContent
          content={post.content}
          className="whitespace-pre-wrap text-sm leading-relaxed"
          photos={post.content_type === "email" ? post.metadata?.email_photos : undefined}
        />
        <button
          onClick={handleCopy}
          className="mt-2 rounded-full border border-border bg-glass px-3 py-1 text-xs font-semibold transition-colors hover:bg-secondary"
        >
          {copied ? "Copied!" : "Copy"}
        </button>

        {post.content_type === "email" && <SendToSweetAssistButton key={post.content} postId={post.id} />}

        {post.metadata?.canva_link && (
          <>
            <a
              href={post.metadata.canva_link}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-block text-xs font-semibold text-primary hover:underline"
            >
              Open Canva template →
            </a>
            {/* Instructions for what to actually put in the template —
                  added 2026-09-18 per Mike: "the Canva images need the
                  instructions posted beneath it, just like they are in the
                  posts." A regular post's own image direction (above) was
                  always being captured from its "Post Image/Video
                  Suggestions" section; a Canva item's "Canva Template
                  Direction" section had the equivalent instructions but that
                  section's actual content was never being read out of the
                  calendar doc at all — only used to know where other
                  sections ended — so nothing ever showed here before this
                  fix. See parsePostDoc's canvaDirection in marketing.ts. */}
            {post.metadata?.canva_instructions && (
              <div className="mt-2 text-xs text-muted-foreground">
                <p className="mb-1 font-semibold">🎨 Instructions for this template</p>
                <SuggestionBullets text={post.metadata.canva_instructions} />
              </div>
            )}
          </>
        )}

        {saveError && <p className="mt-2 text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{saveError}</p>}

        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={approve} disabled={busy || post.status === "approved"}>
            {post.status === "approved" ? "Approved" : "Approve"}
          </Button>
          {/* Relabels to "Close" while the panel is open, and closes it
              itself — per Mike: "The edit/feedback button should change to
              close once selected. Close would then be obvious to close the
              edit screen and get out of it." Replaces the separate "Done"
              button that used to live at the bottom of the panel — one
              obvious close control instead of two (2026-09-29). */}
          <Button
            variant="secondary"
            onClick={() => {
              if (editorOpen) {
                setDraft(post.content);
                setFeedbackDraft("");
                setFeedbackClearArmed(false);
              }
              setEditorOpen((v) => !v);
            }}
            disabled={busy}
          >
            {editorOpen ? "Close" : "✏️ Edit / Feedback"}
          </Button>
          <Button variant="danger" onClick={deletePost} disabled={busy || deleting}>
            {deleting ? "Deleting…" : deleteArmed ? "Click again to confirm delete" : "Delete"}
          </Button>
          {deleteArmed && !deleting && (
            <Button variant="secondary" onClick={() => setDeleteArmed(false)}>
              Cancel
            </Button>
          )}
        </div>

        {/* Added 2026-11-15 per Mike's screenshot: "beneath each social post
            there should be a box that says schedule here." An email or
            video script has nothing for Upload-Post to post, so this still
            skips those — but as of 2026-12-06, Carousels can post directly
            too (see scheduleAgentPostToSocial's own carousel branch). */}
        {(post.content_type === "post" || post.content_type === "carousel") && post.metadata?.upload_post_status !== "posted" && (
          <ScheduleToSocialBox agentId={agentId} post={post} onChanged={onChanged} />
        )}

        {editorOpen && (
          <div className="mt-4 space-y-4 rounded-2xl border border-border bg-background/40 p-4">
            {/* Direct edit — on top, per Mike: "Place the edit feature just
                above the A/I part where you can get it feedback." Typing,
                pasting, or dictating with the mic all just change `draft`;
                Save writes it straight to the post (and, server-side in
                updateMarketingPost, logs it to feedback_history as an
                "edited" learning signal). */}
            <div>
              {/* Mic dropped here 2026-09-30 per Mike: "we do not need a
                  microphone above edit directly because they're just going
                  to change the text themselves" — dictation earns its keep
                  on the conversational feedback box below, not on a plain
                  text edit. Applies everywhere this panel appears (admin,
                  public review link). */}
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Edit directly</p>
              <AutoResizeTextarea
                value={draft}
                onChange={setDraft}
                minHeightPx={120}
                className="mt-2 w-full rounded-2xl bg-muted px-4 py-3 text-sm leading-relaxed outline-none ring-ring transition focus:ring-2"
              />
              <div className="mt-2 flex flex-wrap gap-2">
                <Button onClick={saveEdit} disabled={busy || draft === post.content}>
                  {busy ? "Saving…" : "Save"}
                </Button>
              </div>
            </div>

            {/* AI feedback — REWORKED 2026-11-24 into a real, persistent chat
                thread, per Mike: "I talked to it and totally rewrote things
                over and didnt take anything i typed into account. The user
                experience for the feedback tool should be no different than
                it is in Claude. So why arent we mimimcing that?" This used to
                be a single textarea that fired one full regeneration and
                closed the panel (see the removed submitFeedback above) — now
                it's a visible back-and-forth: the AI answers exactly what was
                typed (a question gets answered, not silently turned into a
                rewrite) and only updates the post's content when a change was
                actually asked for, same as a real chat. See
                sendPostFeedbackMessage in marketing.ts. */}
            <div className="border-t border-border pt-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Chat with the AI about this
                </p>
                {feedbackMessages.length > 0 && (
                  <button
                    onClick={clearFeedbackThread}
                    className="text-xs font-medium text-muted-foreground underline transition-colors hover:text-foreground"
                  >
                    {feedbackClearArmed ? "Click again to clear" : "Clear thread"}
                  </button>
                )}
              </div>
              {feedbackMessages.length > 0 && (
                <div className="mt-3 max-h-80 space-y-2 overflow-y-auto rounded-2xl border border-border bg-background/40 p-3">
                  {feedbackMessages.map((m) => (
                    <div key={m.id} className={`flex ${m.role === "assistant" ? "justify-start" : "justify-end"}`}>
                      <div
                        className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm ${
                          m.role === "assistant"
                            ? "border border-border bg-glass"
                            : "bg-primary text-primary-foreground"
                        }`}
                      >
                        {m.content}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">What should change?</span>
                <MicButton value={feedbackDraft} onChange={setFeedbackDraft} />
              </div>
              <textarea
                value={feedbackDraft}
                onChange={(e) => setFeedbackDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendFeedbackMessage();
                  }
                }}
                placeholder="What is off? Too formal, they never say this, make it shorter… (keep talking to refine it further)"
                className="mt-2 min-h-[80px] w-full rounded-2xl bg-muted px-4 py-3 text-sm outline-none ring-ring transition focus:ring-2"
              />
              {feedbackError && (
                <p className="mt-2 text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{feedbackError}</p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button onClick={sendFeedbackMessage} disabled={busy || feedbackSending || !feedbackDraft.trim()}>
                  {feedbackSending ? "Sending…" : "Send"}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

// "Schedule to Facebook / Instagram" box — added 2026-11-15 per Mike's
// screenshot of the Content Calendar: "beneath each social post there
// should be a box that says schedule here. We need a place where they
// actually connect their social media accounts to post." Connecting an
// account itself happens on the My Brand page (the "Connect Facebook &
// Instagram" card in voice.tsx, backed by getAgentSocialConnectStatus /
// generateAgentSocialConnectLink in voice-dna.ts) — this box only reads
// that connected state, and once it's connected, actually schedules THIS
// one post via scheduleAgentPostToSocial (src/lib/marketing.ts), which
// posts/schedules through Upload-Post. Full plan:
// claude/upload-post-scheduling-scoping.md.
function ScheduleToSocialBox({ agentId, post, onChanged }: { agentId: string; post: Post; onChanged: () => void }) {
  const meta = post.metadata;
  const existingStatus = meta?.upload_post_status ?? null;

  const [connectStatus, setConnectStatus] = useState<AgentSocialConnectStatus | null>(null);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [platforms, setPlatforms] = useState<UploadPostPlatform[]>([]);
  // "Publish now" vs "Schedule for later" — added 2026-11-15 per Mike:
  // "there shiuld be a publish now option in any and all scheduling."
  // Defaults to scheduling (the only option before this) so existing muscle
  // memory/date-time inputs don't move.
  const [publishMode, setPublishMode] = useState<"schedule" | "now">("schedule");
  const [date, setDate] = useState(() => (post.scheduled_for ? post.scheduled_for.slice(0, 10) : ""));
  const [time, setTime] = useState("09:00");
  const [facebookPageId, setFacebookPageId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Only loads once the box is opened — no point checking connection status
  // for every post card on a month with 20+ posts in it before the admin
  // has even looked at scheduling.
  useEffect(() => {
    if (!open || connectStatus || connectError) return;
    getAgentSocialConnectStatus({ data: { agentId } })
      .then((r) => {
        setConnectStatus(r);
        setPlatforms((prev) =>
          prev.length
            ? prev
            : (r.platforms.filter((p) => p === "instagram" || p === "facebook") as UploadPostPlatform[]),
        );
        if (r.facebookPages.length === 1) setFacebookPageId(r.facebookPages[0]!.id);
      })
      .catch((e) => setConnectError(e instanceof Error ? e.message : String(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, agentId]);

  const autoRefreshAttempted = useRef(false);
  useEffect(() => {
    if (autoRefreshAttempted.current || !socialPerformanceNeedsRefresh(meta)) return;
    autoRefreshAttempted.current = true;
    void refreshStatus();
    // One automatic attempt per card visit; manual refresh remains available.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post.id, existingStatus, meta?.upload_post_performance_attempted_at]);

  function togglePlatform(p: UploadPostPlatform) {
    setPlatforms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  }

  async function submitSchedule() {
    if (!platforms.length) {
      setError("Pick at least one platform.");
      return;
    }
    if (publishMode === "schedule" && !date) {
      setError("Pick a date to post.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      // Omitting scheduledDate entirely is what makes scheduleAgentPostToSocial
      // publish right now instead of queuing a scheduled job — see its
      // comment in marketing.ts.
      const scheduledDate =
        publishMode === "schedule" ? new Date(`${date}T${time || "09:00"}:00`).toISOString() : undefined;
      await scheduleAgentPostToSocial({
        data: {
          agentId,
          postId: post.id,
          platforms,
          ...(scheduledDate ? { scheduledDate, timezone } : {}),
          ...(facebookPageId ? { facebookPageId } : {}),
        },
      });
      setOpen(false);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function cancelSchedule() {
    setBusy(true);
    setError(null);
    try {
      await cancelAgentPostSchedule({ data: { agentId, postId: post.id } });
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function refreshStatus() {
    setRefreshing(true);
    setError(null);
    try {
      const result = await refreshAgentPostScheduleStatus({ data: { agentId, postId: post.id } });
      if (result.message) setError(result.message);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRefreshing(false);
    }
  }

  // Already scheduled, posted, or confirmed failed by Upload-Post — show
  // status instead of the schedule form. Gated on `!open` so the "Try again"
  // button on a failed post (below) can still get back to the open form —
  // without that, this branch would just return the status box again every
  // render no matter what setOpen(true) did.
  if (!open && (existingStatus === "scheduled" || existingStatus === "posted" || existingStatus === "failed")) {
    return (
      <div className="mt-3 rounded-2xl border border-border bg-background/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p
              className={`text-xs font-semibold uppercase tracking-wider ${
                existingStatus === "failed" ? "text-destructive" : "text-muted-foreground"
              }`}
            >
              {existingStatus === "posted" ? "Posted" : existingStatus === "failed" ? "Failed to post" : "Scheduled"} to{" "}
              {(meta?.upload_post_platforms ?? []).join(" & ") || "social"}
            </p>
            {meta?.upload_post_scheduled_for && (
              <p className="mt-1 text-sm">
                {new Date(meta.upload_post_scheduled_for).toLocaleString(undefined, {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </p>
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            {existingStatus !== "posted" && (
              <Button variant="secondary" onClick={refreshStatus} disabled={refreshing || busy}>
                {refreshing ? "Checking…" : "Refresh status"}
              </Button>
            )}
            {existingStatus === "scheduled" && (
              <Button variant="danger" onClick={cancelSchedule} disabled={busy}>
                {busy ? "Cancelling…" : "Cancel"}
              </Button>
            )}
            {existingStatus === "failed" && (
              <Button variant="secondary" onClick={() => setOpen(true)} disabled={busy}>
                Try again
              </Button>
            )}
          </div>
        </div>
        {existingStatus === "posted" && (
          <div className="mt-3">
            <SocialPostPerformancePanel
              performance={meta?.upload_post_performance}
              refreshing={refreshing}
              error={null}
              onRefresh={() => void refreshStatus()}
            />
          </div>
        )}
        {error && <p className="mt-2 text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{error}</p>}
      </div>
    );
  }

  if (!open) {
    return (
      <div className="mt-3">
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Schedule to Facebook / Instagram
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-3 rounded-2xl border border-border bg-background/40 p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Schedule to Facebook / Instagram
        </p>
        <button
          onClick={() => setOpen(false)}
          className="text-xs font-semibold text-muted-foreground hover:text-foreground hover:underline"
        >
          Close
        </button>
      </div>

      {connectError && (
        <p className="text-xs rounded bg-destructive px-1.5 py-0.5 text-white">
          Couldn't check connection status: {connectError}
        </p>
      )}

      {!connectStatus && !connectError && <p className="text-sm text-muted-foreground">Checking connection…</p>}

      {connectStatus && !connectStatus.connected && (
        <p className="text-sm text-muted-foreground">
          This agent hasn't connected Facebook or Instagram yet.{" "}
          <Link to="/voice" className="font-semibold text-primary underline">
            Connect on their My Brand page
          </Link>{" "}
          first, then come back here to schedule this post.
        </p>
      )}

      {connectStatus && connectStatus.connected && (
        <>
          <div className="flex flex-wrap gap-4">
            {(["instagram", "facebook"] as const).map((p) => (
              <label key={p} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={platforms.includes(p)}
                  disabled={!connectStatus.platforms.includes(p)}
                  onChange={() => togglePlatform(p)}
                />
                {p === "instagram" ? "Instagram" : "Facebook"}
                {!connectStatus.platforms.includes(p) && (
                  <span className="text-xs text-muted-foreground">(not connected)</span>
                )}
              </label>
            ))}
          </div>

          {platforms.includes("facebook") && connectStatus.facebookPages.length > 1 && (
            <label className="block text-xs text-muted-foreground">
              Facebook Page
              <select
                value={facebookPageId}
                onChange={(e) => setFacebookPageId(e.target.value)}
                className="mt-1 block w-full rounded-xl border border-border bg-glass px-3 py-2 text-sm outline-none"
              >
                <option value="">Choose a Page…</option>
                {connectStatus.facebookPages.map((pg) => (
                  <option key={pg.id} value={pg.id}>
                    {pg.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="flex flex-wrap gap-1 rounded-full border border-border bg-glass p-1 w-fit">
            {(["schedule", "now"] as const).map((pm) => (
              <button
                key={pm}
                onClick={() => setPublishMode(pm)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  publishMode === pm ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {pm === "now" ? "Publish now" : "Schedule for later"}
              </button>
            ))}
          </div>

          {publishMode === "schedule" && (
            <div className="flex flex-wrap gap-3">
              <label className="text-xs text-muted-foreground">
                Date
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="mt-1 block rounded-xl border border-border bg-glass px-3 py-1.5 text-sm outline-none"
                />
              </label>
              <label className="text-xs text-muted-foreground">
                Time
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="mt-1 block rounded-xl border border-border bg-glass px-3 py-1.5 text-sm outline-none"
                />
              </label>
            </div>
          )}

          {error && <p className="text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{error}</p>}

          <Button onClick={submitSchedule} disabled={busy}>
            {busy
              ? publishMode === "now"
                ? "Publishing…"
                : "Scheduling…"
              : publishMode === "now"
                ? "Publish now"
                : "Schedule it"}
          </Button>
        </>
      )}
    </div>
  );
}

// Photos capped at ~2000px on the long edge before upload — invisible for
// social content (which gets downsized again on posting anyway) but cuts
// storage 70-90% versus a raw phone photo. Runs entirely client-side via
// canvas, no library needed.
// Formats every browser already decodes and displays directly in an <img> —
// anything else (above all iPhone HEIC/HEIF, but also odd ones like TIFF/BMP)
// gets normalized to JPEG below so it actually shows up in the Media Library
// grid regardless of which device or app produced it. Added 2026-11-04 per
// Mike: "HEIC images do not display in media center... CAN WE CONVERT ALL
// IMAGES REGARDLESS OF THEIR FILE TYPE TO A PNG OR JPEG. We need all images
// to display."
const WEB_SAFE_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

async function resizeImage(file: File, maxEdge = 2000, quality = 0.85): Promise<File> {
  let source: File | Blob = file;
  // HEIC/HEIF can't be decoded by createImageBitmap in Chrome/Firefox/Edge
  // (only Safari supports it natively) — exactly why these showed up blank.
  // Phones and browsers are inconsistent about the MIME type they report for
  // these (often "", "image/heic", "image/heif", even
  // "application/octet-stream"), so detect by extension too.
  const looksHeic = file.type === "image/heic" || file.type === "image/heif" || /\.hei[cf]$/i.test(file.name);
  // Tracked separately from the createImageBitmap check below (2026-12-01)
  // so the error message can honestly say which step actually failed.
  let heicConversionFailed = false;
  if (looksHeic) {
    try {
      const heic2any = (await import("heic2any")).default;
      const converted = await heic2any({ blob: file, toType: "image/jpeg", quality });
      source = Array.isArray(converted) ? converted[0]! : converted;
    } catch {
      // Conversion failed (corrupt file, decoder hiccup) — fall through to
      // the normal decode path below; worst case the original HEIC uploads
      // as-is and the grid's existing "couldn't preview" fallback applies.
      heicConversionFailed = true;
    }
  }

  const bitmap = await createImageBitmap(source).catch(() => null);
  if (!bitmap) {
    // CHANGED 2026-12-01 per Mike: "[HEIC photos] are still not showing...
    // these need to be automatically converted." Root cause of why some
    // never actually get fixed: this branch used to just hand back
    // whatever we had — for a HEIC file heic2any couldn't decode, that was
    // STILL the original, STILL-undecodable file, quietly treated as a
    // normal, successful return value. The Media Library's own repair
    // button (fixBrokenThumb) calls this exact function to retry a broken
    // thumbnail — getting back "success" with the same unreadable bytes it
    // started with made it clear the "couldn't preview" state and claim the
    // photo was fixed, right up until the very next page load hit the
    // identical decode failure again and put the "Fix this photo" button
    // right back. heic2any genuinely can't decode every HEIC variant (some
    // newer iPhone formats, burst/depth-data shots) — not something this
    // app can force through — so the honest thing is to say so instead of
    // quietly handing back a broken result disguised as a fixed one.
    // Thrown only for the HEIC case specifically; a non-HEIC file that
    // still won't decode (an odd TIFF/BMP, say) keeps the old
    // return-the-original behavior below, unchanged.
    if (looksHeic) {
      throw new Error(
        heicConversionFailed
          ? "This HEIC photo couldn't be converted automatically — it may be a format heic2any can't read."
          : "This HEIC photo converted but still couldn't be read as an image.",
      );
    }
    // Still not decodable even after a HEIC conversion attempt — upload
    // whatever we have rather than losing the file outright.
    return source === file ? file : new File([source], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" });
  }
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && source === file && WEB_SAFE_IMAGE_TYPES.has(file.type)) return file; // already web-safe and small enough
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob) return file;
  return new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" });
}

// Overlay looks — started as the 2 Mike flagged from @adley's Reels
// ("some's just white text over screen, some's black text with a white box
// so it pops"). WIDENED 2026-12-01 per Mike's "more than 2 looks" ask: added
// "yellow" (same boxed layout as "box," bright yellow instead of white — the
// bold caption-card look most short-form apps default to) and "outline"
// (big white text with a black outline, no background box at all — the
// "meme text" look). Kept as 4 named presets rather than free color/font
// pickers, same reasoning as the original 2 — a handful of real choices,
// not another settings panel.
type TextOverlayStyle = OverlayStyleId;

// ADDED 2026-12-11 per Mike, off a real posted Instagram photo where a text
// block's left edge was visibly sliced off: "on photos, everything should
// automatically be on screen... some of the text is cut off here." Root
// cause — a text block's wrap width (widthPct, below) was always a flat
// percentage of the WHOLE photo, with no regard for how close to an edge
// its own xPct center actually was. A block centered off to one side (the
// "2+ text boxes" feature's own left/right default spots included — see
// DEFAULT_TEXT_POSITIONS) could easily be wrapped to a width wider than the
// actual room between its center and the nearest edge, so roughly half its
// own box would extend straight past that edge — invisible in the live
// editor only because its preview frame clips overflow (overflow-hidden on
// photoBoxRef/videoBoxRef below), never actually fixed, just hidden from
// view until the real exported image/video showed it for real. This shrinks
// a block's effective wrap width so it can never reach further than
// `marginPct` from whichever edge it's actually closest to, however far off
// center it's dragged — used by BOTH compositeTextOnPhoto's real canvas
// render below AND the live drag-and-drop preview's own CSS width, so what
// you see while dragging is what you actually get, not something the
// preview's own clipping was quietly papering over.
function safeOverlayWidthPct(xPct: number, widthPct: number, marginPct = 3): number {
  // Clamped internally (not left to each caller) so this behaves the same
  // whether it's fed an already-clamped xPct (compositeTextOnPhoto's own
  // render) or the raw 0-100 a live drag can produce (the preview boxes
  // below, via dragHandlers) — both end up measured from the same effective
  // position. CAUGHT BY TESTING 2026-12-11: an earlier version of this
  // function used a flat `Math.max(10, ...)` floor on the allowed width,
  // meant only to keep a block from shrinking to an invisible sliver — but
  // right at xPct 5 or 95 (exactly where entry.xPct/t.xPct/s.xPct already
  // get clamped to elsewhere in this file) that floor could itself push a
  // "safe" width back out past the margin it was supposed to enforce. A
  // quick standalone script checking every xPct from 0-100 against every
  // real widthPct this app uses caught it before it ever shipped. The floor
  // here (4) is small enough that, once xPct is clamped to 5-95, the real
  // formula (half * 2) is mathematically always at or above it on its own
  // — so this floor can never again override the margin it's meant to
  // respect, it's just a defensive minimum.
  const clampedX = Math.min(95, Math.max(5, xPct));
  const half = Math.min(clampedX, 100 - clampedX) - marginPct;
  const maxAllowedPct = Math.max(4, half * 2);
  return Math.min(widthPct, maxAllowedPct);
}

// Draws simple, bold text onto a photo, entirely client-side via canvas —
// same no-library approach as resizeImage above. Originally (2026-11-06)
// this used one fixed safe placement; WIDENED the same day per Mike's
// Canva-style request ("we need to be able to drag and drop the text...
// wherever we want on the photo") to a free x/y position the editor's drag
// UI controls, passed in as xPct/yPct (0-100, where 50/50 is dead center),
// and again the same day to a caller-controlled fontScale (1 = default
// size) per Mike: "you could insert the font size and make it larger."
// WIDENED again 2026-11-07, from a single text string to a LIST of them,
// per Mike's "combo" Reel builder ask — "you should be able to have 2+
// text boxes on the screen" applies to photos too now, not just video, so
// a photo can carry several independently-positioned text entries. Still
// one flat canvas draw, just looped per entry instead of drawn once.
async function compositeTextOnPhoto(
  imageUrl: string,
  texts: { text: string; xPct: number; yPct: number; fontScale: number; widthPct?: number }[],
  style: TextOverlayStyle,
  opts?: { aspect?: number },
): Promise<Blob> {
  // Measure with the real font: before it has loaded, lines wrap to a
  // stand-in font's widths.
  try {
    await document.fonts.load("800 40px Montserrat");
  } catch {
    // Falls back to the system font, measured and drawn alike.
  }
  const img = new Image();
  img.crossOrigin = "anonymous";
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Couldn't load this photo to add text to it."));
    img.src = imageUrl;
  });

  const maxEdge = 1600;
  const crop = opts?.aspect
    ? coverCrop(img.naturalWidth, img.naturalHeight, opts.aspect)
    : { sx: 0, sy: 0, sw: img.naturalWidth, sh: img.naturalHeight };
  const scale = Math.min(1, maxEdge / Math.max(crop.sw, crop.sh));
  const width = Math.max(1, Math.round(crop.sw * scale));
  const height = Math.max(1, Math.round(crop.sh * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't prepare this photo for text.");
  ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);

  for (const entry of texts) {
    const trimmed = entry.text.trim();
    if (!trimmed) continue;

    const spec = OVERLAY_STYLE_SPECS[style];
    const clampedFontScale = Math.min(3, Math.max(0.4, entry.fontScale || 1));
    const fontSize = Math.max(22, Math.round(width * 0.065 * clampedFontScale));
    const lineHeight = fontSize * 1.25;
    ctx.font = `800 ${fontSize}px Montserrat, system-ui, -apple-system, Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // Only "box"/"yellow" add this background padding around the text, but
    // it's computed either way (cheap, fontSize-only) so the edge-safety
    // math below can account for it regardless of style.
    const padX = fontSize * OVERLAY_BOX.padXEm;
    const padY = fontSize * OVERLAY_BOX.padYEm;

    // Clamped xPct/yPct moved up here (was computed further down, after the
    // wrap) — FIXED 2026-12-11, see safeOverlayWidthPct's own comment above
    // for the bug this closes: wrap width now also depends on where this
    // block's center actually sits, not just its own requested widthPct.
    const xPctClamped = Math.min(95, Math.max(5, entry.xPct));
    const centerX = width * (xPctClamped / 100);
    // Per-entry wrap width, 2026-12-06: this used to be one shared 84%-wide
    // margin for every text block on the photo; 2026-12-11, also shrunk to
    // whatever room is actually left between this block's own center and
    // its nearest edge (accounting for the box background's own padding, if
    // this style has one), so a block dragged — or auto-placed — off
    // center can never wrap wide enough to run past that edge.
    const requestedWidthPct = Math.min(98, Math.max(20, entry.widthPct ?? 84));
    const safeWidthPct = safeOverlayWidthPct(xPctClamped, requestedWidthPct);
    const maxLineWidth = Math.max(fontSize * 2, width * (safeWidthPct / 100) - padX * 2);

    // Simple word-wrap to the safe width.
    const words = trimmed.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(test).width > maxLineWidth) {
        lines.push(line);
        line = word;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    if (!lines.length) lines.push(trimmed);

    const totalTextHeight = lines.length * lineHeight;
    // Vertical counterpart of the same fix — FIXED 2026-12-11: a tall stack
    // of wrapped lines centered near the top or bottom of the photo could
    // still run past that edge even though horizontal overflow is now
    // covered above. Rather than truncate anything, nudge the block's
    // center up/down just enough that the whole stack (plus this style's
    // own box padding, if any) fits between the top and bottom margins —
    // "automatically on screen" the same way the horizontal fix is, not a
    // hard cutoff.
    const marginY = Math.max(fontSize * 0.4, height * 0.03);
    const halfBlockHeight = totalTextHeight / 2 + (spec.background ? padY : 0);
    const minCenterY = marginY + halfBlockHeight;
    const maxCenterY = height - marginY - halfBlockHeight;
    const rawCenterY = height * (Math.min(95, Math.max(5, entry.yPct)) / 100);
    const centerY = minCenterY <= maxCenterY ? Math.min(maxCenterY, Math.max(minCenterY, rawCenterY)) : height / 2;
    const startY = centerY - totalTextHeight / 2 + lineHeight / 2;

    if (spec.background) {
      const maxMeasured = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const boxW = maxMeasured + padX * 2;
      const boxH = totalTextHeight + padY * 2;
      const boxX = centerX - boxW / 2;
      const boxY = startY - lineHeight / 2 - padY;
      ctx.fillStyle = spec.background;
      if (typeof ctx.roundRect === "function") {
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, fontSize * OVERLAY_BOX.radiusEm);
        ctx.fill();
      } else {
        ctx.fillRect(boxX, boxY, boxW, boxH);
      }
    }
    // The edge (outline or halo) is the same set of shifted flat copies the
    // preview and the finished video draw.
    if (spec.edge) {
      ctx.save();
      ctx.globalAlpha = spec.edge.opacity;
      ctx.fillStyle = spec.edge.color;
      for (const o of overlayEdgeOffsets(style, fontSize)) {
        lines.forEach((l, i) => ctx.fillText(l, centerX + o.dx, startY + i * lineHeight + o.dy));
      }
      ctx.restore();
    }
    ctx.fillStyle = spec.color;
    lines.forEach((l, i) => ctx.fillText(l, centerX, startY + i * lineHeight));
  }

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!blob) throw new Error("Couldn't render this photo with text.");
  return blob;
}

// Small helper — spreadable pointer handlers that turn a drag anywhere
// inside `containerRef` into an x/y percentage of that container's box,
// reported to `onMove`. setPointerCapture means the element keeps getting
// move events even once the pointer leaves it mid-drag, so no window-level
// listener bookkeeping/cleanup is needed. Shared by the photo editor's
// single text handle and the video editor's per-segment handles below.
function dragHandlers(
  containerRef: React.RefObject<HTMLDivElement | null>,
  onMove: (xPct: number, yPct: number) => void,
  onEnd?: () => void,
) {
  function toPct(e: React.PointerEvent) {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return null;
    return {
      x: Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100)),
      y: Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100)),
    };
  }
  return {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      const pct = toPct(e);
      if (pct) onMove(pct.x, pct.y);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.buttons !== 1) return;
      const pct = toPct(e);
      if (pct) onMove(pct.x, pct.y);
    },
    onPointerUp: () => onEnd?.(),
    onPointerCancel: () => onEnd?.(),
  };
}

// The text block's own corner resize handle — added 2026-12-06 per Mike:
// "I should be able to... grab the corner of the copy so it would expand
// vertical or horizontal based upon how I drag it... just from pinching the
// corner." A text block has no independent "height" to drag (its height is
// just whatever its wrapped lines add up to) — the one real lever is wrap
// WIDTH, which is exactly what was missing and exactly what controls
// "very, very vertical" (narrow width -> text wraps into many short lines ->
// tall stack) versus wider/shorter. So this is a horizontal-only drag,
// anchored to the block's own current width rather than an absolute
// position (unlike dragHandlers above, since the block is centered on its
// xPct/yPct and growing it needs a delta from wherever it already was, not
// a fresh absolute spot). e.stopPropagation() keeps this from also
// triggering the block's own drag-to-reposition handler underneath it.
function widthResizeHandlers(
  containerRef: React.RefObject<HTMLDivElement | null>,
  getWidthPct: () => number,
  onResize: (widthPct: number) => void,
) {
  return {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (e.buttons !== 1) return;
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || !rect.width) return;
      // FIXED 2026-12-07 per Mike: "drag on the video doesn't work, i see it
      // now but it doesn't grab it when you click." Reproduced this live:
      // the old version remembered where the drag started and how wide the
      // block was then, in two plain variables set only once, in
      // onPointerDown. But every width change here also saves this block's
      // new width, which redraws the whole editor — and redrawing calls
      // this function again from scratch, handing the handle a BRAND NEW
      // pair of those remembered variables (reset to their defaults)
      // WHILE THE SAME DRAG WAS STILL HAPPENING. Every move of the mouse
      // after the very first one was then measured from the wrong, reset
      // starting point, so the box would barely move, snap to the wrong
      // size, or appear to not respond at all depending on exactly when
      // that redraw landed — which matched exactly what Mike was seeing.
      // The browser's own e.movementX (how far the pointer moved since the
      // LAST move, not since the drag began) and reading the block's width
      // fresh each time via getWidthPct() need no remembered starting point
      // at all, so a redraw mid-drag can no longer throw the math off.
      const deltaPct = (e.movementX / rect.width) * 100 * 2;
      onResize(Math.min(98, Math.max(20, Math.round(getWidthPct() + deltaPct))));
    },
  };
}

// Brightness (0 to 1) and contrast of the band of a photo that sits behind
// its text, for picking a readable text style in the one-tap setup.
async function sampleBrightness(url: string, yPct: number): Promise<{ mean: number; contrast: number }> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Couldn't read this photo."));
    img.src = url;
  });
  const canvas = document.createElement("canvas");
  canvas.width = 48;
  canvas.height = 48;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't read this photo.");
  ctx.drawImage(img, 0, 0, 48, 48);
  const y0 = Math.max(0, Math.min(36, Math.round((yPct / 100) * 48) - 6));
  const d = ctx.getImageData(4, y0, 40, 12).data;
  let sum = 0;
  let squares = 0;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) {
    const l = (0.2126 * (d[i] ?? 0) + 0.7152 * (d[i + 1] ?? 0) + 0.0722 * (d[i + 2] ?? 0)) / 255;
    sum += l;
    squares += l * l;
    n++;
  }
  const mean = n ? sum / n : 0.5;
  return { mean, contrast: Math.sqrt(Math.max(0, (n ? squares / n : 0.25) - mean * mean)) };
}

const RENDER_STEPS = ["Sending your clips", "Building your video", "Saving to your library"] as const;

// Videos an open editor is already showing progress for, so the page notice
// below does not show a second one for them.
const editorTrackedRenders = new Set<string>();
const RENDER_JOBS_EVENT = "ymd-render-jobs-changed";

// Watches videos that are finishing without an editor open: one started
// before the editor was closed, or before the page was left. The server
// saves each one and puts it on its post; this shows that it is happening,
// says when it is done and refreshes the list.
function RenderJobsWatcher({ agentId, onFinished }: { agentId: string; onFinished: () => void }) {
  const [pending, setPending] = useState(0);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const onFinishedRef = useRef(onFinished);
  useEffect(() => {
    onFinishedRef.current = onFinished;
  }, [onFinished]);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let running = false;
    async function check() {
      if (running) return;
      running = true;
      if (timer) clearTimeout(timer);
      try {
        const { jobs } = await listReelRenderJobs({ data: { agentId } });
        if (stopped) return;
        const mine = jobs.filter((j) => !editorTrackedRenders.has(j.renderId));
        const finished = mine.filter((j) => j.status === "done" || j.status === "failed");
        const waiting = mine.filter((j) => j.status === "rendering" || j.status === "saving");
        setPending(waiting.length);
        if (finished.length) {
          await ackReelRenderJobs({ data: { agentId, renderIds: finished.map((j) => j.renderId) } });
          const failed = finished.find((j) => j.status === "failed");
          const loose = finished.find((j) => j.status === "done" && !j.attached);
          setNotice(
            failed
              ? { ok: false, text: failed.error ?? "A video could not be finished. Please try again." }
              : loose
                ? { ok: true, text: "Your video is ready. It is saved in your Media Library." }
                : { ok: true, text: "Your video is ready and on its post." },
          );
          if (finished.some((j) => j.status === "done")) onFinishedRef.current();
        }
        if (waiting.length && !stopped) timer = setTimeout(check, 4000);
      } catch {
        if (!stopped) timer = setTimeout(check, 15000);
      } finally {
        running = false;
      }
    }
    void check();
    const onChange = () => void check();
    window.addEventListener(RENDER_JOBS_EVENT, onChange);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener(RENDER_JOBS_EVENT, onChange);
    };
  }, [agentId]);

  if (!pending && !notice) return null;
  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-[100] w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-background p-3 shadow-2xl"
    >
      {pending > 0 && (
        <>
          <span className="block text-xs font-semibold">
            {pending > 1 ? `Finishing ${pending} videos…` : "Finishing your video…"}
          </span>
          <span className="mt-1.5 block h-1.5 w-full overflow-hidden rounded-full bg-border">
            <span className="block h-full w-1/3 animate-pulse rounded-full bg-primary" />
          </span>
          <span className="mt-1.5 block text-[11px] text-muted-foreground">
            You can keep working or leave. It will be saved on its post.
          </span>
        </>
      )}
      {notice && (
        <div className={`flex items-start justify-between gap-2 ${pending > 0 ? "mt-2" : ""}`}>
          <span className={`text-xs font-semibold ${notice.ok ? "" : "text-destructive"}`}>{notice.text}</span>
          <button
            onClick={() => setNotice(null)}
            className="shrink-0 text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            Close
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}

// Shown while a video is being finished: the three steps, a bar and a time
// estimate, plus a way to keep working while it runs (Mike, 2026-12-13).
function RenderProgress({
  phase,
  elapsedSec,
  estimateSec,
  onMinimize,
}: {
  phase: 0 | 1 | 2;
  elapsedSec: number;
  estimateSec: number;
  onMinimize?: () => void;
}) {
  const pct = renderProgressPct(phase, elapsedSec, estimateSec);
  const remaining = Math.max(0, Math.round(estimateSec - elapsedSec));
  return (
    <div role="status" aria-live="polite">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {RENDER_STEPS.map((label, i) => (
          <span
            key={label}
            className={`flex items-center gap-1 text-[11px] font-semibold ${
              i < phase ? "text-muted-foreground" : i === phase ? "text-primary" : "text-muted-foreground/60"
            }`}
          >
            <span
              className={`flex h-4 w-4 items-center justify-center rounded-full border text-[9px] ${
                i < phase ? "border-primary bg-primary text-primary-foreground" : "border-current"
              }`}
            >
              {i < phase ? "✓" : i + 1}
            </span>
            {label}
          </span>
        ))}
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-border">
        <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {phase === 2 ? "Almost done…" : remaining > 3 ? `About ${remaining} seconds left` : "Almost done…"}
        </span>
        {onMinimize && (
          <button onClick={onMinimize} className="text-xs font-semibold text-primary hover:underline">
            Keep working while this finishes
          </button>
        )}
      </div>
    </div>
  );
}

function renderProgressPct(phase: 0 | 1 | 2, elapsedSec: number, estimateSec: number): number {
  if (phase === 0) return 5;
  if (phase === 2) return 96;
  return Math.round(Math.min(92, 10 + 82 * (elapsedSec / Math.max(1, estimateSec))));
}

// Plays one music sample at the level of the editor's Volume slider, so the
// slider is heard at once without making a new sample.
function MusicSamplePlayer({ src, volume, autoPlay }: { src: string; volume: number; autoPlay?: boolean }) {
  const ref = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    if (ref.current) ref.current.volume = Math.min(1, Math.max(0, volume));
  }, [volume, src]);
  return <audio ref={ref} controls autoPlay={autoPlay ?? false} src={src} className="h-8 w-full max-w-xs" />;
}

// Matches TextOverlayStyle's 4 presets (marketing.ts's shotstackTextAsset and
// this file's compositeTextOnPhoto both mirror the same 4 looks so what's
// previewed here matches what actually renders).
type OverlayStyle = OverlayStyleId;

// The finished video draws on-screen text in Montserrat ExtraBold (see
// shotstackTextAsset), so the preview and the saved photo use it too and the
// lines wrap the same way in both.
const OVERLAY_FONT_FAMILY = '"Montserrat", system-ui, Arial, sans-serif';

// FIXED 2026-12-07 per Mike: "This photo, the text you see on screen here...
// was nowhere near this big when I saved it inside of the photo editor. It
// was way smaller than this." Confirmed and root-caused: this used to be a
// flat 20px no matter what, regardless of how big the actual photo/video
// really is or how big this editor happens to be drawing its preview on
// screen — while the REAL output (compositeTextOnPhoto for photos,
// shotstackTextAsset in marketing.ts for video, both just fixed to match)
// sizes its text as a FIXED PERCENTAGE of the real photo/frame's own pixel
// width (6.5%). A modern phone photo is routinely 3000-4000+ real pixels
// wide while this editor only ever draws its preview a few hundred CSS
// pixels wide — so the preview's old flat 20px was a much SMALLER share of
// the picture than what the real output would end up using, and the
// finished text came out looking far bigger than expected. Taking in the
// preview's own actual on-screen width (previewFrameWidthPx, measured live
// by a ResizeObserver below) and applying that exact same 6.5% ratio to IT
// instead of a flat number means the text previewed here is always the
// same PROPORTION of the picture as what actually renders — true for any
// real photo resolution and at any size this editor happens to be drawn.
function overlayTextStyle(style: OverlayStyle, fontScale: number, previewFrameWidthPx = 300): React.CSSProperties {
  const fontSize = `${Math.max(10, Math.round((previewFrameWidthPx || 300) * 0.065 * Math.min(3, Math.max(0.4, fontScale || 1))))}px`;
  // Colours, box and edge all come from the shared style table, the same
  // one the saved photo and the finished video use.
  const spec = OVERLAY_STYLE_SPECS[style];
  const base: React.CSSProperties = { color: spec.color, fontSize, fontFamily: OVERLAY_FONT_FAMILY };
  if (spec.background) {
    return {
      ...base,
      background: spec.background,
      borderRadius: `${OVERLAY_BOX.radiusEm}em`,
      padding: `${OVERLAY_BOX.padYEm}em ${OVERLAY_BOX.padXEm}em`,
    };
  }
  const textShadow = overlayTextShadow(style, parseFloat(fontSize));
  return textShadow ? { ...base, textShadow } : base;
}

// A small "–"/"+" font-size control shared by the photo and video editors —
// added 2026-11-06 per Mike: "the actual text box should be able to...
// insert the font size and make it larger."
function FontSizeControl({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Size</span>
      <button
        onClick={() => onChange(Math.max(0.4, Math.round((value - 0.2) * 10) / 10))}
        className="flex h-6 w-6 items-center justify-center rounded-full border border-border text-xs font-bold transition-colors hover:bg-secondary"
      >
        –
      </button>
      <span className="w-10 text-center text-[11px] text-muted-foreground">{Math.round(value * 100)}%</span>
      <button
        onClick={() => onChange(Math.min(3, Math.round((value + 0.2) * 10) / 10))}
        className="flex h-6 w-6 items-center justify-center rounded-full border border-border text-xs font-bold transition-colors hover:bg-secondary"
      >
        +
      </button>
    </div>
  );
}

const MAX_TEXTS_PER_CLIP = 5;
const MIN_SEGMENT_SECONDS = 0.3;
const MAX_REEL_CLIPS = 8;
const MIN_CLIP_TRIM_SECONDS = 1;

// A new text block's starting spot cycles through these instead of always
// landing dead center — per Mike: "each text block created needs to...
// not overlap in the original. This means you should be able to have 2+
// text boxes on the screen." Every new block used to default to the exact
// same xPct/yPct, so two blocks visible at the same moment rendered
// stacked on top of each other and looked like one box instead of two.
// Still fully draggable afterward — this just keeps a fresh block from
// being born invisible under an existing one.
const DEFAULT_TEXT_POSITIONS = [
  { x: 50, y: 28 },
  { x: 50, y: 72 },
  { x: 28, y: 50 },
  { x: 72, y: 50 },
  { x: 50, y: 50 },
];

type PhotoTextEntry = {
  id: string;
  text: string;
  xPct: number;
  yPct: number;
  fontScale: number;
  // Added 2026-12-06 per Mike: "I should be able to expand or detract, like
  // grab the corner of the copy so it would expand vertical or horizontal
  // based upon how I drag it... the copy is very, very vertical." There was
  // no way to widen a text block's wrap width before this — it was always a
  // fixed 90% of the frame (see the maxWidth comment this replaces below),
  // so a long caption on a narrow/portrait photo had little choice but to
  // wrap into many short, tall-stacking lines. Dragging the new resize
  // handle (bottom-right corner of the block) changes this instead of
  // relying on one fixed number — wider means fewer, longer lines; narrower
  // means more, shorter ones. Optional so an already-saved text block from
  // before this existed just falls back to that same old 90% default
  // everywhere this is read (see each reader's own `?? 90`/`?? 84`).
  widthPct?: number;
};

type VideoTextSegment = {
  id: string;
  text: string;
  // LOCAL to this clip's own trimmed window — 0 means right at trimStartSec,
  // not the combined Reel's absolute timeline (submitReelRender in
  // marketing.ts does that math once it knows where each clip lands).
  startSec: number;
  endSec: number;
  xPct: number;
  yPct: number;
  fontScale: number;
  // See the matching field on PhotoTextEntry above — same drag-to-resize
  // fix, same reasoning, just for a video clip's text segments instead.
  widthPct?: number;
};

// One item in the Reel's sequence — REBUILT 2026-11-07 per Mike's "combo"
// ask: "we need a way to trim video too... add another video for a
// reel... start with one video and then have the option to upload a
// picture or video... this allows us to tell the story." A discriminated
// union rather than one shape with a pile of optional fields, since a
// photo clip and a video clip genuinely carry different data (a display
// duration vs. a source length to trim into) and this keeps the two from
// ever being mixed up at the type level.
type ReelClip =
  | {
      id: string;
      kind: "photo";
      url: string;
      photoDurationSec: number;
      // Added 2026-12-11 — a photo clip never tracked its own real pixel
      // dimensions before, only a video clip did. 0 until probeImageFromUrl
      // (below) resolves, same "still probing" convention sourceWidthPx/
      // sourceHeightPx already use on the video variant. See startRender's
      // own comment for why this needed adding: the render's shared output
      // canvas used to be based on "the first VIDEO clip's own size, or a
      // flat 1280x720 fallback if there isn't one" — silently wrong for any
      // photo-only (or photo-first) Reel, which is the common case.
      sourceWidthPx: number;
      sourceHeightPx: number;
      texts: PhotoTextEntry[];
    }
  | {
      id: string;
      kind: "video";
      url: string;
      // 0 until probeVideoFromUrl (below) resolves — doubles as the
      // "still probing" flag, since a real video is never 0 seconds long.
      sourceDurationSec: number;
      sourceWidthPx: number;
      sourceHeightPx: number;
      trimStartSec: number;
      trimEndSec: number;
      texts: VideoTextSegment[];
    };

// Reads a video's real duration and pixel dimensions from its URL alone.
// Used to probe every video clip added to the Reel — not just whichever
// one is currently active/visible — so trim bounds and output size are
// ready before a render needs them.
const OVERLAY_STYLE_LABELS = Object.fromEntries(
  OVERLAY_STYLES.map((id) => [id, OVERLAY_STYLE_SPECS[id].label]),
) as Record<OverlayStyle, string>;

/** A clip's shape as width / height; a tall phone shape until it has been read. */
function clipAspect(c: ReelClip): number {
  return c.sourceWidthPx && c.sourceHeightPx ? c.sourceWidthPx / c.sourceHeightPx : 9 / 16;
}

/** Only what the user can change in a clip, so reading a file's size is not an Undo step. */
function clipEditSignature(clips: ReelClip[]): string {
  return JSON.stringify(
    clips.map((c) =>
      c.kind === "photo" ? [c.id, c.photoDurationSec, c.texts] : [c.id, c.trimStartSec, c.trimEndSec, c.texts],
    ),
  );
}

/** Moves a video's text blocks so that blocks on screen at the same time never touch. */
function tidyVideoTexts(texts: VideoTextSegment[], aspect: number): VideoTextSegment[] {
  const placed: VideoTextSegment[] = [];
  for (const t of [...texts].sort((a, b) => a.startSec - b.startSec)) {
    const concurrent = placed.filter((p) => p.startSec < t.endSec && t.startSec < p.endSec);
    placed.push(
      placeNewBlock(concurrent, { ...t, xPct: 50, yPct: 70, widthPct: Math.min(86, t.widthPct ?? 80) }, aspect),
    );
  }
  return texts.map((t) => placed.find((p) => p.id === t.id) ?? t);
}

function probeVideoFromUrl(url: string): Promise<{ durationSec: number; widthPx: number; heightPx: number }> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () => {
      resolve({
        durationSec: video.duration || 0.5,
        widthPx: video.videoWidth || 0,
        heightPx: video.videoHeight || 0,
      });
    };
    video.onerror = () => resolve({ durationSec: 0.5, widthPx: 0, heightPx: 0 });
    video.src = url;
  });
}

// The photo half of the same idea (2026-12-11) — reads a photo's real pixel
// dimensions from its URL alone, the same way probeVideoFromUrl does for
// video, so a Reel's shared output canvas (see startRender) can be based on
// whichever clip is actually first, not only a video.
function probeImageFromUrl(url: string): Promise<{ widthPx: number; heightPx: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ widthPx: img.naturalWidth || 0, heightPx: img.naturalHeight || 0 });
    img.onerror = () => resolve({ widthPx: 0, heightPx: 0 });
    img.src = url;
  });
}

// The text tool itself — a pencil icon away from any photo or video already
// attached to a post, email, or Reel in the Content Calendar. REBUILT
// 2026-11-06 per Mike into a Canva-style drag-and-drop editor, then REBUILT
// AGAIN 2026-11-07 into a full Reel builder — "we need a way to trim video
// too. But add another video for a reel. You would start with one video
// and then have the option to upload a picture of video. Same with all
// this tool works with combo or photo only or video. This allows us to
// tell the story." So this edits a SEQUENCE of 1+ clips (any mix of photos
// and videos), each trimmable (video) or timed (photo), each with its own
// draggable, independently-timed text — not just whichever single photo or
// video was clicked on to open it.
//
// A single photo with nothing else added still composites instantly and
// for free, right here in the browser (compositeTextOnPhoto, plain
// <canvas>) — the one case that doesn't need Shotstack. Everything else
// (any video, or 2+ clips of any kind) goes through Shotstack
// (submitReelRender/checkVideoTextRenderStatus/finalizeVideoTextRender,
// marketing.ts), since this app's hosting (Cloudflare's edge runtime, via
// Lovable/Nitro) can't run a video encoder itself.
/**
 * Opens the text editor on the clean original. When what is showing already
 * has text in the picture and its original is not on record, it explains what
 * to do instead of opening, so text is never put on top of text.
 */
function TextEditorGate({
  saved,
  ...props
}: Parameters<typeof TextOverlayEditor>[0] & { saved: unknown }) {
  const current = { url: props.mediaUrl, mediaType: props.mediaType };
  if (needsOriginal(current, saved)) {
    return (
      <Dialog open onOpenChange={(open) => !open && props.onClose()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>This {props.mediaType} already has text on it</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Adding more text here would put new words on top of the old ones. Switch back to the original{" "}
            {props.mediaType} without text (Change photo), then press Add Text again.
          </p>
          <div className="flex justify-end">
            <Button onClick={props.onClose}>Got it</Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }
  const src = editorSource(current, saved);
  return <TextOverlayEditor {...props} mediaUrl={src.url} mediaType={src.mediaType} />;
}

function TextOverlayEditor({
  agentId,
  mediaUrl,
  mediaType,
  suggestions,
  renderTarget,
  onClose,
  onReplaced,
  onRendered,
}: {
  agentId: string;
  mediaUrl: string;
  mediaType: "photo" | "video";
  suggestions: string[];
  // Where a finished video goes. The server saves it and puts it there
  // itself, so it is not lost when this page is closed.
  renderTarget: RenderTarget;
  // Called once a finished video is saved and on its post.
  onRendered: () => void;
  onClose: () => void;
  // Called once the edited photo/video is saved into the Media Library, so
  // the caller (PostCard/EmailPhotosPanel/ReelPhotosPanel) can swap whatever
  // was attached for this new derived file.
  onReplaced: (result: { id: string; url: string }) => void;
}) {
  const [style, setStyle] = useState<OverlayStyle>("white");
  const [error, setError] = useState<string | null>(null);
  // False until the user changes the text the editor opened with; while
  // false, that text may still be re-laid out automatically.
  const seedTouchedRef = useRef(false);
  // Set right before an automatic change to the clips so Undo skips it.
  const skipUndoRef = useRef(false);

  // ---- Background music — added 2026-12-01 per Mike: "we're going to
  // need music too." An empty musicPrompt means no music, same render as
  // before this existed. Describing the mood in plain words and letting
  // Shotstack's own AI generate a brand-new track from it (see
  // submitReelRender in marketing.ts) means there's no song library to
  // host or license ourselves — every track is original to that one Reel.
  const [musicPrompt, setMusicPrompt] = useState("");
  const [musicVolume, setMusicVolume] = useState(0.5);
  // ---- Original video audio volume — added 2026-12-02 per Mike: "Need
  // ability to drown out main video. So there is volume for music slide
  // above the video. do the same thing but for the original audio. We may
  // want to keep it we may want to make it mute, but we have the option."
  // Replaces the previous round's automatic behavior (every video clip's
  // own audio got hard-muted the instant music was turned on, with no way
  // to dial it instead) with a plain manual slider, same pattern as the
  // music volume slider right below it. Defaults to 1 (full) — the same
  // volume every Reel's original audio has always played at, music or not —
  // so nothing changes on its own; turning music on no longer silently
  // mutes anything, it's now a choice made right here.
  const [videoAudioVolume, setVideoAudioVolume] = useState(1);

  // ---- Music preview — added 2026-12-02 per Mike: "We need to be able to
  // at least hear the sound what is it doesnt fit? Need to allow sound on
  // preview also if we want to apply it as background music too." Shotstack
  // only ever generates the real AI music track as part of an actual
  // render (there's no separate "just generate the audio" API elsewhere),
  // so "preview it" here means a real, but small and audio-only, Shotstack
  // render, rendered as a quick standalone mp3 so it can actually be
  // listened to before committing to a full video render. musicPreviewUrl
  // holds the finished preview's playable link; musicPreviewSignature
  // fingerprints exactly what it was generated from (the prompt and the
  // volume) so that if either changes after previewing, the stale preview
  // is never silently shown as current — see musicPreviewStillValid below.
  // SHORTENED 2026-12-07 per Mike: "it takes way too long for it to
  // preview... got to be fixed" — this preview used to render at the
  // Reel's real full length specifically so the exact same file could be
  // reused verbatim as Finalize's actual background track (what Mike heard
  // is what he'd get). It's now always a short, fast sample instead — see
  // generateMusicPreview's own comment — purely for telling moods apart;
  // Finalize always asks for its own fresh, full-length take from the same
  // prompt/volume (see startRender), never the literal previewed file.
  const [musicPreviewUrl, setMusicPreviewUrl] = useState<string | null>(null);
  const [musicPreviewSignature, setMusicPreviewSignature] = useState<string | null>(null);
  const [musicPreviewState, setMusicPreviewState] = useState<"idle" | "rendering" | "error">("idle");
  const [musicPreviewError, setMusicPreviewError] = useState<string | null>(null);
  const musicPreviewPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // ADDED 2026-12-07 per Mike, after live-testing the Shotstack fix: "I
  // switched the type of music, and it didn't switch. It stayed on the one
  // I originally chose... You need to be able to shut down the music and
  // be able to play a variety of different samples before you come in and
  // pick one." Two real things were going on here. First, picking a
  // different mood pill only changes `musicPrompt` — it was never supposed
  // to auto-preview (each preview is a real, billed Shotstack render, see
  // the comment below), but the OLD preview's player kept sitting there
  // looking completely unchanged, with only a small muted-gray caption
  // underneath explaining it was now stale — easy to miss, and it genuinely
  // LOOKS like nothing happened. Second, actually hearing several moods
  // back-to-back meant a real render (several seconds) for every single
  // one, even flipping back to a mood already previewed a minute ago. This
  // cache fixes the second part directly: every finished preview is kept
  // here, keyed by its exact signature (mood/prompt + volume + Reel length,
  // same fingerprint musicPreviewStillValid already uses), so switching
  // back to a mood already sampled this session plays it back instantly
  // instead of re-rendering. The first part is fixed below by no longer
  // showing the stale player at all once the signature no longer matches.
  const musicPreviewCacheRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    return () => {
      if (musicPreviewPollRef.current) clearInterval(musicPreviewPollRef.current);
    };
  }, []);

  // ---- The clip sequence --------------------------------------------------
  // Seeded with whatever the pencil icon was clicked on; "+ Add clip" below
  // appends more.
  // Added 2026-12-01 per Mike, re: "Scan my videos" (and the matching photo
  // scan): the suggested overlay lines were already generated by Claude and
  // already made it into `suggestions` below — but every clip used to start
  // with an empty `texts: []`, and nothing anywhere auto-placed them. They
  // only ever showed up as click-to-add chips further down this editor (see
  // the `suggestions.map` chip lists), so opening a freshly-scanned video or
  // photo here always looked untouched, with the suggestions sitting off to
  // the side doing nothing until someone clicked each one by hand. Mike's
  // own words: "there are no text suggestions to play over the video. They
  // should not only be listed below but already placed on the video." A
  // photo's duration is fixed and known immediately, so for a photo clip
  // this seeds `texts` straight from `suggestions` right here. A video
  // clip's real duration isn't known yet at this point (it's probed async,
  // see the effect right below) — that effect seeds a video's texts once
  // its duration actually arrives.
  const initialPhotoTexts: PhotoTextEntry[] =
    mediaType === "photo"
      ? // Stacked with a gap so no two start on top of each other; restacked
        // with the photo's real shape once it has been read (see below).
        stackBlocks(
          suggestions.slice(0, MAX_TEXTS_PER_CLIP).map((text) => ({
            id: crypto.randomUUID(),
            text,
            xPct: 50,
            yPct: 60,
            fontScale: 1,
            widthPct: 80,
          })),
          3 / 4,
        )
      : [];
  const [clips, setClips] = useState<ReelClip[]>(() => [
    mediaType === "photo"
      ? {
          id: crypto.randomUUID(),
          kind: "photo",
          url: mediaUrl,
          photoDurationSec: DEFAULT_PHOTO_DURATION_SEC,
          sourceWidthPx: 0,
          sourceHeightPx: 0,
          texts: initialPhotoTexts,
        }
      : {
          id: crypto.randomUUID(),
          kind: "video",
          url: mediaUrl,
          sourceDurationSec: 0,
          sourceWidthPx: 0,
          sourceHeightPx: 0,
          trimStartSec: 0,
          trimEndSec: 0,
          texts: [],
        },
  ]);
  const seedClipId = clips[0]!.id;
  const [activeClipId, setActiveClipId] = useState<string>(clips[0]!.id);
  const activeClip = clips.find((c) => c.id === activeClipId) ?? clips[0]!;
  // Narrowed, stable aliases for the JSX below — sidesteps relying on
  // TypeScript's narrowing of `activeClip` carrying through every nested
  // closure (onLoadedMetadata, the .map callbacks, etc.) by just giving
  // each branch its own already-narrowed constant instead.
  const photoClip = activeClip.kind === "photo" ? activeClip : null;
  const videoClip = activeClip.kind === "video" ? activeClip : null;

  // Same per-clip length math `startRender` already uses when it builds
  // backgroundClips (photo: its own photoDurationSec; video: trimmed
  // length) — still sent along to generateMusicPreview as a rough hint,
  // though the server now caps the actual preview render to a short sample
  // regardless (see its own comment) rather than rendering this full
  // length.
  const totalReelDurationSec = clips.reduce(
    (sum, c) =>
      sum + (c.kind === "photo" ? c.photoDurationSec : Math.max(MIN_SEGMENT_SECONDS, c.trimEndSec - c.trimStartSec)),
    0,
  );

  // CHANGED 2026-12-07 — no longer includes the Reel's total length. That
  // was only ever part of this fingerprint because a length change used to
  // mean the previously-rendered preview could no longer be reused verbatim
  // as the real background track (see the dropped musicPreviewAudioUrl
  // comment on startRender below) — previews are short samples now, always,
  // so adding another clip or re-trimming one no longer has any bearing on
  // whether an already-sampled mood is still good to show/reuse from cache.
  function musicSignature() {
    return musicPrompt.trim();
  }

  async function previewMusic() {
    const prompt = musicPrompt.trim();
    if (!prompt) return;
    if (musicPreviewPollRef.current) clearInterval(musicPreviewPollRef.current);
    setMusicPreviewError(null);
    const signature = musicSignature();
    // Instant replay for a mood already sampled this session — see the
    // cache's own comment above for why. Skips the render+poll round trip
    // entirely, which is exactly what makes flipping between several
    // already-heard moods feel immediate instead of a ~10 second wait each
    // time.
    const cached = musicPreviewCacheRef.current.get(signature);
    if (cached) {
      setMusicPreviewUrl(cached);
      setMusicPreviewSignature(signature);
      setMusicPreviewState("idle");
      return;
    }
    setMusicPreviewState("rendering");
    setMusicPreviewUrl(null);
    try {
      const { renderId } = await generateMusicPreview({
        // Always made at full volume: the player applies the Volume slider,
        // so moving the slider never needs a new sample.
        data: { agentId, musicPrompt: prompt, musicVolume: 1, lengthSec: totalReelDurationSec },
      });
      musicPreviewPollRef.current = setInterval(async () => {
        try {
          const status = await checkVideoTextRenderStatus({ data: { agentId, renderId } });
          if (status.status === "done" && status.url) {
            if (musicPreviewPollRef.current) clearInterval(musicPreviewPollRef.current);
            musicPreviewCacheRef.current.set(signature, status.url);
            setMusicPreviewUrl(status.url);
            setMusicPreviewSignature(signature);
            setMusicPreviewState("idle");
          } else if (status.status === "failed") {
            if (musicPreviewPollRef.current) clearInterval(musicPreviewPollRef.current);
            setMusicPreviewState("error");
            setMusicPreviewError(status.error ?? "The preview didn't render — try again.");
          }
        } catch (e) {
          if (musicPreviewPollRef.current) clearInterval(musicPreviewPollRef.current);
          setMusicPreviewState("error");
          setMusicPreviewError(e instanceof Error ? e.message : String(e));
        }
      }, 1500);
    } catch (e) {
      setMusicPreviewState("error");
      setMusicPreviewError(e instanceof Error ? e.message : String(e));
    }
  }

  // The cached preview only still applies if nothing it depends on changed
  // since it was generated — otherwise Finalize generates a fresh take,
  // same as if nothing had ever been previewed.
  const musicPreviewStillValid = musicPreviewUrl !== null && musicPreviewSignature === musicSignature();
  const readyTrackPath = musicTrackPath(musicPrompt);
  const readyMusicSample = readyTrackPath
    ? supabase.storage.from("media").getPublicUrl(readyTrackPath).data.publicUrl
    : null;
  // Music starts by itself only when the user just tapped a mood, never when
  // a saved look or the one-tap setup filled it in.
  const [musicAutoPlay, setMusicAutoPlay] = useState(false);

  // Probes every video clip's real duration/dimensions as soon as it's
  // added, not just the active one, so a clip further down the filmstrip
  // still has a correct trim window and output size by the time "Render
  // Reel" needs it. Converges safely: once a clip's sourceDurationSec is
  // set it no longer matches the "unprobed" filter, so nothing re-probes
  // the same clip twice.
  useEffect(() => {
    const unprobed = clips.filter(
      (c): c is Extract<ReelClip, { kind: "video" }> => c.kind === "video" && c.sourceDurationSec === 0,
    );
    if (!unprobed.length) return;
    unprobed.forEach((c) => {
      probeVideoFromUrl(c.url).then(({ durationSec, widthPx, heightPx }) => {
        setClips((cur) =>
          cur.map((x) =>
            x.id === c.id && x.kind === "video" && x.sourceDurationSec === 0
              ? {
                  ...x,
                  sourceDurationSec: durationSec,
                  sourceWidthPx: widthPx,
                  sourceHeightPx: heightPx,
                  trimEndSec: durationSec,
                }
              : x,
          ),
        );
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clips]);

  // Photo half of the same probe (2026-12-11) — see probeImageFromUrl and
  // the ReelClip type comment above for why this needed adding: a photo
  // clip's own real pixel dimensions, not just a video clip's, are now part
  // of deciding the Reel's shared output canvas in startRender below.
  // sourceWidthPx === 0 doubles as "not probed yet" the same way it already
  // does for video, so this converges the same safe way.
  useEffect(() => {
    const unprobed = clips.filter(
      (c): c is Extract<ReelClip, { kind: "photo" }> => c.kind === "photo" && c.sourceWidthPx === 0,
    );
    if (!unprobed.length) return;
    unprobed.forEach((c) => {
      probeImageFromUrl(c.url).then(({ widthPx, heightPx }) => {
        setClips((cur) =>
          cur.map((x) =>
            x.id === c.id && x.kind === "photo" && x.sourceWidthPx === 0
              ? {
                  ...x,
                  sourceWidthPx: widthPx,
                  sourceHeightPx: heightPx,
                  texts:
                    !seedTouchedRef.current && widthPx && heightPx
                      ? stackBlocks(x.texts, widthPx / heightPx)
                      : x.texts,
                }
              : x,
          ),
        );
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clips]);

  // Added 2026-12-01, the video half of the fix described above the initial
  // `clips` state — a video's real duration isn't known until the probe
  // above resolves, so the suggestions can't be spread across it until
  // then. Fires once, the moment the ORIGINAL seed clip (never a clip added
  // later via "+ Add clip", which never had suggestions of its own) first
  // gets a real duration and still has zero text blocks — spreads up to
  // MAX_TEXTS_PER_CLIP suggestions evenly across the whole trimmed window,
  // same look as clicking "+ Add text" that many times in a row, just done
  // automatically instead of leaving the agent to do it by hand.
  const videoSuggestionsSeededRef = useRef(false);
  useEffect(() => {
    if (mediaType !== "video" || videoSuggestionsSeededRef.current || !suggestions.length) return;
    const seedClip = clips.find((c) => c.id === seedClipId);
    if (!seedClip || seedClip.kind !== "video" || seedClip.sourceDurationSec === 0 || seedClip.texts.length > 0) return;
    videoSuggestionsSeededRef.current = true;
    skipUndoRef.current = true;
    const toSeed = suggestions.slice(0, MAX_TEXTS_PER_CLIP);
    const trimmedDuration = Math.max(MIN_SEGMENT_SECONDS, seedClip.trimEndSec - seedClip.trimStartSec);
    const slice = trimmedDuration / toSeed.length;
    setClips((cur) =>
      cur.map((c) =>
        c.id === seedClipId && c.kind === "video"
          ? {
              ...c,
              texts: toSeed.map((text, i) => {
                // One after another in time, so they all sit in the same
                // lower-middle spot without ever touching.
                const pos = { x: 50, y: 70 };
                const start = i * slice;
                const end = Math.max(start + MIN_SEGMENT_SECONDS, Math.min(trimmedDuration, start + slice));
                return {
                  id: crypto.randomUUID(),
                  text,
                  startSec: start,
                  endSec: end,
                  xPct: pos.x,
                  yPct: pos.y,
                  fontScale: 1,
                  widthPct: 80,
                };
              }),
            }
          : c,
      ),
    );
  }, [mediaType, suggestions, clips, seedClipId]);

  function removeClip(id: string) {
    setClips((cur) => {
      if (cur.length <= 1) return cur; // always keep at least one clip
      const next = cur.filter((c) => c.id !== id);
      if (id === activeClipId) setActiveClipId(next[0]!.id);
      return next;
    });
  }

  // ---- "+ Add clip" library picker ---------------------------------------
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerOptions, setPickerOptions] = useState<MediaRow[] | null>(null);
  const [pickerError, setPickerError] = useState<string | null>(null);

  async function openPicker() {
    setPickerOpen(true);
    setPickerError(null);
    try {
      setPickerOptions(await listMarketingMedia({ data: { agentId, status: "available" } }));
    } catch (e) {
      setPickerError(e instanceof Error ? e.message : String(e));
    }
  }

  function addClipFromLibrary(m: MediaRow) {
    if (!m.url || clips.length >= MAX_REEL_CLIPS) return;
    const newClip: ReelClip =
      m.media_type === "photo"
        ? {
            id: crypto.randomUUID(),
            kind: "photo",
            url: m.url,
            photoDurationSec: DEFAULT_PHOTO_DURATION_SEC,
            sourceWidthPx: 0,
            sourceHeightPx: 0,
            texts: [],
          }
        : {
            id: crypto.randomUUID(),
            kind: "video",
            url: m.url,
            sourceDurationSec: 0,
            sourceWidthPx: 0,
            sourceHeightPx: 0,
            trimStartSec: 0,
            trimEndSec: 0,
            texts: [],
          };
    setClips((cur) => [...cur, newClip]);
    setActiveClipId(newClip.id);
    setPickerOpen(false);
  }

  // ---- Photo text entries (drag position only — no time range needed, a
  // photo clip just shows for its whole photoDurationSec) ------------------
  const photoBoxRef = useRef<HTMLDivElement>(null);

  function addPhotoText() {
    if (activeClip.kind !== "photo" || activeClip.texts.length >= MAX_TEXTS_PER_CLIP) return;
    const clipId = activeClip.id;
    const nextIdx = activeClip.texts.length;
    const aspect = clipAspect(activeClip);
    seedTouchedRef.current = true;
    setClips((cur) =>
      cur.map((c) =>
        c.id === clipId && c.kind === "photo"
          ? {
              ...c,
              texts: [
                ...c.texts,
                // Lands in the first spot that touches no other text.
                placeNewBlock(
                  c.texts,
                  {
                    id: crypto.randomUUID(),
                    text: suggestions[nextIdx] ?? "",
                    xPct: 50,
                    yPct: 28,
                    fontScale: 1,
                    widthPct: 80,
                  },
                  aspect,
                ),
              ],
            }
          : c,
      ),
    );
  }

  function updatePhotoText(clipId: string, textId: string, patch: Partial<PhotoTextEntry>) {
    seedTouchedRef.current = true;
    setClips((cur) =>
      cur.map((c) =>
        c.id === clipId && c.kind === "photo"
          ? { ...c, texts: c.texts.map((t) => (t.id === textId ? { ...t, ...patch } : t)) }
          : c,
      ),
    );
  }

  function removePhotoText(clipId: string, textId: string) {
    seedTouchedRef.current = true;
    setClips((cur) =>
      cur.map((c) =>
        c.id === clipId && c.kind === "photo" ? { ...c, texts: c.texts.filter((t) => t.id !== textId) } : c,
      ),
    );
  }

  // ---- Video text segments + trim -----------------------------------------
  const videoRef = useRef<HTMLVideoElement>(null);
  const videoBoxRef = useRef<HTMLDivElement>(null);

  // ADDED 2026-12-07 alongside the overlayTextStyle fix above — measures
  // whichever preview box (photo or video) is actually on screen right now,
  // in real CSS pixels, so the text overlay's font size can be computed as
  // a percentage of THIS, not a flat guess. Starts at a reasonable 300
  // before the very first real measurement lands (ResizeObserver reports
  // asynchronously), and re-measures on every resize and every time the
  // active clip changes (switching to a differently-shaped photo/video
  // changes how wide this box actually renders).
  const [previewFrameWidthPx, setPreviewFrameWidthPx] = useState(300);
  // FIXED 2026-12-13: the preview box lives inside the pop-up, which mounts a
  // moment after this component, so reading the ref in an effect found
  // nothing and the text size stayed sized for a 300px preview. Tracking the
  // element itself re-runs the measurement the moment the box exists.
  const [previewBoxEl, setPreviewBoxEl] = useState<HTMLDivElement | null>(null);
  const attachPhotoBox = useCallback((el: HTMLDivElement | null) => {
    photoBoxRef.current = el;
    if (el) setPreviewBoxEl(el);
  }, []);
  const attachVideoBox = useCallback((el: HTMLDivElement | null) => {
    videoBoxRef.current = el;
    if (el) setPreviewBoxEl(el);
  }, []);
  useEffect(() => {
    const el = previewBoxEl;
    if (!el) return;
    const measure = () => setPreviewFrameWidthPx(el.getBoundingClientRect().width || 300);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewBoxEl]);
  const timelineRef = useRef<HTMLDivElement>(null);
  const trimRef = useRef<HTMLDivElement>(null);
  const [currentTime, setCurrentTime] = useState(0);
  // Drag state for the text timeline and the trim bar below — refs, not
  // state, so they survive the re-renders every drag update triggers
  // (each updateVideoSegment/applyTrim call re-renders and recreates the
  // pointer handlers' closures; a ref keeps the drag's original anchor
  // point stable across that, which is what keeps a fast drag from
  // drifting or jittering).
  const dragRef = useRef<{
    clipId: string;
    id: string;
    pointerStartX: number;
    startSec: number;
    endSec: number;
    mode: "move" | "start" | "end";
  } | null>(null);
  const trimDragRef = useRef<{
    clipId: string;
    pointerStartX: number;
    trimStartSec: number;
    trimEndSec: number;
    mode: "start" | "end";
  } | null>(null);

  // Jump the visible <video> to wherever the newly-active clip's trim
  // window starts, so switching clips in the filmstrip always previews
  // from the right spot instead of wherever the last clip happened to
  // leave off.
  useEffect(() => {
    if (activeClip.kind === "video" && videoRef.current) {
      videoRef.current.currentTime = activeClip.trimStartSec;
      setCurrentTime(activeClip.trimStartSec);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeClipId]);

  // FIXED 2026-12-07 per Mike: "When I turn off all sound on the original
  // video, on the dial there, it should also go off... The sound is coming
  // through." The ORIGINAL VIDEO AUDIO slider (videoAudioVolume) was only
  // ever being sent to the real render (startRender below) — it never
  // touched the actual <video> element sitting right here in the preview,
  // so dragging it to 0 correctly silenced the finished video but did
  // nothing for what you hear hitting play on this screen, which reads as
  // the mute not working at all. This keeps the live preview's own volume
  // in lockstep with that slider — and re-applies it whenever the preview
  // switches to a different clip too, since swapping clips swaps in a
  // whole new <video> element (one per clip, via its key prop) that would
  // otherwise quietly reset back to full volume on its own.
  useEffect(() => {
    if (videoRef.current) videoRef.current.volume = videoAudioVolume;
  }, [videoAudioVolume, activeClipId]);

  // ---- "Preview full Reel" — added 2026-12-01 per Mike's "see it before
  // you render" ask. A single clip already previews live (the drag canvas
  // IS the real photo/video, with text already overlaid on top of it) —
  // this is specifically for a multi-clip Reel, where normally only
  // whichever clip is currently active is visible at all. Plays straight
  // through the filmstrip in order — switches the active clip, plays its
  // video (or just waits out a photo's own display length), then advances
  // — so what you see here is the same sequence/timing Shotstack will
  // render, just assembled live in the browser instead of actually
  // rendering. Doesn't touch Shotstack or cost anything to run.
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewStoppedRef = useRef(false);

  function stopFullPreview() {
    previewStoppedRef.current = true;
    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    videoRef.current?.pause();
    setPreviewPlaying(false);
  }

  function playFullPreview() {
    previewStoppedRef.current = false;
    setPreviewPlaying(true);
    const playFrom = (idx: number) => {
      if (previewStoppedRef.current) return;
      if (idx >= clips.length) {
        setPreviewPlaying(false);
        return;
      }
      const c = clips[idx]!;
      setActiveClipId(c.id);
      const durationMs =
        c.kind === "photo"
          ? c.photoDurationSec * 1000
          : Math.max(MIN_SEGMENT_SECONDS, c.trimEndSec - c.trimStartSec) * 1000;
      if (c.kind === "video") {
        // The activeClipId effect above already seeks to trimStartSec on
        // the next render — give it a tick to land before hitting play, or
        // a fast clip switch can start playing from wherever the <video>
        // element happened to be left.
        requestAnimationFrame(() => {
          if (previewStoppedRef.current || !videoRef.current) return;
          videoRef.current.currentTime = c.trimStartSec;
          void videoRef.current.play().catch(() => {});
        });
      }
      previewTimerRef.current = setTimeout(() => playFrom(idx + 1), durationMs);
    };
    playFrom(0);
  }

  useEffect(() => {
    return () => {
      previewStoppedRef.current = true;
      if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    };
  }, []);

  // ---- "Rescan all clips" — added 2026-12-07 directly per Mike's
  // complaint #4: "no ability to rescan when you add another image to the
  // reel." addClipFromLibrary above starts every new clip with texts: []
  // and had no AI captioning path of its own at all until now — this is
  // that path, but for the WHOLE sequence at once (every clip's frames, in
  // order, one Claude call — see captionReelSequence in marketing.ts) so
  // the on-screen text across every clip reads as one connected idea
  // instead of leaving earlier clips frozen at whatever they were scanned
  // with alone. A clip that already has text keeps its position/timing
  // exactly where Mike dragged or trimmed it — only that first block's
  // wording is replaced; a clip with no text yet gets a brand-new default
  // block in the same shape addPhotoText/addVideoSegment already create.
  const [rescanBusy, setRescanBusy] = useState(false);
  const [rescanError, setRescanError] = useState<string | null>(null);

  async function rescanAllClips() {
    setRescanBusy(true);
    setRescanError(null);
    try {
      const frameSets = await Promise.all(
        clips.map((c) => (c.kind === "photo" ? imageUrlToFrame(c.url).then((f) => [f]) : extractVideoFrames(c.url, 5))),
      );
      const { overlays } = await captionReelSequence({
        data: { agentId, clips: frameSets.map((frames) => ({ frames })) },
      });
      setClips((cur) =>
        cur.map((c, i) => {
          const line = overlays[i];
          if (!line) return c;
          const pos = DEFAULT_TEXT_POSITIONS[0] ?? { x: 50, y: 42 };
          if (c.kind === "photo") {
            if (c.texts.length > 0) {
              const [first, ...rest] = c.texts;
              return { ...c, texts: [{ ...first!, text: line }, ...rest] };
            }
            return {
              ...c,
              texts: [{ id: crypto.randomUUID(), text: line, xPct: pos.x, yPct: pos.y, fontScale: 1, widthPct: 80 }],
            };
          }
          if (c.texts.length > 0) {
            const [first, ...rest] = c.texts;
            return { ...c, texts: [{ ...first!, text: line }, ...rest] };
          }
          const trimmedDuration = Math.max(MIN_SEGMENT_SECONDS, c.trimEndSec - c.trimStartSec);
          return {
            ...c,
            texts: [
              {
                id: crypto.randomUUID(),
                text: line,
                startSec: 0,
                endSec: Math.max(MIN_SEGMENT_SECONDS, Math.min(trimmedDuration, 3)),
                xPct: pos.x,
                yPct: pos.y,
                fontScale: 1,
                widthPct: 80,
              },
            ],
          };
        }),
      );
    } catch (e) {
      setRescanError(e instanceof Error ? e.message : String(e));
    } finally {
      setRescanBusy(false);
    }
  }

  function addVideoSegment() {
    if (activeClip.kind !== "video" || activeClip.texts.length >= MAX_TEXTS_PER_CLIP) return;
    const clip = activeClip;
    const trimmedDuration = Math.max(MIN_SEGMENT_SECONDS, clip.trimEndSec - clip.trimStartSec);
    if (trimmedDuration <= 0) return;
    // Starts wherever the video is right now, relative to this clip's own
    // trim window — "you just want to add a new text block at that second
    // as the video plays" per Mike.
    const playheadAbs = videoRef.current?.currentTime ?? currentTime;
    const playheadLocal = Math.max(0, playheadAbs - clip.trimStartSec);
    const start = Math.min(playheadLocal, Math.max(0, trimmedDuration - MIN_SEGMENT_SECONDS));
    const end = Math.max(start + MIN_SEGMENT_SECONDS, Math.min(trimmedDuration, start + 3));
    const nextIdx = clip.texts.length;
    const aspect = clipAspect(clip);
    setClips((cur) =>
      cur.map((c) =>
        c.id === clip.id && c.kind === "video"
          ? {
              ...c,
              texts: [
                ...c.texts,
                // Kept clear of any text that is on screen at the same time.
                placeNewBlock(
                  c.texts.filter((t) => t.startSec < end && start < t.endSec),
                  {
                    id: crypto.randomUUID(),
                    text: suggestions[nextIdx] ?? "",
                    startSec: start,
                    endSec: end,
                    xPct: 50,
                    yPct: 70,
                    fontScale: 1,
                    widthPct: 80,
                  },
                  aspect,
                ),
              ],
            }
          : c,
      ),
    );
  }

  function updateVideoSegment(clipId: string, segId: string, patch: Partial<VideoTextSegment>) {
    setClips((cur) =>
      cur.map((c) =>
        c.id === clipId && c.kind === "video"
          ? { ...c, texts: c.texts.map((t) => (t.id === segId ? { ...t, ...patch } : t)) }
          : c,
      ),
    );
  }

  function removeVideoSegment(clipId: string, segId: string) {
    setClips((cur) =>
      cur.map((c) =>
        c.id === clipId && c.kind === "video" ? { ...c, texts: c.texts.filter((t) => t.id !== segId) } : c,
      ),
    );
  }

  // Shared by the timeline bar's move-the-whole-block drag and its two
  // resize handles, bounded to this clip's own TRIMMED duration.
  function segmentDragHandlers(
    clip: Extract<ReelClip, { kind: "video" }>,
    seg: VideoTextSegment,
    mode: "move" | "start" | "end",
  ) {
    const trimmedDuration = Math.max(MIN_SEGMENT_SECONDS, clip.trimEndSec - clip.trimStartSec);
    return {
      onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current = {
          clipId: clip.id,
          id: seg.id,
          pointerStartX: e.clientX,
          startSec: seg.startSec,
          endSec: seg.endSec,
          mode,
        };
      },
      onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.id !== seg.id || e.buttons !== 1) return;
        const width = timelineRef.current?.getBoundingClientRect().width;
        if (!width) return;
        const deltaSec = ((e.clientX - drag.pointerStartX) / width) * trimmedDuration;
        if (drag.mode === "move") {
          const length = drag.endSec - drag.startSec;
          const newStart = Math.min(trimmedDuration - length, Math.max(0, drag.startSec + deltaSec));
          updateVideoSegment(drag.clipId, drag.id, { startSec: newStart, endSec: newStart + length });
        } else if (drag.mode === "start") {
          const newStart = Math.min(drag.endSec - MIN_SEGMENT_SECONDS, Math.max(0, drag.startSec + deltaSec));
          updateVideoSegment(drag.clipId, drag.id, { startSec: newStart });
        } else {
          const newEnd = Math.max(
            drag.startSec + MIN_SEGMENT_SECONDS,
            Math.min(trimmedDuration, drag.endSec + deltaSec),
          );
          updateVideoSegment(drag.clipId, drag.id, { endSec: newEnd });
        }
      },
      onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
        e.currentTarget.releasePointerCapture(e.pointerId);
        dragRef.current = null;
      },
    };
  }

  function applyTrim(clipId: string, trimStartSec: number, trimEndSec: number) {
    const newLength = Math.max(MIN_SEGMENT_SECONDS, trimEndSec - trimStartSec);
    setClips((cur) =>
      cur.map((c) => {
        if (c.id !== clipId || c.kind !== "video") return c;
        // Clamp every text block to the new, possibly-shorter window — same
        // offsets-from-trim-start meaning as before, just capped so a block
        // can't end up pointing past where the clip now ends.
        const texts = c.texts.map((t) => {
          const endSec = Math.min(t.endSec, newLength);
          const startSec = Math.min(t.startSec, Math.max(0, endSec - MIN_SEGMENT_SECONDS));
          return { ...t, startSec, endSec };
        });
        return { ...c, trimStartSec, trimEndSec, texts };
      }),
    );
  }

  // The trim bar's two edge handles — same ref-anchored drag pattern as
  // segmentDragHandlers, but bounded by the clip's FULL source duration
  // rather than its already-trimmed window, since this is what SETS that
  // window.
  function trimDragHandlers(clip: Extract<ReelClip, { kind: "video" }>, mode: "start" | "end") {
    return {
      onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        trimDragRef.current = {
          clipId: clip.id,
          pointerStartX: e.clientX,
          trimStartSec: clip.trimStartSec,
          trimEndSec: clip.trimEndSec,
          mode,
        };
      },
      onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
        const drag = trimDragRef.current;
        if (!drag || drag.clipId !== clip.id || e.buttons !== 1) return;
        const width = trimRef.current?.getBoundingClientRect().width;
        if (!width || !clip.sourceDurationSec) return;
        const deltaSec = ((e.clientX - drag.pointerStartX) / width) * clip.sourceDurationSec;
        if (drag.mode === "start") {
          const newStart = Math.min(drag.trimEndSec - MIN_CLIP_TRIM_SECONDS, Math.max(0, drag.trimStartSec + deltaSec));
          applyTrim(clip.id, newStart, clip.trimEndSec);
          // Added 2026-11-07 per Mike: the preview used to just sit wherever
          // it already was while dragging a trim handle, so the actual cut
          // point — and where any text block would land inside it — only
          // showed up after rendering. Seeking the player live to whichever
          // edge is being dragged means what's on screen while dragging IS
          // the new in/out point, the same way the player already seeks on
          // the Canva-style text timeline below.
          if (videoRef.current) videoRef.current.currentTime = newStart;
        } else {
          const newEnd = Math.max(
            drag.trimStartSec + MIN_CLIP_TRIM_SECONDS,
            Math.min(clip.sourceDurationSec, drag.trimEndSec + deltaSec),
          );
          applyTrim(clip.id, clip.trimStartSec, newEnd);
          if (videoRef.current) videoRef.current.currentTime = Math.max(0, newEnd - 0.05);
        }
      },
      onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
        e.currentTarget.releasePointerCapture(e.pointerId);
        trimDragRef.current = null;
      },
    };
  }

  // ---- Save (free, instant, client-side) or Render (Shotstack) -----------
  // ---- Undo / redo (2026-12-13) -------------------------------------------
  // Every change to the clips (text, position, size, trim, order) can be
  // stepped back. A burst of changes, such as one drag, counts as one step.
  const undoRef = useRef<{ past: ReelClip[][]; future: ReelClip[][]; prev: ReelClip[]; lastAt: number }>({
    past: [],
    future: [],
    prev: clips,
    lastAt: 0,
  });
  const [undoCounts, setUndoCounts] = useState({ past: 0, future: 0 });
  useEffect(() => {
    const h = undoRef.current;
    if (h.prev === clips) return;
    const sameEdits = clipEditSignature(h.prev) === clipEditSignature(clips);
    const stillReading = h.prev.some((c) => (c.kind === "video" ? c.sourceDurationSec === 0 : c.sourceWidthPx === 0));
    if (sameEdits || stillReading) {
      h.prev = clips;
      return;
    }
    if (skipUndoRef.current) {
      skipUndoRef.current = false;
      h.prev = clips;
      return;
    }
    const now = Date.now();
    if (now - h.lastAt > 700) {
      h.past.push(h.prev);
      if (h.past.length > 50) h.past.shift();
    }
    h.future = [];
    h.lastAt = now;
    h.prev = clips;
    setUndoCounts({ past: h.past.length, future: 0 });
  }, [clips]);

  function restoreClips(target: ReelClip[]) {
    skipUndoRef.current = true;
    undoRef.current.lastAt = 0;
    setClips(target);
    if (!target.some((c) => c.id === activeClipId)) setActiveClipId(target[0]!.id);
  }
  function undo() {
    const h = undoRef.current;
    const target = h.past.pop();
    if (!target) return;
    h.future.push(clips);
    restoreClips(target);
    setUndoCounts({ past: h.past.length, future: h.future.length });
  }
  function redo() {
    const h = undoRef.current;
    const target = h.future.pop();
    if (!target) return;
    h.past.push(clips);
    restoreClips(target);
    setUndoCounts({ past: h.past.length, future: h.future.length });
  }
  const undoFnRef = useRef({ undo, redo });
  undoFnRef.current = { undo, redo };
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      e.preventDefault();
      if (e.shiftKey) undoFnRef.current.redo();
      else undoFnRef.current.undo();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---- Snap guides shown while a text block is dragged ---------------------
  const [guides, setGuides] = useState<{ x: number | null; y: number | null } | null>(null);

  // ---- Tidy up: restack this clip's text so nothing overlaps ---------------
  function tidyActiveClip() {
    const clipId = activeClip.id;
    seedTouchedRef.current = true;
    setClips((cur) =>
      cur.map((c) => {
        if (c.id !== clipId) return c;
        return c.kind === "photo"
          ? { ...c, texts: stackBlocks(c.texts, clipAspect(c)) }
          : { ...c, texts: tidyVideoTexts(c.texts, clipAspect(c)) };
      }),
    );
  }

  // ---- Copy this clip's text size and position to every other clip --------
  function applyLayoutToAllClips() {
    const template = activeClip.texts;
    if (!template.length) return;
    const fromId = activeClip.id;
    setClips((cur) =>
      cur.map((c) => {
        if (c.id === fromId) return c;
        const copy = <T extends PhotoTextEntry>(t: T, i: number): T => {
          const src = template[Math.min(i, template.length - 1)]!;
          const next = { ...t, xPct: src.xPct, yPct: src.yPct, fontScale: src.fontScale };
          if (src.widthPct !== undefined) next.widthPct = src.widthPct;
          return next;
        };
        return c.kind === "photo" ? { ...c, texts: c.texts.map(copy) } : { ...c, texts: c.texts.map(copy) };
      }),
    );
    setAutoNote("Every clip now uses this clip's text size and position.");
  }

  // ---- Saved look (2026-12-13): style, music and volumes for this agent ----
  const [savedLook, setSavedLook] = useState<EditorLook | null>(null);
  const [lookNote, setLookNote] = useState<string | null>(null);
  const [lookBusy, setLookBusy] = useState(false);
  // The one-tap setup waits on this so a tap right after opening still uses
  // the saved look.
  const lookLoadRef = useRef<Promise<EditorLook | null>>(Promise.resolve(null));
  useEffect(() => {
    let alive = true;
    const loading = getEditorLook({ data: { agentId } }).then(
      ({ look }) => look,
      () => null,
    );
    lookLoadRef.current = loading;
    loading
      .then((look) => {
        if (!alive || !look) return;
        setSavedLook(look);
        setStyle(look.style);
        setMusicVolume(look.musicVolume);
        setVideoAudioVolume(look.videoAudioVolume);
        // A single photo stays a photo unless music is added on purpose.
        if (mediaType === "video" && look.musicPrompt.trim()) setMusicPrompt(look.musicPrompt);
        setLookNote("Started from your saved look.");
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [agentId, mediaType]);

  async function saveLook() {
    setLookBusy(true);
    setLookNote(null);
    try {
      const look: EditorLook = { style, musicPrompt: musicPrompt.trim(), musicVolume, videoAudioVolume };
      await saveEditorLook({ data: { agentId, look } });
      setSavedLook(look);
      setLookNote("Saved. New videos will start with this look.");
    } catch (e) {
      setLookNote(e instanceof Error ? e.message : String(e));
    } finally {
      setLookBusy(false);
    }
  }

  // ---- One tap "Make it for me" (2026-12-13) ------------------------------
  // Writes a line for any clip without text, lays the text out so nothing
  // overlaps, picks a readable text style and, for a video, a music mood.
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoNote, setAutoNote] = useState<string | null>(null);
  async function makeItForMe() {
    setAutoBusy(true);
    setAutoNote(null);
    setError(null);
    try {
      const done: string[] = [];
      let lines: (string | undefined)[] = clips.map(() => undefined);
      if (clips.some((c) => !c.texts.some((t) => t.text.trim()))) {
        if (clips.length === 1 && suggestions[0]) {
          lines = [suggestions[0]];
        } else {
          const frameSets = await Promise.all(
            clips.map((c) =>
              c.kind === "photo" ? imageUrlToFrame(c.url).then((f) => [f]) : extractVideoFrames(c.url, 5),
            ),
          );
          const { overlays } = await captionReelSequence({
            data: { agentId, clips: frameSets.map((frames) => ({ frames })) },
          });
          lines = overlays;
        }
      }
      const seedUntouched = !seedTouchedRef.current;
      const next: ReelClip[] = clips.map((c, i) => {
        const aspect = clipAspect(c);
        const line = lines[i]?.trim();
        if (c.kind === "photo") {
          let texts = c.texts.filter((t) => t.text.trim());
          // The lines a photo opens with are alternatives; keep the first.
          if (c.id === seedClipId && seedUntouched && texts.length > 1) texts = texts.slice(0, 1);
          if (!texts.length && line) {
            texts = [{ id: crypto.randomUUID(), text: line, xPct: 50, yPct: 68, fontScale: 1, widthPct: 80 }];
          }
          return { ...c, texts: stackBlocks(texts, aspect, 68) };
        }
        let texts = c.texts.filter((t) => t.text.trim());
        if (!texts.length && line) {
          const trimmed = Math.max(MIN_SEGMENT_SECONDS, c.trimEndSec - c.trimStartSec);
          texts = [
            {
              id: crypto.randomUUID(),
              text: line,
              startSec: 0,
              endSec: Math.max(MIN_SEGMENT_SECONDS, Math.min(trimmed, 3)),
              xPct: 50,
              yPct: 70,
              fontScale: 1,
              widthPct: 80,
            },
          ];
        }
        return { ...c, texts: tidyVideoTexts(texts, aspect) };
      });
      seedTouchedRef.current = true;
      setClips(next);
      if (next.some((c) => c.texts.length)) done.push("placed your text");

      const look = savedLook ?? (await lookLoadRef.current);
      if (look) {
        setStyle(look.style);
        done.push("used your saved look");
      } else {
        let picked: OverlayStyle = "box";
        const first = next[0];
        if (first && first.kind === "photo") {
          try {
            const b = await sampleBrightness(first.url, first.texts[0]?.yPct ?? 68);
            picked = pickTextStyle(b.mean, b.contrast);
          } catch {
            // An unreadable photo keeps the always-readable white box.
          }
        }
        setStyle(picked);
        done.push(`picked the ${OVERLAY_STYLE_LABELS[picked]} text style`);
      }

      const becomesVideo = next.length > 1 || next.some((c) => c.kind === "video");
      if (becomesVideo && !musicPrompt.trim()) {
        const mood =
          look?.musicPrompt.trim() || pickMusicMood(next.flatMap((c) => c.texts.map((t) => t.text)));
        setMusicAutoPlay(false);
        setMusicPrompt(mood);
        done.push(`added ${mood} music`);
      }
      setAutoNote(
        done.length
          ? `Done: ${done.join(", ")}. Check the preview, change anything you like, then finish.`
          : "Everything was already set up.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setAutoBusy(false);
    }
  }

  // Which group of controls a phone shows under the pinned preview.
  const [mobileTab, setMobileTab] = useState<"text" | "music" | "style" | "clips">("text");
  // True while a video finishes in the background with the editor tucked away.
  const [minimized, setMinimized] = useState(false);
  const [renderStartedAt, setRenderStartedAt] = useState<number | null>(null);
  const [renderPhase, setRenderPhase] = useState<0 | 1 | 2>(0);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const [busy, setBusy] = useState(false);
  const [renderState, setRenderState] = useState<"idle" | "submitting" | "rendering" | "error">("idle");
  const [renderStatusLabel, setRenderStatusLabel] = useState("");
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const trackedRenderRef = useRef<string | null>(null);

  // Closing the editor only stops watching; the server still finishes and
  // saves the video, and the page notice takes over from here.
  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      if (trackedRenderRef.current) {
        editorTrackedRenders.delete(trackedRenderRef.current);
        window.dispatchEvent(new Event(RENDER_JOBS_EVENT));
      }
    };
  }, []);

  // The ONE case that still skips Shotstack entirely — exactly one clip,
  // it's a photo, and there's no music. Everything else (any video, 2+
  // clips, or music on top of a single photo) needs a real render — added
  // the music condition 2026-12-01, since the free client-side canvas path
  // has no concept of audio at all.
  const isSinglePhotoOnly = clips.length === 1 && clips[0]!.kind === "photo" && !musicPrompt.trim();

  async function saveSinglePhoto() {
    const clip = clips[0];
    if (!clip || clip.kind !== "photo") return;
    setBusy(true);
    setError(null);
    try {
      const blob = await compositeTextOnPhoto(clip.url, clip.texts, style);
      const file = new File([blob], "text-overlay.jpg", { type: "image/jpeg" });
      const { path, token } = await createMediaUploadUrl({ data: { agentId, fileName: file.name } });
      const { error: uploadErr } = await supabase.storage.from("media").uploadToSignedUrl(path, token, file);
      if (uploadErr) throw uploadErr;
      const caption = clip.texts
        .map((t) => t.text.trim())
        .filter(Boolean)
        .join(" / ");
      const result = await finalizeMediaUpload({
        data: { agentId, storagePath: path, mediaType: "photo", caption },
      });
      const { data: pub } = supabase.storage.from("media").getPublicUrl(path);
      onReplaced({ id: result.id, url: pub.publicUrl });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function startRender() {
    setError(null);
    if (clips.some((c) => c.kind === "video" && c.sourceDurationSec === 0)) {
      setError("Still reading one of the videos — give it a second and try again.");
      return;
    }
    // Added 2026-12-11 alongside the output-size fix below — a photo clip
    // now gets probed for its own real dimensions too (see probeImageFromUrl
    // above), and that probe is what decides the shared output canvas for a
    // photo-first Reel, so this has to wait on it the same way the video
    // check just above always has.
    if (clips.some((c) => c.kind === "photo" && c.sourceWidthPx === 0)) {
      setError("Still reading one of the photos — give it a second and try again.");
      return;
    }
    if (!clips.some((c) => c.texts.length > 0)) {
      setError("Add at least one text block first.");
      return;
    }
    setRenderState("submitting");
    setRenderStartedAt(Date.now());
    setNowTick(Date.now());
    setRenderPhase(0);
    setRenderStatusLabel("Sending to the renderer…");
    try {
      // FIXED 2026-12-11 per Mike: "the text is still appearing a little
      // bit larger in the final render than it is on the actual preview...
      // anything in the video needs to display within the video." Root
      // cause: this used to follow the first VIDEO clip's own native
      // dimensions ONLY — a photo-only Reel has no video clip at all, so it
      // silently fell through to shotstackOutputSize's own flat 1280x720
      // LANDSCAPE default, no matter what shape the actual photos were
      // (almost always a vertical phone photo for this app's clients). That
      // mismatched both the crop (every clip renders with fit: "crop" to
      // whatever this output size is, per clip in submitReelRender) AND the
      // burned-in text size (shotstackTextAsset sizes font as a percentage
      // of THIS width, same 6.5% ratio the editor's own preview already
      // uses against each clip's OWN on-screen width) against what the
      // on-screen preview showed while editing, since the preview always
      // measures whichever clip is actually active, not this one shared
      // value. Now follows the FIRST clip overall, of either kind, since
      // that's also the one the person sees first and most often while
      // editing — photo or video, each now probes its own real pixel size
      // (see probeImageFromUrl/probeVideoFromUrl above) before this ever
      // runs, thanks to the two guard checks just above. Falls back to a
      // standard vertical Reel shape (1080x1920) rather than landscape if
      // the first clip's own probe somehow still came back empty, since
      // every real client Reel here is a vertical short-form video, never
      // landscape.
      const first = clips[0];
      const outputWidthPx = first?.sourceWidthPx || 1080;
      const outputHeightPx = first?.sourceHeightPx || 1920;

      const { renderId } = await submitReelRender({
        data: {
          agentId,
          style,
          target: renderTarget,
          caption: clips
            .flatMap((c) => c.texts.map((t) => t.text.trim()))
            .filter(Boolean)
            .join(" / "),
          outputWidthPx,
          outputHeightPx,
          musicPrompt: musicPrompt.trim() || undefined,
          musicVolume,
          videoAudioVolume,
          // CHANGED 2026-12-07 — used to send musicPreviewAudioUrl here so
          // Finalize could reuse the exact previewed take verbatim. Previews
          // are short samples now (see generateMusicPreview's own comment),
          // so Finalize always asks for its own fresh, full-length take from
          // this same musicPrompt/musicVolume instead — the preview is for
          // choosing a mood, not for being the literal file that renders.
          clips: clips.map((c) =>
            c.kind === "photo"
              ? {
                  kind: "photo" as const,
                  url: c.url,
                  lengthSec: c.photoDurationSec,
                  texts: c.texts.map((t) => ({
                    text: t.text.trim(),
                    xPct: t.xPct,
                    yPct: t.yPct,
                    fontScale: t.fontScale,
                    // 2026-12-06: threads the corner-drag width through to the
                    // actual Shotstack render, not just the live preview.
                    widthPct: t.widthPct,
                  })),
                }
              : {
                  kind: "video" as const,
                  url: c.url,
                  trimStartSec: c.trimStartSec,
                  trimEndSec: c.trimEndSec,
                  texts: c.texts.map((t) => ({
                    text: t.text.trim(),
                    startSec: t.startSec,
                    endSec: t.endSec,
                    xPct: t.xPct,
                    yPct: t.yPct,
                    fontScale: t.fontScale,
                    widthPct: t.widthPct,
                  })),
                },
          ),
        },
      });
      setRenderState("rendering");
      setRenderPhase(1);
      setRenderStatusLabel("Rendering — this usually takes under a minute…");
      trackedRenderRef.current = renderId;
      editorTrackedRenders.add(renderId);
      const stopTracking = () => {
        if (pollRef.current) clearInterval(pollRef.current);
        editorTrackedRenders.delete(renderId);
        trackedRenderRef.current = null;
      };
      let checking = false;
      pollRef.current = setInterval(async () => {
        // One check at a time: a check that saves the video can take a while.
        if (checking) return;
        checking = true;
        try {
          const job = await checkReelRenderJob({ data: { agentId, renderId } });
          if (job.status === "done") {
            stopTracking();
            await ackReelRenderJobs({ data: { agentId, renderIds: [renderId] } }).catch(() => {});
            setRenderState("idle");
            onRendered();
          } else if (job.status === "failed") {
            stopTracking();
            await ackReelRenderJobs({ data: { agentId, renderIds: [renderId] } }).catch(() => {});
            setRenderState("error");
            setError(job.error ?? "The video could not be finished. Please try again.");
          } else if (job.status === "saving") {
            setRenderPhase(2);
            setRenderStatusLabel("Saving to your Media Library…");
          }
        } catch (e) {
          stopTracking();
          setRenderState("error");
          setError(e instanceof Error ? e.message : String(e));
        } finally {
          checking = false;
        }
      }, 2000);
    } catch (e) {
      setRenderState("error");
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const rendering = renderState === "submitting" || renderState === "rendering";
  useEffect(() => {
    if (!rendering) return;
    const id = setInterval(() => setNowTick(Date.now()), 500);
    return () => clearInterval(id);
  }, [rendering]);
  // A failed render always brings the editor back so the reason is seen.
  useEffect(() => {
    if (renderState === "error") setMinimized(false);
  }, [renderState]);
  const renderElapsedSec = renderStartedAt ? Math.max(0, (nowTick - renderStartedAt) / 1000) : 0;
  // A typed music style is composed during the render, which adds time.
  const renderEstimateSec = Math.round(
    18 + totalReelDurationSec * 1.5 + (musicPrompt.trim() && !readyTrackPath ? 20 : 0),
  );

  const clipsPanel = (
    <>

        {/* Filmstrip — one clip at a time is edited below; click a
            thumbnail to switch. Start with one photo or video, then add
            more of either to tell a longer story in one Reel. */}
        <div className="mt-1 flex items-center gap-2 overflow-x-auto pb-1">
          {clips.map((c, i) => (
            <button
              key={c.id}
              onClick={() => setActiveClipId(c.id)}
              className={`group relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 transition-colors ${
                c.id === activeClipId ? "border-primary" : "border-border hover:border-primary/50"
              }`}
              title={`Clip ${i + 1}`}
            >
              {c.kind === "photo" ? (
                <img src={c.url} alt="" className="h-full w-full object-cover" />
              ) : (
                <video src={c.url} className="h-full w-full object-cover" muted />
              )}
              <span className="absolute bottom-0.5 left-0.5 rounded bg-background/80 px-1 text-[9px] font-semibold">
                {i + 1}
              </span>
              {clips.length > 1 && (
                <span
                  role="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeClip(c.id);
                  }}
                  className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-background/90 text-[10px] font-bold text-destructive opacity-0 transition-opacity group-hover:opacity-100"
                >
                  ×
                </span>
              )}
            </button>
          ))}
          {clips.length < MAX_REEL_CLIPS && (
            <button
              onClick={openPicker}
              className="flex h-14 w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-border text-[10px] font-semibold text-muted-foreground transition-colors hover:border-primary hover:text-primary"
            >
              <span className="text-base leading-none">+</span>
              Add clip
            </button>
          )}
        </div>

        {/* Added 2026-12-01 — see the comment above playFullPreview. Only
            shown once there's actually a sequence to play through; a
            single clip already previews live without this. */}
        {clips.length > 1 && (
          <button
            onClick={() => (previewPlaying ? stopFullPreview() : playFullPreview())}
            className={`mt-2 flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
              previewPlaying
                ? "border-destructive text-destructive hover:bg-destructive/10"
                : "border-primary text-primary hover:bg-primary/10"
            }`}
          >
            {previewPlaying ? "■ Stop preview" : "▶ Preview full Reel"}
          </button>
        )}

        {/* Added 2026-12-07 per Mike's complaint #4 — see the comment above
            rescanAllClips. Same "only matters once there's a sequence"
            gating as the preview button right above. */}
        {clips.length > 1 && (
          <button
            onClick={() => void rescanAllClips()}
            disabled={rescanBusy}
            className="mt-2 flex items-center gap-1.5 rounded-full border border-primary px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
          >
            {rescanBusy ? "Rescanning…" : "🔄 Rescan all clips"}
          </button>
        )}
        {rescanError && (
          // White-on-red per Mike's explicit complaint: "All text when
          // there's an error message needs to be in white, not red. You can
          // barely read what it says." — same fix applied to every other
          // error message in this file this round (red text with no
          // background was nearly unreadable; now every error shows as
          // white text on a solid red pill instead).
          <p className="mt-1 rounded-md bg-destructive px-2 py-1 text-xs font-medium text-white">{rescanError}</p>
        )}

        {pickerOpen && (
          <div className="mt-2 rounded-xl border border-border bg-background/60 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Add a photo or video from your Media Library
              </span>
              <button
                onClick={() => setPickerOpen(false)}
                className="text-[11px] text-muted-foreground hover:underline"
              >
                Close
              </button>
            </div>
            {pickerOptions === null && !pickerError && <p className="text-xs text-muted-foreground">Loading…</p>}
            {pickerError && <p className="text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{pickerError}</p>}
            {pickerOptions !== null && pickerOptions.length === 0 && (
              <p className="text-xs text-muted-foreground">No available media in your Library yet.</p>
            )}
            {pickerOptions !== null && pickerOptions.length > 0 && (
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                {pickerOptions.map((m) =>
                  m.url ? (
                    <button
                      key={m.id}
                      onClick={() => addClipFromLibrary(m)}
                      aria-label={`Add ${m.media_type} clip ${m.caption || m.id}`}
                      className="overflow-hidden rounded-lg border border-border transition-colors hover:border-primary"
                    >
                      {m.media_type === "video" ? (
                        m.thumbnail_url ? (
                          <img src={m.thumbnail_url} alt="" className="aspect-square w-full object-cover" />
                        ) : (
                          <video
                            src={m.url}
                            className="aspect-square w-full object-cover"
                            muted
                            playsInline
                            preload="metadata"
                          />
                        )
                      ) : (
                        <img src={m.url} alt="" className="aspect-square w-full object-cover" />
                      )}
                    </button>
                  ) : null,
                )}
              </div>
            )}
          </div>
        )}

        {/* WIDENED 2026-12-01 per Mike's "more than 2 looks" ask — from 2
            hardcoded buttons to 4 presets in one list, each previewing its
            own actual look right on the pill instead of a plain label, so
            picking a style doesn't require already knowing what "outline"
            means. */}
    </>
  );
  const stylePanel = (
    <>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Style</span>
          {(
            [
              { id: "white", label: "White" },
              { id: "black", label: "Black" },
              { id: "box", label: "White box" },
              { id: "yellow", label: "Yellow box" },
              { id: "outline", label: "Outline" },
            ] as { id: OverlayStyle; label: string }[]
          ).map((opt) => (
            <button
              key={opt.id}
              onClick={() => setStyle(opt.id)}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                style === opt.id ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"
              }`}
            >
              <span
                className={`flex h-5 items-center rounded px-1.5 ${opt.id === "black" ? "bg-neutral-200" : "bg-neutral-800"}`}
              >
                <span className="text-[10px] font-extrabold leading-none" style={overlayTextStyle(opt.id, 1, 170)}>
                  Aa
                </span>
              </span>
              {opt.label}
            </button>
          ))}
        </div>

        {/* Added 2026-12-01 per Mike: "we're going to need music too."
            Describe the vibe in plain words (or tap a quick preset) and
            Shotstack generates a brand-new AI track from it when you hit
            Render — nothing to preview separately here, since the track
            doesn't exist yet until the render actually runs. Leave it
            blank for no music, same as every Reel before this existed. */}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          onClick={() => void saveLook()}
          disabled={lookBusy}
          className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-secondary disabled:opacity-50"
        >
          {lookBusy ? "Saving…" : savedLook ? "Update my saved look" : "Save as my look"}
        </button>
        <span className="text-[11px] text-muted-foreground">
          {lookNote ?? "Saves this text style, music and volume so every new video starts with them."}
        </span>
      </div>
    </>
  );
  const musicPanel = (
    <>
        <div className="mt-3 rounded-xl border border-border bg-background/40 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Background music (optional)
            </span>
            {musicPrompt.trim() && (
              <button
                onClick={() => setMusicPrompt("")}
                className="text-[11px] font-semibold text-muted-foreground hover:text-destructive hover:underline"
              >
                Remove
              </button>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {/* WIDENED 2026-12-02 per Mike: "Are there more options for music
                too?" — went from 4 presets to a broader spread of moods;
                the free-text box above still takes anything typed in, these
                are just one-tap starting points covering more of the range
                a Reel might actually call for. */}
            {MUSIC_MOODS.map((m) => m.label).map((preset) => (
              <button
                key={preset}
                onClick={() => {
                  setMusicAutoPlay(true);
                  setMusicPrompt(preset);
                }}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                  musicPrompt === preset
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-glass text-muted-foreground hover:text-foreground"
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
          <input
            value={musicPrompt}
            onChange={(e) => setMusicPrompt(e.target.value)}
            placeholder="Describe the music, e.g. upbeat and modern…"
            className="mt-1.5 w-full rounded-lg border border-border bg-glass px-2 py-1.5 text-sm outline-none"
          />
          {musicPrompt.trim() && (
            <div className="mt-2 flex items-center gap-2">
              <span className="text-[11px] text-muted-foreground">Volume</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={musicVolume}
                onChange={(e) => setMusicVolume(Number(e.target.value))}
                className="h-1.5 flex-1 accent-primary"
              />
              <span className="w-9 text-right text-[11px] text-muted-foreground">{Math.round(musicVolume * 100)}%</span>
            </div>
          )}
          {/* Added 2026-12-02, then upgraded same day per Mike's follow-up:
              "We need to be able to at least hear the sound what is it
              doesnt fit?" — a real "Preview music" button: it runs a small,
              real, audio-only Shotstack render and plays the result right
              here. CHANGED 2026-12-07 per Mike: "it takes way too long for
              it to preview... got to be fixed" — this used to render at the
              Reel's full real length so it could be reused verbatim as the
              actual background track; now it's always a short, fast sample
              (see generateMusicPreview's own comment) purely for telling
              moods apart, and Finalize generates its own fresh full-length
              take from the same prompt/volume — see startRender. Each
              preview is still a real (now small and quick) Shotstack
              render, so it's a deliberate button click, never automatic. */}
          {/* CHANGED 2026-12-13 per Mike: "getting the music to play takes
              forever... 15, 20 seconds." A mood from the list has a
              ready-made sample (src/lib/music-samples.ts) that starts the
              moment the mood is tapped. Only a typed description still has
              to be made on demand, which is the slow path. */}
          {musicPrompt.trim() && readyMusicSample && (
            <div className="mt-2">
              <MusicSamplePlayer key={readyMusicSample} src={readyMusicSample} volume={musicVolume} autoPlay={musicAutoPlay} />
              <p className="mt-1 text-[11px] text-muted-foreground">
                This is the exact track your finished video will use.
              </p>
            </div>
          )}
          {musicPrompt.trim() && !readyMusicSample && (
            <div className="mt-2">
              <button
                onClick={previewMusic}
                disabled={musicPreviewState === "rendering"}
                className="rounded-lg border border-border bg-glass px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-background/60 disabled:opacity-60"
              >
                {musicPreviewState === "rendering" ? "Making your sample…" : "▶ Preview this music"}
              </button>
              {musicPreviewState === "error" && (
                <p className="mt-1 text-[11px] rounded bg-destructive px-1.5 py-0.5 text-white">{musicPreviewError}</p>
              )}
              {musicPreviewStillValid && musicPreviewState !== "rendering" && (
                <div className="mt-1.5">
                  <MusicSamplePlayer key={musicPreviewUrl ?? ""} src={musicPreviewUrl ?? ""} volume={musicVolume} autoPlay />
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Like this style? Finalize Video makes its own full-length track in this same style.
                  </p>
                </div>
              )}
              <p className="mt-1 text-[11px] text-muted-foreground">
                A style you type in is made from scratch, which takes about 20 seconds. The moods above play right
                away.
              </p>
            </div>
          )}
        </div>

        {/* Added 2026-12-02 per Mike: a manual volume slider for the
            CLIP'S OWN original audio, right under the music controls above
            — see the videoAudioVolume state comment for why this replaces
            last round's automatic mute-when-music-is-on behavior. Shown any
            time at least one clip in this Reel is a video (a photo-only
            Reel has no original audio to speak of) — not gated behind
            music being on, since turning the original audio down or off is
            useful on its own (e.g. noisy wind on the mic) even with no
            music at all. */}
        {clips.some((c) => c.kind === "video") && (
          <div className="mt-2 rounded-xl border border-border bg-background/40 p-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Original video audio
            </span>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={videoAudioVolume}
                onChange={(e) => setVideoAudioVolume(Number(e.target.value))}
                className="h-1.5 flex-1 accent-primary"
              />
              <span className="w-9 text-right text-[11px] text-muted-foreground">
                {Math.round(videoAudioVolume * 100)}%
              </span>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {videoAudioVolume === 0
                ? "Muted — only your background music (if any) will play."
                : "Drag to 0 to mute the clip's own sound, e.g. when adding music over it."}
            </p>
          </div>
        )}

    </>
  );
  const previewNode = photoClip ? (
    <>
            {/* FIXED 2026-12-06 per Mike's screenshot: text dragged "into
                the frame" visually overflowed outside the actual photo for
                a vertical image, because this box used to stay full-width
                even when the image itself (max-h-[50vh], preserving its own
                aspect ratio) rendered narrower than that, leaving a gray
                dead-zone strip on either side that was still part of THIS
                div — every text block's left/top % was being measured
                against that wider box, not the visible picture. w-fit makes
                this div hug the image's own rendered box exactly (no more
                dead zone to land in), so left/top % now always lines up
                with what's actually visible, for any photo's aspect ratio —
                portrait, landscape, or square — not just a hardcoded shape. */}
            <div
              ref={attachPhotoBox}
              className="relative mx-auto mt-3 w-fit max-w-full touch-none select-none overflow-hidden rounded-lg bg-muted"
            >
              <img
                src={photoClip.url}
                alt=""
                className="block max-h-[40vh] w-auto max-w-full lg:max-h-[66vh]"
                draggable={false}
              />
              {guides?.x != null && (
                <div className="pointer-events-none absolute inset-y-0 z-10 w-px bg-primary" style={{ left: `${guides.x}%` }} />
              )}
              {guides?.y != null && (
                <div className="pointer-events-none absolute inset-x-0 z-10 h-px bg-primary" style={{ top: `${guides.y}%` }} />
              )}
              {photoClip.texts.map((t) => (
                <div
                  key={t.id}
                  {...dragHandlers(
                    photoBoxRef,
                    (x, y) => {
                      const snap = snapPosition(
                        x,
                        y,
                        photoClip.texts.filter((o) => o.id !== t.id),
                      );
                      setGuides({ x: snap.guideX, y: snap.guideY });
                      updatePhotoText(photoClip.id, t.id, { xPct: snap.xPct, yPct: snap.yPct });
                    },
                    () => setGuides(null),
                  )}
                  className="absolute cursor-grab px-4 text-center active:cursor-grabbing"
                  style={{
                    left: `${t.xPct}%`,
                    top: `${t.yPct}%`,
                    // WIDTH-CAPPED 2026-12-02 per Mike, off a vertical/portrait
                    // clip screenshot where a long line of text visibly spilled
                    // out past both edges of the video in this preview. Root
                    // cause: this box has always sized itself to fit its own
                    // text (shrink-to-fit, no wrapping) regardless of how
                    // narrow the actual photo/video frame is on screen — on a
                    // wide landscape clip a long caption usually still fits, so
                    // this never showed up before, but a portrait phone clip
                    // is much narrower, so the exact same text now runs well
                    // past its left/right edges. This isn't really a
                    // horizontal-vs-vertical detection gap — the real render
                    // (shotstackTextAsset in marketing.ts) already sizes its
                    // own text box to 90% of the TRUE output frame width,
                    // whatever that clip's actual shape is — it's that this
                    // on-screen preview never matched that. 90% here mirrors
                    // that exact same number, with wrapping (already had
                    // whitespace-pre-wrap) so the preview now wraps and stays
                    // inside the frame the same way the finished video does.
                    // NOW DRAGGABLE 2026-12-06 per Mike: "grab the corner of
                    // the copy so it would expand vertical or horizontal
                    // based upon how I drag it... just from pinching the
                    // corner." t.widthPct is the live, per-block value the
                    // handle below drags; ?? 90 keeps any text block saved
                    // before this feature existed looking exactly as it did.
                    // CHANGED 2026-12-07 from maxWidth to a real width,
                    // alongside the widthResizeHandlers fix above — maxWidth
                    // only caps how wide this box is ALLOWED to get; the
                    // browser still shrinks it to whatever this text needs
                    // on its own, based on how much room is left between
                    // this block's left edge and the picture's own right
                    // edge (not its visual, re-centered position) — so for
                    // any block placed at or right of center, that room ran
                    // out fast and widening the drag handle had no visible
                    // effect, exactly as Mike described. A real width has no
                    // such "how much room is left" guesswork — it's simply
                    // this percentage of the picture, however this block is
                    // centered. CLAMPED 2026-12-11 (safeOverlayWidthPct,
                    // see its own comment above) so a block dragged near an
                    // edge visibly wraps narrower right here in the editor,
                    // matching what compositeTextOnPhoto actually renders,
                    // instead of silently relying on this frame's own
                    // overflow-hidden to hide a box that's really still too
                    // wide for where it's sitting.
                    width: `${safeOverlayWidthPct(t.xPct, t.widthPct ?? 90)}%`,
                    // Same size and line spacing as the text inside, so a
                    // small preview does not spread wrapped lines apart.
                    fontSize: overlayTextStyle(style, t.fontScale, previewFrameWidthPx).fontSize,
                    lineHeight: 1.25,
                    transform: "translate(-50%, -50%)",
                    animation: "ymdTextPop 0.35s ease-out",
                  }}
                >
                  <span
                    className="whitespace-pre-wrap break-words text-lg font-extrabold leading-tight"
                    style={overlayTextStyle(style, t.fontScale, previewFrameWidthPx)}
                  >
                    {t.text || "Drag me"}
                  </span>
                  <div
                    {...widthResizeHandlers(
                      photoBoxRef,
                      () => t.widthPct ?? 80,
                      (widthPct) => updatePhotoText(photoClip.id, t.id, { widthPct }),
                    )}
                    className="absolute -right-3 -bottom-3 h-6 w-6 cursor-ew-resize rounded-full border-2 border-white bg-primary shadow sm:-right-1 sm:-bottom-1 sm:h-5 sm:w-5"
                    title="Drag to widen or narrow this text"
                  />
                </div>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Drag each text box to position it. Drag the small dot on its corner to make it wider or narrower.
            </p>

    </>
  ) : videoClip ? (
    <>
            {/* FIXED 2026-12-06 per Mike's screenshot ("the text is still
                way outside the vertical" / "text is only got to appear
                within the video frame"): this box used to stay full-width
                even for a vertical phone video, which renders narrower than
                that inside max-h-[50vh] (preserving its own aspect ratio) —
                leaving a gray dead-zone strip on either side that was still
                part of THIS div. Every text block's left/top % (and the
                drag math in dragHandlers, which measures this same div) was
                being measured against that wider box, not the visible
                video — so a block dragged to look centered in the picture
                could land outside it once rendered. w-fit makes this div
                hug the video's own rendered box exactly, for whatever its
                real aspect ratio is (vertical, square, or landscape), so
                on-screen position always matches the actual frame — which
                is also what the real render (Shotstack, against the
                video's real pixel size) already used underneath. */}
            <div
              ref={attachVideoBox}
              className="relative mx-auto mt-3 w-fit max-w-full touch-none select-none overflow-hidden rounded-lg bg-muted"
            >
              <video
                key={videoClip.id}
                ref={videoRef}
                src={videoClip.url}
                controls
                className="block max-h-[40vh] w-auto max-w-full lg:max-h-[66vh]"
                onLoadedMetadata={(e) => {
                  e.currentTarget.currentTime = videoClip.trimStartSec;
                }}
                onTimeUpdate={(e) => {
                  const t = e.currentTarget.currentTime;
                  // Loop within the trim window during preview playback,
                  // rather than playing on into the part that won't
                  // actually be in the rendered Reel.
                  if (videoClip.trimEndSec > 0 && t >= videoClip.trimEndSec) {
                    e.currentTarget.currentTime = videoClip.trimStartSec;
                    e.currentTarget.pause();
                  }
                  setCurrentTime(t);
                }}
              />
              {guides?.x != null && (
                <div className="pointer-events-none absolute inset-y-0 z-10 w-px bg-primary" style={{ left: `${guides.x}%` }} />
              )}
              {guides?.y != null && (
                <div className="pointer-events-none absolute inset-x-0 z-10 h-px bg-primary" style={{ top: `${guides.y}%` }} />
              )}
              {videoClip.texts.map((s, i) => {
                // Only the block(s) whose time range covers right now are
                // shown on the frame — this is the fix for Mike's "the text
                // doesn't disappear when that end time happens" bug: before,
                // every block's handle rendered unconditionally regardless
                // of playback position.
                const localTime = currentTime - videoClip.trimStartSec;
                if (localTime < s.startSec || localTime >= s.endSec) return null;
                return (
                  <div
                    key={s.id}
                    {...dragHandlers(
                      videoBoxRef,
                      (x, y) => {
                        const snap = snapPosition(
                          x,
                          y,
                          videoClip.texts.filter(
                            (o) => o.id !== s.id && localTime >= o.startSec && localTime < o.endSec,
                          ),
                        );
                        setGuides({ x: snap.guideX, y: snap.guideY });
                        updateVideoSegment(videoClip.id, s.id, { xPct: snap.xPct, yPct: snap.yPct });
                      },
                      () => setGuides(null),
                    )}
                    className="pointer-events-auto absolute cursor-grab px-3 text-center active:cursor-grabbing"
                    style={{
                      left: `${s.xPct}%`,
                      top: `${s.yPct}%`,
                      // See the matching width comment on the photo
                      // preview above — same fix, same reason (this is the
                      // clip shown in Mike's screenshot). CHANGED 2026-12-07
                      // from maxWidth to a real width, same as the photo
                      // block — maxWidth alone let the browser shrink this
                      // box down to whatever the text needed based on room
                      // left to the frame's edge, not its visual re-centered
                      // spot, so the drag handle had no visible effect for
                      // any block at or right of center.
                      // Draggable via s.widthPct since 2026-12-06 — same
                      // corner-drag feature as the photo block above.
                      // CLAMPED 2026-12-11 — see safeOverlayWidthPct above.
                      width: `${safeOverlayWidthPct(s.xPct, s.widthPct ?? 90)}%`,
                      fontSize: overlayTextStyle(style, s.fontScale, previewFrameWidthPx).fontSize,
                      lineHeight: 1.25,
                      transform: "translate(-50%, -50%)",
                      animation: "ymdTextPop 0.35s ease-out",
                    }}
                    title={`Text block ${i + 1}`}
                  >
                    <span
                      className="whitespace-pre-wrap break-words text-base font-extrabold leading-tight"
                      style={overlayTextStyle(style, s.fontScale, previewFrameWidthPx)}
                    >
                      {s.text || "Drag me"}
                    </span>
                    <div
                      {...widthResizeHandlers(
                        videoBoxRef,
                        () => s.widthPct ?? 80,
                        (widthPct) => updateVideoSegment(videoClip.id, s.id, { widthPct }),
                      )}
                      className="pointer-events-auto absolute -right-3 -bottom-3 h-6 w-6 cursor-ew-resize rounded-full border-2 border-white bg-primary shadow sm:-right-1 sm:-bottom-1 sm:h-5 sm:w-5"
                      title="Drag to widen or narrow this text"
                    />
                  </div>
                );
              })}
            </div>

    </>
  ) : null;
  const textPanel = photoClip ? (
    <>
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-secondary/40 p-3 text-xs">
                <label htmlFor={`photo-duration-${photoClip.id}`}>Show this photo for</label>
                <input
                  id={`photo-duration-${photoClip.id}`}
                  type="number"
                  min={MIN_PHOTO_DURATION_SEC}
                  max={MAX_PHOTO_DURATION_SEC}
                  step={0.5}
                  value={photoClip.photoDurationSec}
                  onChange={(e) =>
                    setClips((cur) =>
                      cur.map((c) =>
                        c.id === photoClip.id && c.kind === "photo"
                          ? {
                              ...c,
                              photoDurationSec: photoDurationSeconds(Number(e.target.value)),
                            }
                          : c,
                      ),
                    )
                  }
                  className="w-16 rounded-md border border-border bg-glass px-1.5 py-0.5"
                />
                <span>seconds · minimum 5, up to 15</span>
                {clips.filter((c) => c.kind === "photo").length > 1 && <button
                  className="rounded-full border border-primary px-3 py-1 font-semibold text-primary"
                  onClick={() => setClips((cur) => cur.map((c) => c.kind === "photo" ? { ...c, photoDurationSec: photoClip.photoDurationSec } : c))}
                >Apply timing to all photos</button>}
              </div>

            <div className="mt-3 space-y-2">
              {photoClip.texts.map((t, i) => (
                <div key={t.id} className="rounded-xl border border-border bg-background/40 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Text {i + 1}
                    </span>
                    <div className="flex items-center gap-2">
                      <FontSizeControl
                        value={t.fontScale}
                        onChange={(v) => updatePhotoText(photoClip.id, t.id, { fontScale: v })}
                      />
                      <button
                        onClick={() => removePhotoText(photoClip.id, t.id)}
                        className="text-[11px] font-semibold text-destructive hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                  {suggestions.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {suggestions.map((sug, si) => (
                        <button
                          key={si}
                          onClick={() => updatePhotoText(photoClip.id, t.id, { text: sug })}
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                            t.text === sug
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border bg-glass text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  )}
                  <AutoResizeTextarea
                    value={t.text}
                    onChange={(v) => updatePhotoText(photoClip.id, t.id, { text: v })}
                    minHeightPx={36}
                    placeholder="Text for this photo…"
                    className="mt-1.5 w-full rounded-lg border border-border bg-glass px-2 py-1.5 text-sm outline-none"
                  />
                </div>
              ))}
            </div>

            <div className="mt-2">
              <button
                onClick={addPhotoText}
                disabled={photoClip.texts.length >= MAX_TEXTS_PER_CLIP}
                className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-secondary disabled:opacity-50"
              >
                + Add text ({photoClip.texts.length}/{MAX_TEXTS_PER_CLIP})
              </button>
            </div>

    </>
  ) : videoClip ? (
    <>
            {videoClip.sourceDurationSec === 0 ? (
              <p className="mt-1 text-[11px] text-muted-foreground">Reading this video…</p>
            ) : (
              <>
                {/* Trim bar — spans the FULL source video; drag either edge
                    to cut the clip down to just the part that's used. */}
                <p className="mt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Trim this clip ({(videoClip.trimEndSec - videoClip.trimStartSec).toFixed(1)}s of{" "}
                  {videoClip.sourceDurationSec.toFixed(1)}s)
                </p>
                {/* WIDENED 2026-12-01 per Mike's "bigger/easier trim
                    handles, especially on a phone" ask — the track itself
                    is taller (h-6 -> h-10) and each handle is twice as wide
                    (w-3/12px -> w-6/24px) with a small grip mark so it
                    reads as something to grab, not just a stripe at the
                    edge of the colored range. */}
                <div ref={trimRef} className="relative mt-1 h-11 w-full touch-none select-none rounded-md bg-border/60">
                  <div
                    className="absolute top-0 h-full rounded-md bg-primary/30"
                    style={{
                      left: `${(videoClip.trimStartSec / videoClip.sourceDurationSec) * 100}%`,
                      width: `${((videoClip.trimEndSec - videoClip.trimStartSec) / videoClip.sourceDurationSec) * 100}%`,
                    }}
                  />
                  <div
                    {...trimDragHandlers(videoClip, "start")}
                    className="absolute top-0 flex h-full w-8 cursor-ew-resize items-center justify-center rounded-l-md bg-primary"
                    style={{ left: `${(videoClip.trimStartSec / videoClip.sourceDurationSec) * 100}%` }}
                  >
                    <span className="h-4 w-[3px] rounded-full bg-primary-foreground/70" />
                  </div>
                  <div
                    {...trimDragHandlers(videoClip, "end")}
                    className="absolute top-0 flex h-full w-8 cursor-ew-resize items-center justify-center rounded-r-md bg-primary"
                    style={{ left: `calc(${(videoClip.trimEndSec / videoClip.sourceDurationSec) * 100}% - 32px)` }}
                  >
                    <span className="h-4 w-[3px] rounded-full bg-primary-foreground/70" />
                  </div>
                </div>

                <p className="mt-2 text-[11px] text-muted-foreground">
                  Play or scrub to a block's time range to see and drag it into position.
                </p>

                {/* Canva-style visual timeline for THIS clip's trimmed
                    length — drag a block to move it, or its edges to
                    resize it, instead of typing start/end seconds. */}
                <div className="mt-2">
                  <div ref={timelineRef} className="relative h-1.5 w-full rounded-full bg-border">
                    <div
                      className="absolute top-1/2 z-20 h-3 w-[2px] -translate-y-1/2 rounded-full bg-foreground"
                      style={{
                        left: `${Math.min(
                          100,
                          Math.max(
                            0,
                            ((currentTime - videoClip.trimStartSec) /
                              Math.max(MIN_SEGMENT_SECONDS, videoClip.trimEndSec - videoClip.trimStartSec)) *
                              100,
                          ),
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="relative mt-1.5" style={{ height: `${Math.max(1, videoClip.texts.length) * 30}px` }}>
                    {videoClip.texts.map((s, i) => {
                      const trimmedDuration = Math.max(
                        MIN_SEGMENT_SECONDS,
                        videoClip.trimEndSec - videoClip.trimStartSec,
                      );
                      const leftPct = (s.startSec / trimmedDuration) * 100;
                      const widthPct = ((s.endSec - s.startSec) / trimmedDuration) * 100;
                      return (
                        <div
                          key={s.id}
                          className="absolute flex touch-none select-none items-stretch overflow-hidden rounded-md border border-primary/50 bg-primary/15 text-[11px] font-semibold text-primary"
                          style={{
                            left: `${leftPct}%`,
                            width: `${Math.max(3, widthPct)}%`,
                            top: `${i * 30}px`,
                            height: "24px",
                          }}
                          title={`${s.startSec.toFixed(1)}s – ${s.endSec.toFixed(1)}s`}
                        >
                          <div
                            {...segmentDragHandlers(videoClip, s, "start")}
                            className="w-5 shrink-0 cursor-ew-resize bg-primary/50 sm:w-3"
                          />
                          <div
                            {...segmentDragHandlers(videoClip, s, "move")}
                            className="flex-1 cursor-grab truncate px-1.5 leading-[24px] active:cursor-grabbing"
                          >
                            {s.text || "Drag me"}
                          </div>
                          <div
                            {...segmentDragHandlers(videoClip, s, "end")}
                            className="w-5 shrink-0 cursor-ew-resize bg-primary/50 sm:w-3"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-3 space-y-2">
                  {videoClip.texts.map((s, i) => (
                    <div key={s.id} className="rounded-xl border border-border bg-background/40 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Text block {i + 1} · {s.startSec.toFixed(1)}s–{s.endSec.toFixed(1)}s
                        </span>
                        <div className="flex items-center gap-2">
                          <FontSizeControl
                            value={s.fontScale}
                            onChange={(v) => updateVideoSegment(videoClip.id, s.id, { fontScale: v })}
                          />
                          <button
                            onClick={() => removeVideoSegment(videoClip.id, s.id)}
                            className="text-[11px] font-semibold text-destructive hover:underline"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                      {suggestions.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {suggestions.map((sug, si) => (
                            <button
                              key={si}
                              onClick={() => updateVideoSegment(videoClip.id, s.id, { text: sug })}
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                                s.text === sug
                                  ? "border-primary bg-primary/10 text-primary"
                                  : "border-border bg-glass text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {sug}
                            </button>
                          ))}
                        </div>
                      )}
                      <AutoResizeTextarea
                        value={s.text}
                        onChange={(v) => updateVideoSegment(videoClip.id, s.id, { text: v })}
                        minHeightPx={36}
                        placeholder="Text for this block…"
                        className="mt-1.5 w-full rounded-lg border border-border bg-glass px-2 py-1.5 text-sm outline-none"
                      />
                    </div>
                  ))}
                </div>

                <div className="mt-2">
                  <button
                    onClick={addVideoSegment}
                    disabled={videoClip.texts.length >= MAX_TEXTS_PER_CLIP}
                    className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-secondary disabled:opacity-50"
                  >
                    + Add text block ({videoClip.texts.length}/{MAX_TEXTS_PER_CLIP})
                  </button>
                </div>
              </>
            )}

    </>
  ) : null;
  const textTools = (
    <div className="flex flex-wrap items-center gap-2">
      <button
        onClick={tidyActiveClip}
        disabled={activeClip.texts.length === 0}
        className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-secondary disabled:opacity-50"
      >
        Tidy up text
      </button>
      {clips.length > 1 && (
        <button
          onClick={applyLayoutToAllClips}
          disabled={activeClip.texts.length === 0}
          className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-secondary disabled:opacity-50"
        >
          Use this size and position on every clip
        </button>
      )}
    </div>
  );
  const finishLabel = isSinglePhotoOnly ? "Save to Media Library" : "Finalize Video";
  const tabClass = (tab: typeof mobileTab) => (mobileTab === tab ? "" : "hidden lg:block");

  return (
    <>
      <Dialog
        open={!minimized}
        onOpenChange={(open) => {
          if (open) return;
          // Closing while a video is being finished tucks the editor away
          // instead of throwing the video away.
          if (rendering) setMinimized(true);
          else onClose();
        }}
      >
        <DialogContent className="flex h-dvh max-h-dvh w-screen max-w-none flex-col gap-0 overflow-hidden rounded-none p-0 sm:h-auto sm:max-h-[92vh] sm:w-[95vw] sm:max-w-5xl sm:rounded-2xl">
          <DialogHeader className="shrink-0 flex-row items-center justify-between gap-2 space-y-0 border-b border-border py-3 pl-4 pr-12 text-left">
            <DialogTitle>{clips.length > 1 ? "Build this Reel" : `Add text to this ${mediaType}`}</DialogTitle>
            <div className="flex items-center gap-1.5">
              <button
                onClick={undo}
                disabled={undoCounts.past === 0}
                className="rounded-full border border-border px-2.5 py-1 text-xs font-semibold transition-colors hover:bg-secondary disabled:opacity-40"
              >
                ↶ Undo
              </button>
              <button
                onClick={redo}
                disabled={undoCounts.future === 0}
                className="rounded-full border border-border px-2.5 py-1 text-xs font-semibold transition-colors hover:bg-secondary disabled:opacity-40"
              >
                ↷ Redo
              </button>
            </div>
          </DialogHeader>
        <style>{`
          @keyframes ymdTextPop {
            0% { opacity: 0; transform: translate(-50%, -50%) scale(0.85); }
            60% { opacity: 1; transform: translate(-50%, -50%) scale(1.05); }
            100% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
          }
        `}</style>
          <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-2">
            {/* The picture stays pinned while the controls scroll under it
                on a phone, and sits beside them on a wide screen. */}
            <div className="shrink-0 border-b border-border bg-background/60 px-4 pb-2 lg:min-h-0 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:py-4">
              {previewNode}
            </div>
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex shrink-0 gap-1 border-b border-border px-3 py-2 lg:hidden" role="tablist">
                {(
                  [
                    { id: "text", label: "Text" },
                    { id: "music", label: "Music" },
                    { id: "style", label: "Style" },
                    { id: "clips", label: "Clips" },
                  ] as { id: typeof mobileTab; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    role="tab"
                    aria-selected={mobileTab === tab.id}
                    onClick={() => setMobileTab(tab.id)}
                    className={`flex-1 rounded-full px-2 py-2 text-xs font-semibold transition-colors ${
                      mobileTab === tab.id ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
                <div className="rounded-xl border border-primary/40 bg-primary/5 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button onClick={() => void makeItForMe()} disabled={autoBusy || rendering || busy}>
                      {autoBusy ? "Setting it up…" : "✨ Make it for me"}
                    </Button>
                    <span className="min-w-0 flex-1 text-[11px] text-muted-foreground">
                      {autoNote ?? "One tap: writes and places the text, picks a readable style and adds music to videos."}
                    </span>
                  </div>
                </div>
                <section className={`mt-3 ${tabClass("text")}`}>
                  {textTools}
                  {textPanel}
                </section>
                <section className={tabClass("style")}>{stylePanel}</section>
                <section className={tabClass("music")}>{musicPanel}</section>
                <section className={`mt-3 ${tabClass("clips")}`}>
                  <span className="hidden text-[11px] font-semibold uppercase tracking-wider text-muted-foreground lg:block">
                    Clips
                  </span>
                  {clipsPanel}
                </section>
                {error && (
                  <p className="mt-2 rounded-lg bg-destructive/20 px-2.5 py-2 text-xs font-medium text-white">{error}</p>
                )}
              </div>
              <div className="shrink-0 border-t border-border px-4 py-3">
                {rendering ? (
                  <RenderProgress
                    phase={renderPhase}
                    elapsedSec={renderElapsedSec}
                    estimateSec={renderEstimateSec}
                    onMinimize={() => setMinimized(true)}
                  />
                ) : (
                  <div className="flex items-center gap-2">
                    <Button
                      onClick={isSinglePhotoOnly ? saveSinglePhoto : startRender}
                      disabled={busy || autoBusy || (isSinglePhotoOnly && !clips[0]?.texts.length)}
                    >
                      {busy ? "Saving…" : finishLabel}
                    </Button>
                    <Button variant="secondary" onClick={onClose} disabled={busy}>
                      Cancel
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      {minimized &&
        rendering &&
        createPortal(
          <button
            onClick={() => setMinimized(false)}
            className="fixed bottom-4 right-4 z-[100] w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-background p-3 text-left shadow-2xl"
            style={{ pointerEvents: "auto" }}
          >
            <span className="block text-xs font-semibold">Finishing your video…</span>
            <span className="mt-1.5 block h-1.5 w-full overflow-hidden rounded-full bg-border">
              <span
                className="block h-full rounded-full bg-primary transition-[width] duration-500"
                style={{ width: `${renderProgressPct(renderPhase, renderElapsedSec, renderEstimateSec)}%` }}
              />
            </span>
            <span className="mt-1.5 block text-[11px] text-muted-foreground">
              You can leave this page. It will still be saved. Tap to see progress.
            </span>
          </button>,
          document.body,
        )}
    </>
  );
}

// Short-form video only — reads duration client-side before spending any
// upload bandwidth on something too long to be usable content anyway.
function getVideoDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(video.src);
      resolve(video.duration);
    };
    video.onerror = () => resolve(0);
    video.src = URL.createObjectURL(file);
  });
}

const MAX_VIDEO_SECONDS = 120;

// Generic timeout wrapper for a network call — same pattern already proven
// on the public media-upload page (media-upload.$token.tsx), brought over
// 2026-12-06 for the admin Media tab's own upload box below. One slow/stuck
// step on a flaky mobile connection used to be able to hang forever with no
// feedback; now it fails that one step after `ms` so the batch keeps moving
// and the person sees an honest "skipped" count instead of a frozen screen.
function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

// Runs `worker` over `items` with at most `limit` in flight at once — same
// pattern already proven on the public media-upload page. Replaces the admin
// Media tab's old fully-sequential for-loop below (2026-12-06, per Mike's
// mobile upload test: uploads ran one file at a time, each needing 3 full
// round trips before the next file even started, directly measured at
// ~16-20s for two tiny files). Not a single Promise.all either — that would
// fire every file at once, rough on a mobile connection and on Storage.
async function runWithConcurrency<T>(items: T[], limit: number, worker: (item: T, index: number) => Promise<void>) {
  let next = 0;
  async function runOne() {
    while (next < items.length) {
      const index = next++;
      await worker(items[index]!, index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, runOne));
}

const MEDIA_UPLOAD_CONCURRENCY = 3;
const MEDIA_STEP_TIMEOUT_MS = 30_000;

// Captures one real static frame of a video, client-side, at upload time —
// added 2026-12-06 per Mike's mobile test: "on mobile, I can't see the
// thumbnail of the videos either." Root cause was that every video tile in
// this app relied entirely on the browser's own first-frame rendering, which
// is inconsistent (often blank) especially on phones. Doing the capture once
// here, on whatever device the video is originally uploaded from, means it
// only ever needs to succeed once — every viewer afterward sees this same
// real picture even if THEIR device can't decode that exact video file.
// Best-effort: returns null (never throws) on any failure, so a video that
// can't be captured just falls back to today's existing <video> behavior —
// no regression, strictly additive.
async function captureVideoThumbnail(file: File): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = url;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timed out loading video")), 8_000);
      video.onloadeddata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(new Error("couldn't load this video"));
      };
    });
    const duration = video.duration || 0;
    const seekTo = Number.isFinite(duration) && duration > 0 ? Math.min(0.5, duration / 4) : 0;
    await new Promise<void>((resolve) => {
      const onSeeked = () => {
        video.removeEventListener("seeked", onSeeked);
        resolve();
      };
      video.addEventListener("seeked", onSeeked);
      video.currentTime = seekTo;
      // Some browsers never fire "seeked" for a freshly loaded video sitting
      // at currentTime 0 — fall back after a short wait rather than hanging.
      setTimeout(resolve, 2_000);
    });
    const width = video.videoWidth || 720;
    const height = video.videoHeight || 1280;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
    return blob;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Added 2026-09-21 per Mike: "photos in all libraries should be
// downloadable." A plain <a href> works for a same-origin file (Media
// Library items, on Supabase Storage) but the browser's `download`
// attribute is unreliable cross-origin, so this fetches the file as a blob
// and saves it directly — the same reliable pattern regardless of source.
// Falls back to just opening the URL in a new tab if the fetch itself fails
// (e.g. a host that blocks cross-origin reads even though it serves the
// file fine to a normal link click — Google Drive's own uc?export=download
// endpoint, for one, doesn't allow that kind of fetch from a browser, but it
// already forces a real download on a plain click, so the fallback covers
// it correctly either way).
// Added 2026-11-07 per Mike, after a rendered Reel downloaded as a raw
// storage UUID ("a6494f30-...-text-overlay.mp4"): the filename offered to
// the browser should read like the post it came from, not the random
// storage path. Keeps the real extension off the url (so a rendered .mp4
// still downloads as .mp4, not .jpg), slugifies the post's title, and
// takes an optional suffix for posts with more than one photo so they
// don't all collide on the exact same filename.
function filenameFromTitle(title: string | null | undefined, url: string, suffix?: string): string {
  const extMatch = url.match(/\.([a-zA-Z0-9]{2,5})(?:[?#]|$)/);
  const ext = (extMatch?.[1] ?? "jpg").toLowerCase();
  const slug = (title ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  const base = slug || "download";
  return suffix ? `${base}-${suffix}.${ext}` : `${base}.${ext}`;
}

async function downloadRemoteFile(url: string, filename: string) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status}`);
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  } catch {
    window.open(url, "_blank", "noreferrer");
  }
}

// Admin-only card on the Media tab that surfaces the public upload link for
// FIXED (2026-09-28) — per Mike, on the Media tab right after switching to
// an agent: "I put in this agent's Google Drive folder and it's saying that
// we do not have the right permissions. There's a bug because I have the
// right permissions." What he actually saw ("Unauthorized: No authorization
// header provided" on both the Public upload link card AND the media grid
// below it, at the same time) has nothing to do with Google Drive or his
// permissions — that's the literal error the app's own auth middleware
// throws when a server call goes out with no session token attached at all.
// Root cause: every server-function call attaches the current Supabase
// session's access token client-side (see auth-attacher.ts — generated,
// not something we hand-edit), by calling `supabase.auth.getSession()` at
// the moment the call fires. These two particular calls both fire the
// instant this tab mounts (a plain `useEffect` with no gate), which is
// exactly the moment right after switching agents/tabs when that in-memory
// session can be mid-refresh and briefly returns nothing — a timing race,
// not a real permissions problem, and not specific to Drive at all (Drive
// access itself runs through a totally separate server-side Google API key,
// see setAgentDriveFolder below). Mitigated by retrying once, after a short
// pause, specifically when a call fails with that exact "no session yet"
// error — long enough for the background refresh to finish — before ever
// showing an error to Mike. If it still fails twice in a row, that's a real
// problem worth seeing, so the error still surfaces as before.
async function withAuthRetry<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (!message.includes("No authorization header provided")) throw e;
    await new Promise((resolve) => setTimeout(resolve, 700));
    return call();
  }
}

// Anyone with this link can open a simple upload page for and add photos to
// this agent — added 2026-09-20 per Mike: "I want to create a simple link I
// can send them that will open up directly into the Media folder no
// differently than how we share a google drive link... upload photos to
// that media library without logging in." Getting the link lazily creates a
// token the first time (getMediaUploadLink), so nothing changes for an
// agent whose link has never been requested. Regenerating issues a brand
// new token and immediately breaks whatever link was shared before — the
// equivalent of un-sharing a Drive folder.
function PublicUploadLinkCard({ agentId }: { agentId: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setToken(null);
    setError(null);
    withAuthRetry(() => getMediaUploadLink({ data: { agentId } }))
      .then((r) => setToken(r.token))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [agentId]);

  const link = token && typeof window !== "undefined" ? `${window.location.origin}/media-upload/${token}` : null;

  async function copyLink() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy automatically — select and copy the link text instead.");
    }
  }

  async function regenerate() {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const r = await regenerateMediaUploadLink({ data: { agentId } });
      setToken(r.token);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <h3 className="font-display text-sm font-semibold">Public upload link</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Anyone with this link can open a simple upload page for this agent and add photos or videos straight into this
        Media library — no login needed, same idea as sharing a Google Drive upload link. They can only upload; they
        can't see, download, or delete anything already here.
      </p>
      {error && <p className="mt-2 text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{error}</p>}
      {link && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            readOnly
            value={link}
            onFocus={(e) => e.currentTarget.select()}
            className="min-w-0 flex-1 rounded-full border border-border bg-muted px-4 py-2 text-xs text-foreground"
          />
          <Button variant="secondary" onClick={copyLink}>
            {copied ? "Copied ✓" : "Copy link"}
          </Button>
          <Button variant="secondary" onClick={regenerate} disabled={busy}>
            {busy ? "Regenerating…" : "Regenerate link"}
          </Button>
        </div>
      )}
      {!link && !error && <p className="mt-2 text-xs text-muted-foreground">Loading…</p>}
    </Card>
  );
}

// Admin-only card on the Posts tab, same pattern as PublicUploadLinkCard
// just above — added 2026-09-22 per Mike: "it is not sending the file for
// the agent to review... this must be a public facing link that does not
// require login." "Send to Agent" now emails this same link automatically,
// but this card lets an admin copy/regenerate it directly (e.g. to text it
// instead, or revoke one that leaked) without waiting on GoHighLevel.
function PublicReviewLinkCard({ agentId }: { agentId: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setToken(null);
    setError(null);
    getReviewLink({ data: { agentId } })
      .then((r) => setToken(r.token))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [agentId]);

  const link = token && typeof window !== "undefined" ? `${window.location.origin}/review/${token}` : null;

  async function copyLink() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy automatically — select and copy the link text instead.");
    }
  }

  async function regenerate() {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const r = await regenerateReviewLink({ data: { agentId } });
      setToken(r.token);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <h3 className="font-display text-sm font-semibold">Public review link</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Anyone with this link can review and Approve/Flag this agent's own content — no login needed. "Send to Agent"
        emails this same link automatically; use this to copy it directly (e.g. to text it) or regenerate it if it's
        been shared somewhere it shouldn't have been.
      </p>
      {error && <p className="mt-2 text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{error}</p>}
      {link && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            readOnly
            value={link}
            onFocus={(e) => e.currentTarget.select()}
            className="min-w-0 flex-1 rounded-full border border-border bg-muted px-4 py-2 text-xs text-foreground"
          />
          <Button variant="secondary" onClick={copyLink}>
            {copied ? "Copied ✓" : "Copy link"}
          </Button>
          <Button variant="secondary" onClick={regenerate} disabled={busy}>
            {busy ? "Regenerating…" : "Regenerate link"}
          </Button>
        </div>
      )}
      {!link && !error && <p className="mt-2 text-xs text-muted-foreground">Loading…</p>}
    </Card>
  );
}

export function MediaTab({ agentId, isAdmin }: { agentId: string; isAdmin: boolean }) {
  const [status, setStatus] = useState<"available" | "used">("available");
  const [media, setMedia] = useState<MediaRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  // Added 2026-12-06 per Mike's mobile upload test — replaces the old static
  // "Uploading…" text, which gave no sign of progress on a slow connection.
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [uploadNote, setUploadNote] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Added 2026-09-30 — same fix as the post/email pickers' Library grid: a
  // plain <img> with no onError just renders blank for a photo the browser
  // can't decode (almost always an iPhone HEIC upload), even though it's a
  // perfectly real, working photo underneath.
  const [failedThumbs, setFailedThumbs] = useState<Set<string>>(new Set());
  // Added 2026-12-01: which broken photos' auto/manual fix attempt came
  // back with resizeImage's new honest "genuinely can't decode this" error
  // (see that function's own comment) rather than succeeding. These get a
  // different, final-sounding message below instead of a "Fix this photo"
  // button that would just fail the exact same way every time it's clicked
  // — heic2any can't parse every HEIC variant, and retrying the same photo
  // the same way was never going to produce a different result.
  const [unconvertibleIds, setUnconvertibleIds] = useState<Set<string>>(new Set());
  // Added 2026-11-04 alongside the HEIC upload fix — lets an already-broken
  // existing photo (uploaded before that fix existed) be repaired in place
  // instead of needing to be deleted and re-uploaded by hand. WIDENED
  // 2026-11-23 per Mike, off a screenshot of several stuck HEIC thumbnails:
  // "I thought we already fixed this? They need to automatically be
  // converted." The repair itself (fixBrokenThumb below) already worked —
  // it just only ever ran when someone clicked the button per photo, which
  // doesn't scale to a library full of old iPhone uploads. Now runs by
  // itself (see the <img onError> below) the instant a broken thumbnail is
  // ever seen; fixingIds is a Set (not a single id) so several can be
  // auto-repairing at once instead of the UI only tracking the last one.
  const [fixingIds, setFixingIds] = useState<Set<string>>(new Set());
  // Tracks which ids have already had an automatic attempt THIS mount, so a
  // photo whose auto-fix itself fails (e.g. a CORS hiccup downloading the
  // original) doesn't get retried in a loop on every re-render — the
  // "Fix this photo" button stays as a manual retry for that case.
  const autoFixedRef = useRef<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);

  function reload() {
    setMedia(null);
    setError(null);
    withAuthRetry(() => listMarketingMedia({ data: { agentId, status } }))
      .then((m) => setMedia(m))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId, status]);

  // REWRITTEN 2026-12-06 per Mike's mobile upload test ("it's very hard to
  // upload them when I hit the upload button. They like just don't show
  // up... the upload speed is very slow too"). This used to be a strictly
  // sequential for-loop — each file waiting on the full 3-round-trip chain
  // of the file before it, directly measured at ~16-20s for two tiny files.
  // Now runs with bounded concurrency (same proven pattern as the public
  // media-upload page), times out a stuck step instead of hanging forever,
  // shows real progress instead of a static "Uploading…", and captures a
  // real video thumbnail at upload time (see captureVideoThumbnail above).
  async function handleFiles(fileList: FileList | null) {
    if (!fileList || !fileList.length) return;
    const files = Array.from(fileList);
    setUploading(true);
    setUploadNote(null);
    setUploadProgress({ done: 0, total: files.length });
    let uploaded = 0;
    let skipped = 0;

    await runWithConcurrency(files, MEDIA_UPLOAD_CONCURRENCY, async (file) => {
      try {
        const isVideo = file.type.startsWith("video/");
        const mediaType: "photo" | "video" = isVideo ? "video" : "photo";

        if (isVideo) {
          const duration = await getVideoDuration(file);
          if (duration > MAX_VIDEO_SECONDS) {
            skipped++;
            return;
          }
        }

        // 2026-12-01: resizeImage now throws instead of silently handing
        // back a still-undecodable HEIC file (see its own comment) — that's
        // the right call for the Media Library's repair button, which
        // needs to tell a real, permanent failure apart from success. The
        // upload here shouldn't drop the photo entirely just because
        // heic2any couldn't convert it, though — it still uploads fine as
        // the original file, same as before this change, so falling back
        // to the unconverted original on that one specific error keeps
        // today's "something always gets uploaded" behavior unchanged.
        const toUpload = isVideo ? file : await resizeImage(file).catch(() => file);
        const { path, token } = await withTimeout(
          createMediaUploadUrl({ data: { agentId, fileName: toUpload.name } }),
          MEDIA_STEP_TIMEOUT_MS,
          "Getting an upload slot",
        );
        const { error: uploadErr } = await withTimeout(
          supabase.storage.from("media").uploadToSignedUrl(path, token, toUpload),
          MEDIA_STEP_TIMEOUT_MS,
          "Uploading the file",
        );
        if (uploadErr) throw uploadErr;

        // Best-effort real thumbnail capture for videos — never blocks or
        // fails the upload itself if it can't produce one.
        let thumbnailStoragePath: string | null = null;
        if (isVideo) {
          const thumbBlob = await captureVideoThumbnail(file);
          if (thumbBlob) {
            try {
              const thumbFile = new File([thumbBlob], `${toUpload.name.replace(/\.\w+$/, "")}-thumb.jpg`, {
                type: "image/jpeg",
              });
              const { path: thumbPath, token: thumbToken } = await withTimeout(
                createMediaUploadUrl({ data: { agentId, fileName: thumbFile.name } }),
                MEDIA_STEP_TIMEOUT_MS,
                "Getting a thumbnail upload slot",
              );
              const { error: thumbUploadErr } = await withTimeout(
                supabase.storage.from("media").uploadToSignedUrl(thumbPath, thumbToken, thumbFile),
                MEDIA_STEP_TIMEOUT_MS,
                "Uploading the thumbnail",
              );
              if (!thumbUploadErr) thumbnailStoragePath = thumbPath;
            } catch {
              // Best-effort — the video still uploads fine with no thumbnail.
            }
          }
        }

        await withTimeout(
          finalizeMediaUpload({ data: { agentId, storagePath: path, mediaType, thumbnailStoragePath } }),
          MEDIA_STEP_TIMEOUT_MS,
          "Saving the upload",
        );
        uploaded++;
      } catch (e) {
        skipped++;
        // eslint-disable-next-line no-console
        console.error("Media upload failed:", e);
      } finally {
        setUploadProgress((cur) => (cur ? { done: cur.done + 1, total: cur.total } : cur));
      }
    });

    setUploading(false);
    setUploadProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setUploadNote(
      skipped > 0
        ? `Uploaded ${uploaded}, skipped ${skipped} (a video over ${MAX_VIDEO_SECONDS}s, a slow connection, or a file that failed).`
        : `Uploaded ${uploaded} file${uploaded === 1 ? "" : "s"}.`,
    );
    if (status === "available") reload();
  }

  async function markUsed(id: string) {
    setBusyId(id);
    try {
      await markMediaUsed({ data: { agentId, mediaIds: [id] } });
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  // Added 2026-09-21 per Mike: "photos and videos should be able to be moved
  // back to active folder form used folder." Mirrors markUsed above.
  async function restoreToAvailable(id: string) {
    setBusyId(id);
    try {
      await restoreMediaToAvailable({ data: { agentId, mediaId: id } });
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(id: string) {
    setBusyId(id);
    try {
      await deleteMarketingMedia({ data: { agentId, mediaId: id } });
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  // Repairs an already-broken photo already sitting in the grid (uploaded
  // before the HEIC fix above existed) — downloads the original bytes,
  // converts them client-side the same way a fresh upload now would, then
  // points the existing row at the converted file via replaceMediaFile so
  // its tags/status aren't lost the way a delete-and-re-upload would lose
  // them.
  async function fixBrokenThumb(m: MediaRow) {
    if (!m.url) return;
    setFixingIds((s) => new Set(s).add(m.id));
    setError(null);
    setUnconvertibleIds((s) => {
      if (!s.has(m.id)) return s;
      const next = new Set(s);
      next.delete(m.id);
      return next;
    });
    try {
      const res = await fetch(m.url);
      if (!res.ok) throw new Error("Couldn't download the original file to convert it.");
      const original = await res.blob();
      const originalName = m.url.split("/").pop() || "photo";
      const file = new File([original], originalName, { type: original.type || "image/heic" });
      const fixed = await resizeImage(file);
      const { path, token } = await createMediaUploadUrl({ data: { agentId, fileName: fixed.name } });
      const { error: uploadErr } = await supabase.storage.from("media").uploadToSignedUrl(path, token, fixed);
      if (uploadErr) throw uploadErr;
      await replaceMediaFile({ data: { agentId, mediaId: m.id, storagePath: path } });
      setFailedThumbs((s) => {
        const next = new Set(s);
        next.delete(m.id);
        return next;
      });
      reload();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      // Added 2026-12-01 — these two exact messages are the ones
      // resizeImage throws when it genuinely cannot decode a HEIC file,
      // not a transient problem (a network hiccup downloading the
      // original, say) worth a plain "Fix this photo" retry button.
      if (message.includes("couldn't be converted automatically") || message.includes("still couldn't be read")) {
        setUnconvertibleIds((s) => new Set(s).add(m.id));
      } else {
        setError(message);
      }
    } finally {
      setFixingIds((s) => {
        const next = new Set(s);
        next.delete(m.id);
        return next;
      });
    }
  }

  // Fires the instant a thumbnail is first seen to be broken — see the
  // onError handler below — rather than waiting for a manual click.
  function handleBrokenThumb(m: MediaRow) {
    setFailedThumbs((s) => new Set(s).add(m.id));
    if (autoFixedRef.current.has(m.id)) return;
    autoFixedRef.current.add(m.id);
    fixBrokenThumb(m);
  }

  // Tag chips (and the matching setMediaTags call) removed 2026-11-15 per
  // Mike, off a screenshot of the grid: "remove the tags from the view
  // here. I dont see any use for them do you? Lets remove, but add an edit
  // button so the user can make notes if they want." Replaced below with
  // free-text notes, hidden by default behind a "Details" expand — see
  // toggleDetails/saveNotes. The `tags` column and assignSuggestedMedia's
  // category matching in marketing.ts are untouched (this is a UI change,
  // not a schema/matching change) — new and existing untagged items just
  // match on their fallback "neutral" bucket same as always.
  //
  // Only one card's Details panel is open at a time — simpler than tracking
  // a per-card draft, and matches how the rest of this app opens one editor
  // at a time rather than several at once.
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);

  function toggleDetails(item: MediaRow) {
    if (expandedId === item.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(item.id);
    setNotesDraft(item.notes ?? "");
  }

  // Looked up fresh server-side by captionPhotoInVoice/captionVideoFramesInVoice
  // every time this item gets (re)scanned — see marketing.ts — so this save
  // alone is enough to make a note "count" toward future captions, no
  // separate wiring needed here.
  async function saveNotes(item: MediaRow) {
    setSavingNotes(true);
    setError(null);
    try {
      await setMediaNotes({ data: { agentId, mediaId: item.id, notes: notesDraft } });
      const saved = notesDraft.trim() || null;
      setMedia((prev) => (prev ? prev.map((m) => (m.id === item.id ? { ...m, notes: saved } : m)) : prev));
      setExpandedId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingNotes(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <h3 className="font-display text-base font-semibold">Social Media — Photos & Short Videos</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Upload photos and short videos here for social posts, Reels and carousels made in the app.
          For longer footage our team will edit, choose Long-form Production — Video Editing above.
          Mark media used below when you no longer want it suggested for new content.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input
            ref={fileInputRef}
            aria-label="Upload social media photos and short videos"
            type="file"
            accept="image/*,video/*"
            multiple
            onChange={(e) => handleFiles(e.target.files)}
            disabled={uploading}
            className="text-sm text-muted-foreground file:mr-3 file:rounded-full file:border-0 file:bg-primary file:px-4 file:py-2 file:text-sm file:font-semibold file:text-primary-foreground"
          />
        </div>
        {/* Real progress banner (2026-12-06), replacing a static "Uploading…"
            that gave no sign anything was happening on a slow connection —
            per Mike's mobile test, same fix already proven on the public
            upload-link page below. */}
        {uploading && uploadProgress && (
          <div className="mt-3 rounded-2xl border border-primary/40 bg-primary/10 p-3">
            <p className="text-xs font-semibold text-foreground">
              Uploading… {uploadProgress.done} of {uploadProgress.total} done
            </p>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{
                  width: `${uploadProgress.total ? Math.round((uploadProgress.done / uploadProgress.total) * 100) : 0}%`,
                }}
              />
            </div>
          </div>
        )}
        {uploadNote && <p className="mt-2 text-xs text-muted-foreground">{uploadNote}</p>}
      </Card>

      {isAdmin && <PublicUploadLinkCard agentId={agentId} />}

      <div className="flex flex-wrap gap-1 rounded-full border border-border bg-glass p-1 backdrop-blur-xl w-fit">
        {(["available", "used"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setStatus(s)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
              status === s ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {s === "available" ? "Available" : "Used"}
          </button>
        ))}
      </div>

      {error && (
        <Card>
          <p className="text-sm rounded bg-destructive px-1.5 py-0.5 text-white">{error}</p>
        </Card>
      )}

      {!error && media === null && (
        <Card>
          <p className="text-sm text-muted-foreground">Loading…</p>
        </Card>
      )}

      {!error && media !== null && media.length === 0 && (
        <Card>
          <p className="text-sm text-muted-foreground">
            {status === "available"
              ? "No social media photos or short videos uploaded yet — choose files above to add them."
              : "Nothing marked used yet."}
          </p>
        </Card>
      )}

      {!error && media !== null && media.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {media.map((m) => (
            <div key={m.id} className="overflow-hidden rounded-2xl border border-border bg-glass">
              {m.media_type === "video" ? (
                m.url && (
                  // poster added 2026-12-06 per Mike's mobile test ("can't
                  // see the thumbnail of the videos") — see
                  // captureVideoThumbnail's comment. Falls back to the
                  // browser's own first-frame rendering for a video
                  // uploaded before this existed (thumbnail_url null).
                  <video
                    src={m.url}
                    controls
                    poster={m.thumbnail_url ?? undefined}
                    preload="metadata"
                    playsInline
                    className="aspect-square w-full object-cover"
                  />
                )
              ) : m.url && !failedThumbs.has(m.id) ? (
                <img
                  src={m.url}
                  alt={m.caption ?? ""}
                  className="aspect-square w-full object-cover"
                  onError={() => handleBrokenThumb(m)}
                />
              ) : (
                <div className="flex aspect-square w-full flex-col items-center justify-center gap-1 bg-muted p-2 text-center text-[10px] text-muted-foreground">
                  {fixingIds.has(m.id) ? (
                    <span>Converting this photo…</span>
                  ) : unconvertibleIds.has(m.id) ? (
                    // Added 2026-12-01 — see resizeImage/fixBrokenThumb's own
                    // comments. This is a real, final answer, not a transient
                    // hiccup, so there's no "Fix this photo" retry here —
                    // clicking it would just fail the exact same way again.
                    <span>
                      Couldn't convert this iPhone photo automatically. Open it on your phone, export/share it as a
                      JPEG, then re-upload it here.
                    </span>
                  ) : (
                    <>
                      <span>Couldn't preview this photo (likely an iPhone HEIC file)</span>
                      <button
                        onClick={() => fixBrokenThumb(m)}
                        className="mt-1 rounded-full border border-border bg-background px-2 py-1 text-[10px] font-semibold text-foreground transition-colors hover:bg-secondary"
                      >
                        Fix this photo
                      </button>
                    </>
                  )}
                </div>
              )}
              <div className="flex items-center justify-between gap-1 px-2 pt-2">
                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {m.media_type}
                </span>
                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {m.source === "upload" ? "Uploaded" : "Drive"}
                </span>
              </div>
              {/* Notes — replaces the tag chips 2026-11-15 per Mike. Hidden
                  by default on both desktop and mobile (per his note on the
                  same request: "Those notes are not available unless you
                  click to enlarge") — this "Details" link is the enlarge
                  step; the textarea only renders once it's clicked. */}
              <div className="px-2 pt-2">
                {/* WIDENED 2026-12-01 per Mike: "make that button much
                    bigger." This used to be an 11px underlined text link —
                    same idea, just sized and styled as a real button now,
                    matching the Mark used/Download/Delete row below it. */}
                <button
                  onClick={() => toggleDetails(m)}
                  className="w-full rounded-xl border border-border bg-glass px-3 py-2 text-sm font-semibold transition-colors hover:bg-secondary"
                >
                  {expandedId === m.id ? "Hide details" : m.notes ? "Details" : "Add notes"}
                </button>
                {expandedId === m.id && (
                  <div className="mt-2 space-y-2 rounded-xl border border-border bg-background/40 p-2">
                    <textarea
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      placeholder='e.g. "Me and my aunt Sue"'
                      rows={2}
                      maxLength={500}
                      className="w-full resize-none rounded-lg border border-border bg-glass px-2 py-1.5 text-xs outline-none"
                    />
                    {/* Added 2026-12-01 per Mike: "once clicked we need to
                        add voice to it as well so people can talk in the
                        context of the photo." Same MicButton already used
                        for the chat composer and the feedback box — dictates
                        straight into notesDraft, same as typing. */}
                    <MicButton value={notesDraft} onChange={setNotesDraft} />
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => saveNotes(m)}
                        disabled={savingNotes}
                        className="rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground disabled:opacity-50"
                      >
                        {savingNotes ? "Saving…" : "Save"}
                      </button>
                      <button
                        onClick={() => setExpandedId(null)}
                        className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-1 p-2">
                {status === "available" ? (
                  <button
                    onClick={() => markUsed(m.id)}
                    disabled={busyId === m.id}
                    className="flex-1 rounded-full border border-border px-2 py-1 text-[11px] font-semibold transition-colors hover:bg-secondary disabled:opacity-50"
                  >
                    Mark used
                  </button>
                ) : (
                  <button
                    onClick={() => restoreToAvailable(m.id)}
                    disabled={busyId === m.id}
                    className="flex-1 rounded-full border border-border px-2 py-1 text-[11px] font-semibold transition-colors hover:bg-secondary disabled:opacity-50"
                    title={m.used_at ? `Used ${new Date(m.used_at).toLocaleDateString()}` : "Used"}
                  >
                    Move to active
                  </button>
                )}
                {/* The text tool lives in the Content Calendar now, not here
                    (2026-11-06, per Mike: "take it out of the media
                    library... it should be done right inside the content
                    calendar") — attach a photo/video to a post, email, or
                    Reel first, then use the pencil icon there. */}
                {m.url && (
                  <button
                    onClick={() => downloadRemoteFile(m.url!, m.url!.split("/").pop() || `${m.id}`)}
                    className="rounded-full border border-border px-2 py-1 text-[11px] font-semibold transition-colors hover:bg-secondary"
                  >
                    ⬇ Download
                  </button>
                )}
                <button
                  onClick={() => remove(m.id)}
                  disabled={busyId === m.id}
                  className="rounded-full border border-destructive/40 px-2 py-1 text-[11px] font-semibold text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Live, read-only view of an agent's actual Google Drive folder — mainly for
// agents on YMD's video services who still send long-form footage through
// Drive. Nothing here ever writes back to Drive; their existing Drive
// workflow (upload, the "used" subfolder move) is completely untouched.
export function DriveTab({ agentId, agentEmail, isAdmin, onFolderChanged }: { agentId: string; agentEmail: string | null; isAdmin: boolean; onFolderChanged: (folderId: string | null) => void }) {
  const [data, setData] = useState<{ folderId: string | null; files: DriveFile[] } | null>(null);
  const [savedFolderId, setSavedFolderId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [folderInput, setFolderInput] = useState("");
  const [saving, setSaving] = useState(false);
  // Added 2026-09-18 per Mike's report that a folder "still does not appear
  // for the agent" after he believed he'd already connected one — there was
  // no confirmation at all when Save actually succeeded, so there was no way
  // to tell "it didn't save" from "it saved, but for a different agent than
  // I meant to." This makes success (and exactly which agent it applied to)
  // unmissable, the same instinct as the Approve-All confirmation text.
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  // Added 2026-09-21 per Mike: "google drive folder Used needs to show" —
  // mirrors MediaTab's Available/Used toggle exactly, so both photo sources
  // work the same way. See listAgentDriveMedia in marketing.ts for what
  // "used" means here (a real "used" subfolder's contents, plus anything
  // this app itself has marked used — there's no real Drive write access to
  // physically move a file, see the comment there).
  const [status, setStatus] = useState<"available" | "used">("available");
  const [busyId, setBusyId] = useState<string | null>(null);

  function reload() {
    setData(null);
    setError(null);
    listAgentDriveMedia({ data: { agentId, status } })
      .then((d) => setData(d))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }

  useEffect(() => {
    reload();
    setSaveNote(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId, status]);

  useEffect(() => {
    let cancelled = false;
    setSavedFolderId(null);
    listAgentDriveMedia({ data: { agentId, folderOnly: true } })
      .then((folder) => { if (!cancelled) setSavedFolderId(folder.folderId); })
      .catch(() => { /* The full listing already displays any access error. */ });
    return () => { cancelled = true; };
  }, [agentId]);

  async function markUsed(fileId: string) {
    setBusyId(fileId);
    try {
      await markDriveFileUsed({ data: { agentId, driveFileId: fileId } });
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  async function restoreToActive(fileId: string) {
    setBusyId(fileId);
    try {
      await restoreDriveFileToActive({ data: { agentId, driveFileId: fileId } });
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  async function saveFolder() {
    setSaving(true);
    setError(null);
    setSaveNote(null);
    try {
      const folderId = normalizeDriveFolderInput(folderInput);
      await setAgentDriveFolder({ data: { agentId, driveFolderId: folderId } });
      setSavedFolderId(folderId);
      setSaveNote("Saved — this client's production folder is ready to open below.");
      onFolderChanged(folderId);
      setFolderInput("");
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  // "we need a way to remove [a connected folder]" (2026-09-18) — Save was
  // previously the only control here and it's disabled on an empty input,
  // so there was actually no way to clear a folder ID from this screen at
  // all before this. Clears agents.drive_folder_id back to null.
  async function removeFolder() {
    setRemoving(true);
    setError(null);
    setSaveNote(null);
    try {
      await setAgentDriveFolder({ data: { agentId, driveFolderId: "" } });
      setSavedFolderId(null);
      setSaveNote("Removed — this agent's Drive connection is cleared.");
      onFolderChanged(null);
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <h3 className="font-display text-lg font-semibold">Long-form Production — Video Editing</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Video editing goes here. Open your Google Drive production folder to upload longer videos
          for our team to edit. These files stay in Drive, separate from the app's social media upload library.
        </p>
        {savedFolderId && driveFolderUrl(savedFolderId) && (
          <a href={driveFolderUrl(savedFolderId)!} target="_blank" rel="noreferrer"
            className="mt-4 inline-flex rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground">
            Open Google Drive — Upload Production Videos ↗
          </a>
        )}
        {/* Cross-check for admin (2026-09-18) — per Mike's report that a
            Drive folder connection "still" isn't reaching the client-facing
            view even after being set here. The save/read code both target
            this exact agentId (confirmed correct), so if this still happens
            after a Save, the most likely explanation is two agent records
            sharing the same display name — admin saving onto one while the
            agent's real login resolves to the other. Showing the email of
            the record actually being edited, right here, lets that be ruled
            in or out at a glance instead of guessing. */}
        {isAdmin && agentEmail && (
          <p className="mt-1 text-xs text-muted-foreground">
            Editing the Drive connection for: <span className="font-semibold">{agentEmail}</span> — double check this is
            the account they actually log in with if the folder still isn't showing up on their side after saving.
          </p>
        )}
        {isAdmin && (
          <>
            <label htmlFor={`production-folder-${agentId}`} className="mt-4 block text-sm font-semibold">
              {savedFolderId ? "Change this client's Google Drive folder link" : "Set this client's Google Drive folder link"}
            </label>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input
                id={`production-folder-${agentId}`}
                value={folderInput}
                onChange={(e) => setFolderInput(e.target.value)}
                placeholder="Paste Google Drive folder link or ID"
                className="min-w-0 w-full sm:w-auto sm:flex-1 rounded-xl border border-border bg-glass px-3 py-2 text-sm outline-none"
              />
              <Button onClick={saveFolder} disabled={saving || !folderInput.trim()}>
                {saving ? "Saving…" : "Save production folder"}
              </Button>
              {savedFolderId && (
                <Button variant="danger" onClick={removeFolder} disabled={removing}>
                  {removing ? "Removing…" : "Remove connection"}
                </Button>
              )}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Use the client's existing production folder. Saving its link does not change Google Drive sharing permissions.</p>
            {saveNote && <p className="mt-2 text-xs text-muted-foreground">{saveNote}</p>}
          </>
        )}
      </Card>

      {data?.folderId && (
        <div className="flex flex-wrap gap-1 rounded-full border border-border bg-glass p-1 backdrop-blur-xl w-fit">
          {(["available", "used"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setStatus(s)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                status === s ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {s === "available" ? "Available" : "Used"}
            </button>
          ))}
        </div>
      )}

      {error && (
        <Card>
          <p className="text-sm rounded bg-destructive px-1.5 py-0.5 text-white">{error}</p>
        </Card>
      )}

      {!error && data === null && (
        <Card>
          <p className="text-sm text-muted-foreground">Loading…</p>
        </Card>
      )}

      {!error && data !== null && !data.folderId && (
        <Card>
          <p className="text-sm text-muted-foreground">
            No production folder connected for this client yet
            {isAdmin ? " — paste their Google Drive folder link above." : " — your team needs to add the Google Drive folder link before you can upload production videos."}
          </p>
        </Card>
      )}

      {!error && data !== null && data.folderId && data.files.length === 0 && (
        <Card>
          <p className="text-sm text-muted-foreground">
            {status === "available"
              ? "Their Drive folder is connected but empty right now."
              : 'Nothing marked used yet — either a real "used" subfolder in their Drive is empty, or nothing\'s been approved with a Drive photo attached yet.'}
          </p>
        </Card>
      )}

      {!error && data !== null && data.files.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {data.files.map((f) => (
            <div key={f.id} className="overflow-hidden rounded-2xl border border-border bg-glass">
              <a href={f.viewUrl} target="_blank" rel="noreferrer">
                <img src={f.thumbnailUrl} alt={f.name} className="aspect-square w-full object-cover" />
              </a>
              <div className="flex items-center justify-between gap-1 px-2 pt-2">
                <span className="truncate text-[11px] text-muted-foreground">{f.name}</span>
                {f.isVideo && (
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Video
                  </span>
                )}
              </div>
              {status === "used" && (
                <p className="px-2 pt-1 text-[11px] text-muted-foreground">
                  {f.usedAt ? `Used ${new Date(f.usedAt).toLocaleDateString()}` : "Used"}
                </p>
              )}
              <div className="flex flex-wrap gap-1 p-2">
                {status === "available" ? (
                  <button
                    onClick={() => markUsed(f.id)}
                    disabled={busyId === f.id}
                    className="flex-1 rounded-full border border-border px-2 py-1 text-[11px] font-semibold transition-colors hover:bg-secondary disabled:opacity-50"
                  >
                    Mark used
                  </button>
                ) : (
                  <button
                    onClick={() => restoreToActive(f.id)}
                    disabled={busyId === f.id}
                    className="flex-1 rounded-full border border-border px-2 py-1 text-[11px] font-semibold transition-colors hover:bg-secondary disabled:opacity-50"
                    title="If this file is inside a real 'used' folder in Drive itself, this only clears our own tracking — it can't move the actual file back in Drive."
                  >
                    Move to active
                  </button>
                )}
                <button
                  onClick={() => downloadRemoteFile(f.downloadUrl, f.name)}
                  className="rounded-full border border-border px-2 py-1 text-[11px] font-semibold transition-colors hover:bg-secondary"
                >
                  ⬇ Download
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Content Calendar — the Google Drive-driven batch generation flow, brought
// back natively so existing clients keep working exactly like they did in
// the old standalone tool: one Drive folder per month, full of post/email/
// video briefs, read and rewritten in the agent's voice with one click. This
// coexists with the native single-item "Create content" form above — Drive
// stays the source for clients already set up that way while a fully native
// baseline-content editor is still on the roadmap.
//
// Month-folder setup (add/remove) is a genuinely separate, admin-only step —
// see ManageMonthsScreen, reached from the agent picker, never from inside
// this tab. This tab itself is the same screen for admin-acting-as-agent and
// the agent's own login: pick an already-set-up month, generate, review. The
// "Send to Agent" button inside MonthWorkspace is the only thing here still
// gated on isAdmin.
// ============================================================================

function ManageCalendarScreen({ onBack }: { onBack: () => void }) {
  const [months, setMonths] = useState<CalendarMonth[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [newMonth, setNewMonth] = useState("");
  const [addBusy, setAddBusy] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [busyMonthId, setBusyMonthId] = useState<string | null>(null);
  const [activeMonth, setActiveMonth] = useState<CalendarMonth | null>(null);
  // Added 2026-09-18 per Mike: "We also need an Archive so we can archive
  // that content and we dont have a long list of stuff to do." Off by
  // default (the plain, non-archived listCalendarMonths — same one every
  // agent's month picker uses); flipping it switches to the admin-only
  // listAllCalendarMonthsForAdmin so a past month can still be found again
  // to unarchive it.
  const [showArchived, setShowArchived] = useState(false);
  // One-time audit (2026-11-25) — see auditCalendarParsingFailures's own
  // comment in marketing.ts for why this exists: finds every calendar item,
  // across every month, that would have silently failed to generate under
  // the OLD strict parsing rules (fixed this same round), so Mike can tell
  // who else besides Jen Almeida was affected before the fix went in.
  const [auditResults, setAuditResults] = useState<CalendarParsingAuditRow[] | null>(null);
  const [auditRunning, setAuditRunning] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  async function runParsingAudit() {
    setAuditRunning(true);
    setAuditError(null);
    try {
      const rows = await auditCalendarParsingFailures();
      setAuditResults(rows);
    } catch (e) {
      setAuditError(e instanceof Error ? e.message : String(e));
    } finally {
      setAuditRunning(false);
    }
  }

  function reload() {
    setMonths(null);
    setError(null);
    (showArchived ? listAllCalendarMonthsForAdmin() : listCalendarMonths())
      .then((m) => setMonths(m))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showArchived]);

  async function toggleArchived(m: CalendarMonth) {
    setBusyMonthId(m.id);
    setError(null);
    try {
      await setCalendarMonthArchived({ data: { monthId: m.id, archived: !m.archived } });
      if (!showArchived) {
        // Archiving one while looking at the non-archived list makes it
        // disappear immediately; unarchiving can't happen from this list
        // since an archived month was never shown here in the first place.
        setMonths((prev) => (prev ?? []).filter((x) => x.id !== m.id));
      } else {
        setMonths((prev) => (prev ?? []).map((x) => (x.id === m.id ? { ...x, archived: !x.archived } : x)));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyMonthId(null);
    }
  }

  async function addMonth() {
    if (!newMonth.trim()) {
      setAddError("Give this month a label.");
      return;
    }
    setAddBusy(true);
    setAddError(null);
    try {
      const res = await addCalendarMonth({ data: { month: newMonth.trim() } });
      setMonths((prev) => [res.month, ...(prev ?? [])]);
      setNewMonth("");
      setAddOpen(false);
    } catch (e) {
      setAddError(e instanceof Error ? e.message : String(e));
    } finally {
      setAddBusy(false);
    }
  }

  async function removeMonth(monthId: string) {
    setBusyMonthId(monthId);
    try {
      await removeCalendarMonth({ data: { monthId } });
      setMonths((prev) => (prev ?? []).filter((m) => m.id !== monthId));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyMonthId(null);
    }
  }

  if (activeMonth) {
    return <CalendarMonthItemsScreen month={activeMonth} onBack={() => setActiveMonth(null)} />;
  }

  return (
    <div className="mt-5 space-y-4">
      <button onClick={onBack} className="text-xs font-semibold text-muted-foreground hover:text-foreground">
        ← Back
      </button>

      <Card>
        <h2 className="font-display text-lg font-semibold">Content Calendar</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          One shared calendar for every agent. Add a month, then add the posts, emails, and video briefs that belong to
          it — every agent generates their own personalized version of the same briefs from their own login.
        </p>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-display text-sm font-semibold">
            {showArchived ? "All months (including archived)" : "Months"}
          </h4>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
              Show archived
            </label>
            {!addOpen && <Button onClick={() => setAddOpen(true)}>+ Add month</Button>}
          </div>
        </div>

        {addOpen && (
          <div className="mt-3 space-y-2 rounded-2xl border border-border bg-background/40 p-4">
            <input
              value={newMonth}
              onChange={(e) => setNewMonth(e.target.value)}
              placeholder='Month label, e.g. "June 2026"'
              className="w-full rounded-xl border border-border bg-glass px-3 py-2 text-sm outline-none"
            />
            {addError && <p className="text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{addError}</p>}
            <div className="flex gap-2">
              <Button onClick={addMonth} disabled={addBusy}>
                {addBusy ? "Adding…" : "Add month"}
              </Button>
              <Button variant="secondary" onClick={() => setAddOpen(false)} disabled={addBusy}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        {error && <p className="mt-3 text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{error}</p>}
        {months === null && !error && <p className="mt-3 text-sm text-muted-foreground">Loading…</p>}
        {months !== null && months.length === 0 && (
          <p className="mt-3 text-sm text-muted-foreground">No months yet — add one above to get started.</p>
        )}
        {months !== null && months.length > 0 && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {months.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-glass px-4 py-3"
              >
                <button onClick={() => setActiveMonth(m)} className="text-left text-sm font-semibold">
                  {m.month}
                  {m.archived && (
                    <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Archived
                    </span>
                  )}
                </button>
                <div className="flex shrink-0 items-center gap-3">
                  <button
                    onClick={() => toggleArchived(m)}
                    disabled={busyMonthId === m.id}
                    className="text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:underline disabled:opacity-50"
                  >
                    {m.archived ? "Unarchive" : "Archive"}
                  </button>
                  <button
                    onClick={() => removeMonth(m.id)}
                    disabled={busyMonthId === m.id}
                    className="text-[11px] font-semibold text-destructive hover:underline disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="font-display text-sm font-semibold">Check for silently-dropped calendar items</h4>
            <p className="mt-1 text-xs text-muted-foreground">
              One-time check for a bug fixed today: items that didn't match the expected format used to disappear with
              no error when agents generated content. This scans everything currently in the calendar and lists anything
              that would have been silently skipped before today's fix.
            </p>
          </div>
          <Button onClick={runParsingAudit} disabled={auditRunning}>
            {auditRunning ? "Checking…" : "Run check"}
          </Button>
        </div>

        {auditError && <p className="mt-3 text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{auditError}</p>}

        {auditResults !== null && auditResults.length === 0 && (
          <p className="mt-3 text-sm text-muted-foreground">
            Nothing found — every calendar item currently in the system would have generated fine even before today's
            fix.
          </p>
        )}

        {auditResults !== null && auditResults.length > 0 && (
          <>
            <p className="mt-3 text-sm font-semibold rounded bg-destructive px-1.5 py-0.5 text-white">
              {auditResults.length} item{auditResults.length === 1 ? "" : "s"} would have been silently skipped — review
              these and regenerate content for any affected month/agent.
            </p>
            <div className="mt-3 space-y-2">
              {auditResults.map((r) => (
                <div key={r.itemId} className="rounded-2xl border border-border bg-glass px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{r.month}</span>
                    {r.monthArchived && (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Archived
                      </span>
                    )}
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {DOC_TYPE_LABEL[r.docType]}
                    </span>
                    <span className="font-semibold">{r.title}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{r.preview}…</p>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

const DOC_TYPE_LABEL: Record<CalendarItem["docType"], string> = {
  post: "Social post",
  email: "Email",
  video: "Video",
};

const DOC_TYPE_PLACEHOLDER: Record<CalendarItem["docType"], string> = {
  post: "Post Goal:\n...\n\nPost Image/Video Suggestions:\n...\n\nCanva Template Direction:\nTemplate Link: https://...\n\nPost Copy:\n...",
  email: "Email Goal:\n...\n\nSubject Line Options:\n1. ...\n2. ...\n\nEmail Instructions:\n...",
  video: "Video Goal:\n...\n\nHook:\n...\n\nVideo Script:\n...",
};

function CalendarMonthItemsScreen({ month, onBack }: { month: CalendarMonth; onBack: () => void }) {
  const [items, setItems] = useState<CalendarItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  // Added 2026-11-04 per Mike: "in content calendar creation we can edit
  // existing posts" — the Add form below is reused for editing too; when
  // this is set, Add becomes Save and submitting calls updateCalendarItem
  // on this id instead of inserting a new item.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [docType, setDocType] = useState<CalendarItem["docType"]>("post");
  const [title, setTitle] = useState("");
  const [rawText, setRawText] = useState("");
  // Optional per-item target date, same request: "the ability to suggest a
  // date on it so that when we are scheduling... we can specific the date
  // it should go live." Flows into the generated post's scheduled_for at
  // generation time, and that in turn drives the review screen's ordering
  // — see updateCalendarItem/generateMonthlyBatch/listMarketingPosts.
  const [targetDate, setTargetDate] = useState("");
  const [addBusy, setAddBusy] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  // Fix for "Edit button is broken" (2026-11-14 screenshot) — the Add/Edit
  // form lives once at the top of this card, above the item list. Clicking
  // Edit on an item further down DID open it and fill it in, but the form
  // appeared off-screen above whatever the user was scrolled to, so nothing
  // looked like it happened. Scroll the form into view whenever it opens.
  const formRef = useRef<HTMLDivElement>(null);
  function scrollToForm() {
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function reload() {
    setItems(null);
    setError(null);
    listCalendarItems({ data: { monthId: month.id } })
      .then((r) => setItems(r))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month.id]);

  function closeForm() {
    setAddOpen(false);
    setEditingId(null);
    setDocType("post");
    setTitle("");
    setRawText("");
    setTargetDate("");
    setAddError(null);
  }

  function startEdit(it: CalendarItem) {
    setEditingId(it.id);
    setDocType(it.docType);
    setTitle(it.title);
    setRawText(it.rawText);
    setTargetDate(it.targetDate ?? "");
    setAddError(null);
    setAddOpen(true);
    scrollToForm();
  }

  async function saveItem() {
    if (!title.trim() || !rawText.trim()) {
      setAddError("Give this piece a title and the brief/copy to generate from.");
      return;
    }
    setAddBusy(true);
    setAddError(null);
    try {
      if (editingId) {
        await updateCalendarItem({
          data: {
            itemId: editingId,
            docType,
            title: title.trim(),
            rawText: rawText.trim(),
            targetDate: targetDate || null,
          },
        });
      } else {
        await addCalendarItem({
          data: {
            monthId: month.id,
            docType,
            title: title.trim(),
            rawText: rawText.trim(),
            targetDate: targetDate || null,
          },
        });
      }
      closeForm();
      reload();
    } catch (e) {
      setAddError(e instanceof Error ? e.message : String(e));
    } finally {
      setAddBusy(false);
    }
  }

  async function removeItem(itemId: string) {
    setBusyItemId(itemId);
    try {
      await removeCalendarItem({ data: { itemId } });
      setItems((prev) => (prev ?? []).filter((it) => it.id !== itemId));
      if (editingId === itemId) closeForm();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyItemId(null);
    }
  }

  return (
    <div className="mt-5 space-y-4">
      <button onClick={onBack} className="text-xs font-semibold text-muted-foreground hover:text-foreground">
        ← All months
      </button>

      <Card>
        <h2 className="font-display text-lg font-semibold">{month.month}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Add each post, email, and video brief for this month below — the same shape a Drive Doc used to have (goal,
          image suggestions/Canva link, and copy for a post; goal, subject lines, and instructions for an email; goal,
          hook, and script for a video). Every agent's Voice DNA turns these into their own personalized version when
          they generate.
        </p>
      </Card>

      <Card>
        <div className="flex items-center justify-between">
          <h4 className="font-display text-sm font-semibold">This month's content</h4>
          {!addOpen && (
            <Button
              onClick={() => {
                setAddOpen(true);
                scrollToForm();
              }}
            >
              + Add piece
            </Button>
          )}
        </div>

        {addOpen && (
          <div ref={formRef} className="mt-3 space-y-2 rounded-2xl border border-border bg-background/40 p-4">
            {editingId && (
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Editing</p>
            )}
            <div className="flex flex-wrap gap-1 rounded-full border border-border bg-glass p-1 w-fit">
              {(["post", "email", "video"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setDocType(t)}
                  className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                    docType === t ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {DOC_TYPE_LABEL[t]}
                </button>
              ))}
            </div>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title"
              className="w-full rounded-xl border border-border bg-glass px-3 py-2 text-sm outline-none"
            />
            {/* Optional target date, added 2026-11-04 — see the state
                declaration above for the full request. Left blank, this
                piece's generated content shows up wherever the review
                screen's normal order already puts it. */}
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              Suggested date to go live (optional)
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="rounded-xl border border-border bg-glass px-3 py-1.5 text-sm outline-none"
              />
              {targetDate && (
                <button onClick={() => setTargetDate("")} className="text-[11px] font-semibold hover:underline">
                  Clear
                </button>
              )}
            </label>
            <div className="flex justify-end">
              <MicButton value={rawText} onChange={setRawText} />
            </div>
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              rows={10}
              placeholder={DOC_TYPE_PLACEHOLDER[docType]}
              className="w-full rounded-xl border border-border bg-glass px-3 py-2 text-sm outline-none"
            />
            {addError && <p className="text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{addError}</p>}
            <div className="flex gap-2">
              <Button onClick={saveItem} disabled={addBusy}>
                {addBusy ? "Saving…" : editingId ? "Save" : "Add"}
              </Button>
              <Button variant="secondary" onClick={closeForm} disabled={addBusy}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        {error && <p className="mt-3 text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{error}</p>}
        {items === null && !error && <p className="mt-3 text-sm text-muted-foreground">Loading…</p>}
        {items !== null && items.length === 0 && (
          <p className="mt-3 text-sm text-muted-foreground">Nothing added yet — add a post, email, or video above.</p>
        )}
        {items !== null && items.length > 0 && (
          <div className="mt-3 space-y-2">
            {items.map((it) => (
              <div
                key={it.id}
                className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 ${
                  editingId === it.id ? "border-primary bg-primary/10" : "border-border bg-glass"
                }`}
              >
                <div>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {DOC_TYPE_LABEL[it.docType]}
                  </span>
                  {it.targetDate && (
                    <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {it.targetDate}
                    </span>
                  )}
                  <p className="mt-1 text-sm font-semibold">{it.title}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <button
                    onClick={() => startEdit(it)}
                    disabled={busyItemId === it.id}
                    className="text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:underline disabled:opacity-50"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => removeItem(it.id)}
                    disabled={busyItemId === it.id}
                    className="text-[11px] font-semibold text-destructive hover:underline disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function ContentCalendarTab({
  agentId,
  isAdmin,
  activeMonth,
  setActiveMonth,
}: {
  agentId: string;
  isAdmin: boolean;
  // Lifted up to Workspace (2026-09-29) so it survives this component being
  // unmounted/remounted on every tab switch — see the comment on Workspace.
  activeMonth: CalendarMonth | null;
  setActiveMonth: (m: CalendarMonth | null) => void;
}) {
  const [months, setMonths] = useState<CalendarMonth[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Added 2026-11-25 alongside generateFromList's narration fix below — holds
  // the "here's what happened to each half" note from the card's quick
  // Generate action so it's still visible once we land in MonthWorkspace,
  // instead of getting thrown away the instant setActiveMonth fires.
  const [pendingWorkspaceNote, setPendingWorkspaceNote] = useState<string | null>(null);
  // Only auto-opens the single active month ONCE per real mount of this
  // component (see the effect below) — doesn't fight the "← All months"
  // back button if the user explicitly clicked it and then switched tabs
  // away and back before this component's next full remount.
  const autoOpenedRef = useRef(false);
  // Added 2026-09-20 per Mike's follow-up screenshot: "On this screen for
  // both admin and agent view there should be an archive button that can be
  // clicked and that month can be archived." The archive/restore machinery
  // itself (archiveMonthContent, requireAgentAccess-gated so it works for
  // both admin-acting-as-agent and the agent's own login) already existed on
  // MonthWorkspace's review screen — this just surfaces the same action one
  // level up, right on the month card, so archiving doesn't require opening
  // the month first. Archiving here only clears this agent's *generated
  // content* for that month (same as the button inside the workspace); the
  // month itself stays in this list, ready for a fresh "Generate Now."
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const [noteByMonth, setNoteByMonth] = useState<Record<string, string>>({});
  // Simplified 2026-09-20, third same-day pass, after Mike found the second
  // pass (live counts + an inline Generate button on every card) over-built:
  // "let's not think too hard about this. We're trying to accomplish a very
  // simple task." What he actually wants: "you have months. There's a
  // button that says archive. If you press the archive button, it'll go
  // into the archive folder. There should be an archive folder somewhere on
  // this screen that shows the past months that were ran. But... if it's
  // archived, you should just be able to click on create my monthly content
  // and click the button and it'll generate the content." So the card is
  // back down to just a month name + Archive; counts are still fetched in
  // the background (silently) only to decide which section a month sits in,
  // never shown as text. A month is "archived" once this agent has archived
  // batches for it and no active content left — it then moves out of
  // Months and into the Archived section below. Clicking a card in either
  // section opens MonthWorkspace, where "Generate Now" already works and
  // was never gated on there being no existing content — that's the one
  // place Generate lives, and it can be run as many times as needed.
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const [archivedCounts, setArchivedCounts] = useState<Record<string, number>>({});
  // "Generate Now" / "Scan My Media Library" right on the month card — added
  // 2026-11-15 per Mike's screenshot feedback: "You shouldn't generate it
  // first or click on the month of yet. It should be on this screen, the
  // first click... You click the month and you also click the generate now
  // right there. And then it goes to the next screen, or you scan the
  // photos from right here." Only shown on a month with no content yet
  // (see renderMonthCard) — once a month has content, clicking the card
  // just opens straight into MonthWorkspace, which already shows it; these
  // two just run the same calls MonthWorkspace's own buttons do, then
  // navigate there so the result is right there waiting.
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<Record<string, string>>({});

  function loadCountsFor(list: CalendarMonth[]) {
    for (const m of list) {
      listMarketingPosts({ data: { agentId, month: m.month } })
        .then((posts) => {
          const n = posts.filter((p) => BATCH_SOURCES.has(p.metadata?.source ?? "")).length;
          setCounts((prev) => ({ ...prev, [m.id]: n }));
        })
        .catch(() => setCounts((prev) => ({ ...prev, [m.id]: null })));
      listArchivedBatchesForMonth({ data: { agentId, month: m.month } })
        .then((batches) =>
          setArchivedCounts((prev) => ({
            ...prev,
            [m.id]: batches.reduce((sum, b) => sum + b.count, 0),
          })),
        )
        .catch(() => {});
    }
  }

  useEffect(() => {
    setMonths(null);
    setError(null);
    setCounts({});
    setArchivedCounts({});
    autoOpenedRef.current = false;
    listCalendarMonths()
      .then((m) => {
        setMonths(m);
        loadCountsFor(m);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId]);

  // Auto-land on whichever month already has content instead of making
  // every visit start at the picker — widened 2026-11-15 per Mike: "When
  // either or is done, that's the screen that they land on when they log
  // back into this section, unless they deleted that month's content or
  // those calendars." Previously this only fired when there was exactly
  // one month total (regardless of content), which is why he still had to
  // click into December himself. Runs off `counts` (not the months list
  // load above) because counts arrive one listMarketingPosts call per
  // month, after the months themselves — this effect just waits for all of
  // them to report in before deciding.
  useEffect(() => {
    if (!months || activeMonth || autoOpenedRef.current) return;
    if (months.length > 1 && Object.keys(counts).length < months.length) return;
    const withContent = months.filter((m) => (counts[m.id] ?? 0) > 0);
    if (withContent.length === 1) {
      autoOpenedRef.current = true;
      setActiveMonth(withContent[0]!);
    } else if (withContent.length === 0 && months.length === 1) {
      // Nothing generated anywhere yet and there's only one month to pick
      // between — same "nothing to choose" case the old logic covered.
      autoOpenedRef.current = true;
      setActiveMonth(months[0]!);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [months, counts]);

  function setNote(monthId: string, text: string) {
    setNoteByMonth((prev) => ({ ...prev, [monthId]: text }));
  }

  function setActionErr(monthId: string, text: string) {
    setActionError((prev) => ({ ...prev, [monthId]: text }));
  }

  // REBUILT 2026-11-24 to match MonthWorkspace's own generateContent()
  // consolidation (see that function's header comment for the full "one
  // button" reasoning) — this card-level quick action now runs the photo
  // scan AND generates this month's manually-added calendar items (emails/
  // video scripts) together, same as the in-workspace button, instead of
  // offering them as two separate card buttons. Only offered on a month
  // with no content yet (renderMonthCard), so this never needs
  // generateContent()'s replace-and-warn dance — there's nothing here to
  // replace. Promise.allSettled so one half failing (say, no calendar items
  // this month) never hides whether the other half actually worked.
  async function generateFromList(m: CalendarMonth) {
    setGeneratingId(m.id);
    setActionErr(m.id, "");
    try {
      const { current, targets } = await monthlyRunPlan(agentId, m.month);
      // UNIFIED 2026-12-06 alongside MonthWorkspace's own scanAndGenerate —
      // this quick action only ever runs on a month with no content yet
      // (see this function's own doc comment above and renderMonthCard
      // below), so there's no prior-scanned-video list to pass; Reels and
      // Carousels start this month from zero either way.
      // STAGED 2026-12-07 per Mike's "4 Reels a month, video first, photo
      // fallback" request — Reels and Carousels run first and claim
      // whichever videos/photos they pick, then the photo-reel fallback
      // (sized to whatever shortfall Reels still has against its 4/month
      // cap) runs next and claims its own photos, and ONLY THEN does the
      // regular photo-post scan run. Running all of these at once would
      // let the Reel fallback and the regular photo scan race for the same
      // unused photos and risk picking one into two different posts.
      const [reelsSettled, carouselsSettled] = await Promise.allSettled([
        autoBuildMonthlyVideoReels(agentId, m.month, current.videoReelIds, current.reels, targets.reels),
        autoBuildMonthlyCarousels(agentId, m.month, targets.carousels),
      ]);
      const reelsTotalAfter = reelsSettled.status === "fulfilled" ? reelsSettled.value.totalAfter : current.reels;
      const photoReelFallbackNeeded = targets.reels - reelsTotalAfter;
      const postsToScan = photoPostsToScan(current, targets);
      const fallbackNote = await autoBuildMonthlyPhotoReelFallback(agentId, m.month, photoReelFallbackNeeded, current.photoReelIds, reelsTotalAfter);
      const [scanSettled, calendarSettled] = await Promise.allSettled([
        // targetCount: 8 — see runLibraryScan's matching comment; this
        // quick action (per its own doc comment above) only ever runs on a
        // month with no content yet, so it's always that first-scan case.
        postsToScan > 0
          ? scanMediaLibraryForMonth({ data: { agentId, month: m.month, targetCount: postsToScan, excludeFileIds: current.photoIds } })
          : Promise.resolve(null),
        generateMonthlyBatch({
          data: { agentId, monthId: m.id, month: m.month, useHashtags: false, useEmojis: false },
        }),
      ]);
      // Land on MonthWorkspace either way — it shows exactly what came of
      // each half (the scan note mentions HEIC/dedup skips same as the
      // standalone Scan button there, and generated calendar items just
      // show up in the grid). Only surface an error here if BOTH the photo
      // scan and the calendar-item generation failed; Reels/Carousels never
      // block landing on the workspace, same as the other two don't either.
      if (scanSettled.status === "rejected" && calendarSettled.status === "rejected") {
        const reason = scanSettled.reason instanceof Error ? scanSettled.reason.message : String(scanSettled.reason);
        setActionErr(m.id, reason);
        return;
      }
      // REBUILT 2026-11-25 — this used to land on MonthWorkspace with zero
      // narration of what the calendar half actually did: if the photo scan
      // half succeeded but calendar generation silently produced 0 items (or
      // failed outright), there was nothing here to say so — the exact shape
      // of Mike's report for agent Jen Almeida, "only the 12 picture posts
      // showed, no emails/video scripts/social posts that were in the
      // calendar," with no error anywhere. Now builds the same two-part
      // narration generateContent() already shows inside MonthWorkspace, and
      // carries it through via pendingWorkspaceNote so it's the first thing
      // visible on arrival instead of being thrown away.
      const parts: string[] = [];
      if (calendarSettled.status === "fulfilled") {
        parts.push(
          calendarSettled.value.created > 0
            ? `Generated ${calendarSettled.value.created} piece${calendarSettled.value.created === 1 ? "" : "s"} from this month's manually-added calendar items and auto emails (The Local Letter, Holiday Greeting, Market Update, News Reaction).`
            : "Nothing new to generate from this month's manually-added calendar items or auto emails (The Local Letter, Holiday Greeting, Market Update, News Reaction) — add calendar items on the calendar tab if this month should have any, or see below if something actually failed.",
        );
        // FIXED 2026-12-11 — see the failures[] comment in
        // generateMonthlyBatch (marketing.ts): a per-item failure (a bad
        // Claude response, an empty email body) used to just vanish into
        // "created: 0" with no way to tell "nothing to generate" apart from
        // "something broke." Now shown directly, every time there's at
        // least one, regardless of whether other items in the same run
        // succeeded.
        if (calendarSettled.value.failures.length > 0) {
          parts.push(
            `${calendarSettled.value.failures.length} item${calendarSettled.value.failures.length === 1 ? "" : "s"} failed to generate: ${calendarSettled.value.failures.join(" | ")}`,
          );
        }
      } else {
        parts.push(
          `Generating this month's calendar items failed: ${calendarSettled.reason instanceof Error ? calendarSettled.reason.message : String(calendarSettled.reason)}`,
        );
      }
      if (scanSettled.status === "fulfilled") {
        parts.push(scanSettled.value ? buildPhotoScanNote(scanSettled.value) : NO_POSTS_TO_SCAN_NOTE);
      } else {
        parts.push(
          `Photo scan for social posts failed: ${scanSettled.reason instanceof Error ? scanSettled.reason.message : String(scanSettled.reason)}`,
        );
      }
      parts.push(
        reelsSettled.status === "fulfilled"
          ? reelsSettled.value.note + fallbackNote
          : `Reels failed: ${reelsSettled.reason instanceof Error ? reelsSettled.reason.message : String(reelsSettled.reason)}`,
      );
      parts.push(
        carouselsSettled.status === "fulfilled"
          ? carouselsSettled.value
          : `Carousels failed: ${carouselsSettled.reason instanceof Error ? carouselsSettled.reason.message : String(carouselsSettled.reason)}`,
      );
      setPendingWorkspaceNote(parts.join(" "));
      setActiveMonth(m);
    } finally {
      setGeneratingId(null);
    }
  }

  async function archiveFromList(m: CalendarMonth) {
    setArchivingId(m.id);
    setNote(m.id, "");
    try {
      const res = await archiveMonthContent({ data: { agentId, month: m.month } });
      setNote(
        m.id,
        res.archived > 0
          ? `Archived ${res.archived} piece${res.archived === 1 ? "" : "s"} — moved to Archived below.`
          : `Nothing to archive for ${m.month} yet.`,
      );
      loadCountsFor([m]);
    } catch (e) {
      setNote(m.id, e instanceof Error ? e.message : String(e));
    } finally {
      setArchivingId(null);
    }
  }

  if (activeMonth) {
    return (
      <MonthWorkspace
        agentId={agentId}
        isAdmin={isAdmin}
        month={activeMonth}
        onBack={() => setActiveMonth(null)}
        initialNote={pendingWorkspaceNote}
        onInitialNoteShown={() => setPendingWorkspaceNote(null)}
      />
    );
  }

  const activeMonths: CalendarMonth[] = [];
  const archivedMonths: CalendarMonth[] = [];
  if (months) {
    for (const m of months) {
      const isArchived = (archivedCounts[m.id] ?? 0) > 0 && (counts[m.id] ?? 0) === 0;
      (isArchived ? archivedMonths : activeMonths).push(m);
    }
  }

  function renderMonthCard(m: CalendarMonth, archived: boolean) {
    const busy = archivingId === m.id;
    const hasContent = (counts[m.id] ?? 0) > 0;
    const genBusy = generatingId === m.id;
    // FIXED 2026-11-06 per Mike: "This button doesn't always click. Sometime
    // I need to click it 3-5 times before it works." Root cause: only the
    // "October 2026" text itself was wrapped in a <button> (sized to its own
    // content, no padding) — the rest of this card looked clickable (the
    // hover highlight covers the whole thing) but wasn't, so a click
    // anywhere else on the card silently did nothing. Made the entire card
    // the click target instead of just that text; the Archive button still
    // works on its own and stops the click from also opening the month.
    return (
      <div
        key={m.id}
        role="button"
        tabIndex={0}
        onClick={() => setActiveMonth(m)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setActiveMonth(m);
          }
        }}
        className="flex cursor-pointer flex-col gap-2 rounded-2xl border border-border bg-glass px-4 py-3 text-left transition-colors hover:bg-secondary"
      >
        <span className="min-w-0 text-sm font-semibold">{m.month}</span>
        {archived ? (
          <p className="text-[11px] text-muted-foreground">Archived — click the month to create fresh content.</p>
        ) : hasContent ? (
          <button
            onClick={(e) => {
              e.stopPropagation();
              archiveFromList(m);
            }}
            disabled={busy}
            className="self-start shrink-0 rounded-full border border-border px-2.5 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-background disabled:opacity-50"
            title={`Archive this agent's generated content for ${m.month}`}
          >
            {busy ? "Archiving…" : "Archive"}
          </button>
        ) : (
          // The decision lives right here now, not inside the month —
          // added 2026-11-15 per Mike: "You click the month and you also
          // click the generate now right there. And then it goes to the
          // next screen, or you scan the photos from right here." Once the
          // call lands, setActiveMonth takes them straight into
          // MonthWorkspace already showing what was just created. Label
          // changed from "Generate content" to match the one button inside
          // MonthWorkspace 2026-12-02, per Mike's "remove the generate
          // content... everything is based on the scan of the photos" —
          // this card-level button already ran generateFromList's own
          // scan-plus-calendar-items logic underneath (unchanged here), it
          // just said the wrong thing on the button.
          <div className="flex flex-col items-stretch gap-1.5" onClick={(e) => e.stopPropagation()}>
            <Button onClick={() => generateFromList(m)} disabled={genBusy}>
              {genBusy ? "Scanning…" : "Scan My Media Library for This Month's Content"}
            </Button>
          </div>
        )}
        {actionError[m.id] && (
          <p className="text-[11px] rounded bg-destructive px-1.5 py-0.5 text-white">{actionError[m.id]}</p>
        )}
        {noteByMonth[m.id] && <p className="text-[11px] text-muted-foreground">{noteByMonth[m.id]}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <h3 className="font-display text-sm font-semibold">Create My Monthly Content</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Pick a month below to generate this month's posts, emails, and video scripts in your own voice, then review
          and approve them. Archive a month to clear it out — it moves to Archived below, and clicking back into it lets
          you generate a fresh batch.
        </p>
      </Card>

      <Card>
        <h4 className="font-display text-sm font-semibold">Months</h4>

        {error && <p className="mt-3 text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{error}</p>}
        {months === null && !error && <p className="mt-3 text-sm text-muted-foreground">Loading…</p>}
        {months !== null && months.length === 0 && (
          <p className="mt-3 text-sm text-muted-foreground">No months set up yet — ask your team to add one.</p>
        )}
        {months !== null && activeMonths.length > 0 && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {activeMonths.map((m) => renderMonthCard(m, false))}
          </div>
        )}
        {months !== null && months.length > 0 && activeMonths.length === 0 && (
          <p className="mt-3 text-sm text-muted-foreground">
            Every month is archived — see Archived below, or click one there to start fresh.
          </p>
        )}
      </Card>

      {archivedMonths.length > 0 && (
        <Card>
          <h4 className="font-display text-sm font-semibold">Archived</h4>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Past months that were archived. Click one to generate fresh content — it moves back up to Months once it has
            content again.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {archivedMonths.map((m) => renderMonthCard(m, true))}
          </div>
        </Card>
      )}
    </div>
  );
}

// Builds the Word-doc version of "Approve All & Download" — added
// 2026-09-18 per Mike's request ("in download is a text file only. Need to
// keep it the same way it was with word document too. Make sure all links
// are in there.") The section headings, numbering, and the
// "PHOTO: Download / View in Drive" line per post are matched to the format
// of the publishing-instructions doc his team used before this app existed,
// so this replaces that doc's format rather than inventing a new one.
const DOCX_SECTION_TITLE: Record<ContentCategory, string> = {
  post: "SOCIAL POSTS",
  canva: "REELS", // relabeled from "CANVA TEMPLATES" 2026-09-30, see CATEGORY_META above
  email: "EMAILS",
  video: "VIDEO SCRIPTS",
  carousel: "CAROUSELS", // added 2026-12-06 for the new Carousel Creator content type
};

// FIXED (2026-10-22) per Mike: "the links need to be the image or video
// that is being shared on the approved post... a lot of the cases the
// images are missing." Root cause: every write path that attaches a Drive
// photo to a post (the "Change photo" picker, content-calendar auto-
// suggest, and the Photo Scan tool) only ever saved drive_thumbnail_url —
// Drive's small ~400px preview-serving endpoint, meant for an inline <img>
// on screen, not a real file download. This "Download" link was pointing
// VAs at that same small preview endpoint instead of an actual downloadable
// photo. drive_download_url (the real drive.google.com/uc?export=download
// link) is now written alongside it at every one of those sites — this
// prefers it, falling back to the old field only for a post whose photo was
// attached before this fix shipped and hasn't been re-picked since.
function photoLinksForPost(p: Post): { downloadUrl: string | null; driveUrl: string | null } {
  const downloadUrl =
    p.metadata?.media_url || p.metadata?.drive_download_url || p.metadata?.drive_thumbnail_url || null;
  const driveUrl = p.metadata?.drive_file_id
    ? `https://drive.google.com/file/d/${p.metadata.drive_file_id}/view`
    : null;
  return { downloadUrl, driveUrl };
}

async function buildContentDocxBlob(batchPosts: Post[], monthLabel: string): Promise<Blob> {
  const docxLib = await import("docx");
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, ExternalHyperlink } = docxLib;

  const children: Paragraph[] = [
    new Paragraph({ text: monthLabel, heading: HeadingLevel.TITLE }),
    new Paragraph({ text: "Publishing Instructions · Your Marketing Dude", spacing: { after: 300 } }),
  ];

  for (const cat of CATEGORY_ORDER) {
    const group = batchPosts.filter((p) => categorizePost(p) === cat);
    if (!group.length) continue;
    children.push(
      new Paragraph({
        text: DOCX_SECTION_TITLE[cat],
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 300, after: 150 },
      }),
    );

    group.forEach((p, i) => {
      const title = p.title || `${DOCX_SECTION_TITLE[cat]} ${i + 1}`;
      children.push(
        new Paragraph({
          spacing: { before: 200 },
          children: [new TextRun({ text: `${i + 1}. ${title}`, bold: true })],
        }),
      );
      // FIXED (2026-10-22) per Mike, re: 5 "Photo Post" items with no
      // caption at all: "The photos and the context of those are missing,
      // so we have no posting instructions." A blank p.content used to
      // render as a single invisible blank-space paragraph here — nothing
      // on the page to tell a VA anything was wrong, so a post with no
      // caption written silently went out looking like every other post.
      // Flagging it loudly instead doesn't fix WHY a caption never got
      // written, but it means this can never again slip through unnoticed
      // the way it did this month.
      if (p.content.trim()) {
        // Real bold TextRuns + a real divider border instead of literal
        // "**"/"---" characters in the exported .docx — same root cause
        // and same fix as the on-screen Copy button above (see
        // parseMarkdownLine/isDividerLine), just targeting docx's own
        // Paragraph/TextRun API instead of HTML.
        for (const line of p.content.split("\n")) {
          if (isDividerLine(line)) {
            children.push(
              new Paragraph({ text: "", border: { bottom: { style: "single", size: 6, color: "CCCCCC" } } }),
            );
            continue;
          }
          if (!line.trim()) {
            children.push(new Paragraph({ text: " " }));
            continue;
          }
          children.push(
            new Paragraph({
              children: parseMarkdownLine(line).map((run) => new TextRun({ text: run.text, bold: run.bold })),
            }),
          );
        }
      } else {
        children.push(
          new Paragraph({
            children: [
              new TextRun({
                text: "⚠ NO CAPTION WRITTEN — do not post until this is fixed in the app",
                bold: true,
                color: "C00000",
              }),
            ],
          }),
        );
      }

      if (cat === "post" || cat === "canva") {
        const { downloadUrl, driveUrl } = photoLinksForPost(p);
        if (downloadUrl || driveUrl) {
          const runs: (TextRun | ExternalHyperlink)[] = [new TextRun({ text: "PHOTO:  " })];
          if (downloadUrl) {
            runs.push(
              new ExternalHyperlink({
                link: downloadUrl,
                children: [new TextRun({ text: "⬇ Download", style: "Hyperlink" })],
              }),
            );
          }
          if (downloadUrl && driveUrl) runs.push(new TextRun({ text: "   " }));
          if (driveUrl) {
            runs.push(
              new ExternalHyperlink({
                link: driveUrl,
                children: [new TextRun({ text: "📁 View in Drive", style: "Hyperlink" })],
              }),
            );
          }
          children.push(new Paragraph({ spacing: { before: 100 }, children: runs }));
        }
        if (p.metadata?.canva_link) {
          children.push(
            new Paragraph({
              children: [
                new TextRun({ text: "Canva template:  " }),
                new ExternalHyperlink({
                  link: p.metadata.canva_link,
                  children: [new TextRun({ text: p.metadata.canva_link, style: "Hyperlink" })],
                }),
              ],
            }),
          );
        }
      }

      // Up to 3 photos per email, each with its own publishing instructions
      // — added 2026-09-21 per Mike's multi-photo request. Falls back to the
      // old single-credit-line format for an email generated before this
      // feature existed (metadata.email_photos absent, but the legacy
      // unsplash_photographer field still set), so re-exporting an
      // already-approved older email doesn't lose its one credit line.
      if (cat === "email") {
        const emailPhotos = p.metadata?.email_photos ?? [];
        if (emailPhotos.length > 0) {
          children.push(
            new Paragraph({
              spacing: { before: 100 },
              children: [new TextRun({ text: "EMAIL PHOTOS:", bold: true })],
            }),
          );
          emailPhotos.forEach((photo, idx) => {
            const runs: (TextRun | ExternalHyperlink)[] = [
              new TextRun({ text: `Photo ${idx + 1}:  `, bold: true }),
              new ExternalHyperlink({
                link: photo.url,
                children: [new TextRun({ text: "⬇ View/Download", style: "Hyperlink" })],
              }),
            ];
            if (photo.source === "drive" && photo.driveFileId) {
              runs.push(new TextRun({ text: "   " }));
              runs.push(
                new ExternalHyperlink({
                  link: `https://drive.google.com/file/d/${photo.driveFileId}/view`,
                  children: [new TextRun({ text: "📁 View in Drive", style: "Hyperlink" })],
                }),
              );
            }
            if (photo.source === "unsplash" && photo.unsplashPhotographer) {
              runs.push(new TextRun({ text: `   (Photo by ${photo.unsplashPhotographer} on Unsplash)` }));
            }
            if (photo.sourceUrl) {
              runs.push(new TextRun({ text: `   ${photo.credit ?? "Photo source"} · ${photo.license ?? "Reuse rights unverified"} ` }));
              runs.push(new ExternalHyperlink({ link: photo.sourceUrl, children: [new TextRun({ text: "Source / credit", style: "Hyperlink" })] }));
              if (photo.licenseUrl) runs.push(new ExternalHyperlink({ link: photo.licenseUrl, children: [new TextRun({ text: " License", style: "Hyperlink" })] }));
              if (!photo.rightsVerified) runs.push(new TextRun({ text: " Check reuse permission before publishing; citation is not permission.", bold: true }));
            }
            children.push(new Paragraph({ spacing: { before: 60 }, children: runs }));
            if (photo.publishingInstructions.trim()) {
              children.push(
                new Paragraph({
                  spacing: { before: 20 },
                  children: [
                    new TextRun({
                      text: `   Instructions: ${photo.publishingInstructions.trim()}`,
                      italics: true,
                    }),
                  ],
                }),
              );
            }
          });
        } else if (p.metadata?.unsplash_photographer) {
          children.push(
            new Paragraph({
              spacing: { before: 100 },
              children: [new TextRun({ text: "EMAIL PHOTOS:", bold: true })],
            }),
          );
          children.push(new Paragraph({ text: `Photo 1: ${p.metadata.unsplash_photographer}` }));
        }
      }

      // Carousel slides — added 2026-12-06 alongside the Carousel Creator
      // feature. Each slide's text is already baked into its image, so a
      // VA just needs the slide images in order to post them as one
      // carousel; same "download link per item" shape as EMAIL PHOTOS
      // above.
      if (cat === "carousel") {
        const carouselSlides = p.metadata?.carousel_slides ?? [];
        if (carouselSlides.length > 0) {
          children.push(
            new Paragraph({
              spacing: { before: 100 },
              children: [new TextRun({ text: "CAROUSEL SLIDES (in order):", bold: true })],
            }),
          );
          carouselSlides.forEach((slide, idx) => {
            children.push(
              new Paragraph({
                spacing: { before: 60 },
                children: [
                  new TextRun({ text: `Slide ${idx + 1}:  `, bold: true }),
                  new ExternalHyperlink({
                    link: slide.imageUrl,
                    children: [new TextRun({ text: "⬇ View/Download", style: "Hyperlink" })],
                  }),
                ],
              }),
            );
          });
        }
      }
    });
  }

  const doc = new Document({ sections: [{ children }] });
  return Packer.toBlob(doc);
}

// Shared by PostsTab's "Approve all" and MonthWorkspace's "Approve All &
// Download" — added 2026-09-18 per Mike: "No download comes up when the
// client or user approves on their end," plus his broader point that the
// two review screens (the flat Posts tab and the "Create My Monthly
// Content" calendar tab) should behave identically since they're really the
// same app either way. Before this, only the calendar tab's approve button
// actually built and downloaded the txt/docx export — the Posts tab's
// "Approve all" just flipped statuses with no download at all, which is
// exactly what "no download comes up" describes. Now both call this.
function downloadContentExport(posts: Post[], monthLabel: string) {
  if (!posts.length) return;
  const baseName = monthLabel.replace(/\s+/g, "-");

  const textFileName = `${baseName}-content.txt`;
  const text = posts
    .map((p) => {
      const heading = (p.title || p.content_type).toUpperCase();
      const canva = p.metadata?.canva_link ? `\nCanva template: ${p.metadata.canva_link}` : "";
      return `${heading}\n${p.content}${canva}`;
    })
    .join("\n\n---\n\n");
  const textBlob = new Blob([text], { type: "text/plain" });
  const textUrl = URL.createObjectURL(textBlob);
  const textLink = document.createElement("a");
  textLink.href = textUrl;
  textLink.download = textFileName;
  textLink.click();
  URL.revokeObjectURL(textUrl);

  const docxFileName = `${baseName}-content.docx`;
  return buildContentDocxBlob(posts, monthLabel).then((docxBlob) => {
    const docxUrl = URL.createObjectURL(docxBlob);
    const docxLink = document.createElement("a");
    docxLink.href = docxUrl;
    docxLink.download = docxFileName;
    docxLink.click();
    URL.revokeObjectURL(docxUrl);
    return { textFileName, docxFileName };
  });
}

// --- Monthly auto-mix helpers (2026-12-06) ---
// Per Mike: "the content calendar's job is to create 4 reels per month, 2
// carousels... and then the rest are just the image or the photo posts" —
// one click of "Scan My Media Library for This Month's Content" should
// build the WHOLE month, not just the photo posts. These two are module-
// level (not closures over one component's state) specifically so both
// entry points that build a month's content — MonthWorkspace's
// scanAndGenerate() and the Months-list card's generateFromList() — call
// the exact same logic instead of the two screens quietly drifting apart.

// FIXED (2026-12-11) — per Mike: "it gave me 4 posts, I want 8." scanMediaLibraryForMonth
// already computes and returns exactly why a scan falls short of its target
// (res.requested/res.scanned/res.available, plus unsupportedFormatSkipped and
// excludedAlreadyAttached — see that function's own comments in marketing.ts)
// but only runLibraryScan (MonthWorkspace's in-workspace button) ever turned
// that into a note anyone could read. generateFromList (the Months-list
// card's quick action) called the exact same server function and threw the
// whole success value away — on a short month it landed on the workspace
// with no explanation at all for why posts came up short, the one thing that
// would have told Mike (or me) whether this is "not enough unused photos in
// the library" (self-explanatory, fixable by uploading more) versus an
// actual bug. Pulled out here so both entry points show the identical note
// instead of one of them staying silent.
const NO_POSTS_TO_SCAN_NOTE =
  "Photo posts: nothing more to add with the media available. Upload more photos to grow this month.";

// One fresh read of what the month has and what the library can still give,
// turned into this run's targets (full 8/4/2, or a proportional smaller month).
async function monthlyRunPlan(agentId: string, month: string) {
  const [rows, supply] = await Promise.all([
    listMarketingPosts({ data: { agentId, month } }),
    getMonthlyMediaSupply({ data: { agentId } }),
  ]);
  const current = monthlyMediaPlan(rows);
  return { current, targets: scaledMonthlyTargets(current, supply) };
}

function buildPhotoScanNote(res: Awaited<ReturnType<typeof scanMediaLibraryForMonth>>): string {
  const heicNote =
    res.unsupportedFormatSkipped > 0
      ? ` (${res.unsupportedFormatSkipped} photo${res.unsupportedFormatSkipped === 1 ? "" : "s"} skipped — still in HEIC/an iPhone format Claude can't read yet. Open the Media Library, let those finish auto-converting, then scan again.)`
      : "";
  const dedupNote =
    res.excludedAlreadyAttached > 0
      ? ` (${res.excludedAlreadyAttached} photo${res.excludedAlreadyAttached === 1 ? "" : "s"} already used in another post for this agent — somewhere in this month or a different one — so skipped here too. Check Archived content or other months if that's more than expected.)`
      : "";
  const extraNotes = heicNote + dedupNote;
  if (res.created === 0) {
    return res.unsupportedFormatSkipped > 0 || res.excludedAlreadyAttached > 0
      ? `No unused photos could be scanned.${extraNotes}`
      : "No unused photos left to scan — upload more to the Media Library, then scan again.";
  }
  if (res.created < res.requested) {
    return (
      `Created ${res.created} of ${res.requested} posts — only ${res.available} unused photo${res.available === 1 ? "" : "s"} ` +
      `were available to scan.${extraNotes} Upload more and scan again for a fuller month.`
    );
  }
  return `Created ${res.created} posts from your photos — review them below before anything's scheduled.${extraNotes}`;
}

// The Reels half — this used to be its own separate "Scan Videos" button
// (scanVideos, now folded into scanAndGenerate below); the actual
// frame-extract/caption/save logic is unchanged, just lifted out so it's
// no longer tied to one component's state setters.
const MAX_VIDEO_REELS_PER_MONTH = 4;

// CHANGED 2026-12-07 per Mike, testing a fresh month with no pre-written
// content calendar behind it: "We should get 4 reels per month. If they're
// videos, should be the ones that we first bring in there. If there's no
// videos, then we'll be able to take a picture by default." He'd only gotten
// 2 Reels because this account only had 2 unused videos — and until now
// there was nothing to fall back to: the remaining Reel slots just went
// unfilled. Returning the actual createdCount/totalAfter (not just a prose
// note) is what lets the caller below work out exactly how many Reel slots
// are STILL open after real video gets first crack at them, so it can hand
// the rest to autoBuildMonthlyPhotoReelFallback just below.
async function autoBuildMonthlyVideoReels(
  agentId: string,
  month: string,
  alreadyScannedVideoMediaIds: string[],
  existingReelCount: number,
  reelTarget: number = MAX_VIDEO_REELS_PER_MONTH,
): Promise<{ note: string; totalAfter: number }> {
  const already = existingReelCount;
  try {
    const remainingSlots = reelTarget - already;
    if (remainingSlots <= 0) {
      return {
        note: `This month already has its ${reelTarget} scanned Reel${reelTarget === 1 ? "" : "s"}.`,
        totalAfter: already,
      };
    }
    const res = await listAgentScannableVideos({
      data: { agentId, maxVideos: remainingSlots, excludeFileIds: alreadyScannedVideoMediaIds },
    });
    if (!res.videos.length) {
      return { note: "No unused short-form videos found for Reels this month.", totalAfter: already };
    }
    const items: {
      title: string;
      content: string;
      source: "library";
      sourceId: string;
      thumbnailUrl: string;
      textOverlaySuggestions: string[];
      mediaType: "video";
      mediaUrl: string;
    }[] = [];
    const failures: string[] = [];
    for (const v of res.videos) {
      try {
        const frames = await extractVideoFrames(v.url, 5);
        // Each of the month's Reels gets a different job, by its slot.
        const caption = await captionVideoFrames({ data: { agentId, frames, mediaId: v.id, reelSlot: already + items.length } });
        items.push({
          title: caption.description.slice(0, 60),
          content: caption.suggestedPost,
          source: "library",
          sourceId: v.id,
          thumbnailUrl: `data:image/jpeg;base64,${frames[0]}`,
          textOverlaySuggestions: caption.textOverlaySuggestions,
          mediaType: "video",
          mediaUrl: v.url,
        });
      } catch (e) {
        failures.push(e instanceof Error ? e.message : String(e));
      }
    }
    if (items.length) {
      await addPhotoPostsToBatch({ data: { agentId, month, items } });
    }
    const madeIt = already + items.length;
    const failureSuffix =
      failures.length > 0
        ? ` (${failures.length} other video${failures.length === 1 ? "" : "s"} couldn't be read.)`
        : "";
    if (items.length === 0) {
      return {
        note: failures[0] ? `Reels: ${failures[0]}` : "No new videos could be scanned into Reels.",
        totalAfter: already,
      };
    }
    return {
      note:
        `Scanned ${items.length} video${items.length === 1 ? "" : "s"} into Reels (${madeIt} of ` +
        `${reelTarget} this month).${failureSuffix}`,
      totalAfter: madeIt,
    };
  } catch (e) {
    return {
      note: `Scanning videos for Reels failed: ${e instanceof Error ? e.message : String(e)}`,
      totalAfter: already,
    };
  }
}

// NEW 2026-12-07 — the photo half of the same Mike ask above: "If there's no
// videos, then we'll be able to take a picture by default... we should be
// able to edit those." Reuses scanAgentLibraryPhotos (the same pick-and-
// caption call the one-off "Scan my photos" chat tab already uses) rather
// than inventing a new picker — a photo picked this way needs no new editing
// capability either: EVERY photo post already shows "Add Text" (saves
// through the existing single-photo-Reel path, compositeTextOnPhoto, no
// Shotstack dependency), so "we should be able to edit those" is already
// true the moment one of these saves. The only things that make this
// distinct from an ordinary scanned photo post are the `asReel: true` flag
// below (so addPhotoPostsToBatch tags it "library_photo_reel_scan" instead
// of "library_photo_scan") and that tag being read as Reel-like by
// isReelLike/BATCH_SOURCES elsewhere in this file — everything else about
// how it's saved, shown, and edited is identical to a normal photo post.
async function autoBuildMonthlyPhotoReelFallback(
  agentId: string,
  month: string,
  neededCount: number,
  excludeMediaIds: string[],
  // How many Reels the month already has: where these photos' Reel jobs start.
  reelsAlready: number,
): Promise<string> {
  if (neededCount <= 0) return "";
  try {
    const res = await scanAgentLibraryPhotos({
      data: { agentId, maxPhotos: neededCount, excludeFileIds: excludeMediaIds, reelStartSlot: Math.max(0, reelsAlready) },
    });
    if (!res.suggestions.length) {
      return " No unused photos were available to fill the rest of this month's Reel slots with — upload more short videos or photos and scan again.";
    }
    const items = res.suggestions.map((s) => ({
      title: s.description.slice(0, 60),
      content: s.suggestedPost,
      source: "library" as const,
      sourceId: s.fileId,
      thumbnailUrl: s.thumbnailUrl,
      textOverlaySuggestions: s.textOverlaySuggestions,
      mediaType: "photo" as const,
      asReel: true as const,
    }));
    await addPhotoPostsToBatch({ data: { agentId, month, items } });
    return ` Filled the rest of this month's Reels with ${items.length} photo${items.length === 1 ? "" : "s"} (no video left unused) — open each one's "Add Text" to pick its on-screen caption.`;
  } catch (e) {
    return ` Filling the rest of this month's Reels with photos failed: ${e instanceof Error ? e.message : String(e)}`;
  }
}

// The Carousel half — no "pick a photo, type a topic" step here (that's
// still exactly what the manual Carousel tab in Individual Content does).
// pickMonthlyCarouselCandidates does the picking AND the writing in one
// vision call; this just composites each returned slide's text onto its
// real photo (same client-side canvas step the manual tab uses, since this
// server runtime has no image-compositing library available) and saves it.
async function autoBuildMonthlyCarousels(agentId: string, month: string, limit = 2): Promise<string> {
  try {
    if (limit <= 0) return "No carousel this month: there isn't enough media for one yet.";
    const result = await pickMonthlyCarouselCandidates({ data: { agentId, month, limit } });
    if (!result.picks.length) {
      return result.remaining <= 0
        ? `This month's ${limit} carousel${limit === 1 ? " is" : "s are"} already built.`
        : "Carousels couldn't be built this time — there may be no unused photos left. Upload more photos, then scan again.";
    }
    let built = 0;
    let failedReason = "";
    for (const pick of result.picks) {
      // One photo that can't be built must not cost the month its other carousel.
      try {
        const composed: CarouselSlide[] = [];
        for (let i = 0; i < pick.slides.length; i++) {
          const blob = await compositeTextOnPhoto(
            pick.url,
            // widthPct: 92 — same wider default as the manual Carousel
            // Creator above, for the same reason (auto-picked single caption).
            [{ text: pick.slides[i]!, xPct: 50, yPct: 85, fontScale: 1.1, widthPct: 92 }],
            "box",
            { aspect: CAROUSEL_ASPECT },
          );
          const { path, token } = await createMediaUploadUrl({
            data: { agentId, fileName: `carousel-slide-${i + 1}.jpg` },
          });
          const { error: uploadErr } = await supabase.storage.from("media").uploadToSignedUrl(path, token, blob);
          if (uploadErr) throw uploadErr;
          const { data: pub } = supabase.storage.from("media").getPublicUrl(path);
          composed.push({ text: pick.slides[i]!, imageUrl: pub.publicUrl, mediaId: pick.mediaId });
        }
        await saveCarouselPost({
          data: {
            agentId,
            month,
            topic: pick.caption.slice(0, 60) || "Carousel",
            caption: pick.caption,
            format: "repeated-photo",
            slides: composed,
            sourceMediaId: pick.mediaId,
          },
        });
        built++;
      } catch (e) {
        failedReason = e instanceof Error ? e.message : String(e);
      }
    }
    if (built === 0) return `Carousel auto-build failed: ${failedReason}`;
    return (
      `Auto-built ${built} carousel${built === 1 ? "" : "s"} from your photos — review ${built === 1 ? "it" : "them"} below.` +
      (failedReason ? ` One more couldn't be built (${failedReason}) — scan again to fill it.` : "")
    );
  } catch (e) {
    return `Carousel auto-build failed: ${e instanceof Error ? e.message : String(e)}`;
  }
}

function MonthWorkspace({
  agentId,
  isAdmin,
  month: folder,
  onBack,
  initialNote,
  onInitialNoteShown,
}: {
  agentId: string;
  isAdmin: boolean;
  month: CalendarMonth;
  onBack: () => void;
  // Added 2026-11-25 — carries the Months-LIST quick-generate card's own
  // "here's what happened to each half" narration through to this screen
  // (see generateFromList in ManageCalendarScreen), since that card
  // navigates straight here on success and previously had nowhere to show
  // it. Optional because the normal path into this screen (picking a month
  // that already has content) has no such note to show.
  initialNote?: string | null;
  onInitialNoteShown?: () => void;
}) {
  const [docs, setDocs] = useState<CalendarDoc[] | null>(null);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [useHashtags, setUseHashtags] = useState(false);
  // Added 2026-11-04 per Mike: "NEED ABILITY TO ADD EMJOIS TO CONTENT IF
  // USER CHOOSES SO LEAVE A CHECK BOX TO ADD EMOJIS OR NOT WHEN GENERATING
  // NEW CONTENT." Same shape and same scope as useHashtags right above it —
  // only threads through generateMonthlyBatch, same as hashtags do today.
  const [useEmojis, setUseEmojis] = useState(false);
  // REMOVED 2026-12-02 — this whole month-workspace button used to be a
  // separate "Generate content" action with its own generating/genError/
  // genNote/generateArmed state and a destructive delete-then-regenerate
  // path for a month that already had content. Per Mike: "We can remove
  // the generate content now as we are no longer using that button...
  // everything is based on the scan of the photos... it should also
  // include any content that is generated that month, emails, video
  // scripts and reels." That's folded into scanAndGenerate() below now —
  // one button, one piece of state, never destructive (it only ever
  // inserts new pieces, same as the old standalone Scan button always
  // did — see scanAndGenerate's own comment for the calendar-item half's
  // new duplicate-prevention logic, which is what makes repeat clicks
  // safe now that calendar-item generation runs on every click instead of
  // only once on an empty month).
  const [lastBatchId, setLastBatchId] = useState<string | null>(null);
  // "Scan My Media Library for This Month's Content" — now the ONE button
  // that drives this month's content, added 2026-11-15, consolidated
  // 2026-12-02. initialNote seeds it with whatever the "All months" list
  // card's own quick action (generateFromList) just reported, so that
  // result is the first thing visible on arrival instead of being thrown
  // away.
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanNote, setScanNote] = useState<string | null>(initialNote ?? null);
  // Runs once per mount: hands the note off to local state above, then
  // tells the parent it's been shown so it doesn't get handed to some other
  // month workspace later (e.g. after onBack() then picking a different
  // month in the same session).
  useEffect(() => {
    if (initialNote) onInitialNoteShown?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [mediaSupply, setMediaSupply] = useState<{ photos: number; videos: number } | null>(null);
  const [postsError, setPostsError] = useState<string | null>(null);
  // Defaults open (2026-09-18, per Mike: "have it already open... I want that
  // feature. It should already be open... people can see that you can scan
  // right away.") — previously required a click to expand before an agent
  // could tell the scan feature even existed.
  const [photosOpen, setPhotosOpen] = useState(true);
  const [approving, setApproving] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendNote, setSendNote] = useState<string | null>(null);
  const [approveNote, setApproveNote] = useState<string | null>(null);
  // The agent's OWN Drive photo folder (set on the separate Google Drive tab,
  // unrelated to the shared native calendar above) — still how photo
  // suggestions are sourced today; see the panel below.
  const [agentDriveFolderId, setAgentDriveFolderId] = useState<string | null>(null);
  const [driveError, setDriveError] = useState<string | null>(null);
  // Added 2026-09-18 per Mike: "Put a delete in case we want to re generate
  // that months content." generateMonthlyBatch only ever inserts, so a
  // second "Generate Now" click piles a second batch on top of the first —
  // this clears this agent's generated content for this month so a fresh
  // Generate Now actually starts clean. Admin-only (it deletes an agent's
  // data, not just reviews it) and requires clicking twice — Delete arms a
  // "Really delete?" confirm rather than firing immediately, since there's
  // no undo.
  const [deleting, setDeleting] = useState(false);
  const [deleteArmed, setDeleteArmed] = useState(false);
  const [deleteNote, setDeleteNote] = useState<string | null>(null);
  // REMOVED 2026-12-02 — this used to warn-then-replace-everything when
  // "Generate content" was clicked on a month that already had content.
  // That whole button is gone now (see the scanAndGenerate() comment
  // above): generateMonthlyBatch itself now skips any calendar doc that
  // already has a generated piece for this month (its own 2026-12-02
  // comment), so a repeat click just adds whatever's new instead of
  // needing a warn/replace dance at all.
  // Added 2026-09-20 per Mike: "the admin and or the user needs the ability
  // to archive the month's monthly content... I can't retest without the
  // ability to archive the monthly content." Unlike Delete above, this is
  // reversible (a flag, not a delete) and open to the agent themselves too,
  // so no double-click "are you sure" arming is needed — restoring a batch
  // below undoes it just as easily.
  const [archiving, setArchiving] = useState(false);
  const [archiveNote, setArchiveNote] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [archivedBatches, setArchivedBatches] = useState<ArchivedBatchSummary[] | null>(null);
  const [archivedError, setArchivedError] = useState<string | null>(null);
  const [restoringBatchId, setRestoringBatchId] = useState<string | null>(null);

  async function archiveContent() {
    if (!batchPosts.length) return;
    setArchiving(true);
    setArchiveNote(null);
    try {
      const res = await archiveMonthContent({ data: { agentId, month: folder.month } });
      setArchiveNote(
        res.archived > 0
          ? `Archived ${res.archived} piece${res.archived === 1 ? "" : "s"} of content for ${folder.month} — the review screen is clear for a fresh "Generate content." Nothing was deleted; open "Archived content" below to restore it.`
          : "Nothing to archive — this month has no generated content for this agent yet.",
      );
      setLastBatchId(null);
      loadPosts();
      if (showArchived) loadArchivedBatches();
    } catch (e) {
      setArchiveNote(e instanceof Error ? e.message : String(e));
    } finally {
      setArchiving(false);
    }
  }

  function loadArchivedBatches() {
    setArchivedError(null);
    listArchivedBatchesForMonth({ data: { agentId, month: folder.month } })
      .then((b) => setArchivedBatches(b))
      .catch((e) => setArchivedError(e instanceof Error ? e.message : String(e)));
  }

  function toggleArchivedView() {
    const next = !showArchived;
    setShowArchived(next);
    if (next) {
      setArchivedBatches(null);
      loadArchivedBatches();
    }
  }

  async function restoreBatch(batchId: string) {
    setRestoringBatchId(batchId);
    setArchivedError(null);
    try {
      await restoreArchivedBatch({ data: { agentId, batchId } });
      loadArchivedBatches();
      loadPosts();
    } catch (e) {
      setArchivedError(e instanceof Error ? e.message : String(e));
    } finally {
      setRestoringBatchId(null);
    }
  }

  async function deleteContent() {
    if (!deleteArmed) {
      setDeleteArmed(true);
      return;
    }
    setDeleting(true);
    setDeleteNote(null);
    try {
      const res = await deleteMonthContent({ data: { agentId, month: folder.month } });
      setDeleteNote(
        res.deleted > 0
          ? `Deleted ${res.deleted} piece${res.deleted === 1 ? "" : "s"} of generated content for ${folder.month} — hit "Scan My Media Library for This Month's Content" above for a fresh batch.`
          : "Nothing to delete — this month has no generated content for this agent yet.",
      );
      setLastBatchId(null);
      loadPosts();
    } catch (e) {
      setDeleteNote(e instanceof Error ? e.message : String(e));
    } finally {
      setDeleting(false);
      setDeleteArmed(false);
    }
  }

  function loadDocs() {
    setDocs(null);
    setDocsError(null);
    readContentCalendar({ data: { agentId, monthId: folder.id } })
      .then((r) => setDocs(r.docs))
      .catch((e) => setDocsError(e instanceof Error ? e.message : String(e)));
  }

  // Same fix as PostsTab's reload() (2026-09-18): only clear the on-screen
  // list for a genuine month switch, not for every action-triggered refresh
  // — otherwise saving an edit, approving, or changing a photo makes the
  // whole grid disappear and reappear, which read as a broken save.
  function loadPosts(opts?: { clear?: boolean }) {
    if (opts?.clear) setPosts(null);
    setPostsError(null);
    getMonthlyMediaSupply({ data: { agentId } })
      .then(setMediaSupply)
      .catch(() => setMediaSupply(null));
    listMarketingPosts({ data: { agentId, month: folder.month } })
      .then((p) => setPosts(p as Post[]))
      .catch((e) => setPostsError(e instanceof Error ? e.message : String(e)));
  }

  useEffect(() => {
    loadDocs();
    loadPosts({ clear: true });
    listAgentDriveMedia({ data: { agentId } })
      .then((r) => {
        setAgentDriveFolderId(r.folderId);
        setDriveError(null);
      })
      .catch((e) => {
        setAgentDriveFolderId(null);
        setDriveError(e instanceof Error ? e.message : String(e));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId, folder.id, folder.month]);

  const batchPosts = (posts ?? []).filter((p) => BATCH_SOURCES.has(p.metadata?.source ?? ""));
  const latestFromPosts = batchPosts.length
    ? (batchPosts[batchPosts.length - 1]?.metadata?.batch_id as string | undefined)
    : undefined;
  const activeBatchId = lastBatchId ?? latestFromPosts ?? null;
  // Added 2026-09-18 per Mike: "once client/user approves all button should
  // change to 'Approved! Download Here' — just in case they want to
  // redownload it." Previously the button always read "Approve All &
  // Download" no matter what, even after everything was already approved —
  // so there was no way for the agent (this screen is shared between admin
  // and an agent's own login) to tell at a glance that they were done, or
  // that clicking again would just redownload rather than re-do anything.
  // The click handler itself needs no change: re-approving an already
  // approved batch is a harmless no-op, and the download always regenerates
  // from the current batchPosts either way, so clicking this again is a
  // safe, genuine "redownload" exactly as asked.
  const allApproved = batchPosts.length > 0 && batchPosts.every((p) => p.status === "approved");

  // Factored out of the old scanLibrary() 2026-11-24 so the combined
  // scanAndGenerate() below (now the ONLY button — see its own comment)
  // and the "All months" list card's generateFromList share the exact same
  // scan call + note wording instead of drifting apart. Returns the raw
  // result plus the note it builds, rather than setting state directly —
  // the caller decides where that note goes.
  async function runLibraryScan(current: ReturnType<typeof monthlyMediaPlan>, targetCount: number): Promise<{
    res: Awaited<ReturnType<typeof scanMediaLibraryForMonth>>;
    note: string;
  }> {
    const alreadyScanned = current.photoIds;
    // Finish the eight-post baseline first; only a completed baseline gets
    // the owner's deliberate "scan another five" behavior.
    const res = await scanMediaLibraryForMonth({
      data: { agentId, month: folder.month, excludeFileIds: alreadyScanned, targetCount },
    });
    // Note wording lives in buildPhotoScanNote (module scope, above) so this
    // and generateFromList's own call to scanMediaLibraryForMonth can never
    // drift apart again — see that function's own comment for the bug this
    // fixed (2026-12-11): generateFromList used to throw this whole result
    // away instead of calling this.
    return { res, note: buildPhotoScanNote(res) };
  }

  // REBUILT 2026-12-02 per Mike: "We can remove the generate content now as
  // we are no longer using that button. Everything is based on the scan of
  // the photos... It should also include any content that is generated
  // that month, emails, video scripts and reels." This is now the ONE
  // button driving a month's content — the old separate "Generate content"
  // (which deleted everything on a month that already had content, then
  // regenerated from scratch — see the removed generateArmed state's old
  // comment) is gone entirely. Clicking this NEVER deletes anything, on
  // the first click or the hundredth: it scans for more photos (same
  // call/note as the old standalone Scan button always used) AND asks
  // generateMonthlyBatch to generate this month's manually-added calendar
  // items (emails, video scripts, etc) — safe to run repeatedly because
  // generateMonthlyBatch itself now skips any calendar doc that already
  // has a generated piece for this month (see its own 2026-12-02 comment
  // in marketing.ts), so a repeat click only ever adds what's new on
  // either side, never duplicates or replaces. Promise.allSettled so a
  // failure in one half (say, a transient error) never silently swallows
  // the other half's real result.
  // REBUILT 2026-12-06 per Mike: "the content calendar's job is to create 4
  // reels per month, 2 carousels... and then the rest are just the image or
  // the photo posts... I want to put that within the content calendar right
  // off the bat." This one click now builds the WHOLE month — photo posts,
  // this month's manually-added calendar items (emails/video scripts),
  // video Reels (up to 4/month, reusing the exact logic the old standalone
  // "Scan Videos" button used — see autoBuildMonthlyVideoReels above), and
  // Carousels (up to 2/month, AI-picked from the library — see
  // autoBuildMonthlyCarousels above) — instead of needing 2 separate clicks
  // (this button + the old "Scan Videos" button) plus a manual trip to the
  // Carousel tab to fill out a complete month. All 4 run in parallel and
  // never delete anything, so clicking this again just tops up whatever's
  // still short of its own target.
  async function scanAndGenerate() {
    setScanning(true);
    setScanError(null);
    setScanNote(null);
    try {
      // Read a fresh snapshot rather than counts left on screen before an edit.
      const { current, targets } = await monthlyRunPlan(agentId, folder.month);
      const alreadyScannedVideoIds = current.videoReelIds;
      const alreadyScannedPhotoReelIds = current.photoReelIds;

      // STAGED 2026-12-07 per Mike's "4 Reels a month, video first, photo
      // fallback" request — same staging as generateFromList (Months-list
      // card) above: Reels and Carousels run first and claim whichever
      // videos/photos they pick, then the photo-reel fallback (sized to
      // whatever shortfall Reels still has against its 4/month cap) runs
      // next and claims its own photos, and ONLY THEN does the regular
      // photo-post scan + calendar-item generation run — so the Reel
      // fallback and the regular photo scan never race for the same
      // unused photos and risk picking one into two different posts.
      const [reelsSettled, carouselsSettled] = await Promise.allSettled([
        autoBuildMonthlyVideoReels(agentId, folder.month, alreadyScannedVideoIds, current.reels, targets.reels),
        autoBuildMonthlyCarousels(agentId, folder.month, targets.carousels),
      ]);
      const reelsTotalAfter =
        reelsSettled.status === "fulfilled" ? reelsSettled.value.totalAfter : current.reels;
      const photoReelFallbackNeeded = targets.reels - reelsTotalAfter;
      const postsToScan = photoPostsToScan(current, targets);
      const fallbackNote = await autoBuildMonthlyPhotoReelFallback(
        agentId,
        folder.month,
        photoReelFallbackNeeded,
        alreadyScannedPhotoReelIds,
        reelsTotalAfter,
      );

      const [scanSettled, calendarSettled] = await Promise.allSettled([
        postsToScan > 0 ? runLibraryScan(current, postsToScan) : Promise.resolve(null),
        generateMonthlyBatch({
          data: { agentId, monthId: folder.id, month: folder.month, useHashtags, useEmojis },
        }),
      ]);

      let newestBatchId: string | null = null;
      const parts: string[] = [];

      if (scanSettled.status === "fulfilled") {
        newestBatchId = scanSettled.value?.res.batchId ?? newestBatchId;
        parts.push(scanSettled.value?.note ?? NO_POSTS_TO_SCAN_NOTE);
      } else {
        parts.push(
          `Photo scan for social posts failed: ${scanSettled.reason instanceof Error ? scanSettled.reason.message : String(scanSettled.reason)}`,
        );
      }

      if (calendarSettled.status === "fulfilled") {
        newestBatchId = calendarSettled.value.batchId ?? newestBatchId;
        parts.push(
          calendarSettled.value.created > 0
            ? `Generated ${calendarSettled.value.created} piece${calendarSettled.value.created === 1 ? "" : "s"} from this month's manually-added calendar items and auto emails (The Local Letter, Holiday Greeting, Market Update, News Reaction).`
            : "Nothing new to generate from this month's manually-added calendar items or auto emails (The Local Letter, Holiday Greeting, Market Update, News Reaction) — add some on the calendar tab, everything already there has already been generated, or see below if something actually failed.",
        );
        // Same fix as generateFromList above — see the failures[] comment in
        // generateMonthlyBatch (marketing.ts).
        if (calendarSettled.value.failures.length > 0) {
          parts.push(
            `${calendarSettled.value.failures.length} item${calendarSettled.value.failures.length === 1 ? "" : "s"} failed to generate: ${calendarSettled.value.failures.join(" | ")}`,
          );
        }
      } else {
        parts.push(
          `Generating this month's calendar items failed: ${calendarSettled.reason instanceof Error ? calendarSettled.reason.message : String(calendarSettled.reason)}`,
        );
      }

      parts.push(
        reelsSettled.status === "fulfilled"
          ? reelsSettled.value.note + fallbackNote
          : `Reels failed: ${reelsSettled.reason instanceof Error ? reelsSettled.reason.message : String(reelsSettled.reason)}`,
      );
      parts.push(
        carouselsSettled.status === "fulfilled"
          ? carouselsSettled.value
          : `Carousels failed: ${carouselsSettled.reason instanceof Error ? carouselsSettled.reason.message : String(carouselsSettled.reason)}`,
      );

      if (newestBatchId) setLastBatchId(newestBatchId);
      setScanNote(parts.join(" "));
      loadPosts();
    } catch (e) {
      setScanError(e instanceof Error ? e.message : String(e));
    } finally {
      setScanning(false);
    }
  }

  // Explicit confirmation text alongside the download — added per Mike's
  // report (2026-09-18) that Approve All seemed to do nothing until he
  // navigated away and back. The download itself is one signal something
  // happened, but it's easy to miss (it just lands in Downloads), so this
  // also puts a plain-language confirmation right on the screen.
  //
  // Downloads BOTH a .txt and a .docx (2026-09-18, per Mike: "in download is
  // a text file only. Need to keep it the same way it was with word document
  // too. Make sure all links are in there.") — the .docx is the one that
  // matches the old publishing-instructions format, with photo download/
  // Drive links; the .txt is kept too since it was already there and some
  // people just want to paste text.
  async function approveAllAndDownload() {
    if (!batchPosts.length) return;
    setApproving(true);
    setPostsError(null);
    setApproveNote(null);
    try {
      // FIXED 2026-11-24 per Mike: "images that are approved are not being
      // moved to used folder... when a post or piece of content is
      // approved, the image associated with it needs to go to used
      // folder." The mark-used helpers themselves (markPostMediaUsed /
      // markAttachedMediaUsedForBatch) were already correct everywhere —
      // but this button only ever approved ONE batch_id (activeBatchId,
      // whichever generate/scan call happened to run last), while
      // batchPosts — what's actually shown on screen and what this
      // button's own success message claims to approve "all" of — spans
      // EVERY batch_id this month has ever accumulated: every click of
      // "Scan My Media Library" or "Scan Videos" stamps a brand new
      // batch_id, same for a fresh Generate. A month scanned or generated
      // more than once (exactly what repeated real-world use looks like)
      // had older batches' posts silently left "pending" forever after
      // clicking "Approve All" — so their photos never flipped to "used,"
      // despite the on-screen message saying everything was approved. Now
      // calls approveAllPending (agent + this month, no batch_id filter at
      // all) so "Approve All" actually means all pending content for this
      // month, matching both its label and its own success message.
      await approveAllPending({ data: { agentId, month: folder.month } });
      const files = await downloadContentExport(batchPosts, folder.month);
      setApproveNote(
        `Approved ${batchPosts.length} piece${batchPosts.length === 1 ? "" : "s"} of content` +
          (files ? ` and downloaded ${files.textFileName} and ${files.docxFileName}.` : "."),
      );
      loadPosts();
    } catch (e) {
      setPostsError(e instanceof Error ? e.message : String(e));
    } finally {
      setApproving(false);
    }
  }

  async function sendToAgent() {
    setSending(true);
    setSendNote(null);
    try {
      const res = await sendContentToAgent({ data: { agentId, month: folder.month } });
      setSendNote(
        "Sent — they'll get an email with a link to review and approve." +
          ((res as { ghlMessageId?: string }).ghlMessageId
            ? ` (GoHighLevel message ID: ${(res as { ghlMessageId?: string }).ghlMessageId} — if it doesn't arrive, look this up in GHL's Conversations tab for this agent to see its real delivery status.)`
            : ""),
      );
    } catch (e) {
      setSendNote(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  }

  const postCount = (docs ?? []).filter((d) => d.type === "post").length;
  const emailCount = (docs ?? []).filter((d) => d.type === "email").length;
  const videoCount = (docs ?? []).filter((d) => d.type === "video").length;
  const baseline = monthlyMediaPlan(batchPosts);
  // Until the library count arrives, show the full month rather than a guess.
  const targets: MonthlyTargets = mediaSupply
    ? scaledMonthlyTargets(baseline, mediaSupply)
    : { posts: 8, reels: 4, carousels: 2, reduced: false };
  const baselineShort =
    baseline.posts < targets.posts || baseline.reels < targets.reels || baseline.carousels < targets.carousels;

  return (
    <div className="space-y-4">
      <RenderJobsWatcher agentId={agentId} onFinished={loadPosts} />
      <button onClick={onBack} className="text-xs font-semibold text-muted-foreground hover:text-foreground">
        ← All months
      </button>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold">{folder.month}</h3>
            {posts !== null && (
              <div aria-label="Monthly media baseline" className="mt-2 text-sm">
                <p>{baseline.posts}/{targets.posts} photo posts · {baseline.reels}/{targets.reels} Reels · {baseline.carousels}/{targets.carousels} carousels</p>
                {targets.reduced && <p className="mt-1 text-xs text-muted-foreground">Smaller month: there isn't enough media for the full 8 posts, 4 Reels and 2 carousels, so each is cut in proportion. Upload more photos or videos to grow it.</p>}
                {baseline.extraCalendarItems > 0 && <p className="mt-1 text-xs text-muted-foreground">Plus {baseline.extraCalendarItems} shared-calendar items, separate from this baseline.</p>}
                {baselineShort && <p className="mt-1 text-xs text-muted-foreground">Baseline incomplete. Scan again to fill missing slots; if unused media runs out, upload more photos or videos.</p>}
              </div>
            )}
            {docsError ? (
              <p className="mt-1 text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{docsError}</p>
            ) : docs === null ? (
              <p className="mt-1 text-xs text-muted-foreground">Reading this month's calendar…</p>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">
                {postCount} post{postCount === 1 ? "" : "s"}, {emailCount} email
                {emailCount === 1 ? "" : "s"}, {videoCount} video script{videoCount === 1 ? "" : "s"} in this month's
                calendar.
              </p>
            )}
          </div>
          <div className="flex items-center gap-3">
            {/* CONSOLIDATED 2026-12-02 — this used to be a separate
                "Generate content" button (shown only on an empty month)
                plus this standalone Scan button. Per Mike: "We can remove
                the generate content now as we are no longer using that
                button. Everything is based on the scan of the photos...
                It should also include any content that is generated that
                month, emails, video scripts and reels." Scan My Media
                Library below is now the ONE button, always visible,
                whether the month is empty or already has content — it
                scans for more photos AND generates this month's
                manually-added calendar items (emails, video scripts,
                etc) every time, never destructively (see scanAndGenerate's
                own comment). These two checkboxes only ever applied to the
                calendar-item half (scanned posts have their own caption
                logic, no hashtag/emoji toggle) — kept always visible now
                instead of hidden after the first click, since the
                calendar-item half can run again later in the month too. */}
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={useHashtags} onChange={(e) => setUseHashtags(e.target.checked)} />
              Add hashtags to posts
            </label>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={useEmojis} onChange={(e) => setUseEmojis(e.target.checked)} />
              Add emojis to content
            </label>
            {/* UNIFIED 2026-12-06 per Mike: "the content calendar's job is
                to create 4 reels per month, 2 carousels... and then the
                rest are just the image or the photo posts" — one click now
                builds the whole month (photo posts, calendar items, Reels,
                and Carousels); the separate "Scan Videos" button that used
                to sit here is gone, its logic folded straight into this one
                (see scanAndGenerate's own comment). */}
            <Button onClick={scanAndGenerate} disabled={scanning || docs === null}>
              {scanning ? "Scanning…" : "Scan My Media Library for This Month's Content"}
            </Button>
          </div>
        </div>
        {scanError && <p className="mt-2 text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{scanError}</p>}
        {scanNote && <p className="mt-2 text-xs text-muted-foreground">{scanNote}</p>}
      </Card>

      {/* Moved here (right under Generate Now) 2026-09-29 per Mike: "Public
          facing link for share should be at the top of each page under the
          generate now button." Previously this sat below the Approve
          All/Archive/Delete row further down the page. */}
      {isAdmin && <PublicReviewLinkCard agentId={agentId} />}

      <PhotoScanPanel
        agentId={agentId}
        folderId={agentDriveFolderId}
        month={folder.month}
        batchId={activeBatchId}
        existingScannedFileIds={batchPosts
          .map((p) => p.metadata?.drive_file_id ?? p.metadata?.media_id ?? null)
          .filter((id): id is string => Boolean(id))}
        open={photosOpen}
        onOpen={() => setPhotosOpen(true)}
        onClose={() => setPhotosOpen(false)}
        onAdded={loadPosts}
      />
      {!agentDriveFolderId && driveError && <p className="text-xs text-muted-foreground">{driveError}</p>}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Made bigger/more of a title, plus a call to action — per Mike
              (2026-09-18): "make that font a little bit larger... more of a
              title... add a call to action... check out this month's
              content, dude!" */}
          <h4 className="font-display text-xl font-bold">
            This month's generated content — check out this month's content, dude!
          </h4>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={approveAllAndDownload} disabled={approving || !batchPosts.length}>
              {approving ? "Working…" : allApproved ? "Approved! Download Here" : "Approve All & Download"}
            </Button>
            {/* "Send to Agent" (GoHighLevel email) hidden 2026-09-29 per
                Mike: "For the time being lets hide the send to agent
                button as we will just use the share link and email it
                directly to them. This way we avoid API errors etc for time
                being." sendToAgent() itself is untouched below so this is
                a one-line flip back on, not a rebuild, whenever GHL is
                trusted again. */}
            {/* Not gated on isAdmin — per Mike (2026-09-20): "the admin and or
                the user needs the ability to archive." Reversible (a flag,
                not a delete), so it needs no arm/confirm step the way Delete
                below does. */}
            {batchPosts.length > 0 && (
              <Button variant="secondary" onClick={archiveContent} disabled={archiving}>
                {archiving ? "Archiving…" : "Archive this month's content"}
              </Button>
            )}
            {isAdmin && batchPosts.length > 0 && (
              <>
                <Button variant="danger" onClick={deleteContent} disabled={deleting}>
                  {deleting
                    ? "Deleting…"
                    : deleteArmed
                      ? "Click again to confirm delete"
                      : "Delete this month's content"}
                </Button>
                {deleteArmed && !deleting && (
                  <Button variant="secondary" onClick={() => setDeleteArmed(false)}>
                    Cancel
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
        {approveNote && <p className="mt-2 text-xs text-muted-foreground">{approveNote}</p>}
        {sendNote && <p className="mt-2 text-xs text-muted-foreground">{sendNote}</p>}
        {archiveNote && <p className="mt-2 text-xs text-muted-foreground">{archiveNote}</p>}
        {deleteNote && <p className="mt-2 text-xs text-muted-foreground">{deleteNote}</p>}
        {postsError && <p className="mt-2 text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{postsError}</p>}
        {posts !== null && batchPosts.length === 0 && (
          <p className="mt-3 text-sm text-muted-foreground">
            Nothing generated for this month yet — hit "Scan My Media Library for This Month's Content" above.
          </p>
        )}
        <button
          onClick={toggleArchivedView}
          className="mt-3 text-xs font-semibold text-muted-foreground hover:text-foreground"
        >
          {showArchived ? "▾" : "▸"} Archived content for {folder.month}
        </button>
        {showArchived && (
          <div className="mt-2 space-y-2 border-t border-border pt-2">
            {archivedError && (
              <p className="text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{archivedError}</p>
            )}
            {archivedBatches === null && !archivedError && (
              <p className="text-xs text-muted-foreground">Loading archived content…</p>
            )}
            {archivedBatches !== null && archivedBatches.length === 0 && (
              <p className="text-xs text-muted-foreground">Nothing archived for this month yet.</p>
            )}
            {archivedBatches?.map((b) => (
              <div
                key={b.batchId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-2"
              >
                <span className="text-xs text-muted-foreground">
                  {b.count} piece{b.count === 1 ? "" : "s"} — generated {new Date(b.generatedAt).toLocaleDateString()}
                </span>
                <Button
                  variant="secondary"
                  onClick={() => restoreBatch(b.batchId)}
                  disabled={restoringBatchId === b.batchId}
                >
                  {restoringBatchId === b.batchId ? "Restoring…" : "Restore"}
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {CATEGORY_ORDER.map((cat) => {
        const group = batchPosts.filter((p) => categorizePost(p) === cat);
        if (!group.length) return null;
        return (
          <BatchSection
            key={cat}
            category={cat}
            posts={group}
            agentId={agentId}
            driveFolderId={agentDriveFolderId}
            onChanged={loadPosts}
          />
        );
      })}
    </div>
  );
}

// Cards here always show everything at once (photo, full copy, and
// Approve/Edit/Flag/Change photo) — matches the old app's always-expanded
// review grid. Per Mike's request (2026-09-18), the header used to collapse
// a card on click, but that offered no value and just made content vanish
// unexpectedly, so PostCard's header is no longer clickable at all now.
// Grouped and icon-labeled by content kind (Posts / Reels /
// Emails / Video Scripts, in that fixed order) per Mike's request
// (2026-09-18) so the four different pieces of content are never visually
// indistinguishable from each other.
function BatchSection({
  category,
  posts,
  agentId,
  driveFolderId,
  onChanged,
}: {
  category: ContentCategory;
  posts: Post[];
  agentId: string;
  driveFolderId: string | null;
  onChanged: () => void;
}) {
  const meta = CATEGORY_META[category];
  return (
    <div>
      <div
        className={`mb-3 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-wider ${meta.accent}`}
      >
        <span aria-hidden="true">{meta.icon}</span>
        <span>{meta.label}</span>
        <span className="rounded-full bg-background/70 px-1.5 py-0.5 text-[10px] font-bold">{posts.length}</span>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {posts.map((post) => (
          <PostCard key={post.id} post={post} agentId={agentId} driveFolderId={driveFolderId} onChanged={onChanged} />
        ))}
      </div>
    </div>
  );
}

// Scans a handful of unused photos — from the agent's Drive folder AND/OR
// their native Media Library — and writes a caption for each, in the
// agent's voice (Drive scanning ported from analyze-photos.js; Library
// scanning added 2026-09-18 per Mike's request that "this tool is awesome
// but it's only scanning google drive. It needs to scan the media library
// too and all photos"). Also given the prominent title he asked for and a
// bigger closed-state call to action, since this was easy to miss as a
// small secondary button before.
//
// REWORKED (2026-09-29), then REVERTED-BACK-TO-PREVIEW the same day after
// living with the reworked version. First pass, per Mike: "I want the UI to
// match the rest of the content calendar... Give it the same editing
// feature and feedback tool with the same logic" — that pass made every
// scanned photo save itself as a real pending post the instant it was
// captioned, no review step. Mike then tried it live and said: "when I
// pressed scan my photos it automatically added that content to the posts.
// It needs to show me the example first then add it to the post. I had no
// idea what it decided to add. it also triggered an error message." So this
// is now back to a preview-first flow — but keeping the visual upgrade he
// asked for (styled like a real post card: photo + caption, not a cramped
// checkbox row) instead of going back to the old tiny list. A scan fills
// `suggestions` below with candidates that are NOT saved anywhere yet; each
// one gets its own "Add to calendar" (calls addPhotoPostsToBatch for just
// that one), "Edit" (tweak the caption before adding), and "Discard" (drops
// it locally, no server call) — plus a bulk "Add all" for when they're all
// good. Nothing touches generated_posts until you click Add. Once a photo
// is added, it shows up as a real PostCard elsewhere on this page with the
// exact same Approve / Edit+feedback / Change photo actions as everything
// else (see PostCard above) — including its own "Rescan this photo" button
// (regeneratePhotoScanCaption), which is unrelated to this panel and shows
// on any post with a photo, not just ones this panel created.
const SCAN_PANEL_TITLE = "Let Your Marketing Dude Scan Your Photos And Create Content That Makes You Human";

type PhotoScanPreview = {
  title: string;
  content: string;
  source: "drive" | "library";
  sourceId: string;
  thumbnailUrl: string;
};

function PhotoScanPanel({
  agentId,
  folderId,
  month,
  batchId,
  existingScannedFileIds,
  open,
  onOpen,
  onClose,
  onAdded,
}: {
  agentId: string;
  folderId: string | null;
  month: string;
  batchId: string | null;
  // Drive file ids / media ids already turned into photo-scan posts for
  // this month (derived from batchPosts in MonthWorkspace) — keeps a fresh
  // page load from re-suggesting a photo that was already scanned and saved
  // in an earlier visit, same as sessionScannedIds does within one visit.
  existingScannedFileIds: string[];
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onAdded: () => void;
}) {
  const [source, setSource] = useState<"drive" | "library">(folderId ? "drive" : "library");
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionScannedIds, setSessionScannedIds] = useState<string[]>([]);
  // Diagnostic counts from the last scan — added 2026-09-21 alongside the
  // Drive subfolder-recursion fix, so an empty result can say WHY it's
  // empty instead of a flat "no unused photos" that reads as a bug even
  // when it's telling the truth. heicFallbackCount (Drive scans only —
  // added 2026-09-29, replacing the old unsupportedFormatCount, which used
  // to mean "skipped") counts HEIC/HEIF photos (an iPhone's default format)
  // that were captioned from Drive's own rendered JPEG preview instead of
  // the original bytes, which Claude's vision API can't read directly —
  // these are no longer skipped, so this is purely informational. A Library
  // scan's uploads are always converted to JPEG at upload time, so that
  // case doesn't apply there.
  const [scanMeta, setScanMeta] = useState<{ totalPhotos: number; heicFallbackCount: number } | null>(null);

  // Not-yet-saved candidates from the last scan(s) this session — see the
  // big comment above. Cleared per-item as each is added or discarded.
  const [suggestions, setSuggestions] = useState<PhotoScanPreview[]>([]);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [savingIndex, setSavingIndex] = useState<number | null>(null);
  const [savingAll, setSavingAll] = useState(false);

  function switchSource(next: "drive" | "library") {
    setSource(next);
    setError(null);
    setScanMeta(null);
  }

  async function scan() {
    setScanning(true);
    setError(null);
    try {
      const excludeFileIds = [...existingScannedFileIds, ...sessionScannedIds];
      const res =
        source === "drive"
          ? await scanAgentDrivePhotos({
              data: { agentId, folderId: folderId as string, maxPhotos: 5, excludeFileIds },
            })
          : await scanAgentLibraryPhotos({ data: { agentId, maxPhotos: 5, excludeFileIds } });
      setScanMeta({
        totalPhotos: res.totalPhotos,
        heicFallbackCount: (res as { heicFallbackCount?: number }).heicFallbackCount ?? 0,
      });
      if (res.suggestions.length > 0) {
        setSuggestions((cur) => [
          ...cur,
          ...res.suggestions.map((s) => ({
            title: s.description,
            content: s.suggestedPost,
            source: s.source,
            sourceId: s.fileId,
            thumbnailUrl: s.thumbnailUrl,
          })),
        ]);
        setSessionScannedIds((cur) => [...cur, ...res.suggestions.map((s) => s.fileId)]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setScanning(false);
    }
  }

  async function addOne(index: number) {
    const item = suggestions[index];
    if (!item) return;
    setSavingIndex(index);
    setError(null);
    try {
      await addPhotoPostsToBatch({ data: { agentId, month, batchId: batchId ?? undefined, items: [item] } });
      setSuggestions((cur) => cur.filter((_, i) => i !== index));
      setEditingIndex((cur) => (cur === index ? null : cur !== null && cur > index ? cur - 1 : cur));
      onAdded();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingIndex(null);
    }
  }

  async function addAll() {
    if (suggestions.length === 0) return;
    setSavingAll(true);
    setError(null);
    try {
      await addPhotoPostsToBatch({ data: { agentId, month, batchId: batchId ?? undefined, items: suggestions } });
      setSuggestions([]);
      setEditingIndex(null);
      onAdded();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingAll(false);
    }
  }

  function discard(index: number) {
    setSuggestions((cur) => cur.filter((_, i) => i !== index));
    setEditingIndex((cur) => (cur === index ? null : cur !== null && cur > index ? cur - 1 : cur));
  }

  function startEdit(index: number) {
    setEditingIndex(index);
    setEditDraft(suggestions[index]?.content ?? "");
  }

  function saveEditDraft(index: number) {
    setSuggestions((cur) => cur.map((s, i) => (i === index ? { ...s, content: editDraft } : s)));
    setEditingIndex(null);
  }

  if (!open) {
    return (
      <button
        onClick={onOpen}
        className="w-full rounded-2xl border border-primary/30 bg-primary/5 px-5 py-4 text-left transition-colors hover:bg-primary/10"
      >
        <p className="font-display text-base font-semibold">{SCAN_PANEL_TITLE}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Pulls unused photos from Drive and your Media Library, writes a caption in their voice for each, and shows you
          exactly what it came up with before anything is added to your calendar. Click to get started →
        </p>
      </button>
    );
  }

  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <h4 className="font-display text-base font-semibold">{SCAN_PANEL_TITLE}</h4>
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Scans a handful of unused photos and writes a caption for each in their voice. Nothing is added to this month's
        content until you say so below — review, edit, or discard each one first.
      </p>

      <div className="mt-3 flex flex-wrap gap-2 border-b border-border pb-3">
        <button
          onClick={() => switchSource("drive")}
          disabled={!folderId}
          title={folderId ? undefined : "No Google Drive folder set for this agent yet"}
          className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
            source === "drive"
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-muted-foreground hover:text-foreground"
          }`}
        >
          Google Drive
        </button>
        <button
          onClick={() => switchSource("library")}
          className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
            source === "library"
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-muted-foreground hover:text-foreground"
          }`}
        >
          Media Library
        </button>
      </div>

      <div className="mt-3">
        <Button onClick={scan} disabled={scanning}>
          {scanning ? "Scanning…" : suggestions.length > 0 ? "Scan for more photos" : "Scan photos"}
        </Button>
      </div>

      {error && <p className="mt-2 text-xs rounded bg-destructive px-1.5 py-0.5 text-white">{error}</p>}

      {scanMeta && suggestions.length === 0 && !error && (
        <p className="mt-3 text-sm text-muted-foreground">
          {/* Distinguishes "genuinely nothing there" from "found photos but
              they'd already been used" — added 2026-09-21 after a report
              that this said "no photos" for a Drive folder that visibly had
              photos in it. HEIC/HEIF photos used to be a third case here
              ("found some but they're all a format we can't scan") — as of
              2026-09-29 those are captioned from Drive's own rendered JPEG
              instead of being skipped, so that case no longer exists. */}
          {scanMeta.totalPhotos > 0
            ? `Found ${scanMeta.totalPhotos} photo${scanMeta.totalPhotos === 1 ? "" : "s"} in ${source === "drive" ? "this Drive folder" : "the Media Library"}, but they've already been used or scanned before — add new ones to scan more.`
            : `No photos found in ${source === "drive" ? "this Drive folder (checked its subfolders too)" : "the Media Library"}.`}
        </p>
      )}

      {suggestions.length > 0 && (
        <div className="mt-4 space-y-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {suggestions.length} photo{suggestions.length === 1 ? "" : "s"} ready to review
            </p>
            <Button onClick={addAll} disabled={savingAll || savingIndex !== null}>
              {savingAll ? "Adding…" : `Add all ${suggestions.length}`}
            </Button>
          </div>
          {/* Confirms iPhone (HEIC/HEIF) photos actually went through, since
              nothing else on this screen otherwise shows that — added
              2026-09-29 alongside the fix that stopped skipping them. */}
          {!!scanMeta?.heicFallbackCount && (
            <p className="text-xs text-muted-foreground">
              {scanMeta.heicFallbackCount} of these {scanMeta.heicFallbackCount === 1 ? "was an" : "were"} iPhone photo
              {scanMeta.heicFallbackCount === 1 ? "" : "s"} (HEIC) — scanned fine, using Drive's preview image.
            </p>
          )}
          {suggestions.map((s, i) => (
            <div key={`${s.sourceId}-${i}`} className="overflow-hidden rounded-2xl border border-border bg-glass">
              {s.thumbnailUrl && (
                <div className="overflow-hidden bg-muted">
                  <img src={s.thumbnailUrl} alt="" className="max-h-64 w-full object-contain" />
                </div>
              )}
              <div className="p-4">
                {s.title && <p className="text-sm font-semibold">{s.title}</p>}
                {editingIndex === i ? (
                  <AutoResizeTextarea
                    value={editDraft}
                    onChange={setEditDraft}
                    minHeightPx={100}
                    className="mt-2 w-full rounded-2xl bg-muted px-4 py-3 text-sm leading-relaxed outline-none ring-ring transition focus:ring-2"
                  />
                ) : (
                  <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{s.content}</p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {editingIndex === i ? (
                    <>
                      <Button onClick={() => saveEditDraft(i)}>Save edit</Button>
                      <Button variant="secondary" onClick={() => setEditingIndex(null)}>
                        Cancel
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button onClick={() => addOne(i)} disabled={savingIndex !== null || savingAll}>
                        {savingIndex === i ? "Adding…" : "Add to calendar"}
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() => startEdit(i)}
                        disabled={savingIndex !== null || savingAll}
                      >
                        Edit
                      </Button>
                      <Button variant="danger" onClick={() => discard(i)} disabled={savingIndex !== null || savingAll}>
                        Discard
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
