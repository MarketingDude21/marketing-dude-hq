// Pick a script -> record -> watch it back -> send -> done. Used by the
// signed-in app and by the review link; `api` hides which one is calling.
// Once a script is picked every step is one full-screen page with one main
// button; extra choices sit under "More options".
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, X } from "lucide-react";
import { RecordScreen, type RecordedTake } from "@/components/teleprompter/RecordScreen";
import type { RecordApi } from "@/components/teleprompter/record-api";
import { listTakes, patchTake, removeTake, saveTake, type LocalTake } from "@/lib/take-store";
import { uploadAndConfirm } from "@/lib/take-upload";
import {
  BLANK_TAKE_MESSAGE,
  baseMime,
  formatClock,
  inAppBrowserName,
  probeTakeBlob,
  realBrowserLink,
  takeIsBlank,
} from "@/lib/teleprompter-recorder";
import { spokenScript } from "@/lib/teleprompter-script";
import { MAX_TAKES, canAddTake, extensionForMime, takeProblem } from "@/lib/video-orders";
import type { RecordContext, SentOrder } from "@/lib/video-orders.server";

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (Number(c) ^ (Math.floor(Math.random() * 16) >> (Number(c) / 4))).toString(16),
  );
}

function errorText(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  // Upload and network failures arrive as technical text; say it plainly.
  return /failed to fetch|networkerror|load failed|^tus:|ProgressEvent/i.test(message)
    ? "The connection dropped. Your video is still saved on this device."
    : message;
}

// Length and size of a video picked from the device's library.
function readVideoFile(file: File): Promise<Pick<RecordedTake, "durationSeconds" | "width" | "height" | "orientation">> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    const done = (ok: boolean) => {
      window.clearTimeout(timer);
      const width = ok && video.videoWidth ? video.videoWidth : null;
      const height = ok && video.videoHeight ? video.videoHeight : null;
      const duration = ok && Number.isFinite(video.duration) ? Math.round(video.duration * 10) / 10 : null;
      URL.revokeObjectURL(url);
      resolve({ durationSeconds: duration, width, height, orientation: width && height ? (height >= width ? "vertical" : "horizontal") : null });
    };
    const timer = window.setTimeout(() => done(false), 5000);
    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () => done(true);
    video.onerror = () => done(false);
    video.src = url;
  });
}

const giant = "flex min-h-16 w-full items-center justify-center rounded-full px-6 text-lg font-bold transition-opacity disabled:opacity-50";
const giantPrimary = `${giant} bg-tp-steel text-tp-navy`;
const giantQuiet = `${giant} border-2 border-white/40 text-white`;
const smallBtn = "min-h-11 rounded-full border border-white/30 px-4 text-sm font-semibold text-white disabled:opacity-50";

// One full-screen navy page with a small X.
function Stage({ onClose, children, closable = true }: { onClose: () => void; children: ReactNode; closable?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-tp-navy text-white" data-testid="record-stage">
      {closable && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute left-3 top-[max(0.6rem,env(safe-area-inset-top))] z-10 flex size-11 items-center justify-center rounded-full border border-white/25 bg-tp-navy/75"
        >
          <X className="size-5" />
        </button>
      )}
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center px-5 pb-8 pt-16">{children}</div>
    </div>
  );
}

