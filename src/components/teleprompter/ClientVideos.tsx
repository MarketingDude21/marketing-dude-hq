// Finished edits, shown only after an admin approved them for the client:
// "Your videos" on the review link and inside "My videos" in Video Dude. The
// same rules serve both; only who is calling differs.
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  decideMyClientVideo,
  decidePublicClientVideo,
  listPublicClientVideos,
} from "@/lib/video-orders.functions";
import type { ClientVideo } from "@/lib/video-orders.server";

type Decide = (orderId: string, decision: "approve" | "changes", note: string) => Promise<unknown>;

const btn = "rounded-full px-5 py-2 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50";

export type { Decide };

// `bare` drops the frame and heading, for use inside another card.
export function VideoCard({
  video,
  decide: sendDecision,
  onChanged,
  bare = false,
}: {
  video: ClientVideo;
  decide: Decide;
  onChanged: () => void;
  bare?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: "approve" | "changes") {
    setBusy(true);
    setError(null);
    try {
      await sendDecision(video.orderId, decision, note);
      setAsking(false);
      setNote("");
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const approved = video.status === "approved" || video.status === "delivered";
  const changes = video.status === "changes_requested";
  return (
    <div className={bare ? "" : "rounded-3xl border border-border bg-glass p-5 backdrop-blur-2xl"} data-testid="client-video">
      {!bare && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 text-sm font-semibold">{video.title}</p>
          <p className="text-xs text-muted-foreground">
            Order #{video.orderNumber}
            {approved ? " · Approved" : changes ? " · Changes requested" : ""}
          </p>
        </div>
      )}
      <video src={video.url} controls playsInline preload="metadata" className="mt-3 aspect-video w-full rounded-2xl bg-black object-contain" />
      {changes && <p className="mt-3 text-sm text-muted-foreground">We got your notes. A new version will show up here when it's ready.</p>}
      {!changes && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => decide("approve")}
            disabled={busy || approved}
            className={`${btn} bg-primary text-primary-foreground shadow-lg shadow-primary/30`}
          >
            {approved ? "Approved" : "Approve"}
          </button>
          <button type="button" onClick={() => setAsking((v) => !v)} disabled={busy} className={`${btn} border border-border bg-glass hover:bg-secondary`}>
            {asking ? "Close" : "Request changes"}
          </button>
        </div>
      )}
      {asking && !changes && (
        <div className="mt-3">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground" htmlFor={`changes-${video.orderId}`}>
            What should we change?
          </label>
          <textarea
            id={`changes-${video.orderId}`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            maxLength={2000}
            className="mt-2 w-full rounded-2xl bg-muted px-4 py-3 text-sm outline-hidden ring-ring focus:ring-2"
          />
          <button
            type="button"
            onClick={() => decide("changes")}
            disabled={busy || !note.trim()}
            className={`${btn} mt-2 bg-primary text-primary-foreground`}
          >
            {busy ? "Sending…" : "Send change request"}
          </button>
        </div>
      )}
      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
    </div>
  );
}

function VideoList({
  heading,
  list,
  decide,
  emptyText,
}: {
  heading: string;
  list: () => Promise<ClientVideo[]>;
  decide: Decide;
  // Shown when there is nothing yet; without it the section stays hidden.
  emptyText?: string;
}) {
  const [videos, setVideos] = useState<ClientVideo[]>([]);
  const load = useCallback(() => {
    list()
      .then(setVideos)
      .catch(() => setVideos([]));
  }, [list]);
  useEffect(load, [load]);

  if (!videos.length && !emptyText) return null;
  return (
    <section className="mt-5" aria-labelledby="your-videos">
      <h2 id="your-videos" className="font-display text-lg font-semibold">
        {heading}
      </h2>
      {!videos.length && <p className="mt-2 text-sm text-muted-foreground">{emptyText}</p>}
      <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {videos.map((v) => (
          <VideoCard key={v.orderId} video={v} decide={decide} onChanged={load} />
        ))}
      </div>
    </section>
  );
}

// Review link: the token names the client.
export function ClientVideos({ token }: { token: string }) {
  const list = useCallback(() => listPublicClientVideos({ data: { token } }), [token]);
  const decide = useMemo<Decide>(
    () => (orderId, decision, note) => decidePublicClientVideo({ data: { token, orderId, decision, note } }),
    [token],
  );
  return <VideoList heading="Your videos" list={list} decide={decide} />;
}

// Signed-in app: the server checks the user may act for this client.
export function myVideoDecide(agentId: string): Decide {
  return (orderId, decision, note) => decideMyClientVideo({ data: { agentId, orderId, decision, note } });
}
