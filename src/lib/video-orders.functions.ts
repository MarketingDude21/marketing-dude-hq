// Server functions for teleprompter recordings and video edit orders.
// Three doors, each proving who is calling before any work is done:
//  - "Public…": the review link. No sign-in; the review token names the client.
//  - plain names: a signed-in user, checked with requireAgentAccess.
//  - "admin…": team only, checked with requireAdmin.
// The work itself lives in video-orders.server.ts and is always scoped to the
// agent id these checks resolved, never to an id the browser claims.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireAdmin, requireAgentAccess, resolveAgentIdFromReviewToken } from "@/lib/marketing";
import {
  adminChangeOrder,
  adminConfirmFinishedUpload,
  adminGetOrder,
  adminListOrders,
  adminRefreshUpload,
  adminSaveOrderDetails,
  adminStartFinishedUpload,
  confirmTakeUpload,
  decideClientVideo,
  deleteUnsentTake,
  getRecordScript,
  listClientOrders,
  listClientVideos,
  listRecordScripts,
  refreshTakeUpload,
  sendOrder,
  startTakeUpload,
} from "@/lib/video-orders.server";

const takeFields = {
  submissionId: z.string().uuid(),
  postId: z.string().uuid(),
  takeNumber: z.number().int().min(1).max(99),
  mimeType: z.string().min(3).max(200),
  sizeBytes: z.number().int().positive(),
  durationSeconds: z.number().nonnegative().nullable(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  orientation: z.enum(["vertical", "horizontal"]).nullable(),
  deviceInfo: z.string().max(600).nullable(),
};
const sendFields = {
  submissionId: z.string().uuid(),
  postId: z.string().uuid(),
  fileIds: z.array(z.string().uuid()).min(1).max(3),
  notes: z.string().max(4000),
};
const byToken = { token: z.string().min(8).max(200) };
const byAgent = { agentId: z.string().uuid() };

async function tokenAgent(token: string): Promise<string> {
  return (await resolveAgentIdFromReviewToken(token)).agentId;
}

type AuthContext = { userId: string; claims?: unknown };
async function signedInAgent(context: AuthContext, agentId: string): Promise<string> {
  const email = (context.claims as { email?: string } | undefined)?.email;
  await requireAgentAccess(context.userId, email, agentId);
  return agentId;
}
async function teamOnly(context: AuthContext): Promise<void> {
  const email = (context.claims as { email?: string } | undefined)?.email;
  await requireAdmin(context.userId, email);
}

// ---- Review link (token) ---------------------------------------------------

export const listPublicRecordScripts = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object(byToken).parse(d))
  .handler(async ({ data }) => listRecordScripts(await tokenAgent(data.token)));

export const getPublicRecordScript = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ ...byToken, postId: z.string() }).parse(d))
  .handler(async ({ data }) => getRecordScript(await tokenAgent(data.token), data.postId));

export const startPublicTakeUpload = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ ...byToken, ...takeFields }).parse(d))
  .handler(async ({ data }) => startTakeUpload(await tokenAgent(data.token), data));

export const refreshPublicTakeUpload = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ ...byToken, fileId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => refreshTakeUpload(await tokenAgent(data.token), data.fileId));

export const confirmPublicTakeUpload = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ ...byToken, fileId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => confirmTakeUpload(await tokenAgent(data.token), data.fileId));

export const deletePublicTake = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ ...byToken, fileId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => deleteUnsentTake(await tokenAgent(data.token), data.fileId));

export const sendPublicOrder = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ ...byToken, ...sendFields }).parse(d))
  .handler(async ({ data }) => sendOrder(await tokenAgent(data.token), "review_link", data));

export const listPublicClientVideos = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object(byToken).parse(d))
  .handler(async ({ data }) => listClientVideos(await tokenAgent(data.token)));

export const decidePublicClientVideo = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ ...byToken, orderId: z.string().uuid(), decision: z.enum(["approve", "changes"]), note: z.string().max(4000) }).parse(d),
  )
  .handler(async ({ data }) => decideClientVideo(await tokenAgent(data.token), data.orderId, data.decision, data.note));

// ---- Signed-in app ---------------------------------------------------------

export const listMyRecordScripts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object(byAgent).parse(d))
  .handler(async ({ data, context }) => listRecordScripts(await signedInAgent(context, data.agentId)));

export const getMyRecordScript = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ...byAgent, postId: z.string() }).parse(d))
  .handler(async ({ data, context }) => getRecordScript(await signedInAgent(context, data.agentId), data.postId));

export const startMyTakeUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ...byAgent, ...takeFields }).parse(d))
  .handler(async ({ data, context }) => startTakeUpload(await signedInAgent(context, data.agentId), data));

export const refreshMyTakeUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ...byAgent, fileId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => refreshTakeUpload(await signedInAgent(context, data.agentId), data.fileId));

export const confirmMyTakeUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ...byAgent, fileId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => confirmTakeUpload(await signedInAgent(context, data.agentId), data.fileId));

export const deleteMyTake = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ...byAgent, fileId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => deleteUnsentTake(await signedInAgent(context, data.agentId), data.fileId));

export const sendMyOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ...byAgent, ...sendFields }).parse(d))
  .handler(async ({ data, context }) => sendOrder(await signedInAgent(context, data.agentId), "app", data));

export const listMyVideoOrders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object(byAgent).parse(d))
  .handler(async ({ data, context }) => listClientOrders(await signedInAgent(context, data.agentId)));

export const listMyClientVideos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object(byAgent).parse(d))
  .handler(async ({ data, context }) => listClientVideos(await signedInAgent(context, data.agentId)));

export const decideMyClientVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ ...byAgent, orderId: z.string().uuid(), decision: z.enum(["approve", "changes"]), note: z.string().max(4000) }).parse(d),
  )
  .handler(async ({ data, context }) =>
    decideClientVideo(await signedInAgent(context, data.agentId), data.orderId, data.decision, data.note),
  );

// ---- Team ------------------------------------------------------------------

export const adminListVideoOrders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ status: z.string().max(40).optional(), agentId: z.string().max(60).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    await teamOnly(context);
    return adminListOrders(data);
  });

export const adminGetVideoOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ orderId: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    await teamOnly(context);
    return adminGetOrder(data.orderId);
  });

export const adminChangeVideoOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        orderId: z.string().uuid(),
        action: z.enum(["in_progress", "ready_for_review", "approve_for_client", "changes_requested", "delivered", "cancelled"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await teamOnly(context);
    return adminChangeOrder(data.orderId, data.action);
  });

export const adminSaveVideoOrderDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ orderId: z.string().uuid(), dueAt: z.string().max(40).nullable().optional(), editorNotes: z.string().max(8000).optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await teamOnly(context);
    return adminSaveOrderDetails(data.orderId, data);
  });

export const adminStartFinishedVideoUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ orderId: z.string().uuid(), mimeType: z.string().min(3).max(200), sizeBytes: z.number().int().positive() }).parse(d))
  .handler(async ({ data, context }) => {
    await teamOnly(context);
    return adminStartFinishedUpload(data.orderId, data);
  });

export const adminRefreshVideoUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ fileId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await teamOnly(context);
    return adminRefreshUpload(data.fileId);
  });

export const adminConfirmFinishedVideoUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ fileId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await teamOnly(context);
    return adminConfirmFinishedUpload(data.fileId);
  });
