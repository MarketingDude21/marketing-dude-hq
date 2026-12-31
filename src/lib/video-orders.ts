// The rules for teleprompter recordings and video edit orders, kept free of
// any browser or database code so the phone, the server and the tests all
// read the same limits and the same decisions.

export const MAX_TAKES = 3;
export const SHORT_TAKE_SECONDS = 90;
export const LONG_TAKE_SECONDS = 6 * 60;
export const CAP_WARNING_SECONDS = 10;
export const MAX_TAKE_BYTES = 500 * 1024 * 1024;
export const MAX_ORDERS_PER_DAY = 10;
// Supabase resumable uploads require every chunk but the last to be exactly 6 MB.
export const TUS_CHUNK_BYTES = 6 * 1024 * 1024;
export const UPLOAD_RETRY_DELAYS_MS = [0, 3000, 5000, 10000, 20000];
// A signed resumable upload stops being accepted two hours after it is issued.
export const UPLOAD_TOKEN_LIFE_MS = 2 * 60 * 60 * 1000;
// Raw takes are meant to be kept 90 days. Nothing deletes them automatically yet.
export const RAW_TAKE_RETENTION_DAYS = 90;
export const RECORDINGS_BUCKET = "recordings";

export type TakeMode = "short" | "long";

export function takeCapSeconds(mode: TakeMode): number {
  return mode === "long" ? LONG_TAKE_SECONDS : SHORT_TAKE_SECONDS;
}

// What the record screen does at this moment of a take.
export function takeClock(elapsedSeconds: number, mode: TakeMode): { remaining: number; warn: boolean; stop: boolean } {
  const remaining = Math.max(0, takeCapSeconds(mode) - elapsedSeconds);
  return { remaining, warn: remaining > 0 && remaining <= CAP_WARNING_SECONDS, stop: remaining <= 0 };
}

export function canAddTake(takesSoFar: number): boolean {
  return takesSoFar < MAX_TAKES;
}

// Why a take cannot be accepted, in the client's words; null when it is fine.
// An unknown length (some phones report none) is accepted.
export function takeProblem(take: { sizeBytes: number; durationSeconds?: number | null; mimeType?: string | null }): string | null {
  if (!(take.sizeBytes > 0)) return "That video is empty. Please record it again.";
  if (take.sizeBytes > MAX_TAKE_BYTES) return "That video is over 500 MB. Please record a shorter take.";
  if (take.mimeType && !take.mimeType.toLowerCase().startsWith("video/")) return "That file is not a video.";
  const d = take.durationSeconds;
  // Two seconds of slack: a recorder stopped at the cap reports slightly over.
  if (typeof d === "number" && Number.isFinite(d) && d > LONG_TAKE_SECONDS + 2) {
    return "That video is longer than 6 minutes. Please send a shorter one.";
  }
  return null;
}

export function extensionForMime(mime: string | null | undefined): "mp4" | "webm" | "mov" {
  const m = (mime ?? "").toLowerCase();
  if (m.startsWith("video/webm")) return "webm";
  if (m.startsWith("video/quicktime")) return "mov";
  return "mp4";
}

export function recordingPath(agentId: string, groupId: string, fileId: string, label: string, mime: string | null | undefined): string {
  return `${agentId}/${groupId}/${fileId}-${label}.${extensionForMime(mime)}`;
}

// Every stored file sits under its client's own folder.
export function pathBelongsToAgent(path: string, agentId: string): boolean {
  return !!agentId && path.startsWith(`${agentId}/`) && !path.includes("..");
}

// A token or session resolves to one client. Any order or file read by id is
// checked against that client before anything is returned or changed.
export function ownedBy<T extends { agent_id: string }>(row: T | null | undefined, agentId: string): T {
  if (!row || row.agent_id !== agentId) throw new Error("We couldn't find that video.");
  return row;
}

