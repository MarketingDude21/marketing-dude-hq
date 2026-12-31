// The teleprompter. On a phone the front camera fills the screen with the
// script in a see-through band at the top, right under the lens. On a desktop
// or laptop the script sits at the top of the screen under the webcam, with
// the preview centered below it. One red button starts and stops; everything
// else lives behind the gear. The camera stream itself is what gets recorded:
// the mirror is CSS on the preview only.
import { useCallback, useEffect, useRef, useState } from "react";
import { Minus, Plus, Settings, X } from "lucide-react";
import type { ScriptSegment } from "@/lib/teleprompter-script";
import {
  DEFAULT_SETTINGS,
  FONT_SIZES,
  MAX_SPEED,
  MIN_SPEED,
  RECORDER_TIMESLICE_MS,
  RECORDING_VIDEO_BITRATE,
  cameraConstraints,
  cameraHelp,
  cleanSettings,
  formatClock,
  framingFor,
  isTypingTarget,
  pickRecordingMime,
  sizeIndexFor,
  type CameraTier,
  type TeleprompterSettings,
} from "@/lib/teleprompter-recorder";
import { MAX_TAKE_BYTES, takeCapSeconds, takeClock, type TakeMode } from "@/lib/video-orders";

export type RecordedTake = {
  blob: Blob;
  mimeType: string;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  orientation: "vertical" | "horizontal" | null;
  // The camera was delivering a picture when recording began.
  hadLiveVideo: boolean;
};

type Phase = "off" | "starting" | "ready" | "countdown" | "recording" | "saving";
type Problem = "denied" | "unavailable" | null;
type Device = { id: string; label: string };

const SETTINGS_KEY = "ymd-teleprompter-settings";