export function RecordFlow({
  api,
  postId,
  onPick,
  onDone,
  exit,
}: {
  api: RecordApi;
  postId: string | null;
  onPick: (postId: string | null) => void;
  // Leaves the recorder: back to "my videos" (or the review link).
  onDone: () => void;
  // A link back to where the client came from, shown under the script list.
  exit: ReactNode;
}) {
  const [ctx, setCtx] = useState<RecordContext | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    api
      .listScripts()
      .then((c) => !cancelled && setCtx(c))
      .catch((e) => !cancelled && setLoadError(errorText(e)));
    return () => {
      cancelled = true;
    };
  }, [api, postId]);

  if (loadError) return <p className="mt-6 text-sm text-destructive">{loadError}</p>;
  if (!ctx) return <p className="mt-6 text-sm text-muted-foreground">Loading…</p>;

  if (!postId) {
    return (
      <div className="mt-5">
        <h2 className="font-display text-xl font-semibold">Pick a script</h2>
        {ctx.scripts.length === 0 ? (
          <p className="mt-3 rounded-3xl border border-tp-steel/30 bg-tp-navy/60 p-5 text-base text-white">No video scripts yet.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {ctx.scripts.map((s) => (
              <li key={s.id} className="rounded-3xl border border-tp-steel/30 bg-tp-navy/60 p-4" data-testid="pick-script">
                <p className="text-base font-semibold text-white">{s.title}</p>
                <p className="mt-0.5 text-xs text-white/70">
                  {s.month ?? "No month"}
                  {s.recordingStatus !== "Not recorded yet" ? ` · ${s.recordingStatus}` : ""}
                </p>
                <button type="button" onClick={() => onPick(s.id)} className="mt-3 flex min-h-14 w-full items-center justify-center rounded-full bg-tp-steel px-6 text-base font-bold text-tp-navy">
                  Record this one
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-5">{exit}</div>
      </div>
    );
  }

  return <ScriptRecorder key={postId} api={api} postId={postId} lenderReminder={ctx.lenderReminder} onDone={onDone} />;
}

function ScriptRecorder({
  api,
  postId,
  lenderReminder,
  onDone,
}: {
  api: RecordApi;
  postId: string;
  lenderReminder: boolean;
  onDone: () => void;
}) {
  const [script, setScript] = useState<{ title: string; month: string | null; content: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [takes, setTakes] = useState<LocalTake[] | null>(null);
  // The camera is open: no take yet, or the person asked for another one.
  const [recording, setRecording] = useState(false);
  const [checking, setChecking] = useState(false);
  const [blank, setBlank] = useState(false);
  const [shownId, setShownId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [sent, setSent] = useState<SentOrder | null>(null);
  const [copied, setCopied] = useState(false);
  const [skipInApp, setSkipInApp] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const takesRef = useRef<LocalTake[]>([]);
  takesRef.current = takes ?? [];

  const inApp = useMemo(() => (typeof navigator === "undefined" ? null : inAppBrowserName(navigator.userAgent)), []);
  const segments = useMemo(() => spokenScript(script?.content), [script]);

  useEffect(() => {
    let cancelled = false;
    api
      .getScript(postId)
      .then((s) => !cancelled && setScript(s))
      .catch((e) => !cancelled && setError(errorText(e)));
    listTakes(postId).then((t) => {
      if (cancelled) return;
      setTakes(t);
      setShownId(t[t.length - 1]?.id ?? null);
      setNotes(t.find((x) => x.notes)?.notes ?? "");
    });
    return () => {
      cancelled = true;
    };
  }, [api, postId]);

  // One playback link per take that still has its video on this device.
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    const next: Record<string, string> = {};
    for (const t of takes ?? []) if (t.blob) next[t.id] = URL.createObjectURL(t.blob);
    setUrls(next);
    return () => Object.values(next).forEach((u) => URL.revokeObjectURL(u));
  }, [takes]);

  const replaceTake = useCallback((next: LocalTake) => {
    setTakes((prev) => (prev ?? []).map((t) => (t.id === next.id ? next : t)));
  }, []);

  // `recorded` takes came from the camera and are checked for a picture
  // before they are kept; a video picked from the device is taken as it is.
  async function addTake(take: RecordedTake, endedNotice: string | null, recorded: boolean) {
    setRecording(false);
    setNotice(null);
    setSendError(null);
    if (recorded) {
      setChecking(true);
      const probe = await probeTakeBlob(take.blob);
      setChecking(false);
      if (takeIsBlank({ sizeBytes: take.blob.size, hadLiveVideoTrack: take.hadLiveVideo, probe })) {
        setBlank(true);
        return;
      }
    }
    const current = takesRef.current;
    const mimeType = baseMime(take.mimeType);
    const problem = !canAddTake(current.length)
      ? `You already have ${MAX_TAKES} takes. Delete one under More options to add another.`
      : takeProblem({ sizeBytes: take.blob.size, durationSeconds: take.durationSeconds, mimeType });
    if (problem) {
      setNotice(problem);
      return;
    }
    const local: LocalTake = {
      id: newId(),
      postId,
      submissionId: current[0]?.submissionId ?? newId(),
      takeNumber: Math.max(0, ...current.map((t) => t.takeNumber)) + 1,
      blob: take.blob,
      mimeType,
      sizeBytes: take.blob.size,
      durationSeconds: take.durationSeconds,
      width: take.width,
      height: take.height,
      orientation: take.orientation,
      createdAt: Date.now(),
      chosen: false,
      sending: false,
      notes: "",
      fileId: null,
      uploaded: false,
    };
    // Saved on the device before anything else can go wrong.
    const stored = await saveTake(local);
    setTakes([...current, local]);
    setShownId(local.id);
    setNotice(
      [endedNotice, stored ? null : "This browser couldn't save a backup copy, so keep this page open until your video is sent."]
        .filter(Boolean)
        .join(" ") || null,
    );
  }

  async function pickFile(file: File | undefined) {
    if (!file) return;
    setRecording(false);
    setBlank(false);
    if (!file.type.startsWith("video/")) {
      setNotice("That file is not a video.");
      return;
    }
    const meta = await readVideoFile(file);
    await addTake({ blob: file, mimeType: file.type, hadLiveVideo: true, ...meta }, null, false);
  }

  async function chooseTake(take: LocalTake, chosen: boolean) {
    replaceTake(await patchTake(take, { chosen }));
  }

  async function deleteTake(take: LocalTake) {
    setSendError(null);
    if (take.fileId) await api.deleteTake(take.fileId).catch(() => undefined);
    await removeTake(take.id);
    const rest = takesRef.current.filter((t) => t.id !== take.id);
    setTakes(rest);
    setShownId(rest[rest.length - 1]?.id ?? null);
  }

  // Uploads each chosen take, then creates the order. Safe to run again after
  // any failure: finished uploads are skipped and the order is never doubled.
  // With nothing ticked under More options, the take on screen is the one sent.
  async function send() {
    if (sending) return;
    let chosen = takesRef.current.filter((t) => t.chosen || t.sending);
    if (!chosen.length) {
      const onScreen = takesRef.current.find((t) => t.id === shownId) ?? takesRef.current[takesRef.current.length - 1];
      if (!onScreen) return;
      const picked = await patchTake(onScreen, { chosen: true });
      replaceTake(picked);
      chosen = [picked];
    }
    setSending(true);
    setSendError(null);
    try {
      const fileIds: string[] = [];
      for (const start of chosen) {
        let take = await patchTake(start, { chosen: true, sending: true, notes });
        replaceTake(take);
        if (take.uploaded && take.fileId) {
          setProgress((p) => ({ ...p, [start.id]: 1 }));
          fileIds.push(take.fileId);
          continue;
        }
        if (!take.blob) throw new Error("That video is no longer saved on this device. Please record it again.");
        const blob = take.blob;
        const fileId = await uploadAndConfirm({
          blob,
          mimeType: take.mimeType,
          fileId: take.fileId,
          steps: {
            start: () =>
              api.startTake({
                submissionId: take.submissionId,
                postId,
                takeNumber: take.takeNumber,
                mimeType: take.mimeType,
                sizeBytes: take.sizeBytes,
                durationSeconds: take.durationSeconds,
                width: take.width,
                height: take.height,
                orientation: take.orientation,
                deviceInfo: navigator.userAgent.slice(0, 500),
              }),
            refresh: api.refreshTake,
            confirm: api.confirmTake,
          },
          onFileId: async (id) => {
            take = await patchTake(take, { fileId: id });
            replaceTake(take);
          },
          onProgress: (fraction) => setProgress((p) => ({ ...p, [start.id]: fraction })),
        });
        // The server has the whole file: the device's copy can go.
        take = await patchTake(take, { fileId, uploaded: true, blob: null });
        replaceTake(take);
        setProgress((p) => ({ ...p, [start.id]: 1 }));
        fileIds.push(fileId);
      }
      const first = chosen[0];
      if (!first) return;
      const order = await api.sendOrder({ submissionId: first.submissionId, postId, fileIds, notes });
      await Promise.all(takesRef.current.map((t) => removeTake(t.id)));
      setTakes([]);
      setSent(order);
    } catch (e) {
      setSendError(errorText(e));
    } finally {
      setSending(false);
    }
  }

  const fileField = (
    <input
      ref={fileInput}
      type="file"
      accept="video/*"
      className="hidden"
      onChange={(e) => {
        void pickFile(e.target.files?.[0]);
        e.target.value = "";
      }}
    />
  );
  const uploadInstead = () => fileInput.current?.click();

  if (error) {
    return (
      <Stage onClose={onDone}>
        <p className="text-center text-lg" role="alert">
          {error}
        </p>
        <button type="button" className={`${giantPrimary} mt-6`} onClick={onDone}>
          Back to my videos
        </button>
      </Stage>
    );
  }
  if (!script || takes === null) {
    return (
      <Stage onClose={onDone}>
        <p className="text-center text-base text-white/80">Loading…</p>
      </Stage>
    );
  }

  if (sent) {
    return (
      <Stage onClose={onDone} closable={false}>
        <div className="text-center" data-testid="sent-screen">
          <div className="mx-auto flex size-28 items-center justify-center rounded-full bg-tp-steel text-tp-navy">
            <Check className="size-16" strokeWidth={3} aria-hidden="true" />
          </div>
          <h2 className="mt-6 font-display text-3xl font-bold">Sent!</h2>
          <p className="mt-3 text-lg leading-7">Video Dude is on it. We'll let you know when it's ready.</p>
          <p className="mt-2 text-sm text-white/70">Order #{sent.orderNumber}</p>
          <button type="button" className={`${giantPrimary} mt-8`} onClick={onDone}>
            Back to my videos
          </button>
        </div>
      </Stage>
    );
  }

  if (sending) {
    const active = takes.filter((t) => t.sending || t.chosen);
    const total = active.reduce((sum, t) => sum + (progress[t.id] ?? (t.uploaded ? 1 : 0)), 0);
    const pct = active.length ? Math.round((total / active.length) * 100) : 0;
    return (
      <Stage onClose={onDone} closable={false}>
        <div className="text-center" data-testid="sending-screen">
          <h2 className="font-display text-2xl font-bold">Sending your video…</h2>
          <p className="mt-2 text-lg">Keep this page open.</p>
          <div className="mt-6 h-4 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Sending your video">
            <div className="h-full rounded-full bg-tp-steel transition-[width]" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-3 text-base font-semibold tabular-nums">{pct}%</p>
        </div>
      </Stage>
    );
  }

  if (checking) {
    return (
      <Stage onClose={onDone} closable={false}>
        <p className="text-center text-lg">Saving your video…</p>
      </Stage>
    );
  }

  if (blank) {
    return (
      <Stage onClose={onDone}>
        {fileField}
        <div className="text-center" data-testid="blank-take">
          <p className="text-xl leading-8" role="alert">
            {BLANK_TAKE_MESSAGE}
          </p>
          <button
            type="button"
            className={`${giantPrimary} mt-6`}
            onClick={() => {
              setBlank(false);
              setRecording(true);
            }}
          >
            Try again
          </button>
        </div>
      </Stage>
    );
  }

  // An in-app browser (Instagram, Facebook...) usually blocks the camera.
  if (inApp && !skipInApp && takes.length === 0 && !recording) {
    const target = realBrowserLink(navigator.userAgent, window.location.href);
    return (
      <Stage onClose={onDone}>
        {fileField}
        <div className="text-center" data-testid="in-app-browser">
          <p className="text-xl leading-8">
            {inApp === "this app" ? "This app" : inApp} can't use your camera. Open this page in {target.name}.
          </p>
          <a
            href={target.url}
            className={`${giantPrimary} mt-6`}
            onClick={() => {
              void navigator.clipboard?.writeText(window.location.href).then(
                () => setCopied(true),
                () => setCopied(false),
              );
            }}
          >
            Open in {target.name}
          </a>
          {copied && <p className="mt-3 text-sm text-white/80">Link copied. If nothing opened, paste it into {target.name}.</p>}
          <div className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm font-semibold text-tp-steel">
            <button type="button" className="underline" onClick={uploadInstead}>
              Upload a video instead
            </button>
            <button type="button" className="underline" onClick={() => setSkipInApp(true)}>
              Try the camera anyway
            </button>
          </div>
        </div>
      </Stage>
    );
  }

  if (recording || takes.length === 0) {
    return (
      <>
        {fileField}
        <RecordScreen
          title={script.title}
          segments={segments}
          lenderReminder={lenderReminder}
          onTake={(take, ended) => void addTake(take, ended, true)}
          onClose={() => (takes.length ? setRecording(false) : onDone())}
          onUploadInstead={uploadInstead}
        />
      </>
    );
  }

  // Watch it back: Send, or Try again.
  const shown = takes.find((t) => t.id === shownId) ?? takes[takes.length - 1];
  const shownUrl = shown ? urls[shown.id] : undefined;
  const unfinished = takes.some((t) => t.sending);
  const ticked = takes.filter((t) => t.chosen).length;
  const full = !canAddTake(takes.length);

  return (
    <Stage onClose={onDone}>
      {fileField}
      <div data-testid="take-review">
        <h2 className="text-center font-display text-2xl font-bold">
          {unfinished ? "This video hasn't finished sending." : sendError ? "That didn't send." : "Here's your video"}
        </h2>
        <p className="mt-1 truncate text-center text-sm text-white/70">{script.title}</p>

        {shown && shownUrl ? (
          <video
            key={shown.id}
            src={shownUrl}
            controls
            autoPlay
            playsInline
            data-testid="take-playback"
            className="mt-4 max-h-[46vh] w-full rounded-3xl bg-black object-contain"
          />
        ) : (
          <p className="mt-4 rounded-3xl bg-white/10 p-6 text-center text-sm text-white/80">This video is already with our editor.</p>
        )}

        {notice && (
          <p className="mt-3 text-center text-sm text-white/85" role="status">
            {notice}
          </p>
        )}
        {sendError && (
          <p className="mt-3 text-center text-sm text-white" role="alert">
            {sendError}
          </p>
        )}

        <button type="button" className={`${giantPrimary} mt-5`} onClick={() => void send()}>
          {unfinished ? "Finish sending" : sendError ? "Try sending again" : ticked > 1 ? `Send ${ticked} videos to editor` : "Send to editor"}
        </button>
        <button
          type="button"
          className={`${giantQuiet} mt-3`}
          onClick={() => {
            // "Try again" replaces the video on screen with a new one.
            const drop = shown;
            setNotice(null);
            setSendError(null);
            void (async () => {
              if (drop) await deleteTake(drop);
              setRecording(true);
            })();
          }}
        >
          Try again
        </button>

        <details className="mt-5 rounded-3xl border border-white/20 px-4 py-3" data-testid="more-options">
          <summary className="cursor-pointer py-1 text-center text-sm font-semibold text-tp-steel">More options</summary>
          <div className="mt-3 space-y-4">
            <ul className="space-y-3">
              {takes.map((t) => {
                const url = urls[t.id];
                return (
                  <li key={t.id} className="rounded-2xl bg-white/5 p-3" data-testid="take-card">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold">Take {t.takeNumber}</p>
                      <p className="text-xs text-white/70">
                        {t.durationSeconds !== null ? `${formatClock(t.durationSeconds)} · ` : ""}
                        {(t.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                      </p>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {takes.length > 1 && (
                        <>
                          <button type="button" className={smallBtn} onClick={() => setShownId(t.id)} disabled={!url || shown?.id === t.id}>
                            {shown?.id === t.id ? "Playing" : "Watch"}
                          </button>
                          <button
                            type="button"
                            aria-pressed={t.chosen}
                            onClick={() => void chooseTake(t, !t.chosen)}
                            className={t.chosen ? `${smallBtn} border-tp-steel bg-tp-steel text-tp-navy` : smallBtn}
                          >
                            {t.chosen ? "Sending this one ✓" : "Send this one too"}
                          </button>
                        </>
                      )}
                      <button type="button" onClick={() => void deleteTake(t)} className={smallBtn}>
                        Delete take
                      </button>
                      {url && (
                        <a href={url} download={`take-${t.takeNumber}.${extensionForMime(t.mimeType)}`} className={`${smallBtn} inline-flex items-center`}>
                          Save to my phone
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={smallBtn} disabled={full} onClick={() => setRecording(true)}>
                Keep this and record another
              </button>
              <button type="button" className={smallBtn} disabled={full} onClick={uploadInstead}>
                Upload a video from my phone
              </button>
            </div>
            <p className="text-xs text-white/70">
              You can send up to {MAX_TAKES} takes of one video.
            </p>
            <div>
              <label className="block text-sm font-semibold" htmlFor="editor-note">
                Anything the editor should know?
              </label>
              <textarea
                id="editor-note"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                maxLength={2000}
                className="mt-2 w-full rounded-2xl border border-white/25 bg-white/10 px-4 py-3 text-sm text-white outline-hidden ring-tp-steel focus:ring-2"
              />
            </div>
          </div>
        </details>
      </div>
    </Stage>
  );
}