export const ORDER_STATUSES = [
  "new",
  "notified",
  "in_progress",
  "ready_for_review",
  "awaiting_approval",
  "changes_requested",
  "approved",
  "delivered",
  "cancelled",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  new: "New",
  notified: "Editor notified",
  in_progress: "In progress",
  awaiting_approval: "Waiting for Mike's approval",
  ready_for_review: "With client for review",
  changes_requested: "Changes requested",
  approved: "Client approved",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

type OrderState = { status: string; approved_at: string | null };

// Mike approves each finished edit before the client sees it: a finished video
// is shown to the client only once an admin approved it, and a newer upload
// clears that approval again.
export function clientCanSeeFinishedVideo(order: OrderState): boolean {
  return !!order.approved_at && ["ready_for_review", "approved", "delivered", "changes_requested"].includes(order.status);
}

export type ScriptRecordingStatus = "Not recorded yet" | "Sent to editor" | "Ready for review";

export function scriptRecordingStatus(orders: OrderState[]): ScriptRecordingStatus {
  const live = orders.filter((o) => o.status !== "cancelled");
  if (!live.length) return "Not recorded yet";
  if (live.some((o) => clientCanSeeFinishedVideo(o) && o.status !== "changes_requested")) return "Ready for review";
  return "Sent to editor";
}

// An order's status in the client's words.
export function clientOrderStatusLabel(order: OrderState): string {
  switch (order.status) {
    case "new":
    case "notified":
      return "Sent to editor";
    case "in_progress":
      return "Being edited";
    case "awaiting_approval":
      return "Waiting for approval";
    case "ready_for_review":
      // Without an admin's approval the client is still waiting.
      return order.approved_at ? "Ready for review" : "Waiting for approval";
    case "changes_requested":
      return "Changes requested";
    case "approved":
      return "Approved";
    case "delivered":
      return "Delivered";
    case "cancelled":
      return "Cancelled";
    default:
      return "Sent to editor";
  }
}

// "My videos" shows three dots: Recorded -> Editing -> Ready. "Ready" lights
// up only once an admin approved the finished video for the client, so the
// dots never reveal an edit Mike has not approved. 0 means cancelled.
export const MY_VIDEO_STEPS = ["Recorded", "Editing", "Ready"] as const;
export type MyVideoStep = 0 | 1 | 2 | 3;

export function clientOrderStep(order: OrderState): MyVideoStep {
  switch (order.status) {
    case "cancelled":
      return 0;
    case "new":
    case "notified":
      return 1;
    case "ready_for_review":
    case "approved":
    case "delivered":
      return clientCanSeeFinishedVideo(order) ? 3 : 2;
    default:
      // Being edited, waiting for Mike, or changes the client asked for.
      return 2;
  }
}

export type ClientOrderRow = { id: string; orderNumber: number; scriptTitle: string; sentAt: string; status: string; step: MyVideoStep };

// The client's own orders, newest first. Rows of any other client are dropped
// here as well as in the query that loaded them.
export function clientOrderRows(
  orders: (OrderState & { id: string; agent_id: string; order_number: number; source_post_id: string | null; created_at: string })[],
  agentId: string,
  titleOf: (postId: string | null) => string,
): ClientOrderRow[] {
  return orders
    .filter((o) => o.agent_id === agentId)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .map((o) => ({
      id: o.id,
      orderNumber: o.order_number,
      scriptTitle: titleOf(o.source_post_id),
      sentAt: o.created_at,
      status: clientOrderStatusLabel(o),
      step: clientOrderStep(o),
    }));
}

export type OrderPlan =
  | { action: "reuse"; orderId: string }
  | { action: "create" }
  | { action: "reject"; reason: string };

// Pressing Send twice, or a retry after a dropped connection, carries the same
// submission id and so lands on the order that already exists.
export function planOrder(input: {
  agentId: string;
  existing: { id: string; agent_id: string } | null;
  chosenTakes: { upload_status: string; agent_id: string }[];
  ordersToday: number;
}): OrderPlan {
  if (input.existing) {
    if (input.existing.agent_id !== input.agentId) return { action: "reject", reason: "We couldn't find that video." };
    return { action: "reuse", orderId: input.existing.id };
  }
  if (input.chosenTakes.some((t) => t.agent_id !== input.agentId)) {
    return { action: "reject", reason: "We couldn't find that video." };
  }
  if (input.chosenTakes.length < 1) return { action: "reject", reason: "Choose at least one take to send." };
  if (input.chosenTakes.length > MAX_TAKES) return { action: "reject", reason: `You can send up to ${MAX_TAKES} takes.` };
  if (input.chosenTakes.some((t) => t.upload_status !== "uploaded")) {
    return { action: "reject", reason: "A take hasn't finished uploading yet. Keep this page open until it finishes." };
  }
  if (input.ordersToday >= MAX_ORDERS_PER_DAY) {
    return { action: "reject", reason: `You've sent ${MAX_ORDERS_PER_DAY} videos today, which is the daily limit. Please try again tomorrow.` };
  }
  return { action: "create" };
}

export type AdminAction = "in_progress" | "ready_for_review" | "approve_for_client" | "changes_requested" | "delivered" | "cancelled";

export type OrderPatch = {
  status: OrderStatus;
  approved_at?: string | null;
  started_at?: string;
  delivered_at?: string;
};

// What a team button does to an order. "Ready for review" hands the edit to
// Mike (awaiting_approval); only "Approve for client" shows it to the client.
export function adminOrderChange(
  order: OrderState & { started_at: string | null },
  action: AdminAction,
  hasFinishedVideo: boolean,
  now: string,
): OrderPatch {
  switch (action) {
    case "in_progress":
      return { status: "in_progress", ...(order.started_at ? {} : { started_at: now }) };
    case "ready_for_review":
      if (!hasFinishedVideo) throw new Error("Upload the finished video first.");
      return { status: "awaiting_approval", approved_at: null };
    case "approve_for_client":
      if (!hasFinishedVideo) throw new Error("Upload the finished video first.");
      if (order.status !== "awaiting_approval") throw new Error("Mark the order ready for review before approving it for the client.");
      return { status: "ready_for_review", approved_at: now };
    case "changes_requested":
      return { status: "changes_requested" };
    case "delivered":
      if (!order.approved_at) throw new Error("Approve the finished video for the client before marking it delivered.");
      return { status: "delivered", delivered_at: now };
    case "cancelled":
      return { status: "cancelled" };
  }
}

// A client can only act on a finished video they are allowed to see.
export function clientOrderDecision(
  order: OrderState & { editor_notes: string | null },
  decision: "approve" | "changes",
  note: string,
  today: string,
): { status: OrderStatus; editor_notes?: string } {
  if (!clientCanSeeFinishedVideo(order)) throw new Error("We couldn't find that video.");
  if (decision === "approve") return { status: "approved" };
  const text = note.trim();
  if (!text) throw new Error("Tell us what to change.");
  const line = `Client change request (${today}): ${text}`;
  return { status: "changes_requested", editor_notes: order.editor_notes ? `${order.editor_notes}\n\n${line}` : line };
}
