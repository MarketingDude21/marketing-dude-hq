// Team-only list of video edit orders and the detail of each one. Every call
// here is checked with requireAdmin on the server; this page only shows what
// those calls return.
import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { pushToStorage, UploadRejected } from "@/lib/take-upload";
import { formatClock } from "@/lib/teleprompter-recorder";
import { ORDER_STATUSES, ORDER_STATUS_LABEL, type AdminAction, type OrderStatus } from "@/lib/video-orders";
import {
  adminChangeVideoOrder,
  adminConfirmFinishedVideoUpload,
  adminGetVideoOrder,
  adminListVideoOrders,
  adminRefreshVideoUpload,
  adminSaveVideoOrderDetails,
  adminStartFinishedVideoUpload,
} from "@/lib/video-orders.functions";
import type { AdminOrderRow } from "@/lib/video-orders.server";

export const Route = createFileRoute("/orders")({
  validateSearch: (search: Record<string, unknown>): { status?: string; client?: string; order?: string } => ({
    ...(typeof search["status"] === "string" ? { status: search["status"] } : {}),
    ...(typeof search["client"] === "string" ? { client: search["client"] } : {}),
    ...(typeof search["order"] === "string" ? { order: search["order"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Orders — Your Marketing Dude" },
      { name: "description", content: "Video edit orders from client teleprompter recordings." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Orders — Your Marketing Dude" },
      { property: "og:description", content: "Video edit orders from client teleprompter recordings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OrdersPage,
});

type Search = { status?: string; client?: string; order?: string };
// An empty filter leaves the address clean instead of writing "undefined".
function nextSearch(prev: Search, key: keyof Search, value: string | null): Search {
  const next: Search = { ...prev };
  delete next[key];
  if (value) next[key] = value;
  return next;
}

type OrderDetail = Awaited<ReturnType<typeof adminGetVideoOrder>>;

const statusLabel = (s: string) => ORDER_STATUS_LABEL[s as OrderStatus] ?? s;
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—");
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

const btn = "rounded-full px-4 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50";
const quiet = `${btn} border border-border bg-glass hover:bg-secondary`;
const solid = `${btn} bg-primary text-primary-foreground`;
const field = "rounded-xl border border-border bg-popover px-3 py-2 text-sm text-popover-foreground outline-hidden ring-ring focus:ring-2";

function notification(o: { notifiedAt: string | null; notifyError: string | null }): string {
  if (o.notifiedAt) return `Notified ${when(o.notifiedAt)}`;
  if (o.notifyError) return "Notification failed";
  return "Not notified yet";
}

function OrdersPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [orders, setOrders] = useState<AdminOrderRow[] | null>(null);
  const [clients, setClients] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    adminListVideoOrders({ data: { ...(search.status ? { status: search.status } : {}), ...(search.client ? { agentId: search.client } : {}) } })
      .then((r) => {
        setOrders(r.orders);
        setClients(r.clients);
      })
      .catch((e) => setError(errText(e)));
  }, [search.status, search.client]);
  useEffect(load, [load]);

  return (
    <AppShell>
      <div>
        <h1 className="font-display text-2xl font-semibold">Orders</h1>
        <p className="mt-1 text-sm text-muted-foreground">Video edits from client teleprompter recordings.</p>

        {error && <p className="mt-5 text-sm text-destructive">{error}</p>}

        {search.order ? (
          <OrderDetailView
            orderId={search.order}
            onBack={() => {
              void navigate({ to: ".", search: (prev) => nextSearch(prev, "order", null) });
              load();
            }}
          />
        ) : (
          !error && (
            <>
              <div className="mt-5 flex flex-wrap items-end gap-3">
                <label className="text-xs font-semibold text-muted-foreground">
                  <span className="mb-1 block">Status</span>
                  <select
                    className={field}
                    value={search.status ?? ""}
                    onChange={(e) => void navigate({ to: ".", search: (prev) => nextSearch(prev, "status", e.target.value) })}
                  >
                    <option value="">All statuses</option>
                    {ORDER_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {statusLabel(s)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-muted-foreground">
                  <span className="mb-1 block">Client</span>
                  <select
                    className={field}
                    value={search.client ?? ""}
                    onChange={(e) => void navigate({ to: ".", search: (prev) => nextSearch(prev, "client", e.target.value) })}
                  >
                    <option value="">All clients</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {orders === null && <p className="mt-5 text-sm text-muted-foreground">Loading…</p>}
              {orders?.length === 0 && (
                <p className="mt-5 rounded-2xl border border-border bg-glass p-5 text-sm text-muted-foreground">No orders match.</p>
              )}
              {!!orders?.length && (
                <div className="mt-5 overflow-x-auto rounded-2xl border border-border bg-glass">
                  <table className="w-full min-w-[820px] text-left text-sm">
                    <thead className="text-xs uppercase tracking-wider text-muted-foreground">
                      <tr>
                        {["Order", "Client", "Script", "Dude", "Status", "Created", "Due", "Notification"].map((h) => (
                          <th key={h} className="px-4 py-3 font-semibold">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {orders.map((o) => (
                        <tr key={o.id} className="border-t border-border">
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              className="font-semibold text-primary hover:underline"
                              onClick={() => void navigate({ to: ".", search: (prev) => nextSearch(prev, "order", o.id) })}
                            >
                              #{o.orderNumber}
                            </button>
                          </td>
                          <td className="px-4 py-3">{o.clientName}</td>
                          <td className="max-w-[16rem] truncate px-4 py-3">{o.scriptTitle}</td>
                          <td className="px-4 py-3">{o.dude === "video_editor" ? "Video Editor" : o.dude}</td>
                          <td className="px-4 py-3">{statusLabel(o.status)}</td>
                          <td className="px-4 py-3 whitespace-nowrap">{when(o.createdAt)}</td>
                          <td className="px-4 py-3 whitespace-nowrap">{day(o.dueAt)}</td>
                          <td className="px-4 py-3 whitespace-nowrap">{notification(o)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )
        )}
      </div>
    </AppShell>
  );
}

function OrderDetailView({ orderId, onBack }: { orderId: string; onBack: () => void }) {
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [upload, setUpload] = useState<{ pct: number; done: boolean } | null>(null);

  const load = useCallback(() => {
    adminGetVideoOrder({ data: { orderId } })
      .then(setOrder)
      .catch((e) => setError(errText(e)));
  }, [orderId]);
  useEffect(load, [load]);

  async function act(action: AdminAction) {
    setBusy(true);
    setError(null);
    try {
      await adminChangeVideoOrder({ data: { orderId, action } });
      load();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveDue(value: string) {
    setError(null);
    try {
      await adminSaveVideoOrderDetails({ data: { orderId, dueAt: value || null } });
      load();
    } catch (e) {
      setError(errText(e));
    }
  }

  async function uploadFinished(file: File | undefined) {
    if (!file) return;
    setError(null);
    setUpload({ pct: 0, done: false });
    try {
      const mimeType = file.type || "video/mp4";
      let ticket = await adminStartFinishedVideoUpload({ data: { orderId, mimeType, sizeBytes: file.size } });
      const push = () => pushToStorage({ blob: file, ticket, mimeType, onProgress: (f) => setUpload({ pct: Math.round(f * 100), done: false }) });
      try {
        await push();
      } catch (e) {
        if (!(e instanceof UploadRejected)) throw e;
        ticket = await adminRefreshVideoUpload({ data: { fileId: ticket.fileId } });
        await push();
      }
      const result = await adminConfirmFinishedVideoUpload({ data: { fileId: ticket.fileId } });
      if (!result.uploaded) throw new Error(result.reason ?? "The video didn't finish uploading.");
      setUpload({ pct: 100, done: true });
      load();
    } catch (e) {
      setUpload(null);
      setError(errText(e));
    }
  }

  if (!order) {
    return (
      <div className="mt-5">
        <button type="button" className={quiet} onClick={onBack}>
          ← All orders
        </button>
        <p className={`mt-4 text-sm ${error ? "text-destructive" : "text-muted-foreground"}`}>{error ?? "Loading…"}</p>
      </div>
    );
  }

  const takes = order.files.filter((f) => f.kind === "raw_take");
  const finished = order.files.filter((f) => f.kind === "delivered");
  const card = "rounded-2xl border border-border bg-glass p-5";

  return (
    <div className="mt-5 space-y-5">
      <button type="button" className={quiet} onClick={onBack}>
        ← All orders
      </button>

      <div className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold">
              Order #{order.orderNumber} · {order.clientName}
            </h2>
            <p className="text-sm text-muted-foreground">
              {order.scriptTitle}
              {order.scriptMonth ? ` · ${order.scriptMonth}` : ""}
            </p>
          </div>
          <span className="rounded-full border border-border px-3 py-1 text-xs font-semibold" data-testid="order-status">
            {statusLabel(order.status)}
          </span>
        </div>
        <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs text-muted-foreground">Created</dt>
            <dd>{when(order.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Sent from</dt>
            <dd>{order.source === "review_link" ? "Review link" : "App"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Editor notification</dt>
            <dd>{notification(order)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Client can see finished video</dt>
            <dd>{order.clientCanSee ? `Yes, approved ${when(order.approvedAt)}` : "No"}</dd>
          </div>
        </dl>
        <label className="mt-4 block text-xs font-semibold text-muted-foreground">
          <span className="mb-1 block">Due date</span>
          <input type="date" className={field} value={order.dueAt ? order.dueAt.slice(0, 10) : ""} onChange={(e) => void saveDue(e.target.value)} />
        </label>

        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" className={quiet} disabled={busy} onClick={() => act("in_progress")}>
            In progress
          </button>
          <button type="button" className={quiet} disabled={busy} onClick={() => act("ready_for_review")}>
            Ready for review
          </button>
          <button type="button" className={quiet} disabled={busy} onClick={() => act("changes_requested")}>
            Changes requested
          </button>
          <button type="button" className={quiet} disabled={busy} onClick={() => act("delivered")}>
            Delivered
          </button>
          <button type="button" className={solid} disabled={busy || order.status !== "awaiting_approval"} onClick={() => act("approve_for_client")}>
            Approve for client
          </button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          "Ready for review" sends the finished video to Mike for approval. The client sees it only after "Approve for client".
        </p>
        {error && (
          <p className="mt-3 text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
      </div>

      {(order.clientNotes || order.editorNotes) && (
        <div className={card}>
          {order.clientNotes && (
            <>
              <h3 className="text-sm font-semibold">Client notes</h3>
              <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{order.clientNotes}</p>
            </>
          )}
          {order.editorNotes && (
            <>
              <h3 className={`text-sm font-semibold ${order.clientNotes ? "mt-4" : ""}`}>Editor notes and change requests</h3>
              <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{order.editorNotes}</p>
            </>
          )}
        </div>
      )}

      <div className={card}>
        <h3 className="text-sm font-semibold">Raw takes</h3>
        {takes.length === 0 && <p className="mt-2 text-sm text-muted-foreground">No takes on this order.</p>}
        <ul className="mt-3 grid gap-4 md:grid-cols-2">
          {takes.map((f) => (
            <li key={f.id} className="rounded-xl border border-border p-3">
              <p className="text-sm font-semibold">
                Take {f.takeNumber}
                {f.selected ? " · chosen by client" : " · not chosen"}
              </p>
              <p className="text-xs text-muted-foreground">
                {[
                  f.durationSeconds !== null ? formatClock(f.durationSeconds) : null,
                  f.sizeBytes !== null ? `${(f.sizeBytes / (1024 * 1024)).toFixed(1)} MB` : null,
                  f.width && f.height ? `${f.width}×${f.height}` : null,
                  f.orientation,
                  f.mimeType,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {f.playUrl ? (
                <video src={f.playUrl} controls playsInline preload="metadata" className="mt-2 aspect-video w-full rounded-lg bg-black object-contain" />
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">Upload status: {f.uploadStatus}</p>
              )}
              {f.downloadUrl && (
                <a href={f.downloadUrl} className={`${quiet} mt-2 inline-block`}>
                  Download take {f.takeNumber}
                </a>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className={card}>
        <h3 className="text-sm font-semibold">Finished video</h3>
        {finished.length === 0 && <p className="mt-2 text-sm text-muted-foreground">Nothing uploaded yet.</p>}
        <ul className="mt-3 grid gap-4 md:grid-cols-2">
          {finished.map((f, i) => (
            <li key={f.id} className="rounded-xl border border-border p-3">
              <p className="text-sm font-semibold">
                Version {i + 1} · uploaded {when(f.createdAt)}
              </p>
              {f.playUrl ? (
                <video src={f.playUrl} controls playsInline preload="metadata" className="mt-2 aspect-video w-full rounded-lg bg-black object-contain" />
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">Upload status: {f.uploadStatus}</p>
              )}
              {f.downloadUrl && (
                <a href={f.downloadUrl} className={`${quiet} mt-2 inline-block`}>
                  Download
                </a>
              )}
            </li>
          ))}
        </ul>
        <label className="mt-4 block text-xs font-semibold text-muted-foreground">
          <span className="mb-1 block">Upload the finished video</span>
          <input
            type="file"
            accept="video/*"
            disabled={!!upload && !upload.done}
            onChange={(e) => {
              void uploadFinished(e.target.files?.[0]);
              e.target.value = "";
            }}
            className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-primary file:px-4 file:py-2 file:text-xs file:font-semibold file:text-primary-foreground"
          />
        </label>
        {upload && (
          <p className="mt-2 text-xs text-muted-foreground" role="status">
            {upload.done ? "Uploaded. Press \"Ready for review\" to send it to Mike for approval." : `Uploading ${upload.pct}%. Keep this page open.`}
          </p>
        )}
        <p className="mt-2 text-xs text-muted-foreground">A new upload always needs approval again before the client sees it.</p>
      </div>

      <div className={card}>
        <h3 className="text-sm font-semibold">Script</h3>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{order.scriptText || "The script is no longer available."}</p>
      </div>
    </div>
  );
}
