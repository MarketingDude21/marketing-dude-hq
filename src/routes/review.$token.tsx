import { isReelPost } from "@/lib/reel-kind";
import { EmailInlinePhoto } from "@/components/EmailInlinePhoto";
import { photosByLine } from "@/lib/email-photo-plan";
import { EmailPhotoCredit } from "@/components/EmailPhotoCredit";
import { LocalPhotoSearch } from "@/components/LocalPhotoSearch";
import type { LocalPhoto } from "@/lib/local-letter-photos";
import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ClientVideos } from "@/components/teleprompter/ClientVideos";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { SocialPostPerformancePanel } from "@/components/SocialPostPerformance";
import { socialPerformanceNeedsRefresh } from "@/lib/social-post-performance";
import {
  getPublicReviewAgent,
  listPublicReviewMonths,
  listPublicReviewPosts,
  refreshPublicReviewPostPerformance,
  approvePublicReviewPost,
  approveAllPublicReviewPending,
  updatePublicReviewPostContent,
  rewritePublicReviewPost,
  listPublicReviewMedia,
  setPublicReviewPostMedia,
  listPublicReviewDriveMedia,
  setPublicReviewDrivePhoto,
  getPublicReviewDriveThumbnails,
  addPublicReviewEmailPhotoFromLibrary,
  addPublicReviewEmailPhotoFromDrive,
  addPublicReviewEmailPhotoFromSearch,
  updatePublicReviewEmailPhotoInstructions,
  removePublicReviewEmailPhoto,
  addPublicReviewReelPhotoFromLibrary,
  addPublicReviewReelPhotoFromDrive,
  updatePublicReviewReelPhotoInstructions,
  removePublicReviewReelPhoto,
  searchPublicReviewEmailPhotos,
  getPublicReviewMonthlyPerformance,
  parseMonthLabel,
  type PostRow,
  type MediaRow,
  type DriveFile,
  type EmailPhoto,
  type ReelPhoto,
} from "@/lib/marketing";

// Public, unauthenticated review page — added 2026-09-22 per Mike: "it is
// not sending the file for the agent to review... this must be a public
// facing link that does not require login." Deliberately NOT the old app's
// review.html?agent=...&batch=... (a guessable URL that let anyone view AND
// edit any agent's content — the exact hole this whole native rewrite
// closed). Access here is "knows the unguessable token in the link," same
// trust model as media-upload.$token.tsx's public upload page, not "is
// logged in." An admin can invalidate a link at any time (regenerate it via
// getReviewLink/regenerateReviewLink in marketing.ts).
//
// RESTYLED (2026-09-29) per Mike, after seeing this next to the admin view:
// "The public review link looks terrible it should match the exact same
// view we see. There should not be any difference in the screen we're
// sharing." First pass matched the CARD's look (photo, styling) and the
// page's 2-column grouped layout, but deliberately kept the action set to
// Approve/Flag only — that scoping was called out explicitly as its own
// decision, not silently assumed.
//
// THAT SCOPING WAS THEN OVERRIDDEN, same day, per Mike's direct follow-up:
// "you're missing all the editing features... the UI should match exactly
// as it is in our admin view, where they can speak to it, they can have it
// rewrite it, the exact same features that we have to edit and add posts.
// They could change photos. They have the exact same interface. Let's not
// overthink it... everything on this review screen... should be identical.
// Every aspect of it." So this page's card (PublicPostCard below) is now a
// full twin of marketing.tsx's PostCard: direct text edit with mic
// dictation, AI "Rewrite in their voice," and a Change/Add photo picker
// (Media Library + Google Drive), not just Approve/Flag. Every write this
// page can make goes through a token-resolved twin of the matching
// authenticated function in marketing.ts (resolveAgentIdFromReviewToken in
// place of a Supabase session) — same feedback_history logging either way,
// so a client's own edit/rewrite/photo-change here feeds fetchLearnedFeedback
// exactly like a team member's would on the admin side.

