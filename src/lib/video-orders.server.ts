// Server side of teleprompter recordings and video edit orders. Every
// function here takes an agent id the caller has ALREADY proven (a signed-in
// user through requireAgentAccess, or a review-link token), and scopes each
// read and write to that agent. The two tables are locked to the service
// role, and recordings live in the private "recordings" bucket: browsers only
// ever get a one-path upload token or a short-lived viewing link.
import { parseMonthInfo } from "@/lib/claude-options";
import { professionKind } from "@/lib/profession";
import {
  MAX_TAKES,
  RECORDINGS_BUCKET,
  adminOrderChange,
  canAddTake,
  clientCanSeeFinishedVideo,
  clientOrderDecision,
  clientOrderRows,
  ownedBy,
  planOrder,
  recordingPath,
  scriptRecordingStatus,
  takeProblem,
  type AdminAction,
  type ScriptRecordingStatus,
} from "@/lib/video-orders";

const VIEW_LINK_SECONDS = 30 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

function fail(error: { message?: string } | null, fallback: string): never {
  console.error("[video-orders]", error?.message ?? fallback);
  throw new Error(fallback);
}

function monthRank(month: string | null): number {
  try {
    const info = parseMonthInfo(month ?? "");
    return info.year * 12 + info.monthIndex;
  } catch {
    return -1;
  }
}

export type RecordScript = {
  id: string;
  title: string;
  month: string | null;
  recordingStatus: ScriptRecordingStatus;
};

export type RecordContext = { agentName: string; lenderReminder: boolean; scripts: RecordScript[] };

export async function listRecordScripts(agentId: string): Promise<RecordContext> {
  const admin = await db();
  const [{ data: agent }, { data: posts, error }, { data: orders }] = await Promise.all([
    admin.from("agents").select("full_name, voice_answers").eq("id", agentId).maybeSingle(),
    admin
      .from("generated_posts")
      .select("id, title, month, created_at, archived")
      .eq("agent_id", agentId)
      .eq("content_type", "video")
      .order("created_at", { ascending: false })
      .limit(300),
    admin.from("orders").select("source_post_id, status, approved_at").eq("agent_id", agentId).limit(1000),
  ]);
  if (error) fail(error, "Couldn't load your video scripts.");
  const profession = (agent?.voice_answers as { profession?: unknown } | null)?.profession;
  const scripts = (posts ?? [])
    .filter((p) => !p.archived)
    .sort((a, b) => monthRank(b.month) - monthRank(a.month) || (a.created_at < b.created_at ? 1 : -1))
    .map((p) => ({
      id: p.id,
      title: p.title?.trim() || "Video script",
      month: p.month,
      recordingStatus: scriptRecordingStatus((orders ?? []).filter((o) => o.source_post_id === p.id)),
    }));
  return {
    agentName: agent?.full_name ?? "there",
    lenderReminder: typeof profession === "string" && professionKind(profession) === "lender",
    scripts,
  };
}

async function loadScript(agentId: string, postId: string) {
  if (!UUID.test(postId)) throw new Error("We couldn't find that script.");
  const admin = await db();
  const { data, error } = await admin
    .from("generated_posts")
    .select("id, agent_id, title, month, content, content_type")
    .eq("id", postId)
    .eq("agent_id", agentId)
    .maybeSingle();
  if (error) fail(error, "Couldn't load that script.");
  if (!data || data.content_type !== "video") throw new Error("We couldn't find that script.");
  return data;
}

export async function getRecordScript(agentId: string, postId: string) {
  const script = await loadScript(agentId, postId);
  return { id: script.id, title: script.title?.trim() || "Video script", month: script.month, content: script.content ?? "" };
}

async function signUpload(path: string): Promise<string> {
  const admin = await db();
  const { data, error } = await admin.storage.from(RECORDINGS_BUCKET).createSignedUploadUrl(path, { upsert: true });
  if (error || !data) fail(error, "Couldn't start the upload. Please try again.");
  return data.token;
}

export type TakeInput = {
  submissionId: string;
  postId: string;
  takeNumber: number;
  mimeType: string;
  sizeBytes: number;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  orientation: string | null;
  deviceInfo: string | null;
};

export type UploadTicket = { fileId: string; bucket: string; path: string; uploadToken: string };

