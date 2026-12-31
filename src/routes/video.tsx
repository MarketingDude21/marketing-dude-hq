// "Video Dude", opened from the Video Creator menu item. One path in three
// steps: pick a script, record, send to editor. Below it, "My videos" shows
// each video sent with three dots (Recorded, Editing, Ready) and the finished
// video once the team has approved it for the client.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus, Video } from "lucide-react";
import { VideoCard, myVideoDecide } from "@/components/teleprompter/ClientVideos";
import { listAgentDriveMedia, listMarketingPosts } from "@/lib/marketing";
import { scriptFirstLine } from "@/lib/teleprompter-script";
import { MY_VIDEO_STEPS, type ClientOrderRow } from "@/lib/video-orders";
import { listMyClientVideos, listMyRecordScripts, listMyVideoOrders } from "@/lib/video-orders.functions";
import type { ClientVideo, RecordScript } from "@/lib/video-orders.server";
import { AgentScopedPage, ChatHub, OnboardingGate, PostCard, type Post } from "@/routes/marketing";

export const Route = createFileRoute("/video")({
  head: () => ({
    meta: [
      { title: "Video Dude — Your Marketing Dude" },
      { name: "description", content: "Pick a script, record it with the teleprompter, and send it to our editor." },
      { property: "og:title", content: "Video Dude — Your Marketing Dude" },
      { property: "og:description", content: "Pick a script, record it with the teleprompter, and send it to our editor." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VideoPage,
});

const card = "rounded-3xl border border-tp-steel/30 bg-tp-navy/70 p-5";
const big =
  "flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-tp-steel px-6 text-base font-bold text-tp-navy transition-opacity hover:opacity-90";

const STEPS = ["Pick a script", "Record", "Send to editor"];

// Recorded -> Editing -> Ready, as three dots.
function Dots({ step }: { step: number }) {
  if (step === 0) return <p className="mt-3 text-sm font-semibold text-white/70">Cancelled</p>;
  return (
    <ol className="mt-3 grid grid-cols-3 gap-2" aria-label={`Progress: ${MY_VIDEO_STEPS[step - 1] ?? ""}`} data-testid="video-progress" data-step={step}>
      {MY_VIDEO_STEPS.map((name, i) => {
        const done = i < step;
        return (
          <li key={name} className="flex flex-col items-center gap-1.5">
            <span className={`h-2 w-full rounded-full ${done ? "bg-tp-steel" : "bg-white/15"}`} />
            <span className="flex items-center gap-1.5 text-xs font-semibold">
              <span className={`size-3 rounded-full ${done ? "bg-tp-steel" : "border border-white/40"}`} aria-hidden="true" />
              <span className={done ? "text-white" : "text-white/60"}>{name}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function VideoDude({ agentId }: { agentId: string }) {
  const [scripts, setScripts] = useState<RecordScript[] | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [orders, setOrders] = useState<ClientOrderRow[] | null>(null);
  const [finished, setFinished] = useState<ClientVideo[]>([]);
  const [driveFolderId, setDriveFolderId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const scriptsRef = useRef<HTMLElement>(null);
  const decide = useMemo(() => myVideoDecide(agentId), [agentId]);

  const load = useCallback(() => {
    listMyRecordScripts({ data: { agentId } })
      .then((c) => setScripts(c.scripts))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
    listMarketingPosts({ data: { agentId, contentType: "video" } })
      .then((p) => setPosts(p as Post[]))
      .catch(() => setPosts([]));
  }, [agentId]);

  const loadVideos = useCallback(() => {
    listMyVideoOrders({ data: { agentId } })
      .then(setOrders)
      .catch(() => setOrders([]));
    // Only finished videos an admin approved for this client come back here.
    listMyClientVideos({ data: { agentId } })
      .then(setFinished)
      .catch(() => setFinished([]));
  }, [agentId]);

  useEffect(() => {
    load();
    loadVideos();
    listAgentDriveMedia({ data: { agentId } })
      .then((d) => setDriveFolderId(d.folderId))
      .catch(() => setDriveFolderId(null));
  }, [agentId, load, loadVideos]);

  const only = scripts?.length === 1 ? scripts[0] : undefined;

  return (
    <div className="mx-auto mt-5 w-full max-w-2xl space-y-6">
      <section className={card} aria-label="How it works">
        <ol className="grid grid-cols-3 gap-2" data-testid="video-steps">
          {STEPS.map((name, i) => (
            <li key={name} className="flex flex-col items-center gap-2 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-tp-steel font-display text-xl font-bold text-tp-navy">{i + 1}</span>
              <span className="text-sm font-semibold leading-tight text-white">{name}</span>
            </li>
          ))}
        </ol>
        {only ? (
          <Link to="/record" search={{ post: only.id }} className={`${big} mt-5 min-h-16 text-lg`}>
            <Video className="size-6" aria-hidden="true" />
            Record a video
          </Link>
        ) : (
          <button
            type="button"
            className={`${big} mt-5 min-h-16 text-lg`}
            onClick={() => {
              if (scripts?.length === 0) setWriting(true);
              scriptsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          >
            <Video className="size-6" aria-hidden="true" />
            Record a video
          </button>
        )}
      </section>

      <section ref={scriptsRef} className="scroll-mt-4" aria-labelledby="vd-scripts">
        <h2 id="vd-scripts" className="font-display text-xl font-semibold text-white">
          1. Pick a script
        </h2>
        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
        {!error && scripts === null && <p className="mt-3 text-sm text-muted-foreground">Loading…</p>}
        <ul className="mt-3 space-y-3">
          {(scripts ?? []).map((s) => {
            const post = posts.find((p) => p.id === s.id);
            const open = openId === s.id;
            const firstLine = scriptFirstLine(post?.content);
            return (
              <li key={s.id} className={card} data-testid="video-script">
                <p className="text-lg font-semibold leading-snug text-white">{s.title}</p>
                {firstLine && <p className="mt-1 text-sm leading-6 text-white/75">“{firstLine}”</p>}
                <Link to="/record" search={{ post: s.id }} className={`${big} mt-4`}>
                  <Video className="size-5" aria-hidden="true" />
                  Record this one
                </Link>
                {post && (
                  <button
                    type="button"
                    onClick={() => setOpenId(open ? null : s.id)}
                    aria-expanded={open}
                    className="mt-2 min-h-11 w-full text-sm font-semibold text-tp-steel underline-offset-4 hover:underline"
                  >
                    {open ? "Close" : "Read or edit"}
                  </button>
                )}
                {open && post && (
                  <div className="mt-3">
                    <PostCard post={post} agentId={agentId} driveFolderId={driveFolderId} onChanged={load} />
                  </div>
                )}
              </li>
            );
          })}
          <li>
            {writing ? (
              <div className={card}>
                <ChatHub agentId={agentId} driveFolderId={driveFolderId} onSavedPost={load} only="video_script" />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setWriting(true)}
                className="flex min-h-20 w-full items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-tp-steel/60 px-5 text-lg font-bold text-white transition-colors hover:bg-tp-navy/70"
              >
                <Plus className="size-6 text-tp-steel" aria-hidden="true" />
                Write a new script
              </button>
            )}
          </li>
        </ul>
      </section>

      <section aria-labelledby="vd-videos">
        <h2 id="vd-videos" className="font-display text-xl font-semibold text-white">
          My videos
        </h2>
        {orders === null && <p className="mt-3 text-sm text-muted-foreground">Loading…</p>}
        {orders?.length === 0 && <p className={`${card} mt-3 text-base text-white/80`}>Nothing yet. Videos you send show up here.</p>}
        <ul className="mt-3 space-y-3">
          {(orders ?? []).map((o) => {
            const video = finished.find((v) => v.orderId === o.id);
            return (
              <li key={o.id} className={card} data-testid="video-order">
                <p className="text-lg font-semibold leading-snug text-white">{o.scriptTitle}</p>
                <p className="mt-0.5 text-xs text-white/60">
                  Sent {new Date(o.sentAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                </p>
                <Dots step={o.step} />
                {video && (
                  <div className="mt-4">
                    <VideoCard video={video} decide={decide} onChanged={loadVideos} bare />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function VideoPage() {
  return (
    <AgentScopedPage title="Video Dude" tagline="Pick a script, record it, and send it to our editor.">
      {({ agentId, isAdmin }) => (
        <OnboardingGate agentId={agentId} isAdmin={isAdmin}>
          <VideoDude key={agentId} agentId={agentId} />
        </OnboardingGate>
      )}
    </AgentScopedPage>
  );
}