export const Route = createFileRoute("/review/$token")({
  head: () => ({
    meta: [{ title: "Review your content — Your Marketing Dude" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: PublicReviewPage,
});

const CONTENT_TYPE_LABEL: Record<string, string> = {
  post: "Social post",
  email: "Email",
  video: "Video script",
  carousel: "Carousel",
};

// Same grouping the admin calendar view uses (marketing.tsx's CATEGORY_ORDER
// / CATEGORY_META / categorizePost / BatchSection) — duplicated here rather
// than imported since routes don't currently share a components module.
type ContentCategory = "post" | "canva" | "email" | "video" | "carousel";

const CATEGORY_ORDER: ContentCategory[] = ["post", "carousel", "canva", "email", "video"];

const CATEGORY_META: Record<ContentCategory, { label: string; icon: string; accent: string }> = {
  post: {
    label: "Posts",
    icon: "📝",
    accent: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
  canva: {
    label: "Reels",
    icon: "🎬",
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
  carousel: {
    label: "Carousels",
    icon: "🖼️",
    accent: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  },
};

function categorizePost(post: PostRow): ContentCategory {
  if (post.content_type === "email") return "email";
  if (post.content_type === "video") return "video";
  if (post.content_type === "carousel") return "carousel";
  // Same rule as the workspace, so a Reel sits under Reels on both.
  return isReelPost(post) ? "canva" : "post";
}

// Added 2026-12-02 per Mike: "it would be cool to have a monthly content
// calendar pop up so they can see visually whats being posted and
// when...our content calendar would show the monthly touches each month as
// they are scheduled." This is the view toggle next to "Approve All" below
// (PublicReviewPage) — the existing grouped list stays exactly as it is,
// this is an additional way to look at the SAME posts array, not a
// replacement. Deliberately built entirely from `posts` (already fetched for
// the list view) plus the one extra live performance call
// (getPublicReviewMonthlyPerformance) — no second posts-listing endpoint
// needed, per Mike's own pick to keep the scheduling side reading this app's
// own stored data rather than calling Upload-Post live for that part too.
const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// One post's own little colored chip on a calendar day — color follows the
// SAME status vocabulary this app already shows on the admin scheduling box
// (upload_post_status: "scheduled"/"posted"/"failed"/"cancelled"), so a
// client sees the identical colors/words an admin would, nothing new to
// learn.
const TOUCH_STATUS_STYLE: Record<string, { dot: string; label: string }> = {
  posted: { dot: "bg-emerald-500", label: "Posted" },
  scheduled: { dot: "bg-sky-500", label: "Scheduled" },
  failed: { dot: "bg-destructive", label: "Failed" },
  cancelled: { dot: "bg-muted-foreground/40", label: "Cancelled" },
};

type PerformanceData = {
  available: boolean;
  totalImpressions?: number | undefined;
  perPlatform?: Record<string, number> | undefined;
};

function MonthlyCalendarView({
  month,
  posts,
  performance,
}: {
  month: string;
  posts: PostRow[];
  performance: PerformanceData | null;
}) {
  const parsed = parseMonthLabel(month);

  // Every post that actually has a real scheduled/posted date, bucketed by
  // day-of-month (reading the UTC date straight off the stored ISO string —
  // "basic" per the scope this was built to, not trying to re-derive each
  // agent's own posting timezone here). Anything without a recognizable
  // date — never scheduled yet, or an email/video script Upload-Post never
  // touches — falls into `undated` below instead of being silently dropped.
  const byDay = new Map<number, PostRow[]>();
  const undated: PostRow[] = [];
  for (const p of posts) {
    const scheduledFor = p.metadata?.upload_post_scheduled_for ?? p.metadata?.upload_post_performance?.publishedAt;
    if (parsed && scheduledFor && typeof scheduledFor === "string") {
      const d = new Date(scheduledFor);
      if (!Number.isNaN(d.getTime()) && d.getUTCFullYear() === parsed.year && d.getUTCMonth() === parsed.monthIndex) {
        const day = d.getUTCDate();
        if (!byDay.has(day)) byDay.set(day, []);
        byDay.get(day)!.push(p);
        continue;
      }
    }
    undated.push(p);
  }

  if (!parsed) {
    return (
      <div className="mt-4 rounded-3xl border border-border bg-glass p-6 backdrop-blur-2xl">
        <p className="text-sm text-muted-foreground">
          This month's label isn't in a plain "Month Year" format, so a calendar grid can't be drawn for it — the list
          view above still shows everything.
        </p>
      </div>
    );
  }

  const { year, monthIndex } = parsed;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const firstWeekday = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const cells: (number | null)[] = [
    ...Array(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const today = new Date();
  const isCurrentMonth = today.getUTCFullYear() === year && today.getUTCMonth() === monthIndex;
  const todayDate = today.getUTCDate();

  return (
    <div className="mt-4 rounded-3xl border border-border bg-glass p-4 backdrop-blur-2xl sm:p-6">
      {performance?.available && (
        <div className="mb-4 rounded-2xl border border-primary/20 bg-primary/5 p-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">This month's performance</p>
          <p className="mt-1 text-sm text-foreground">
            {typeof performance.totalImpressions === "number" && (
              <>
                <span className="font-semibold">{performance.totalImpressions.toLocaleString()}</span> total impressions
                so far
              </>
            )}
          </p>
          {performance.perPlatform && Object.keys(performance.perPlatform).length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {Object.entries(performance.perPlatform).map(([platform, value]) => (
                <span key={platform}>
                  <span className="capitalize">{platform}</span>: {value.toLocaleString()}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {WEEKDAY_LABELS.map((w) => (
          <div key={w}>{w}</div>
        ))}
      </div>
      <div className="mt-1.5 grid grid-cols-7 gap-1.5">
        {cells.map((day, idx) => (
          <div
            key={idx}
            className={`min-h-[72px] rounded-xl border p-1.5 text-left ${
              day === null
                ? "border-transparent"
                : isCurrentMonth && day === todayDate
                  ? "border-primary bg-primary/10"
                  : "border-border/60 bg-background/40"
            }`}
          >
            {day !== null && (
              <>
                <p className="text-[11px] font-semibold text-muted-foreground">{day}</p>
                <div className="mt-1 space-y-1">
                  {(byDay.get(day) ?? []).map((p) => {
                    const status = p.metadata?.upload_post_status ?? undefined;
                    const style = (status && TOUCH_STATUS_STYLE[status]) || null;
                    const cat = categorizePost(p);
                    return (
                      <div
                        key={p.id}
                        title={`${style?.label ?? "Scheduled"} — ${p.title || CATEGORY_META[cat].label}`}
                        className="flex items-center gap-1 truncate rounded-md bg-background/70 px-1 py-0.5 text-[10px]"
                      >
                        <span aria-hidden="true">{CATEGORY_META[cat].icon}</span>
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${style?.dot ?? "bg-sky-500"}`} />
                        <span className="truncate">{p.title || CATEGORY_META[cat].label}</span>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      {undated.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Still being put together this month ({undated.length})
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {undated.map((p) => {
              const cat = categorizePost(p);
              return (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-background/60 px-2 py-0.5 text-[11px]"
                >
                  <span aria-hidden="true">{CATEGORY_META[cat].icon}</span>
                  {p.title || CATEGORY_META[cat].label}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// Same reliable cross-origin download pattern PostCard uses in
// marketing.tsx (a plain `download` attribute is unreliable cross-origin) —
// duplicated here rather than imported since routes don't currently share a
// components module.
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

// Below: Button / AutoResizeTextarea / MicButton (+ its small Speech
// Recognition helpers) are duplicated verbatim from marketing.tsx rather
// than imported, same reasoning as downloadRemoteFile above — this route
// doesn't share a components module with the admin app yet.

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

// Minimal ambient typing for the Web Speech API — it isn't in lib.dom.d.ts.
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

function isIOSDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function MicButton({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [supported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [listening, setListening] = useState(false);
  const [label, setLabel] = useState<string | null>(null);
  const recogRef = useRef<SpeechRecognitionLike | null>(null);
  const userStoppedRef = useRef(false);
  const deniedRef = useRef(false);
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    return () => {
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
    recog.continuous = !isIOSDevice();
    recog.interimResults = true;
    recog.lang = "en-US";
    let finalTranscript = "";

    recog.onstart = () => {
      setListening(true);
      deniedRef.current = false;
      finalTranscript = "";
      setLabel("Listening… tap to stop");
    };
    recog.onresult = (e: any) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalTranscript += e.results[i][0].transcript + " ";
        else interim += e.results[i][0].transcript;
      }
      onChange(baseText + finalTranscript + interim);
    };
    recog.onend = () => {
      setListening(false);
      baseText = baseText + finalTranscript;
      if (!userStoppedRef.current && !deniedRef.current) {
        attemptRestart(baseText, 0);
        return;
      }
      resetUI();
    };
    recog.onerror = (e: any) => {
      setListening(false);
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        deniedRef.current = true;
        userStoppedRef.current = true;
        resetUI("Mic access blocked — allow microphone access, or just type.");
        return;
      }
      if (e.error === "no-speech" || e.error === "aborted") return;
      if (e.error === "network") {
        resetUI("Network hiccup — tap to try again.");
        userStoppedRef.current = true;
        return;
      }
      resetUI("Error — please type instead.");
      userStoppedRef.current = true;
    };

    recogRef.current = recog;
    recog.start();
  }

  function toggle() {
    if (!supported) return;
    if (listening) {
      userStoppedRef.current = true;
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
    startInstance(valueRef.current);
  }

  if (!supported) return null;

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={toggle}
        title={listening ? "Tap to stop dictating" : "Tap to dictate"}
        className={`inline-flex h-7 w-7 items-center justify-center rounded-full border text-xs transition-colors ${
          listening
            ? "border-primary bg-primary text-primary-foreground animate-pulse"
            : "border-border text-muted-foreground hover:border-primary/50"
        }`}
      >
        🎤
      </button>
      {label && <span className="text-[11px] text-muted-foreground">{label}</span>}
    </span>
  );
}

// Public twin of admin's EmailPhotosPanel (marketing.tsx) — added 2026-09-29
// per Mike: the public review link had full edit/rewrite/photo parity for
// regular posts, but emails got no photo UI here at all. Same up-to-3-photo
// flow (Media Library / Google Drive / Stock Photos), each with its own
// publishing instructions, using the token-resolved public twins of the
// admin functions (addPublicReviewEmailPhotoFrom*, etc).
function PublicEmailContent({ content, photos }: { content: string; photos: EmailPhoto[] }) {
  const lines = content.split("\n");
  const images = photos.filter((photo) => photo.mediaType !== "video");
  const placed = photosByLine(lines, images);
  const placedIds = new Set([...placed.values()].flat().map((photo) => photo.id));
  const unplaced = images.filter((photo) => !placedIds.has(photo.id));
  return (
    <div className="text-sm leading-relaxed" data-testid="review-email-content">
      {lines.map((line, index) => (
        <div key={index}>
          {line.trim() ? (
            <p className="mb-1.5 whitespace-pre-wrap">{line}</p>
          ) : (
            <div className="h-2" aria-hidden="true" />
          )}
          {placed.get(index)?.map((photo) => <EmailInlinePhoto key={photo.id} photo={photo} />)}
        </div>
      ))}
      {unplaced.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold text-muted-foreground">Additional email photos</p>
          {unplaced.map((photo) => <EmailInlinePhoto key={photo.id} photo={photo} />)}
        </div>
      )}
    </div>
  );
}

function PublicEmailPhotosPanel({
  post,
  token,
  driveFolderId,
  onChanged,
}: {
  post: PostRow;
  token: string;
  driveFolderId: string | null;
  onChanged: () => void;
}) {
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
  // Mirrors admin's EmailPhotosPanel fix (2026-09-30) — a plain <img> with
  // no onError just renders blank for a Library photo the browser can't
  // decode (almost always an iPhone HEIC upload), even though it's a real,
  // working photo underneath.
  const [failedLibraryThumbs, setFailedLibraryThumbs] = useState<Set<string>>(new Set());

  // Authenticated thumbnails for photos ALREADY ATTACHED to this email —
  // mirrors admin's EmailPhotosPanel (marketing.tsx) and PublicPostCard's
  // own version of this same fix, just below. Added 2026-09-29.
  useEffect(() => {
    const ids = photos.filter((p) => p.source === "drive" && p.driveFileId).map((p) => p.driveFileId as string);
    const missing = ids.filter((id) => driveThumbs[id] === undefined);
    if (!missing.length) return;
    getPublicReviewDriveThumbnails({ data: { token, fileIds: missing } })
      .then((res) => setDriveThumbs((cur) => ({ ...cur, ...res.thumbnails })))
      .catch(() => {
        /* leave unset — falls back to the raw hotlink below */
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, photos.map((p) => p.driveFileId).join(",")]);

  // WIDENED 2026-09-29 per Mike: "grey out photos that are already be used
  // or selected so everyone knows. This applies across board no matter who
  // is logged in" — listPublicReviewMedia now returns every status (was
  // "available" only), and the Drive call below passes status "all", so
  // used photos can show greyed out here too, same as admin.
  async function openPicker() {
    setPickerOpen(true);
    setPickerTab("library");
    setError(null);
    setMediaError(null);
    try {
      setMediaOptions(await listPublicReviewMedia({ data: { token } }));
    } catch (e) {
      setMediaError(e instanceof Error ? e.message : String(e));
    }
  }

  async function openDriveTab() {
    setPickerTab("drive");
    try {
      const res = await listPublicReviewDriveMedia({ data: { token, status: "all" } });
      setDriveOptions(res.files);
      setDriveOptionsError(null);
      if (res.files.length) {
        getPublicReviewDriveThumbnails({ data: { token, fileIds: res.files.map((f) => f.id) } })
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
      await addPublicReviewEmailPhotoFromLibrary({ data: { token, postId: post.id, mediaId } });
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
      await addPublicReviewEmailPhotoFromDrive({
        data: { token, postId: post.id, driveFileId: file.id, thumbnailUrl: file.thumbnailUrl },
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
      await addPublicReviewEmailPhotoFromSearch({
        data: {
          token,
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
      await removePublicReviewEmailPhoto({ data: { token, postId: post.id, photoId } });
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
      await updatePublicReviewEmailPhotoInstructions({
        data: { token, postId: post.id, photoId, publishingInstructions: value },
      });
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
        </div>
      )}

      {photos.length > 0 && (
        <div className="mb-3 grid gap-3 sm:grid-cols-3">
          {photos.map((p) => {
            const displayUrl = p.driveFileId ? (driveThumbs[p.driveFileId] ?? p.url) : p.url;
            // A web photo's own site can start refusing to show it, so every
            // photo here reports a failed load, not only Drive ones.
            const failKey = p.driveFileId ?? p.id;
            const thisPhotoFailed = failedDriveThumbs.has(failKey);
            return (
              <div key={p.id} className="rounded-2xl border border-border bg-muted p-2">
                <div className="overflow-hidden rounded-xl border border-border">
                  {p.mediaType === "video" ? (
                    <video src={p.url} controls className="aspect-square w-full object-contain" />
                  ) : thisPhotoFailed ? (
                    <div className="flex aspect-square w-full flex-col items-center justify-center gap-1 p-2 text-center text-[10px] text-muted-foreground">
                      <span>
                        {p.driveFileId
                          ? "Couldn't load this photo from Drive"
                          : "This photo no longer opens, so it is left out of the email. Remove it and add another."}
                      </span>
                    </div>
                  ) : (
                    <img
                      src={displayUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="aspect-square w-full object-contain"
                      onError={() => setFailedDriveThumbs((s) => new Set(s).add(failKey))}
                    />
                  )}
                </div>
                <p className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                  {p.source === "library" ? "Media Library" : p.source === "drive" ? "Google Drive" : p.source === "commons" ? "Free local photo" : p.source === "web" ? "Web photo · check rights" : "Stock photo"}
                </p>
                <EmailPhotoCredit photo={p} />
                <textarea
                  value={drafts[p.id] ?? p.publishingInstructions}
                  onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
                  onBlur={() => saveInstructions(p.id)}
                  placeholder="Publishing instructions (optional)"
                  className="mt-2 min-h-[50px] w-full rounded-lg border border-border bg-glass px-2 py-1.5 text-xs outline-none"
                  disabled={busy}
                />
                <div className="mt-1 flex items-center justify-between gap-2">
                  {p.url && (
                    <button
                      onClick={() =>
                        downloadRemoteFile(
                          displayUrl ?? p.url!,
                          displayUrl?.startsWith("data:") ? "photo.jpg" : p.url!.split("/").pop() || `${p.id}`,
                        )
                      }
                      className="text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:underline"
                    >
                      ⬇ Download
                    </button>
                  )}
                  <button
                    onClick={() => removePhoto(p.id)}
                    disabled={busy}
                    className="text-[11px] font-semibold text-destructive hover:underline disabled:opacity-50"
                  >
                    Remove photo
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {error && <p className="mb-2 text-xs text-destructive">{error}</p>}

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
                the photos" — mirrors admin's EmailPhotosPanel (2026-09-29). */}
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
                  <p className="text-xs text-destructive">Couldn't load the photo library — {mediaError}</p>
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
                <p className="text-xs text-muted-foreground">No photos or videos for this agent yet.</p>
              )}
              {mediaOptions !== null && mediaOptions.length > 0 && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {/* Greyed out for "used" or "already one of this email's
                      photos" — per Mike: "grey out photos that are already
                      be used or selected so everyone knows... applies
                      across board no matter who is logged in" (2026-09-29). */}
                  {mediaOptions.map((m) => {
                    const isUsed = m.status === "used";
                    const isSelected = photos.some((p) => p.source === "library" && p.url === m.url);
                    const badge = isSelected ? "Added" : isUsed ? "Used" : null;
                    const failed = failedLibraryThumbs.has(m.id);
                    return (
                      <button
                        key={m.id}
                        onClick={() => addFromLibrary(m.id)}
                        disabled={busy}
                        className={`relative overflow-hidden rounded-xl border transition-colors disabled:opacity-50 ${
                          isSelected
                            ? "border-primary"
                            : isUsed
                              ? "border-border opacity-50 hover:opacity-80"
                              : "border-border hover:border-primary"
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
                  <p className="text-xs text-destructive">{driveOptionsError}</p>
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
              search={(query) => searchPublicReviewEmailPhotos({ data: { token, postId: post.id, query } })}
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

// Public twin of admin's ReelPhotosPanel (marketing.tsx) — added 2026-09-30
// per Mike: "Canva posts should have ability to add multiple posts to it
// since it's a reel." Same up-to-6-photo flow (Media Library / Google
// Drive only — no Stock Photos, per Mike's decision to keep Unsplash
// email-only), using the token-resolved public twins of the admin
// functions (addPublicReviewReelPhotoFrom*, etc).
function PublicReelPhotosPanel({
  post,
  token,
  driveFolderId,
  onChanged,
}: {
  post: PostRow;
  token: string;
  driveFolderId: string | null;
  onChanged: () => void;
}) {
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

  useEffect(() => {
    const ids = photos.filter((p) => p.source === "drive" && p.driveFileId).map((p) => p.driveFileId as string);
    const missing = ids.filter((id) => driveThumbs[id] === undefined);
    if (!missing.length) return;
    getPublicReviewDriveThumbnails({ data: { token, fileIds: missing } })
      .then((res) => setDriveThumbs((cur) => ({ ...cur, ...res.thumbnails })))
      .catch(() => {
        /* leave unset — falls back to the raw hotlink below */
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, photos.map((p) => p.driveFileId).join(",")]);

  async function openPicker() {
    setPickerOpen(true);
    setPickerTab("library");
    setError(null);
    setMediaError(null);
    try {
      setMediaOptions(await listPublicReviewMedia({ data: { token } }));
    } catch (e) {
      setMediaError(e instanceof Error ? e.message : String(e));
    }
  }

  async function openDriveTab() {
    setPickerTab("drive");
    try {
      const res = await listPublicReviewDriveMedia({ data: { token, status: "all" } });
      setDriveOptions(res.files);
      setDriveOptionsError(null);
      if (res.files.length) {
        getPublicReviewDriveThumbnails({ data: { token, fileIds: res.files.map((f) => f.id) } })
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
      await addPublicReviewReelPhotoFromLibrary({ data: { token, postId: post.id, mediaId } });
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
      await addPublicReviewReelPhotoFromDrive({
        data: { token, postId: post.id, driveFileId: file.id, thumbnailUrl: file.thumbnailUrl },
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
      await removePublicReviewReelPhoto({ data: { token, postId: post.id, photoId } });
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
      await updatePublicReviewReelPhotoInstructions({
        data: { token, postId: post.id, photoId, publishingInstructions: value },
      });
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
      await setPublicReviewPostMedia({ data: { token, postId: post.id, mediaId: null } });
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
          {photos.map((p) => {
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
                <div className="mt-1 flex items-center justify-between gap-2">
                  {p.url && (
                    <button
                      onClick={() =>
                        downloadRemoteFile(
                          displayUrl ?? p.url!,
                          displayUrl?.startsWith("data:") ? "photo.jpg" : p.url!.split("/").pop() || `${p.id}`,
                        )
                      }
                      className="text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:underline"
                    >
                      ⬇ Download
                    </button>
                  )}
                  <button
                    onClick={() => removePhoto(p.id)}
                    disabled={busy}
                    className="text-[11px] font-semibold text-destructive hover:underline disabled:opacity-50"
                  >
                    Remove photo
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {error && <p className="mb-2 text-xs text-destructive">{error}</p>}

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
                  <p className="text-xs text-destructive">Couldn't load the photo library — {mediaError}</p>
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
                <p className="text-xs text-muted-foreground">No photos or videos for this agent yet.</p>
              )}
              {mediaOptions !== null && mediaOptions.length > 0 && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {mediaOptions.map((m) => {
                    const isUsed = m.status === "used";
                    const isSelected = photos.some((p) => p.source === "library" && p.url === m.url);
                    const badge = isSelected ? "Added" : isUsed ? "Used" : null;
                    const failed = failedLibraryThumbs.has(m.id);
                    return (
                      <button
                        key={m.id}
                        onClick={() => addFromLibrary(m.id)}
                        disabled={busy}
                        className={`relative overflow-hidden rounded-xl border transition-colors disabled:opacity-50 ${
                          isSelected
                            ? "border-primary"
                            : isUsed
                              ? "border-border opacity-50 hover:opacity-80"
                              : "border-border hover:border-primary"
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
                  <p className="text-xs text-destructive">{driveOptionsError}</p>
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

function PublicPostResults({
  token,
  post,
  onChanged,
}: {
  token: string;
  post: PostRow;
  onChanged: (postId: string) => void;
}) {
  const refreshFn = useServerFn(refreshPublicReviewPostPerformance);
  const [message, setMessage] = useState<string | null>(null);
  const autoAttempted = useRef(false);
  const { mutate, isPending } = useMutation({
    mutationFn: refreshFn,
    onSuccess: (result) => {
      setMessage(result.message);
      // Partial platform results and the attempt timestamp are saved too.
      onChanged(post.id);
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : String(error)),
  });
  const shouldAutoRefresh = socialPerformanceNeedsRefresh(post.metadata);
  useEffect(() => {
    if (autoAttempted.current || !shouldAutoRefresh) return;
    autoAttempted.current = true;
    mutate({ data: { token, postId: post.id } });
  }, [post.id, shouldAutoRefresh, token, mutate]);

  return (
    <SocialPostPerformancePanel
      performance={post.metadata?.upload_post_performance}
      refreshing={isPending}
      error={message}
      onRefresh={() => mutate({ data: { token, postId: post.id } })}
    />
  );
}

function PublicPostCard({
  post,
  token,
  driveFolderId,
  onChanged,
}: {
  post: PostRow;
  token: string;
  driveFolderId: string | null;
  // No status arg means "something changed, refetch" without claiming a
  // particular status (a direct edit, rewrite, or photo swap) — the parent
  // does a full refetch either way, since those can change content/metadata
  // that a status-only patch would miss.
  onChanged: (postId: string, status?: string) => void;
}) {
  const [draft, setDraft] = useState(post.content);
  const [editorOpen, setEditorOpen] = useState(false);
  const editorPanelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!editorOpen) return;
    const frame = requestAnimationFrame(() => {
      editorPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [editorOpen]);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [rewriting, setRewriting] = useState(false);
  // Change/Add photo picker — Media Library + Google Drive, same as
  // PostCard's. No Stock Photos tab here either, matching the admin post
  // picker (Unsplash stays email-only there too).
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<"library" | "drive">("library");
  const [mediaOptions, setMediaOptions] = useState<MediaRow[] | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [driveOptions, setDriveOptions] = useState<DriveFile[] | null>(null);
  const [driveOptionsError, setDriveOptionsError] = useState<string | null>(null);
  const [driveThumbs, setDriveThumbs] = useState<Record<string, string | null>>({});
  const [failedDriveThumbs, setFailedDriveThumbs] = useState<Set<string>>(new Set());
  // Mirrors admin's PostCard fix (2026-09-30) — see PublicEmailPhotosPanel's
  // matching comment above.
  const [failedLibraryThumbs, setFailedLibraryThumbs] = useState<Set<string>>(new Set());

  useEffect(() => {
    setDraft(post.content);
  }, [post.content]);

  // Authenticated thumbnail for the photo ALREADY ATTACHED to this post —
  // mirrors the same fix in admin's PostCard (marketing.tsx). Without this,
  // a Drive-sourced photo's main image on the public review page renders
  // from the raw drive.google.com hotlink, which 403s now that folders are
  // privately shared with one OAuth account instead of "anyone with the
  // link" — added 2026-09-29.
  useEffect(() => {
    const fileId = post.metadata?.drive_file_id;
    if (!fileId || driveThumbs[fileId] !== undefined) return;
    getPublicReviewDriveThumbnails({ data: { token, fileIds: [fileId] } })
      .then((res) => setDriveThumbs((cur) => ({ ...cur, ...res.thumbnails })))
      .catch(() => {
        /* leave it unset — falls back to the raw hotlink below */
      });
  }, [post.metadata?.drive_file_id, token]);

  async function approve() {
    setBusy(true);
    setSaveError(null);
    try {
      await approvePublicReviewPost({ data: { token, postId: post.id } });
      onChanged(post.id, "approved");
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
      await updatePublicReviewPostContent({ data: { token, postId: post.id, content: draft } });
      // Deliberately leave the panel open, same as the admin's Edit /
      // Feedback panel — saving a direct edit doesn't have to end the visit.
      onChanged(post.id);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  // MERGED 2026-09-29 per Mike: "The rewrite in their voice and submit
  // feedback button should be combined. When they submit feedback it
  // should rewrite in their voice, as well." Mirrors the same merge in
  // admin's PostCard (marketing.tsx) — rewritePublicReviewPost already
  // logs the feedback text as part of doing the rewrite, so a separate
  // flag-only submission had nothing left to add on its own.
  // REWORKED 2026-09-30 per Mike: "once I submit feedback, it should all
  // close and be good to go automatically" — mirrors the same change in
  // admin's PostCard (marketing.tsx). A successful rewrite closes the whole
  // panel immediately; a failure leaves it open with the feedback still
  // typed in and a visible error so retrying is just hitting submit again.
  async function submitFeedback() {
    const feedback = notes.trim();
    if (!feedback) {
      setSaveError("Tell us what to fix first.");
      return;
    }
    setRewriting(true);
    setSaveError(null);
    try {
      await rewritePublicReviewPost({ data: { token, postId: post.id, feedback } });
      setNotes("");
      setEditorOpen(false);
      onChanged(post.id);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setRewriting(false);
    }
  }

  // Fixed 2026-09-29, same bug as admin's PostCard: this used to fetch once
  // ever and blank the list to [] (indistinguishable from "really empty")
  // on any failure, never retrying. Now always refetches on open and keeps
  // whatever was already loaded on screen if a refresh fails.
  async function openPicker() {
    setPickerOpen(true);
    setPickerTab("library");
    setMediaError(null);
    try {
      const list = await listPublicReviewMedia({ data: { token } });
      setMediaOptions(list);
    } catch (e) {
      setMediaError(e instanceof Error ? e.message : String(e));
    }
  }

  async function pickMedia(mediaId: string | null) {
    setMediaBusy(true);
    setSaveError(null);
    try {
      await setPublicReviewPostMedia({ data: { token, postId: post.id, mediaId } });
      setPickerOpen(false);
      onChanged(post.id);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setMediaBusy(false);
    }
  }

  // Same always-refetch fix, plus fetches real (authenticated) Drive
  // thumbnails — see getDriveThumbnails' comment in marketing.ts for why the
  // raw drive.google.com hotlink was showing as an empty/broken image slot.
  // status "all" (2026-09-29) so used files come back too, to grey out
  // instead of hide — per Mike's "grey out ... already used or selected."
  async function openDriveTab() {
    setPickerTab("drive");
    try {
      const res = await listPublicReviewDriveMedia({ data: { token, status: "all" } });
      setDriveOptions(res.files);
      setDriveOptionsError(null);
      if (res.files.length) {
        getPublicReviewDriveThumbnails({ data: { token, fileIds: res.files.map((f) => f.id) } })
          .then((r) => setDriveThumbs((prev) => ({ ...prev, ...r.thumbnails })))
          .catch(() => {});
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
      await setPublicReviewDrivePhoto({
        data: { token, postId: post.id, driveFileId: file.id, thumbnailUrl: file.thumbnailUrl },
      });
      setPickerOpen(false);
      onChanged(post.id);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setMediaBusy(false);
    }
  }

  const statusStyles =
    post.status === "approved"
      ? "bg-[color-mix(in_oklab,var(--color-primary)_14%,transparent)] text-primary"
      : post.status === "flagged"
        ? "bg-destructive/10 text-destructive"
        : "bg-muted text-muted-foreground";
  const statusLabel =
    post.status === "approved" ? "Approved" : post.status === "flagged" ? "Flagged" : "Pending review";
  const typeLabel = isReelPost(post) ? "Reel" : (CONTENT_TYPE_LABEL[post.content_type] ?? post.content_type);
  // A Reel is a content_type "post" row with a canva_link — mirrors admin's
  // PostCard (marketing.tsx). Added 2026-09-30 per Mike: "Canva posts should
  // have ability to add multiple posts to it since it's a reel."
  const isReel = post.content_type === "post" && !!post.metadata?.canva_link;
  const photoUrl = post.metadata?.media_url || post.metadata?.drive_thumbnail_url || null;
  const carouselSlides = (post.metadata?.carousel_slides ?? []).filter((s) => s.imageUrl);
  const driveFileId = post.metadata?.drive_file_id;
  const mainPhotoFailed = !!driveFileId && failedDriveThumbs.has(driveFileId);
  const displayPhotoUrl = driveFileId ? (driveThumbs[driveFileId] ?? photoUrl) : photoUrl;

  return (
    <div className="rounded-3xl border border-border bg-glass p-6 backdrop-blur-2xl">
      <div className="flex w-full items-center justify-between gap-3 text-left">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {typeLabel}
            {post.platform ? ` · ${post.platform}` : ""}
            {post.month ? ` · ${post.month}` : ""}
          </p>
          {post.title && <h3 className="mt-1 font-display text-base font-semibold">{post.title}</h3>}
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${statusStyles}`}>{statusLabel}</span>
      </div>

      {(post.metadata?.upload_post_status === "posted" || socialPerformanceNeedsRefresh(post.metadata)) && (
        <div className="mt-4">
          <PublicPostResults token={token} post={post} onChanged={onChanged} />
        </div>
      )}

      <div className="mt-4 border-t border-border pt-4">
        {/* Photo + its own controls together as one block, matching admin's
              PostCard (2026-09-29) — "look at the photo and either change it
              or give feedback," not a photo up top and a Change-photo button
              buried in an unrelated row below the caption. */}
        {isReel && (
          <PublicReelPhotosPanel
            post={post}
            token={token}
            driveFolderId={driveFolderId}
            onChanged={() => onChanged(post.id)}
          />
        )}
        {/* A carousel keeps its pictures in carousel_slides, not media_url, so
            it needs its own strip or the card shows no images at all. */}
        {post.content_type === "carousel" && carouselSlides.length > 0 && (
          <div className="mb-3">
            <div className="flex gap-3 overflow-x-auto pb-1">
              {carouselSlides.map((slide, i) => (
                <div key={slide.imageUrl} className="w-44 shrink-0 overflow-hidden rounded-xl border border-border bg-muted">
                  <a href={slide.imageUrl} target="_blank" rel="noreferrer">
                    <img
                      src={slide.imageUrl}
                      alt={`Slide ${i + 1}`}
                      loading="lazy"
                      width={400}
                      height={500}
                      className="aspect-[4/5] w-full object-contain"
                    />
                  </a>
                  <button
                    onClick={() => downloadRemoteFile(slide.imageUrl, `carousel-slide-${i + 1}.jpg`)}
                    className="w-full border-t border-border bg-glass py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                  >
                    ⬇ Slide {i + 1}
                  </button>
                </div>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {carouselSlides.length} slides · swipe sideways to see them all, tap one to open it full size.
            </p>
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
                      displayPhotoUrl?.startsWith("data:") ? "photo.jpg" : photoUrl.split("/").pop() || "photo",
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
            </div>

            {/* RELOCATED 2026-09-30 — Mike: "when you click change photos,
                all the photos in that tab needs to open up directly beneath
                that button. Otherwise, people will get lost." Mirrors the
                identical fix in admin's PostCard (marketing.tsx). Drops the
                redundant `post.content_type === "post" &&` prefix since this
                is already nested inside that same conditional. */}
            {pickerOpen && (
              <div className="mt-3 rounded-2xl border border-border bg-background/40 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold">Which photo do you want to use?</p>
                  {/* Upgraded from a small muted text link to a real Button —
                      mirrors admin's PostCard (2026-09-29). */}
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
                        <p className="text-xs text-destructive">Couldn't load the photo library — {mediaError}</p>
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
                      <p className="text-xs text-muted-foreground">No photos or videos for this agent yet.</p>
                    )}
                    {mediaOptions !== null && mediaOptions.length > 0 && (
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {/* Greyed out for "used" or "already the current photo
                            on this post" — per Mike: "grey out photos that are
                            already be used or selected so everyone knows...
                            applies across board no matter who is logged in"
                            (2026-09-29). */}
                        {mediaOptions.map((m) => {
                          const isUsed = m.status === "used";
                          const isSelected = m.id === post.metadata?.media_id;
                          const badge = isSelected ? "Current" : isUsed ? "Used" : null;
                          const failed = failedLibraryThumbs.has(m.id);
                          return (
                            <button
                              key={m.id}
                              onClick={() => pickMedia(m.id)}
                              disabled={mediaBusy}
                              className={`relative overflow-hidden rounded-xl border transition-colors disabled:opacity-50 ${
                                isSelected
                                  ? "border-primary"
                                  : isUsed
                                    ? "border-border opacity-50 hover:opacity-80"
                                    : "border-border hover:border-primary"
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
                        <p className="text-xs text-destructive">{driveOptionsError}</p>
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
        {post.content_type === "email" ? (
          <PublicEmailContent content={post.content} photos={post.metadata?.email_photos ?? []} />
        ) : (
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{post.content}</p>
        )}

        {post.content_type === "email" && (
          <details className="mt-4 rounded-xl border border-border p-3">
            <summary className="cursor-pointer text-sm font-semibold">Manage email photos</summary>
            <div className="mt-3">
              <PublicEmailPhotosPanel
                post={post}
                token={token}
                driveFolderId={driveFolderId}
                onChanged={() => onChanged(post.id)}
              />
            </div>
          </details>
        )}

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
            {post.metadata?.canva_instructions && (
              <div className="mt-2 text-xs text-muted-foreground">
                <p className="mb-1 font-semibold">🎨 Instructions for this template</p>
                <p className="whitespace-pre-wrap">{post.metadata.canva_instructions}</p>
              </div>
            )}
          </>
        )}

        {saveError && <p className="mt-2 text-xs text-destructive">{saveError}</p>}

        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={approve} disabled={busy || post.status === "approved"}>
            {post.status === "approved" ? "Approved" : "Approve"}
          </Button>
          {/* Relabels to "Close" while open — mirrors the same fix in
              admin's PostCard (marketing.tsx), per Mike: "The edit/feedback
              button should change to close once selected." Replaces the
              separate "Done" button that used to live at the bottom of the
              panel (2026-09-29). */}
          <Button
            variant="secondary"
            onClick={() => {
              if (editorOpen) {
                setDraft(post.content);
                setNotes("");
              }
              setEditorOpen((v) => !v);
            }}
            disabled={busy}
          >
            {editorOpen ? "Close" : "Edit / Feedback"}
          </Button>
          {/* Phone teleprompter for this script (review.$token_.record.tsx). */}
          {post.content_type === "video" && (
            <Link
              to="/review/$token/record"
              params={{ token }}
              search={{ post: post.id }}
              className="rounded-full border border-border bg-glass px-5 py-2 text-sm font-semibold transition-all hover:bg-secondary"
            >
              🎥 Record
            </Link>
          )}
        </div>

        {editorOpen && (
          <div ref={editorPanelRef} className="mt-4 scroll-mt-4 space-y-4 rounded-2xl border border-border bg-background/40 p-4">
            {/* Direct edit — on top, same layout as admin's Edit / Feedback
                panel. Mic dropped here 2026-09-30 per Mike: "we do not need
                a microphone above edit directly because they're just going
                to change the text themselves" — applies everywhere this
                panel appears (admin, public review link). */}
            <div>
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

            {/* AI feedback — same rewrite/flag flow PostCard offers.
                REWORKED 2026-09-30 per Mike: "this needs to feel and act
                just like ChatGPT or Claude... once I submit feedback, it
                should all close and be good to go automatically." Enter
                submits (Shift+Enter for a new line), and a successful
                submit now closes the whole panel immediately instead of
                leaving it open with a "You asked / Result" transcript. */}
            <div className="border-t border-border pt-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Or tell us what to change
                </p>
                <MicButton value={notes} onChange={setNotes} />
              </div>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    submitFeedback();
                  }
                }}
                placeholder="What is off? Too formal, I never say this, make it shorter…"
                className="mt-2 min-h-[80px] w-full rounded-2xl bg-muted px-4 py-3 text-sm outline-none ring-ring transition focus:ring-2"
              />
              <div className="mt-3 flex flex-wrap gap-2">
                <Button onClick={submitFeedback} disabled={busy || rewriting || !notes.trim()}>
                  {rewriting ? "Submitting…" : "Submit feedback →"}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function PublicReviewPage() {
  const token = Route.useParams().token;
  const [agentName, setAgentName] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [months, setMonths] = useState<string[] | null>(null);
  const [month, setMonth] = useState<string>("");
  const [posts, setPosts] = useState<PostRow[] | null>(null);
  const [confirmNote, setConfirmNote] = useState<string | null>(null);
  // For the Change/Add photo picker's Google Drive tab — same role
  // agentDriveFolderId plays in the admin's MonthWorkspace.
  const [driveFolderId, setDriveFolderId] = useState<string | null>(null);
  // "Approve All" button state — added 2026-09-30 per Mike: "On the client
  // facing links need an approval all button on the top of tis screen as
  // well at the very bottom."
  const [approvingAll, setApprovingAll] = useState(false);
  const [approveAllError, setApproveAllError] = useState<string | null>(null);
  // "Monthly Calendar" view toggle, added 2026-12-02 per Mike's "it would be
  // cool to have a monthly content calendar pop up so they can see visually
  // whats being posted and when." Defaults to the list view that's always
  // been here — this is an additional way to look at it, not a replacement,
  // so nothing changes for anyone who never clicks the toggle.
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");
  const [performance, setPerformance] = useState<PerformanceData | null>(null);

  useEffect(() => {
    getPublicReviewAgent({ data: { token } })
      .then((r) => setAgentName(r.agentName))
      .catch((e) => setLinkError(e instanceof Error ? e.message : String(e)));
    listPublicReviewMonths({ data: { token } })
      .then((r) => {
        setMonths(r.months);
        if (r.months.length) setMonth(r.months[0]!);
      })
      .catch(() => setMonths([]));
    // Drive is only a link out now; the picker uses the Media Library.
    setDriveFolderId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (!month) return;
    setPosts(null);
    listPublicReviewPosts({ data: { token, month } })
      .then((p) => setPosts(p))
      .catch((e) => setLinkError(e instanceof Error ? e.message : String(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, month]);

  // Live performance pull for the Monthly Calendar view — added 2026-12-02,
  // see getPublicReviewMonthlyPerformance in marketing.ts for why this is
  // the one piece that can't just read this app's own stored data. Fetched
  // alongside the posts above (not gated on viewMode) so switching to
  // Calendar view doesn't show a loading flicker the first time it's
  // opened; failing or "not available" just leaves performance null, which
  // MonthlyCalendarView already treats as "don't show that strip."
  useEffect(() => {
    if (!month) return;
    setPerformance(null);
    getPublicReviewMonthlyPerformance({ data: { token, month } })
      .then((r) => setPerformance(r))
      .catch(() => setPerformance(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, month]);

  function handleChanged(_postId: string, status?: string) {
    // Full refetch rather than patching one field locally — a direct edit,
    // AI rewrite, or photo swap changes content/metadata, not just status,
    // so a status-only patch (the old Approve/Flag-only version) would
    // leave a stale card on screen after those actions. Mirrors the admin's
    // onChanged={loadPosts} pattern.
    if (month) {
      listPublicReviewPosts({ data: { token, month } })
        .then((p) => setPosts(p))
        .catch((e) => setLinkError(e instanceof Error ? e.message : String(e)));
    }
    if (status === "approved") setConfirmNote("Approved — thanks!");
    else if (status === "flagged") setConfirmNote("Flag sent — we'll take a look.");
    else setConfirmNote(null);
  }

  const pendingCount = (posts ?? []).filter((p) => p.status !== "approved").length;
  const allApproved = (posts ?? []).length > 0 && pendingCount === 0;

  // Approves everything still pending for the month currently on screen —
  // same "harmless no-op on an already-approved post" behavior the admin
  // side's Approve All already relies on, so clicking this again after
  // everything's approved (before the button disables itself) can't cause
  // any harm.
  async function approveAll() {
    if (!month) return;
    setApprovingAll(true);
    setApproveAllError(null);
    try {
      await approveAllPublicReviewPending({ data: { token, month } });
      const p = await listPublicReviewPosts({ data: { token, month } });
      setPosts(p);
      setConfirmNote("Approved — thanks!");
    } catch (e) {
      setApproveAllError(e instanceof Error ? e.message : String(e));
    } finally {
      setApprovingAll(false);
    }
  }

  return (
    <div className="min-h-screen bg-background px-4 py-10">
      {/* max-w-7xl matches AppShell's own content width (the admin app's
          <main> wrapper) so this page isn't artificially narrower than the
          admin view it's supposed to be identical to. */}
      <div className="mx-auto w-full max-w-7xl">
        <h1 className="font-display text-xl font-semibold">Review your content</h1>

        {linkError && <p className="mt-3 text-sm text-destructive">{linkError}</p>}

        {!linkError && !agentName && <p className="mt-3 text-sm text-muted-foreground">Loading…</p>}

        {!linkError && agentName && (
          <>
            <p className="mt-1 text-sm text-muted-foreground">
              Hey <span className="font-semibold text-foreground">{agentName}</span> — take a look below. Approve what
              sounds like you, edit it directly, or tell us what to change. No account needed.
            </p>

            {/* Finished video edits an admin approved for this client. Shows
                nothing until there is one. */}
            <ClientVideos token={token} />

            {months && months.length > 1 && (
              <div className="mt-4 flex items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Month</span>
                <select
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="rounded-xl border border-border bg-glass px-3 py-1.5 text-sm outline-none"
                >
                  {months.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Added 2026-12-02 — see MonthlyCalendarView above. Only shown
                once there's a month to actually look at; defaults to List so
                nothing about the page changes for anyone who doesn't click
                it. */}
            {month && (
              <div className="mt-3 inline-flex rounded-full border border-border bg-glass p-0.5 text-xs font-semibold">
                <button
                  onClick={() => setViewMode("list")}
                  className={`rounded-full px-3 py-1 transition-colors ${
                    viewMode === "list" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                  }`}
                >
                  List
                </button>
                <button
                  onClick={() => setViewMode("calendar")}
                  className={`rounded-full px-3 py-1 transition-colors ${
                    viewMode === "calendar" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                  }`}
                >
                  Monthly Calendar
                </button>
              </div>
            )}

            {posts !== null && posts.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Button onClick={approveAll} disabled={approvingAll || allApproved}>
                  {approvingAll ? "Approving…" : allApproved ? "Approved" : "Approve All"}
                </Button>
                {approveAllError && <p className="text-xs text-destructive">{approveAllError}</p>}
              </div>
            )}

            {confirmNote && <p className="mt-4 text-sm font-semibold text-primary">{confirmNote}</p>}

            {viewMode === "calendar" && month && posts !== null && (
              <MonthlyCalendarView month={month} posts={posts} performance={performance} />
            )}

            <div className={`mt-4 space-y-6 ${viewMode === "calendar" ? "hidden" : ""}`}>
              {months !== null && months.length === 0 && (
                <div className="rounded-3xl border border-border bg-glass p-6 backdrop-blur-2xl">
                  <p className="text-sm text-muted-foreground">Nothing here to review yet.</p>
                </div>
              )}
              {posts === null && months && months.length > 0 && (
                <p className="text-sm text-muted-foreground">Loading…</p>
              )}
              {posts !== null &&
                CATEGORY_ORDER.map((cat) => {
                  const group = posts.filter((p) => categorizePost(p) === cat);
                  if (!group.length) return null;
                  const meta = CATEGORY_META[cat];
                  return (
                    <div key={cat}>
                      <div
                        className={`mb-3 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-wider ${meta.accent}`}
                      >
                        <span aria-hidden="true">{meta.icon}</span>
                        <span>{meta.label}</span>
                        <span className="rounded-full bg-background/70 px-1.5 py-0.5 text-[10px] font-bold">
                          {group.length}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        {group.map((p) => (
                          <PublicPostCard
                            key={p.id}
                            post={p}
                            token={token}
                            driveFolderId={driveFolderId}
                            onChanged={handleChanged}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
            </div>

            {posts !== null && posts.length > 0 && (
              <>
                <p className="mt-4 text-xs text-muted-foreground">
                  {pendingCount > 0
                    ? `${pendingCount} still need a look.`
                    : "Everything here is approved — thanks for reviewing!"}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <Button onClick={approveAll} disabled={approvingAll || allApproved}>
                    {approvingAll ? "Approving…" : allApproved ? "Approved" : "Approve All"}
                  </Button>
                  {approveAllError && <p className="text-xs text-destructive">{approveAllError}</p>}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
