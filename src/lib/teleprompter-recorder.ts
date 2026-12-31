// Browser-facing choices for the record screen, written as plain functions
// of their inputs so they can be checked without a camera.

// Safari (and every browser on an iPhone or iPad, which all use Safari's
// engine) records MP4 (H.264/AAC). Chrome, Edge, Firefox and Android record
// WebM. Chrome can also be asked for MP4, but takes recorded that way from a
// 1080p webcam played back black, so it is only a last resort there.
export type RecordingFamily = "safari" | "other";

export function recordingFamily(userAgent: string, maxTouchPoints = 0): RecordingFamily {
  const ua = userAgent || "";
  if (/iPhone|iPad|iPod/i.test(ua)) return "safari";
  // An iPad asking for desktop sites calls itself a Mac.
  if (/Macintosh/i.test(ua) && maxTouchPoints > 1) return "safari";
  if (/Safari\//i.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS|Android/i.test(ua)) return "safari";
  return "other";
}

const WEBM = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
// Plain MP4 first: Safari then picks H.264 settings that fit the camera.
const MP4 = ["video/mp4", "video/mp4;codecs=avc1.42E01E,mp4a.40.2"];

export function recordingMimeOrder(userAgent: string, maxTouchPoints = 0): string[] {
  return recordingFamily(userAgent, maxTouchPoints) === "safari" ? [...MP4, ...WEBM] : [...WEBM, "video/mp4"];
}

// null means "let the browser choose".
export function pickRecordingMime(userAgent: string, isSupported: (mime: string) => boolean, maxTouchPoints = 0): string | null {
  return recordingMimeOrder(userAgent, maxTouchPoints).find((m) => isSupported(m)) ?? null;
}

export function baseMime(mime: string | null | undefined): string {
  return (mime ?? "").split(";")[0]?.trim().toLowerCase() || "video/mp4";
}

// --- Blank takes -----------------------------------------------------------

export const BLANK_TAKE_MESSAGE = "That recording came out blank. Please try again.";
// A frame whose brightest pixel is at or below this is a black frame.
export const BLACK_FRAME_MAX = 10;

// What playing the saved take back showed. `brightest` is the brightest pixel
// (0-255) seen in the frames that were looked at, or null when the browser
// would not hand over a frame to look at.
export type TakeProbe = { videoWidth: number; videoHeight: number; brightest: number | null };

// A take is kept only if it has data, the camera was really delivering a
// picture when recording started, and the saved file plays with a picture.
export function takeIsBlank(input: { sizeBytes: number; hadLiveVideoTrack: boolean; probe: TakeProbe | null }): boolean {
  if (!(input.sizeBytes > 0)) return true;
  if (!input.hadLiveVideoTrack) return true;
  const p = input.probe;
  if (!p) return true;
  if (!(p.videoWidth > 0) || !(p.videoHeight > 0)) return true;
  if (p.brightest !== null && p.brightest <= BLACK_FRAME_MAX) return true;
  return false;
}

// Loads the saved take into a video element that is never shown, and reports
// its picture size and how bright its frames are. Browser-only. Resolves null
// when the file will not play at all.
export function probeTakeBlob(blob: Blob, timeoutMs = 10_000): Promise<TakeProbe | null> {
  return new Promise((resolve) => {
    if (typeof document === "undefined" || !blob.size) return resolve(null);
    const url = URL.createObjectURL(blob);
    const video = document.createElement("video");
    let brightest: number | null = null;
    let settled = false;

    const look = () => {
      if (!video.videoWidth || video.readyState < 2) return;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 32;
        canvas.height = 18;
        const c = canvas.getContext("2d", { willReadFrequently: true });
        if (!c) return;
        c.drawImage(video, 0, 0, 32, 18);
        const data = c.getImageData(0, 0, 32, 18).data;
        let max = 0;
        for (let i = 0; i < data.length; i += 4) max = Math.max(max, data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0);
        brightest = Math.max(brightest ?? 0, max);
      } catch {
        // No frame to read; the picture size still counts.
      }
    };
    const finish = (failed = false) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      const result = failed ? null : { videoWidth: video.videoWidth, videoHeight: video.videoHeight, brightest };
      video.pause();
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(result);
    };
    // A file that never loads has no picture.
    const timer = window.setTimeout(() => finish(!video.videoWidth), timeoutMs);

    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.onerror = () => finish(true);
    video.onloadeddata = () => {
      look();
      // Look at a later frame too: the very first one can be dark.
      video.play().catch(() => finish());
    };
    video.ontimeupdate = () => {
      if (video.currentTime >= 0.4) {
        look();
        finish();
      }
    };
    video.onended = () => {
      look();
      finish();
    };
    video.src = url;
  });
}

// --- In-app browsers and camera help ----------------------------------------