// Registers one take and hands back an upload token for exactly its path.
export async function startTakeUpload(agentId: string, input: TakeInput): Promise<UploadTicket> {
  if (!UUID.test(input.submissionId)) throw new Error("Something went wrong starting the upload.");
  await loadScript(agentId, input.postId);
  const problem = takeProblem(input);
  if (problem) throw new Error(problem);
  const admin = await db();
  const [{ data: order }, { data: siblings, error }] = await Promise.all([
    admin.from("orders").select("id, agent_id").eq("submission_id", input.submissionId).maybeSingle(),
    admin.from("order_files").select("id, agent_id").eq("submission_id", input.submissionId).eq("kind", "raw_take"),
  ]);
  if (error) fail(error, "Couldn't start the upload. Please try again.");
  if (order) throw new Error("This video was already sent to the editor.");
  // A submission id belongs to whoever used it first.
  if ((siblings ?? []).some((f) => f.agent_id !== agentId)) throw new Error("Something went wrong starting the upload.");
  if (!canAddTake((siblings ?? []).length)) throw new Error(`You can send up to ${MAX_TAKES} takes.`);

  const fileId = crypto.randomUUID();
  const take = Math.min(99, Math.max(1, Math.round(input.takeNumber)));
  const path = recordingPath(agentId, input.submissionId, fileId, `take-${take}`, input.mimeType);
  const { error: insertError } = await admin.from("order_files").insert({
    id: fileId,
    submission_id: input.submissionId,
    agent_id: agentId,
    source_post_id: input.postId,
    kind: "raw_take",
    take_number: take,
    storage_bucket: RECORDINGS_BUCKET,
    storage_path: path,
    mime_type: input.mimeType.slice(0, 120),
    size_bytes: input.sizeBytes,
    duration_seconds: input.durationSeconds,
    width: input.width,
    height: input.height,
    orientation: input.orientation,
    upload_status: "uploading",
    device_info: input.deviceInfo?.slice(0, 400) ?? null,
  });
  if (insertError) fail(insertError, "Couldn't start the upload. Please try again.");
  return { fileId, bucket: RECORDINGS_BUCKET, path, uploadToken: await signUpload(path) };
}

async function loadFile(fileId: string) {
  if (!UUID.test(fileId)) return null;
  const admin = await db();
  const { data, error } = await admin.from("order_files").select("*").eq("id", fileId).maybeSingle();
  if (error) fail(error, "Couldn't load that video.");
  return data;
}

// A fresh token for the same path, for an upload whose two hours ran out.
export async function refreshTakeUpload(agentId: string, fileId: string): Promise<UploadTicket> {
  const file = ownedBy(await loadFile(fileId), agentId);
  if (file.upload_status === "uploaded") throw new Error("This video already finished uploading.");
  return { fileId: file.id, bucket: file.storage_bucket, path: file.storage_path, uploadToken: await signUpload(file.storage_path) };
}

async function storedSize(bucket: string, path: string): Promise<number | null> {
  const admin = await db();
  const slash = path.lastIndexOf("/");
  const { data, error } = await admin.storage.from(bucket).list(path.slice(0, slash), { search: path.slice(slash + 1), limit: 10 });
  if (error) fail(error, "Couldn't check the upload. Please try again.");
  const found = (data ?? []).find((o) => o.name === path.slice(slash + 1));
  if (!found) return null;
  const size = (found.metadata as { size?: unknown } | null)?.size;
  return typeof size === "number" ? size : Number(size ?? NaN);
}

// The phone says "done"; the stored object has to exist at the stated size
// before the take counts as uploaded.
async function confirmFile(file: NonNullable<Awaited<ReturnType<typeof loadFile>>>): Promise<{ uploaded: boolean; reason?: string }> {
  if (file.upload_status === "uploaded") return { uploaded: true };
  const admin = await db();
  const size = await storedSize(file.storage_bucket, file.storage_path);
  if (size === null || !Number.isFinite(size)) {
    return { uploaded: false, reason: "The video hasn't arrived yet." };
  }
  if (file.size_bytes !== null && size !== Number(file.size_bytes)) {
    await admin.from("order_files").update({ upload_status: "failed" }).eq("id", file.id);
    return { uploaded: false, reason: "The video arrived incomplete." };
  }
  const { error } = await admin
    .from("order_files")
    .update({ upload_status: "uploaded", uploaded_at: new Date().toISOString(), size_bytes: size })
    .eq("id", file.id);
  if (error) fail(error, "Couldn't save the upload. Please try again.");
  return { uploaded: true };
}