function readSettings(): TeleprompterSettings {
  try {
    return cleanSettings(JSON.parse(window.localStorage.getItem(SETTINGS_KEY) ?? "null"));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function looksLikePhone(): boolean {
  try {
    return window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 768;
  } catch {
    return false;
  }
}

// Whether this camera or microphone is the one in use. With no saved choice
// the browser picked, and it may name its pick "default", so the name is
// compared too.
function inUse(track: MediaStreamTrack | undefined, savedId: string | null, device: Device, index: number): boolean {
  if (savedId) return savedId === device.id;
  if (!track) return index === 0;
  const id = track.getSettings().deviceId;
  if (id && id === device.id) return true;
  return !!track.label && (track.label === device.label || track.label.endsWith(device.label));
}

export function RecordScreen({
  title,
  segments,
  lenderReminder,
  onTake,
  onClose,
  onUploadInstead,
}: {
  title: string;
  segments: ScriptSegment[];
  lenderReminder: boolean;
  // `notice` explains a take that ended on its own (backgrounded, time cap...).
  onTake: (take: RecordedTake, notice: string | null) => void;
  onClose: () => void;
  onUploadInstead: () => void;
}) {
  const [isPhone] = useState(looksLikePhone);
  const [settings, setSettings] = useState<TeleprompterSettings>(readSettings);
  const [phase, setPhase] = useState<Phase>("off");
  const [problem, setProblem] = useState<Problem>(null);
  const [count, setCount] = useState(3);
  const [elapsed, setElapsed] = useState(0);
  const [scrolling, setScrolling] = useState(false);
  const [gearOpen, setGearOpen] = useState(false);
  const [cameras, setCameras] = useState<Device[]>([]);
  const [mics, setMics] = useState<Device[]>([]);

  const mode: TakeMode = settings.long ? "long" : "short";
  const framing = framingFor(settings.framing, isPhone);
  const sizeIndex = sizeIndexFor(settings.sizeIndex, isPhone);
  const fontSize = FONT_SIZES[sizeIndex] ?? 36;
  const speed = settings.speed;
  const clock = takeClock(elapsed, mode);

  const videoRef = useRef<HTMLVideoElement>(null);
  const bandRef = useRef<HTMLDivElement>(null);
  const meterRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const bytesRef = useRef(0);
  const startedAtRef = useRef(0);
  const noticeRef = useRef<string | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const timersRef = useRef<number[]>([]);
  // Each camera start gets a number; a start that was overtaken is thrown away.
  const startRef = useRef(0);
  const phaseRef = useRef<Phase>("off");
  phaseRef.current = phase;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const framingRef = useRef(framing);
  framingRef.current = framing;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const onTakeRef = useRef(onTake);
  onTakeRef.current = onTake;

  const change = useCallback((patch: Partial<TeleprompterSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {
        // Private browsing: the choice lasts for this visit only.
      }
      return next;
    });
  }, []);

  const releaseWakeLock = useCallback(() => {
    void wakeLockRef.current?.release().catch(() => undefined);
    wakeLockRef.current = null;
  }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    streamRef.current = null;
    void audioRef.current?.close().catch(() => undefined);
    audioRef.current = null;
  }, []);

  // Ends the take and keeps whatever was captured. Safe to call twice.
  const stopRecording = useCallback((notice: string | null) => {
    const rec = recorderRef.current;
    if (!rec || rec.state === "inactive") return;
    if (notice) noticeRef.current = notice;
    setPhase("saving");
    setScrolling(false);
    try {
      rec.stop();
    } catch {
      // Already stopped by the browser; onstop still delivers the take.
    }
  }, []);

  function startMicMeter(stream: MediaStream) {
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      audioRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      const tick = () => {
        if (audioRef.current !== ctx) return;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (const v of data) sum += (v - 128) * (v - 128);
        const level = Math.min(1, Math.sqrt(sum / data.length) / 40);
        if (meterRef.current) meterRef.current.style.width = `${Math.round(level * 100)}%`;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    } catch {
      // The meter is a nicety; recording works without it.
    }
  }

  const listDevices = useCallback(async () => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const named = (kind: MediaDeviceKind, word: string) =>
        all
          .filter((d) => d.kind === kind && d.deviceId && d.deviceId !== "default" && d.deviceId !== "communications")
          .map((d, i) => ({ id: d.deviceId, label: d.label || `${word} ${i + 1}` }));
      setCameras(named("videoinput", "Camera"));
      setMics(named("audioinput", "Microphone"));
    } catch {
      // No list; the browser's own choice is used.
    }
  }, []);

  // Opens the camera and microphone and shows the preview. `pick` is the
  // camera and microphone to use; a choice that no longer exists is dropped.
  const turnOnCamera = useCallback(
    async (pick: { cameraId: string | null; micId: string | null }) => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        setProblem("unavailable");
        return;
      }
      const run = ++startRef.current;
      setPhase("starting");
      setProblem(null);
      stopCamera();
      let stream: MediaStream | null = null;
      let choice = pick;
      const tiers: CameraTier[] = ["1080p", "720p", "any"];
      for (let i = 0; i < tiers.length && !stream; i += 1) {
        const tier = tiers[i] ?? "any";
        try {
          stream = await navigator.mediaDevices.getUserMedia(cameraConstraints(tier, choice));
        } catch (e) {
          const name = e instanceof DOMException ? e.name : "";
          if (run !== startRef.current) return;
          if (name === "NotAllowedError" || name === "SecurityError") {
            setProblem("denied");
            setPhase("off");
            return;
          }
          // The remembered camera or microphone was unplugged: use the default.
          if ((name === "OverconstrainedError" || name === "NotFoundError") && (choice.cameraId || choice.micId)) {
            choice = { cameraId: null, micId: null };
            change(choice);
            i = -1;
            continue;
          }
          if (name === "NotFoundError") break;
        }
      }
      if (run !== startRef.current) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }
      if (!stream || !stream.getVideoTracks().length) {
        stream?.getTracks().forEach((t) => t.stop());
        setProblem("unavailable");
        setPhase("off");
        return;
      }
      streamRef.current = stream;
      for (const track of stream.getTracks()) {
        track.onended = () => {
          if (phaseRef.current === "recording") {
            stopRecording("Recording stopped because the camera or microphone was interrupted. What you recorded was kept.");
          }
        };
      }
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        void video.play().catch(() => undefined);
      }
      startMicMeter(stream);
      void listDevices();
      setPhase("ready");
    },
    [change, listDevices, stopCamera, stopRecording],
  );

  // Someone who already allowed the camera goes straight to the preview.
  // Everyone else taps "Allow camera" first, as phones require.
  useEffect(() => {
    let cancelled = false;
    const pick = { cameraId: settingsRef.current.cameraId, micId: settingsRef.current.micId };
    (async () => {
      try {
        const status = await navigator.permissions.query({ name: "camera" as PermissionName });
        if (!cancelled && status.state === "granted") void turnOnCamera(pick);
      } catch {
        // This browser won't say; wait for the tap.
      }
    })();
    return () => {
      cancelled = true;
      startRef.current += 1;
      timersRef.current.forEach((t) => window.clearTimeout(t));
      const rec = recorderRef.current;
      if (rec && rec.state !== "inactive") {
        rec.onstop = null;
        try {
          rec.stop();
        } catch {
          // Nothing left to stop.
        }
      }
      releaseWakeLock();
      stopCamera();
    };
  }, [releaseWakeLock, stopCamera, turnOnCamera]);

  useEffect(() => {
    const md = navigator.mediaDevices;
    if (!md?.addEventListener) return;
    md.addEventListener("devicechange", listDevices);
    return () => md.removeEventListener("devicechange", listDevices);
  }, [listDevices]);

  // A backgrounded page loses the camera on phones: stop cleanly and keep the take.
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === "hidden" && phaseRef.current === "recording") {
        stopRecording("Recording stopped because this page went to the background. What you recorded was kept.");
      }
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => document.removeEventListener("visibilitychange", onHidden);
  }, [stopRecording]);

  // The recording timer, the 10-second warning and the automatic stop.
  useEffect(() => {
    if (phase !== "recording") return;
    const id = window.setInterval(() => {
      const seconds = (performance.now() - startedAtRef.current) / 1000;
      setElapsed(seconds);
      if (takeClock(seconds, modeRef.current).stop) {
        stopRecording(`Recording stopped at the ${formatClock(takeCapSeconds(modeRef.current))} limit. Your take was kept.`);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [phase, stopRecording]);

  // Script scroll: a steady number of pixels per second, scaled to text size.
  useEffect(() => {
    if (!scrolling) return;
    const band = bandRef.current;
    if (!band) return;
    let frame = 0;
    let last = performance.now();
    let position = band.scrollTop;
    const step = (now: number) => {
      position += ((now - last) / 1000) * fontSize * 0.16 * speed;
      last = now;
      band.scrollTop = position;
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [scrolling, speed, fontSize]);

  function beginRecording() {
    const stream = streamRef.current;
    const track = stream?.getVideoTracks()[0];
    if (!stream || !stream.active || !track || track.readyState !== "live" || !track.enabled) {
      stopCamera();
      setProblem("unavailable");
      setPhase("off");
      return;
    }
    const mime = pickRecordingMime(navigator.userAgent, (m) => MediaRecorder.isTypeSupported(m), navigator.maxTouchPoints);
    let rec: MediaRecorder;
    try {
      // The camera's own stream, exactly as shown in the preview.
      rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: RECORDING_VIDEO_BITRATE });
    } catch {
      rec = new MediaRecorder(stream);
    }
    chunksRef.current = [];
    bytesRef.current = 0;
    noticeRef.current = null;
    // A muted camera track sends no frames, which records as a black picture.
    const pictureAtStart = !track.muted;
    rec.ondataavailable = (e) => {
      if (!e.data.size) return;
      chunksRef.current.push(e.data);
      bytesRef.current += e.data.size;
      if (bytesRef.current > MAX_TAKE_BYTES - 8 * 1024 * 1024) {
        stopRecording("Recording stopped because the video reached the 500 MB limit. Your take was kept.");
      }
    };
    rec.onstop = () => {
      const seconds = (performance.now() - startedAtRef.current) / 1000;
      // The recorder's own type is the real one; never assume MP4.
      const type = rec.mimeType || chunksRef.current[0]?.type || mime || "video/mp4";
      const blob = new Blob(chunksRef.current, { type });
      const settings = track.getSettings();
      const v = videoRef.current;
      const width = v?.videoWidth || settings.width || null;
      const height = v?.videoHeight || settings.height || null;
      // A webcam only films landscape. When the person framed a vertical
      // video on it, say so, so the editor crops it that way.
      const shape = width && height ? (height >= width ? "vertical" : framingRef.current) : null;
      releaseWakeLock();
      stopCamera();
      onTakeRef.current(
        {
          blob,
          mimeType: type,
          durationSeconds: Number.isFinite(seconds) ? Math.round(seconds * 10) / 10 : null,
          width,
          height,
          orientation: shape,
          hadLiveVideo: pictureAtStart,
        },
        noticeRef.current,
      );
    };
    recorderRef.current = rec;
    startedAtRef.current = performance.now();
    rec.start(RECORDER_TIMESLICE_MS);
    setPhase("recording");
    setScrolling(true);
    const wake = (navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
    wake
      ?.request("screen")
      .then((lock) => {
        if (phaseRef.current === "recording") wakeLockRef.current = lock;
        else void lock.release().catch(() => undefined);
      })
      .catch(() => undefined);
  }
  const beginRecordingRef = useRef(beginRecording);
  beginRecordingRef.current = beginRecording;

  // The one red button, and the spacebar: start, cancel the countdown, or stop.
  const pressRecord = useCallback(() => {
    const now = phaseRef.current;
    if (now === "ready") {
      if (bandRef.current) bandRef.current.scrollTop = 0;
      setGearOpen(false);
      setScrolling(false);
      setElapsed(0);
      setCount(3);
      setPhase("countdown");
      timersRef.current = [
        window.setTimeout(() => setCount(2), 1000),
        window.setTimeout(() => setCount(1), 2000),
        window.setTimeout(() => beginRecordingRef.current(), 3000),
      ];
    } else if (now === "countdown") {
      timersRef.current.forEach((t) => window.clearTimeout(t));
      timersRef.current = [];
      setPhase("ready");
    } else if (now === "recording") {
      stopRecording(null);
    }
  }, [stopRecording]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target as HTMLElement | null)) return;
      if (!["ready", "countdown", "recording"].includes(phaseRef.current)) return;
      e.preventDefault();
      pressRecord();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pressRecord]);

  const cameraOn = phase !== "off" && phase !== "starting";
  const live = phase === "recording" || phase === "saving";
  const busy = live || phase === "countdown";
  const canToggleScroll = phase === "ready" || phase === "recording";
  const small =
    "flex size-11 shrink-0 items-center justify-center rounded-full border border-white/25 bg-tp-navy/75 text-white disabled:opacity-40";
  const stepBtn = "flex size-12 items-center justify-center rounded-full border border-white/30 text-white disabled:opacity-40";
  const pill = (on: boolean) =>
    `min-h-12 flex-1 rounded-2xl border px-3 py-2 text-sm font-semibold ${on ? "border-tp-steel bg-tp-steel text-tp-navy" : "border-white/30 text-white"}`;
  const pickDevice = (patch: { cameraId?: string; micId?: string }) => {
    const next = { cameraId: settings.cameraId, micId: settings.micId, ...patch };
    change(next);
    void turnOnCamera(next);
  };

  const band = (
    <div
      ref={bandRef}
      data-testid="script-band"
      data-scrolling={scrolling ? "yes" : "no"}
      onClick={() => canToggleScroll && setScrolling((s) => !s)}
      className={`size-full overflow-y-auto px-5 [scrollbar-width:none] ${isPhone ? "bg-tp-navy/65" : "rounded-b-3xl bg-black/45"} ${canToggleScroll ? "cursor-pointer" : ""}`}
    >
      <div
        style={{ fontSize, lineHeight: 1.3, paddingTop: isPhone ? "4.25rem" : "4rem", paddingBottom: "60%" }}
        className="mx-auto max-w-4xl font-semibold text-white"
      >
        {segments.length === 0 && <p>This script has no words to read.</p>}
        {segments.map((s, i) => (
          <div key={i} className="mb-[0.9em]">
            {s.marker && <p className="mb-1 text-[0.36em] font-bold uppercase tracking-[0.2em] text-tp-steel">{s.marker}</p>}
            <p className="whitespace-pre-wrap">{s.text}</p>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div
      className={`fixed inset-0 z-50 overflow-hidden bg-tp-navy text-white ${isPhone ? "" : "flex flex-col items-center"}`}
      data-testid="record-screen"
      data-layout={isPhone ? "phone" : "desktop"}
      data-framing={framing}
      data-phase={phase}
    >
      {/* Script band: at the top, right under the lens. */}
      <div className={isPhone ? "absolute inset-x-0 top-0 z-10 h-[40%]" : "relative z-10 h-[32vh] w-full shrink-0"}>{band}</div>

      {/* Preview. Mirrored with CSS only; the saved file is not mirrored. */}
      <div className={isPhone ? "absolute inset-0" : "flex min-h-0 w-full flex-1 items-center justify-center px-4 py-3"}>
        <div
          data-testid="preview-frame"
          className={
            isPhone
              ? "size-full"
              : `relative h-full max-w-full overflow-hidden rounded-3xl bg-black/40 ${framing === "horizontal" ? "aspect-video" : "aspect-[9/16]"}`
          }
        >
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            data-testid="camera-preview"
            className={`size-full -scale-x-100 object-cover ${cameraOn ? "" : "invisible"}`}
          />
        </div>
      </div>

      {/* Close, timer, gear. */}
      <div className="absolute inset-x-0 top-0 z-30 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 pt-[max(0.6rem,env(safe-area-inset-top))]">
        <button type="button" onClick={onClose} disabled={live} className={small} aria-label="Close">
          <X className="size-5" />
        </button>
        <div className="flex min-w-0 justify-center">
          <div className="flex items-center gap-2 rounded-full bg-tp-navy/75 px-3 py-1.5 text-sm font-semibold tabular-nums" role="timer">
            {phase === "recording" && <span className="size-2.5 animate-pulse rounded-full bg-red-500" aria-label="Recording" />}
            {formatClock(elapsed)} / {formatClock(takeCapSeconds(mode))}
          </div>
        </div>
        <button type="button" onClick={() => setGearOpen((o) => !o)} disabled={busy} className={small} aria-label="Settings" aria-expanded={gearOpen}>
          <Settings className="size-5" />
        </button>
      </div>

      {phase === "countdown" && (
        <button
          type="button"
          onClick={pressRecord}
          className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-tp-navy/45"
          aria-label="Cancel countdown"
        >
          <span className="font-display text-[10rem] font-bold leading-none" aria-live="assertive">
            {count}
          </span>
          <span className="mt-2 text-sm text-white/85">Tap to cancel</span>
        </button>
      )}

      {phase === "recording" && clock.warn && (
        <p className="absolute inset-x-4 bottom-44 z-20 mx-auto max-w-md rounded-2xl bg-red-600 px-4 py-2 text-center text-sm font-semibold" role="alert">
          {Math.ceil(clock.remaining)} seconds left. Wrap it up.
        </p>
      )}

      {/* Camera off: one sentence and one button. */}
      {!cameraOn && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-tp-navy px-6">
          <div className="w-full max-w-sm text-center">
            <p className="text-lg leading-7" role={problem ? "alert" : undefined}>
              {problem === "denied"
                ? cameraHelp(navigator.userAgent)
                : problem === "unavailable"
                  ? "We can't find a camera here. You can send a video you already have instead."
                  : "Video Dude needs your camera and microphone."}
            </p>
            {problem === "unavailable" ? (
              <button type="button" onClick={onUploadInstead} className="mt-6 min-h-16 w-full rounded-full bg-tp-steel px-6 text-lg font-bold text-tp-navy">
                Upload a video
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void turnOnCamera({ cameraId: settings.cameraId, micId: settings.micId })}
                disabled={phase === "starting"}
                className="mt-6 min-h-16 w-full rounded-full bg-tp-steel px-6 text-lg font-bold text-tp-navy disabled:opacity-60"
              >
                {phase === "starting" ? "Starting camera…" : "Allow camera"}
              </button>
            )}
          </div>
        </div>
      )}

      {/* The one big button. */}
      {cameraOn && (
        <div
          className={`z-20 flex flex-col items-center gap-2 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] ${
            isPhone ? "absolute inset-x-0 bottom-0 bg-linear-to-t from-tp-navy/90 to-transparent pt-12" : "w-full shrink-0 pt-1"
          }`}
        >
          {lenderReminder && <p className="text-center text-xs text-white/90">Reminder: don't promise specific rates or approvals.</p>}
          <button
            type="button"
            onClick={pressRecord}
            disabled={phase === "saving"}
            aria-label={live ? "Stop recording" : "Start recording"}
            className="flex size-24 shrink-0 items-center justify-center rounded-full border-[5px] border-white bg-white/10 disabled:opacity-60"
          >
            <span className={live ? "size-9 rounded-lg bg-red-500" : "size-[4.5rem] rounded-full bg-red-500"} />
          </button>
          <p className="min-h-5 text-center text-sm font-semibold text-white/90" aria-live="polite">
            {phase === "saving"
              ? "Saving…"
              : phase === "recording"
                ? scrolling
                  ? "Tap to stop"
                  : "Words paused. Tap the words to keep going."
                : isPhone
                  ? "Tap to record"
                  : "Click or press Space to record"}
          </p>
          {isPhone && framing === "horizontal" && !busy && <p className="text-center text-xs text-white/80">Turn your phone sideways first.</p>}
        </div>
      )}

      {/* Everything else, behind the gear. */}
      {gearOpen && (
        <div
          role="dialog"
          aria-label="Settings"
          data-testid="gear-panel"
          className={`absolute z-40 max-h-[80vh] overflow-y-auto rounded-3xl border border-white/20 bg-tp-navy p-5 shadow-2xl ${
            isPhone ? "inset-x-3 bottom-3" : "right-4 top-16 w-96"
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="font-display text-lg font-semibold">Settings</p>
            <button type="button" onClick={() => setGearOpen(false)} className="rounded-full px-3 py-2 text-sm font-semibold text-tp-steel">
              Done
            </button>
          </div>
          <p className="mt-1 truncate text-xs text-white/70">{title}</p>

          <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <p className="text-sm font-semibold">Scroll speed</p>
            <div className="flex items-center gap-3">
              <button type="button" className={stepBtn} disabled={speed <= MIN_SPEED} onClick={() => change({ speed: Math.max(MIN_SPEED, speed - 1) })} aria-label="Slower scroll">
                <Minus className="size-5" />
              </button>
              <span className="w-6 text-center text-base font-bold tabular-nums" data-testid="speed-value">
                {speed}
              </span>
              <button type="button" className={stepBtn} disabled={speed >= MAX_SPEED} onClick={() => change({ speed: Math.min(MAX_SPEED, speed + 1) })} aria-label="Faster scroll">
                <Plus className="size-5" />
              </button>
            </div>
            <p className="text-sm font-semibold">Text size</p>
            <div className="flex items-center gap-3">
              <button type="button" className={stepBtn} disabled={sizeIndex <= 0} onClick={() => change({ sizeIndex: Math.max(0, sizeIndex - 1) })} aria-label="Smaller text">
                <span className="text-sm font-bold">A</span>
              </button>
              <span className="w-6 text-center text-base font-bold tabular-nums">{sizeIndex + 1}</span>
              <button
                type="button"
                className={stepBtn}
                disabled={sizeIndex >= FONT_SIZES.length - 1}
                onClick={() => change({ sizeIndex: Math.min(FONT_SIZES.length - 1, sizeIndex + 1) })}
                aria-label="Larger text"
              >
                <span className="text-xl font-bold">A</span>
              </button>
            </div>
          </div>

          <p className="mt-5 text-sm font-semibold">Video shape</p>
          <div className="mt-2 flex gap-2" role="group" aria-label="Video shape">
            <button type="button" aria-pressed={framing === "vertical"} className={pill(framing === "vertical")} onClick={() => change({ framing: "vertical" })}>
              Vertical
            </button>
            <button type="button" aria-pressed={framing === "horizontal"} className={pill(framing === "horizontal")} onClick={() => change({ framing: "horizontal" })}>
              Horizontal
            </button>
          </div>

          <p className="mt-5 text-sm font-semibold">Video length</p>
          <div className="mt-2 flex gap-2" role="group" aria-label="Video length">
            <button type="button" aria-pressed={!settings.long} className={pill(!settings.long)} onClick={() => change({ long: false })}>
              Short (90 seconds)
            </button>
            <button type="button" aria-pressed={settings.long} className={pill(settings.long)} onClick={() => change({ long: true })}>
              Long-form (up to 6 minutes)
            </button>
          </div>

          {cameras.length > 1 && (
            <>
              <p className="mt-5 text-sm font-semibold">Camera</p>
              <div className="mt-2 space-y-2" role="group" aria-label="Camera">
                {cameras.map((d, i) => {
                  const on = inUse(streamRef.current?.getVideoTracks()[0], settings.cameraId, d, i);
                  return (
                    <button key={d.id} type="button" aria-pressed={on} className={`${pill(on)} block w-full text-left`} onClick={() => pickDevice({ cameraId: d.id })}>
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {mics.length > 1 && (
            <>
              <p className="mt-5 text-sm font-semibold">Microphone</p>
              <div className="mt-2 space-y-2" role="group" aria-label="Microphone">
                {mics.map((d, i) => {
                  const on = inUse(streamRef.current?.getAudioTracks()[0], settings.micId, d, i);
                  return (
                    <button key={d.id} type="button" aria-pressed={on} className={`${pill(on)} block w-full text-left`} onClick={() => pickDevice({ micId: d.id })}>
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {cameraOn && (
            <div className="mt-5 flex items-center gap-3">
              <span className="shrink-0 text-xs text-white/80">Mic level</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/20">
                <div ref={meterRef} className="h-full w-0 rounded-full bg-tp-steel" />
              </div>
            </div>
          )}

          <button type="button" onClick={onUploadInstead} className="mt-5 min-h-12 w-full rounded-2xl border border-white/30 px-4 text-sm font-semibold">
            Upload a video I already have
          </button>
        </div>
      )}
    </div>
  );
}