// Apps that open links in their own built-in browser, where the camera is
// often blocked. Returns the app's name, or null in a normal browser.
export function inAppBrowserName(userAgent: string): string | null {
  const ua = userAgent || "";
  if (/Instagram/i.test(ua)) return "Instagram";
  if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua)) return /Messenger/i.test(ua) ? "Messenger" : "Facebook";
  if (/LinkedInApp/i.test(ua)) return "LinkedIn";
  if (/musical_ly|TikTok|BytedanceWebview/i.test(ua)) return "TikTok";
  if (/Snapchat/i.test(ua)) return "Snapchat";
  if (/Pinterest/i.test(ua)) return "Pinterest";
  if (/\bTwitter/i.test(ua)) return "X";
  if (/\bLine\//i.test(ua)) return "Line";
  if (/\bGSA\//.test(ua)) return "the Google app";
  if (/Gmail/i.test(ua)) return "Gmail";
  if (/; wv\)/.test(ua)) return "this app";
  return null;
}

// The browser to send someone to from an in-app browser, and a link that
// opens the same page there.
export function realBrowserLink(userAgent: string, href: string): { name: "Safari" | "Chrome"; url: string } {
  if (/Android/i.test(userAgent)) {
    const rest = href.replace(/^https?:\/\//i, "");
    return { name: "Chrome", url: `intent://${rest}#Intent;scheme=https;package=com.android.chrome;end` };
  }
  return { name: "Safari", url: href.replace(/^https?:\/\//i, "x-safari-https://") };
}

// One plain sentence on how to turn the camera back on.
export function cameraHelp(userAgent: string): string {
  if (/iPhone|iPad|iPod/i.test(userAgent)) {
    return "Your camera is blocked. Tap the \"aA\" in the address bar, choose Website Settings, allow Camera and Microphone, then tap the button below.";
  }
  if (/Android/i.test(userAgent)) {
    return "Your camera is blocked. Tap the lock icon next to the web address, allow Camera and Microphone, then tap the button below.";
  }
  return "Your camera is blocked. Click the lock icon next to the web address, allow Camera and Microphone, then click the button below.";
}

// --- Camera ------------------------------------------------------------------

export type CameraTier = "1080p" | "720p" | "any";

// `facingMode: "user"` is only a preference here, so a desktop webcam (which
// has no "front" or "back") still opens. A camera the person picked replaces it.
export function cameraConstraints(
  tier: CameraTier,
  pick: { cameraId?: string | null; micId?: string | null } = {},
): { audio: MediaTrackConstraints; video: MediaTrackConstraints } {
  const audio: MediaTrackConstraints = {
    echoCancellation: true,
    noiseSuppression: true,
    ...(pick.micId ? { deviceId: { exact: pick.micId } } : {}),
  };
  const which: MediaTrackConstraints = pick.cameraId ? { deviceId: { exact: pick.cameraId } } : { facingMode: "user" };
  if (tier === "any") return { audio, video: which };
  const [w, h] = tier === "1080p" ? [1920, 1080] : [1280, 720];
  return { audio, video: { ...which, width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: 30 } } };
}

export const RECORDING_VIDEO_BITRATE = 7_000_000;
// Safari returns empty chunks when asked for pieces shorter than a second.
export const RECORDER_TIMESLICE_MS = 1000;

// --- Remembered settings -------------------------------------------------------

export const FONT_SIZES = [22, 26, 30, 36, 42, 50, 60];
export const MIN_SPEED = 1;
export const MAX_SPEED = 12;
export type Framing = "vertical" | "horizontal";

// Kept on the device between visits. null means "use the default for this device".
export type TeleprompterSettings = {
  speed: number;
  sizeIndex: number | null;
  framing: Framing | null;
  long: boolean;
  cameraId: string | null;
  micId: string | null;
};

export const DEFAULT_SETTINGS: TeleprompterSettings = { speed: 5, sizeIndex: null, framing: null, long: false, cameraId: null, micId: null };

export function cleanSettings(raw: unknown): TeleprompterSettings {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const whole = (v: unknown, min: number, max: number): number | null =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : null;
  const text = (v: unknown): string | null => (typeof v === "string" && v ? v.slice(0, 300) : null);
  const framing = r["framing"];
  return {
    speed: whole(r["speed"], MIN_SPEED, MAX_SPEED) ?? DEFAULT_SETTINGS.speed,
    sizeIndex: whole(r["sizeIndex"], 0, FONT_SIZES.length - 1),
    framing: framing === "vertical" || framing === "horizontal" ? framing : null,
    long: r["long"] === true,
    cameraId: text(r["cameraId"]),
    micId: text(r["micId"]),
  };
}

// Vertical on phones, landscape on a desktop or laptop, unless the person chose.
export function framingFor(saved: Framing | null, isPhone: boolean): Framing {
  return saved ?? (isPhone ? "vertical" : "horizontal");
}

export function sizeIndexFor(saved: number | null, isPhone: boolean): number {
  return saved ?? (isPhone ? 3 : 4);
}

// Space starts and stops recording, but never while someone is typing.
export function isTypingTarget(target: { tagName?: string; isContentEditable?: boolean } | null | undefined): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  return /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/i.test(target.tagName ?? "");
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