export async function confirmTakeUpload(agentId: string, fileId: string) {
  return confirmFile(ownedBy(await loadFile(fileId), agentId));
}

// Only a take that was never sent can be removed by the client.
export async function deleteUnsentTake(agentId: string, fileId: string): Promise<{ ok: true }> {
  const file = await loadFile(fileId);
  if (!file) return { ok: true };
  ownedBy(file, agentId);
  if (file.order_id || file.kind !== "raw_take") throw new Error("This video was already sent to the editor.");
  const admin = await db();
  await admin.storage.from(file.storage_bucket).remove([file.storage_path]);
  const { error } = await admin.from("order_files").delete().eq("id", file.id).eq("agent_id", agentId);
  if (error) fail(error, "Couldn't delete that take.");
  return { ok: true };
}

// Where the editor's email will be sent from. No email service is connected
// to this app yet, so this only writes a log line and leaves notified_at
// empty; the Orders page shows such orders as "Not notified yet".
// TO ADD EMAIL LATER: send the order (client name, script title, order number,
// take count, link to /orders) here, then set orders.notified_at on success
// or orders.notify_error on failure, and move status "new" to "notified".
export async function notifyEditorOfNewOrder(orderId: string): Promise<void> {
  console.log(`[video-orders] new order ${orderId}: editor notification is not connected yet`);
}

export type SentOrder = { orderId: string; orderNumber: number; takesSent: number };

export async function sendOrder(
  agentId: string,
  source: "app" | "review_link",
  input: { submissionId: string; postId: string; fileIds: string[]; notes: string },
): Promise<SentOrder> {
  if (!UUID.test(input.submissionId)) throw new Error("Something went wrong sending your video.");
  await loadScript(agentId, input.postId);
  const admin = await db();
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const [{ data: existing }, { data: files, error }, { count }] = await Promise.all([
    admin.from("orders").select("id, agent_id, order_number").eq("submission_id", input.submissionId).maybeSingle(),
    admin.from("order_files").select("id, agent_id, upload_status, order_id").eq("submission_id", input.submissionId).eq("kind", "raw_take"),
    admin.from("orders").select("id", { count: "exact", head: true }).eq("agent_id", agentId).gte("created_at", dayAgo),
  ]);
  if (error) fail(error, "Couldn't send your video. Please try again.");
  const wanted = new Set(input.fileIds);
  const chosen = (files ?? []).filter((f) => wanted.has(f.id));
  if (!existing && chosen.length !== wanted.size) throw new Error("We couldn't find one of those takes. Please try again.");

  const plan = planOrder({ agentId, existing: existing ?? null, chosenTakes: chosen, ordersToday: count ?? 0 });
  if (plan.action === "reject") throw new Error(plan.reason);

  let order = existing ? { id: existing.id, order_number: existing.order_number } : null;
  let created = false;
  if (plan.action === "create") {
    const { data: row, error: insertError } = await admin
      .from("orders")
      .insert({
        submission_id: input.submissionId,
        agent_id: agentId,
        source_post_id: input.postId,
        source,
        client_notes: input.notes.trim().slice(0, 4000) || null,
      })
      .select("id, order_number")
      .maybeSingle();
    if (row) {
      order = row;
      created = true;
    } else if (insertError?.code === "23505") {
      // Two Sends raced: the other one made the order. Use it.
      const { data: winner } = await admin
        .from("orders")
        .select("id, agent_id, order_number")
        .eq("submission_id", input.submissionId)
        .maybeSingle();
      order = ownedBy(winner, agentId);
    } else {
      fail(insertError, "Couldn't send your video. Please try again.");
    }
  }
  if (!order) throw new Error("Couldn't send your video. Please try again.");

  // Attach every take of this submission; the chosen ones are marked.
  if (created) {
    await admin.from("order_files").update({ order_id: order.id, selected: false }).eq("submission_id", input.submissionId).eq("agent_id", agentId);
    await admin.from("order_files").update({ selected: true }).in("id", chosen.map((f) => f.id)).eq("agent_id", agentId);
    await notifyEditorOfNewOrder(order.id);
  }
  const { count: takesSent } = await admin
    .from("order_files")
    .select("id", { count: "exact", head: true })
    .eq("order_id", order.id)
    .eq("kind", "raw_take")
    .eq("selected", true);
  return { orderId: order.id, orderNumber: order.order_number, takesSent: takesSent ?? chosen.length };
}

async function viewLink(bucket: string, path: string, download?: string): Promise<string | null> {
  const admin = await db();
  const { data } = await admin.storage.from(bucket).createSignedUrl(path, VIEW_LINK_SECONDS, download ? { download } : undefined);
  return data?.signedUrl ?? null;
}

export type ClientVideo = {
  orderId: string;
  orderNumber: number;
  title: string;
  status: string;
  url: string;
  mimeType: string | null;
};

// "Your videos" on the review link: finished edits an admin approved, only.
export async function listClientVideos(agentId: string): Promise<ClientVideo[]> {
  const admin = await db();
  const { data: orders, error } = await admin
    .from("orders")
    .select("id, order_number, status, approved_at, source_post_id, created_at")
    .eq("agent_id", agentId)
    .not("approved_at", "is", null)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) fail(error, "Couldn't load your videos.");
  const visible = (orders ?? []).filter(clientCanSeeFinishedVideo);
  if (!visible.length) return [];
  const [{ data: files }, { data: posts }] = await Promise.all([
    admin
      .from("order_files")
      .select("order_id, storage_bucket, storage_path, mime_type, uploaded_at")
      .in("order_id", visible.map((o) => o.id))
      .eq("agent_id", agentId)
      .eq("kind", "delivered")
      .eq("upload_status", "uploaded")
      .order("uploaded_at", { ascending: false }),
    admin.from("generated_posts").select("id, title").in("id", visible.map((o) => o.source_post_id).filter((id): id is string => !!id)),
  ]);
  const out: ClientVideo[] = [];
  for (const order of visible) {
    const file = (files ?? []).find((f) => f.order_id === order.id);
    if (!file) continue;
    const url = await viewLink(file.storage_bucket, file.storage_path);
    if (!url) continue;
    out.push({
      orderId: order.id,
      orderNumber: order.order_number,
      title: (posts ?? []).find((p) => p.id === order.source_post_id)?.title?.trim() || "Your video",
      status: order.status,
      url,
      mimeType: file.mime_type,
    });
  }
  return out;
}

// The client's own orders with a plain status. No file or finished video is
// returned here; those come only from listClientVideos, after approval.
export async function listClientOrders(agentId: string) {
  const admin = await db();
  const { data: orders, error } = await admin
    .from("orders")
    .select("id, agent_id, order_number, status, approved_at, source_post_id, created_at")
    .eq("agent_id", agentId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) fail(error, "Couldn't load your orders.");
  const postIds = [...new Set((orders ?? []).map((o) => o.source_post_id).filter((id): id is string => !!id))];
  const { data: posts } = postIds.length
    ? await admin.from("generated_posts").select("id, title").in("id", postIds).eq("agent_id", agentId)
    : { data: [] as { id: string; title: string | null }[] };
  return clientOrderRows(orders ?? [], agentId, (id) => (posts ?? []).find((p) => p.id === id)?.title?.trim() || "Video script");
}

export async function decideClientVideo(agentId: string, orderId: string, decision: "approve" | "changes", note: string) {
  if (!UUID.test(orderId)) throw new Error("We couldn't find that video.");
  const admin = await db();
  const { data } = await admin.from("orders").select("id, agent_id, status, approved_at, editor_notes").eq("id", orderId).maybeSingle();
  const order = ownedBy(data, agentId);
  const patch = clientOrderDecision(order, decision, note.slice(0, 4000), new Date().toISOString().slice(0, 10));
  const { error } = await admin
    .from("orders")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", order.id)
    .eq("agent_id", agentId);
  if (error) fail(error, "Couldn't save that. Please try again.");
  return { ok: true as const, status: patch.status };
}

// ---------------------------------------------------------------------------
// Team side. Callers have passed requireAdmin.
// ---------------------------------------------------------------------------

export type AdminOrderRow = {
  id: string;
  orderNumber: number;
  agentId: string;
  clientName: string;
  scriptTitle: string;
  dude: string;
  status: string;
  createdAt: string;
  dueAt: string | null;
  notifiedAt: string | null;
  notifyError: string | null;
};

export async function adminListOrders(filter: { status?: string | undefined; agentId?: string | undefined }) {
  const admin = await db();
  let query = admin
    .from("orders")
    .select("id, order_number, agent_id, source_post_id, dude, status, created_at, due_at, notified_at, notify_error")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(500);
  if (filter.status) query = query.eq("status", filter.status);
  if (filter.agentId && UUID.test(filter.agentId)) query = query.eq("agent_id", filter.agentId);
  const { data: orders, error } = await query;
  if (error) fail(error, "Couldn't load orders.");
  const { data: clientRows } = await admin.from("orders").select("agent_id").limit(2000);
  const clientIds = [...new Set([...(clientRows ?? []).map((r) => r.agent_id), ...(orders ?? []).map((o) => o.agent_id)])];
  const postIds = [...new Set((orders ?? []).map((o) => o.source_post_id).filter((id): id is string => !!id))];
  const [{ data: agents }, { data: posts }] = await Promise.all([
    clientIds.length ? admin.from("agents").select("id, full_name, email").in("id", clientIds) : Promise.resolve({ data: [] as { id: string; full_name: string | null; email: string | null }[] }),
    postIds.length ? admin.from("generated_posts").select("id, title").in("id", postIds) : Promise.resolve({ data: [] as { id: string; title: string | null }[] }),
  ]);
  const nameOf = (id: string) => {
    const a = (agents ?? []).find((x) => x.id === id);
    return a?.full_name?.trim() || a?.email || "Unnamed client";
  };
  const rows: AdminOrderRow[] = (orders ?? []).map((o) => ({
    id: o.id,
    orderNumber: o.order_number,
    agentId: o.agent_id,
    clientName: nameOf(o.agent_id),
    scriptTitle: (posts ?? []).find((p) => p.id === o.source_post_id)?.title?.trim() || "Video script",
    dude: o.dude,
    status: o.status,
    createdAt: o.created_at,
    dueAt: o.due_at,
    notifiedAt: o.notified_at,
    notifyError: o.notify_error,
  }));
  const clients = clientIds.map((id) => ({ id, name: nameOf(id) })).sort((a, b) => a.name.localeCompare(b.name));
  return { orders: rows, clients };
}

async function loadOrder(orderId: string) {
  if (!UUID.test(orderId)) throw new Error("We couldn't find that order.");
  const admin = await db();
  const { data, error } = await admin.from("orders").select("*").eq("id", orderId).maybeSingle();
  if (error) fail(error, "Couldn't load that order.");
  if (!data) throw new Error("We couldn't find that order.");
  return data;
}

export async function adminGetOrder(orderId: string) {
  const order = await loadOrder(orderId);
  const admin = await db();
  const [{ data: agent }, { data: post }, { data: files }] = await Promise.all([
    admin.from("agents").select("full_name, email").eq("id", order.agent_id).maybeSingle(),
    order.source_post_id
      ? admin.from("generated_posts").select("title, month, content").eq("id", order.source_post_id).maybeSingle()
      : Promise.resolve({ data: null }),
    admin.from("order_files").select("*").eq("order_id", order.id).order("created_at", { ascending: true }),
  ]);
  const fileRows = await Promise.all(
    (files ?? []).map(async (f) => {
      const ready = f.upload_status === "uploaded";
      const name = f.storage_path.slice(f.storage_path.lastIndexOf("/") + 1);
      return {
        id: f.id,
        kind: f.kind,
        takeNumber: f.take_number,
        selected: f.selected,
        mimeType: f.mime_type,
        sizeBytes: f.size_bytes === null ? null : Number(f.size_bytes),
        durationSeconds: f.duration_seconds === null ? null : Number(f.duration_seconds),
        width: f.width,
        height: f.height,
        orientation: f.orientation,
        uploadStatus: f.upload_status,
        deviceInfo: f.device_info,
        createdAt: f.created_at,
        playUrl: ready ? await viewLink(f.storage_bucket, f.storage_path) : null,
        downloadUrl: ready ? await viewLink(f.storage_bucket, f.storage_path, name) : null,
      };
    }),
  );
  return {
    id: order.id,
    orderNumber: order.order_number,
    agentId: order.agent_id,
    clientName: agent?.full_name?.trim() || agent?.email || "Unnamed client",
    scriptTitle: post?.title?.trim() || "Video script",
    scriptMonth: post?.month ?? null,
    scriptText: post?.content ?? "",
    dude: order.dude,
    jobType: order.job_type,
    tier: order.tier,
    status: order.status,
    source: order.source,
    clientNotes: order.client_notes,
    editorNotes: order.editor_notes,
    createdAt: order.created_at,
    dueAt: order.due_at,
    notifiedAt: order.notified_at,
    notifyError: order.notify_error,
    startedAt: order.started_at,
    approvedAt: order.approved_at,
    deliveredAt: order.delivered_at,
    clientCanSee: clientCanSeeFinishedVideo(order),
    files: fileRows,
  };
}

async function hasFinishedVideo(orderId: string): Promise<boolean> {
  const admin = await db();
  const { count } = await admin
    .from("order_files")
    .select("id", { count: "exact", head: true })
    .eq("order_id", orderId)
    .eq("kind", "delivered")
    .eq("upload_status", "uploaded");
  return (count ?? 0) > 0;
}

export async function adminChangeOrder(orderId: string, action: AdminAction) {
  const order = await loadOrder(orderId);
  const now = new Date().toISOString();
  const patch = adminOrderChange(order, action, await hasFinishedVideo(order.id), now);
  const admin = await db();
  const { error } = await admin.from("orders").update({ ...patch, updated_at: now }).eq("id", order.id);
  if (error) fail(error, "Couldn't update that order.");
  return { ok: true as const, status: patch.status };
}

export async function adminSaveOrderDetails(orderId: string, input: { dueAt?: string | null | undefined; editorNotes?: string | undefined }) {
  const order = await loadOrder(orderId);
  const admin = await db();
  const patch: { due_at?: string | null; editor_notes?: string | null; updated_at: string } = { updated_at: new Date().toISOString() };
  if (input.dueAt !== undefined) patch.due_at = input.dueAt ? new Date(input.dueAt).toISOString() : null;
  if (input.editorNotes !== undefined) patch.editor_notes = input.editorNotes.trim().slice(0, 8000) || null;
  const { error } = await admin.from("orders").update(patch).eq("id", order.id);
  if (error) fail(error, "Couldn't update that order.");
  return { ok: true as const };
}

export async function adminStartFinishedUpload(orderId: string, input: { mimeType: string; sizeBytes: number }): Promise<UploadTicket> {
  const order = await loadOrder(orderId);
  if (!input.mimeType.toLowerCase().startsWith("video/")) throw new Error("That file is not a video.");
  if (!(input.sizeBytes > 0)) throw new Error("That video is empty.");
  const admin = await db();
  const fileId = crypto.randomUUID();
  const path = recordingPath(order.agent_id, order.id, fileId, "finished", input.mimeType);
  const { error } = await admin.from("order_files").insert({
    id: fileId,
    order_id: order.id,
    submission_id: order.submission_id,
    agent_id: order.agent_id,
    source_post_id: order.source_post_id,
    kind: "delivered",
    storage_bucket: RECORDINGS_BUCKET,
    storage_path: path,
    mime_type: input.mimeType.slice(0, 120),
    size_bytes: input.sizeBytes,
    upload_status: "uploading",
  });
  if (error) fail(error, "Couldn't start the upload.");
  return { fileId, bucket: RECORDINGS_BUCKET, path, uploadToken: await signUpload(path) };
}

export async function adminRefreshUpload(fileId: string): Promise<UploadTicket> {
  const file = await loadFile(fileId);
  if (!file) throw new Error("We couldn't find that video.");
  return { fileId: file.id, bucket: file.storage_bucket, path: file.storage_path, uploadToken: await signUpload(file.storage_path) };
}

// A newly uploaded finished video is a new edit: it clears any earlier
// approval, so the client never sees it before Mike approves it.
export async function adminConfirmFinishedUpload(fileId: string) {
  const file = await loadFile(fileId);
  if (!file || file.kind !== "delivered" || !file.order_id) throw new Error("We couldn't find that video.");
  const result = await confirmFile(file);
  if (result.uploaded) {
    const admin = await db();
    await admin.from("orders").update({ approved_at: null, updated_at: new Date().toISOString() }).eq("id", file.order_id);
  }
  return result;
}
